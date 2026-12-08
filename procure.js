// Procurement intake-to-PO workflow: free-text request → structured requisition → policy → sourcing (TCO) → approvals → ERP payload
{
  const L = window.LAB;
  const $ = L.$;
  const D0 = L.today();
  const day = n => L.addDays(D0, n);

  const REQUESTS = [
    { id: 'media', label: 'HEPA media for the FP-2 line', text: `Hi team, the FP-2 filter line in Columbus needs about 130,000 sq ft of H13 HEPA media by ${L.short(day(75))} for the spring build. Budget is roughly $95k. Harbor has been late on us lately, so I'm open to alternates. Thanks, Priya (Ops Planning)` },
    { id: 'servo', label: 'Servo motors, line down', text: `URGENT: packaging line 3 at Reno is down. Need 4 replacement servo motors (2 hp) ASAP, ideally by ${L.short(day(3))}. Should be around $6k total. Mateo, Maintenance` },
    { id: 'storage', label: 'Overflow 3PL storage', text: `We need overflow storage near Dallas for 2,000 pallets from ${L.short(day(45))} through ${L.short(day(165))} (4 months) ahead of the summer fan build. Estimated $180k. Please start sourcing. Dana, Logistics` },
  ];
  const CATALOG = {
    media: { match: /hepa|media|filter/i, item: 'H13 HEPA filter media', category: 'Direct material', uom: 'sq ft', matl: 'RAW-FLT', quotes: [
      { supplier: 'Bluefin Filtration', origin: 'El Paso, TX', unit: 0.69, freight: 0.03, duty: 0, lead: 21, ppm: 150, otif: 0.97, preferred: true, vendor: '0000100231' },
      { supplier: 'Harbor Electronics', origin: 'Greenville, SC', unit: 0.64, freight: 0.05, duty: 0, lead: 45, ppm: 420, otif: 0.84, preferred: true, vendor: '0000100187' },
      { supplier: 'Nordline Nonwovens', origin: 'Akron, OH', unit: 0.76, freight: 0.02, duty: 0, lead: 14, ppm: 90, otif: 0.95, preferred: false, vendor: null },
    ] },
    servo: { match: /servo|motor/i, item: 'Servo motor, 2 hp', category: 'MRO', uom: 'ea', matl: 'MRO-ELEC', quotes: [
      { supplier: 'Allpoint Industrial Supply', origin: 'Reno, NV (catalog)', unit: 1480, freight: 25, duty: 0, lead: 1, ppm: 0, otif: 0.98, preferred: true, vendor: '0000200412' },
      { supplier: 'Vantor Motion (OEM)', origin: 'Chicago, IL', unit: 1320, freight: 60, duty: 0, lead: 8, ppm: 0, otif: 0.93, preferred: false, vendor: null },
      { supplier: 'Kessel Automation', origin: 'Charlotte, NC', unit: 1150, freight: 90, duty: 0, lead: 18, ppm: 0, otif: 0.9, preferred: false, vendor: null },
    ] },
    storage: { match: /storage|3pl|pallet|warehous/i, item: 'Overflow 3PL storage, all-in', category: 'Logistics services', uom: 'pallet-month', matl: 'SVC-LOG', quotes: [
      { supplier: 'Redline Logistics', origin: 'Dallas, TX', unit: 24.5, freight: 0, duty: 0, lead: 10, ppm: 0, otif: 0.96, preferred: true, vendor: '0000300077' },
      { supplier: 'Prairie 3PL', origin: 'Fort Worth, TX', unit: 21.8, freight: 1.2, duty: 0, lead: 21, ppm: 0, otif: 0.92, preferred: false, vendor: null },
      { supplier: 'Gulfway Warehousing', origin: 'Houston, TX', unit: 19.9, freight: 3.4, duty: 0, lead: 30, ppm: 0, otif: 0.89, preferred: false, vendor: null },
    ] },
  };
  const PLANTS = { Columbus: 'CMH1', Reno: 'RNO1', Dallas: 'DFW1' };
  const STAGES = ['Intake', 'Extract', 'Policy', 'Sourcing', 'Approval', 'PO'];

  const st = { req: REQUESTS[0].text, ex: null, by: null, w: { cost: 45, lead: 20, quality: 15, risk: 20 }, appr: {}, fmt: 'sap', stage: 0 };

  // ---------- extraction ----------
  const MON = { jan: 0, feb: 1, mar: 2, apr: 3, may: 4, jun: 5, jul: 6, aug: 7, sep: 8, oct: 9, nov: 10, dec: 11 };
  const dates = t => [...t.matchAll(/\b(Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+(\d{1,2})\b/gi)].map(m => {
    let d = new Date(D0.getFullYear(), MON[m[1].slice(0, 3).toLowerCase()], +m[2]);
    if (d < D0) d = new Date(D0.getFullYear() + 1, d.getMonth(), d.getDate());
    return d;
  });
  const rulesExtract = t => {
    const key = Object.keys(CATALOG).find(k => CATALOG[k].match.test(t));
    const c = key ? CATALOG[key] : null;
    const num = s => parseFloat(s.replace(/,/g, ''));
    let qty = null, m;
    if ((m = t.match(/([\d,.]+)\s*(sq\.? ?ft|square f(?:ee|oo)t|ft2|ft²)/i))) qty = num(m[1]);
    else if ((m = t.match(/([\d,.]+)\s+pallets?/i))) { const mo = t.match(/(\d+)\s*months?/i); qty = num(m[1]) * (mo ? +mo[1] : 1); }
    else if ((m = t.match(/(\d[\d,]*)\s+(?:replacement\s+|new\s+)?[a-z\- ]{0,20}?(?:motors?|units?|pcs|pieces|ea)\b/i))) qty = num(m[1]);
    const b = t.match(/\$\s?([\d,.]+)\s*(k|m)?/i);
    const budget = b ? num(b[1]) * (b[2] ? (b[2].toLowerCase() === 'k' ? 1e3 : 1e6) : 1) : null;
    const ds = dates(t);
    const site = (t.match(/\b(Columbus|Reno|Dallas)\b/i) || [])[1] || null;
    const who = t.match(/([A-Z][a-z]+)\s*(?:\(([^)]+)\)|,\s*([A-Za-z ]+))\s*$/);
    return {
      item: c ? c.item : null, category: c ? c.category : 'Other', catalog_key: key || null, quantity: qty, uom: c ? c.uom : null,
      need_by: ds.length ? L.iso(key === 'storage' ? ds[0] : ds[ds.length - 1]) : null, budget_usd: budget, site: site && site[0].toUpperCase() + site.slice(1).toLowerCase(),
      requester: who ? `${who[1]}${who[2] || who[3] ? ' (' + (who[2] || who[3]).trim() + ')' : ''}` : null,
      urgency: /urgent|asap|line (is )?down|emergency/i.test(t) ? 'urgent' : 'normal', constraints: /late|alternate/i.test(t) ? ['Open to alternate suppliers; incumbent has been late'] : [],
    };
  };
  const aiExtract = async (s, t) => {
    const prompt = `Extract a purchase requisition from this request. Today is ${L.iso(D0)}. Return only JSON with keys:
item (string), category (one of "Direct material","MRO","Logistics services","IT","Other"), catalog_key (one of "media","servo","storage" or null: media = HEPA/filter media, servo = servo motors, storage = 3PL/pallet storage),
quantity (number; for storage use pallets × months), uom (string), need_by (YYYY-MM-DD; for storage the start date), budget_usd (number or null), site ("Columbus","Reno","Dallas" or null), requester (string or null), urgency ("urgent" or "normal"), constraints (array of short strings).

REQUEST:
${t}`;
    return s.json(prompt, { modelTier: 'quick' });
  };

  // ---------- policy + sourcing ----------
  const score = () => {
    const ex = st.ex, c = CATALOG[ex.catalog_key]; if (!c) return null;
    const qty = ex.quantity || 0, need = ex.need_by ? Math.round((new Date(ex.need_by + 'T00:00') - D0) / 864e5) : null;
    const rows = c.quotes.map(q => {
      const goods = qty * (q.unit + q.freight) * (1 + q.duty);
      const late = (1 - q.otif) * 0.1 * goods, quality = q.ppm / 1e6 * 50 * goods;
      return { ...q, goods, late, quality, tco: goods + late + quality, feasible: need == null || q.lead <= need };
    });
    const minT = Math.min(...rows.map(r => r.tco)), minL = Math.min(...rows.map(r => r.lead));
    const W = st.w, tw = W.cost + W.lead + W.quality + W.risk || 1;
    for (const r of rows) {
      r.s = { cost: minT / r.tco, lead: need == null ? minL / r.lead : r.lead > need ? 0 : 1 - 0.5 * r.lead / Math.max(1, need), quality: 1 - Math.min(1, r.ppm / 1000), risk: r.otif - (r.duty > 0 ? 0.1 : 0) - (r.preferred ? 0 : 0.03) };
      r.score = (W.cost * r.s.cost + W.lead * r.s.lead + W.quality * r.s.quality + W.risk * r.s.risk) / tw * 100;
    }
    const pick = [...rows].sort((a, b) => (b.feasible - a.feasible) || b.score - a.score)[0];
    return { rows, pick, need, c };
  };
  const policy = sc => {
    const ex = st.ex, amt = sc ? sc.pick.tco : ex.budget_usd || 0, out = [];
    const chain = ['Manager'];
    if (amt >= 10000) chain.push('Director, Operations');
    if (amt >= 100000) chain.push('VP Operations', 'Finance');
    if (ex.category === 'Logistics services' && amt >= 50000) chain.push('Legal (services contract)');
    const urgent = ex.urgency === 'urgent' && amt < 10000;
    out.push([amt < 10000 ? 'ok' : 'info', `Amount ${L.money(amt)} → approvals: ${chain.join(' → ')}${urgent ? ' (emergency spot-buy path: same-day manager approval, reviewed after)' : ''}`]);
    const need = amt >= 100000 ? 3 : amt >= 10000 ? 2 : 1;
    out.push([sc && sc.rows.length >= need ? 'ok' : 'warn', `Competitive quotes: ${sc ? sc.rows.length : 0} on file, ${need} required at this amount`]);
    if (ex.budget_usd && sc) { const v = sc.pick.tco / ex.budget_usd - 1; out.push([v > 0.1 ? 'warn' : 'ok', `Budget: total cost ${L.money(sc.pick.tco)} vs. ${L.money(ex.budget_usd)} stated (${L.spct(v, 0)})${v > 0.1 ? '; budget owner must re-approve' : ''}`]); }
    if (sc && !sc.pick.feasible) out.push(['warn', `No quote meets the need-by date (${sc.need} days away); expedite or move the date`]);
    if (sc && !sc.pick.preferred) out.push(['warn', `${sc.pick.supplier} is not a preferred supplier: vendor master setup (tax form, insurance, bank verification) before the PO`]);
    if (sc && sc.pick.duty > 0) out.push(['info', `Tariff exposure: ${L.pct(sc.pick.duty, 0)} duty on ${sc.pick.origin} origin is included in total cost`]);
    if (!ex.need_by) out.push(['warn', 'Need-by date missing: ask the requester']);
    if (!ex.quantity) out.push(['warn', 'Quantity missing: ask the requester']);
    return { chain, checks: out, amt };
  };

  // ---------- ERP payloads (illustrative field mapping) ----------
  const payload = (sc, pol) => {
    const ex = st.ex, p = sc.pick, plant = PLANTS[ex.site] || 'CMH1', qty = ex.quantity;
    const due = ex.need_by || L.iso(day(p.lead));
    if (st.fmt === 'sap') return {
      _note: 'Illustrative BAPI_PO_CREATE1-style payload; org codes and vendor numbers are placeholders.',
      POHEADER: { COMP_CODE: '1000', DOC_TYPE: 'NB', VENDOR: p.vendor || 'NEW-VENDOR-PENDING', PURCH_ORG: '1000', PUR_GROUP: ex.category === 'MRO' ? 'M01' : ex.category === 'Logistics services' ? 'S01' : 'D01', CURRENCY: 'USD', DOC_DATE: L.iso(D0) },
      POITEM: [{ PO_ITEM: '00010', SHORT_TEXT: ex.item, MATL_GROUP: sc.c.matl, PLANT: plant, QUANTITY: qty, PO_UNIT: /sq ?ft|ft2/i.test(ex.uom || '') ? 'FT2' : ex.uom === 'ea' ? 'EA' : 'PLM', NET_PRICE: p.unit, PRICE_UNIT: 1 }],
      POSCHEDULE: [{ PO_ITEM: '00010', DELIVERY_DATE: due, QUANTITY: qty }],
      POCOND: p.freight ? [{ ITM_NUMBER: '00010', COND_TYPE: 'FRB1', COND_VALUE: p.freight, CURRENCY: 'USD' }] : [],
      APPROVALS: pol.chain.map(r => ({ ROLE: r, STATUS: st.appr[r] ? 'APPROVED' : 'PENDING' })),
    };
    return {
      _note: 'Illustrative Coupa-style purchase order JSON; ids are placeholders.',
      type: 'ExternalOrderHeader', supplier: { name: p.supplier, number: p.vendor || null }, currency: { code: 'USD' },
      'ship-to-address': { name: (ex.site || 'Columbus') + ' plant' }, 'requested-by': ex.requester,
      'order-lines': [{ 'line-num': 1, description: ex.item, quantity: qty, uom: { code: ex.uom }, price: p.unit, 'need-by-date': due, commodity: { name: ex.category } }],
      approvals: pol.chain.map(r => ({ approver: r, status: st.appr[r] ? 'approved' : 'pending_approval' })),
    };
  };

  // ---------- rendering ----------
  const stepper = () => {
    $('#pr-steps').innerHTML = STAGES.map((s, i) => `<li class="${i < st.stage ? 'done' : i === st.stage ? 'now' : ''}"><span>${i + 1}</span>${s}</li>`).join('');
  };
  const render = () => {
    stepper();
    const has = !!st.ex;
    $('#pr-out').hidden = !has;
    if (!has) return;
    const ex = st.ex;
    $('#pr-by').textContent = st.by;
    $('#pr-fields').innerHTML = [['Item', ex.item], ['Category', ex.category], ['Quantity', ex.quantity != null ? L.fmt(ex.quantity) + ' ' + (ex.uom || '') : null], ['Need by', ex.need_by ? L.usDate(ex.need_by) : null], ['Budget', ex.budget_usd != null ? L.money(ex.budget_usd) : null], ['Site', ex.site], ['Requester', ex.requester], ['Urgency', ex.urgency], ['Notes', (ex.constraints || []).join('; ')]]
      .map(([k, v]) => `<div><dt>${k}</dt><dd>${v ? L.esc(v) : k === 'Notes' ? '—' : '<span class="miss">missing</span>'}</dd></div>`).join('');
    $('#pr-json').textContent = JSON.stringify(ex, null, 2);
    const sc = score();
    if (!sc) { $('#pr-src').innerHTML = '<p class="empty">No catalog match for this item yet. Try one of the sample requests.</p>'; $('#pr-pol').innerHTML = ''; $('#pr-appr').innerHTML = ''; $('#pr-po').textContent = ''; st.stage = 2; stepper(); return; }
    const pol = policy(sc);
    $('#pr-pol').innerHTML = pol.checks.map(([k, t]) => `<li class="${k}"><b>${k === 'ok' ? 'Pass' : k === 'warn' ? 'Check' : 'Note'}</b> ${L.esc(t)}</li>`).join('');
    $('#pr-src').innerHTML = `<table class="tbl stack"><thead><tr><th>Supplier</th><th class="n">Unit</th><th class="n">Lead</th><th class="n">OTIF</th><th class="n">Total cost</th><th class="n">Score</th></tr></thead><tbody>${
      sc.rows.map(r => `<tr class="${r === sc.pick ? 'win' : ''}"><td><b>${L.esc(r.supplier)}</b>${r === sc.pick ? ' <span class="pill">recommended</span>' : ''}<div class="sub">${L.esc(r.origin)}${r.preferred ? ' · preferred' : ''}${r.duty ? ' · ' + L.pct(r.duty, 0) + ' duty' : ''}${r.feasible ? '' : ' · misses need-by'}</div></td><td class="n">$${L.fmt(r.unit, 2)}</td><td class="n nw">${r.lead} d</td><td class="n">${L.pct(r.otif, 0)}</td><td class="n">${L.money(r.tco)}</td><td class="n"><b>${r.score.toFixed(0)}</b></td></tr>`).join('')
    }</tbody></table><p class="note">Total cost = quantity × (price + freight) × (1 + duty) + expected late-delivery cost + expected quality cost.</p>`;
    $('#pr-appr').innerHTML = pol.chain.map(r => `<div class="ap ${st.appr[r] ? 'ok' : ''}"><span>${L.esc(r)}</span>${st.appr[r] ? '<b>Approved</b>' : `<button class="btn sm" data-ap="${L.esc(r)}">Approve as ${L.esc(r)}</button>`}</div>`).join('');
    const done = pol.chain.every(r => st.appr[r]);
    st.stage = done ? 5 : 4;
    stepper();
    $('#pr-po').textContent = JSON.stringify(payload(sc, pol), null, 2);
    $('#pr-po-wrap').classList.toggle('locked', !done);
    $('#pr-po-state').textContent = done ? 'Ready to post to the ERP (demo: nothing is sent).' : `Unlocks after ${pol.chain.filter(r => !st.appr[r]).length} more approval(s).`;
  };

  const run = async () => {
    st.req = $('#pr-text').value.trim(); if (!st.req) return;
    st.appr = {}; st.stage = 1; stepper();
    const btn = $('#pr-run'); btn.disabled = true; $('#pr-msg').textContent = 'Extracting…';
    const s = await L.ai();
    let ex = null, by = 'Rules parser (no LLM)';
    if (s) {
      try { ex = await aiExtract(s, st.req); by = 'Claude, structured output'; }
      catch (e) { $('#pr-msg').textContent = L.aiErr(e); }
    }
    if (!ex || typeof ex !== 'object') ex = rulesExtract(st.req);
    if (!ex.catalog_key || !CATALOG[ex.catalog_key]) ex.catalog_key = Object.keys(CATALOG).find(k => CATALOG[k].match.test(ex.item + ' ' + st.req)) || null;
    st.ex = ex; st.by = by;
    if (!s || by.startsWith('Claude')) $('#pr-msg').textContent = '';
    btn.disabled = false;
    render();
    $('#pr-out').scrollIntoView({ behavior: 'smooth', block: 'start' });
  };

  const draft = async kind => {
    const sc = score(); if (!sc) return;
    const pol = policy(sc), box = $('#pr-draft');
    const facts = { request: st.ex, recommended: { supplier: sc.pick.supplier, unit_price: sc.pick.unit, lead_days: sc.pick.lead, total_cost: Math.round(sc.pick.tco), otif: sc.pick.otif }, alternatives: sc.rows.filter(r => r !== sc.pick).map(r => ({ supplier: r.supplier, total_cost: Math.round(r.tco), lead_days: r.lead, feasible: r.feasible })), policy_checks: pol.checks.map(c => c[1]), approvers: pol.chain };
    const s = await L.ai();
    if (!s) { box.innerHTML = L.md(kind === 'memo' ? templMemo(facts) : templRfq(facts)); return; }
    const ask = kind === 'memo'
      ? 'Write a short approval justification memo (under 160 words) for the approvers: recommendation, why this supplier over the alternatives, cost vs budget, risks and mitigations. Plain text with "- " bullets.'
      : 'Write a concise RFQ email (under 160 words) to the recommended supplier confirming quantity, need-by date, delivery site and asking them to confirm price, lead time and capacity. Plain text.';
    box.innerHTML = '<p class="note">Drafting…</p>';
    try { await s(`You are a procurement specialist at a consumer appliance maker (synthetic data). ${ask}\nUse only these facts:\n${JSON.stringify(facts)}`, { modelTier: 'quick', onText: ({ text }) => { box.innerHTML = L.md(text); } }); }
    catch (e) { box.innerHTML = `<p class="note">${L.esc(L.aiErr(e))}</p>` + L.md(kind === 'memo' ? templMemo(facts) : templRfq(facts)); }
  };
  const templMemo = f => `**Recommendation: award to ${f.recommended.supplier} at ${L.money(f.recommended.total_cost)} total cost.**\n- Lead time ${f.recommended.lead_days} days, OTIF ${L.pct(f.recommended.otif, 0)}.\n${f.alternatives.map(a => `- ${a.supplier}: ${L.money(a.total_cost)}, ${a.lead_days} days${a.feasible ? '' : ', misses need-by'}.`).join('\n')}\n- Policy: ${f.policy_checks.join('; ')}.\n- Approvers: ${f.approvers.join(' → ')}.`;
  const templRfq = f => `Subject: RFQ: ${f.request.item}, ${L.fmt(f.request.quantity)} ${f.request.uom}\n\nHello ${f.recommended.supplier} team,\n\nWe would like to confirm ${L.fmt(f.request.quantity)} ${f.request.uom} of ${f.request.item} for delivery to our ${f.request.site || ''} site by ${f.request.need_by}. Please confirm unit price ($${f.recommended.unit_price}), lead time (${f.recommended.lead_days} days) and available capacity by end of week.\n\nThank you.`;

  let inited = false;
  L.initProcure = () => {
    if (inited) { render(); return; }
    inited = true;
    $('#pr-samples').innerHTML = REQUESTS.map((r, i) => `<button class="chip" aria-pressed="${i === 0}" data-r="${r.id}">${L.esc(r.label)}</button>`).join('');
    $('#pr-text').value = st.req;
    stepper();
    $('#pr-samples').addEventListener('click', e => {
      const b = e.target.closest('[data-r]'); if (!b) return;
      for (const x of L.$$('#pr-samples .chip')) x.setAttribute('aria-pressed', x === b);
      $('#pr-text').value = REQUESTS.find(r => r.id === b.dataset.r).text; st.ex = null; st.stage = 0; render();
    });
    $('#pr-run').addEventListener('click', run);
    $('#pr-appr').addEventListener('click', e => { const b = e.target.closest('[data-ap]'); if (b) { st.appr[b.dataset.ap] = true; render(); } });
    $('#pr-w').addEventListener('input', e => { const i = e.target.closest('input[data-w]'); if (!i) return; st.w[i.dataset.w] = +i.value; i.nextElementSibling.textContent = i.value; st.appr = {}; render(); });
    $('#pr-fmt').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; st.fmt = b.dataset.f; for (const x of L.$$('#pr-fmt .chip')) x.setAttribute('aria-pressed', x === b); render(); });
    $('#pr-copy').addEventListener('click', e => L.copy($('#pr-po').textContent, e.currentTarget));
    $('#pr-memo').addEventListener('click', () => draft('memo'));
    $('#pr-rfq').addEventListener('click', () => draft('rfq'));
  };
}
