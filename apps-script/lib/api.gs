// ───────────────────────────── web app (extension) ─────────────────────────────

/**
 * POST body (JSON, send as text/plain to avoid CORS preflight):
 *   { "token": "...", "action": "add", "jobs": [ {source, id, title, company, location, url, applyType, posted, description} ] }
 *   { "token": "...", "action": "check", "ids": ["li:123", ...] }  → { known: [...] }  (skip opening jobs already seen)
 */
function doPost(e, ctx) {
  ctx = resolveCtx_(ctx);
  try {
    const body = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    const token = ctx.props.getProperty('EXT_TOKEN');
    if (!token || body.token !== token) return json_({ ok: false, error: 'bad token' });

    if (body.action === 'check') {
      const sh = sheet_(ctx, TABS.JOBS);
      const last = sh.getLastRow();
      const rows = last < 2 ? [] : sh.getRange(2, 1, last - 1, C['Company']).getValues();
      const ids = new Set(rows.map(r => String(r[C['ID'] - 1])));
      const keys = new Set(rows.map(r => dupKey_(r[C['Company'] - 1], r[C['Title'] - 1])));
      return json_({
        ok: true,
        known: (body.ids || []).filter(id => ids.has(String(id))),
        knownKeys: (body.keys || []).filter(k => keys.has(String(k))),
      });
    }

    const jobs = (Array.isArray(body.jobs) ? body.jobs : []).map(normalizeExternal_);
    const res = addJobs_(ctx, jobs);
    const where = body.meta && body.meta.search ? ` (${body.meta.search} p${body.meta.page})` : '';
    log_(ctx, 'extension', `received ${jobs.length}${where}, added ${res.added} (pre-skipped ${res.skipped}), duplicates ${res.dupes}`);
    return json_({ ok: true, added: res.added, skipped: res.skipped, dupes: res.dupes });
  } catch (err) {
    log_(ctx, 'extension', 'error: ' + err);
    return json_({ ok: false, error: String(err) });
  }
}

function doGet(e, ctx) {
  return json_({ ok: true, service: 'job-parser' });
}
