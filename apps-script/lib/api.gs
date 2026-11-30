// ───────────────────────────── web app (extension + dashboard) ─────────────────────────────
//
// POST body (JSON, sent as text/plain to avoid a CORS preflight): { token, action, ...params }.
// Every answer is { ok: true, ... } or { ok: false, error }. A missing action means "add" (old extension).

const CODE_VERSION = 3;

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
  applications: apiApplications_,
  updateJob: apiUpdateJob_,
  regenerateLetter: apiRegenerateLetter_,
  savePreferences: apiSavePreferences_,
  saveProfile: apiSaveProfile_,
  setKey: apiSetKey_,
  setSourceKeys: apiSetSourceKeys_,
  testModels: apiTestModels_,
  retryErrors: apiRetryErrors_,
  reapplyRules: apiReapplyRules_,
  rotateToken: apiRotateToken_,
  runNow: apiRunNow_,
  schedule: apiSchedule_,
};

const MY_STATUSES = ['', 'applied', 'skip', 'interview', 'rejected', 'offer'];
const NUMBER_SETTINGS = ['digest_hour', 'follow_up_days', 'min_salary', 'candidate_years', 'daily_ai_budget_usd', 'batch_size', 'letter_max_words', 'max_age_days', 'description_max_chars'];
const YES_NO_SETTINGS = ['needs_visa_sponsorship', 'visa_not_mentioned_ok'];
const CV_MAX_CHARS = 50000;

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
    adzunaSet: !!(ctx.props.getProperty('ADZUNA_APP_ID') && ctx.props.getProperty('ADZUNA_APP_KEY')),
    infojobsSet: !!(ctx.props.getProperty('INFOJOBS_CLIENT_ID') && ctx.props.getProperty('INFOJOBS_CLIENT_SECRET')),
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
  if (body.sort === 'score') {
    // best fit first; among equals, employers based in a relocation country, then the newest (stable sort)
    const reloc = listSetting_(getSettings_(ctx).relocation_countries).map(c => c.toLowerCase());
    const local = j => (reloc.indexOf(String(j.employer || '').toLowerCase()) !== -1 ? 1 : 0);
    views.sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0) || local(b) - local(a));
  }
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
    companySuggestions: companySuggestions_(s),
  };
}

/** Your application pipeline: counts per status, and applications waiting longer than follow_up_days. */
function apiApplications_(body, ctx) {
  const s = getSettings_(ctx);
  const days = Number(s.follow_up_days) || 7;
  const now = Date.now();
  const counts = { applied: 0, interview: 0, offer: 0, rejected: 0 };
  const followUps = [];
  readJobRows_(ctx).map(jobView_).forEach(j => {
    const st = String(j.myStatus || '').toLowerCase();
    if (counts[st] !== undefined) counts[st]++;
    const since = j.statusDate ? Date.parse(j.statusDate) : NaN;
    if (st === 'applied' && !isNaN(since) && now - since >= days * 86400000) followUps.push(j);
  });
  followUps.sort((a, b) => Date.parse(a.statusDate) - Date.parse(b.statusDate)); // waiting longest first
  return { ok: true, counts, followUps: followUps.slice(0, 50), followUpDays: days };
}

function apiGetProfile_(body, ctx) {
  const sh = ctx.ss.getSheetByName(TABS.PROFILE);
  return { ok: true, cv: sh ? String(sh.getRange('A2').getValue() || '') : '' };
}

// ───────────── dashboard: write ─────────────

function apiUpdateJob_(body, ctx) {
  if (body.myStatus !== undefined && MY_STATUSES.indexOf(String(body.myStatus)) === -1) return { ok: false, error: 'bad status' };
  const lock = ctx.lock();
  lock.waitLock(30000);
  try {
    const row = findJobRow_(ctx, body.id);
    if (row === -1) return { ok: false, error: 'not found' };
    const sh = sheet_(ctx, TABS.JOBS);
    if (body.myStatus !== undefined) {
      const before = String(sh.getRange(row, C['My status']).getValue() || '');
      sh.getRange(row, C['My status']).setValue(String(body.myStatus));
      if (before !== String(body.myStatus)) sh.getRange(row, C['Status date']).setValue(new Date());
    }
    if (body.followedUp) {
      // restart the follow-up clock and leave a trace in the notes
      sh.getRange(row, C['Status date']).setValue(new Date());
      const notes = String(sh.getRange(row, C['Notes']).getValue() || '');
      const line = 'Followed up on ' + today_(ctx);
      if (body.notes === undefined) sh.getRange(row, C['Notes']).setValue(safe_(notes ? notes + '\n' + line : line));
    }
    if (body.notes !== undefined) sh.getRange(row, C['Notes']).setValue(safe_(body.notes));
    if (body.letter !== undefined) sh.getRange(row, C['Cover letter']).setValue(safe_(body.letter));
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

function apiRegenerateLetter_(body, ctx) {
  const key = ctx.props.getProperty('OPENROUTER_KEY');
  if (!key) return { ok: false, error: 'No OpenRouter key yet. Set it in Connection.' };
  const s = getSettings_(ctx);
  if (todaysCost_(ctx) >= dailyBudget_(s)) return { ok: false, error: 'Daily AI budget reached' };
  const row = findJobRow_(ctx, body.id);
  if (row === -1) return { ok: false, error: 'not found' };
  const sh = sheet_(ctx, TABS.JOBS);
  const v = sh.getRange(row, 1, 1, COLS.length).getValues()[0];
  const job = { title: v[C['Title'] - 1], company: v[C['Company'] - 1], location: v[C['Location'] - 1], description: v[C['Description'] - 1] };
  const letter = writeLetter_(job, getProfile_(ctx), s, key, ctx);
  sh.getRange(row, C['Cover letter']).setValue(safe_(letter));
  return { ok: true, letter };
}

/** Validates everything first; writes nothing unless all of it is valid. */
function apiSavePreferences_(body, ctx) {
  const otherKeys = DEFAULT_SETTINGS.map(r => r[0]).filter(k => PREF_KEYS.indexOf(k) === -1 && RULE_KEYS.indexOf(k) === -1);
  const groups = [[body.prefs, PREF_KEYS], [body.settings, otherKeys], [body.overrides, RULE_KEYS]];
  const out = {};
  for (const [obj, allowed] of groups) {
    if (!obj) continue;
    for (const k of Object.keys(obj)) {
      if (allowed.indexOf(k) === -1) return { ok: false, error: 'unknown setting: ' + k, field: k };
      const v = String(obj[k] == null ? '' : obj[k]).trim();
      if (NUMBER_SETTINGS.indexOf(k) !== -1 && v !== '' && !(Number(v) >= 0)) return { ok: false, error: k + ' must be a number (0 or more)', field: k };
      if (k === 'digest_email' && v && !/^[^@\s]+@[^@\s]+\.[^@\s]+$/.test(v)) return { ok: false, error: 'digest_email is not an email address', field: k };
      if (k === 'digest_hour' && v !== '' && !(Number(v) >= 0 && Number(v) <= 23)) return { ok: false, error: 'digest_hour must be 0 to 23', field: k };
      if (YES_NO_SETTINGS.indexOf(k) !== -1 && v !== '' && !/^(yes|no)$/i.test(v)) return { ok: false, error: k + ' must be yes or no', field: k };
      if (RULE_KEYS.indexOf(k) !== -1 && v) {
        try { new RegExp(v, 'i'); } catch (e) { return { ok: false, error: k + ' is not a valid regex', field: k }; }
      }
      out[k] = v;
    }
  }
  if (Object.keys(out).length) saveSettings_(ctx, out);
  return { ok: true, generated: generateRules_(getSettings_(ctx)) };
}

function apiSaveProfile_(body, ctx) {
  const cv = String(body.cv == null ? '' : body.cv);
  if (cv.length > CV_MAX_CHARS) return { ok: false, error: `CV is too long (max ${CV_MAX_CHARS} characters)` };
  getOrCreate_(ctx.ss, TABS.PROFILE).getRange('A2').setValue(safe_(cv));
  return { ok: true };
}

/** Write-only: the key is stored, never sent back. */
function apiSetKey_(body, ctx) {
  const key = String(body.key || '').trim();
  if (!/^sk-or-/.test(key)) return { ok: false, error: 'That does not look like an OpenRouter key (it starts with sk-or-).' };
  ctx.props.setProperty('OPENROUTER_KEY', key);
  return { ok: true };
}

/**
 * Write-only, like the OpenRouter key. Send the Adzuna pair (adzunaAppId, adzunaAppKey) or the InfoJobs pair
 * (infojobsClientId, infojobsClientSecret); a pair sent empty is removed.
 */
function apiSetSourceKeys_(body, ctx) {
  if (body.infojobsClientId !== undefined || body.infojobsClientSecret !== undefined) {
    const cid = String(body.infojobsClientId || '').trim(), sec = String(body.infojobsClientSecret || '').trim();
    if (!cid && !sec) {
      ctx.props.deleteProperty('INFOJOBS_CLIENT_ID');
      ctx.props.deleteProperty('INFOJOBS_CLIENT_SECRET');
      return { ok: true, infojobsSet: false };
    }
    if (!/^[A-Za-z0-9._-]{8,128}$/.test(cid) || !/^[A-Za-z0-9._-]{8,256}$/.test(sec)) {
      return { ok: false, error: 'Paste both the InfoJobs Client ID and Client Secret of your app.' };
    }
    ctx.props.setProperty('INFOJOBS_CLIENT_ID', cid);
    ctx.props.setProperty('INFOJOBS_CLIENT_SECRET', sec);
    return { ok: true, infojobsSet: true };
  }
  const id = String(body.adzunaAppId || '').trim(), key = String(body.adzunaAppKey || '').trim();
  if (!id && !key) {
    ctx.props.deleteProperty('ADZUNA_APP_ID');
    ctx.props.deleteProperty('ADZUNA_APP_KEY');
    return { ok: true, adzunaSet: false };
  }
  if (!/^[A-Za-z0-9]{4,64}$/.test(id) || !/^[A-Za-z0-9]{8,64}$/.test(key)) {
    return { ok: false, error: 'Paste both the Adzuna Application ID and the Application key (letters and digits only).' };
  }
  ctx.props.setProperty('ADZUNA_APP_ID', id);
  ctx.props.setProperty('ADZUNA_APP_KEY', key);
  return { ok: true, adzunaSet: true };
}

function apiTestModels_(body, ctx) {
  return { ok: true, results: testModelsCore_(ctx) };
}

function apiRetryErrors_(body, ctx) {
  return { ok: true, count: retryErrorsCore_(ctx) };
}

function apiReapplyRules_(body, ctx) {
  return { ok: true, changed: reapplyRulesCore_(ctx) };
}

function apiRotateToken_(body, ctx) {
  const token = Utilities.getUuid().replace(/-/g, '');
  ctx.props.setProperty('EXT_TOKEN', token);
  log_(ctx, 'web app', 'Extension token changed');
  return { ok: true, token };
}

function apiRunNow_(body, ctx) {
  if (['fetch', 'ai'].indexOf(body.what) === -1) return { ok: false, error: 'what must be "fetch" or "ai"' };
  return { ok: true, scheduled: runNowCore_(ctx, body.what) };
}

function apiSchedule_(body, ctx) {
  if (typeof body.set === 'boolean') scheduleCore_(ctx, body.set);
  return { ok: true, on: scheduleOn_(ctx) };
}
