'use strict';
const { test } = require('node:test');
const assert = require('node:assert/strict');
const { loadLib, settingsWith } = require('./helpers/gas');
const { GEORGIA, AUTHOR } = require('./fixtures/jobs');

test('author queries reproduce today', () => {
  const lib = loadLib();
  const q = lib.g('boardQueries_')(settingsWith(lib, AUTHOR));
  assert.deepEqual({ remotive: q.remotive, remoteok: q.remoteok, wwr: q.wwr, himalayas: q.himalayas }, {
    remotive: [{ category: 'devops' }, { search: 'mlops' }],
    remoteok: ['devops', 'sre', 'mlops', 'platform-engineer'],
    wwr: ['remote-devops-sysadmin-jobs'],
    himalayas: ['devops', 'sre', 'mlops', 'platform engineer'],
  });
  // no relocation countries: Adzuna has nothing to search, Jobicy searches where the person lives
  assert.deepEqual(q.adzuna, []);
  assert.deepEqual(q.jobicy[0], { geo: 'azerbaijan', tag: 'devops' });
});

test('free roles and board_keywords are searched', () => {
  const lib = loadLib();
  const q = lib.g('boardQueries_')(settingsWith(lib, { target_roles: 'Odoo developer', board_keywords: 'erp' }));
  assert.deepEqual(q.remotive, [{ search: 'Odoo developer' }, { search: 'erp' }]);
  assert.deepEqual(q.remoteok, ['odoo-developer', 'erp']);
  assert.deepEqual(q.himalayas, ['Odoo developer', 'erp']);
  assert.deepEqual(q.wwr, []);
});

test('caps at 4 per board', () => {
  const lib = loadLib();
  const q = lib.g('boardQueries_')(settingsWith(lib, { target_roles: 'backend, frontend, qa, design, sales, marketing, hr' }));
  for (const k of ['remotive', 'remoteok', 'wwr', 'himalayas']) assert.ok(q[k].length <= 4, k);
  assert.equal(q.remotive.length, 4);
});

const today = new Date().toISOString().slice(0, 10);
const RSS = `<?xml version="1.0"?><rss><channel><item><title>Acme: Backend Engineer</title><link>https://wwr/1</link><guid>https://weworkremotely.com/jobs/1</guid><pubDate>${new Date().toUTCString()}</pubDate><region>Anywhere in the World</region><description>&lt;p&gt;Hi&lt;/p&gt;</description></item></channel></rss>`;

function boardLib(routes) {
  const lib = loadLib({ routes });
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, GEORGIA);
  return lib;
}

test('fetchers use the person\'s queries', () => {
  const lib = boardLib({
    'https://remotive.com/api/remote-jobs': { body: { jobs: [] } },
    'https://remoteok.com/api': { body: [{ legal: 1 }] },
    'https://weworkremotely.com/categories/': { body: RSS },
    'https://himalayas.app/jobs/api': { body: { jobs: [] } },
  });
  lib.call('fetchBoards');
  const urls = lib.fetches.map(f => f.url);
  assert.ok(urls.includes('https://remotive.com/api/remote-jobs?category=software-development'));
  assert.ok(urls.includes('https://remoteok.com/api?tag=backend'));
  assert.ok(urls.includes('https://weworkremotely.com/categories/remote-back-end-programming-jobs.rss'));
  assert.ok(urls.includes('https://himalayas.app/jobs/api/search?q=backend'));
  assert.ok(!urls.some(u => /devops|mlops/.test(u)));
});

test('one failing board does not stop the others and is recorded', () => {
  const lib = boardLib({
    'https://remotive.com/api/remote-jobs': { body: { jobs: [{ id: 7, title: 'Backend Engineer', company_name: 'A', candidate_required_location: 'Worldwide', url: 'https://r/7', publication_date: today, description: 'd' }] } },
    'https://remoteok.com/api': { code: 500, body: 'down' },
    'https://weworkremotely.com/categories/': { body: RSS },
    'https://himalayas.app/jobs/api': { body: { jobs: [] } },
  });
  lib.call('fetchBoards');
  const health = JSON.parse(lib.props.getProperty('SOURCE_HEALTH'));
  assert.match(health.RemoteOK, /^error: /);
  assert.equal(health.Remotive, 'ok');
  assert.equal(health.WeWorkRemotely, 'ok');
  const ids = lib.values('Jobs').slice(1).map(r => r[0]);
  assert.ok(ids.includes('remotive:7'));
  assert.ok(ids.includes('wwr:/jobs/1'));
  assert.ok(lib.props.getProperty('LAST_FETCH'));
});

test('a board with no matching queries is skipped and marked', () => {
  const lib = loadLib({ routes: { 'https://remotive.com/api/remote-jobs': { body: { jobs: [] } }, 'https://remoteok.com/api': { body: [] }, 'https://himalayas.app/jobs/api': { body: { jobs: [] } } } });
  lib.call('setup');
  lib.g('saveSettings_')(lib.ctx, { ...GEORGIA, target_roles: 'data-eng' }); // no WWR category
  lib.call('fetchBoards');
  assert.equal(JSON.parse(lib.props.getProperty('SOURCE_HEALTH')).WeWorkRemotely, 'no matching queries');
  assert.ok(!lib.fetches.some(f => f.url.includes('weworkremotely')));
});
