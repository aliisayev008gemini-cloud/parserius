'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');
const { GEORGIA, PM_DE } = require('./fixtures/jobs');

const PREF_KEYS = ['candidate_country', 'candidate_timezone', 'candidate_years', 'candidate_summary', 'target_roles',
  'allowed_levels', 'work_languages', 'excluded_industries', 'regions_include_me', 'places_exclude_me',
  'priority_locations', 'board_keywords', 'relocation_countries', 'needs_visa_sponsorship', 'visa_not_mentioned_ok',
  'min_salary', 'company_boards'];
const RULE_KEYS = ['title_include', 'title_exclude', 'location_allow', 'location_deny', 'location_priority',
  'location_maybe', 'description_allow', 'workplace_deny', 'location_relocate'];

test('PREF_KEYS and RULE_KEYS are as specified', () => {
  const { g } = loadLib();
  assert.deepEqual(g('PREF_KEYS'), PREF_KEYS);
  assert.deepEqual(g('RULE_KEYS'), RULE_KEYS);
});

test('DEFAULT_SETTINGS: prefs first, rule keys empty, budget present', () => {
  const lib = loadLib();
  const rows = lib.g('DEFAULT_SETTINGS');
  assert.deepEqual(rows.slice(0, PREF_KEYS.length).map(r => r[0]), PREF_KEYS);
  const s = settingsWith(lib);
  for (const k of RULE_KEYS) assert.equal(s[k], '', k);
  assert.equal(s.allowed_levels, 'middle, unclear');
  assert.equal(s.work_languages, 'English');
  assert.equal(s.regions_include_me, 'worldwide');
  assert.equal(s.candidate_country, '');
  assert.equal(s.daily_ai_budget_usd, '0.50');
});

for (const [p, title, loc, skip] of [
  [GEORGIA, 'Senior Backend Engineer', 'Worldwide', false],
  [GEORGIA, 'Backend Developer', 'Tbilisi, Georgia', false],
  [GEORGIA, 'DevOps Engineer', 'Worldwide', true],
  [GEORGIA, 'Lead Backend Engineer', 'Worldwide', true],
  [GEORGIA, 'Backend Engineer', 'USA', true],
  [PM_DE, 'Senior Product Manager', 'Berlin, Germany', false],
  [PM_DE, 'Product Director', 'Remote', true],
]) {
  test(`prefilter ${p.candidate_country}: ${title} @ ${loc}`, () => {
    const lib = loadLib();
    const s = settingsWith(lib, p);
    assert.equal(!!lib.g('prefilter_')({ title, location: loc }, lib.g('effectiveRules_')(s), s), skip);
  });
}

test('skip reasons are generic and name the person country', () => {
  const lib = loadLib();
  const s = settingsWith(lib, GEORGIA);
  const r = lib.g('effectiveRules_')(s);
  const pf = j => lib.g('prefilter_')(j, r, s);
  assert.equal(pf({ title: 'Backend Engineer', location: 'USA' }), 'Location excludes Georgia: USA');
  assert.equal(pf({ title: 'DevOps Engineer', location: 'Worldwide' }), 'Title is not one of your roles');
  assert.equal(pf({ title: 'Lead Backend Engineer', location: 'Worldwide' }), 'Title level/type excluded');
  assert.equal(pf({ title: 'Backend Engineer', location: 'Berlin (Hybrid)' }), 'Not remote: Berlin (Hybrid)');
  assert.equal(pf({ title: 'Backend Engineer', location: 'Toronto, Ontario', description: 'Office role' }),
    "Location is a specific place and the description doesn't say you can apply: Toronto, Ontario");
});

test('skip reason says "you" when no country is set', () => {
  const lib = loadLib();
  const s = settingsWith(lib, { ...GEORGIA, candidate_country: '' });
  assert.equal(lib.g('prefilter_')({ title: 'Backend Engineer', location: 'USA' }, lib.g('effectiveRules_')(s), s), 'Location excludes you: USA');
});

test('valid override wins over the generated rule', () => {
  const lib = loadLib();
  const s = settingsWith(lib, { ...GEORGIA, title_include: 'odoo' });
  const r = lib.g('effectiveRules_')(s);
  assert.equal(r.title_include, 'odoo');
  assert.equal(r.title_exclude, lib.g('generateRules_')(s).title_exclude);
});

test('invalid override falls back to generated and logs', () => {
  const lib = loadLib();
  lib.call('setup');
  const s = settingsWith(lib, { ...GEORGIA, title_include: '(' });
  const r = lib.g('effectiveRules_')(s, lib.ctx);
  assert.match('Backend Engineer', new RegExp(r.title_include, 'i'));
  assert.ok(lib.values('Log').some(row => /Invalid override for title_include, using generated rule/.test(row[2])));
});

test('hand-edited Settings: blank keys, spaced keys, numeric values', () => {
  const lib = loadLib({ sheets: { Settings: [['Key', 'Value', 'What it does'], ['', 'x'], ['  max_age_days ', 3], ['candidate_country', 'Georgia'], [42, 'y']] } });
  const s = lib.g('getSettings_')(lib.ctx);
  assert.equal(s.max_age_days, '3');
  assert.equal(s.candidate_country, 'Georgia');
  assert.equal(s[''], undefined);
});

test('preferencesComplete_ needs country and roles', () => {
  const lib = loadLib();
  const pc = lib.g('preferencesComplete_');
  assert.equal(pc(settingsWith(lib, {})), false);
  assert.equal(pc(settingsWith(lib, { candidate_country: 'Georgia' })), false);
  assert.equal(pc(settingsWith(lib, { candidate_country: 'Georgia', target_roles: 'backend' })), true);
});

test('saveSettings_ updates existing rows and appends new keys', () => {
  const lib = loadLib();
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, { candidate_country: 'Georgia', brand_new_key: 'v' });
  const rows = lib.values('Settings');
  assert.equal(rows.filter(r => r[0] === 'candidate_country').length, 1);
  assert.equal(rows.find(r => r[0] === 'candidate_country')[1], 'Georgia');
  assert.equal(rows.find(r => r[0] === 'brand_new_key')[1], 'v');
  assert.equal(lib.g('getSettings_')(lib.ctx).candidate_country, 'Georgia');
});

test('guard: no AI or fetch without country and roles', () => {
  const { call, fetches, values } = loadLib({ props: { OPENROUTER_KEY: 'sk-or-x' } });
  call('setup');
  call('processNewJobs');
  call('fetchBoards');
  assert.equal(fetches.length, 0);
  const log = values('Log').map(r => r[2]);
  assert.equal(log.filter(m => /Finish your preferences in the dashboard \(country and roles\)\./.test(m)).length, 2);
});
