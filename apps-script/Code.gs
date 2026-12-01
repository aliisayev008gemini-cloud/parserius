/**
 * Job Parser — Google Sheets back end.
 *
 * Paste this whole file into Extensions → Apps Script (replace Code.gs), save,
 * reload the spreadsheet, then use the "Job Parser" menu, starting with "1. Setup".
 *
 * What it does:
 *  - receives jobs from the Chrome extension (doPost), deduped by job ID
 *  - fetches remote job boards (Remotive, RemoteOK, We Work Remotely, Himalayas)
 *  - pre-filters titles/locations with cheap rules (no AI cost)
 *  - screens the rest with an OpenRouter model, writes cover letters for matches
 *
 * It never applies to anything.
 */

// ───────────────────────────── layout ─────────────────────────────

const TABS = { JOBS: 'Jobs', MATCHES: 'Matches', PROFILE: 'Profile', SETTINGS: 'Settings', LOG: 'Log' };

const COLS = [
  'ID', 'Source', 'Added', 'Posted', 'Title', 'Company', 'Location', 'Job URL', 'Apply type',
  'AI status', 'Eligible', 'Seniority', 'Role match', 'Blockers', 'Evidence', 'Reason', 'Cover letter',
  'My status', 'Notes', 'Description',
];
const C = {};
COLS.forEach((name, i) => { C[name] = i + 1; });

// AI status values
const ST = { NEW: 'NEW', SKIPPED: 'SKIPPED', CHECKED: 'CHECKED', MATCH: 'MATCH', ERROR: 'ERROR' };

const DEFAULT_SETTINGS = [
  ['filter_model', 'anthropic/claude-haiku-5.5', 'Cheap model that screens every job. Any model ID from openrouter.ai/models.'],
  ['letter_model', 'anthropic/claude-sonnet-5.5', 'Stronger model, used only for matches (cover letters).'],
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
  ['location_priority','cyprus|serbia|limassol|nicosia|larnaca|paphos|belgrade|novi sad',
    'Regex. Locations matching this always go to the AI, which still requires "remote from anywhere" or similar.'],
  ['location_maybe','europe|\\beu\\b|european|middle east|remote|utc|gmt|\\bcet\\b|\\bcest\\b|\\beet\\b|time ?zone|caucasus|\\bcis\\b',
    'Regex. A location matching this goes to the AI (if it doesn\'t match location_deny), and the AI decides strictly.'],
  ['description_allow', 'worldwide|anywhere|\\bemea\\b|azerbaijan',
    'Regex. Any other location (e.g. "Toronto, Ontario") goes to the AI only if the description matches this; otherwise it is skipped without AI.'],
  ['max_age_days', '7', 'Jobs posted longer ago than this are skipped without AI. Jobs without a date are kept.'],
  ['sources_enabled','Remotive,RemoteOK,WeWorkRemotely,Himalayas', 'Job boards to fetch every 6 hours. Remove a name to disable it.'],
  ['description_max_chars', '15000', 'Longer descriptions are cut (saves AI cost and sheet space).'],
];

const DEFAULT_PROFILE = `Replace this text with your own CV. The AI uses ONLY what is written here for cover letters.

Your Name — DevOps / MLOps Engineer. X years of experience.
Languages: ...

EXPERIENCE
Company — Job title (year – present)
- What you built, with tools and results (numbers help).
- ...

Previous company / freelance — Job title (year – year)
- ...

SKILLS
Infrastructure: ...
CI/CD: ...
Observability: ...

EDUCATION & CERTIFICATIONS
- ...`;

// ───────────────────────────── menu ─────────────────────────────

function onOpen() {
  SpreadsheetApp.getUi().createMenu('Job Parser')
    .addItem('1. Setup / repair tabs', 'setup')
    .addItem('2. Set OpenRouter API key', 'setApiKey')
    .addItem('3. Test OpenRouter models', 'testOpenRouter')
    .addItem('4. Start automatic schedule', 'installTriggers')
    .addSeparator()
    .addItem('Fetch job boards now', 'fetchBoards')
    .addItem('Run AI on new jobs now', 'processNewJobs')
    .addItem('Retry jobs with errors', 'retryErrors')
    .addItem('Re-apply rules to existing rows', 'reapplyRules')
    .addSeparator()
    .addItem('Show extension token & URL', 'showToken')
    .addItem('Stop automatic schedule', 'removeTriggers')
    .addToUi();
}

function setup() {
  const ss = SpreadsheetApp.getActive();

  // Jobs
  const jobs = getOrCreate_(ss, TABS.JOBS);
  if (jobs.getLastRow() === 0) {
    jobs.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
  }
  jobs.setFrozenRows(1);
  jobs.getRange(2, 1, jobs.getMaxRows() - 1, COLS.length).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  const statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['applied', 'skip', 'interview', 'rejected', 'offer'], true)
    .setAllowInvalid(true).build();
  jobs.getRange(2, C['My status'], jobs.getMaxRows() - 1, 1).setDataValidation(statusRule);
  const widths = { 'ID': 120, 'Source': 90, 'Added': 110, 'Posted': 110, 'Title': 260, 'Company': 160, 'Location': 170,
    'Job URL': 220, 'Apply type': 90, 'AI status': 90, 'Eligible': 70, 'Seniority': 80, 'Role match': 80,
    'Blockers': 110, 'Evidence': 260, 'Reason': 260, 'Cover letter': 320, 'My status': 100, 'Notes': 200 };
  Object.keys(widths).forEach(k => jobs.setColumnWidth(C[k], widths[k]));
  jobs.hideColumns(C['Description']);
  const all = jobs.getRange(2, 1, jobs.getMaxRows() - 1, COLS.length);
  const col = colLetter_(C['AI status']);
  jobs.setConditionalFormatRules([
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(`=$${col}2="${ST.MATCH}"`)
      .setBackground('#d9ead3').setRanges([all]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(`=$${col}2="${ST.ERROR}"`)
      .setBackground('#f4cccc').setRanges([all]).build(),
    SpreadsheetApp.newConditionalFormatRule().whenFormulaSatisfied(`=OR($${col}2="${ST.SKIPPED}",$${col}2="${ST.CHECKED}")`)
      .setFontColor('#999999').setRanges([all]).build(),
  ]);

  // Settings: write defaults, keep values you already changed, add new keys
  const set = getOrCreate_(ss, TABS.SETTINGS);
  if (set.getLastRow() === 0) set.getRange(1, 1, 1, 3).setValues([['Key', 'Value', 'What it does']]).setFontWeight('bold');
  const existingKeys = set.getLastRow() > 1 ? set.getRange(2, 1, set.getLastRow() - 1, 1).getValues().flat() : [];
  const missing = DEFAULT_SETTINGS.filter(r => existingKeys.indexOf(r[0]) === -1);
  if (missing.length) set.getRange(set.getLastRow() + 1, 1, missing.length, 3).setValues(missing);
  set.setFrozenRows(1);
  set.setColumnWidth(1, 170); set.setColumnWidth(2, 420); set.setColumnWidth(3, 420);
  set.getRange('B:C').setWrap(true);

  // Profile
  const prof = getOrCreate_(ss, TABS.PROFILE);
  if (!prof.getRange('A1').getValue()) prof.getRange('A1').setValue('Your profile — the AI uses ONLY this for cover letters. Edit freely.').setFontWeight('bold');
  if (!prof.getRange('A2').getValue()) prof.getRange('A2').setValue(DEFAULT_PROFILE);
  prof.setColumnWidth(1, 900);
  prof.getRange('A2').setWrap(true).setVerticalAlignment('top');

  // Matches: live view of open matches
  const m = getOrCreate_(ss, TABS.MATCHES);
  m.clear();
  m.getRange(1, 1, 1, 7).setValues([['Title', 'Company', 'Location', 'Link', 'Evidence', 'Cover letter', 'Added']]).setFontWeight('bold');
  const L = k => `Jobs!${colLetter_(C[k])}2:${colLetter_(C[k])}`;
  m.getRange('A2').setFormula(
    `=IFERROR(FILTER({${L('Title')},${L('Company')},${L('Location')},${L('Job URL')},${L('Evidence')},${L('Cover letter')},${L('Added')}},` +
    `${L('AI status')}="${ST.MATCH}",${L('My status')}<>"applied",${L('My status')}<>"skip",${L('My status')}<>"rejected"),` +
    `"No open matches yet. Mark jobs as applied/skip in the Jobs tab to remove them from here.")`);
  m.setFrozenRows(1);
  [240, 160, 160, 220, 280, 520, 110].forEach((w, i) => m.setColumnWidth(i + 1, w));
  m.getRange('A:G').setWrap(true).setVerticalAlignment('top');

  // Log
  const log = getOrCreate_(ss, TABS.LOG);
  if (log.getLastRow() === 0) log.getRange(1, 1, 1, 3).setValues([['Time', 'Function', 'Message']]).setFontWeight('bold');
  log.setColumnWidth(3, 700);

  // remove the empty default sheet
  const def = ss.getSheetByName('Sheet1') || ss.getSheetByName('Лист1');
  if (def && def.getLastRow() === 0 && ss.getSheets().length > 1) ss.deleteSheet(def);

  ss.setActiveSheet(m);
  ensureToken_();
  SpreadsheetApp.getUi().alert('Setup done.\n\nNext: Job Parser → 2. Set OpenRouter API key.');
}

function setApiKey() {
  const ui = SpreadsheetApp.getUi();
  const r = ui.prompt('OpenRouter API key', 'Paste your key (starts with sk-or-). It is stored in the script\'s private properties, not in the sheet.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const key = r.getResponseText().trim();
  if (!key) return;
  PropertiesService.getScriptProperties().setProperty('OPENROUTER_KEY', key);
  ui.alert('Key saved. Next: Job Parser → 3. Test OpenRouter models.');
}

function testOpenRouter() {
  const ui = SpreadsheetApp.getUi();
  const key = PropertiesService.getScriptProperties().getProperty('OPENROUTER_KEY');
  if (!key) { ui.alert('No key yet. Use "2. Set OpenRouter API key" first.'); return; }
  const s = getSettings_();
  const lines = [];
  [['filter_model', s.filter_model], ['letter_model', s.letter_model]].forEach(([name, model]) => {
    try {
      const out = callLLM_(key, model, 'You are a test.', 'Reply with exactly: OK', { maxTokens: 300, temperature: 0 });
      lines.push(`✅ ${name} (${model}): ${out.slice(0, 40)}`);
    } catch (err) {
      lines.push(`❌ ${name} (${model}): ${String(err.message || err).slice(0, 300)}`);
    }
  });
  ui.alert(lines.join('\n\n') + '\n\nIf a model fails, put another model ID from openrouter.ai/models into the Settings tab.');
}

function installTriggers() {
  removeTriggers_(true);
  ScriptApp.newTrigger('processNewJobs').timeBased().everyMinutes(15).create();
  ScriptApp.newTrigger('fetchBoards').timeBased().everyHours(6).create();
  SpreadsheetApp.getUi().alert('Schedule started:\n• AI checks new jobs every 15 minutes\n• Job boards are fetched every 6 hours\n\nUse "Fetch job boards now" to get the first batch immediately.');
}

function removeTriggers() {
  removeTriggers_(false);
}

function removeTriggers_(silent) {
  ScriptApp.getProjectTriggers()
    .filter(t => ['processNewJobs', 'fetchBoards'].indexOf(t.getHandlerFunction()) !== -1)
    .forEach(t => ScriptApp.deleteTrigger(t));
  if (!silent) SpreadsheetApp.getUi().alert('Automatic schedule stopped.');
}

function showToken() {
  const token = ensureToken_();
  SpreadsheetApp.getUi().alert(
    'Extension token:\n' + token +
    '\n\nWeb app URL: copy it from Extensions → Apps Script → Deploy → Manage deployments ' +
    '(type Web app, Execute as Me, Who has access Anyone). It ends with /exec.\n' +
    'Check it by opening it in an Incognito window: it should show {"ok":true,"service":"job-parser"}.' +
    '\n\nPaste both into the Chrome extension settings.');
}

function retryErrors() {
  const sh = sheet_(TABS.JOBS);
  const last = sh.getLastRow();
  if (last < 2) return;
  const rng = sh.getRange(2, C['AI status'], last - 1, 1);
  const vals = rng.getValues();
  let n = 0;
  vals.forEach(r => { if (r[0] === ST.ERROR) { r[0] = ST.NEW; n++; } });
  rng.setValues(vals);
  log_('retryErrors', `${n} jobs set back to NEW`);
}

/**
 * Runs the current free rules (age, title, location) over NEW / CHECKED / MATCH rows
 * and marks the ones that fail as SKIPPED. Rows with "My status" filled in are not touched.
 * Cover letters are kept. Already-SKIPPED rows are not revived.
 */
function reapplyRules() {
  const sh = sheet_(TABS.JOBS);
  const last = sh.getLastRow();
  if (last < 2) return;
  const s = getSettings_();
  const data = sh.getRange(2, 1, last - 1, COLS.length).getValues();
  const statusCol = [], reasonCol = [];
  let changed = 0;
  data.forEach(v => {
    let st = v[C['AI status'] - 1];
    let reason = v[C['Reason'] - 1];
    if ([ST.NEW, ST.CHECKED, ST.MATCH].indexOf(st) !== -1 && !v[C['My status'] - 1]) {
      const pre = prefilter_({
        title: v[C['Title'] - 1], location: v[C['Location'] - 1],
        description: v[C['Description'] - 1], posted: v[C['Posted'] - 1],
      }, s);
      if (pre) { st = ST.SKIPPED; reason = pre; changed++; }
    }
    statusCol.push([st]);
    reasonCol.push([safe_(reason)]);
  });
  sh.getRange(2, C['AI status'], data.length, 1).setValues(statusCol);
  sh.getRange(2, C['Reason'], data.length, 1).setValues(reasonCol);
  log_('reapplyRules', `${changed} rows changed to SKIPPED`);
  SpreadsheetApp.getUi().alert(`${changed} rows no longer pass the current rules and were marked SKIPPED.`);
}

// ───────────────────────────── web app (extension) ─────────────────────────────

/**
 * POST body (JSON, send as text/plain to avoid CORS preflight):
 *   { "token": "...", "action": "add", "jobs": [ {source, id, title, company, location, url, applyType, posted, description} ] }
 *   { "token": "...", "action": "check", "ids": ["li:123", ...] }  → { known: [...] }  (skip opening jobs already seen)
 */
function doPost(e) {
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const token = PropertiesService.getScriptProperties().getProperty('EXT_TOKEN');
    if (!token || body.token !== token) return json_({ ok: false, error: 'bad token' });

    if (body.action === 'check') {
      const sh = sheet_(TABS.JOBS);
      const last = sh.getLastRow();
      const rows = last < 2 ? [] : sh.getRange(2, 1, last - 1, C['Company']).getValues();
      const ids = new Set(rows.map(r => String(r[C['ID'] - 1])));
      const keys = new Set(rows.map(r => dupKey_(r[C['Company'] - 1], r[C['Title'] - 1])));
      return json_({
        ok: true,
        known: (body.ids || []).filter(id => ids.has(String(id))),
        knownKeys: (body.keys || []).filter(k => keys.has(String(k))),
      });
    }

    const jobs = (Array.isArray(body.jobs) ? body.jobs : []).map(normalizeExternal_);
    const res = addJobs_(jobs);
    const where = body.meta && body.meta.search ? ` (${body.meta.search} p${body.meta.page})` : '';
    log_('extension', `received ${jobs.length}${where}, added ${res.added} (pre-skipped ${res.skipped}), duplicates ${res.dupes}`);
    return json_({ ok: true, added: res.added, skipped: res.skipped, dupes: res.dupes });
  } catch (err) {
    log_('extension', 'error: ' + err);
    return json_({ ok: false, error: String(err) });
  }
}

function doGet() {
  return json_({ ok: true, service: 'job-parser' });
}

function normalizeExternal_(j) {
  j = j || {};
  const source = String(j.source || 'linkedin').toLowerCase();
  const rawId = String(j.id || '').trim();
  const prefix = source === 'linkedin' ? 'li' : source;
  return {
    id: rawId ? (rawId.indexOf(':') > 0 ? rawId : prefix + ':' + rawId) : '',
    source: source === 'linkedin' ? 'LinkedIn' : source,
    title: j.title, company: j.company, location: j.location,
    url: j.url || (source === 'linkedin' && rawId ? 'https://www.linkedin.com/jobs/view/' + rawId.replace(/^li:/, '') + '/' : ''),
    applyType: j.applyType, posted: j.posted, description: j.description,
  };
}

// ───────────────────────────── adding jobs ─────────────────────────────

function addJobs_(list) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    const sh = sheet_(TABS.JOBS);
    const s = getSettings_();
    const existing = new Set(idColumn_(sh));
    const rows = [];
    let dupes = 0, skipped = 0;
    list.forEach(j => {
      if (!j || !j.id || !j.title) return;
      if (existing.has(j.id)) { dupes++; return; }
      existing.add(j.id);
      const pre = prefilter_(j, s);
      if (pre) skipped++;
      rows.push(toRow_(j, pre, s));
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, COLS.length).setValues(rows);
    return { added: rows.length, dupes, skipped };
  } finally {
    lock.releaseLock();
  }
}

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

function toRow_(j, skipReason, s) {
  const row = new Array(COLS.length).fill('');
  row[C['ID'] - 1] = j.id;
  row[C['Source'] - 1] = j.source || '';
  row[C['Added'] - 1] = new Date();
  row[C['Posted'] - 1] = safe_(j.posted || '');
  row[C['Title'] - 1] = safe_(j.title);
  row[C['Company'] - 1] = safe_(j.company || '');
  row[C['Location'] - 1] = safe_(j.location || '');
  row[C['Job URL'] - 1] = safe_(j.url || '');
  row[C['Apply type'] - 1] = safe_(j.applyType || '');
  row[C['AI status'] - 1] = skipReason ? ST.SKIPPED : ST.NEW;
  row[C['Reason'] - 1] = skipReason ? safe_(skipReason) : '';
  // descriptions of pre-skipped jobs are not stored (keeps the sheet small)
  row[C['Description'] - 1] = skipReason ? '' : safe_(String(j.description || '').slice(0, Number(s.description_max_chars) || 15000));
  return row;
}

// ───────────────────────────── job boards ─────────────────────────────

function fetchBoards() {
  const s = getSettings_();
  const enabled = String(s.sources_enabled || '').toLowerCase();
  const sources = [
    ['Remotive', fetchRemotive_], ['RemoteOK', fetchRemoteOK_],
    ['WeWorkRemotely', fetchWWR_], ['Himalayas', fetchHimalayas_],
  ];
  const all = [], summary = [];
  sources.forEach(([name, fn]) => {
    if (enabled.indexOf(name.toLowerCase()) === -1) return;
    try {
      const jobs = fn();
      all.push(...jobs);
      summary.push(`${name}: ${jobs.length}`);
    } catch (err) {
      summary.push(`${name}: ERROR ${String(err.message || err).slice(0, 200)}`);
    }
  });
  const res = addJobs_(all);
  log_('fetchBoards', `${summary.join(' | ')} → new ${res.added} (pre-skipped ${res.skipped}, sent to AI ${res.added - res.skipped}), already known ${res.dupes}`);
}

function fetchRemotive_() {
  // Remotive asks for light use; this runs 4×/day with 2 requests.
  const urls = [
    'https://remotive.com/api/remote-jobs?category=devops',
    'https://remotive.com/api/remote-jobs?search=mlops',
  ];
  const out = [];
  urls.forEach(u => {
    (getJson_(u).jobs || []).forEach(j => out.push({
      id: 'remotive:' + j.id, source: 'Remotive', title: j.title, company: j.company_name,
      location: j.candidate_required_location || '', url: j.url, applyType: 'external',
      posted: String(j.publication_date || '').slice(0, 10), description: htmlToText_(j.description || ''),
    }));
  });
  return out;
}

function fetchRemoteOK_() {
  const out = [];
  ['devops', 'sre', 'mlops'].forEach((tag, i) => {
    if (i) Utilities.sleep(1500);
    const arr = getJson_('https://remoteok.com/api?tag=' + tag);
    (Array.isArray(arr) ? arr : []).forEach(j => {
      if (!j || !j.id || !j.position) return; // first element is a legal notice
      out.push({
        id: 'remoteok:' + j.id, source: 'RemoteOK', title: j.position, company: j.company,
        location: j.location || '', url: j.url || ('https://remoteok.com/remote-jobs/' + j.id),
        applyType: 'external', posted: String(j.date || '').slice(0, 10),
        description: htmlToText_(j.description || ''),
      });
    });
  });
  return out;
}

function fetchWWR_() {
  const r = UrlFetchApp.fetch('https://weworkremotely.com/categories/remote-devops-sysadmin-jobs.rss', { muteHttpExceptions: true });
  if (r.getResponseCode() !== 200) throw new Error('HTTP ' + r.getResponseCode());
  const channel = XmlService.parse(r.getContentText()).getRootElement().getChild('channel');
  return channel.getChildren('item').map(it => {
    const raw = it.getChildText('title') || '';
    const idx = raw.indexOf(':');
    const link = it.getChildText('link') || '';
    const guid = it.getChildText('guid') || link;
    const pub = new Date(it.getChildText('pubDate') || '');
    return {
      id: 'wwr:' + guid.replace(/^https?:\/\/[^/]+/, ''), source: 'WeWorkRemotely',
      company: idx > 0 ? raw.slice(0, idx).trim() : '', title: idx > 0 ? raw.slice(idx + 1).trim() : raw,
      location: it.getChildText('region') || '', url: link, applyType: 'external',
      posted: isNaN(pub) ? '' : Utilities.formatDate(pub, 'UTC', 'yyyy-MM-dd'),
      description: htmlToText_(it.getChildText('description') || ''),
    };
  });
}

function fetchHimalayas_() {
  const raw = [];
  ['devops', 'platform engineer', 'site reliability', 'mlops'].forEach(q => {
    try {
      const d = getJson_('https://himalayas.app/jobs/api/search?q=' + encodeURIComponent(q));
      raw.push(...(d.jobs || []));
    } catch (e) { /* search endpoint unavailable — fallback below */ }
  });
  if (!raw.length) {
    for (let offset = 0; offset < 100; offset += 20) {
      const d = getJson_('https://himalayas.app/jobs/api?limit=20&offset=' + offset);
      raw.push(...(d.jobs || []));
    }
  }
  return raw.map(j => {
    const locs = Array.isArray(j.locationRestrictions) ? j.locationRestrictions.map(x => (x && x.name) || x) : [];
    const tz = Array.isArray(j.timezoneRestrictions) && j.timezoneRestrictions.length ? ' | timezones: ' + j.timezoneRestrictions.join(', ') : '';
    const pub = typeof j.pubDate === 'number' ? new Date(j.pubDate * (j.pubDate < 1e12 ? 1000 : 1)) : new Date(j.pubDate || '');
    return {
      id: 'himalayas:' + (j.guid || j.applicationLink || (j.companyName + '|' + j.title)),
      source: 'Himalayas', title: j.title, company: j.companyName,
      location: (locs.length ? locs.join(', ') : 'Worldwide (no location restrictions listed on Himalayas)') + tz,
      url: j.applicationLink || j.guid || '', applyType: 'external',
      posted: isNaN(pub) ? '' : Utilities.formatDate(pub, 'UTC', 'yyyy-MM-dd'),
      description: htmlToText_(j.description || j.excerpt || ''),
    };
  });
}

// ───────────────────────────── AI processing ─────────────────────────────

function processNewJobs() {
  const props = PropertiesService.getScriptProperties();
  const key = props.getProperty('OPENROUTER_KEY');
  if (!key) { log_('processNewJobs', 'No OpenRouter key set (menu → 2).'); return; }
  if (Date.now() < Number(props.getProperty('BUSY_UNTIL') || 0)) return; // another run is active
  props.setProperty('BUSY_UNTIL', String(Date.now() + 6 * 60 * 1000));
  const started = Date.now();
  let checked = 0, matches = 0, errors = 0;
  try {
    const s = getSettings_();
    const profile = getProfile_();
    const sh = sheet_(TABS.JOBS);
    const last = sh.getLastRow();
    if (last < 2) return;
    const statuses = sh.getRange(2, C['AI status'], last - 1, 1).getValues();
    const todo = [];
    const batch = Number(s.batch_size) || 15;
    for (let i = 0; i < statuses.length && todo.length < batch; i++) {
      if (statuses[i][0] === ST.NEW) todo.push(i + 2);
    }
    for (const row of todo) {
      if (Date.now() - started > 4.5 * 60 * 1000) break; // Apps Script limit is 6 min
      const v = sh.getRange(row, 1, 1, COLS.length).getValues()[0];
      const job = {
        source: v[C['Source'] - 1], title: v[C['Title'] - 1], company: v[C['Company'] - 1],
        location: v[C['Location'] - 1], description: v[C['Description'] - 1], posted: v[C['Posted'] - 1],
      };
      // re-apply the free rules first, so rule changes in Settings also cover waiting jobs
      const pre = prefilter_(job, s);
      if (pre) {
        sh.getRange(row, C['AI status'], 1, 8).setValues([[ST.SKIPPED, '', '', '', '', '', safe_(pre), '']]);
        continue;
      }
      let out;
      try {
        const r = classify_(job, s, key);
        const blockers = [r.excluded_industry, r.required_other_language ? 'requires ' + r.required_other_language : '']
          .filter(Boolean).join(', ');
        // "unclear" = the posting states no level or years; better to see it than miss it
        const isMatch = r.azerbaijan_eligible === 'yes' && r.role_match && (r.seniority === 'middle' || r.seniority === 'unclear') && !blockers;
        const letter = isMatch ? writeLetter_(job, profile, s, key) : '';
        if (isMatch) matches++;
        checked++;
        out = [isMatch ? ST.MATCH : ST.CHECKED, r.azerbaijan_eligible, r.seniority, r.role_match ? 'yes' : 'no',
          blockers, safe_(r.positive_evidence), safe_(r.reason), safe_(letter)];
      } catch (err) {
        errors++;
        out = [ST.ERROR, '', '', '', '', '', safe_(String(err.message || err).slice(0, 500)), ''];
      }
      sh.getRange(row, C['AI status'], 1, 8).setValues([out]);
    }
    if (todo.length) log_('processNewJobs', `checked ${checked}, matches ${matches}, errors ${errors}, still waiting ${countStatus_(sh, ST.NEW)}`);
  } finally {
    props.deleteProperty('BUSY_UNTIL');
  }
}

const CLASSIFY_SYSTEM = `You screen job postings for one candidate: a DevOps/MLOps engineer with 2.5+ years of experience, living in Azerbaijan, working in English and Russian.
Return ONLY a JSON object with exactly these keys:
{
  "role_match": boolean,
  "seniority": "junior" | "middle" | "senior" | "lead" | "unclear",
  "years_required": number or null,
  "azerbaijan_eligible": "yes" | "no",
  "positive_evidence": string,
  "excluded_industry": "" | "gambling" | "defense",
  "required_other_language": string,
  "reason": string
}

RULES
role_match: true only if the job is mainly DevOps, Platform Engineering, SRE, or MLOps / ML infrastructure. False for software development, data science, data engineering, IT support, QA, security analyst, or sales roles.

seniority:
- "middle": mid-level; or asks for about 2–5 years; or the title has no level and the requirements fit 2–5 years; "Engineer II" counts as middle.
- "senior": title says Senior/Sr/Staff/Principal, or asks for 5+ years.
- "lead": lead, head, manager, director.
- "junior": junior, entry level, intern, graduate, 0–1 years.

azerbaijan_eligible — STRICT, default "no". Answer "yes" ONLY if the posting (or the location field) explicitly makes someone living in Azerbaijan eligible:
- worldwide / anywhere / "work from anywhere", with no country restriction elsewhere in the text; or
- EMEA explicitly, with no requirement for EU/UK work authorization, EU residency, or a specific country; or
- a list of allowed countries that includes Azerbaijan; or
- only a timezone requirement that UTC+4 satisfies, with no country restriction.
A job located in a specific country (e.g. Cyprus, Serbia) is "yes" only if the text clearly allows working fully remotely from anywhere or from any country (or similar wording), with no residency, work-permit, hybrid or office requirement.
Answer "no" for everything else, including: jobs based in Europe/EU or a specific country that do not say who can apply; "remote" with no location information; EU/UK right to work; hybrid or office; US/Americas/APAC only.

positive_evidence: if "yes", the exact quote from the posting or location field that proves it. If "no", an empty string.
excluded_industry: "gambling" for gambling/betting/casino/iGaming/sportsbook companies, "defense" for defense/military/weapons companies, otherwise "".
required_other_language: a language other than English or Russian that is REQUIRED (not "nice to have"), else "".
reason: one short sentence explaining the verdict.`;

function classify_(job, s, key) {
  const user = `Source: ${job.source}\nTitle: ${job.title}\nCompany: ${job.company}\nLocation field: ${job.location || '(none)'}\n\nDescription:\n${String(job.description || '(no description)').slice(0, 12000)}`;
  const text = callLLM_(key, s.filter_model, CLASSIFY_SYSTEM, user, { json: true, maxTokens: 2000, temperature: 0 });
  const r = parseJson_(text);
  const out = {
    role_match: r.role_match === true || r.role_match === 'true',
    seniority: String(r.seniority || 'unclear').toLowerCase().trim(),
    azerbaijan_eligible: String(r.azerbaijan_eligible || 'no').toLowerCase().trim() === 'yes' ? 'yes' : 'no',
    positive_evidence: String(r.positive_evidence || '').trim(),
    excluded_industry: String(r.excluded_industry || '').trim(),
    required_other_language: String(r.required_other_language || '').trim(),
    reason: String(r.reason || '').trim(),
  };
  // No quote = no proof = not eligible.
  if (out.azerbaijan_eligible === 'yes' && !out.positive_evidence) {
    out.azerbaijan_eligible = 'no';
    out.reason = 'No explicit eligibility quote. ' + out.reason;
  }
  if (/^(none|no|n\/a|english|russian)$/i.test(out.required_other_language)) out.required_other_language = '';
  if (/^(none|no|n\/a)$/i.test(out.excluded_industry)) out.excluded_industry = '';
  return out;
}

function writeLetter_(job, profile, s, key) {
  const words = Number(s.letter_max_words) || 170;
  const system = `You write short cover letters for job applications.
Rules:
- At most ${words} words. Plain text, no headings, no bullet points, no placeholders like [Name].
- Start with "Hello ${job.company ? job.company + ' team' : 'there'}," unless the posting names a hiring manager.
- The first sentence must connect the candidate's real experience to this job's main need. No generic opening.
- Use ONLY facts from the candidate profile. Never invent tools, numbers, employers, years or achievements. If the job needs something the candidate lacks, do not claim it.
- Pick the 2–3 experiences most relevant to this job and name concrete tools or results from the profile.
- Do not mention timezone, location, country, visa, relocation or salary.
- Avoid clichés. Never use: "I am writing to", "excited", "thrilled", "passionate", "dynamic", "fast-paced", "leverage", "synergy", "hit the ground running", "team player", "proven track record", "great fit", "perfect fit", "I believe I would", "dream job", "cutting-edge", "esteemed".
- Tone: direct, confident, specific, like an engineer writing to engineers.
- End with one short sentence offering a call, then a blank line, then:
Best regards,
${s.signature || 'Your Name'}
${s.letter_extra_points ? '- Also: ' + s.letter_extra_points : ''}
Return only the letter.`;
  const user = `CANDIDATE PROFILE:\n${profile}\n\nJOB:\nTitle: ${job.title}\nCompany: ${job.company}\nLocation: ${job.location}\n\nDescription:\n${String(job.description || '').slice(0, 12000)}`;
  return callLLM_(key, s.letter_model, system, user, { maxTokens: 1500, temperature: 0.6 });
}

function callLLM_(key, model, system, user, opts) {
  opts = opts || {};
  const payload = {
    model: model,
    messages: [{ role: 'system', content: system }, { role: 'user', content: user }],
    temperature: opts.temperature == null ? 0.3 : opts.temperature,
    max_tokens: opts.maxTokens || 1000,
  };
  if (opts.json) payload.response_format = { type: 'json_object' };
  const params = {
    method: 'post', contentType: 'application/json', muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + key, 'X-Title': 'Job Parser' },
    payload: JSON.stringify(payload),
  };
  for (let attempt = 1; attempt <= 3; attempt++) {
    const r = UrlFetchApp.fetch('https://openrouter.ai/api/v1/chat/completions', params);
    const code = r.getResponseCode();
    const text = r.getContentText();
    if ((code === 429 || code >= 500) && attempt < 3) { Utilities.sleep(4000 * attempt); continue; }
    if (code !== 200) throw new Error(`OpenRouter HTTP ${code}: ${text.slice(0, 300)}`);
    const data = JSON.parse(text);
    if (data.error) throw new Error('OpenRouter: ' + (data.error.message || JSON.stringify(data.error)).slice(0, 300));
    const msg = data.choices && data.choices[0] && data.choices[0].message;
    let content = msg && msg.content;
    if (Array.isArray(content)) content = content.map(p => p.text || '').join('');
    if (!content) throw new Error(`Empty answer from ${model} (finish: ${data.choices && data.choices[0] && data.choices[0].finish_reason})`);
    return String(content).trim();
  }
  throw new Error('OpenRouter: too many retries');
}

// ───────────────────────────── helpers ─────────────────────────────

function getSettings_() {
  const out = {};
  DEFAULT_SETTINGS.forEach(r => { out[r[0]] = r[1]; });
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.SETTINGS);
  if (sh && sh.getLastRow() > 1) {
    sh.getRange(2, 1, sh.getLastRow() - 1, 2).getValues().forEach(([k, v]) => {
      if (k && v !== '' && v != null) out[String(k).trim()] = String(v).trim();
    });
  }
  return out;
}

function getProfile_() {
  const sh = SpreadsheetApp.getActive().getSheetByName(TABS.PROFILE);
  const p = sh ? String(sh.getRange('A2').getValue() || '') : '';
  return p || DEFAULT_PROFILE;
}

function ensureToken_() {
  const props = PropertiesService.getScriptProperties();
  let t = props.getProperty('EXT_TOKEN');
  if (!t) { t = Utilities.getUuid().replace(/-/g, ''); props.setProperty('EXT_TOKEN', t); }
  return t;
}

function sheet_(name) {
  const sh = SpreadsheetApp.getActive().getSheetByName(name);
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

function log_(fn, msg) {
  try {
    const sh = SpreadsheetApp.getActive().getSheetByName(TABS.LOG);
    if (!sh) return;
    sh.appendRow([new Date(), fn, String(msg).slice(0, 2000)]);
    if (sh.getLastRow() > 1000) sh.deleteRows(2, 200);
  } catch (e) { /* logging must never break a run */ }
}
