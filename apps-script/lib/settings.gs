// ───────────────────────────── settings & profile ─────────────────────────────

const DEFAULT_SETTINGS = [
  ['filter_model', 'google/gemini-2.5-flash', 'Cheap model that screens every job. Any model ID from openrouter.ai/models.'],
  ['letter_model', 'anthropic/claude-sonnet-4.5', 'Stronger model, used only for matches (cover letters).'],
  ['batch_size', '15', 'How many NEW jobs the AI checks per run (runs every 15 min).'],
  ['letter_max_words', '170', 'Cover letter length limit.'],
  ['letter_extra_points', '', 'Extra instructions for every letter.'],
  ['signature', 'Your Name', 'Name under the letter. Add links on new lines if you want (LinkedIn, GitHub).'],
  ['title_include', 'devops|dev ops|platform|\\bsre\\b|site reliability|reliability engineer|mlops|ml ops|ml platform|ml infrastructure|infrastructure engineer|cloud engineer|kubernetes',
    'Regex. A title must match this, or the job is skipped without AI.'],
  ['title_exclude', 'senior|\\bsr\\b|\\bsr\\.|staff|principal|\\blead\\b|head of|manager|director|\\bvp\\b|junior|\\bjr\\b|\\bjr\\.|intern|trainee|graduate|architect|sales|recruit|account exec|support specialist',
    'Regex. A title matching this is skipped without AI (middle only).'],
  ['location_deny', '\\b(usa?|u\\.s\\.|united states|us only|canada|north america|latam|latin america|americas|brazil|mexico|india|philippines|australia|new zealand|uk only|japan|singapore)\\b',
    'Regex. Location matching this is skipped without AI...'],
  ['location_allow', 'worldwide|anywhere|global|emea|azerbaijan',
    '...unless it also matches this (e.g. "USA or Worldwide"). A location matching this always goes to the AI.'],
  ['workplace_deny', '\\bon-?site\\b|\\bhybrid\\b|in[- ]office',
    'Regex. Location text matching this (LinkedIn adds "(On-site)" / "(Hybrid)") is skipped without AI.'],
  ['location_priority', 'cyprus|serbia|limassol|nicosia|larnaca|paphos|belgrade|novi sad',
    'Regex. Locations matching this always go to the AI, which still requires "remote from anywhere" or similar.'],
  ['location_maybe', 'europe|\\beu\\b|european|middle east|remote|utc|gmt|\\bcet\\b|\\bcest\\b|\\beet\\b|time ?zone|caucasus|\\bcis\\b',
    'Regex. A location matching this goes to the AI (if it doesn\'t match location_deny), and the AI decides strictly.'],
  ['description_allow', 'worldwide|anywhere|\\bemea\\b|azerbaijan',
    'Regex. Any other location (e.g. "Toronto, Ontario") goes to the AI only if the description matches this; otherwise it is skipped without AI.'],
  ['max_age_days', '7', 'Jobs posted longer ago than this are skipped without AI. Jobs without a date are kept.'],
  ['sources_enabled', 'Remotive,RemoteOK,WeWorkRemotely,Himalayas', 'Job boards to fetch every 6 hours. Remove a name to disable it.'],
  ['description_max_chars', '15000', 'Longer descriptions are cut (saves AI cost and sheet space).'],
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

function getProfile_(ctx) {
  const sh = ctx.ss.getSheetByName(TABS.PROFILE);
  const p = sh ? String(sh.getRange('A2').getValue() || '') : '';
  return p || DEFAULT_PROFILE;
}
