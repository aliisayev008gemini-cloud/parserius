// Preferences: what you want, in plain words. The sheet turns this into its free rules and the AI's instructions.

window.Sections.preferences = {
  title: 'Preferences',
  async render(root, ctx) {
    const r = await ctx.api('getPreferences');
    root.appendChild(el('h1', null, 'Preferences'));
    if (!r.ok) { root.appendChild(el('div', { class: 'banner', text: r.error })); return; }

    const form = prefsToForm(r.prefs, r.catalog);
    const savedRelocation = form.relocation;
    const errors = {}; // field → element showing its error
    const err = key => (errors[key] = el('div', { class: 'field-error' }));
    const text = (key, labelText, placeholder) => {
      const input = el('input', { value: form[key], placeholder: placeholder || '', oninput: ev => { form[key] = ev.target.value; } });
      return [el('label', null, labelText), input];
    };
    const check = (key, labelText) => el('label', { class: 'check' },
      el('input', { type: 'checkbox', checked: form[key], onchange: ev => { form[key] = ev.target.checked; } }), labelText);

    // About you
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'About you'),
      el('div', { class: 'grid2' },
        el('div', null, ...text('country', 'I live in (country)', 'e.g. Georgia'), err('candidate_country')),
        el('div', null, ...text('timezone', 'My timezone', 'e.g. UTC+4'), err('candidate_timezone')),
        el('div', null, ...text('years', 'Years of experience', 'e.g. 4'), err('candidate_years')),
        el('div', null, ...text('languages', 'Languages I work in', 'e.g. English, Georgian'), err('work_languages'))),
      ...text('summary', 'One line about me (for the AI)', 'e.g. Backend engineer, Python and Go'), err('candidate_summary')));

    // Company boards: a text field plus one-click suggestions for the relocation countries
    function companyFields() {
      const [label, input] = text('companyBoards', 'Company career boards (comma-separated)', 'e.g. greenhouse:acme, https://jobs.lever.co/example');
      const sugg = r.companySuggestions || [];
      if (!sugg.length) return [label, input, el('div', { class: 'muted' }, 'Tip: fill in a country you want to move to and save; suggested employers there appear here.')];
      const has = b => splitList(form.companyBoards).some(x => x.toLowerCase() === b.toLowerCase());
      const boxes = sugg.map(x => el('label', { class: 'check' },
        el('input', { type: 'checkbox', checked: has(x.board), onchange: ev => {
          const list = splitList(form.companyBoards).filter(b => b.toLowerCase() !== x.board.toLowerCase());
          if (ev.target.checked) list.push(x.board);
          form.companyBoards = list.join(', ');
          input.value = form.companyBoards;
        } }), x.name));
      const country = sugg[0].country;
      return [label, input,
        el('div', { class: 'muted', style: 'margin-top:8px' }, `Employers with open jobs in ${country} (checked 2026-11-30). Tick to watch their boards:`),
        el('div', { class: 'roles' }, boxes)];
    }

    // Roles
    const roleBoxes = [];
    let lastGroup = '';
    r.catalog.forEach(f => {
      if (f.group !== lastGroup) { roleBoxes.push(el('div', { class: 'group', text: f.group })); lastGroup = f.group; }
      roleBoxes.push(el('label', { class: 'check' },
        el('input', { type: 'checkbox', checked: form.roles[f.id], onchange: ev => { form.roles[f.id] = ev.target.checked; } }), f.label));
    });
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Roles'),
      el('div', { class: 'roles' }, roleBoxes),
      ...text('freeRoles', 'Other job titles (comma-separated)', 'e.g. Odoo developer, Solutions engineer'),
      err('target_roles')));

    // Levels
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Levels I apply for'),
      el('div', { class: 'row' }, LEVELS.map(l => el('label', { class: 'check' },
        el('input', { type: 'checkbox', checked: form.levels[l], onchange: ev => { form.levels[l] = ev.target.checked; } }),
        l === 'unclear' ? 'unclear (the posting doesn\'t say)' : l))),
      err('allowed_levels')));

    // Where you can work
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Where you can work'),
      el('div', { class: 'muted' }, 'Remote jobs: the AI only says yes when the posting proves someone where you live can apply.'),
      ...text('regions', 'Regions whose remote jobs include you', 'e.g. EMEA, Europe, worldwide'), err('regions_include_me'),
      ...text('excludes', 'Locations that never include you', 'e.g. USA, Canada, India'), err('places_exclude_me'),
      ...text('priority', 'Always check jobs located in', 'e.g. cities you like'), err('priority_locations')));

    // Relocation
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Moving abroad for a job'),
      el('div', { class: 'muted' }, 'On-site, hybrid and remote jobs in these countries go to the AI, which checks whether the employer sponsors a visa or helps you relocate. Matches show "relocate" and what the posting says about visas.'),
      ...text('relocation', 'Countries I want to move to', 'e.g. Spain'), err('relocation_countries'),
      el('div', { class: 'row' },
        check('needsVisa', 'I need the employer to sponsor my work permit there'),
        check('visaUnmentionedOk', 'Keep jobs that say nothing about visas')),
      err('needs_visa_sponsorship'), err('visa_not_mentioned_ok'),
      ...text('minSalary', 'Lowest yearly gross salary I accept, in EUR (empty = any)', 'e.g. 40000'),
      el('div', { class: 'muted' }, 'Only jobs that state a lower salary in EUR are dropped; most postings state none. Skilled-worker visas often require a minimum salary: check the current figure for your route.'),
      err('min_salary')));

    // Avoid + search words
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Avoid'),
      ...text('industries', 'Industries to avoid', 'e.g. gambling, defense'), err('excluded_industries'),
      el('h2', { style: 'margin-top:14px' }, 'Search words'),
      ...text('keywords', 'Extra words to search the job boards for', 'e.g. django, terraform'), err('board_keywords'),
      el('h2', { style: 'margin-top:14px' }, 'Companies to watch'),
      el('div', { class: 'muted' }, 'Career boards on Greenhouse, Lever or Ashby. Paste the board URL (e.g. https://jobs.ashbyhq.com/acme) or write greenhouse:acme, lever:acme, ashby:acme. Only titles matching your roles are kept.'),
      ...companyFields(), err('company_boards')));

    // Advanced
    const settings = Object.assign({}, r.settings);
    const overrides = Object.assign({}, r.overrides);
    const generatedEls = {};
    const adv = el('details', { class: 'card' }, el('summary', null, el('strong', null, 'Advanced')));
    Object.keys(settings).forEach(k => adv.appendChild(el('div', null,
      el('label', null, k + (r.help[k] ? ' — ' + r.help[k] : '')),
      el('input', { value: settings[k] == null ? '' : settings[k], oninput: ev => { settings[k] = ev.target.value; } }),
      err(k))));
    adv.appendChild(el('h2', { style: 'margin-top:16px' }, 'Rule overrides'));
    adv.appendChild(el('div', { class: 'muted' }, 'Leave empty to use the rule generated from your preferences (shown under each box). Regular expressions.'));
    Object.keys(overrides).forEach(k => {
      generatedEls[k] = el('div', { class: 'generated', text: 'generated: ' + r.generated[k] });
      adv.appendChild(el('div', null,
        el('label', null, k),
        el('input', { value: overrides[k], oninput: ev => { overrides[k] = ev.target.value; } }),
        generatedEls[k], err(k)));
    });
    root.appendChild(adv);

    // Save
    const saveBtn = el('button', { class: 'primary', onclick: async () => {
      Object.values(errors).forEach(e => { e.textContent = ''; });
      saveBtn.disabled = true;
      const res = await ctx.api('savePreferences', { prefs: formToPrefs(form, r.catalog), settings, overrides });
      saveBtn.disabled = false;
      if (!res.ok) {
        if (res.field && errors[res.field]) {
          errors[res.field].textContent = res.error;
          errors[res.field].scrollIntoView({ behavior: 'smooth', block: 'center' });
        }
        ctx.toast(res.error, 'bad');
        return;
      }
      Object.keys(generatedEls).forEach(k => { generatedEls[k].textContent = 'generated: ' + res.generated[k]; });
      if (form.relocation.trim() !== savedRelocation.trim()) { ctx.show('preferences'); } // show the suggested employers for the new country
      ctx.toast('Saved. Rules updated. Jobs skipped earlier come back on the next fetch if they pass now.\nTip: Jobs → Re-apply rules applies stricter rules to jobs already in your sheet.');
      ctx.refreshInfo();
    } }, 'Save preferences');
    root.appendChild(el('div', { class: 'row' }, saveBtn));
  },
};
