// Characters: a jointed humanoid rig built from smooth primitives, with procedural animation.
// Used for the two playable characters, the infected guests and staff, and the Night Manager.
import * as THREE from '../vendor/three.module.js';
import * as T from './tex.js';
import { m, lampMat, glowMat } from './mats.js';

const cap = (r, len, rs = 12) => new THREE.CapsuleGeometry(r, len, 4, rs);
const sph = (r, w = 18, h = 14) => new THREE.SphereGeometry(r, w, h);
const bx = (x, y, z) => new THREE.BoxGeometry(x, y, z);
const std = (o) => new THREE.MeshStandardMaterial(o);

function J(parent, x, y, z, name) { const g = new THREE.Group(); g.position.set(x, y, z); g.name = name; parent.add(g); return g; }
function part(j, geo, mat, x, y, z, rx = 0, ry = 0, rz = 0, s) { const me = new THREE.Mesh(geo, mat); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); if (s) me.scale.set(...s); me.castShadow = true; me.receiveShadow = true; j.add(me); return me; }

// torso as a lathe so it has shoulders, chest and waist
function torsoGeo(w, d, h, female) {
  const pts = [];
  const prof = female
    ? [[0.0, 0], [0.62, 0.02], [0.78, 0.12], [0.68, 0.38], [0.62, 0.5], [0.74, 0.66], [0.82, 0.8], [0.86, 0.9], [0.55, 1.0], [0.2, 1.04]]
    : [[0.0, 0], [0.72, 0.02], [0.8, 0.15], [0.76, 0.4], [0.82, 0.62], [0.94, 0.8], [0.98, 0.9], [0.62, 1.0], [0.22, 1.04]];
  for (const [r, y] of prof) pts.push(new THREE.Vector2(r * w / 2, y * h));
  const g = new THREE.LatheGeometry(pts, 20);
  g.scale(1, 1, d / w);
  return g;
}

export class Humanoid {
  constructor(o) {
    this.o = o;
    const H = o.height || 1.75, k = H / 1.75;
    const wide = o.build || 1;
    this.root = new THREE.Group();
    this.body = J(this.root, 0, 0, 0, 'body'); // tilts for death / knockdown
    const skin = o.skinMat || std({ color: o.skin || 0xb07a58, roughness: 0.62 });
    const top = o.topMat || std({ map: T.cloth(o.top || '#333', { blood: o.blood || 0, seed: o.seed || 1, dirt: o.dirt }), roughness: 0.85 });
    const bottom = o.bottomMat || std({ map: T.cloth(o.bottom || '#222', { blood: o.blood ? Math.max(0, o.blood - 1) : 0, seed: (o.seed || 1) + 3 }), roughness: 0.85 });
    const shoe = std({ color: o.shoe || 0x121212, roughness: 0.4, envMapIntensity: 0.6 });
    const armMat = o.sleeves === false ? skin : top;
    this.mats = { skin, top, bottom };

    const hipY = 0.95 * k;
    this.hips = J(this.body, 0, hipY, 0, 'hips');
    part(this.hips, sph(0.17 * k * wide, 14, 10), bottom, 0, 0, 0, 0, 0, 0, [1.05, 0.7, 0.75]);
    this.spine = J(this.hips, 0, 0.05 * k, 0, 'spine');
    const tw = (o.female ? 0.34 : 0.4) * k * wide, td = 0.24 * k * wide, th = 0.5 * k;
    part(this.spine, torsoGeo(tw, td, th, o.female), top, 0, 0, 0);
    this.chest = J(this.spine, 0, th * 0.75, 0, 'chest');
    this.neck = J(this.spine, 0, th * 1.0, 0, 'neck');
    part(this.neck, new THREE.CylinderGeometry(0.05 * k, 0.06 * k, 0.12 * k, 12), skin, 0, 0.05 * k, 0);
    this.head = J(this.neck, 0, 0.12 * k, 0, 'head');
    const headR = 0.112 * k;
    const headMesh = part(this.head, sph(headR, 24, 18), skin, 0, headR * 0.95, 0.005, 0, 0, 0, [0.88, 1.06, 0.98]);
    // face plane, slightly curved: a front-facing sphere cap with the face texture
    const faceGeo = new THREE.SphereGeometry(headR * 1.004, 20, 16, Math.PI * 0.5 - 0.95, 1.9, Math.PI * 0.26, Math.PI * 0.5);
    const faceMat = std({ map: T.face(o.face || { skin: '#b07a58' }), roughness: 0.6, transparent: false });
    part(this.head, faceGeo, faceMat, 0, headR * 0.95, 0.005, 0, Math.PI, 0, [0.88, 1.06, 0.98]).rotation.y = 0;
    // nose and ears
    part(this.head, new THREE.ConeGeometry(0.018 * k, 0.05 * k, 6), skin, 0, headR * 0.86, headR * 0.98, Math.PI / 2 - 0.25, 0, 0);
    for (const s of [-1, 1]) part(this.head, sph(0.025 * k, 8, 6), skin, s * headR * 0.88, headR * 0.92, 0, 0, 0, 0, [0.5, 1, 0.8]);
    // hair
    if (o.hair) this.addHair(o.hair, headR, k);
    if (o.hat) this.addHat(o.hat, headR, k);

    // arms
    const sw = tw / 2 + 0.03 * k, armL = (o.armLen || 1) * k;
    this.arms = [];
    for (const s of [-1, 1]) {
      const sh = J(this.spine, s * sw, th * 0.88, 0, s < 0 ? 'shL' : 'shR');
      part(sh, sph(0.065 * k * wide, 12, 10), armMat, 0, 0, 0);
      const up = cap(0.052 * k * wide, 0.22 * armL); part(sh, up, armMat, 0, -0.14 * armL, 0);
      const el = J(sh, 0, -0.29 * armL, 0, 'el');
      part(el, cap(0.045 * k * wide, 0.2 * armL), o.rolled ? skin : armMat, 0, -0.12 * armL, 0);
      if (o.cuffs) part(el, new THREE.CylinderGeometry(0.05 * k, 0.05 * k, 0.04 * k, 10), o.cuffs, 0, -0.22 * armL, 0);
      const hand = J(el, 0, -0.27 * armL, 0, 'hand');
      part(hand, bx(0.07 * k, 0.09 * k, 0.03 * k), o.gloves ? std({ color: 0x111111, roughness: 0.6 }) : skin, 0, -0.04 * k, 0);
      part(hand, bx(0.065 * k, 0.06 * k, 0.025 * k), o.gloves ? std({ color: 0x111111, roughness: 0.6 }) : skin, 0, -0.1 * k, 0.008 * k, 0.3, 0, 0);
      this.arms.push({ sh, el, hand });
    }
    // legs
    this.legs = [];
    for (const s of [-1, 1]) {
      const th_ = J(this.hips, s * 0.095 * k * wide, -0.02 * k, 0, s < 0 ? 'thL' : 'thR');
      part(th_, cap(0.075 * k * wide, 0.32 * k), o.skirt ? skin : bottom, 0, -0.22 * k, 0);
      const kn = J(th_, 0, -0.44 * k, 0, 'kn');
      part(kn, cap(0.058 * k * wide, 0.34 * k), o.skirt ? skin : bottom, 0, -0.21 * k, 0);
      const ft = J(kn, 0, -0.43 * k, 0, 'ft');
      part(ft, bx(0.09 * k, 0.07 * k, 0.24 * k), shoe, 0, -0.035 * k, 0.05 * k);
      this.legs.push({ th: th_, kn, ft });
    }
    if (o.skirt) part(this.hips, new THREE.CylinderGeometry(0.17 * k, 0.3 * k, 0.5 * k, 18, 1, true), bottom, 0, -0.22 * k, 0).material.side = THREE.DoubleSide;
    if (o.coatTails) part(this.hips, new THREE.CylinderGeometry(0.2 * k, 0.26 * k, 0.45 * k, 16, 1, true), top, 0, -0.2 * k, -0.01).material.side = THREE.DoubleSide;
    if (o.vest) part(this.spine, torsoGeo(tw * 1.08, td * 1.25, th * 0.82, false), o.vest, 0, th * 0.12, 0);
    if (o.belt) part(this.hips, new THREE.CylinderGeometry(0.175 * k * wide, 0.175 * k * wide, 0.06 * k, 16), o.belt, 0, 0.06 * k, 0, 0, 0, 0, [1.05, 1, 0.75]);
    if (o.apron) part(this.spine, bx(tw * 0.9, 0.7 * k, 0.02), o.apron, 0, -0.18 * k, td * 0.52);
    if (o.lanyard) { part(this.chest, new THREE.TorusGeometry(0.12 * k, 0.006, 4, 16, Math.PI), std({ color: 0x1a3a8a }), 0, -0.02, td * 0.4, 0, 0, Math.PI); part(this.chest, bx(0.07 * k, 0.1 * k, 0.005), std({ color: 0xf2f2f2, roughness: 0.4 }), 0, -0.17 * k, td * 0.55); }
    if (o.tie) part(this.chest, bx(0.05 * k, 0.32 * k, 0.01), std({ color: o.tie, roughness: 0.5 }), 0, -0.12 * k, td * 0.51);
    if (o.buttons) for (let i = 0; i < 4; i++) part(this.chest, sph(0.012 * k, 6, 4), m('gold'), 0, -0.04 * k - i * 0.08 * k, td * 0.5);
    if (o.extras) o.extras(this, k);

    this.k = k;
    this.root.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
    this.t = 0; this.cur = {}; this.weapon = null;
  }

  addHair(h, r, k) {
    const mat = std({ color: h.color || 0x120c08, roughness: 0.75 });
    if (h.style === 'short') part(this.head, sph(r * 1.06, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.42), mat, 0, r * 1.0, -0.008, -0.25, 0, 0, [0.9, 1.0, 1.02]);
    if (h.style === 'crop') part(this.head, sph(r * 1.04, 20, 12), mat, 0, r * 1.02, -0.02, 0, 0, 0, [0.9, 0.95, 0.98]).geometry = new THREE.SphereGeometry(r * 1.04, 20, 12, 0, Math.PI * 2, 0, Math.PI * 0.45);
    if (h.style === 'pony' || h.style === 'bun' || h.style === 'long') {
      const cap_ = new THREE.SphereGeometry(r * 1.07, 20, 14, 0, Math.PI * 2, 0, Math.PI * 0.5);
      part(this.head, cap_, mat, 0, r * 0.98, -0.01, -0.3, 0, 0, [0.92, 1.02, 1.04]);
      part(this.head, new THREE.SphereGeometry(r * 1.06, 18, 12, Math.PI * 0.15, Math.PI * 0.7, Math.PI * 0.3, Math.PI * 0.45), mat, 0, r * 0.95, -0.015, 0, Math.PI, 0, [0.92, 1.0, 1.0]);
      if (h.style === 'pony') { const p = J(this.head, 0, r * 1.15, -r * 0.95, 'pony'); part(p, cap(0.035 * k, 0.22 * k, 8), mat, 0, -0.13 * k, -0.02, 0.25, 0, 0); this.pony = p; }
      if (h.style === 'bun') part(this.head, sph(0.05 * k, 12, 10), mat, 0, r * 1.5, -r * 0.7);
      if (h.style === 'long') part(this.head, bx(r * 1.7, 0.3 * k, 0.05 * k), mat, 0, r * 0.2, -r * 0.85, 0.12, 0, 0);
    }
    if (h.style === 'bald') {}
  }
  addHat(hat, r, k) {
    if (hat === 'police') {
      part(this.head, new THREE.CylinderGeometry(r * 1.0, r * 0.98, r * 0.55, 20), std({ color: 0x0d1630, roughness: 0.6 }), 0, r * 1.75, 0);
      part(this.head, new THREE.CylinderGeometry(r * 1.05, r * 1.05, 0.02, 20, 1, false, 0, Math.PI), std({ color: 0x050505, roughness: 0.2 }), 0, r * 1.48, r * 0.15, 0, -Math.PI / 2, 0, [1, 1, 1.4]);
      part(this.head, sph(0.02 * k, 8, 6), m('gold'), 0, r * 1.75, r * 0.98);
    }
    if (hat === 'bellhop') { part(this.head, new THREE.CylinderGeometry(r * 0.75, r * 0.78, r * 0.6, 18), std({ color: 0x6a0e10, roughness: 0.6 }), 0, r * 1.85, 0, -0.1); part(this.head, new THREE.CylinderGeometry(r * 0.78, r * 0.78, 0.02, 18), m('gold'), 0, r * 1.58, 0, -0.1); }
    if (hat === 'chef') { part(this.head, new THREE.CylinderGeometry(r * 1.05, r * 0.95, r * 1.4, 16), std({ color: 0xeeeeea, roughness: 0.9 }), 0, r * 2.2, -0.02); part(this.head, sph(r * 1.15, 14, 10), std({ color: 0xeeeeea, roughness: 0.9 }), 0, r * 2.95, -0.02, 0, 0, 0, [1, 0.6, 1]); }
  }

  attach(obj, side = 1) { const h = this.arms[side > 0 ? 1 : 0].hand; h.add(obj); return obj; }

  // ---- pose blending ----
  set(name, x, y = 0, z = 0) { this.tg[name] = [x, y, z]; }
  apply(dt, speed = 12) {
    const a = Math.min(1, dt * speed);
    for (const [name, [x, y, z]] of Object.entries(this.tg)) {
      const j = this.J[name]; if (!j) continue;
      j.rotation.x += (x - j.rotation.x) * a; j.rotation.y += (y - j.rotation.y) * a; j.rotation.z += (z - j.rotation.z) * a;
    }
  }
  get J() {
    if (!this._J) {
      const [L, R] = this.arms, [LL, RL] = this.legs;
      this._J = { body: this.body, hips: this.hips, spine: this.spine, neck: this.neck, head: this.head, shL: L.sh, elL: L.el, haL: L.hand, shR: R.sh, elR: R.el, haR: R.hand, thL: LL.th, knL: LL.kn, ftL: LL.ft, thR: RL.th, knR: RL.kn, ftR: RL.ft };
    }
    return this._J;
  }

  // Compute a target pose. st: { mode, phase, speed (m/s), aim (-1..1 up/down), weapon, limp, t }
  pose(st) {
    this.tg = {};
    const p = st.phase || 0, sp = st.speed || 0, mode = st.mode;
    const s = Math.sin(p), c = Math.cos(p);
    // neutral
    for (const n of ['body', 'hips', 'spine', 'neck', 'head', 'shL', 'elL', 'haL', 'shR', 'elR', 'haR', 'thL', 'knL', 'ftL', 'thR', 'knR', 'ftR']) this.set(n, 0, 0, 0);
    this.hips.position.y = 0.95 * this.k;
    this.body.position.set(0, 0, 0);
    const breath = Math.sin(st.t * 1.6) * 0.02;
    if (mode === 'idle' || mode === 'walk' || mode === 'run' || mode === 'limp') {
      const amp = mode === 'run' ? 0.85 : mode === 'idle' ? 0 : Math.min(1, sp / 1.6) * 0.5;
      this.set('thL', s * amp, 0, 0); this.set('thR', -s * amp, 0, 0);
      this.set('knL', Math.max(0, -c) * amp * 1.6 + 0.05, 0, 0); this.set('knR', Math.max(0, c) * amp * 1.6 + 0.05, 0, 0);
      this.set('ftL', -s * amp * 0.3, 0, 0); this.set('ftR', s * amp * 0.3, 0, 0);
      this.set('shL', -s * amp * 0.9 + breath, 0, 0.12); this.set('shR', s * amp * 0.9 + breath, 0, -0.12);
      this.set('elL', -0.25 - (mode === 'run' ? 1.1 : 0.15), 0, 0); this.set('elR', -0.25 - (mode === 'run' ? 1.1 : 0.15), 0, 0);
      this.set('spine', (mode === 'run' ? 0.22 : 0.03) + breath, s * amp * 0.15, 0);
      this.set('head', mode === 'run' ? -0.15 : 0, 0, 0);
      this.hips.position.y = 0.95 * this.k - Math.abs(c) * amp * 0.06 * this.k + (mode === 'run' ? -0.03 : 0);
      if (st.limp) { this.set('spine', 0.18, 0.1, 0.12); this.set('shL', 0.1, 0, 0.3); this.set('elL', -1.5, 0, 0); this.hips.position.y -= Math.max(0, s) * 0.05; }
      if (st.weapon && st.weapon !== 'knife' && mode !== 'run') { this.set('shR', 0.25 + breath, 0, -0.1); this.set('elR', -0.6, 0, 0); }
      if (st.flashlight && mode !== 'run') { this.set('shL', -0.5, 0.25, 0.25); this.set('elL', -1.0, 0, 0); }
    }
    if (mode === 'aim') {
      const up = st.aim || 0;
      const two = st.weapon === 'shotgun';
      this.set('spine', 0.05 - up * 0.2, two ? -0.35 : -0.1, 0);
      this.set('shR', -Math.PI / 2 + 0.05 - up * 0.55, 0, -0.08); this.set('elR', 0, 0, 0); this.set('haR', 0, 0, 0);
      this.set('shL', -Math.PI / 2 + (two ? 0.2 : 0.15) - up * 0.55, two ? -0.2 : 0.55, two ? 0.6 : 0.5); this.set('elL', two ? -0.6 : -0.45, 0, 0);
      if (st.weapon === 'knife') { this.set('shR', -1.2 - up * 0.4, 0.3, -0.3); this.set('elR', -0.6, 0, 0); this.set('shL', 0, 0, 0.2); this.set('elL', -0.4, 0, 0); }
      this.set('thL', -0.15, 0, 0.05); this.set('thR', 0.2, 0, -0.05); this.set('knL', 0.2, 0, 0); this.set('knR', 0.15, 0, 0);
      this.set('head', -up * 0.3, two ? 0.25 : 0.08, 0);
      if (st.recoil) { this.tg.shR[0] -= st.recoil * 0.5; this.tg.spine[0] -= st.recoil * 0.1; if (st.weapon === 'knife') { this.set('shR', -0.4, -0.6, -0.4); this.set('spine', 0.25, 0.3, 0); } }
      if (st.reload) { this.set('shR', -0.9, 0, -0.2); this.set('elR', -0.6, 0, 0); this.set('shL', -0.9 + Math.sin(st.t * 12) * 0.2, 0.3, 0.3); this.set('elL', -1.2, 0, 0); this.set('head', 0.35, 0, 0); }
    }
    if (mode === 'shamble' || mode === 'lurch') {
      const amp = Math.min(1, sp / 0.9) * 0.4 + 0.08;
      const tilt = this.o.tilt || 0.25;
      this.set('thL', s * amp, 0, 0.04); this.set('thR', -s * amp, 0, -0.04);
      this.set('knL', Math.max(0, -c) * amp * 1.4 + 0.12, 0, 0); this.set('knR', Math.max(0, c) * amp * 1.4 + 0.12, 0, 0);
      this.set('spine', 0.22 + Math.sin(p * 0.5) * 0.05, Math.sin(p * 0.5) * 0.2, Math.sin(p) * 0.06);
      this.set('head', 0.15 + Math.sin(st.t * 0.9) * 0.1, Math.sin(st.t * 0.7) * 0.3, tilt + Math.sin(st.t * 1.3) * 0.08);
      const reach = this.o.reach ?? 1;
      this.set('shL', -1.25 * reach + s * 0.15, 0.1, 0.1); this.set('shR', -1.05 * reach - s * 0.15, -0.1, -0.15);
      this.set('elL', -0.3, 0, 0); this.set('elR', -0.15, 0, 0);
      this.hips.position.y = 0.95 * this.k - 0.05 - Math.abs(c) * 0.04;
    }
    if (mode === 'eat') { // crouched over a victim
      this.set('thL', -1.3, 0, 0.2); this.set('thR', -1.0, 0, -0.2); this.set('knL', 2.2, 0, 0); this.set('knR', 1.9, 0, 0);
      this.set('spine', 0.9 + Math.sin(st.t * 3) * 0.08, 0, 0); this.set('head', 0.3 + Math.sin(st.t * 6) * 0.15, 0, 0);
      this.set('shL', -1.3, 0, 0.3); this.set('shR', -1.4 + Math.sin(st.t * 5) * 0.2, 0, -0.3); this.set('elL', -1.0, 0, 0); this.set('elR', -1.2, 0, 0);
      this.hips.position.y = 0.48 * this.k;
    }
    if (mode === 'attack') { // lunge and bite
      const k_ = st.attackT || 0;
      this.set('spine', 0.4 + k_ * 0.3, 0, 0); this.set('head', 0.3, 0, 0.3);
      this.set('shL', -1.6, -0.3, 0.1); this.set('shR', -1.6, 0.3, -0.1); this.set('elL', -0.5 * k_, 0, 0); this.set('elR', -0.5 * k_, 0, 0);
      this.set('thL', 0.4, 0, 0); this.set('knL', 0.4, 0, 0); this.set('thR', -0.3, 0, 0); this.set('knR', 0.3, 0, 0);
    }
    if (mode === 'swipe') { // the Night Manager's long backhand
      const k_ = st.attackT || 0;
      this.set('spine', 0.15, -0.6 + k_ * 1.4, 0); this.set('shR', -1.2, 0, -1.2 + k_ * 1.6); this.set('elR', -0.3, 0, 0);
      this.set('shL', 0.2, 0, 0.3); this.set('thL', 0.3, 0, 0); this.set('knL', 0.3, 0, 0);
    }
    if (mode === 'grabbed') { // player held by an attacker, struggling
      this.set('spine', -0.25 + Math.sin(st.t * 14) * 0.08, Math.sin(st.t * 9) * 0.2, 0); this.set('head', -0.3, 0.4, 0);
      this.set('shL', -1.3, 0.3, 0.5); this.set('shR', -1.3, -0.3, -0.5); this.set('elL', -1.2, 0, 0); this.set('elR', -1.2, 0, 0);
      this.set('thL', 0.1, 0, 0); this.set('thR', -0.2, 0, 0); this.set('knR', 0.3, 0, 0);
    }
    if (mode === 'hurt') { this.set('spine', -0.35, 0.2, 0.1); this.set('head', -0.4, 0, 0.2); this.set('shL', -0.3, 0, 0.8); this.set('shR', -0.2, 0, -0.8); this.set('thR', 0.2, 0, 0); this.set('knR', 0.4, 0, 0); }
    if (mode === 'stagger') { this.set('spine', -0.5, 0.3, 0.2); this.set('head', -0.5, 0, 0.3); this.set('shL', 0.2, 0, 1.0); this.set('shR', 0.3, 0, -1.0); this.set('thL', 0.3, 0, 0); this.set('knL', 0.5, 0, 0); }
    if (mode === 'kneel') {
      this.set('thL', -1.5, 0, 0.1); this.set('knL', 1.6, 0, 0); this.set('thR', 0.1, 0, -0.1); this.set('knR', 1.55, 0, 0); this.set('ftR', 0.7, 0, 0);
      this.set('spine', 0.6, 0, 0); this.set('head', 0.4, 0, 0.3); this.set('shL', 0.2, 0, 0.3); this.set('shR', -0.6, 0, -0.2); this.set('elR', -0.4, 0, 0);
      this.hips.position.y = 0.52 * this.k;
    }
    if (mode === 'down' || mode === 'dead' || mode === 'rise') {
      // lying on the back; 'rise' blends upward with st.riseT 0..1
      const r = mode === 'rise' ? st.riseT || 0 : 0;
      this.set('body', -Math.PI / 2 * (1 - r), 0, 0);
      this.body.position.set(0, 0.16 * (1 - r), 0);
      this.set('hips', 0, 0, 0); this.set('spine', -0.05, 0.1, 0); this.set('head', 0.2, mode === 'dead' ? 0.9 : 0.4, 0);
      this.set('shL', -0.4, 0, 1.0 - r * 0.8); this.set('shR', -2.7 + r * 1.5, 0, -0.5); this.set('elL', -0.6, 0, 0); this.set('elR', -0.4, 0, 0);
      this.set('thL', 0.1, 0, 0.15); this.set('thR', -0.3 + r * 0.3, 0, -0.1); this.set('knR', 0.6 * (1 - r) + r * 1.2, 0, 0);
      this.hips.position.y = 0.95 * this.k * (r > 0 ? 0.6 + r * 0.4 : 1);
    }
    if (mode === 'crawl') {
      this.set('body', -Math.PI / 2 + 0.25, Math.PI, 0); this.body.position.set(0, 0.25, 0); this.set('body', Math.PI / 2 - 0.15, 0, 0);
      this.set('shL', -2.6 + s * 0.6, 0, 0.3); this.set('shR', -2.6 - s * 0.6, 0, -0.3); this.set('elL', -0.4, 0, 0); this.set('elR', -0.4, 0, 0);
      this.set('head', -1.0, 0, 0.2); this.set('thL', 0.2, 0, 0.3); this.set('thR', 0.1, 0, -0.2); this.set('knL', 0.3, 0, 0);
    }
    if (mode === 'stand') { this.set('shL', 0.05, 0, 0.08); this.set('shR', 0.05, 0, -0.08); this.set('elL', -0.15, 0, 0); this.set('elR', -0.15, 0, 0); this.set('spine', breath, 0, 0); }
    if (this.pony) this.pony.rotation.x = 0.25 + (mode === 'run' ? Math.sin(p * 2) * 0.3 : Math.sin(st.t * 2) * 0.05);
  }
}

// ---------------- weapons ----------------
export function pistolModel() {
  const g = new THREE.Group();
  const gm = m('gunmetal');
  const sl = new THREE.Mesh(bx(0.032, 0.035, 0.19), gm); sl.position.set(0, 0.035, 0.07); g.add(sl);
  const fr = new THREE.Mesh(bx(0.03, 0.025, 0.15), m('blackPlastic')); fr.position.set(0, 0.008, 0.05); g.add(fr);
  const gr = new THREE.Mesh(bx(0.03, 0.11, 0.045), m('blackPlastic')); gr.position.set(0, -0.04, -0.005); gr.rotation.x = 0.25; g.add(gr);
  const tg = new THREE.Mesh(new THREE.TorusGeometry(0.018, 0.004, 4, 10, Math.PI), gm); tg.position.set(0, -0.01, 0.04); tg.rotation.y = Math.PI / 2; g.add(tg);
  g.traverse((c) => { if (c.isMesh) c.castShadow = true; });
  g.userData.muzzle = new THREE.Vector3(0, 0.035, 0.17);
  return g;
}
export function shotgunModel() {
  const g = new THREE.Group();
  const br = new THREE.Mesh(new THREE.CylinderGeometry(0.014, 0.014, 0.62, 10), m('gunmetal')); br.rotation.x = Math.PI / 2; br.position.set(0, 0.03, 0.32); g.add(br);
  const tube = new THREE.Mesh(new THREE.CylinderGeometry(0.013, 0.013, 0.5, 10), m('gunmetal')); tube.rotation.x = Math.PI / 2; tube.position.set(0, 0.0, 0.28); g.add(tube);
  const pump = new THREE.Mesh(new THREE.CylinderGeometry(0.022, 0.022, 0.16, 10), m('teak')); pump.rotation.x = Math.PI / 2; pump.position.set(0, 0.0, 0.33); g.add(pump);
  const rc = new THREE.Mesh(bx(0.04, 0.06, 0.18), m('gunmetal')); rc.position.set(0, 0.02, 0.0); g.add(rc);
  const st = new THREE.Mesh(bx(0.035, 0.07, 0.32), m('teak')); st.position.set(0, -0.02, -0.24); st.rotation.x = 0.12; g.add(st);
  g.traverse((c) => { if (c.isMesh) c.castShadow = true; });
  g.userData.muzzle = new THREE.Vector3(0, 0.03, 0.64);
  return g;
}
export function knifeModel() {
  const g = new THREE.Group();
  const bl = new THREE.Mesh(bx(0.004, 0.03, 0.17), m('chrome')); bl.position.set(0, 0, 0.1); g.add(bl);
  const hd = new THREE.Mesh(bx(0.022, 0.03, 0.11), m('blackPlastic')); hd.position.set(0, 0, -0.04); g.add(hd);
  return g;
}

// ---------------- the cast ----------------
export function makePlayer(who) {
  if (who === 'mira') {
    return new Humanoid({
      height: 1.66, female: true, skin: 0xb98563,
      face: { skin: '#b98563', iris: '#3a2416', female: true, lips: 'rgba(150,62,62,0.9)', brow: '#1a100a' },
      top: '#3c4430', bottom: '#1c2430', shoe: 0x2a1e14,
      hair: { style: 'pony', color: 0x140c08 }, rolled: false,
      extras(h, k) {
        // camera strap and a bag
        part(h.chest, new THREE.TorusGeometry(0.2 * k, 0.012, 4, 20), std({ color: 0x111111 }), 0, -0.05, 0, 0.3, 0, 0.6);
        part(h.hips, bx(0.18 * k, 0.16 * k, 0.07 * k), std({ color: 0x5a3a22, roughness: 0.6 }), 0.2 * k, 0, 0.04, 0, 0, 0);
      },
    });
  }
  return new Humanoid({
    height: 1.78, skin: 0xa8714f,
    face: { skin: '#a8714f', iris: '#2a1a10', stubble: true, brow: '#120a06' },
    top: '#1d2a4a', bottom: '#141a2a', shoe: 0x090909,
    hair: { style: 'short', color: 0x0c0806 },
    vest: std({ color: 0x15171c, roughness: 0.7 }), belt: std({ color: 0x0a0a0a, roughness: 0.4 }),
    extras(h, k) {
      part(h.chest, bx(0.07 * k, 0.04 * k, 0.01), m('gold'), -0.08 * k, 0.02, 0.15 * k); // badge
      part(h.chest, bx(0.16 * k, 0.03 * k, 0.005), std({ color: 0xe8e8e8 }), 0.0, -0.1 * k, 0.16 * k); // POLICE patch
      part(h.hips, bx(0.06 * k, 0.12 * k, 0.12 * k), std({ color: 0x0a0a0a }), 0.19 * k, -0.04 * k, 0); // holster
    },
  });
}

const GUESTS = [
  { top: '#1a1a20', bottom: '#15151a', tie: 0x5a0a0a, kind: 'suit' },
  { top: '#2a1e3a', bottom: '#2a1e3a', kind: 'dress', skirt: true, female: true },
  { top: '#7a1a1a', bottom: '#1a1a1a', kind: 'bellhop', hat: 'bellhop', buttons: true },
  { top: '#e8e6e0', bottom: '#2a2a2a', kind: 'chef', hat: 'chef', apron: true },
  { top: '#3a4a5a', bottom: '#1e2430', kind: 'guard', belt: true },
  { top: '#2e3a4e', bottom: '#2a2a2e', kind: 'attendee', lanyard: true, tie: 0x14325a },
  { top: '#e0d6bc', bottom: '#1a1a1a', kind: 'waiter', tie: 0x111111, sleeves: true },
  { top: '#5a4a3a', bottom: '#3a3020', kind: 'tourist', female: true },
];

export function makeInfected(seed = 1, kind = null) {
  const r = (n) => { seed = (seed * 1664525 + 1013904223) >>> 0; return (seed / 4294967296) * n; };
  const g = kind ? GUESTS.find((x) => x.kind === kind) || GUESTS[0] : GUESTS[Math.floor(r(GUESTS.length))];
  const skins = ['#8a8a78', '#8c7f70', '#7d8478', '#958a7a', '#7a7466'];
  const sk = skins[Math.floor(r(skins.length))];
  const female = !!g.female;
  const h = new Humanoid({
    height: (female ? 1.6 : 1.72) + r(0.12), build: 0.92 + r(0.2), female,
    skinMat: std({ color: new THREE.Color(sk), roughness: 0.55 }), skin: sk,
    face: { skin: sk, dead: true },
    top: g.top, bottom: g.bottom, blood: 2 + Math.floor(r(3)), seed: Math.floor(r(50)) + 1, dirt: true,
    hair: female ? { style: r(1) > 0.5 ? 'long' : 'bun', color: 0x1a120c } : (r(1) > 0.3 ? { style: 'short', color: r(1) > 0.6 ? 0x2a2420 : 0x0c0a08 } : null),
    hat: g.hat, skirt: g.skirt, buttons: g.buttons, apron: g.apron ? std({ color: 0xf0eeea, map: T.cloth('#efede8', { blood: 3, seed: 9 }) }) : null,
    lanyard: g.lanyard, tie: g.tie, belt: g.belt ? std({ color: 0x0a0a0a }) : null,
    tilt: (r(1) - 0.5) * 0.9, reach: 0.7 + r(0.5),
  });
  h.kind = g.kind;
  return h;
}

export function makeNightManager() {
  const skin = std({ color: 0xa9a49a, roughness: 0.5 });
  const barong = std({ map: T.cloth('#e6dcc4', { stripes: 'rgba(160,140,100,0.35)', seed: 4 }), roughness: 0.6, transparent: true, opacity: 0.93, side: THREE.DoubleSide });
  const h = new Humanoid({
    height: 2.35, build: 0.82, armLen: 1.32, skinMat: skin, skin: '#a9a49a',
    face: { skin: '#a9a49a', dead: true },
    topMat: barong, bottom: '#0c0c0e', shoe: 0x050505, hair: { style: 'short', color: 0x0a0a0a },
    sleeves: true, tilt: 0.45, reach: 0.2,
    extras(hh, k) {
      // embroidered front panel of the barong, and a brass service bell in the left hand
      part(hh.chest, bx(0.16 * k, 0.4 * k, 0.005), std({ color: 0xc8b88a, roughness: 0.5, metalness: 0.2 }), 0, -0.15 * k, 0.125 * k);
      const bell = new THREE.Group();
      part(bell, new THREE.SphereGeometry(0.05, 14, 8, 0, Math.PI * 2, 0, Math.PI / 2), m('brass'), 0, 0, 0, Math.PI, 0, 0);
      part(bell, new THREE.CylinderGeometry(0.06, 0.06, 0.012, 14), m('brass'), 0, -0.05, 0);
      bell.position.set(0, -0.1, 0.03); hh.arms[0].hand.add(bell);
    },
  });
  h.kind = 'manager';
  return h;
}

// The final creature: a swollen mass that was once a scientist, with a huge right arm and glowing pod-eyes.
export function makeHost() {
  const root = new THREE.Group();
  const flesh = std({ color: 0x6e4a46, roughness: 0.45, map: T.cloth('#7a524c', { blood: 3, seed: 21 }) });
  const pale = std({ color: 0xb8a89a, roughness: 0.5 });
  const glowM = std({ color: 0xf4f0d8, emissive: 0xffe9a8, emissiveIntensity: 0.75, roughness: 0.3 });
  const vein = std({ color: 0x3a1a22, roughness: 0.35 });
  const lump = std({ color: 0x8a5a50, roughness: 0.35, map: T.cloth('#8a5a50', { blood: 4, seed: 33 }) });
  const body = new THREE.Group(); root.add(body);
  const torso = part(body, sph(0.9, 22, 18), flesh, 0, 1.9, 0, 0, 0, 0, [1.1, 1.25, 0.9]);
  part(body, sph(0.55, 18, 14), flesh, 0.5, 2.6, -0.2, 0, 0, 0, [1.2, 1, 1]);
  // tumorous growths and veins over the swollen body
  let sd = 7; const rnd = () => { sd = (sd * 16807) % 2147483647; return sd / 2147483647; };
  for (let i = 0; i < 26; i++) {
    const a = rnd() * Math.PI * 2, y = 1.1 + rnd() * 1.8, r = 0.1 + rnd() * 0.22;
    const rr = 0.95 * Math.sqrt(Math.max(0.1, 1 - ((y - 1.9) / 1.25) ** 2));
    part(body, sph(r, 10, 8), lump, Math.cos(a) * rr * 1.05, y, Math.sin(a) * rr * 0.85, 0, 0, 0, [1, 0.8 + rnd() * 0.5, 1]);
  }
  for (let i = 0; i < 14; i++) {
    const a = rnd() * Math.PI * 2, y = 1.3 + rnd() * 1.4;
    part(body, cap(0.025, 0.5 + rnd() * 0.5, 4), vein, Math.cos(a) * 0.98, y, Math.sin(a) * 0.8, rnd() * 3, a, rnd() * 3);
  }
  // exposed ribs on the side
  for (let i = 0; i < 4; i++) part(body, new THREE.TorusGeometry(0.5, 0.035, 6, 14, 1.6), std({ color: 0xd8ccb4, roughness: 0.4 }), -0.55, 1.6 + i * 0.18, 0.2, 0, -0.9, 0);
  const head = new THREE.Group(); head.position.set(-0.25, 2.95, 0.45); body.add(head);
  part(head, sph(0.22, 18, 14), pale, 0, 0, 0, 0, 0, 0, [0.9, 1.1, 1]);
  part(head, new THREE.SphereGeometry(0.2, 16, 12), std({ map: T.face({ skin: '#b8a89a', dead: true }), roughness: 0.5 }), 0, 0, 0.03, 0, 0, 0, [0.9, 1.1, 1]);
  // pods: the weak points, shaped like the white sampaguita bud
  const pods = [];
  for (const [x, y, z] of [[0.45, 2.2, 0.75], [-0.55, 1.6, 0.7], [0.1, 1.3, 0.85]]) {
    const p = part(body, sph(0.16, 14, 10), glowM.clone(), x, y, z); p.userData.base = p.scale.clone(); pods.push(p);
    const lt = new THREE.PointLight(0xffe0a0, 1.2, 2.5, 2); lt.position.set(x, y, z + 0.2); body.add(lt); p.userData.light = lt;
  }
  // giant right arm with a bone blade
  const shR = new THREE.Group(); shR.position.set(0.95, 2.5, 0.1); body.add(shR);
  part(shR, cap(0.32, 0.9, 14), flesh, 0, -0.6, 0);
  const elR = new THREE.Group(); elR.position.set(0, -1.15, 0); shR.add(elR);
  part(elR, cap(0.28, 0.8, 14), flesh, 0, -0.55, 0.1);
  part(elR, new THREE.ConeGeometry(0.16, 1.1, 8), std({ color: 0xd8ccb4, roughness: 0.4 }), 0, -1.35, 0.15, Math.PI, 0, 0);
  // the small human left arm, still in a lab-coat sleeve
  const shL = new THREE.Group(); shL.position.set(-0.85, 2.4, 0.2); body.add(shL);
  part(shL, cap(0.08, 0.5, 8), std({ color: 0xe8e6e0, map: T.cloth('#e8e6e0', { blood: 3, seed: 5 }) }), 0, -0.35, 0);
  // legs
  const legs = [];
  for (const s of [-1, 1]) { const l = new THREE.Group(); l.position.set(s * 0.45, 1.1, 0); body.add(l); part(l, cap(0.24, 0.7, 12), flesh, 0, -0.55, 0); legs.push(l); }
  // tendrils on the back
  for (let i = 0; i < 6; i++) { const tdr = part(body, cap(0.06, 0.9, 6), flesh, -0.6 + i * 0.25, 2.5 + Math.random() * 0.4, -0.6, -0.6 - Math.random() * 0.5, 0, (i - 3) * 0.2); tdr.userData.ph = Math.random() * 6; }
  root.traverse((c) => { if (c.isMesh) { c.castShadow = true; c.receiveShadow = true; } });
  return { root, body, head, shR, elR, shL, legs, pods, torso };
}

// lightweight shared muzzle flash
export function muzzleFlash() {
  const g = new THREE.Group();
  const sp = new THREE.Sprite(glowMat('255,200,120', 1)); sp.scale.setScalar(0.6); g.add(sp);
  const sp2 = new THREE.Sprite(glowMat('255,240,200', 1)); sp2.scale.setScalar(0.25); g.add(sp2);
  g.visible = false;
  return g;
}
