'use strict';
// Behaviour of the free rules as they were before preferences existed (author's defaults).

const isoDaysAgo = n => new Date(Date.now() - n * 86400000).toISOString().slice(0, 10);

const LEGACY_CASES = [
  { name: 'worldwide', job: { title: 'DevOps Engineer', location: 'Worldwide' }, skip: false },
  { name: 'senior', job: { title: 'Senior DevOps Engineer', location: 'Worldwide' }, skip: true },
  { name: 'other-role', job: { title: 'Frontend Developer', location: 'Worldwide' }, skip: true },
  { name: 'usa', job: { title: 'Platform Engineer', location: 'USA' }, skip: true },
  { name: 'usa-or-ww', job: { title: 'Platform Engineer', location: 'USA or Worldwide' }, skip: false },
  { name: 'onsite', job: { title: 'SRE', location: 'Limassol, Cyprus (On-site)' }, skip: true },
  { name: 'priority', job: { title: 'Site Reliability Engineer', location: 'Nicosia, Cyprus' }, skip: false },
  { name: 'maybe', job: { title: 'MLOps Engineer', location: 'Europe' }, skip: false },
  { name: 'desc-allow', job: { title: 'Cloud Engineer', location: 'Toronto, Ontario', description: 'We hire anywhere in EMEA' }, skip: false },
  { name: 'desc-none', job: { title: 'Cloud Engineer', location: 'Toronto, Ontario', description: 'Office based role' }, skip: true },
  { name: 'old', job: { title: 'DevOps Engineer', location: 'Remote', posted: isoDaysAgo(10) }, skip: true },
  { name: 'lead', job: { title: 'Lead SRE', location: 'EMEA' }, skip: true },
  { name: 'junior', job: { title: 'Junior Platform Engineer', location: 'Azerbaijan' }, skip: true },
  { name: 'no-loc', job: { title: 'Kubernetes Engineer', location: '' }, skip: false },
  { name: 'india', job: { title: 'DevOps Engineer', location: 'India' }, skip: true },
];

// The regex defaults Parserius shipped with before preferences existed (exact strings).
const OLD_RULE_SETTINGS = {
  title_include: 'devops|dev ops|platform|\\bsre\\b|site reliability|reliability engineer|mlops|ml ops|ml platform|ml infrastructure|infrastructure engineer|cloud engineer|kubernetes',
  title_exclude: 'senior|\\bsr\\b|\\bsr\\.|staff|principal|\\blead\\b|head of|manager|director|\\bvp\\b|junior|\\bjr\\b|\\bjr\\.|intern|trainee|graduate|architect|sales|recruit|account exec|support specialist',
  location_deny: '\\b(usa?|u\\.s\\.|united states|us only|canada|north america|latam|latin america|americas|brazil|mexico|india|philippines|australia|new zealand|uk only|japan|singapore)\\b',
  location_allow: 'worldwide|anywhere|global|emea|azerbaijan',
  workplace_deny: '\\bon-?site\\b|\\bhybrid\\b|in[- ]office',
  location_priority: 'cyprus|serbia|limassol|nicosia|larnaca|paphos|belgrade|novi sad',
  location_maybe: 'europe|\\beu\\b|european|middle east|remote|utc|gmt|\\bcet\\b|\\bcest\\b|\\beet\\b|time ?zone|caucasus|\\bcis\\b',
  description_allow: 'worldwide|anywhere|\\bemea\\b|azerbaijan',
};

// People used across tests.
const GEORGIA = { candidate_country: 'Georgia', target_roles: 'backend', allowed_levels: 'middle, senior, unclear',
  regions_include_me: 'EMEA, worldwide', places_exclude_me: 'USA, Canada' };
const PM_DE = { candidate_country: 'Germany', target_roles: 'Product management', allowed_levels: 'middle, senior, unclear',
  regions_include_me: 'Europe, EU, worldwide', places_exclude_me: 'USA' };
// Same values as AUTHOR_PREFS in apps-script/lib/settings.gs (the original user's setup).
const AUTHOR = {
  candidate_country: 'Azerbaijan', candidate_timezone: 'UTC+4', candidate_years: '2.5', candidate_summary: 'DevOps/MLOps engineer',
  target_roles: 'devops, sre, ml-eng, platform, cloud-infra', allowed_levels: 'middle, unclear', work_languages: 'English, Russian',
  excluded_industries: 'gambling, defense', regions_include_me: 'worldwide, EMEA',
  places_exclude_me: 'USA, US, U.S., United States, US only, Canada, North America, LATAM, Latin America, Americas, Brazil, Mexico, India, Philippines, Australia, New Zealand, UK only, Japan, Singapore',
  priority_locations: 'Cyprus, Serbia, Limassol, Nicosia, Larnaca, Paphos, Belgrade, Novi Sad', board_keywords: '',
};

module.exports = { LEGACY_CASES, isoDaysAgo, OLD_RULE_SETTINGS, GEORGIA, PM_DE, AUTHOR };
