(() => {
  const D = window.AXIOM;
  const still = /[?&]still\b/.test(location.search);
  const reduce = still || matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (still) document.documentElement.classList.add('still');
  const $ = (s, r = document) => r.querySelector(s);
  const $$ = (s, r = document) => [...r.querySelectorAll(s)];
  const pad = n => String(n).padStart(2, '0');

  const TABS = [['overview', 'Overview'], ['compute', 'Compute'], ['ai', 'AI Lab'], ['finance', 'Finance Lab'], ['network', 'Network']];
  let idx = 0;

  const rng = seed => { let s = seed; return () => (s = (s * 16807) % 2147483647) / 2147483647; };
  const makeSeries = c => {
    const r = rng(c.seed); const out = []; let v = c.base;
    for (let i = 0; i < c.n; i++) { v += (r() - 0.5) * c.amp; v = Math.max(4, Math.min(96, v)); out.push(v); }
    return out;
  };

  const panel = (title, body, span, extra = '') =>
    `<section class="panel c${span} ${extra}" style="--i:${idx++}"><header><h3>${title}</h3><span class="arrow" aria-hidden="true">↗</span></header>${body}</section>`;

  const kpi = (label, val, dec, unit, pct, sub, span = 3) =>
    `<div class="panel kpi c${span}" style="--i:${idx++}"><div class="lb">${label}</div>` +
    `<div class="val"><span data-count="${val}" data-dec="${dec}">${val.toFixed(dec)}</span><i>${unit}</i></div>` +
    `<div class="bar"><i style="--w:${pct}%"></i></div><div class="sub">${sub}</div></div>`;

  const state = s => {
    const ok = s === 'Running' || s === 'Complete' || s === 'Loaded';
    return `<span class="st ${ok ? 'ok' : 'idle'}"><span class="dot"></span>${s}</span>`;
  };

  const table = (cols, rows) =>
    `<table class="tbl"><thead><tr>${cols.map(c => `<th class="${c[1] || ''}">${c[0]}</th>`).join('')}</tr></thead><tbody>` +
    rows.map(r => `<tr>${r.map((c, i) => `<td class="${cols[i][1] || ''}">${c}</td>`).join('')}</tr>`).join('') +
    `</tbody></table>`;

  const chartBlock = (key, h = 170) =>
    `<div class="chart" data-series="${key}" data-h="${h}"></div><div class="axis">${D.series[key].labels.map(l => `<span>${l}</span>`).join('')}</div>`;

  const log = rows => `<ul class="log">${rows.map(r => `<li><span>${r[0]}</span><span>${r[1]}</span></li>`).join('')}</ul>`;

  const spec = rows => `<dl class="spec">${rows.map(r => `<div><dt>${r[0]}</dt><dd>${r[1]}</dd></div>`).join('')}</dl>`;

  const bars = (rows, max, unit) =>
    `<ul class="meter">${rows.map(r => `<li><span>${r[0]}</span><div class="bar"><i style="--w:${(r[1] / max) * 100}%"></i></div><b>${r[1]}${unit}</b></li>`).join('')}</ul>`;

  const views = {
    overview: () => [
      kpi('CPU load', 12.4, 1, '%', 12.4, 'i7-9700K · 8 cores'),
      kpi('Memory', 18.2, 1, '/ 32 GB', 57, 'DDR4 · 4 modules'),
      kpi('GPU temp', 41, 0, '°C', 41, 'RTX 2080'),
      kpi('VRAM', 5.6, 1, '/ 8 GB', 70, 'llama3.1:8b loaded'),
      panel('GPU utilization · 24h', chartBlock('gpu'), 8),
      panel('Hardware', spec(D.hardware), 4),
      panel('Virtual machines', table([['Name'], ['State'], ['CPU', 'r'], ['RAM', 'r']], D.vms.map(v => [v[0], state(v[1]), v[2], v[3]])), 8),
      panel('Activity', log(D.activity), 4)
    ].join(''),

    compute: () => [
      kpi('CPU temp', 52, 0, '°C', 52, 'Noctua NH-D12L', 4),
      kpi('GPU temp', 41, 0, '°C', 41, 'RTX 2080', 4),
      kpi('Case fans', 860, 0, 'rpm', 43, '3 × 120 mm', 4),
      panel('CPU cores', bars(D.cores.map((v, i) => ['Core ' + (i + 1), v]), 100, '%'), 6),
      panel('Memory by VM', bars(D.memory, 32, ' GB'), 6),
      panel('Virtual machines', table([['Name'], ['State'], ['CPU', 'r'], ['RAM', 'r'], ['GPU']], D.vms.map(v => [v[0], state(v[1]), v[2], v[3], v[4]])), 12)
    ].join(''),

    ai: () => [
      kpi('Generation speed', 52.4, 1, 'tok/s', 52, 'llama3.1:8b', 4),
      kpi('VRAM', 5.6, 1, '/ 8 GB', 70, 'One model loaded', 4),
      kpi('Requests today', 148, 0, '', 30, 'Open WebUI', 4),
      panel('Tokens per second · 24h', chartBlock('tps'), 8),
      panel('Activity', log(D.activity.slice(0, 3)), 4),
      panel('Models', table([['Model'], ['Quant'], ['Size', 'r'], ['State']], D.models.map(m => [m[0], m[1], m[2], state(m[3])])), 12)
    ].join(''),

    finance: () => [
      kpi('Runs today', 1, 0, '', 20, 'HERETIC', 4),
      kpi('Queue', 0, 0, '', 0, 'Nothing waiting', 4),
      kpi('Last run', 6.2, 1, 'min', 31, 'Large-cap screen', 4),
      panel('Recent runs', table([['When'], ['Run'], ['State'], ['Time', 'r']], D.runs.map(r => [r[0], r[1], state(r[2]), r[3]])), 8),
      panel('Data sources', table([['Source'], ['State']], D.sources.map(s => [s[0], `<span class="st idle"><span class="dot"></span>${s[1]}</span>`])), 4)
    ].join(''),

    network: () => [
      kpi('Download', 84, 0, 'Mb/s', 42, 'Now', 4),
      kpi('Upload', 22, 0, 'Mb/s', 22, 'Now', 4),
      kpi('Latency', 11, 0, 'ms', 11, 'To gateway', 4),
      panel('Throughput · 24h', chartBlock('net'), 12),
      panel('Services', table([['Service'], ['State'], ['Latency', 'r']], D.services.map(s => [s[0], state(s[1]), s[2]])), 12)
    ].join('')
  };

  function drawCharts() {
    $$('.chart').forEach(node => {
      const c = D.series[node.dataset.series];
      const pts = makeSeries(c);
      const W = 600, H = +node.dataset.h, P = 10;
      const min = Math.min(...pts), max = Math.max(...pts), span = (max - min) || 1;
      const x = i => P + (i / (pts.length - 1)) * (W - 2 * P);
      const y = v => P + (1 - (v - min) / span) * (H - 2 * P - 10) + 5;
      const line = pts.map((v, i) => `${i ? 'L' : 'M'}${x(i).toFixed(1)} ${y(v).toFixed(1)}`).join(' ');
      const area = `${line} L${x(pts.length - 1)} ${H - P} L${x(0)} ${H - P} Z`;
      const hi = pts.indexOf(max), lo = pts.indexOf(min), last = pts.length - 1;
      const gid = 'g' + Math.random().toString(36).slice(2, 8);
      const grid = [0.2, 0.4, 0.6, 0.8].map(f => `<line class="grid-l" x1="0" x2="${W}" y1="${(H * f).toFixed(1)}" y2="${(H * f).toFixed(1)}"/>`).join('');
      node.innerHTML =
        `<svg viewBox="0 0 ${W} ${H}" width="100%" role="img" aria-label="Sample series, last 24 hours">` +
        `<defs><linearGradient id="${gid}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" class="a0"/><stop offset="1" class="a1"/></linearGradient></defs>` +
        `${grid}<line class="base" x1="0" x2="${W}" y1="${H - P}" y2="${H - P}"/>` +
        `<path class="area" d="${area}" fill="url(#${gid})"/><path class="ln" d="${line}"/>` +
        `<line class="guide" x1="0" x2="0" y1="0" y2="${H}" opacity="0"/>` +
        `<circle class="hi" cx="${x(hi)}" cy="${y(max)}" r="4"/><circle class="lo" cx="${x(lo)}" cy="${y(min)}" r="4"/>` +
        `<circle class="last" cx="${x(last)}" cy="${y(pts[last])}" r="4"/></svg><div class="tip" role="presentation"></div>`;
      const svg = $('svg', node), tip = $('.tip', node), guide = $('.guide', node);
      node.addEventListener('pointermove', e => {
        const r = svg.getBoundingClientRect();
        const fx = Math.max(0, Math.min(1, (e.clientX - r.left) / r.width));
        const i = Math.round(((fx * W - P) / (W - 2 * P)) * (pts.length - 1));
        const ci = Math.max(0, Math.min(pts.length - 1, i));
        const hrs = ((pts.length - 1 - ci) * 24) / (pts.length - 1);
        guide.setAttribute('x1', x(ci)); guide.setAttribute('x2', x(ci)); guide.setAttribute('opacity', 1);
        tip.innerHTML = `<b>${pts[ci].toFixed(1)}${c.unit}</b><span>${hrs < 0.3 ? 'Now' : hrs.toFixed(0) + ' h ago'}</span>`;
        tip.style.left = Math.min(Math.max((x(ci) / W) * r.width, 40), r.width - 40) + 'px';
        tip.classList.add('on');
      });
      node.addEventListener('pointerleave', () => { guide.setAttribute('opacity', 0); tip.classList.remove('on'); });
    });
  }

  function countUp() {
    $$('[data-count]').forEach(el => {
      const to = parseFloat(el.dataset.count), dec = +el.dataset.dec;
      if (reduce) { el.textContent = to.toFixed(dec); return; }
      const t0 = performance.now(), dur = 700;
      const step = t => {
        const p = Math.min(1, (t - t0) / dur), e = 1 - Math.pow(1 - p, 3);
        el.textContent = (to * e).toFixed(dec);
        if (p < 1) requestAnimationFrame(step);
      };
      requestAnimationFrame(step);
    });
  }

  function render(tab) {
    idx = 0;
    const main = $('#view');
    main.innerHTML = views[tab]();
    $$('.tab').forEach(b => { const on = b.dataset.tab === tab; b.setAttribute('aria-selected', on); b.classList.toggle('on', on); });
    $('.hero').hidden = tab !== 'overview';
    drawCharts();
    countUp();
  }

  function uptime() {
    let s = D.uptime;
    const tick = () => {
      const t = `T+ ${pad(Math.floor(s / 3600))}:${pad(Math.floor((s % 3600) / 60))}:${pad(s % 60)}`;
      $$('[data-uptime]').forEach(el => el.textContent = t);
      s++;
    };
    tick(); setInterval(tick, 1000);
  }

  function boot() {
    $('#tabs').innerHTML = TABS.map(t => `<button class="tab" role="tab" data-tab="${t[0]}" aria-selected="false">${t[1]}</button>`).join('');
    $('#tabs').addEventListener('click', e => {
      const b = e.target.closest('.tab'); if (!b) return;
      location.hash = b.dataset.tab;
    });
    const go = () => { const h = location.hash.slice(1); render(views[h] ? h : 'overview'); };
    addEventListener('hashchange', go);
    go(); uptime();
  }
  boot();
})();
