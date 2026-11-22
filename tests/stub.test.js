'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { loadLib, ROOT } = require('./helpers/gas');

const read = p => fs.readFileSync(path.join(ROOT, p), 'utf8');
const json = p => JSON.parse(read(p));
const ENTRY_POINTS = ['onOpen', 'doGet', 'doPost', 'setup', 'setApiKey', 'testOpenRouter', 'installTriggers', 'removeTriggers',
  'fetchBoards', 'processNewJobs', 'retryErrors', 'reapplyRules', 'showConnectCode', 'runOnce'];
const URL = 'https://script.google.com/macros/s/AbC123/exec';

test('makeConnectCode_ packs URL and token', () => {
  const lib = loadLib();
  const code = lib.g('makeConnectCode_')(URL, 'tok123');
  assert.match(code, /^PRS1\.[A-Za-z0-9_-]+=*$/);
  const raw = Buffer.from(code.slice(5).replace(/-/g, '+').replace(/_/g, '/'), 'base64').toString('utf8');
  assert.deepEqual(JSON.parse(raw), { u: URL, t: 'tok123' });
});

test('stub defines every library entry point', () => {
  const stub = read('apps-script/Stub.gs');
  const lib = loadLib();
  for (const n of ENTRY_POINTS) {
    assert.match(stub, new RegExp(`function ${n}\\(`), n);
    assert.match(stub, new RegExp(`Parserius\\.${n}\\(`), n);
    assert.equal(typeof lib.g(n), 'function', n);
  }
  assert.match(stub, /__parserius: true/);
});

test('stub manifest depends on the Parserius library', () => {
  const m = json('apps-script/stub-appsscript.json');
  assert.equal(m.runtimeVersion, 'V8');
  assert.equal(m.dependencies.libraries[0].userSymbol, 'Parserius');
  assert.deepEqual(m.webapp, { executeAs: 'USER_DEPLOYING', access: 'ANYONE_ANONYMOUS' });
});

test('version.json matches code and manifest', () => {
  const lib = loadLib();
  assert.equal(json('version.json').sheet, lib.g('CODE_VERSION'));
  assert.equal(json('version.json').extension, json('extension/manifest.json').version);
  assert.equal(json('extension/manifest.json').version, '2.0.0');
});

test('menu offers "Connect extension" instead of the old token alert', () => {
  const lib = loadLib();
  assert.equal(typeof lib.g('showConnectCode'), 'function');
  assert.throws(() => lib.g('showToken'));
});

test('showConnectCode uses the deployed URL and shows the code', () => {
  const lib = loadLib({ props: { EXT_TOKEN: 'tok123' }, serviceUrl: URL });
  lib.call('setup');
  lib.call('showConnectCode');
  const d = lib.ui.dialogs.at(-1);
  assert.match(d.html.getContent(), new RegExp(lib.g('makeConnectCode_')(URL, 'tok123').replace(/[.*+?^${}()|[\]\\]/g, '\\$&')));
  assert.equal(lib.props.getProperty('WEB_APP_URL'), URL);
});

test('showConnectCode asks for the URL when it cannot read it, and validates it', () => {
  const lib = loadLib({ props: { EXT_TOKEN: 'tok123' }, serviceUrl: 'https://script.google.com/macros/s/AbC123/dev' });
  lib.call('setup');
  lib.ui.promptAnswers.push('https://example.com/nope');
  lib.call('showConnectCode');
  assert.match(lib.ui.alerts.at(-1), /not a web app URL/);
  assert.equal(lib.ui.dialogs.length, 0);
  lib.ui.promptAnswers.push(' ' + URL + ' ');
  lib.call('showConnectCode');
  assert.equal(lib.ui.dialogs.length, 1);
  assert.equal(lib.props.getProperty('WEB_APP_URL'), URL);
  lib.call('showConnectCode'); // remembered: no prompt needed
  assert.equal(lib.ui.dialogs.length, 2);
});
