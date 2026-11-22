// Small helpers for the dashboard. Pure (no DOM access at load), so they are unit-tested in Node.

function escapeHtml(s) {
  return String(s == null ? '' : s)
    .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;').replace(/'/g, '&#39;');
}

/**
 * el('button', { class: 'primary', onclick: fn, title: 'x' }, 'Save') → <button>.
 * Strings become text nodes (never HTML); arrays are flattened; null/false children are skipped.
 * attrs: `class`, `text`, `value`, `checked`, `disabled`, on<event> handlers, anything else → setAttribute.
 */
function el(tag, attrs, ...children) {
  const node = document.createElement(tag);
  Object.entries(attrs || {}).forEach(([k, v]) => {
    if (v == null || v === false) return;
    if (k === 'class') node.className = v;
    else if (k === 'text') node.textContent = v;
    else if (k === 'value' || k === 'checked' || k === 'disabled' || k === 'readOnly') node[k] = v;
    else if (k.startsWith('on') && typeof v === 'function') node.addEventListener(k.slice(2), v);
    else node.setAttribute(k, v === true ? '' : v);
  });
  const add = c => {
    if (c == null || c === false) return;
    if (Array.isArray(c)) { c.forEach(add); return; }
    node.appendChild(typeof c === 'object' ? c : document.createTextNode(String(c)));
  };
  children.forEach(add);
  return node;
}

/** Is the sheet code new enough for this dashboard? Old code answers unknown actions like an "add". */
function checkCompat(info) {
  if (!info) return { ok: false, message: 'No answer from your sheet.' };
  if (info.ok === false) return { ok: false, message: String(info.error || 'Your sheet answered with an error.') };
  if (typeof info.version !== 'number' || info.version < EXPECTED_SHEET_VERSION) {
    return { ok: false, message: `Your sheet code is out of date. Update it (see Connection) — the dashboard needs version ${EXPECTED_SHEET_VERSION}.` };
  }
  return { ok: true };
}

/** First-run steps. info: the sheet's `info` answer (or null); ext: { webAppUrl, token, modelsTested, cvSaved }. */
function buildChecklist(info, ext) {
  const i = info || {};
  const e = ext || {};
  return [
    { id: 'connect', label: 'Connect your sheet', done: !!(e.webAppUrl && e.token && i.ok) },
    { id: 'key', label: 'Add your OpenRouter key', done: !!i.keySet },
    { id: 'models', label: 'Test the AI models', done: !!e.modelsTested },
    { id: 'cv', label: 'Paste your CV', done: !!e.cvSaved },
    { id: 'prefs', label: 'Fill in your preferences', done: !!i.prefsComplete },
    { id: 'schedule', label: 'Turn on the schedule', done: !!i.schedule },
  ];
}

/** Job links come from the web: only http(s) may become a clickable link (no javascript:, data:, …). */
function safeUrl(u) {
  const s = String(u == null ? '' : u).trim();
  return /^https?:\/\//i.test(s) ? s : '';
}

function fmtMoney(n) {
  return '$' + (Number(n) || 0).toFixed(2);
}

function fmtAgo(iso) {
  const t = Date.parse(iso);
  if (!iso || isNaN(t)) return '—';
  const s = (Date.now() - t) / 1000;
  if (s < 60) return 'just now';
  if (s < 3600) return `${Math.floor(s / 60)} min ago`;
  if (s < 86400) return `${Math.floor(s / 3600)} h ago`;
  return `${Math.floor(s / 86400)} d ago`;
}
