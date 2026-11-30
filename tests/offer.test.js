'use strict';
// Features aimed at landing an offer: suggested employers, Spain signals, fit score, letter language,
// application tracker, daily digest, cross-source duplicates.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');

const MOVER = { candidate_country: 'Georgia', target_roles: 'data-science', allowed_levels: 'middle, senior, unclear',
  regions_include_me: 'EMEA, worldwide', places_exclude_me: 'USA', relocation_countries: 'Spain' };

// ───────── suggested employers ─────────

test('Spain has suggested company boards, all valid and within the per-run limit', () => {
  const lib = loadLib();
  const sugg = lib.g('companySuggestions_')(settingsWith(lib, MOVER));
  assert.ok(sugg.length >= 20);
  assert.ok(sugg.length <= lib.g('MAX_COMPANY_BOARDS'));
  const parsed = lib.g('parseCompanyBoards_')(sugg.map(x => x.board).join(', '));
  assert.equal(parsed.invalid.length, 0);
  assert.equal(parsed.boards.length, sugg.length); // no duplicates
  assert.ok(sugg.every(x => x.country === 'Spain' && x.name));
  assert.deepEqual(lib.g('companySuggestions_')(settingsWith(lib, { ...MOVER, relocation_countries: 'Portugal' })), []);
});

test('getPreferences offers the suggestions for the relocation countries', () => {
  const lib = loadLib();
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, MOVER);
  const r = lib.g('apiGetPreferences_')({}, lib.ctx);
  assert.ok(r.companySuggestions.some(x => x.board === 'greenhouse:ebury'));
});
