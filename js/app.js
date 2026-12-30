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
    import('./hw3d.js?v=9').then(m => {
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
  const coilIcon = `<svg class="ico ld" viewBox="0 0 120 120" fill="none" stroke="currentColor" stroke-width="1.3" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="60" cy="60" r="56" stroke-dasharray="1.2 5.4" opacity=".35"/><g class="ld-coil"><path class="ld-body" d="M53.3 17.9 L55.9 18.2 L58.4 18.5 L60.8 18.8 L63.2 19.2 L65.6 19.8 L67.9 20.5 L70.2 21.3 L72.4 22.2 L74.5 23.3 L76.6 24.5 L78.6 25.7 L80.4 27.1 L82.2 28.6 L83.9 30.1 L85.5 31.8 L87.0 33.5 L88.3 35.3 L89.6 37.2 L90.7 39.1 L91.7 41.1 L92.6 43.1 L93.3 45.1 L94.0 47.2 L94.5 49.3 L94.9 51.4 L95.1 53.6 L95.2 55.7 L95.2 57.8 L95.1 59.9 L94.9 62.0 L94.5 64.0 L94.0 66.1 L93.4 68.0 L92.7 69.9 L91.9 71.8 L90.9 73.6 L89.9 75.3 L88.8 77.0 L87.6 78.6 L86.3 80.1 L84.9 81.5 L83.5 82.8 L81.9 84.1 L80.4 85.2 L78.7 86.2 L77.0 87.2 L75.3 88.0 L73.6 88.7 L71.8 89.3 L69.9 89.8 L68.1 90.2 L66.3 90.4 L64.4 90.6 L62.6 90.6 L60.7 90.6 L58.9 90.4 L57.1 90.1 L55.4 89.8 L53.6 89.3 L51.9 88.7 L50.3 88.0 L48.7 87.3 L47.2 86.4 L45.7 85.5 L44.3 84.4 L42.9 83.3 L41.7 82.2 L40.5 80.9 L39.4 79.6 L38.4 78.3 L37.4 76.9 L36.6 75.4 L35.8 73.9 L35.2 72.4 L34.6 70.8 L34.1 69.3 L33.8 67.7 L33.5 66.1 L33.3 64.4 L33.2 62.8 L33.2 61.2 L33.3 59.6 L33.5 58.1 L33.8 56.5 L34.2 55.0 L34.7 53.5 L35.3 52.0 L35.9 50.6 L36.6 49.2 L37.4 47.9 L38.3 46.7 L39.2 45.5 L40.2 44.3 L41.3 43.3 L42.4 42.3 L43.6 41.4 L44.8 40.5 L46.0 39.7 L47.3 39.0 L48.7 38.4 L50.0 37.9 L51.4 37.5 L52.8 37.1 L54.2 36.8 L55.6 36.6 L57.0 36.5 L58.4 36.5 L59.8 36.6 L61.2 36.7 L62.6 37.0 L63.9 37.3 L65.3 37.6 L66.6 38.1 L67.8 38.6 L69.0 39.2 L70.2 39.9 L71.3 40.7 L72.4 41.5 L73.4 42.3 L74.4 43.2 L75.3 44.2 L76.1 45.2 L76.9 46.3 L77.6 47.3 L78.2 48.5 L78.8 49.6 L79.3 50.8 L79.7 52.0 L80.0 53.2 L80.3 54.5 L80.5 55.7 L80.6 57.0 L80.6 58.2 L80.6 59.4 L80.5 60.7 L80.3 61.9 L80.1 63.1 L79.8 64.2 L79.4 65.4 L78.9 66.5 L78.4 67.6 L77.9 68.6 L77.2 69.6 L76.6 70.6 L75.8 71.5 L75.0 72.4 L74.2 73.2 L73.3 73.9 L72.4 74.6 L71.5 75.3 L70.5 75.9 L69.5 76.4 L68.4 76.8 L67.4 77.2 L66.3 77.5 L65.2 77.8 L64.1 78.0 L63.0 78.1 L61.9 78.2 L60.8 78.2 L59.8 78.1 L58.7 78.0 L57.6 77.8 L56.6 77.5 L55.6 77.2 L54.6 76.9 L53.6 76.4 L52.6 76.0 L51.7 75.4 L50.9 74.8 L50.0 74.2 L49.2 73.5 L48.5 72.8 L47.8 72.1 L47.1 71.3 L46.5 70.4 L46.0 69.6 L45.5 68.7 L45.0 67.8 L44.6 66.8 L44.3 65.9 L44.0 64.9 L43.8 63.9 L43.7 63.0 L43.6 62.0 L43.6 61.0 L43.6 60.0 L43.7 59.0 L43.8 58.0 L44.1 57.1 L44.3 56.1 L44.6 55.2 L45.0 54.3 L45.4 53.5 L45.9 52.6 L46.4 51.8 L47.0 51.1 L47.6 50.3 L48.2 49.6 L48.9 49.0 L48.9 48.9 L53.8 51.0 L56.5 40.9 L46.4 43.6 L48.4 48.4 L48.5 48.4 L47.6 49.0 L46.9 49.6 L46.1 50.3 L45.4 51.0 L44.7 51.8 L44.1 52.7 L43.5 53.6 L43.0 54.5 L42.5 55.5 L42.1 56.5 L41.8 57.5 L41.5 58.6 L41.2 59.7 L41.1 60.8 L41.0 62.0 L40.9 63.1 L41.0 64.3 L41.1 65.5 L41.3 66.6 L41.5 67.8 L41.8 69.0 L42.2 70.1 L42.7 71.3 L43.3 72.4 L43.9 73.5 L44.6 74.5 L45.4 75.6 L46.2 76.5 L47.1 77.5 L48.1 78.4 L49.1 79.2 L50.2 80.0 L51.3 80.7 L52.5 81.3 L53.7 81.9 L55.0 82.4 L56.3 82.8 L57.7 83.2 L59.1 83.4 L60.5 83.6 L61.9 83.7 L63.3 83.7 L64.8 83.6 L66.2 83.5 L67.6 83.2 L69.1 82.9 L70.5 82.4 L71.9 81.9 L73.3 81.3 L74.6 80.6 L75.9 79.8 L77.2 78.9 L78.4 78.0 L79.5 77.0 L80.6 75.9 L81.7 74.7 L82.6 73.4 L83.5 72.1 L84.4 70.8 L85.1 69.4 L85.8 67.9 L86.3 66.4 L86.8 64.8 L87.2 63.2 L87.5 61.6 L87.7 60.0 L87.8 58.3 L87.8 56.6 L87.7 54.9 L87.5 53.3 L87.2 51.6 L86.8 49.9 L86.3 48.3 L85.7 46.7 L85.0 45.1 L84.1 43.5 L83.2 42.0 L82.2 40.6 L81.1 39.2 L80.0 37.8 L78.7 36.6 L77.3 35.4 L75.9 34.3 L74.4 33.2 L72.9 32.3 L71.2 31.4 L69.6 30.7 L67.8 30.0 L66.1 29.5 L64.2 29.0 L62.4 28.7 L60.5 28.4 L58.6 28.3 L56.7 28.3 L54.8 28.4 L52.9 28.7 L51.0 29.0 L49.1 29.5 L47.3 30.0 L45.4 30.7 L43.6 31.5 L41.9 32.4 L40.2 33.5 L38.6 34.6 L37.0 35.8 L35.5 37.1 L34.1 38.5 L32.7 40.1 L31.5 41.6 L30.3 43.3 L29.2 45.1 L28.3 46.9 L27.4 48.7 L26.7 50.7 L26.0 52.7 L25.5 54.7 L25.1 56.7 L24.9 58.8 L24.7 60.9 L24.7 63.0 L24.8 65.1 L25.1 67.3 L25.5 69.4 L26.0 71.5 L26.6 73.5 L27.3 75.5 L28.2 77.5 L29.2 79.5 L30.3 81.3 L31.6 83.2 L32.9 84.9 L34.3 86.6 L35.9 88.1 L37.5 89.6 L39.3 91.0 L41.1 92.3 L43.0 93.5 L45.0 94.6 L47.0 95.5 L49.2 96.3 L51.3 97.0 L53.5 97.6 L55.8 98.0 L58.0 98.3 L60.3 98.5 L62.6 98.5 L65.0 98.4 L67.3 98.2 L69.6 97.8 L71.8 97.3 L74.1 96.6 L76.3 95.8 L78.5 94.9 L80.6 93.8 L82.6 92.6 L84.6 91.3 L86.5 89.8 L88.3 88.3 L90.0 86.6 L91.6 84.8 L93.2 83.0 L94.6 81.0 L95.9 78.9 L97.0 76.8 L98.1 74.6 L99.0 72.3 L99.7 70.0 L100.4 67.7 L100.8 65.2 L101.2 62.8 L101.4 60.3 L101.4 57.9 L101.3 55.4 L101.1 52.9 L100.7 50.4 L100.1 48.0 L99.4 45.6 L98.6 43.2 L97.6 40.9 L96.5 38.6 L95.2 36.4 L93.8 34.3 L92.3 32.3 L90.6 30.3 L88.9 28.5 L87.0 26.8 L85.0 25.1 L82.9 23.6 L80.7 22.3 L78.5 21.0 L76.1 19.9 L73.7 19.0 L71.3 18.1 L68.8 17.5 L66.2 17.0 L63.6 16.6 L61.0 16.5 L58.4 16.5 L55.8 16.6 L53.3 17.2Z" fill="currentColor" fill-opacity=".16"/><g class="ld-scales" opacity=".35" stroke-width=".8"><path d="M83.9 30.1L87.0 26.8"/><path d="M92.6 43.1L97.6 40.9"/><path d="M95.2 57.8L101.4 57.9"/><path d="M91.9 71.8L98.1 74.6"/><path d="M83.5 82.8L88.3 88.3"/><path d="M71.8 89.3L74.1 96.6"/><path d="M58.9 90.4L58.0 98.3"/><path d="M47.2 86.4L43.0 93.5"/><path d="M38.4 78.3L31.6 83.2"/><path d="M33.8 67.7L25.5 69.4"/><path d="M33.8 56.5L25.5 54.7"/><path d="M38.3 46.7L31.5 41.6"/><path d="M46.0 39.7L41.9 32.4"/><path d="M55.6 36.6L54.8 28.4"/><path d="M65.3 37.6L67.8 30.0"/><path d="M73.4 42.3L78.7 36.6"/><path d="M78.8 49.6L85.7 46.7"/><path d="M80.6 58.2L87.8 58.3"/><path d="M78.9 66.5L85.1 69.4"/><path d="M74.2 73.2L78.4 78.0"/><path d="M67.4 77.2L69.1 82.9"/><path d="M59.8 78.1L59.1 83.4"/><path d="M52.6 76.0L50.2 80.0"/><path d="M47.1 71.3L43.9 73.5"/><path d="M44.0 64.9L41.1 65.5"/></g><path class="ld-glint" pathLength="1" d="M53.3 17.5 L55.8 17.4 L58.4 17.5 L60.9 17.6 L63.4 17.9 L65.9 18.4 L68.4 19.0 L70.7 19.7 L73.1 20.6 L75.3 21.6 L77.5 22.7 L79.6 24.0 L81.7 25.4 L83.6 26.9 L85.4 28.4 L87.2 30.1 L88.8 31.9 L90.3 33.8 L91.7 35.7 L93.0 37.8 L94.1 39.8 L95.1 42.0 L96.0 44.2 L96.7 46.4 L97.3 48.7 L97.8 50.9 L98.1 53.2 L98.3 55.5 L98.3 57.8 L98.3 60.1 L98.0 62.4 L97.7 64.6 L97.2 66.9 L96.6 69.0 L95.8 71.1 L95.0 73.2 L94.0 75.2 L92.9 77.1 L91.7 79.0 L90.4 80.8 L89.0 82.5 L87.5 84.1 L85.9 85.6 L84.2 86.9 L82.5 88.2 L80.7 89.4 L78.8 90.5 L76.9 91.4 L74.9 92.2 L72.9 92.9 L70.9 93.5 L68.8 94.0 L66.8 94.3 L64.7 94.5 L62.6 94.6 L60.5 94.5 L58.5 94.4 L56.5 94.1 L54.4 93.7 L52.5 93.2 L50.6 92.5 L48.7 91.8 L46.9 90.9 L45.1 89.9 L43.4 88.9 L41.8 87.7 L40.2 86.5 L38.8 85.2 L37.4 83.7 L36.1 82.3 L35.0 80.7 L33.9 79.1 L32.9 77.4 L32.0 75.7 L31.2 74.0 L30.6 72.2 L30.0 70.4 L29.6 68.5 L29.3 66.7 L29.1 64.8 L29.0 62.9 L29.0 61.1 L29.1 59.2 L29.3 57.4 L29.7 55.6 L30.1 53.8 L30.7 52.1 L31.3 50.4 L32.1 48.7 L32.9 47.2 L33.9 45.6 L34.9 44.2 L36.0 42.8 L37.1 41.4 L38.4 40.2 L39.7 39.0 L41.1 38.0 L42.5 37.0 L44.0 36.1 L45.5 35.3 L47.0 34.6 L48.6 34.0 L50.3 33.5 L51.9 33.1 L53.5 32.7 L55.2 32.5 L56.9 32.4 L58.5 32.4 L60.2 32.5 L61.8 32.7 L63.4 33.0 L65.0 33.4 L66.5 33.8 L68.1 34.4 L69.5 35.0 L70.9 35.8 L72.3 36.6 L73.6 37.5 L74.9 38.4 L76.0 39.4 L77.2 40.5 L78.2 41.7 L79.2 42.9 L80.1 44.1 L80.9 45.4 L81.6 46.8 L82.2 48.1 L82.8 49.5 L83.2 51.0 L83.6 52.4 L83.9 53.9 L84.1 55.3 L84.2 56.8 L84.2 58.2 L84.2 59.7 L84.0 61.1 L83.8 62.5 L83.5 63.9 L83.1 65.3 L82.6 66.6 L82.0 67.9 L81.4 69.2 L80.7 70.4 L79.9 71.5 L79.1 72.6 L78.2 73.7 L77.3 74.7 L76.3 75.6 L75.2 76.4 L74.2 77.2 L73.0 77.9 L71.9 78.6 L70.7 79.1 L69.5 79.6 L68.2 80.0 L67.0 80.4 L65.7 80.6 L64.4 80.8 L63.2 80.9 L61.9 80.9 L60.7 80.9 L59.4 80.8 L58.2 80.6 L57.0 80.3 L55.8 80.0 L54.6 79.6 L53.5 79.1 L52.4 78.6 L51.4 78.0 L50.4 77.3 L49.5 76.6 L48.6 75.9 L47.7 75.0 L46.9 74.2 L46.2 73.3 L45.5 72.4 L44.9 71.4 L44.3 70.4 L43.9 69.4 L43.4 68.4 L43.1 67.3 L42.8 66.3 L42.6 65.2 L42.4 64.1 L42.3 63.0 L42.3 62.0 L42.3 60.9 L42.4 59.8 L42.6 58.8 L42.8 57.8 L43.1 56.8 L43.4 55.8 L43.8 54.9 L44.3 53.9 L44.8 53.1" stroke-width="1.8"/><circle cx="52.6" cy="48.1" r=".9" fill="currentColor" stroke="none"/><circle cx="49.3" cy="44.8" r=".9" fill="currentColor" stroke="none"/></g><g class="ld-orb"><circle class="ld-halo" cx="60" cy="60" r="6"/><circle class="ld-gem" cx="60" cy="60" r="3.6" fill="currentColor" stroke="none"/></g></svg>`;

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
