// Connection: link to your sheet, OpenRouter key, schedule, token, backup, versions.

window.Sections.connection = {
  title: 'Connection',
  async render(root, ctx) {
    const info = ctx.info;
    const ext = ctx.ext;
    root.appendChild(el('h1', null, 'Connection'));

    // ── your sheet ──
    const code = el('textarea', { placeholder: 'PRS1.…', rows: 3 });
    const url = el('input', { value: ext.webAppUrl || '', placeholder: 'https://script.google.com/macros/s/…/exec' });
    const token = el('input', { type: 'password', value: ext.token || '', placeholder: 'token' });
    const sheetMsg = el('div', { class: 'muted' });
    const saveConnection = async (webAppUrl, tok) => {
      const { settings } = await chrome.storage.local.get('settings');
      await chrome.storage.local.set({ settings: Object.assign({}, settings, { webAppUrl, token: tok }) });
      const i = await ctx.refreshInfo();
      const c = checkCompat(i);
      sheetMsg.textContent = c.ok ? '✔ Connected to your sheet.' : '✖ ' + c.message;
      if (c.ok) ctx.toast('Connected to your sheet.');
    };
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Your sheet'),
      el('div', { class: 'muted' }, info && info.ok ? '✔ Connected.' : ext.webAppUrl ? '✖ Not answering. Check below.' : 'Not connected yet. In your sheet: Job Parser → Connect extension, then paste the code here.'),
      el('label', null, 'Connect code'),
      code,
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: async () => {
          try {
            const c = parseConnectCode(code.value);
            await saveConnection(c.webAppUrl, c.token);
            code.value = '';
          } catch (e) { sheetMsg.textContent = '✖ ' + e.message; }
        } }, 'Connect'),
        el('button', { onclick: async () => { sheetMsg.textContent = 'Testing…'; const i = await ctx.refreshInfo(); const c = checkCompat(i); sheetMsg.textContent = c.ok ? '✔ Connected to your sheet.' : '✖ ' + c.message; } }, 'Test connection')),
      el('details', null,
        el('summary', { class: 'muted' }, 'Enter URL and token manually'),
        el('label', null, 'Web app URL (ends with /exec)'), url,
        el('label', null, 'Extension token'), token,
        el('div', { class: 'row' }, el('button', { onclick: async () => {
          const u = url.value.trim();
          if (!WEB_APP_URL_RE.test(u)) { sheetMsg.textContent = '✖ The URL should look like https://script.google.com/macros/s/…/exec'; return; }
          await saveConnection(u, token.value.trim());
        } }, 'Save'))),
      sheetMsg));

    if (!(info && info.ok)) { root.appendChild(versionsCard(ctx)); return; }

    // ── OpenRouter key ──
    const key = el('input', { type: 'password', placeholder: 'sk-or-…', autocomplete: 'off' });
    const keyMsg = el('div', { class: 'muted' }, 'Key: ' + (info.keySet ? 'set' : 'not set') + '. It is stored in your sheet\'s private settings and never shown again.');
    const results = el('div');
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'OpenRouter key'),
      keyMsg,
      el('label', null, 'New key (create one at openrouter.ai → Keys, with a credit limit)'),
      key,
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: async () => {
          const r = await ctx.api('setKey', { key: key.value });
          key.value = '';
          if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
          ctx.toast('Key saved.');
          await ctx.refreshInfo();
          keyMsg.textContent = 'Key: set. It is stored in your sheet\'s private settings and never shown again.';
        } }, 'Save key'),
        el('button', { onclick: async () => {
          results.replaceChildren(el('div', { class: 'muted', text: 'Testing both models…' }));
          const r = await ctx.api('testModels');
          if (!r.ok) { results.replaceChildren(el('div', { class: 'field-error', text: r.error })); return; }
          results.replaceChildren(...r.results.map(x => el('div', null, `${x.ok ? '✔' : '✖'} ${x.name} (${x.model}): ${x.message}`)));
          if (r.results.every(x => x.ok)) await ctx.setChecklistFlag('modelsTested');
          else results.appendChild(el('div', { class: 'muted', text: 'Pick another model ID from openrouter.ai/models in Preferences → Advanced.' }));
        } }, 'Test models')),
      results));

    // ── Adzuna key (optional job source) ──
    const azId = el('input', { placeholder: 'Application ID', autocomplete: 'off' });
    const azKey = el('input', { type: 'password', placeholder: 'Application key', autocomplete: 'off' });
    const azMsg = el('div', { class: 'muted' }, 'Adzuna: ' + (info.adzunaSet ? 'key set.' : 'no key.') +
      ' Optional, only if you have Adzuna API access (developer.adzuna.com). Adzuna gathers jobs from local job sites in your relocation countries (e.g. Spain).');
    const saveAdzuna = async (adzunaAppId, adzunaAppKey) => {
      const r = await ctx.api('setSourceKeys', { adzunaAppId, adzunaAppKey });
      azId.value = ''; azKey.value = '';
      if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
      ctx.toast(r.adzunaSet ? 'Adzuna key saved.' : 'Adzuna key removed.');
      azMsg.textContent = 'Adzuna: ' + (r.adzunaSet ? 'key set.' : 'no key.') + ' It is stored in your sheet\'s private settings and never shown again.';
      await ctx.refreshInfo();
    };
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Adzuna key (optional)'),
      azMsg,
      el('div', { class: 'grid2' }, el('div', null, el('label', null, 'Application ID'), azId), el('div', null, el('label', null, 'Application key'), azKey)),
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: () => saveAdzuna(azId.value, azKey.value) }, 'Save Adzuna key'),
        el('button', { onclick: () => { if (confirm('Remove the Adzuna key?')) saveAdzuna('', ''); } }, 'Remove'))));

    // ── InfoJobs app (optional job source, Spain) ──
    const ijId = el('input', { placeholder: 'Client ID', autocomplete: 'off' });
    const ijSecret = el('input', { type: 'password', placeholder: 'Client Secret', autocomplete: 'off' });
    const ijMsg = el('div', { class: 'muted' }, 'InfoJobs: ' + (info.infojobsSet ? 'app set.' : 'no app.') +
      ' Optional. InfoJobs is Spain\'s largest job site; used when Spain is where you live or want to move. ' +
      'Only if you already have an app at developer.infojobs.net (new registrations may be closed): paste its Client ID and Client Secret.');
    const saveInfoJobs = async (infojobsClientId, infojobsClientSecret) => {
      const r = await ctx.api('setSourceKeys', { infojobsClientId, infojobsClientSecret });
      ijId.value = ''; ijSecret.value = '';
      if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
      ctx.toast(r.infojobsSet ? 'InfoJobs app saved.' : 'InfoJobs app removed.');
      ijMsg.textContent = 'InfoJobs: ' + (r.infojobsSet ? 'app set.' : 'no app.') + ' It is stored in your sheet\'s private settings and never shown again.';
      await ctx.refreshInfo();
    };
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'InfoJobs app (optional)'),
      ijMsg,
      el('div', { class: 'grid2' }, el('div', null, el('label', null, 'Client ID'), ijId), el('div', null, el('label', null, 'Client Secret'), ijSecret)),
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: () => saveInfoJobs(ijId.value, ijSecret.value) }, 'Save InfoJobs app'),
        el('button', { onclick: () => { if (confirm('Remove the InfoJobs app?')) saveInfoJobs('', ''); } }, 'Remove'))));

    // ── schedule ──
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Schedule'),
      el('div', { class: 'muted' }, info.schedule
        ? 'On: new jobs are checked by the AI every 15 minutes, job boards are fetched every 6 hours — even with this page closed.'
        : 'Off: nothing runs by itself.'),
      el('div', { class: 'row' }, el('button', { class: info.schedule ? 'danger' : 'primary', onclick: async () => {
        const r = await ctx.api('schedule', { set: !info.schedule });
        if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
        ctx.toast(r.on ? 'Schedule turned on.' : 'Schedule turned off.');
        await ctx.refreshInfo();
        ctx.show('connection');
      } }, info.schedule ? 'Turn off' : 'Turn on'))));

    // ── token ──
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Extension token'),
      el('div', { class: 'muted' }, 'If you think the token or connect code leaked, make a new one. The old one stops working at once.'),
      el('div', { class: 'row' }, el('button', { class: 'danger', onclick: async () => {
        if (!confirm('Make a new token? The old token stops working.')) return;
        const r = await ctx.api('rotateToken');
        if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
        const { settings } = await chrome.storage.local.get('settings');
        await chrome.storage.local.set({ settings: Object.assign({}, settings, { token: r.token }) });
        ctx.toast('New token saved.');
      } }, 'Make a new token'))));

    // ── backup ──
    const file = el('input', { type: 'file', accept: '.json,application/json' });
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Backup of extension data'),
      el('div', { class: 'muted' }, 'Your connection, LinkedIn searches, limits and session counters. Your jobs and preferences live in your sheet.'),
      el('div', { class: 'row' },
        el('button', { onclick: async () => {
          if (!confirm('This file contains your extension token. Keep it private.')) return;
          const all = await chrome.storage.local.get(null);
          const blob = new Blob([JSON.stringify(all, null, 2)], { type: 'application/json' });
          const a = el('a', { href: URL.createObjectURL(blob), download: `parserius-backup-${new Date().toISOString().slice(0, 10)}.json` });
          a.click();
          setTimeout(() => URL.revokeObjectURL(a.href), 5000);
        } }, 'Export'),
        file,
        el('button', { onclick: async () => {
          const f = file.files && file.files[0];
          if (!f) { ctx.toast('Choose a backup file first.', 'bad'); return; }
          let data;
          try { data = JSON.parse(await f.text()); } catch (e) { ctx.toast('That file is not a Parserius backup.', 'bad'); return; }
          if (!data || typeof data !== 'object' || Array.isArray(data) || !data.settings) { ctx.toast('That file is not a Parserius backup.', 'bad'); return; }
          if (!confirm('Replace all extension data with this backup?')) return;
          await chrome.storage.local.clear();
          await chrome.storage.local.set(data);
          location.reload();
        } }, 'Import'))));

    root.appendChild(versionsCard(ctx));
  },
};

function versionsCard(ctx) {
  const info = ctx.info;
  const extVersion = chrome.runtime.getManifest().version;
  const latest = ctx.latest;
  const lines = [
    `Sheet code: ${info && typeof info.version === 'number' ? 'version ' + info.version : 'unknown'}`,
    `Extension: version ${extVersion}`,
    latest ? `Latest: sheet ${latest.sheet}, extension ${latest.extension}${latest.notes ? ' — ' + latest.notes : ''}` : 'Latest: (could not check)',
  ];
  const sheetOld = latest && info && typeof info.version === 'number' && latest.sheet > info.version;
  const extOld = latest && compareVersions(latest.extension, extVersion) > 0;
  return el('div', { class: 'card' },
    el('h2', null, 'Versions'),
    ...lines.map(l => el('div', { class: 'muted' }, l)),
    sheetOld ? el('p', null, '⬆ Sheet update available: in your sheet open Extensions → Apps Script → Libraries → Parserius, pick the newest version and Save.') : null,
    extOld ? el('p', null, '⬆ Extension update available: Chrome Web Store installs update by themselves; for a ZIP install, download the new ZIP, replace the folder, and click ↻ on chrome://extensions.') : null);
}
