// Log & cost: what the sheet did, and what the AI cost per day.

window.Sections.log = {
  title: 'Log & cost',
  async render(root, ctx) {
    const [cost, log] = await Promise.all([ctx.api('getCost', { days: 30 }), ctx.api('getLog', { limit: 200 })]);
    root.appendChild(el('h1', null, 'Log & cost', el('span', { class: 'spacer' }), el('button', { onclick: () => ctx.show('log') }, 'Refresh')));

    if (!cost.ok) root.appendChild(el('div', { class: 'banner', text: cost.error }));
    else {
      const total = cost.days.reduce((a, d) => a + d.cost, 0);
      root.appendChild(el('div', { class: 'card' },
        el('h2', null, `AI cost today: ${fmtMoney(cost.today)} of ${fmtMoney(cost.budget)}`),
        el('div', { class: 'muted' }, 'When today\'s cost reaches the budget, the AI stops until tomorrow. Change the budget in Preferences → Advanced (daily_ai_budget_usd).'),
        el('div', { style: 'height:8px' }),
        cost.days.length
          ? el('table', null,
            el('thead', null, el('tr', null, el('th', null, 'Day'), el('th', null, 'AI calls'), el('th', null, 'Cost'))),
            el('tbody', null, cost.days.map(d => el('tr', null, el('td', null, d.date), el('td', null, String(d.calls)), el('td', null, '$' + d.cost.toFixed(4)))),
              el('tr', null, el('td', null, el('strong', null, 'Total')), el('td', null, ''), el('td', null, el('strong', null, '$' + total.toFixed(4))))))
          : el('div', { class: 'muted' }, 'No AI calls yet.')));
    }

    if (!log.ok) { root.appendChild(el('div', { class: 'banner', text: log.error })); return; }
    root.appendChild(el('div', { class: 'card' },
      el('h2', null, 'Log (newest first)'),
      log.lines.length
        ? el('table', null,
          el('thead', null, el('tr', null, el('th', null, 'Time'), el('th', null, 'What'), el('th', null, 'Message'))),
          el('tbody', null, log.lines.map(l => el('tr', null,
            el('td', { style: 'white-space:nowrap' }, l.time ? new Date(l.time).toLocaleString() : ''),
            el('td', null, l.fn),
            el('td', null, l.message)))))
        : el('div', { class: 'muted' }, 'Nothing logged yet.')));
  },
};
