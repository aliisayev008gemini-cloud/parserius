// Dashboard shell: navigation, status bar, first-run checklist, and the api() bridge to your sheet.
// Sections live in dash/*.js and register themselves in window.Sections.

window.Sections = {};

const SECTION_ORDER = ['matches', 'jobs', 'preferences', 'cv', 'linkedin', 'connection', 'log'];

const Dash = { info: null, ext: {}, compat: null, latest: null, current: '' };

/** Sends one action to your sheet through the background page. Always resolves to { ok, ... }. */
async function api(action, params) {
  // Old sheet code answers unknown actions like an "add" ({ok:true}); never let that look like success.
  if (action !== 'info' && Dash.compat && !Dash.compat.ok) return { ok: false, error: Dash.compat.message };
  try {
    const r = await chrome.runtime.sendMessage({ type: 'sheet', body: Object.assign({ action }, params || {}) });
    return r || { ok: false, error: 'No answer from the extension background.' };
  } catch (e) {
    return { ok: false, error: String((e && e.message) || e) };
  }
}

let toastTimer = null;
function toast(msg, kind) {
  const t = document.getElementById('toast');
  t.textContent = msg;
  t.className = 'toast' + (kind === 'bad' ? ' bad' : '');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.add('hidden'), kind === 'bad' ? 7000 : 3500);
}

/** Saves one checklist flag (modelsTested / cvSaved) in extension storage. */
async function setChecklistFlag(flag) {
  const { checklist } = await chrome.storage.local.get('checklist');
  await chrome.storage.local.set({ checklist: Object.assign({}, checklist, { [flag]: true }) });
  await refreshInfo();
}

/** Reloads the sheet's info and the extension state, then redraws banner, checklist and status bar. */
async function refreshInfo() {
  const st = await getSettings();
  const { checklist } = await chrome.storage.local.get('checklist');
  Dash.ext = Object.assign({ webAppUrl: st.webAppUrl, token: st.token, searches: st.searches }, checklist);
  if (st.webAppUrl && st.token) {
    Dash.info = await api('info');
    Dash.compat = checkCompat(Dash.info);
    if (!Dash.compat.ok) Dash.info = Object.assign({}, Dash.info, { ok: false });
  } else {
    Dash.info = null;
    Dash.compat = null;
  }
  drawBanner();
  drawChecklist();
  await drawStatus();
  return Dash.info;
}

function drawBanner() {
  const b = document.getElementById('banner');
  if (Dash.compat && !Dash.compat.ok) {
    b.textContent = Dash.compat.message;
    b.classList.remove('hidden');
  } else b.classList.add('hidden');
}

function drawChecklist() {
  const box = document.getElementById('checklist');
  const steps = buildChecklist(Dash.info, Dash.ext);
  box.replaceChildren();
  if (steps.every(s => s.done)) { box.classList.add('hidden'); return; }
  box.appendChild(el('strong', { text: 'Getting started:' }));
  steps.forEach(s => box.appendChild(el('span', { class: 'step' + (s.done ? ' done' : '') }, (s.done ? '✔ ' : '○ ') + s.label)));
  box.classList.remove('hidden');
}

async function drawStatus() {
  const bar = document.getElementById('statusbar');
  const i = Dash.info;
  const line = (cls, text) => el('div', null, el('span', { class: 'dot ' + cls }), text);
  const s = await getState();
  const session = s.session ? `LinkedIn: session ${s.session.opened}/${s.session.jobLimit}` : s.autoPending ? 'LinkedIn: break' : 'LinkedIn: idle';
  // replaceChildren would show a null as the text "null", so leave out lines that don't apply
  bar.replaceChildren(...[
    !Dash.ext.webAppUrl ? line('bad', 'Sheet: not connected') : i && i.ok ? line('ok', 'Sheet: connected') : line('bad', 'Sheet: error'),
    line(i && i.schedule ? 'ok' : 'warn', 'Schedule: ' + (i && i.schedule ? 'on' : 'off')),
    i && i.ok ? line(i.costToday >= i.budget ? 'bad' : 'ok', `AI today: ${fmtMoney(i.costToday)} / ${fmtMoney(i.budget)}`) : null,
    line(s.session ? 'ok' : '', session),
  ].filter(Boolean));
}

function sectionCtx() {
  return { api, get info() { return Dash.info; }, get ext() { return Dash.ext; }, get latest() { return Dash.latest; }, refreshInfo, toast, show, setChecklistFlag };
}

async function show(id) {
  if (!window.Sections[id]) id = 'connection';
  Dash.current = id;
  location.hash = id;
  document.querySelectorAll('#navlist a').forEach(a => a.classList.toggle('active', a.dataset.id === id));
  const root = document.getElementById('content');
  root.replaceChildren(el('p', { class: 'muted', text: 'Loading…' }));
  try {
    const node = el('div');
    await window.Sections[id].render(node, sectionCtx());
    root.replaceChildren(node);
  } catch (e) {
    root.replaceChildren(el('div', { class: 'banner', text: 'Something went wrong: ' + ((e && e.message) || e) }));
  }
}

function buildNav() {
  const list = document.getElementById('navlist');
  list.replaceChildren(...SECTION_ORDER.filter(id => window.Sections[id]).map(id =>
    el('li', null, el('a', { href: '#' + id, 'data-id': id, text: window.Sections[id].title, onclick: ev => { ev.preventDefault(); show(id); } }))));
}

async function boot() {
  buildNav();
  chrome.runtime.sendMessage({ type: 'version' }).then(v => { if (v && !v.error) Dash.latest = v; }).catch(() => {});
  await refreshInfo();
  const want = location.hash.slice(1);
  const connected = Dash.ext.webAppUrl && Dash.ext.token;
  show(!connected ? 'connection' : (window.Sections[want] ? want : 'matches'));
  setInterval(drawStatus, 10000);
}

document.addEventListener('DOMContentLoaded', boot);
