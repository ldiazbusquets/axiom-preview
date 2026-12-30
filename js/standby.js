/* Standby mode.
   Enter: the dashboard collapses into the core, the core drifts to centre, a layered signal field fades in
   behind it, and a calm readout (clock, date, one status line) breathes on the same 2.5 s beat as the core.
   Exit: any key or click. The dashboard springs back out of the core. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const root = document.documentElement, body = document.body;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sb = $('#standby'), cv = $('#rain'), ctx = cv.getContext('2d');
  const core = $('#sbCore'), center = $('#sbCenter'), coreBtn = $('#coreBtn');
  const GLYPHS = 'アイウエオカキクケコサシスセソタチツテトナニヌネノハヒフヘホマミムメモヤユヨラリルレロワヲン0123456789ABCDEF<>/+=*';
  const LAYERS = [
    { size: 13, alpha: 0.34, speed: 0.38, density: 0.7 },
    { size: 18, alpha: 0.62, speed: 0.62, density: 0.5 },
    { size: 25, alpha: 1.0,  speed: 1.0,  density: 0.34 }
  ];
  let on = false, busy = false, raf = 0, W = 0, H = 0, dpr = 1, cols = [], colors = null, enteredAt = 0;
  let clockT = 0, driftT = 0, idleT = 0, last = 0, autoOn = false;

  /* colors come from the active theme */
  function toRGB(css) {
    const c = document.createElement('canvas'); c.width = c.height = 1;
    const x = c.getContext('2d'); x.fillStyle = css; x.fillRect(0, 0, 1, 1);
    const d = x.getImageData(0, 0, 1, 1).data; return [d[0], d[1], d[2]];
  }
  function readColors() {
    const cs = getComputedStyle(root), v = n => cs.getPropertyValue(n).trim();
    const bg = toRGB(v('--bg') || '#000');
    colors = { bg, bgCss: 'rgb(' + bg.join(',') + ')', head: v('--text') || '#fff', trail: v('--live') || '#7ca9d4' };
  }

  function size() {
    dpr = Math.min(1.5, window.devicePixelRatio || 1);
    W = innerWidth; H = innerHeight;
    cv.width = Math.round(W * dpr); cv.height = Math.round(H * dpr);
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = colors ? colors.bgCss : '#000'; ctx.fillRect(0, 0, W, H);
    build();
  }
  function build() {
    cols = [];
    LAYERS.forEach((L, li) => {
      const step = L.size * 1.15, n = Math.ceil(W / step);
      for (let i = 0; i < n; i++) {
        if (Math.random() > L.density) continue;
        cols.push({ L, x: i * step + (li * 5), y: -Math.random() * H, v: L.speed * (38 + Math.random() * 56), cell: -1 });
      }
    });
  }
  const glyph = () => GLYPHS[(Math.random() * GLYPHS.length) | 0];

  function frame(ts) {
    if (!on) return;
    const now = ts / 1000, dt = Math.min(0.06, last ? now - last : 0.016); last = now;
    if (!document.hidden && !REDUCED) {
      ctx.globalAlpha = 1 - Math.pow(1 - 0.085, dt * 60);
      ctx.fillStyle = colors.bgCss; ctx.fillRect(0, 0, W, H);
      ctx.textBaseline = 'top';
      for (let i = 0; i < cols.length; i++) {
        const c = cols[i], s = c.L.size;
        c.y += c.v * dt;
        const cell = Math.floor(c.y / s);
        if (cell !== c.cell) {
          ctx.font = s + 'px "IBM Plex Mono", ui-monospace, monospace';
          if (c.cell >= 0) { ctx.globalAlpha = c.L.alpha * 0.9; ctx.fillStyle = colors.trail; ctx.fillText(c.g, c.x, c.cell * s); }
          c.g = glyph(); c.cell = cell;
          ctx.globalAlpha = c.L.alpha; ctx.fillStyle = colors.head; ctx.fillText(c.g, c.x, cell * s);
        }
        if (c.y > H + s * 2) { c.y = -Math.random() * H * 0.6; c.cell = -1; c.v = c.L.speed * (38 + Math.random() * 56); }
      }
      ctx.globalAlpha = 1;
    }
    raf = requestAnimationFrame(frame);
  }

  /* readout */
  const pad = n => String(n).padStart(2, '0');
  function tick() {
    const d = new Date();
    $('#sbClock').textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('#sbDate').textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    const api = window.AXIOM_API || {}, s = api.sample ? api.sample() : null;
    const unread = api.unread ? api.unread() : 0;
    $('#sbLine').innerHTML = (s ? 'Uptime ' + s.up + ' · ' + s.svc + ' · GPU ' + s.gpu + ' · ' + s.pwr : '') + (unread ? ' · <b>' + unread + ' unread alert' + (unread > 1 ? 's' : '') + '</b>' : '');
    sb.classList.toggle('attn', !!(api.critical && api.critical()));
    $('#sbState').textContent = sb.classList.contains('attn') ? '[ ATTENTION ]' : '[ STANDING BY ]';
  }
  function drift() {
    const x = (Math.random() - 0.5) * 28, y = (Math.random() - 0.5) * 28; /* slow drift protects OLED panels */
    center.style.transform = 'translate(' + x.toFixed(1) + 'px,' + y.toFixed(1) + 'px)';
  }

  /* FLIP the large core to or from the small one in the top bar */
  function flipFromBrand() {
    const a = coreBtn.getBoundingClientRect(), b = core.getBoundingClientRect();
    const s = a.width / b.width;
    core.classList.add('snap');
    core.style.transform = 'translate(' + (a.left + a.width / 2 - b.left - b.width / 2) + 'px,' + (a.top + a.height / 2 - b.top - b.height / 2) + 'px) scale(' + s + ')';
    void core.offsetWidth; core.classList.remove('snap');
    requestAnimationFrame(() => { core.style.transform = ''; });
  }
  function flipToBrand() {
    const a = coreBtn.getBoundingClientRect(), b = core.getBoundingClientRect();
    const s = a.width / b.width;
    core.style.transform = 'translate(' + (a.left + a.width / 2 - b.left - b.width / 2) + 'px,' + (a.top + a.height / 2 - b.top - b.height / 2) + 'px) scale(' + s + ')';
  }

  function targets() {
    return $$('.panel,.hero:not([hidden]),.tabs,.tools,.foot,.brand a').filter(el => !el.closest('[hidden]'));
  }

  function enter() {
    if (on || busy) return; busy = true;
    $('#themeMenu').hidden = true; window.AXIOM_API && window.AXIOM_API.closeDrawer && window.AXIOM_API.closeDrawer();
    if (document.activeElement) document.activeElement.blur();
    scrollTo(0, 0);
    readColors();
    const cr = coreBtn.getBoundingClientRect(), cx = cr.left + cr.width / 2, cy = cr.top + cr.height / 2;
    const els = targets(), info = els.map(el => { const r = el.getBoundingClientRect(); const ex = r.left + r.width / 2, ey = r.top + r.height / 2; return { el, dx: cx - ex, dy: cy - ey, dist: Math.hypot(cx - ex, cy - ey) }; });
    const max = Math.max.apply(null, info.map(i => i.dist)) || 1;
    info.forEach(i => { i.el.classList.add('settled'); i.el.style.setProperty('--dx', i.dx.toFixed(1) + 'px'); i.el.style.setProperty('--dy', i.dy.toFixed(1) + 'px'); i.el.style.setProperty('--d', Math.round((1 - i.dist / max) * 170) + 'ms'); });
    body.classList.add('sb-anim', 'sb-lock');
    void body.offsetWidth;
    body.classList.add('sb-imp');
    on = true; enteredAt = performance.now();

    const T = REDUCED ? 80 : 560;
    setTimeout(() => {
      sb.hidden = false; sb.setAttribute('aria-hidden', 'false'); size();
      tick(); void sb.offsetWidth;
      flipFromBrand();
      body.classList.add('sb-on');
      sb.classList.add('show');
      $('.shell').setAttribute('inert', '');
      last = 0; raf = requestAnimationFrame(frame);
      setTimeout(() => sb.classList.add('rain'), 450);
      setTimeout(() => { sb.classList.add('ready'); busy = false; }, REDUCED ? 100 : 1250);
      clockT = setInterval(tick, 1000); driftT = setInterval(drift, 60000);
    }, T);
  }

  function exit() {
    if (!on || busy || performance.now() - enteredAt < 900) return; busy = true;
    sb.classList.remove('ready'); sb.classList.add('leaving');
    flipToBrand();
    clearInterval(clockT); clearInterval(driftT); center.style.transform = '';
    setTimeout(() => { body.classList.remove('sb-imp'); }, REDUCED ? 0 : 320);
    setTimeout(() => { body.classList.remove('sb-on'); }, REDUCED ? 0 : 780);
    setTimeout(() => {
      on = false; cancelAnimationFrame(raf);
      sb.hidden = true; sb.setAttribute('aria-hidden', 'true'); sb.classList.remove('show', 'rain', 'leaving', 'ready', 'attn');
      core.style.transform = '';
      $('.shell').removeAttribute('inert');
      body.classList.remove('sb-anim', 'sb-lock', 'sb-on');
      $$('[style*="--dx"]').forEach(el => { el.style.removeProperty('--dx'); el.style.removeProperty('--dy'); el.style.removeProperty('--d'); });
      busy = false; resetIdle();
    }, REDUCED ? 200 : 1500);
  }

  /* wake on any input */
  ['keydown', 'pointerdown', 'touchstart'].forEach(ev => addEventListener(ev, e => {
    if (!on) return;
    if (ev === 'keydown' && ['Shift', 'Control', 'Alt', 'Meta'].indexOf(e.key) > -1) return;
    e.preventDefault(); e.stopPropagation(); exit();
  }, true));
  addEventListener('resize', () => { if (on) size(); });
  document.addEventListener('themechange', () => { if (on) { readColors(); size(); } });
  coreBtn.addEventListener('click', enter);

  /* optional: enter standby after five idle minutes (off by default) */
  function resetIdle() {
    clearTimeout(idleT);
    if (autoOn && !on) idleT = setTimeout(enter, 5 * 60 * 1000);
  }
  ['pointermove', 'keydown', 'scroll', 'pointerdown'].forEach(ev => addEventListener(ev, () => { if (!on) resetIdle(); }, { passive: true }));
  try { autoOn = localStorage.getItem('axiom-autostandby') === '1'; } catch (e) {}
  resetIdle();

  window.AXIOM_SB = {
    enter, exit, isOn: () => on,
    auto(v) { if (v === undefined) return autoOn; autoOn = !!v; try { localStorage.setItem('axiom-autostandby', autoOn ? '1' : '0'); } catch (e) {} resetIdle(); return autoOn; }
  };
})();
