// ───────────────────────────── free rules (no AI cost) ─────────────────────────────

/** Words/phrases → one case-insensitive regex string matching any of them as whole words. */
function listToRegex_(items) {
  const parts = [];
  (items || []).forEach(it => {
    const t = String(it == null ? '' : it).trim();
    if (!t) return;
    const p = t.replace(/[.*+?^${}()|[\]\\\/]/g, '\\$&').replace(/\s+/g, '\\s+');
    if (parts.indexOf(p) === -1) parts.push(p);
  });
  if (!parts.length) return '(?!)';
  return '(?<![a-z0-9])(?:' + parts.join('|') + ')(?![a-z0-9])';
}

const WORKPLACE_DENY_DEFAULT = '\\bon-?site\\b|\\bhybrid\\b|in[- ]office';
const LOCATION_MAYBE_WORDS = ['remote', 'utc', 'gmt', 'time zone', 'timezone', 'cet', 'cest', 'eet', 'europe', 'eu', 'european', 'emea'];

/** The free rules generated from the person's preferences (before any manual overrides). */
function generateRules_(s) {
  const roles = selectedRoles_(s);
  const include = [];
  roles.families.forEach(f => f.titleWords.forEach(w => include.push(w)));
  roles.free.forEach(w => include.push(w));

  const allowed = listSetting_(s.allowed_levels).map(x => x.toLowerCase());
  let exclude = [];
  ['junior', 'senior', 'lead'].forEach(l => { if (allowed.indexOf(l) === -1) exclude = exclude.concat(LEVEL_WORDS[l]); });
  exclude = exclude.concat(ALWAYS_EXCLUDE_WORDS);
  roles.families.forEach(f => { exclude = exclude.concat(f.notWords); });
  const keep = {};
  roles.families.forEach(f => f.allowWords.forEach(w => { keep[w.toLowerCase()] = true; }));
  include.forEach(w => { keep[String(w).toLowerCase()] = true; });
  exclude = exclude.filter(w => !keep[w.toLowerCase()]);

  const country = listSetting_(s.candidate_country);
  const regions = listSetting_(s.regions_include_me);
  return {
    title_include: listToRegex_(include),
    title_exclude: listToRegex_(exclude),
    location_allow: listToRegex_(['worldwide', 'anywhere', 'global'].concat(regions, country)),
    location_deny: listToRegex_(listSetting_(s.places_exclude_me)),
    location_priority: listToRegex_(listSetting_(s.priority_locations)),
    location_maybe: listToRegex_(LOCATION_MAYBE_WORDS.concat(regions, country)),
    description_allow: listToRegex_(['worldwide', 'anywhere'].concat(regions, country)),
    workplace_deny: WORKPLACE_DENY_DEFAULT,
  };
}

/**
 * The rules actually used: a filled-in override wins when it is a valid regex,
 * otherwise the rule generated from the preferences. Invalid overrides are logged (when ctx is given).
 */
function effectiveRules_(s, ctx) {
  const gen = generateRules_(s);
  const out = {};
  RULE_KEYS.forEach(k => {
    const v = String(s[k] == null ? '' : s[k]).trim();
    if (!v) { out[k] = gen[k]; return; }
    try { new RegExp(v, 'i'); out[k] = v; } catch (e) {
      out[k] = gen[k];
      if (ctx) log_(ctx, 'rules', `Invalid override for ${k}, using generated rule`);
    }
  });
  return out;
}

/** Returns a skip reason, or '' if the job should go to the AI. */
function prefilter_(j, rules, s) {
  const title = String(j.title || '');
  const loc = String(j.location || '');
  const age = ageDays_(j.posted);
  const maxAge = Number(s.max_age_days) || 7;
  if (age !== null && age > maxAge) return `Posted ${Math.floor(age)} days ago (limit ${maxAge})`;
  if (!re_(rules.title_include).test(title)) return 'Title is not one of your roles';
  if (re_(rules.title_exclude).test(title)) return 'Title level/type excluded';
  if (loc && re_(rules.workplace_deny).test(loc)) return 'Not remote: ' + loc;
  if (re_(rules.location_allow).test(loc)) return '';
  if (loc && re_(rules.location_priority).test(loc)) return '';
  if (loc && re_(rules.location_deny).test(loc)) return `Location excludes ${String(s.candidate_country || '').trim() || 'you'}: ${loc}`;
  if (!loc || re_(rules.location_maybe).test(loc)) return '';
  if (re_(rules.description_allow).test(String(j.description || ''))) return '';
  return "Location is a specific place and the description doesn't say you can apply: " + loc;
}
