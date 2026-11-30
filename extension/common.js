// Shared by popup.js and content.js.

// Defaults. Everything marked "editable" can be changed in the popup → Settings → Limits.
const LIMITS = {
  sessionsPerDay: 6,              // editable
  maxSessionMinutes: 0,           // editable, 0 = no time limit (session ends by job count)
  jobsPerSession: [40, 70],       // editable
  dailyJobCap: 250,               // editable
  breakBetweenSessionsMin: [10, 25], // editable
  autoContinue: true,             // editable: start the next session by itself after the break
  cardDelaySec: [3, 12],          // skewed: mostly 4–7 s, sometimes long
  readPauseChance: 1 / 6,
  readPauseSec: [15, 40],
  microBreakEvery: [10, 20],
  microBreakSec: [30, 90],
  pageTurnSec: [8, 20],
  activeHours: [0, 24],           // local time, start inclusive, end exclusive ([0, 24] = any time)
  cooldownAfterChallengeH: 24,
  maxPagesPerSearch: 0,           // editable, 0 = all pages
  newestFirst: true,              // editable: open searches sorted by most recent (sortBy=DD)
  stopWhenNothingNew: true,       // editable: with newest-first, move to the next search once a page has only known jobs
};

// ───────────── free rules (the same ones the sheet uses) ─────────────

const NEVER = /(?!)/;

/** Offline fallback when the sheet can't be reached and nothing is cached. The sheet checks every job again. */
const DEFAULT_RULES = {
  titleInclude: /devops|dev ops|platform|\bsre\b|site reliability|reliability engineer|mlops|ml ops|ml platform|ml infrastructure|infrastructure engineer|cloud engineer|kubernetes/i,
  titleExclude: /senior|\bsr\b|\bsr\.|staff|principal|\blead\b|head of|manager|director|\bvp\b|junior|\bjr\b|\bjr\.|intern|trainee|graduate|architect|sales|recruit|account exec|support specialist/i,
  workplaceDeny: /\bon-?site\b|\bhybrid\b|in[- ]office/i,
  locationDeny: /\b(usa?|u\.s\.|united states|us only|canada|north america|latam|latin america|americas|brazil|mexico|india|philippines|australia|new zealand|uk only|japan|singapore)\b/i,
  locationAllow: /worldwide|anywhere|global|emea|azerbaijan/i,
  locationPriority: NEVER,
  locationRelocate: NEVER,
  maxAgeDays: 7,
};

/** The sheet's rule strings (getRules) → RegExps. A broken title_include falls back to the default instead of skipping everything. */
function compileRules(strs, maxAgeDays) {
  const rx = (s, fallback) => { try { return s ? new RegExp(s, 'i') : fallback; } catch (e) { return fallback; } };
  strs = strs || {};
  return {
    titleInclude: rx(strs.title_include, DEFAULT_RULES.titleInclude),
    titleExclude: rx(strs.title_exclude, NEVER),
    workplaceDeny: rx(strs.workplace_deny, NEVER),
    locationDeny: rx(strs.location_deny, NEVER),
    locationAllow: rx(strs.location_allow, NEVER),
    locationPriority: rx(strs.location_priority, NEVER),
    locationRelocate: rx(strs.location_relocate, NEVER),
    maxAgeDays: Number(maxAgeDays) || 7,
  };
}

function cardAgeDays(posted) {
  const t = String(posted || '').toLowerCase();
  const m = t.match(/(\d+)\s*(minute|min|hour|hr|day|week|wk|month|mo|year|yr)s?\s*ago/);
  if (!m) return /just now|today/.test(t) ? 0 : (/yesterday/.test(t) ? 1 : null);
  const n = Number(m[1]), u = m[2];
  return n * (/^(minute|min)/.test(u) ? 1 / 1440 : /^(hour|hr)/.test(u) ? 1 / 24 : u === 'day' ? 1 : /^(week|wk)/.test(u) ? 7 : /^(month|mo)/.test(u) ? 30 : 365);
}

/** Free rules on a LinkedIn card alone (same order as the sheet's prefilter). Returns a reason or ''. */
function cardSkipReason(c, rules) {
  const age = cardAgeDays(c.posted);
  if (age !== null && age > rules.maxAgeDays) return 'too old';
  if (!rules.titleInclude.test(c.title)) return 'title not target role';
  if (rules.titleExclude.test(c.title)) return 'title level excluded';
  if (c.location && rules.locationRelocate && rules.locationRelocate.test(c.location)) return ''; // a country you want to move to
  if (rules.workplaceDeny.test(c.location)) return 'not remote';
  if (rules.locationAllow.test(c.location)) return '';
  if (rules.locationPriority.test(c.location)) return '';
  if (rules.locationDeny.test(c.location)) return 'location excluded';
  return '';
}

/** Rules from the sheet (cached); on failure the cache, else DEFAULT_RULES. sendSheet(body) → Promise<answer>. */
async function getRules(sendSheet) {
  try {
    const res = await sendSheet({ action: 'getRules' });
    if (res && res.ok && res.rules) {
      await chrome.storage.local.set({ rulesCache: { at: Date.now(), rules: res.rules, maxAgeDays: res.maxAgeDays } });
      return compileRules(res.rules, res.maxAgeDays);
    }
  } catch (e) { /* fall through to the cache */ }
  const { rulesCache } = await chrome.storage.local.get('rulesCache');
  return rulesCache ? compileRules(rulesCache.rules, rulesCache.maxAgeDays) : DEFAULT_RULES;
}

// ───────────── connecting and versions ─────────────

const EXPECTED_SHEET_VERSION = 3;
// Where the latest versions are announced (the maintainer changes this if the repository moves).
const VERSION_URL = 'https://raw.githubusercontent.com/aliisayev008gemini-cloud/parserius/main/version.json';
// …/macros/s/<id>/exec, or for Google Workspace accounts …/a/macros/<domain>/s/<id>/exec
const WEB_APP_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+|macros)\/s\/[^/]+\/exec$/;

/** "PRS1.<base64url JSON {u, t}>" from the sheet's "Connect extension" → { webAppUrl, token }. */
function parseConnectCode(code) {
  const bad = () => new Error('That is not a Parserius connect code.');
  const m = String(code || '').trim().match(/^PRS1\.([A-Za-z0-9_-]+=*)$/);
  if (!m) throw bad();
  let data;
  try {
    let b = m[1].replace(/=+$/, '').replace(/-/g, '+').replace(/_/g, '/');
    while (b.length % 4) b += '=';
    data = JSON.parse(new TextDecoder().decode(Uint8Array.from(atob(b), ch => ch.charCodeAt(0))));
  } catch (e) { throw bad(); }
  if (!data || !WEB_APP_URL_RE.test(String(data.u)) || typeof data.t !== 'string' || !data.t) throw bad();
  return { webAppUrl: data.u, token: data.t };
}

/** Dotted version compare: -1, 0 or 1. */
function compareVersions(a, b) {
  const pa = String(a).split('.').map(Number), pb = String(b).split('.').map(Number);
  for (let i = 0; i < Math.max(pa.length, pb.length); i++) {
    const x = pa[i] || 0, y = pb[i] || 0;
    if (x !== y) return x < y ? -1 : 1;
  }
  return 0;
}

// ───────────── LinkedIn searches ─────────────

/** LinkedIn location ids (geoId) of countries, by lower-case English name. Others are searched by name only. */
const LINKEDIN_GEO_IDS = { spain: '105646813' };

/**
 * Last-week searches per role family: first one per relocation country (any workplace: on-site, hybrid, remote),
 * then one worldwide. [{label, linkedin}], ['Spain'] → [{label, url}].
 */
function defaultSearches(families, relocationCountries) {
  const base = 'https://www.linkedin.com/jobs/search-results/?keywords=';
  const out = [];
  (relocationCountries || []).map(c => String(c).trim()).filter(Boolean).forEach(country => {
    const geo = LINKEDIN_GEO_IDS[country.toLowerCase()];
    (families || []).forEach(f => out.push({
      label: `${f.label} — ${country}`,
      url: `${base}${encodeURIComponent(f.linkedin)}&location=${encodeURIComponent(country)}${geo ? '&geoId=' + geo : ''}&f_TPR=r604800`,
    }));
  });
  (families || []).forEach(f => out.push({
    label: f.label,
    url: `${base}${encodeURIComponent(f.linkedin)}&geoId=92000000&f_TPR=r604800`,
  }));
  return out;
}

const rand = (a, b) => a + Math.random() * (b - a);
const randInt = (a, b) => Math.round(rand(a, b));
/** Mostly close to a, occasionally up to b. */
const skewed = (a, b) => a + (b - a) * Math.pow(Math.random(), 2.2);
const todayStr = () => new Date().toLocaleDateString('en-CA');
const fmtTime = t => new Date(t).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

const DEFAULT_LIMITS = JSON.parse(JSON.stringify(LIMITS));
const EDITABLE_LIMITS = ['sessionsPerDay', 'maxSessionMinutes', 'jobsPerSession', 'dailyJobCap', 'breakBetweenSessionsMin', 'autoContinue', 'activeHours',
  'maxPagesPerSearch', 'newestFirst', 'stopWhenNothingNew'];

/** The URL actually opened for a search (adds newest-first sorting if enabled). */
function searchUrl(url) {
  try {
    const u = new URL(url);
    if (LIMITS.newestFirst) u.searchParams.set('sortBy', 'DD');
    u.searchParams.delete('currentJobId');
    return u.toString();
  } catch (e) { return url; }
}

/** Same company + same title = probably a repost of the same job. */
function dupKey(company, title) {
  return (String(company || '') + '|' + String(title || '')).toLowerCase().replace(/\s+/g, ' ').trim();
}

/** Puts the user's saved limits over the defaults (in place, so every file sees them). */
function applyLimits(saved) {
  Object.assign(LIMITS, JSON.parse(JSON.stringify(DEFAULT_LIMITS)));
  if (!saved) return;
  EDITABLE_LIMITS.forEach(k => { if (saved[k] !== undefined && saved[k] !== null) LIMITS[k] = saved[k]; });
}

async function getSettings() {
  const { settings } = await chrome.storage.local.get('settings');
  applyLimits(settings && settings.limits);
  // Earlier versions always saved their searches, so existing installs keep theirs; new people start with none.
  const searches = (settings && Array.isArray(settings.searches)) ? settings.searches : [];
  return {
    limits: (settings && settings.limits) || {},
    webAppUrl: (settings && settings.webAppUrl) || '',
    token: (settings && settings.token) || '',
    searches,
  };
}

async function getState() {
  const { state } = await chrome.storage.local.get('state');
  let s = state || {};
  if (s.day !== todayStr()) {
    s = {
      day: todayStr(), sessionsToday: 0, openedToday: 0, scannedToday: 0, searchIndex: 0,
      nextAllowedAt: s.nextAllowedAt || 0, cooldownUntil: s.cooldownUntil || 0,
      session: null, lastMessage: s.lastMessage || '',
    };
  }
  return s;
}

function saveState(s) {
  return chrome.storage.local.set({ state: s });
}

function canStart(s, now) {
  if (s.session) return { ok: false, reason: 'A session is already running.' };
  if (now < (s.cooldownUntil || 0)) return { ok: false, reason: `Paused after a security check until ${new Date(s.cooldownUntil).toLocaleString()}.` };
  const h = new Date(now).getHours();
  if (h < LIMITS.activeHours[0] || h >= LIMITS.activeHours[1]) return { ok: false, reason: `Outside active hours (${LIMITS.activeHours[0]}:00–${LIMITS.activeHours[1]}:00).` };
  if (s.sessionsToday >= LIMITS.sessionsPerDay) return { ok: false, reason: `Done for today: ${LIMITS.sessionsPerDay} sessions used.` };
  if (s.openedToday >= LIMITS.dailyJobCap) return { ok: false, reason: `Done for today: ${LIMITS.dailyJobCap} jobs opened.` };
  if (now < (s.nextAllowedAt || 0)) return { ok: false, reason: `Break between sessions until ${fmtTime(s.nextAllowedAt)}.` };
  return { ok: true, reason: '' };
}

function newSession(s, now) {
  return {
    no: s.sessionsToday + 1,
    startedAt: now,
    endsAt: LIMITS.maxSessionMinutes > 0 ? now + LIMITS.maxSessionMinutes * rand(0.85, 1) * 60000 : 0, // 0 = no time limit
    jobLimit: randInt(...LIMITS.jobsPerSession),
    opened: 0,
    nextMicroBreakAt: randInt(...LIMITS.microBreakEvery),
  };
}

/** Ends the running session in state s (caller saves). */
function finishSession(s, reason, challenge) {
  const now = Date.now();
  if (s.session) s.sessionsToday += 1;
  s.session = null;
  s.lastSessionEnd = now;
  s.nextAllowedAt = now + rand(...LIMITS.breakBetweenSessionsMin) * 60000;
  if (challenge) s.cooldownUntil = now + LIMITS.cooldownAfterChallengeH * 3600000;
  s.lastMessage = `${new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} — ${reason}`;
  return s;
}

function parseSearches(text) {
  return text.split('\n').map(l => l.trim()).filter(Boolean).map((l, i) => {
    const m = l.match(/^(.*?)\s*\|\s*(https:\/\/\S+)$/);
    return m ? { label: m[1] || `Search ${i + 1}`, url: m[2] } : { label: `Search ${i + 1}`, url: l };
  }).filter(x => /^https:\/\/www\.linkedin\.com\/jobs\//.test(x.url));
}
