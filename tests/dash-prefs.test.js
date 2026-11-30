'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadExt } = require('./helpers/ext');
const { loadLib } = require('./helpers/gas');
const { AUTHOR } = require('./fixtures/jobs');

const u = loadExt(['extension/common.js', 'extension/dash/util.js']);
const CATALOG = loadLib().g('ROLE_CATALOG').map(f => ({ id: f.id, label: f.label, group: f.group, linkedin: f.linkedin }));

test('prefs → form → prefs round-trips', () => {
  const p = { ...AUTHOR, target_roles: 'devops, sre, Odoo developer', relocation_countries: 'Spain',
    needs_visa_sponsorship: 'yes', visa_not_mentioned_ok: 'no', min_salary: '40000', company_boards: 'greenhouse:acme' };
  const form = u.g('prefsToForm')(p, CATALOG);
  assert.equal(form.roles.devops, true);
  assert.equal(form.roles.sre, true);
  assert.equal(form.roles.backend, false);
  assert.equal(form.freeRoles, 'Odoo developer');
  assert.deepEqual(form.levels, { junior: false, middle: true, senior: false, lead: false, unclear: true });
  assert.equal(form.country, 'Azerbaijan');
  assert.equal(form.relocation, 'Spain');
  assert.equal(form.needsVisa, true);
  assert.equal(form.visaUnmentionedOk, false);
  assert.deepEqual(u.g('formToPrefs')(form, CATALOG), p);
});

test('role labels map to ids and roles come out in catalog order', () => {
  const form = u.g('prefsToForm')({ target_roles: 'SRE, Product management, backend' }, CATALOG);
  assert.equal(form.roles['product-management'], true);
  assert.equal(form.roles.sre, true);
  assert.equal(form.freeRoles, '');
  assert.equal(u.g('formToPrefs')(form, CATALOG).target_roles, 'backend, sre, product-management');
});

test('empty preferences give an empty form and back', () => {
  const form = u.g('prefsToForm')({}, CATALOG);
  assert.equal(form.country, '');
  assert.ok(Object.values(form.roles).every(v => v === false));
  const back = u.g('formToPrefs')(form, CATALOG);
  assert.equal(back.target_roles, '');
  assert.equal(back.allowed_levels, '');
  assert.deepEqual(Object.keys(back), ['candidate_country', 'candidate_timezone', 'candidate_years', 'candidate_summary', 'target_roles',
    'allowed_levels', 'work_languages', 'excluded_industries', 'regions_include_me', 'places_exclude_me', 'priority_locations', 'board_keywords',
    'relocation_countries', 'needs_visa_sponsorship', 'visa_not_mentioned_ok', 'min_salary', 'company_boards']);
  // unset visa answers default to the safe side: sponsorship needed, unmentioned visas kept
  assert.equal(back.needs_visa_sponsorship, 'yes');
  assert.equal(back.visa_not_mentioned_ok, 'yes');
});

test('preferences section is loaded by the dashboard', () => {
  const fs = require('node:fs');
  const html = fs.readFileSync(require('node:path').join(__dirname, '..', 'extension', 'dashboard.html'), 'utf8');
  assert.match(html, /<script src="dash\/preferences\.js"><\/script>/);
});
