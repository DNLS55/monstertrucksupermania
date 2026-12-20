// The player, the infected, the Night Manager and the creature in the Pavilion.
import * as THREE from '../vendor/three.module.js';
import { makePlayer, makeInfected, makeNightManager, makeHost, pistolModel, shotgunModel, knifeModel, muzzleFlash } from './actors.js';
import { collideCircle, lineClear } from './build.js';
import { ITEMS, CHARACTERS } from './data.js';
import { sfx } from './audio.js';

const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3(), UP = new THREE.Vector3(0, 1, 0);
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };
const fwd = (ry, out = new THREE.Vector3()) => out.set(Math.sin(ry), 0, Math.cos(ry));

// ============================== PLAYER ==============================
export class Player {
  constructor(game, who) {
    this.g = game; this.who = who;
    this.ch = CHARACTERS[who];
    this.model = makePlayer(who);
    this.root = this.model.root;
    this.pos = this.root.position; this.ry = 0;
    this.maxHp = this.ch.hp; this.hp = this.maxHp;
    this.mode = 'move'; this.phase = 0; this.speed = 0; this.aimUp = 0; this.target = null;
    this.cool = 0; this.recoil = 0; this.reloadT = 0; this.hurtT = 0; this.iframes = 0; this.grabT = 0; this.grabber = null; this.turnT = 0;
    this.stepAcc = 0;
    // weapons
    this.guns = { pistol: pistolModel(), compact: pistolModel(), shotgun: shotgunModel(), knife: knifeModel() };
    this.guns.compact.scale.setScalar(0.85);
    const hand = this.model.arms[1].hand;
    for (const g of Object.values(this.guns)) { g.visible = false; g.position.set(0, -0.1, 0.03); g.rotation.x = -Math.PI / 2; hand.add(g); }
    this.flash = muzzleFlash(); game.scene.add(this.flash);
    // flashlight: shoulder-mounted spot that casts the main shadows
    this.torch = new THREE.SpotLight(0xfff1dc, 0, 22, 0.52, 0.55, 1.4);
    this.torch.castShadow = true; this.torch.shadow.mapSize.set(1024, 1024); this.torch.shadow.bias = -0.0006; this.torch.shadow.normalBias = 0.02;
    this.torch.shadow.camera.near = 0.2; this.torch.shadow.camera.far = 22;
    this.torchTarget = new THREE.Object3D(); game.scene.add(this.torch, this.torchTarget); this.torch.target = this.torchTarget;
    this.torchFill = new THREE.PointLight(0xffe8cc, 0, 3.5, 2); game.scene.add(this.torchFill);
    this.camBasis = null;
  }

  get slot() { const s = this.g.state.inv[this.g.state.equip]; return s && ITEMS[s.item].kind === 'weapon' ? s : null; }
  get wname() { return this.slot ? this.slot.item : 'knife'; }
  get wdef() { return ITEMS[this.wname]; }
  get limp() { return this.hp < this.maxHp * 0.25; }

  place(x, z, ry) { this.pos.set(x, 0, z); this.ry = ry; this.root.rotation.y = ry; this.mode = 'move'; this.target = null; this.camBasis = null; }

  showWeapon() { for (const [k, g] of Object.entries(this.guns)) g.visible = k === this.wname && (this.mode === 'aim' || k !== 'knife'); }

  damage(n, from, kind = 'bite') {
    if (this.iframes > 0 || this.hp <= 0 || this.g.cutscene) return;
    n *= this.g.diff.dmgTaken;
    this.hp = Math.max(0, this.hp - n);
    this.g.input.rumble(0.9, 0.6, 300);
    sfx(kind === 'bite' ? 'bite' : 'hit', { female: this.ch.female });
    this.g.fx.blood(tmp.set(this.pos.x, 1.4, this.pos.z), fwd(this.ry + Math.PI, tmp2), 0.8);
    this.g.hurtFlash = 1;
    if (this.hp <= 0) { this.mode = 'dead'; this.deadT = 0; this.g.onPlayerDeath(); return; }
    if (kind === 'swipe' || kind === 'slam') { this.mode = 'hurt'; this.hurtT = 0.9; if (from) { const a = Math.atan2(this.pos.x - from.x, this.pos.z - from.z); this.knock = fwd(a, new THREE.Vector3()).multiplyScalar(kind === 'slam' ? 5 : 3.5); } }
    else { this.mode = 'hurt'; this.hurtT = 0.45; }
    this.iframes = 1.3;
  }

  heal(n) { this.hp = Math.min(this.maxHp, this.hp + n); }

  update(dt, inp) {
    const g = this.g, st = g.state;
    this.cool -= dt; this.recoil = Math.max(0, this.recoil - dt * 6); this.iframes -= dt;
    let moveX = inp.lx, moveY = inp.ly;
    const remote = inp.isRemote;
    if (this.mode === 'dead') { this.deadT += dt; this.model.pose({ mode: 'dead', t: g.t }); this.model.apply(dt, 6); return; }
    if (this.mode === 'grabbed') {
      this.grabT -= dt;
      // mash any button or waggle the stick to shake free sooner
      if (inp.pressed.a || inp.pressed.b || inp.pressed.x || inp.pressed.r2 || Math.abs(inp.lx) > 0.8) this.grabT -= 0.12;
      this.model.pose({ mode: 'grabbed', t: g.t }); this.model.apply(dt, 14);
      if (this.grabT <= 0) { this.mode = 'move'; this.iframes = 1.2; if (this.grabber) this.grabber.release(); this.grabber = null; }
      this.updateTorch(dt); return;
    }
    if (this.mode === 'hurt') {
      this.hurtT -= dt;
      if (this.knock) { this.pos.addScaledVector(this.knock, dt); this.knock.multiplyScalar(Math.max(0, 1 - dt * 5)); collideCircle(g.room.colliders, this.pos, 0.32); }
      this.model.pose({ mode: 'hurt', t: g.t }); this.model.apply(dt, 14);
      if (this.hurtT <= 0) { this.mode = 'move'; this.knock = null; }
      this.updateTorch(dt); return;
    }
    // ---- quick turn ----
    if (this.turnT > 0) { this.turnT -= dt; this.ry = wrap(this.ry + Math.PI * dt / 0.3); this.root.rotation.y = this.ry; this.model.pose({ mode: 'walk', phase: this.phase, speed: 1, t: g.t }); this.model.apply(dt, 16); this.updateTorch(dt); return; }
    if ((inp.pressed.r1 || (inp.ly > 0.7 && inp.pressed.b)) && this.mode === 'move') { this.turnT = 0.3; sfx('step', { surface: g.room.surfaceAt(this.pos.x, this.pos.z), vol: 0.6 }); return; }
    // ---- weapon swap ----
    if (inp.pressed.l1) g.cycleWeapon();
    // ---- aiming ----
    const aimHeld = inp.held.l2 || (remote && inp.held.a && !g.nearInteract);
    if (aimHeld && this.mode !== 'aim' && this.reloadT <= 0) { this.mode = 'aim'; this.target = g.pickTarget(null); this.aimUp = 0; }
    if (!aimHeld && this.mode === 'aim') { this.mode = 'move'; this.target = null; }
    if (this.mode === 'aim') {
      // switch targets with a flick
      if (inp.pressed.left || inp.pressed.right || (Math.abs(inp.rx) > 0.7 && !this.flicked)) { this.target = g.pickTarget(this.target, (inp.pressed.left || inp.rx < 0) ? -1 : 1); this.flicked = true; }
      if (Math.abs(inp.rx) < 0.3) this.flicked = false;
      if (this.target && (!this.target.alive || this.target.pos.distanceTo(this.pos) > 18)) this.target = g.pickTarget(null);
      let want = this.ry;
      if (this.target) want = Math.atan2(this.target.pos.x - this.pos.x, this.target.pos.z - this.pos.z);
      else if (Math.abs(moveX) > 0.2) want = this.ry - moveX * dt * 2.6;
      const turn = 7 * g.diff.aim;
      this.ry = wrap(this.ry + Math.max(-turn * dt, Math.min(turn * dt, wrap(want - this.ry))));
      // stick up/down: aim high (head) or low (legs)
      const upIn = -(Math.abs(inp.ry) > 0.2 ? inp.ry : moveY);
      this.aimUp += ((Math.abs(upIn) > 0.25 ? Math.sign(upIn) : 0) - this.aimUp) * Math.min(1, dt * 6);
      if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) g.finishReload(); }
      else if ((inp.held.r2 || (remote && inp.held.a)) && this.cool <= 0) g.fire();
      else if (inp.pressed.x) g.startReload();
      this.root.rotation.y = this.ry;
      this.model.pose({ mode: 'aim', aim: this.aimUp, weapon: this.wname, recoil: this.recoil, reload: this.reloadT > 0, t: g.t });
      this.model.apply(dt, 18);
      this.showWeapon(); this.updateTorch(dt);
      return;
    }
    if (this.reloadT > 0) { this.reloadT -= dt; if (this.reloadT <= 0) g.finishReload(); }
    else if (inp.pressed.x && this.slot) g.startReload();
    // ---- movement ----
    const run = (inp.held.b || inp.held.r2 && false) && !this.limp;
    let want = null, mag = 0;
    if (st.settings.controls === 'classic' || remote) {
      // tank controls: up/down drive, left/right turn
      if (Math.abs(moveX) > 0.2) this.ry = wrap(this.ry - moveX * dt * 3.0);
      if (Math.abs(moveY) > 0.25) { mag = -moveY; }
    } else {
      mag = Math.min(1, Math.hypot(moveX, moveY));
      if (mag > 0.2) {
        // keep the previous camera's basis while the stick is held through a cut
        if (!this.camBasis || this.g.camChanged && mag < 0.3) this.camBasis = this.g.camYaw;
        const yaw = this.camBasis;
        // screen up = away from camera
        const sx = moveX, sz = moveY;
        const wx = Math.cos(yaw) * sx + Math.sin(yaw) * sz, wz = -Math.sin(yaw) * sx + Math.cos(yaw) * sz;
        want = Math.atan2(wx, wz);
      } else this.camBasis = null;
    }
    if (want !== null) {
      const d = wrap(want - this.ry);
      this.ry = wrap(this.ry + Math.max(-dt * 9, Math.min(dt * 9, d)));
      if (Math.abs(d) > 2.2) mag *= 0.2; // turn on the spot before walking away
    }
    const maxSpeed = (run ? 3.4 : 1.75) * (this.limp ? 0.6 : 1) * (this.ch.female ? 1.05 : 1);
    const target = Math.abs(mag) > 0.2 ? maxSpeed * Math.sign(mag) * (st.settings.controls === 'classic' || remote ? (mag < 0 ? 0.5 : 1) : Math.min(1, Math.abs(mag) * 1.25)) : 0;
    this.speed += (target - this.speed) * Math.min(1, dt * 10);
    if (Math.abs(this.speed) > 0.05) {
      this.pos.addScaledVector(fwd(this.ry, tmp), this.speed * dt);
      collideCircle(g.room.colliders, this.pos, 0.3);
      for (const e of g.enemies) if (e.alive && e.solid) { const d = Math.hypot(this.pos.x - e.pos.x, this.pos.z - e.pos.z); if (d < 0.6 && d > 0.001) { const k = (0.6 - d) / d; this.pos.x += (this.pos.x - e.pos.x) * k * 0.5; this.pos.z += (this.pos.z - e.pos.z) * k * 0.5; } }
    }
    const as = Math.abs(this.speed);
    this.phase += as * dt * (run ? 2.6 : 3.4);
    // footsteps on the right surface
    this.stepAcc += as * dt;
    if (this.stepAcc > (run ? 0.85 : 0.7)) { this.stepAcc = 0; sfx('step', { surface: g.room.surfaceAt(this.pos.x, this.pos.z), vol: run ? 0.8 : 0.5 }); }
    this.root.rotation.y = this.ry;
    const mode = as < 0.1 ? 'idle' : run && as > 2.2 ? 'run' : 'walk';
    this.model.pose({ mode, phase: this.phase, speed: as, t: g.t, limp: this.limp, weapon: this.slot ? this.wname : null, flashlight: true });
    this.model.apply(dt, 12);
    this.showWeapon(); this.updateTorch(dt);
  }

  updateTorch(dt) {
    // torch rides the left shoulder and points where the body faces (or at the target when aiming)
    const ry = this.ry, f = fwd(ry, tmp);
    this.torch.position.set(this.pos.x + f.x * 0.25 - f.z * 0.18, 1.45, this.pos.z + f.z * 0.25 + f.x * 0.18);
    const aimY = this.mode === 'aim' ? 1.0 + this.aimUp * 0.8 : 0.35;
    this.torchTarget.position.set(this.pos.x + f.x * 6, aimY, this.pos.z + f.z * 6);
    const room = this.g.room;
    const want = room && room.def.outdoor ? 30 : this.g.state.settings.torch === false ? 0 : 42;
    this.torch.intensity += (want - this.torch.intensity) * Math.min(1, dt * 4);
    this.torchFill.position.set(this.pos.x + f.x * 0.8, 1.3, this.pos.z + f.z * 0.8); this.torchFill.intensity = this.torch.intensity * 0.02;
  }
}

// ============================== INFECTED ==============================
let nextId = 1;
export class Infected {
  constructor(game, def, dead = false) {
    this.g = game; this.def = def; this.id = def.id || 'x' + nextId++;
    this.runner = def.kind === 'runner';
    this.model = makeInfected(def.seed || nextId * 7, def.type);
    this.root = this.model.root; this.pos = this.root.position;
    this.pos.set(def.x, 0, def.z); this.ry = def.ry || 0; this.root.rotation.y = this.ry;
    const hp = (this.runner ? 55 : 70 + (def.seed % 5) * 6) * game.diff.enemyHp;
    this.hp = hp; this.maxHp = hp;
    this.state = dead ? 'dead' : def.state || 'idle';
    this.alive = !dead; this.solid = !dead;
    this.t = Math.random() * 10; this.phase = Math.random() * 6; this.speed = 0; this.stateT = 0;
    this.moanT = 2 + Math.random() * 6;
    this.walk = this.runner ? 2.6 : 0.55 + ((def.seed || 1) % 7) * 0.06;
    this.dir = new THREE.Vector3();
    this.kneesShot = 0; this.revive = !this.runner && Math.random() < 0.35;
    if (dead) { this.model.pose({ mode: 'dead', t: 0 }); this.model.apply(1, 100); this.model.body.rotation.x = -Math.PI / 2; this.model.body.position.y = 0.16; }
    else if (this.state === 'down') { this.model.pose({ mode: 'down', t: 0 }); this.model.apply(1, 100); }
  }
  get center() { return tmp.set(this.pos.x, this.state === 'down' || this.state === 'crawl' ? 0.3 : 1.25, this.pos.z); }
  canSee(p) {
    const d = this.pos.distanceTo(p.pos);
    if (d > 14) return false;
    return lineClear(this.g.room.colliders, this.pos.x, this.pos.z, p.pos.x, p.pos.z, 1.6);
  }
  hit(dmg, from, opts = {}) {
    if (!this.alive) return;
    const head = opts.head, legs = opts.legs;
    this.hp -= dmg * (head ? 2.6 : legs ? 0.7 : 1);
    sfx('splat', this.g.pan(this.pos));
    const dir = tmp2.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize();
    this.g.fx.blood(tmp.set(this.pos.x, head ? 1.6 : legs ? 0.5 : 1.2, this.pos.z), dir, head ? 1.3 : 0.8);
    if (this.state === 'idle' || this.state === 'eat' || this.state === 'wander') this.state = 'chase';
    if (this.hp <= 0) { this.die(); return; }
    if (legs) { this.kneesShot += dmg; if (this.kneesShot > 30 && !this.runner) { this.state = 'crawl'; this.speed = 0; return; } }
    if (opts.knock || (head && Math.random() < 0.5)) { this.state = 'knock'; this.stateT = 0; this.knockDir = dir.clone(); return; }
    if (this.state !== 'grab' && this.state !== 'knock' && this.state !== 'down' && this.state !== 'crawl' && (dmg > 10 || Math.random() < 0.5)) { this.state = 'stagger'; this.stateT = 0; }
  }
  die() {
    this.alive = false; this.solid = false; this.state = 'dying'; this.stateT = 0;
    this.g.state.killed[this.g.roomId + ':' + this.id] = true; this.g.state.kills++;
    if (this.grabbing) this.release();
    sfx('growl', { ...this.g.pan(this.pos), vol: 0.6 });
    this.g.fx.decal(this.pos.x, this.pos.z, 1.4, (this.def.seed || 3));
  }
  release() { this.grabbing = false; this.state = 'recover'; this.stateT = 0; const p = this.g.player; const a = Math.atan2(this.pos.x - p.pos.x, this.pos.z - p.pos.z); this.pos.x += Math.sin(a) * 0.9; this.pos.z += Math.cos(a) * 0.9; collideCircle(this.g.room.colliders, this.pos, 0.3); }
  update(dt) {
    const g = this.g, p = g.player, m = this.model;
    this.t += dt; this.stateT += dt;
    if (this.state === 'dead') return;
    if (this.state === 'dying') {
      m.pose({ mode: 'dead', t: this.t }); m.apply(dt, 5);
      if (this.stateT > 1.2) this.state = 'dead';
      return;
    }
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, dist = Math.hypot(dx, dz);
    const toP = Math.atan2(dx, dz);
    this.moanT -= dt;
    if (this.moanT < 0 && this.state !== 'down') { this.moanT = 4 + Math.random() * 7; sfx('moan', { ...g.pan(this.pos), pitch: this.runner ? 1.3 : 0.9 + Math.random() * 0.3 }); }
    const alert = () => { if (g.tutorialCalm) return; if (this.state === 'idle' || this.state === 'wander' || this.state === 'eat') { this.state = 'chase'; this.stateT = 0; } };
    let mode = 'shamble', speed = 0;
    switch (this.state) {
      case 'eat': mode = 'eat'; if (!g.tutorialCalm && (dist < 4.5 || (dist < 10 && this.stateT > 1 && g.noise > 0))) { this.state = 'rise'; this.stateT = 0; this.riseFrom = 'eat'; sfx('growl', g.pan(this.pos)); } break;
      case 'down': mode = 'down'; if ((dist < 2.6 && !this.def.wake) || (this.def.wake && g.state.flags[this.def.wake] && dist < 9) || (dist < 6 && g.noise > 0.5 && !this.def.wake)) { this.state = 'rise'; this.stateT = 0; this.riseFrom = 'down'; sfx('growl', g.pan(this.pos)); } break;
      case 'rise': {
        if (this.riseFrom === 'down') { m.pose({ mode: 'rise', riseT: Math.min(1, this.stateT / 1.6), t: this.t }); m.apply(dt, 8); if (this.stateT > 1.6) { this.state = 'chase'; this.solid = true; } return; }
        mode = 'stand'; if (this.stateT > 0.8) this.state = 'chase'; break;
      }
      case 'idle': mode = 'stand'; if (dist < 9 && this.canSee(p) || g.noise > 0.8 && dist < 16 || dist < 3) alert(); break;
      case 'wander':
        speed = this.walk * 0.6;
        if (this.stateT > 4) { this.stateT = 0; this.ry += (Math.random() - 0.5) * 2; }
        if (dist < 9 && this.canSee(p) || g.noise > 0.8 && dist < 16) alert();
        break;
      case 'chase': {
        speed = this.walk;
        const nav = g.nav; nav.dir(this.pos.x, this.pos.z, this.dir);
        const want = (dist < 2.5 || this.dir.lengthSq() < 0.01) ? toP : Math.atan2(this.dir.x, this.dir.z);
        this.ry = wrap(this.ry + Math.max(-dt * 3, Math.min(dt * 3, wrap(want - this.ry))));
        if (dist < (this.runner ? 1.4 : 1.1) && Math.abs(wrap(toP - this.ry)) < 0.7 && p.mode !== 'dead' && p.mode !== 'grabbed' && p.iframes <= 0) { this.state = 'attack'; this.stateT = 0; }
        break;
      }
      case 'crawl': {
        speed = 0.35; mode = 'crawl';
        const want = toP; this.ry = wrap(this.ry + Math.max(-dt * 2, Math.min(dt * 2, wrap(want - this.ry))));
        if (dist < 0.9 && p.iframes <= 0 && p.mode !== 'grabbed' && this.stateT > 1) { this.stateT = 0; p.damage(10, this.pos, 'bite'); }
        break;
      }
      case 'attack': {
        mode = 'attack';
        this.ry = wrap(this.ry + Math.max(-dt * 4, Math.min(dt * 4, wrap(toP - this.ry))));
        if (this.stateT > (this.runner ? 0.35 : 0.55)) {
          if (dist < 1.45 && p.mode !== 'dead' && p.iframes <= 0 && p.mode !== 'grabbed') {
            this.state = 'grab'; this.grabbing = true; this.stateT = 0;
            p.mode = 'grabbed'; p.grabT = 1.6; p.grabber = this; p.ry = toP + Math.PI; p.root.rotation.y = p.ry;
            this.biteDone = false;
          } else { this.state = 'recover'; this.stateT = 0; }
        }
        break;
      }
      case 'grab': {
        mode = 'attack';
        // pull close and bite once
        const wantD = 0.6, k = (dist - wantD);
        this.pos.x += dx / (dist || 1) * k * Math.min(1, dt * 8); this.pos.z += dz / (dist || 1) * k * Math.min(1, dt * 8);
        this.ry = toP;
        if (!this.biteDone && this.stateT > 0.6) { this.biteDone = true; p.iframes = 0; const keep = p.mode; p.damage(this.runner ? 14 : 20, this.pos, 'bite'); if (p.mode !== 'dead') { p.mode = keep; p.iframes = 2; } }
        if (!this.grabbing) { this.state = 'recover'; this.stateT = 0; }
        break;
      }
      case 'recover': mode = 'stand'; if (this.stateT > 1.0) this.state = 'chase'; break;
      case 'stagger': mode = 'stagger'; speed = -0.6; if (this.stateT > 0.55) this.state = 'chase'; break;
      case 'knock': {
        if (this.stateT < 0.4) { this.pos.addScaledVector(this.knockDir, dt * 3); collideCircle(g.room.colliders, this.pos, 0.3); }
        m.pose({ mode: 'down', t: this.t }); m.apply(dt, 9); this.solid = false;
        if (this.stateT > 2.4) { this.state = 'rise'; this.riseFrom = 'down'; this.stateT = 0; }
        return;
      }
    }
    if (speed !== 0) {
      this.speed += (speed - this.speed) * Math.min(1, dt * 4);
      this.pos.addScaledVector(fwd(this.ry, tmp), this.speed * dt);
      collideCircle(g.room.colliders, this.pos, 0.3);
      // keep the infected from stacking into one another
      for (const o of g.enemies) if (o !== this && o.alive && o.solid) { const ox = this.pos.x - o.pos.x, oz = this.pos.z - o.pos.z, d = Math.hypot(ox, oz); if (d < 0.6 && d > 0.001) { this.pos.x += ox / d * (0.6 - d) * 0.5; this.pos.z += oz / d * (0.6 - d) * 0.5; } }
      this.phase += Math.abs(this.speed) * dt * (this.runner ? 3.2 : 4.5);
    } else this.speed = 0;
    this.root.rotation.y = this.ry;
    if (this.runner && mode === 'shamble' && this.speed > 1.5) mode = 'run';
    m.pose({ mode, phase: this.phase, speed: Math.abs(this.speed), t: this.t, attackT: Math.min(1, this.stateT * 2) });
    m.apply(dt, mode === 'attack' ? 14 : 8);
    if (this.state === 'wander' && this.stateT < 0.05) collideCircle(g.room.colliders, this.pos, 0.3);
  }
}

// ============================== THE NIGHT MANAGER ==============================
export class Manager {
  constructor(game) {
    this.g = game; this.model = makeNightManager(); this.root = this.model.root; this.pos = this.root.position;
    this.ry = 0; this.alive = true; this.solid = true; this.isManager = true;
    this.state = 'walk'; this.stateT = 0; this.phase = 0; this.t = 0; this.dir = new THREE.Vector3();
    this.stepAcc = 0; this.bellT = 4;
  }
  get center() { return tmp.set(this.pos.x, 1.7, this.pos.z); }
  get maxStagger() { return 120 * this.g.diff.enemyHp; }
  hit(dmg, from, opts = {}) {
    const nm = this.g.state.nm;
    if (this.state === 'kneel' || this.state === 'sink') { sfx('hit', this.g.pan(this.pos)); return; }
    nm.stagger += dmg * (opts.head ? 1.6 : 1);
    this.g.fx.blood(tmp.set(this.pos.x, 1.8, this.pos.z), tmp2.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize(), 0.5);
    sfx('hit', this.g.pan(this.pos));
    if (nm.stagger >= this.maxStagger) {
      nm.stagger = 0; nm.downs = (nm.downs || 0) + 1;
      if (this.g.roomId === 'pool' && this.g.state.flags.finale && nm.downs >= nm.downsNeeded) { this.state = 'sink'; this.stateT = 0; this.g.onManagerDefeated(); return; }
      this.state = 'kneel'; this.stateT = 0; sfx('growl', { ...this.g.pan(this.pos), pitch: 0.5 });
    } else if (dmg >= 20 || (opts.knock && Math.random() < 0.6)) { this.state = 'stagger'; this.stateT = 0; }
  }
  update(dt) {
    const g = this.g, p = g.player, m = this.model;
    this.t += dt; this.stateT += dt;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, dist = Math.hypot(dx, dz), toP = Math.atan2(dx, dz);
    let mode = 'shamble', speed = 0;
    this.bellT -= dt;
    if (this.bellT < 0) { this.bellT = 6 + Math.random() * 6; sfx('bell', { ...g.pan(this.pos), vol: 0.5 }); }
    switch (this.state) {
      case 'enter': mode = 'stand'; if (this.stateT > 1.2) this.state = 'walk'; break;
      case 'walk': {
        speed = 1.45 + (g.state.flags.finale ? 0.25 : 0);
        g.nav.dir(this.pos.x, this.pos.z, this.dir);
        const want = dist < 3 || this.dir.lengthSq() < 0.01 ? toP : Math.atan2(this.dir.x, this.dir.z);
        this.ry = wrap(this.ry + Math.max(-dt * 2.4, Math.min(dt * 2.4, wrap(want - this.ry))));
        if (dist < 2.0 && p.mode !== 'dead' && p.iframes <= 0) { this.state = 'swipe'; this.stateT = 0; }
        break;
      }
      case 'swipe': {
        mode = 'swipe';
        this.ry = wrap(this.ry + Math.max(-dt * 2, Math.min(dt * 2, wrap(toP - this.ry))));
        if (this.stateT > 0.75 && !this.hitDone) { this.hitDone = true; if (dist < 2.4 && Math.abs(wrap(toP - this.ry)) < 1.0) p.damage(30, this.pos, 'swipe'); sfx('knife', { ...g.pan(this.pos), vol: 1 }); }
        if (this.stateT > 1.4) { this.state = 'walk'; this.hitDone = false; }
        break;
      }
      case 'stagger': mode = 'stagger'; speed = -0.4; if (this.stateT > 0.8) this.state = 'walk'; break;
      case 'kneel': mode = 'kneel'; if (this.stateT > 14 / g.diff.enemyHp) { this.state = 'walk'; sfx('growl', { ...g.pan(this.pos), pitch: 0.5 }); } break;
      case 'sink': {
        // staggering back into the pool
        const pr = g.room.poolRect, cx = (pr.x0 + pr.x1) / 2, cz = (pr.z0 + pr.z1) / 2;
        const tx = Math.max(pr.x0 + 0.8, Math.min(pr.x1 - 0.8, this.pos.x)), tz = cz;
        this.pos.x += (tx - this.pos.x) * Math.min(1, dt * 1.2); this.pos.z += (tz - this.pos.z) * Math.min(1, dt * 1.2);
        mode = 'stagger';
        if (this.stateT > 1.4) this.pos.y -= dt * 1.6;
        if (this.stateT > 3.2) { this.alive = false; this.root.visible = false; }
        break;
      }
    }
    if (speed) {
      this.pos.addScaledVector(fwd(this.ry, tmp), speed * dt);
      if (this.state !== 'sink') collideCircle(g.room.colliders, this.pos, 0.38);
      this.phase += Math.abs(speed) * dt * 2.6;
      this.stepAcc += Math.abs(speed) * dt;
      if (this.stepAcc > 0.95) { this.stepAcc = 0; sfx('heavystep', g.pan(this.pos)); g.input.rumble(0.2 * Math.max(0, 1 - dist / 10), 0, 80); }
    }
    this.root.rotation.y = this.ry;
    m.pose({ mode, phase: this.phase, speed: Math.abs(speed), t: this.t, attackT: Math.min(1, this.stateT / 0.75) });
    m.apply(dt, mode === 'swipe' ? 10 : 7);
  }
}

// ============================== THE HOST (boss) ==============================
export class Host {
  constructor(game, x, z) {
    this.g = game; const h = makeHost(); Object.assign(this, h);
    this.pos = this.root.position; this.pos.set(x, 0, z); this.ry = -Math.PI / 2;
    this.maxHp = 1100 * game.diff.enemyHp; this.hp = this.maxHp; this.alive = true; this.solid = true; this.isBoss = true;
    this.state = 'idle'; this.stateT = 0; this.t = 0; this.phase = 0; this.dir = new THREE.Vector3(); this.summoned = false;
  }
  get center() { return tmp.set(this.pos.x, 2.0, this.pos.z); }
  hit(dmg, from, opts = {}) {
    if (!this.alive || this.state === 'intro') return;
    const crit = opts.head || this.state === 'downed';
    this.hp -= dmg * (crit ? 1.8 : 1);
    for (const pod of this.pods) pod.scale.setScalar(1.25);
    this.g.fx.blood(tmp.set(this.pos.x, 2.0, this.pos.z), tmp2.set(this.pos.x - from.x, 0, this.pos.z - from.z).normalize(), 1);
    sfx('splat', this.g.pan(this.pos));
    if (this.hp <= 0) { this.alive = false; this.state = 'die'; this.stateT = 0; sfx('roar', { vol: 1.2 }); this.g.onBossDead(); }
  }
  crush() { // chandelier dropped on it
    this.hp -= this.maxHp * 0.3; this.state = 'downed'; this.stateT = 0; sfx('roar', { vol: 1 });
    if (this.hp <= 0) { this.alive = false; this.state = 'die'; this.stateT = 0; this.g.onBossDead(); }
  }
  update(dt) {
    const g = this.g, p = g.player;
    this.t += dt; this.stateT += dt;
    const dx = p.pos.x - this.pos.x, dz = p.pos.z - this.pos.z, dist = Math.hypot(dx, dz), toP = Math.atan2(dx, dz);
    for (const pod of this.pods) { const s = pod.scale.x + (1 + Math.sin(this.t * 4 + pod.position.x) * 0.12 - pod.scale.x) * Math.min(1, dt * 6); pod.scale.setScalar(s); }
    this.body.children.forEach((c) => { if (c.userData.ph !== undefined) c.rotation.x = -0.8 + Math.sin(this.t * 2 + c.userData.ph) * 0.3; });
    let speed = 0;
    switch (this.state) {
      case 'intro': this.body.position.y = Math.sin(this.t * 2) * 0.05; if (this.stateT > 4) { this.state = 'walk'; this.stateT = 0; } break;
      case 'idle': break;
      case 'walk': {
        speed = this.hp < this.maxHp * 0.5 ? 1.5 : 1.15;
        const want = toP; this.ry = wrap(this.ry + Math.max(-dt * 1.6, Math.min(dt * 1.6, wrap(want - this.ry))));
        if (dist < 3.0) { this.state = 'swipe'; this.stateT = 0; this.hitDone = false; }
        else if (this.stateT > 6 && dist > 5 && dist < 13) { this.state = 'charge'; this.stateT = 0; this.hitDone = false; sfx('roar', { vol: 0.9 }); }
        if (!this.summoned && this.hp < this.maxHp * 0.55) { this.summoned = true; this.state = 'roar'; this.stateT = 0; sfx('roar', { vol: 1.2 }); }
        break;
      }
      case 'roar': this.shR.rotation.z = -0.8; if (this.stateT > 2) { g.summonInfected(2); this.state = 'walk'; this.stateT = 0; } break;
      case 'swipe': {
        this.ry = wrap(this.ry + Math.max(-dt * 1.2, Math.min(dt * 1.2, wrap(toP - this.ry))));
        const k = Math.min(1, this.stateT / 0.9);
        this.shR.rotation.x = -1.8 * k; this.shR.rotation.z = -0.6 + k * 1.2;
        if (this.stateT > 0.9 && !this.hitDone) { this.hitDone = true; if (dist < 3.6 && Math.abs(wrap(toP - this.ry)) < 1.1) p.damage(32, this.pos, 'slam'); sfx('thud', { vol: 1 }); g.input.rumble(1, 1, 250); g.shake = 0.4; }
        if (this.stateT > 1.6) { this.state = 'walk'; this.stateT = 0; this.shR.rotation.set(0, 0, 0); }
        break;
      }
      case 'charge': {
        if (this.stateT < 0.8) { this.ry = wrap(this.ry + Math.max(-dt * 2, Math.min(dt * 2, wrap(toP - this.ry)))); break; }
        speed = 7;
        if (!this.hitDone && dist < 2.2) { this.hitDone = true; p.damage(38, this.pos, 'slam'); g.shake = 0.5; }
        if (this.stateT > 2.0) { this.state = 'walk'; this.stateT = 0; }
        break;
      }
      case 'downed': this.body.rotation.x = Math.min(0.6, this.stateT * 2); this.body.position.y = -Math.min(0.6, this.stateT); if (this.stateT > 5) { this.state = 'walk'; this.stateT = 0; this.body.rotation.x = 0; this.body.position.y = 0; } break;
      case 'die': this.body.rotation.x = Math.min(1.4, this.stateT * 0.8); this.body.position.y = -Math.min(1.6, this.stateT * 0.6); for (const pod of this.pods) { pod.material.emissiveIntensity = Math.max(0, 2.2 - this.stateT); if (pod.userData.light) pod.userData.light.intensity = Math.max(0, 2 - this.stateT); } break;
    }
    if (speed) {
      this.pos.addScaledVector(fwd(this.ry, tmp), speed * dt);
      collideCircle(g.room.colliders, this.pos, 0.9);
      this.phase += speed * dt * 2;
      this.legs[0].rotation.x = Math.sin(this.phase) * 0.4; this.legs[1].rotation.x = -Math.sin(this.phase) * 0.4;
      this.body.position.y = Math.abs(Math.sin(this.phase)) * 0.08;
      if (Math.sin(this.phase) * Math.sin(this.phase - speed * dt * 2) < 0) { sfx('heavystep', { ...g.pan(this.pos), vol: 1.3 }); g.input.rumble(0.4, 0.1, 90); }
    }
    this.head.rotation.y = Math.sin(this.t * 0.8) * 0.4; this.head.rotation.z = Math.sin(this.t * 1.3) * 0.2;
    this.root.rotation.y = this.ry;
  }
}
