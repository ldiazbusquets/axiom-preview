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

  /* motherboard plate at the back (z negative) */
  const BZ = -CASE.z / 2 + 1.6;
  let g = grp('board');
  addBox(g, 24.4, 24.4, 0.4, -8, 0, BZ, 'deep', 'board');
  [[-3.5, 3.5], [-3.5, -2.2], [-12.5, 8.5]].forEach(([x, y]) => addBox(g, 1.8, 1.2, 0.5, x, y, BZ + 0.4, 'body', 'board'));
  addBox(g, 4.8, 4.2, 0.9, -2.2, 9.5, BZ + 0.6, 'body', 'board');   /* VRM block */
  addBox(g, 4, 4, 0.9, 1.6, -6.5, BZ + 0.6, 'body', 'board');       /* chipset heatsink */

  /* CPU under the cooler */
  g = grp('cpu'); g.userData.ex.set(0, 0, 9);
  addBox(g, 3.7, 3.7, 0.5, -9.5, 3.5, BZ + 0.5, 'body', 'cpu');
  addBox(g, 6.2, 6.2, 0.35, -9.5, 3.5, BZ + 0.25, 'deep', 'cpu');

  /* cooler: two towers, a fan between them */
  g = grp('cooler'); g.userData.ex.set(0, 0, 16);
  const cz = BZ + 0.4 + 7.25;
  addBox(g, 12.5, 3.4, 14.5, -9.5, 7.6, cz, 'body', 'cooler');
  addBox(g, 12.5, 3.4, 14.5, -9.5, -0.6, cz, 'body', 'cooler');
  addCyl(g, 0.9, 4.4, 'y', -9.5, 3.5, BZ + 0.4 + 1.4, 'deep', 'cooler');
  const cfan = fanRing(g, 5.6, 'y', -9.5, 3.5, cz + 0.2, 'cooler'); spinners.push({ o: cfan, axis: 'y', s: 4 });

  /* memory: four DIMMs */
  g = grp('ram'); g.userData.ex.set(0, 8, 8);
  for (let i = 0; i < 4; i++) {
    addBox(g, 0.9, 13.3, 4.8, -2.4 + i * 1.3, 4, BZ + 0.2 + 2.6, 'body', 'ram');
    addBox(g, 1.0, 11, 0.5, -2.4 + i * 1.3, 4, BZ + 0.2 + 5.2, 'deep', 'ram');
  }

  /* graphics card, fan side towards the viewer */
  g = grp('gpu'); g.userData.ex.set(0, -9, 10);
  const gz = BZ + 0.4 + 2.9;
  addBox(g, 30, 6.4, 5.4, -4, -8.4, gz, 'body', 'gpu');
  addBox(g, 31, 6.8, 0.6, -4, -8.4, gz + 2.8, 'deep', 'gpu');
  [-11, -4, 3].forEach(x => { const f = fanRing(g, 2.55, 'z', x, -8.4, gz + 3.15, 'gpu'); spinners.push({ o: f, axis: 'z', s: 3 }); });
  addBox(g, 1.2, 6.4, 6, 12, -8.4, gz, 'deep', 'gpu');

  /* power supply, SFX */
  g = grp('psu'); g.userData.ex.set(8, 8, 0);
  addBox(g, 12.5, 6.3, 10, 13.4, 10.2, -2.5, 'body', 'psu');
  addBox(g, 11, 0.4, 8.6, 13.4, 13.45, -2.5, 'deep', 'psu');

  /* case fans on the right wall */
  g = grp('fans'); g.userData.ex.set(10, 0, 0);
  [-7, 6.6].forEach(y => {
    addBox(g, 2.5, 12, 12, 19.3, y, 0, 'body', 'fans');
    const f = fanRing(g, 5.6, 'x', 17.9, y, 0, 'fans'); spinners.push({ o: f, axis: 'x', s: 3.4 });
  });

  /* empty M.2 slot: dashed marker only */
  g = grp('ssd'); g.userData.ex.set(0, 0, 6);
  {
    const pts = [[-1.2, -2.2], [6.8, -2.2], [6.8, -0.4], [-1.2, -0.4], [-1.2, -2.2]].map(p => new THREE.Vector3(p[0], p[1] - 1.4, BZ + 0.5));
    const lg = new THREE.BufferGeometry().setFromPoints(pts);
    const dl = new THREE.Line(lg, new THREE.LineDashedMaterial({ dashSize: 0.5, gapSize: 0.35 })); dl.computeLineDistances(); g.add(dl); edges.push({ ln: dl, role: 'accent', id: 'ssd' });
    const hit = new THREE.Mesh(new THREE.BoxGeometry(9, 2.8, 1.4), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false })); hit.position.set(2.8, -3.2, BZ + 0.8); hit.userData.part = 'ssd'; g.add(hit); pickables.push(hit);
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
      const isSel = id === sel, isHover = id === hover;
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
