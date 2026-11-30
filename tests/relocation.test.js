'use strict';
// Relocation countries (on-site / hybrid jobs abroad with a visa check), data science roles and the new sources.
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');
const { loadExt } = require('./helpers/ext');
const { isoDaysAgo } = require('./fixtures/jobs');

const OR = 'https://openrouter.ai/api/v1/chat/completions';
const reply = content => ({ body: { choices: [{ message: { content } }], usage: { cost: 0.0001, prompt_tokens: 10, completion_tokens: 5 } } });

// A data scientist living in Georgia who wants a remote job or a job in Spain.
const MOVER = { candidate_country: 'Georgia', target_roles: 'data-science', allowed_levels: 'middle, senior, unclear',
  regions_include_me: 'EMEA, worldwide', places_exclude_me: 'USA', relocation_countries: 'Spain' };

// ───────── free rules ─────────

test('location_relocate covers the country, its local name and its cities; empty without relocation', () => {
  const lib = loadLib();
  const r = new RegExp(lib.g('generateRules_')(settingsWith(lib, MOVER)).location_relocate, 'i');
  for (const loc of ['Madrid, Community of Madrid, Spain (Hybrid)', 'Barcelona', 'Remote - España', 'Málaga (On-site)', 'San Sebastián']) {
    assert.ok(r.test(loc), loc);
  }
  assert.ok(!r.test('Berlin, Germany'));
  assert.ok(!r.test('Spainville')); // whole words only
  const none = lib.g('generateRules_')(settingsWith(lib, { ...MOVER, relocation_countries: '' })).location_relocate;
  assert.ok(!new RegExp(none, 'i').test('Madrid, Spain'));
});

test('a country without a place list matches by its name', () => {
  const lib = loadLib();
  const r = new RegExp(lib.g('generateRules_')(settingsWith(lib, { ...MOVER, relocation_countries: 'Portugal' })).location_relocate, 'i');
  assert.ok(r.test('Lisbon, Portugal (Hybrid)'));
  assert.ok(!r.test('Madrid'));
});

for (const [name, job, over, skip] of [
  ['hybrid in Madrid goes to the AI', { title: 'Data Scientist', location: 'Madrid, Spain (Hybrid)' }, {}, false],
  ['on-site in Barcelona goes to the AI', { title: 'Senior Data Scientist', location: 'Barcelona (On-site)' }, {}, false],
  ['hybrid elsewhere is still skipped', { title: 'Data Scientist', location: 'Berlin, Germany (Hybrid)' }, {}, true],
  ['without relocation, Madrid hybrid is skipped', { title: 'Data Scientist', location: 'Madrid, Spain (Hybrid)' }, { relocation_countries: '' }, true],
  ['the role still has to match', { title: 'Backend Engineer', location: 'Madrid, Spain' }, {}, true],
  ['Spanish title matches', { title: 'Científico de Datos', location: 'Valencia' }, {}, false],
  ['becario is a junior word', { title: 'Becario Data Scientist', location: 'Madrid' }, {}, true],
  ['ML scientist counts as data science', { title: 'Machine Learning Scientist', location: 'Remote, Worldwide' }, {}, false],
]) {
  test(`prefilter: ${name}`, () => {
    const lib = loadLib();
    const s = settingsWith(lib, { ...MOVER, ...over });
    const reason = lib.g('prefilter_')(job, lib.g('effectiveRules_')(s), s);
    assert.equal(!!reason, skip, reason);
  });
}

test('skip reason for on-site elsewhere names the relocation country', () => {
  const lib = loadLib();
  const s = settingsWith(lib, MOVER);
  assert.equal(lib.g('prefilter_')({ title: 'Data Scientist', location: 'Paris (On-site)' }, lib.g('effectiveRules_')(s), s),
    'Not remote and not in Spain: Paris (On-site)');
});

test('company-board jobs are not skipped for their age; board jobs are', () => {
  const lib = loadLib();
  const s = settingsWith(lib, MOVER);
  const rules = lib.g('effectiveRules_')(s);
  const job = { title: 'Data Scientist', location: 'Madrid', posted: isoDaysAgo(40) };
  assert.equal(lib.g('prefilter_')({ ...job, source: 'Greenhouse' }, rules, s), '');
  assert.match(lib.g('prefilter_')({ ...job, source: 'Remotive' }, rules, s), /Posted 40 days ago/);
});

test('LinkedIn cards in a relocation country are not skipped as "not remote"', () => {
  const lib = loadLib();
  const ext = loadExt(['extension/common.js']);
  const r = ext.g('compileRules')(lib.g('generateRules_')(settingsWith(lib, MOVER)), 7);
  const skip = c => ext.g('cardSkipReason')(c, r);
  assert.equal(skip({ title: 'Data Scientist', location: 'Madrid, Community of Madrid, Spain (Hybrid)', posted: '' }), '');
  assert.equal(skip({ title: 'Data Scientist', location: 'Lyon, France (Hybrid)', posted: '' }), 'not remote');
  // an old cache without location_relocate still works
  const old = ext.g('compileRules')({ title_include: 'data scientist', workplace_deny: 'hybrid' }, 7);
  assert.equal(ext.g('cardSkipReason')({ title: 'Data Scientist', location: 'Madrid (Hybrid)', posted: '' }, old), 'not remote');
});

test('LinkedIn searches: relocation countries first, then worldwide', () => {
  const ext = loadExt(['extension/common.js']);
  const s = ext.g('defaultSearches')([{ label: 'Data science', linkedin: '"data scientist"' }], ['Spain', 'Portugal']);
  assert.deepEqual(s.map(x => x.label), ['Data science — Spain', 'Data science — Portugal', 'Data science']);
  assert.match(s[0].url, /keywords=%22data%20scientist%22&location=Spain&geoId=105646813&f_TPR=r604800$/);
  assert.match(s[1].url, /location=Portugal&f_TPR=r604800$/);
  assert.match(s[2].url, /geoId=92000000/);
});

// ───────── AI ─────────

test('prompt asks about relocation and visas only when relocation countries are set', () => {
  const lib = loadLib();
  const p = lib.g('buildClassifyPrompt_')(settingsWith(lib, MOVER));
  assert.match(p, /"relocation_country": "" \| "Spain"/);
  assert.match(p, /"visa": "offered" \| "refused" \| "not_mentioned"/);
  assert.match(p, /MOVE to Spain/);
  assert.match(p, /Data science/);
  const plain = lib.g('buildClassifyPrompt_')(settingsWith(lib, { ...MOVER, relocation_countries: '' }));
  assert.doesNotMatch(plain, /relocation_country|visa/);
});

test('classify_ keeps only listed countries and needs a quote for offered/refused', () => {
  const ask = json => {
    const lib = loadLib({ routes: { [OR]: reply(JSON.stringify(json)) } });
    return lib.g('classify_')({ title: 'x' }, settingsWith(lib, MOVER), 'k', lib.ctx);
  };
  const base = { role_match: true, seniority: 'middle', eligible: 'no', positive_evidence: '' };
  let v = ask({ ...base, relocation_country: 'spain', visa: 'offered', visa_evidence: 'We sponsor visas' });
  assert.equal(v.relocation_country, 'Spain');
  assert.equal(v.visa, 'offered');
  v = ask({ ...base, relocation_country: 'Spain', visa: 'offered', visa_evidence: '' });
  assert.equal(v.visa, 'not_mentioned');
  v = ask({ ...base, relocation_country: 'France', visa: 'offered', visa_evidence: 'We sponsor visas' });
  assert.equal(v.relocation_country, '');
  assert.equal(v.visa, 'not_mentioned');
  assert.equal(v.visa_evidence, '');
});

test('decideMatch_ relocation table', () => {
  const lib = loadLib();
  const base = { eligible: 'no', role_match: true, seniority: 'middle', excluded_industry: '', required_other_language: '',
    relocation_country: 'Spain', visa: 'offered', visa_evidence: 'Visa sponsorship available', positive_evidence: '' };
  const dm = (v, over) => lib.g('decideMatch_')({ ...base, ...v }, settingsWith(lib, { ...MOVER, ...over }));

  let d = dm({});
  assert.equal(d.isMatch, true);
  assert.equal(d.eligible, 'relocate');
  assert.equal(d.evidence, 'Spain · visa offered: "Visa sponsorship available"');

  d = dm({ visa: 'not_mentioned', visa_evidence: '' });
  assert.equal(d.isMatch, true);
  assert.equal(d.evidence, 'Spain · visa not mentioned');
  assert.equal(dm({ visa: 'not_mentioned', visa_evidence: '' }, { visa_not_mentioned_ok: 'no' }).isMatch, false);

  d = dm({ visa: 'refused', visa_evidence: 'Must have EU work permit' });
  assert.equal(d.isMatch, false);
  assert.equal(d.blockers, 'no visa sponsorship');
  assert.equal(d.eligible, 'no');
  // someone who can already work there doesn't care
  assert.equal(dm({ visa: 'refused', visa_evidence: 'Must have EU work permit' }, { needs_visa_sponsorship: 'no' }).isMatch, true);
  // remote-eligible wins and the visa refusal for the office does not block it
  d = dm({ eligible: 'yes', positive_evidence: 'Remote, worldwide', visa: 'refused', visa_evidence: 'EU only' });
  assert.equal(d.isMatch, true);
  assert.equal(d.eligible, 'yes');
  assert.equal(d.evidence, 'Remote, worldwide');
  // no relocation country = old behaviour
  assert.equal(dm({ relocation_country: '' }).isMatch, false);
  // language and level rules still apply
  assert.equal(dm({ required_other_language: 'Spanish' }).isMatch, false);
  assert.equal(dm({ seniority: 'lead' }).isMatch, false);
});

test('processNewJobs writes "relocate" and the visa evidence; the letter may mention the move', () => {
  const prompts = [];
  const routes = {
    [OR]: (url, params) => {
      const body = JSON.parse(params.payload);
      prompts.push(body.messages[0].content);
      return body.response_format
        ? reply('{"role_match":true,"seniority":"middle","eligible":"no","positive_evidence":"","relocation_country":"Spain","visa":"offered","visa_evidence":"Relocation package included","reason":"Madrid office"}')
        : reply('Hello Acme team,\nletter');
    },
  };
  const lib = loadLib({ props: { OPENROUTER_KEY: 'sk-or-x' }, routes });
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, MOVER);
  const C = lib.g('C');
  const row = lib.g('COLS').map(() => '');
  row[C['ID'] - 1] = 'li:1'; row[C['Title'] - 1] = 'Data Scientist'; row[C['Company'] - 1] = 'Acme';
  row[C['Location'] - 1] = 'Madrid, Spain (Hybrid)'; row[C['AI status'] - 1] = 'NEW';
  lib.ss.getSheetByName('Jobs').appendRow(row);
  lib.call('processNewJobs');
  const out = lib.values('Jobs')[1];
  assert.equal(out[C['AI status'] - 1], 'MATCH');
  assert.equal(out[C['Eligible'] - 1], 'relocate');
  assert.equal(out[C['Evidence'] - 1], 'Spain · visa offered: "Relocation package included"');
  const letterPrompt = prompts.find(p => /cover letters/.test(p));
  assert.match(letterPrompt, /relocating to Spain for this job/);
  assert.doesNotMatch(letterPrompt, /Do not mention timezone, location, country, visa, relocation/);
});

// ───────── settings and API ─────────

test('savePreferences accepts yes/no for the visa answers only', () => {
  const lib = loadLib();
  lib.call('setup');
  const save = prefs => lib.g('apiSavePreferences_')({ prefs }, lib.ctx);
  assert.equal(save({ needs_visa_sponsorship: 'No' }).ok, true);
  const bad = save({ visa_not_mentioned_ok: 'maybe' });
  assert.equal(bad.ok, false);
  assert.equal(bad.field, 'visa_not_mentioned_ok');
  assert.equal(save({ relocation_countries: 'Spain', company_boards: 'greenhouse:acme' }).ok, true);
});

test('setSourceKeys stores the Adzuna key write-only; info reports only whether it is set', () => {
  const lib = loadLib();
  lib.call('setup');
  assert.equal(lib.g('apiSetSourceKeys_')({ adzunaAppId: 'abc123', adzunaAppKey: 'x' }, lib.ctx).ok, false);
  const r = lib.g('apiSetSourceKeys_')({ adzunaAppId: 'abcd1234', adzunaAppKey: '0123456789abcdef' }, lib.ctx);
  assert.deepEqual(r, { ok: true, adzunaSet: true });
  assert.equal(lib.props.getProperty('ADZUNA_APP_KEY'), '0123456789abcdef');
  const info = lib.g('apiInfo_')({}, lib.ctx);
  assert.equal(info.adzunaSet, true);
  assert.ok(!JSON.stringify(info).includes('0123456789abcdef'));
  assert.deepEqual(lib.g('apiSetSourceKeys_')({}, lib.ctx), { ok: true, adzunaSet: false });
  assert.equal(lib.props.getProperty('ADZUNA_APP_KEY'), null);
});

test('a sheet copy drops the Adzuna key too', () => {
  assert.ok(loadLib().g('SHEET_PRIVATE_PROPS').includes('ADZUNA_APP_KEY'));
});

test('upgrade: the old default source list gets the new sources once; a custom list is kept', () => {
  const settingsTab = list => ({ Settings: [['Key', 'Value', 'What it does'], ['sources_enabled', list, '']] });
  let lib = loadLib({ sheets: settingsTab('Remotive,RemoteOK,WeWorkRemotely,Himalayas') });
  assert.equal(lib.g('migrate_')(lib.ctx).sourcesAdded, true);
  assert.equal(lib.g('getSettings_')(lib.ctx).sources_enabled, lib.g('SOURCES_DEFAULT'));
  assert.match(lib.g('SOURCES_DEFAULT'), /Jobicy.*Adzuna.*CompanyBoards/);
  lib = loadLib({ sheets: settingsTab('Remotive') });
  assert.equal(lib.g('migrate_')(lib.ctx).sourcesAdded, false);
  assert.equal(lib.g('getSettings_')(lib.ctx).sources_enabled, 'Remotive');
});

// ───────── sources ─────────

test('board queries: Jobicy and Adzuna search the relocation country first', () => {
  const lib = loadLib();
  const q = lib.g('boardQueries_')(settingsWith(lib, { ...MOVER, company_boards: 'greenhouse:acme, https://jobs.eu.lever.co/foo' }));
  assert.deepEqual(q.jobicy, [{ geo: 'spain', tag: 'data scientist' }, { geo: 'georgia', tag: 'data scientist' },
    { geo: 'spain', tag: 'machine learning' }, { geo: 'georgia', tag: 'machine learning' }]);
  assert.deepEqual(q.adzuna, [{ country: 'es', what: 'data scientist' }, { country: 'es', what: 'machine learning' },
    { country: 'es', what: 'data science' }]);
  assert.deepEqual(q.companies, [{ ats: 'greenhouse', slug: 'acme' }, { ats: 'lever', slug: 'foo', eu: true }]);
});

test('parseCompanyBoards_ understands names and board URLs, de-duplicates, reports the rest', () => {
  const lib = loadLib();
  const r = lib.g('parseCompanyBoards_')([
    'greenhouse:acme', 'gh:Acme', 'https://job-boards.eu.greenhouse.io/beta/jobs/123', 'https://boards.greenhouse.io/gamma',
    'lever:delta', 'lever-eu:eps', 'https://jobs.lever.co/zeta/abc', 'ashby:Eta Co', 'https://jobs.ashbyhq.com/theta?x=1',
    'workday:nope', 'random words'].join(', '));
  assert.deepEqual(r.boards, [
    { ats: 'greenhouse', slug: 'acme' }, { ats: 'greenhouse', slug: 'beta' }, { ats: 'greenhouse', slug: 'gamma' },
    { ats: 'lever', slug: 'delta', eu: false }, { ats: 'lever', slug: 'eps', eu: true }, { ats: 'lever', slug: 'zeta', eu: false },
    { ats: 'ashby', slug: 'Eta Co' }, { ats: 'ashby', slug: 'theta' }]);
  assert.deepEqual(r.invalid, ['workday:nope', 'random words']);
});

const today = new Date().toISOString().slice(0, 10);

function sourcesLib(routes, props) {
  const quiet = {
    'https://remotive.com/api/remote-jobs': { body: { jobs: [] } }, 'https://remoteok.com/api': { body: [] },
    'https://himalayas.app/jobs/api': { body: { jobs: [] } },
  };
  const lib = loadLib({ routes: Object.assign(quiet, routes), props });
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, { ...MOVER, company_boards: 'greenhouse:acme, lever:beta, ashby:gamma, workday:nope' });
  return lib;
}

test('fetchBoards reads Jobicy, Adzuna and company boards into jobs', () => {
  const lib = sourcesLib({
    'https://jobicy.com/api/jobs': url => (/geo=georgia/.test(url) ? { code: 400, body: '{"error":"Invalid geo"}' } : { body: { jobs: [
      { id: 9, url: 'https://jobicy.com/jobs/9', jobTitle: 'Data Scientist &amp; Analyst', companyName: 'Jco', jobGeo: 'Europe, Spain',
        pubDate: today + ' 10:00:00', jobDescription: '<p>Hello</p>' }] } }),
    'https://api.adzuna.com/v1/api/jobs/es/search/1': { body: { results: [
      { id: '42', title: '<strong>Data Scientist</strong>', company: { display_name: 'Azco' }, location: { display_name: 'Barcelona, Cataluña' },
        redirect_url: 'https://adzuna/42', created: today + 'T08:00:00Z', description: 'Snippet' }] } },
    'https://boards-api.greenhouse.io/v1/boards/acme/jobs/1': { body: { id: 1, content: '&lt;p&gt;We offer &lt;b&gt;visa sponsorship&lt;/b&gt;&lt;/p&gt;' } },
    'https://boards-api.greenhouse.io/v1/boards/acme/jobs': { body: { jobs: [
      { id: 1, title: 'Senior Data Scientist', company_name: 'Acme', location: { name: 'Madrid' }, absolute_url: 'https://gh/1',
        first_published: '2026-01-02T10:00:00-05:00', content: '&lt;p&gt;We offer &lt;b&gt;visa sponsorship&lt;/b&gt;&lt;/p&gt;' },
      { id: 2, title: 'Office Manager', company_name: 'Acme', location: { name: 'Madrid' }, absolute_url: 'https://gh/2', content: '' }] } },
    'https://api.lever.co/v0/postings/beta': { body: [
      { id: 'u1', text: 'Data Scientist', categories: { location: 'Barcelona', allLocations: ['Barcelona', 'Valencia'] }, workplaceType: 'onsite',
        hostedUrl: 'https://lever/u1', createdAt: Date.now(), descriptionPlain: 'About', lists: [{ text: 'You', content: '<li>Python</li>' }], additionalPlain: 'Relocation' }] },
    'https://api.ashbyhq.com/posting-api/job-board/gamma': { body: { jobs: [
      { id: 'a1', title: 'Applied Scientist', location: 'Spain', secondaryLocations: [{ location: 'Portugal' }], workplaceType: 'Hybrid',
        jobUrl: 'https://ashby/a1', publishedAt: '2026-03-01T00:00:00Z', descriptionPlain: 'Ashby text', isListed: true },
      { id: 'a2', title: 'Data Scientist', location: 'Spain', isListed: false }] } },
  }, { ADZUNA_APP_ID: 'abcd1234', ADZUNA_APP_KEY: 'secretkey123' });
  lib.call('fetchBoards');

  const C = lib.g('C');
  const rows = lib.values('Jobs').slice(1);
  const by = id => rows.find(r => r[C['ID'] - 1] === id);
  const ids = rows.map(r => r[C['ID'] - 1]);
  assert.ok(ids.includes('jobicy:9'));
  assert.equal(by('jobicy:9')[C['Title'] - 1], 'Data Scientist & Analyst');
  assert.equal(by('jobicy:9')[C['Location'] - 1], 'Remote (Europe, Spain)');
  assert.equal(by('adzuna:42')[C['Title'] - 1], 'Data Scientist');
  assert.equal(by('adzuna:42')[C['Location'] - 1], 'Barcelona, Cataluña, Spain');
  assert.equal(by('gh:acme:1')[C['AI status'] - 1], 'NEW'); // old posting date, still open on the board
  assert.match(by('gh:acme:1')[C['Description'] - 1], /We offer visa sponsorship/);
  assert.ok(!ids.includes('gh:acme:2')); // other roles are dropped before they reach the sheet
  assert.equal(by('lever:beta:u1')[C['Location'] - 1], 'Barcelona / Valencia (on-site)');
  assert.equal(by('lever:beta:u1')[C['AI status'] - 1], 'NEW');
  assert.match(by('lever:beta:u1')[C['Description'] - 1], /You\n• Python[\s\S]*Relocation/);
  assert.equal(by('ashby:gamma:a1')[C['Location'] - 1], 'Spain / Portugal (hybrid)');
  assert.ok(!ids.includes('ashby:gamma:a2'));

  const health = JSON.parse(lib.props.getProperty('SOURCE_HEALTH'));
  assert.equal(health.Jobicy, 'ok, 2 of 4 searches failed'); // Georgia is not a Jobicy region
  assert.equal(health.Adzuna, 'ok');
  assert.equal(health.CompanyBoards, 'ok');
  assert.ok(lib.values('Log').some(r => /company_boards entries not understood: workday:nope/.test(r[2])));
});

test('Adzuna without a key is skipped quietly; an Adzuna error never shows the key', () => {
  let lib = sourcesLib({ 'https://jobicy.com/api/jobs': { body: { jobs: [] } } });
  lib.call('fetchBoards');
  assert.match(JSON.parse(lib.props.getProperty('SOURCE_HEALTH')).Adzuna, /^skipped: no Adzuna API key/);
  assert.ok(!lib.fetches.some(f => f.url.includes('adzuna')));

  lib = sourcesLib({ 'https://jobicy.com/api/jobs': { body: { jobs: [] } }, 'https://api.adzuna.com/': { code: 401, body: 'nope' } },
    { ADZUNA_APP_ID: 'abcd1234', ADZUNA_APP_KEY: 'secretkey123' });
  lib.call('fetchBoards');
  const health = lib.props.getProperty('SOURCE_HEALTH');
  assert.match(health, /check the Adzuna key/);
  assert.ok(!health.includes('secretkey123'));
  assert.ok(!JSON.stringify(lib.values('Log')).includes('secretkey123'));
});

test('one broken company board does not stop the others', () => {
  const lib = sourcesLib({
    'https://jobicy.com/api/jobs': { body: { jobs: [] } },
    'https://boards-api.greenhouse.io/': { code: 404, body: 'no' },
    'https://api.lever.co/': { body: [] },
    'https://api.ashbyhq.com/': { body: { jobs: [] } },
  });
  lib.call('fetchBoards');
  assert.equal(JSON.parse(lib.props.getProperty('SOURCE_HEALTH')).CompanyBoards, 'ok, failed: greenhouse:acme');
});
