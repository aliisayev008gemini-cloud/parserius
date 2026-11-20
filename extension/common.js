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

// Same idea as the sheet's free rules. The sheet checks again anyway.
const RULES = {
  titleInclude: /devops|dev ops|platform|\bsre\b|site reliability|reliability engineer|mlops|ml ops|ml platform|ml infrastructure|infrastructure engineer|cloud engineer|kubernetes/i,
  titleExclude: /senior|\bsr\b|\bsr\.|staff|principal|\blead\b|head of|manager|director|\bvp\b|junior|\bjr\b|\bjr\.|intern|trainee|graduate|architect|sales|recruit|account exec|support specialist/i,
  workplaceDeny: /\bon-?site\b|\bhybrid\b|in[- ]office/i,
  locationDeny: /\b(usa?|u\.s\.|united states|us only|canada|north america|latam|latin america|americas|brazil|mexico|india|philippines|australia|new zealand|uk only|japan|singapore)\b/i,
  locationAllow: /worldwide|anywhere|global|emea|azerbaijan/i,
  maxAgeDays: 7,
};

const KW = 'devops%20OR%20%22platform%20engineer%22%20OR%20SRE%20OR%20mlops';
const DEFAULT_SEARCHES = [
  { label: 'Cyprus', url: `https://www.linkedin.com/jobs/search-results/?keywords=${KW}&geoId=106774002&f_TPR=r604800` },
  { label: 'Serbia', url: `https://www.linkedin.com/jobs/search-results/?keywords=${KW}&geoId=101855366&f_TPR=r604800` },
  { label: 'EMEA', url: `https://www.linkedin.com/jobs/search-results/?keywords=${KW}&geoId=91000007&f_TPR=r604800` },
  { label: 'Europe', url: `https://www.linkedin.com/jobs/search-results/?keywords=${KW}&geoId=100506914&f_TPR=r604800` },
];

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
  return {
    limits: (settings && settings.limits) || {},
    webAppUrl: (settings && settings.webAppUrl) || '',
    token: (settings && settings.token) || '',
    searches: (settings && settings.searches && settings.searches.length) ? settings.searches : DEFAULT_SEARCHES,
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
