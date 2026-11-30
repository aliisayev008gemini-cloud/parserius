'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');
const { AUTHOR } = require('./fixtures/jobs');

const T = 'tok123';

/** A set-up sheet with jobs: [id, title, company, status, myStatus] (row order = oldest first). */
function apiLib(jobs = [], extra = {}) {
  const lib = loadLib({ props: { EXT_TOKEN: T, ...(extra.props || {}) }, routes: extra.routes });
  lib.call('setup');
  const C = lib.g('C');
  const cols = lib.g('COLS');
  const sh = lib.ss.getSheetByName('Jobs');
  jobs.forEach(([id, title, company, status, my]) => {
    const row = cols.map(() => '');
    row[C['ID'] - 1] = id; row[C['Source'] - 1] = 'Remotive'; row[C['Added'] - 1] = new Date('2026-11-20T10:00:00Z');
    row[C['Title'] - 1] = title; row[C['Company'] - 1] = company; row[C['Location'] - 1] = 'Worldwide';
    row[C['Job URL'] - 1] = 'https://x/' + id; row[C['AI status'] - 1] = status; row[C['My status'] - 1] = my || '';
    row[C['Cover letter'] - 1] = status === 'MATCH' ? 'Dear ' + company : '';
    row[C['Description'] - 1] = 'About ' + title;
    sh.appendRow(row);
  });
  lib.post = body => JSON.parse(lib.call('doPost', { postData: { contents: JSON.stringify(body) } }, lib.ctx).getContent());
  return lib;
}

const FIVE = [
  ['remotive:1', 'Backend Engineer', 'Acme', 'MATCH', ''],
  ['remotive:2', 'Platform Engineer', 'Beta', 'MATCH', 'applied'],
  ['remotive:3', 'SRE', 'Acme Labs', 'CHECKED', ''],
  ['remotive:4', 'DevOps Engineer', 'Gamma', 'NEW', ''],
  ['remotive:5', 'Data Engineer', 'Delta', 'ERROR', ''],
];

test('bad token rejected for every action', () => {
  const lib = apiLib();
  for (const a of ['info', 'listJobs', 'getPreferences', 'getJob', 'add']) assert.equal(lib.post({ action: a, token: 'x' }).error, 'bad token');
});

test('unknown action is an error, not an add', () => {
  const lib = apiLib();
  assert.equal(lib.post({ action: 'nope', token: T }).error, 'unknown action: nope');
  assert.equal(lib.post({ action: 'constructor', token: T }).error, 'unknown action: constructor');
});

test('doGet reports version 2', () => {
  const lib = apiLib();
  assert.deepEqual(JSON.parse(lib.call('doGet', {}, lib.ctx).getContent()), { ok: true, service: 'job-parser', version: 3 });
  assert.equal(lib.g('CODE_VERSION'), 3);
});

test('info reports version, counts and state', () => {
  const lib = apiLib(FIVE);
  const r = lib.post({ action: 'info', token: T });
  assert.equal(r.ok, true);
  assert.equal(r.version, 3);
  assert.equal(r.adzunaSet, undefined);
  assert.deepEqual(r.counts, { NEW: 1, SKIPPED: 0, CHECKED: 1, MATCH: 2, ERROR: 1 });
  assert.equal(r.openMatches, 1);
  assert.equal(r.keySet, false);
  assert.equal(r.schedule, false);
  assert.equal(r.prefsComplete, false);
  assert.equal(r.costToday, 0);
  assert.equal(r.budget, 0.5);
  assert.deepEqual(r.sources, {});
  assert.equal(r.lastFetch, '');
  assert.equal(r.lastAi, '');
});

test('info never contains the OpenRouter key', () => {
  const lib = apiLib(FIVE, { props: { OPENROUTER_KEY: 'sk-or-secret' } });
  const r = lib.post({ action: 'info', token: T });
  assert.equal(r.keySet, true);
  assert.doesNotMatch(JSON.stringify(r), /sk-or-secret/);
});

test('listJobs: newest first, filters and job view', () => {
  const lib = apiLib(FIVE);
  const all = lib.post({ action: 'listJobs', token: T });
  assert.equal(all.total, 5);
  assert.deepEqual(all.jobs.map(j => j.id), ['remotive:5', 'remotive:4', 'remotive:3', 'remotive:2', 'remotive:1']);
  const j = all.jobs[4];
  assert.equal(j.title, 'Backend Engineer');
  assert.equal(j.status, 'MATCH');
  assert.equal(j.hasLetter, true);
  assert.equal(j.added, '2026-11-20T10:00:00.000Z');
  assert.equal(j.letter, undefined);
  assert.equal(j.description, undefined);
  assert.deepEqual(lib.post({ action: 'listJobs', token: T, status: 'MATCH' }).jobs.map(x => x.id), ['remotive:2', 'remotive:1']);
  assert.deepEqual(lib.post({ action: 'listJobs', token: T, status: 'MATCH', myStatus: 'open' }).jobs.map(x => x.id), ['remotive:1']);
  assert.deepEqual(lib.post({ action: 'listJobs', token: T, q: 'acme' }).jobs.map(x => x.id), ['remotive:3', 'remotive:1']);
  assert.deepEqual(lib.post({ action: 'listJobs', token: T, myStatus: 'applied' }).jobs.map(x => x.id), ['remotive:2']);
  const page = lib.post({ action: 'listJobs', token: T, offset: 1, limit: 2 });
  assert.equal(page.total, 5);
  assert.deepEqual(page.jobs.map(x => x.id), ['remotive:4', 'remotive:3']);
});

test('listJobs limit is clamped to 200', () => {
  const many = Array.from({ length: 250 }, (_, i) => ['remotive:' + i, 'Backend Engineer', 'A', 'NEW', '']);
  const lib = apiLib(many);
  const r = lib.post({ action: 'listJobs', token: T, limit: 999 });
  assert.equal(r.total, 250);
  assert.equal(r.jobs.length, 200);
});

test('getJob returns letter and description', () => {
  const lib = apiLib(FIVE);
  const r = lib.post({ action: 'getJob', token: T, id: 'remotive:1' });
  assert.equal(r.job.letter, 'Dear Acme');
  assert.equal(r.job.description, 'About Backend Engineer');
  assert.equal(lib.post({ action: 'getJob', token: T, id: 'nope' }).error, 'not found');
});

test('getPreferences returns prefs, settings, overrides, generated rules and catalog', () => {
  const lib = apiLib();
  lib.g('saveSettings_')(lib.ctx, AUTHOR);
  const r = lib.post({ action: 'getPreferences', token: T });
  assert.equal(r.prefs.candidate_country, 'Azerbaijan');
  assert.deepEqual(Object.keys(r.prefs), lib.g('PREF_KEYS'));
  assert.equal(r.settings.filter_model, 'google/gemini-2.5-flash');
  assert.equal(r.settings.candidate_country, undefined);
  assert.equal(r.settings.title_include, undefined);
  assert.equal(r.overrides.title_include, '');
  assert.match('DevOps Engineer', new RegExp(r.generated.title_include, 'i'));
  assert.equal(r.catalog.length, 27);
  assert.deepEqual(Object.keys(r.catalog[0]), ['id', 'label', 'group', 'linkedin']);
});

test('getRules returns the effective rules and max age', () => {
  const lib = apiLib();
  lib.g('saveSettings_')(lib.ctx, { ...AUTHOR, title_include: 'odoo', max_age_days: '5' });
  const r = lib.post({ action: 'getRules', token: T });
  assert.equal(r.rules.title_include, 'odoo');
  assert.equal(r.maxAgeDays, 5);
  assert.deepEqual(Object.keys(r.rules).sort(), lib.g('RULE_KEYS').slice().sort());
});

test('getProfile returns the CV text', () => {
  const lib = apiLib();
  lib.ss.getSheetByName('Profile').getRange('A2').setValue('My CV');
  assert.equal(lib.post({ action: 'getProfile', token: T }).cv, 'My CV');
});

test('getLog returns newest first with a limit', () => {
  const lib = apiLib();
  lib.g('log_')(lib.ctx, 'a', 'first');
  lib.g('log_')(lib.ctx, 'b', 'second');
  const r = lib.post({ action: 'getLog', token: T, limit: 1 });
  assert.deepEqual(r.lines.map(l => [l.fn, l.message]), [['b', 'second']]);
  assert.match(r.lines[0].time, /^\d{4}-\d{2}-\d{2}T/);
});

test('getCost groups by day, newest first', () => {
  const lib = apiLib();
  const sh = lib.ss.getSheetByName('Cost');
  sh.appendRow(['2026-11-20', '10:00', 'm', 'classify', 1, 1, 0.25]);
  sh.appendRow(['2026-11-21', '10:00', 'm', 'classify', 1, 1, 0.5]);
  sh.appendRow(['2026-11-21', '11:00', 'm', 'letter', 1, 1, 0.25]);
  const r = lib.post({ action: 'getCost', token: T });
  assert.deepEqual(r.days, [{ date: '2026-11-21', cost: 0.75, calls: 2 }, { date: '2026-11-20', cost: 0.25, calls: 1 }]);
  assert.equal(r.budget, 0.5);
  assert.equal(r.today, 0);
});

test('old extension add/check still work', () => {
  const lib = apiLib();
  lib.g('saveSettings_')(lib.ctx, AUTHOR);
  const add = lib.post({ token: T, jobs: [{ id: '99', title: 'DevOps Engineer', company: 'Z', location: 'Worldwide' }] });
  assert.deepEqual(add, { ok: true, added: 1, skipped: 0, dupes: 0 });
  const chk = lib.post({ action: 'check', token: T, ids: ['li:99', 'li:1'], keys: ['z|devops engineer'] });
  assert.deepEqual(chk, { ok: true, known: ['li:99'], knownKeys: ['z|devops engineer'] });
});

test('a broken request body is answered, not thrown', () => {
  const lib = apiLib();
  const r = JSON.parse(lib.call('doPost', { postData: { contents: '{not json' } }, lib.ctx).getContent());
  assert.equal(r.ok, false);
});
