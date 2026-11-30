// ───────────────────────────── menu & setup ─────────────────────────────

function onOpen(e, ctx) {
  ctx = resolveCtx_(ctx);
  ctx.ui().createMenu('Job Parser')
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
    .addItem('Connect extension', 'showConnectCode')
    .addItem('Stop automatic schedule', 'removeTriggers')
    .addToUi();
}

function setup(ctx) {
  ctx = resolveCtx_(ctx);
  const ss = ctx.ss;

  // Jobs
  const jobs = getOrCreate_(ss, TABS.JOBS);
  if (jobs.getLastRow() === 0) {
    jobs.getRange(1, 1, 1, COLS.length).setValues([COLS]).setFontWeight('bold');
  } else {
    // a sheet made by an older version: add the headers of columns added since (data stays in place)
    const hdr = jobs.getRange(1, 1, 1, COLS.length).getValues()[0];
    COLS.forEach((name, i) => { if (!String(hdr[i] || '').trim()) jobs.getRange(1, i + 1).setValue(name).setFontWeight('bold'); });
  }
  jobs.setFrozenRows(1);
  jobs.getRange(2, 1, jobs.getMaxRows() - 1, COLS.length).setWrapStrategy(SpreadsheetApp.WrapStrategy.CLIP);
  const statusRule = SpreadsheetApp.newDataValidation()
    .requireValueInList(['applied', 'skip', 'interview', 'rejected', 'offer'], true)
    .setAllowInvalid(true).build();
  jobs.getRange(2, C['My status'], jobs.getMaxRows() - 1, 1).setDataValidation(statusRule);
  const widths = { 'ID': 120, 'Source': 90, 'Added': 110, 'Posted': 110, 'Title': 260, 'Company': 160, 'Location': 170,
    'Job URL': 220, 'Apply type': 90, 'AI status': 90, 'Eligible': 70, 'Seniority': 80, 'Role match': 80,
    'Blockers': 110, 'Evidence': 260, 'Reason': 260, 'Cover letter': 320, 'My status': 100, 'Notes': 200,
    'Score': 60, 'Employer': 100, 'Salary': 150, 'Fit notes': 320, 'Status date': 110 };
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
  const existingKeys = set.getLastRow() > 1 ? set.getRange(2, 1, set.getLastRow() - 1, 1).getValues().map(r => String(r[0]).trim()) : [];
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

  migrate_(ctx);

  ss.setActiveSheet(m);
  ensureToken_(ctx);
  ctx.ui().alert('Setup done.\n\nNext: Job Parser → 2. Set OpenRouter API key.');
}

function setApiKey(ctx) {
  ctx = resolveCtx_(ctx);
  const ui = ctx.ui();
  const r = ui.prompt('OpenRouter API key', 'Paste your key (starts with sk-or-). It is stored in the script\'s private properties, not in the sheet.', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const key = r.getResponseText().trim();
  if (!key) return;
  ctx.props.setProperty('OPENROUTER_KEY', key);
  ui.alert('Key saved. Next: Job Parser → 3. Test OpenRouter models.');
}

/** Tests both models with a tiny prompt. Throws when no key is set. */
function testModelsCore_(ctx) {
  const key = ctx.props.getProperty('OPENROUTER_KEY');
  if (!key) throw new Error('No OpenRouter key yet. Set it first.');
  const s = getSettings_(ctx);
  return [['filter_model', s.filter_model], ['letter_model', s.letter_model]].map(([name, model]) => {
    try {
      const res = callLLM_(ctx, key, model, 'You are a test.', 'Reply with exactly: OK', { maxTokens: 300, temperature: 0 });
      recordCost_(ctx, 'test', model, res);
      return { name, model, ok: true, message: res.text.slice(0, 40) };
    } catch (err) {
      return { name, model, ok: false, message: String(err.message || err).slice(0, 300) };
    }
  });
}

function testOpenRouter(ctx) {
  ctx = resolveCtx_(ctx);
  const ui = ctx.ui();
  if (!ctx.props.getProperty('OPENROUTER_KEY')) { ui.alert('No key yet. Use "2. Set OpenRouter API key" first.'); return; }
  const lines = testModelsCore_(ctx).map(r => `${r.ok ? '✅' : '❌'} ${r.name} (${r.model}): ${r.message}`);
  ui.alert(lines.join('\n\n') + '\n\nIf a model fails, put another model ID from openrouter.ai/models into the Settings tab.');
}

// ───────────── schedule ─────────────

const SCHEDULE_HANDLERS = ['processNewJobs', 'fetchBoards'];

/** Turns the 15-minute AI run and the 6-hour job-board fetch on or off. Returns the new state. */
function scheduleCore_(ctx, on) {
  ctx.script.getProjectTriggers()
    .filter(t => SCHEDULE_HANDLERS.indexOf(t.getHandlerFunction()) !== -1)
    .forEach(t => ctx.script.deleteTrigger(t));
  if (on) {
    ctx.script.newTrigger('processNewJobs').timeBased().everyMinutes(15).create();
    ctx.script.newTrigger('fetchBoards').timeBased().everyHours(6).create();
  }
  return scheduleOn_(ctx);
}

function scheduleOn_(ctx) {
  return ctx.script.getProjectTriggers().some(t => t.getHandlerFunction() === 'processNewJobs');
}

function installTriggers(ctx) {
  ctx = resolveCtx_(ctx);
  scheduleCore_(ctx, true);
  ctx.ui().alert('Schedule started:\n• AI checks new jobs every 15 minutes\n• Job boards are fetched every 6 hours\n\nUse "Fetch job boards now" to get the first batch immediately.');
}

function removeTriggers(ctx) {
  ctx = resolveCtx_(ctx);
  scheduleCore_(ctx, false);
  ctx.ui().alert('Automatic schedule stopped.');
}

// ───────────── run now (from the dashboard) ─────────────

/** Queues 'fetch' or 'ai' to run in about a minute (web requests must answer quickly). */
function runNowCore_(ctx, what) {
  let pending = [];
  try { pending = JSON.parse(ctx.props.getProperty('RUN_ONCE') || '[]'); } catch (e) { pending = []; }
  const scheduled = pending.indexOf(what) === -1;
  if (scheduled) pending.push(what);
  ctx.props.setProperty('RUN_ONCE', JSON.stringify(pending));
  if (!ctx.script.getProjectTriggers().some(t => t.getHandlerFunction() === 'runOnce')) {
    ctx.script.newTrigger('runOnce').timeBased().after(60 * 1000).create();
  }
  return scheduled;
}

/** Trigger handler: runs what runNow queued, then removes its own trigger. */
function runOnce(ctx) {
  ctx = resolveCtx_(ctx);
  let pending = [];
  try { pending = JSON.parse(ctx.props.getProperty('RUN_ONCE') || '[]'); } catch (e) { pending = []; }
  ctx.props.deleteProperty('RUN_ONCE');
  ctx.script.getProjectTriggers().filter(t => t.getHandlerFunction() === 'runOnce').forEach(t => ctx.script.deleteTrigger(t));
  if (pending.indexOf('fetch') !== -1) fetchBoards(ctx);
  if (pending.indexOf('ai') !== -1) processNewJobs(ctx);
}

// ───────────── connecting the extension ─────────────

// …/macros/s/<id>/exec, or for Google Workspace accounts …/a/macros/<domain>/s/<id>/exec
const WEB_APP_URL_RE = /^https:\/\/script\.google\.com\/(?:a\/macros\/[^/]+|macros)\/s\/[^/]+\/exec$/;

/** One string with the web app URL and the token, pasted into the extension. */
function makeConnectCode_(url, token) {
  return 'PRS1.' + Utilities.base64EncodeWebSafe(JSON.stringify({ u: url, t: token }));
}

function showConnectCode(ctx) {
  ctx = resolveCtx_(ctx);
  const ui = ctx.ui();
  const token = ensureToken_(ctx);
  // Always ask: Google's getService().getUrl() often returns an /exec link with an ID that doesn't
  // exist (HTTP 404), and a remembered URL goes stale after a new deployment.
  const r = ui.prompt('Web app URL',
    'Paste your web app URL: Extensions → Apps Script → Deploy → Manage deployments → Web app → URL (Copy). It ends with /exec.\n' +
    '(Not deployed yet? Deploy → New deployment → ⚙ → Web app, Execute as: Me, Who has access: Anyone.)', ui.ButtonSet.OK_CANCEL);
  if (r.getSelectedButton() !== ui.Button.OK) return;
  const url = r.getResponseText().trim();
  if (!WEB_APP_URL_RE.test(url)) { ui.alert('That is not a web app URL. It looks like https://script.google.com/macros/s/…/exec'); return; }
  ctx.props.setProperty('WEB_APP_URL', url);
  const code = makeConnectCode_(url, token); // only base64url characters: safe inside HTML
  const html = HtmlService.createHtmlOutput(
    '<div style="font:14px system-ui,sans-serif">' +
    '<p>Paste this into the extension: <b>Dashboard → Connection</b>.</p>' +
    `<textarea id="c" readonly style="width:100%;height:90px;font:12px monospace">${code}</textarea>` +
    '<p><button onclick="var t=document.getElementById(\'c\');t.select();document.execCommand(\'copy\');this.textContent=\'Copied\'">Copy</button></p>' +
    '<p style="color:#5e6670">Keep it private: anyone with this code can add jobs to your sheet and read it.</p></div>'
  ).setWidth(520).setHeight(260);
  ui.showModalDialog(html, 'Connect the extension');
}

/**
 * Simple trigger: when you change "My status" in the Jobs tab by hand, stamp "Status date"
 * (the dashboard does the same), so follow-ups also work for edits made in the sheet.
 */
function onEdit(e) {
  try {
    const r = e && e.range;
    if (!r || r.getSheet().getName() !== TABS.JOBS) return;
    const col = C['My status'];
    if (r.getColumn() > col || r.getLastColumn() < col) return;
    const sh = r.getSheet();
    for (let row = Math.max(2, r.getRow()); row <= r.getLastRow(); row++) sh.getRange(row, C['Status date']).setValue(new Date());
  } catch (err) { /* never block an edit */ }
}
