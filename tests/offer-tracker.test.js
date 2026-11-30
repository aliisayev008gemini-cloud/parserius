'use strict';
// Application tracker: status dates, follow-ups, hand edits in the sheet.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');

function trackerLib() {
  const lib = loadLib();
  lib.call('setup');
  const C = lib.g('C');
  const add = over => {
    const row = lib.g('COLS').map(() => '');
    const vals = Object.assign({ 'Title': 'Data Scientist', 'Company': 'Acme', 'AI status': 'MATCH' }, over);
    Object.keys(vals).forEach(k => { row[C[k] - 1] = vals[k]; });
    lib.ss.getSheetByName('Jobs').appendRow(row);
  };
  return { lib, C, add, cell: (id, col) => lib.values('Jobs').find(r => r[0] === id)[C[col] - 1] };
}
const daysAgo = n => new Date(Date.now() - n * 86400000);

test('changing My status stamps Status date; the same status again does not', () => {
  const { lib, add, cell } = trackerLib();
  add({ 'ID': 'a' });
  assert.equal(lib.g('apiUpdateJob_')({ id: 'a', myStatus: 'applied' }, lib.ctx).ok, true);
  const first = cell('a', 'Status date');
  assert.ok(first instanceof Date);
  lib.ss.getSheetByName('Jobs').rows[1][lib.g('C')['Status date'] - 1] = daysAgo(3);
  lib.g('apiUpdateJob_')({ id: 'a', myStatus: 'applied' }, lib.ctx);
  assert.ok(Date.now() - cell('a', 'Status date').getTime() > 2 * 86400000);
  lib.g('apiUpdateJob_')({ id: 'a', notes: 'x' }, lib.ctx);
  assert.ok(Date.now() - cell('a', 'Status date').getTime() > 2 * 86400000);
});

test('applications: counts, and applied jobs waiting longer than follow_up_days, oldest first', () => {
  const { lib, add } = trackerLib();
  add({ 'ID': 'old', 'My status': 'applied', 'Status date': daysAgo(12) });
  add({ 'ID': 'mid', 'My status': 'applied', 'Status date': daysAgo(8) });
  add({ 'ID': 'new', 'My status': 'applied', 'Status date': daysAgo(2) });
  add({ 'ID': 'nodate', 'My status': 'applied' });
  add({ 'ID': 'iv', 'My status': 'interview', 'Status date': daysAgo(20) });
  add({ 'ID': 'off', 'My status': 'offer' });
  const r = lib.g('apiApplications_')({}, lib.ctx);
  assert.deepEqual(r.counts, { applied: 4, interview: 1, offer: 1, rejected: 0 });
  assert.deepEqual(r.followUps.map(j => j.id), ['old', 'mid']);
  assert.equal(r.followUpDays, 7);
  lib.g('saveSettings_')(lib.ctx, { follow_up_days: '10' });
  assert.deepEqual(lib.g('apiApplications_')({}, lib.ctx).followUps.map(j => j.id), ['old']);
});

test('followedUp restarts the clock and notes it', () => {
  const { lib, add, cell } = trackerLib();
  add({ 'ID': 'a', 'My status': 'applied', 'Status date': daysAgo(9), 'Notes': 'Sent via site' });
  assert.equal(lib.g('apiUpdateJob_')({ id: 'a', followedUp: true }, lib.ctx).ok, true);
  assert.ok(Date.now() - cell('a', 'Status date').getTime() < 60000);
  assert.match(cell('a', 'Notes'), /^Sent via site\nFollowed up on \d{4}-\d{2}-\d{2}$/);
  assert.deepEqual(lib.g('apiApplications_')({}, lib.ctx).followUps, []);
});

test('editing My status in the sheet stamps Status date (onEdit)', () => {
  const { lib, C, add, cell } = trackerLib();
  add({ 'ID': 'a' });
  add({ 'ID': 'b' });
  const sheet = lib.ss.getSheetByName('Jobs');
  const ev = (col, row, lastRow, name) => ({ range: {
    getSheet: () => (name ? { getName: () => name } : sheet), getColumn: () => col, getLastColumn: () => col,
    getRow: () => row, getLastRow: () => lastRow || row } });
  lib.g('onEdit')(ev(C['Notes'], 2));
  assert.equal(cell('a', 'Status date'), '');
  lib.g('onEdit')(ev(C['My status'], 2, 3));
  assert.ok(cell('a', 'Status date') instanceof Date);
  assert.ok(cell('b', 'Status date') instanceof Date);
  lib.g('onEdit')(ev(C['My status'], 2, 2, 'Settings')); // other tabs are ignored
  lib.g('onEdit')(undefined); // never throws
});
