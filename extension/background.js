// Talks to your Google Sheet web app (content scripts can't call it directly because of CORS)
// and reads the public version.json to tell you when an update exists. Nothing else leaves the browser.

importScripts('common.js'); // VERSION_URL and shared helpers

let SHEET_TIMEOUT_MS = 60000;

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'sheet') {
    postToSheet(msg.body).then(sendResponse, err => sendResponse({ ok: false, error: String(err && err.message || err) }));
    return true; // async response
  }
  if (msg.type === 'version') {
    fetchVersion().then(sendResponse, err => sendResponse({ error: String(err && err.message || err) }));
    return true;
  }
  if (msg.type === 'badge') {
    chrome.action.setBadgeText({ text: msg.text || '' });
    if (msg.color) chrome.action.setBadgeBackgroundColor({ color: msg.color });
  }
  return false;
});

async function postToSheet(body) {
  const { settings } = await chrome.storage.local.get('settings');
  if (!settings || !settings.webAppUrl || !settings.token) {
    return { ok: false, error: 'Not connected to your sheet yet. Open the dashboard → Connection.' };
  }
  const ctrl = new AbortController();
  const timer = setTimeout(() => ctrl.abort(), SHEET_TIMEOUT_MS);
  let r;
  try {
    r = await fetch(settings.webAppUrl, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain;charset=utf-8' },
      body: JSON.stringify({ ...body, token: settings.token }),
      redirect: 'follow',
      // No Google cookies: with several signed-in accounts Apps Script answers 404. "Anyone" needs none.
      credentials: 'omit',
      signal: ctrl.signal,
    });
  } catch (e) {
    if (e && e.name === 'AbortError') return { ok: false, error: 'The sheet did not answer within 60 s.' };
    throw e;
  } finally {
    clearTimeout(timer);
  }
  const text = await r.text();
  if (r.status === 404) {
    return { ok: false, error: 'Your sheet web app was not found (HTTP 404). In Apps Script open Deploy → Manage deployments, check it is a Web app with "Who has access: Anyone", and connect again with a fresh code.' };
  }
  try {
    return JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `Sheet answered with something that isn't JSON (HTTP ${r.status}). Check the web app URL and that "Who has access" is "Anyone".` };
  }
}

/** Latest released versions (a plain GET of a public file; sends no data). */
async function fetchVersion() {
  const r = await fetch(VERSION_URL, { cache: 'no-store' });
  if (r.status !== 200) throw new Error('HTTP ' + r.status);
  return r.json();
}
