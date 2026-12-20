// Room construction kit: walls with door openings, floors, ceilings, boxes and colliders,
// plus a static-geometry merge so each room draws in few calls on the TV's GPU.
import * as THREE from '../vendor/three.module.js';
import { m } from './mats.js';

export const V = (x, y, z) => new THREE.Vector3(x, y, z);

// Merge indexed/non-indexed geometries that share position/normal/uv (applying each mesh's world matrix).
export function mergeGeos(list) {
  let vcount = 0, icount = 0;
  const parts = list.map(({ geo, matrix }) => {
    const g = geo.index ? geo : geo.toNonIndexed();
    const idx = g.index ? g.index.array : null;
    const n = g.attributes.position.count;
    vcount += n; icount += idx ? idx.length : n;
    return { g, idx, n, matrix };
  });
  const pos = new Float32Array(vcount * 3), nor = new Float32Array(vcount * 3), uv = new Float32Array(vcount * 2);
  const index = vcount > 65535 ? new Uint32Array(icount) : new Uint16Array(icount);
  let vo = 0, io = 0;
  const v = new THREE.Vector3(), nm = new THREE.Matrix3();
  for (const p of parts) {
    const P = p.g.attributes.position, N = p.g.attributes.normal, U = p.g.attributes.uv;
    nm.getNormalMatrix(p.matrix);
    for (let i = 0; i < p.n; i++) {
      v.fromBufferAttribute(P, i).applyMatrix4(p.matrix); pos.set([v.x, v.y, v.z], (vo + i) * 3);
      if (N) { v.fromBufferAttribute(N, i).applyMatrix3(nm).normalize(); nor.set([v.x, v.y, v.z], (vo + i) * 3); }
      if (U) uv.set([U.getX(i), U.getY(i)], (vo + i) * 2);
    }
    if (p.idx) for (let i = 0; i < p.idx.length; i++) index[io + i] = p.idx[i] + vo; else for (let i = 0; i < p.n; i++) index[io + i] = vo + i;
    io += p.idx ? p.idx.length : p.n; vo += p.n;
  }
  const out = new THREE.BufferGeometry();
  out.setAttribute('position', new THREE.BufferAttribute(pos, 3));
  out.setAttribute('normal', new THREE.BufferAttribute(nor, 3));
  out.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  out.setIndex(new THREE.BufferAttribute(index, 1));
  out.computeBoundingSphere(); out.computeBoundingBox();
  return out;
}

// Box geometry whose UVs are scaled to world size, so textures keep their scale on long walls.
const boxCache = new Map();
export function worldBox(sx, sy, sz, uvScale = 1) {
  const key = `${sx.toFixed(3)}|${sy.toFixed(3)}|${sz.toFixed(3)}|${uvScale}`;
  if (boxCache.has(key)) return boxCache.get(key);
  const g = new THREE.BoxGeometry(sx, sy, sz);
  const uv = g.attributes.uv, nrm = g.attributes.normal;
  for (let i = 0; i < uv.count; i++) {
    const nx = Math.abs(nrm.getX(i)), ny = Math.abs(nrm.getY(i));
    const [w, h] = nx > 0.5 ? [sz, sy] : ny > 0.5 ? [sx, sz] : [sx, sy];
    uv.setXY(i, uv.getX(i) * w / uvScale, uv.getY(i) * h / uvScale);
  }
  boxCache.set(key, g);
  return g;
}

export class Room {
  constructor(def) {
    this.def = def;
    this.group = new THREE.Group();
    this.static = new THREE.Group(); // merged at finish()
    this.dynamic = new THREE.Group();
    this.group.add(this.static, this.dynamic);
    this.colliders = [];   // {x0,z0,x1,z1, h}
    this.doors = [];
    this.cams = [];
    this.items = [];
    this.interacts = [];
    this.lights = [];
    this.flickers = [];
    this.spawns = {};
    this.enemies = [];
    this.updaters = [];
    this.triggers = [];
    this.surface = def.surface || 'stone';
    this.surfaces = [];    // {x0,z0,x1,z1,kind}
    this.bounds = null;
  }

  // ---- primitives ----
  mesh(geo, mat, x, y, z, opts = {}) {
    const me = new THREE.Mesh(geo, mat);
    me.position.set(x, y, z);
    if (opts.ry) me.rotation.y = opts.ry;
    if (opts.rx) me.rotation.x = opts.rx;
    if (opts.rz) me.rotation.z = opts.rz;
    if (opts.scale) me.scale.setScalar(opts.scale);
    me.castShadow = opts.cast !== false; me.receiveShadow = opts.receive !== false;
    (opts.dynamic ? this.dynamic : (opts.parent || this.static)).add(me);
    return me;
  }
  box(x, y, z, sx, sy, sz, mat, opts = {}) {
    const me = this.mesh(worldBox(sx, sy, sz, opts.uv || 1), typeof mat === 'string' ? m(mat) : mat, x, y + sy / 2, z, opts);
    if (opts.collide) this.collide(x - sx / 2, z - sz / 2, x + sx / 2, z + sz / 2, y + sy, opts.ry);
    return me;
  }
  cyl(x, y, z, r, h, mat, opts = {}) {
    const g = new THREE.CylinderGeometry(opts.r2 ?? r, r, h, opts.seg || 16, 1, !!opts.open);
    const me = this.mesh(g, typeof mat === 'string' ? m(mat) : mat, x, y + h / 2, z, opts);
    if (opts.collide) this.collide(x - r, z - r, x + r, z + r, y + h);
    return me;
  }
  // axis-aligned collider in XZ. Rotated boxes use their rotated bounds.
  collide(x0, z0, x1, z1, h = 3, ry = 0) {
    if (ry) {
      const cx = (x0 + x1) / 2, cz = (z0 + z1) / 2, hw = (x1 - x0) / 2, hd = (z1 - z0) / 2;
      const c = Math.abs(Math.cos(ry)), s = Math.abs(Math.sin(ry));
      const ew = hw * c + hd * s, ed = hw * s + hd * c;
      x0 = cx - ew; x1 = cx + ew; z0 = cz - ed; z1 = cz + ed;
    }
    this.colliders.push({ x0: Math.min(x0, x1), z0: Math.min(z0, z1), x1: Math.max(x0, x1), z1: Math.max(z0, z1), h });
  }

  floor(x0, z0, x1, z1, mat, opts = {}) {
    const w = x1 - x0, d = z1 - z0, s = opts.uv || 2;
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(-Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / s, uv.getY(i) * d / s);
    const me = this.mesh(g, typeof mat === 'string' ? m(mat) : mat, (x0 + x1) / 2, opts.y || 0, (z0 + z1) / 2, { cast: false });
    if (opts.surface) this.surfaces.push({ x0, z0, x1, z1, kind: opts.surface });
    return me;
  }
  ceiling(x0, z0, x1, z1, h, mat, opts = {}) {
    const w = x1 - x0, d = z1 - z0, s = opts.uv || 2;
    const g = new THREE.PlaneGeometry(w, d); g.rotateX(Math.PI / 2);
    const uv = g.attributes.uv; for (let i = 0; i < uv.count; i++) uv.setXY(i, uv.getX(i) * w / s, uv.getY(i) * d / s);
    return this.mesh(g, typeof mat === 'string' ? m(mat) : mat, (x0 + x1) / 2, h, (z0 + z1) / 2, { cast: false });
  }

  // A wall from (x0,z0) to (x1,z1) – axis aligned. Openings: [{at: distance along wall, w, h}].
  // style: { mat, dado: matBelow, dadoH, base: true, crown: true, t: thickness }
  wall(x0, z0, x1, z1, h, style = {}, openings = []) {
    const t = style.t ?? 0.25, horiz = Math.abs(z1 - z0) < 1e-3;
    const len = horiz ? Math.abs(x1 - x0) : Math.abs(z1 - z0);
    const sx = Math.sign(horiz ? x1 - x0 : z1 - z0) || 1;
    const segs = []; let cur = 0;
    const ops = [...openings].sort((a, b) => a.at - b.at);
    for (const o of ops) { const a = o.at - o.w / 2, b = o.at + o.w / 2; if (a > cur) segs.push([cur, a, 0, h]); segs.push([a, b, o.h, h]); if (o.sill) segs.push([a, b, 0, o.sill]); cur = b; }
    if (cur < len) segs.push([cur, len, 0, h]);
    const put = (a, b, y0, y1, mat) => {
      if (b - a < 0.01 || y1 - y0 < 0.01) return;
      const mid = (a + b) / 2 * sx, L = b - a;
      const cx = horiz ? x0 + mid : x0, cz = horiz ? z0 : z0 + mid;
      this.box(cx, y0, cz, horiz ? L : t, y1 - y0, horiz ? t : L, mat, { uv: style.uv || 1 });
    };
    for (const [a, b, y0, y1] of segs) {
      const full = y0 === 0;
      if (style.dado && full) {
        const dh = Math.min(style.dadoH || 1.1, y1);
        put(a, b, 0, dh, style.dado); put(a, b, dh, y1, style.mat || 'plaster');
        if (dh < y1) put(a, b, dh - 0.02, dh + 0.06, style.rail || 'darkwood'); // chair rail
      } else put(a, b, y0, y1, style.mat || 'plaster');
      if (style.base !== false && full) put(a, b, 0, 0.16, style.baseMat || 'darkwood');
      if (style.crown && y1 >= h - 0.01) put(a, b, h - 0.25, h, style.crown === true ? 'whitePaint' : style.crown);
    }
    // collision for the solid parts
    for (const [a, b, y0] of segs) {
      if (y0 > 0.5 && !ops.find((o) => o.sill && Math.abs((o.at - o.w / 2) - a) < 1e-3)) continue; // door opening: walkable
      const A = a * sx, B = b * sx;
      if (horiz) this.collide(x0 + Math.min(A, B), z0 - t / 2, x0 + Math.max(A, B), z0 + t / 2, h);
      else this.collide(x0 - t / 2, z0 + Math.min(A, B), x0 + t / 2, z0 + Math.max(A, B), h);
    }
  }

  light(type, x, y, z, color, intensity, opts = {}) {
    let L;
    if (type === 'point') { L = new THREE.PointLight(color, intensity, opts.dist ?? 12, opts.decay ?? 2); }
    else if (type === 'spot') {
      L = new THREE.SpotLight(color, intensity, opts.dist ?? 20, opts.angle ?? 0.6, opts.pen ?? 0.5, opts.decay ?? 2);
      const tg = new THREE.Object3D(); tg.position.set(...(opts.target || [x, 0, z])); this.dynamic.add(tg); L.target = tg;
    } else if (type === 'dir') { L = new THREE.DirectionalLight(color, intensity); const tg = new THREE.Object3D(); tg.position.set(...(opts.target || [0, 0, 0])); this.dynamic.add(tg); L.target = tg; }
    L.position.set(x, y, z);
    if (opts.shadow) {
      L.castShadow = true; L.shadow.mapSize.set(opts.shadowSize || 1024, opts.shadowSize || 1024); L.shadow.bias = opts.bias ?? -0.0008; L.shadow.normalBias = 0.03;
      if (type === 'dir') { const c = L.shadow.camera; const s = opts.shadowExtent || 20; c.left = -s; c.right = s; c.top = s; c.bottom = -s; c.near = 0.5; c.far = 80; }
      else { L.shadow.camera.near = 0.3; L.shadow.camera.far = opts.dist ?? 20; }
    }
    L.userData.base = intensity;
    this.dynamic.add(L); this.lights.push(L);
    if (opts.flicker) this.flickers.push({ L, kind: opts.flicker, phase: Math.random() * 100, extra: opts.flickerObjs || [] });
    return L;
  }

  cam(name, pos, look, fov = 50, zone = null, opts = {}) { this.cams.push({ name, pos: V(...pos), look: V(...look), fov, zone, follow: opts.follow ?? 0.25, track: opts.track ?? 0.0, priority: opts.priority || 0 }); }

  // door: a doorway the player can use. side = which way the door faces into this room (unit vector x/z)
  door(def) { this.doors.push(def); return def; }
  spawn(name, x, z, ry = 0) { this.spawns[name] = { x, z, ry }; }
  interact(def) { this.interacts.push(def); return def; }
  item(def) { this.items.push(def); return def; }
  enemy(def) { this.enemies.push(def); return def; }
  trigger(def) { this.triggers.push(def); return def; }
  onUpdate(fn) { this.updaters.push(fn); }

  surfaceAt(x, z) {
    for (const s of this.surfaces) if (x >= s.x0 && x <= s.x1 && z >= s.z0 && z <= s.z1) return s.kind;
    return this.surface;
  }

  // merge static meshes by material to cut draw calls; keep shadows
  finish() {
    const byMat = new Map(), keep = [];
    this.static.updateMatrixWorld(true);
    this.static.traverse((o) => {
      if (!o.isMesh) return;
      if (o.material.transparent || o.userData.noMerge) { keep.push(o); return; }
      const k = o.material.uuid + (o.castShadow ? 'c' : 'n');
      if (!byMat.has(k)) byMat.set(k, { mat: o.material, cast: o.castShadow, list: [] });
      byMat.get(k).list.push({ geo: o.geometry, matrix: o.matrixWorld.clone() });
    });
    const merged = new THREE.Group();
    for (const { mat, cast, list } of byMat.values()) {
      const me = new THREE.Mesh(mergeGeos(list), mat); me.castShadow = cast; me.receiveShadow = true; me.matrixAutoUpdate = false; merged.add(me);
    }
    for (const o of keep) { o.updateMatrixWorld(true); const c = o.clone(); c.matrix.copy(o.matrixWorld); c.matrix.decompose(c.position, c.quaternion, c.scale); merged.add(c); }
    this.group.remove(this.static);
    this.static = merged; this.group.add(merged);
    // room bounds for the nav grid
    const b = new THREE.Box3();
    for (const c of this.colliders) { b.expandByPoint(V(c.x0, 0, c.z0)); b.expandByPoint(V(c.x1, 0, c.z1)); }
    this.bounds = this.def.bounds || { x0: b.min.x, z0: b.min.z, x1: b.max.x, z1: b.max.z };
    return this;
  }
}

// ---------- collision helpers (circle vs AABBs in XZ) ----------
export function collideCircle(colliders, pos, r, skip = null) {
  for (let iter = 0; iter < 3; iter++) {
    let moved = false;
    for (const c of colliders) {
      if (c === skip || c.h < 0.25) continue;
      const nx = Math.max(c.x0, Math.min(pos.x, c.x1)), nz = Math.max(c.z0, Math.min(pos.z, c.z1));
      const dx = pos.x - nx, dz = pos.z - nz, d2 = dx * dx + dz * dz;
      if (d2 < r * r) {
        if (d2 > 1e-8) { const d = Math.sqrt(d2), push = r - d; pos.x += dx / d * push; pos.z += dz / d * push; }
        else { // centre inside the box: push out along the shortest axis
          const l = pos.x - c.x0, rr = c.x1 - pos.x, t = pos.z - c.z0, bb = c.z1 - pos.z, mn = Math.min(l, rr, t, bb);
          if (mn === l) pos.x = c.x0 - r; else if (mn === rr) pos.x = c.x1 + r; else if (mn === t) pos.z = c.z0 - r; else pos.z = c.z1 + r;
        }
        moved = true;
      }
    }
    if (!moved) break;
  }
}

// line of sight in XZ against tall colliders (walls, high furniture)
export function lineClear(colliders, ax, az, bx, bz, minH = 1.2) {
  for (const c of colliders) {
    if (c.h < minH) continue;
    // slab test
    let t0 = 0, t1 = 1; const dx = bx - ax, dz = bz - az;
    const clip = (p, q) => { if (Math.abs(p) < 1e-9) return q >= 0; const r = q / p; if (p < 0) { if (r > t1) return false; if (r > t0) t0 = r; } else { if (r < t0) return false; if (r < t1) t1 = r; } return true; };
    if (clip(-dx, ax - c.x0) && clip(dx, c.x1 - ax) && clip(-dz, az - c.z0) && clip(dz, c.z1 - az) && t0 < t1) return false;
  }
  return true;
}

// ---------- navigation grid with a flow field towards a target ----------
export class NavGrid {
  constructor(room, cell = 0.4, radius = 0.35) {
    const b = room.bounds; this.cell = cell;
    this.x0 = b.x0 - 1; this.z0 = b.z0 - 1;
    this.w = Math.ceil((b.x1 - b.x0 + 2) / cell); this.h = Math.ceil((b.z1 - b.z0 + 2) / cell);
    this.block = new Uint8Array(this.w * this.h);
    for (const c of room.colliders) {
      if (c.h < 0.35) continue;
      const i0 = Math.max(0, Math.floor((c.x0 - radius - this.x0) / cell)), i1 = Math.min(this.w - 1, Math.floor((c.x1 + radius - this.x0) / cell));
      const j0 = Math.max(0, Math.floor((c.z0 - radius - this.z0) / cell)), j1 = Math.min(this.h - 1, Math.floor((c.z1 + radius - this.z0) / cell));
      for (let j = j0; j <= j1; j++) for (let i = i0; i <= i1; i++) this.block[j * this.w + i] = 1;
    }
    this.dist = new Float32Array(this.w * this.h);
    this.target = null; this.age = 99;
  }
  idx(x, z) { const i = Math.floor((x - this.x0) / this.cell), j = Math.floor((z - this.z0) / this.cell); if (i < 0 || j < 0 || i >= this.w || j >= this.h) return -1; return j * this.w + i; }
  build(tx, tz) {
    const W = this.w, H = this.h, D = this.dist; D.fill(1e9);
    let start = this.idx(tx, tz); if (start < 0) return;
    const q = this.q || (this.q = new Int32Array(W * H * 6)); let qh = 0, qt = 0;
    D[start] = 0; q[qt++] = start;
    while (qh < qt) {
      const c = q[qh++], ci = c % W, cj = (c / W) | 0, cd = D[c];
      for (let k = 0; k < 8; k++) {
        const di = [1, -1, 0, 0, 1, 1, -1, -1][k], dj = [0, 0, 1, -1, 1, -1, 1, -1][k];
        const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= H) continue;
        const n = nj * W + ni; if (this.block[n]) continue;
        if (k >= 4 && (this.block[cj * W + ni] || this.block[nj * W + ci])) continue;
        const nd = cd + (k >= 4 ? 1.414 : 1);
        if (nd < D[n]) { D[n] = nd; if (qt < q.length) q[qt++] = n; }
      }
    }
    this.target = { x: tx, z: tz }; this.age = 0;
  }
  // direction to move from (x,z) following the field
  dir(x, z, out) {
    const c = this.idx(x, z); out.set(0, 0, 0);
    if (c < 0 || !this.target) return out;
    const W = this.w, ci = c % W, cj = (c / W) | 0;
    let best = this.dist[c], bi = -1, bj = -1;
    for (let k = 0; k < 8; k++) {
      const di = [1, -1, 0, 0, 1, 1, -1, -1][k], dj = [0, 0, 1, -1, 1, -1, 1, -1][k];
      const ni = ci + di, nj = cj + dj; if (ni < 0 || nj < 0 || ni >= W || nj >= this.h) continue;
      const d = this.dist[nj * W + ni]; if (d < best) { best = d; bi = ni; bj = nj; }
    }
    if (bi < 0) { out.set(this.target.x - x, 0, this.target.z - z); return out.normalize(); }
    out.set(this.x0 + (bi + 0.5) * this.cell - x, 0, this.z0 + (bj + 0.5) * this.cell - z);
    return out.normalize();
  }
}
