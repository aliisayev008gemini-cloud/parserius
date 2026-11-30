// Matches: jobs the AI says you can apply to, with cover letters. Mark them applied / skip as you go.

window.Sections.matches = {
  title: 'Matches',
  async render(root, ctx) {
    const r = await ctx.api('listJobs', { status: 'MATCH', myStatus: 'open', limit: 200, sort: 'score' });
    const count = el('span', null, r.ok ? `(${r.total} open)` : '');
    root.appendChild(el('h1', null, 'Matches', count, el('span', { class: 'spacer' }), ...runButtons(ctx)));
    if (!r.ok) { root.appendChild(el('div', { class: 'banner', text: r.error })); return; }
    const apps = await ctx.api('applications');
    if (apps.ok) root.appendChild(applicationsCard(apps, ctx));
    if (!r.jobs.length) {
      root.appendChild(el('div', { class: 'card muted' }, 'No open matches yet. New jobs are checked every 15 minutes.'));
      return;
    }
    let open = r.total;
    r.jobs.forEach(job => root.appendChild(matchCard(job, ctx, () => { open--; count.textContent = `(${open} open)`; })));
  },
};

/** Your pipeline (applied / interview / offer / rejected) and the applications to follow up on. */
function applicationsCard(apps, ctx) {
  const c = apps.counts;
  const card = el('div', { class: 'card' },
    el('h2', null, 'Your applications'),
    el('div', { class: 'muted' }, `Applied ${c.applied} · interview ${c.interview} · offer ${c.offer} · rejected ${c.rejected}`));
  if (!apps.followUps.length) return card;
  card.appendChild(el('div', { style: 'margin-top:8px' },
    el('strong', null, `Follow up (${apps.followUps.length})`),
    el('span', { class: 'muted' }, ` — applied ${apps.followUpDays}+ days ago with no news. A short, polite message to the recruiter or hiring manager often gets a reply.`)));
  apps.followUps.forEach(job => {
    const link = safeUrl(job.url);
    const days = Math.floor((Date.now() - Date.parse(job.statusDate)) / 86400000);
    const row = el('div', { class: 'row' },
      el('span', null, `${job.title} · ${job.company} — ${days} days`),
      link ? el('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, el('button', null, 'Open job')) : null,
      el('button', { onclick: async () => {
        const r = await ctx.api('updateJob', { id: job.id, followedUp: true });
        if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
        row.remove();
        ctx.toast('Noted. It comes back here if there is still no news.');
      } }, 'Followed up'),
      el('button', { onclick: async () => {
        const r = await ctx.api('updateJob', { id: job.id, myStatus: 'interview' });
        if (r.ok) { row.remove(); ctx.toast('Marked as interview. Good luck!'); }
      } }, 'Interview'),
      el('button', { onclick: async () => {
        const r = await ctx.api('updateJob', { id: job.id, myStatus: 'rejected' });
        if (r.ok) { row.remove(); ctx.toast('Marked as rejected.'); }
      } }, 'Rejected'));
    card.appendChild(row);
  });
  return card;
}

/** "Fetch job boards now" and "Run AI now" (they start within about a minute). */
function runButtons(ctx) {
  const run = what => async () => {
    const r = await ctx.api('runNow', { what });
    if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
    ctx.toast(r.scheduled ? 'Starts within about a minute.' : 'Already queued — starts within about a minute.');
  };
  return [el('button', { onclick: run('fetch') }, 'Fetch job boards now'), el('button', { onclick: run('ai') }, 'Run AI now')];
}

function matchCard(job, ctx, onGone) {
  const card = el('div', { class: 'job' });
  const link = safeUrl(job.url);
  const letterBox = el('div', { class: 'hidden' });
  const notesBox = el('div', { class: 'hidden' });
  const status = el('span', { class: 'badge' + (job.myStatus ? '' : ' hidden'), text: job.myStatus });

  const setStatus = value => async () => {
    const r = await ctx.api('updateJob', { id: job.id, myStatus: value });
    if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
    if (value === 'interview') {
      status.textContent = 'interview';
      status.classList.remove('hidden');
      ctx.toast('Marked as interview. Good luck!');
    } else {
      card.remove();
      onGone();
      ctx.toast(value === 'applied' ? 'Marked as applied.' : 'Skipped.');
      ctx.refreshInfo();
    }
  };

  const toggleLetter = async () => {
    if (!letterBox.classList.contains('hidden')) { letterBox.classList.add('hidden'); return; }
    letterBox.replaceChildren(el('div', { class: 'muted', text: 'Loading…' }));
    letterBox.classList.remove('hidden');
    const r = await ctx.api('getJob', { id: job.id });
    if (!r.ok) { letterBox.replaceChildren(el('div', { class: 'field-error', text: r.error })); return; }
    const area = el('textarea', { value: r.job.letter });
    letterBox.replaceChildren(area, el('div', { class: 'row' },
      el('button', { class: 'primary', onclick: async () => {
        const s = await ctx.api('updateJob', { id: job.id, letter: area.value });
        ctx.toast(s.ok ? 'Letter saved.' : s.error, s.ok ? '' : 'bad');
      } }, 'Save'),
      el('button', { onclick: async () => { await navigator.clipboard.writeText(area.value); ctx.toast('Copied.'); } }, 'Copy'),
      el('button', { onclick: async ev => {
        ev.target.disabled = true;
        ev.target.textContent = 'Writing…';
        const s = await ctx.api('regenerateLetter', { id: job.id });
        ev.target.disabled = false;
        ev.target.textContent = 'Regenerate';
        if (!s.ok) { ctx.toast(s.error, 'bad'); return; }
        area.value = s.letter;
        ctx.toast('New letter written.');
        ctx.refreshInfo();
      } }, 'Regenerate')));
  };

  const notes = el('input', { value: job.notes, placeholder: 'Notes (only you see them)' });
  notesBox.append(notes, el('div', { class: 'row' }, el('button', { onclick: async () => {
    const r = await ctx.api('updateJob', { id: job.id, notes: notes.value });
    ctx.toast(r.ok ? 'Notes saved.' : r.error, r.ok ? '' : 'bad');
  } }, 'Save notes')));

  card.append(
    el('div', { class: 'title' },
      job.score !== '' && job.score != null ? el('span', { class: 'badge', title: 'How well your CV fits (0–100)' }, 'Fit ' + job.score) : null,
      ' ', job.title, ' · ', job.company, ' ', status),
    el('div', { class: 'meta' }, [job.location, job.employer ? 'employer in ' + job.employer : '', job.salary, fmtAgo(job.added), job.source]
      .filter(Boolean).join(' · ')),
    job.fitNotes ? el('details', null, el('summary', { class: 'muted' }, 'Fit: strengths, gaps, CV tips'),
      el('pre', { class: 'detail' }, job.fitNotes)) : null,
    job.eligible === 'relocate'
      ? el('div', { class: 'quote' }, '✈ Relocation: ', job.evidence || '')
      : job.evidence ? el('div', { class: 'quote' }, '“', job.evidence, '”') : null,
    el('div', { class: 'row' },
      link ? el('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, el('button', null, 'Open job')) : null,
      el('button', { onclick: toggleLetter }, job.hasLetter ? 'Letter' : 'Letter (empty)'),
      el('button', { class: 'primary', onclick: setStatus('applied') }, 'Applied'),
      el('button', { onclick: setStatus('skip') }, 'Skip'),
      el('button', { onclick: setStatus('interview') }, 'Interview'),
      el('button', { onclick: () => notesBox.classList.toggle('hidden') }, 'Notes')),
    letterBox,
    notesBox);
  return card;
}
