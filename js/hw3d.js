/* 3D hardware view: a stylised model of AXIOM-01 in a Lian Li B4-mATX.
   Units are centimetres. Parts are clickable; theme colours come from CSS variables. */
import * as THREE from 'three';
import { OrbitControls } from '../vendor/three/OrbitControls.js';

export function mountHW(host, opts) {
  const { names, getSel, onSelect } = opts;
  const REDUCED = matchMedia('(prefers-reduced-motion: reduce)').matches;
  const canvas = document.createElement('canvas');
  host.appendChild(canvas);
  const tag = document.createElement('div'); tag.className = 'tag'; host.appendChild(tag);
  const hint = document.createElement('div'); hint.className = 'hint'; hint.textContent = 'Drag to orbit · scroll to zoom · click a part'; host.appendChild(hint);

  let renderer;
  try { renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true, powerPreference: 'low-power' }); }
  catch (e) { host.removeChild(canvas); const f = document.createElement('div'); f.className = 'fail'; f.textContent = 'WebGL is not available here. Use the schematic view.'; host.appendChild(f); return { destroy() { f.remove(); tag.remove(); hint.remove(); }, setSel() {}, explode() {}, refreshColors() {}, resetView() {}, failed: true }; }
  renderer.setPixelRatio(Math.min(2, window.devicePixelRatio || 1));
  renderer.outputColorSpace = THREE.SRGBColorSpace;

  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(34, 1, 1, 400);
  const HOME = new THREE.Vector3(44, 26, 62);
  camera.position.copy(HOME);
  const controls = new OrbitControls(camera, canvas);
  controls.enableDamping = true; controls.dampingFactor = 0.08; controls.enablePan = false;
  controls.minDistance = 40; controls.maxDistance = 140; controls.maxPolarAngle = Math.PI * 0.62;
  controls.target.set(0, -1, 0);
  controls.autoRotate = !REDUCED; controls.autoRotateSpeed = 0.55;
  let resumeT = 0;
  controls.addEventListener('start', () => { controls.autoRotate = false; clearTimeout(resumeT); });
  controls.addEventListener('end', () => { clearTimeout(resumeT); if (!REDUCED) resumeT = setTimeout(() => { controls.autoRotate = true; }, 7000); });

  scene.add(new THREE.HemisphereLight(0xffffff, 0x445066, 1.05));
  const key = new THREE.DirectionalLight(0xffffff, 1.6); key.position.set(30, 50, 40); scene.add(key);
  const rim = new THREE.DirectionalLight(0xffffff, 0.7); rim.position.set(-40, 10, -30); scene.add(rim);

  /* ---------- colours ---------- */
  const C = {};
  const mix = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t);
  function readColors() {
    const cs = getComputedStyle(document.documentElement), v = n => cs.getPropertyValue(n).trim();
    C.part = v('--hw-part') || '#222'; C.stroke = v('--hw-stroke') || '#555'; C.dark = v('--hw-dark') || '#111';
    C.text = v('--text') || '#fff'; C.accent = v('--live') || v('--accent') || '#7ca9d4';
    const light = cs.colorScheme.indexOf('light') === 0;
    C.body = mix(C.part, C.text, light ? 0.1 : 0.22);
    C.deep = mix(C.dark, C.text, light ? 0.18 : 0.12);
    C.edge = mix(C.stroke, C.text, light ? 0.1 : 0.45);
  }
  readColors();

  /* ---------- model ---------- */
  const parts = {};            /* id -> THREE.Group */
  const mats = [];             /* { mat, role } for theme refresh */
  const edges = [];            /* { line, role } */
  const pickables = [];

  function material(role, opts2) {
    const m = new THREE.MeshStandardMaterial(Object.assign({ roughness: 0.55, metalness: 0.35 }, opts2 || {}));
    mats.push({ m, role }); return m;
  }
  function addBox(g, w, h, d, x, y, z, role, id) {
    const geo = new THREE.BoxGeometry(w, h, d);
    const mesh = new THREE.Mesh(geo, material(role)); mesh.position.set(x, y, z); mesh.userData.part = id; g.add(mesh); pickables.push(mesh);
    const ln = new THREE.LineSegments(new THREE.EdgesGeometry(geo), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.55 }));
    ln.position.copy(mesh.position); g.add(ln); edges.push({ ln, role: 'edge', id });
    return mesh;
  }
  function addCyl(g, r, len, axis, x, y, z, role, id, seg) {
    const geo = new THREE.CylinderGeometry(r, r, len, seg || 40);
    const mesh = new THREE.Mesh(geo, material(role)); mesh.position.set(x, y, z);
    if (axis === 'z') mesh.rotation.x = Math.PI / 2; if (axis === 'x') mesh.rotation.z = Math.PI / 2;
    mesh.userData.part = id; g.add(mesh); pickables.push(mesh); return mesh;
  }
  function fanRing(g, r, axis, x, y, z, id) {
    const hub = addCyl(g, r * 0.2, 0.5, axis, x, y, z, 'deep', id, 24);
    const ring = new THREE.Mesh(new THREE.TorusGeometry(r * 0.86, 0.12, 8, 48), material('edgeMat')); ring.position.set(x, y, z);
    if (axis === 'x') ring.rotation.y = Math.PI / 2; if (axis === 'y') ring.rotation.x = Math.PI / 2; ring.userData.part = id; g.add(ring); pickables.push(ring);
    const blades = new THREE.Group(); blades.position.set(x, y, z);
    for (let i = 0; i < 7; i++) {
      const b = new THREE.Mesh(new THREE.BoxGeometry(r * 0.78, 0.08, r * 0.3), material('deep'));
      b.position.x = r * 0.52; b.rotation.y = 0.5; const holder = new THREE.Group(); holder.rotation.y = i / 7 * Math.PI * 2; holder.add(b); blades.add(holder); b.userData.part = id; pickables.push(b);
    }
    if (axis === 'z') blades.rotation.x = Math.PI / 2; if (axis === 'x') blades.rotation.z = Math.PI / 2;
    g.add(blades); return blades;
  }
  const grp = id => { const g = new THREE.Group(); g.userData.id = id; g.userData.ex = new THREE.Vector3(); parts[id] = g; scene.add(g); return g; };
  const spinners = [];

  /* case shell: glass faces and edge lines */
  const CASE = { x: 42, y: 28.8, z: 19.1 };
  const shell = new THREE.Group(); scene.add(shell);
  const caseGeo = new THREE.BoxGeometry(CASE.x, CASE.y, CASE.z);
  const caseEdges = new THREE.LineSegments(new THREE.EdgesGeometry(caseGeo), new THREE.LineBasicMaterial({ transparent: true, opacity: 0.9 })); shell.add(caseEdges);
  const glassMat = new THREE.MeshPhysicalMaterial({ transparent: true, opacity: 0.06, roughness: 0.1, metalness: 0, side: THREE.BackSide, depthWrite: false });
  shell.add(new THREE.Mesh(caseGeo, glassMat));
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(90, 60), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0.0 }));
  const grid = new THREE.GridHelper(110, 22, 0x888888, 0x888888); grid.position.y = -CASE.y / 2 - 3; grid.material.transparent = true; grid.material.opacity = 0.14; scene.add(grid);

  /* Layout follows the real B4 interior: board vertical on the back tray (I/O to the rear, left),
     SFX PSU top right with its fan facing the open side, GPU flat on the floor side with fans down,
     three LL120 intake fans underneath and two slim exhaust fans on top. Units: cm, origin at case centre. */
  const BX = -8.1, BY = 0.2, BZ = -7.4;     /* board centre; PCB front face at BZ + 0.12 */
  const PF = BZ + 0.12;
  let g = grp('board');
  addBox(g, 24.4, 24.4, 0.24, BX, BY, BZ, 'deep', 'board');
  addBox(g, 5.6, 17.4, 2.4, BX - 10.2, BY + 8.4, PF + 1.2, 'body', 'board');     /* I/O armor */
  addBox(g, 2.6, 9.6, 2.2, BX - 6.0, BY + 5.2, PF + 1.1, 'body', 'board');       /* left VRM sink */
  addBox(g, 8.2, 2.4, 2.2, BX - 0.3, BY + 10.9, PF + 1.1, 'body', 'board');      /* top VRM sink */
  addBox(g, 4.6, 4.4, 1.1, BX + 7.8, BY - 6.5, PF + 0.55, 'body', 'board');      /* chipset heatsink */
  addBox(g, 9.1, 0.84, 1.1, BX - 6.05, BY - 3.4, PF + 0.55, 'body', 'board');    /* PCIe x16 slot */
  addBox(g, 1.5, 5.2, 0.8, BX + 11.2, BY + 7.6, PF + 0.4, 'body', 'board');      /* 24-pin */

  /* CPU under the cooler */
  g = grp('cpu'); g.userData.ex.set(0, 0, 9);
  addBox(g, 3.7, 3.7, 0.5, BX, BY + 4.3, PF + 0.3, 'body', 'cpu');
  addBox(g, 5.0, 5.0, 0.3, BX, BY + 4.3, PF + 0.15, 'deep', 'cpu');

  /* cooler: NH-D12L, 125 wide, towers either side of one fan, heatpipes toward the viewer */
  g = grp('cooler'); g.userData.ex.set(0, 0, 16);
  const cy = BY + 4.3;
  addBox(g, 5.0, 12.5, 9.9, BX - 4.65, cy, -2.4 + 4.95, 'body', 'cooler');        /* rear tower */
  addBox(g, 3.55, 12.5, 9.9, BX + 3.07, cy, -2.4 + 4.95, 'body', 'cooler');       /* front tower */
  addBox(g, 4.0, 4.2, 0.9, BX, cy, PF + 0.55, 'deep', 'cooler');                  /* base block */
  const cfan = fanRing(g, 6, 'x', BX, cy, 1.95, 'cooler'); spinners.push({ o: cfan, axis: 'x', s: 4 });

  /* memory: four Vengeance RGB Pro sticks */
  g = grp('ram'); g.userData.ex.set(0, 6, 8);
  for (let i = 0; i < 4; i++) {
    const x = BX + 6.1 + 1.26 + (i - 1.5) * 0.84;
    addBox(g, 0.76, 13.3, 5.1, x, BY + 4.65, PF + 0.4 + 2.55, 'body', 'ram');
    addBox(g, 0.8, 11.6, 0.4, x, BY + 4.65, PF + 0.4 + 5.2, 'deep', 'ram');
  }

  /* graphics card: flat above the intake fans, backplate up, its three fans facing down */
  g = grp('gpu'); g.userData.ex.set(0, -4, 12);
  const gx0 = -19.8, gy = -5.55, gz = 0.45;
  addBox(g, 29.9, 5.3, 13.2, gx0 + 14.95, gy, gz, 'body', 'gpu');
  addBox(g, 28.2, 0.25, 11.7, gx0 + 15.4, gy + 2.7, gz - 0.4, 'deep', 'gpu');
  addBox(g, 0.15, 6.2, 12, gx0 - 0.05, gy - 0.4, gz, 'deep', 'gpu');
  [5.1, 15, 24.8].forEach(x => { const f = fanRing(g, 4.6, 'y', gx0 + x, gy - 2.68, 0.25, 'gpu'); spinners.push({ o: f, axis: 'y', s: 3 }); });

  /* power supply, SFX, fan facing the open side */
  g = grp('psu'); g.userData.ex.set(8, 6, 0);
  addBox(g, 12.5, 10, 6.35, 12.85, 5.4, -4.0, 'body', 'psu');
  addBox(g, 11.4, 0.2, 5.4, 12.85, 10.45, -4.0, 'deep', 'psu');
  const pf = fanRing(g, 4.6, 'z', 12.85, 5.4, -0.75, 'psu'); spinners.push({ o: pf, axis: 'z', s: 3 });

  /* case fans: three LL120 intake along the floor, two slim exhaust on top */
  g = grp('fans'); g.userData.ex.set(0, -8, 0);
  [-12, 0, 12].forEach(x => {
    addBox(g, 12, 2.5, 12, x, -12.85, 0, 'body', 'fans');
    const f = fanRing(g, 5.6, 'y', x, -12.85, 0, 'fans'); spinners.push({ o: f, axis: 'y', s: 3.4 });
  });
  g = grp('fansTop'); g.userData.ex.set(0, 8, 0);
  [-11, 1].forEach(x => {
    addBox(g, 12, 1.5, 12, x, 13.0, 0, 'body', 'fans');
    const f = fanRing(g, 5.6, 'y', x, 13.0, 0, 'fans'); spinners.push({ o: f, axis: 'y', s: 3.4 });
  });

  /* empty M.2 slot: dashed marker only */
  g = grp('ssd'); g.userData.ex.set(0, 0, 6);
  {
    const mx = BX - 2.8, my = BY - 4.8;
    const pts = [[-1.1, -3], [1.1, -3], [1.1, 3], [-1.1, 3], [-1.1, -3]].map(p => new THREE.Vector3(mx + p[0], my + p[1], PF + 0.05));
    const lg = new THREE.BufferGeometry().setFromPoints(pts);
    const dl = new THREE.Line(lg, new THREE.LineDashedMaterial({ dashSize: 0.5, gapSize: 0.35 })); dl.computeLineDistances(); g.add(dl); edges.push({ ln: dl, role: 'accent', id: 'ssd' });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(3.4, 7, 1.4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hit.position.set(mx, my, PF + 0.7); hit.userData.part = 'ssd'; g.add(hit); pickables.push(hit);
  }

  /* ---------- colour application ---------- */
  function applyColors() {
    mats.forEach(({ m, role }) => {
      if (role === 'body') m.color.copy(C.body); else if (role === 'deep') m.color.copy(C.deep); else if (role === 'edgeMat') m.color.copy(C.edge);
    });
    edges.forEach(({ ln, role }) => { ln.material.color.copy(role === 'accent' ? new THREE.Color(C.accent) : C.edge); });
    caseEdges.material.color.copy(mix(C.stroke, C.text, 0.35));
    glassMat.color.copy(new THREE.Color(C.text));
    grid.material.color.set(C.stroke);
    style();
  }

  let sel = getSel(), hover = null, ghost = 0, ghostTarget = 0;
  function style() {
    const acc = new THREE.Color(C.accent);
    Object.keys(parts).forEach(id => {
      const pid = id === 'fansTop' ? 'fans' : id, isSel = pid === sel, isHover = pid === hover;
      parts[id].traverse(o => {
        if (o.isMesh && o.material && o.material.emissive) {
          o.material.emissive.copy(acc);
          o.material.emissiveIntensity = isSel ? 0.42 : (isHover ? 0.2 : 0);
        }
        if (o.isLineSegments || o.isLine) {
          const e = edges.find(x => x.ln === o); if (e && e.role !== 'accent') o.material.color.copy(isSel ? acc : C.edge);
          if (o.material) o.material.opacity = isSel ? 1 : (e && e.role === 'accent' ? 1 : 0.55);
        }
      });
    });
    ghostTarget = (sel === 'cpu' || sel === 'board') ? 1 : 0;
  }
  applyColors();

  /* cooler turns see-through when you ask about what is under it */
  function applyGhost() {
    parts.cooler.traverse(o => { if (o.isMesh && o.material) { o.material.transparent = true; o.material.opacity = 1 - ghost * 0.78; o.material.depthWrite = ghost < 0.3; } });
    parts.ram.traverse(o => { if (o.isMesh && o.material && sel === 'board') { o.material.transparent = true; o.material.opacity = 1 - ghost * 0.6; } else if (o.isMesh && o.material) { o.material.opacity = 1; } });
  }

  /* ---------- interaction ---------- */
  const ray = new THREE.Raycaster(), mouse = new THREE.Vector2();
  function pick(ev) {
    const r = canvas.getBoundingClientRect();
    mouse.set(((ev.clientX - r.left) / r.width) * 2 - 1, -((ev.clientY - r.top) / r.height) * 2 + 1);
    ray.setFromCamera(mouse, camera);
    const hit = ray.intersectObjects(pickables, false).find(h => h.object.visible);
    return hit ? hit.object.userData.part : null;
  }
  let down = null;
  canvas.addEventListener('pointerdown', e => { down = { x: e.clientX, y: e.clientY }; });
  canvas.addEventListener('pointerup', e => {
    if (down && Math.hypot(e.clientX - down.x, e.clientY - down.y) < 5) { const id = pick(e); if (id) onSelect(id); }
    down = null;
  });
  canvas.addEventListener('pointermove', e => {
    if (e.buttons) { tag.classList.remove('on'); return; }
    const id = pick(e);
    if (id !== hover) { hover = id; style(); canvas.style.cursor = id ? 'pointer' : ''; }
    if (id) { const r = host.getBoundingClientRect(); tag.textContent = names[id] || id; tag.style.left = (e.clientX - r.left) + 'px'; tag.style.top = (e.clientY - r.top) + 'px'; tag.classList.add('on'); } else tag.classList.remove('on');
  });
  canvas.addEventListener('pointerleave', () => { hover = null; style(); tag.classList.remove('on'); });

  /* ---------- loop ---------- */
  let exploded = 0, exTarget = 0, raf = 0, dead = false, visible = true, last = 0;
  function size() {
    const w = host.clientWidth, h = host.clientHeight;
    if (!w || !h) return; renderer.setSize(w, h, false); camera.aspect = w / h; camera.updateProjectionMatrix();
  }
  const ro = new ResizeObserver(size); ro.observe(host); size();
  const io = new IntersectionObserver(es => { visible = es[0].isIntersecting; }); io.observe(host);

  function frame(ts) {
    if (dead) return; raf = requestAnimationFrame(frame);
    if (!visible || document.hidden) { last = ts; return; }
    const dt = Math.min(0.05, last ? (ts - last) / 1000 : 0.016); last = ts;
    exploded += (exTarget - exploded) * Math.min(1, dt * 5);
    ghost += (ghostTarget - ghost) * Math.min(1, dt * 7);
    Object.keys(parts).forEach(id => { const p = parts[id]; p.position.copy(p.userData.ex).multiplyScalar(exploded); });
    if (!REDUCED) spinners.forEach(s => { s.o.rotation[s.axis] += s.s * dt * (s.o.userData.on ? 1 : 0.35); });
    applyGhost();
    controls.update(); renderer.render(scene, camera);
  }
  raf = requestAnimationFrame(frame);

  return {
    failed: false,
    setSel(id) { sel = id; style(); },
    explode(v) { exTarget = v ? 1 : 0; },
    refreshColors() { readColors(); applyColors(); },
    resetView() { camera.position.copy(HOME); controls.target.set(0, -1, 0); controls.update(); },
    destroy() {
      dead = true; cancelAnimationFrame(raf); ro.disconnect(); io.disconnect(); clearTimeout(resumeT); controls.dispose();
      scene.traverse(o => { if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach(m => m.dispose()); });
      renderer.dispose(); canvas.remove(); tag.remove(); hint.remove();
    }
  };
}
