// Inventory policy optimizer: ABC/XYZ segmentation, safety stock, reorder points, service vs. working-capital frontier
{
  const L = window.LAB;
  const $ = L.$;
  const st = { A: 0.98, B: 0.95, C: 0.9, carry: 0.22, over: {} };
  const CUR_SS_MONTHS = 3 / 4.345, CUR_Q_MONTHS = 2; // today's rule: 3 weeks of cover + 2-month order buckets

  const params = id => {
    const s = L.skuBy(id);
    const base = s && L.dataset.source === 'sample' ? { cost: s.cost, price: s.price, lt: s.lt, ltsd: s.ltsd } : { cost: 10, price: 20, lt: 1, ltsd: 0.2 };
    return { ...base, ...(st.over[id] || {}) };
  };

  const policy = (r, sl) => {
    const z = L.ninv(sl), ss = Math.max(0, z * r.sigLT);
    return { z, ss, rop: r.d * r.p.lt + ss, avg: ss + r.q / 2, val: (ss + r.q / 2) * r.p.cost };
  };

  const compute = () => {
    const F = L.ensureFC();
    const rows = F.map(f => {
      const p = params(f.id), d = Math.max(1, L.mean(f.fc.slice(0, 6))), sigma = Math.max(f.rmse, 0.02 * d);
      const longLead = p.lt >= 1.25, S = longLead ? 1800 : 450, moq = (longLead ? 1 : 0.5) * d; // long-lead suppliers: full-truckload minimums
      const eoq = Math.sqrt(2 * 12 * d * S / (st.carry * p.cost));
      const sigLT = Math.sqrt(p.lt * sigma ** 2 + d ** 2 * p.ltsd ** 2);
      return { id: f.id, name: f.name, p, d, sigma, sigLT, cv: sigma / d, q: Math.max(eoq, moq), rev: 12 * d * p.price };
    });
    const tot = L.sum(rows.map(r => r.rev)) || 1;
    let c = 0;
    [...rows].sort((a, b) => b.rev - a.rev).forEach(r => { r.cls = c < 0.6 ? 'A' : c < 0.9 ? 'B' : 'C'; c += r.rev / tot; });
    for (const r of rows) {
      r.xyz = r.cv < 0.15 ? 'X' : r.cv < 0.3 ? 'Y' : 'Z';
      r.sl = st[r.cls];
      Object.assign(r, policy(r, r.sl));
      r.ssC = CUR_SS_MONTHS * r.d; r.avgC = r.ssC + CUR_Q_MONTHS * r.d / 2; r.valC = r.avgC * r.p.cost;
      r.slC = L.ncdf(r.ssC / r.sigLT);
    }
    const val = L.sum(rows.map(r => r.val)), valC = L.sum(rows.map(r => r.valC));
    const svc = L.sum(rows.map(r => r.sl * r.rev)) / tot, svcC = L.sum(rows.map(r => r.slC * r.rev)) / tot;
    const curve = [0.8, 0.85, 0.88, 0.9, 0.92, 0.94, 0.95, 0.96, 0.97, 0.98, 0.985, 0.99, 0.995].map(s => [s, L.sum(rows.map(r => policy(r, s).val))]);
    L.shared.invReduction = valC > 0 ? 1 - val / valC : null;
    return { rows, val, valC, svc, svcC, curve, tot };
  };

  let R = null, draw = null, inited = false;

  const render = () => {
    R = compute();
    const rel = R.valC - R.val, red = rel / R.valC;
    const up = R.rows.filter(r => r.ss > r.ssC).length;
    $('#inv-title').textContent = rel > 0
      ? `Differentiated safety stock frees ${L.money(rel)} of working capital (−${L.pct(red, 0)}) while revenue-weighted service ${R.svc > R.svcC + 0.001 ? `rises from ${L.pct(R.svcC)} to` : R.svc >= R.svcC - 0.001 ? 'holds at' : 'moves to'} ${L.pct(R.svc)}`
      : `At these targets inventory rises ${L.money(-rel)} to lift service to ${L.pct(R.svc)}`;
    $('#inv-src').textContent = L.dataset.label;
    $('#inv-kpis').innerHTML = [
      ['Average inventory', L.money(R.val), `from ${L.money(R.valC)} today`],
      ['Working capital released', L.money(Math.max(0, rel)), rel > 0 ? `${L.pct(red, 0)} less stock` : 'none at these targets'],
      ['Service level, revenue-weighted', L.pct(R.svc), `today's rule gives ${L.pct(R.svcC)}`],
      ['SKUs that get more protection', `${up} of ${R.rows.length}`, 'volatile or long lead time'],
    ].map(([l, v, d]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${L.esc(v)}</div><div class="d">${L.esc(d)}</div></div>`).join('');

    $('#inv-body').innerHTML = R.rows.map(r => `<tr>
      <td><b>${L.esc(r.id)}</b><div class="sub">${L.esc(r.name || '')}</div></td>
      <td><span class="cls c${r.cls}">${r.cls}${r.xyz}</span></td>
      <td class="n">${L.fmt(r.d)}</td><td class="n">${L.fmt(r.sigma)}</td>
      <td class="n"><input class="cell" type="number" step="0.25" min="0.25" max="6" value="${r.p.lt}" data-id="${L.esc(r.id)}" data-k="lt" aria-label="Lead time in months for ${L.esc(r.id)}"></td>
      <td class="n"><input class="cell" type="number" step="0.5" min="0.5" value="${r.p.cost}" data-id="${L.esc(r.id)}" data-k="cost" aria-label="Unit cost for ${L.esc(r.id)}"></td>
      <td class="n">${L.pct(r.sl)}</td>
      <td class="n">${L.fmt(r.ss)}</td><td class="n">${L.fmt(r.rop)}</td><td class="n">${L.fmt(r.q)}</td>
      <td class="n">${L.money(r.val)}</td>
      <td class="n ${r.val > r.valC ? 'up' : 'down'}">${r.val > r.valC ? '+' : '−'}${L.money(Math.abs(r.val - r.valC)).replace('−', '')}</td>
    </tr>`).join('');

    const cells = {};
    for (const r of R.rows) (cells[r.cls + r.xyz] = cells[r.cls + r.xyz] || []).push(r.id);
    const hint = { AX: 'Automate replenishment, lean buffers', AY: 'Tight review, collaborative forecast', AZ: 'Protect with buffers, watch weekly', BX: 'Automate', BY: 'Standard policy', BZ: 'Buffer or shorten lead time', CX: 'Automate, low touch', CY: 'Periodic review', CZ: 'Make-to-order or rationalize' };
    $('#inv-matrix').innerHTML = `<div></div><div class="mh">X · steady</div><div class="mh">Y · variable</div><div class="mh">Z · erratic</div>` +
      ['A', 'B', 'C'].map(a => `<div class="mh">${a} · ${a === 'A' ? 'top 60% revenue' : a === 'B' ? 'next 30%' : 'tail 10%'}</div>` + ['X', 'Y', 'Z'].map(x => {
        const k = a + x, ids = cells[k] || [];
        return `<div class="mc${ids.length ? ' on' : ''}"><b>${ids.map(L.esc).join(', ') || '—'}</b><span>${hint[k]}</span></div>`;
      }).join('')).join('');
    $('#inv-auto').innerHTML = L.md(auto());
    if (draw) draw();
  };

  const auto = () => {
    const by = [...R.rows].sort((a, b) => (a.val - a.valC) - (b.val - b.valC));
    const cut = by.filter(r => r.val < r.valC).slice(0, 3), add = by.filter(r => r.val > r.valC).reverse().slice(0, 2);
    const out = [`**Today's flat rule (3 weeks of cover, 2-month order buckets) over-protects steady items and under-protects volatile ones.**`];
    if (cut.length) out.push(`- Biggest releases: ${cut.map(r => `${r.id} ${L.money(r.valC - r.val)}`).join(', ')}. These are ${cut.map(r => r.cls + r.xyz).join(', ')} items whose error and lead-time spread need less buffer, and whose economic order size is below a 2-month bucket.`);
    if (add.length) out.push(`- Add protection to ${add.map(r => `${r.id} (+${L.money(r.val - r.valC)}, service ${L.pct(r.slC, 0)} → ${L.pct(r.sl, 0)})`).join(', ')}; their lead-time variability makes stockouts likely under the flat rule.`);
    out.push(`- Net: ${L.money(R.valC - R.val)} released at ${L.pct(R.svc)} revenue-weighted service. Next step: review the A-class targets with sales, then load reorder points into the ERP as a pilot on one DC.`);
    return out.join('\n');
  };

  const chartCfg = () => {
    if (!R) return null;
    return {
      x: null, xs: [0.8, 1], xTicks: [0.8, 0.85, 0.9, 0.95, 1], xFmt: v => Math.round(v * 100) + '%', yFmt: v => L.money(v),
      series: [{ name: 'Efficient frontier', xs: R.curve.map(c => c[0]), values: R.curve.map(c => c[1]), color: 'var(--slate)', width: 2.5 }],
      points: [
        { x: L.clamp(R.svcC, 0.8, 1), y: R.valC, label: `Today ${L.money(R.valC)}`, color: 'var(--ink)' },
        { x: L.clamp(R.svc, 0.8, 1), y: R.val, label: `Optimized ${L.money(R.val)}`, color: 'var(--red)' },
      ],
    };
  };

  const ask = async q => {
    const ans = $('#inv-ans');
    const s = await L.ai();
    if (!s) { ans.innerHTML = `<p class="note">Live AI is off here, so the rules summary below answers instead.</p>`; return; }
    const data = {
      method: 'Safety stock = z(service) × sqrt(LT × σ² + d² × σLT²); order qty = max(EOQ, MOQ); avg inventory = SS + Q/2. Current rule: 3 weeks of cover as safety stock, 2-month order buckets.',
      carrying_rate: st.carry, targets: { A: st.A, B: st.B, C: st.C },
      totals: { avg_inventory_now: Math.round(R.valC), avg_inventory_optimized: Math.round(R.val), service_now: +R.svcC.toFixed(3), service_optimized: +R.svc.toFixed(3) },
      skus: R.rows.map(r => ({ sku: r.id, name: r.name, segment: r.cls + r.xyz, demand_per_month: Math.round(r.d), forecast_error_sd: Math.round(r.sigma), lead_time_months: r.p.lt, lead_time_sd_months: r.p.ltsd, unit_cost: r.p.cost, target_service: r.sl, safety_stock: Math.round(r.ss), reorder_point: Math.round(r.rop), order_qty: Math.round(r.q), inv_value_optimized: Math.round(r.val), inv_value_now: Math.round(r.valC), implied_service_now: +r.slC.toFixed(3) })),
    };
    const prompt = `You are an inventory analyst advising a supply planner at a consumer appliance maker. The data is synthetic.
Use only the JSON below. Quote specific SKUs, units and dollars. Under 180 words, short paragraphs or "- " bullets, no tables. Explain the reasoning in plain planner language and end with one next step.

DATA:
${JSON.stringify(data)}

QUESTION: ${q}`;
    ans.innerHTML = '<p class="note">Thinking…</p>';
    const btn = $('#inv-ask'); btn.disabled = true;
    try { await s(prompt, { modelTier: 'default', onText: ({ text }) => { ans.innerHTML = L.md(text); } }); }
    catch (e) { ans.innerHTML = `<p class="note">${L.esc(L.aiErr(e))}</p>`; }
    btn.disabled = false;
  };

  L.invReset = () => { st.over = {}; if (inited) render(); };

  L.initInventory = () => {
    if (inited) { render(); return; }
    inited = true;
    render();
    draw = L.lineChart($('#inv-fig'), chartCfg);
    for (const k of ['A', 'B', 'C']) $('#inv-t' + k).addEventListener('change', e => { st[k] = +e.target.value; render(); });
    $('#inv-carry').addEventListener('change', e => { const v = +e.target.value; if (v > 0 && v < 100) { st.carry = v / 100; render(); } });
    $('#inv-body').addEventListener('change', e => {
      const i = e.target.closest('input[data-id]'); if (!i) return;
      const v = +i.value; if (!(v > 0)) return;
      st.over[i.dataset.id] = { ...(st.over[i.dataset.id] || {}), [i.dataset.k]: v }; render();
    });
    $('#inv-ask').addEventListener('click', () => { const q = $('#inv-q').value.trim(); if (q) ask(q); });
    $('#inv-q').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('#inv-ask').click(); });
    $('#inv-quick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('#inv-q').value = b.textContent; ask(b.textContent); } });
  };
}
