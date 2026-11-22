// ───────────────────────────── settings & profile ─────────────────────────────

const PREF_KEYS = ['candidate_country', 'candidate_timezone', 'candidate_years', 'candidate_summary', 'target_roles',
  'allowed_levels', 'work_languages', 'excluded_industries', 'regions_include_me', 'places_exclude_me',
  'priority_locations', 'board_keywords'];

const RULE_KEYS = ['title_include', 'title_exclude', 'location_allow', 'location_deny', 'location_priority',
  'location_maybe', 'description_allow', 'workplace_deny'];

const PREFS_MISSING_MSG = 'Finish your preferences in the dashboard (country and roles).';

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
  // AI, letters, sources
  ['filter_model', 'google/gemini-2.5-flash', 'Cheap model that screens every job. Any model ID from openrouter.ai/models.'],
  ['letter_model', 'anthropic/claude-sonnet-4.5', 'Stronger model, used only for matches (cover letters).'],
  ['batch_size', '15', 'How many NEW jobs the AI checks per run (runs every 15 min).'],
  ['letter_max_words', '170', 'Cover letter length limit.'],
  ['letter_extra_points', '', 'Extra instructions for every letter.'],
  ['signature', 'Your Name', 'Name under the letter. Add links on new lines if you want (LinkedIn, GitHub).'],
  ['daily_ai_budget_usd', '0.50', 'AI stops for the day once this much (USD) was spent today.'],
  ['max_age_days', '7', 'Jobs posted longer ago than this are skipped without AI. Jobs without a date are kept.'],
  ['sources_enabled', 'Remotive,RemoteOK,WeWorkRemotely,Himalayas', 'Job boards to fetch every 6 hours. Remove a name to disable it.'],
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
];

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
