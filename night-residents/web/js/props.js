// Furniture and set dressing, built from primitives. Every function adds to a Room (see build.js).
import * as THREE from '../vendor/three.module.js';
import { m, lampMat, glowMat, basic } from './mats.js';
import * as T from './tex.js';

const G = {
  sphere: (r, w = 16, h = 12) => new THREE.SphereGeometry(r, w, h),
  cyl: (r1, r2, h, s = 16) => new THREE.CylinderGeometry(r1, r2, h, s),
  torus: (r, t, s = 8, n = 24) => new THREE.TorusGeometry(r, t, s, n),
  cone: (r, h, s = 16) => new THREE.ConeGeometry(r, h, s),
};

function group(R, x, y, z, ry = 0, dynamic = false) {
  const g = new THREE.Group(); g.position.set(x, y, z); g.rotation.y = ry; (dynamic ? R.dynamic : R.static).add(g); return g;
}
function add(g, geo, mat, x, y, z, opts = {}) {
  const me = new THREE.Mesh(geo, typeof mat === 'string' ? m(mat) : mat);
  me.position.set(x, y, z); if (opts.rx) me.rotation.x = opts.rx; if (opts.ry) me.rotation.y = opts.ry; if (opts.rz) me.rotation.z = opts.rz;
  if (opts.s) me.scale.set(...opts.s);
  me.castShadow = opts.cast !== false; me.receiveShadow = true; g.add(me); return me;
}
const box = (sx, sy, sz) => new THREE.BoxGeometry(sx, sy, sz);
// collider for a footprint rotated by ry around (x,z)
function foot(R, x, z, w, d, ry, h = 1) { R.collide(x - w / 2, z - d / 2, x + w / 2, z + d / 2, h, ry); }

// ---------------- architecture ----------------
export function doricColumn(R, x, z, h, opts = {}) {
  const r = opts.r || 0.32, mat = opts.mat || 'marbleWhite';
  R.box(x, 0, z, r * 2.6, 0.35, r * 2.6, mat);
  R.cyl(x, 0.35, z, r * 1.05, 0.12, mat, { r2: r * 0.95 });
  const shaft = new THREE.CylinderGeometry(r * 0.88, r, h - 0.95, 20, 1, true);
  R.mesh(shaft, m(mat), x, 0.47 + (h - 0.95) / 2, z);
  R.cyl(x, h - 0.48, z, r * 0.9, 0.18, mat, { r2: r * 1.25 });
  R.box(x, h - 0.3, z, r * 2.7, 0.3, r * 2.7, mat);
  R.collide(x - r * 1.2, z - r * 1.2, x + r * 1.2, z + r * 1.2, h);
}

export function arch(R, x, z, w, h, ry, mat = 'whitePaint') {
  // decorative arch moulding over an opening
  const g = group(R, x, 0, z, ry);
  const t = new THREE.TorusGeometry(w / 2, 0.08, 8, 24, Math.PI);
  add(g, t, mat, 0, h - w / 2, 0.02);
}

// coffered ceiling: beams on a grid
export function coffers(R, x0, z0, x1, z1, h, step = 2.4, mat = 'mahogany') {
  R.ceiling(x0, z0, x1, z1, h, m('coffer', 1, 1), { uv: step });
  for (let x = x0 + step; x < x1 - 0.1; x += step) R.box(x, h - 0.32, (z0 + z1) / 2, 0.22, 0.32, z1 - z0, mat, { cast: false });
  for (let z = z0 + step; z < z1 - 0.1; z += step) R.box((x0 + x1) / 2, h - 0.32, z, x1 - x0, 0.32, 0.22, mat, { cast: false });
}

export function rug(R, x, z, w, d, mat = 'carpetRed', ry = 0) {
  const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
  const me = R.mesh(g, m(mat), x, 0.012, z, { ry, cast: false });
  R.surfaces.push({ x0: x - w / 2, z0: z - d / 2, x1: x + w / 2, z1: z + d / 2, kind: 'carpet' });
  return me;
}

// window on a wall, seen from inside. dir: the room-facing normal angle (ry)
export function windowPane(R, x, y, z, w, h, ry, opts = {}) {
  const g = group(R, x, y, z, ry, true);
  const pane = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: T.windowNight(opts.arched !== false, opts.lit).map, transparent: true, emissive: 0xffffff, emissiveMap: T.windowNight(opts.arched !== false, opts.lit).map, emissiveIntensity: 0.25, roughness: 0.1, envMapIntensity: 1 }));
  pane.position.y = h / 2; g.add(pane);
  const sill = new THREE.Mesh(box(w + 0.2, 0.08, 0.25), m(opts.sill || 'whitePaint')); sill.position.set(0, -0.02, 0.1); sill.castShadow = true; g.add(sill);
  if (opts.curtains !== false) {
    for (const s of [-1, 1]) {
      const c = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.24, h + 0.6, 10, 1, true, 0, Math.PI), m(opts.curtain || 'redVelvet'));
      c.material.side = THREE.DoubleSide; c.position.set(s * (w / 2 + 0.1), h / 2 + 0.1, 0.18); c.rotation.y = Math.PI; c.castShadow = true; g.add(c);
    }
  }
  R.windows = R.windows || []; R.windows.push(pane);
  return g;
}

// big chandelier with crystal drops; returns { group, light }
export function chandelier(R, x, y, z, opts = {}) {
  const s = opts.scale || 1, g = group(R, x, y, z, 0, true);
  add(g, G.cyl(0.015, 0.015, 1.2 * s), 'brass', 0, 0.6 * s, 0, { cast: false });
  add(g, G.sphere(0.12 * s), 'brass', 0, 0, 0, { cast: false });
  for (const [r, yy, n] of [[0.7, -0.15, 10], [0.45, -0.45, 8], [0.25, -0.7, 6]]) {
    add(g, G.torus(r * s, 0.018 * s, 6, 32), 'brass', 0, yy * s, 0, { rx: Math.PI / 2, cast: false });
    for (let i = 0; i < n; i++) {
      const a = i / n * Math.PI * 2, cx = Math.cos(a) * r * s, cz = Math.sin(a) * r * s;
      add(g, G.cyl(0.02 * s, 0.025 * s, 0.1 * s, 6), 'whitePaint', cx, yy * s + 0.07 * s, cz, { cast: false });
      add(g, G.sphere(0.022 * s, 6, 4), lampMat(0xffcf8a, opts.dim ? 1.2 : 3), cx, yy * s + 0.14 * s, cz, { cast: false });
      add(g, G.cone(0.03 * s, 0.12 * s, 5), 'crystal', cx, yy * s - 0.1 * s, cz, { rx: Math.PI, cast: false });
    }
  }
  const sp = new THREE.Sprite(glowMat('255,200,140', 0.55)); sp.scale.setScalar(2.6 * s); sp.position.y = -0.35 * s; g.add(sp);
  const L = opts.light === false ? null : R.light('point', x, y - 0.5 * s, z, opts.color || 0xffc88a, opts.intensity ?? 14, { dist: opts.dist || 14, decay: 1.6, flicker: opts.flicker, flickerObjs: [sp] });
  return { group: g, light: L, sprite: sp };
}

export function wallSconce(R, x, y, z, ry, opts = {}) {
  const g = group(R, x, y, z, ry, true);
  add(g, box(0.12, 0.3, 0.05), 'brass', 0, 0, 0.02, { cast: false });
  add(g, G.cyl(0.08, 0.12, 0.18, 10), new THREE.MeshStandardMaterial({ color: 0xf5e6c8, emissive: 0xffb870, emissiveIntensity: opts.off ? 0 : 1.4, roughness: 0.8 }), 0, 0.12, 0.16, { cast: false });
  const sp = new THREE.Sprite(glowMat('255,190,120', 0.5)); sp.scale.setScalar(0.9); sp.position.set(0, 0.12, 0.18); g.add(sp);
  if (opts.off) sp.visible = false;
  let L = null;
  if (opts.light !== false && !opts.off) { const v = new THREE.Vector3(0, 0.1, 0.4).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry); L = R.light('point', x + v.x, y + v.y, z + v.z, 0xffb070, opts.intensity ?? 3, { dist: opts.dist || 6, flicker: opts.flicker, flickerObjs: [sp] }); }
  return { group: g, light: L };
}

export function floorLamp(R, x, z, opts = {}) {
  const g = group(R, x, 0, z);
  add(g, G.cyl(0.18, 0.2, 0.04), 'brass', 0, 0.02, 0);
  add(g, G.cyl(0.02, 0.02, 1.5), 'brass', 0, 0.78, 0);
  const shade = new THREE.Mesh(G.cyl(0.18, 0.3, 0.32, 14), new THREE.MeshStandardMaterial({ color: 0xe8d6b0, emissive: 0xffa860, emissiveIntensity: opts.off ? 0.02 : 0.9, side: THREE.DoubleSide }));
  shade.position.y = 1.6; g.add(shade);
  if (!opts.off) R.light('point', x, 1.5, z, 0xffb070, opts.intensity ?? 3, { dist: 5, flicker: opts.flicker });
  foot(R, x, z, 0.4, 0.4, 0, 1.7);
}

// green-shaded banker's lamp light for desks / bar
export function deskLamp(R, x, y, z, ry = 0, opts = {}) {
  const g = group(R, x, y, z, ry);
  add(g, G.cyl(0.08, 0.09, 0.03), 'brass', 0, 0.015, 0);
  add(g, G.cyl(0.012, 0.012, 0.32), 'brass', 0, 0.18, 0);
  add(g, new THREE.CylinderGeometry(0.06, 0.16, 0.12, 12, 1, true, 0, Math.PI), new THREE.MeshStandardMaterial({ color: 0x0e4a26, roughness: 0.2, side: THREE.DoubleSide, emissive: 0x0a3a1c, emissiveIntensity: 0.4 }), 0, 0.36, 0, { rz: Math.PI / 2, ry: Math.PI / 2 });
  if (opts.light !== false) R.light('point', x, y + 0.3, z, 0xffc890, opts.intensity ?? 2, { dist: 4, flicker: opts.flicker });
}

// ---------------- furniture ----------------
export function sofa(R, x, z, ry = 0, opts = {}) {
  const w = opts.w || 2.1, mat = opts.mat || 'leather', g = group(R, x, 0, z, ry);
  add(g, box(w, 0.42, 0.9), mat, 0, 0.21, 0);
  add(g, box(w, 0.5, 0.22), mat, 0, 0.6, -0.36, { rx: -0.12 });
  for (const s of [-1, 1]) add(g, box(0.2, 0.62, 0.9), mat, s * (w / 2 - 0.1), 0.31, 0);
  for (let i = 0; i < (w > 1.5 ? 3 : 1); i++) add(g, box(w / (w > 1.5 ? 3 : 1) - 0.18, 0.12, 0.62), mat, -w / 2 + 0.1 + (i + 0.5) * (w - 0.2) / (w > 1.5 ? 3 : 1), 0.47, 0.06);
  foot(R, x, z, w, 0.9, ry, 0.7);
}
export function armchair(R, x, z, ry = 0, mat = 'leather') { sofa(R, x, z, ry, { w: 0.95, mat }); }

export function coffeeTable(R, x, z, ry = 0, opts = {}) {
  const g = group(R, x, 0, z, ry), w = opts.w || 1.2, d = opts.d || 0.6;
  add(g, box(w, 0.06, d), opts.top || 'marbleBlack', 0, 0.42, 0);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(g, G.cyl(0.025, 0.02, 0.4, 8), 'brass', sx * (w / 2 - 0.08), 0.2, sz * (d / 2 - 0.08));
  foot(R, x, z, w, d, ry, 0.45);
}

// round dining table with white cloth and chairs; mess = overturned glasses
export function diningTable(R, x, z, opts = {}) {
  const r = opts.r || 0.75, g = group(R, x, 0, z, opts.ry || 0);
  add(g, G.cyl(r, r + 0.05, 0.72, 24), 'whiteCloth', 0, 0.36, 0);
  add(g, G.cyl(r + 0.02, r + 0.02, 0.04, 24), 'whiteCloth', 0, 0.74, 0);
  if (opts.setting !== false) {
    for (let i = 0; i < 6; i++) {
      const a = i / 6 * Math.PI * 2, px = Math.cos(a) * r * 0.7, pz = Math.sin(a) * r * 0.7;
      add(g, G.cyl(0.12, 0.1, 0.02, 14), 'ivory', px, 0.77, pz, { cast: false });
      if (i % 2) add(g, G.cyl(0.03, 0.02, 0.16, 8), 'crystal', px * 0.8, 0.84, pz * 0.8, { cast: false });
    }
    add(g, G.cyl(0.05, 0.08, 0.04, 10), 'brass', 0, 0.78, 0);
    add(g, G.cyl(0.012, 0.012, 0.35, 6), 'whitePaint', 0, 0.97, 0);
    if (opts.candle) { const sp = new THREE.Sprite(glowMat('255,180,90', 0.6)); sp.scale.setScalar(0.5); sp.position.y = 1.17; g.add(sp); R.light('point', x, 1.2, z, 0xffa050, opts.candleI ?? 1.2, { dist: 3.5, flicker: 'candle', flickerObjs: [sp] }); }
  }
  if (opts.chairs !== false) for (let i = 0; i < (opts.nChairs || 4); i++) {
    const a = i / (opts.nChairs || 4) * Math.PI * 2 + (opts.chairOff || 0.4);
    const knocked = opts.knock && i === 1;
    chair(R, x + Math.cos(a) * (r + 0.35), z + Math.sin(a) * (r + 0.35), -a - Math.PI / 2, { knocked, mat: opts.chairMat });
  }
  R.collide(x - r, z - r, x + r, z + r, 0.75);
}

export function chair(R, x, z, ry = 0, opts = {}) {
  const g = group(R, x, 0, z, ry), mat = opts.mat || 'mahogany';
  if (opts.knocked) { g.rotation.x = -Math.PI / 2; g.position.y = 0.42; }
  add(g, box(0.44, 0.06, 0.44), opts.seat || 'redVelvet', 0, 0.46, 0);
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(g, box(0.04, 0.46, 0.04), mat, sx * 0.19, 0.23, sz * 0.19);
  add(g, box(0.44, 0.5, 0.05), mat, 0, 0.74, -0.2);
  add(g, box(0.34, 0.34, 0.03), opts.seat || 'redVelvet', 0, 0.74, -0.17);
  if (!opts.knocked) foot(R, x, z, 0.45, 0.45, ry, 0.5);
}

export function barStool(R, x, z) {
  const g = group(R, x, 0, z);
  add(g, G.cyl(0.2, 0.2, 0.08, 14), 'leather', 0, 0.78, 0);
  add(g, G.cyl(0.03, 0.03, 0.75, 8), 'brass', 0, 0.38, 0);
  add(g, G.torus(0.17, 0.012, 6, 16), 'brass', 0, 0.3, 0, { rx: Math.PI / 2 });
  add(g, G.cyl(0.2, 0.22, 0.03, 14), 'brass', 0, 0.015, 0);
}

// long counter (bar, reception desk). length along local x
export function counter(R, x, z, len, ry = 0, opts = {}) {
  const g = group(R, x, 0, z, ry), d = opts.d || 0.7, h = opts.h || 1.1;
  add(g, box(len, h - 0.06, d), opts.front || 'panelWall', 0, (h - 0.06) / 2, 0);
  add(g, box(len + 0.1, 0.06, d + 0.12), opts.top || 'marbleBlack', 0, h - 0.03, 0.04);
  add(g, box(len, 0.08, 0.05), 'brass', 0, 0.22, d / 2 + 0.06);
  foot(R, x, z, len, d + 0.15, ry, h);
  return g;
}

// back-bar shelves with bottles
export function bottleShelf(R, x, z, len, ry = 0, opts = {}) {
  const g = group(R, x, 0, z, ry);
  add(g, box(len, 2.4, 0.35), 'darkwood', 0, 1.2, 0);
  add(g, box(len - 0.2, 1.4, 0.02), new THREE.MeshStandardMaterial({ color: 0x220e04, emissive: 0x5a3010, emissiveIntensity: 0.4, metalness: 0.9, roughness: 0.15 }), 0, 1.65, 0.18);
  for (const y of [1.05, 1.55, 2.05]) {
    add(g, box(len - 0.1, 0.04, 0.3), 'darkwood', 0, y, 0.15);
    for (let i = 0; i < len / 0.16 - 1; i++) {
      if (Math.random() < 0.15) continue;
      const hh = 0.22 + Math.random() * 0.12, mat = ['bottleGreen', 'bottleAmber', 'crystal'][i % 3];
      add(g, G.cyl(0.035, 0.04, hh, 8), mat, -len / 2 + 0.15 + i * 0.16, y + 0.02 + hh / 2, 0.2, { cast: false });
      add(g, G.cyl(0.012, 0.03, 0.08, 6), mat, -len / 2 + 0.15 + i * 0.16, y + 0.06 + hh, 0.2, { cast: false });
    }
  }
  foot(R, x, z, len, 0.4, ry, 2.4);
}

export function grandPiano(R, x, z, ry = 0) {
  const g = group(R, x, 0, z, ry);
  const shape = new THREE.Shape();
  shape.moveTo(-0.75, 0); shape.lineTo(0.75, 0); shape.lineTo(0.75, 1.0); shape.bezierCurveTo(0.75, 1.9, 0.1, 1.7, -0.1, 2.0); shape.bezierCurveTo(-0.3, 2.25, -0.75, 2.2, -0.75, 1.8); shape.lineTo(-0.75, 0);
  const body = new THREE.ExtrudeGeometry(shape, { depth: 0.32, bevelEnabled: true, bevelSize: 0.02, bevelThickness: 0.02, bevelSegments: 2, curveSegments: 16 });
  body.rotateX(Math.PI / 2);
  add(g, body, 'piano', 0, 1.0, -0.4);
  const lid = new THREE.ExtrudeGeometry(shape, { depth: 0.02, bevelEnabled: false, curveSegments: 16 }); lid.rotateX(Math.PI / 2);
  const lm = add(g, lid, 'piano', 0, 1.02, -0.4); lm.rotation.z = -0.55; lm.position.x = 0.7; lm.position.y = 1.03;
  add(g, box(1.5, 0.1, 0.25), 'piano', 0, 0.75, -0.55);
  add(g, box(1.42, 0.03, 0.14), 'ivory', 0, 0.81, -0.56);
  for (let i = 0; i < 36; i++) if (i % 7 !== 2 && i % 7 !== 6) add(g, box(0.014, 0.025, 0.08), 'piano', -0.68 + i * 0.039, 0.83, -0.53, { cast: false });
  for (const [px, pz] of [[-0.6, -0.4], [0.6, -0.4], [0, 1.4]]) add(g, G.cyl(0.05, 0.04, 0.68, 8), 'piano', px, 0.34, pz);
  add(g, box(0.7, 0.45, 0.35), 'piano', 0, 0.23, -0.95);
  foot(R, x, z + 0.5 * Math.cos(ry), 1.6, 2.4, ry, 1.0);
}

export function pottedPalm(R, x, z, s = 1) {
  const g = group(R, x, 0, z, Math.random() * 6);
  add(g, G.cyl(0.28 * s, 0.2 * s, 0.5 * s, 14), 'pot', 0, 0.25 * s, 0);
  add(g, G.cyl(0.03 * s, 0.05 * s, 1.0 * s, 6), 'palmTrunk', 0, 0.9 * s, 0);
  const fm = m('foliage');
  for (let i = 0; i < 9; i++) {
    const a = i / 9 * Math.PI * 2, pl = new THREE.PlaneGeometry(0.45 * s, 1.5 * s);
    const me = add(g, pl, fm, Math.cos(a) * 0.45 * s, 1.35 * s, Math.sin(a) * 0.45 * s, { cast: true });
    me.rotation.set(0, -a + Math.PI / 2, 0); me.rotateX(-1.0 - Math.random() * 0.3);
  }
  foot(R, x, z, 0.55 * s, 0.55 * s, 0, 1.5);
}

export function palmTree(R, x, z, h = 7) {
  const g = group(R, x, 0, z, Math.random() * 6);
  let px = 0, pz = 0;
  for (let i = 0; i < 8; i++) {
    const seg = add(g, G.cyl(0.16 - i * 0.008, 0.19 - i * 0.008, h / 8 + 0.05, 8), 'palmTrunk', px, (i + 0.5) * h / 8, pz);
    px += 0.04; seg.rotation.z = -0.04;
  }
  const fm = m('foliage');
  for (let i = 0; i < 11; i++) {
    const a = i / 11 * Math.PI * 2, pl = new THREE.PlaneGeometry(1, 3.4);
    const me = add(g, pl, fm, px + Math.cos(a) * 1.3, h + 0.1, pz + Math.sin(a) * 1.3);
    me.rotation.set(0, -a + Math.PI / 2, 0); me.rotateX(-1.25 - Math.random() * 0.25);
  }
  R.collide(x - 0.25, z - 0.25, x + 0.25, z + 0.25, h);
  return g;
}

export function bookshelf(R, x, z, len, ry = 0, h = 2.6) {
  const g = group(R, x, 0, z, ry);
  add(g, box(len, h, 0.4), 'darkwood', 0, h / 2, 0);
  const cols = [0x5a1a14, 0x1a3a24, 0x2a2a4a, 0x6a5020, 0x3a2414, 0x14141a];
  for (let y = 0.35; y < h - 0.3; y += 0.45) {
    add(g, box(len - 0.06, 0.03, 0.36), 'darkwood', 0, y - 0.02, 0.03);
    let px = -len / 2 + 0.08;
    while (px < len / 2 - 0.1) {
      const bw = 0.03 + Math.random() * 0.04, bh = 0.25 + Math.random() * 0.12;
      if (Math.random() > 0.08) add(g, box(bw, bh, 0.26), new THREE.MeshStandardMaterial({ color: cols[(Math.random() * cols.length) | 0], roughness: 0.8 }), px + bw / 2, y + bh / 2, 0.08, { cast: false });
      px += bw + 0.004;
    }
  }
  foot(R, x, z, len, 0.42, ry, h);
}

export function desk(R, x, z, ry = 0, opts = {}) {
  const g = group(R, x, 0, z, ry), w = opts.w || 1.6;
  add(g, box(w, 0.06, 0.8), opts.top || 'mahogany', 0, 0.76, 0);
  for (const s of [-1, 1]) add(g, box(0.42, 0.73, 0.76), opts.mat || 'mahogany', s * (w / 2 - 0.23), 0.365, 0);
  add(g, box(w - 0.9, 0.5, 0.04), opts.mat || 'mahogany', 0, 0.48, -0.36);
  if (opts.papers !== false) for (let i = 0; i < 4; i++) add(g, box(0.21, 0.004, 0.29), 'paper', -0.3 + Math.random() * 0.6, 0.8 + i * 0.002, -0.1 + Math.random() * 0.2, { ry: Math.random() - 0.5, cast: false });
  foot(R, x, z, w, 0.8, ry, 0.8);
  return g;
}

export function bed(R, x, z, ry = 0) {
  const g = group(R, x, 0, z, ry);
  add(g, box(2.0, 0.4, 2.2), 'mahogany', 0, 0.2, 0);
  add(g, box(1.9, 0.25, 2.1), 'whiteCloth', 0, 0.52, 0.02);
  add(g, box(1.95, 0.08, 1.4), 'redVelvet', 0, 0.66, 0.35);
  for (const s of [-1, 1]) add(g, box(0.7, 0.16, 0.42), 'whiteCloth', s * 0.45, 0.72, -0.8);
  add(g, box(2.1, 1.3, 0.12), 'panelWall', 0, 0.65, -1.12);
  foot(R, x, z, 2.1, 2.3, ry, 0.8);
}

export function luggageTrolley(R, x, z, ry = 0) {
  // the brass bellhop trolley used as the item box
  const g = group(R, x, 0, z, ry);
  add(g, box(1.1, 0.05, 0.6), 'redVelvet', 0, 0.28, 0);
  for (const s of [-1, 1]) {
    add(g, G.cyl(0.02, 0.02, 1.6, 8), 'brass', s * 0.5, 1.0, 0);
    add(g, G.torus(0.25, 0.02, 6, 18, Math.PI), 'brass', s * 0.5, 1.8, 0, { ry: Math.PI / 2 });
  }
  add(g, G.cyl(0.02, 0.02, 1.0, 8), 'brass', 0, 1.8, 0.25, { rz: Math.PI / 2 });
  add(g, G.cyl(0.02, 0.02, 1.0, 8), 'brass', 0, 1.8, -0.25, { rz: Math.PI / 2 });
  for (const [sx, sz] of [[-1, -1], [1, -1], [-1, 1], [1, 1]]) add(g, G.cyl(0.07, 0.07, 0.04, 12), 'tyre', sx * 0.48, 0.07, sz * 0.24, { rx: Math.PI / 2 });
  add(g, box(0.6, 0.38, 0.4), 'leather', -0.15, 0.5, 0);
  add(g, box(0.45, 0.3, 0.35), new THREE.MeshStandardMaterial({ color: 0x2c3a5a, roughness: 0.6 }), 0.25, 0.46, 0.02);
  add(g, box(0.4, 0.25, 0.3), new THREE.MeshStandardMaterial({ color: 0x6a4a2a, roughness: 0.6 }), -0.1, 0.82, 0);
  foot(R, x, z, 1.2, 0.7, ry, 1.9);
}

export function radioSet(R, x, y, z, ry = 0) {
  // a police radio on a desk, used to save the game
  const g = group(R, x, y, z, ry, true);
  add(g, box(0.42, 0.2, 0.26), 'gunmetal', 0, 0.1, 0);
  add(g, box(0.3, 0.08, 0.01), new THREE.MeshStandardMaterial({ color: 0x103018, emissive: 0x30ff70, emissiveIntensity: 0.6 }), -0.03, 0.12, 0.131);
  add(g, G.cyl(0.03, 0.03, 0.02, 10), 'blackPlastic', 0.16, 0.13, 0.135, { rx: Math.PI / 2 });
  add(g, G.cyl(0.006, 0.006, 0.4, 5), 'chrome', 0.18, 0.4, -0.08);
  const sp = new THREE.Sprite(glowMat('80,255,140', 0.8)); sp.scale.setScalar(0.35); sp.position.set(-0.03, 0.12, 0.15); g.add(sp);
  R.light('point', x, y + 0.3, z, 0x60ff90, 0.8, { dist: 2.5 });
  return g;
}

export function kitchenCounter(R, x, z, len, ry = 0) {
  const g = group(R, x, 0, z, ry);
  add(g, box(len, 0.88, 0.75), 'kitchenSteel', 0, 0.44, 0);
  add(g, box(len, 0.04, 0.8), 'kitchenSteel', 0, 0.9, 0);
  for (let i = 0; i < len - 0.4; i += 0.9) add(g, box(0.02, 0.6, 0.01), 'chrome', -len / 2 + 0.45 + i, 0.5, 0.38, { cast: false });
  foot(R, x, z, len, 0.8, ry, 0.95);
  return g;
}
export function stove(R, x, z, ry = 0) {
  const g = group(R, x, 0, z, ry);
  add(g, box(1.6, 0.9, 0.9), 'darkMetal', 0, 0.45, 0);
  for (const [px, pz] of [[-0.45, -0.2], [0.45, -0.2], [-0.45, 0.2], [0.45, 0.2]]) add(g, G.torus(0.14, 0.02, 6, 16), 'gunmetal', px, 0.92, pz, { rx: Math.PI / 2 });
  add(g, box(1.7, 0.7, 0.9), 'kitchenSteel', 0, 2.3, -0.1);
  add(g, G.cyl(0.25, 0.25, 0.3, 14), 'steel', -0.45, 1.05, -0.2);
  foot(R, x, z, 1.6, 0.9, ry, 0.95);
}

export function crate(R, x, z, s = 0.7, ry = 0, stack = 1) {
  for (let i = 0; i < stack; i++) R.box(x, i * s, z, s, s, s, 'oak', { ry: ry + i * 0.2, collide: i === 0 });
}

export function barrierTape(R, x0, z0, x1, z1, h = 1) {
  const len = Math.hypot(x1 - x0, z1 - z0);
  const c = document.createElement('canvas'); c.width = 256; c.height = 32; const ctx = c.getContext('2d');
  ctx.fillStyle = '#e2c21a'; ctx.fillRect(0, 0, 256, 32); ctx.fillStyle = '#111'; ctx.font = 'bold 20px Arial'; ctx.fillText('POLICE LINE  DO NOT CROSS', 6, 23);
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.wrapS = THREE.RepeatWrapping; t.repeat.set(len / 2.5, 1);
  const me = R.mesh(new THREE.PlaneGeometry(len, 0.08), new THREE.MeshStandardMaterial({ map: t, side: THREE.DoubleSide, roughness: 0.5 }), (x0 + x1) / 2, h, (z0 + z1) / 2, { ry: -Math.atan2(z1 - z0, x1 - x0), cast: false });
  me.userData.noMerge = true;
}

export function frame(R, x, y, z, ry, seed, w = 0.9, h = 1.15) {
  const g = group(R, x, y, z, ry);
  add(g, box(w + 0.14, h + 0.14, 0.06), 'gold', 0, 0, 0);
  const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: T.painting(seed), roughness: 0.55 }));
  p.position.z = 0.035; g.add(p);
}

export function plaque(R, x, y, z, ry, text, opts = {}) {
  const w = opts.w || 1.2, h = opts.h || 0.3;
  const me = R.mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshStandardMaterial({ map: T.sign(text, opts), roughness: 0.4, metalness: 0.3, emissive: opts.glow ? 0xffffff : 0, emissiveMap: opts.glow ? T.sign(text, opts) : null, emissiveIntensity: opts.glow || 0 }), x, y, z, { ry, cast: false, dynamic: !!opts.dynamic });
  me.userData.noMerge = true;
  return me;
}

// a physical door leaf in a doorway; returns the pivot so it can be animated
export function doorLeaf(R, x, z, ry, w = 1.1, h = 2.3, opts = {}) {
  const pivot = new THREE.Group(); pivot.position.set(x, 0, z); pivot.rotation.y = ry; R.dynamic.add(pivot);
  const leaves = opts.double ? [[-w / 2, w / 2], [w / 2, w / 2]] : [[0, w]];
  for (const [ox, lw] of leaves) {
    const d = new THREE.Mesh(worldBox_(lw - 0.03, h - 0.02, 0.08), m(opts.mat || 'door'));
    d.position.set(opts.double ? ox + (ox < 0 ? lw / 2 : -lw / 2) : 0, h / 2, 0); d.castShadow = true; d.receiveShadow = true; pivot.add(d);
    const kn = new THREE.Mesh(G.sphere(0.04, 8, 6), m('brass')); kn.position.set(d.position.x + (opts.double ? (ox < 0 ? lw / 2 - 0.1 : -lw / 2 + 0.1) : lw / 2 - 0.12), 1.05, 0.07); pivot.add(kn);
    const kn2 = kn.clone(); kn2.position.z = -0.07; pivot.add(kn2);
  }
  // frame
  const fm = m(opts.frame || 'darkwood');
  for (const s of [-1, 1]) { const f = new THREE.Mesh(box(0.12, h + 0.1, 0.3), fm); f.position.set(s * (w / 2 + 0.06), (h + 0.1) / 2, 0); f.castShadow = true; pivot.add(f); }
  const top = new THREE.Mesh(box(w + 0.24, 0.14, 0.3), fm); top.position.set(0, h + 0.07, 0); pivot.add(top);
  return pivot;
}
function worldBox_(sx, sy, sz) { const g = box(sx, sy, sz); return g; }

export function elevatorDoor(R, x, z, ry, opts = {}) {
  const g = group(R, x, 0, z, ry, true);
  const brass = m('brass');
  for (const s of [-1, 1]) { const d = new THREE.Mesh(box(0.6, 2.4, 0.06), brass); d.position.set(s * 0.3, 1.2, 0); d.castShadow = true; d.name = s < 0 ? 'L' : 'R'; g.add(d); }
  const fr = new THREE.Mesh(box(1.6, 0.3, 0.2), m('marbleGreen')); fr.position.set(0, 2.55, 0); g.add(fr);
  for (const s of [-1, 1]) { const p = new THREE.Mesh(box(0.2, 2.7, 0.2), m('marbleGreen')); p.position.set(s * 0.7, 1.35, 0); g.add(p); }
  // floor indicator dial
  const dial = new THREE.Mesh(new THREE.CircleGeometry(0.22, 24, Math.PI, Math.PI), new THREE.MeshStandardMaterial({ color: 0x1a120a, emissive: 0x6a4010, emissiveIntensity: opts.lit ? 1 : 0.15 }));
  dial.position.set(0, 2.75, 0.11); g.add(dial);
  R.collide(x - 0.8, z - 0.15, x + 0.8, z + 0.15, 3, ry);
  return g;
}

// a body lying on the floor (static set dressing). pose seed varies the limbs
export function corpse(R, x, z, ry, opts = {}) {
  const g = group(R, x, 0, z, ry);
  const cl = new THREE.MeshStandardMaterial({ map: T.cloth(opts.color || '#2a2a30', { blood: 2, seed: (x * 13 + z * 7) | 0 }), roughness: 0.85 });
  const skin = new THREE.MeshStandardMaterial({ color: opts.skin || 0x8a6a58, roughness: 0.7 });
  add(g, new THREE.CapsuleGeometry(0.17, 0.5, 4, 10), cl, 0, 0.16, 0, { rx: Math.PI / 2 });
  add(g, G.sphere(0.11), skin, 0, 0.13, -0.52);
  add(g, new THREE.CapsuleGeometry(0.06, 0.55, 3, 8), cl, 0.27, 0.08, -0.25, { rx: Math.PI / 2, ry: 0.5 });
  add(g, new THREE.CapsuleGeometry(0.06, 0.55, 3, 8), cl, -0.3, 0.08, 0.05, { rx: Math.PI / 2, ry: -0.3 });
  add(g, new THREE.CapsuleGeometry(0.08, 0.75, 3, 8), new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.8 }), 0.12, 0.09, 0.62, { rx: Math.PI / 2, ry: 0.15 });
  add(g, new THREE.CapsuleGeometry(0.08, 0.75, 3, 8), new THREE.MeshStandardMaterial({ color: 0x1a1a1e, roughness: 0.8 }), -0.14, 0.09, 0.64, { rx: Math.PI / 2, ry: -0.2 });
  bloodPool(R, x + 0.1, z - 0.1, 1.6 + Math.random(), (x * 3 + z) | 0);
}

export function bloodPool(R, x, z, size = 1.4, seed = 1) {
  const g = new THREE.PlaneGeometry(size, size); g.rotateX(-Math.PI / 2);
  const me = R.mesh(g, new THREE.MeshStandardMaterial({ map: T.bloodSplat(Math.abs(seed) % 6 + 1), transparent: true, depthWrite: false, roughness: 0.15, metalness: 0.1, envMapIntensity: 1.2, polygonOffset: true, polygonOffsetFactor: -4 }), x, 0.015, z, { ry: seed, cast: false });
  me.userData.noMerge = true;
  return me;
}

export function bloodWall(R, x, y, z, ry, size = 1.2, seed = 3) {
  const me = R.mesh(new THREE.PlaneGeometry(size, size * 1.4), new THREE.MeshStandardMaterial({ map: T.bloodSplat(seed), transparent: true, depthWrite: false, roughness: 0.3, polygonOffset: true, polygonOffsetFactor: -4 }), x, y, z, { ry, cast: false });
  me.userData.noMerge = true;
}

// ---------------- vehicles ----------------
export function policeCar(R, x, z, ry, opts = {}) {
  const g = group(R, x, 0, z, ry, true);
  add(g, box(1.9, 0.6, 4.6), 'carBlue', 0, 0.55, 0);
  add(g, box(1.8, 0.04, 4.55), 'carPaint', 0, 0.62, 0, { cast: false });
  add(g, box(1.7, 0.55, 2.3), 'carBlue', 0, 1.12, -0.2);
  add(g, box(1.66, 0.48, 2.0), 'glass', 0, 1.14, -0.2, { cast: false });
  for (const [sx, sz] of [[-1, 1.45], [1, 1.45], [-1, -1.45], [1, -1.45]]) add(g, G.cyl(0.34, 0.34, 0.25, 16), 'tyre', sx * 0.88, 0.34, sz, { rz: Math.PI / 2 });
  add(g, box(1.2, 0.12, 0.3), 'blackPlastic', 0, 1.45, -0.2);
  const red = new THREE.Mesh(box(0.5, 0.1, 0.22), new THREE.MeshStandardMaterial({ color: 0x220000, emissive: 0xff1010, emissiveIntensity: 3 })); red.position.set(-0.32, 1.52, -0.2); g.add(red);
  const blue = new THREE.Mesh(box(0.5, 0.1, 0.22), new THREE.MeshStandardMaterial({ color: 0x000022, emissive: 0x2040ff, emissiveIntensity: 3 })); blue.position.set(0.32, 1.52, -0.2); g.add(blue);
  for (const s of [-1, 1]) { const hl = new THREE.Mesh(box(0.35, 0.14, 0.05), lampMat(0xfff2d0, 3)); hl.position.set(s * 0.6, 0.65, 2.31); g.add(hl); }
  const lr = R.light('point', x, 1.9, z, 0xff1010, 0, { dist: 14, decay: 1.5 });
  const lb = R.light('point', x, 1.9, z, 0x2040ff, 0, { dist: 14, decay: 1.5 });
  const head = R.light('spot', 0, 0.7, 0, 0xfff0d8, 18, { dist: 25, angle: 0.5, pen: 0.4, shadow: false });
  const fwd = new THREE.Vector3(0, 0, 1).applyAxisAngle(new THREE.Vector3(0, 1, 0), ry);
  head.position.set(x + fwd.x * 2.4, 0.7, z + fwd.z * 2.4); head.target.position.set(x + fwd.x * 12, 0, z + fwd.z * 12);
  R.onUpdate((dt, t) => {
    const p = Math.floor(t * 6) % 4;
    red.material.emissiveIntensity = p < 2 ? 4 : 0.2; blue.material.emissiveIntensity = p >= 2 ? 4 : 0.2;
    lr.intensity = p < 2 ? 22 : 0; lb.intensity = p >= 2 ? 26 : 0;
  });
  R.collide(x - 1, z - 2.3, x + 1, z + 2.3, 1.5, ry);
  return g;
}

// a crashed jeepney (the chrome-trimmed Philippine minibus), on fire
export function jeepney(R, x, z, ry, opts = {}) {
  const g = group(R, x, 0, z, ry);
  g.rotation.z = opts.tilt || 0;
  add(g, box(2.0, 1.6, 5.6), 'jeepRed', 0, 1.25, -0.4);
  add(g, box(2.05, 0.3, 5.65), 'chrome', 0, 0.55, -0.4);
  add(g, box(1.9, 0.9, 1.8), 'jeepYellow', 0, 0.95, 2.9);
  add(g, box(2.1, 0.12, 6.2), 'chrome', 0, 2.08, -0.1);
  for (let i = 0; i < 6; i++) add(g, box(2.06, 0.5, 0.6), 'black', 0, 1.6, -2.6 + i * 0.85, { cast: false });
  for (const [sx, sz] of [[-1, 2.6], [1, 2.6], [-1, -2.3], [1, -2.3]]) add(g, G.cyl(0.42, 0.42, 0.3, 16), 'tyre', sx * 0.95, 0.42, sz, { rz: Math.PI / 2 });
  add(g, G.cyl(0.08, 0.08, 1.2, 8), 'chrome', 0.5, 2.6, 3.6, { rx: 0.3 }); // the bonnet ornament horse pole
  add(g, box(0.5, 0.3, 0.06), 'chrome', 0.5, 3.1, 3.75);
  if (opts.fire) fire(R, x, 1.8, z, opts.fireScale || 1);
  R.collide(x - 1.1, z - 3.5, x + 1.1, z + 3.9, 2.2, ry);
}

// animated fire: additive sprites and a flickering orange light
export function fire(R, x, y, z, s = 1) {
  const g = group(R, x, y, z, 0, true), sprites = [];
  for (let i = 0; i < 9; i++) { const sp = new THREE.Sprite(glowMat(i % 3 ? '255,120,30' : '255,190,80', 0.9)); sp.position.set((Math.random() - 0.5) * 1.4 * s, Math.random() * s, (Math.random() - 0.5) * 2.5 * s); sp.userData = { base: sp.position.clone(), ph: Math.random() * 10 }; g.add(sp); sprites.push(sp); }
  const L = R.light('point', x, y + 1, z, 0xff7a2a, 30 * s, { dist: 16 * s, decay: 1.6, flicker: 'fire', flickerObjs: sprites });
  R.onUpdate((dt, t) => { for (const sp of sprites) { const u = sp.userData; const k = (t * 1.4 + u.ph) % 1; sp.position.set(u.base.x, u.base.y + k * 1.6 * s, u.base.z); sp.scale.setScalar((1.6 - k * 1.2) * s); sp.material.opacity = 0.9 * (1 - k); } });
  return L;
}

export function lampPost(R, x, z, opts = {}) {
  const g = group(R, x, 0, z);
  add(g, G.cyl(0.12, 0.16, 0.6, 10), 'darkMetal', 0, 0.3, 0);
  add(g, G.cyl(0.05, 0.07, 4.2, 10), 'darkMetal', 0, 2.4, 0);
  const globe = new THREE.Mesh(G.sphere(0.25, 14, 10), lampMat(opts.off ? 0x111111 : 0xffe1b0, opts.off ? 0 : 2.5)); globe.position.y = 4.7; g.add(globe);
  if (!opts.off) { const sp = new THREE.Sprite(glowMat('255,220,170', 0.7)); sp.scale.setScalar(2.2); sp.position.y = 4.7; R.dynamic.add(sp); sp.position.add(new THREE.Vector3(x, 0, z)); R.light('point', x, 4.4, z, 0xffd9a8, opts.intensity ?? 20, { dist: 14, decay: 1.6, flicker: opts.flicker, flickerObjs: [sp] }); }
  R.collide(x - 0.15, z - 0.15, x + 0.15, z + 0.15, 4);
}

export function railing(R, x0, z0, x1, z1, h = 1.0, mat = 'whitePaint') {
  const len = Math.hypot(x1 - x0, z1 - z0), ry = -Math.atan2(z1 - z0, x1 - x0), n = Math.floor(len / 0.3);
  const g = group(R, (x0 + x1) / 2, 0, (z0 + z1) / 2, ry);
  add(g, box(len, 0.08, 0.14), mat, 0, h, 0);
  add(g, box(len, 0.06, 0.1), mat, 0, 0.1, 0);
  for (let i = 0; i <= n; i++) add(g, G.cyl(0.035, 0.05, h - 0.1, 8), mat, -len / 2 + i * len / n, h / 2, 0, { cast: true });
  R.collide(Math.min(x0, x1) - 0.08, Math.min(z0, z1) - 0.08, Math.max(x0, x1) + 0.08, Math.max(z0, z1) + 0.08, h);
}

export function boat(R, x, z, ry) {
  const g = group(R, x, -0.3, z, ry, true);
  const shape = new THREE.Shape(); shape.moveTo(-1.4, -4); shape.lineTo(1.4, -4); shape.lineTo(1.5, 2); shape.quadraticCurveTo(0, 5, -1.5, 2); shape.lineTo(-1.4, -4);
  const hull = new THREE.ExtrudeGeometry(shape, { depth: 1.4, bevelEnabled: false }); hull.rotateX(-Math.PI / 2);
  add(g, hull, 'boat', 0, 0, 0);
  add(g, box(2.2, 1.3, 2.2), 'boat', 0, 2.0, -1.0);
  add(g, box(2.0, 0.5, 1.9), 'glass', 0, 2.3, -0.9, { cast: false });
  add(g, box(2.9, 0.15, 0.2), 'orange', 0, 1.4, -4.0);
  const bl = new THREE.Mesh(G.sphere(0.12), new THREE.MeshStandardMaterial({ emissive: 0x3060ff, emissiveIntensity: 4, color: 0 })); bl.position.set(0, 2.9, -1); g.add(bl);
  const sl = R.light('spot', x, 3, z, 0xffffff, 0, { dist: 40, angle: 0.25, pen: 0.3 });
  return { g, sl, bl };
}
