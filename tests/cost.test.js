'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');
const { GEORGIA } = require('./fixtures/jobs');

const OR = 'https://openrouter.ai/api/v1/chat/completions';
const MODELS = 'https://openrouter.ai/api/v1/models';
const answer = (content, usage) => ({ body: { choices: [{ message: { content } }], usage } });
const CHECKED_JSON = '{"role_match":true,"seniority":"middle","eligible":"no","positive_evidence":"","reason":"no"}';

function withJobs(lib, n) {
  const cols = lib.g('COLS');
  for (let i = 0; i < n; i++) {
    const row = cols.map(() => '');
    row[0] = 'remotive:' + i; row[4] = 'Backend Engineer'; row[6] = 'Worldwide'; row[9] = 'NEW';
    lib.ss.getSheetByName('Jobs').appendRow(row);
  }
}
const costRows = lib => lib.values('Cost').slice(1);

test('callLLM_ asks for usage and returns text, cost and tokens', () => {
  const lib = loadLib({ routes: { [OR]: answer('OK', { cost: 0.0012, prompt_tokens: 900, completion_tokens: 80 }) } });
  const r = lib.g('callLLM_')(lib.ctx, 'k', 'm', 'sys', 'user', {});
  assert.deepEqual(r, { text: 'OK', cost: 0.0012, promptTokens: 900, completionTokens: 80 });
  assert.deepEqual(JSON.parse(lib.fetches[0].params.payload).usage, { include: true });
});

test('cost recorded from usage.cost by classify_', () => {
  const lib = loadLib({ routes: { [OR]: answer(CHECKED_JSON, { cost: 0.0012, prompt_tokens: 900, completion_tokens: 80 }) } });
  lib.call('setup');
  const s = lib.g('getSettings_')(lib.ctx);
  lib.g('classify_')({ title: 'x' }, s, 'k', lib.ctx);
  const rows = costRows(lib);
  assert.equal(rows.length, 1);
  const [date, time, model, purpose, pt, ct, cost] = rows[0];
  assert.match(date, /^\d{4}-\d{2}-\d{2}$/);
  assert.match(time, /^\d{2}:\d{2}$/);
  assert.equal(model, 'google/gemini-2.5-flash');
  assert.equal(purpose, 'classify');
  assert.deepEqual([pt, ct, cost], [900, 80, 0.0012]);
});

test('cost estimated from model prices when usage.cost missing, prices cached per day', () => {
  const lib = loadLib({
    routes: {
      [OR]: answer('OK', { prompt_tokens: 1000, completion_tokens: 100 }),
      [MODELS]: { body: { data: [{ id: 'm', pricing: { prompt: '0.0000003', completion: '0.0000025' } }] } },
    },
  });
  lib.call('setup');
  const a = lib.g('callLLM_')(lib.ctx, 'k', 'm', 's', 'u', {});
  const b = lib.g('callLLM_')(lib.ctx, 'k', 'm', 's', 'u', {});
  assert.ok(Math.abs(a.cost - 0.00055) < 1e-9);
  assert.ok(Math.abs(b.cost - 0.00055) < 1e-9);
  assert.equal(lib.fetches.filter(f => f.url === MODELS).length, 1);
});

test('unknown model costs 0 and is logged', () => {
  const lib = loadLib({ routes: { [OR]: answer('OK', { prompt_tokens: 10, completion_tokens: 1 }), [MODELS]: { body: { data: [] } } } });
  lib.call('setup');
  assert.equal(lib.g('callLLM_')(lib.ctx, 'k', 'nope/model', 's', 'u', {}).cost, 0);
  assert.ok(lib.values('Log').some(r => /No price for nope\/model/.test(r[2])));
});

test('todaysCost_ sums today only, including dates the sheet turned into Date objects', () => {
  const lib = loadLib();
  lib.call('setup');
  const today = new Date().toISOString().slice(0, 10);
  const sh = lib.ss.getSheetByName('Cost');
  sh.appendRow([today, '10:00', 'm', 'classify', 1, 1, 0.25]);
  sh.appendRow([new Date(), '10:01', 'm', 'letter', 1, 1, 0.5]);
  sh.appendRow(['2001-01-01', '10:02', 'm', 'classify', 1, 1, 9]);
  assert.equal(lib.g('todaysCost_')(lib.ctx), 0.75);
});

test('budget stops the batch and logs once per day', () => {
  const lib = loadLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes: { [OR]: answer(CHECKED_JSON, { cost: 0.0006, prompt_tokens: 1, completion_tokens: 1 }) } });
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, { ...GEORGIA, daily_ai_budget_usd: '0.001' });
  withJobs(lib, 5);
  lib.call('processNewJobs');
  lib.call('processNewJobs');
  const C = lib.g('C');
  const statuses = lib.values('Jobs').slice(1).map(r => r[C['AI status'] - 1]);
  assert.deepEqual(statuses, ['CHECKED', 'CHECKED', 'NEW', 'NEW', 'NEW']);
  const budgetLines = lib.values('Log').filter(r => /Daily AI budget reached \(\$0\.0012 of \$0\.001\)\. AI resumes tomorrow\./.test(r[2]));
  assert.equal(budgetLines.length, 1);
  assert.ok(lib.props.getProperty('LAST_AI'));
});

test('invalid budget falls back to 0.50', () => {
  const lib = loadLib();
  assert.equal(lib.g('dailyBudget_')({ daily_ai_budget_usd: 'abc' }), 0.5);
  assert.equal(lib.g('dailyBudget_')({ daily_ai_budget_usd: '0' }), 0.5);
  assert.equal(lib.g('dailyBudget_')({ daily_ai_budget_usd: '2' }), 2);
});

test('testOpenRouter costs are logged as test', () => {
  const lib = loadLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes: { [OR]: answer('OK', { cost: 0.00001, prompt_tokens: 1, completion_tokens: 1 }) } });
  lib.call('setup');
  lib.call('testOpenRouter');
  assert.deepEqual(costRows(lib).map(r => r[3]), ['test', 'test']);
  assert.match(lib.ui.alerts.at(-1), /✅ filter_model/);
});

test('Cost tab is trimmed to the newest 5000 rows past 6000', () => {
  const lib = loadLib({ routes: { [OR]: answer('OK', { cost: 0.001, prompt_tokens: 1, completion_tokens: 1 }) } });
  lib.call('setup');
  const sh = lib.ss.getSheetByName('Cost');
  for (let i = 0; i < 6000; i++) sh.rows.push(['2001-01-01', '00:00', 'm', 'classify', 1, 1, 0]);
  lib.g('recordCost_')(lib.ctx, 'classify', 'm', { cost: 0.001, promptTokens: 1, completionTokens: 1 });
  assert.equal(sh.getLastRow(), 5001);
  assert.equal(lib.values('Cost').at(-1)[6], 0.001);
});

test('price cache stays under the 9 KB property limit with a full model list', () => {
  const data = Array.from({ length: 400 }, (_, i) => ({ id: 'vendor/model-number-' + i, pricing: { prompt: '0.000001', completion: '0.000002' } }));
  data.push({ id: 'm', pricing: { prompt: '0.0000003', completion: '0.0000025' } });
  const lib = loadLib({ routes: { [OR]: answer('OK', { prompt_tokens: 1000, completion_tokens: 100 }), [MODELS]: { body: { data } } } });
  lib.call('setup');
  const a = lib.g('callLLM_')(lib.ctx, 'k', 'm', 's', 'u', {});
  const b = lib.g('callLLM_')(lib.ctx, 'k', 'm', 's', 'u', {});
  assert.ok(Math.abs(a.cost - 0.00055) < 1e-9);
  assert.ok(Math.abs(b.cost - 0.00055) < 1e-9);
  assert.equal(lib.fetches.filter(f => f.url === MODELS).length, 1);
  assert.ok(!lib.values('Log').some(r => /Could not load model prices/.test(r[2])));
});
