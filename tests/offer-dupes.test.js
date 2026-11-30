'use strict';
// One job posted on several sources is added once.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');

test('sameJobKey_ ignores legal suffixes, gender tags, case and punctuation', () => {
  const k = loadLib().g('sameJobKey_');
  assert.equal(k('Acme S.L.', 'Data Scientist (m/f/d)'), k('ACME', 'Data Scientist'));
  assert.equal(k('Acme Inc.', 'Senior Data Scientist - Pricing'), k('acme', 'Senior Data Scientist – Pricing'));
  assert.equal(k('Acme', 'Científico de Datos (H/M)'), k('Acme', 'científico de datos'));
  assert.notEqual(k('Acme', 'Data Scientist'), k('Acme', 'Data Engineer'));
  assert.equal(k('', 'Data Scientist'), '');
});

function dupLib() {
  const lib = loadLib();
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, { candidate_country: 'Georgia', target_roles: 'data-science', relocation_countries: 'Spain' });
  const add = jobs => lib.g('addJobs_')(lib.ctx, jobs);
  const job = (id, source, over) => Object.assign({ id, source, title: 'Data Scientist', company: 'Acme', location: 'Madrid', description: 'd' }, over);
  return { lib, add, job };
}

test('the same job from another source within 30 days is a duplicate', () => {
  const { add, job } = dupLib();
  assert.equal(add([job('li:1', 'LinkedIn')]).added, 1);
  const r = add([job('gh:acme:9', 'Greenhouse', { company: 'Acme S.L.', title: 'Data Scientist (m/f/d)' })]);
  assert.deepEqual([r.added, r.dupes, r.skipped], [0, 1, 0]);
});

test('two postings with the same title on one source are both kept (e.g. two cities)', () => {
  const { add, job } = dupLib();
  assert.equal(add([job('gh:acme:1', 'Greenhouse'), job('gh:acme:2', 'Greenhouse', { location: 'Barcelona' })]).added, 2);
});

test('within one batch, the second source is the duplicate', () => {
  const { add, job } = dupLib();
  const r = add([job('jobicy:1', 'Jobicy'), job('adzuna:1', 'Adzuna')]);
  assert.deepEqual([r.added, r.dupes, r.skipped], [1, 1, 0]);
});

test('an old row (over 30 days) does not block a new posting; unknown companies are never merged', () => {
  const { lib, add, job } = dupLib();
  add([job('li:1', 'LinkedIn')]);
  lib.ss.getSheetByName('Jobs').rows[1][lib.g('C')['Added'] - 1] = new Date(Date.now() - 40 * 86400000);
  assert.equal(add([job('adzuna:1', 'Adzuna')]).added, 1);
  assert.equal(add([job('a:1', 'A', { company: '' }), job('b:1', 'B', { company: '' })]).added, 2);
});
