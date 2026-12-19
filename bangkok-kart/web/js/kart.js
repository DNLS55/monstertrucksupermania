// Karts: model and arcade physics.
import * as THREE from 'three';
import { wrapAngle } from './track.js';

const tmpProj = {};

import { buildVehicleModel, vehicleById } from './vehicles.js';

export function buildKartModel(char, vehicle = 'kart') { return buildVehicleModel(vehicle, char.color, char); }

export const DRIFT_LEVELS = [0.9, 1.9, 3.0]; // seconds of drifting for blue / orange / pink sparks

export class Kart {
  constructor(char, model, opts) {
    this.char = char; this.m = model; this.opts = opts;
    this.pos = new THREE.Vector3(); this.heading = 0; this.vx = 0; this.vz = 0; this.vy = 0;
    this.speed = 0; this.steerVis = 0;
    this.drift = 0; this.driftTime = 0; this.hopT = 0;
    this.boost = 0; this.spin = 0; this.squash = 0; this.turbo = 0; this.shield = 0; this.stink = 0; this.chilli = 0; this.ph = Math.random() * 6;
    this.item = null; this.roulette = 0;
    this.lap = 0; this.progress = 0; this.s = 0; this.i = -1; this.lat = 0; this.halfDone = false;
    this.finished = false; this.finishTime = 0; this.place = 1;
    this.offroad = false; this.wallHit = 0; this.airborne = false;
    this.human = false; this.ai = null;
    this.stats = vehicleById(model.vehicle).stats; this.gaitT = 0; this.lastT = 0;
  }
  get maxSpeed() { return this.opts.maxSpeed * this.stats.speed * (this.ai ? this.ai.speedFactor : 1); }

  update(dt, inp, track) {
    const half = track.half;
    let steer = inp.steer, accel = inp.accel, brake = inp.brake;
    if (this.spin > 0) { this.spin -= dt; steer = 0; accel = 0; brake = 0.3; this.drift = 0; }
    if (this.stink > 0) { this.stink -= dt; this.stinkT = (this.stinkT || 0) + dt; steer = steer * 0.75 + Math.sin(this.stinkT * 6.5) * 0.3; } // dizzy from the durian smell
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
    if (this.chilli > 0) { vmax *= 1.16; this.chilli -= dt; } // Chilli Super Boost: hotter than a normal boost
    if (this.stink > 0) vmax *= 0.62;
    if (this.turbo > 0) vmax = this.opts.maxSpeed * 1.55;
    if (this.squash > 0) { vmax *= 0.6; this.squash -= dt; }
    if (accel > 0) f += (this.boost > 0 || this.turbo > 0 ? 30 : 13 * this.stats.accel * (1 - Math.max(0, f) / (vmax + 0.01) * 0.55)) * accel * dt;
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
    } else turn = steer * 2.05 * this.stats.handling * Math.min(1, Math.max(sp, accel * 3, brake * 3) / 5) / (1 + sp / 70);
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
    const dt = Math.min(0.1, Math.max(0, t - this.lastT)); this.lastT = t;
    m.root.position.set(this.pos.x, 0, this.pos.z);
    let bob = this.speed > 2 ? Math.sin(t * 40) * 0.015 : 0;
    if (m.legs) { // animals: legs swing with speed, body bobs with each stride
      this.gaitT += dt * Math.min(Math.abs(this.speed), 40) * 0.42 * m.gait;
      const a = Math.min(1, Math.abs(this.speed) / 6);
      for (const l of m.legs) l.m.rotation.x = Math.sin(this.gaitT + l.ph) * l.amp * a;
      bob = Math.abs(Math.sin(this.gaitT)) * m.bob * a;
    }
    m.body.position.y = this.pos.y + bob;
    let yaw = this.heading - (this.drift ? this.drift * 0.38 : 0);
    if (this.spin > 0) yaw += this.spin * 14;
    m.body.rotation.set(0, yaw, this.steerVis * m.lean * Math.min(1, Math.abs(this.speed) / 20) + (this.drift ? this.drift * 0.08 : 0));
    const sq = this.squash > 0 ? 0.45 : 1;
    m.body.scale.set(1, sq, 1);
    for (const w of m.wheels) {
      w.g.children[0].rotation.x += this.speed * dt * 2.5; w.g.children[1].rotation.x = w.g.children[0].rotation.x;
      if (w.steer) w.g.rotation.y = -this.steerVis * 0.4;
    }
    m.blob.rotation.y = this.heading;
    m.blob.material.opacity = 0.55 / (1 + this.pos.y);
    if (m.neck) { // the bobble-head driver: looks into corners, wobbles when hit or stunk, leans back on boosts, cheers at the finish
      const k = 1 - Math.exp(-dt * 10);
      let yawT = -this.steerVis * 0.45 + (this.drift ? -this.drift * 0.25 : 0), pitchT = 0, rollT = 0, lift = 0;
      if (this.spin > 0 || this.stink > 0) { const w = t * 11; yawT += Math.sin(w) * 0.5; rollT = Math.cos(w * 0.8) * 0.3; }
      if (this.boost > 0 || this.turbo > 0) pitchT = -0.28;
      if (this.finished && t - this.finishTime < 6) { const w = (t - this.finishTime) * 9; yawT = Math.sin(w * 0.5) * 0.6; lift = Math.abs(Math.sin(w)) * 0.12; pitchT = -0.15; }
      const n = m.neck.rotation;
      n.y += (yawT - n.y) * k; n.x += (pitchT - n.x) * k; n.z += (rollT - n.z) * k;
      m.neck.position.y = lift + (this.speed > 2 ? Math.sin(t * 17 + this.ph) * 0.02 : 0);
    }
  }
}
