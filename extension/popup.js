// The small popup: status, Start / Stop a LinkedIn session, open the dashboard. Everything else is in the dashboard.
const $ = id => document.getElementById(id);

async function render() {
  const st = await getSettings(); // also applies saved limits
  const s = await getState();
  const now = Date.now();
  const c = canStart(s, now);
  const next = st.searches.length ? st.searches[s.searchIndex % st.searches.length] : null;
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
  $('start').disabled = !c.ok || !configured || !st.searches.length;
  $('stop').disabled = !s.session && !s.autoPending;
  $('stop').textContent = s.session ? 'Stop' : 'Cancel auto-start';
  $('hint').textContent = !configured ? 'First open the dashboard and connect your sheet.'
    : !st.searches.length ? 'Add LinkedIn searches in the dashboard.' : '';
}

$('dashboard').onclick = () => { chrome.runtime.openOptionsPage(); window.close(); };

$('start').onclick = async () => {
  const st = await getSettings();
  const s = await getState();
  const now = Date.now();
  const c = canStart(s, now);
  if (!c.ok || !st.searches.length) { render(); return; }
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

render();
setInterval(render, 5000);
