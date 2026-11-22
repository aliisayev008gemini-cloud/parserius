// Jobs: every job in your sheet, with filters. Click a row for the details.

const JOBS_PAGE = 50;
const AI_STATUSES = ['', 'NEW', 'MATCH', 'CHECKED', 'SKIPPED', 'ERROR'];
const MY_STATUS_FILTERS = ['', 'open', 'applied', 'skip', 'interview', 'rejected', 'offer'];
const SOURCES = ['', 'Remotive', 'RemoteOK', 'WeWorkRemotely', 'Himalayas', 'LinkedIn'];

window.Sections.jobs = {
  title: 'Jobs',
  async render(root, ctx) {
    const state = { status: '', myStatus: '', source: '', q: '', offset: 0 };
    const select = (options, label, key) => el('select', {
      onchange: ev => { state[key] = ev.target.value; state.offset = 0; load(); },
    }, options.map(o => el('option', { value: o }, o || label)));
    const search = el('input', { placeholder: 'Search title, company, location', onkeydown: ev => { if (ev.key === 'Enter') { state.q = search.value; state.offset = 0; load(); } } });
    search.style.width = '260px';
    const table = el('div');
    const pager = el('div', { class: 'row' });
    const detail = el('div');

    const action = (name, label, word) => el('button', { onclick: async () => {
      const r = await ctx.api(name);
      if (!r.ok) { ctx.toast(r.error, 'bad'); return; }
      ctx.toast(`${r.count != null ? r.count : r.changed} ${word}`);
      ctx.refreshInfo();
      load();
    } }, label);

    root.append(
      el('h1', null, 'Jobs', el('span', { class: 'spacer' }),
        action('retryErrors', 'Retry errors', 'jobs set back to NEW.'),
        action('reapplyRules', 'Re-apply rules', 'jobs no longer pass your rules and were skipped.')),
      el('div', { class: 'row' },
        select(AI_STATUSES, 'Any AI status', 'status'),
        select(MY_STATUS_FILTERS, 'Any of my statuses', 'myStatus'),
        select(SOURCES, 'Any source', 'source'),
        search,
        el('button', { onclick: () => { state.q = search.value; state.offset = 0; load(); } }, 'Search')),
      el('div', { style: 'height:10px' }),
      table, pager, detail);

    async function load() {
      table.replaceChildren(el('div', { class: 'muted', text: 'Loading…' }));
      detail.replaceChildren();
      const r = await ctx.api('listJobs', Object.assign({}, state, { limit: JOBS_PAGE }));
      if (!r.ok) { table.replaceChildren(el('div', { class: 'banner', text: r.error })); pager.replaceChildren(); return; }
      if (!r.jobs.length) { table.replaceChildren(el('div', { class: 'card muted', text: 'No jobs match these filters.' })); pager.replaceChildren(); return; }
      table.replaceChildren(el('table', null,
        el('thead', null, el('tr', null, ['Added', 'Title', 'Company', 'Location', 'Source', 'AI status', 'Mine'].map(h => el('th', null, h)))),
        el('tbody', null, r.jobs.map(j => el('tr', { class: 'clickable', onclick: () => showDetail(j) },
          el('td', null, fmtAgo(j.added)), el('td', null, j.title), el('td', null, j.company), el('td', null, j.location),
          el('td', null, j.source), el('td', null, el('span', { class: 'badge ' + j.status, text: j.status })), el('td', null, j.myStatus))))));
      const from = state.offset + 1, to = state.offset + r.jobs.length;
      pager.replaceChildren(
        el('button', { disabled: state.offset === 0, onclick: () => { state.offset = Math.max(0, state.offset - JOBS_PAGE); load(); } }, '‹ Prev'),
        el('span', { class: 'muted' }, `${from}–${to} of ${r.total}`),
        el('button', { disabled: to >= r.total, onclick: () => { state.offset += JOBS_PAGE; load(); } }, 'Next ›'));
    }

    async function showDetail(j) {
      detail.replaceChildren(el('div', { class: 'muted', text: 'Loading…' }));
      const r = await ctx.api('getJob', { id: j.id });
      if (!r.ok) { detail.replaceChildren(el('div', { class: 'banner', text: r.error })); return; }
      const job = r.job;
      const link = safeUrl(job.url);
      const line = (k, v) => (v ? el('div', null, el('strong', null, k + ': '), v) : null);
      detail.replaceChildren(el('div', { class: 'card' },
        el('h2', null, job.title, ' · ', job.company),
        el('div', { class: 'muted' }, [job.location, job.source, job.posted && 'posted ' + job.posted].filter(Boolean).join(' · ')),
        line('AI status', job.status), line('Reason', job.reason), line('Evidence', job.evidence), line('Blockers', job.blockers),
        line('Level', job.seniority), line('Notes', job.notes),
        link ? el('div', { class: 'row' }, el('a', { href: link, target: '_blank', rel: 'noopener noreferrer' }, el('button', null, 'Open job'))) : null,
        job.letter ? el('div', null, el('h2', { style: 'margin-top:12px' }, 'Cover letter'), el('div', { class: 'detail', text: job.letter })) : null,
        job.description ? el('div', null, el('h2', { style: 'margin-top:12px' }, 'Description'), el('div', { class: 'detail', text: job.description })) : null));
      detail.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }

    load();
  },
};
