'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadExt } = require('./helpers/ext');

const u = loadExt(['extension/common.js', 'extension/dash/util.js']);

test('escapeHtml', () => {
  assert.equal(u.g('escapeHtml')(`<img src=x onerror="a">&'`), '&lt;img src=x onerror=&quot;a&quot;&gt;&amp;&#39;');
  assert.equal(u.g('escapeHtml')(null), '');
  assert.equal(u.g('escapeHtml')(42), '42');
});

test('checkCompat flags old sheet code that answers like an add', () => {
  const cc = u.g('checkCompat');
  const old = cc({ ok: true, added: 0, skipped: 0, dupes: 0 });
  assert.equal(old.ok, false);
  assert.equal(old.message, 'Your sheet code is out of date. Update it (see Connection) — the dashboard needs version 3.');
  assert.equal(cc({ ok: true, version: 1 }).ok, false);
  assert.equal(cc({ ok: true, version: 2 }).ok, false);
  assert.equal(cc({ ok: true, version: 3 }).ok, true);
  assert.equal(cc({ ok: true, version: 4 }).ok, true);
  assert.deepEqual(cc({ ok: false, error: 'bad token' }), { ok: false, message: 'bad token' });
  assert.equal(cc(undefined).ok, false);
});

test('checklist order and done flags', () => {
  const bc = u.g('buildChecklist');
  const none = bc(null, {});
  assert.deepEqual(none.map(x => x.id), ['connect', 'key', 'models', 'cv', 'prefs', 'schedule']);
  assert.ok(none.every(x => !x.done && x.label));
  const info = { ok: true, version: 3, keySet: true, prefsComplete: true, schedule: false };
  const some = bc(info, { webAppUrl: 'u', token: 't', modelsTested: true, cvSaved: false });
  assert.deepEqual(some.map(x => x.done), [true, true, true, false, true, false]);
  assert.equal(bc({ ok: false }, { webAppUrl: 'u', token: 't' })[0].done, false);
});

test('safeUrl keeps only http(s) links', () => {
  const s = u.g('safeUrl');
  assert.equal(s('https://example.com/job/1'), 'https://example.com/job/1');
  assert.equal(s('http://x.y'), 'http://x.y');
  assert.equal(s('javascript:alert(1)'), '');
  assert.equal(s(' JAVASCRIPT:alert(1)'), '');
  assert.equal(s('data:text/html,<b>'), '');
  assert.equal(s('/relative'), '');
  assert.equal(s(null), '');
});

test('fmtMoney and fmtAgo', () => {
  assert.equal(u.g('fmtMoney')(0.123), '$0.12');
  assert.equal(u.g('fmtMoney')(undefined), '$0.00');
  const now = Date.now();
  assert.equal(u.g('fmtAgo')(new Date(now - 20 * 1000).toISOString()), 'just now');
  assert.equal(u.g('fmtAgo')(new Date(now - 5 * 60000).toISOString()), '5 min ago');
  assert.equal(u.g('fmtAgo')(new Date(now - 2 * 3600000).toISOString()), '2 h ago');
  assert.equal(u.g('fmtAgo')(new Date(now - 3 * 86400000).toISOString()), '3 d ago');
  assert.equal(u.g('fmtAgo')(''), '—');
  assert.equal(u.g('fmtAgo')('nonsense'), '—');
});

test('clampLimits keeps limits in range and pairs in order (old popup rules)', () => {
  const r = u.g('clampLimits')({ jpsMin: '70', jpsMax: '40', maxMin: '-5', brMin: '10', brMax: '25', spd: '999', jpd: 'abc',
    hFrom: '0', hTo: '24', auto: true, maxPages: '3', newest: false, stopNew: true });
  assert.deepEqual(r, {
    jobsPerSession: [40, 70], maxSessionMinutes: 0, breakBetweenSessionsMin: [10, 25], sessionsPerDay: 50, dailyJobCap: 1,
    activeHours: [0, 24], autoContinue: true, maxPagesPerSearch: 3, newestFirst: false, stopWhenNothingNew: true,
  });
});
