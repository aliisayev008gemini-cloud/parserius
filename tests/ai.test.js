'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');
const { GEORGIA, AUTHOR } = require('./fixtures/jobs');

const OR = 'https://openrouter.ai/api/v1/chat/completions';
const reply = content => ({ body: { choices: [{ message: { content } }], usage: { cost: 0.0001, prompt_tokens: 10, completion_tokens: 5 } } });

test('prompt is about the person, not the author', () => {
  const lib = loadLib();
  const p = lib.g('buildClassifyPrompt_')(settingsWith(lib, { ...GEORGIA, candidate_summary: 'Backend engineer, Python/Go', candidate_years: '4' }));
  assert.match(p, /a Backend engineer, Python\/Go with 4\+ years of experience, living in Georgia, working in English\./);
  assert.doesNotMatch(p, /Azerbaijan|UTC\+4|azerbaijan_eligible|Cyprus|Serbia/);
  assert.match(p, /"eligible": "yes" \| "no"/);
  assert.match(p, /role_match: true only if the job is mainly one of: Backend\./);
});

test('prompt without years or summary still reads well', () => {
  const lib = loadLib();
  const p = lib.g('buildClassifyPrompt_')(settingsWith(lib, GEORGIA));
  assert.match(p, /one candidate: a professional, living in Georgia, working in English\./);
});

test('prompt omits timezone bullet when empty, includes it when set', () => {
  const lib = loadLib();
  assert.doesNotMatch(lib.g('buildClassifyPrompt_')(settingsWith(lib, GEORGIA)), /timezone requirement that/);
  assert.match(lib.g('buildClassifyPrompt_')(settingsWith(lib, { ...GEORGIA, candidate_timezone: 'UTC+4' })), /only a timezone requirement that UTC\+4 satisfies/);
});

test('excluded industries enum from prefs', () => {
  const lib = loadLib();
  assert.match(lib.g('buildClassifyPrompt_')(settingsWith(lib, { ...GEORGIA, excluded_industries: 'gambling, tobacco' })), /"excluded_industry": "" \| "gambling" \| "tobacco"/);
  assert.match(lib.g('buildClassifyPrompt_')(settingsWith(lib, GEORGIA)), /"excluded_industry": "",/);
});

test('author prompt keeps strict eligibility wording', () => {
  const lib = loadLib();
  const p = lib.g('buildClassifyPrompt_')(settingsWith(lib, AUTHOR));
  assert.match(p, /eligible — STRICT, default "no"\. Answer "yes" ONLY if the posting \(or the location field\) explicitly makes someone living in Azerbaijan eligible:/);
  assert.match(p, /the exact quote from the posting or location field that proves it/);
  assert.match(p, /UTC\+4/);
  assert.match(p, /EMEA explicitly/);
  assert.match(p, /a list of allowed countries that includes Azerbaijan/);
  assert.match(p, /a language other than English or Russian that is REQUIRED/);
  assert.match(p, /DevOps, SRE, ML engineering \/ MLOps, Platform engineering, Cloud \/ infrastructure/);
});

test('classify_ accepts the legacy key and enforces the quote', () => {
  const lib = loadLib({ routes: { [OR]: reply('{"role_match":true,"seniority":"middle","azerbaijan_eligible":"yes","positive_evidence":""}') } });
  const v = lib.g('classify_')({ title: 'x' }, settingsWith(lib, GEORGIA), 'k', lib.ctx);
  assert.equal(v.eligible, 'no');
  assert.match(v.reason, /No explicit eligibility quote/);
});

test('classify_ normalises languages and industries against preferences', () => {
  const lib = loadLib({ routes: { [OR]: reply('{"role_match":true,"seniority":"middle","eligible":"yes","positive_evidence":"Anywhere","required_other_language":"Georgian","excluded_industry":"tobacco"}') } });
  const v = lib.g('classify_')({ title: 'x' }, settingsWith(lib, { ...GEORGIA, work_languages: 'English, Georgian', excluded_industries: 'gambling' }), 'k', lib.ctx);
  assert.equal(v.eligible, 'yes');
  assert.equal(v.required_other_language, '');
  assert.equal(v.excluded_industry, '');
});

test('decideMatch_ table', () => {
  const lib = loadLib();
  const s = settingsWith(lib, GEORGIA); // allowed: middle, senior, unclear
  const dm = v => lib.g('decideMatch_')(v, s);
  const base = { eligible: 'yes', role_match: true, seniority: 'senior', excluded_industry: '', required_other_language: '' };
  assert.equal(dm(base).isMatch, true);
  assert.equal(dm({ ...base, seniority: 'lead' }).isMatch, false);
  assert.equal(dm({ ...base, eligible: 'no' }).isMatch, false);
  assert.equal(dm({ ...base, role_match: false }).isMatch, false);
  assert.equal(dm({ ...base, required_other_language: 'German' }).blockers, 'requires German');
  assert.equal(dm({ ...base, required_other_language: 'German' }).isMatch, false);
  assert.equal(dm({ ...base, excluded_industry: 'gambling' }).isMatch, false);
});

test('processNewJobs uses the person\'s levels and writes the verdict', () => {
  const routes = {
    [OR]: (url, params) => JSON.parse(params.payload).response_format
      ? reply('{"role_match":true,"seniority":"senior","eligible":"yes","positive_evidence":"Remote, worldwide","reason":"ok"}')
      : reply('Hello Acme team,\nletter'),
  };
  const lib = loadLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes });
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, GEORGIA);
  const cols = lib.g('COLS');
  const row = cols.map(() => '');
  row[0] = 'remotive:1'; row[4] = 'Senior Backend Engineer'; row[5] = 'Acme'; row[6] = 'Worldwide'; row[9] = 'NEW';
  lib.ss.getSheetByName('Jobs').appendRow(row);
  lib.call('processNewJobs');
  const out = lib.values('Jobs')[1];
  const C = lib.g('C');
  assert.equal(out[C['AI status'] - 1], 'MATCH');
  assert.equal(out[C['Eligible'] - 1], 'yes');
  assert.equal(out[C['Seniority'] - 1], 'senior');
  assert.match(out[C['Cover letter'] - 1], /Hello Acme team/);
});
