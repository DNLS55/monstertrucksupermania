// Hand-modelled Bangkok landmarks, placed at their real positions (from OpenStreetMap coordinates and
// public photos): King Power Mahanakhon, State Tower, ICONSIAM, the Grand Palace with Wat Phra Kaew,
// Wat Pho, the Democracy Monument, the Golden Mount, the Ananta Samakhom Throne Hall, Loha Prasat –
// plus 7-Eleven shops along the streets and, in Lumpini, evening aerobics and monitor lizards.
// Each landmark is merged into a few meshes (one per material) to keep draw calls low.
import * as THREE from 'three';
import * as T from './tex.js';
import { concat } from './bake.js';

// ------------------------------------------------------------------ geometry kit
function prep(g, color) {
  g = g.index ? g.toNonIndexed() : g;
  const n = g.attributes.position.count;
  if (!g.attributes.uv) g.setAttribute('uv', new THREE.BufferAttribute(new Float32Array(n * 2), 2));
  if (!g.attributes.normal) g.computeVertexNormals();
  const c = new THREE.Color(color), a = new Float32Array(n * 3);
  for (let i = 0; i < n; i++) { a[i * 3] = c.r; a[i * 3 + 1] = c.g; a[i * 3 + 2] = c.b; }
  g.setAttribute('color', new THREE.BufferAttribute(a, 3));
  for (const k of Object.keys(g.attributes)) if (!['position', 'normal', 'uv', 'color'].includes(k)) g.deleteAttribute(k);
  return g;
}
class Kit {
  constructor() { this.parts = {}; this.m = new THREE.Matrix4(); }
  add(key, g, color, x = 0, y = 0, z = 0, ry = 0, s = 1) {
    g = prep(g, color);
    if (s !== 1) g.scale(s, s, s);
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    (this.parts[key] = this.parts[key] || []).push(g);
    return g;
  }
  box(key, color, w, h, d, x, y, z, ry = 0) { return this.add(key, new THREE.BoxGeometry(w, h, d), color, x, y + h / 2, z, ry); }
  cyl(key, color, rt, rb, h, seg, x, y, z, ry = 0) { return this.add(key, new THREE.CylinderGeometry(rt, rb, h, seg), color, x, y + h / 2, z, ry); }
  lathe(key, color, pts, seg, x, y, z, ry = 0) { return this.add(key, new THREE.LatheGeometry(pts.map(([r, h]) => new THREE.Vector2(r, h)), seg), color, x, y, z, ry); }
  // a Thai gable roof: a steep triangular prism, w wide at the eaves, h high, L long (along local z)
  gable(key, color, w, h, L, x, y, z, ry = 0) {
    const s = new THREE.Shape(); s.moveTo(-w / 2, 0); s.lineTo(w / 2, 0); s.lineTo(0, h); s.closePath();
    const g = new THREE.ExtrudeGeometry(s, { depth: L, bevelEnabled: false }); g.translate(0, 0, -L / 2);
    return this.add(key, g, color, x, y, z, ry);
  }
  // a glass box whose windows line up with the city's tower texture
  glass(color, w, h, d, x, y, z, ry = 0) {
    const g = prep(new THREE.BoxGeometry(w, h, d), color); g.translate(0, h / 2, 0);
    const p = g.attributes.position, n = g.attributes.normal, uv = g.attributes.uv;
    for (let i = 0; i < p.count; i++) {
      const nx = Math.abs(n.getX(i)), ny = Math.abs(n.getY(i));
      if (ny > 0.5) uv.setXY(i, 0.01, 0.01); else uv.setXY(i, (nx > 0.5 ? p.getZ(i) : p.getX(i)) / 26, p.getY(i) / 30);
    }
    if (ry) g.rotateY(ry);
    g.translate(x, y, z);
    (this.parts.glass = this.parts.glass || []).push(g);
    return g;
  }
  build(mats, shadows) {
    const grp = new THREE.Group();
    for (const [k, list] of Object.entries(this.parts)) {
      const m = new THREE.Mesh(concat(list), mats[k]); m.castShadow = shadows && k !== 'glow'; m.receiveShadow = shadows; grp.add(m);
      for (const g of list) g.dispose();
    }
    return grp;
  }
}

function materials() { // a fresh set per world: the night glow scales each world's own materials
  const ft = T.facadeSet('tower');
  const MATS = {
    plaster: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.75 }),
    stone: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.55 }),
    tile: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.1 }),
    gold: new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.3, metalness: 0.75, emissive: '#8a5a00', emissiveIntensity: 0.45 }),
    glass: new THREE.MeshStandardMaterial({ map: ft.map, emissive: '#ffffff', emissiveMap: ft.emissiveMap, emissiveIntensity: 0, vertexColors: true, roughness: 0.12, metalness: 0.65, envMapIntensity: 1.6 }),
    glow: new THREE.MeshStandardMaterial({ vertexColors: true, emissive: '#ffffff', emissiveIntensity: 0.35, roughness: 0.5 }),
  };
  MATS.gold.userData.keep = true; MATS.glow.userData.keep = true;
  return MATS;
}

// ------------------------------------------------------------------ the landmarks
const GOLD = '#ffd04a', WHITE = '#f4f1ea', CREAM = '#efe4c8', ORANGE = '#d9581c', GREEN = '#2f7d4a', RED = '#b3261e';

function mahanakhon(K) { // 314 m, the "pixelated" tower: a ribbon of jutting cubes spirals up the glass
  const W = 38, H = 300, step = 4.4, cols = 8, cw = W / cols;
  K.glass('#dcebf6', W, H, W, 0, 0, 0);
  for (let y = 0; y < H; y += step * 2) K.box('stone', '#e9eef0', W + 0.4, 0.5, W + 0.4, 0, y, 0); // the bright floor lines
  let seed = 7; const R = () => ((seed = (seed * 16807) % 2147483647) / 2147483647);
  for (let y = 12; y < H + 12; y += step) {
    const bc = ((y / H) * 6) % 4; // where the ribbon is round the four faces: one and a half turns
    for (let f = 0; f < 4; f++) for (let c = 0; c < cols; c++) {
      let d = Math.abs(f + (c + 0.5) / cols - bc); d = Math.min(d, 4 - d);
      if (d > 0.6 || (y > H - 6 && R() < 0.5)) continue;
      const out = Math.max(1, Math.round(R() * 3 * (1 - d * 1.4))); // cubes jut 1–3 cells
      for (let k = 0; k < out; k++) {
        const u = -W / 2 + cw * (c + 0.5), o = W / 2 + cw * (k + 0.5) - 0.3;
        const [x, z] = [[u, o], [o, -u], [-u, -o], [-o, u]][f];
        if (R() < 0.55) K.box('stone', R() < 0.5 ? '#f2f4f5' : '#cfd8de', cw - 0.15, step - 0.15, cw - 0.15, x, y - step, z);
        else K.glass(R() < 0.5 ? '#e4f1fb' : '#b9d3e4', cw - 0.15, step - 0.15, cw - 0.15, x, y - step, z);
      }
    }
  }
  for (let i = 0; i < 14; i++) K.box('stone', '#eef2f4', cw, step * (1 + (i % 3)), cw, -W / 2 + cw * (0.5 + (i * 3) % cols), H, -W / 2 + cw * (0.5 + (i * 5) % cols)); // pixel crown
}

function stateTower(K) { // 247 m, neoclassical, with the golden dome of the Sky Bar
  K.box('plaster', '#d8d4cc', 70, 26, 52, 0, 0, 0);
  K.cyl('plaster', '#e3dfd6', 19, 21, 168, 8, 0, 26, 0, Math.PI / 8);
  for (let y = 40; y < 190; y += 9) K.cyl('stone', '#bdb7ad', 21.5, 21.5, 0.8, 8, 0, y, 0, Math.PI / 8); // balcony bands
  K.cyl('plaster', '#eeeae2', 13, 13, 20, 16, 0, 194, 0); // the columned drum
  for (let i = 0; i < 16; i++) { const a = i / 16 * Math.PI * 2; K.cyl('stone', '#ffffff', 0.7, 0.7, 18, 8, Math.cos(a) * 14, 195, Math.sin(a) * 14); }
  K.cyl('stone', '#d8d4cc', 15, 15, 1.5, 16, 0, 213, 0);
  K.lathe('gold', GOLD, [[13.5, 0], [13.2, 3], [12, 7], [9.5, 10.5], [6, 13], [2, 14.5], [0.01, 15]], 24, 0, 214.5, 0);
  K.cyl('gold', GOLD, 1.6, 2.2, 6, 12, 0, 229, 0);
  K.cyl('gold', GOLD, 0.05, 0.9, 12, 8, 0, 235, 0);
}

function iconsiam(K) { // the riverside mall and its two towers
  const pts = [[-110, -20], [-80, -55], [40, -60], [110, -25], [105, 30], [30, 55], [-90, 45]];
  const s = new THREE.Shape(); pts.forEach(([x, z], i) => (i ? s.lineTo(x, -z) : s.moveTo(x, -z))); s.closePath();
  const g = new THREE.ExtrudeGeometry(s, { depth: 38, bevelEnabled: false }); g.rotateX(-Math.PI / 2);
  K.add('stone', g, '#c7dbe6');
  for (let i = 0; i < 5; i++) K.box('glow', '#fff4d6', 180 - i * 18, 0.8, 1.2, -5, 6 + i * 7, -58 + i * 0.5); // lit bands on the river front
  K.glass('#9fc4d8', 46, 300, 34, -60, 0, 70);
  K.glass('#b3cde0', 42, 262, 32, 10, 0, 80);
  K.box('glow', '#e8f6ff', 47, 3, 35, -60, 300, 70); K.box('glow', '#e8f6ff', 43, 3, 33, 10, 262, 80);
}

// a tiered Thai roof over a hall: orange with green borders, golden finials
function thaiRoof(K, w, L, y, tiers = 3, ry = 0, x = 0, z = 0) {
  for (let i = 0; i < tiers; i++) {
    const ww = w * (1 - i * 0.12), LL = L * (1 - i * 0.16) , hh = w * 0.42 * (1 - i * 0.1), yy = y + i * w * 0.18;
    const d = [Math.sin(ry), Math.cos(ry)];
    K.gable('tile', GREEN, ww + 1.2, hh * 0.9, LL + 1.2, x, yy - 0.3, z, ry); // green trim shows at the eaves
    K.gable('tile', ORANGE, ww, hh, LL, x, yy, z, ry);
    if (i === tiers - 1) for (const sgn of [-1, 1]) K.add('gold', new THREE.ConeGeometry(0.35, 3.2, 6).rotateX(sgn * 0.5), GOLD, x + d[0] * sgn * LL / 2, yy + hh + 0.8, z + d[1] * sgn * LL / 2); // chofa
  }
}
function hall(K, w, L, h, x, z, ry, wall = WHITE) {
  K.add('plaster', new THREE.BoxGeometry(w, h, L), wall, x, h / 2, z, ry);
  K.add('plaster', new THREE.BoxGeometry(w + 3, 1.2, L + 3), '#e7e2d8', x, 0.6, z, ry); // terrace
  thaiRoof(K, w + 2, L + 2, h, 3, ry, x, z);
}
// tall stacked spire on a square base (the prasat roofs of the palace halls)
function prasat(K, base, y, h, x, z) {
  for (let i = 0; i < 5; i++) { const r = base * (1 - i * 0.16), hh = h * 0.1; K.cyl('tile', i % 2 ? GREEN : ORANGE, r * 0.62, r, hh, 4, x, y + i * hh, z, Math.PI / 4); }
  K.cyl('gold', GOLD, 0.05, base * 0.25, h * 0.55, 8, x, y + h * 0.5, z);
}
function chedi(K, r, h, color, x, z, seg = 24, key = 'gold') { // bell-shaped stupa
  K.lathe(key, color, [[r, 0], [r, h * 0.05], [r * 0.85, h * 0.06], [r * 0.85, h * 0.11], [r * 0.72, h * 0.12], [r * 0.72, h * 0.17],
    [r * 0.78, h * 0.25], [r * 0.74, h * 0.36], [r * 0.55, h * 0.44], [r * 0.3, h * 0.48], [r * 0.3, h * 0.53], [r * 0.18, h * 0.56], [r * 0.12, h * 0.75], [r * 0.04, h * 0.95], [0.01, h]], seg, x, 0, z);
}
function prang(K, r, h, color, x, z) { // corn-cob Khmer-style tower
  K.lathe('tile', color, [[r, 0], [r, h * 0.12], [r * 0.8, h * 0.14], [r * 0.82, h * 0.3], [r * 0.7, h * 0.5], [r * 0.5, h * 0.68], [r * 0.32, h * 0.8], [r * 0.12, h * 0.88], [0.01, h * 0.9]], 8, x, 0, z, Math.PI / 8);
  K.cyl('gold', GOLD, 0.03, r * 0.1, h * 0.12, 6, x, h * 0.88, z);
}

function chakri(K) { // Chakri Maha Prasat: a European-style hall crowned with three Thai spires
  K.box('plaster', WHITE, 64, 15, 18, 0, 0, 0); K.box('plaster', '#e7e2d8', 66, 1.5, 20, 0, 15, 0);
  for (let i = -7; i <= 7; i++) K.cyl('stone', '#ffffff', 0.6, 0.6, 13, 8, i * 4.2, 1, 9.6);
  K.box('plaster', WHITE, 24, 6, 16, 0, 16.5, 0);
  for (const [x, h, b] of [[-24, 20, 6], [0, 30, 9], [24, 20, 6]]) prasat(K, b, x === 0 ? 22.5 : 16.5, h, x, 0);
}
function dusit(K) { // Dusit Maha Prasat: a cross-shaped hall under one tall spire
  hall(K, 14, 40, 9, 0, 0, 0); hall(K, 14, 40, 9, 0, 0, Math.PI / 2);
  prasat(K, 8, 15, 30, 0, 0);
}
function watPhraKaew(K, o) { // the ordination hall, the golden chedi, the mondop and the royal pantheon
  hall(K, 20, 46, 11, o.ub[0], o.ub[1], Math.PI / 2, '#f1e6c8');
  K.box('gold', GOLD, 20.5, 2.2, 46.5, o.ub[0], 3, o.ub[1], Math.PI / 2);
  chedi(K, 10, 40, GOLD, o.ch[0], o.ch[1]);
  K.box('plaster', '#5f8d4e', 15, 10, 15, o.mo[0], 1.5, o.mo[1]); prasat(K, 8, 11.5, 22, o.mo[0], o.mo[1]);
  hall(K, 16, 24, 10, o.pt[0], o.pt[1], 0, '#f6e7c1'); prang(K, 4, 18, '#d8a031', o.pt[0], o.pt[1]);
  for (let i = 0; i < 6; i++) prang(K, 2.6, 14, ['#3a8fd1', '#e86a8a', '#3fa860', '#9b5fc0', '#e8b923', '#ef7b3a'][i], o.pr[0], o.pr[1] + i * 9);
}
function watPho(K, o) { // four great tiled chedis and the hall of the Reclining Buddha
  [['#2f9e5b', -9, -9], ['#f3f0e6', 9, -9], ['#e8c23a', -9, 9], ['#2f6fd1', 9, 9]].forEach(([c, dx, dz]) => chedi(K, 8.5, 42, c, o.ch[0] + dx, o.ch[1] + dz, 12, 'tile'));
  hall(K, 18, 56, 12, o.rb[0], o.rb[1], Math.PI / 2, '#f3ead2');
}

function democracy(K, s) { // Democracy Monument: four wing pylons round a turret with the golden constitution
  K.cyl('plaster', '#e9dfc7', 22 * s, 23 * s, 1.4, 32, 0, 0, 0);
  for (let i = 0; i < 4; i++) {
    const a = i * Math.PI / 2 + Math.PI / 4, x = Math.cos(a) * 15 * s, z = Math.sin(a) * 15 * s;
    const sh = new THREE.Shape(); sh.moveTo(-3, 0); sh.lineTo(3, 0); sh.lineTo(2.2, 18); sh.quadraticCurveTo(0, 25, -1.4, 24); sh.lineTo(-3, 0);
    const g = new THREE.ExtrudeGeometry(sh, { depth: 1.6, bevelEnabled: false }); g.translate(0, 0, -0.8); g.scale(s, s, s);
    K.add('plaster', g, '#efe7d3', x, 1.4, z, -a + Math.PI / 2);
  }
  K.cyl('plaster', '#e9dfc7', 4 * s, 4.6 * s, 3 * s, 16, 0, 1.4, 0);
  K.cyl('stone', '#d9cfb5', 3.2 * s, 3.2 * s, 2.5 * s, 16, 0, 1.4 + 3 * s, 0);
  K.cyl('gold', GOLD, 1.6 * s, 2.4 * s, 1.2 * s, 12, 0, 1.4 + 5.5 * s, 0);
  K.box('gold', GOLD, 2.6 * s, 0.8 * s, 1.8 * s, 0, 1.4 + 6.7 * s, 0);
}
function goldenMount(K) { // Wat Saket: a wooded hill with a white terrace and a golden chedi
  K.lathe('plaster', '#5d7f3e', [[62, 0], [55, 8], [44, 20], [33, 32], [24, 40], [20, 44], [0.01, 44.5]], 20, 0, 0, 0);
  K.cyl('plaster', WHITE, 20, 21, 6, 20, 0, 41, 0);
  for (let i = 0; i < 20; i++) { const a = i / 20 * Math.PI * 2; K.box('plaster', WHITE, 1.2, 1.4, 1.2, Math.cos(a) * 20.5, 47, Math.sin(a) * 20.5); }
  chedi(K, 11, 32, GOLD, 0, 0); K.parts.gold[K.parts.gold.length - 1].translate(0, 47, 0);
}
function lohaPrasat(K) { // the "metal castle" of Wat Ratchanatdaram, 37 black-and-gold spires
  for (let i = 0; i < 3; i++) K.box('plaster', '#d9cdb4', 48 - i * 14, 8, 48 - i * 14, 0, i * 8, 0);
  const sp = (x, z, y, h) => { K.cyl('stone', '#3a2d28', 0.05, 2.2, h, 4, x, y, z, Math.PI / 4); K.cyl('gold', GOLD, 0.02, 0.4, 3, 6, x, y + h, z); };
  for (const lvl of [[0, 21, 6], [1, 14, 5], [2, 7, 4]]) {
    const [i, r, n] = lvl;
    for (let k = 0; k < n; k++) for (const [ax, az] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const t = -r + (2 * r) * k / (n - 1 || 1); sp(ax ? ax * r : t, az ? az * r : t, (i + 1) * 8, 7 - i); }
  }
  sp(0, 0, 24, 16);
}
function anantaSamakhom(K) { // the marble throne hall at the Royal Plaza, with its green-grey domes
  K.box('stone', '#f2efe8', 112, 20, 48, 0, 0, 0);
  for (let i = -12; i <= 12; i++) K.cyl('stone', '#ffffff', 0.9, 0.9, 16, 10, i * 4.4, 2, 24.8);
  K.box('stone', '#e8e3d9', 114, 2, 50, 0, 20, 0);
  const dome = (r, x, z, y) => { K.cyl('stone', '#f2efe8', r, r, r * 0.9, 20, x, y, z); K.lathe('tile', '#7fa39c', [[r * 1.05, 0], [r, r * 0.3], [r * 0.85, r * 0.65], [r * 0.55, r * 0.92], [0.01, r * 1.05]], 24, x, y + r * 0.9, z); K.cyl('gold', GOLD, 0.2, r * 0.12, r * 0.5, 8, x, y + r * 1.9, z); };
  dome(13, 0, 0, 22);
  for (const [x, z] of [[-40, 12], [40, 12], [-40, -12], [40, -12], [-20, 0], [20, 0]]) dome(5.5, x, z, 22);
}

// where each landmark is: lon, lat, builder, how much city to clear round it (m), how far it is seen (m)
const LANDMARKS = [
  { id: 'mahanakhon', lon: 100.52838, lat: 13.72340, build: mahanakhon, clear: 34, seen: 2600, half: 28 },
  { id: 'statetower', lon: 100.51692, lat: 13.72165, build: stateTower, clear: 42, seen: 2400, half: 36 },
  { id: 'iconsiam', lon: 100.51040, lat: 13.72670, build: iconsiam, clear: 120, seen: 2600, half: 80 },
  { id: 'chakri', lon: 100.49141, lat: 13.74964, build: chakri, clear: 40, seen: 900, half: 34, ry: Math.PI, palace: true },
  { id: 'dusit', lon: 100.49051, lat: 13.75015, build: dusit, clear: 26, seen: 900, half: 22, palace: true },
  // centred on the golden Phra Si Rattana Chedi; the ordination hall lies to the south-east
  { id: 'watphrakaew', lon: 100.49229, lat: 13.75161, build: (K) => watPhraKaew(K, { ch: [0, 0], mo: [24, 0], pt: [48, 0], ub: [44, 46], pr: [92, -24] }), clear: 70, seen: 900, half: 30, palace: true },
  { id: 'watpho', lon: 100.49168, lat: 13.74652, build: (K) => watPho(K, { ch: [62, 12], rb: [0, 0] }), clear: 80, seen: 900, half: 34 },
  { id: 'democracy', lon: 100.50185, lat: 13.75669, build: (K, s) => democracy(K, s), clear: 26, seen: 900, half: 22, scalable: true },
  { id: 'goldenmount', lon: 100.50660, lat: 13.75380, build: goldenMount, clear: 64, seen: 1800, half: 62 },
  { id: 'lohaprasat', lon: 100.50416, lat: 13.75481, build: lohaPrasat, clear: 32, seen: 1000, half: 26 },
  { id: 'ananta', lon: 100.51304, lat: 13.77172, build: anantaSamakhom, clear: 64, seen: 1600, half: 58 },
];

function toLocal(course, lon, lat) {
  const [o0, o1] = course.origin;
  return [(lon - o0) * 111320 * Math.cos(o1 * Math.PI / 180), -(lat - o1) * 110540];
}
function nearestOnTrack(track, x, z) {
  let best = 1e18, bi = 0;
  for (let i = 0; i < track.n; i++) { const d = (track.x[i] - x) ** 2 + (track.z[i] - z) ** 2; if (d < best) { best = d; bi = i; } }
  return [Math.sqrt(best), bi];
}
export function inPoly(x, z, poly) {
  let c = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) { const [xi, zi] = poly[i], [xj, zj] = poly[j]; if ((zi > z) !== (zj > z) && x < (xj - xi) * (z - zi) / (zj - zi) + xi) c = !c; }
  return c;
}

/** Works out which landmarks this course shows and where (nudged clear of the road). Call before the city is built. */
export function planLandmarks(course, track) {
  const out = [];
  for (const L of LANDMARKS) {
    let [x, z] = toLocal(course, L.lon, L.lat);
    const [d, i] = nearestOnTrack(track, x, z);
    if (d > L.seen) continue;
    let scale = 1;
    const room = d - course.half - 3;
    if (room < L.half) {
      if (L.scalable) scale = Math.max(0.45, room / L.half);
      else { // push it back from the road along the line from the nearest road point
        const dx = x - track.x[i], dz = z - track.z[i], l = Math.hypot(dx, dz) || 1;
        x = track.x[i] + dx / l * (course.half + 3 + L.half); z = track.z[i] + dz / l * (course.half + 3 + L.half);
      }
    }
    out.push({ ...L, x, z, scale });
  }
  return out;
}
/** The OSM buildings that stay: none inside the Grand Palace walls, none on top of a landmark. */
export function keepBuildings(course, plan) {
  const palace = plan.some((L) => L.palace) && course.theme === 'royal' ? course.path : null;
  return course.buildings.filter((b) => {
    let cx = 0, cz = 0; for (const [x, z] of b.p) { cx += x; cz += z; } cx /= b.p.length; cz /= b.p.length;
    for (const L of plan) if (L.clear && (cx - L.x) ** 2 + (cz - L.z) ** 2 < L.clear * L.clear) return false;
    if (palace && inPoly(cx, cz, palace)) { // inside the palace walls the map's blocks become Thai halls
      const h = hallOf(b.p, cx, cz); if (h) plan.halls = (plan.halls || []).concat(h);
      return false;
    }
    return true;
  });
}
function hallOf(poly, cx, cz) { // the building's footprint as a rotated rectangle along its longest side
  let best = 0, dx = 1, dz = 0;
  for (let i = 0; i < poly.length; i++) { const [x1, z1] = poly[i], [x2, z2] = poly[(i + 1) % poly.length]; const l = Math.hypot(x2 - x1, z2 - z1); if (l > best) { best = l; dx = (x2 - x1) / l; dz = (z2 - z1) / l; } }
  let a0 = 1e9, a1 = -1e9, b0 = 1e9, b1 = -1e9;
  for (const [x, z] of poly) { const a = (x - cx) * dx + (z - cz) * dz, b = -(x - cx) * dz + (z - cz) * dx; a0 = Math.min(a0, a); a1 = Math.max(a1, a); b0 = Math.min(b0, b); b1 = Math.max(b1, b); }
  const L = Math.min(70, a1 - a0), w = Math.min(26, b1 - b0);
  if (w < 5 || L < 8) return null;
  const ma = (a0 + a1) / 2, mb = (b0 + b1) / 2;
  return { x: cx + ma * dx - mb * dz, z: cz + ma * dz + mb * dx, w: w * 0.9, L: L * 0.92, ry: Math.atan2(dx, dz) };
}

/** Adds the planned landmarks, the palace walls, 7-Elevens and Lumpini life to the scene. */
export function addLandmarkModels(scene, course, track, plan, { shadows, windowMats, anim, hour }) {
  const M = materials();
  if (!windowMats.includes(M.glass)) windowMats.push(M.glass);
  for (const L of plan) {
    const K = new Kit(); L.build(K, L.scale);
    const g = K.build(M, shadows); g.position.set(L.x, 0, L.z); g.rotation.y = L.ry || 0; scene.add(g);
  }
  if (plan.some((L) => L.palace) && course.theme === 'royal') palaceWalls(scene, course, track, shadows, M);
  if (plan.halls) { // the palace's other halls and pavilions
    const K = new Kit();
    plan.halls.slice(0, 90).forEach((h, i) => hall(K, h.w, h.L, Math.min(9, 4 + h.w * 0.3), h.x, h.z, h.ry, i % 3 ? WHITE : CREAM));
    scene.add(K.build(M, shadows));
  }
  sevenElevens(scene, course, track, plan, shadows);
  if (course.id === 'lumpini') lumpiniLife(scene, course, track, anim, shadows, hour, M);
}

function palaceWalls(scene, course, track, shadows, M) { // white crenellated walls on the inner side of the circuit
  const K = new Kit(), p = {}, q = {};
  track.at(10, course.half + 5, p); const side = inPoly(p.x, p.z, course.path) ? 1 : -1;
  const off = side * (course.half + 5);
  for (let s = 0; s < track.length; s += 4) {
    track.at(s, off, p); track.at(s + 4, off, q);
    const dx = q.x - p.x, dz = q.z - p.z, len = Math.hypot(dx, dz), ry = Math.atan2(dx, dz);
    K.box('plaster', WHITE, 1.4, 6, len + 0.4, (p.x + q.x) / 2, 0, (p.z + q.z) / 2, ry);
    K.box('plaster', WHITE, 1.5, 1.2, 1.6, p.x, 6, p.z, ry);
    if (Math.floor(s / 4) % 12 === 0) K.box('plaster', '#e9e4d6', 2.6, 8.5, 2.6, p.x, 0, p.z, ry); // little towers
  }
  scene.add(K.build(M, shadows));
}

// ------------------------------------------------------------------ 7-Eleven
let _shopTex = null;
function shopTexture() {
  if (_shopTex) return _shopTex;
  const [c, g] = T.canvas(512, 256);
  g.fillStyle = '#f7f7f2'; g.fillRect(0, 0, 512, 256);
  // the sign band: the logo, then the orange, green and red stripes
  g.fillStyle = '#ffffff'; g.fillRect(0, 0, 512, 78);
  g.fillStyle = '#008061'; g.fillRect(6, 6, 66, 66); g.fillStyle = '#ffffff'; g.fillRect(11, 11, 56, 56);
  g.font = '900 58px "Baloo 2", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.fillStyle = '#f36f21'; g.fillText('7', 39, 42);
  g.font = '900 40px "Baloo 2", Arial, sans-serif'; g.textAlign = 'left'; g.fillStyle = '#ee1c25'; g.fillText('ELEVEn', 82, 42);
  for (const [col, y] of [['#f36f21', 14], ['#008061', 32], ['#ee1c25', 50]]) { g.fillStyle = col; g.fillRect(248, y, 264, 13); }
  // the glass front with the bright shop inside
  g.fillStyle = '#dff3ff'; g.fillRect(8, 86, 496, 162);
  for (let r = 0; r < 4; r++) for (let i = 0; i < 26; i++) { g.fillStyle = ['#f36f21', '#008061', '#ee1c25', '#ffd23f', '#3a86ff', '#ffffff'][(r * 7 + i * 3) % 6]; g.fillRect(14 + i * 19, 100 + r * 30, 14, 18); }
  g.fillStyle = 'rgba(255,255,255,0.55)'; g.fillRect(200, 92, 112, 156); // the sliding door
  g.strokeStyle = '#7d8a91'; g.lineWidth = 4; for (const x of [8, 200, 312, 504]) { g.beginPath(); g.moveTo(x, 86); g.lineTo(x, 248); g.stroke(); }
  g.fillStyle = '#f36f21'; g.fillRect(0, 248, 512, 8);
  _shopTex = new THREE.CanvasTexture(c); _shopTex.colorSpace = THREE.SRGBColorSpace; _shopTex.anisotropy = 4;
  return _shopTex;
}
function sevenElevens(scene, course, track, plan, shadows) {
  if (course.theme === 'park' || course.theme === 'royal') return;
  const geos = [], p = {};
  let side = 1;
  for (let s = 140; s < track.length - 60; s += 300 + ((s * 7) % 90)) {
    side = -side;
    track.at(s, side * (course.half + 8), p);
    if (course.water.some((w) => inPoly(p.x, p.z, w))) continue;
    if (plan.some((L) => (p.x - L.x) ** 2 + (p.z - L.z) ** 2 < (L.half + 12) ** 2)) continue;
    const g = new THREE.BoxGeometry(10, 4.6, 7).toNonIndexed();
    const uv = g.attributes.uv, n = g.attributes.normal;
    for (let i = 0; i < uv.count; i++) if (n.getZ(i) < 0.5) uv.setXY(i, 0.005, 0.62); // only the front shows the shop picture
    g.translate(0, 2.3, 0);
    g.rotateY(Math.atan2(p.tx, p.tz) + (side > 0 ? Math.PI / 2 : -Math.PI / 2)); // the shop window faces the road
    g.translate(p.x, 0, p.z);
    geos.push(g);
  }
  if (!geos.length) return;
  const tex = shopTexture();
  const m = new THREE.Mesh(concat(geos), new THREE.MeshStandardMaterial({ map: tex, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.35, roughness: 0.5 }));
  m.castShadow = shadows; m.receiveShadow = shadows; scene.add(m);
  for (const g of geos) g.dispose();
}

// ------------------------------------------------------------------ Lumpini: evening aerobics and monitor lizards
function lumpiniLife(scene, course, track, anim, shadows, hour, M) {
  const p = {};
  // a clear lawn inside the park, by the circuit
  let spot = null;
  for (const f of [0.18, 0.42, 0.66, 0.9]) {
    track.at(track.length * f, 0, p); const s0 = { x: p.x, z: p.z };
    for (const side of [-1, 1]) {
      track.at(track.length * f, side * (course.half + 26), p);
      if (!course.water.some((w) => inPoly(p.x, p.z, w)) && inPoly(p.x, p.z, course.path)) { spot = { x: p.x, z: p.z, face: Math.atan2(s0.x - p.x, s0.z - p.z) }; break; }
    }
    if (spot) break;
  }
  if (spot) aerobics(scene, spot, anim, shadows, hour, M);
  monitorLizards(scene, course, track, anim, shadows);
}

function aerobics(scene, spot, anim, shadows, hour, M) {
  const grp = new THREE.Group(); grp.position.set(spot.x, 0, spot.z); grp.rotation.y = spot.face + Math.PI; scene.add(grp);
  // the instructor's stage and a big speaker
  const K = new Kit();
  K.box('plaster', '#b9b2a6', 7, 1, 4, 0, 0, -10); K.box('stone', '#222222', 1.2, 2.2, 1.2, -4.5, 0, -10); K.box('stone', '#222222', 1.2, 2.2, 1.2, 4.5, 0, -10);
  grp.add(K.build(M, shadows));
  // the class: rows of people in bright sportswear, all moving to the beat (instanced: one draw per body part)
  const rows = 5, cols = 8, n = rows * cols + 1;
  const parts = {
    body: new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.28, 0.7, 4, 8), new THREE.MeshStandardMaterial({ roughness: 0.6 }), n),
    head: new THREE.InstancedMesh(new THREE.SphereGeometry(0.2, 10, 8), new THREE.MeshStandardMaterial({ color: '#c68b59', roughness: 0.7 }), n),
    arm: new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.07, 0.55, 3, 6).translate(0, -0.3, 0), new THREE.MeshStandardMaterial({ color: '#c68b59', roughness: 0.7 }), n * 2),
    leg: new THREE.InstancedMesh(new THREE.CapsuleGeometry(0.09, 0.6, 3, 6).translate(0, -0.32, 0), new THREE.MeshStandardMaterial({ color: '#2b2d42', roughness: 0.8 }), n * 2),
  };
  const shirts = ['#ff006e', '#3a86ff', '#ffbe0b', '#06d6a0', '#fb5607', '#8338ec', '#ff8fab', '#00b4d8'];
  const people = [];
  for (let r = 0; r < rows; r++) for (let c = 0; c < cols; c++) people.push({ x: (c - (cols - 1) / 2) * 1.7 + (r % 2) * 0.4, z: r * 1.8 - 4, ph: (r * 3 + c) % 4 * 0.04, s: 0.9 + ((r * 5 + c * 3) % 5) * 0.05 });
  people.push({ x: 0, z: -10, y: 1, ph: 0, s: 1.05, lead: true });
  people.forEach((q, i) => parts.body.setColorAt(i, new THREE.Color(q.lead ? '#ff2d55' : shirts[i % shirts.length])));
  for (const m of Object.values(parts)) { m.castShadow = shadows; m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); grp.add(m); }
  const mat = new THREE.Matrix4(), q = new THREE.Quaternion(), e = new THREE.Euler(), v = new THREE.Vector3(), one = new THREE.Vector3(1, 1, 1);
  const set = (mesh, i, x, y, z, rx, rz, s) => { e.set(rx, 0, rz); q.setFromEuler(e); mat.compose(v.set(x, y, z), q, one.set(s, s, s)); mesh.setMatrixAt(i, mat); };
  const evening = hour === undefined || (hour >= 16.5 && hour <= 21.5);
  grp.visible = evening;
  const bpm = 124 / 60;
  anim.push((t) => {
    if (!grp.visible) return;
    const beat = t * bpm * Math.PI; // one move every two beats: arms up and out, a little bounce
    people.forEach((pp, i) => {
      const b = beat - pp.ph * 10, move = Math.floor(t * bpm / 16) % 3; // change the routine every 16 beats
      const bounce = Math.abs(Math.sin(b)) * 0.12, y0 = (pp.y || 0) + bounce, s = pp.s;
      const arm = move === 0 ? 0.3 + Math.abs(Math.sin(b)) * 2.6 : move === 1 ? 1.5 + Math.sin(b * 2) * 0.4 : 0.4 + Math.abs(Math.sin(b)) * 1.2;
      const step = move === 2 ? Math.sin(b) * 0.35 : 0;
      set(parts.body, i, pp.x, y0 + 1.05 * s, pp.z, 0, 0, s);
      set(parts.head, i, pp.x, y0 + 1.72 * s, pp.z, 0, 0, s);
      set(parts.arm, i * 2, pp.x - 0.36 * s, y0 + 1.42 * s, pp.z, move === 1 ? -arm * 0.3 : 0, -arm, s);
      set(parts.arm, i * 2 + 1, pp.x + 0.36 * s, y0 + 1.42 * s, pp.z, move === 1 ? -arm * 0.3 : 0, arm, s);
      set(parts.leg, i * 2, pp.x - 0.15 * s + step * 0.5, y0 + 0.65 * s, pp.z, 0, -0.08 - Math.abs(step) * 0.3, s);
      set(parts.leg, i * 2 + 1, pp.x + 0.15 * s + step * 0.5, y0 + 0.65 * s, pp.z, 0, 0.08 + Math.abs(step) * 0.3, s);
    });
    for (const m of Object.values(parts)) m.instanceMatrix.needsUpdate = true;
  });
  grp.userData.dynamic = true;
  grp.userData.setHour = (h) => { grp.visible = h >= 16.5 && h <= 21.5; };
  scene.userData.timeHooks = (scene.userData.timeHooks || []).concat(grp.userData.setHour);
}

// Water monitors, all drawn as one instanced herd: one draw call per body part, however many lizards.
function monitorLizards(scene, course, track, anim, shadows) {
  const p = {};
  // a template skeleton (never drawn): each frame it is posed per lizard and its parts copied out
  const root = new THREE.Object3D(), body = new THREE.Object3D(), tail = new THREE.Object3D(), neck = new THREE.Object3D(), head = new THREE.Object3D(), tongue = new THREE.Object3D();
  body.position.y = 0.32; tail.position.set(0, 0.26, -0.7); neck.position.set(0, 0.36, 0.9); head.position.z = 0.3; tongue.position.set(0, -0.04, 0.72);
  root.add(body, tail, neck); neck.add(head, tongue);
  const legs = [[-0.38, 0.55], [0.38, 0.55], [-0.38, -0.5], [0.38, -0.5]].map(([x, z]) => { const l = new THREE.Object3D(); l.position.set(x, 0.34, z); root.add(l); return l; });
  const skin = new THREE.MeshStandardMaterial({ map: lizardSkin(), roughness: 0.75 });
  const walkers = 9, swimmers = 6, n = walkers + swimmers;
  const mk = (g, m, k) => { const im = new THREE.InstancedMesh(g, m, n * k); im.castShadow = shadows; im.frustumCulled = false; im.instanceMatrix.setUsage(THREE.DynamicDrawUsage); scene.add(im); return im; };
  const I = {
    body: mk(new THREE.CapsuleGeometry(0.32, 1.3, 6, 10).rotateX(Math.PI / 2).scale(1, 0.7, 1), skin, 1),
    tail: mk(new THREE.ConeGeometry(0.26, 2.4, 8).rotateX(-Math.PI / 2).scale(1, 0.7, 1).translate(0, 0, -1.2), skin, 1),
    head: mk(new THREE.SphereGeometry(0.2, 10, 8).scale(0.9, 0.7, 2), skin, 1),
    tongue: mk(new THREE.ConeGeometry(0.03, 0.4, 4).rotateX(Math.PI / 2), new THREE.MeshStandardMaterial({ color: '#d94a8c' }), 1),
    leg: mk(new THREE.CapsuleGeometry(0.07, 0.4, 3, 6).translate(0, -0.2, 0), skin, 4),
  };
  const lakes = [...course.water].sort((a, b) => Math.abs(area(b)) - Math.abs(area(a))).slice(0, 2);
  const L = [];
  for (let i = 0; i < walkers; i++) L.push({ s0: (i + 0.3) / walkers * track.length, side: i % 2 ? -1 : 1, off: course.half + 5 + (i % 3) * 4, sc: 0.9 + (i % 4) * 0.12 });
  for (let i = 0; i < swimmers && lakes.length; i++) {
    const lake = lakes[i % lakes.length]; let cx = 0, cz = 0; lake.forEach(([x, z]) => { cx += x; cz += z; }); cx /= lake.length; cz /= lake.length;
    L.push({ swim: true, cx, cz, r0: 10 + (i >> 1) * 10, a0: i * 2.1, sp: 0.05 + (i % 3) * 0.012, sc: 1.1 });
  }
  const zero = new THREE.Matrix4().makeScale(0, 0, 0);
  anim.push((t) => {
    for (let i = 0; i < n; i++) {
      const q = L[i];
      if (!q) { for (const [k, im] of Object.entries(I)) for (let j = 0; j < (k === 'leg' ? 4 : 1); j++) im.setMatrixAt(i * (k === 'leg' ? 4 : 1) + j, zero); continue; }
      let walking = false, w = 0;
      if (q.swim) {
        const a = q.a0 - t * q.sp; root.position.set(q.cx + Math.cos(a) * q.r0, -0.2, q.cz + Math.sin(a) * q.r0 * 0.7); root.rotation.y = -a + Math.PI;
        tail.rotation.y = Math.sin(t * 4 + i) * 0.35; neck.rotation.y = Math.sin(t * 1.5 + i) * 0.1;
      } else { // walk a little, stop, look about and flick the tongue, walk on
        const cyc = (t * 0.25 + i * 0.37) % 2; walking = cyc < 1.2; w = walking ? t * 7 + i : 0;
        track.at(q.s0 + Math.sin(t * 0.05 + i) * 9, q.side * q.off, p); root.position.set(p.x, 0, p.z);
        root.rotation.y = Math.atan2(p.tx, p.tz) + (Math.cos(t * 0.05 + i) > 0 ? 0 : Math.PI) + Math.sin(t * 1.3 + i) * 0.1;
        tail.rotation.y = Math.sin(t * 3 + i) * (walking ? 0.25 : 0.08); neck.rotation.y = walking ? Math.sin(w * 0.5) * 0.15 : Math.sin(t * 0.7 + i) * 0.4;
      }
      root.scale.setScalar(q.sc);
      tongue.scale.z = !walking && !q.swim && Math.sin(t * 9 + i) > 0.6 ? 1 : 0.01;
      legs.forEach((l, k) => { l.rotation.set(Math.sin(w + (k === 0 || k === 3 ? 0 : Math.PI)) * 0.5, 0, Math.sign(l.position.x) * 1.0); });
      root.updateMatrixWorld(true);
      I.body.setMatrixAt(i, body.matrixWorld); I.tail.setMatrixAt(i, tail.matrixWorld); I.head.setMatrixAt(i, head.matrixWorld); I.tongue.setMatrixAt(i, tongue.matrixWorld);
      legs.forEach((l, k) => I.leg.setMatrixAt(i * 4 + k, q.swim ? zero : l.matrixWorld));
    }
    for (const im of Object.values(I)) im.instanceMatrix.needsUpdate = true;
  });
}
let _liz = null;
function lizardSkin() {
  if (_liz) return _liz;
  const [c, g] = T.canvas(128, 128); g.fillStyle = '#3f4a2c'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 90; i++) { g.fillStyle = i % 3 ? 'rgba(214,196,120,0.55)' : 'rgba(20,24,14,0.6)'; g.beginPath(); g.arc((i * 37) % 128, (i * 53) % 128, 2 + (i % 4), 0, 7); g.fill(); }
  _liz = new THREE.CanvasTexture(c); _liz.colorSpace = THREE.SRGBColorSpace; _liz.wrapS = _liz.wrapT = THREE.RepeatWrapping; return _liz;
}
function area(p) { let a = 0; for (let i = 0; i < p.length; i++) { const [x1, z1] = p[i], [x2, z2] = p[(i + 1) % p.length]; a += x1 * z2 - x2 * z1; } return a / 2; }
