'use strict';
// Daily email digest of new matches.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');

function digestLib(settings) {
  const lib = loadLib();
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, Object.assign({ digest_email: 'me@example.org', digest_hour: '8' }, settings));
  const C = lib.g('C');
  const add = over => {
    const row = lib.g('COLS').map(() => '');
    const vals = Object.assign({ 'Title': 'Data Scientist', 'Company': 'Acme', 'Location': 'Madrid', 'AI status': 'MATCH', 'Added': new Date() }, over);
    Object.keys(vals).forEach(k => { row[C[k] - 1] = vals[k]; });
    lib.ss.getSheetByName('Jobs').appendRow(row);
  };
  return { lib, add, send: now => lib.g('maybeSendDigest_')(lib.ctx, now) };
}
const at = hour => { const d = new Date(); d.setUTCHours(hour, 0, 0, 0); return d; }; // the test sheet is in UTC

test('sends new open matches once a day after the hour, best fit first', () => {
  const { lib, add, send } = digestLib();
  add({ 'ID': 'a', 'Score': 60, 'Job URL': 'https://x/a' });
  add({ 'ID': 'b', 'Score': 91, 'Company': 'Beta', 'Eligible': 'relocate', 'Evidence': 'Spain · visa offered: "We sponsor"', 'Salary': '50000 EUR/year' });
  add({ 'ID': 'c', 'Score': 99, 'My status': 'skip' }); // closed
  add({ 'ID': 'd', 'AI status': 'CHECKED' });
  assert.equal(send(at(7)), false); // too early
  assert.equal(lib.mails.length, 0);
  assert.equal(send(at(9)), true);
  assert.equal(lib.mails.length, 1);
  const m = lib.mails[0];
  assert.equal(m.to, 'me@example.org');
  assert.equal(m.subject, 'Parserius: 2 new matches');
  assert.ok(m.body.indexOf('[Fit 91] Data Scientist · Beta') < m.body.indexOf('[Fit 60] Data Scientist · Acme'));
  assert.match(m.body, /Relocation: Spain · visa offered: "We sponsor"/);
  assert.match(m.body, /50000 EUR\/year/);
  assert.match(m.body, /https:\/\/x\/a/);
  assert.equal(send(at(10)), false); // already sent today
  assert.equal(lib.mails.length, 1);
});

test('next day: only matches added since the last digest; nothing new means no email', () => {
  const { lib, add, send } = digestLib();
  add({ 'ID': 'a', 'Added': new Date(Date.now() - 3 * 86400000) });
  lib.props.setProperty('DIGEST_SINCE', new Date(Date.now() - 2 * 86400000).toISOString()); // last digest: two days ago
  assert.equal(send(at(23)), false);
  assert.equal(lib.mails.length, 0);
  add({ 'ID': 'b' });
  lib.props.deleteProperty('DIGEST_DAY');
  assert.equal(send(at(23)), true);
  assert.equal(lib.mails[0].subject, 'Parserius: 1 new match');
});

test('off when digest_email is empty', () => {
  const { lib, add, send } = digestLib({ digest_email: '' });
  add({ 'ID': 'a' });
  assert.equal(send(at(12)), false);
  assert.equal(lib.mails.length, 0);
});

test('mentions applications waiting for a follow-up', () => {
  const { lib, add, send } = digestLib();
  add({ 'ID': 'a' });
  add({ 'ID': 'old', 'My status': 'applied', 'Status date': new Date(Date.now() - 10 * 86400000) });
  send(at(9));
  assert.match(lib.mails[0].body, /1 application waiting for a follow-up/);
});

test('processNewJobs sends the digest; a mail failure is logged, not thrown', () => {
  const { lib, add } = digestLib({ digest_hour: '0' });
  lib.props.setProperty('OPENROUTER_KEY', 'sk-or-x');
  lib.g('saveSettings_')(lib.ctx, { candidate_country: 'Georgia', target_roles: 'data-science' });
  add({ 'ID': 'a' });
  lib.call('processNewJobs');
  assert.equal(lib.mails.length, 1);

  const lib2 = digestLib({ digest_hour: '0' }).lib;
  lib2.props.setProperty('OPENROUTER_KEY', 'sk-or-x');
  lib2.g('saveSettings_')(lib2.ctx, { candidate_country: 'Georgia', target_roles: 'data-science' });
  lib2.ctx.mail = { sendEmail: () => { throw new Error('Authorization required'); } };
  const row = lib2.g('COLS').map(() => '');
  row[0] = 'x'; row[lib2.g('C')['Title'] - 1] = 'DS'; row[lib2.g('C')['AI status'] - 1] = 'MATCH'; row[lib2.g('C')['Added'] - 1] = new Date();
  lib2.ss.getSheetByName('Jobs').appendRow(row);
  lib2.g('processNewJobs')(lib2.ctx);
  assert.ok(lib2.values('Log').some(r => /Could not send: Authorization required/.test(r[2])));
});

test('savePreferences validates the digest settings', () => {
  const lib = loadLib();
  lib.call('setup');
  const save = settings => lib.g('apiSavePreferences_')({ settings }, lib.ctx);
  assert.equal(save({ digest_email: 'not-an-email' }).field, 'digest_email');
  assert.equal(save({ digest_hour: '25' }).field, 'digest_hour');
  assert.equal(save({ digest_email: 'me@example.org', digest_hour: '7' }).ok, true);
  assert.equal(save({ digest_email: '' }).ok, true);
});
