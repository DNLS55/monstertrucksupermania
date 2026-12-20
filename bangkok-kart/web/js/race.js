// Race manager: grid, AI, items, collisions, laps and ranking.
import * as THREE from 'three';
import { Kart, buildKartModel } from './kart.js';
import { wrapAngle } from './track.js';
import { Particles } from './fx.js';
import { concat } from './bake.js';

export const ITEMS = ['chilli', 'coconut', 'durian', 'horn', 'turbo'];
export const ITEM_NAMES = { chilli: 'Chilli Super Boost', coconut: 'Coconut', durian: 'Durian Stink Attack', horn: 'Tuk-tuk Horn', turbo: 'Turbo Tuk-tuk' };
const SPEEDS = { easy: 21, normal: 26, fast: 31 };

export class Race {
  constructor({ course, track, world, roster, humans, settings }) {
    this.course = course; this.track = track; this.world = world; this.settings = settings;
    this.scene = world.scene; this.t = 0; this.goT = 3.6; this.state = 'countdown'; this.countdown = 3.6; this.events = [];
    this.laps = course.type === 'circuit' ? (settings.laps === 'auto' ? Math.max(1, Math.min(3, Math.round(3200 / track.length))) : settings.laps) : 1;
    this.startS = world.startS; this.finishS = world.finishS;
    this.sparks = new Particles(this.scene, 1500, true);
    this.dust = new Particles(this.scene, 1200, false);
    const maxSpeed = SPEEDS[settings.speed] || SPEEDS.normal;
    // pick characters: humans first, then family members, then mascots
    const used = new Set(humans.map((h) => h.char.id));
    const others = roster.filter((c) => !used.has(c.id));
    const chars = [...humans.map((h) => h.char), ...others].slice(0, 8);
    this.karts = chars.map((ch, k) => {
      const veh = k < humans.length ? (humans[k].vehicle || ch.vehicle) : ch.vehicle;
      const kart = new Kart(ch, buildKartModel(ch, veh), { maxSpeed });
      kart.m.beam.material.opacity = (world.night || 0) * 0.45; kart.m.beam.visible = (world.night || 0) > 0.02;
      this.scene.add(kart.m.root);
      kart.idx = k; addPhotoTag(kart, k);
      if (kart.m.canopy) kart.m.canopy.traverse((o) => o.layers.set(1 + k)); // hidden from this racer's own camera
      if (k < humans.length) { kart.human = true; kart.player = k; kart.controller = humans[k].controller; kart.assist = settings.kidMode || humans[k].controller.kind === 'remote'; }
      else {
        const diff = { easy: 0.86, normal: 0.95, fast: 1.0 }[settings.speed] || 0.95;
        kart.ai = { lane: (Math.random() - 0.5) * track.half * 1.2, laneT: 0, speedFactor: diff * (0.94 + Math.random() * 0.08), base: diff, itemT: 1 + Math.random() * 3 };
      }
      // grid: two columns, humans at the front
      const row = k >> 1, col = k & 1 ? 1 : -1;
      const s = this.startS - 6 - row * 7.5;
      const p = track.at(s, col * track.half * 0.42);
      kart.pos.set(p.x, 0, p.z); kart.heading = Math.atan2(p.tx, p.tz);
      kart.i = -1; const pr = track.project(p.x, p.z, -1); kart.i = pr.i; kart.s = pr.s;
      // on a circuit the grid is just behind the line; use the slot's own distance, because on a
      // bend the projection of an outside slot can land just past the line (a lap too early)
      if (track.closed) { kart.s = ((s % track.length) + track.length) % track.length; kart.lap = -1; kart.halfDone = true; kart.progress = kart.s - track.length; }
      else kart.progress = pr.s;
      kart.syncModel(0);
      return kart;
    });
    this.humans = this.karts.filter((k) => k.human);
    this.buildItemBoxes();
    this.projectiles = []; this.hazards = [];
    this.itemGroup = new THREE.Group(); this.scene.add(this.itemGroup);
    this.rings = [];
  }

  buildItemBoxes() {
    const tr = this.track; this.boxes = [];
    const span = tr.closed ? [0, tr.length] : [this.startS, this.finishS];
    const rows = Math.max(3, Math.round((span[1] - span[0]) / 320));
    const geo = new THREE.OctahedronGeometry(0.85, 0).toNonIndexed();
    const col = []; const c = new THREE.Color();
    for (let i = 0; i < geo.attributes.position.count; i++) { c.setHSL((i / 3 | 0) / 8, 0.9, 0.6); col.push(c.r, c.g, c.b); }
    geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
    const mat = new THREE.MeshPhysicalMaterial({ vertexColors: true, roughness: 0.05, metalness: 0.1, clearcoat: 1, transparent: true, opacity: 0.88, emissive: '#ffffff', emissiveIntensity: 0.18 });
    for (let r = 0; r < rows; r++) {
      const s = span[0] + (span[1] - span[0]) * (r + 0.55) / (rows + 0.2);
      for (let k = -2; k <= 2; k++) { const p = tr.at(s, k * tr.half * 0.32); this.boxes.push({ x: p.x, z: p.z, off: 0, rx: 0, ry: Math.random() * 6, y: 1.2 }); }
    }
    // one instanced mesh for all the boxes and one for their glowing cores: two draw calls in all
    this.boxMesh = new THREE.InstancedMesh(geo, mat, this.boxes.length); this.boxMesh.castShadow = true;
    this.coreMesh = new THREE.InstancedMesh(new THREE.IcosahedronGeometry(0.32, 1), new THREE.MeshBasicMaterial({ color: '#fff7c2' }), this.boxes.length);
    for (const m of [this.boxMesh, this.coreMesh]) { m.frustumCulled = false; m.instanceMatrix.setUsage(THREE.DynamicDrawUsage); this.scene.add(m); }
    this.syncBoxes();
  }

  syncBoxes() {
    const m4 = _m4, q = _q, e = _e, v = _v;
    this.boxes.forEach((b, i) => {
      const sc = b.off > 0 ? 0 : 1;
      m4.compose(v.set(b.x, b.y, b.z), q.setFromEuler(e.set(b.rx, b.ry, 0)), _s.set(sc, sc, sc));
      this.boxMesh.setMatrixAt(i, m4); this.coreMesh.setMatrixAt(i, m4);
    });
    this.boxMesh.instanceMatrix.needsUpdate = true; this.coreMesh.instanceMatrix.needsUpdate = true;
  }

  emit(type, kart, extra) { this.events.push({ type, kart, ...extra }); }

  rankFraction(k) { return (k.place - 1) / Math.max(1, this.karts.length - 1); }

  rollItem(k) {
    const f = this.rankFraction(k);
    let w = f < 0.25 ? { durian: 40, coconut: 32, horn: 12, chilli: 16, turbo: 0 }
      : f < 0.65 ? { durian: 20, coconut: 30, horn: 18, chilli: 30, turbo: 2 }
        : { durian: 8, coconut: 20, horn: 20, chilli: 32, turbo: 20 };
    if (k.human && k.assist && f > 0.3) { w.turbo += 12; w.chilli += 10; }
    const tot = Object.values(w).reduce((a, b) => a + b, 0); let r = Math.random() * tot;
    for (const [it, v] of Object.entries(w)) { if ((r -= v) < 0) return it; }
    return 'chilli';
  }

  useItem(k) {
    const it = k.item; if (!it) return; k.item = null;
    const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
    if (it === 'chilli') { k.boost = Math.max(k.boost, 2.6); k.chilli = 2.6; this.emit('chilli', k); }
    else if (it === 'turbo') { k.turbo = 4.2; k.drift = 0; this.emit('turbo', k); this.attachTurbo(k); }
    else if (it === 'durian') { // lobbed ahead at the kart in front; bursts into a stink cloud where it lands
      const m = durianMesh(); this.itemGroup.add(m);
      this.projectiles.push({ m, durian: true, s: k.s + 3, lat: k.lat, speed: Math.max(k.speed, 0) + 18, owner: k, age: 0, life: 2.6 });
      this.emit('throw', k);
    } else if (it === 'coconut') {
      const m = coconutMesh(); this.itemGroup.add(m);
      this.projectiles.push({ m, s: k.s + 3, lat: k.lat, speed: Math.max(k.speed, 0) + 22, owner: k, age: 0, life: 6 });
      this.emit('throw', k);
    } else if (it === 'horn') {
      const ring = new THREE.Mesh(new THREE.TorusGeometry(1, 0.25, 8, 40).rotateX(Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ffd23f', transparent: true, blending: THREE.AdditiveBlending, depthWrite: false }));
      ring.position.set(k.pos.x, 0.8, k.pos.z); this.scene.add(ring); this.rings.push({ m: ring, t: 0 });
      for (const o of this.karts) if (o !== k && dist2(o, k) < 15 * 15) this.hit(o, 0.9);
      this.projectiles = this.projectiles.filter((p) => { if (Math.hypot(p.m.position.x - k.pos.x, p.m.position.z - k.pos.z) < 15) { this.itemGroup.remove(p.m); return false; } return true; });
      this.hazards = this.hazards.filter((h) => { if (Math.hypot(h.x - k.pos.x, h.z - k.pos.z) < 15) { this.itemGroup.remove(h.m); return false; } return true; });
      this.emit('horn', k);
    }
  }

  attachTurbo(k) {
    if (k.turboShell) return;
    const g = new THREE.Group();
    const roof = new THREE.Mesh(new THREE.BoxGeometry(2, 0.15, 2.6), new THREE.MeshStandardMaterial({ color: '#ffd23f', metalness: 0.4, roughness: 0.3 })); roof.position.y = 2.9; g.add(roof);
    for (const [x, z] of [[-0.9, -1.1], [0.9, -1.1], [-0.9, 1.1], [0.9, 1.1]]) { const p = new THREE.Mesh(new THREE.CylinderGeometry(0.06, 0.06, 2.2), new THREE.MeshStandardMaterial({ color: '#ddd', metalness: 1, roughness: 0.2 })); p.position.set(x, 1.85, z); g.add(p); }
    const fl = new THREE.Mesh(new THREE.ConeGeometry(0.5, 2, 12).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ color: '#ff9f1c', transparent: true, opacity: 0.8, blending: THREE.AdditiveBlending })); fl.position.set(0, 0.8, -2.6); g.add(fl);
    k.m.body.add(g); k.turboShell = g;
  }

  stinkCloud(x, z, owner) {
    const m = stinkMesh(); m.position.set(x, 0, z); this.itemGroup.add(m);
    this.hazards.push({ m, cloud: true, x, z, r: 7, owner, age: 0, life: 7 });
    for (let i = 0; i < 30; i++) this.dust.emit(x, 1, z, (Math.random() - 0.5) * 8, 1 + Math.random() * 3, (Math.random() - 0.5) * 8, '#9fd14a', 1.4, 1.5, 0.5);
    this.emit('splat', owner, { x, z });
  }

  hit(k, time = 1.1) {
    if (k.turbo > 0 || k.finished || k.invuln > 0) return;
    k.spin = Math.max(k.spin, time); k.invuln = time + 1.6; k.boost = 0; k.drift = 0; k.vy = 3;
    for (let i = 0; i < 14; i++) this.sparks.emit(k.pos.x, 1.5, k.pos.z, (Math.random() - 0.5) * 8, 4 + Math.random() * 4, (Math.random() - 0.5) * 8, '#ffe066', 0.5, 0.7, 9);
    this.emit('hit', k);
  }

  aiInput(k, dt) {
    const tr = this.track, ai = k.ai;
    ai.laneT -= dt; if (ai.laneT < 0) { ai.laneT = 2 + Math.random() * 4; ai.lane = (Math.random() - 0.5) * tr.half * 1.2; }
    // avoid hazards ahead
    for (const h of this.hazards) {
      const p = tr.project(h.x, h.z, k.i); const ds = p.s - k.s;
      const w = h.cloud ? h.r + 1.5 : 2.6;
      if (ds > 0 && ds < 28 + (h.cloud ? 10 : 0) && Math.abs(p.lat - ai.lane) < w) ai.lane = p.lat + (p.lat > 0 ? -1 : 1) * (w + 1.5);
    }
    const la = 9 + Math.max(0, k.speed) * 0.5;
    const tgt = tr.at(k.s + la, Math.max(-tr.half + 1.5, Math.min(tr.half - 1.5, ai.lane)));
    const want = Math.atan2(tgt.x - k.pos.x, tgt.z - k.pos.z);
    const diff = wrapAngle(want - k.heading);
    const steer = -Math.max(-1, Math.min(1, diff * 2.6));
    const ci = tr.idx(k.i + Math.round(la / 4)); const curv = Math.abs(tr.curv[ci]);
    const drift = curv > 0.3 && k.speed > 14;
    // rubber band around the leading human
    const lead = Math.max(...this.humans.map((h) => h.progress));
    const gap = k.progress - lead;
    ai.speedFactor = ai.base * (gap > 60 ? 0.9 : gap < -80 ? 1.08 : 1);
    // items
    let item = false;
    if (k.item) { ai.itemT -= dt; if (ai.itemT < 0) { item = true; ai.itemT = 3 + Math.random() * 5; } }
    const pressed = drift && !k.drift && !ai.prevDrift; ai.prevDrift = drift;
    return { steer, accel: 1, brake: curv > 0.55 && k.speed > 18 ? 0.4 : 0, driftHeld: drift, driftPressed: pressed, item };
  }

  // inputs: array per human of {steer, accel, brake, driftHeld, driftPressed, item}
  update(dt, inputs) {
    this.t += dt;
    const tr = this.track;
    if (this.state === 'countdown') {
      const prev = Math.ceil(this.countdown); this.countdown -= dt; const now = Math.ceil(this.countdown);
      if (now !== prev && now > 0 && now <= 3) this.emit('count', null, { n: now });
      this.humans.forEach((h, i) => { const inp = inputs[i]; if (inp && inp.accel > 0 && this.countdown < 1.3) h.startCharge = (h.startCharge || 0) + dt; else if (inp && inp.accel > 0) h.startEarly = true; });
      if (this.countdown <= 0) {
        this.state = 'race'; this.goT = this.t; this.emit('go');
        for (const h of this.humans) if (h.startCharge > 0.2 && !h.startEarly) { h.boost = 1.0; this.emit('boost', h); }
      }
      for (const k of this.karts) k.syncModel(this.t);
      this.updateFx(dt);
      return;
    }
    for (const k of this.karts) {
      let inp;
      if (k.human && !k.finished) {
        inp = { ...(inputs[k.player] || {}) };
        if (k.assist) { // kid mode: auto-gas and gentle steering help back to the road
          inp.accel = inp.brake > 0 ? 0 : 1;
          const tgt = tr.at(k.s + 14 + k.speed * 0.3, k.lat * 0.6);
          const diff = wrapAngle(Math.atan2(tgt.x - k.pos.x, tgt.z - k.pos.z) - k.heading);
          const help = -Math.max(-1, Math.min(1, diff * 2.2));
          inp.steer = Math.abs(inp.steer || 0) > 0.15 ? inp.steer * 0.75 + help * 0.25 : help * 0.7;
        }
      } else if (k.ai || k.finished) {
        if (!k.ai) k.ai = { lane: k.lat, laneT: 3, speedFactor: 0.85, base: 0.85, itemT: 99 };
        inp = this.aiInput(k, dt);
      }
      inp.steer = inp.steer || 0; inp.accel = inp.accel || 0; inp.brake = inp.brake || 0;
      k.update(dt, inp, tr);
      if (k.invuln > 0) k.invuln -= dt;
      // rescue: stuck for a while -> put back on the road, facing forward
      if (this.state === 'race' && Math.abs(k.speed) < 1.5 && k.spin <= 0) k.stuckT = (k.stuckT || 0) + dt; else k.stuckT = 0;
      if (k.stuckT > 2.5) {
        const q = tr.at(k.s, Math.max(-tr.half * 0.5, Math.min(tr.half * 0.5, k.lat)));
        k.pos.set(q.x, 2, q.z); k.heading = Math.atan2(q.tx, q.tz); k.vx = k.vz = 0; k.stuckT = 0; this.emit('rescue', k);
      }
      if (inp.item && k.item && k.roulette <= 0 && k.spin <= 0) this.useItem(k);
      if (k.roulette > 0) { k.roulette -= dt; if (k.roulette <= 0) this.emit('gotItem', k); }
      if (k.turbo <= 0 && k.turboShell) { k.m.body.remove(k.turboShell); k.turboShell = null; }
      if (k.lapEvent) { k.lapEvent = false; if (k.human && k.lap >= 1 && k.lap < this.laps) this.emit(k.lap === this.laps - 1 ? 'finalLap' : 'lap', k); }
      // finish
      if (!k.finished && ((tr.closed && k.lap >= this.laps) || (!tr.closed && k.s >= this.finishS))) {
        k.finished = true; k.finishTime = this.t; k.finishOrder = this.karts.filter((o) => o.finished).length;
        if (k.human) this.emit('finish', k);
      }
    }
    this.collisions();
    this.updateItems(dt);
    // ranking
    const order = [...this.karts].sort((a, b) => (a.finished && b.finished ? a.finishOrder - b.finishOrder : a.finished ? -1 : b.finished ? 1 : b.progress - a.progress));
    order.forEach((k, i) => (k.place = i + 1));
    for (const k of this.karts) k.syncModel(this.t);
    this.updateFx(dt);
    // end of race: all humans finished (or 25 s after the first human finished)
    if (this.state === 'race') {
      const doneH = this.humans.filter((h) => h.finished);
      if (doneH.length === this.humans.length) { this.endTimer = (this.endTimer ?? 3.5) - dt; if (this.endTimer <= 0) { this.state = 'done'; } }
      else if (doneH.length) { this.graceT = (this.graceT ?? 25) - dt; if (this.graceT <= 0) this.state = 'done'; }
    }
  }

  collisions() {
    const ks = this.karts;
    for (let a = 0; a < ks.length; a++) for (let b = a + 1; b < ks.length; b++) {
      const A = ks[a], B = ks[b]; const dx = B.pos.x - A.pos.x, dz = B.pos.z - A.pos.z; const d2 = dx * dx + dz * dz;
      const R = 1.75 + ((A.stats.weight > 1.2 ? 0.45 : 0) + (B.stats.weight > 1.2 ? 0.45 : 0));
      if (d2 < R * R && d2 > 1e-6 && Math.abs(A.pos.y - B.pos.y) < 1.2) {
        // heavier rides (elephant, taxi, songthaew) push lighter ones around more
        const d = Math.sqrt(d2), nx = dx / d, nz = dz / d, over = R - d, wa = A.stats.weight, wb = B.stats.weight, sa = wb / (wa + wb), sb = wa / (wa + wb);
        A.pos.x -= nx * over * sa; A.pos.z -= nz * over * sa; B.pos.x += nx * over * sb; B.pos.z += nz * over * sb;
        const rv = (B.vx - A.vx) * nx + (B.vz - A.vz) * nz;
        if (rv < 0) { const j = -rv * 1.2; A.vx -= nx * j * sa; A.vz -= nz * j * sa; B.vx += nx * j * sb; B.vz += nz * j * sb; }
        if ((A.turbo > 0 || A.chilli > 0) && B.turbo <= 0 && B.chilli <= 0) this.hit(B, 0.8); else if ((B.turbo > 0 || B.chilli > 0) && A.turbo <= 0 && A.chilli <= 0) this.hit(A, 0.8);
        if (A.human || B.human) this.emit('bump', A.human ? A : B);
      }
    }
  }

  updateItems(dt) {
    const tr = this.track;
    for (const b of this.boxes) {
      if (b.off > 0) { b.off -= dt; continue; }
      b.ry += dt * 1.6; b.rx = Math.sin(this.t * 1.3 + b.x) * 0.4; b.y = 1.2 + Math.sin(this.t * 2.2 + b.z) * 0.18;
      for (const k of this.karts) {
        if ((k.pos.x - b.x) ** 2 + (k.pos.z - b.z) ** 2 < 2.2 * 2.2) {
          b.off = 2.5;
          for (let i = 0; i < 16; i++) this.sparks.emit(b.x, 1.2, b.z, (Math.random() - 0.5) * 10, Math.random() * 6, (Math.random() - 0.5) * 10, _c.setHSL(Math.random(), 0.9, 0.6), 0.45, 0.6, 6);
          if (!k.item && k.roulette <= 0) { k.item = this.rollItem(k); k.roulette = k.human ? 1.3 : 0.5; this.emit('box', k); }
          break;
        }
      }
    }
    this.syncBoxes();
    for (const p of this.projectiles) {
      p.age += dt; p.s += p.speed * dt;
      // home toward the nearest kart ahead
      let target = null, best = 30;
      for (const k of this.karts) { if (k === p.owner && p.age < 1) continue; const ds = k.s - p.s; const dd = tr.closed ? ((ds % tr.length) + tr.length) % tr.length : ds; if (dd > 0 && dd < best) { best = dd; target = k; } }
      if (target) p.lat += Math.max(-5 * dt, Math.min(5 * dt, target.lat - p.lat));
      const q = tr.at(p.s, p.lat);
      if (p.durian) { // a high lob, spinning
        p.m.position.set(q.x, 0.7 + Math.sin(Math.min(1, p.age / p.life) * Math.PI) * 7, q.z); p.m.rotation.x += dt * 6; p.m.rotation.z += dt * 4;
        if (target && best < 4) p.age = p.life; // lands on the kart it was thrown at
        if (p.age >= p.life) this.stinkCloud(q.x, q.z, p.owner);
      } else {
        p.m.position.set(q.x, 0.6 + Math.abs(Math.sin(p.age * 9)) * 0.5, q.z); p.m.rotation.x += dt * 12;
        for (const k of this.karts) {
          if (k === p.owner && p.age < 0.6) continue;
          if ((k.pos.x - q.x) ** 2 + (k.pos.z - q.z) ** 2 < 1.7 * 1.7) { this.hit(k); p.age = p.life; break; }
        }
      }
      if (!tr.closed && p.s > tr.length) p.age = p.life;
      if (p.age >= p.life) this.itemGroup.remove(p.m);
    }
    this.projectiles = this.projectiles.filter((p) => p.age < p.life);
    for (const h of this.hazards) {
      h.age += dt; h.m.rotation.y += dt;
      if (h.cloud) { // the stink cloud billows, drifts and fades; anyone driving through it gets a nose full
        const a = Math.min(1, h.age * 3) * Math.max(0, Math.min(1, (h.life - h.age) / 1.2)), sc = 0.6 + Math.min(1, h.age * 2) * 0.5 + Math.sin(h.age * 3) * 0.05;
        h.m.scale.set(sc, sc * (0.9 + Math.sin(h.age * 2.3) * 0.08), sc); h.m.material.opacity = 0.55 * a;
        if (Math.random() < 0.5) this.dust.emit(h.x + (Math.random() - 0.5) * 9, 0.5 + Math.random() * 2, h.z + (Math.random() - 0.5) * 9, (Math.random() - 0.5), 0.6 + Math.random(), (Math.random() - 0.5), Math.random() < 0.5 ? '#9fd14a' : '#c9d65b', 1.1, 1.6, -0.2);
        for (const k of this.karts) {
          if ((k === h.owner && h.age < 1.5) || k.turbo > 0 || k.finished) continue;
          if ((k.pos.x - h.x) ** 2 + (k.pos.z - h.z) ** 2 < h.r * h.r && k.stink <= 0.3) { k.stink = 2.6; k.boost = 0; k.chilli = 0; k.drift = 0; this.emit('stink', k); }
        }
        if (h.age > h.life) { h.dead = true; this.itemGroup.remove(h.m); }
        continue;
      }
      for (const k of this.karts) {
        if (k === h.owner && h.age < 0.8) continue;
        if ((k.pos.x - h.x) ** 2 + (k.pos.z - h.z) ** 2 < 1.6 * 1.6) {
          this.hit(k); h.dead = true; this.itemGroup.remove(h.m);
          for (let i = 0; i < 20; i++) this.dust.emit(h.x, 0.8, h.z, (Math.random() - 0.5) * 5, 2 + Math.random() * 3, (Math.random() - 0.5) * 5, '#c9d65b', 0.6, 1.4, 1);
          break;
        }
      }
    }
    this.hazards = this.hazards.filter((h) => !h.dead);
    for (const r of this.rings) { r.t += dt; const s = 1 + r.t * 40; r.m.scale.set(s, 1, s); r.m.material.opacity = Math.max(0, 1 - r.t * 2.5); if (r.t > 0.4) this.scene.remove(r.m); }
    this.rings = this.rings.filter((r) => r.t <= 0.4);
  }

  updateFx(dt) {
    const lv = ['#5ab0ff', '#5ab0ff', '#ff9f1c', '#ff4fd8'];
    for (const k of this.karts) {
      const fx = Math.sin(k.heading), fz = Math.cos(k.heading), rx = -fz, rz = fx;
      if (k.drift && !k.airborne) {
        const l = k.driftLevel(); const c = l ? lv[l] : '#ffffff';
        for (const s of [-1, 1]) if (Math.random() < (l ? 0.9 : 0.35)) this.sparks.emit(k.pos.x - fx * 1.1 + rx * s * 0.9, 0.25, k.pos.z - fz * 1.1 + rz * s * 0.9, (Math.random() - 0.5) * 3 - fx * 2, 1 + Math.random() * 2.5, (Math.random() - 0.5) * 3 - fz * 2, c, l ? 0.32 : 0.18, 0.35, 12);
      }
      if (k.chilli > 0) { // Chilli Super Boost: flames out of the back
        for (let i = 0; i < 4; i++) { const c = Math.random(); this.sparks.emit(k.pos.x - fx * 1.9 + rx * (Math.random() - 0.5) * 1.2, 0.7 + k.pos.y + Math.random() * 0.8, k.pos.z - fz * 1.9 + rz * (Math.random() - 0.5) * 1.2, -fx * 9 + (Math.random() - 0.5) * 2, 1 + Math.random() * 2, -fz * 9 + (Math.random() - 0.5) * 2, c < 0.4 ? '#ff2a1a' : c < 0.8 ? '#ff7b00' : '#ffe14d', 0.9 + Math.random() * 0.5, 0.32, -2); }
      }
      if (k.stink > 0 && Math.random() < 0.4) this.dust.emit(k.pos.x, 2.4 + k.pos.y, k.pos.z, (Math.random() - 0.5), 1, (Math.random() - 0.5), '#9fd14a', 0.7, 1, -0.3);
      if (k.boost > 0 || k.turbo > 0) {
        for (const s of [-0.3, 0.3]) this.sparks.emit(k.pos.x - fx * 1.8 + rx * s, 0.8 + k.pos.y, k.pos.z - fz * 1.8 + rz * s, -fx * 6 + (Math.random() - 0.5), Math.random(), -fz * 6 + (Math.random() - 0.5), Math.random() < 0.5 ? '#ffb703' : '#ff5400', 0.55, 0.22, 0);
      }
      if (k.offroad && Math.abs(k.speed) > 6 && Math.random() < 0.5) this.dust.emit(k.pos.x - fx, 0.3, k.pos.z - fz, (Math.random() - 0.5) * 2, 1 + Math.random(), (Math.random() - 0.5) * 2, '#cdbf9e', 0.9, 0.9, 0.5);
      if (k.wallHit > 0.25) for (let i = 0; i < 3; i++) this.sparks.emit(k.pos.x, 0.6, k.pos.z, (Math.random() - 0.5) * 6, Math.random() * 4, (Math.random() - 0.5) * 6, '#ffe8a3', 0.25, 0.3, 10);
      if (k.finished && k.human && this.t - k.finishTime < 2.5) for (let i = 0; i < 2; i++) this.dust.emit(k.pos.x + (Math.random() - 0.5) * 10, 6 + Math.random() * 3, k.pos.z + (Math.random() - 0.5) * 10, (Math.random() - 0.5) * 2, 0, (Math.random() - 0.5) * 2, new THREE.Color().setHSL(Math.random(), 0.9, 0.6), 0.35, 2.5, 2);
    }
    this.sparks.update(dt); this.dust.update(dt);
  }

  results() { return [...this.karts].sort((a, b) => a.place - b.place); }

  dispose() {
    this.scene.remove(this.itemGroup); for (const k of this.karts) this.scene.remove(k.m.root); this.scene.remove(this.boxMesh, this.coreMesh);
    // free the GPU copies of everything this race made (karts, drivers, items); shared materials are re-uploaded when next used
    const free = (o) => o.traverse((x) => { if (x.geometry) x.geometry.dispose(); if (x.material) for (const m of [].concat(x.material)) { for (const k in m) if (m[k] && m[k].isTexture && m[k].isCanvasTexture) m[k].dispose(); m.dispose(); } });
    for (const k of this.karts) free(k.m.root);
    free(this.itemGroup); free(this.boxMesh); free(this.coreMesh);
    this.sparks.dispose?.(); this.dust.dispose?.();
  }
}

const _m4 = new THREE.Matrix4(), _q = new THREE.Quaternion(), _e = new THREE.Euler(), _v = new THREE.Vector3(), _s = new THREE.Vector3(), _c = new THREE.Color();
function dist2(a, b) { return (a.pos.x - b.pos.x) ** 2 + (a.pos.z - b.pos.z) ** 2; }

function coconutMesh() {
  const g = new THREE.Group();
  const s = new THREE.Mesh(new THREE.SphereGeometry(0.55, 16, 12), new THREE.MeshStandardMaterial({ color: '#6aa84f', roughness: 0.5 }));
  const top = new THREE.Mesh(new THREE.CylinderGeometry(0.28, 0.35, 0.2, 12), new THREE.MeshStandardMaterial({ color: '#f5f0dc' })); top.position.y = 0.48;
  const straw = new THREE.Mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.6), new THREE.MeshStandardMaterial({ color: '#ff6fb5' })); straw.position.set(0.1, 0.75, 0); straw.rotation.z = 0.3;
  g.add(s, top, straw); g.traverse((o) => (o.castShadow = true)); return g;
}
let _stinkGeo = null;
function stinkMesh() {
  if (!_stinkGeo) {
    const parts = [];
    for (let i = 0; i < 9; i++) {
      const a = i / 9 * Math.PI * 2, r = i === 0 ? 0 : 3.6 + (i % 3) * 0.8, g = new THREE.IcosahedronGeometry(i === 0 ? 3.4 : 2.4 + (i % 2) * 0.6, 2);
      g.translate(Math.cos(a) * r, 2.2 + (i % 3) * 0.7, Math.sin(a) * r); parts.push(g);
    }
    _stinkGeo = concat(parts); _stinkGeo.userData.shared = true;
  }
  const m = new THREE.Mesh(_stinkGeo, new THREE.MeshStandardMaterial({ color: '#8fcf3a', emissive: '#3d6b0c', emissiveIntensity: 0.5, roughness: 1, transparent: true, opacity: 0, depthWrite: false }));
  m.renderOrder = 3; return m;
}
function durianMesh() {
  const geo = new THREE.IcosahedronGeometry(0.6, 1); const p = geo.attributes.position;
  for (let i = 0; i < p.count; i++) { const v = new THREE.Vector3().fromBufferAttribute(p, i); const sp = (i % 3 === 0) ? 1.35 : 1; v.multiplyScalar(sp); p.setXYZ(i, v.x, v.y * 1.2, v.z); }
  geo.computeVertexNormals();
  const m = new THREE.Mesh(geo, new THREE.MeshStandardMaterial({ color: '#9bb33c', roughness: 0.7, flatShading: true })); m.castShadow = true; return m;
}

// A see-through photo of the real racer floating above each kart, so everyone can tell who is who.
// Each tag sits on its own layer (1 + kart index), so a player's own camera can leave out their own tag.
const _box = new THREE.Box3(), _tv = new THREE.Vector3();
function addPhotoTag(kart, k) {
  const c = document.createElement('canvas'); c.width = 256; c.height = 300; const g = c.getContext('2d');
  g.drawImage(kart.char.face, 0, 0, 256, 256);
  g.fillStyle = kart.char.color; g.beginPath(); g.moveTo(104, 250); g.lineTo(152, 250); g.lineTo(128, 292); g.closePath(); g.fill();
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const tag = new THREE.Sprite(new THREE.SpriteMaterial({ map: tex, transparent: true, opacity: 0.85, depthWrite: false, fog: false }));
  tag.center.set(0.5, 0); tag.renderOrder = 4; tag.layers.set(1 + k);
  _box.setFromObject(kart.m.root); const top = Math.max(1.6, _box.max.y - kart.m.root.position.y) + 0.35;
  const sc = kart.m.root.scale.x || 1; tag.position.y = top / sc;
  const base = 1.25 / sc;
  // keep it readable from far away: grow a little with distance from whichever camera is drawing
  tag.onBeforeRender = (r, sc2, cam) => { const d = cam.position.distanceTo(tag.getWorldPosition(_tv)); const f = base * Math.min(2.6, Math.max(1, d / 16)); tag.scale.set(f, f * 300 / 256, 1);
    tag.material.opacity = 0.85 * Math.min(1, Math.max(0, (d - 7) / 6)); }; // fade out right next to the camera
  tag.scale.set(base, base * 300 / 256, 1);
  kart.m.root.add(tag); kart.m.tag = tag;
}
