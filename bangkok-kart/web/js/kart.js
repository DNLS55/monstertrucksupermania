// Karts: model and arcade physics.
import * as THREE from 'three';
import { wrapAngle } from './track.js';

const tmpProj = {};

export function buildKartModel(color, face) {
  const g = new THREE.Group();
  const paint = new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, metalness: 0.35, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3 });
  const dark = new THREE.MeshStandardMaterial({ color: '#23262b', roughness: 0.55 });
  const chrome = new THREE.MeshStandardMaterial({ color: '#e8e8e8', roughness: 0.12, metalness: 1 });
  const white = new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.35 });
  // body: rounded slab via extruded rounded rectangle
  const sh = new THREE.Shape(); const w = 0.75, l = 1.25, r = 0.38;
  sh.moveTo(-w + r, -l); sh.lineTo(w - r, -l); sh.quadraticCurveTo(w, -l, w, -l + r); sh.lineTo(w, l - r); sh.quadraticCurveTo(w, l, w - r * 1.6, l + 0.12); sh.lineTo(-w + r * 1.6, l + 0.12); sh.quadraticCurveTo(-w, l, -w, l - r); sh.lineTo(-w, -l + r); sh.quadraticCurveTo(-w, -l, -w + r, -l);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 3, curveSegments: 8 }).rotateX(Math.PI / 2), paint);
  body.position.y = 0.62; g.add(body);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10).scale(1.2, 0.55, 1.1), paint); nose.position.set(0, 0.5, 1.15); g.add(nose);
  const bumper = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.22, 0.3), white); bumper.position.set(0, 0.34, 1.55); g.add(bumper);
  const seat = new THREE.Mesh(new THREE.BoxGeometry(0.85, 0.6, 0.25), dark); seat.position.set(0, 0.95, -0.55); seat.rotation.x = -0.25; g.add(seat);
  const wheel = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16), dark); wheel.position.set(0, 1.08, 0.38); wheel.rotation.x = -1.0; g.add(wheel);
  // engine and exhausts
  const eng = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.45, 0.5), dark); eng.position.set(0, 0.68, -1.25); g.add(eng);
  const exhausts = [];
  for (const x of [-0.3, 0.3]) { const e = new THREE.Mesh(new THREE.CylinderGeometry(0.1, 0.13, 0.45, 10).rotateX(Math.PI / 2), chrome); e.position.set(x, 0.78, -1.55); g.add(e); exhausts.push(e); }
  // spoiler
  const sp = new THREE.Mesh(new THREE.BoxGeometry(1.7, 0.08, 0.42), paint); sp.position.set(0, 1.28, -1.35); g.add(sp);
  for (const x of [-0.55, 0.55]) { const s = new THREE.Mesh(new THREE.BoxGeometry(0.06, 0.45, 0.2), dark); s.position.set(x, 1.05, -1.35); g.add(s); }
  // wheels
  const wheels = [];
  const tyreG = new THREE.CylinderGeometry(0.36, 0.36, 0.34, 20).rotateZ(Math.PI / 2);
  const hubG = new THREE.CylinderGeometry(0.2, 0.2, 0.36, 12).rotateZ(Math.PI / 2);
  for (const [x, z, big] of [[-0.86, 0.95, 0], [0.86, 0.95, 0], [-0.9, -0.95, 1], [0.9, -0.95, 1]]) {
    const wg = new THREE.Group(); const s = big ? 1.15 : 1;
    const t = new THREE.Mesh(tyreG, dark); t.scale.setScalar(s); wg.add(t);
    const h = new THREE.Mesh(hubG, chrome); h.scale.setScalar(s); wg.add(h);
    wg.position.set(x, 0.36 * s, z); g.add(wg); wheels.push(wg);
  }
  // driver: body + big round photo head (sprite always faces the camera)
  const shirt = new THREE.Mesh(new THREE.CapsuleGeometry(0.33, 0.45, 4, 10), new THREE.MeshStandardMaterial({ color, roughness: 0.6 }));
  shirt.position.set(0, 1.3, -0.45); g.add(shirt);
  for (const sgn of [-1, 1]) { const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.1, 0.45, 4, 6), new THREE.MeshStandardMaterial({ color, roughness: 0.6 })); arm.position.set(sgn * 0.28, 1.25, 0); arm.rotation.x = 1.1; g.add(arm); }
  const faceTex = new THREE.CanvasTexture(face); faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = 4;
  const head = new THREE.Sprite(new THREE.SpriteMaterial({ map: faceTex, transparent: true, alphaTest: 0.05 }));
  head.scale.set(1.45, 1.45, 1); head.position.set(0, 2.25, -0.45); g.add(head);
  // blob shadow
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.6).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.55 }));
  blob.position.y = 0.04; blob.renderOrder = 1;
  g.traverse((o) => { if (o.isMesh) { o.castShadow = true; } });
  blob.castShadow = false;
  const root = new THREE.Group(); root.add(g); root.add(blob);
  return { root, body: g, wheels, head, exhausts, blob };
}

let _blob;
function blobTexture() {
  if (_blob) return _blob;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); _blob = new THREE.CanvasTexture(c); return _blob;
}

export const DRIFT_LEVELS = [0.9, 1.9, 3.0]; // seconds of drifting for blue / orange / pink sparks

export class Kart {
  constructor(char, model, opts) {
    this.char = char; this.m = model; this.opts = opts;
    this.pos = new THREE.Vector3(); this.heading = 0; this.vx = 0; this.vz = 0; this.vy = 0;
    this.speed = 0; this.steerVis = 0;
    this.drift = 0; this.driftTime = 0; this.hopT = 0;
    this.boost = 0; this.spin = 0; this.squash = 0; this.turbo = 0; this.shield = 0;
    this.item = null; this.roulette = 0;
    this.lap = 0; this.progress = 0; this.s = 0; this.i = -1; this.lat = 0; this.halfDone = false;
    this.finished = false; this.finishTime = 0; this.place = 1;
    this.offroad = false; this.wallHit = 0; this.airborne = false;
    this.human = false; this.ai = null;
  }
  get maxSpeed() { return this.opts.maxSpeed * (this.ai ? this.ai.speedFactor : 1); }

  update(dt, inp, track) {
    const half = track.half;
    let steer = inp.steer, accel = inp.accel, brake = inp.brake;
    if (this.spin > 0) { this.spin -= dt; steer = 0; accel = 0; brake = 0.3; this.drift = 0; }
    if (this.turbo > 0) { // autopilot tuk-tuk: follow the centre line at high speed
      this.turbo -= dt;
      const tgt = track.at(this.s + 18, this.lat * 0.9);
      const want = Math.atan2(tgt.x - this.pos.x, tgt.z - this.pos.z);
      steer = -Math.max(-1, Math.min(1, wrapAngle(want - this.heading) * 3)); accel = 1; brake = 0; this.drift = 0;
    }
    const fx = Math.sin(this.heading), fz = Math.cos(this.heading);
    const rx = -fz, rz = fx; // right vector
    let f = this.vx * fx + this.vz * fz; let lat = this.vx * rx + this.vz * rz;

    // drift: press while steering at speed
    if (inp.driftPressed && !this.drift && Math.abs(steer) > 0.25 && f > 9 && !this.airborne && this.spin <= 0) {
      this.drift = Math.sign(steer); this.driftTime = 0; this.hopT = 0.25; this.vy = 3.4;
    } else if (inp.driftPressed && !this.drift && !this.airborne) { this.hopT = 0.25; this.vy = 2.6; }
    if (this.drift && (!inp.driftHeld || f < 7 || this.spin > 0)) {
      const lvl = this.driftLevel();
      if (lvl > 0 && this.spin <= 0) this.boost = Math.max(this.boost, [0, 0.7, 1.15, 1.7][lvl]);
      this.drift = 0; this.driftTime = 0;
    }
    if (this.drift) this.driftTime += dt * (0.6 + 0.4 * Math.abs(steer * this.drift + 1) / 2 * 1.6);

    // engine
    const surface = this.offroad && this.boost <= 0 && this.turbo <= 0 ? 0.55 : 1;
    let vmax = this.maxSpeed * surface;
    if (this.boost > 0) { vmax *= 1.38; this.boost -= dt; }
    if (this.turbo > 0) vmax = this.opts.maxSpeed * 1.55;
    if (this.squash > 0) { vmax *= 0.6; this.squash -= dt; }
    if (accel > 0) f += (this.boost > 0 || this.turbo > 0 ? 30 : 13 * (1 - Math.max(0, f) / (vmax + 0.01) * 0.55)) * accel * dt;
    if (brake > 0) f -= (f > 0 ? 26 : 9) * brake * dt;
    if (accel <= 0 && brake <= 0) f -= Math.sign(f) * Math.min(Math.abs(f), 5 * dt);
    if (f > vmax) f = Math.max(vmax, f - 22 * dt);
    if (f < -9) f = -9;

    // steering
    const sp = Math.abs(f);
    let turn;
    if (this.drift) {
      const d = this.drift, s = steer * d; // -1 (open) .. 1 (tight)
      turn = d * (0.85 + 0.55 * s) * 1.55;
      lat += -d * sp * 0.9 * dt * 2.2; // outward slide
    } else turn = steer * 2.05 * Math.min(1, Math.max(sp, accel * 3, brake * 3) / 5) / (1 + sp / 70);
    if (f < 0) turn = -turn;
    if (!this.airborne || this.drift) this.heading -= turn * dt; // steer > 0 turns right
    this.steerVis += (steer - this.steerVis) * Math.min(1, dt * 10);

    // grip
    const grip = this.drift ? 3.2 : 9; lat *= Math.exp(-grip * dt);
    this.vx = fx * f + rx * lat; this.vz = fz * f + rz * lat;
    if (this.spin > 0) { this.vx *= Math.exp(-1.6 * dt); this.vz *= Math.exp(-1.6 * dt); }

    // integrate
    this.pos.x += this.vx * dt; this.pos.z += this.vz * dt;
    this.vy -= 22 * dt; this.pos.y += this.vy * dt;
    if (this.pos.y <= 0) { this.pos.y = 0; this.vy = 0; this.airborne = false; } else this.airborne = this.pos.y > 0.05;
    if (this.hopT > 0) this.hopT -= dt;

    // track constraints
    const p = track.project(this.pos.x, this.pos.z, this.i, tmpProj);
    this.i = p.i; this.lat = p.lat;
    const wall = half + 2.6;
    this.offroad = Math.abs(p.lat) > half + 0.9;
    if (Math.abs(p.lat) > wall) {
      const sgn = Math.sign(p.lat), push = Math.abs(p.lat) - wall;
      const nx = -p.tz * sgn, nz = p.tx * sgn; // outward normal
      this.pos.x -= nx * push; this.pos.z -= nz * push;
      const vn = this.vx * nx + this.vz * nz;
      if (vn > 0) { this.vx -= nx * vn * 1.5; this.vz -= nz * vn * 1.5; this.vx *= 0.82; this.vz *= 0.82; this.wallHit = 0.3; }
      // turn the nose along the wall so nobody gets stuck facing it
      let th = Math.atan2(p.tx, p.tz); if (Math.abs(wrapAngle(th - this.heading)) > Math.PI / 2) th += Math.PI;
      this.heading += wrapAngle(th - this.heading) * Math.min(1, dt * 6);
    }
    // ends of a point-to-point course
    if (!track.closed) {
      if (p.s < 1 && (this.vx * p.tx + this.vz * p.tz) < 0) { this.vx *= -0.3; this.vz *= -0.3; }
      if (p.s > track.length - 1.5) { const vn = this.vx * p.tx + this.vz * p.tz; if (vn > 0) { this.vx -= p.tx * vn * 1.3; this.vz -= p.tz * vn * 1.3; } }
    }
    this.speed = this.vx * fx + this.vz * fz;
    if (this.wallHit > 0) this.wallHit -= dt;

    // progress (laps)
    const prevS = this.s; this.s = p.s;
    if (track.closed) {
      if (prevS > track.length * 0.75 && this.s < track.length * 0.25) { if (this.halfDone) { this.lap++; this.halfDone = false; this.lapEvent = true; } }
      else if (prevS < track.length * 0.25 && this.s > track.length * 0.75) { this.lap--; this.halfDone = true; }
      if (this.s > track.length * 0.4 && this.s < track.length * 0.6) this.halfDone = true;
      this.progress = this.lap * track.length + this.s;
    } else this.progress = this.s;
  }

  driftLevel() { let l = 0; for (const t of DRIFT_LEVELS) if (this.driftTime > t) l++; return l; }

  syncModel(t) {
    const m = this.m;
    m.root.position.set(this.pos.x, 0, this.pos.z);
    m.body.position.y = this.pos.y + (this.speed > 2 ? Math.sin(t * 40) * 0.015 : 0);
    let yaw = this.heading - (this.drift ? this.drift * 0.38 : 0);
    if (this.spin > 0) yaw += this.spin * 14;
    m.body.rotation.set(0, yaw, this.steerVis * 0.06 * Math.min(1, Math.abs(this.speed) / 20) + (this.drift ? this.drift * 0.08 : 0));
    const sq = this.squash > 0 ? 0.45 : 1;
    m.body.scale.set(1, sq, 1);
    for (const [k, w] of m.wheels.entries()) {
      w.children[0].rotation.x += this.speed * 0.016 * 2.5; w.children[1].rotation.x = w.children[0].rotation.x;
      if (k < 2) w.rotation.y = -this.steerVis * 0.4;
    }
    m.blob.rotation.y = this.heading;
    m.blob.material.opacity = 0.55 / (1 + this.pos.y);
  }
}
