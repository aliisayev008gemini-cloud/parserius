// ───────────────────────────── job boards ─────────────────────────────

const MAX_QUERIES_PER_BOARD = 4; // keep each board's requests per run small

/** Board search queries from the person's role families, free-text roles and board_keywords. */
function boardQueries_(s) {
  const roles = selectedRoles_(s);
  const uniq = arr => arr.filter((x, i) => arr.indexOf(x) === i);

  // keywords: 1st keyword of each family, then the 2nd of each, …; then free roles and extra words
  const kw = [];
  const longest = Math.max(0, ...roles.families.map(f => f.keywords.length));
  for (let i = 0; i < longest; i++) roles.families.forEach(f => { if (f.keywords[i]) kw.push(f.keywords[i]); });
  const extra = roles.free.concat(listSetting_(s.board_keywords));
  const keywords = uniq(kw.concat(extra));

  const categories = uniq([].concat(...roles.families.map(f => f.remotive)));
  const searchWords = uniq([].concat(...roles.families.filter(f => !f.remotive.length).map(f => f.keywords)).concat(extra));
  const remotive = categories.map(c => ({ category: c })).concat(searchWords.map(w => ({ search: w })));

  // countries to search in: where you want to move first, then where you live
  const reloc = listSetting_(s.relocation_countries);
  const geos = uniq(reloc.concat(listSetting_(s.candidate_country)).map(c => c.toLowerCase().trim().replace(/\s+/g, '-')));
  const jobicy = [];
  keywords.forEach(k => { if (geos.length) geos.forEach(g => jobicy.push({ geo: g, tag: k })); else jobicy.push({ tag: k }); });
  const adzunaCountries = uniq(reloc.map(c => ADZUNA_COUNTRIES[c.toLowerCase().trim()]).filter(Boolean));
  const adzuna = [];
  keywords.forEach(k => adzunaCountries.forEach(c => adzuna.push({ country: c, what: k })));
  const jobgether = [];
  keywords.forEach(k => (geos.length ? geos : ['anywhere']).forEach(g => jobgether.push({ keyword: k, location: g })));
  const inSpain = reloc.concat(listSetting_(s.candidate_country)).some(c => /^(spain|españa|espana)$/i.test(c.trim()));

  return {
    remotive: remotive.slice(0, MAX_QUERIES_PER_BOARD),
    remoteok: uniq(keywords.map(k => k.toLowerCase().trim().replace(/\s+/g, '-'))).slice(0, MAX_QUERIES_PER_BOARD),
    wwr: uniq([].concat(...roles.families.map(f => f.wwr))).slice(0, MAX_QUERIES_PER_BOARD),
    himalayas: keywords.slice(0, MAX_QUERIES_PER_BOARD),
    jobicy: jobicy.slice(0, MAX_QUERIES_PER_BOARD),
    adzuna: adzuna.slice(0, MAX_QUERIES_PER_BOARD),
    jobgether: jobgether.slice(0, MAX_QUERIES_PER_BOARD),
    infojobs: inSpain ? keywords.slice(0, MAX_QUERIES_PER_BOARD) : [],
    relocateme: uniq(reloc.map(c => c.toLowerCase().trim().replace(/\s+/g, '-'))),
    companies: parseCompanyBoards_(s.company_boards).boards.slice(0, MAX_COMPANY_BOARDS),
  };
}

/** Adzuna's country codes (api.adzuna.com/v1/api/jobs/{code}/…), by lower-case country name. */
const ADZUNA_COUNTRIES = {
  spain: 'es', 'españa': 'es', 'united kingdom': 'gb', uk: 'gb', 'great britain': 'gb', germany: 'de', france: 'fr',
  italy: 'it', netherlands: 'nl', poland: 'pl', austria: 'at', belgium: 'be', switzerland: 'ch', 'united states': 'us',
  usa: 'us', canada: 'ca', australia: 'au', 'new zealand': 'nz', brazil: 'br', mexico: 'mx', india: 'in',
  singapore: 'sg', 'south africa': 'za',
};

const MAX_COMPANY_BOARDS = 25; // one request each per run

/**
 * "greenhouse:acme, lever:foo, ashby:bar, https://jobs.ashbyhq.com/baz" → {boards: [{ats, slug, eu}], invalid: [text]}.
 * Board URLs from Greenhouse (boards / job-boards / job-boards.eu), Lever (jobs / jobs.eu) and Ashby are understood.
 */
function parseCompanyBoards_(v) {
  const boards = [], invalid = [];
  listSetting_(v).forEach(item => {
    let m, b = null;
    if ((m = item.match(/^(?:greenhouse|gh)\s*:\s*([\w.-]+)$/i))) b = { ats: 'greenhouse', slug: m[1] };
    else if ((m = item.match(/^lever(-eu)?\s*:\s*([\w.-]+)$/i))) b = { ats: 'lever', slug: m[2], eu: !!m[1] };
    else if ((m = item.match(/^ashby\s*:\s*([^/?#\s][^/?#]*)$/i))) b = { ats: 'ashby', slug: m[1].trim() };
    else if ((m = item.match(/greenhouse\.io\/(?:embed\/job_board\?for=)?([\w.-]+)/i))) b = { ats: 'greenhouse', slug: m[1] };
    else if ((m = item.match(/jobs\.(eu\.)?lever\.co\/([\w.-]+)/i))) b = { ats: 'lever', slug: m[2], eu: !!m[1] };
    else if ((m = item.match(/jobs\.ashbyhq\.com\/([^/?#]+)/i))) b = { ats: 'ashby', slug: decodeURIComponent(m[1]) };
    if (!b) { invalid.push(item); return; }
    if (!boards.some(x => x.ats === b.ats && x.slug.toLowerCase() === b.slug.toLowerCase())) boards.push(b);
  });
  return { boards, invalid };
}

function fetchBoards(ctx) {
  ctx = resolveCtx_(ctx);
  const s = getSettings_(ctx);
  if (!preferencesComplete_(s)) { log_(ctx, 'fetchBoards', PREFS_MISSING_MSG); return; }
  const enabled = String(s.sources_enabled || '').toLowerCase();
  const q = boardQueries_(s);
  const titleRe = re_(effectiveRules_(s).title_include);
  const adzunaId = ctx.props.getProperty('ADZUNA_APP_ID'), adzunaKey = ctx.props.getProperty('ADZUNA_APP_KEY');
  const ijId = ctx.props.getProperty('INFOJOBS_CLIENT_ID'), ijSecret = ctx.props.getProperty('INFOJOBS_CLIENT_SECRET');
  const keep = t => titleRe.test(String(t || ''));
  const invalidBoards = parseCompanyBoards_(s.company_boards).invalid;
  const sources = [
    ['Remotive', fetchRemotive_, q.remotive], ['RemoteOK', fetchRemoteOK_, q.remoteok],
    ['WeWorkRemotely', fetchWWR_, q.wwr], ['Himalayas', fetchHimalayas_, q.himalayas],
    ['Jobicy', fetchJobicy_, q.jobicy],
    ['Adzuna', qs => fetchAdzuna_(qs, adzunaId, adzunaKey, Number(s.max_age_days) || 7), q.adzuna,
      !(adzunaId && adzunaKey) && 'skipped: no Adzuna API key (only if you have one; add it in Connection)'],
    ['Jobgether', fetchJobgether_, q.jobgether],
    ['InfoJobs', qs => fetchInfoJobs_(qs, ijId, ijSecret, Number(s.max_age_days) || 7, keep), q.infojobs,
      !(ijId && ijSecret) && 'skipped: no InfoJobs app (only if you already have one; add it in Connection)'],
    ['RelocateMe', qs => fetchRelocateMe_(qs, keep), q.relocateme],
    ['CompanyBoards', qs => fetchCompanyBoards_(rotate_(qs, cursor), t => titleRe.test(String(t || '')), started + FETCH_BUDGET_MS, now), q.companies],
  ];
  // Apps Script stops a run after 6 minutes: every source is saved as soon as it is fetched, company
  // boards stop at the time budget, and the next run continues with the boards that were left.
  const now = () => (ctx.now ? ctx.now() : Date.now());
  const started = now();
  const cursor = Number(ctx.props.getProperty('BOARD_CURSOR') || 0) % Math.max(1, q.companies.length);
  const summary = [], health = {};
  const total = { added: 0, skipped: 0, dupes: 0, revived: 0, reasons: {} };
  sources.forEach(([name, fn, queries, unavailable]) => {
    if (enabled.indexOf(name.toLowerCase()) === -1) return;
    if (unavailable) { health[name] = unavailable; return; }
    if (!queries.length) { health[name] = 'no matching queries'; return; }
    if (now() - started > FETCH_BUDGET_MS) { health[name] = 'postponed to the next run (time limit)'; summary.push(`${name}: postponed`); return; }
    try {
      const res = fn(queries);
      const jobs = Array.isArray(res) ? res : res.jobs;
      const note = Array.isArray(res) ? '' : res.note;
      if (name === 'CompanyBoards' && res.done != null) ctx.props.setProperty('BOARD_CURSOR', String((cursor + res.done) % queries.length));
      const r = addJobs_(ctx, jobs);
      ['added', 'skipped', 'dupes', 'revived'].forEach(k => { total[k] += r[k] || 0; });
      Object.keys(r.reasons || {}).forEach(k => { total.reasons[k] = (total.reasons[k] || 0) + r.reasons[k]; });
      summary.push(`${name}: ${jobs.length}${note ? ' (' + note + ')' : ''}`);
      health[name] = note ? 'ok, ' + note : 'ok';
    } catch (err) {
      const msg = String(err.message || err);
      summary.push(`${name}: ERROR ${msg.slice(0, 200)}`);
      health[name] = 'error: ' + msg.slice(0, 120);
    }
    ctx.props.setProperty('SOURCE_HEALTH', JSON.stringify(health));
  });
  ctx.props.setProperty('SOURCE_HEALTH', JSON.stringify(health));
  ctx.props.setProperty('LAST_FETCH', new Date().toISOString());
  const why = Object.keys(total.reasons).sort((a, b) => total.reasons[b] - total.reasons[a]).map(k => `${k} ${total.reasons[k]}`).join(', ');
  log_(ctx, 'fetchBoards', `${summary.join(' | ') || 'no sources'} → new ${total.added} (pre-skipped ${total.skipped}${why ? ' (' + why + ')' : ''}, ` +
    `sent to AI ${total.added - total.skipped}), revived ${total.revived}, already known ${total.dupes}`);
  if (invalidBoards.length) log_(ctx, 'fetchBoards', 'company_boards entries not understood: ' + invalidBoards.join(', ').slice(0, 300));
}

/** Time for fetching in one run; Apps Script stops at 6 minutes and the jobs still need saving. */
const FETCH_BUDGET_MS = 4 * 60 * 1000;

/** [a, b, c, d] rotated to start at index i. */
function rotate_(arr, i) {
  return arr.slice(i).concat(arr.slice(0, i));
}

/** queries: [{category}] / [{search}]. Remotive asks for light use (max ~4 runs a day). */
function fetchRemotive_(queries) {
  const out = [];
  queries.forEach(q => {
    const u = 'https://remotive.com/api/remote-jobs?' + (q.category ? 'category=' + encodeURIComponent(q.category) : 'search=' + encodeURIComponent(q.search));
    (getJson_(u).jobs || []).forEach(j => out.push({
      id: 'remotive:' + j.id, source: 'Remotive', title: j.title, company: j.company_name,
      location: j.candidate_required_location || '', url: j.url, applyType: 'external',
      posted: String(j.publication_date || '').slice(0, 10), description: htmlToText_(j.description || ''),
    }));
  });
  return out;
}

function fetchRemoteOK_(tags) {
  const out = [];
  tags.forEach((tag, i) => {
    if (i) Utilities.sleep(1500);
    const arr = getJson_('https://remoteok.com/api?tag=' + encodeURIComponent(tag));
    (Array.isArray(arr) ? arr : []).forEach(j => {
      if (!j || !j.id || !j.position) return; // first element is a legal notice
      out.push({
        id: 'remoteok:' + j.id, source: 'RemoteOK', title: j.position, company: j.company,
        location: j.location || '', url: j.url || ('https://remoteok.com/remote-jobs/' + j.id),
        applyType: 'external', posted: String(j.date || '').slice(0, 10),
        description: htmlToText_(j.description || ''),
      });
    });
  });
  return out;
}

function fetchWWR_(categories) {
  const out = [];
  categories.forEach(cat => {
    const r = UrlFetchApp.fetch('https://weworkremotely.com/categories/' + cat + '.rss', { muteHttpExceptions: true });
    if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode() + ' for ' + cat);
    const channel = XmlService.parse(r.getContentText()).getRootElement().getChild('channel');
    channel.getChildren('item').forEach(it => {
      const raw = it.getChildText('title') || '';
      const idx = raw.indexOf(':');
      const link = it.getChildText('link') || '';
      const guid = it.getChildText('guid') || link;
      const pub = new Date(it.getChildText('pubDate') || '');
      out.push({
        id: 'wwr:' + guid.replace(/^https?:\/\/[^/]+/, ''), source: 'WeWorkRemotely',
        company: idx > 0 ? raw.slice(0, idx).trim() : '', title: idx > 0 ? raw.slice(idx + 1).trim() : raw,
        location: it.getChildText('region') || '', url: link, applyType: 'external',
        posted: isNaN(pub) ? '' : Utilities.formatDate(pub, 'UTC', 'yyyy-MM-dd'),
        description: htmlToText_(it.getChildText('description') || ''),
      });
    });
  });
  return out;
}

function fetchHimalayas_(queries) {
  const raw = [];
  let failures = 0;
  queries.forEach(q => {
    try {
      const d = getJson_('https://himalayas.app/jobs/api/search?q=' + encodeURIComponent(q));
      raw.push(...(d.jobs || []));
    } catch (e) { failures++; }
  });
  if (failures && failures === queries.length) {
    // search endpoint unavailable: take the newest jobs instead (the free rules filter them)
    for (let offset = 0; offset < 100; offset += 20) {
      const d = getJson_('https://himalayas.app/jobs/api?limit=20&offset=' + offset);
      raw.push(...(d.jobs || []));
    }
  }
  return raw.map(j => {
    const locs = Array.isArray(j.locationRestrictions) ? j.locationRestrictions.map(x => (x && x.name) || x) : [];
    const tz = Array.isArray(j.timezoneRestrictions) && j.timezoneRestrictions.length ? ' | timezones: ' + j.timezoneRestrictions.join(', ') : '';
    const pub = typeof j.pubDate === 'number' ? new Date(j.pubDate * (j.pubDate < 1e12 ? 1000 : 1)) : new Date(j.pubDate || '');
    return {
      id: 'himalayas:' + (j.guid || j.applicationLink || (j.companyName + '|' + j.title)),
      source: 'Himalayas', title: j.title, company: j.companyName,
      location: (locs.length ? locs.join(', ') : 'Worldwide (no location restrictions listed on Himalayas)') + tz,
      url: j.applicationLink || j.guid || '', applyType: 'external',
      posted: isNaN(pub) ? '' : Utilities.formatDate(pub, 'UTC', 'yyyy-MM-dd'),
      description: htmlToText_(j.description || j.excerpt || ''),
    };
  });
}

/** Remote jobs from jobicy.com, by country (geo) and search word (tag). An unknown geo fails only its own query. */
function fetchJobicy_(queries) {
  const out = [];
  let failures = 0, lastErr = '';
  queries.forEach((q, i) => {
    if (i) Utilities.sleep(1000);
    const u = 'https://jobicy.com/api/jobs?count=50' + (q.geo ? '&geo=' + encodeURIComponent(q.geo) : '') + '&tag=' + encodeURIComponent(q.tag);
    let d;
    try { d = getJson_(u); } catch (e) { failures++; lastErr = String(e.message || e); return; }
    (d.jobs || []).forEach(j => out.push({
      id: 'jobicy:' + j.id, source: 'Jobicy', title: htmlToText_(j.jobTitle || ''), company: htmlToText_(j.companyName || ''),
      location: 'Remote (' + htmlToText_(j.jobGeo || 'location not listed') + ')', url: j.url, applyType: 'external',
      posted: String(j.pubDate || '').slice(0, 10), description: htmlToText_(j.jobDescription || j.jobExcerpt || ''),
    }));
  });
  if (failures && failures === queries.length) throw new Error(lastErr);
  return failures ? { jobs: out, note: `${failures} of ${queries.length} searches failed` } : out;
}

/**
 * Jobs from adzuna.com (an aggregator of local job sites) in your relocation countries. Needs an Adzuna API key
 * (developer.adzuna.com). Descriptions are short snippets. Errors never include the URL, because it holds the key.
 */
function fetchAdzuna_(queries, appId, appKey, maxAgeDays) {
  const countryName = {};
  Object.keys(ADZUNA_COUNTRIES).forEach(n => { if (!countryName[ADZUNA_COUNTRIES[n]]) countryName[ADZUNA_COUNTRIES[n]] = n.replace(/\b\w/g, c => c.toUpperCase()); });
  const out = [];
  queries.forEach((q, i) => {
    if (i) Utilities.sleep(1000);
    const u = `https://api.adzuna.com/v1/api/jobs/${q.country}/search/1?app_id=${encodeURIComponent(appId)}&app_key=${encodeURIComponent(appKey)}` +
      `&results_per_page=50&what=${encodeURIComponent(q.what)}&max_days_old=${maxAgeDays}&sort_by=date&content-type=application/json`;
    const r = UrlFetchApp.fetch(u, { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
    const code = r.getResponseCode();
    if (code !== 200) throw new Error(`HTTP ${code} for ${q.country} "${q.what}"${code === 401 || code === 403 ? ' (check the Adzuna key)' : ''}`);
    const country = countryName[q.country] || q.country.toUpperCase();
    (JSON.parse(r.getContentText()).results || []).forEach(j => {
      const where = String((j.location && j.location.display_name) || '');
      out.push({
        id: 'adzuna:' + j.id, source: 'Adzuna', title: htmlToText_(j.title || ''),
        company: htmlToText_((j.company && j.company.display_name) || ''),
        location: where.toLowerCase().indexOf(country.toLowerCase()) === -1 ? (where ? where + ', ' : '') + country : where,
        url: j.redirect_url || '', applyType: 'external', posted: String(j.created || '').slice(0, 10),
        description: htmlToText_(j.description || '') + '\n\n(Short snippet from Adzuna; the full posting is at the link.)',
      });
    });
  });
  return out;
}

/**
 * Every open job on the listed company career boards (Greenhouse, Lever, Ashby public APIs, no key).
 * Only titles that pass keepTitle are returned, so a big company doesn't fill the sheet with other roles.
 */
function fetchCompanyBoards_(boards, keepTitle, deadline, now) {
  now = now || (() => Date.now());
  const out = [], failed = [];
  let done = 0;
  const nice = slug => String(slug).replace(/[-_]+/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
  const workplace = w => {
    const t = String(w || '').toLowerCase().replace(/[\s_-]/g, '');
    return t === 'onsite' ? 'on-site' : t === 'hybrid' ? 'hybrid' : t === 'remote' ? 'remote' : '';
  };
  const date = v => {
    const d = typeof v === 'number' ? new Date(v) : new Date(String(v || ''));
    return isNaN(d) ? '' : Utilities.formatDate(d, 'UTC', 'yyyy-MM-dd');
  };
  for (let i = 0; i < boards.length; i++) {
    if (deadline && now() > deadline) break; // the rest waits for the next run
    const b = boards[i];
    done++;
    if (i) Utilities.sleep(500);
    try {
      if (b.ats === 'greenhouse') {
        // the list without descriptions is ~15x smaller; descriptions are fetched only for kept titles
        const base = `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(b.slug)}/jobs`;
        const d = getJson_(base);
        (d.jobs || []).filter(j => keepTitle(j.title)).slice(0, MAX_DETAILS_PER_BOARD).forEach(j => {
          let content = '';
          try { content = getJson_(`${base}/${encodeURIComponent(j.id)}`).content || ''; } catch (e) { content = ''; }
          out.push({
            id: `gh:${b.slug}:${j.id}`, source: 'Greenhouse', title: j.title, company: j.company_name || nice(b.slug),
            location: String((j.location && j.location.name) || ''), url: j.absolute_url || '', applyType: 'external',
            posted: date(j.first_published || j.updated_at),
            description: htmlToText_(htmlToText_(content)), // Greenhouse sends HTML-escaped HTML
          });
        });
      } else if (b.ats === 'lever') {
        const d = getJson_(`https://api.${b.eu ? 'eu.' : ''}lever.co/v0/postings/${encodeURIComponent(b.slug)}?mode=json`);
        (Array.isArray(d) ? d : []).forEach(j => {
          if (!keepTitle(j.text)) return;
          const cat = j.categories || {};
          const locs = Array.isArray(cat.allLocations) && cat.allLocations.length ? cat.allLocations : [cat.location].filter(Boolean);
          const wp = workplace(j.workplaceType);
          const lists = (j.lists || []).map(l => `${l.text || ''}\n${htmlToText_(l.content || '')}`).join('\n\n');
          out.push({
            id: `lever:${b.slug}:${j.id}`, source: 'Lever', title: j.text, company: nice(b.slug),
            location: locs.join(' / ') + (wp ? ` (${wp})` : ''), url: j.hostedUrl || '', applyType: 'external',
            posted: date(j.createdAt),
            description: [j.descriptionPlain || htmlToText_(j.description || ''), lists, j.additionalPlain || ''].filter(Boolean).join('\n\n'),
          });
        });
      } else if (b.ats === 'ashby') {
        const d = getJson_(`https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(b.slug)}`);
        (d.jobs || []).forEach(j => {
          if (j.isListed === false || !keepTitle(j.title)) return;
          const locs = [j.location].concat((j.secondaryLocations || []).map(x => x && x.location)).filter(Boolean);
          const wp = workplace(j.workplaceType) || (j.isRemote ? 'remote' : '');
          out.push({
            id: `ashby:${b.slug}:${j.id}`, source: 'Ashby', title: j.title, company: nice(b.slug),
            location: locs.join(' / ') + (wp ? ` (${wp})` : ''), url: j.jobUrl || '', applyType: 'external',
            posted: date(j.publishedAt), description: j.descriptionPlain || htmlToText_(j.descriptionHtml || ''),
          });
        });
      }
    } catch (e) {
      failed.push(`${b.ats}:${b.slug}`);
    }
  }
  if (failed.length && failed.length === done) throw new Error('all boards failed: ' + failed.join(', ').slice(0, 150));
  const left = boards.length - done;
  const notes = [failed.length ? 'failed: ' + failed.join(', ').slice(0, 150) : '',
    left ? `${left} board${left === 1 ? '' : 's'} left for the next run` : ''].filter(Boolean);
  return { jobs: out, note: notes.join('; '), done };
}

const MAX_DETAILS_PER_BOARD = 40; // full descriptions fetched per Greenhouse board per run

/**
 * Suggested company career boards per relocation country (lower-case English name): employers whose public
 * board listed jobs located there when checked (2026-11-30). The dashboard offers them as one-click picks.
 */
const COMPANY_SUGGESTIONS = {
  spain: [
    ['greenhouse:ebury', 'Ebury'], ['ashby:preply', 'Preply'], ['greenhouse:scopely', 'Scopely'], ['greenhouse:feverup', 'Fever'],
    ['ashby:docplanner', 'Docplanner'], ['ashby:qonto', 'Qonto'], ['greenhouse:wallapop', 'Wallapop'], ['ashby:perk', 'Perk (TravelPerk)'],
    ['greenhouse:n26', 'N26'], ['greenhouse:bitpanda', 'Bitpanda'], ['ashby:amenitiz', 'Amenitiz'], ['lever:lodgify', 'Lodgify'],
    ['greenhouse:elastic', 'Elastic'], ['greenhouse:celonis', 'Celonis'], ['greenhouse:cabify', 'Cabify'], ['lever:jobandtalent', 'Jobandtalent'],
    ['greenhouse:typeform', 'Typeform'], ['greenhouse:sumup', 'SumUp'], ['greenhouse:gitlab', 'GitLab'], ['greenhouse:datadog', 'Datadog'],
    ['greenhouse:newrelic', 'New Relic'], ['greenhouse:catawiki', 'Catawiki'], ['lever:contentsquare', 'Contentsquare'], ['lever:tinybird', 'Tinybird'],
  ],
};

/** Suggestions for the person's relocation countries: [{country, board, name}]. */
function companySuggestions_(s) {
  const out = [];
  listSetting_(s.relocation_countries).forEach(c => {
    (COMPANY_SUGGESTIONS[c.toLowerCase()] || []).forEach(([board, name]) => out.push({ country: c, board, name }));
  });
  return out;
}

// ───────────── Jobgether, InfoJobs, Relocate.me ─────────────

/** Jobgether's documented jobs API (jobgether.com/api/v1/jobs). Its list has no descriptions. */
function fetchJobgether_(queries) {
  const out = [];
  let failures = 0, lastErr = '';
  queries.forEach((q, i) => {
    if (i) Utilities.sleep(1000);
    const u = 'https://jobgether.com/api/v1/jobs?keyword=' + encodeURIComponent(q.keyword) + '&locations=' + encodeURIComponent(q.location) +
      '&includeHybrid=true&sort=date&limit=25';
    let d;
    try { d = getJson_(u); } catch (e) { failures++; lastErr = String(e.message || e); return; }
    (d.jobs || []).forEach(j => {
      const facts = [['Experience', j.experience], ['Contract', j.contractType], ['Remote', j.remote], ['Salary', j.salaryRange],
        ['Functions', (j.jobFunctions || []).join(', ')]].filter(([, v]) => v).map(([k, v]) => `${k}: ${v}`);
      out.push({
        id: 'jobgether:' + j.id, source: 'Jobgether', title: j.title, company: j.company || '',
        location: `${j.location || 'location not listed'}${j.remote ? ' (' + j.remote + ')' : ''}`, url: j.url || '', applyType: 'external',
        posted: String(j.postedAt || '').slice(0, 10),
        description: facts.join('\n') + '\n\n(Jobgether lists no description here; the full posting is at the link.)',
      });
    });
  });
  if (failures && failures === queries.length) throw new Error(lastErr);
  return failures ? { jobs: out, note: `${failures} of ${queries.length} searches failed` } : out;
}

/** InfoJobs workplace words → the words the free rules know. */
function infojobsWorkplace_(v) {
  const t = String(v || '').toLowerCase();
  if (/solo teletrabajo|remoto/.test(t)) return 'remote';
  if (/h[ií]brido|teletrabajo posible/.test(t)) return 'hybrid';
  if (/presencial/.test(t)) return 'on-site';
  return '';
}

/**
 * InfoJobs (Spain's largest job site), official API. Needs the client ID and secret of an app registered at
 * developer.infojobs.net (registration may be closed; the site's robots.txt disallows scraping its search pages). Only offers whose title passes keepTitle get their full text.
 */
function fetchInfoJobs_(queries, clientId, clientSecret, maxAgeDays, keepTitle) {
  const headers = { Accept: 'application/json', Authorization: 'Basic ' + Utilities.base64Encode(clientId + ':' + clientSecret) };
  const get = url => {
    const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers });
    const code = r.getResponseCode();
    if (code !== 200) throw new Error(`HTTP ${code}${code === 401 || code === 403 ? ' (check the InfoJobs client ID and secret)' : ''}`);
    return JSON.parse(r.getContentText());
  };
  const since = maxAgeDays <= 1 ? '_24_HOURS' : maxAgeDays <= 7 ? '_7_DAYS' : maxAgeDays <= 15 ? '_15_DAYS' : 'ANY';
  const out = [];
  const seen = {};
  queries.forEach((q, i) => {
    if (i) Utilities.sleep(1000);
    const list = get(`https://api.infojobs.net/api/9/offer?q=${encodeURIComponent(q)}&maxResults=50&sinceDate=${since}&order=updated-desc`);
    (list.offers || []).filter(o => o && o.id && !seen[o.id] && keepTitle(o.title)).slice(0, 20).forEach(o => {
      seen[o.id] = true;
      let d = {};
      try { d = get(`https://api.infojobs.net/api/9/offer/${encodeURIComponent(o.id)}`); } catch (e) { d = {}; }
      const place = [o.city, o.province && o.province.value].filter(Boolean).filter((x, k, a) => a.indexOf(x) === k).join(', ');
      const wp = infojobsWorkplace_(o.teleworking && o.teleworking.value);
      const text = [d.description || '', d.minRequirements ? 'Requirements:\n' + d.minRequirements : (o.requirementMin ? 'Requirements:\n' + o.requirementMin : ''),
        d.desiredRequirements ? 'Nice to have:\n' + d.desiredRequirements : '', o.salaryDescription ? 'Salary: ' + o.salaryDescription : '']
        .filter(Boolean).join('\n\n');
      out.push({
        id: 'infojobs:' + o.id, source: 'InfoJobs', title: o.title, company: (o.author && o.author.name) || '',
        location: (place ? place + ', ' : '') + 'Spain' + (wp ? ` (${wp})` : ''), url: o.link || '', applyType: 'external',
        posted: String(o.published || o.updated || '').slice(0, 10), description: htmlToText_(text),
      });
    });
  });
  return out;
}

/**
 * Relocate.me: jobs that come with relocation support. Its job sitemap is read, and only the pages of jobs in
 * your relocation countries are fetched (their JobPosting data has the full text).
 */
function fetchRelocateMe_(countrySlugs, keepTitle) {
  const r = UrlFetchApp.fetch('https://relocate.me/sitemap-jobs.xml', { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode() + ' for the job sitemap');
  const urls = (r.getContentText().match(/<loc>[^<]+<\/loc>/g) || []).map(x => x.replace(/<\/?loc>/g, '').trim())
    .filter(u => countrySlugs.indexOf((u.match(/^https:\/\/relocate\.me\/([^/]+)\//) || [])[1]) !== -1)
    .slice(0, 25);
  const out = [];
  urls.forEach((u, i) => {
    if (i) Utilities.sleep(700);
    try {
      const p = UrlFetchApp.fetch(u, { muteHttpExceptions: true });
      if (p.getResponseCode() !== 200) return;
      const job = jobPostingFromHtml_(p.getContentText());
      if (!job || !keepTitle(job.title)) return;
      const addr = (job.jobLocation && job.jobLocation.address) || {};
      out.push({
        id: 'relocateme:' + ((u.match(/-(\d+)\/?$/) || [])[1] || u), source: 'Relocate.me', title: htmlToText_(job.title || ''),
        company: htmlToText_((job.hiringOrganization && job.hiringOrganization.name) || ''),
        location: [addr.addressLocality, addr.addressCountry].filter(Boolean).join(', '), url: u, applyType: 'external',
        posted: String(job.datePosted || '').slice(0, 10), description: htmlToText_(job.description || ''),
      });
    } catch (e) { /* one page failing doesn't stop the others */ }
  });
  return out;
}

/** The first schema.org JobPosting in a page's JSON-LD, or null. */
function jobPostingFromHtml_(html) {
  const re = /<script[^>]*application\/ld\+json[^>]*>([\s\S]*?)<\/script>/g;
  let m;
  while ((m = re.exec(html))) {
    try {
      const j = JSON.parse(m[1]);
      const list = Array.isArray(j) ? j : (j['@graph'] || [j]);
      const found = list.find(o => o && o['@type'] === 'JobPosting');
      if (found) return found;
    } catch (e) { /* not JSON, keep looking */ }
  }
  return null;
}
