window.LAB = window.LAB || {};
{
  const L = window.LAB;

  // ---------- basics ----------
  L.$ = (s, r = document) => r.querySelector(s);
  L.$$ = (s, r = document) => [...r.querySelectorAll(s)];
  L.esc = s => String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
  L.sum = a => a.reduce((s, v) => s + v, 0);
  L.mean = a => (a.length ? L.sum(a) / a.length : 0);
  L.sd = a => { const m = L.mean(a); return Math.sqrt(L.sum(a.map(v => (v - m) ** 2)) / Math.max(1, a.length - 1)); };
  L.clamp = (v, a, b) => Math.min(b, Math.max(a, v));

  // seeded random so the synthetic company is identical on every load
  L.rng = seed => () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
  L.gauss = r => { let u = 0, v = 0; while (!u) u = r(); while (!v) v = r(); return Math.sqrt(-2 * Math.log(u)) * Math.cos(2 * Math.PI * v); };
  L.hash = s => [...String(s)].reduce((a, c) => (a * 31 + c.charCodeAt(0)) | 0, 7);

  // ---------- formatting ----------
  L.fmt = (n, d = 0) => (Number.isFinite(n) ? n.toLocaleString('en-US', { maximumFractionDigits: d, minimumFractionDigits: d }) : '–');
  L.money = n => {
    if (!Number.isFinite(n)) return '–';
    const a = Math.abs(n), s = n < 0 ? '−' : '';
    if (a >= 1e9) return s + '$' + (a / 1e9).toFixed(2) + 'B';
    if (a >= 1e6) return s + '$' + (a / 1e6).toFixed(a >= 1e7 ? 1 : 2) + 'M';
    if (a >= 1e3) return s + '$' + (a / 1e3).toFixed(a >= 1e4 ? 0 : 1) + 'k';
    return s + '$' + a.toFixed(0);
  };
  L.pct = (x, d = 1) => (Number.isFinite(x) ? (x * 100).toFixed(d) + '%' : '–');
  L.spct = (x, d = 1) => { if (!Number.isFinite(x)) return '–'; const t = (x * 100).toFixed(d); return +t === 0 ? (0).toFixed(d) + '%' : (x > 0 ? '+' : '') + t + '%'; };
  L.compact = v => (Math.abs(v) >= 1e6 ? (v / 1e6).toFixed(Math.abs(v) >= 1e7 ? 0 : 1) + 'M' : Math.abs(v) >= 1e3 ? (v / 1e3).toFixed(Math.abs(v) >= 1e4 ? 0 : 1) + 'k' : String(Math.round(v)));

  // ---------- dates (always local) ----------
  L.MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];
  L.today = () => { const d = new Date(); d.setHours(0, 0, 0, 0); return d; };
  L.addDays = (d, n) => { const x = new Date(d); x.setDate(x.getDate() + n); return x; };
  L.iso = d => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
  L.usDate = iso => { const [y, m, d] = String(iso).split('-'); return d ? `${+m}/${+d}/${y}` : iso; };
  L.short = d => `${L.MONTHS[d.getMonth()]} ${d.getDate()}`;
  L.mlabel = d => `${L.MONTHS[d.getMonth()]} ${String(d.getFullYear()).slice(2)}`;

  // ---------- statistics ----------
  L.ncdf = x => {
    const t = 1 / (1 + 0.2316419 * Math.abs(x));
    const d = 0.3989423 * Math.exp(-x * x / 2);
    const p = d * t * (0.3193815 + t * (-0.3565638 + t * (1.781478 + t * (-1.821256 + t * 1.330274))));
    return x > 0 ? 1 - p : p;
  };
  L.ninv = p => { // Acklam's rational approximation
    p = L.clamp(p, 1e-6, 1 - 1e-6);
    const a = [-39.69683028665376, 220.9460984245205, -275.9285104469687, 138.357751867269, -30.66479806614716, 2.506628277459239];
    const b = [-54.47609879822406, 161.5858368580409, -155.6989798598866, 66.80131188771972, -13.28068155288572];
    const c = [-0.007784894002430293, -0.3223964580411365, -2.400758277161838, -2.549732539343734, 4.374664141464968, 2.938163982698783];
    const d = [0.007784695709041462, 0.3224671290700398, 2.445134137142996, 3.754408661907416];
    const lo = 0.02425;
    if (p < lo) { const q = Math.sqrt(-2 * Math.log(p)); return (((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    if (p > 1 - lo) { const q = Math.sqrt(-2 * Math.log(1 - p)); return -(((((c[0] * q + c[1]) * q + c[2]) * q + c[3]) * q + c[4]) * q + c[5]) / ((((d[0] * q + d[1]) * q + d[2]) * q + d[3]) * q + 1); }
    const q = p - 0.5, r = q * q;
    return (((((a[0] * r + a[1]) * r + a[2]) * r + a[3]) * r + a[4]) * r + a[5]) * q / (((((b[0] * r + b[1]) * r + b[2]) * r + b[3]) * r + b[4]) * r + 1);
  };

  // ---------- live AI (Claude through the artifact runtime) ----------
  L.aiState = 'checking';
  let samplePromise = null;
  L.paintAI = () => {
    const txt = { checking: 'Checking for live AI…', on: 'Live AI on · Claude', off: 'Live AI off · rules mode' }[L.aiState];
    for (const el of L.$$('[data-ai-chip]')) { el.dataset.state = L.aiState; el.textContent = txt; }
    for (const el of L.$$('[data-ai-only]')) el.disabled = L.aiState === 'off';
    for (const el of L.$$('[data-ai-note]')) el.hidden = L.aiState !== 'off';
    document.dispatchEvent(new CustomEvent('ai-state'));
  };
  // Self-hosted (e.g. Vercel): same interface as the artifact runtime's `sample`, backed by /api/claude.
  // The browser runs the tool loop; the server holds the API key and forwards one turn at a time.
  const proxySample = () => {
    const turn = async (body, signal) => {
      const r = await fetch('api/claude', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body), signal });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw Object.assign(new Error(j.error || 'HTTP ' + r.status), { code: r.status === 429 ? 'rate_limited' : 'proxy_error' });
      return j;
    };
    const run = async (input, opts = {}) => {
      const messages = typeof input === 'string' ? [{ role: 'user', content: input }] : input.map(m => ({ role: m.role, content: m.content }));
      const tools = (opts.tools || []).map(t => ({ name: t.name, description: t.description, input_schema: t.inputSchema || { type: 'object', properties: {} } }));
      for (let i = 0; i < 16; i++) {
        const res = await turn({ messages, tools, tier: opts.modelTier }, opts.signal);
        messages.push({ role: 'assistant', content: res.content });
        const text = res.content.filter(b => b.type === 'text').map(b => b.text).join('\n');
        if (res.stop_reason === 'refusal') { const t = text || 'The model declined this request.'; opts.onText?.({ text: t, delta: t }); return { text: t, truncated: false }; }
        if (res.stop_reason !== 'tool_use') { opts.onText?.({ text, delta: text }); return { text, truncated: res.stop_reason === 'max_tokens' }; }
        const results = [];
        for (const b of res.content.filter(x => x.type === 'tool_use')) {
          const t = (opts.tools || []).find(x => x.name === b.name);
          try { const out = await t.execute(b.input); results.push({ type: 'tool_result', tool_use_id: b.id, content: JSON.stringify(out) }); }
          catch (e) { results.push({ type: 'tool_result', tool_use_id: b.id, content: String((e && e.message) || e), is_error: true }); }
        }
        messages.push({ role: 'user', content: results });
      }
      throw Object.assign(new Error('The agent used too many steps.'), { code: 'loop_limit' });
    };
    run.json = async (input, opts = {}) => {
      const { text } = await run(String(input) + '\n\nRespond with the JSON object only, no prose and no code fences.', opts);
      const m = text.match(/\{[\s\S]*\}/);
      if (!m) throw Object.assign(new Error('No JSON in the answer'), { code: 'bad_json' });
      return JSON.parse(m[0]);
    };
    return run;
  };
  L.ai = () => samplePromise || (samplePromise = (async () => {
    try {
      if (window.claude && typeof window.claude.use === 'function') return await window.claude.use('sample');
      const r = await fetch('api/claude', { method: 'GET' });
      const j = r.ok ? await r.json().catch(() => null) : null;
      return j && j.ok ? proxySample() : null;
    } catch { return null; }
  })().then(s => { L.aiState = s ? 'on' : 'off'; L.paintAI(); return s; }));
  L.aiErr = e => {
    const c = e && e.code;
    if (c === 'not_granted') return 'Live AI was not allowed for this page, so the rules mode answered instead.';
    if (c === 'rate_limited') return 'Live AI is busy right now. Wait a minute and try again.';
    return 'The live AI call failed (' + ((e && e.message) || 'unknown error') + ').';
  };

  // tiny, safe markdown for model answers: headings, bullets, numbers, bold, code
  L.md = text => {
    const inl = s => L.esc(s).replace(/\*\*(.+?)\*\*/g, '<strong>$1</strong>').replace(/`([^`]+)`/g, '<code>$1</code>');
    let html = '', list = null;
    const close = () => { if (list) { html += `</${list}>`; list = null; } };
    for (const raw of String(text || '').split('\n')) {
      const ln = raw.trimEnd();
      let m;
      if (!ln.trim()) { close(); continue; }
      if ((m = ln.match(/^#{1,6}\s+(.*)/))) { close(); html += `<h4>${inl(m[1])}</h4>`; continue; }
      if ((m = ln.match(/^\s*[-*•]\s+(.*)/))) { if (list !== 'ul') { close(); html += '<ul>'; list = 'ul'; } html += `<li>${inl(m[1])}</li>`; continue; }
      if ((m = ln.match(/^\s*\d+[.)]\s+(.*)/))) { if (list !== 'ol') { close(); html += '<ol>'; list = 'ol'; } html += `<li>${inl(m[1])}</li>`; continue; }
      close(); html += `<p>${inl(ln)}</p>`;
    }
    close();
    return html;
  };

  L.copy = async (text, btn) => {
    const old = btn.textContent;
    try { await navigator.clipboard.writeText(text); btn.textContent = 'Copied'; }
    catch { btn.textContent = 'Select and copy manually'; }
    setTimeout(() => { btn.textContent = old; }, 1600);
  };

  // ---------- charts: drawn at real pixel size, redrawn on resize ----------
  L.niceMax = v => {
    if (!(v > 0)) return 1;
    const p = 10 ** Math.floor(Math.log10(v)), f = v / p;
    return (f <= 1 ? 1 : f <= 2 ? 2 : f <= 2.5 ? 2.5 : f <= 5 ? 5 : 10) * p;
  };
  L.observers = [];
  // cfg: { x: labels | null, xs: [min,max], xTicks, xFmt, yFmt, split, splitLabel, series:[{name, values, xs?, color, width, dash, lo, hi, fill}], points:[{x,y,label,color}] }
  L.lineChart = (fig, getCfg) => {
    const svg = fig.querySelector('svg'), tip = fig.querySelector('.tip');
    let geo = null;
    const draw = () => {
      const cfg = getCfg();
      const W = svg.clientWidth, H = svg.clientHeight;
      if (!cfg || !W || !H) return;
      const narrow = W < 520;
      const m = { l: narrow ? 44 : 60, r: narrow ? 10 : 18, t: 18, b: 30 };
      const n = cfg.x ? cfg.x.length : 0;
      const [x0, x1] = cfg.xs || [0, Math.max(1, n - 1)];
      let ymax = 0, ymin = 0;
      for (const s of cfg.series) for (const v of [...(s.values || []), ...(s.hi || [])]) if (v != null) { if (v > ymax) ymax = v; if (v < ymin) ymin = v; }
      for (const p of cfg.points || []) { ymax = Math.max(ymax, p.y); ymin = Math.min(ymin, p.y); }
      const step = L.niceMax((ymax * 1.04 - ymin) / 4);
      ymax = Math.ceil(ymax * 1.04 / step) * step || step;
      ymin = Math.floor(ymin / step) * step;
      const X = v => m.l + (v - x0) / (x1 - x0 || 1) * (W - m.l - m.r);
      const Y = v => H - m.b - ((v - ymin) / (ymax - ymin)) * (H - m.t - m.b);
      const xv = (s, i) => (s.xs ? s.xs[i] : i);
      const fy = cfg.yFmt || L.compact;
      let g = '';
      if (cfg.split != null) {
        const x = X(cfg.split);
        g += `<rect x="${x}" y="${m.t}" width="${Math.max(0, W - m.r - x)}" height="${H - m.t - m.b}" style="fill:var(--panel)" opacity=".7"/>`;
        g += `<text x="${x + 8}" y="${m.t + 14}" class="tk">${L.esc(cfg.splitLabel || 'Forecast')}</text>`;
      }
      for (let v = ymin; v <= ymax + step / 2; v += step) {
        const y = Y(v);
        g += `<line x1="${m.l}" x2="${W - m.r}" y1="${y}" y2="${y}" style="stroke:var(--line)"/>`;
        g += `<text x="${m.l - 8}" y="${y + 4}" text-anchor="end" class="tk">${L.esc(fy(v))}</text>`;
      }
      if (ymin < 0) g += `<line x1="${m.l}" x2="${W - m.r}" y1="${Y(0)}" y2="${Y(0)}" style="stroke:var(--ink)" stroke-width="1.5"/>`;
      if (cfg.x) {
        const step = Math.max(1, Math.ceil(n / (narrow ? 4 : 9)));
        for (let i = 0; i < n; i += step) g += `<text x="${X(i)}" y="${H - 8}" text-anchor="middle" class="tk">${L.esc(cfg.x[i])}</text>`;
      } else {
        for (const t of cfg.xTicks || []) g += `<text x="${X(t)}" y="${H - 8}" text-anchor="middle" class="tk">${L.esc((cfg.xFmt || String)(t))}</text>`;
      }
      for (const s of cfg.series) {
        if (s.lo && s.hi) {
          const idx = s.hi.map((v, i) => i).filter(i => s.hi[i] != null && s.lo[i] != null);
          if (idx.length > 1) {
            const d = idx.map((i, k) => (k ? 'L' : 'M') + X(xv(s, i)).toFixed(1) + ' ' + Y(s.hi[i]).toFixed(1)).join('') +
              idx.slice().reverse().map(i => 'L' + X(xv(s, i)).toFixed(1) + ' ' + Y(s.lo[i]).toFixed(1)).join('') + 'Z';
            g += `<path d="${d}" style="fill:${s.fill || s.color}" opacity="${s.opacity ?? 0.14}"/>`;
          }
        }
        if (s.values) {
          let d = '', pen = false;
          s.values.forEach((v, i) => {
            if (v == null || !Number.isFinite(v)) { pen = false; return; }
            d += (pen ? 'L' : 'M') + X(xv(s, i)).toFixed(1) + ' ' + Y(v).toFixed(1); pen = true;
          });
          g += `<path d="${d}" fill="none" style="stroke:${s.color}" stroke-width="${s.width || 2}" ${s.dash ? `stroke-dasharray="${s.dash}"` : ''} stroke-linejoin="round" stroke-linecap="round"/>`;
        }
      }
      for (const p of cfg.points || []) {
        const x = X(p.x), y = Y(p.y), right = x > W * 0.62;
        g += `<circle cx="${x}" cy="${y}" r="6" style="fill:${p.color};stroke:var(--bg)" stroke-width="2"/>`;
        g += `<text x="${right ? x - 10 : x + 10}" y="${y - 12}" text-anchor="${right ? 'end' : 'start'}" class="pl">${L.esc(p.label)}</text>`;
      }
      g += `<line class="cross" x1="0" x2="0" y1="${m.t}" y2="${H - m.b}" style="stroke:var(--muted)" stroke-dasharray="3 3" opacity="0"/>`;
      svg.setAttribute('viewBox', `0 0 ${W} ${H}`);
      svg.innerHTML = g;
      geo = { m, W, H, X, x0, x1, n, cfg };
    };
    if (tip && getCfg()?.x) {
      svg.addEventListener('pointermove', e => {
        if (!geo) return;
        const r = svg.getBoundingClientRect(), px = e.clientX - r.left;
        const i = Math.round((px - geo.m.l) / (geo.W - geo.m.l - geo.m.r) * (geo.n - 1));
        if (i < 0 || i >= geo.n) { tip.hidden = true; return; }
        const rows = geo.cfg.series.filter(s => s.name && s.values && s.values[i] != null)
          .map(s => `<div><i style="background:${s.color}"></i>${L.esc(s.name)} <b>${L.esc(L.fmt(s.values[i]))}</b></div>`).join('');
        if (!rows) { tip.hidden = true; return; }
        tip.innerHTML = `<div class="tt">${L.esc(geo.cfg.x[i])}</div>${rows}`;
        tip.hidden = false;
        const x = geo.X(i);
        tip.style.left = Math.min(x + 12, geo.W - tip.offsetWidth - 4) + 'px';
        const cross = svg.querySelector('.cross');
        if (cross) { cross.setAttribute('x1', x); cross.setAttribute('x2', x); cross.setAttribute('opacity', '1'); }
      });
      svg.addEventListener('pointerleave', () => { tip.hidden = true; const c = svg.querySelector('.cross'); if (c) c.setAttribute('opacity', '0'); });
    }
    const chartObserver = new ResizeObserver(draw);
    chartObserver.observe(svg);
    L.observers.push(chartObserver);
    return draw;
  };

  L.shared = { invReduction: null };
}
