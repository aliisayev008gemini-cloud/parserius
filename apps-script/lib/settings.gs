// ───────────────────────────── settings & profile ─────────────────────────────

const PREF_KEYS = ['candidate_country', 'candidate_timezone', 'candidate_years', 'candidate_summary', 'target_roles',
  'allowed_levels', 'work_languages', 'excluded_industries', 'regions_include_me', 'places_exclude_me',
  'priority_locations', 'board_keywords', 'relocation_countries', 'needs_visa_sponsorship', 'visa_not_mentioned_ok',
  'min_salary', 'company_boards'];

const RULE_KEYS = ['title_include', 'title_exclude', 'location_allow', 'location_deny', 'location_priority',
  'location_maybe', 'description_allow', 'workplace_deny', 'location_relocate'];

const PREFS_MISSING_MSG = 'Finish your preferences in the dashboard (country and roles).';

const SOURCES_DEFAULT = 'Remotive,RemoteOK,WeWorkRemotely,Himalayas,Jobicy,Jobgether,RelocateMe,CompanyBoards';
/** Default source lists of earlier versions: a sheet still using one gets the new default (once per schema). */
const SOURCES_OLD_DEFAULTS = ['Remotive,RemoteOK,WeWorkRemotely,Himalayas', 'Remotive,RemoteOK,WeWorkRemotely,Himalayas,Jobicy,Adzuna,CompanyBoards',
  'Remotive,RemoteOK,WeWorkRemotely,Himalayas,Jobicy,Jobgether,Adzuna,InfoJobs,RelocateMe,CompanyBoards'];
const SOURCES_SCHEMA = '5';

const RULE_HELP = 'Empty = generated from your preferences. Fill in to override (regex).';

const DEFAULT_SETTINGS = [
  // your preferences (the dashboard edits these as a form)
  ['candidate_country', '', 'The country you live in. The AI only marks jobs you can apply to from there.'],
  ['candidate_timezone', '', 'Your timezone, e.g. UTC+4. Used when a job only asks for a timezone.'],
  ['candidate_years', '', 'Years of experience (a number).'],
  ['candidate_summary', '', 'One line about you for the AI, e.g. "Backend engineer, Python/Go".'],
  ['target_roles', '', 'Roles you want: names or ids from the role list in the dashboard, plus any other job titles. Comma-separated.'],
  ['allowed_levels', 'middle, unclear', 'Levels you apply for: junior, middle, senior, lead, unclear (= the posting does not say).'],
  ['work_languages', 'English', 'Languages you can work in. Jobs that require another language are not matches.'],
  ['excluded_industries', '', 'Industries to avoid, e.g. gambling, defense.'],
  ['regions_include_me', 'worldwide', 'Regions whose remote jobs include you, e.g. EMEA, Europe, worldwide.'],
  ['places_exclude_me', '', 'Locations that never include you, e.g. USA, Canada, India.'],
  ['priority_locations', '', 'Places whose jobs are always checked by the AI, e.g. cities you would like.'],
  ['board_keywords', '', 'Extra search words for the job boards.'],
  ['relocation_countries', '', 'Countries you want to move to for work, e.g. Spain. On-site, hybrid and remote jobs located there go to the AI, which checks visa sponsorship.'],
  ['needs_visa_sponsorship', 'yes', 'yes = you need the employer to sponsor a work permit in those countries (jobs that refuse sponsorship are not matches). no = you can already work there.'],
  ['visa_not_mentioned_ok', 'yes', 'yes = a job in a relocation country that says nothing about visas can still be a match (marked "visa not mentioned"). no = only jobs that offer sponsorship or relocation.'],
  ['min_salary', '', 'Lowest yearly gross salary (EUR) you accept. A job that states a lower EUR salary is not a match; unknown salaries pass. Empty = off. Skilled-worker visas often have a salary floor: check the current figure for your route.'],
  ['company_boards', '', 'Company career boards to watch, comma-separated: greenhouse:slug, lever:slug, ashby:slug, or the board URL (e.g. https://jobs.ashbyhq.com/acme).'],
  // AI, letters, sources
  ['filter_model', 'google/gemini-2.5-flash', 'Cheap model that screens every job. Any model ID from openrouter.ai/models.'],
  ['letter_model', 'anthropic/claude-sonnet-4.5', 'Stronger model, used only for matches (cover letters).'],
  ['batch_size', '15', 'How many NEW jobs the AI checks per run (runs every 15 min).'],
  ['letter_max_words', '170', 'Cover letter length limit.'],
  ['letter_extra_points', '', 'Extra instructions for every letter.'],
  ['digest_email', '', 'Email address for a daily digest of new matches (best fit first). Empty = no email. Sending needs a one-time permission: run Job Parser → Setup after updating.'],
  ['digest_hour', '8', 'Hour of the day (0-23, the sheet time zone) after which the daily digest is sent.'],
  ['follow_up_days', '7', 'Days after applying with no news before a job shows under "Follow up" in the dashboard.'],
  ['letter_language', 'auto', 'Language of cover letters: auto (the language the job posting is written in), or a language name, e.g. English.'],
  ['signature', 'Your Name', 'Name under the letter. Add links on new lines if you want (LinkedIn, GitHub).'],
  ['daily_ai_budget_usd', '0.50', 'AI stops for the day once this much (USD) was spent today.'],
  ['max_age_days', '7', 'Jobs posted longer ago than this are skipped without AI. Jobs without a date are kept.'],
  ['sources_enabled', SOURCES_DEFAULT, 'Job boards to fetch every 6 hours. Remove a name to disable it.'],
  ['description_max_chars', '15000', 'Longer descriptions are cut (saves AI cost and sheet space).'],
  // free rules: generated from your preferences unless you fill them in
  ['title_include', '', RULE_HELP + ' A title must match this, or the job is skipped without AI.'],
  ['title_exclude', '', RULE_HELP + ' A title matching this is skipped without AI.'],
  ['location_allow', '', RULE_HELP + ' A location matching this always goes to the AI.'],
  ['location_deny', '', RULE_HELP + ' A location matching this is skipped without AI.'],
  ['location_priority', '', RULE_HELP + ' Locations matching this always go to the AI.'],
  ['location_maybe', '', RULE_HELP + ' A location matching this goes to the AI unless location_deny matches.'],
  ['description_allow', '', RULE_HELP + ' Any other location goes to the AI only if the description matches this.'],
  ['workplace_deny', '', RULE_HELP + ' Location text matching this (On-site / Hybrid) is skipped without AI.'],
  ['location_relocate', '', RULE_HELP + ' A location matching this (a relocation country or its cities) always goes to the AI, even on-site or hybrid.'],
];

// ───────────── upgrading sheets made before preferences existed ─────────────

/** The regex defaults Parserius shipped with before preferences existed (exact strings). */
const LEGACY_RULE_DEFAULTS = {
  title_include: 'devops|dev ops|platform|\\bsre\\b|site reliability|reliability engineer|mlops|ml ops|ml platform|ml infrastructure|infrastructure engineer|cloud engineer|kubernetes',
  title_exclude: 'senior|\\bsr\\b|\\bsr\\.|staff|principal|\\blead\\b|head of|manager|director|\\bvp\\b|junior|\\bjr\\b|\\bjr\\.|intern|trainee|graduate|architect|sales|recruit|account exec|support specialist',
  location_deny: '\\b(usa?|u\\.s\\.|united states|us only|canada|north america|latam|latin america|americas|brazil|mexico|india|philippines|australia|new zealand|uk only|japan|singapore)\\b',
  location_allow: 'worldwide|anywhere|global|emea|azerbaijan',
  workplace_deny: '\\bon-?site\\b|\\bhybrid\\b|in[- ]office',
  location_priority: 'cyprus|serbia|limassol|nicosia|larnaca|paphos|belgrade|novi sad',
  location_maybe: 'europe|\\beu\\b|european|middle east|remote|utc|gmt|\\bcet\\b|\\bcest\\b|\\beet\\b|time ?zone|caucasus|\\bcis\\b',
  description_allow: 'worldwide|anywhere|\\bemea\\b|azerbaijan',
};

/** Rule keys whose old default is reproduced by the generated rule, so it can be cleared. */
const LEGACY_CLEARABLE = ['title_include', 'title_exclude', 'location_allow', 'location_deny', 'location_priority', 'description_allow'];

/** Preferences that reproduce the original user's behaviour; written into sheets that already had jobs. */
const AUTHOR_PREFS = {
  candidate_country: 'Azerbaijan', candidate_timezone: 'UTC+4', candidate_years: '2.5', candidate_summary: 'DevOps/MLOps engineer',
  target_roles: 'devops, sre, ml-eng, platform, cloud-infra', allowed_levels: 'middle, unclear', work_languages: 'English, Russian',
  excluded_industries: 'gambling, defense', regions_include_me: 'worldwide, EMEA',
  places_exclude_me: 'USA, US, U.S., United States, US only, Canada, North America, LATAM, Latin America, Americas, Brazil, Mexico, India, Philippines, Australia, New Zealand, UK only, Japan, Singapore',
  priority_locations: 'Cyprus, Serbia, Limassol, Nicosia, Larnaca, Paphos, Belgrade, Novi Sad', board_keywords: '',
};

/**
 * Upgrades a sheet: fills preferences for sheets that already had jobs (keeps their behaviour),
 * clears regex settings still equal to the old defaults (they become generated), adds the Cost tab.
 * Safe to run any number of times.
 */
function migrate_(ctx) {
  const ss = ctx.ss;
  const res = { filledPrefs: false, cleared: [], sourcesAdded: false };
  const jobs = ss.getSheetByName(TABS.JOBS);
  const set = ss.getSheetByName(TABS.SETTINGS);
  if (set && set.getLastRow() > 1) {
    const rows = set.getRange(2, 1, set.getLastRow() - 1, 2).getValues();
    const stored = {};
    rows.forEach(([k, v]) => { if (k) stored[String(k).trim()] = String(v == null ? '' : v).trim(); });
    // Only once, on the first run of this version: a sheet from the first version (it had jobs and stored
    // its rules as regex values) gets the preferences that reproduce what it did. Never again after that,
    // so a person's own preferences are never overwritten.
    if (!ctx.props.getProperty('PREFS_SCHEMA')) {
      const firstVersionSheet = LEGACY_CLEARABLE.some(k => stored[k]);
      if (firstVersionSheet && jobs && jobs.getLastRow() >= 2 && !stored.candidate_country) {
        saveSettings_(ctx, AUTHOR_PREFS);
        res.filledPrefs = true;
      }
      ctx.props.setProperty('PREFS_SCHEMA', '2');
    }
    const clear = {};
    LEGACY_CLEARABLE.forEach(k => {
      if (stored[k] && stored[k] === LEGACY_RULE_DEFAULTS[k]) { clear[k] = ''; res.cleared.push(k); }
    });
    if (res.cleared.length) saveSettings_(ctx, clear);
    // New job sources: a sheet that still has the old default list gets the new one (once).
    if (ctx.props.getProperty('SOURCES_SCHEMA') !== SOURCES_SCHEMA) {
      if (SOURCES_OLD_DEFAULTS.indexOf(String(stored.sources_enabled || '').replace(/\s+/g, '')) !== -1) {
        saveSettings_(ctx, { sources_enabled: SOURCES_DEFAULT });
        res.sourcesAdded = true;
      }
      ctx.props.setProperty('SOURCES_SCHEMA', SOURCES_SCHEMA);
      // keys of sources that were removed (Adzuna, InfoJobs) are not kept
      ['ADZUNA_APP_ID', 'ADZUNA_APP_KEY', 'INFOJOBS_CLIENT_ID', 'INFOJOBS_CLIENT_SECRET'].forEach(k => ctx.props.deleteProperty(k));
    }
  }
  const cost = getOrCreate_(ss, TABS.COST);
  if (cost.getLastRow() === 0) cost.getRange(1, 1, 1, COST_HEADER.length).setValues([COST_HEADER]);
  return res;
}

const DEFAULT_PROFILE = `Replace this text with your own CV. The AI uses ONLY what is written here for cover letters.

Your Name — Job title. X years of experience.
Languages: ...

EXPERIENCE
Company — Job title (year – present)
- What you built, with tools and results (numbers help).
- ...

Previous company / freelance — Job title (year – year)
- ...

SKILLS
...

EDUCATION & CERTIFICATIONS
- ...`;

function getSettings_(ctx) {
  const out = {};
  DEFAULT_SETTINGS.forEach(r => { out[r[0]] = r[1]; });
  const sh = ctx.ss.getSheetByName(TABS.SETTINGS);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(([k, v]) => {
      if (k && v !== '' && v != null) out[String(k).trim()] = String(v).trim();
    });
  }
  return out;
}

/** "a, b\nc" → ['a', 'b', 'c']. Accepts numbers, null and stray spaces. */
function listSetting_(v) {
  if (v == null) return [];
  return String(v).split(/[,\n]/).map(x => x.trim()).filter(Boolean);
}

/** True when the person has said where they live and what they want. */
function preferencesComplete_(s) {
  return !!(String(s.candidate_country || '').trim() && String(s.target_roles || '').trim());
}

/** Writes key → value into the Settings tab: updates existing rows, appends new keys. */
function saveSettings_(ctx, obj) {
  const sh = getOrCreate_(ctx.ss, TABS.SETTINGS);
  if (sh.getLastRow() === 0) sh.getRange(1, 1, 1, 3).setValues([['Key', 'Value', 'What it does']]);
  const last = sh.getLastRow();
  const keys = last > 1 ? sh.getRange(2, 1, last - 1, 1).getValues().map(r => String(r[0]).trim()) : [];
  const add = [];
  Object.keys(obj).forEach(k => {
    const v = obj[k] == null ? '' : String(obj[k]);
    const i = keys.indexOf(k);
    if (i !== -1) sh.getRange(i + 2, 2).setValue(safe_(v));
    else add.push([k, safe_(v), '']);
  });
  if (add.length) sh.getRange(sh.getLastRow() + 1, 1, add.length, 3).setValues(add);
}

function getProfile_(ctx) {
  const sh = ctx.ss.getSheetByName(TABS.PROFILE);
  const p = sh ? String(sh.getRange('A2').getValue() || '') : '';
  return p || DEFAULT_PROFILE;
}
