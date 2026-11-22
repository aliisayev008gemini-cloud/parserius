// ───────────────────────────── job boards ─────────────────────────────

function fetchBoards(ctx) {
  ctx = resolveCtx_(ctx);
  const s = getSettings_(ctx);
  if (!preferencesComplete_(s)) { log_(ctx, 'fetchBoards', PREFS_MISSING_MSG); return; }
  const enabled = String(s.sources_enabled || '').toLowerCase();
  const sources = [
    ['Remotive', fetchRemotive_], ['RemoteOK', fetchRemoteOK_],
    ['WeWorkRemotely', fetchWWR_], ['Himalayas', fetchHimalayas_],
  ];
  const all = [], summary = [];
  sources.forEach(([name, fn]) => {
    if (enabled.indexOf(name.toLowerCase()) === -1) return;
    try {
      const jobs = fn();
      all.push(...jobs);
      summary.push(`${name}: ${jobs.length}`);
    } catch (err) {
      summary.push(`${name}: ERROR ${String(err.message || err).slice(0, 200)}`);
    }
  });
  const res = addJobs_(ctx, all);
  log_(ctx, 'fetchBoards', `${summary.join(' | ')} → new ${res.added} (pre-skipped ${res.skipped}, sent to AI ${res.added - res.skipped}), already known ${res.dupes}`);
}

function fetchRemotive_() {
  // Remotive asks for light use; this runs 4×/day with 2 requests.
  const urls = [
    'https://remotive.com/api/remote-jobs?category=devops',
    'https://remotive.com/api/remote-jobs?search=mlops',
  ];
  const out = [];
  urls.forEach(u => {
    (getJson_(u).jobs || []).forEach(j => out.push({
      id: 'remotive:' + j.id, source: 'Remotive', title: j.title, company: j.company_name,
      location: j.candidate_required_location || '', url: j.url, applyType: 'external',
      posted: String(j.publication_date || '').slice(0, 10), description: htmlToText_(j.description || ''),
    }));
  });
  return out;
}

function fetchRemoteOK_() {
  const out = [];
  ['devops', 'sre', 'mlops'].forEach((tag, i) => {
    if (i) Utilities.sleep(1500);
    const arr = getJson_('https://remoteok.com/api?tag=' + tag);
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

function fetchWWR_() {
  const r = UrlFetchApp.fetch('https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss', { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode());
  const channel = XmlService.parse(r.getContentText()).getRootElement().getChild('channel');
  return channel.getChildren('item').map(it => {
    const raw = it.getChildText('title') || '';
    const idx = raw.indexOf(':');
    const link = it.getChildText('link') || '';
    const guid = it.getChildText('guid') || link;
    const pub = new Date(it.getChildText('pubDate') || '');
    return {
      id: 'wwr:' + guid.replace(/^https?:\/\/[^/]+/, ''), source: 'WeWorkRemotely',
      company: idx > 0 ? raw.slice(0, idx).trim() : '', title: idx > 0 ? raw.slice(idx + 1).trim() : raw,
      location: it.getChildText('region') || '', url: link, applyType: 'external',
      posted: isNaN(pub) ? '' : Utilities.formatDate(pub, 'UTC', 'yyyy-MM-dd'),
      description: htmlToText_(it.getChildText('description') || ''),
    };
  });
}

function fetchHimalayas_() {
  const raw = [];
  ['devops', 'platform engineer', 'site reliability', 'mlops'].forEach(q => {
    try {
      const d = getJson_('https://himalayas.app/jobs/api/search?q=' + encodeURIComponent(q));
      raw.push(...(d.jobs || []));
    } catch (e) { /* search endpoint unavailable — fallback below */ }
  });
  if (!raw.length) {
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
