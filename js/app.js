(function () {
  'use strict';
  const D = window.AXIOM;
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const root = document.documentElement;
  const qs = new URLSearchParams(location.search);
  const STILL = qs.has('still');
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  if (STILL) root.classList.add('still');

  const store = {
    get(k) { try { return localStorage.getItem(k); } catch (e) { return null; } },
    set(k, v) { try { localStorage.setItem(k, v); } catch (e) {} }
  };
  const clamp = (v, a, b) => Math.max(a, Math.min(b, v));
  const pad = n => String(n).padStart(2, '0');
  const fmt = (v, dec) => Number(v).toLocaleString('en-US', { minimumFractionDigits: dec || 0, maximumFractionDigits: dec || 0 });

  /* ---------- sample data ---------- */
  function rng(seed) {
    let a = seed >>> 0;
    return () => {
      a |= 0; a = a + 0x6D2B79F5 | 0;
      let t = Math.imul(a ^ a >>> 15, 1 | a);
      t = t + Math.imul(t ^ t >>> 7, 61 | t) ^ t;
      return ((t ^ t >>> 14) >>> 0) / 4294967296;
    };
  }
  function makeSeries(c) {
    const r = rng(c.seed); let n1 = 0; const out = [];
    for (let i = 0; i < c.n; i++) {
      n1 = n1 * 0.8 + (r() - 0.5) * c.noise;
      const wave = Math.sin(i / c.n * Math.PI * 2 * c.cycles + c.phase) * c.amp;
      out.push(clamp(c.base + wave + n1, c.min, c.max));
    }
    return out;
  }
  const SER = {};
  Object.keys(D.series).forEach(k => { SER[k] = makeSeries(D.series[k]); });

  /* live-ish values for the hardware view (sample, nudged every few seconds) */
  const T = { cpu: 41, ctemp: 58, gpu: 38, gtemp: 61, vram: 2.9, gpow: 118, pch: 44, vrm: 52, cfan: 820, ram: 11.2, psu: 164, fan: 1150 };
  function walk() {
    const j = (v, s, a, b) => clamp(v + (Math.random() - 0.5) * s, a, b);
    T.cpu = j(T.cpu, 8, 12, 88); T.ctemp = j(T.ctemp, 3, 44, 74); T.gpu = j(T.gpu, 10, 6, 92);
    T.gtemp = j(T.gtemp, 3, 42, 78); T.vram = j(T.vram, 0.2, 2.4, 3.6); T.gpow = j(T.gpow, 14, 60, 190);
    T.pch = j(T.pch, 1.5, 38, 52); T.vrm = j(T.vrm, 2, 44, 64); T.cfan = j(T.cfan, 40, 700, 980);
    T.ram = j(T.ram, 0.2, 10.4, 12.4); T.psu = Math.round(T.gpow + T.cpu * 0.9 + 28); T.fan = j(T.fan, 50, 1000, 1300);
  }

  /* ---------- state ---------- */
  let rendered = false, tab = 'overview', mode = 'ok', pi = 0, talos = null, hwSel = 'gpu', afterRender = null;
  const A = { hx: false, ln: false };

  /* ---------- theme, auto mode, accent ---------- */
  const darkMQ = matchMedia('(prefers-color-scheme: dark)');
  let themePref = 'steel';
  const ACC = [
    { id: 'default', n: 'Theme default' },
    { id: 'ice',    n: 'Ice',    d: '#8fd3ff', l: '#0b6e94' },
    { id: 'copper', n: 'Copper', d: '#d99874', l: '#a4552b' },
    { id: 'mint',   n: 'Mint',   d: '#7fe0b4', l: '#1f8a5f' },
    { id: 'violet', n: 'Violet', d: '#b9a2ff', l: '#6a4fd1' },
    { id: 'rose',   n: 'Rose',   d: '#ff93a8', l: '#c0344f' }
  ];
  let accent = store.get('axiom-accent') || 'default';
  function applyAccent() {
    const a = ACC.find(x => x.id === accent), keys = ['--accent', '--live', '--bar', '--chart-a'];
    if (!a || a.id === 'default') keys.forEach(k => root.style.removeProperty(k));
    else { const light = getComputedStyle(root).colorScheme.indexOf('light') === 0, c = light ? a.l : a.d; keys.forEach(k => root.style.setProperty(k, c)); }
    $$('.acc button').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.acc === (a ? a.id : 'default'))));
  }
  function setAccent(id) { accent = id; store.set('axiom-accent', id); applyAccent(); document.dispatchEvent(new CustomEvent('themechange')); }
  function setTheme(id, persist) {
    themePref = id === 'auto' ? 'auto' : (D.themes.some(x => x.id === id) ? id : D.themes[0].id);
    const resolved = themePref === 'auto' ? (darkMQ.matches ? 'obsidian' : 'titanium') : themePref;
    root.dataset.theme = resolved;
    if (persist !== false) store.set('axiom-theme', themePref);
    $('#themeName').textContent = themePref === 'auto' ? 'Auto' : D.themes.find(x => x.id === resolved).name;
    applyAccent();
    const m = $('meta[name="theme-color"]');
    if (m) m.setAttribute('content', getComputedStyle(root).getPropertyValue('--bg').trim() || '#000');
    $$('#themeMenu li[data-id]').forEach(li => li.setAttribute('aria-selected', String(li.dataset.id === themePref)));
    document.dispatchEvent(new CustomEvent('themechange'));
  }
  darkMQ.addEventListener('change', () => { if (themePref === 'auto') setTheme('auto', false); });

  /* ---------- alert feed ---------- */
  const FEED = []; let feedId = 0, feedFilter = 'all';
  D.activity.forEach(a => FEED.push({ id: feedId++, t: a.t, sev: 'info', m: a.m, read: true }));
  const hhmm = d => pad(d.getHours()) + ':' + pad(d.getMinutes());
  const unread = () => FEED.filter(x => !x.read && x.sev !== 'info').length;
  const critical = () => FEED.some(x => !x.read && x.sev === 'crit');
  const feedItem = (x, isNew) => '<li class="al ' + x.sev + (x.read ? '' : ' unread') + (isNew ? ' new' : '') + '"><i class="dot"></i><div><b>' + x.m + '</b><span>' + x.t + '</span></div></li>';
  function renderFeed(newId) {
    const list = FEED.filter(x => feedFilter === 'all' || x.sev !== 'info');
    const f = $('#feed');
    if (f) f.innerHTML = list.length ? list.map(x => feedItem(x, x.id === newId)).join('') : '<li class="none">Nothing needs attention.</li>';
    const mf = $('#miniFeed'); if (mf) mf.innerHTML = FEED.slice(0, 6).map(x => feedItem(x, x.id === newId)).join('');
    const n = unread(), b = $('#badge'); if (b) { b.hidden = !n; b.textContent = n; }
  }
  function pushAlert(sev, m, title) {
    const x = { id: feedId++, t: hhmm(new Date()), sev, m, read: sev === 'info' };
    FEED.unshift(x); renderFeed(x.id);
    if (sev !== 'info' || title) toast(title || (sev === 'crit' ? 'Needs attention' : 'Warning'), m, sev);
  }
  function openDrawer() { document.body.classList.add('drawer-open'); $('#drawer').classList.add('open'); $('#scrim').classList.add('open'); $('#drawer').setAttribute('aria-hidden', 'false'); $('#bellBtn').setAttribute('aria-expanded', 'true'); $('#themeMenu').hidden = true; renderFeed(); $('#drawerX').focus(); }
  function closeDrawer() { document.body.classList.remove('drawer-open'); $('#drawer').classList.remove('open'); $('#scrim').classList.remove('open'); $('#drawer').setAttribute('aria-hidden', 'true'); $('#bellBtn').setAttribute('aria-expanded', 'false'); }
  const RULES = [
    { k: 'gtemp', lim: 74, get: () => T.gtemp, m: v => 'GPU temperature reached ' + v.toFixed(0) + ' °C (limit 74 °C)' },
    { k: 'ctemp', lim: 72, get: () => T.ctemp, m: v => 'CPU temperature reached ' + v.toFixed(0) + ' °C (limit 72 °C)' }
  ];
  const cool = {};
  function checkRules(force) {
    RULES.forEach(r => { const v = r.get(); if (v > r.lim && (force || !cool[r.k] || Date.now() - cool[r.k] > 90000)) { cool[r.k] = Date.now(); pushAlert('warn', r.m(v)); } });
  }

  /* ---------- building blocks ---------- */
  const staleChip = () => '<span class="chip err"><i class="dot"></i>Stale · 4 min <button data-act="retry">Retry</button></span>';
  const errorBody = src => '<div class="empty"><b>Can\u2019t reach ' + src + '</b><p>Showing nothing rather than old numbers. Last good reading 4 min ago.</p><button class="pbtn" data-act="retry">Retry</button></div>';

  function panel(o) {
    const i = pi++;
    const right = (o.data && mode === 'stale') ? staleChip() : (o.right || '');
    const body = (o.data && mode === 'error') ? errorBody(o.src || 'the data source') : o.body;
    return '<section class="panel ' + (o.span || 'c4') + ' ' + (o.cls || '') + '" style="--i:' + i + '"' + (o.id ? ' id="' + o.id + '"' : '') + '>' +
      '<header><h3>' + o.title + '</h3>' + (right ? '<span>' + right + '</span>' : '') + '</header>' + body + '</section>';
  }

  function spark(vals) {
    const w = 84, h = 28, mn = Math.min.apply(null, vals), mx = Math.max.apply(null, vals), sp = (mx - mn) || 1;
    const p = vals.map((v, i) => [2 + i / (vals.length - 1) * (w - 4), h - 3 - (v - mn) / sp * (h - 6)]);
    const last = p[p.length - 1];
    return '<svg class="spark" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><polyline points="' +
      p.map(q => q[0].toFixed(1) + ',' + q[1].toFixed(1)).join(' ') + '"/><circle cx="' + last[0].toFixed(1) + '" cy="' + last[1].toFixed(1) + '" r="2"/></svg>';
  }

  const LV = { tps: 42, down: 214, up: 38, lat: 9, dns: 1284 };
  function kval(key, def) {
    switch (key) {
      case 'gpu': return T.gpu; case 'mem': return T.ram; case 'pwr': return T.psu; case 'cpu': return T.cpu;
      case 'ctemp': return T.ctemp; case 'gtemp': return T.gtemp; case 'vram': return T.vram;
      default: return LV[key] !== undefined ? LV[key] : def;
    }
  }
  const KPCT = { gpu: v => v, tps: v => v / 80 * 100, mem: v => v / 32 * 100, pwr: v => v / 750 * 100, cpu: v => v, ctemp: v => v, gtemp: v => v, vram: v => v / 8 * 100, down: v => v / 480 * 100, up: v => v, lat: v => v / 75 * 100, dns: v => v / 7000 * 100 };
  function kpi(o) {
    const i = pi++;
    const err = mode === 'error';
    const dec = o.dec || 0, kv = kval(o.key, o.val);
    o.pct = clamp(KPCT[o.key](kv), 0, 100);
    const val = err ? '<span>\u2014</span>' : '<span data-to="' + kv.toFixed(dec) + '" data-dec="' + dec + '">' + fmt(kv, dec) + '</span>';
    const sub = mode === 'stale' ? 'Stale · 4 min' : (err ? 'Unavailable' : o.sub);
    return '<section class="panel kpi c3" data-k="' + o.key + '" data-dec="' + dec + '" style="--i:' + i + '"><div class="lb">' + o.lb + '</div>' +
      '<div class="row"><div class="val">' + val + (o.unit ? '<i>' + o.unit + '</i>' : '') + '</div>' + (err ? '' : spark(SER[o.key].slice(-28))) + '</div>' +
      '<div class="bar"><i style="--w:' + (err ? 0 : o.pct) + '%"></i></div><div class="sub">' + sub + '</div></section>';
  }

  function table(cols, rows) {
    return '<div class="tw"><table class="tbl"><thead><tr>' + cols.map(c => '<th' + (c.r ? ' class="r"' : '') + '>' + c.h + '</th>').join('') + '</tr></thead><tbody>' +
      rows.map(r => '<tr>' + r.map((c, i) => '<td class="' + (cols[i].r ? 'r ' : '') + (cols[i].n ? 'num' : '') + '">' + c + '</td>').join('') + '</tr>').join('') + '</tbody></table></div>';
  }
  const st = (s, t) => '<span class="st ' + s + '"><i class="dot"></i>' + t + '</span>';
  const log = items => '<ul class="log">' + items.map(x => '<li><span>' + x.t + '</span><span>' + x.m + (x.d ? ' <span class="lb" style="margin-left:6px">' + x.d + '</span>' : '') + '</span></li>').join('') + '</ul>';
  const spec = rows => '<dl class="spec">' + rows.map(r => '<div><dt>' + r[0] + '</dt><dd>' + r[1] + '</dd></div>').join('') + '</dl>';
  const meter = rows => '<ul class="meter">' + rows.map(r => '<li><span>' + r[0] + '</span><div class="bar"><i style="--w:' + r[1] + '%"></i></div><b>' + r[2] + '</b></li>').join('') + '</ul>';

  function chartPanel(o) {
    return panel({
      span: o.span, title: o.title, data: 1, src: o.src || 'Prometheus', right: '<span class="lb">Last 24 hours</span>', cls: 'chartp',
      body: '<div class="chart" data-key="' + o.key + '" data-h="' + (o.h || 200) + '" style="min-height:' + (o.h || 200) + 'px"></div><div class="axis"><span>00:00</span><span>06:00</span><span>12:00</span><span>18:00</span><span>Now</span></div>'
    });
  }

  /* ---------- hardware ---------- */
  const PARTS = [
    { id: 'board', name: 'Motherboard', full: 'Gigabyte Z390 M Gaming', status: 'To buy', spec: 'mATX · LGA1151 · 4 DIMM slots · 2 M.2',
      rows: () => [['Chipset temp', T.pch.toFixed(0) + ' °C'], ['VRM temp', T.vrm.toFixed(0) + ' °C'], ['Memory slots', '4 of 4 used'], ['M.2 slots', '0 of 2 used']] },
    { id: 'cpu', name: 'Processor', full: 'Intel Core i7-9700K', status: 'Owned', spec: '8 cores · 8 threads · up to 4.9 GHz',
      load: () => T.cpu, rows: () => [['Load', T.cpu.toFixed(0) + ' %'], ['Package temp', T.ctemp.toFixed(0) + ' °C'], ['Clock', '4.6 GHz']] },
    { id: 'cooler', name: 'CPU cooler', full: 'Noctua NH-D12L chromax.black', status: 'To buy', spec: 'Dual-tower · 145 mm tall · 162 mm case limit',
      rows: () => [['Fan speed', T.cfan.toFixed(0) + ' rpm'], ['Height', '145 mm'], ['Clearance', '17 mm spare']] },
    { id: 'ram', name: 'Memory', full: 'Corsair Vengeance Pro DDR4', status: 'Owned', spec: '4 \u00d7 8 GB · 32 GB total',
      load: () => T.ram / 32 * 100, rows: () => [['In use', T.ram.toFixed(1) + ' / 32 GB'], ['Modules', '4 of 4 slots']] },
    { id: 'gpu', name: 'Graphics', full: 'ASUS ROG Strix RTX 2080 OC', status: 'Owned', spec: '8 GB GDDR6 · about 300 mm · 2.7 slots',
      load: () => T.gpu, rows: () => [['Load', T.gpu.toFixed(0) + ' %'], ['Temperature', T.gtemp.toFixed(0) + ' °C'], ['Memory', T.vram.toFixed(1) + ' / 8 GB'], ['Power', T.gpow.toFixed(0) + ' W'], ['Length', '300 mm of 358 mm']] },
    { id: 'psu', name: 'Power supply', full: 'Corsair SF750', status: 'To buy', spec: 'SFX · 750 W · 80 Plus Platinum',
      load: () => T.psu / 750 * 100, rows: () => [['Draw', T.psu + ' W'], ['Capacity', '750 W'], ['Headroom', (750 - T.psu) + ' W']] },
    { id: 'ssd', name: 'Storage', full: 'M.2 NVMe slot', status: 'Deferred', spec: 'No drive yet. A 2TB SSD is on hold.',
      rows: () => [['Installed', 'None'], ['Free M.2 slots', '2']] },
    { id: 'fans', name: 'Case fans', full: 'Corsair LL120 RGB \u00d7 3', status: 'Owned', spec: '120 mm · bottom intake · 2 slim fans on top',
      rows: () => [['Speed', T.fan.toFixed(0) + ' rpm'], ['Intake (bottom)', '3 \u00d7 LL120'], ['Exhaust (top)', '2 \u00d7 slim 120 mm']] }
  ];

  function hwSVG() {
    /* Side view from the open side, to scale (1 mm = 1.2 px): x runs rear to front, y runs floor to roof. */
    const S = 1.2, X = x => (8 + (x + 210) * S).toFixed(1), Y = y => (8 + (288 - y) * S).toFixed(1);
    const R = (x1, y1, x2, y2, cls, extra) => '<rect class="' + (cls || 'hw-part') + '" x="' + X(x1) + '" y="' + Y(y2) + '" width="' + ((x2 - x1) * S).toFixed(1) + '" height="' + ((y2 - y1) * S).toFixed(1) + '" rx="2"' + (extra || '') + '/>';
    const T = (x, y, t) => '<text class="hw-lbl" style="font-size:8.5px" x="' + X(x) + '" y="' + Y(y) + '">' + t + '</text>';
    const g = (id, label, inner) => '<g class="hw-g' + (hwSel === id ? ' sel' : '') + '" data-p="' + id + '" tabindex="0" role="button" aria-label="' + label + '">' + inner + '</g>';
    const fan = (cx, cy, r) => '<circle class="hw-fan" cx="' + cx + '" cy="' + cy + '" r="' + r + '"/><circle class="hw-ring" cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.66) + '"/><circle class="hw-hub" cx="' + cx + '" cy="' + cy + '" r="' + (r * 0.16) + '"/>';
    const up = (x, y1, y2) => '<path class="hw-flow" d="M' + X(x) + ',' + Y(y1) + ' L' + X(x) + ',' + Y(y2) + ' M' + (X(x) - 3.5) + ',' + (+Y(y2) + 5) + ' L' + X(x) + ',' + Y(y2) + ' L' + (+X(x) + 3.5) + ',' + (+Y(y2) + 5) + '"/>';
    const tipsRear = [-43, -21.5, 0, 21.5, 43].map(d => '<circle class="hw-hub" cx="' + X(-116) + '" cy="' + Y(189 + d) + '" r="2"/><circle class="hw-hub" cx="' + X(-52) + '" cy="' + Y(189 + d) + '" r="2"/>').join('');
    const ram = [0, 1, 2, 3].map(i => R(-7.4 + (i - 1.5) * 8.4 - 3.8, 126, -7.4 + (i - 1.5) * 8.4 + 3.8, 259)).join('');
    return '<svg viewBox="0 0 520 362" role="group" aria-label="AXIOM-01 internal layout, side view from the open side, to scale">' +
      '<rect class="hw-case" x="8" y="8" width="504" height="346.6" rx="10"/>' +
      g('board', 'Motherboard', R(-203, 24, 41, 268, 'hw-part', ' style="fill:var(--hw-case)"') + R(-209, 90, -153, 270) + R(-187, 108, -96, 116) + T(-198, 44, 'Motherboard (vertical on the tray)')) +
      g('cpu', 'Processor', R(-100, 170, -62, 208) + T(-96, 176, 'CPU')) +
      g('cooler', 'CPU cooler', R(-144, 127, -94, 251, 'hw-part', ' style="fill-opacity:.72"') + R(-68, 127, -32.5, 251, 'hw-part', ' style="fill-opacity:.72"') + R(-94, 129, -68, 249, 'hw-part', ' style="fill-opacity:.9"') + tipsRear + T(-142, 137, 'NH-D12L')) +
      g('ram', 'Memory', ram + T(-26, 119, 'RAM')) +
      g('gpu', 'Graphics card, flat, fans facing down', R(-198, 62, 101, 115) + R(-201, 50, -198, 122) + R(24, 100, 44, 112) + R(48, 100, 68, 112) + T(-88, 92, 'RTX 2080, flat, fans down') + T(14, 94, '2 \u00d7 8-pin')) +
      g('psu', 'Power supply', R(66, 148, 191, 248) + fan(X(128.5), Y(198), 42) + T(70, 240, 'SF750')) +
      g('ssd', 'Storage slot, empty', '<rect class="hw-empty" x="' + X(-120) + '" y="' + Y(128) + '" width="' + (22 * S) + '" height="' + (60 * S) + '" rx="2"/>' + T(-198, 124, 'M.2 empty')) +
      g('fans', 'Case fans', [-120, 0, 120].map(x => R(x - 58, 3, x + 58, 28) + up(x, 31, 58)).join('') + [-110, 10].map(x => R(x - 58, 266, x + 58, 281.5) + up(x, 268, 280)).join('') + T(-190, 20, '3 \u00d7 LL120 intake') + T(-168, 258, '2 \u00d7 slim exhaust')) +
      '</svg>';
  }

  function hwDetail() {
    const p = PARTS.find(x => x.id === hwSel);
    const ld = p.load ? clamp(p.load(), 0, 100) : null;
    return '<div><h4>' + p.full + '</h4><p>' + p.spec + '</p><span class="chip">' + p.status + '</span></div>' +
      '<div>' + spec(p.rows()) + (ld !== null ? '<div class="bar" style="margin-top:16px"><i style="--w:' + ld.toFixed(0) + '%"></i></div>' : '') + '</div>';
  }
  function plist() {
    return '<div class="plist">' + PARTS.map(p => '<button data-p="' + p.id + '" class="' + (p.id === hwSel ? 'sel' : '') + '"><span>' + p.name + '</span><span class="lb">' + p.status + '</span></button>').join('') + '</div>';
  }
  const PARTNAMES = {}; PARTS.forEach(p => { PARTNAMES[p.id] = p.name; });
  let hwMode = store.get('axiom-hwmode') || '3d', hw3d = null, hwTok = 0, hwEx = false;
  function hwBar() {
    return '<div class="hwbar"><div class="seg" id="hwSeg"><button data-m="3d" class="' + (hwMode === '3d' ? 'on' : '') + '">3D</button><button data-m="2d" class="' + (hwMode === '2d' ? 'on' : '') + '">Schematic</button></div>' +
      (hwMode === '3d' ? '<button class="pbtn" id="hwEx">' + (hwEx ? 'Assemble' : 'Explode') + '</button>' : '') + '</div>';
  }
  function setHwMode(m) { hwMode = m; store.set('axiom-hwmode', m); if (tab === 'compute') render(); }
  function toggleExplode() { hwEx = !hwEx; if (hw3d && !hw3d.failed) hw3d.explode(hwEx); const b = $('#hwEx'); if (b) b.textContent = hwEx ? 'Assemble' : 'Explode'; }
  function mount3d() {
    const host = $('#hw3d'); if (!host) return;
    const tok = ++hwTok;
    import('./hw3d.js?v=7').then(m => {
      if (tok !== hwTok || !$('#hw3d')) return;
      hw3d = m.mountHW(host, { names: PARTNAMES, getSel: () => hwSel, onSelect: selectPart });
      if (!hw3d.failed && hwEx) hw3d.explode(true);
    }).catch(() => { host.innerHTML = '<div class="fail">The 3D view could not load. Use the schematic.</div>'; });
  }
  function selectPart(id) {
    hwSel = id; if (hw3d && !hw3d.failed) hw3d.setSel(id);
    $$('.hw-g').forEach(g => g.classList.toggle('sel', g.dataset.p === id));
    $$('.plist button').forEach(b => b.classList.toggle('sel', b.dataset.p === id));
    const d = $('#hwDetail'); if (d) d.innerHTML = hwDetail();
  }

  /* ---------- agents ---------- */
  const hexIcon = '<svg class="ico hx" viewBox="0 0 56 56" fill="none" stroke="currentColor" stroke-width="1.6" aria-hidden="true"><polygon points="28,4 49,16 49,40 28,52 7,40 7,16"/><g fill="currentColor" stroke="none"><rect class="b b1" x="17" y="19" width="4" height="18" rx="1"/><rect class="b b2" x="26" y="15" width="4" height="26" rx="1"/><rect class="b b3" x="35" y="19" width="4" height="18" rx="1"/></g></svg>';
  const coilIcon = `<svg class="ico ld" viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="1.2" stroke-linecap="round" aria-hidden="true"><g class="ld-ticks"><path d="M60 6 V10.5" opacity="0.55" transform="rotate(0 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(10 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(20 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(30 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(40 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(50 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(60 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(70 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(80 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(90 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(100 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(110 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(120 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(130 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(140 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(150 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(160 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(170 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(180 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(190 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(200 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(210 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(220 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(230 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(240 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(250 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(260 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(270 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(280 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(290 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(300 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(310 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(320 60 60)"/><path d="M60 6 V10.5" opacity="0.55" transform="rotate(330 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(340 60 60)"/><path d="M60 8 V10.5" opacity="0.3" transform="rotate(350 60 60)"/></g><circle cx="60" cy="60" r="47" opacity=".22"/><circle cx="60" cy="60" r="31" opacity=".2"/><circle cx="60" cy="60" r="15" opacity=".25"/><g class="ld-sweep"><path d="M60 60L13.0 42.9A50 50 0 0 1 24.6 24.6Z" fill="currentColor" stroke="none" opacity="0.04"/><path d="M60 60L24.6 24.6A50 50 0 0 1 42.9 13.0Z" fill="currentColor" stroke="none" opacity="0.09"/><path d="M60 60L42.9 13.0A50 50 0 0 1 60.0 10.0Z" fill="currentColor" stroke="none" opacity="0.17"/><path d="M60 60V10" opacity=".75"/></g><path d="M73.7 22.4L85.4 48.2" opacity=".22"/><path d="M85.4 48.2L103.3 67.6" opacity=".22"/><path d="M85.4 48.2L81.9 86.0" opacity=".22"/><path d="M81.9 86.0L56.0 105.8" opacity=".22"/><path d="M56.0 105.8L38.8 81.2" opacity=".22"/><path d="M38.8 81.2L18.4 65.8" opacity=".22"/><path d="M38.8 81.2L39.2 48.0" opacity=".22"/><path d="M39.2 48.0L43.9 25.6" opacity=".22"/><path d="M43.9 25.6L73.7 22.4" opacity=".22"/><path d="M18.4 65.8L43.9 25.6" opacity=".22"/><g class="nd" style="--d:0.117s;--t:0"><circle class="np" cx="73.7" cy="22.4" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="73.7" cy="22.4" r="3.4"/></g><g class="nd" style="--d:0.379s;--t:1"><circle class="np" cx="85.4" cy="48.2" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="85.4" cy="48.2" r="3.4"/></g><g class="nd" style="--d:0.583s;--t:2"><circle class="np" cx="103.3" cy="67.6" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="103.3" cy="67.6" r="3.4"/></g><g class="nd" style="--d:0.817s;--t:3"><circle class="np" cx="81.9" cy="86.0" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="81.9" cy="86.0" r="3.4"/></g><g class="nd" style="--d:1.079s;--t:4"><circle class="np" cx="56.0" cy="105.8" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="56.0" cy="105.8" r="3.4"/></g><g class="nd" style="--d:1.312s;--t:5"><circle class="np" cx="38.8" cy="81.2" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="38.8" cy="81.2" r="3.4"/></g><g class="nd" style="--d:1.528s;--t:6"><circle class="np" cx="18.4" cy="65.8" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="18.4" cy="65.8" r="3.4"/></g><g class="nd" style="--d:1.750s;--t:7"><circle class="np" cx="39.2" cy="48.0" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="39.2" cy="48.0" r="3.4"/></g><g class="nd" style="--d:1.954s;--t:8"><circle class="np" cx="43.9" cy="25.6" r="1.9" fill="currentColor" stroke="none"/><circle class="nr" cx="43.9" cy="25.6" r="3.4"/></g><g class="ld-core"><circle class="ld-c1" cx="60" cy="60" r="4.5"/><circle cx="60" cy="60" r="1.8" fill="currentColor" stroke="none"/></g></svg>`;

  function paintAgents() {
    const hx = $('.hx'), ld = $('.ld');
    if (hx) hx.classList.toggle('active', A.hx);
    if (ld) ld.classList.toggle('active', A.ln);
    const a = $('#hxs'), b = $('#lns'), c = $('#hxRun'), d = $('#lnRun');
    if (a) a.textContent = A.hx ? 'Investigating' : 'Dormant';
    if (b) b.textContent = A.ln ? 'Scanning' : 'Watching';
    if (c) c.disabled = A.hx;
    if (d) d.disabled = A.ln;
  }
  function runHeretic() {
    if (A.hx) return; A.hx = true; paintAgents();
    setTimeout(() => { A.hx = false; paintAgents(); pushAlert('info', 'HERETIC finished a sample investigation', 'HERETIC'); }, 6500);
  }
  function runLadon() {
    if (A.ln) return; A.ln = true; paintAgents();
    setTimeout(() => { A.ln = false; paintAgents(); const ic = $('.ld'); if (ic) { ic.classList.add('found'); setTimeout(() => ic.classList.remove('found'), 1400); } pushAlert('info', 'LADON finished a sample holdings scan', 'LADON'); }, 4200);
  }

  /* ---------- toasts ---------- */
  function toast(title, msg, sev) {
    const box = $('#toasts'); if (!box) return;
    const el = document.createElement('div'); el.className = 'toast' + (sev ? ' ' + sev : ''); el.setAttribute('role', 'status');
    el.innerHTML = '<i class="dot"></i><div><b>' + title + '</b><span>' + msg + '</span></div><button aria-label="Dismiss">\u00d7</button>';
    const kill = () => { el.classList.add('out'); setTimeout(() => el.remove(), 260); };
    el.querySelector('button').onclick = kill; box.appendChild(el); setTimeout(kill, 5200);
  }

  /* ---------- TALOS: particle sphere, four phases ---------- */
  function createTalos(cv, onPhase, onDone) {
    const ctx = cv.getContext('2d');
    const N = 820, r = rng(99), P = [];
    for (let i = 0; i < N; i++) {
      const y = 1 - (i + 0.5) / N * 2, rad = Math.sqrt(1 - y * y), th = i * 2.399963;
      P.push({ x: Math.cos(th) * rad, y, z: Math.sin(th) * rad, t: r(), j: r(), s: 0.75 + r() * 0.8, c: null });
    }
    const DUR = { spool: 1700, progress: 9000, implode: 800, explode: 1300 };
    let W = 0, H = 0, dpr = 1, phase = 'idle', pt = 0, prog = 0, ang = 0, speed = 0.16, scale = 1, flash = 0, last = 0, raf = 0, dead = false, colors;
    const IDLE = 0.16;

    function readColors() {
      const cs = getComputedStyle(root);
      colors = { base: cs.getPropertyValue('--dim').trim() || '#999', live: cs.getPropertyValue('--live').trim() || '#fff' };
    }
    function size() {
      dpr = Math.min(2, window.devicePixelRatio || 1);
      W = cv.clientWidth; H = cv.clientHeight;
      cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    }
    const ease = k => 1 - Math.pow(1 - k, 3);

    function setPhase(p) { phase = p; pt = 0; onPhase(p, prog); }
    function run() {
      if (phase !== 'idle') return;
      P.forEach(p => { p.c = null; }); prog = 0;
      if (REDUCED) { setPhase('progress'); return; }
      setPhase('spool');
    }

    function update(dt, now) {
      pt += dt * 1000;
      if (phase === 'idle') speed += (IDLE - speed) * Math.min(1, dt * 2);
      else if (phase === 'spool') { speed += (2.4 - speed) * Math.min(1, dt * 2.6); if (pt >= DUR.spool) setPhase('progress'); }
      else if (phase === 'progress') {
        speed += (1.5 - speed) * Math.min(1, dt * 2);
        prog = clamp(pt / DUR.progress, 0, 1);
        for (let i = 0; i < N; i++) if (P[i].c === null && P[i].t < prog) P[i].c = now;
        onPhase('progress', prog);
        if (prog >= 1) setPhase(REDUCED ? 'explode' : 'implode');
      } else if (phase === 'implode') {
        const k = clamp(pt / DUR.implode, 0, 1);
        scale = 1 - ease(k) * 0.96; flash = k; speed += (5 - speed) * Math.min(1, dt * 4);
        if (k >= 1) { P.forEach(p => { p.c = null; }); prog = 0; setPhase('explode'); onDone(); }
      } else if (phase === 'explode') {
        const k = clamp(pt / DUR.explode, 0, 1);
        scale = 0.04 + ease(k) * 0.96; flash = Math.max(0, 1 - k * 2.4); speed += (IDLE - speed) * Math.min(1, dt * 1.6);
        if (k >= 1) { scale = 1; flash = 0; setPhase('idle'); }
      }
      ang += speed * dt;
    }

    function draw(now) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0); ctx.clearRect(0, 0, W, H);
      const cx = W / 2, cy = H / 2, R = Math.min(W, H) * 0.4 * scale;
      const ca = Math.cos(ang), sa = Math.sin(ang), ct = Math.cos(0.38), stt = Math.sin(0.38);
      const scatter = phase === 'explode' ? (1 - ease(clamp(pt / DUR.explode, 0, 1))) * 1.5 : 0;
      for (let i = 0; i < N; i++) {
        const p = P[i];
        const x1 = p.x * ca + p.z * sa, z1 = -p.x * sa + p.z * ca;
        const y2 = p.y * ct - z1 * stt, z2 = p.y * stt + z1 * ct;
        const k = 1 + scatter * p.j;
        const depth = (z2 + 1) / 2;
        let a = 0.2 + depth * 0.7, live = p.c !== null;
        if (live) a = Math.max(a, 0.7);
        if (live) { const age = now - p.c; if (age < 0.5) a *= 0.45 + 0.55 * Math.abs(Math.sin(age * 55 + p.j * 9)); }
        ctx.globalAlpha = a;
        ctx.fillStyle = live ? colors.live : colors.base;
        ctx.beginPath(); ctx.arc(cx + x1 * R * k, cy + y2 * R * k, (0.7 + depth * 1.1) * p.s * (live ? 1.2 : 1), 0, 6.2832); ctx.fill();
      }
      if (flash > 0.02) {
        const g = ctx.createRadialGradient(cx, cy, 0, cx, cy, Math.min(W, H) * 0.3);
        g.addColorStop(0, colors.live); g.addColorStop(1, 'transparent');
        ctx.globalAlpha = flash * 0.5; ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
      }
      ctx.globalAlpha = 1;
    }

    function frame(ts) {
      if (dead) return;
      const now = ts / 1000, dt = Math.min(0.05, last ? now - last : 0.016); last = now;
      if (!document.hidden) { update(dt, now); draw(now); }
      raf = requestAnimationFrame(frame);
    }

    readColors(); size();
    const ro = new ResizeObserver(() => { size(); draw(last); }); ro.observe(cv);
    const onTheme = () => { readColors(); draw(last); };
    document.addEventListener('themechange', onTheme);

    if (STILL || qs.get('demo') === 'progress') {
      if (qs.get('demo') === 'progress') {
        prog = 0.62; phase = 'progress'; ang = 1.1;
        P.forEach(p => { if (p.t < prog) p.c = -100; });
        onPhase('progress', prog);
      }
      draw(0);
    } else {
      raf = requestAnimationFrame(frame);
    }
    return { run, destroy() { dead = true; cancelAnimationFrame(raf); ro.disconnect(); document.removeEventListener('themechange', onTheme); } };
  }

  function talosCaption(p, prog) {
    const ph = $('#tPhase'), pc = $('#tPct'), b = $('#tRun');
    if (!ph) return;
    ph.textContent = { idle: 'Idle', spool: 'Spooling up', progress: 'Running', implode: 'Finishing', explode: 'Returning to idle' }[p];
    pc.textContent = p === 'progress' ? Math.round(prog * 100) + ' %' : (p === 'idle' ? '\u2014' : (p === 'spool' ? '0 %' : '100 %'));
    b.disabled = p !== 'idle';
  }

  /* ---------- views ---------- */
  const views = {
    overview: () => [
      kpi({ lb: 'GPU load', val: 38, unit: '%', pct: 38, key: 'gpu', sub: 'RTX 2080 · 8 GB' }),
      kpi({ lb: 'Inference', val: 42, dec: 1, unit: 'tok/s', pct: 52, key: 'tps', sub: 'qwen2.5:7b' }),
      kpi({ lb: 'Memory', val: 11.2, dec: 1, unit: 'of 32 GB', pct: 35, key: 'mem', sub: '4 \u00d7 8 GB DDR4' }),
      kpi({ lb: 'System power', val: 164, unit: 'W', pct: 22, key: 'pwr', sub: 'SF750 · 750 W' }),
      chartPanel({ span: 'c8', title: 'GPU utilization', key: 'gpu', h: 210 }),
      panel({ span: 'c4', title: 'Services', data: 1, src: 'Proxmox', body: table([{ h: 'Name' }, { h: 'Port', n: 1 }, { h: 'State', r: 1 }], D.services.map(s => [s.name, s.port, st(s.state, s.text)])) }),
      panel({ span: 'c5', title: 'Alert feed', right: '<button class="chip" data-act="openfeed">View all</button>', body: '<ul class="mini-feed" id="miniFeed">' + FEED.slice(0, 6).map(x => feedItem(x)).join('') + '</ul>' }),
      panel({ span: 'c7', title: 'Virtual machines', data: 1, src: 'Proxmox', body: table([{ h: 'Name' }, { h: 'Role' }, { h: 'Memory', n: 1 }, { h: 'State', r: 1 }], D.vms.map(v => [v.name, '<span style="color:var(--dim)">' + v.role + '</span>', v.mem, st(v.state, v.text)])) })
    ].join(''),

    compute: () => [
      kpi({ lb: 'CPU load', val: 41, unit: '%', pct: 41, key: 'cpu', sub: 'i7-9700K · 8 cores' }),
      kpi({ lb: 'CPU temp', val: 58, unit: '°C', pct: 58, key: 'ctemp', sub: 'NH-D12L' }),
      kpi({ lb: 'GPU temp', val: 61, unit: '°C', pct: 61, key: 'gtemp', sub: 'RTX 2080' }),
      kpi({ lb: 'VRAM', val: 2.9, dec: 1, unit: 'of 8 GB', pct: 36, key: 'vram', sub: 'qwen2.5:7b loaded' }),
      panel({ span: 'c8', title: 'Hardware', cls: 'hw', right: hwBar(), body: (hwMode === '3d' ? '<div class="hw3d" id="hw3d"></div>' : hwSVG()) + '<div class="hwd" id="hwDetail">' + hwDetail() + '</div>' }),
      panel({ span: 'c4', title: 'Parts', body: plist() + '<div class="lb" style="margin:4px 0 10px">Case</div>' + spec([['Model', 'Lian Li B4-mATX'], ['Size', '420 \u00d7 191 \u00d7 288 mm'], ['Volume', 'About 21.3 L'], ['GPU limit', '358 mm'], ['Cooler limit', '162 mm']]) }),
      panel({ span: 'c6', title: 'CPU cores', data: 1, src: 'the host', body: meter(D.cores.map((v, i) => ['Core ' + i, v, v + ' %'])) }),
      chartPanel({ span: 'c6', title: 'CPU load', key: 'cpu', h: 220 }),
      panel({ span: 'c12', title: 'Virtual machines', data: 1, src: 'Proxmox', body: table([{ h: 'Name' }, { h: 'Role' }, { h: 'CPU', n: 1 }, { h: 'Memory', n: 1 }, { h: 'GPU' }, { h: 'State', r: 1 }], D.vms.map(v => [v.name, '<span style="color:var(--dim)">' + v.role + '</span>', v.cpu, v.mem, v.gpu, st(v.state, v.text)])) })
    ].join(''),

    ai: () => [
      panel({ span: 'c5', cls: 'rs2', title: 'TALOS', right: '<span class="lb">AI Lab construct</span>', body:
        '<div class="talos"><canvas id="talos" role="img" aria-label="TALOS particle sphere"></canvas>' +
        '<div class="cap"><span id="tPhase">Idle</span><b id="tPct">\u2014</b></div>' +
        '<button class="pbtn" id="tRun">Run sample job</button></div>' }),
      panel({ span: 'c7', title: 'Models', data: 1, src: 'Ollama', body: table([{ h: 'Model' }, { h: 'Size', n: 1 }, { h: 'Quant' }, { h: 'State', r: 1 }], D.models.map(m => [m.name, m.size, m.quant, st(m.state, m.text)])) }),
      panel({ span: 'c7', title: 'Recent runs', data: 1, src: 'Ollama', body: log(D.runs) }),
      chartPanel({ span: 'c12', title: 'Inference throughput', key: 'tps', h: 200, src: 'Ollama' })
    ].join(''),

    finance: () => [
      panel({ span: 'c6', title: 'HERETIC', right: '<span class="lb">Research engine</span>', body:
        '<div class="agent">' + hexIcon + '<div><h4>HERETIC</h4><p>Discovers new opportunities and reads filings in depth.</p>' +
        '<div class="meta"><div><span>Status</span><b id="hxs">Dormant</b></div><div><span>Mode</span><b>Discovery</b></div></div>' +
        '<button class="pbtn" id="hxRun">Investigate</button></div></div>' }),
      panel({ span: 'c6', title: 'LADON', right: '<span class="lb">Monitor</span>', body:
        '<div class="agent">' + coilIcon + '<div><h4>LADON</h4><p>Watches holdings and the watchlist for catalysts and alerts.</p>' +
        '<div class="meta"><div><span>Status</span><b id="lns">Watching</b></div><div><span>Mode</span><b>Monitoring</b></div></div>' +
        '<button class="pbtn" id="lnRun">Scan holdings</button></div></div>' }),
      panel({ span: 'c12', title: 'Data sources', body: table([{ h: 'Source' }, { h: 'Used for' }, { h: 'Status', r: 1 }], D.sources.map(s => [s.name, '<span style="color:var(--dim)">' + s.use + '</span>', st('idle', 'Not connected')])) })
    ].join(''),

    network: () => [
      kpi({ lb: 'Download', val: 214, unit: 'Mb/s', pct: 44, key: 'down', sub: 'WAN' }),
      kpi({ lb: 'Upload', val: 38, unit: 'Mb/s', pct: 38, key: 'up', sub: 'WAN' }),
      kpi({ lb: 'Latency', val: 9, unit: 'ms', pct: 12, key: 'lat', sub: 'To gateway' }),
      kpi({ lb: 'DNS blocked', val: 1284, unit: 'today', pct: 18, key: 'dns', sub: 'AdGuard Home' }),
      chartPanel({ span: 'c8', title: 'Throughput', key: 'down', h: 220, src: 'the gateway' }),
      panel({ span: 'c4', title: 'Open ports', data: 1, src: 'Proxmox', body: table([{ h: 'Service' }, { h: 'Port', n: 1 }], D.services.map(s => [s.name, s.port])) })
    ].join('')
  };

  /* ---------- charts ---------- */
  function drawChart(el, drawIn) {
    const key = el.dataset.key, cfg = D.series[key], vals = SER[key];
    const h = Math.max(+el.dataset.h || 200, el.clientHeight), w = Math.max(240, el.clientWidth), n = vals.length, pt = 14, pb = 6;
    const lo0 = Math.min.apply(null, vals), hi0 = Math.max.apply(null, vals), p = (hi0 - lo0) * 0.12 || 1, lo = lo0 - p, hi = hi0 + p;
    const X = i => i / (n - 1) * w, Y = v => pt + (1 - (v - lo) / (hi - lo)) * (h - pt - pb);
    const line = vals.map((v, i) => (i ? 'L' : 'M') + X(i).toFixed(1) + ' ' + Y(v).toFixed(1)).join('');
    const area = line + 'L' + w + ' ' + h + 'L0 ' + h + 'Z';
    const iHi = vals.indexOf(hi0), iLo = vals.indexOf(lo0), avg = vals.reduce((a, b) => a + b, 0) / n;
    const gid = 'g-' + key + '-' + Math.round(Math.random() * 1e5);
    let grid = ''; for (let g = 0; g < 4; g++) { const y = pt + g * (h - pt - pb) / 3; grid += '<line class="grid-l" x1="0" x2="' + w + '" y1="' + y.toFixed(1) + '" y2="' + y.toFixed(1) + '"/>'; }
    el.innerHTML = '<svg width="' + w + '" height="' + h + '" viewBox="0 0 ' + w + ' ' + h + '" aria-hidden="true"><defs><linearGradient id="' + gid + '" x1="0" x2="0" y1="0" y2="1"><stop class="a0" offset="0"/><stop class="a1" offset="1"/></linearGradient></defs>' +
      grid + '<line class="base" x1="0" x2="' + w + '" y1="' + Y(avg).toFixed(1) + '" y2="' + Y(avg).toFixed(1) + '"/>' +
      '<path ' + (drawIn ? 'class="area" ' : '') + 'd="' + area + '" fill="url(#' + gid + ')"/><path class="ln" d="' + line + '"/>' +
      '<circle class="hi" cx="' + X(iHi).toFixed(1) + '" cy="' + Y(hi0).toFixed(1) + '" r="3"/><circle class="lo" cx="' + X(iLo).toFixed(1) + '" cy="' + Y(lo0).toFixed(1) + '" r="3"/>' +
      '<circle class="last" cx="' + X(n - 1).toFixed(1) + '" cy="' + Y(vals[n - 1]).toFixed(1) + '" r="3.5"/>' +
      '<line class="guide" y1="' + pt + '" y2="' + (h - pb) + '" x1="0" x2="0" style="opacity:0"/><circle class="last" r="4" style="opacity:0"/></svg><div class="tip"></div>';
    if (drawIn) { const ln = el.querySelector('.ln'); ln.style.setProperty('--len', Math.ceil(ln.getTotalLength())); ln.classList.add('draw'); }
    const svg = el.firstChild, guide = svg.querySelector('.guide'), dot = svg.querySelectorAll('circle.last')[1], tip = el.querySelector('.tip');
    const move = ev => {
      const rect = svg.getBoundingClientRect(), x = clamp(ev.clientX - rect.left, 0, w), i = Math.round(x / w * (n - 1));
      const px = X(i), mins = Math.round(i * (1440 / (n - 1)));
      guide.setAttribute('x1', px); guide.setAttribute('x2', px); guide.style.opacity = 1;
      dot.setAttribute('cx', px); dot.setAttribute('cy', Y(vals[i])); dot.style.opacity = 1;
      tip.innerHTML = fmt(vals[i], cfg.dec) + ' ' + cfg.unit + '<span>' + pad(Math.floor(mins / 60) % 24) + ':' + pad(mins % 60) + '</span>';
      tip.style.left = clamp(px, 56, w - 56) + 'px'; tip.classList.add('on');
    };
    const leave = () => { guide.style.opacity = 0; dot.style.opacity = 0; tip.classList.remove('on'); };
    el.onpointermove = move; el.onpointerenter = () => { el.dataset.hot = 1; }; el.onpointerleave = () => { delete el.dataset.hot; leave(); }; el.onpointerdown = move;
  }
  const drawCharts = first => $$('.chart').forEach(el => drawChart(el, !!first && !STILL && !REDUCED));

  function countUp() {
    if (STILL || REDUCED) return;
    $$('[data-to]').forEach(el => {
      const to = +el.dataset.to, dec = +el.dataset.dec || 0, t0 = performance.now() + 120, d = 700;
      el.textContent = fmt(0, dec);
      const tick = n => { const k = clamp((n - t0) / d, 0, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(to * e, dec); if (k < 1) requestAnimationFrame(tick); };
      requestAnimationFrame(tick);
    });
  }

  /* ---------- render and routing ---------- */
  function moveInd(instant) {
    const ind = $('#ind'), t = $('.tab.on'); if (!ind || !t) return;
    if (instant) ind.style.transition = 'none';
    ind.style.width = t.offsetWidth + 'px'; ind.style.height = t.offsetHeight + 'px';
    ind.style.transform = 'translate(' + t.offsetLeft + 'px,' + t.offsetTop + 'px)';
    ind.classList.add('on');
    if (instant) { void ind.offsetWidth; ind.style.transition = ''; }
    const tabs = $('#tabs'); if (tabs.scrollWidth > tabs.clientWidth) tabs.scrollTo({ left: Math.max(0, t.offsetLeft - 20), behavior: 'smooth' });
  }
  function render() {
    hwTok++; if (hw3d) { hw3d.destroy(); hw3d = null; }
    if (talos) { talos.destroy(); talos = null; }
    pi = 0;
    $('#view').innerHTML = views[tab]();
    $('#hero').hidden = tab !== 'overview';
    $$('.tab').forEach(t => { const on = t.dataset.id === tab; t.classList.toggle('on', on); on ? t.setAttribute('aria-current', 'page') : t.removeAttribute('aria-current'); });
    document.title = (D.tabs.find(t => t.id === tab).label) + ' · AXIOM-01';
    moveInd(!rendered); rendered = true;
    drawCharts(true); countUp(); paintAgents(); renderFeed(); mount3d();
    const cv = $('#talos');
    if (cv) talos = createTalos(cv, talosCaption, () => pushAlert('info', 'TALOS sample job completed in 9.0 s', 'TALOS'));
    if (afterRender) { const f = afterRender; afterRender = null; f(); }
  }
  function route() {
    const id = (location.hash || '#overview').slice(1);
    tab = D.tabs.some(t => t.id === id) ? id : 'overview';
    render();
  }
  const go = id => { if (id === tab) return; location.hash = id; };
  const goThen = (id, fn) => { if (id === tab) fn(); else { afterRender = fn; go(id); } };

  function setMode(m) {
    mode = m; render();
    if (m === 'stale') pushAlert('warn', 'Prometheus stopped answering. Panels are flagged stale.');
    if (m === 'error') pushAlert('crit', 'Proxmox is unreachable. Panels show an error instead of old numbers.');
    if (m === 'ok') pushAlert('info', 'All sources are answering again', 'Reconnected');
  }
  function simulateLoading(ms) {
    const v = $('#view'); v.classList.add('is-loading');
    return new Promise(res => setTimeout(() => { v.classList.remove('is-loading'); res(); }, ms));
  }
  function retry() { simulateLoading(900).then(() => { mode = 'ok'; render(); pushAlert('info', 'All sources are answering again', 'Reconnected'); }); }

  /* ---------- command palette ---------- */
  const dlg = $('#palette'), pin = $('#pin'), pl = $('#pl');
  let items = [], sel = 0;
  function cmds() {
    return [].concat(
      D.tabs.map(t => ({ n: 'Go to ' + t.label, k: 'Workspace', a: () => go(t.id) })),
      D.themes.map(t => ({ n: 'Theme: ' + t.name, k: 'Theme', a: () => setTheme(t.id) })),
      [{ n: 'Theme: Auto (follows your device)', k: 'Theme', a: () => setTheme('auto') }],
      ACC.map(a => ({ n: 'Accent: ' + a.n, k: 'Accent', a: () => setAccent(a.id) })),
      [
        { n: 'Enter standby', k: 'Mode', a: () => window.AXIOM_SB && AXIOM_SB.enter() },
        { n: 'Auto standby after 5 idle minutes: ' + (window.AXIOM_SB && AXIOM_SB.auto() ? 'turn off' : 'turn on'), k: 'Mode', a: () => { const v = AXIOM_SB.auto(!AXIOM_SB.auto()); toast('Auto standby', v ? 'On. AXIOM sleeps after five idle minutes.' : 'Off.'); } },
        { n: 'Open alerts', k: 'Alerts', a: openDrawer },
        { n: 'Hardware: 3D view', k: 'Compute', a: () => goThen('compute', () => setHwMode('3d')) },
        { n: 'Hardware: schematic view', k: 'Compute', a: () => goThen('compute', () => setHwMode('2d')) },
        { n: 'Hardware: explode or assemble', k: 'Compute', a: () => goThen('compute', () => { if (hwMode !== '3d') setHwMode('3d'); setTimeout(toggleExplode, 500); }) },
        { n: 'Hardware: reset 3D view', k: 'Compute', a: () => goThen('compute', () => hw3d && hw3d.resetView && hw3d.resetView()) },
        { n: 'Simulate GPU temperature spike', k: 'State', a: () => { T.gtemp = 79; checkRules(true); const d = $('#hwDetail'); if (d) d.innerHTML = hwDetail(); } },
        { n: 'Run TALOS sample job', k: 'AI Lab', a: () => goThen('ai', () => talos && talos.run()) },
        { n: 'Start HERETIC investigation', k: 'Finance Lab', a: () => goThen('finance', runHeretic) },
        { n: 'Scan holdings with LADON', k: 'Finance Lab', a: () => goThen('finance', runLadon) },
        { n: 'Simulate loading', k: 'State', a: () => simulateLoading(1600) },
        { n: 'Simulate stale data', k: 'State', a: () => setMode('stale') },
        { n: 'Simulate error', k: 'State', a: () => setMode('error') },
        { n: 'Restore live data', k: 'State', a: () => setMode('ok') }
      ]
    );
  }
  function renderPal() {
    const q = pin.value.trim().toLowerCase();
    items = cmds().filter(c => !q || (c.n + ' ' + c.k).toLowerCase().indexOf(q) > -1);
    sel = clamp(sel, 0, Math.max(0, items.length - 1));
    pl.innerHTML = items.length ? items.map((c, i) => '<li role="option" data-i="' + i + '" aria-selected="' + (i === sel) + '"><span>' + c.n + '</span><small>' + c.k + '</small></li>').join('') : '<li class="empty">No matches</li>';
    const s = pl.querySelector('[aria-selected="true"]'); if (s) s.scrollIntoView({ block: 'nearest' });
  }
  function openPal() { if (!dlg.showModal) return; $('#themeMenu').hidden = true; pin.value = ''; sel = 0; renderPal(); if (!dlg.open) dlg.showModal(); pin.focus(); }
  function runCmd(i) { const c = items[i]; if (!c) return; dlg.close(); c.a(); }
  pin.addEventListener('input', () => { sel = 0; renderPal(); });
  pin.addEventListener('keydown', e => {
    if (e.key === 'ArrowDown') { e.preventDefault(); sel = Math.min(items.length - 1, sel + 1); renderPal(); }
    else if (e.key === 'ArrowUp') { e.preventDefault(); sel = Math.max(0, sel - 1); renderPal(); }
    else if (e.key === 'Enter') { e.preventDefault(); runCmd(sel); }
  });
  pl.addEventListener('click', e => { const li = e.target.closest('li[data-i]'); if (li) runCmd(+li.dataset.i); });
  dlg.addEventListener('click', e => { if (e.target === dlg) dlg.close(); });

  /* ---------- wiring ---------- */
  let upSecs = D.uptime;
  const upText = () => pad(Math.floor(upSecs / 3600)) + ':' + pad(Math.floor(upSecs % 3600 / 60)) + ':' + pad(upSecs % 60);

  function view_animSettle() {
    $('#view').addEventListener('animationend', e => { if (e.target.classList && e.target.classList.contains('panel')) e.target.classList.add('settled'); });
  }

  function countTo(el, to, dec) {
    const from = +el.dataset.to; el.dataset.to = to.toFixed(dec);
    if (REDUCED || from === to) { el.textContent = fmt(to, dec); return; }
    const t0 = performance.now(), d = 650;
    const step = n => { const k = clamp((n - t0) / d, 0, 1), e = 1 - Math.pow(1 - k, 3); el.textContent = fmt(from + (to - from) * e, dec); if (k < 1) requestAnimationFrame(step); };
    requestAnimationFrame(step);
  }
  function liveTick() {
    if (document.hidden || (window.AXIOM_SB && AXIOM_SB.isOn())) return;
    const j = (v, sp, a, b) => clamp(v + (Math.random() - 0.5) * sp, a, b);
    walk();
    LV.tps = j(LV.tps, 6, 22, 66); LV.down = j(LV.down, 40, 60, 420); LV.up = j(LV.up, 8, 8, 80); LV.lat = j(LV.lat, 2, 6, 20); LV.dns += (Math.random() * 4) | 0;
    const push = { gpu: T.gpu, tps: LV.tps, mem: T.ram, pwr: T.psu, cpu: T.cpu, ctemp: T.ctemp, gtemp: T.gtemp, vram: T.vram, down: LV.down, up: LV.up, lat: LV.lat };
    Object.keys(push).forEach(k => { SER[k].push(push[k]); SER[k].shift(); });
    if (mode === 'ok') $$('[data-k]').forEach(sec => {
      const k = sec.dataset.k, dec = +sec.dataset.dec || 0, v = kval(k), el = sec.querySelector('[data-to]'); if (!el) return;
      countTo(el, v, dec);
      const bar = sec.querySelector('.bar i'); if (bar) bar.style.setProperty('--w', clamp(KPCT[k](v), 0, 100).toFixed(0) + '%');
      const sp = sec.querySelector('.spark'); if (sp && SER[k]) sp.outerHTML = spark(SER[k].slice(-28));
    });
    $$('.chart').forEach(el => { if (!el.dataset.hot) drawChart(el, false); });
    const d = $('#hwDetail'); if (d) d.innerHTML = hwDetail();
    checkRules();
  }

  function init() {
    $('#tabs').innerHTML = D.tabs.map(t => '<button class="tab" data-id="' + t.id + '">' + t.label + '</button>').join('');
    $('#themeMenu').innerHTML = D.themes.map(t => '<li role="option" data-id="' + t.id + '"><span class="sw" style="--a:' + t.a + ';--b:' + t.b + '"></span>' + t.name + '<small>' + t.note + '</small></li>').join('') +
      '<li role="option" data-id="auto"><span class="sw" style="--a:#000;--b:#f5f3f0"></span>Auto<small>Follows your device</small></li>' +
      '<li class="acc-row" role="presentation"><small>Accent</small><div class="acc">' + ACC.map(a => '<button class="' + (a.id === 'default' ? 'def' : '') + '" data-acc="' + a.id + '" aria-label="' + a.n + ' accent" title="' + a.n + '" style="--c:' + (a.d || 'transparent') + '" aria-pressed="false"></button>').join('') + '</div></li>';
    $('#tabs').insertAdjacentHTML('beforeend', '<span class="ind" id="ind"></span>');
    $('#kbd').textContent = /Mac|iPhone|iPad/.test(navigator.platform) ? '\u2318K' : 'Ctrl K';

    $('#tabs').addEventListener('click', e => { const b = e.target.closest('.tab'); if (b) go(b.dataset.id); });
    $('#themeBtn').addEventListener('click', e => { e.stopPropagation(); const m = $('#themeMenu'); m.hidden = !m.hidden; $('#themeBtn').setAttribute('aria-expanded', String(!m.hidden)); });
    $('#themeMenu').addEventListener('click', e => { const ab = e.target.closest('[data-acc]'); if (ab) { setAccent(ab.dataset.acc); return; } const li = e.target.closest('li[data-id]'); if (li) { setTheme(li.dataset.id); $('#themeMenu').hidden = true; $('#themeBtn').setAttribute('aria-expanded', 'false'); } });
    document.addEventListener('click', e => { if (!e.target.closest('#themeMenu')) { $('#themeMenu').hidden = true; $('#themeBtn').setAttribute('aria-expanded', 'false'); } });
    $('#palBtn').addEventListener('click', openPal);
    $('#bellBtn').addEventListener('click', () => ($('#drawer').classList.contains('open') ? closeDrawer() : openDrawer()));
    $('#drawerX').addEventListener('click', closeDrawer); $('#scrim').addEventListener('click', closeDrawer);
    $('#markRead').addEventListener('click', () => { FEED.forEach(x => { x.read = true; }); renderFeed(); });
    $('#feedSeg').addEventListener('click', e => { const b = e.target.closest('[data-f]'); if (!b) return; feedFilter = b.dataset.f; $$('#feedSeg button').forEach(x => x.classList.toggle('on', x === b)); renderFeed(); });
    document.addEventListener('themechange', () => { if (hw3d && !hw3d.failed) hw3d.refreshColors(); });
    view_animSettle();

    const view = $('#view');
    view.addEventListener('click', e => {
      if (e.target.closest('[data-act="retry"]')) return retry();
      if (e.target.closest('[data-act="openfeed"]')) return openDrawer();
      const seg = e.target.closest('#hwSeg [data-m]'); if (seg) return setHwMode(seg.dataset.m);
      if (e.target.closest('#hwEx')) return toggleExplode();
      if (e.target.closest('#tRun') && talos) return talos.run();
      if (e.target.closest('#hxRun')) return runHeretic();
      if (e.target.closest('#lnRun')) return runLadon();
      const part = e.target.closest('[data-p]'); if (part) selectPart(part.dataset.p);
    });
    view.addEventListener('keydown', e => {
      const g = e.target.closest('.hw-g');
      if (g && (e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); selectPart(g.dataset.p); }
    });

    document.addEventListener('keydown', e => {
      const typing = /INPUT|TEXTAREA/.test((e.target.tagName || ''));
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); dlg.open ? dlg.close() : openPal(); }
      else if (e.key === '/' && !typing && !dlg.open) { e.preventDefault(); openPal(); }
      else if (e.key === 'Escape') { $('#themeMenu').hidden = true; closeDrawer(); }
    });

    let rz; new ResizeObserver(() => { clearTimeout(rz); rz = setTimeout(() => { drawCharts(false); moveInd(); }, 120); }).observe(view);
    if (document.fonts && document.fonts.ready) document.fonts.ready.then(() => moveInd());
    window.addEventListener('hashchange', route);

    window.AXIOM_API = { unread, critical, closeDrawer, sample: () => ({ up: upText(), svc: '5 of 7 services', gpu: T.gpu.toFixed(0) + ' %', pwr: T.psu + ' W' }) };
    const want = qs.get('theme') || store.get('axiom-theme') || 'steel';
    setTheme(want, !qs.get('theme'));
    route();

    if (!STILL) {
      const tick = () => { $('#up').textContent = 'T+ ' + upText(); upSecs++; };
      tick(); setInterval(tick, 1000);
      setInterval(liveTick, 3200);
    } else {
      $('#up').textContent = 'T+ ' + upText();
    }
  }
  init();
})();
