// CV & me: the CV text the AI uses for cover letters (stored in your sheet).

const CV_LIMIT = 50000;

window.Sections.cv = {
  title: 'CV & me',
  async render(root, ctx) {
    root.appendChild(el('h1', null, 'CV & me'));
    const r = await ctx.api('getProfile');
    if (!r.ok) { root.appendChild(el('div', { class: 'banner', text: r.error })); return; }
    const counter = el('span', { class: 'muted' });
    const area = el('textarea', { value: r.cv, oninput: () => update() });
    area.style.minHeight = '420px';
    area.style.fontFamily = 'system-ui, sans-serif';
    const update = () => {
      counter.textContent = `${area.value.length.toLocaleString()} / ${CV_LIMIT.toLocaleString()} characters`;
      counter.style.color = area.value.length > CV_LIMIT ? 'var(--red)' : '';
    };
    update();
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Your CV as plain text'),
      el('div', { class: 'muted' }, 'The AI writes cover letters ONLY from what is here: jobs, what you built, results, skills, education, languages. Leave out your phone number and address.'),
      el('div', { style: 'height:8px' }),
      area,
      el('div', { class: 'row' },
        el('button', { class: 'primary', onclick: async () => {
          const s = await ctx.api('saveProfile', { cv: area.value });
          if (!s.ok) { ctx.toast(s.error, 'bad'); return; }
          ctx.toast('CV saved.');
          await ctx.setChecklistFlag('cvSaved');
        } }, 'Save CV'),
        counter)));
    root.appendChild(el('div', { class: 'card muted' }, 'PDF import, contact details and application answers come in a later version.'));
  },
};
