// Hash router: one link per tool (#forecast, #inventory, #control-tower, #procurement, #value-model)
{
  const L = window.LAB;
  const VIEWS = { overview: null, forecast: 'initForecast', inventory: 'initInventory', 'control-tower': 'initTower', procurement: 'initProcure', 'value-model': 'initValue', 'cost-to-serve': 'initCost', 'how-i-deploy': 'initPlaybook', about: null };
  const show = () => {
    const h = location.hash.replace('#', '');
    const id = h in VIEWS ? h : 'overview';
    for (const v of L.$$('.view')) v.hidden = v.id !== 'v-' + id;
    for (const a of L.$$('.tabs a')) if (a.getAttribute('href') === '#' + id) a.setAttribute('aria-current', 'page'); else a.removeAttribute('aria-current');
    const fn = VIEWS[id];
    if (fn && L[fn]) { try { L[fn](); } catch (e) { console.error(e); } }
    L.paintAI();
    if (h && h in VIEWS) window.scrollTo({ top: 0 });
    const cur = L.$('.tabs a[aria-current]');
    if (cur) cur.scrollIntoView({ block: 'nearest', inline: 'nearest' });
  };
  window.addEventListener('hashchange', show);
  show();
  L.ai(); // start looking for Claude; tools work without it
}
