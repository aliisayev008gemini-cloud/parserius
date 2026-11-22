'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { readAllLib, libFiles, runAlone } = require('./helpers/gas');

test('library never touches shared Apps Script storage', () => {
  const src = readAllLib()
    .replace(/function defaultCtx_\(\)\s*\{[\s\S]*?\n\}/, '')
    .replace(/\/\*[\s\S]*?\*\//g, '')          // block comments
    .replace(/^\s*\/\/.*$/gm, '');             // line comments
  assert.doesNotMatch(src, /\b(PropertiesService|ScriptApp|LockService)\b|SpreadsheetApp\.get(Active|Ui)/);
});

test('library has the expected files', () => {
  const names = libFiles().map(f => f.replace(/^.*[\\/]/, ''));
  for (const n of ['core.gs', 'settings.gs', 'rules.gs', 'ai.gs', 'boards.gs', 'jobs.gs', 'api.gs', 'menu.gs']) assert.ok(names.includes(n), n);
});

test('no load-time cross-file references', () => {
  for (const f of libFiles()) assert.doesNotThrow(() => runAlone(f), f);
});
