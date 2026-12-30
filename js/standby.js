/* Standby mode: the dashboard folds into the mark, then a quiet status screen (clock, date, four live readings).
   The layout drifts a few pixels every minute to protect OLED panels. Any key or click wakes it. */
(function () {
  'use strict';
  const $ = (s, r) => (r || document).querySelector(s);
  const $$ = (s, r) => Array.from((r || document).querySelectorAll(s));
  const root = document.documentElement, body = document.body;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const sb = $('#standby');
  const core = $('#sbCore'), center = $('#sbCenter'), coreBtn = $('#coreBtn');
  let on = false, busy = false, enteredAt = 0, clockT = 0, driftT = 0, idleT = 0, autoOn = false;

  /* readout */
  const pad = n => String(n).padStart(2, '0');
  function tick() {
    const d = new Date();
    $('#sbClock').textContent = d.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' });
    $('#sbDate').textContent = d.toLocaleDateString([], { weekday: 'long', month: 'long', day: 'numeric' });
    const api = window.AXIOM_API || {}, s = api.sample ? api.sample() : null;
    const unread = api.unread ? api.unread() : 0;
    const att = !!(api.critical && api.critical());
    sb.classList.toggle('attn', att);
    $('#sbState').textContent = att ? 'Needs attention' : 'Standing by';
    $('#sbStats').innerHTML = s ? [['Uptime', s.up], ['Services', String(s.svc).replace(' of ', ' / ').replace(' services', '')], ['GPU', s.gpu], ['Power', s.pwr]].map(p => '<div><span>' + p[0] + '</span><b>' + p[1] + '</b></div>').join('') : '';
    $('#sbLine').innerHTML = unread ? '<b>' + unread + ' unread alert' + (unread > 1 ? 's' : '') + '</b>' : '';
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
      sb.hidden = false; sb.setAttribute('aria-hidden', 'false');
      tick(); void sb.offsetWidth;
      flipFromBrand();
      body.classList.add('sb-on');
      sb.classList.add('show');
      $('.shell').setAttribute('inert', '');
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
      on = false;
      sb.hidden = true; sb.setAttribute('aria-hidden', 'true'); sb.classList.remove('show', 'leaving', 'ready', 'attn');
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
