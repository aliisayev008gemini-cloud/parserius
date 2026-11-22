'use strict';
// Job titles, companies, letters and log lines come from the web. On an extension page, inserting them
// as HTML could run script with access to the token. So dashboard code never builds innerHTML from data.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { ROOT } = require('./helpers/gas');

const dashFiles = () => ['extension/dashboard.js']
  .concat(fs.readdirSync(path.join(ROOT, 'extension', 'dash')).filter(f => f.endsWith('.js')).map(f => 'extension/dash/' + f));

test('dashboard files exist', () => {
  for (const f of ['extension/dashboard.html', 'extension/dashboard.css', 'extension/dashboard.js', 'extension/dash/util.js', 'extension/dash/connection.js']) {
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
  }
});

test('every section file is loaded by dashboard.html and registers itself', () => {
  const html = fs.readFileSync(path.join(ROOT, 'extension', 'dashboard.html'), 'utf8');
  const expected = ['connection', 'matches', 'jobs', 'preferences', 'cv', 'linkedin', 'log'];
  for (const id of expected) {
    const f = `extension/dash/${id}.js`;
    assert.ok(fs.existsSync(path.join(ROOT, f)), f);
    assert.match(html, new RegExp(`<script src="dash/${id}\\.js"></script>`), id);
    assert.match(fs.readFileSync(path.join(ROOT, f), 'utf8'), new RegExp(`window\\.Sections(\\.${id}|\\['${id}'\\])\\s*=`), id);
  }
});

test('no interpolated innerHTML / outerHTML / insertAdjacentHTML in dashboard code', () => {
  for (const f of dashFiles()) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    assert.doesNotMatch(src, /(innerHTML|outerHTML)\s*[+]?=\s*[^;]*(\$\{|\+\s*\w)/, f);
    assert.doesNotMatch(src, /insertAdjacentHTML|document\.write/, f);
  }
});

test('dashboard.html has no inline script (MV3 blocks it)', () => {
  const html = fs.readFileSync(path.join(ROOT, 'extension', 'dashboard.html'), 'utf8');
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/);
  assert.doesNotMatch(html, /\son[a-z]+=/);
});
