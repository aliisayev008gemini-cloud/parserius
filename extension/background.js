// Sends data to your Google Sheet web app (content scripts can't call it directly because of CORS).

chrome.runtime.onMessage.addListener((msg, sender, sendResponse) => {
  if (msg.type === 'sheet') {
    postToSheet(msg.body).then(sendResponse, err => sendResponse({ ok: false, error: String(err && err.message || err) }));
    return true; // async response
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
    return { ok: false, error: 'Web app URL or token missing. Open the extension popup → Settings.' };
  }
  const r = await fetch(settings.webAppUrl, {
    method: 'POST',
    headers: { 'Content-Type': 'text/plain;charset=utf-8' },
    body: JSON.stringify({ ...body, token: settings.token }),
    redirect: 'follow',
  });
  const text = await r.text();
  try {
    return JSON.parse(text);
  } catch (e) {
    return { ok: false, error: `Sheet answered with something that isn't JSON (HTTP ${r.status}). Check the web app URL and that "Who has access" is "Anyone".` };
  }
}
