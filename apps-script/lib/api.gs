// ───────────────────────────── web app (extension + dashboard) ─────────────────────────────
//
// POST body (JSON, sent as text/plain to avoid a CORS preflight): { token, action, ...params }.
// Every answer is { ok: true, ... } or { ok: false, error }. A missing action means "add" (old extension).

const CODE_VERSION = 2;

const ACTIONS = {
  add: apiAdd_,
  check: apiCheck_,
  info: apiInfo_,
  listJobs: apiListJobs_,
  getJob: apiGetJob_,
  getLog: apiGetLog_,
  getCost: apiGetCost_,
  getRules: apiGetRules_,
  getPreferences: apiGetPreferences_,
  getProfile: apiGetProfile_,
};

function doPost(e, ctx) {
  ctx = resolveCtx_(ctx);
  let body;
  try {
    body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
  } catch (err) {
    return json_({ ok: false, error: 'bad request: not JSON' });
  }
  const token = ctx.props.getProperty('EXT_TOKEN');
  if (!token || body.token !== token) return json_({ ok: false, error: 'bad token' });
  const action = body.action || 'add';
  if (!Object.prototype.hasOwnProperty.call(ACTIONS, action)) return json_({ ok: false, error: 'unknown action: ' + action });
  try {
    return json_(ACTIONS[action](body, ctx));
  } catch (err) {
    log_(ctx, 'web app', `${action} error: ${err}`);
    return json_({ ok: false, error: String(err.message || err) });
  }
}

function doGet(e, ctx) {
  return json_({ ok: true, service: 'job-parser', version: CODE_VERSION });
}

// ───────────── extension (LinkedIn) ─────────────

function apiAdd_(body, ctx) {
  const jobs = (Array.isArray(body.jobs) ? body.jobs : []).map(normalizeExternal_);
  const res = addJobs_(ctx, jobs);
  const where = body.meta && body.meta.search ? ` (${body.meta.search} p${body.meta.page})` : '';
  log_(ctx, 'extension', `received ${jobs.length}${where}, added ${res.added} (pre-skipped ${res.skipped}), duplicates ${res.dupes}`);
  return { ok: true, added: res.added, skipped: res.skipped, dupes: res.dupes };
}

/** Which of these LinkedIn ids / company|title keys are already in the sheet (skip opening them). */
function apiCheck_(body, ctx) {
  const sh = sheet_(ctx, TABS.JOBS);
  const last = sh.getLastRow();
  const rows = last < 2 ? [] : sh.getRange(2, 1, last - 1, C['Company']).getValues();
  const ids = new Set(rows.map(r => String(r[C['ID'] - 1])));
  const keys = new Set(rows.map(r => dupKey_(r[C['Company'] - 1], r[C['Title'] - 1])));
  return {
    ok: true,
    known: (body.ids || []).filter(id => ids.has(String(id))),
    knownKeys: (body.keys || []).filter(k => keys.has(String(k))),
  };
}

// ───────────── dashboard: read ─────────────

function apiInfo_(body, ctx) {
  const s = getSettings_(ctx);
  const rows = readJobRows_(ctx);
  const counts = { NEW: 0, SKIPPED: 0, CHECKED: 0, MATCH: 0, ERROR: 0 };
  let openMatches = 0;
  rows.forEach(v => {
    const st = v[C['AI status'] - 1];
    if (counts[st] !== undefined) counts[st]++;
    if (st === ST.MATCH && isOpen_(v[C['My status'] - 1])) openMatches++;
  });
  let sources = {};
  try { sources = JSON.parse(ctx.props.getProperty('SOURCE_HEALTH') || '{}'); } catch (e) { sources = {}; }
  return {
    ok: true,
    version: CODE_VERSION,
    counts,
    openMatches,
    lastFetch: ctx.props.getProperty('LAST_FETCH') || '',
    lastAi: ctx.props.getProperty('LAST_AI') || '',
    schedule: ctx.script.getProjectTriggers().some(t => t.getHandlerFunction() === 'processNewJobs'),
    keySet: !!ctx.props.getProperty('OPENROUTER_KEY'),
    prefsComplete: preferencesComplete_(s),
    costToday: todaysCost_(ctx),
    budget: dailyBudget_(s),
    sources,
  };
}

function apiListJobs_(body, ctx) {
  const limit = Math.min(200, Math.max(1, Number(body.limit) || 50));
  const offset = Math.max(0, Number(body.offset) || 0);
  const q = String(body.q || '').toLowerCase().trim();
  const views = readJobRows_(ctx).map(jobView_).reverse().filter(j => {
    if (body.status && j.status !== body.status) return false;
    if (body.source && j.source !== body.source) return false;
    if (body.myStatus === 'open') { if (!isOpen_(j.myStatus)) return false; }
    else if (body.myStatus && j.myStatus !== body.myStatus) return false;
    if (q && [j.title, j.company, j.location].join(' ').toLowerCase().indexOf(q) === -1) return false;
    return true;
  });
  return { ok: true, total: views.length, jobs: views.slice(offset, offset + limit) };
}

function apiGetJob_(body, ctx) {
  const v = readJobRows_(ctx).find(r => String(r[C['ID'] - 1]) === String(body.id));
  if (!v) return { ok: false, error: 'not found' };
  const job = jobView_(v);
  job.letter = String(v[C['Cover letter'] - 1] || '');
  job.description = String(v[C['Description'] - 1] || '');
  return { ok: true, job };
}

function apiGetLog_(body, ctx) {
  const limit = Math.min(1000, Math.max(1, Number(body.limit) || 200));
  const sh = ctx.ss.getSheetByName(TABS.LOG);
  const rows = sh && sh.getLastRow() > 1 ? sh.getRange(2, 1, sh.getLastRow() - 1, 3).getValues() : [];
  const lines = rows.reverse().slice(0, limit).map(r => ({ time: isoOf_(r[0]), fn: String(r[1]), message: String(r[2]) }));
  return { ok: true, lines };
}

function apiGetCost_(body, ctx) {
  const maxDays = Math.min(365, Math.max(1, Number(body.days) || 30));
  const sh = ctx.ss.getSheetByName(TABS.COST);
  const tz = ctx.ss.getSpreadsheetTimeZone();
  const byDay = {};
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, COST_HEADER.length).getValues().forEach(r => {
      const d = r[0] instanceof Date ? Utilities.formatDate(r[0], tz, 'yyyy-MM-dd') : String(r[0]).slice(0, 10);
      if (!d) return;
      byDay[d] = byDay[d] || { date: d, cost: 0, calls: 0 };
      byDay[d].cost += Number(r[6]) || 0;
      byDay[d].calls++;
    });
  }
  const days = Object.keys(byDay).sort().reverse().slice(0, maxDays)
    .map(d => ({ date: d, cost: Math.round(byDay[d].cost * 1e6) / 1e6, calls: byDay[d].calls }));
  return { ok: true, days, today: todaysCost_(ctx), budget: dailyBudget_(getSettings_(ctx)) };
}

function apiGetRules_(body, ctx) {
  const s = getSettings_(ctx);
  return { ok: true, rules: effectiveRules_(s, ctx), maxAgeDays: Number(s.max_age_days) || 7 };
}

function apiGetPreferences_(body, ctx) {
  const s = getSettings_(ctx);
  const prefs = {}, settings = {}, overrides = {};
  PREF_KEYS.forEach(k => { prefs[k] = s[k] == null ? '' : s[k]; });
  RULE_KEYS.forEach(k => { overrides[k] = s[k] == null ? '' : s[k]; });
  DEFAULT_SETTINGS.forEach(r => {
    const k = r[0];
    if (PREF_KEYS.indexOf(k) === -1 && RULE_KEYS.indexOf(k) === -1) settings[k] = s[k];
  });
  const help = {};
  DEFAULT_SETTINGS.forEach(r => { help[r[0]] = r[2]; });
  return {
    ok: true, prefs, settings, overrides, help,
    generated: generateRules_(s),
    catalog: ROLE_CATALOG.map(f => ({ id: f.id, label: f.label, group: f.group, linkedin: f.linkedin })),
  };
}

function apiGetProfile_(body, ctx) {
  const sh = ctx.ss.getSheetByName(TABS.PROFILE);
  return { ok: true, cv: sh ? String(sh.getRange('A2').getValue() || '') : '' };
}
