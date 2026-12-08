// Demand forecasting studio: model tournament + backtest + Claude planning copilot
{
  const L = window.LAB;
  const M = 12, HOLD = 6, H = 18;

  // ---- models: each returns one-step fitted values and an h-step forecast ----
  const snaive = (y, h) => ({ fit: y.map((_, t) => (t >= M ? y[t - M] : null)), fc: Array.from({ length: h }, (_, k) => y[y.length - M + (k % M)]) });
  const ma3 = (y, h) => ({ fit: y.map((_, t) => (t >= 3 ? (y[t - 1] + y[t - 2] + y[t - 3]) / 3 : null)), fc: Array(h).fill(L.mean(y.slice(-3))) });
  const ses = (y, h, [a]) => {
    let l = y[0]; const fit = [null];
    for (let t = 1; t < y.length; t++) { fit.push(l); l = a * y[t] + (1 - a) * l; }
    return { fit, fc: Array(h).fill(l) };
  };
  const holt = (y, h, [a, be]) => {
    const phi = 0.9; let l = y[0], b = 0; const fit = [null];
    for (let t = 1; t < y.length; t++) {
      fit.push(l + phi * b);
      const lp = l; l = a * y[t] + (1 - a) * (l + phi * b); b = be * (l - lp) + (1 - be) * phi * b;
    }
    let damp = 0;
    return { fit, fc: Array.from({ length: h }, (_, k) => { damp += phi ** (k + 1); return l + damp * b; }) };
  };
  const hw = (y, h, [a, be, g]) => {
    const n = y.length, phi = 0.95; if (n < 2 * M) return null;
    let l = L.mean(y.slice(0, M)), b = (L.mean(y.slice(M, 2 * M)) - l) / M;
    const s = y.slice(0, M).map(v => v - l), fit = Array(n).fill(null);
    for (let t = M; t < n; t++) {
      const st = s[t - M]; fit[t] = l + phi * b + st;
      const lp = l; l = a * (y[t] - st) + (1 - a) * (l + phi * b);
      b = be * (l - lp) + (1 - be) * phi * b;
      s.push(g * (y[t] - l) + (1 - g) * st);
    }
    let damp = 0;
    return { fit, fc: Array.from({ length: h }, (_, k) => { damp += phi ** (k + 1); return l + damp * b + s[n - M + (k % M)]; }) };
  };
  const grid = (...axes) => axes.reduce((acc, ax) => acc.flatMap(p => ax.map(v => [...p, v])), [[]]);
  const MODELS = [
    { id: 'snaive', name: 'Seasonal naive', run: snaive, grid: [[]], min: M + 1 },
    { id: 'ma3', name: 'Moving average (3 mo)', run: ma3, grid: [[]], min: 4 },
    { id: 'ses', name: 'Exponential smoothing', run: ses, grid: grid([0.1, 0.2, 0.3, 0.5, 0.7, 0.9]), min: 4 },
    { id: 'holt', name: 'Holt, damped trend', run: holt, grid: grid([0.2, 0.4, 0.6, 0.8], [0.05, 0.1, 0.2]), min: 6 },
    { id: 'hw', name: 'Holt-Winters seasonal', run: hw, grid: grid([0.1, 0.2, 0.35, 0.5], [0.01, 0.05, 0.15], [0.05, 0.15, 0.3, 0.5]), min: 2 * M },
  ];
  const fitParams = (md, y) => {
    let best = md.grid[0], bestSse = Infinity;
    const from = Math.min(M, y.length - 1);
    for (const p of md.grid) {
      const r = md.run(y, 0, p); if (!r) continue;
      let sse = 0; for (let t = from; t < y.length; t++) if (r.fit[t] != null) sse += (y[t] - r.fit[t]) ** 2;
      if (sse < bestSse) { bestSse = sse; best = p; }
    }
    return best;
  };

  L.forecastSeries = y => {
    const n = y.length, train = y.slice(0, n - HOLD), test = y.slice(n - HOLD), tsum = L.sum(test) || 1;
    const board = [];
    for (const md of MODELS) {
      if (train.length < md.min) continue;
      const p = fitParams(md, train), r = md.run(train, HOLD, p); if (!r) continue;
      const err = test.map((v, i) => Math.max(0, r.fc[i]) - v);
      board.push({ id: md.id, name: md.name, params: p, wape: L.sum(err.map(Math.abs)) / tsum, bias: L.sum(err) / tsum, rmse: Math.sqrt(L.mean(err.map(e => e * e))), absErr: L.sum(err.map(Math.abs)), hold: r.fc.map(v => Math.max(0, v)) });
    }
    board.sort((a, b) => a.wape - b.wape);
    const best = board[0], md = MODELS.find(m => m.id === best.id);
    const pf = fitParams(md, y), full = md.run(y, H, pf);
    const resid = []; full.fit.forEach((f, t) => { if (f != null && t >= Math.min(M, n - 1)) resid.push(y[t] - f); });
    const sig = L.sd(resid) || best.rmse;
    const fc = full.fc.map(v => Math.max(0, v));
    const w = k => 1.2816 * sig * Math.sqrt(1 + 0.15 * k);
    const outliers = []; full.fit.forEach((f, t) => { if (f != null && Math.abs(y[t] - f) > 3 * sig) outliers.push(t); });
    const seas = n >= 24 ? (() => { const mm = L.mean(y.slice(-24)); return Array.from({ length: 12 }, (_, k) => L.mean([y[n - 24 + k], y[n - 12 + k]]) / mm); })() : null;
    const ly3 = n >= 12 ? L.sum(y.slice(n - 12, n - 9)) : null;
    return {
      board, best, params: pf, fit: full.fit, fc, lo: fc.map((v, k) => Math.max(0, v - w(k))), hi: fc.map((v, k) => v + w(k)),
      sig, rmse: best.rmse, outliers, seas, next3: L.sum(fc.slice(0, 3)), yoy3: ly3 ? L.sum(fc.slice(0, 3)) / ly3 - 1 : null,
      naive: board.find(b => b.id === 'snaive') || null, testSum: tsum,
    };
  };

  // ---- dataset (sample or uploaded) ----
  const sampleSet = () => ({ source: 'sample', label: 'Sample data · 8 SKUs, 36 months', items: L.SKUS.map(s => ({ id: s.sku, name: s.name, y: s.history, months: L.HIST_MONTHS })) });
  L.dataset = sampleSet();
  L.runForecasts = () => (L.FC = L.dataset.items.map(it => ({ ...it, ...L.forecastSeries(it.y) })));
  L.ensureFC = () => L.FC || L.runForecasts();
  const futureMonths = it => { const last = it.months[it.months.length - 1]; return Array.from({ length: H }, (_, k) => new Date(last.getFullYear(), last.getMonth() + k + 1, 1)); };

  const flagOf = f => (f.best.wape > 0.2 ? 'High error · review' : Math.abs(f.best.bias) > 0.08 ? (f.best.bias > 0 ? 'Over-forecast bias' : 'Under-forecast bias') : f.outliers.length ? 'Outlier in history' : '');

  // ---- UI ----
  let sel = 0, draw = null, inited = false;
  const $ = L.$;

  const portfolio = () => {
    const F = L.ensureFC();
    const act = L.sum(F.map(f => f.testSum));
    const wape = L.sum(F.map(f => f.best.absErr)) / act;
    const nv = F.filter(f => f.naive);
    const nwape = nv.length ? L.sum(nv.map(f => f.naive.absErr)) / L.sum(nv.map(f => f.testSum)) : null;
    const wins = {}; F.forEach(f => { wins[f.best.name] = (wins[f.best.name] || 0) + 1; });
    const top = Object.entries(wins).sort((a, b) => b[1] - a[1])[0];
    return { F, wape, nwape, top, next3: L.sum(F.map(f => f.next3)), bias: L.sum(F.map(f => f.best.bias * f.testSum)) / act };
  };

  const render = () => {
    const P = portfolio(), F = P.F, f = F[sel];
    const cut = P.nwape ? 1 - P.wape / P.nwape : null;
    $('#fc-title').textContent = cut != null && cut > 0
      ? `${P.top[0]} wins on ${P.top[1]} of ${F.length} SKUs and cuts forecast error ${Math.round(cut * 100)}% versus a seasonal-naive baseline`
      : `${P.top[0]} wins on ${P.top[1]} of ${F.length} SKUs`;
    $('#fc-src').textContent = L.dataset.label;
    $('#fc-kpis').innerHTML = [
      ['Portfolio error (WAPE)', L.pct(P.wape), 'last 6 months, held out'],
      ['Seasonal-naive error', P.nwape != null ? L.pct(P.nwape) : '–', 'the baseline to beat'],
      ['Bias', L.spct(P.bias), P.bias > 0 ? 'slight over-forecast' : 'slight under-forecast'],
      ['Next 3 months', L.fmt(P.next3) + ' units', 'all SKUs, best model each'],
    ].map(([l, v, d]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${L.esc(v)}</div><div class="d">${L.esc(d)}</div></div>`).join('');
    $('#fc-skus').innerHTML = F.map((x, i) => `<button class="chip" aria-pressed="${i === sel}" data-i="${i}">${L.esc(x.id)}</button>`).join('');
    $('#fc-sel').textContent = `${f.id} · ${f.name || ''}`;
    $('#fc-board').innerHTML = f.board.map(b => `<tr${b.id === f.best.id ? ' class="win"' : ''}><td>${L.esc(b.name)}${b.id === f.best.id ? ' <span class="pill">chosen</span>' : ''}</td><td class="n">${L.pct(b.wape)}</td><td class="n">${L.spct(b.bias)}</td></tr>`).join('');
    $('#fc-port').innerHTML = F.map((x, i) => {
      const fl = flagOf(x);
      return `<tr data-i="${i}" class="${i === sel ? 'on' : ''}"><td><b>${L.esc(x.id)}</b></td><td>${L.esc(x.best.name)}</td><td class="n">${L.pct(x.best.wape)}</td><td class="n">${L.spct(x.best.bias)}</td><td class="n">${L.fmt(x.next3)}</td><td class="n">${x.yoy3 != null ? L.spct(x.yoy3, 0) : '–'}</td><td>${fl ? `<span class="flag">${L.esc(fl)}</span>` : ''}</td></tr>`;
    }).join('');
    $('#fc-auto').innerHTML = L.md(autoNarrative(f));
    if (draw) draw();
  };

  const autoNarrative = f => {
    const lines = [];
    const n = f.y.length;
    lines.push(`**${f.id}: ${f.best.name}** was chosen with ${L.pct(f.best.wape)} error on the 6-month holdout${f.naive && f.best.id !== 'snaive' ? `, against ${L.pct(f.naive.wape)} for seasonal naive` : ''}.`);
    if (f.seas) {
      const pk = f.seas.indexOf(Math.max(...f.seas)), lo = f.seas.indexOf(Math.min(...f.seas));
      const mon = k => L.MONTHS[f.months[n - 12 + k].getMonth()];
      lines.push(`- Peak month is ${mon(pk)} (${Math.round((f.seas[pk] - 1) * 100)}% above average); the low is ${mon(lo)} (${Math.round((1 - f.seas[lo]) * 100)}% below).`);
    }
    if (f.yoy3 != null) lines.push(`- Next 3 months: ${L.fmt(f.next3)} units, ${Math.abs(f.yoy3) < 0.005 ? 'flat against' : (f.yoy3 > 0 ? 'up ' : 'down ') + L.pct(Math.abs(f.yoy3), 0) + ' on'} the same months last year.`);
    lines.push(`- Bias is ${L.spct(f.best.bias)}${Math.abs(f.best.bias) > 0.08 ? ', large enough to correct before it drives excess or shortages' : ', within tolerance'}.`);
    if (f.outliers.length) lines.push(`- ${f.outliers.length} month(s) sit more than 3σ off the model (${f.outliers.map(t => L.mlabel(f.months[t])).join(', ')}); check for one-off events before they distort the baseline.`);
    return lines.join('\n');
  };

  const chartCfg = () => {
    const F = L.ensureFC(), f = F[sel]; if (!f) return null;
    const n = f.y.length, fm = futureMonths(f), N = n + H;
    const pad = (arr, start) => Array.from({ length: N }, (_, i) => (i >= start && i - start < arr.length ? arr[i - start] : null));
    const fcLine = pad([f.y[n - 1], ...f.fc], n - 1);
    return {
      x: [...f.months, ...fm].map(L.mlabel), split: n - 1, splitLabel: 'Forecast',
      series: [
        { name: '80% range (high)', lo: pad(f.lo, n), hi: pad(f.hi, n), color: 'var(--red)', opacity: 0.13 },
        { name: 'Actual', values: pad(f.y, 0), color: 'var(--ink)', width: 2 },
        { name: 'Backtest', values: pad(f.best.hold, n - HOLD), color: 'var(--slate)', dash: '5 4', width: 2 },
        { name: 'Forecast', values: fcLine, color: 'var(--red)', width: 2.5 },
      ],
    };
  };

  const ask = async q => {
    const ans = $('#fc-ans');
    const s = await L.ai();
    if (!s) { ans.innerHTML = `<p class="note">Live AI is off here, so the rules summary below answers instead.</p>`; return; }
    const F = L.ensureFC(), f = F[sel], n = f.y.length;
    const data = {
      selected_sku: {
        sku: f.id, name: f.name, chosen_model: f.best.name, holdout_wape: +f.best.wape.toFixed(3), holdout_bias: +f.best.bias.toFixed(3),
        leaderboard: f.board.map(b => ({ model: b.name, wape: +b.wape.toFixed(3), bias: +b.bias.toFixed(3) })),
        actuals_last_24: f.y.slice(-24).map((v, i) => ({ month: L.mlabel(f.months[n - 24 + i] || f.months[0]), units: v })),
        forecast_next_12: f.fc.slice(0, 12).map((v, k) => ({ month: L.mlabel(futureMonths(f)[k]), units: Math.round(v), p10: Math.round(f.lo[k]), p90: Math.round(f.hi[k]) })),
        seasonality_index: f.seas ? f.seas.map((v, k) => ({ month: L.MONTHS[f.months[n - 12 + k].getMonth()], index: +v.toFixed(2) })) : null,
        next_3_months_vs_last_year: f.yoy3 != null ? +f.yoy3.toFixed(3) : null,
        outlier_months: f.outliers.map(t => L.mlabel(f.months[t])),
      },
      portfolio: F.map(x => ({ sku: x.id, model: x.best.name, wape: +x.best.wape.toFixed(3), bias: +x.best.bias.toFixed(3), next_3_months: Math.round(x.next3), flag: flagOf(x) || null })),
      known_events: L.dataset.source === 'sample' ? L.EVENTS : [],
    };
    const prompt = `You are a demand planning copilot inside an S&OP tool for a consumer appliance maker. The data is synthetic.
Answer the planner's question using only the JSON below. Quote specific numbers. Keep it under 170 words, in short paragraphs or "- " bullets, no tables. End with one concrete next step for the planner. If the data cannot answer, say what is missing.
Accuracy metric: WAPE on a 6-month holdout; bias = (forecast - actual) / actual.

DATA:
${JSON.stringify(data)}

QUESTION: ${q}`;
    ans.innerHTML = '<p class="note">Thinking…</p>';
    const btn = $('#fc-ask'); btn.disabled = true;
    try {
      await s(prompt, { modelTier: 'default', onText: ({ text }) => { ans.innerHTML = L.md(text); } });
    } catch (e) { ans.innerHTML = `<p class="note">${L.esc(L.aiErr(e))}</p>`; }
    btn.disabled = false;
  };

  // ---- CSV upload: sku, month (YYYY-MM), qty ----
  const parseCSV = text => {
    const rows = text.trim().split(/\r?\n/).map(r => r.split(/[,;\t]/).map(c => c.trim().replace(/^"|"$/g, '')));
    if (rows.length < 2) throw new Error('The file has no data rows.');
    const head = rows[0].map(h => h.toLowerCase());
    const ci = keys => head.findIndex(h => keys.some(k => h.includes(k)));
    let iS = ci(['sku', 'item', 'product', 'material']), iM = ci(['month', 'period', 'date']), iQ = ci(['qty', 'quantity', 'units', 'demand', 'sales']);
    let body = rows.slice(1);
    if (iS < 0 || iM < 0 || iQ < 0) { [iS, iM, iQ] = [0, 1, 2]; body = rows; }
    const by = new Map();
    for (const r of body) {
      const m = String(r[iM] || '').match(/^(\d{4})[-/](\d{1,2})/) || String(r[iM] || '').match(/^(\d{1,2})[-/](\d{4})$/);
      const q = parseFloat(String(r[iQ] || '').replace(/,/g, ''));
      if (!m || !Number.isFinite(q) || !r[iS]) continue;
      const [yr, mo] = m[1].length === 4 ? [+m[1], +m[2]] : [+m[2], +m[1]];
      const key = yr * 12 + mo - 1;
      if (!by.has(r[iS])) by.set(r[iS], new Map());
      const g = by.get(r[iS]); g.set(key, (g.get(key) || 0) + q);
    }
    const items = [];
    for (const [id, g] of [...by.entries()].slice(0, 200)) {
      const ks = [...g.keys()].sort((a, b) => a - b), k0 = ks[0], k1 = ks[ks.length - 1];
      if (k1 - k0 + 1 < 18) continue;
      const months = [], y = [];
      for (let k = k0; k <= k1; k++) { months.push(new Date(Math.floor(k / 12), k % 12, 1)); y.push(g.get(k) || 0); }
      items.push({ id, name: '', y, months });
    }
    if (!items.length) throw new Error('No SKU had 18 or more months of history. Use columns sku, month (YYYY-MM), qty.');
    return items;
  };

  L.initForecast = () => {
    if (inited) { render(); return; }
    inited = true;
    L.ensureFC();
    draw = L.lineChart($('#fc-fig'), chartCfg);
    render();
    $('#fc-skus').addEventListener('click', e => { const b = e.target.closest('[data-i]'); if (b) { sel = +b.dataset.i; render(); } });
    $('#fc-port').addEventListener('click', e => { const r = e.target.closest('tr[data-i]'); if (r) { sel = +r.dataset.i; render(); $('#fc-fig').scrollIntoView({ behavior: 'smooth', block: 'center' }); } });
    $('#fc-ask').addEventListener('click', () => { const q = $('#fc-q').value.trim(); if (q) ask(q); });
    $('#fc-q').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('#fc-ask').click(); });
    $('#fc-quick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('#fc-q').value = b.textContent; ask(b.textContent); } });
    $('#fc-file').addEventListener('change', async e => {
      const file = e.target.files[0]; if (!file) return;
      const err = $('#fc-err'); err.hidden = true;
      try {
        const items = parseCSV(await file.text());
        L.dataset = { source: 'upload', label: `Your file · ${file.name} · ${items.length} SKUs`, items };
        L.runForecasts(); sel = 0; L.invReset && L.invReset(); render();
      } catch (x) { err.textContent = x.message; err.hidden = false; }
      e.target.value = '';
    });
    $('#fc-reset').addEventListener('click', () => { L.dataset = sampleSet(); L.runForecasts(); sel = 0; L.invReset && L.invReset(); render(); });
    $('#fc-copy').addEventListener('click', e => {
      const out = ['sku,month,forecast,p10,p90'];
      for (const f of L.ensureFC()) futureMonths(f).forEach((d, k) => out.push(`${f.id},${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')},${Math.round(f.fc[k])},${Math.round(f.lo[k])},${Math.round(f.hi[k])}`));
      L.copy(out.join('\n'), e.currentTarget);
    });
    $('#fc-tpl').addEventListener('click', e => {
      const f = L.SKUS[0];
      L.copy(['sku,month,qty', ...f.history.map((v, i) => `${f.sku},${L.HIST_MONTHS[i].getFullYear()}-${String(L.HIST_MONTHS[i].getMonth() + 1).padStart(2, '0')},${v}`)].join('\n'), e.currentTarget);
    });
  };
}
