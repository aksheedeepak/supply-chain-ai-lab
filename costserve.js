// Cost-to-serve optimizer: rebuilds, on synthetic data, a distribution network redesign
// (live stock visibility + customer-to-DC realignment + load consolidation) and its trade-off with OTIF.
{
  const L = window.LAB;
  const $ = L.$;
  const DCS = [
    { id: 'RNO', name: 'Reno, NV', lat: 39.53, lon: -119.81 },
    { id: 'DFW', name: 'Dallas, TX', lat: 32.78, lon: -96.8 },
    { id: 'CMH', name: 'Columbus, OH', lat: 39.96, lon: -83.0 },
  ];
  // [metro, lat, lon, pallets per week, delivery window in days, DC assigned today]
  const CUST0 = [
    ['Seattle, WA', 47.61, -122.33, 150, 4, 'RNO'], ['Portland, OR', 45.52, -122.68, 90, 4, 'RNO'], ['Sacramento, CA', 38.58, -121.49, 80, 3, 'RNO'],
    ['Los Angeles, CA', 34.05, -118.24, 260, 3, 'RNO'], ['San Diego, CA', 32.72, -117.16, 90, 4, 'RNO'], ['Phoenix, AZ', 33.45, -112.07, 140, 4, 'RNO'],
    ['Las Vegas, NV', 36.17, -115.14, 70, 3, 'RNO'], ['Salt Lake City, UT', 40.76, -111.89, 60, 4, 'DFW'], ['Denver, CO', 39.74, -104.99, 120, 4, 'CMH'],
    ['Albuquerque, NM', 35.08, -106.65, 40, 5, 'DFW'], ['Houston, TX', 29.76, -95.37, 210, 3, 'DFW'], ['San Antonio, TX', 29.42, -98.49, 110, 3, 'DFW'],
    ['Oklahoma City, OK', 35.47, -97.52, 60, 4, 'DFW'], ['Kansas City, MO', 39.1, -94.58, 80, 4, 'CMH'], ['Minneapolis, MN', 44.98, -93.27, 110, 4, 'DFW'],
    ['Chicago, IL', 41.88, -87.63, 240, 3, 'CMH'], ['St. Louis, MO', 38.63, -90.2, 90, 3, 'CMH'], ['Nashville, TN', 36.16, -86.78, 90, 4, 'DFW'],
    ['Atlanta, GA', 33.75, -84.39, 190, 3, 'DFW'], ['Charlotte, NC', 35.23, -80.84, 100, 4, 'CMH'], ['Orlando, FL', 28.54, -81.38, 130, 5, 'CMH'],
    ['Detroit, MI', 42.33, -83.05, 110, 3, 'CMH'], ['Philadelphia, PA', 39.95, -75.17, 150, 3, 'CMH'], ['New York, NY', 40.71, -74.01, 280, 3, 'CMH'],
    ['Boston, MA', 42.36, -71.06, 130, 4, 'CMH'],
  ].map(([name, lat, lon, pal, win, home]) => ({ name, lat, lon, pal, win: win + 1, home }));
  const CUST = CUST0;

  const PER_TRUCK = 26, RATE = 2.65, CO2 = 1.61, DAYS = 5, WEEKS = 52, FULL = 0.85;
  const IMB_TODAY = 0.24, IMB_VIS = 0.04, TRANSFER_DAYS = 2; // share of demand the assigned DC can't fill from its own stock
  const st = { view: 'after', realign: true, visible: true, k: 3, windows: true };

  const miles = (a, b) => {
    const r = Math.PI / 180, dLat = (b.lat - a.lat) * r, dLon = (b.lon - a.lon) * r;
    const h = Math.sin(dLat / 2) ** 2 + Math.cos(a.lat * r) * Math.cos(b.lat * r) * Math.sin(dLon / 2) ** 2;
    return 3959 * 2 * Math.asin(Math.sqrt(h)) * 1.18; // great circle × road circuity
  };
  const dc = id => DCS.find(d => d.id === id);
  const transit = mi => Math.ceil(mi / 500) + 1; // driving days + one day to pick and load

  // one scenario: { realign, visible, k, windows }
  const run = sc => {
    const lanes = [], transfers = {}; let onTime = 0, total = 0;
    for (const c of CUST) {
      const ranked = [...DCS].sort((a, b) => miles(a, c) - miles(b, c));
      const home = sc.realign ? ranked[0] : dc(c.home);
      const imb = sc.visible ? IMB_VIS : IMB_TODAY; // with live visibility, replenishment positions stock where the demand is
      const viaTransfer = c.pal * imb, own = c.pal - viaTransfer;
      const mHome = miles(home, c);
      const k = sc.windows ? Math.max(1, Math.min(sc.k, c.win - transit(mHome))) : sc.k;
      lanes.push({ c, from: home, pal: c.pal, mi: mHome, k }); // outbound carries own stock plus transferred-in units
      if (viaTransfer > 0) {
        const src = DCS.filter(d => d !== home).sort((a, b) => miles(a, home) - miles(b, home))[0];
        const key = src.id + '>' + home.id; transfers[key] = (transfers[key] || 0) + viaTransfer;
      }
      // on time if the consolidation wait plus transit fits the customer's delivery window; a transfer adds TRANSFER_DAYS
      const ok = extra => (k - 1) / 2 + transit(mHome) + extra <= c.win;
      onTime += own * ok(0) + viaTransfer * ok(TRANSFER_DAYS);
      total += c.pal;
    }
    let outMiles = 0, outTrucks = 0, fullTrucks = 0;
    for (const l of lanes) {
      const ships = Math.max(1, Math.round(DAYS / l.k)), per = l.pal / ships;
      const fullN = Math.floor(per / PER_TRUCK + 1e-9), rem = per - fullN * PER_TRUCK, part = rem > 1e-6 ? 1 : 0;
      const trucks = fullN + part, full = fullN + (part && rem / PER_TRUCK >= FULL ? 1 : 0);
      l.fill = per / (trucks * PER_TRUCK); l.trucks = trucks * ships; l.truckMiles = l.trucks * l.mi;
      outMiles += l.truckMiles; outTrucks += l.trucks; fullTrucks += full * ships;
    }
    let trMiles = 0, trTrucks = 0; const trList = [];
    for (const [k, pal] of Object.entries(transfers)) {
      const [a, b] = k.split('>'), mi = miles(dc(a), dc(b)), trucks = Math.ceil(pal / PER_TRUCK);
      trMiles += trucks * mi; trTrucks += trucks; fullTrucks += trucks; trList.push({ from: a, to: b, pal, trucks, mi });
    }
    const wk = { outMiles, trMiles, miles: outMiles + trMiles, trucks: outTrucks + trTrucks, full: fullTrucks / (outTrucks + trTrucks) };
    return {
      lanes, trList, otif: onTime / total, full: wk.full,
      year: { trMiles: wk.trMiles * WEEKS, miles: wk.miles * WEEKS, cost: wk.miles * RATE * WEEKS, co2: wk.miles * CO2 * WEEKS / 1000, trucks: wk.trucks * WEEKS },
    };
  };

  let B = null, A = null, inited = false;
  const pctChange = (a, b) => (a ? (b - a) / a : 0);

  const render = () => {
    B = run({ realign: false, visible: false, k: 1, windows: true });
    A = run(st);
    const cut = -pctChange(B.year.trMiles, A.year.trMiles);
    $('#cs-title').textContent = `Shipping from live stock and consolidating loads cuts transfer miles ${L.pct(cut, 0)} and fills ${L.pct(A.full, 0)} of trucks, with OTIF at ${L.pct(A.otif, 0)}`;
    const kpi = (l, b, a, f, good) => {
      const d = a - b, better = good === 'down' ? d < 0 : d > 0;
      return `<div class="kpi"><div class="l">${l}</div><div class="v">${L.esc(f(a))}</div><div class="d"><span class="${Math.abs(d) < 1e-9 ? '' : better ? 'goodv' : 'badv'}">${L.esc(f(b))} today</span></div></div>`;
    };
    $('#cs-kpis').innerHTML = [
      kpi('Transfer miles a year', B.year.trMiles, A.year.trMiles, v => L.compact(v), 'down'),
      kpi('Freight cost a year', B.year.cost, A.year.cost, L.money, 'down'),
      kpi('Full truckloads', B.full, A.full, v => L.pct(v, 0), 'up'),
      kpi('OTIF', B.otif, A.otif, v => L.pct(v, 0), 'up'),
    ].join('');
    const rows = [
      ['Transfer miles', B.year.trMiles, A.year.trMiles, L.compact], ['Total truck miles', B.year.miles, A.year.miles, L.compact],
      ['Truck trips', B.year.trucks, A.year.trucks, L.compact], ['Freight cost', B.year.cost, A.year.cost, L.money], ['CO₂, tonnes (approx.)', B.year.co2, A.year.co2, v => L.fmt(v)],
    ];
    $('#cs-bars').innerHTML = rows.map(([n, b, a, f]) => {
      const mx = Math.max(a, b) || 1;
      return `<div class="cmp"><span>${n}</span><div class="bars"><div><i style="width:${(b / mx * 72).toFixed(1)}%"></i><em>${L.esc(f(b))}</em></div><div><b style="width:${(a / mx * 72).toFixed(1)}%"></b><em>${L.esc(f(a))}</em></div></div><strong class="${a <= b ? 'goodv' : 'badv'}">${L.spct(pctChange(b, a), 0)}</strong></div>`;
    }).join('');
    const moved = CUST.filter(c => [...DCS].sort((a, b) => miles(a, c) - miles(b, c))[0].id !== c.home);
    $('#cs-moves').innerHTML = st.realign ? moved.map(c => {
      const best = [...DCS].sort((a, b) => miles(a, c) - miles(b, c))[0];
      return `<tr><td>${L.esc(c.name)}</td><td>${c.home}</td><td>${best.id}</td><td class="n">${L.fmt(miles(dc(c.home), c))}</td><td class="n">${L.fmt(miles(best, c))}</td><td class="n">${L.fmt(c.pal)}</td></tr>`;
    }).join('') : '<tr><td colspan="6" class="empty">Turn on realignment to see which customers move.</td></tr>';
    $('#cs-auto').innerHTML = L.md(auto(moved));
    drawMap();
  };

  const auto = moved => [
    `**Three changes, measured separately:**`,
    `- **Live stock visibility**: replenishment positions stock using live stock and demand signals, so the units that must wait on a DC-to-DC transfer fall from ${L.pct(IMB_TODAY, 0)} to ${L.pct(IMB_VIS, 0)} of demand.`,
    `- **Realignment**: ${moved.length} customers (${moved.map(c => c.name.split(',')[0]).join(', ')}) move to their nearest DC.`,
    `- **Consolidation**: shipping every ${st.k} business day${st.k > 1 ? 's' : ''} instead of daily fills trucks${st.windows ? ', capped by each customer’s delivery window so OTIF holds' : '; with delivery windows ignored, some customers receive late'}.`,
    `Net: transfer miles ${L.spct(pctChange(B.year.trMiles, A.year.trMiles), 0)}, freight cost ${L.spct(pctChange(B.year.cost, A.year.cost), 0)}, full truckloads ${L.pct(B.full, 0)} → ${L.pct(A.full, 0)}, OTIF ${L.pct(B.otif, 0)} → ${L.pct(A.otif, 0)}.`,
  ].join('\n');

  // ---------- map: points placed by latitude/longitude ----------
  const drawMap = () => {
    const svg = $('#cs-map svg'), W = svg.clientWidth, H = svg.clientHeight;
    if (!W || !H || !A) return;
    const R = st.view === 'after' ? A : B, narrow = W < 560;
    const lon0 = -125, lon1 = -69, lat0 = 26, lat1 = 49.5, k = Math.cos(38 * Math.PI / 180);
    const sx = (W - 24) / ((lon1 - lon0) * k), sy = (H - 24) / (lat1 - lat0), s = Math.min(sx, sy);
    const ox = (W - (lon1 - lon0) * k * s) / 2, oy = (H - (lat1 - lat0) * s) / 2;
    const P = p => [ox + (p.lon - lon0) * k * s, oy + (lat1 - p.lat) * s];
    let g = '';
    for (let la = 30; la <= 45; la += 5) { const y = P({ lat: la, lon: lon0 })[1]; g += `<line x1="0" x2="${W}" y1="${y}" y2="${y}" style="stroke:var(--line)" stroke-dasharray="2 6"/>`; }
    for (const l of R.lanes) {
      const [x1, y1] = P(l.from), [x2, y2] = P(l.c);
      g += `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" style="stroke:var(--slate)" stroke-width="${(0.6 + l.pal / 70).toFixed(1)}" opacity="0.55"/>`;
    }
    for (const t of R.trList) {
      const [x1, y1] = P(dc(t.from)), [x2, y2] = P(dc(t.to)), mx = (x1 + x2) / 2, my = (y1 + y2) / 2 - 40;
      g += `<path d="M${x1} ${y1} Q${mx} ${my} ${x2} ${y2}" fill="none" style="stroke:var(--red)" stroke-width="${(1.5 + t.pal / 40).toFixed(1)}" stroke-dasharray="7 5"/>`;
    }
    const big = new Set(['Los Angeles, CA', 'New York, NY', 'Chicago, IL', 'Houston, TX', 'Atlanta, GA', 'Seattle, WA', 'Denver, CO', 'Minneapolis, MN', 'Phoenix, AZ', 'Boston, MA']);
    for (const c of CUST) {
      const [x, y] = P(c), r = 2.5 + Math.sqrt(c.pal) / 3;
      g += `<circle cx="${x}" cy="${y}" r="${r.toFixed(1)}" style="fill:var(--card);stroke:var(--slate)" stroke-width="1.5"/>`;
      if (!narrow && big.has(c.name)) g += `<text x="${x + r + 3}" y="${y + 4}" class="ns">${L.esc(c.name.split(',')[0])}</text>`;
    }
    for (const d of DCS) {
      const [x, y] = P(d);
      g += `<rect x="${x - 8}" y="${y - 8}" width="16" height="16" style="fill:var(--ink)"/><text x="${x}" y="${y - 13}" text-anchor="middle" class="nn">${d.id}</text>`;
    }
    svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
    svg.innerHTML = g;
  };

  const ask = async q => {
    const ans = $('#cs-ans'), s = await L.ai();
    if (!s) { ans.innerHTML = '<p class="note">Live AI is off here, so the rules summary answers instead.</p>'; return; }
    const pack = R => ({ transfer_miles_per_year: Math.round(R.year.trMiles), truck_miles_per_year: Math.round(R.year.miles), freight_cost_per_year: Math.round(R.year.cost), co2_tonnes_per_year: Math.round(R.year.co2), full_truckload_share: +R.full.toFixed(3), otif: +R.otif.toFixed(3), transfers: R.trList.map(t => ({ from: t.from, to: t.to, pallets_per_week: Math.round(t.pal) })) });
    const data = {
      assumptions: { pallets_per_truck: PER_TRUCK, cost_per_truck_mile: RATE, co2_kg_per_truck_mile: CO2, full_truck_threshold: FULL, transfer_share_today: IMB_TODAY, transfer_share_with_visibility: IMB_VIS },
      settings: st, today: pack(B), redesigned: pack(A),
      customers: CUST.map(c => ({ metro: c.name, pallets_per_week: c.pal, delivery_window_days: c.win, dc_today: c.home, nearest_dc: [...DCS].sort((a, b) => miles(a, c) - miles(b, c))[0].id })),
    };
    ans.innerHTML = '<p class="note">Thinking…</p>';
    const btn = $('#cs-ask'); btn.disabled = true;
    try {
      await s(`You are a logistics analyst reviewing a distribution network redesign for a consumer appliance maker (synthetic data, US network). Use only the JSON. Quote numbers. Under 170 words, short paragraphs or "- " bullets, no tables. End with one next step.\n\nDATA:\n${JSON.stringify(data)}\n\nQUESTION: ${q}`, { modelTier: 'default', onText: ({ text }) => { ans.innerHTML = L.md(text); } });
    } catch (e) { ans.innerHTML = `<p class="note">${L.esc(L.aiErr(e))}</p>`; }
    btn.disabled = false;
  };

  L.initCost = () => {
    if (inited) { render(); return; }
    inited = true;
    const mapObserver = new ResizeObserver(drawMap);
    mapObserver.observe($('#cs-map svg'));
    L.observers.push(mapObserver);
    render();
    $('#cs-ctrl').addEventListener('change', e => {
      const t = e.target;
      if (t.id === 'cs-realign') st.realign = t.checked;
      if (t.id === 'cs-visible') st.visible = t.checked;
      if (t.id === 'cs-windows') st.windows = t.checked;
      if (t.id === 'cs-k') st.k = +t.value;
      render();
    });
    $('#cs-k').addEventListener('input', e => { st.k = +e.target.value; $('#cs-kv').textContent = e.target.value; render(); });
    $('#cs-view').addEventListener('click', e => { const b = e.target.closest('[data-v]'); if (!b) return; st.view = b.dataset.v; for (const x of L.$$('#cs-view .chip')) x.setAttribute('aria-pressed', x === b); drawMap(); });
    $('#cs-ask').addEventListener('click', () => { const q = $('#cs-q').value.trim(); if (q) ask(q); });
    $('#cs-quick').addEventListener('click', e => { const b = e.target.closest('button'); if (b) { $('#cs-q').value = b.textContent; ask(b.textContent); } });
  };
}
