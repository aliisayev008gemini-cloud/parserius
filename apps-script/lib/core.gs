/**
 * Parserius — Google Sheets back end (library code).
 *
 * Every entry point takes a `ctx` object: { __parserius, ss, props, script, lock(), ui() }.
 * The stub in each person's sheet passes its own ctx, so nothing is shared between people.
 * When this code is pasted directly into a sheet (no library), defaultCtx_() builds the same ctx.
 *
 * Library rule: never use PropertiesService / ScriptApp / LockService / SpreadsheetApp.getActive
 * or getUi outside defaultCtx_(). Inside a library they point at storage shared by every user.
 *
 * It never applies to anything.
 */

// ───────────────────────────── layout ─────────────────────────────

const TABS = { JOBS: 'Jobs', MATCHES: 'Matches', PROFILE: 'Profile', SETTINGS: 'Settings', LOG: 'Log', COST: 'Cost' };

const COST_HEADER = ['Date', 'Time', 'Model', 'Purpose', 'Prompt tokens', 'Completion tokens', 'Cost USD'];

const COLS = [
  'ID', 'Source', 'Added', 'Posted', 'Title', 'Company', 'Location', 'Job URL', 'Apply type',
  'AI status', 'Eligible', 'Seniority', 'Role match', 'Blockers', 'Evidence', 'Reason', 'Cover letter',
  'My status', 'Notes', 'Description',
];
const C = {};
COLS.forEach((name, i) => { C[name] = i + 1; });

// AI status values
const ST = { NEW: 'NEW', SKIPPED: 'SKIPPED', CHECKED: 'CHECKED', MATCH: 'MATCH', ERROR: 'ERROR' };

// ───────────────────────────── context ─────────────────────────────

/** The ctx for code running as a plain (pasted) script. The only place that touches the globals. */
function defaultCtx_() {
  return {
    __parserius: true,
    ss: SpreadsheetApp.getActive(),
    props: PropertiesService.getScriptProperties(),
    script: ScriptApp,
    lock: () => LockService.getScriptLock(),
    ui: () => SpreadsheetApp.getUi(),
  };
}

/** Triggers pass an event object as the first argument; anything that isn't our ctx is ignored. */
function resolveCtx_(x) {
  return x && x.__parserius === true ? x : defaultCtx_();
}

// ───────────────────────────── helpers ─────────────────────────────

function ensureToken_(ctx) {
  let t = ctx.props.getProperty('EXT_TOKEN');
  if (!t) { t = Utilities.getUuid().replace(/-/g, ''); ctx.props.setProperty('EXT_TOKEN', t); }
  return t;
}

function sheet_(ctx, name) {
  const sh = ctx.ss.getSheetByName(name);
  if (!sh) throw new Error(`Tab "${name}" not found. Run Job Parser → 1. Setup.`);
  return sh;
}

function getOrCreate_(ss, name) {
  return ss.getSheetByName(name) || ss.insertSheet(name);
}

/** Same company + same title = probably a repost. Must match dupKey() in the extension. */
function dupKey_(company, title) {
  return (String(company || '') + '|' + String(title || '')).toLowerCase().replace(/\s+/g, ' ').trim();
}

function idColumn_(sh) {
  const last = sh.getLastRow();
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0]));
}

function countStatus_(sh, status) {
  const last = sh.getLastRow();
  if (last < 2) return 0;
  return sh.getRange(2, C['AI status'], last - 1, 1).getValues().filter(r => r[0] === status).length;
}

function getJson_(url) {
  const r = UrlFetchApp.fetch(url, { muteHttpExceptions: true, headers: { Accept: 'application/json' } });
  if (r.getResponseCode() !== 200) throw new Error(`HTTP ${r.getResponseCode()} from ${url}`);
  return JSON.parse(r.getContentText());
}

function parseJson_(text) {
  const t = String(text).replace(/```(?:json)?/gi, '');
  const a = t.indexOf('{'), b = t.lastIndexOf('}');
  if (a === -1 || b <= a) throw new Error('Model did not return JSON: ' + t.slice(0, 200));
  return JSON.parse(t.slice(a, b + 1));
}

function htmlToText_(html) {
  return String(html)
    .replace(/<(br|\/p|\/div|\/li|\/h\d|\/ul|\/ol)[^>]*>/gi, '\n')
    .replace(/<li[^>]*>/gi, '• ')
    .replace(/<[^>]+>/g, '')
    .replace(/&nbsp;/g, ' ').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;|&#x27;|&apos;/g, "'")
    .replace(/&#(\d+);/g, (m, n) => String.fromCharCode(Number(n)))
    .replace(/&amp;/g, '&')
    .replace(/[ \t]+/g, ' ').replace(/\n\s*\n\s*\n+/g, '\n\n').trim();
}

/** Stops text like "=..." or "+..." from being treated as a formula. */
function safe_(v) {
  const s = String(v == null ? '' : v);
  return /^[=+\-@]/.test(s) ? "'" + s : s;
}

function re_(pattern) {
  try { return new RegExp(pattern, 'i'); } catch (e) { return /$^/; }
}

function colLetter_(n) {
  let s = '';
  while (n > 0) { const m = (n - 1) % 26; s = String.fromCharCode(65 + m) + s; n = Math.floor((n - 1) / 26); }
  return s;
}

function json_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

function log_(ctx, fn, msg) {
  try {
    const sh = ctx.ss.getSheetByName(TABS.LOG);
    if (!sh) return;
    sh.appendRow([new Date(), fn, String(msg).slice(0, 2000)]);
    if (sh.getLastRow() > 1000) sh.deleteRows(2, 200);
  } catch (e) { /* logging must never break a run */ }
}

/**
 * Age in days of a posted date, or null if unknown.
 * Accepts Date objects (Sheets turns "2026-10-29" into a date), "2026-10-29...",
 * and LinkedIn-style "3 days ago" / "2 weeks ago" / "5 hours ago" / "Reposted 1 month ago".
 */
function ageDays_(posted) {
  if (posted == null || posted === '') return null;
  let d = null;
  if (posted instanceof Date) d = posted;
  else {
    const t = String(posted).trim().toLowerCase();
    const rel = t.match(/(\d+)\s*(minute|min|hour|hr|day|week|wk|month|mo|year|yr)s?\s*ago/);
    if (rel) {
      const n = Number(rel[1]);
      const unit = rel[2];
      const per = /^(minute|min)/.test(unit) ? 1 / 1440 : /^(hour|hr)/.test(unit) ? 1 / 24 :
        unit === 'day' ? 1 : /^(week|wk)/.test(unit) ? 7 : /^(month|mo)/.test(unit) ? 30 : 365;
      return n * per;
    }
    if (/just now|today|moments ago/.test(t)) return 0;
    if (/yesterday/.test(t)) return 1;
    const iso = t.match(/^(\d{4})-(\d{2})-(\d{2})/);
    d = iso ? new Date(Date.UTC(+iso[1], +iso[2] - 1, +iso[3])) : new Date(posted);
  }
  if (!d || isNaN(d.getTime())) return null;
  return Math.max(0, (Date.now() - d.getTime()) / 86400000);
}
