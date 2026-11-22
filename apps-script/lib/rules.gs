// ───────────────────────────── free rules (no AI cost) ─────────────────────────────

/** Returns a skip reason, or '' if the job should go to the AI. */
function prefilter_(j, s) {
  const title = String(j.title || '');
  const loc = String(j.location || '');
  const age = ageDays_(j.posted);
  const maxAge = Number(s.max_age_days) || 7;
  if (age !== null && age > maxAge) return `Posted ${Math.floor(age)} days ago (limit ${maxAge})`;
  if (!re_(s.title_include).test(title)) return 'Title is not a DevOps/Platform/SRE/MLOps role';
  if (re_(s.title_exclude).test(title)) return 'Title level/type excluded (middle only)';
  if (loc && re_(s.workplace_deny).test(loc)) return 'Not remote: ' + loc;
  if (re_(s.location_allow).test(loc)) return '';
  if (loc && re_(s.location_priority).test(loc)) return '';
  if (loc && re_(s.location_deny).test(loc)) return 'Location excludes Azerbaijan: ' + loc;
  if (!loc || re_(s.location_maybe).test(loc)) return '';
  if (re_(s.description_allow).test(String(j.description || ''))) return '';
  return 'Location is a specific place and the description has no worldwide/EMEA/Azerbaijan mention: ' + loc;
}
