// Loads apps-script/lib/*.gs into one function scope with small fakes of the Apps Script services.
// Code runs in this Node realm (via new Function), so arrays/dates compare normally in assertions.
'use strict';
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const ROOT = path.resolve(__dirname, '..', '..');
const LIB_DIR = path.join(ROOT, 'apps-script', 'lib');

function libFiles() {
  if (!fs.existsSync(LIB_DIR)) return [];
  return fs.readdirSync(LIB_DIR).filter(f => f.endsWith('.gs')).sort().map(f => path.join(LIB_DIR, f));
}
function readAllLib() {
  const files = libFiles();
  if (!files.length) throw new Error('No library files in apps-script/lib');
  return files.map(f => fs.readFileSync(f, 'utf8')).join('\n;\n');
}

/** Any unknown method returns the receiver, so builder chains (setFontWeight().setWrap()…) work. */
function chain(base = {}) {
  const p = new Proxy(base, {
    get(t, prop) {
      if (prop in t) return t[prop];
      if (typeof prop === 'symbol' || prop === 'then' || prop === 'toJSON') return undefined;
      return () => p;
    },
  });
  return p;
}

// ───────── sheets ─────────

function colToNum(s) { let n = 0; for (const ch of s) n = n * 26 + (ch.charCodeAt(0) - 64); return n; }

class FakeSheet {
  constructor(name, rows) { this.name = name; this.rows = (rows || []).map(r => r.slice()); return chain(this); }
  getName() { return this.name; }
  getLastRow() {
    let last = this.rows.length;
    while (last > 0 && (this.rows[last - 1] || []).every(v => v === '' || v == null)) last--;
    return last;
  }
  getLastColumn() { return Math.max(0, ...this.rows.map(r => r.length)); }
  getMaxRows() { return Math.max(1000, this.getLastRow()); }
  getRange(a, b, c, d) {
    if (typeof a === 'string') {
      const m = a.match(/^([A-Z]+)(\d+)?(?::([A-Z]+)(\d+)?)?$/);
      if (!m) throw new Error('Unsupported A1 range ' + a);
      const col = colToNum(m[1]);
      if (!m[2]) return chain({}); // whole-column ranges: formatting only
      const row = Number(m[2]);
      const col2 = m[3] ? colToNum(m[3]) : col;
      const row2 = m[4] ? Number(m[4]) : row;
      return new FakeRange(this, row, col, row2 - row + 1, col2 - col + 1);
    }
    return new FakeRange(this, a, b, c || 1, d || 1);
  }
  appendRow(arr) { const at = this.getLastRow(); this.rows.length = at; this.rows.push(arr.slice()); return this; }
  deleteRows(start, n) { this.rows.splice(start - 1, n); return this; }
  clear() { this.rows = []; return this; }
  cell(r, c) { const row = this.rows[r - 1]; const v = row ? row[c - 1] : undefined; return v === undefined || v === null ? '' : v; }
  put(r, c, v) { while (this.rows.length < r) this.rows.push([]); const row = this.rows[r - 1]; while (row.length < c - 1) row.push(''); row[c - 1] = v; }
}

class FakeRange {
  constructor(sheet, row, col, nRows, nCols) {
    if (row < 1 || col < 1 || nRows < 1 || nCols < 1) throw new Error(`Bad range ${row},${col},${nRows},${nCols}`);
    Object.assign(this, { sheet, row, col, nRows, nCols });
    return chain(this);
  }
  getValues() {
    const out = [];
    for (let r = 0; r < this.nRows; r++) {
      const line = [];
      for (let c = 0; c < this.nCols; c++) line.push(this.sheet.cell(this.row + r, this.col + c));
      out.push(line);
    }
    return out;
  }
  setValues(v) {
    if (v.length !== this.nRows || v.some(r => r.length !== this.nCols)) throw new Error(`setValues size mismatch: range ${this.nRows}x${this.nCols}`);
    v.forEach((line, r) => line.forEach((val, c) => this.sheet.put(this.row + r, this.col + c, val)));
    return this;
  }
  getValue() { return this.sheet.cell(this.row, this.col); }
  setValue(v) { this.sheet.put(this.row, this.col, v); return this; }
  setFormula(f) { this.sheet.put(this.row, this.col, f); return this; }
}

class FakeSpreadsheet {
  constructor(sheets) {
    this.sheets = [];
    Object.entries(sheets || {}).forEach(([n, rows]) => this.sheets.push(new FakeSheet(n, rows)));
    return chain(this);
  }
  getSheetByName(n) { return this.sheets.find(s => s.getName() === n) || null; }
  insertSheet(n) { const s = new FakeSheet(n, []); this.sheets.push(s); return s; }
  getSheets() { return this.sheets.slice(); }
  deleteSheet(sh) { this.sheets = this.sheets.filter(s => s !== sh); }
  setActiveSheet(sh) { return sh; }
  getSpreadsheetTimeZone() { return 'UTC'; }
  getName() { return 'Test sheet'; }
  getId() { return 'test-sheet-id'; }
}

// ───────── services ─────────

class FakeProps {
  constructor(init) { this.data = Object.assign({}, init); }
  getProperty(k) { return Object.prototype.hasOwnProperty.call(this.data, k) ? this.data[k] : null; }
  setProperty(k, v) {
    // Apps Script limits each property value to 9 KB
    if (Buffer.byteLength(String(v), 'utf8') > 9 * 1024) throw new Error('Argument too large: value');
    this.data[k] = String(v);
    return this;
  }
  deleteProperty(k) { delete this.data[k]; return this; }
  getProperties() { return Object.assign({}, this.data); }
}

class FakeScriptApp {
  constructor(serviceUrl) { this.triggers = []; this.serviceUrl = serviceUrl || null; this.n = 0; }
  newTrigger(handler) {
    const app = this;
    const t = { handler, kind: '', getHandlerFunction: () => handler, getUniqueId: () => 'trg' + (++app.n) };
    const b = {
      timeBased() { return b; },
      everyMinutes(m) { t.kind = `every ${m} min`; return b; },
      everyHours(h) { t.kind = `every ${h} h`; return b; },
      after(ms) { t.kind = `after ${ms} ms`; return b; },
      create() { app.triggers.push(t); return t; },
    };
    return b;
  }
  getProjectTriggers() { return this.triggers.slice(); }
  deleteTrigger(t) { this.triggers = this.triggers.filter(x => x !== t); }
  getService() { return { getUrl: () => this.serviceUrl }; }
}

class FakeUi {
  constructor() { this.alerts = []; this.promptAnswers = []; this.dialogs = []; this.ButtonSet = { OK_CANCEL: 'OK_CANCEL', OK: 'OK' }; this.Button = { OK: 'OK', CANCEL: 'CANCEL' }; }
  alert(msg) { this.alerts.push(String(msg)); return 'OK'; }
  prompt() {
    const next = this.promptAnswers.length ? this.promptAnswers.shift() : null;
    return { getSelectedButton: () => (next === null ? 'CANCEL' : 'OK'), getResponseText: () => next || '' };
  }
  createMenu() { return chain({}); }
  showModalDialog(html, title) { this.dialogs.push({ html, title }); }
}

function decodeEntities(s) {
  return s.replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"').replace(/&apos;/g, "'").replace(/&amp;/g, '&');
}
/** Tiny XML parser: enough for RSS feeds in tests. */
function parseXml(text) {
  const root = { name: '#root', children: [], text: '' };
  const stack = [root];
  const re = /<!\[CDATA\[([\s\S]*?)\]\]>|<\?[\s\S]*?\?>|<!--[\s\S]*?-->|<(\/?)([\w:.-]+)([^>]*?)(\/?)>|([^<]+)/g;
  let m;
  while ((m = re.exec(text))) {
    const top = stack[stack.length - 1];
    if (m[1] !== undefined) top.text += m[1];
    else if (m[3]) {
      if (m[2]) stack.pop();
      else { const el = { name: m[3], children: [], text: '' }; top.children.push(el); if (!m[5]) stack.push(el); }
    } else if (m[6] !== undefined) top.text += decodeEntities(m[6]);
  }
  const wrap = el => el && {
    getName: () => el.name,
    getText: () => el.text,
    getChild: n => wrap(el.children.find(c => c.name === n)) || null,
    getChildren: n => el.children.filter(c => !n || c.name === n).map(wrap),
    getChildText: n => { const c = el.children.find(x => x.name === n); return c ? c.text : null; },
  };
  return { getRootElement: () => wrap(root.children[0]) };
}

function pad(n) { return String(n).padStart(2, '0'); }
function formatDate(d, tz, fmt) {
  const x = new Date(d);
  return fmt.replace('yyyy', x.getUTCFullYear()).replace('MM', pad(x.getUTCMonth() + 1)).replace('dd', pad(x.getUTCDate()))
    .replace('HH', pad(x.getUTCHours())).replace('mm', pad(x.getUTCMinutes()));
}

// ───────── loader ─────────

/**
 * loadLib({ sheets, props, routes, serviceUrl }) →
 *   { ctx, ss, props, script, ui, fetches, g(name), call(fn, ...args), values(sheetName) }
 * routes: { urlPrefix: {code?, body} | (url, params) => ({code?, body}) }; longest prefix wins.
 */
function loadLib(opts = {}) {
  const ss = new FakeSpreadsheet(opts.sheets || {});
  const props = new FakeProps(opts.props || {});
  const script = new FakeScriptApp(opts.serviceUrl);
  const ui = new FakeUi();
  const lock = { waitLock() {}, tryLock() { return true; }, releaseLock() {} };
  const fetches = [];
  const mails = [];
  const routes = Object.assign({}, opts.routes);

  const globals = {
    SpreadsheetApp: {
      getActive: () => ss, getActiveSpreadsheet: () => ss, getUi: () => ui,
      newDataValidation: () => chain({}), newConditionalFormatRule: () => chain({}),
      WrapStrategy: { CLIP: 'CLIP', WRAP: 'WRAP' },
    },
    PropertiesService: { getScriptProperties: () => props },
    ScriptApp: script,
    LockService: { getScriptLock: () => lock },
    UrlFetchApp: {
      fetch(url, params) {
        fetches.push({ url, params });
        const key = Object.keys(routes).filter(k => url.startsWith(k)).sort((a, b) => b.length - a.length)[0];
        if (!key) throw new Error('No test route for ' + url);
        let r = routes[key];
        if (typeof r === 'function') r = r(url, params);
        const body = typeof r.body === 'string' ? r.body : JSON.stringify(r.body);
        return { getResponseCode: () => (r.code == null ? 200 : r.code), getContentText: () => body };
      },
    },
    Utilities: {
      getUuid: () => crypto.randomUUID(),
      sleep: () => {},
      formatDate,
      base64Encode: s => Buffer.from(String(s), 'utf8').toString('base64'),
      base64EncodeWebSafe: s => Buffer.from(String(s), 'utf8').toString('base64').replace(/\+/g, '-').replace(/\//g, '_'),
      base64DecodeWebSafe: s => [...Buffer.from(String(s).replace(/-/g, '+').replace(/_/g, '/'), 'base64')],
      newBlob: bytes => ({ getDataAsString: () => Buffer.from(bytes).toString('utf8') }),
    },
    XmlService: { parse: parseXml },
    ContentService: {
      createTextOutput: s => { const o = { content: s, getContent: () => o.content, setMimeType: () => o }; return o; },
      MimeType: { JSON: 'JSON' },
    },
    HtmlService: { createHtmlOutput: html => { const o = chain({ html: String(html), getContent: () => o.html }); return o; } },
    Logger: { log: () => {} },
    MailApp: { sendEmail: (to, subject, body) => { mails.push({ to, subject, body }); } },
    Session: { getScriptTimeZone: () => 'UTC' },
  };

  const names = Object.keys(globals);
  // eslint-disable-next-line no-new-func
  const factory = new Function(...names, readAllLib() + '\n;return function (__n) { return eval(__n); };');
  const g = factory(...names.map(n => globals[n]));
  const ctx = { __parserius: true, ss, props, script, lock: () => lock, ui: () => ui };
  return {
    ctx, ss, props, script, ui, fetches, mails, routes, g,
    call: (fn, ...args) => g(fn)(...args),
    values: name => { const sh = ss.getSheetByName(name); return sh ? sh.rows.map(r => r.slice()) : null; },
  };
}

/** Runs one lib file alone with the same fake globals (to catch load-time cross-file references). */
function runAlone(file) {
  const names = ['SpreadsheetApp', 'PropertiesService', 'ScriptApp', 'LockService', 'UrlFetchApp', 'Utilities',
    'XmlService', 'ContentService', 'HtmlService', 'Logger', 'Session'];
  // eslint-disable-next-line no-new-func
  new Function(...names, fs.readFileSync(file, 'utf8'))(...names.map(() => chain({})));
}

/** Settings object = the library's DEFAULT_SETTINGS values with `over` on top (like getSettings_). */
function settingsWith(lib, over) {
  const out = {};
  lib.g('DEFAULT_SETTINGS').forEach(r => { out[r[0]] = r[1]; });
  return Object.assign(out, over || {});
}

module.exports = { loadLib, libFiles, readAllLib, runAlone, settingsWith, ROOT, FakeSheet };
