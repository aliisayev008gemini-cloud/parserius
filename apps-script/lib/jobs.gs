// ───────────────────────────── jobs: adding and AI processing ─────────────────────────────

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

// ───────────── reading jobs (dashboard) ─────────────

const CLOSED_MY_STATUSES = ['applied', 'skip', 'rejected'];

/** A match is "open" until you mark it applied / skip / rejected. */
function isOpen_(myStatus) {
  return CLOSED_MY_STATUSES.indexOf(String(myStatus || '').toLowerCase()) === -1;
}

function isoOf_(v) {
  return v instanceof Date ? v.toISOString() : String(v == null ? '' : v);
}

/** All data rows of the Jobs tab (oldest first). */
function readJobRows_(ctx) {
  const sh = sheet_(ctx, TABS.JOBS);
  const last = sh.getLastRow();
  return last < 2 ? [] : sh.getRange(2, 1, last - 1, COLS.length).getValues();
}

/** One Jobs row as the dashboard sees it (no description or letter, to keep lists small). */
function jobView_(v) {
  const g = k => v[C[k] - 1];
  return {
    id: String(g('ID')), source: String(g('Source')), added: isoOf_(g('Added')), posted: isoOf_(g('Posted')),
    title: String(g('Title')), company: String(g('Company')), location: String(g('Location')),
    url: String(g('Job URL')), applyType: String(g('Apply type')), status: String(g('AI status')),
    eligible: String(g('Eligible')), seniority: String(g('Seniority')), roleMatch: String(g('Role match')),
    blockers: String(g('Blockers')), evidence: String(g('Evidence')), reason: String(g('Reason')),
    hasLetter: !!String(g('Cover letter') || '').trim(), myStatus: String(g('My status')), notes: String(g('Notes')),
    score: g('Score') === '' || g('Score') == null ? '' : Number(g('Score')), employer: String(g('Employer') || ''),
    salary: String(g('Salary') || ''), fitNotes: String(g('Fit notes') || ''), statusDate: isoOf_(g('Status date')),
  };
}

function addJobs_(ctx, list) {
  const lock = ctx.lock();
  lock.waitLock(30000);
  try {
    const sh = sheet_(ctx, TABS.JOBS);
    const s = getSettings_(ctx);
    const rules = effectiveRules_(s, ctx);
    const ids = idColumn_(sh);
    const existing = new Set(ids);
    const seen = recentJobKeys_(sh); // same job from another source in the last 30 days
    const rows = [];
    const reasons = {};
    let dupes = 0, skipped = 0, revived = 0;
    let state = null; // AI status + My status columns, read only when a known job comes in
    list.forEach(j => {
      if (!j || !j.id || !j.title) return;
      if (existing.has(j.id)) {
        // a job the free rules skipped earlier gets another chance when it passes them now
        // (e.g. after the preferences changed); its description was not stored, so store it now
        const i = ids.indexOf(j.id);
        if (i !== -1) {
          if (!state) {
            state = {
              st: sh.getRange(2, C['AI status'], ids.length, 1).getValues(),
              my: sh.getRange(2, C['My status'], ids.length, 1).getValues(),
            };
          }
          if (state.st[i][0] === ST.SKIPPED && !String(state.my[i][0] || '').trim() && !prefilter_(j, rules, s)) {
            const row = i + 2;
            sh.getRange(row, C['AI status']).setValue(ST.NEW);
            sh.getRange(row, C['Reason']).setValue('');
            sh.getRange(row, C['Description']).setValue(safe_(String(j.description || '').slice(0, Number(s.description_max_chars) || 15000)));
            state.st[i][0] = ST.NEW;
            revived++;
            return;
          }
        }
        dupes++;
        return;
      }
      const key = sameJobKey_(j.company, j.title);
      const sources = key && seen[key];
      if (sources && sources.some(src => src !== String(j.source || ''))) { dupes++; return; }
      existing.add(j.id);
      if (key) (seen[key] = seen[key] || []).push(String(j.source || ''));
      const pre = prefilter_(j, rules, s);
      if (pre) { skipped++; const k = skipLabel_(pre); reasons[k] = (reasons[k] || 0) + 1; }
      rows.push(toRow_(j, pre, s));
    });
    if (rows.length) sh.getRange(sh.getLastRow() + 1, 1, rows.length, COLS.length).setValues(rows);
    return { added: rows.length, dupes, skipped, revived, reasons };
  } finally {
    lock.releaseLock();
  }
}

/** A free-rule skip reason → a short label for the fetch log. */
function skipLabel_(reason) {
  const r = String(reason || '');
  if (/^Posted /.test(r)) return 'too old';
  if (/^Title is not/.test(r)) return 'not your role';
  if (/^Title level/.test(r)) return 'level';
  if (/^Not remote/.test(r)) return 'on-site/hybrid elsewhere';
  return 'location';
}

const SAME_JOB_DAYS = 30;

/**
 * A looser key than dupKey_ for spotting one job posted on several sources: company without legal suffixes
 * and title without gender tags or punctuation. Empty when the company is unknown (too risky to merge).
 */
function sameJobKey_(company, title) {
  const norm = v => String(v || '').toLowerCase()
    .replace(/\((?:m|f|w|h|d|x)(?:\s*\/\s*(?:m|f|w|h|d|x|mujer|hombre))+\)/g, ' ') // (m/f/d), (h/m), (m/w/d)
    .replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  const co = norm(company).replace(/\b(inc|ltd|llc|gmbh|sl|slu|sa|bv|plc|corp|corporation|co|limited|group|holding|s l|s a)\b/g, ' ')
    .replace(/\s+/g, ' ').trim();
  const t = norm(title).replace(/\s+/g, ' ').trim();
  return co && t ? co + '|' + t : '';
}

/** sameJobKey_ → sources, for rows added in the last SAME_JOB_DAYS days. */
function recentJobKeys_(sh) {
  const out = {};
  const last = sh.getLastRow();
  if (last < 2) return out;
  const cutoff = Date.now() - SAME_JOB_DAYS * 86400000;
  sh.getRange(2, 1, last - 1, C['Company']).getValues().forEach(r => {
    const added = r[C['Added'] - 1];
    const t = added instanceof Date ? added.getTime() : Date.parse(String(added || ''));
    if (!isNaN(t) && t < cutoff) return;
    const key = sameJobKey_(r[C['Company'] - 1], r[C['Title'] - 1]);
    if (key) (out[key] = out[key] || []).push(String(r[C['Source'] - 1] || ''));
  });
  return out;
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

function processNewJobs(ctx) {
  ctx = resolveCtx_(ctx);
  const props = ctx.props;
  const key = props.getProperty('OPENROUTER_KEY');
  if (!key) { log_(ctx, 'processNewJobs', 'No OpenRouter key set (menu → 2).'); return; }
  if (!preferencesComplete_(getSettings_(ctx))) { log_(ctx, 'processNewJobs', PREFS_MISSING_MSG); return; }
  if (Date.now() < Number(props.getProperty('BUSY_UNTIL') || 0)) return; // another run is active
  props.setProperty('BUSY_UNTIL', String(Date.now() + 6 * 60 * 1000));
  const started = Date.now();
  let checked = 0, matches = 0, errors = 0;
  try {
    const s = getSettings_(ctx);
    const rules = effectiveRules_(s, ctx);
    const profile = getProfile_(ctx);
    const sh = sheet_(ctx, TABS.JOBS);
    const last = sh.getLastRow();
    if (last < 2) return;
    const statuses = sh.getRange(2, C['AI status'], last - 1, 1).getValues();
    const todo = [];
    const batch = Number(s.batch_size) || 15;
    for (let i = 0; i < statuses.length && todo.length < batch; i++) {
      if (statuses[i][0] === ST.NEW) todo.push(i + 2);
    }
    const budget = dailyBudget_(s);
    for (const row of todo) {
      if (Date.now() - started > 4.5 * 60 * 1000) break; // Apps Script limit is 6 min
      const spent = todaysCost_(ctx);
      if (spent >= budget) {
        const day = today_(ctx);
        if (props.getProperty('BUDGET_LOGGED') !== day) {
          props.setProperty('BUDGET_LOGGED', day);
          log_(ctx, 'processNewJobs', `Daily AI budget reached ($${spent} of $${budget}). AI resumes tomorrow.`);
        }
        break;
      }
      const v = sh.getRange(row, 1, 1, COLS.length).getValues()[0];
      const job = {
        source: v[C['Source'] - 1], title: v[C['Title'] - 1], company: v[C['Company'] - 1],
        location: v[C['Location'] - 1], description: v[C['Description'] - 1], posted: v[C['Posted'] - 1],
      };
      // re-apply the free rules first, so rule changes in Settings also cover waiting jobs
      const pre = prefilter_(job, rules, s);
      if (pre) {
        sh.getRange(row, C['AI status'], 1, 8).setValues([[ST.SKIPPED, '', '', '', '', '', safe_(pre), '']]);
        continue;
      }
      let out, extra = ['', '', '', ''];
      try {
        const r = classify_(job, s, key, ctx);
        const d = decideMatch_(r, s);
        let fit = null;
        if (d.isMatch) {
          try { fit = assessFit_(job, profile, s, key, ctx); } catch (e) { fit = null; } // a score is nice to have, never a reason to fail
        }
        const letter = d.isMatch ? writeLetter_(job, profile, s, key, ctx) : '';
        if (d.isMatch) matches++;
        checked++;
        out = [d.isMatch ? ST.MATCH : ST.CHECKED, d.eligible, r.seniority, r.role_match ? 'yes' : 'no',
          d.blockers, safe_(d.evidence), safe_(r.reason), safe_(letter)];
        extra = [fit ? fit.score : '', safe_(r.employer_country), safe_(salaryText_(r.salary)), safe_(fit ? fit.notes : '')];
      } catch (err) {
        errors++;
        out = [ST.ERROR, '', '', '', '', '', safe_(String(err.message || err).slice(0, 500)), ''];
      }
      sh.getRange(row, C['AI status'], 1, 8).setValues([out]);
      sh.getRange(row, C['Score'], 1, 4).setValues([extra]);
    }
    if (todo.length) log_(ctx, 'processNewJobs', `checked ${checked}, matches ${matches}, errors ${errors}, still waiting ${countStatus_(sh, ST.NEW)}`);
  } finally {
    props.setProperty('LAST_AI', new Date().toISOString());
    props.deleteProperty('BUSY_UNTIL');
  }
  try { maybeSendDigest_(ctx); } catch (err) { log_(ctx, 'digest', 'Could not send: ' + String(err.message || err).slice(0, 200)); }
}

// ───────────── daily email digest ─────────────

/**
 * Once a day, at or after digest_hour (spreadsheet time zone), emails the open matches added since the
 * last digest, best fit first, plus how many applications need a follow-up. Off while digest_email is empty.
 * Runs from processNewJobs (every 15 minutes), so it needs no trigger of its own.
 */
function maybeSendDigest_(ctx, now) {
  const s = getSettings_(ctx);
  const to = String(s.digest_email || '').trim();
  if (!to) return false;
  now = now || new Date();
  const tz = ctx.ss.getSpreadsheetTimeZone();
  const day = Utilities.formatDate(now, tz, 'yyyy-MM-dd');
  const hour = Number(Utilities.formatDate(now, tz, 'HH'));
  const wanted = Math.min(23, Math.max(0, Number(s.digest_hour) || 0));
  if (hour < wanted || ctx.props.getProperty('DIGEST_DAY') === day) return false;
  const since = Date.parse(ctx.props.getProperty('DIGEST_SINCE') || '') || 0;
  const fresh = readJobRows_(ctx).map(jobView_)
    .filter(j => j.status === ST.MATCH && isOpen_(j.myStatus) && Date.parse(j.added) > since)
    .sort((a, b) => (Number(b.score) || 0) - (Number(a.score) || 0));
  ctx.props.setProperty('DIGEST_DAY', day); // one try per day, also when there is nothing to send
  if (!fresh.length) return false;
  const follow = apiApplications_({}, ctx).followUps.length;
  const lines = fresh.slice(0, 15).map(j => [
    `${j.score !== '' ? '[Fit ' + j.score + '] ' : ''}${j.title} · ${j.company}`,
    `   ${[j.location, j.salary, j.employer ? 'employer in ' + j.employer : ''].filter(Boolean).join(' · ')}`,
    j.evidence ? `   ${j.eligible === 'relocate' ? 'Relocation: ' : ''}${j.evidence}` : '',
    j.url ? `   ${j.url}` : '',
  ].filter(Boolean).join('\n'));
  const body = [
    `${fresh.length} new match${fresh.length === 1 ? '' : 'es'} since the last digest, best fit first:`,
    '',
    lines.join('\n\n'),
    fresh.length > 15 ? `\n…and ${fresh.length - 15} more in the dashboard.` : '',
    follow ? `\n${follow} application${follow === 1 ? '' : 's'} waiting for a follow-up (dashboard → Matches).` : '',
    '\nRead the cover letters and mark jobs as applied in the Parserius dashboard.',
  ].filter(x => x !== '').join('\n');
  const mail = ctx.mail || MailApp;
  mail.sendEmail(to, `Parserius: ${fresh.length} new match${fresh.length === 1 ? '' : 'es'}`, body);
  ctx.props.setProperty('DIGEST_SINCE', now.toISOString());
  log_(ctx, 'digest', `Sent ${fresh.length} matches to the digest address`);
  return true;
}

/** Sets ERROR rows back to NEW so the AI tries them again. Returns how many. */
function retryErrorsCore_(ctx) {
  const sh = sheet_(ctx, TABS.JOBS);
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const rng = sh.getRange(2, C['AI status'], last - 1, 1);
  const vals = rng.getValues();
  let n = 0;
  vals.forEach(r => { if (r[0] === ST.ERROR) { r[0] = ST.NEW; n++; } });
  rng.setValues(vals);
  log_(ctx, 'retryErrors', `${n} jobs set back to NEW`);
  return n;
}

function retryErrors(ctx) {
  ctx = resolveCtx_(ctx);
  ctx.ui().alert(`${retryErrorsCore_(ctx)} jobs set back to NEW. The AI checks them on its next run.`);
}

/**
 * Runs the current free rules (age, title, location) over NEW / CHECKED / MATCH rows
 * and marks the ones that fail as SKIPPED. Rows with "My status" filled in are not touched.
 * Cover letters are kept. Already-SKIPPED rows are not revived. Returns how many changed.
 */
function reapplyRulesCore_(ctx) {
  const sh = sheet_(ctx, TABS.JOBS);
  const last = sh.getLastRow();
  if (last < 2) return 0;
  const s = getSettings_(ctx);
  const rules = effectiveRules_(s, ctx);
  const data = sh.getRange(2, 1, last - 1, COLS.length).getValues();
  const statusCol = [], reasonCol = [];
  let changed = 0;
  data.forEach(v => {
    let st = v[C['AI status'] - 1];
    let reason = v[C['Reason'] - 1];
    if ([ST.NEW, ST.CHECKED, ST.MATCH].indexOf(st) !== -1 && !v[C['My status'] - 1]) {
      const pre = prefilter_({
        source: v[C['Source'] - 1], title: v[C['Title'] - 1], location: v[C['Location'] - 1],
        description: v[C['Description'] - 1], posted: v[C['Posted'] - 1],
      }, rules, s);
      if (pre) { st = ST.SKIPPED; reason = pre; changed++; }
    }
    statusCol.push([st]);
    reasonCol.push([safe_(reason)]);
  });
  sh.getRange(2, C['AI status'], data.length, 1).setValues(statusCol);
  sh.getRange(2, C['Reason'], data.length, 1).setValues(reasonCol);
  log_(ctx, 'reapplyRules', `${changed} rows changed to SKIPPED`);
  return changed;
}

function reapplyRules(ctx) {
  ctx = resolveCtx_(ctx);
  const changed = reapplyRulesCore_(ctx);
  ctx.ui().alert(`${changed} rows no longer pass the current rules and were marked SKIPPED.`);
}

/** Row number (2-based) of a job ID in the Jobs tab, or -1. */
function findJobRow_(ctx, id) {
  const ids = idColumn_(sheet_(ctx, TABS.JOBS));
  const i = ids.indexOf(String(id));
  return i === -1 ? -1 : i + 2;
}
