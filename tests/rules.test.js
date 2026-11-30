'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');

const lib = loadLib();
const g = lib.g;
const prefs = over => settingsWith(lib, over);
const rx = s => new RegExp(s, 'i');

const IDS = ['backend', 'frontend', 'fullstack', 'mobile', 'embedded', 'game', 'devops', 'platform', 'sre', 'cloud-infra',
  'security', 'data-eng', 'data-science', 'ml-eng', 'ai-eng', 'data-analyst', 'qa', 'product-management', 'design', 'support',
  'sales', 'marketing', 'project-management', 'hr', 'finance', 'tech-writing', 'it-support'];

test('catalog ids are the 27 pinned ids in order', () => {
  assert.deepEqual(g('ROLE_CATALOG').map(f => f.id), IDS);
});

test('every family has titleWords and at least one search route', () => {
  for (const f of g('ROLE_CATALOG')) {
    assert.ok(f.label && f.group, f.id);
    assert.ok(f.titleWords.length, f.id);
    assert.ok(f.keywords.length || f.remotive.length || f.wwr.length, f.id);
    for (const k of ['notWords', 'allowWords', 'keywords', 'remotive', 'wwr']) assert.ok(Array.isArray(f[k]), `${f.id}.${k}`);
    assert.equal(typeof f.linkedin, 'string', f.id);
  }
});

test('pinned DevOps-family words reproduce the original rules', () => {
  const by = id => g('ROLE_CATALOG').find(f => f.id === id);
  assert.deepEqual(by('devops').titleWords, ['devops', 'dev ops', 'kubernetes']);
  assert.deepEqual(by('platform').titleWords, ['platform']);
  assert.deepEqual(by('sre').titleWords, ['sre', 'site reliability', 'reliability engineer']);
  assert.deepEqual(by('ml-eng').titleWords, ['mlops', 'ml ops', 'ml platform', 'ml infrastructure', 'machine learning engineer', 'ml engineer']);
  assert.deepEqual(by('cloud-infra').titleWords, ['infrastructure engineer', 'cloud engineer']);
  assert.deepEqual(by('ml-eng').keywords, ['mlops']);
  assert.deepEqual(by('ml-eng').remotive, []);
  assert.ok(by('backend').titleWords.includes('backend') && by('backend').titleWords.includes('back-end'));
  assert.ok(by('product-management').titleWords.includes('product manager'));
  assert.deepEqual(by('product-management').allowWords, ['manager']);
});

test('selectedRoles_ matches ids and labels, keeps order, collects free text', () => {
  const r = g('selectedRoles_')(prefs({ target_roles: 'SRE, Product management, Odoo developer, devops' }));
  assert.deepEqual(r.families.map(f => f.id), ['sre', 'product-management', 'devops']);
  assert.deepEqual(r.free, ['Odoo developer']);
});

test('listSetting_ splits commas and newlines, trims, drops empties, accepts numbers', () => {
  assert.deepEqual(g('listSetting_')(' a, b\nc ,, '), ['a', 'b', 'c']);
  assert.deepEqual(g('listSetting_')(42), ['42']);
  assert.deepEqual(g('listSetting_')(null), []);
});

test('listToRegex_ matches literally and never throws', () => {
  const re = rx(g('listToRegex_')(['C++', 'U.S.', 'Node.js', '(Remote)', '.NET']));
  for (const t of ['C++ dev', 'U.S. only', 'node.js engineer', '(remote)', '.net developer']) assert.match(t, re);
  assert.doesNotMatch('cpp dev', re);
  assert.doesNotMatch('nodexjs', re);
  assert.doesNotMatch('internal tools', rx(g('listToRegex_')(['intern'])));
  assert.match('Head  of  Platform', rx(g('listToRegex_')(['head of'])));
});

test('empty list never matches', () => {
  assert.doesNotMatch('anything', rx(g('listToRegex_')([])));
  assert.doesNotMatch('', rx(g('listToRegex_')([])));
});

test('levels: allowing senior removes senior words only', () => {
  const r = g('generateRules_')(prefs({ target_roles: 'backend', allowed_levels: 'middle, senior, unclear' }));
  const ex = rx(r.title_exclude);
  assert.doesNotMatch('Senior Backend Engineer', ex);
  assert.match('Lead Backend Engineer', ex);
  assert.match('Junior Backend Engineer', ex);
  assert.match('Backend Architect', ex);
});

test('allowWords: product manager is not excluded by "manager"', () => {
  const r = g('generateRules_')(prefs({ target_roles: 'Product management', allowed_levels: 'middle, senior, unclear' }));
  assert.doesNotMatch('Senior Product Manager', rx(r.title_exclude));
  assert.match('Product Director', rx(r.title_exclude));
});

test('free-text roles join title_include', () => {
  const r = g('generateRules_')(prefs({ target_roles: 'backend, Odoo developer' }));
  assert.match('Odoo Developer', rx(r.title_include));
  assert.match('Backend Engineer', rx(r.title_include));
  assert.doesNotMatch('Frontend Engineer', rx(r.title_include));
});

test('location rules come from country, regions, places and priority', () => {
  const r = g('generateRules_')(prefs({ target_roles: 'backend', candidate_country: 'Georgia', regions_include_me: 'EMEA',
    places_exclude_me: 'USA, U.S.', priority_locations: 'Tbilisi' }));
  assert.match('Remote - Georgia', rx(r.location_allow));
  assert.match('Worldwide', rx(r.location_allow));
  assert.match('EMEA', rx(r.location_allow));
  assert.match('U.S. only', rx(r.location_deny));
  assert.doesNotMatch('Russia', rx(r.location_deny));
  assert.match('Tbilisi', rx(r.location_priority));
  assert.match('anywhere in EMEA', rx(r.description_allow));
  assert.match('Remote (UTC+4)', rx(r.location_maybe));
  assert.match('Berlin (On-site)', rx(r.workplace_deny));
});

test('nothing in places_exclude_me means nothing is denied', () => {
  const r = g('generateRules_')(prefs({ target_roles: 'backend', places_exclude_me: '' }));
  assert.doesNotMatch('USA', rx(r.location_deny));
});
