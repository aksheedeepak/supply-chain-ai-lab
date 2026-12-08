// Synthetic company shared by every tool: a mid-size maker of home air and climate appliances.
// Nothing here is real data. Dates are anchored to the viewer's today so the scenario never goes stale.
{
  const L = window.LAB;
  const norm = a => { const m = L.mean(a); return a.map(v => v / m); };
  const PROFILES = {
    wildfire: norm([0.85, 0.8, 0.85, 0.9, 0.95, 1, 1.15, 1.35, 1.4, 1.1, 0.9, 0.95]),
    filters: norm([1, 0.95, 1, 1, 1, 1, 1.05, 1.15, 1.15, 1, 0.95, 1.05]),
    winter: norm([1.5, 1.25, 0.9, 0.7, 0.6, 0.55, 0.55, 0.65, 0.85, 1.15, 1.45, 1.6]),
    heater: norm([1.7, 1.3, 0.8, 0.5, 0.35, 0.3, 0.3, 0.4, 0.7, 1.2, 1.75, 2]),
    summer: norm([0.4, 0.45, 0.7, 1, 1.4, 1.8, 1.9, 1.6, 1, 0.6, 0.4, 0.4]),
    humid: norm([0.6, 0.6, 0.75, 0.95, 1.2, 1.45, 1.55, 1.45, 1.15, 0.85, 0.65, 0.6]),
  };

  // price = net selling price to retailers; cost = landed unit cost; lt = supplier lead time in months
  L.SKUS = [
    { sku: 'AP-200', name: 'Air purifier, compact', cost: 58, price: 89, base: 4200, trend: 0.006, prof: 'wildfire', noise: 0.08, lt: 1.5, ltsd: 0.3, supplier: 'Harbor Electronics' },
    { sku: 'AP-400', name: 'Air purifier, large room', cost: 112, price: 179, base: 2600, trend: 0.01, prof: 'wildfire', noise: 0.1, lt: 1.5, ltsd: 0.3, supplier: 'Harbor Electronics' },
    { sku: 'FP-2', name: 'HEPA filter, 2-pack', cost: 9.5, price: 21, base: 15000, trend: 0.012, prof: 'filters', noise: 0.06, lt: 0.75, ltsd: 0.1, supplier: 'Bluefin Filtration' },
    { sku: 'FP-4', name: 'HEPA filter, 4-pack', cost: 17, price: 38, base: 6200, trend: 0.015, prof: 'filters', noise: 0.07, lt: 0.75, ltsd: 0.1, supplier: 'Bluefin Filtration' },
    { sku: 'H-10', name: 'Ultrasonic humidifier', cost: 21, price: 34, base: 3100, trend: -0.002, prof: 'winter', noise: 0.12, lt: 2, ltsd: 0.4, supplier: 'Harbor Electronics' },
    { sku: 'HT-5', name: 'Ceramic space heater', cost: 26, price: 45, base: 2800, trend: 0, prof: 'heater', noise: 0.14, lt: 2, ltsd: 0.5, supplier: 'Kestrel Appliance' },
    { sku: 'F-30', name: 'Tower fan', cost: 24, price: 52, base: 3600, trend: 0.004, prof: 'summer', noise: 0.1, lt: 1.5, ltsd: 0.3, supplier: 'Kestrel Appliance' },
    { sku: 'D-20', name: 'Dehumidifier, 20 pint', cost: 74, price: 129, base: 1500, trend: 0.008, prof: 'humid', noise: 0.15, lt: 2.5, ltsd: 0.6, supplier: 'Delta Coil Works' },
  ];

  const t0 = L.today();
  const end = new Date(t0.getFullYear(), t0.getMonth() - 1, 1); // last complete month
  L.HIST_MONTHS = Array.from({ length: 36 }, (_, i) => new Date(end.getFullYear(), end.getMonth() - 35 + i, 1));

  for (const s of L.SKUS) {
    const r = L.rng(L.hash(s.sku));
    s.history = L.HIST_MONTHS.map((d, t) =>
      Math.max(0, Math.round(s.base * (1 + s.trend) ** t * PROFILES[s.prof][d.getMonth()] * (1 + s.noise * L.gauss(r)))));
  }
  // one known demand event the copilot can talk about
  const spike = L.SKUS.find(s => s.sku === 'AP-400');
  spike.history[20] = Math.round(spike.history[20] * 1.5);
  L.EVENTS = [{ sku: 'AP-400', month: L.mlabel(L.HIST_MONTHS[20]), note: 'Regional wildfire smoke event drove a one-off surge (+50%).' }];

  L.skuBy = id => L.SKUS.find(s => s.sku === id);
}
