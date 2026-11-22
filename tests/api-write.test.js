'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');
const { GEORGIA } = require('./fixtures/jobs');

const T = 'tok123';
const OR = 'https://openrouter.ai/api/v1/chat/completions';
const reply = content => ({ body: { choices: [{ message: { content } }], usage: { cost: 0.001, prompt_tokens: 1, completion_tokens: 1 } } });

function apiLib(opts = {}) {
  const lib = loadLib({ props: { EXT_TOKEN: T, ...(opts.props || {}) }, routes: opts.routes });
  lib.call('setup');
  const C = lib.g('C');
  const cols = lib.g('COLS');
  const row = cols.map(() => '');
  row[C['ID'] - 1] = 'remotive:1'; row[C['Title'] - 1] = 'Backend Engineer'; row[C['Company'] - 1] = 'Acme';
  row[C['AI status'] - 1] = 'MATCH'; row[C['Cover letter'] - 1] = 'Old letter';
  lib.ss.getSheetByName('Jobs').appendRow(row);
  lib.C = C;
  lib.row = () => lib.values('Jobs')[1];
  lib.post = body => JSON.parse(lib.call('doPost', { postData: { contents: JSON.stringify(body) } }, lib.ctx).getContent());
  return lib;
}

test('updateJob sets status, notes and letter by id', () => {
  const lib = apiLib();
  assert.deepEqual(lib.post({ action: 'updateJob', token: T, id: 'remotive:1', myStatus: 'applied', notes: 'sent Monday', letter: '=edited' }), { ok: true });
  assert.equal(lib.row()[lib.C['My status'] - 1], 'applied');
  assert.equal(lib.row()[lib.C['Notes'] - 1], 'sent Monday');
  assert.equal(lib.row()[lib.C['Cover letter'] - 1], "'=edited");
  lib.post({ action: 'updateJob', token: T, id: 'remotive:1', myStatus: '' });
  assert.equal(lib.row()[lib.C['My status'] - 1], '');
  assert.equal(lib.row()[lib.C['Notes'] - 1], 'sent Monday');
});

test('updateJob rejects unknown status and unknown id', () => {
  const lib = apiLib();
  assert.equal(lib.post({ action: 'updateJob', token: T, id: 'remotive:1', myStatus: 'maybe' }).error, 'bad status');
  assert.equal(lib.post({ action: 'updateJob', token: T, id: 'nope', notes: 'x' }).error, 'not found');
});

test('savePreferences validates and returns generated rules', () => {
  const lib = apiLib();
  assert.equal(lib.post({ action: 'savePreferences', token: T, overrides: { title_include: '(' } }).field, 'title_include');
  assert.equal(lib.post({ action: 'savePreferences', token: T, prefs: { nope: 1 } }).field, 'nope');
  assert.equal(lib.post({ action: 'savePreferences', token: T, settings: { candidate_country: 'x' } }).field, 'candidate_country');
  assert.equal(lib.post({ action: 'savePreferences', token: T, settings: { batch_size: 'ten' } }).field, 'batch_size');
  assert.equal(lib.post({ action: 'savePreferences', token: T, prefs: { candidate_years: '-1' } }).field, 'candidate_years');
  const ok = lib.post({ action: 'savePreferences', token: T, prefs: { candidate_country: 'Georgia', target_roles: 'backend', candidate_years: '4' }, settings: { batch_size: '10' }, overrides: { title_exclude: 'senior' } });
  assert.equal(ok.ok, true);
  assert.match('Backend Engineer', new RegExp(ok.generated.title_include, 'i'));
  const s = lib.g('getSettings_')(lib.ctx);
  assert.equal(s.candidate_country, 'Georgia');
  assert.equal(s.batch_size, '10');
  assert.equal(s.title_exclude, 'senior');
});

test('invalid save writes nothing', () => {
  const lib = apiLib();
  lib.post({ action: 'savePreferences', token: T, prefs: { candidate_country: 'Georgia' }, overrides: { title_include: '(' } });
  assert.equal(lib.g('getSettings_')(lib.ctx).candidate_country, '');
});

test('saveProfile writes the CV and refuses huge text', () => {
  const lib = apiLib();
  assert.deepEqual(lib.post({ action: 'saveProfile', token: T, cv: 'My CV' }), { ok: true });
  assert.equal(lib.post({ action: 'getProfile', token: T }).cv, 'My CV');
  assert.equal(lib.post({ action: 'saveProfile', token: T, cv: 'x'.repeat(50001) }).error, 'CV is too long (max 50000 characters)');
});

test('setKey stores but never returns the key', () => {
  const lib = apiLib();
  const r = lib.post({ action: 'setKey', token: T, key: ' sk-or-abc ' });
  assert.deepEqual(r, { ok: true });
  assert.equal(lib.props.getProperty('OPENROUTER_KEY'), 'sk-or-abc');
  const bad = lib.post({ action: 'setKey', token: T, key: 'abc' });
  assert.equal(bad.ok, false);
  assert.doesNotMatch(JSON.stringify(bad), /abc/);
  assert.equal(lib.props.getProperty('OPENROUTER_KEY'), 'sk-or-abc');
});

test('testModels returns one result per model', () => {
  const lib = apiLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes: { [OR]: reply('OK') } });
  const r = lib.post({ action: 'testModels', token: T });
  assert.deepEqual(r.results.map(x => [x.name, x.ok]), [['filter_model', true], ['letter_model', true]]);
  assert.equal(apiLib().post({ action: 'testModels', token: T }).ok, false);
});

test('retryErrors and reapplyRules return counts without alerts', () => {
  const lib = apiLib();
  lib.ss.getSheetByName('Jobs').getRange(2, lib.C['AI status']).setValue('ERROR');
  assert.deepEqual(lib.post({ action: 'retryErrors', token: T }), { ok: true, count: 1 });
  lib.g('saveSettings_')(lib.ctx, { ...GEORGIA, target_roles: 'frontend' });
  assert.deepEqual(lib.post({ action: 'reapplyRules', token: T }), { ok: true, changed: 1 });
  assert.equal(lib.ui.alerts.length, 1); // only setup's alert
});

test('rotateToken: old token stops working', () => {
  const lib = apiLib();
  const r = lib.post({ action: 'rotateToken', token: T });
  assert.equal(r.ok, true);
  assert.notEqual(r.token, T);
  assert.equal(lib.post({ action: 'info', token: T }).error, 'bad token');
  assert.equal(lib.post({ action: 'info', token: r.token }).ok, true);
});

test('runNow schedules one trigger and is idempotent', () => {
  const lib = apiLib();
  assert.deepEqual(lib.post({ action: 'runNow', token: T, what: 'fetch' }), { ok: true, scheduled: true });
  assert.deepEqual(lib.post({ action: 'runNow', token: T, what: 'ai' }), { ok: true, scheduled: true });
  assert.deepEqual(lib.post({ action: 'runNow', token: T, what: 'ai' }), { ok: true, scheduled: false });
  assert.equal(lib.script.getProjectTriggers().filter(t => t.getHandlerFunction() === 'runOnce').length, 1);
  assert.deepEqual(JSON.parse(lib.props.getProperty('RUN_ONCE')), ['fetch', 'ai']);
  assert.equal(lib.post({ action: 'runNow', token: T, what: 'dance' }).ok, false);
});

test('runOnce runs what was asked and removes its trigger', () => {
  const lib = apiLib({ props: { OPENROUTER_KEY: 'sk-or-x' } });
  lib.post({ action: 'runNow', token: T, what: 'fetch' });
  lib.post({ action: 'runNow', token: T, what: 'ai' });
  lib.call('runOnce', { triggerUid: 'x' });
  assert.equal(lib.script.getProjectTriggers().filter(t => t.getHandlerFunction() === 'runOnce').length, 0);
  assert.equal(lib.props.getProperty('RUN_ONCE'), null);
  const fns = lib.values('Log').slice(1).filter(r => /Finish your preferences/.test(r[2])).map(r => r[1]);
  assert.deepEqual(fns, ['fetchBoards', 'processNewJobs']);
});

test('schedule on/off reflected in info', () => {
  const lib = apiLib();
  assert.deepEqual(lib.post({ action: 'schedule', token: T }), { ok: true, on: false });
  assert.deepEqual(lib.post({ action: 'schedule', token: T, set: true }), { ok: true, on: true });
  const handlers = lib.script.getProjectTriggers().map(t => [t.getHandlerFunction(), t.kind]);
  assert.deepEqual(handlers, [['processNewJobs', 'every 15 min'], ['fetchBoards', 'every 6 h']]);
  assert.equal(lib.post({ action: 'info', token: T }).schedule, true);
  assert.deepEqual(lib.post({ action: 'schedule', token: T, set: false }), { ok: true, on: false });
  assert.equal(lib.script.getProjectTriggers().length, 0);
});

test('regenerateLetter writes a new letter', () => {
  const lib = apiLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes: { [OR]: reply('Hello Acme team, new') } });
  const r = lib.post({ action: 'regenerateLetter', token: T, id: 'remotive:1' });
  assert.deepEqual(r, { ok: true, letter: 'Hello Acme team, new' });
  assert.equal(lib.row()[lib.C['Cover letter'] - 1], 'Hello Acme team, new');
});

test('regenerateLetter refuses over budget', () => {
  const lib = apiLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes: { [OR]: reply('x') } });
  lib.ss.getSheetByName('Cost').appendRow([new Date().toISOString().slice(0, 10), '10:00', 'm', 'classify', 1, 1, 1]);
  assert.equal(lib.post({ action: 'regenerateLetter', token: T, id: 'remotive:1' }).error, 'Daily AI budget reached');
  assert.equal(lib.fetches.length, 0);
});

test('menu wrappers still show alerts', () => {
  const lib = apiLib();
  lib.call('installTriggers');
  assert.match(lib.ui.alerts.at(-1), /Schedule started/);
  lib.call('removeTriggers');
  assert.match(lib.ui.alerts.at(-1), /Automatic schedule stopped/);
  lib.call('testOpenRouter');
  assert.match(lib.ui.alerts.at(-1), /No key yet/);
});
