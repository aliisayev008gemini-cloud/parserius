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

  return {
    remotive: remotive.slice(0, MAX_QUERIES_PER_BOARD),
    remoteok: uniq(keywords.map(k => k.toLowerCase().trim().replace(/\s+/g, '-'))).slice(0, MAX_QUERIES_PER_BOARD),
    wwr: uniq([].concat(...roles.families.map(f => f.wwr))).slice(0, MAX_QUERIES_PER_BOARD),
    himalayas: keywords.slice(0, MAX_QUERIES_PER_BOARD),
  };
}

function fetchBoards(ctx) {
  ctx = resolveCtx_(ctx);
  const s = getSettings_(ctx);
  if (!preferencesComplete_(s)) { log_(ctx, 'fetchBoards', PREFS_MISSING_MSG); return; }
  const enabled = String(s.sources_enabled || '').toLowerCase();
  const q = boardQueries_(s);
  const sources = [
    ['Remotive', fetchRemotive_, q.remotive], ['RemoteOK', fetchRemoteOK_, q.remoteok],
    ['WeWorkRemotely', fetchWWR_, q.wwr], ['Himalayas', fetchHimalayas_, q.himalayas],
  ];
  const all = [], summary = [], health = {};
  sources.forEach(([name, fn, queries]) => {
    if (enabled.indexOf(name.toLowerCase()) === -1) return;
    if (!queries.length) { health[name] = 'no matching queries'; return; }
    try {
      const jobs = fn(queries);
      all.push(...jobs);
      summary.push(`${name}: ${jobs.length}`);
      health[name] = 'ok';
    } catch (err) {
      const msg = String(err.message || err);
      summary.push(`${name}: ERROR ${msg.slice(0, 200)}`);
      health[name] = 'error: ' + msg.slice(0, 120);
    }
  });
  ctx.props.setProperty('SOURCE_HEALTH', JSON.stringify(health));
  ctx.props.setProperty('LAST_FETCH', new Date().toISOString());
  const res = addJobs_(ctx, all);
  log_(ctx, 'fetchBoards', `${summary.join(' | ') || 'no sources'} → new ${res.added} (pre-skipped ${res.skipped}, sent to AI ${res.added - res.skipped}), already known ${res.dupes}`);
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
