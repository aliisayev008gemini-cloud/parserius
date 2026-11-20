// Runs on linkedin.com/jobs/*. Reads job cards and descriptions, sends them to the sheet.
// It NEVER clicks Apply, Easy Apply, Save, Dismiss or anything outside job cards and the page "Next" button.

(() => {
  if (window.__jobParserLoaded) return;
  window.__jobParserLoaded = true;

  const sleep = ms => new Promise(r => setTimeout(r, ms));
  const current = { search: '', page: 0 };
  let running = false, paused = false, abort = false;
  let pausedMs = 0, lastDescription = '', detailFailures = 0, mouse = { x: 300, y: 300 };

  // ───────────── page reading ─────────────

  function cardEls() {
    return [...document.querySelectorAll('[role="button"][componentkey^="job-card-component-ref-"]')];
  }

  function cardEl(id) {
    return document.querySelector(`[role="button"][componentkey="job-card-component-ref-${id}"]`);
  }

  function parseCard(el) {
    const id = el.getAttribute('componentkey').replace('job-card-component-ref-', '');
    const ps = [...el.querySelectorAll('p')].map(p => p.innerText.trim()).filter(Boolean);
    const spans = [...el.querySelectorAll('span')].map(s => s.innerText.trim());
    const dismiss = el.querySelector('button[aria-label^="Dismiss "]');
    let title = '';
    if (dismiss) title = dismiss.getAttribute('aria-label').replace(/^Dismiss\s+/, '').replace(/\s+job$/, '').trim();
    if (!title && ps[0]) title = ps[0].split('\n')[0].replace(/\s*\(Verified job\)\s*$/, '').trim();
    const posted = (spans.find(t => /^Posted\s/i.test(t)) || spans.find(t => /\bago$/i.test(t)) || '').replace(/^Posted\s+/i, '');
    return {
      id, title,
      company: ps[1] || '',
      location: ps[2] || '',
      posted,
      easyApply: ps.some(t => t === 'Easy Apply'),
    };
  }

  function getCards() {
    const seen = new Set();
    return cardEls().map(parseCard).filter(c => c.id && !seen.has(c.id) && seen.add(c.id));
  }

  function ageDays(posted) {
    const t = String(posted || '').toLowerCase();
    const m = t.match(/(\d+)\s*(minute|min|hour|hr|day|week|wk|month|mo|year|yr)s?\s*ago/);
    if (!m) return /just now|today/.test(t) ? 0 : (/yesterday/.test(t) ? 1 : null);
    const n = Number(m[1]), u = m[2];
    return n * (/^(minute|min)/.test(u) ? 1 / 1440 : /^(hour|hr)/.test(u) ? 1 / 24 : u === 'day' ? 1 : /^(week|wk)/.test(u) ? 7 : /^(month|mo)/.test(u) ? 30 : 365);
  }

  /** Free rules on the card alone. Returns a reason or ''. */
  function skipReason(c) {
    const age = ageDays(c.posted);
    if (age !== null && age > RULES.maxAgeDays) return 'too old';
    if (!RULES.titleInclude.test(c.title)) return 'title not target role';
    if (RULES.titleExclude.test(c.title)) return 'title level excluded';
    if (RULES.workplaceDeny.test(c.location)) return 'not remote';
    if (RULES.locationDeny.test(c.location) && !RULES.locationAllow.test(c.location)) return 'location excluded';
    return '';
  }

  function aboutJobBox() {
    const h2 = [...document.querySelectorAll('h2')].find(h => h.textContent.trim().toLowerCase() === 'about the job');
    if (!h2) return null;
    for (const b of document.querySelectorAll('[data-testid="expandable-text-box"]')) {
      if (h2.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING) return b;
    }
    return null;
  }

  function descriptionText() {
    const b = aboutJobBox();
    if (!b) return '';
    const clean = t => String(t || '').replace(/^\s*About the job\s*/i, '').replace(/…\s*(see\s+)?more\s*$/i, '').trim();
    const fromBox = clean(b.innerText || b.textContent);
    // the whole "About the job" section: the smallest block holding both the heading and the text box
    const h2 = [...document.querySelectorAll('h2')].find(h => h.textContent.trim().toLowerCase() === 'about the job');
    let sec = h2 && h2.parentElement;
    while (sec && !sec.contains(b)) sec = sec.parentElement;
    const fromSection = sec && !sec.querySelector('[componentkey^="JobDetails_AboutTheCompany_"]') ? clean(sec.innerText) : '';
    return fromSection.length > fromBox.length ? fromSection : fromBox;
  }

  function detailReady(id) {
    const urlId = new URL(location.href).searchParams.get('currentJobId');
    const keyed = document.querySelector(`[componentkey="JobMatchRef_${id}"], [componentkey="JobDetails_AboutTheCompany_${id}"], [id="JobDetailsPeopleWhoCanHelpSlot_${id}"]`);
    const desc = descriptionText();
    if (!desc) return false;
    return !!keyed || (urlId === id && desc !== lastDescription);
  }

  function applyType(card) {
    if (document.querySelector('[aria-label="Apply on company website"]')) return 'external';
    const easy = [...document.querySelectorAll('button[aria-label*="Easy Apply" i], a[aria-label*="Easy Apply" i]')]
      .find(b => !/filter by/i.test(b.getAttribute('aria-label')));
    if (easy) return 'easy';
    return card.easyApply ? 'easy' : 'unknown';
  }

  /** Workplace chip ("Remote" / "Hybrid" / "On-site") inside the job detail, if any. */
  function workplaceChip() {
    const h2 = [...document.querySelectorAll('h2')].find(h => h.textContent.trim().toLowerCase() === 'about the job');
    const anchor = document.querySelector('[aria-label="Apply on company website"], [aria-label="Save the job"]');
    if (!h2 || !anchor) return '';
    let root = anchor;
    while (root && !root.contains(h2)) root = root.parentElement;
    if (!root) return '';
    const el = [...root.querySelectorAll('span, p, strong')].find(e => /^(remote|hybrid|on-site)$/i.test(e.textContent.trim()));
    return el ? el.textContent.trim() : '';
  }

  function challengeVisible() {
    const p = location.pathname;
    if (/\/(checkpoint|authwall|login|uas)\b/.test(p)) return 'LinkedIn asked for verification/login';
    if (/security verification|security check/i.test(document.title)) return 'Security check page';
    const frames = document.querySelectorAll('iframe[title*="challenge" i], iframe[src*="recaptcha/api2/bframe"], iframe[src*="captcha" i]:not([title="reCAPTCHA"])');
    for (const f of frames) {
      const r = f.getBoundingClientRect();
      const st = getComputedStyle(f);
      if (r.width > 100 && r.height > 100 && st.visibility !== 'hidden' && st.display !== 'none') return 'Captcha challenge visible';
    }
    return '';
  }

  // ───────────── human-like actions ─────────────

  function scrollParent(el) {
    for (let p = el.parentElement; p; p = p.parentElement) {
      const st = getComputedStyle(p);
      if (/(auto|scroll)/.test(st.overflowY) && p.scrollHeight > p.clientHeight + 10) return p;
    }
    return document.scrollingElement;
  }

  async function smoothScroll(container, delta) {
    let done = 0;
    const dir = Math.sign(delta);
    while (Math.abs(done) < Math.abs(delta)) {
      const step = dir * Math.min(Math.abs(delta) - Math.abs(done), rand(40, 140));
      container.scrollBy(0, step);
      done += step;
      await sleep(rand(16, 45));
      if (Math.random() < 0.06) await sleep(rand(200, 700)); // tiny hesitation
    }
  }

  async function scrollIntoViewHuman(el) {
    const c = scrollParent(el);
    const cr = c === document.scrollingElement ? { top: 0, height: innerHeight } : c.getBoundingClientRect();
    const r = el.getBoundingClientRect();
    const delta = r.top - cr.top - cr.height * rand(0.25, 0.5);
    if (Math.abs(delta) > 30) await smoothScroll(c, delta);
  }

  function fire(target, type, x, y, Ctor) {
    const opts = { bubbles: true, cancelable: true, composed: true, clientX: x, clientY: y, view: window, button: 0, buttons: type.endsWith('down') ? 1 : 0 };
    target.dispatchEvent(Ctor === PointerEvent ? new PointerEvent(type, { ...opts, pointerType: 'mouse', isPrimary: true }) : new MouseEvent(type, opts));
  }

  async function moveMouseTo(x, y) {
    const sx = mouse.x, sy = mouse.y;
    const cx = sx + (x - sx) * rand(0.2, 0.8) + rand(-80, 80), cy = sy + (y - sy) * rand(0.2, 0.8) + rand(-80, 80);
    const steps = randInt(12, 28);
    for (let i = 1; i <= steps; i++) {
      const t = i / steps, it = 1 - t;
      const px = it * it * sx + 2 * it * t * cx + t * t * x, py = it * it * sy + 2 * it * t * cy + t * t * y;
      const target = document.elementFromPoint(px, py);
      if (target) { fire(target, 'pointermove', px, py, PointerEvent); fire(target, 'mousemove', px, py, MouseEvent); }
      await sleep(rand(8, 22));
    }
    mouse = { x, y };
  }

  async function clickHuman(el) {
    const r = el.getBoundingClientRect();
    const x = r.left + r.width * rand(0.25, 0.75), y = r.top + r.height * rand(0.3, 0.7);
    await moveMouseTo(x, y);
    await sleep(rand(60, 220));
    fire(el, 'pointerover', x, y, PointerEvent); fire(el, 'mouseover', x, y, MouseEvent);
    fire(el, 'pointerdown', x, y, PointerEvent); fire(el, 'mousedown', x, y, MouseEvent);
    await sleep(rand(50, 140));
    fire(el, 'pointerup', x, y, PointerEvent); fire(el, 'mouseup', x, y, MouseEvent);
    fire(el, 'click', x, y, MouseEvent);
  }

  async function waitFor(fn, timeoutMs) {
    const end = Date.now() + timeoutMs;
    while (Date.now() < end) {
      if (fn()) return true;
      await sleep(300);
    }
    return !!fn();
  }

  /** Sleeps but respects pause/stop. Returns false if the session was stopped. */
  async function wait(ms) {
    const end = Date.now() + ms;
    while (Date.now() < end) {
      if (abort) return false;
      if (paused || document.hidden) {
        const t = Date.now();
        await holdWhilePaused();
        pausedMs += Date.now() - t;
        continue;
      }
      await sleep(Math.min(500, end - Date.now()));
    }
    return !abort;
  }

  async function holdWhilePaused() {
    while ((paused || document.hidden) && !abort) {
      ui.set(paused ? 'Paused because you used the mouse/keyboard. Click Resume.' : 'Paused: tab not visible. Come back to this tab to continue.');
      await sleep(700);
    }
  }

  // ───────────── talking to the sheet (via background) ─────────────

  function sheet(body) {
    return chrome.runtime.sendMessage({ type: 'sheet', body });
  }

  function badge(text, color) {
    chrome.runtime.sendMessage({ type: 'badge', text, color }).catch(() => {});
  }

  // ───────────── session ─────────────

  async function checkStop() {
    if (abort) return { reason: 'Stopped from the popup', already: true };
    const ch = challengeVisible();
    if (ch) return { reason: ch + ' — no automation for 24 h', challenge: true };
    const s = await getState();
    if (!s.session) return { reason: 'Stopped', already: true };
    if (s.session.endsAt && Date.now() > s.session.endsAt + pausedMs) return { reason: `Session time limit reached (${s.session.opened} jobs)` };
    if (s.session.opened >= s.session.jobLimit) return { reason: `Session job limit reached (${s.session.opened} jobs)` };
    if (s.openedToday >= LIMITS.dailyJobCap) return { reason: 'Daily limit reached' };
    return null;
  }

  async function endSession(stop) {
    running = false;
    badge(stop.challenge ? '!' : '', '#d93025');
    if (stop.already) { ui.done(stop.reason + '.'); return; }
    await getSettings();
    const s = await getState();
    finishSession(s, stop.reason, !!stop.challenge);
    s.autoPending = !stop.challenge && !!LIMITS.autoContinue;
    await saveState(s);
    if (stop.challenge) { ui.done(`${stop.reason}.\nCooling down for 24 h.`); return; }
    if (!s.autoPending) { ui.done(`${stop.reason}.\nNext session possible after ${fmtTime(s.nextAllowedAt)}.`); return; }
    autoNext();
  }

  /** Waits for the break to end, then starts the next session in this tab. */
  let cancelAuto = false;
  async function autoNext() {
    cancelAuto = false;
    ui.breakMode();
    while (!cancelAuto) {
      const { searches } = await getSettings();
      const s = await getState();
      if (!s.autoPending) break;                       // cancelled from the popup
      if (s.session) { ui.done('A session was started from the popup.'); return; }
      const c = canStart(s, Date.now());
      if (c.ok) {
        s.session = newSession(s, Date.now());
        s.autoPending = false;
        await saveState(s);
        location.href = searchUrl(searches[s.searchIndex % searches.length].url);
        return;
      }
      if (/Done for today|security check/i.test(c.reason)) {
        s.autoPending = false;
        await saveState(s);
        ui.done(c.reason);
        return;
      }
      ui.set(`Last session: ${s.lastMessage}\nNext session starts by itself. ${c.reason}\nKeep this tab open and visible.`);
      ui.counts(s);
      await sleep(15000);
    }
    ui.done('Automatic next session cancelled. Start one from the popup when you want.');
  }

  function sameSearch(a, b) {
    try {
      const ua = new URL(a), ub = new URL(b);
      return ua.pathname === ub.pathname && ua.searchParams.get('geoId') === ub.searchParams.get('geoId') &&
        (ua.searchParams.get('keywords') || '') === (ub.searchParams.get('keywords') || '');
    } catch (e) { return false; }
  }

  async function loadAllCards() {
    const first = cardEls()[0];
    if (!first) return;
    const c = scrollParent(first);
    for (let i = 0; i < 12; i++) {
      const before = c.scrollTop;
      await smoothScroll(c, rand(350, 700));
      if (!(await wait(rand(400, 1200)))) return;
      if (c.scrollTop === before) break;
    }
    await smoothScroll(c, -c.scrollTop * rand(0.6, 1));
  }

  async function readSlowly() {
    const box = aboutJobBox();
    if (!box) return;
    const c = scrollParent(box);
    const end = Date.now() + rand(...LIMITS.readPauseSec) * 1000;
    while (Date.now() < end) {
      await smoothScroll(c, rand(60, 220));
      if (!(await wait(rand(1500, 4500)))) return;
    }
  }

  async function openAndCapture(card) {
    const el = cardEl(card.id);
    if (!el) return;
    await scrollIntoViewHuman(el);
    if (!(await wait(skewed(...LIMITS.cardDelaySec) * 1000))) return;
    // click the title text, never the card corner (where the Dismiss ✕ button is)
    await clickHuman(el.querySelector('p') || el);
    const ok = await waitFor(() => detailReady(card.id), 12000);
    if (!ok) {
      detailFailures++;
      if (detailFailures >= 3) throw new Error('Job details did not load 3 times in a row (LinkedIn layout may have changed)');
      return;
    }
    detailFailures = 0;
    if (!(await wait(rand(1500, 3500)))) return;
    if (Math.random() < LIMITS.readPauseChance) await readSlowly();

    const desc = descriptionText();
    lastDescription = desc;
    const chip = workplaceChip();
    const loc = card.location + (chip && !/\(/.test(card.location) ? ` (${chip})` : '');
    const job = {
      source: 'linkedin', id: card.id, title: card.title, company: card.company, location: loc,
      applyType: applyType(card), posted: card.posted, description: desc,
      url: `https://www.linkedin.com/jobs/view/${card.id}/`,
    };
    const res = await sheet({ action: 'add', jobs: [job], meta: { search: current.search, page: current.page } });
    if (!res || !res.ok) throw new Error('Sheet error: ' + ((res && res.error) || 'no response'));

    const s = await getState();
    if (!s.session) { abort = true; return; }
    s.openedToday++;
    s.session.opened++;
    let breakNow = false;
    if (s.session.opened >= s.session.nextMicroBreakAt) {
      s.session.nextMicroBreakAt += randInt(...LIMITS.microBreakEvery);
      breakNow = true;
    }
    await saveState(s);
    ui.counts(s);
    if (breakNow) {
      ui.set('Short break…');
      await wait(rand(...LIMITS.microBreakSec) * 1000);
    }
  }

  async function goNextPage() {
    const btn = document.querySelector('[data-testid="pagination-controls-next-button-visible"]');
    if (!btn || btn.disabled) return false;
    const firstId = (getCards()[0] || {}).id;
    await scrollIntoViewHuman(btn);
    if (!(await wait(rand(...LIMITS.pageTurnSec) * 1000))) return false;
    await clickHuman(btn);
    return waitFor(() => { const f = getCards()[0]; return f && f.id !== firstId; }, 15000);
  }

  async function run() {
    if (running) return;
    running = true;
    abort = false;
    ui.show();
    badge('ON', '#188038');
    const { searches } = await getSettings();
    let s = await getState();
    ui.counts(s);
    const search = searches[s.searchIndex % searches.length];

    if (!sameSearch(location.href, search.url)) {
      ui.set(`Opening search: ${search.label}…`);
      if (await wait(rand(2000, 5000))) location.href = searchUrl(search.url);
      return;
    }
    ui.set(`Search: ${search.label}`);
    if (!(await wait(rand(3000, 6000)))) return endSession({ reason: 'Stopped', already: true });

    let emptyPages = 0;
    const maxPages = LIMITS.maxPagesPerSearch > 0 ? LIMITS.maxPagesPerSearch : 100; // LinkedIn itself stops at ~40 pages
    current.search = search.label;
    for (let page = 1; page <= maxPages; page++) {
      current.page = page;
      let stop = await checkStop();
      if (stop) return endSession(stop);

      await loadAllCards();
      const cards = getCards();
      if (!cards.length) {
        if (++emptyPages >= 2 || page === 1) {
          stop = await checkStop();
          if (stop) return endSession(stop);
          if (page === 1) ui.set(`No jobs on ${search.label}, moving on.`);
          break;
        }
      }
      s = await getState();
      s.scannedToday += cards.length;
      await saveState(s);

      const candidates = cards.filter(c => !skipReason(c));
      const chk = (await sheet({
        action: 'check',
        ids: candidates.map(c => 'li:' + c.id),
        keys: candidates.map(c => dupKey(c.company, c.title)),
      })) || {};
      const knownIds = new Set(chk.known || []);
      const knownKeys = new Set(chk.knownKeys || []);
      const pageKeys = new Set();
      const todo = candidates.filter(c => {
        const k = dupKey(c.company, c.title);
        if (knownIds.has('li:' + c.id) || knownKeys.has(k) || pageKeys.has(k)) return false;
        pageKeys.add(k);
        return true;
      });
      ui.set(`${search.label}, page ${page}: ${cards.length} jobs, ${cards.length - candidates.length} skipped by rules, ${candidates.length - todo.length} already in sheet, ${todo.length} to open`);
      ui.counts(s);
      const fullPassDone = !!(s.fullPass && s.fullPass[search.label]);
      if (LIMITS.newestFirst && LIMITS.stopWhenNothingNew && fullPassDone && candidates.length && !todo.length) {
        ui.set(`${search.label}, page ${page}: nothing new (newest first), moving to the next search.`);
        if (!(await wait(rand(2000, 5000)))) return endSession({ reason: 'Stopped', already: true });
        break;
      }

      for (const card of todo) {
        stop = await checkStop();
        if (stop) return endSession(stop);
        ui.set(`${search.label}, page ${page}: ${card.title} — ${card.company}`);
        await openAndCapture(card);
      }
      stop = await checkStop();
      if (stop) return endSession(stop);
      if (!(await goNextPage())) {
        // reached the last page: from now on (today) this search may stop early when a page has nothing new
        const s2 = await getState();
        s2.fullPass = Object.assign({}, s2.fullPass, { [search.label]: true });
        await saveState(s2);
        break;
      }
    }

    s = await getState();
    if (!s.session) return endSession({ reason: 'Stopped', already: true });
    s.searchIndex++;
    if (s.searchIndex >= searches.length) {
      s.searchIndex = 0;
      await saveState(s);
      return endSession({ reason: 'All searches checked' });
    }
    await saveState(s);
    const next = searches[s.searchIndex];
    ui.set(`Next search: ${next.label}…`);
    if (await wait(rand(8000, 20000))) location.href = searchUrl(next.url);
  }

  // ───────────── user activity → pause ─────────────

  let moved = 0;
  function onUser(e) {
    if (!running || !e.isTrusted || paused) return;
    if (ui.owns(e)) return;
    if (e.type === 'mousemove') {
      moved += Math.abs(e.movementX || 0) + Math.abs(e.movementY || 0);
      if (moved < 40) return;
    }
    moved = 0;
    paused = true;
    ui.pausedState(true);
  }
  ['mousedown', 'keydown', 'wheel', 'mousemove', 'touchstart'].forEach(t => window.addEventListener(t, onUser, true));

  chrome.storage.onChanged.addListener(ch => {
    if (ch.state && running && !(ch.state.newValue && ch.state.newValue.session)) abort = true;
  });

  // ───────────── on-page panel ─────────────

  const ui = (() => {
    let host, root, statusEl, countEl, pauseBtn;
    function build() {
      host = document.createElement('div');
      host.style.cssText = 'position:fixed;left:16px;bottom:16px;z-index:2147483647;';
      root = host.attachShadow({ mode: 'open' });
      root.innerHTML = `
        <style>
          .p{font:13px/1.4 system-ui,sans-serif;background:#fff;color:#1d2226;border:1px solid #c9cdd2;border-radius:10px;
             box-shadow:0 4px 16px rgba(0,0,0,.15);padding:10px 12px;width:300px}
          .t{font-weight:600;margin-bottom:4px} .s{white-space:pre-wrap;margin:4px 0} .c{color:#5e6670;font-size:12px}
          .b{display:flex;gap:6px;margin-top:8px} button{font:inherit;padding:4px 10px;border-radius:6px;border:1px solid #8c959f;background:#f6f8fa;cursor:pointer}
          button.stop{border-color:#d93025;color:#d93025}
        </style>
        <div class="p"><div class="t">Job Parser</div><div class="s"></div><div class="c"></div>
          <div class="b"><button class="pause">Pause</button><button class="stop">Stop session</button></div></div>`;
      statusEl = root.querySelector('.s');
      countEl = root.querySelector('.c');
      pauseBtn = root.querySelector('.pause');
      pauseBtn.onclick = () => { paused = !paused; moved = 0; pausedState(paused); };
      root.querySelector('.stop').onclick = async () => {
        const s = await getState();
        if (running) {
          abort = true;
          if (s.session) finishSession(s, 'Stopped by you', false);
        } else {
          cancelAuto = true;
        }
        s.autoPending = false;
        await saveState(s);
      };
      document.documentElement.appendChild(host);
    }
    function pausedState(p) { if (pauseBtn) pauseBtn.textContent = p ? 'Resume' : 'Pause'; }
    return {
      show() { if (!host) build(); host.style.display = ''; },
      breakMode() {
        if (!host) build();
        root.querySelector('.b').style.display = '';
        pauseBtn.style.display = 'none';
        root.querySelector('.stop').textContent = 'Cancel next session';
      },
      set(t) { if (host) statusEl.textContent = t; },
      counts(s) {
        if (!host || !s) return;
        const ss = s.session;
        countEl.textContent = ss
          ? `Session ${ss.no}/${LIMITS.sessionsPerDay} · ${ss.opened}/${ss.jobLimit} jobs${ss.endsAt ? ' · ends ' + fmtTime(ss.endsAt + pausedMs) : ''} · today ${s.openedToday}/${LIMITS.dailyJobCap}`
          : `Today: ${s.sessionsToday}/${LIMITS.sessionsPerDay} sessions · ${s.openedToday}/${LIMITS.dailyJobCap} jobs`;
      },
      done(t) {
        if (!host) build();
        statusEl.textContent = '✔ Session ended: ' + t;
        root.querySelector('.b').style.display = 'none';
        getState().then(s => this.counts(s));
      },
      pausedState,
      owns(e) { return host && e.composedPath().includes(host); },
    };
  })();

  // ───────────── start ─────────────

  if (window.__JP_TEST) { // used only by offline tests
    window.__JP = { getCards, skipReason, descriptionText, applyType, workplaceChip, challengeVisible, detailReady };
    return;
  }

  getSettings().then(getState).then(s => {
    if (!/\/jobs\/search/.test(location.pathname)) return;
    if (s.session) {
      run().catch(err => endSession({ reason: 'Error: ' + err.message }));
    } else if (s.autoPending && LIMITS.autoContinue) {
      autoNext(); // page was reloaded during a break
    }
  });
})();
