'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');
const { isoDaysAgo } = require('./fixtures/jobs');

test('ageDays_ parses relative and ISO dates', () => {
  const { g } = loadLib();
  assert.equal(g('ageDays_')('3 days ago'), 3);
  assert.equal(g('ageDays_')('2 weeks ago'), 14);
  assert.equal(g('ageDays_')(''), null);
  assert.ok(Math.abs(g('ageDays_')(isoDaysAgo(5)) - 5) < 1);
});

test('parseJson_ strips code fences', () => {
  const { g } = loadLib();
  assert.deepEqual(g('parseJson_')('```json\n{"a":1}\n```'), { a: 1 });
});

test('safe_ escapes formula starts', () => {
  const { g } = loadLib();
  assert.equal(g('safe_')('=1+1'), "'=1+1");
});

test('trigger event object is not treated as ctx', () => {
  const { g } = loadLib();
  const fromEvent = g('resolveCtx_')({ authMode: 'FULL', triggerUid: '1' });
  assert.equal(fromEvent.__parserius, true);
  assert.equal(typeof fromEvent.props.getProperty, 'function');
  const mine = { __parserius: true, marker: 1 };
  assert.equal(g('resolveCtx_')(mine), mine);
});

test('setup creates all tabs', () => {
  const { call, ss } = loadLib();
  call('setup');
  for (const t of ['Jobs', 'Matches', 'Profile', 'Settings', 'Log']) assert.ok(ss.getSheetByName(t), t);
});

test('processNewJobs called by a trigger (event object) uses the sheet it lives in', () => {
  const { call, values } = loadLib();
  call('setup');
  call('processNewJobs', { triggerUid: 'x' }); // no key set → logs and returns
  assert.match(values('Log').at(-1)[2], /No OpenRouter key/);
});
