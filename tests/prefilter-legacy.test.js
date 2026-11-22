'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');
const { LEGACY_CASES, OLD_RULE_SETTINGS } = require('./fixtures/jobs');

// The old regex defaults, used as manual overrides, must still give the old answers.
for (const c of LEGACY_CASES) {
  test(`legacy prefilter: ${c.name}`, () => {
    const lib = loadLib();
    const s = settingsWith(lib, OLD_RULE_SETTINGS);
    assert.equal(!!lib.g('prefilter_')(c.job, lib.g('effectiveRules_')(s), s), c.skip);
  });
}
