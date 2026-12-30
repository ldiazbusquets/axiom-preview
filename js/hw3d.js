/* 3D hardware view: the detailed AXIOM-01 model (model/axiom-01.html, Three.js r128) embedded in a frame.
   The model reports clicks through postMessage and takes explode / select / reset commands the same way. */
const ID_FROM_MODEL = { motherboard: 'board', cpu_cooler: 'cooler', ram: 'ram', gpu: 'gpu', psu: 'psu', fans_top: 'fans', fans_bottom: 'fans' };

export function mountHW(host, opts) {
  const { getSel, onSelect } = opts;
  const frame = document.createElement('iframe');
  frame.className = 'hw3d-frame'; frame.title = 'AXIOM-01 3D model'; frame.loading = 'eager';
  frame.setAttribute('allowtransparency', 'true');
  frame.src = 'model/axiom-01.html?embed=1&v=13';
  const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = 'Drag to orbit · scroll to zoom · click a part';
  host.appendChild(frame); host.appendChild(hint);

  let ready = false, pendingEx = null;
  const send = m => { try { frame.contentWindow.postMessage(m, '*'); } catch (e) { /* frame gone */ } };
  function onMsg(e) {
    if (e.source !== frame.contentWindow) return;
    const d = e.data || {};
    if (d.axiom === 'ready') { ready = true; const s = getSel(); if (s) send({ axiom: 'sel', id: s }); if (pendingEx !== null) send({ axiom: 'explode', v: pendingEx }); }
    else if (d.axiom === 'select' && d.id && ID_FROM_MODEL[d.id]) onSelect(ID_FROM_MODEL[d.id]);
  }
  window.addEventListener('message', onMsg);

  return {
    failed: false,
    setSel(id) { if (ready) send({ axiom: 'sel', id }); },
    explode(v) { pendingEx = !!v; if (ready) send({ axiom: 'explode', v: !!v }); },
    refreshColors() {},
    resetView() { send({ axiom: 'reset' }); },
    destroy() { window.removeEventListener('message', onMsg); frame.remove(); hint.remove(); }
  };
}
