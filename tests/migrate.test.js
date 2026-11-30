'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');
const { LEGACY_CASES, OLD_RULE_SETTINGS, AUTHOR } = require('./fixtures/jobs');

const COST_HEADER = ['Date', 'Time', 'Model', 'Purpose', 'Prompt tokens', 'Completion tokens', 'Cost USD'];

function oldSheets(overrides = {}) {
  const lib = loadLib();
  const cols = lib.g('COLS');
  const row = cols.map(() => '');
  row[0] = 'remotive:1'; row[4] = 'DevOps Engineer'; row[9] = 'CHECKED';
  const settings = [['Key', 'Value', 'What it does']];
  Object.entries({ ...OLD_RULE_SETTINGS, ...overrides }).forEach(([k, v]) => settings.push([k, v, 'old help']));
  settings.push(['filter_model', 'google/gemini-2.5-flash', 'old help'], ['max_age_days', '7', 'old help']);
  return { Jobs: [cols.slice(), row], Settings: settings };
}

test('existing sheet keeps its behaviour after migration', () => {
  const lib = loadLib({ sheets: oldSheets() });
  lib.call('setup');
  const s = lib.g('getSettings_')(lib.ctx);
  const rules = lib.g('effectiveRules_')(s);
  for (const c of LEGACY_CASES) assert.equal(!!lib.g('prefilter_')(c.job, rules, s), c.skip, c.name);
});

test('existing sheet gets the original preferences', () => {
  const lib = loadLib({ sheets: oldSheets() });
  lib.call('setup');
  const s = lib.g('getSettings_')(lib.ctx);
  for (const [k, v] of Object.entries(AUTHOR)) assert.equal(s[k], v, k);
  assert.deepEqual(lib.g('AUTHOR_PREFS'), AUTHOR);
});

test('old defaults are cleared to generated; location_maybe and workplace_deny kept', () => {
  const lib = loadLib({ sheets: oldSheets() });
  lib.call('setup');
  const rows = lib.values('Settings');
  const val = k => rows.find(r => r[0] === k)[1];
  for (const k of ['title_include', 'title_exclude', 'location_allow', 'location_deny', 'location_priority', 'description_allow']) assert.equal(val(k), '', k);
  assert.equal(val('location_maybe'), OLD_RULE_SETTINGS.location_maybe);
  assert.equal(val('workplace_deny'), OLD_RULE_SETTINGS.workplace_deny);
});

test('customised regex survives as override', () => {
  const lib = loadLib({ sheets: oldSheets({ title_exclude: 'senior|lead' }) });
  lib.call('setup');
  assert.equal(lib.values('Settings').find(r => r[0] === 'title_exclude')[1], 'senior|lead');
});

test('fresh sheet stays empty and guarded', () => {
  const lib = loadLib();
  lib.call('setup');
  const s = lib.g('getSettings_')(lib.ctx);
  assert.equal(s.candidate_country, '');
  assert.equal(lib.g('preferencesComplete_')(s), false);
});

test('setup twice is a no-op the second time', () => {
  const lib = loadLib({ sheets: oldSheets() });
  lib.call('setup');
  assert.deepEqual(lib.g('migrate_')(lib.ctx), { filledPrefs: false, cleared: [], sourcesAdded: false });
});

test('first migration reports what it did', () => {
  const lib = loadLib({ sheets: oldSheets() });
  lib.call('setup'); // setup itself calls migrate_; check via a fresh copy of the old state instead
  const lib2 = loadLib({ sheets: oldSheets() });
  const r = lib2.g('migrate_')(lib2.ctx);
  assert.equal(r.filledPrefs, true);
  assert.deepEqual(r.cleared.sort(), ['description_allow', 'location_allow', 'location_deny', 'location_priority', 'title_exclude', 'title_include']);
});

test('Cost tab created with header', () => {
  const lib = loadLib();
  lib.call('setup');
  assert.deepEqual(lib.values('Cost')[0], COST_HEADER);
});

test('Setup on a new-version sheet with jobs never writes the original user preferences', () => {
  const lib = loadLib();
  lib.call('setup'); // fresh sheet: new version from the start
  lib.g('saveSettings_')(lib.ctx, { target_roles: 'backend', regions_include_me: 'Europe' });
  const cols = lib.g('COLS');
  const row = cols.map(() => '');
  row[0] = 'li:1'; row[4] = 'Backend Engineer';
  lib.ss.getSheetByName('Jobs').appendRow(row);
  lib.call('setup'); // "repair tabs" later, country still blank
  const s = lib.g('getSettings_')(lib.ctx);
  assert.equal(s.candidate_country, '');
  assert.equal(s.target_roles, 'backend');
  assert.equal(s.regions_include_me, 'Europe');
});
