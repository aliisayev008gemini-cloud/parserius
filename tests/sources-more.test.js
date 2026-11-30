'use strict';
// Jobgether, Relocate.me and Teamtailor.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');

const MOVER = { candidate_country: 'Georgia', target_roles: 'data-science', allowed_levels: 'middle, senior, unclear',
  relocation_countries: 'Spain', regions_include_me: 'EMEA, worldwide' };
const today = new Date().toISOString().slice(0, 10);

function lib(routes, prefs, props) {
  const l = loadLib({ routes, props });
  l.call('setup');
  l.g('saveSettings_')(l.ctx, Object.assign({}, MOVER, prefs));
  return l;
}
const rowsOf = l => { const C = l.g('C'); return l.values('Jobs').slice(1).map(r => ({ id: r[0], title: r[C['Title'] - 1], location: r[C['Location'] - 1],
  company: r[C['Company'] - 1], status: r[C['AI status'] - 1], description: r[C['Description'] - 1], url: r[C['Job URL'] - 1] })); };

test('queries: Jobgether by country, Relocate.me by relocation country', () => {
  const l = loadLib();
  const q = l.g('boardQueries_')(settingsWith(l, MOVER));
  assert.deepEqual(q.jobgether.slice(0, 2), [{ keyword: 'data scientist', location: 'spain' }, { keyword: 'data scientist', location: 'georgia' }]);
  assert.deepEqual(q.relocateme, ['spain']);
  const elsewhere = l.g('boardQueries_')(settingsWith(l, { ...MOVER, relocation_countries: 'Portugal' }));
  assert.deepEqual(elsewhere.relocateme, ['portugal']);
});

test('Jobgether: list data becomes the job; a bad location fails only its own search', () => {
  const l = lib({
    'https://jobgether.com/api/v1/jobs': url => (/locations=georgia/.test(url) ? { code: 400, body: { code: 'invalid_location' } } : { body: { jobs: [
      { id: 'g1', title: 'Data Scientist for Machine Learning Team', company: 'Smadex SLU', url: 'https://jobgether.com/offer/g1',
        location: 'Europe, European Union, EMEA, Spain', remote: 'Full Remote', contractType: 'Full time',
        experience: 'Mid-level (2-5 years)', salaryRange: '50000-60000 EUR', jobFunctions: ['Data Scientist'], postedAt: today + 'T10:00:00Z' }] } }),
  }, { sources_enabled: 'Jobgether' });
  l.call('fetchBoards');
  const [j] = rowsOf(l);
  assert.equal(j.id, 'jobgether:g1');
  assert.equal(j.location, 'Europe, European Union, EMEA, Spain (Full Remote)');
  assert.equal(j.status, 'NEW');
  assert.match(j.description, /Experience: Mid-level \(2-5 years\)\nContract: Full time[\s\S]*Salary: 50000-60000 EUR/);
  assert.match(JSON.parse(l.props.getProperty('SOURCE_HEALTH')).Jobgether, /^ok, \d of \d searches failed$/);
});

const page = posting => `<html><head><script type="application/ld+json">{"@type":"BreadcrumbList"}</script>
<script type="application/ld+json">${JSON.stringify(posting)}</script></head><body>…</body></html>`;

const RSS = `<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0" xmlns:tt="https://teamtailor.com/locations"><channel><title>Acme Spain</title><description>Open Roles</description>
<item><title>Data Scientist</title><description>&lt;p&gt;We offer &lt;b&gt;relocation support&lt;/b&gt;.&lt;/p&gt;</description>
<pubDate>Mon, 16 Nov 2026 11:56:22 +0100</pubDate><link>https://jobs.acme.es/jobs/1-data-scientist</link><remoteStatus>hybrid</remoteStatus>
<guid>g-1</guid><tt:locations><tt:location><tt:name>HQ</tt:name><tt:city>Madrid</tt:city><tt:country>Spain</tt:country></tt:location>
<tt:location><tt:name>BCN</tt:name><tt:city>Barcelona</tt:city><tt:country>Spain</tt:country></tt:location>
<tt:location><tt:name>HQ again</tt:name><tt:city>Madrid</tt:city><tt:country>Spain</tt:country></tt:location></tt:locations></item>
<item><title>Customer Support Agent</title><description>x</description><link>https://jobs.acme.es/jobs/2</link><guid>g-2</guid></item>
</channel></rss>`;

test('Teamtailor: board names and URLs are understood', () => {
  const l = loadLib();
  const r = l.g('parseCompanyBoards_')('teamtailor:Acme, https://seedtag.teamtailor.com/jobs');
  assert.deepEqual(r.boards, [{ ats: 'teamtailor', slug: 'acme' }, { ats: 'teamtailor', slug: 'seedtag' }]);
  assert.deepEqual(r.invalid, []);
});

test('Teamtailor: the RSS feed gives title, company, places, workplace and full text; old postings are kept', () => {
  const l = lib({ 'https://acme.teamtailor.com/jobs.rss': { body: RSS } }, { sources_enabled: 'CompanyBoards', company_boards: 'teamtailor:acme' });
  l.call('fetchBoards');
  const rows = rowsOf(l);
  assert.deepEqual(rows.map(r => r.id), ['tt:acme:g-1']);
  assert.equal(rows[0].company, 'Acme Spain');
  assert.equal(rows[0].location, 'Madrid, Spain / Barcelona, Spain (hybrid)');
  assert.equal(rows[0].url, 'https://jobs.acme.es/jobs/1-data-scientist');
  assert.equal(rows[0].status, 'NEW'); // posted two weeks ago, still open on the board
  assert.match(rows[0].description, /We offer relocation support\./);
});

test('Spain suggestions include Teamtailor employers', () => {
  const l = loadLib();
  const boards = l.g('companySuggestions_')(settingsWith(l, MOVER)).map(x => x.board);
  assert.ok(boards.includes('teamtailor:idealista'));
});

test('Relocate.me: only job pages in relocation countries are read, from their JobPosting data', () => {
  const l = lib({
    'https://relocate.me/sitemap-jobs.xml': { body: `<?xml version="1.0"?><urlset>
      <url><loc>https://relocate.me/spain/barcelona/acme/data-scientist-10400</loc></url>
      <url><loc>https://relocate.me/spain/madrid/beta/office-manager-10401</loc></url>
      <url><loc>https://relocate.me/netherlands/amsterdam/gamma/data-scientist-10402</loc></url></urlset>` },
    'https://relocate.me/spain/barcelona/acme/data-scientist-10400': { body: page({ '@type': 'JobPosting', title: 'Data Scientist',
      description: '<p>Relocation package and visa support.</p>', datePosted: today, hiringOrganization: { name: 'Acme' },
      jobLocation: { '@type': 'Place', address: { addressLocality: 'Barcelona', addressCountry: 'Spain' } } }) },
    'https://relocate.me/spain/madrid/beta/office-manager-10401': { body: page({ '@type': 'JobPosting', title: 'Office Manager', datePosted: today,
      jobLocation: { address: { addressLocality: 'Madrid', addressCountry: 'Spain' } } }) },
  }, { sources_enabled: 'RelocateMe' });
  l.call('fetchBoards');
  const rows = rowsOf(l);
  assert.deepEqual(rows.map(r => r.id), ['relocateme:10400']);
  assert.equal(rows[0].location, 'Barcelona, Spain');
  assert.equal(rows[0].company, 'Acme');
  assert.match(rows[0].description, /Relocation package and visa support/);
  assert.ok(!l.fetches.some(f => f.url.includes('netherlands')));
});

test('upgrade: the previous default source list gets the newest sources', () => {
  const l = loadLib({ sheets: { Settings: [['Key', 'Value', 'What it does'],
    ['sources_enabled', 'Remotive,RemoteOK,WeWorkRemotely,Himalayas,Jobicy,Adzuna,CompanyBoards', '']] }, props: { SOURCES_SCHEMA: '3' } });
  assert.equal(l.g('migrate_')(l.ctx).sourcesAdded, true);
  assert.match(l.g('getSettings_')(l.ctx).sources_enabled, /Jobgether.*RelocateMe/);
});
