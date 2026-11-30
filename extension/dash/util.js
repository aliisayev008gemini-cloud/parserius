// Small helpers for the dashboard. Pure (no DOM access at load), so they are unit-tested in Node.

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * el('button', { class: 'primary', onclick: fn, title: 'x' }, 'Save') → <button>.
 * Strings become text nodes (never HTML); arrays are flattened; null/false children are skipped.
 * attrs: `class`, `text`, `value`, `checked`, `disabled`, on<event> handlers, anything else → setAttribute.
 */
function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v == null || v === false) return;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'readOnly') node[k] = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  });
  const add = c => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(add); return; }
    node.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return node;
}

/** Is the sheet code new enough for this dashboard? Old code answers unknown actions like an "add". */
function checkCompat(info) {
  if (!info) return { ok: false, message: 'No answer from your sheet.' };
  if (info.ok === false) return { ok: false, message: String(info.error || 'Your sheet answered with an error.') };
  if (typeof info.version !== 'number' || info.version < EXPECTED_SHEET_VERSION) {
    return { ok: false, message: `Your sheet code is out of date. Update it (see Connection) — the dashboard needs version ${EXPECTED_SHEET_VERSION}.` };
  }
  return { ok: true };
}

/** First-run steps. info: the sheet's `info` answer (or null); ext: { webAppUrl, token, modelsTested, cvSaved }. */
function buildChecklist(info, ext) {
  const i = info || {};
  const e = ext || {};
  return [
    { id: 'connect', label: 'Connect your sheet', done: !!(e.webAppUrl && e.token && i.ok) },
    { id: 'key', label: 'Add your OpenRouter key', done: !!i.keySet },
    { id: 'models', label: 'Test the AI models', done: !!e.modelsTested },
    { id: 'cv', label: 'Paste your CV', done: !!e.cvSaved },
    { id: 'prefs', label: 'Fill in your preferences', done: !!i.prefsComplete },
    { id: 'schedule', label: 'Turn on the schedule', done: !!i.schedule },
  ];
}

// ───────────── preferences form ↔ sheet settings ─────────────

const LEVELS = ['junior', 'middle', 'senior', 'lead', 'unclear'];
const splitList = v => String(v == null ? '' : v).split(/[,\n]/).map(x => x.trim()).filter(Boolean);

/** Sheet preferences → form model. Roles matching a catalog id or label become checkboxes; the rest is free text. */
function prefsToForm(prefs, catalog) {
  const p = prefs || {};
  const roles = {};
  catalog.forEach(f => { roles[f.id] = false; });
  const free = [];
  splitList(p.target_roles).forEach(item => {
    const k = item.toLowerCase();
    const f = catalog.find(x => x.id === k || x.label.toLowerCase() === k);
    if (f) roles[f.id] = true; else free.push(item);
  });
  const allowed = splitList(p.allowed_levels).map(x => x.toLowerCase());
  const levels = {};
  LEVELS.forEach(l => { levels[l] = allowed.indexOf(l) !== -1; });
  const s = k => String(p[k] == null ? '' : p[k]);
  return {
    country: s('candidate_country'), timezone: s('candidate_timezone'), years: s('candidate_years'), summary: s('candidate_summary'),
    roles, freeRoles: free.join(', '), levels,
    languages: s('work_languages'), industries: s('excluded_industries'), regions: s('regions_include_me'),
    excludes: s('places_exclude_me'), priority: s('priority_locations'), keywords: s('board_keywords'),
    relocation: s('relocation_countries'), needsVisa: !/^no$/i.test(s('needs_visa_sponsorship').trim()),
    visaUnmentionedOk: !/^no$/i.test(s('visa_not_mentioned_ok').trim()), minSalary: s('min_salary'), companyBoards: s('company_boards'),
  };
}

/** Form model → sheet preferences (the exact inverse of prefsToForm; roles in catalog order, then free text). */
function formToPrefs(form, catalog) {
  const roles = catalog.filter(f => form.roles && form.roles[f.id]).map(f => f.id).concat(splitList(form.freeRoles));
  return {
    candidate_country: form.country, candidate_timezone: form.timezone, candidate_years: form.years, candidate_summary: form.summary,
    target_roles: roles.join(', '),
    allowed_levels: LEVELS.filter(l => form.levels && form.levels[l]).join(', '),
    work_languages: form.languages, excluded_industries: form.industries, regions_include_me: form.regions,
    places_exclude_me: form.excludes, priority_locations: form.priority, board_keywords: form.keywords,
    relocation_countries: form.relocation, needs_visa_sponsorship: form.needsVisa ? 'yes' : 'no',
    visa_not_mentioned_ok: form.visaUnmentionedOk ? 'yes' : 'no', min_salary: form.minSalary, company_boards: form.companyBoards,
  };
}

/** LinkedIn limits form values → limits (the rules the old popup used: clamp to range, order pairs). */
function clampLimits(v) {
  const num = (x, min, max) => { const n = Math.round(Number(x)); return Math.min(max, Math.max(min, isNaN(n) ? min : n)); };
  const pair = (a, b, min, max) => { const x = num(a, min, max), y = num(b, min, max); return [Math.min(x, y), Math.max(x, y)]; };
  return {
    jobsPerSession: pair(v.jpsMin, v.jpsMax, 1, 1000),
    maxSessionMinutes: num(v.maxMin, 0, 600),
    breakBetweenSessionsMin: pair(v.brMin, v.brMax, 0, 600),
    sessionsPerDay: num(v.spd, 1, 50),
    dailyJobCap: num(v.jpd, 1, 2000),
    activeHours: pair(v.hFrom, v.hTo, 0, 24),
    autoContinue: !!v.auto,
    maxPagesPerSearch: num(v.maxPages, 0, 100),
    newestFirst: !!v.newest,
    stopWhenNothingNew: !!v.stopNew,
  };
}

/** Job links come from the web: only http(s) may become a clickable link (no javascript:, data:, …). */
function safeUrl(u) {
  const s = String(u == null ? '' : u).trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

function fmtMoney(n) {
  return '$' + (Number(n) || 0).toFixed(2);
}

function fmtAgo(iso) {
  const t = Date.parse(iso);
  if (!iso || isNaN(t)) return '—';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
