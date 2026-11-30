'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadExt } = require('./helpers/ext');
const { loadLib, settingsWith } = require('./helpers/gas');
const { AUTHOR } = require('./fixtures/jobs');

const COMMON = ['extension/common.js'];
const URL = 'https://script.google.com/macros/s/AbC123/exec';

// The rules the sheet would send for the original user (generated from their preferences).
const lib = loadLib();
const GEN_AUTHOR_RULES = lib.g('generateRules_')(settingsWith(lib, AUTHOR));

test('cardSkipReason uses sheet order: allow and priority before deny', () => {
  const ext = loadExt(COMMON);
  const r = ext.g('compileRules')(GEN_AUTHOR_RULES, 7);
  const skip = c => ext.g('cardSkipReason')(c, r);
  assert.equal(skip({ title: 'Platform Engineer', location: 'USA or Worldwide', posted: '1 day ago' }), '');
  assert.equal(skip({ title: 'Platform Engineer', location: 'USA', posted: '1 day ago' }), 'location excluded');
  assert.equal(skip({ title: 'SRE', location: 'Nicosia, Cyprus', posted: '' }), '');
  assert.equal(skip({ title: 'Senior SRE', location: 'Worldwide', posted: '' }), 'title level excluded');
  assert.equal(skip({ title: 'Frontend Developer', location: 'Worldwide', posted: '' }), 'title not target role');
  assert.equal(skip({ title: 'SRE', location: 'Berlin (Hybrid)', posted: '' }), 'not remote');
  assert.equal(skip({ title: 'SRE', location: 'Worldwide', posted: '9 days ago' }), 'too old');
});

test('broken include rule falls back to the default, not skip-everything', () => {
  const ext = loadExt(COMMON);
  const r = ext.g('compileRules')({ ...GEN_AUTHOR_RULES, title_include: '(', location_deny: '[' }, 7);
  assert.equal(ext.g('cardSkipReason')({ title: 'DevOps Engineer', location: 'USA', posted: '' }, r), '');
  assert.equal(r.locationDeny.test('anything'), false);
});

test('getRules caches the sheet answer and falls back to the cache', async () => {
  const ext = loadExt(COMMON);
  const ok = async () => ({ ok: true, rules: GEN_AUTHOR_RULES, maxAgeDays: 5 });
  const r1 = await ext.g('getRules')(ok);
  assert.equal(r1.maxAgeDays, 5);
  assert.equal(ext.storage.rulesCache.maxAgeDays, 5);
  assert.ok(ext.storage.rulesCache.at > 0);
  const r2 = await ext.g('getRules')(async () => { throw new Error('offline'); });
  assert.equal(r2.maxAgeDays, 5);
  assert.equal(r2.titleInclude.test('Kubernetes Engineer'), true);
});

test('getRules without sheet or cache uses the built-in defaults', async () => {
  const ext = loadExt(COMMON);
  const r = await ext.g('getRules')(async () => ({ ok: false, error: 'bad token' }));
  assert.equal(r, ext.g('DEFAULT_RULES'));
});

test('connect code round-trips from the sheet to the extension', () => {
  const ext = loadExt(COMMON);
  const code = lib.g('makeConnectCode_')(URL, 'tok123');
  assert.deepEqual(ext.g('parseConnectCode')(code), { webAppUrl: URL, token: 'tok123' });
  assert.deepEqual(ext.g('parseConnectCode')('  ' + code.replace(/=+$/, '') + '\n'), { webAppUrl: URL, token: 'tok123' });
});

test('parseConnectCode rejects junk', () => {
  const ext = loadExt(COMMON);
  const p = ext.g('parseConnectCode');
  for (const bad of ['', 'hello', 'PRS1.!!!', 'PRS1.' + Buffer.from('{"u":"https://evil.example/exec","t":"x"}').toString('base64url'), 'PRS1.' + Buffer.from('{"u":"' + URL + '"}').toString('base64url')]) {
    assert.throws(() => p(bad), /That is not a Parserius connect code\./, bad);
  }
});

test('compareVersions', () => {
  const ext = loadExt(COMMON);
  const cv = ext.g('compareVersions');
  assert.equal(cv('2.0.0', '2.1.0'), -1);
  assert.equal(cv('10.0.0', '9.9.9'), 1);
  assert.equal(cv('2.0', '2.0.0'), 0);
  assert.equal(cv(2, '2'), 0);
  assert.equal(ext.g('EXPECTED_SHEET_VERSION'), 3);
  assert.match(ext.g('VERSION_URL'), /^https:\/\/raw\.githubusercontent\.com\/.+\/version\.json$/);
});

test('saved searches are kept; a just-connected install has none and stays empty', async () => {
  const saved = [{ label: 'Mine', url: 'https://www.linkedin.com/jobs/search-results/?keywords=x' }];
  const old = loadExt(COMMON, { settings: { webAppUrl: URL, token: 't', searches: saved } });
  assert.deepEqual((await old.g('getSettings')()).searches, saved);
  const fresh = loadExt(COMMON, { settings: { webAppUrl: URL, token: 't' } });
  assert.deepEqual((await fresh.g('getSettings')()).searches, []);
  assert.equal(fresh.storage.settings.searches, undefined);
  const cleared = loadExt(COMMON, { settings: { webAppUrl: URL, token: 't', searches: [] } });
  assert.deepEqual((await cleared.g('getSettings')()).searches, []);
});

test('Google Workspace web app URLs are accepted', () => {
  const ext = loadExt(COMMON);
  const ws = 'https://script.google.com/a/macros/example.org/s/AbC123/exec';
  assert.deepEqual(ext.g('parseConnectCode')(lib.g('makeConnectCode_')(ws, 'tok')), { webAppUrl: ws, token: 'tok' });
  assert.equal(ext.g('WEB_APP_URL_RE').test('https://script.google.com/a/macros/example.org/s/AbC123/dev'), false);
});

test('defaultSearches builds worldwide URLs, one per family', () => {
  const ext = loadExt(COMMON);
  const r = ext.g('defaultSearches')([{ label: 'Backend', linkedin: '"backend engineer"' }, { label: 'SRE', linkedin: 'SRE' }]);
  assert.deepEqual(r, [
    { label: 'Backend', url: 'https://www.linkedin.com/jobs/search-results/?keywords=%22backend%20engineer%22&geoId=92000000&f_TPR=r604800' },
    { label: 'SRE', url: 'https://www.linkedin.com/jobs/search-results/?keywords=SRE&geoId=92000000&f_TPR=r604800' },
  ]);
});

test('RULES constant is gone; DEFAULT_RULES replaces it', () => {
  const ext = loadExt(COMMON);
  assert.throws(() => ext.g('RULES'));
  assert.equal(ext.g('DEFAULT_RULES').titleInclude.test('DevOps Engineer'), true);
});
