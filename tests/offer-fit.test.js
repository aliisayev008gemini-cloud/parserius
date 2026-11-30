'use strict';
// Spain signals, salary floor, fit score, letter language, ranking, new Jobs columns.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');

const MOVER = { candidate_country: 'Georgia', target_roles: 'data-science', allowed_levels: 'middle, senior, unclear',
  regions_include_me: 'EMEA, worldwide', places_exclude_me: 'USA', relocation_countries: 'Spain' };
const OR = 'https://openrouter.ai/api/v1/chat/completions';
const reply = content => ({ body: { choices: [{ message: { content } }], usage: { cost: 0.0001, prompt_tokens: 10, completion_tokens: 5 } } });

test('the screening prompt asks for the employer country and the salary', () => {
  const lib = loadLib();
  const p = lib.g('buildClassifyPrompt_')(settingsWith(lib, MOVER));
  assert.match(p, /"employer_country": string/);
  assert.match(p, /"salary": \{"min"/);
});

test('salary helpers: normalise, print, yearly EUR', () => {
  const lib = loadLib();
  const n = lib.g('normalizeSalary_');
  assert.equal(n(null), null);
  assert.equal(n({ min: null, max: null, currency: 'EUR' }), null);
  assert.deepEqual(n({ min: '45,000', max: 55000, currency: '€', period: 'YEAR' }), { min: 45000, max: 55000, currency: 'EUR', period: 'year' });
  assert.deepEqual(n({ min: 3000, currency: 'eur', period: 'weekly' }), { min: 3000, max: null, currency: 'EUR', period: 'year' });
  assert.equal(lib.g('salaryText_')({ min: 45000, max: 55000, currency: 'EUR', period: 'year' }), '45000–55000 EUR/year');
  assert.equal(lib.g('salaryText_')({ min: 3000, max: null, currency: 'EUR', period: 'month' }), '3000 EUR/month');
  const y = lib.g('yearlyEur_');
  assert.equal(y({ min: 3000, max: 3500, currency: 'EUR', period: 'month' }), 42000);
  assert.equal(y({ min: 60000, max: null, currency: 'USD', period: 'year' }), null);
  assert.equal(y(null), null);
});

test('min_salary blocks only a stated EUR salary below it', () => {
  const lib = loadLib();
  const base = { eligible: 'yes', positive_evidence: 'Worldwide', role_match: true, seniority: 'middle', excluded_industry: '', required_other_language: '' };
  const dm = (salary, min) => lib.g('decideMatch_')({ ...base, salary }, settingsWith(lib, { ...MOVER, min_salary: min }));
  assert.equal(dm({ min: 30000, max: 35000, currency: 'EUR', period: 'year' }, '40000').blockers, 'salary below 40000 EUR/year');
  assert.equal(dm({ min: 3000, max: 3200, currency: 'EUR', period: 'month' }, '40000').isMatch, false);
  assert.equal(dm({ min: 3500, max: 3600, currency: 'EUR', period: 'month' }, '40000').isMatch, true);
  assert.equal(dm({ min: 20000, max: 25000, currency: 'USD', period: 'year' }, '40000').isMatch, true);
  assert.equal(dm(null, '40000').isMatch, true);
  assert.equal(dm({ min: 30000, max: 35000, currency: 'EUR', period: 'year' }, '').isMatch, true);
});

/** OpenRouter fake that answers the screening, fit and letter calls; records the system prompts. */
function aiRoutes(classifyJson, fitAnswer) {
  const prompts = [];
  return {
    prompts,
    routes: {
      [OR]: (url, params) => {
        const body = JSON.parse(params.payload);
        const sys = body.messages[0].content;
        prompts.push(sys);
        if (/compare one candidate/.test(sys)) return typeof fitAnswer === 'function' ? fitAnswer() : reply(fitAnswer);
        if (/screen job postings/.test(sys)) return reply(JSON.stringify(classifyJson));
        return reply('Hola, equipo de Acme:\nletter');
      },
    },
  };
}

function jobRow(lib, over) {
  const C = lib.g('C');
  const row = lib.g('COLS').map(() => '');
  const vals = Object.assign({ 'ID': 'li:1', 'Title': 'Data Scientist', 'Company': 'Acme', 'Location': 'Madrid, Spain (Hybrid)', 'AI status': 'NEW' }, over);
  Object.keys(vals).forEach(k => { row[C[k] - 1] = vals[k]; });
  return row;
}

function aiLib(ai) {
  const lib = loadLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes: ai.routes });
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, MOVER);
  lib.ss.getSheetByName('Jobs').appendRow(jobRow(lib, {}));
  lib.call('processNewJobs');
  return { lib, C: lib.g('C'), out: lib.values('Jobs')[1] };
}

const CLASSIFY_SPAIN = { role_match: true, seniority: 'middle', eligible: 'no', positive_evidence: '', relocation_country: 'Spain',
  visa: 'not_mentioned', visa_evidence: '', employer_country: 'Spain', salary: { min: 45000, max: 55000, currency: 'EUR', period: 'year' }, reason: 'ok' };

test('a match gets a fit score, fit notes, employer and salary; the letter follows the posting language', () => {
  const ai = aiRoutes(CLASSIFY_SPAIN, '{"fit_score":82,"strengths":["A/B testing","Python"],"gaps":["Spark"],"cv_tips":["Lead with the churn model"]}');
  const { lib, C, out } = aiLib(ai);
  assert.equal(out[C['AI status'] - 1], 'MATCH');
  assert.equal(out[C['Score'] - 1], 82);
  assert.equal(out[C['Employer'] - 1], 'Spain');
  assert.equal(out[C['Salary'] - 1], '45000–55000 EUR/year');
  assert.equal(out[C['Fit notes'] - 1], 'Strengths: A/B testing; Python\nGaps: Spark\nCV tips: Lead with the churn model');
  assert.ok(lib.values('Cost').some(r => r[3] === 'fit'));
  assert.match(ai.prompts.find(p => /cover letters/.test(p)), /Write in the language the job posting is written in/);
});

test('a failing fit call still gives a match and a letter', () => {
  const { C, out } = aiLib(aiRoutes(CLASSIFY_SPAIN, () => ({ code: 400, body: { error: { message: 'bad' } } })));
  assert.equal(out[C['AI status'] - 1], 'MATCH');
  assert.equal(out[C['Score'] - 1], '');
  assert.match(out[C['Cover letter'] - 1], /Hola/);
});

test('no fit call for jobs that are not matches; signals are still kept', () => {
  const ai = aiRoutes({ ...CLASSIFY_SPAIN, role_match: false }, '{"fit_score":50}');
  const { C, out } = aiLib(ai);
  assert.ok(!ai.prompts.some(p => /compare one candidate/.test(p)));
  assert.equal(out[C['Employer'] - 1], 'Spain');
});

test('a fixed letter language is used as given', () => {
  const ai = aiRoutes(CLASSIFY_SPAIN, '{"fit_score":70}');
  const lib = loadLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes: ai.routes });
  lib.g('writeLetter_')({ title: 'DS', company: 'Acme', location: 'Madrid' }, 'cv', settingsWith(lib, { ...MOVER, letter_language: 'English' }), 'k', lib.ctx);
  assert.match(ai.prompts[0], /- Write in English\./);
});

test('matches can be listed best fit first, employers in a relocation country first among equals', () => {
  const lib = loadLib();
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, MOVER);
  const sh = lib.ss.getSheetByName('Jobs');
  sh.appendRow(jobRow(lib, { 'ID': 'a', 'AI status': 'MATCH', 'Score': 50 }));
  sh.appendRow(jobRow(lib, { 'ID': 'b', 'AI status': 'MATCH', 'Score': 90, 'Employer': 'Germany' }));
  sh.appendRow(jobRow(lib, { 'ID': 'c', 'AI status': 'MATCH', 'Score': 90, 'Employer': 'Spain' }));
  sh.appendRow(jobRow(lib, { 'ID': 'd', 'AI status': 'MATCH' }));
  const r = lib.g('apiListJobs_')({ status: 'MATCH', sort: 'score' }, lib.ctx);
  assert.deepEqual(r.jobs.map(j => j.id), ['c', 'b', 'a', 'd']);
  assert.equal(r.jobs[0].score, 90);
  assert.equal(r.jobs[3].score, '');
  assert.deepEqual(lib.g('apiListJobs_')({ status: 'MATCH' }, lib.ctx).jobs.map(j => j.id), ['d', 'c', 'b', 'a']);
});

test('setup adds the headers of new columns to an older Jobs tab and keeps its rows', () => {
  const cols = loadLib().g('COLS');
  const old = cols.slice(0, cols.indexOf('Description') + 1);
  const row = old.map((c, i) => (c === 'ID' ? 'remotive:1' : i === old.length - 1 ? 'desc' : ''));
  const lib = loadLib({ sheets: { Jobs: [old, row] } });
  lib.call('setup');
  const v = lib.values('Jobs');
  assert.deepEqual(v[0].slice(0, cols.length), cols);
  assert.equal(v[1][0], 'remotive:1');
  assert.equal(v[1][old.length - 1], 'desc');
});
