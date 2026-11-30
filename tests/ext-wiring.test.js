'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadExt } = require('./helpers/ext');
const { ROOT } = require('./helpers/gas');

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const URL = 'https://script.google.com/macros/s/AbC123/exec';

test('content.js uses the sheet rules, not its own copy', () => {
  const src = read('extension/content.js');
  assert.doesNotMatch(src, /\bRULES\./);
  assert.doesNotMatch(src, /function skipReason|function ageDays/);
  assert.match(src, /await getRules\(sheet\)/);
  assert.match(src, /cardSkipReason\(c, rules\)/);
  assert.match(src, /No LinkedIn searches yet\. Add them in the dashboard\./);
});

test('manifest: name, version, dashboard as options page, version host', () => {
  const m = JSON.parse(read('extension/manifest.json'));
  assert.equal(m.name, 'Parserius');
  assert.equal(m.version, '2.0.0');
  assert.deepEqual(m.options_ui, { page: 'dashboard.html', open_in_tab: true });
  assert.ok(m.host_permissions.includes('https://raw.githubusercontent.com/*'));
});

test('popup keeps only status, Start, Stop and Dashboard', () => {
  const html = read('extension/popup.html');
  for (const id of ['status', 'start', 'stop', 'dashboard', 'hint']) assert.match(html, new RegExp(`id="${id}"`), id);
  for (const id of ['url', 'token', 'searches', 'save', 'test']) assert.doesNotMatch(html, new RegExp(`id="${id}"`), id);
  assert.doesNotMatch(read('extension/popup.js'), /DEFAULT_SEARCHES|readLimits|saveAll/);
});

function bg(storage, fetchImpl) {
  return loadExt(['extension/common.js', 'extension/background.js'], storage, {
    globals: { fetch: fetchImpl, importScripts: () => {} },
  });
}
function send(ext, msg) {
  return new Promise(resolve => { ext.listeners[0](msg, {}, resolve); });
}

test('background posts to the sheet with the token', { timeout: 3000 }, async () => {
  let seen;
  const ext = bg({ settings: { webAppUrl: URL, token: 'tok' } }, async (url, init) => {
    seen = { url, init };
    return { status: 200, text: async () => '{"ok":true}' };
  });
  assert.deepEqual(await send(ext, { type: 'sheet', body: { action: 'info' } }), { ok: true });
  assert.equal(seen.url, URL);
  assert.deepEqual(JSON.parse(seen.init.body), { action: 'info', token: 'tok' });
  assert.ok(seen.init.signal);
  // with cookies, a browser signed into several Google accounts gets HTTP 404 from Apps Script
  assert.equal(seen.init.credentials, 'omit');
});

test('background explains a 404 from the web app in plain words', { timeout: 3000 }, async () => {
  const ext = bg({ settings: { webAppUrl: URL, token: 'tok' } }, async () => ({ status: 404, text: async () => '<html>Sorry</html>' }));
  const r = await send(ext, { type: 'sheet', body: {} });
  assert.equal(r.ok, false);
  assert.match(r.error, /HTTP 404/);
  assert.match(r.error, /Manage deployments/);
});

test('background gives up after the timeout with a plain message', { timeout: 3000 }, async () => {
  const ext = bg({ settings: { webAppUrl: URL, token: 'tok' } }, (url, init) => new Promise((_, reject) => {
    init.signal.addEventListener('abort', () => reject(Object.assign(new Error('aborted'), { name: 'AbortError' })));
  }));
  ext.g('SHEET_TIMEOUT_MS = 20');
  assert.deepEqual(await send(ext, { type: 'sheet', body: {} }), { ok: false, error: 'The sheet did not answer within 60 s.' });
});

test('background says what to do when not connected', { timeout: 3000 }, async () => {
  const ext = bg({}, async () => { throw new Error('should not fetch'); });
  const r = await send(ext, { type: 'sheet', body: {} });
  assert.equal(r.ok, false);
  assert.match(r.error, /dashboard/i);
});

test('background reads version.json and sends nothing', { timeout: 3000 }, async () => {
  let seen;
  const ext = bg({}, async (url, init) => { seen = { url, init }; return { status: 200, text: async () => '{"sheet":2,"extension":"2.0.0"}', json: async () => ({ sheet: 2, extension: '2.0.0' }) }; });
  assert.deepEqual(await send(ext, { type: 'version' }), { sheet: 2, extension: '2.0.0' });
  assert.equal(seen.url, ext.g('VERSION_URL'));
  assert.ok(!seen.init || !seen.init.body);
});
