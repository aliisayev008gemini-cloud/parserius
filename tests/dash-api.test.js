'use strict';
// The dashboard must never report success when the sheet code is too old to understand the request.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadExt } = require('./helpers/ext');

function dash(onMessage) {
  return loadExt(['extension/common.js', 'extension/dash/util.js', 'extension/dashboard.js'], {}, {
    onMessage,
    globals: { window: {}, document: { addEventListener() {} }, location: { hash: '' } },
  });
}

test('api() refuses every action but info while the sheet code is out of date', async () => {
  const d = dash(() => ({ ok: true, added: 0, skipped: 0, dupes: 0 })); // what old sheet code answers
  d.g('Dash').compat = d.g('checkCompat')({ ok: true, added: 0 });
  const r = await d.g('api')('saveProfile', { cv: 'x' });
  assert.equal(r.ok, false);
  assert.match(r.error, /out of date/);
  assert.equal(d.sent.length, 0);
  await d.g('api')('info');
  assert.equal(d.sent.length, 1);
});

test('api() passes requests through when the sheet code is current', async () => {
  const d = dash(() => ({ ok: true, cv: 'hi' }));
  d.g('Dash').compat = { ok: true };
  assert.deepEqual(await d.g('api')('getProfile'), { ok: true, cv: 'hi' });
});

test('status bar never shows a stray "null" when the sheet is not connected', async () => {
  const fakeNode = () => ({ children: [], className: '', textContent: '', style: {}, classList: { add() {}, remove() {}, toggle() {} },
    appendChild(c) { this.children.push(c); return c; }, setAttribute() {}, addEventListener() {} });
  const bar = Object.assign(fakeNode(), { replaceChildren(...kids) { this.children = kids; } });
  const document = {
    addEventListener() {},
    getElementById: () => bar,
    createElement: () => fakeNode(),
    createTextNode: t => ({ text: t }),
  };
  const d = loadExt(['extension/common.js', 'extension/dash/util.js', 'extension/dashboard.js'], {}, {
    globals: { window: {}, document, location: { hash: '' } },
  });
  d.g('Dash').ext = {};
  d.g('Dash').info = null;
  await d.g('drawStatus')();
  assert.ok(bar.children.length >= 3);
  assert.ok(bar.children.every(c => c && typeof c === 'object'), 'every status line is an element');
});
