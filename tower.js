// Control tower agent: Claude plans tool calls over a live network model; humans approve the actions it proposes.
{
  const L = window.LAB;
  const $ = L.$;
  const D0 = L.today();
  const dd = n => L.addDays(D0, n);
  const dlabel = n => `${L.short(dd(n))}`;

  // ---------- synthetic network ----------
  const DCS = [{ id: 'RNO', name: 'Reno DC', region: 'West' }, { id: 'DFW', name: 'Dallas DC', region: 'Central' }, { id: 'CMH', name: 'Columbus DC', region: 'East' }];
  const SUP = [
    { id: 'HAR', name: 'Harbor Electronics', site: 'Greenville, SC', lane: 'GVL', otif: 0.84, delay: 3.1, ppm: 420, notes: 'Single source for AP-series purifiers and H-10 humidifiers. One plant in Greenville, SC; finished-goods overflow in a Memphis, TN warehouse.' },
    { id: 'KES', name: 'Kestrel Appliance', site: 'Louisville, KY', lane: 'LOU', otif: 0.91, delay: 1.8, ppm: 260, notes: 'Carriers rejected 3 of the last 20 loads; loads are tendered late in the week.' },
    { id: 'BLU', name: 'Bluefin Filtration', site: 'El Paso, TX', lane: 'ELP', otif: 0.97, delay: 0.4, ppm: 150, notes: 'Can add a Saturday shift with 5 days notice.' },
    { id: 'DEL', name: 'Delta Coil Works', site: 'Toledo, OH', lane: 'TOL', otif: 0.88, delay: 2.6, ppm: 510, notes: 'Capacity constrained through Q1.' },
  ];
  const LANES = { GVL: 'Greenville, SC outbound (truck via I-85 / I-40)', LOU: 'Louisville, KY outbound (truck via I-65 / I-71)', ELP: 'El Paso, TX outbound (truck via I-10 / I-20)', TOL: 'Toledo, OH outbound (truck via I-75 / I-80)' };
  const TRANSFER = { 'DFW-RNO': [3, 1.1], 'RNO-DFW': [3, 1.1], 'DFW-CMH': [2, 0.85], 'CMH-DFW': [2, 0.85], 'RNO-CMH': [4, 1.6], 'CMH-RNO': [4, 1.6] };
  // expedited team truck from supplier finished-goods stock: [premium $/unit, units available]
  const AIR = { 'AP-200': [2.6, 2500], 'AP-400': [4.1, 2000], 'H-10': [1.4, 1500], 'HT-5': [1.8, 1200], 'F-30': [2.0, 1000], 'D-20': [4.5, 400], 'FP-2': [0.5, 0], 'FP-4': [0.8, 0] };
  const AIR_DAYS = 8;
  const CUST = { 'Big River Online': [true, 0.03], 'Northgate Clubs': [true, 0.02], 'Cascade Home': [true, 0.03], 'Lone Star Retail': [false, 0.01], 'Pinewood Stores': [false, 0], 'Urban Nest': [false, 0], 'Summit Hardware': [false, 0] };
  const SAFE = { 'AP-200': 500, 'AP-400': 400, 'H-10': 400, 'HT-5': 300, 'F-30': 300, 'D-20': 100, 'FP-2': 2000, 'FP-4': 800 };
  const INV = {
    RNO: { 'AP-200': 2000, 'AP-400': 900, 'H-10': 2600, 'HT-5': 800, 'F-30': 2500, 'D-20': 300, 'FP-2': 5000, 'FP-4': 2200 },
    DFW: { 'AP-200': 1500, 'AP-400': 4200, 'H-10': 900, 'HT-5': 1200, 'F-30': 1100, 'D-20': 450, 'FP-2': 12000, 'FP-4': 5000 },
    CMH: { 'AP-200': 3800, 'AP-400': 600, 'H-10': 700, 'HT-5': 400, 'F-30': 900, 'D-20': 500, 'FP-2': 3000, 'FP-4': 2600 },
  };
  const SHIPS = [
    ['S-4101', 'HAR', 'AP-400', 3200, 'RNO', 6, 'In transit'], ['S-4102', 'HAR', 'AP-200', 5000, 'DFW', 9, 'In transit'],
    ['S-4103', 'HAR', 'AP-400', 2400, 'CMH', 12, 'In transit'], ['S-4104', 'HAR', 'H-10', 4000, 'CMH', 10, 'In transit'],
    ['S-4105', 'HAR', 'AP-200', 3600, 'RNO', 16, 'Scheduled pickup'], ['S-4110', 'KES', 'HT-5', 3000, 'DFW', 7, 'In transit'],
    ['S-4111', 'KES', 'HT-5', 2200, 'CMH', 14, 'Load rejected, rebooking'], ['S-4112', 'KES', 'F-30', 1800, 'RNO', 20, 'Scheduled pickup'],
    ['S-4120', 'BLU', 'FP-2', 9000, 'DFW', 2, 'In transit'], ['S-4121', 'BLU', 'FP-4', 4000, 'DFW', 3, 'In transit'],
    ['S-4122', 'BLU', 'FP-2', 6000, 'CMH', 5, 'In transit'], ['S-4130', 'DEL', 'D-20', 1200, 'CMH', 11, 'In transit'],
    ['S-4131', 'DEL', 'HT-5', 1500, 'CMH', 8, 'Delayed 4 days'],
  ].map(([id, sup, sku, qty, dest, eta, status]) => ({ id, sup, sku, qty, dest, eta, status, lane: SUP.find(s => s.id === sup).lane }));
  const ORDERS = [
    ['O-7001', 'Cascade Home', 'AP-400', 800, 'RNO', 4], ['O-7002', 'Big River Online', 'AP-400', 1500, 'RNO', 8], ['O-7003', 'Pinewood Stores', 'AP-400', 1200, 'RNO', 13],
    ['O-7004', 'Summit Hardware', 'AP-200', 1200, 'RNO', 7], ['O-7005', 'Cascade Home', 'AP-200', 1500, 'RNO', 18], ['O-7006', 'Pinewood Stores', 'H-10', 800, 'RNO', 6],
    ['O-7007', 'Urban Nest', 'F-30', 600, 'RNO', 9], ['O-7010', 'Lone Star Retail', 'AP-400', 900, 'DFW', 5], ['O-7011', 'Big River Online', 'AP-400', 1100, 'DFW', 11],
    ['O-7012', 'Big River Online', 'AP-200', 2000, 'DFW', 10], ['O-7013', 'Lone Star Retail', 'AP-200', 1800, 'DFW', 17], ['O-7014', 'Lone Star Retail', 'HT-5', 1500, 'DFW', 8],
    ['O-7015', 'Summit Hardware', 'HT-5', 1000, 'DFW', 15], ['O-7016', 'Big River Online', 'FP-2', 6000, 'DFW', 6], ['O-7017', 'Lone Star Retail', 'FP-2', 5000, 'DFW', 12],
    ['O-7018', 'Northgate Clubs', 'FP-4', 3000, 'DFW', 9], ['O-7020', 'Urban Nest', 'AP-400', 500, 'CMH', 6], ['O-7021', 'Northgate Clubs', 'AP-400', 1000, 'CMH', 14],
    ['O-7022', 'Pinewood Stores', 'AP-200', 900, 'CMH', 9], ['O-7023', 'Northgate Clubs', 'H-10', 1200, 'CMH', 12], ['O-7024', 'Urban Nest', 'H-10', 600, 'CMH', 19],
    ['O-7025', 'Northgate Clubs', 'HT-5', 1200, 'CMH', 10], ['O-7026', 'Pinewood Stores', 'HT-5', 800, 'CMH', 16], ['O-7027', 'Big River Online', 'FP-2', 4000, 'CMH', 4],
    ['O-7028', 'Summit Hardware', 'D-20', 400, 'CMH', 9],
  ].map(([id, customer, sku, qty, dc, due]) => ({ id, customer, sku, qty, dc, due, value: qty * L.skuBy(sku).price, key: CUST[customer][0], fine: CUST[customer][1] }));
  const ALERTS = [
    { id: 'storm', tag: 'Weather advisory', text: 'Ice storm across the Carolinas and Tennessee. Harbor Electronics has closed its Greenville, SC plant and I-85 / I-40 freight is stalled; outbound loads slip 7 to 10 days.', prompt: 'An ice storm is delaying every Harbor Electronics shipment out of Greenville, SC by about 9 days. Which customer orders are at risk, what is the revenue and OTIF-fine exposure, and what should we do? Propose actions for approval.' },
    { id: 'carrier', tag: 'Carrier', text: 'The carrier rejected load S-4111 (2,200 HT-5 heaters, Louisville to Columbus). Rebooking on the spot market adds about 5 days.', prompt: 'Load S-4111 was rejected by the carrier and will arrive about 5 days late. Does that put any heater orders at risk, and what is the cheapest fix?' },
    { id: 'week', tag: 'Order change', text: 'Big River Online pulled order O-7027 (4,000 FP-2 filter packs from Columbus) forward to ship in 4 days.', prompt: 'With no disruption, which orders are at risk in the next 7 days and how do we protect them? Key accounts first.' },
  ];

  // ---------- state ----------
  const S = { delay: {}, scenario: null, moves: [], actions: [], seq: 1 };
  const supOf = q => SUP.find(s => s.id === q || s.name.toLowerCase() === String(q || '').toLowerCase() || s.name.toLowerCase().startsWith(String(q || '').toLowerCase().split(' ')[0]));
  const etaOf = s => s.eta + (S.delay[s.id] || 0);
  const price = sku => L.skuBy(sku).price;
  const pendingOut = (sku, dc) => L.sum(S.actions.filter(a => a.status === 'pending' && a.type === 'transfer' && a.sku === sku && a.from_dc === dc).map(a => a.qty));
  const airUsed = sku => L.sum(S.actions.filter(a => a.status !== 'rejected' && a.type === 'expedite' && a.sku === sku).map(a => a.qty));

  const project = (sku, dc, delay = S.delay) => {
    const ev = [];
    for (const s of SHIPS) if (s.sku === sku && s.dest === dc) ev.push({ day: s.eta + (delay[s.id] || 0), qty: s.qty, k: 0 });
    for (const m of S.moves) if (m.sku === sku) { if (m.to === dc) ev.push({ day: m.arrive, qty: m.qty, k: 0 }); if (m.from === dc) ev.push({ day: 0, qty: -m.qty, k: 1 }); }
    for (const o of ORDERS) if (o.sku === sku && o.dc === dc) ev.push({ day: o.due, qty: -o.qty, k: 2, o });
    ev.sort((a, b) => a.day - b.day || a.k - b.k);
    let avail = INV[dc][sku] || 0, min = avail; const risks = [];
    for (const e of ev) {
      if (e.o) { const short = Math.max(0, e.o.qty - Math.max(avail, 0)); if (short > 0) risks.push({ ...e.o, short }); }
      avail += e.qty; min = Math.min(min, avail);
    }
    return { min, end: avail, risks };
  };
  const risksAll = (f = {}, delay = S.delay) => {
    const out = [];
    for (const d of DCS) for (const s of L.SKUS) {
      if ((f.dc && f.dc !== d.id) || (f.sku && f.sku !== s.sku)) continue;
      out.push(...project(s.sku, d.id, delay).risks);
    }
    return out.filter(r => f.horizon == null || r.due <= f.horizon).sort((a, b) => a.due - b.due);
  };
  const riskRow = r => ({ order_id: r.id, customer: r.customer, key_account: r.key, sku: r.sku, dc: r.dc, due_day: r.due, due_date: L.iso(dd(r.due)), qty: r.qty, short_qty: r.short, revenue_at_risk_usd: Math.round(r.short * price(r.sku)), otif_fine_usd: Math.round(r.value * r.fine) });
  const totals = rs => ({ orders: rs.length, units_short: L.sum(rs.map(r => r.short)), revenue_at_risk_usd: Math.round(L.sum(rs.map(r => r.short * price(r.sku)))), otif_fines_usd: Math.round(L.sum(rs.map(r => r.value * r.fine))), key_account_orders: rs.filter(r => r.key).length });

  // ---------- tools (shared by the Claude agent and the no-LLM playbooks) ----------
  const T = {
    get_network_status: {
      d: 'Snapshot of the network today: DCs with open orders and orders at risk under the active scenario, delayed or held shipments, alerts, the active what-if scenario and approved actions.',
      s: { type: 'object', properties: {} },
      run: () => {
        const rs = risksAll();
        return {
          as_of: L.iso(D0), day_numbering: 'day 0 = today', scenario: S.scenario ? S.scenario.label : 'none (baseline plan)',
          dcs: DCS.map(d => ({ dc: d.id, name: d.name, open_orders: ORDERS.filter(o => o.dc === d.id).length, orders_at_risk: rs.filter(r => r.dc === d.id).length })),
          at_risk: totals(rs),
          exceptions: SHIPS.filter(s => s.status !== 'In transit' && s.status !== 'Booked' || S.delay[s.id]).map(s => ({ id: s.id, sku: s.sku, to: s.dest, status: s.status, scenario_delay_days: S.delay[s.id] || 0 })),
          alerts: ALERTS.map(a => a.text), approved_actions: S.actions.filter(a => a.status === 'approved').map(a => a.title),
        };
      },
    },
    get_inventory: {
      d: 'On-hand units by DC and SKU, plus the safety buffer each DC must keep.',
      s: { type: 'object', properties: { sku: { type: 'string', description: 'SKU such as AP-400' }, dc: { type: 'string', enum: ['RNO', 'DFW', 'CMH'] } } },
      run: ({ sku, dc } = {}) => ({ rows: DCS.filter(d => !dc || d.id === dc).flatMap(d => L.SKUS.filter(s => !sku || s.sku === sku).map(s => ({ dc: d.id, sku: s.sku, on_hand: INV[d.id][s.sku], safety_buffer: SAFE[s.sku] }))) }),
    },
    list_inbound_shipments: {
      d: 'Inbound purchase-order shipments with lane, ETA (day number and date, including any scenario delay) and status.',
      s: { type: 'object', properties: { sku: { type: 'string' }, dest_dc: { type: 'string', enum: ['RNO', 'DFW', 'CMH'] }, supplier: { type: 'string' }, lane: { type: 'string', enum: Object.keys(LANES) } } },
      run: ({ sku, dest_dc, supplier, lane } = {}) => {
        const sp = supplier ? supOf(supplier) : null;
        return { shipments: SHIPS.filter(s => (!sku || s.sku === sku) && (!dest_dc || s.dest === dest_dc) && (!sp || s.sup === sp.id) && (!lane || s.lane === lane)).map(s => ({ id: s.id, supplier: SUP.find(x => x.id === s.sup).name, lane: s.lane, sku: s.sku, qty: s.qty, dest_dc: s.dest, eta_day: etaOf(s), eta_date: L.iso(dd(etaOf(s))), status: s.status, scenario_delay_days: S.delay[s.id] || 0 })) };
      },
    },
    list_customer_orders: {
      d: 'Open customer orders (next 21 days) with customer, key-account flag, OTIF fine rate, quantity, ship-from DC and due day.',
      s: { type: 'object', properties: { sku: { type: 'string' }, dc: { type: 'string', enum: ['RNO', 'DFW', 'CMH'] }, customer: { type: 'string' }, due_within_days: { type: 'integer' } } },
      run: ({ sku, dc, customer, due_within_days } = {}) => ({ orders: ORDERS.filter(o => (!sku || o.sku === sku) && (!dc || o.dc === dc) && (!customer || o.customer.toLowerCase().includes(customer.toLowerCase())) && (due_within_days == null || o.due <= due_within_days)).map(o => ({ id: o.id, customer: o.customer, key_account: o.key, otif_fine_rate: o.fine, sku: o.sku, qty: o.qty, dc: o.dc, due_day: o.due, due_date: L.iso(dd(o.due)), value_usd: o.value })) }),
    },
    check_order_risk: {
      d: 'Projects available stock day by day (on hand + inbound by ETA + approved transfers − orders by due day) under the active scenario. Returns orders that cannot ship complete and on time.',
      s: { type: 'object', properties: { sku: { type: 'string' }, dc: { type: 'string', enum: ['RNO', 'DFW', 'CMH'] }, horizon_days: { type: 'integer' } } },
      run: ({ sku, dc, horizon_days } = {}) => { const rs = risksAll({ sku, dc, horizon: horizon_days }); return { scenario: S.scenario ? S.scenario.label : 'baseline', totals: totals(rs), orders_at_risk: rs.map(riskRow) }; },
    },
    simulate_disruption: {
      d: 'What-if: delay inbound shipments by lane, supplier or shipment IDs. Replaces any earlier scenario and stays active for later tool calls. Returns delayed shipments and orders newly at risk versus the baseline plan.',
      s: { type: 'object', properties: { lane: { type: 'string', enum: Object.keys(LANES) }, supplier: { type: 'string' }, shipment_ids: { type: 'array', items: { type: 'string' } }, delay_days: { type: 'integer', minimum: 1, maximum: 60 } }, required: ['delay_days'] },
      run: ({ lane, supplier, shipment_ids, delay_days }) => {
        const sp = supplier ? supOf(supplier) : null;
        const hit = SHIPS.filter(s => (lane && s.lane === lane) || (sp && s.sup === sp.id) || (shipment_ids || []).includes(s.id));
        if (!hit.length) throw new Error('No shipments match that lane, supplier or ID.');
        S.delay = {}; for (const s of hit) S.delay[s.id] = +delay_days;
        S.scenario = { label: `${lane ? LANES[lane].replace(/ \(.*\)/, '') : sp ? sp.name : hit.map(s => s.id).join(', ')} +${delay_days} days`, lane, delay_days };
        const base = new Set(risksAll({}, {}).map(r => r.id)), now = risksAll();
        const fresh = now.filter(r => !base.has(r.id));
        return { scenario: S.scenario.label, delayed_shipments: hit.map(s => ({ id: s.id, sku: s.sku, qty: s.qty, dest_dc: s.dest, old_eta_day: s.eta, new_eta_day: etaOf(s) })), newly_at_risk_totals: totals(fresh), orders_newly_at_risk: fresh.map(riskRow), already_at_risk_before: now.filter(r => base.has(r.id)).map(r => r.id) };
      },
    },
    clear_scenario: { d: 'Remove the active what-if scenario and return to the baseline plan.', s: { type: 'object', properties: {} }, run: () => { S.delay = {}; S.scenario = null; return { scenario: 'baseline' }; } },
    find_rebalance_options: {
      d: 'Find DCs that can truck units of a SKU to another DC without risking their own orders or safety buffer (also net of transfers already proposed). Arrival day includes one day to pick and load.',
      s: { type: 'object', properties: { sku: { type: 'string' }, to_dc: { type: 'string', enum: ['RNO', 'DFW', 'CMH'] }, qty: { type: 'integer' }, need_by_day: { type: 'integer', description: 'Day the units must arrive (0 = today)' } }, required: ['sku', 'to_dc', 'qty'] },
      run: ({ sku, to_dc, qty, need_by_day }) => {
        if (!L.skuBy(sku)) throw new Error('Unknown SKU ' + sku);
        const options = DCS.filter(d => d.id !== to_dc).map(d => {
          const free = Math.max(0, Math.floor(project(sku, d.id).min - SAFE[sku] - pendingOut(sku, d.id)));
          const [days, cpu] = TRANSFER[d.id + '-' + to_dc], ship = Math.min(qty, free), arrive = days + 1;
          return { from_dc: d.id, transferable_qty: free, ship_qty: ship, arrive_day: arrive, arrive_date: L.iso(dd(arrive)), on_time: need_by_day == null ? null : arrive <= need_by_day, cost_usd: Math.round(ship * cpu), cost_per_unit: cpu };
        }).filter(o => o.transferable_qty > 0).sort((a, b) => a.cost_per_unit - b.cost_per_unit);
        return { sku, to_dc, requested_qty: qty, options, note: options.length ? 'transferable = lowest projected stock over the horizon − safety buffer − transfers already proposed' : 'No DC has spare units of this SKU.' };
      },
    },
    get_expedite_quote: {
      d: "Quote an expedited team-truck move of new units from the supplier's finished-goods stock (Harbor ships these from its Memphis, TN warehouse) straight to a DC. Availability is limited.",
      s: { type: 'object', properties: { sku: { type: 'string' }, to_dc: { type: 'string', enum: ['RNO', 'DFW', 'CMH'] }, qty: { type: 'integer' } }, required: ['sku', 'to_dc', 'qty'] },
      run: ({ sku, to_dc, qty }) => {
        const a = AIR[sku]; if (!a) throw new Error('Unknown SKU ' + sku);
        const avail = Math.max(0, a[1] - airUsed(sku)), q = Math.min(qty, avail);
        return { sku, to_dc, supplier: L.skuBy(sku).supplier, available_qty: avail, quoted_qty: q, arrive_day: AIR_DAYS, arrive_date: L.iso(dd(AIR_DAYS)), premium_usd: Math.round(q * a[0]), premium_per_unit: a[0], note: avail ? 'Team truck from finished-goods stock; the delayed units still arrive later.' : 'No finished-goods stock available to expedite.' };
      },
    },
    get_supplier_scorecard: {
      d: 'Supplier scorecard: on-time-in-full rate, average delay, quality (ppm), lane and risk notes.',
      s: { type: 'object', properties: { supplier: { type: 'string' } }, required: ['supplier'] },
      run: ({ supplier }) => { const s = supOf(supplier); if (!s) throw new Error('Unknown supplier. Known: ' + SUP.map(x => x.name).join(', ')); return { name: s.name, site: s.site, lane: LANES[s.lane], otif: s.otif, avg_delay_days: s.delay, quality_ppm: s.ppm, notes: s.notes, skus: [...new Set(SHIPS.filter(x => x.sup === s.id).map(x => x.sku))] }; },
    },
    log_action: {
      d: 'Propose one action for human approval. type transfer needs sku, from_dc, to_dc, qty; expedite needs sku, to_dc, qty; customer and supplier are communications. Nothing executes until a planner approves.',
      s: { type: 'object', properties: { type: { type: 'string', enum: ['transfer', 'expedite', 'customer', 'supplier'] }, title: { type: 'string' }, sku: { type: 'string' }, from_dc: { type: 'string', enum: ['RNO', 'DFW', 'CMH'] }, to_dc: { type: 'string', enum: ['RNO', 'DFW', 'CMH'] }, qty: { type: 'integer' }, cost_usd: { type: 'number' }, orders_protected: { type: 'array', items: { type: 'string' } }, rationale: { type: 'string' } }, required: ['type', 'title'] },
      run: a => {
        if (S.actions.filter(x => x.status === 'pending').length >= 12) throw new Error('Action queue is full; ask the planner to review it first.');
        if (a.type === 'transfer') {
          if (!a.sku || !a.from_dc || !a.to_dc || !(a.qty > 0) || a.from_dc === a.to_dc) throw new Error('transfer needs sku, from_dc, to_dc and qty > 0');
          const free = Math.floor(project(a.sku, a.from_dc).min - SAFE[a.sku] - pendingOut(a.sku, a.from_dc));
          if (a.qty > free) throw new Error(`${a.from_dc} can only spare ${Math.max(0, free)} units of ${a.sku}`);
          a.cost_usd = Math.round(a.qty * TRANSFER[a.from_dc + '-' + a.to_dc][1]);
        }
        if (a.type === 'expedite') {
          if (!a.sku || !a.to_dc || !(a.qty > 0)) throw new Error('expedite needs sku, to_dc and qty > 0');
          const avail = AIR[a.sku][1] - airUsed(a.sku);
          if (a.qty > avail) throw new Error(`Only ${Math.max(0, avail)} units of ${a.sku} available to expedite`);
          a.cost_usd = Math.round(a.qty * AIR[a.sku][0]);
        }
        const id = 'A-' + String(S.seq++).padStart(2, '0');
        S.actions.push({ ...a, id, status: 'pending', orders_protected: a.orders_protected || [] });
        return { action_id: id, status: 'pending_approval', cost_usd: a.cost_usd ?? null };
      },
    },
  };

  const approve = (id, ok) => {
    const a = S.actions.find(x => x.id === id); if (!a || a.status !== 'pending') return;
    if (!ok) { a.status = 'rejected'; refresh(); return; }
    if (a.type === 'transfer') {
      const free = Math.floor(project(a.sku, a.from_dc).min - SAFE[a.sku] - pendingOut(a.sku, a.from_dc) + a.qty);
      if (a.qty > free) { a.status = 'rejected'; a.note = 'No longer feasible: stock changed.'; refresh(); return; }
      S.moves.push({ id, sku: a.sku, from: a.from_dc, to: a.to_dc, qty: a.qty, arrive: TRANSFER[a.from_dc + '-' + a.to_dc][0] + 1 });
    }
    if (a.type === 'expedite') S.moves.push({ id, sku: a.sku, from: null, to: a.to_dc, qty: a.qty, arrive: AIR_DAYS });
    a.status = 'approved';
    refresh();
  };

  // ---------- views ----------
  const brief = (name, r) => {
    if (r && r.error) return 'error: ' + r.error;
    switch (name) {
      case 'get_network_status': return `${r.at_risk.orders} orders at risk · ${r.exceptions.length} exceptions`;
      case 'simulate_disruption': return `${r.delayed_shipments.length} shipments delayed · ${r.newly_at_risk_totals.orders} orders newly at risk`;
      case 'check_order_risk': return `${r.totals.orders} orders at risk · ${L.money(r.totals.revenue_at_risk_usd)}`;
      case 'find_rebalance_options': return r.options.length ? r.options.map(o => `${o.from_dc} can spare ${L.fmt(o.transferable_qty)}`).join(' · ') : 'no spare stock';
      case 'get_expedite_quote': return `${L.fmt(r.quoted_qty)} units expedited · ${L.money(r.premium_usd)}`;
      case 'log_action': return `${r.action_id} queued for approval`;
      case 'list_customer_orders': return `${r.orders.length} orders`;
      case 'list_inbound_shipments': return `${r.shipments.length} shipments`;
      case 'get_inventory': return `${r.rows.length} rows`;
      default: return 'done';
    }
  };
  const callTool = (name, input, traceEl) => {
    const card = document.createElement('details');
    card.className = 'call';
    card.innerHTML = `<summary><span class="fn">${L.esc(name)}</span> <code>${L.esc(JSON.stringify(input || {}))}</code><span class="st">running…</span></summary><pre></pre>`;
    traceEl.append(card);
    let out;
    try { out = T[name].run(input || {}); } catch (e) { out = { error: e.message }; }
    card.querySelector('.st').textContent = brief(name, out);
    if (out.error) card.classList.add('err');
    card.querySelector('pre').textContent = JSON.stringify(out, null, 2);
    refresh();
    return out;
  };

  const newTurn = (q, label) => {
    const turn = document.createElement('div');
    turn.className = 'turn';
    turn.innerHTML = `<div class="q">${L.esc(q)}</div><div class="who">${L.esc(label)}</div><div class="trace"></div><div class="ans"><p class="note">Working…</p></div>`;
    const thread = $('#tw-thread');
    thread.append(turn);
    turn.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    return { trace: turn.querySelector('.trace'), ans: turn.querySelector('.ans') };
  };

  // ---------- no-LLM playbooks: same tools, fixed plan ----------
  const mitigate = (call, risks, headline) => {
    const groups = new Map();
    for (const r of [...risks].sort((a, b) => (b.key_account - a.key_account) || a.due_day - b.due_day)) {
      const k = r.sku + '|' + r.dc; if (!groups.has(k)) groups.set(k, []); groups.get(k).push(r);
    }
    const acts = [], unresolved = [];
    for (const [k, rs] of groups) {
      const [sku, dc] = k.split('|');
      const need = L.sum(rs.map(r => r.short_qty));
      const reb = call('find_rebalance_options', { sku, to_dc: dc, qty: need, need_by_day: Math.min(...rs.map(r => r.due_day)) });
      const pool = (reb.options || []).map(o => ({ ...o, left: o.transferable_qty }));
      const take = {}, air = { qty: 0, orders: [] }, tOrders = {};
      let quote = null;
      for (const r of rs) {
        let rem = r.short_qty;
        for (const o of pool) {
          if (rem <= 0 || o.arrive_day > r.due_day || o.left <= 0) continue;
          const q = Math.min(rem, o.left); o.left -= q; rem -= q;
          take[o.from_dc] = (take[o.from_dc] || 0) + q; (tOrders[o.from_dc] = tOrders[o.from_dc] || []).push(r.order_id);
        }
        if (rem > 0 && AIR_DAYS <= r.due_day) {
          if (!quote) quote = call('get_expedite_quote', { sku, to_dc: dc, qty: rem });
          const can = Math.min(rem, (quote.available_qty || 0) - air.qty);
          if (can > 0) { air.qty += can; air.orders.push(r.order_id); rem -= can; }
        }
        if (rem > 0) unresolved.push({ ...r, rem });
      }
      for (const [from, q] of Object.entries(take)) {
        const res = call('log_action', { type: 'transfer', title: `Transfer ${L.fmt(q)} ${sku} ${from} → ${dc}`, sku, from_dc: from, to_dc: dc, qty: q, orders_protected: tOrders[from], rationale: 'Spare stock above safety buffer arrives before due date.' });
        if (!res.error) acts.push(`Transfer ${L.fmt(q)} ${sku} from ${from} to ${dc} (${L.money(res.cost_usd)}), protects ${tOrders[from].join(', ')}`);
      }
      if (air.qty) {
        const res = call('log_action', { type: 'expedite', title: `Expedite ${L.fmt(air.qty)} ${sku} to ${dc} by team truck`, sku, to_dc: dc, qty: air.qty, orders_protected: air.orders, rationale: 'No transfer can arrive in time.' });
        if (!res.error) acts.push(`Expedite ${L.fmt(air.qty)} ${sku} to ${dc} (${L.money(res.cost_usd)}), protects ${air.orders.join(', ')}`);
      }
    }
    if (unresolved.length) {
      call('log_action', { type: 'customer', title: `Agree partial ship or new date: ${unresolved.map(u => u.order_id).join(', ')}`, orders_protected: [], rationale: 'No stock can arrive before the due date.' });
      acts.push(`Contact customers on ${unresolved.map(u => `${u.order_id} (${u.customer}, ${L.fmt(u.rem)} short)`).join(', ')} to agree a partial ship or a new date`);
    }
    const t = {
      orders: risks.length, units: L.sum(risks.map(r => r.short_qty)), rev: L.sum(risks.map(r => r.revenue_at_risk_usd)),
      fines: L.sum(risks.map(r => r.otif_fine_usd)), key: risks.filter(r => r.key_account).length,
    };
    if (!risks.length) return `**${headline}: no orders at risk.** No action needed.`;
    const keyTxt = t.key ? `${t.key} ${t.key === 1 ? 'is a key account' : 'are key accounts'} with ${L.money(t.fines)} of OTIF fines exposed` : 'no key accounts affected';
    const lines = [`**${headline}: ${t.orders} order${t.orders === 1 ? '' : 's'} (${L.fmt(t.units)} units, ${L.money(t.rev)} revenue) at risk; ${keyTxt}.**`, '', 'Impact'];
    const bySku = {}; for (const r of risks) bySku[r.sku + ' at ' + r.dc] = (bySku[r.sku + ' at ' + r.dc] || 0) + r.short_qty;
    for (const [k, v] of Object.entries(bySku)) lines.push(`- ${k}: ${L.fmt(v)} units short`);
    lines.push('', 'Actions for approval');
    acts.forEach((a, i) => lines.push(`${i + 1}. ${a}`));
    return lines.join('\n');
  };

  const PLAYBOOKS = {
    storm: { label: 'Ice-storm playbook', q: 'Playbook: Greenville, SC ice storm +9 days', run: call => { call('get_network_status', {}); const r = call('simulate_disruption', { lane: 'GVL', delay_days: 9 }); return mitigate(call, r.orders_newly_at_risk || [], 'Greenville ice storm +9 days'); } },
    carrier: { label: 'Load-rejection playbook', q: 'Playbook: S-4111 rejected load +5 days', run: call => { const r = call('simulate_disruption', { shipment_ids: ['S-4111'], delay_days: 5 }); return mitigate(call, r.orders_newly_at_risk || [], 'S-4111 rejected load +5 days'); } },
    week: { label: 'Next-7-days playbook', q: 'Playbook: orders at risk in the next 7 days', run: call => { call('clear_scenario', {}); const r = call('check_order_risk', { horizon_days: 7 }); return mitigate(call, r.orders_at_risk || [], 'Next 7 days'); } },
  };
  const runPlaybook = id => {
    const pb = PLAYBOOKS[id];
    const { trace, ans } = newTurn(pb.q, 'Playbook mode · fixed plan, no LLM');
    const text = pb.run((n, i) => callTool(n, i, trace));
    ans.innerHTML = L.md(text);
  };

  // ---------- Claude agent ----------
  const history = [];
  let ctl = null;
  const SYS = () => `You are the control tower agent for a mid-size home appliance maker. All data is synthetic. Today is ${L.iso(D0)}; day numbers count from today (day 0).
Network: DCs RNO (Reno), DFW (Dallas), CMH (Columbus). Suppliers and lanes (all US, truckload): Harbor Electronics (GVL, Greenville, SC), Kestrel Appliance (LOU, Louisville, KY), Bluefin Filtration (ELP, El Paso, TX), Delta Coil Works (TOL, Toledo, OH).
Rules:
- Ground every number in a tool result; never invent orders, stock or costs.
- If the user describes a disruption, call simulate_disruption first, then quantify impact.
- Protect key accounts first. Prefer DC-to-DC transfers over expedited team trucks; check each option's arrival day against the order's due day.
- Before proposing a transfer or expedite, check it with find_rebalance_options or get_expedite_quote, then record it with log_action (at most 6 actions). Actions wait for human approval: never say they are done.
- Final answer under 220 words: a one-line bold headline; "Impact" with 2 to 4 "- " bullets; "Actions for approval" as a numbered list with cost and orders protected; one line on residual risk. No tables.`;

  const askAgent = async q => {
    const s = await L.ai();
    if (!s) { $('#tw-note').hidden = false; return; }
    const { trace, ans } = newTurn(q, 'Agent mode · Claude plans the tool calls');
    const tools = Object.entries(T).map(([name, t]) => ({ name, description: t.d, inputSchema: t.s, execute: input => { const out = callTool(name, input, trace); if (out.error) throw new Error(out.error); return out; } }));
    const msgs = history.length ? [{ role: 'user', content: SYS() + '\n\nUSER: ' + history[0].content }, ...history.slice(1), { role: 'user', content: q }] : [{ role: 'user', content: SYS() + '\n\nUSER: ' + q }];
    ctl = new AbortController();
    $('#tw-send').disabled = true; $('#tw-stop').hidden = false;
    try {
      const r = await s(msgs, { tools, signal: ctl.signal, modelTier: 'default', onText: ({ text }) => { ans.innerHTML = L.md(text); } });
      ans.innerHTML = L.md(r.text);
      history.push({ role: 'user', content: q }, { role: 'assistant', content: r.text || '(no answer)' });
    } catch (e) {
      ans.innerHTML = `<p class="note">${L.esc(e && e.name === 'AbortError' ? 'Stopped.' : L.aiErr(e))}</p>`;
    }
    ctl = null; $('#tw-send').disabled = false; $('#tw-stop').hidden = true;
  };

  // ---------- network map ----------
  const mapDraw = () => {
    const svg = $('#tw-map svg'), W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H) return;
    const narrow = W < 560, rs = risksAll();
    const bw = narrow ? W * 0.36 : Math.min(210, W * 0.3), dw = narrow ? W * 0.3 : Math.min(180, W * 0.26), bh = narrow ? 44 : 52;
    const sy = i => 20 + i * ((H - 40 - bh) / (SUP.length - 1));
    const dy = i => 34 + i * ((H - 68 - bh) / (DCS.length - 1));
    const dx = W - dw - 4;
    let g = '';
    const pairs = {};
    for (const s of SHIPS) { const k = s.sup + '>' + s.dest; (pairs[k] = pairs[k] || []).push(s); }
    const maxU = Math.max(...Object.values(pairs).map(a => L.sum(a.map(s => s.qty))));
    for (const [k, list] of Object.entries(pairs)) {
      const [sup, dest] = k.split('>'), si = SUP.findIndex(s => s.id === sup), di = DCS.findIndex(d => d.id === dest);
      const x1 = 4 + bw, y1 = sy(si) + bh / 2, x2 = dx, y2 = dy(di) + bh / 2, mx = (x1 + x2) / 2;
      const late = list.some(s => S.delay[s.id] || /hold|delay/i.test(s.status));
      const w = 1.5 + 6 * L.sum(list.map(s => s.qty)) / maxU;
      g += `<path d="M${x1} ${y1} C${mx} ${y1} ${mx} ${y2} ${x2} ${y2}" fill="none" style="stroke:${late ? 'var(--red)' : 'var(--slate)'}" stroke-width="${w.toFixed(1)}" opacity="${late ? 0.9 : 0.45}" ${late ? 'stroke-dasharray="7 5"' : ''}/>`;
    }
    for (const m of S.moves.filter(m => m.from)) {
      const a = DCS.findIndex(d => d.id === m.from), b = DCS.findIndex(d => d.id === m.to);
      const x = dx + dw, y1 = dy(a) + bh / 2, y2 = dy(b) + bh / 2;
      g += `<path d="M${x} ${y1} C${x + 34} ${y1} ${x + 34} ${y2} ${x} ${y2}" fill="none" style="stroke:var(--ink)" stroke-width="2" stroke-dasharray="3 4"/>`;
    }
    SUP.forEach((s, i) => {
      const y = sy(i), hot = SHIPS.some(x => x.sup === s.id && S.delay[x.id]);
      g += `<rect x="4" y="${y}" width="${bw}" height="${bh}" rx="6" style="fill:var(--card);stroke:${hot ? 'var(--red)' : 'var(--line)'}" stroke-width="${hot ? 2 : 1}"/>`;
      g += `<text x="16" y="${y + (narrow ? 19 : 22)}" class="nn">${L.esc(narrow ? s.name.split(' ')[0] : s.name)}</text>`;
      g += `<text x="16" y="${y + (narrow ? 35 : 40)}" class="ns">${L.esc(narrow ? s.lane : s.site + ' · ' + s.lane)}</text>`;
    });
    DCS.forEach((d, i) => {
      const y = dy(i), n = rs.filter(r => r.dc === d.id).length;
      g += `<rect x="${dx}" y="${y}" width="${dw}" height="${bh}" rx="6" style="fill:${n ? 'var(--red)' : 'var(--ink)'}"/>`;
      g += `<text x="${dx + 12}" y="${y + (narrow ? 19 : 22)}" class="nn inv">${L.esc(d.name)}</text>`;
      g += `<text x="${dx + 12}" y="${y + (narrow ? 35 : 40)}" class="ns inv">${n ? n + ' order' + (n > 1 ? 's' : '') + ' at risk' : 'On track'}</text>`;
    });
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = g;
  };

  const refresh = () => {
    const rs = risksAll(), t = totals(rs);
    $('#tw-title').textContent = S.scenario
      ? `${S.scenario.label}: ${t.orders} order${t.orders === 1 ? '' : 's'} and ${L.money(t.revenue_at_risk_usd)} of revenue at risk`
      : t.orders ? `${t.orders} order${t.orders > 1 ? 's' : ''} at risk in the next 21 days on the baseline plan` : 'No orders at risk in the next 21 days';
    $('#tw-scn').innerHTML = S.scenario ? `What-if active: <b>${L.esc(S.scenario.label)}</b> <button class="link" id="tw-clear">Clear</button>` : 'Baseline plan, no what-if active';
    $('#tw-kpis').innerHTML = [
      ['Orders at risk', String(t.orders), `${t.key_account_orders} key-account`],
      ['Revenue at risk', L.money(t.revenue_at_risk_usd), `${L.fmt(t.units_short)} units short`],
      ['OTIF fines exposed', L.money(t.otif_fines_usd), 'retailer compliance'],
      ['Actions approved', String(S.actions.filter(a => a.status === 'approved').length), `${S.actions.filter(a => a.status === 'pending').length} waiting`],
    ].map(([l, v, d]) => `<div class="kpi"><div class="l">${l}</div><div class="v">${L.esc(v)}</div><div class="d">${L.esc(d)}</div></div>`).join('');
    $('#tw-risk').innerHTML = rs.length ? rs.map(r => `<tr><td><b>${r.id}</b></td><td>${L.esc(r.customer)}${r.key ? ' <span class="pill">key</span>' : ''}</td><td>${r.sku}</td><td>${r.dc}</td><td class="n nw">${dlabel(r.due)}</td><td class="n">${L.fmt(r.short)}</td><td class="n">${L.money(r.short * price(r.sku))}</td></tr>`).join('') : '<tr><td colspan="7" class="empty">Nothing at risk. Try a what-if from the alerts above.</td></tr>';
    $('#tw-ships').innerHTML = SHIPS.map(s => `<tr${S.delay[s.id] ? ' class="late"' : ''}><td><b>${s.id}</b></td><td>${L.esc(SUP.find(x => x.id === s.sup).name)}</td><td>${s.sku}</td><td class="n">${L.fmt(s.qty)}</td><td>${s.dest}</td><td class="n nw">${dlabel(etaOf(s))}${S.delay[s.id] ? ` <span class="flag">+${S.delay[s.id]}d</span>` : ''}</td><td>${L.esc(s.status)}</td></tr>`).join('');
    $('#tw-acts').innerHTML = S.actions.length ? S.actions.slice().reverse().map(a => `<div class="act ${a.status}">
      <div><b>${a.id} · ${L.esc(a.title)}</b><div class="sub">${L.esc(a.rationale || '')}${a.orders_protected && a.orders_protected.length ? ' Protects ' + L.esc(a.orders_protected.join(', ')) + '.' : ''}${a.cost_usd != null ? ' Cost ' + L.money(a.cost_usd) + '.' : ''}${a.note ? ' ' + L.esc(a.note) : ''}</div></div>
      ${a.status === 'pending' ? `<div class="btns"><button class="btn sm pri" data-ok="${a.id}">Approve</button><button class="btn sm" data-no="${a.id}">Reject</button></div>` : `<span class="pill">${a.status}${a.status === 'approved' && /customer|supplier/.test(a.type) ? ' · demo, nothing sent' : ''}</span>`}
    </div>`).join('') : '<p class="empty">The agent or a playbook proposes actions here. Nothing moves until you approve it.</p>';
    mapDraw();
  };

  let inited = false;
  L.initTower = () => {
    if (inited) { refresh(); return; }
    inited = true;
    $('#tw-alerts').innerHTML = ALERTS.map(a => `<div class="alert"><div><span class="tag">${a.tag}</span> ${L.esc(a.text)}</div><div class="btns"><button class="btn sm pri" data-ai-only data-ask="${a.id}">Ask the agent</button><button class="btn sm" data-pb="${a.id}">Run playbook</button></div></div>`).join('');
    const mapObserver = new ResizeObserver(mapDraw);
    mapObserver.observe($('#tw-map svg'));
    L.observers.push(mapObserver);
    refresh();
    L.paintAI();
    $('#tw-alerts').addEventListener('click', e => {
      const a = e.target.closest('[data-ask]'), p = e.target.closest('[data-pb]');
      if (a) { const al = ALERTS.find(x => x.id === a.dataset.ask); $('#tw-q').value = al.prompt; askAgent(al.prompt); }
      if (p) runPlaybook(p.dataset.pb);
    });
    $('#tw-form').addEventListener('submit', e => { e.preventDefault(); const q = $('#tw-q').value.trim(); if (q) askAgent(q); });
    $('#tw-q').addEventListener('keydown', e => { if (e.key === 'Enter' && (e.metaKey || e.ctrlKey)) $('#tw-form').requestSubmit(); });
    $('#tw-stop').addEventListener('click', () => ctl && ctl.abort());
    $('#tw-scn').addEventListener('click', e => { if (e.target.id === 'tw-clear') { T.clear_scenario.run(); refresh(); } });
    $('#tw-acts').addEventListener('click', e => { const ok = e.target.closest('[data-ok]'), no = e.target.closest('[data-no]'); if (ok) approve(ok.dataset.ok, true); if (no) approve(no.dataset.no, false); });
    $('#tw-reset').addEventListener('click', () => { S.delay = {}; S.scenario = null; S.moves = []; S.actions = []; S.seq = 1; history.length = 0; $('#tw-thread').innerHTML = ''; refresh(); });
    $('#tw-pbs').addEventListener('click', e => { const b = e.target.closest('[data-pb]'); if (b) runPlaybook(b.dataset.pb); });
  };
}
