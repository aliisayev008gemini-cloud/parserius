const $ = id => document.getElementById(id);

async function render() {
  const st = await getSettings(); // also applies saved limits
  const s = await getState();
  const now = Date.now();
  const c = canStart(s, now);
  const next = st.searches[s.searchIndex % st.searches.length];
  let line3;
  if (s.session) {
    line3 = `▶ Running session ${s.session.no}: ${s.session.opened}/${s.session.jobLimit} jobs` +
      (s.session.endsAt ? `, ends about ${fmtTime(s.session.endsAt)}` : '');
  } else if (c.ok) {
    line3 = s.autoPending ? '✔ Break over, the LinkedIn tab starts the next session within 15 s' : '✔ Ready to start';
  } else {
    line3 = '⏸ ' + c.reason + (s.autoPending ? ' The next session will start by itself.' : '');
  }
  const lines = [
    `Sessions today: ${s.sessionsToday}/${LIMITS.sessionsPerDay}`,
    `Jobs opened today: ${s.openedToday}/${LIMITS.dailyJobCap}  (cards scanned: ${s.scannedToday})`,
    line3,
    `Next search: ${next ? next.label : '—'}`,
  ];
  if (s.lastMessage) lines.push(`Last: ${s.lastMessage}`);
  $('status').textContent = lines.join('\n');
  const configured = st.webAppUrl && st.token;
  $('start').disabled = !c.ok || !configured;
  $('stop').disabled = !s.session && !s.autoPending;
  $('stop').textContent = s.session ? 'Stop' : 'Cancel auto-start';
  $('hint').textContent = configured ? '' : 'First open Settings and paste the web app URL and token from your sheet.';
  if (!configured) $('settingsBox').open = true;
}

async function loadSettings() {
  const st = await getSettings();
  $('url').value = st.webAppUrl;
  $('token').value = st.token;
  $('searches').value = st.searches.map(x => `${x.label} | ${x.url}`).join('\n');
  $('jpsMin').value = LIMITS.jobsPerSession[0];
  $('jpsMax').value = LIMITS.jobsPerSession[1];
  $('maxMin').value = LIMITS.maxSessionMinutes;
  $('brMin').value = LIMITS.breakBetweenSessionsMin[0];
  $('brMax').value = LIMITS.breakBetweenSessionsMin[1];
  $('spd').value = LIMITS.sessionsPerDay;
  $('jpd').value = LIMITS.dailyJobCap;
  $('hFrom').value = LIMITS.activeHours[0];
  $('hTo').value = LIMITS.activeHours[1];
  $('auto').checked = !!LIMITS.autoContinue;
  $('maxPages').value = LIMITS.maxPagesPerSearch;
  $('newest').checked = !!LIMITS.newestFirst;
  $('stopNew').checked = !!LIMITS.stopWhenNothingNew;
}

function num(id, min, max) {
  const v = Math.round(Number($(id).value));
  return Math.min(max, Math.max(min, isNaN(v) ? min : v));
}

function readLimits() {
  const pair = (a, b, min, max) => { const x = num(a, min, max), y = num(b, min, max); return [Math.min(x, y), Math.max(x, y)]; };
  return {
    jobsPerSession: pair('jpsMin', 'jpsMax', 1, 1000),
    maxSessionMinutes: num('maxMin', 0, 600),
    breakBetweenSessionsMin: pair('brMin', 'brMax', 0, 600),
    sessionsPerDay: num('spd', 1, 50),
    dailyJobCap: num('jpd', 1, 2000),
    activeHours: pair('hFrom', 'hTo', 0, 24),
    autoContinue: $('auto').checked,
    maxPagesPerSearch: num('maxPages', 0, 100),
    newestFirst: $('newest').checked,
    stopWhenNothingNew: $('stopNew').checked,
  };
}

async function saveAll(limits) {
  const searches = parseSearches($('searches').value);
  const url = $('url').value.trim();
  if (url && !/^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url)) {
    $('settingsMsg').textContent = 'The URL should look like https://script.google.com/macros/s/…/exec';
    return;
  }
  await chrome.storage.local.set({ settings: {
    webAppUrl: url, token: $('token').value.trim(),
    searches: searches.length ? searches : DEFAULT_SEARCHES,
    limits,
  } });
  applyLimits(limits);
  // a running break never lasts longer than the new maximum break
  const s = await getState();
  if (s.nextAllowedAt && s.lastSessionEnd) {
    s.nextAllowedAt = Math.min(s.nextAllowedAt, s.lastSessionEnd + LIMITS.breakBetweenSessionsMin[1] * 60000);
  } else if (s.nextAllowedAt) {
    s.nextAllowedAt = Math.min(s.nextAllowedAt, Date.now() + LIMITS.breakBetweenSessionsMin[1] * 60000);
  }
  await saveState(s);
  $('settingsMsg').textContent = `Saved. ${searches.length || DEFAULT_SEARCHES.length} searches.`;
  await loadSettings();
  render();
}

$('save').onclick = () => saveAll(readLimits());

$('resetLimits').onclick = () => saveAll({});

$('test').onclick = async () => {
  $('settingsMsg').textContent = 'Testing…';
  const res = await chrome.runtime.sendMessage({ type: 'sheet', body: { action: 'check', ids: [] } });
  $('settingsMsg').textContent = res && res.ok ? '✔ Connected to your sheet.' : '✖ ' + ((res && res.error) || 'No answer');
};

$('start').onclick = async () => {
  const st = await getSettings();
  const s = await getState();
  const now = Date.now();
  const c = canStart(s, now);
  if (!c.ok) { render(); return; }
  s.session = newSession(s, now);
  s.autoPending = false;
  await saveState(s);
  const url = searchUrl(st.searches[s.searchIndex % st.searches.length].url);
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (tab && /^https:\/\/www\.linkedin\.com\//.test(tab.url || '')) await chrome.tabs.update(tab.id, { url });
  else await chrome.tabs.create({ url });
  window.close();
};

$('stop').onclick = async () => {
  const s = await getState();
  if (s.session) finishSession(s, 'Stopped by you', false);
  s.autoPending = false;
  await saveState(s);
  chrome.action.setBadgeText({ text: '' });
  render();
};

loadSettings().then(render);
setInterval(render, 5000);
