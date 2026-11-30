'use strict';
// Jobgether, InfoJobs and Relocate.me.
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

test('queries: Jobgether by country, InfoJobs only for Spain, Relocate.me by relocation country', () => {
  const l = loadLib();
  const q = l.g('boardQueries_')(settingsWith(l, MOVER));
  assert.deepEqual(q.jobgether.slice(0, 2), [{ keyword: 'data scientist', location: 'spain' }, { keyword: 'data scientist', location: 'georgia' }]);
  assert.deepEqual(q.infojobs, ['data scientist', 'machine learning', 'data science']);
  assert.deepEqual(q.relocateme, ['spain']);
  const elsewhere = l.g('boardQueries_')(settingsWith(l, { ...MOVER, relocation_countries: 'Portugal' }));
  assert.deepEqual(elsewhere.infojobs, []);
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

test('InfoJobs: needs an app; with one, it searches, fetches full text for kept titles and sends Basic auth', () => {
  let l = lib({}, { sources_enabled: 'InfoJobs' });
  l.call('fetchBoards');
  assert.match(JSON.parse(l.props.getProperty('SOURCE_HEALTH')).InfoJobs, /^skipped: no InfoJobs app/);

  const routes = {
    'https://api.infojobs.net/api/9/offer/abc': { body: { description: 'Buscamos un/a científico de datos.', minRequirements: 'Python, SQL', desiredRequirements: 'Spark' } },
    'https://api.infojobs.net/api/9/offer?': { body: { offers: [
      { id: 'abc', title: 'Científico de Datos', city: 'Madrid', province: { id: 33, value: 'Madrid' }, link: 'https://www.infojobs.net/x/of-iabc',
        author: { name: 'Acme Analytics' }, published: today + 'T08:00:00.000Z', teleworking: { id: 2, value: 'Híbrido' }, salaryDescription: '40.000€ - 50.000€ Bruto/año' },
      { id: 'zzz', title: 'Camarero/a', city: 'Madrid', province: { value: 'Madrid' }, author: { name: 'Bar' } }] } },
  };
  l = lib(routes, { sources_enabled: 'InfoJobs', max_age_days: '30' }, { INFOJOBS_CLIENT_ID: 'clientid123', INFOJOBS_CLIENT_SECRET: 'secretsecret' });
  l.call('fetchBoards');
  const rows = rowsOf(l);
  assert.deepEqual(rows.map(r => r.id), ['infojobs:abc']);
  assert.equal(rows[0].location, 'Madrid, Spain (hybrid)');
  assert.equal(rows[0].company, 'Acme Analytics');
  assert.equal(rows[0].status, 'NEW'); // hybrid in Spain is a relocation job
  assert.match(rows[0].description, /científico de datos[\s\S]*Requirements:\nPython, SQL[\s\S]*Nice to have:\nSpark[\s\S]*Salary: 40.000€/);
  const search = l.fetches.find(f => f.url.startsWith('https://api.infojobs.net/api/9/offer?'));
  assert.match(search.url, /sinceDate=ANY/);
  assert.equal(search.params.headers.Authorization, 'Basic ' + Buffer.from('clientid123:secretsecret').toString('base64'));
  assert.ok(!l.fetches.some(f => /offer\/zzz/.test(f.url))); // other roles: no detail call
});

test('InfoJobs: a rejected app is reported without the secret', () => {
  const l = lib({ 'https://api.infojobs.net/': { code: 401, body: { error: '102' } } }, { sources_enabled: 'InfoJobs' },
    { INFOJOBS_CLIENT_ID: 'clientid123', INFOJOBS_CLIENT_SECRET: 'secretsecret' });
  l.call('fetchBoards');
  const health = l.props.getProperty('SOURCE_HEALTH');
  assert.match(health, /check the InfoJobs client ID and secret/);
  assert.ok(!health.includes('secretsecret') && !JSON.stringify(l.values('Log')).includes('secretsecret'));
});

test('setSourceKeys stores the InfoJobs app write-only', () => {
  const l = lib({}, {});
  assert.equal(l.g('apiSetSourceKeys_')({ infojobsClientId: 'x', infojobsClientSecret: 'y' }, l.ctx).ok, false);
  assert.deepEqual(l.g('apiSetSourceKeys_')({ infojobsClientId: 'clientid123', infojobsClientSecret: 'secretsecret' }, l.ctx), { ok: true, infojobsSet: true });
  assert.equal(l.g('apiInfo_')({}, l.ctx).infojobsSet, true);
  assert.equal(l.g('apiInfo_')({}, l.ctx).adzunaSet, false); // the Adzuna pair is untouched
  assert.deepEqual(l.g('apiSetSourceKeys_')({ infojobsClientId: '', infojobsClientSecret: '' }, l.ctx), { ok: true, infojobsSet: false });
  assert.ok(l.g('SHEET_PRIVATE_PROPS').includes('INFOJOBS_CLIENT_SECRET'));
});

const page = posting => `<html><head><script type="application/ld+json">{"@type":"BreadcrumbList"}</script>
<script type="application/ld+json">${JSON.stringify(posting)}</script></head><body>…</body></html>`;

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
  assert.match(l.g('getSettings_')(l.ctx).sources_enabled, /Jobgether.*InfoJobs.*RelocateMe/);
});
