// LinkedIn: start/stop sessions, your searches and the safety limits (moved here from the popup).

window.Sections.linkedin = {
  title: 'LinkedIn',
  async render(root, ctx) {
    const st = await getSettings(); // also applies saved limits to LIMITS
    root.appendChild(el('h1', null, 'LinkedIn'));
    root.appendChild(el('div', { class: 'card muted' },
      'Automating LinkedIn is against its terms, even slowly. Sessions are gentle and stop at any captcha or login page, ' +
      'but your account could still be restricted. Use at your own risk. Job boards (Remotive, RemoteOK, …) do not touch LinkedIn.'));

    // ── status + start/stop ──
    const statusBox = el('pre', { class: 'detail' });
    const startBtn = el('button', { class: 'primary', onclick: start });
    const stopBtn = el('button', { onclick: stop });
    const hint = el('div', { class: 'muted' });
    root.appendChild(el('div', { class: 'card' }, el('h2', null, 'Sessions'), statusBox, el('div', { class: 'row' }, startBtn, stopBtn), hint));

    async function drawStatus() {
      const cur = await getSettings();
      const s = await getState();
      const c = canStart(s, Date.now());
      const next = cur.searches.length ? cur.searches[s.searchIndex % cur.searches.length] : null;
      const line3 = s.session
        ? `▶ Running session ${s.session.no}: ${s.session.opened}/${s.session.jobLimit} jobs`
        : c.ok ? (s.autoPending ? '✔ Break over, the LinkedIn tab starts the next session within 15 s' : '✔ Ready to start')
          : '⏸ ' + c.reason + (s.autoPending ? ' The next session will start by itself.' : '');
      statusBox.textContent = [
        `Sessions today: ${s.sessionsToday}/${LIMITS.sessionsPerDay}`,
        `Jobs opened today: ${s.openedToday}/${LIMITS.dailyJobCap}  (cards scanned: ${s.scannedToday})`,
        line3,
        `Next search: ${next ? next.label : '—'}`,
        s.lastMessage ? `Last: ${s.lastMessage}` : '',
      ].filter(Boolean).join('\n');
      startBtn.textContent = 'Start session';
      startBtn.disabled = !c.ok || !cur.webAppUrl || !cur.searches.length;
      stopBtn.textContent = s.session ? 'Stop' : 'Cancel auto-start';
      stopBtn.disabled = !s.session && !s.autoPending;
      hint.textContent = !cur.webAppUrl ? 'Connect your sheet first (Connection).' : !cur.searches.length ? 'Add at least one search below.' : 'The session runs in a LinkedIn tab. Keep that tab visible and don\'t touch it.';
    }

    async function start() {
      const cur = await getSettings();
      const s = await getState();
      const c = canStart(s, Date.now());
      if (!c.ok || !cur.searches.length) { drawStatus(); return; }
      s.session = newSession(s, Date.now());
      s.autoPending = false;
      await saveState(s);
      const url = searchUrl(cur.searches[s.searchIndex % cur.searches.length].url);
      const [tab] = await chrome.tabs.query({ url: 'https://www.linkedin.com/*' });
      if (tab) { await chrome.tabs.update(tab.id, { url, active: true }); await chrome.windows.update(tab.windowId, { focused: true }); }
      else await chrome.tabs.create({ url });
      drawStatus();
    }

    async function stop() {
      const s = await getState();
      if (s.session) finishSession(s, 'Stopped by you', false);
      s.autoPending = false;
      await saveState(s);
      chrome.action.setBadgeText({ text: '' });
      drawStatus();
    }

    // ── searches ──
    const searches = el('textarea', { value: st.searches.map(x => `${x.label} | ${x.url}`).join('\n') });
    searches.style.minHeight = '140px';
    const fromRoles = el('button', { onclick: async () => {
      const p = await ctx.api('getPreferences');
      if (!p.ok) { ctx.toast(p.error, 'bad'); return; }
      const form = prefsToForm(p.prefs, p.catalog);
      const families = p.catalog.filter(f => form.roles[f.id]);
      if (!families.length) { ctx.toast('Pick your roles in Preferences first.', 'bad'); return; }
      searches.value = defaultSearches(families, splitList(p.prefs.relocation_countries)).map(x => `${x.label} | ${x.url}`).join('\n');
      ctx.toast('Searches created from your roles (and relocation countries). Click Save searches to keep them.');
    } }, 'Create searches from my roles');
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Searches'),
      el('div', { class: 'muted' }, 'In priority order, one per line: Label | LinkedIn search URL. To add one: search on LinkedIn with your filters, copy the URL from the address bar, and add a line.'),
      el('div', { style: 'height:8px' }),
      searches,
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: async () => {
          const list = parseSearches(searches.value);
          if (searches.value.trim() && !list.length) { ctx.toast('No valid lines. Each line needs a https://www.linkedin.com/jobs/… URL.', 'bad'); return; }
          await saveExt({ searches: list });
          ctx.toast(`Saved ${list.length} searches.`);
          drawStatus();
        } }, 'Save searches'),
        fromRoles)));

    // ── limits ──
    const n = (v, extra) => el('input', Object.assign({ type: 'number', value: v }, extra || {}));
    const f = {
      jpsMin: n(LIMITS.jobsPerSession[0]), jpsMax: n(LIMITS.jobsPerSession[1]), maxMin: n(LIMITS.maxSessionMinutes),
      brMin: n(LIMITS.breakBetweenSessionsMin[0]), brMax: n(LIMITS.breakBetweenSessionsMin[1]), spd: n(LIMITS.sessionsPerDay),
      jpd: n(LIMITS.dailyJobCap), hFrom: n(LIMITS.activeHours[0]), hTo: n(LIMITS.activeHours[1]), maxPages: n(LIMITS.maxPagesPerSearch),
      auto: el('input', { type: 'checkbox', checked: !!LIMITS.autoContinue }),
      newest: el('input', { type: 'checkbox', checked: !!LIMITS.newestFirst }),
      stopNew: el('input', { type: 'checkbox', checked: !!LIMITS.stopWhenNothingNew }),
    };
    const rowOf = (label, ...inputs) => el('div', { class: 'row' }, el('span', { style: 'min-width:230px' }, label), ...inputs);
    const read = () => clampLimits(Object.fromEntries(Object.entries(f).map(([k, i]) => [k, i.type === 'checkbox' ? i.checked : i.value])));
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Limits'),
      rowOf('Jobs per session', f.jpsMin, '–', f.jpsMax),
      rowOf('Max minutes per session (0 = no limit)', f.maxMin),
      rowOf('Break between sessions (minutes)', f.brMin, '–', f.brMax),
      rowOf('Sessions per day', f.spd),
      rowOf('Jobs per day', f.jpd),
      rowOf('Active hours (0–24 = any time)', f.hFrom, '–', f.hTo),
      rowOf('Max pages per search (0 = all)', f.maxPages),
      el('label', { class: 'check' }, f.auto, 'Start the next session by itself after the break (keep the LinkedIn tab open)'),
      el('label', { class: 'check' }, f.newest, 'Newest jobs first'),
      el('label', { class: 'check' }, f.stopNew, 'With newest first: move to the next search once a page has only jobs already in the sheet'),
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: async () => { await saveLimits(read()); ctx.toast('Limits saved.'); ctx.show('linkedin'); } }, 'Save limits'),
        el('button', { onclick: async () => { await saveLimits({}); ctx.toast('Limits reset to defaults.'); ctx.show('linkedin'); } }, 'Reset limits to defaults'))));

    /** Merges into the extension's saved settings. */
    async function saveExt(patch) {
      const { settings } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: Object.assign({}, settings, patch) });
    }

    async function saveLimits(limits) {
      await saveExt({ limits });
      applyLimits(limits);
      // a running break never lasts longer than the new maximum break
      const s = await getState();
      if (s.nextAllowedAt && s.lastSessionEnd) {
        s.nextAllowedAt = Math.min(s.nextAllowedAt, s.lastSessionEnd + LIMITS.breakBetweenSessionsMin[1] * 60000);
      } else if (s.nextAllowedAt) {
        s.nextAllowedAt = Math.min(s.nextAllowedAt, Date.now() + LIMITS.breakBetweenSessionsMin[1] * 60000);
      }
      await saveState(s);
    }

    drawStatus();
  },
};
