// Deployment value model: baseline → levers → ramp → payback, then measured-vs-target validation
{
  const L = window.LAB;
  const $ = L.$;
  const IN = [
    ['rev', 'Annual revenue', 420, '$M'], ['inv', 'Average inventory', 68, '$M'], ['carry', 'Inventory carrying cost', 22, '% a year'],
    ['spend', 'Addressable procurement spend', 160, '$M'], ['exp', 'Expedite and premium freight', 4.2, '$M a year'], ['lost', 'Sales lost to stockouts', 2.5, '% of revenue'],
    ['gm', 'Gross margin', 38, '%'], ['fte', 'Planners and buyers', 18, 'FTE'], ['fteCost', 'Loaded cost per FTE', 135, '$k'],
    ['one', 'Deployment cost, one-time', 1.2, '$M'], ['run', 'Run cost per year', 0.6, '$M'], ['ramp', 'Months to full run-rate', 9, 'months'],
  ];
  const LEV = [
    ['invRed', 'Inventory reduction', 15, '%', 'Inventory tab'],
    ['expRed', 'Expedite spend reduction', 30, '%', 'Control tower tab'],
    ['spendSav', 'Savings on addressable spend', 1.5, '%', 'Procurement tab'],
    ['lostRec', 'Lost sales recovered', 20, '%', 'Forecasting + control tower'],
    ['prod', 'Planner and buyer time freed', 25, '%', 'All tools'],
  ];
  const KPIS = [
    ['Forecast error (WAPE)', 0.32, 0.24, 0.27, 'pct', 'down'], ['Average inventory', 68e6, 57.8e6, 63.1e6, 'money', 'down'],
    ['Expedite spend per month', 350e3, 245e3, 281e3, 'money', 'down'], ['OTIF to key accounts', 0.89, 0.94, 0.915, 'pct', 'up'],
    ['PO cycle time (days)', 9.5, 3, 4.6, 'num', 'down'],
  ];
  const v = {}; for (const [k, , d] of [...IN, ...LEV]) v[k] = d;
  const meas = KPIS.map(k => k[3]);

  const calc = () => {
    const M = 1e6, inv = v.inv * M;
    const carrySav = inv * v.invRed / 100 * v.carry / 100;
    const levers = [
      ['Inventory carrying cost', carrySav], ['Expedite freight', v.exp * M * v.expRed / 100], ['Procurement savings', v.spend * M * v.spendSav / 100],
      ['Margin on recovered sales', v.rev * M * v.lost / 100 * v.lostRec / 100 * v.gm / 100], ['Planner and buyer capacity', v.fte * v.fteCost * 1e3 * v.prod / 100],
    ];
    const annual = L.sum(levers.map(l => l[1])), cash = inv * v.invRed / 100, one = v.one * M, run = v.run * M;
    const ramp = m => Math.min(1, m / Math.max(1, v.ramp));
    let cum = -one, pay = null; const curve = [cum];
    for (let m = 1; m <= 24; m++) { cum += annual / 12 * ramp(m) - run / 12; curve.push(cum); if (pay == null && cum >= 0) pay = m; }
    let y1 = 0; for (let m = 1; m <= 12; m++) y1 += annual / 12 * ramp(m);
    return { levers, annual, cash, curve, pay, y1, net: annual - run, one };
  };

  let R = null, draw = null, inited = false;
  const render = () => {
    R = calc();
    $('#va-title').textContent = R.pay
      ? `${L.money(R.annual)} a year at full run-rate, paying back in month ${R.pay}, plus ${L.money(R.cash)} of one-time cash from lower inventory`
      : `${L.money(R.annual)} a year at full run-rate; the deployment does not pay back within 24 months at these inputs`;
    $('#va-kpis').innerHTML = [
      ['Run-rate value', L.money(R.annual) + '/yr', `net of run cost ${L.money(R.net)}`], ['Year-1 realized', L.money(R.y1), `ramp over ${v.ramp} months`],
      ['Payback', R.pay ? `Month ${R.pay}` : '> 24 months', `on ${L.money(R.one)} one-time`], ['Cash released', L.money(R.cash), 'one-time, working capital'],
    ].map(([l, x, d]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${L.esc(x)}</div><div class="d">${L.esc(d)}</div></div>`).join('');
    const mx = Math.max(...R.levers.map(l => l[1])) || 1;
    $('#va-bars').innerHTML = R.levers.map(([n, x]) => `<div class="bar"><span>${n}</span><i><b style="width:${(x / mx * 100).toFixed(1)}%"></b></i><em>${L.money(x)}</em></div>`).join('') +
      `<p class="note">Planner capacity is time freed for higher-value work, not always a cash saving. Count it only if the customer will redeploy or avoid hires.</p>`;
    $('#va-val').innerHTML = KPIS.map(([n, b, t, , f, dir], i) => {
      const m = meas[i], real = (b - m) / (b - t), fx = x => (f === 'pct' ? L.pct(x) : f === 'money' ? L.money(x) : L.fmt(x, 1));
      return `<tr><td>${n}</td><td class="n">${fx(b)}</td><td class="n">${fx(t)}</td><td class="n"><input class="cell wide" type="number" step="any" value="${f === 'pct' ? +(m * 100).toFixed(2) : m}" data-i="${i}" aria-label="Measured ${n}"></td><td class="n"><b class="${real >= 0.5 ? 'goodv' : 'badv'}">${L.pct(L.clamp(real, -1, 2), 0)}</b></td></tr>`;
    }).join('');
    if (draw) draw();
  };
  const chartCfg = () => R && ({
    x: Array.from({ length: 25 }, (_, m) => (m === 0 ? 'Go-live' : 'M' + m)), yFmt: x => L.money(x),
    series: [{ name: 'Cumulative net value', values: R.curve, color: 'var(--slate)', width: 2.5 }],
    points: R.pay ? [{ x: R.pay, y: R.curve[R.pay], label: `Payback, month ${R.pay}`, color: 'var(--red)' }] : [],
  });

  L.initValue = () => {
    if (inited) { render(); return; }
    inited = true;
    const field = ([k, n, , u, src]) => `<label class="fld"><span>${n}${src ? ` <em>from ${src}</em>` : ''}</span><span class="in"><input type="number" step="any" id="va-${k}" value="${v[k]}"><small>${u}</small></span></label>`;
    $('#va-in').innerHTML = IN.map(field).join('');
    $('#va-lev').innerHTML = LEV.map(field).join('');
    render();
    draw = L.lineChart($('#va-fig'), chartCfg);
    $('#va-form').addEventListener('input', e => { const k = e.target.id && e.target.id.slice(3); if (k in v && Number.isFinite(+e.target.value)) { v[k] = +e.target.value; render(); } });
    $('#va-val').addEventListener('change', e => { const i = e.target.closest('input[data-i]'); if (!i) return; const k = KPIS[+i.dataset.i]; meas[+i.dataset.i] = k[4] === 'pct' ? +i.value / 100 : +i.value; render(); });
    $('#va-pull').addEventListener('click', () => {
      L.ensureFC();
      if (L.shared.invReduction == null && L.initInventory) { L.initInventory(); }
      const r = L.shared.invReduction;
      if (r != null && r > 0) { v.invRed = +(r * 100).toFixed(1); $('#va-invRed').value = v.invRed; render(); $('#va-pullmsg').textContent = `Inventory reduction set to ${v.invRed}% from the Inventory tab.`; }
      else $('#va-pullmsg').textContent = 'The Inventory tab shows no reduction at its current targets.';
    });
  };
}
