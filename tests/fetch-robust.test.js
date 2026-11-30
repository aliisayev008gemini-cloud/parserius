'use strict';
// Fetching that survives big company boards and Apps Script's time limit, and revives jobs that
// were skipped before the preferences changed.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib } = require('./helpers/gas');

const PREFS = { candidate_country: 'Georgia', target_roles: 'data-science', relocation_countries: 'Spain',
  sources_enabled: 'CompanyBoards' };
const today = new Date().toISOString().slice(0, 10);
const isoDaysAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

function lib(routes, prefs) {
  const l = loadLib({ routes });
  l.call('setup');
  l.g('saveSettings_')(l.ctx, Object.assign({}, PREFS, prefs));
  return l;
}

test('Greenhouse: the list is fetched without descriptions; only kept titles are fetched in full', () => {
  const l = lib({
    'https://boards-api.greenhouse.io/v1/boards/acme/jobs': url => {
      if (/\/jobs\/1$/.test(url)) return { body: { id: 1, title: 'Data Scientist', content: '&lt;p&gt;We sponsor visas&lt;/p&gt;' } };
      if (/\/jobs\/\d+$/.test(url)) return { code: 500, body: 'should not be asked' };
      assert.ok(!/content=true/.test(url), 'list without content');
      return { body: { jobs: [
        { id: 1, title: 'Data Scientist', company_name: 'Acme', location: { name: 'Madrid' }, absolute_url: 'https://gh/1', first_published: today },
        { id: 2, title: 'Office Manager', company_name: 'Acme', location: { name: 'Madrid' }, absolute_url: 'https://gh/2' }] } };
    },
  }, { company_boards: 'greenhouse:acme' });
  l.call('fetchBoards');
  const C = l.g('C');
  const rows = l.values('Jobs').slice(1);
  assert.equal(rows.length, 1);
  assert.match(rows[0][C['Description'] - 1], /We sponsor visas/);
  assert.equal(l.fetches.filter(f => /\/jobs\/\d+$/.test(f.url)).length, 1);
});

test('each source is saved as soon as it is fetched (a later timeout keeps earlier sources)', () => {
  let savedBeforeBoards = null;
  const l = lib({
    'https://jobicy.com/api/jobs': { body: { jobs: [{ id: 5, url: 'u', jobTitle: 'Data Scientist', companyName: 'J', jobGeo: 'Spain', pubDate: today, jobDescription: 'd' }] } },
    'https://boards-api.greenhouse.io/': () => {
      // Apps Script can kill the run here; what is in the sheet by now is what survives
      savedBeforeBoards = l.values('Jobs').slice(1).some(r => r[0] === 'jobicy:5');
      return { body: { jobs: [] } };
    },
  }, { sources_enabled: 'Jobicy,CompanyBoards', company_boards: 'greenhouse:acme' });
  l.call('fetchBoards');
  assert.equal(savedBeforeBoards, true);
});

test('company boards stop at the time budget and continue from there on the next run', () => {
  const boards = ['a', 'b', 'c', 'd'];
  const seen = [];
  const routes = {};
  boards.forEach(b => {
    routes[`https://boards-api.greenhouse.io/v1/boards/${b}/jobs`] = () => { seen.push(b); return { body: { jobs: [] } }; };
  });
  const l = lib(routes, { company_boards: boards.map(b => 'greenhouse:' + b).join(', ') });
  let clock = 0;
  l.ctx.now = () => clock;
  // each board "takes" 100 s; the budget for one run is 240 s
  Object.keys(routes).forEach(k => { const f = routes[k]; l.routes[k] = url => { clock += 100000; return f(url); }; });
  l.g('fetchBoards')(l.ctx);
  assert.deepEqual(seen, ['a', 'b', 'c']);
  assert.match(JSON.parse(l.props.getProperty('SOURCE_HEALTH')).CompanyBoards, /1 board left for the next run/);
  clock = 0;
  l.g('fetchBoards')(l.ctx);
  assert.deepEqual(seen.slice(3), ['d', 'a', 'b']);
});

test('the fetch log explains why jobs were skipped', () => {
  const l = lib({
    'https://jobicy.com/api/jobs': { body: { jobs: [
      { id: 1, url: 'u', jobTitle: 'Data Scientist', companyName: 'A', jobGeo: 'Spain', pubDate: isoDaysAgo(30), jobDescription: 'd' },
      { id: 2, url: 'u', jobTitle: 'Senior Data Scientist', companyName: 'B', jobGeo: 'Spain', pubDate: today, jobDescription: 'd' },
      { id: 3, url: 'u', jobTitle: 'Accountant', companyName: 'C', jobGeo: 'Spain', pubDate: today, jobDescription: 'd' }] } },
  }, { sources_enabled: 'Jobicy' });
  l.call('fetchBoards');
  const line = l.values('Log').map(r => r[2]).find(m => /pre-skipped/.test(m));
  assert.match(line, /pre-skipped 3 \(too old 1, level 1, not your role 1\)/);
});

test('a job skipped by the free rules comes back when it passes after a preferences change', () => {
  const posting = { id: 7, url: 'u', jobTitle: 'Senior Data Scientist', companyName: 'A', jobGeo: 'Spain', pubDate: today, jobDescription: 'Full text' };
  const l = lib({ 'https://jobicy.com/api/jobs': { body: { jobs: [posting] } } }, { sources_enabled: 'Jobicy' });
  l.call('fetchBoards');
  const C = l.g('C');
  let row = l.values('Jobs')[1];
  assert.equal(row[C['AI status'] - 1], 'SKIPPED');
  assert.equal(row[C['Description'] - 1], '');
  l.g('saveSettings_')(l.ctx, { allowed_levels: 'middle, senior, unclear' });
  l.call('fetchBoards');
  const rows = l.values('Jobs').slice(1);
  assert.equal(rows.length, 1);
  row = rows[0];
  assert.equal(row[C['AI status'] - 1], 'NEW');
  assert.equal(row[C['Reason'] - 1], '');
  assert.equal(row[C['Description'] - 1], 'Full text');
  assert.match(l.values('Log').map(r => r[2]).join('\n'), /revived 1/);
});

test('a skipped job you marked yourself is not revived', () => {
  const posting = { id: 7, url: 'u', jobTitle: 'Senior Data Scientist', companyName: 'A', jobGeo: 'Spain', pubDate: today, jobDescription: 'x' };
  const l = lib({ 'https://jobicy.com/api/jobs': { body: { jobs: [posting] } } }, { sources_enabled: 'Jobicy' });
  l.call('fetchBoards');
  const C = l.g('C');
  l.ss.getSheetByName('Jobs').rows[1][C['My status'] - 1] = 'skip';
  l.g('saveSettings_')(l.ctx, { allowed_levels: 'middle, senior, unclear' });
  l.call('fetchBoards');
  assert.equal(l.values('Jobs')[1][C['AI status'] - 1], 'SKIPPED');
});
