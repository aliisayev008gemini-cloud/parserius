'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');
const { LEGACY_CASES } = require('./fixtures/jobs');

for (const c of LEGACY_CASES) {
  test(`legacy prefilter: ${c.name}`, () => {
    const { g, ctx } = loadLib({ sheets: { Settings: [['Key', 'Value', 'What it does']] } });
    const s = g('getSettings_')(ctx);
    assert.equal(!!g('prefilter_')(c.job, s), c.skip);
  });
}
