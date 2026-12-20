// The game: rooms and door transitions, fixed cinematic cameras, combat, items, story events, saving.
import * as THREE from '../vendor/three.module.js';
import { buildRoom, ROOMS } from './rooms.js';
import { NavGrid, lineClear, worldBox } from './build.js';
import { Player, Infected, Manager, Host } from './entities.js';
import { ITEMS, FILES, CHARACTERS, DIFFICULTY } from './data.js';
import { FX } from './fx.js';
import { Post } from './post.js';
import * as A from './audio.js';
import * as UI from './ui.js';
import { m, glowMat } from './mats.js';
import { setAniso } from './tex.js';

const SAVE_KEY = 'night-residents-save-v1', SET_KEY = 'night-residents-settings-v1';
const tmp = new THREE.Vector3(), tmp2 = new THREE.Vector3();
const wrap = (a) => { while (a > Math.PI) a -= Math.PI * 2; while (a < -Math.PI) a += Math.PI * 2; return a; };

export const DEFAULT_SETTINGS = { tutorial: true, controls: 'modern', brightness: 1.0, quality: null, music: 0.7, sfx: 1.0, subtitles: true, vibration: true };

export class Game {
  constructor(canvas, input, isTV) {
    this.canvas = canvas; this.input = input; this.isTV = isTV;
    this.renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance', stencil: false });
    this.renderer.shadowMap.enabled = true; this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.outputColorSpace = THREE.LinearSRGBColorSpace; // the post pass does the sRGB conversion
    this.renderer.toneMapping = THREE.NoToneMapping;
    setAniso(Math.min(8, this.renderer.capabilities.getMaxAnisotropy()));
    this.scene = new THREE.Scene();
    this.camera = new THREE.PerspectiveCamera(50, 16 / 9, 0.1, 120);
    this.post = new Post(this.renderer);
    this.fx = new FX(this.scene);
    this.hemi = new THREE.HemisphereLight(0x606880, 0x201810, 0.4); this.scene.add(this.hemi);
    this.envMap();
    // a soft key light that follows the player from the camera side, so the survivor always reads against the dark
    this.charLight = new THREE.PointLight(0xdfe4ff, 0, 3.4, 2); this.scene.add(this.charLight);
    this.settings = { ...DEFAULT_SETTINGS, ...(JSON.parse(localStorage.getItem(SET_KEY) || '{}')) };
    if (!this.settings.quality) this.settings.quality = isTV ? 'medium' : 'high';
    this.applySettings();
    this.t = 0; this.mode = 'boot'; this.rooms = {}; this.enemies = []; this.noise = 0; this.shake = 0; this.hurtFlash = 0; this.flash = 0;
    this.camYaw = 0; this.camChanged = false; this.curCam = null;
    this.lightningT = 8;
    this.frameTimes = []; this.dynScale = 1;
    addEventListener('resize', () => this.resize()); this.resize();
  }

  // a soft studio-like environment for reflections on marble, brass and glass
  envMap() {
    const pm = new THREE.PMREMGenerator(this.renderer);
    const s = new THREE.Scene();
    const box = new THREE.Mesh(new THREE.BoxGeometry(10, 10, 10), new THREE.MeshBasicMaterial({ color: 0x0c0a08, side: THREE.BackSide })); s.add(box);
    const lamp = (x, y, z, c, w, h) => { const p = new THREE.Mesh(new THREE.PlaneGeometry(w, h), new THREE.MeshBasicMaterial({ color: c, side: THREE.DoubleSide })); p.position.set(x, y, z); p.lookAt(0, 0, 0); s.add(p); };
    lamp(0, 4.8, 0, 0x8a7050, 3, 3); lamp(4.8, 1, 0, 0x3a4458, 2, 4); lamp(-4.8, 1.5, 2, 0x6a5030, 1.5, 1.5); lamp(0, 1, -4.8, 0x202840, 6, 2);
    this.scene.environment = pm.fromScene(s, 0.04).texture;
    this.scene.environmentIntensity = 0.5;
    pm.dispose();
  }

  applySettings() {
    const q = this.settings.quality;
    this.quality = { high: { scale: 1, shadows: true, bloom: true, size: 2048 }, medium: { scale: 0.8, shadows: true, bloom: true, size: 1024 }, low: { scale: 0.62, shadows: false, bloom: false, size: 512 } }[q];
    this.renderer.shadowMap.enabled = this.quality.shadows;
    this.post.bloomOn = this.quality.bloom;
    this.dynScale = 1;
    A.setVolumes(this.settings.sfx, this.settings.music);
    localStorage.setItem(SET_KEY, JSON.stringify(this.settings));
    this.resize();
  }

  resize() {
    const w = innerWidth, h = innerHeight;
    this.renderer.setPixelRatio(1);
    this.renderer.setSize(w, h, false);
    this.camera.aspect = w / h; this.camera.updateProjectionMatrix();
    // never render above 1080p: the TV upscales, and the GPU thanks us
    const cap = Math.min(1, 1920 / (w * devicePixelRatio), 1080 / (h * devicePixelRatio));
    this.post.setSize(w * devicePixelRatio, h * devicePixelRatio, Math.max(0.35, this.quality.scale * this.dynScale * Math.min(1, cap * 1.0)));
    this.fx.pmat.uniforms.uScale.value = h * devicePixelRatio * 0.6;
  }

  // ------------------------------------------------------------------ new game / load
  newGame(who, diff) {
    const ch = CHARACTERS[who], D = DIFFICULTY[diff];
    this.state = {
      who, diff, time: 0, saves: 0, kills: 0, shots: 0, hits: 0, heals: 0, deaths: 0,
      inv: [{ item: ch.weapon, loaded: ITEMS[ch.weapon].mag, qty: 1 }, { item: 'ammo', qty: Math.round(15 * D.ammoMul) }, null, null, null, null, null, null],
      box: [{ item: 'lagundi', qty: 1 }], equip: 0, files: [], flags: {}, picked: {}, killed: {}, visited: {}, opened: {}, placed: {}, hasMap: false,
      nm: { active: false, room: null, stagger: 0, downs: 0 }, hp: ch.hp, room: 'drive', spawn: 'start', settings: this.settings,
    };
    this.diff = D;
    this.dropPlayer();
    this.player = new Player(this, who); this.scene.add(this.player.root);
    this.player.hp = ch.hp;
    this.checkpoint = null;
  }

  saveGame() {
    const s = this.state; s.hp = this.player.hp; s.room = this.roomId; s.spawnPos = { x: this.player.pos.x, z: this.player.pos.z, ry: this.player.ry };
    s.saves++;
    localStorage.setItem(SAVE_KEY, JSON.stringify(s));
  }
  clearRooms() {
    for (const [k, R] of Object.entries(this.rooms)) { if (k === '__title') continue; R.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); }); delete this.rooms[k]; }
    this.roomOrder = [];
  }
  dropPlayer() {
    const p = this.player; if (!p) return;
    this.scene.remove(p.root, p.torch, p.torchTarget, p.torchFill);
    p.torch.shadow.map?.dispose();
    this.player = null; this.charLight.intensity = 0;
  }
  hasSave() { return !!localStorage.getItem(SAVE_KEY); }
  loadGame(json) {
    const s = JSON.parse(json || localStorage.getItem(SAVE_KEY));
    this.dropPlayer();
    s.settings = this.settings;
    this.state = s; this.diff = DIFFICULTY[s.diff];
    this.player = new Player(this, s.who); this.scene.add(this.player.root); this.player.hp = s.hp;
    return s;
  }
  // a snapshot taken at every door, for "Retry"
  snapshot() { this.state.hp = this.player.hp; this.checkpoint = JSON.stringify({ ...this.state, settings: undefined, room: this.roomId, spawn: this.lastSpawn, spawnPos: null }); }

  // ------------------------------------------------------------------ rooms
  async enterRoom(id, spawn, pos) {
    if (this.room) this.scene.remove(this.room.group);
    for (const e of this.enemies) this.scene.remove(e.root);
    this.enemies = []; this.manager = null; this.boss = null;
    if (!this.rooms[id]) this.rooms[id] = buildRoom(id);
    const R = this.rooms[id];
    // keep only the last few rooms in memory: the TV's graphics memory is small
    this.roomOrder = (this.roomOrder || []).filter((r) => r !== id && this.rooms[r]); this.roomOrder.push(id);
    while (this.roomOrder.length > 3) {
      const old = this.roomOrder.shift(), OR = this.rooms[old];
      OR.group.traverse((o) => { if (o.geometry) o.geometry.dispose(); });
      delete this.rooms[old];
    }
    // items that appear during play (the gate key) live in the saved state, not in the room
    for (const it of this.state.extraItems?.[id] || []) if (!R.items.some((x) => x.id === it.id)) R.items.push(it);
    this.room = R; this.roomId = id; this.state.room = id; this.lastSpawn = spawn;
    this.scene.add(R.group);
    const def = ROOMS[id];
    this.hemi.color.setHex(def.amb[0]); this.hemi.groundColor.setHex(def.amb[1]); this.hemi.intensity = def.amb[2]; this.hemi.userData.base = def.amb[2];
    this.scene.fog = new THREE.FogExp2(def.fog[0], def.fog[1]); this.scene.background = new THREE.Color(def.fog[0]);
    this.post.comp.uniforms.uExposure.value = def.exposure * this.settings.brightness;
    for (const L of R.lights) if (L.castShadow) { L.castShadow = this.quality.shadows; L.shadow.mapSize.set(this.quality.size / 2, this.quality.size / 2); if (L.shadow.map) { L.shadow.map.dispose(); L.shadow.map = null; } }
    this.player.torch.castShadow = this.quality.shadows; this.player.torch.shadow.mapSize.set(this.quality.size, this.quality.size);
    if (this.player.torch.shadow.map) { this.player.torch.shadow.map.dispose(); this.player.torch.shadow.map = null; }
    // player position
    const sp = pos || R.spawns[spawn] || R.spawns.start || Object.values(R.spawns)[0];
    this.player.place(sp.x, sp.z, sp.ry ?? 0);
    // enemies
    for (const d of R.enemies) {
      if (d.after && !this.state.flags[d.after]) continue;
      const dead = this.state.killed[id + ':' + d.id];
      const e = new Infected(this, d, dead);
      this.enemies.push(e); this.scene.add(e.root);
    }
    for (const e of this.state.extraDead?.[id] || []) { const c = new Infected(this, e, true); this.enemies.push(c); this.scene.add(c.root); }
    // the Night Manager
    const nm = this.state.nm;
    if (nm.active && nm.room === id && !def.safe) this.spawnManager(nm.arriveDoor ? R.spawns['door:' + nm.arriveDoor] : null, nm.arriveDoor ? 4 : 0);
    // items
    this.placeItems();
    // plaque slots
    if (R.slots) for (const s of R.slots) s.disc.visible = !!this.state.placed[s.k];
    this.nav = new NavGrid(R); this.nav.build(this.player.pos.x, this.player.pos.z);
    this.fx.setRoom(R, def.outdoor);
    this.state.visited[id] = true;
    this.curCam = null; this.updateCamera(0, true);
    // ambience
    A.setRain(def.rain || 'off');
    A.setDrone(def.drone);
    if (def.safe) A.playMusic('safe'); else A.stopMusic();
    this.snapshot();
    await this.roomEvents(id, true);
  }

  placeItems() {
    const R = this.room;
    if (R.itemGroup) R.dynamic.remove(R.itemGroup);
    R.itemGroup = new THREE.Group(); R.dynamic.add(R.itemGroup);
    for (const it of R.items) {
      if (this.state.picked[it.id]) continue;
      if (it.id === 'star' && !this.state.flags.caseOpen) continue;
      const g = itemMesh(it.item); g.position.set(it.x, it.y ?? 0, it.z); g.userData.it = it; R.itemGroup.add(g);
      const sp = new THREE.Sprite(glowMat('255,240,200', 0.7)); sp.scale.setScalar(0.35); sp.position.set(0, 0.15, 0); g.add(sp); g.userData.sp = sp;
    }
  }
  itemsLeft(id) { const R = this.rooms[id]; if (!R) return false; return R.items.some((it) => !this.state.picked[it.id] && !(it.id === 'star' && !this.state.flags.caseOpen)); }

  spawnManager(at, delay = 0) {
    const m_ = new Manager(this);
    const R = this.room;
    let p = at;
    if (!p) { // place far from the player
      let best = null, bd = -1;
      for (const s of Object.values(R.spawns)) { const d = Math.hypot(s.x - this.player.pos.x, s.z - this.player.pos.z); if (d > bd) { bd = d; best = s; } }
      p = best;
    }
    m_.pos.set(p.x, 0, p.z); m_.ry = p.ry || 0;
    m_.state = delay ? 'enter' : 'walk'; m_.stateT = -delay;
    this.manager = m_; this.enemies.push(m_); this.scene.add(m_.root);
    return m_;
  }

  // ------------------------------------------------------------------ cameras
  updateCamera(dt, force = false) {
    const R = this.room, p = this.player.pos;
    let pick = null;
    // hysteresis: stay with the current camera until well inside another zone
    const inZone = (c, m_) => !c.zone || (p.x > c.zone.x0 + m_ && p.x < c.zone.x1 - m_ && p.z > c.zone.z0 + m_ && p.z < c.zone.z1 - m_);
    if (this.curCam && inZone(this.curCam, -0.4) && !force) pick = this.curCam;
    else pick = R.cams.find((c) => c.zone && inZone(c, 0.15)) || R.cams.find((c) => !c.zone) || R.cams.find((c) => inZone(c, 0)) || R.cams[0];
    if (this.cineCam) pick = this.cineCam;
    this.camChanged = pick !== this.curCam;
    if (this.camChanged) { this.curCam = pick; this.camLook = null; }
    const c = this.curCam, cam = this.camera;
    cam.fov = c.fov; cam.updateProjectionMatrix();
    cam.position.copy(c.pos);
    // look target drifts gently toward the player for a living, handheld frame
    const want = tmp.copy(c.look).lerp(tmp2.set(p.x, 1.2, p.z), c.follow ?? 0.25);
    if (!this.camLook || this.camChanged) this.camLook = want.clone(); else this.camLook.lerp(want, Math.min(1, dt * 2.5));
    const sway = 0.015;
    cam.position.x += Math.sin(this.t * 0.37) * sway; cam.position.y += Math.sin(this.t * 0.53) * sway;
    if (this.shake > 0) { cam.position.x += (Math.random() - 0.5) * this.shake * 0.3; cam.position.y += (Math.random() - 0.5) * this.shake * 0.3; }
    cam.lookAt(this.camLook);
    this.camYaw = Math.atan2(cam.position.x - this.camLook.x, cam.position.z - this.camLook.z);
  }

  pan(pos) {
    // stereo pan and distance attenuation relative to the camera
    const cam = this.camera; tmp.copy(pos).project(cam);
    const d = Math.hypot(pos.x - this.player.pos.x, pos.z - this.player.pos.z);
    return { pan: Math.max(-1, Math.min(1, tmp.x)), vol: Math.max(0.12, Math.min(1, 6 / (d + 2))) };
  }

  // ------------------------------------------------------------------ combat
  pickTarget(current, dir = 0) {
    const p = this.player, f = tmp.set(Math.sin(p.ry), 0, Math.cos(p.ry));
    const cands = [];
    for (const e of this.enemies) {
      if (!e.alive || e.state === 'dying') continue;
      const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > 16) continue;
      if (!lineClear(this.room.colliders, p.pos.x, p.pos.z, e.pos.x, e.pos.z, 1.3)) continue;
      const ang = wrap(Math.atan2(dx, dz) - p.ry);
      cands.push({ e, d, ang });
    }
    if (!cands.length) return null;
    if (dir && current) {
      const cur = cands.find((c) => c.e === current);
      const base = cur ? cur.ang : 0;
      const side = cands.filter((c) => c.e !== current && Math.sign(c.ang - base) === -dir).sort((a, b) => Math.abs(a.ang - base) - Math.abs(b.ang - base));
      return side[0]?.e || current;
    }
    // nearest threat in front first, else nearest overall
    cands.sort((a, b) => (Math.abs(a.ang) > 1.2) - (Math.abs(b.ang) > 1.2) || (a.d + Math.abs(a.ang) * 2) - (b.d + Math.abs(b.ang) * 2));
    return cands[0].e;
  }

  fire() {
    const p = this.player, s = p.slot, w = p.wdef, name = p.wname;
    if (name === 'knife') { p.cool = w.rate; p.recoil = 1; A.sfx('knife'); this.melee(); return; }
    if (s.loaded <= 0) { p.cool = 0.4; A.sfx('empty'); if (this.countAmmo(w.ammo) > 0) this.startReload(); else UI.toast('Out of ammunition. L1 switches weapon.', 2); return; }
    s.loaded--; p.cool = w.rate; p.recoil = 1; this.state.shots++;
    this.noise = 1;
    A.sfx(name === 'shotgun' ? 'shotgun' : 'pistol', { vol: name === 'compact' ? 0.85 : 1 });
    this.input.rumble(name === 'shotgun' ? 1 : 0.45, name === 'shotgun' ? 0.8 : 0.3, name === 'shotgun' ? 220 : 90);
    // muzzle
    const gun = p.guns[name]; gun.updateWorldMatrix(true, false);
    const mz = tmp.copy(gun.userData.muzzle).applyMatrix4(gun.matrixWorld);
    this.fx.muzzleFlash(mz); p.flash.position.copy(mz); p.flash.visible = true; p.flash.scale.setScalar(name === 'shotgun' ? 1.6 : 1); this.flashT = 0.05;
    const side = tmp2.set(Math.cos(p.ry), 0, -Math.sin(p.ry));
    if (name !== 'shotgun') this.fx.shell(mz, side);
    const from = p.pos.clone(); from.y = 1.4;
    const aimUp = p.aimUp;
    if (name === 'shotgun') {
      let hitAny = false;
      const tgtList = this.enemies.filter((e) => e.alive && e.state !== 'dying');
      for (const e of tgtList) {
        const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
        const ang = Math.abs(wrap(Math.atan2(dx, dz) - p.ry));
        if (d > 11 || ang > 0.28 + 0.5 / Math.max(1, d)) continue;
        if (!lineClear(this.room.colliders, p.pos.x, p.pos.z, e.pos.x, e.pos.z, 1.3)) continue;
        let pellets = 0;
        for (let i = 0; i < w.pellets; i++) if (Math.random() < Math.min(0.95, 2.6 / (d + 0.5))) pellets++;
        if (!pellets) continue;
        hitAny = true; this.state.hits++;
        e.hit(w.dmg * pellets * Math.max(0.35, 1.2 - d * 0.08), p.pos, { knock: d < 4.5 && pellets > 3, head: aimUp > 0.5 && d < 5 });
      }
      if (!hitAny) this.missFx(p);
      this.noise = 1.5;
      return;
    }
    const t = p.target;
    if (t && t.alive) {
      const d = t.pos.distanceTo(p.pos);
      const head = aimUp > 0.5, legs = aimUp < -0.5;
      const chance = (head ? 0.62 : 0.96) - d * 0.012 + (this.diff.aim - 1) * 0.15;
      if (Math.random() < chance && lineClear(this.room.colliders, p.pos.x, p.pos.z, t.pos.x, t.pos.z, 1.3)) {
        this.state.hits++;
        const crit = head && Math.random() < 0.5;
        t.hit(w.dmg * (crit ? 1.6 : 1), p.pos, { head, legs, knock: crit && Math.random() < 0.4 });
        if (t.isBoss && this.room.chandeliers && aimUp > 0.5) this.shootChandelier(t);
        return;
      }
    }
    // no target, or a miss: maybe it hits a chandelier chain in the Pavilion, otherwise a wall
    if (this.room.chandeliers && aimUp > 0.5 && this.shootChandelier()) return;
    this.missFx(p);
  }

  melee() {
    const p = this.player; this.state.shots++;
    for (const e of this.enemies) {
      if (!e.alive) continue;
      const dx = e.pos.x - p.pos.x, dz = e.pos.z - p.pos.z, d = Math.hypot(dx, dz);
      if (d < 1.5 && Math.abs(wrap(Math.atan2(dx, dz) - p.ry)) < 0.9) { e.hit(ITEMS.knife.dmg * (e.state === 'down' || e.state === 'crawl' || e.state === 'knock' ? 2.5 : 1), p.pos, { legs: p.aimUp < -0.5 }); this.state.hits++; return; }
    }
  }

  missFx(p) {
    // walk the ray until it meets a tall collider and throw sparks there
    const f = tmp.set(Math.sin(p.ry), 0, Math.cos(p.ry));
    let x = p.pos.x, z = p.pos.z;
    for (let i = 0; i < 60; i++) {
      x += f.x * 0.3; z += f.z * 0.3;
      if (!lineClear(this.room.colliders, p.pos.x, p.pos.z, x, z, 1.0)) { this.fx.sparks(tmp2.set(x - f.x * 0.3, 1.2 + p.aimUp * 0.8, z - f.z * 0.3)); A.sfx('hit', { vol: 0.4 }); return; }
    }
  }

  shootChandelier(boss = null) {
    // The Pavilion chandeliers can be shot down from their chains. A chandelier dropped on the creature hurts it badly.
    const p = this.player;
    for (const c of this.room.chandeliers) {
      if (c.down) continue;
      const dx = c.x - p.pos.x, dz = c.z - p.pos.z, ang = Math.abs(wrap(Math.atan2(dx, dz) - p.ry));
      if (ang < 0.35 && Math.hypot(dx, dz) < 16) {
        c.hits = (c.hits || 0) + 1; this.fx.sparks(tmp.set(c.x, 7.6, c.z), 8); A.sfx('glass', { vol: 0.4 });
        if (c.hits >= 3) this.dropChandelier(c);
        return true;
      }
    }
    return false;
  }
  dropChandelier(c) {
    c.down = true; c.fallT = 0; if (c.light) c.light.intensity = 0; c.sprite.visible = false;
    this.room.fallers = this.room.fallers || []; this.room.fallers.push(c);
  }

  countAmmo(kind) { return this.state.inv.reduce((n, s) => n + (s && s.item === kind ? s.qty : 0), 0); }
  takeAmmo(kind, n) {
    let got = 0;
    for (let i = 0; i < 8 && got < n; i++) { const s = this.state.inv[i]; if (s && s.item === kind) { const k = Math.min(s.qty, n - got); s.qty -= k; got += k; if (!s.qty) this.state.inv[i] = null; } }
    return got;
  }
  startReload() {
    const p = this.player, s = p.slot; if (!s) return;
    const w = ITEMS[s.item]; if (!w.mag || s.loaded >= w.mag || this.countAmmo(w.ammo) <= 0 || p.reloadT > 0) return;
    p.reloadT = s.item === 'shotgun' ? 1.6 : 1.1; A.sfx('reload');
  }
  finishReload() {
    const s = this.player.slot; if (!s) return; const w = ITEMS[s.item];
    s.loaded += this.takeAmmo(w.ammo, w.mag - s.loaded);
  }
  cycleWeapon() {
    const inv = this.state.inv, idx = [];
    for (let i = 0; i < 8; i++) if (inv[i] && ITEMS[inv[i].item].kind === 'weapon') idx.push(i);
    const list = [...idx, null];
    const cur = list.indexOf(this.state.equip);
    this.state.equip = list[(cur + 1) % list.length];
    UI.toast(this.state.equip == null ? 'Combat Knife' : ITEMS[inv[this.state.equip].item].name, 1.2);
    A.sfx('reload', { vol: 0.4 });
  }

  // give an item; returns false if there is no room
  give(item, qty = 1, extra = {}) {
    const def = ITEMS[item], inv = this.state.inv;
    if (def.stack) {
      for (const s of inv) if (s && s.item === item && s.qty < def.stack) { const k = Math.min(qty, def.stack - s.qty); s.qty += k; qty -= k; if (!qty) return true; }
    }
    const free = inv.findIndex((s) => !s);
    if (free < 0) return false;
    inv[free] = def.kind === 'weapon' ? { item, loaded: extra.loaded ?? def.mag, qty: 1 } : { item, qty };
    if (def.kind === 'weapon' && (this.state.equip == null || ITEMS[inv[this.state.equip]?.item]?.kind !== 'weapon')) this.state.equip = free;
    return true;
  }
  hasItem(item) { return this.state.inv.some((s) => s && s.item === item); }
  removeItem(item) { const i = this.state.inv.findIndex((s) => s && s.item === item); if (i >= 0) { this.state.inv[i] = null; if (this.state.equip === i) this.state.equip = null; } }

  summonInfected(n) {
    const R = this.room;
    for (let i = 0; i < n; i++) {
      const d = { id: 'sum' + Math.random().toString(36).slice(2, 6), kind: 'infected', x: 3 + i * 20, z: i ? 18 : 2, ry: 0, state: 'chase', seed: 200 + i * 7, type: 'attendee' };
      const e = new Infected(this, d); e.state = 'rise'; e.riseFrom = 'down'; e.model.pose({ mode: 'down', t: 0 }); e.model.apply(1, 100);
      this.enemies.push(e); this.scene.add(e.root);
    }
  }

  // ------------------------------------------------------------------ story events
  async roomEvents(id, entering) {
    const f = this.state.flags;
    if (id === 'drive' && !f.intro) { f.intro = true; await this.intro(); }
    if (id === 'lobby' && !f.lobbyIn) {
      f.lobbyIn = true;
      A.sfx('doorShut', { vol: 1.4, delay: 0.6 }); A.sfx('sting', { vol: 0.7 });
      this.say([`<b>${this.playerName}:</b> …The storm shutters just came down behind me.`, '<b>Dispatch (radio):</b> All units, Manila Hotel is under quarantine. Air support is grounded by the typhoon.', '<b>Dispatch:</b> The Coast Guard will try the hotel seawall at first light. Get there.']);
    }
    if (id === 'pavilion' && !f.bossIntro) { f.bossIntro = true; await this.bossIntro(); }
    if (id === 'pavilion' && f.bossIntro && !f.bossDead) this.spawnBoss();
    if (id === 'pool' && f.bossDead && !f.finale) { f.finale = true; await this.finale(); }
    if (id === 'suite' && !f.suiteIn) { f.suiteIn = true; this.say([`<b>${this.playerName}:</b> The MacArthur Suite. Someone has been working up here all night.`]); }
  }
  get playerName() { return CHARACTERS[this.state.who].short; }
  say(lines) { if (this.settings.subtitles) UI.subtitle(lines); }

  async intro() {
    this.cutscene = true; UI.showScreen('', 'clear letterbox');
    const lines = this.state.who === 'mira'
      ? ['Manila. Typhoon signal no. 3.', 'A tip said the Halcyon Biologics summit would serve "something special" at its gala tonight.', 'The patrol car out front has its lights on. Nobody is inside it.']
      : ['Manila. Typhoon signal no. 3.', 'First night shift. One call: "disturbance at a gala, Manila Hotel."', 'Your partner went in twenty minutes ago and stopped answering the radio.'];
    this.cineCam = { pos: new THREE.Vector3(2, 2.2, 24), look: new THREE.Vector3(17, 3, 4), fov: 45, follow: 0 };
    UI.fade(0, 2);
    for (const l of lines) { UI.showScreen(`<div class="cine">${l}</div>`, 'clear letterbox'); await this.wait(3.6, true); }
    this.cineCam = null; UI.hideScreen(); this.cutscene = false;
    if (this.settings.tutorial !== false) this.startTutorial();
    else UI.toast(`${this.input.glyph('start')} opens the menu at any time – with How to play, the map and your items.`, 6);
  }

  async managerIntro() {
    this.cutscene = true;
    this.state.nm.active = true; this.state.nm.room = 'lobby';
    const lift = this.room.doors.find((d) => d.id === 'lift');
    if (!lift) { this.cutscene = false; return; }
    A.sfx('elevator'); await this.wait(1.2);
    const nm = this.spawnManager({ x: lift.x, z: lift.z + 0.4, ry: 0 }, 0); nm.state = 'enter'; nm.stateT = -2.5;
    this.cineCam = { pos: new THREE.Vector3(23.5, 1.2, 5.2), look: new THREE.Vector3(21, 1.9, 0.8), fov: 42, follow: 0 };
    if (lift.leaf) { for (const c of lift.leaf.children) if (c.name === 'L') c.position.x = -0.85; else if (c.name === 'R') c.position.x = 0.85; }
    A.sfx('sting', { vol: 1 }); A.sfx('bell', { vol: 1 });
    UI.showScreen('<div class="cine">The private lift opens. A tall figure in a white barong steps out, ringing a brass service bell.</div>', 'clear letterbox');
    await this.wait(3.4, true);
    UI.showScreen(`<div class="cine"><b style="color:#d9b86a">Night Manager:</b> "Guests… must be… attended to."</div>`, 'clear letterbox');
    await this.wait(2.6, true);
    if (lift.leaf) { for (const c of lift.leaf.children) if (c.name === 'L') c.position.x = -0.3; else if (c.name === 'R') c.position.x = 0.3; }
    this.cineCam = null; UI.hideScreen(); this.cutscene = false;
    nm.state = 'walk';
    UI.toast('He cannot be killed. Stagger him, or run.', 4);
  }

  async bossIntro() {
    this.cutscene = true;
    this.cineCam = { pos: new THREE.Vector3(10, 2.5, 14), look: new THREE.Vector3(24, 2.4, 10), fov: 44, follow: 0 };
    const b = this.spawnBoss(); b.state = 'intro'; b.stateT = 0;
    A.setDrone('boss');
    UI.showScreen('<div class="cine">On the stage, under the summit banner, something in a torn lab coat is still growing.</div>', 'clear letterbox');
    await this.wait(2.8, true); A.sfx('roar', { vol: 1.3 }); this.shake = 0.5;
    UI.showScreen('<div class="cine"><b style="color:#d9b86a">Dr Aranas:</b> "It was… only meant to be… a demonstration…"</div>', 'clear letterbox');
    await this.wait(3, true);
    this.cineCam = null; UI.hideScreen(); this.cutscene = false;
    UI.toast('Aim high to hit the chandelier chains – drop one on it.', 5);
  }
  spawnBoss() { if (this.boss) return this.boss; const b = new Host(this, 24, 10); b.state = 'walk'; this.boss = b; this.enemies.push(b); this.scene.add(b.root); return b; }
  onBossDead() {
    this.state.flags.bossDead = true; this.state.flags.gateKeyDrop = true;
    setTimeout(() => {
      // the creature drops the seawall gate key
      const R = this.room; const b = this.boss;
      const it = { id: 'gateKey', item: 'gateKey', x: Math.max(2, Math.min(24, b.pos.x - 1.5)), y: 0.05, z: Math.max(2, Math.min(18, b.pos.z)) };
      R.items.push(it); (this.state.extraItems = this.state.extraItems || {}).pavilion = [it];
      this.placeItems();
      this.say([`<b>${this.playerName}:</b> It is over… Something fell out of what was left of his coat.`]);
      A.setDrone('dread');
    }, 3000);
  }
  async finale() {
    // the Night Manager drops from the terrace wall for one last stand
    this.state.nm.active = true; this.state.nm.room = 'pool'; this.state.nm.downsNeeded = 2; this.state.nm.downs = 0;
    this.cutscene = true;
    const nm = this.spawnManager({ x: 22, z: 4, ry: -2.2 }, 0); nm.state = 'enter'; nm.stateT = -1.5;
    this.cineCam = { pos: new THREE.Vector3(16, 1.4, 9), look: new THREE.Vector3(21, 1.8, 3), fov: 46, follow: 0 };
    A.sfx('thud', { vol: 1.3 }); A.sfx('sting', { vol: 1 }); this.shake = 0.5;
    UI.showScreen('<div class="cine">The bell rings once more, out in the rain.</div>', 'clear letterbox');
    await this.wait(2.8, true);
    this.cineCam = null; UI.hideScreen(); this.cutscene = false; nm.state = 'walk';
    UI.toast('Bring him down twice – near the pool.', 4);
  }
  onManagerDefeated() {
    const nm = this.state.nm; nm.active = false; this.state.flags.nmDone = true;
    A.sfx('sting', { vol: 0.8 }); A.setChase(0);
    setTimeout(() => {
      this.fx.sparks(new THREE.Vector3(13, 0.3, 13), 40); A.sfx('crash', { vol: 0.6 });
      this.say([`<b>${this.playerName}:</b> He went under. He is not coming back up.`, 'A searchlight sweeps across the water beyond the seawall.']);
      this.state.flags.boat = true; const b = this.room.boat; b.g.visible = true; b.sl.intensity = 60; b.sl.target.position.set(15, 0, 21); A.sfx('engine');
    }, 2500);
  }

  async ending() {
    this.cutscene = true; this.mode = 'ending';
    A.playMusic('ending');
    const R = this.room; if (R.gate) R.gate.rotation.y = -1.2;
    // first light over Manila Bay
    this.hemi.color.setHex(0x8a7c96); this.hemi.groundColor.setHex(0x2a2228); this.hemi.userData.base = 1.3; this.hemi.intensity = 1.3;
    this.scene.fog.color.setHex(0x2a2834); this.scene.background.setHex(0x2a2834); this.scene.fog.density = 0.012;
    this.cineCam = { pos: new THREE.Vector3(15, 2.2, 17), look: new THREE.Vector3(17, 1.2, 30), fov: 48, follow: 0 };
    const lines = ['A Coast Guard patrol boat noses against the seawall as the sky over Manila Bay turns grey.', this.state.who === 'mira' ? 'Mira\'s camera is still recording. The world will see what Halcyon served tonight.' : 'Raf keeps his eyes on the hotel until it is a white shape in the rain.', 'Behind them, somewhere in the Grand Lobby, a service bell rings once.'];
    for (const l of lines) { UI.showScreen(`<div class="cine">${l}</div>`, 'clear letterbox'); await this.wait(4.2, true); }
    await UI.fade(1, 1.5);
    this.cineCam = null;
    const s = this.state, mins = s.time / 60;
    let rank = mins < 60 && s.saves <= 3 ? 'S' : mins < 90 ? 'A' : mins < 150 ? 'B' : 'C';
    if (s.diff === 'assisted' && (rank === 'S' || rank === 'A')) rank = 'B';
    localStorage.setItem('night-residents-cleared', '1');
    UI.showScreen(UI.resultsHTML(this, rank));
    UI.fade(0, 1);
    this.mode = 'results';
  }

  wait(secs, skippable = false) {
    return new Promise((res) => { const end = this.t + secs; this.waiters = this.waiters || []; this.waiters.push({ end, res, skippable }); });
  }

  // ------------------------------------------------------------------ tutorial
  // Step by step on the driveway: each card waits until the player has done it. The infected stay calm meanwhile.
  startTutorial() {
    const g = (b) => this.input.glyph(b), rem = () => this.input.isRemote;
    this.tutorial = {
      i: 0, t: 0, doneT: 0, did: {}, start: this.player.pos.clone(), shots: this.state.shots,
      steps: [
        { text: () => rem() ? `Use the ${g('up')}${g('down')}${g('left')}${g('right')} buttons to walk. A controller is much better for this game.` : `Push the <b>left stick</b> to walk. The camera angle changes as you move from one part of a room to the next.`, ok: (T) => T.walked > 2.5 },
        { text: () => rem() ? 'Walk a little further – the remote cannot run.' : `Hold ${g('b')} while walking to <b>run</b>.`, ok: (T) => rem() ? T.walked > 5 : T.ran > 0.8 },
        { text: () => rem() ? `Press ${g('a')} with nothing in front of you to <b>raise your weapon</b>.` : `Hold ${g('l2')} to <b>aim</b>. You turn to the nearest threat by yourself.`, ok: (T) => T.aimed > 0.5 },
        { text: () => rem() ? `While aiming, press ${g('a')} again to <b>fire</b>.` : `Keep aiming and press ${g('r2')} to <b>fire</b>. Tilt the right stick up for a head shot, down for the legs.`, ok: () => this.state.shots > this.tutorial.shots },
        { text: () => `Press ${g('x')} to <b>reload</b>. Ammunition is scarce: not every infected is worth a bullet.`, ok: (T) => T.did.reload || this.player.slot?.loaded === ITEMS[this.player.slot?.item]?.mag && T.t > 4 },
        { text: () => `Press ${g('r1')} for a <b>quick turn</b> – the best way to get away.`, ok: (T) => T.did.turn || rem() && T.t > 3 },
        { text: () => `Press ${g('y')} for your <b>items</b>, files and the map. Close it again with ${g('b')}.`, ok: (T) => T.did.items, skipRemote: true },
        { text: () => `Walk up to things and press ${g('a')} to <b>open doors, examine and pick up</b>. Save at the <b>radios</b> in safe rooms.`, ok: (T) => T.t > 6 },
        { text: () => `${g('start')} opens the <b>menu</b> at any time: How to play, the map, settings, and Quit to title. Now – get inside the hotel.`, ok: (T) => T.t > 7 },
      ],
    };
    this.tutorialCalm = true;
  }
  updateTutorial(dt, inp) {
    const T = this.tutorial; if (!T) return;
    const p = this.player, step = T.steps[T.i];
    if (step.skipRemote && inp.isRemote) { T.i++; T.t = 0; return; }
    T.t += dt;
    T.walked = (T.walked || 0) + (p.mode === 'move' && Math.hypot(inp.lx, inp.ly) > 0.3 ? dt * 1.5 : 0);
    T.ran = (T.ran || 0) + (inp.held.b && Math.hypot(inp.lx, inp.ly) > 0.3 ? dt : 0);
    T.aimed = (T.aimed || 0) + (p.mode === 'aim' ? dt : 0);
    if (inp.pressed.x || p.reloadT > 0) T.did.reload = true;
    if (inp.pressed.r1) T.did.turn = true;
    if (T.doneT > 0) {
      T.doneT -= dt;
      if (T.doneT <= 0) { T.i++; T.t = 0; T.walked = T.ran = T.aimed = 0; if (T.i >= T.steps.length) return this.endTutorial(true); }
    } else if (step.ok(T)) { T.doneT = 1.1; A.sfx('select', { vol: 0.6 }); }
    if (inp.held.l1 && inp.held.r1 || inp.pressed.select && false) this.endTutorial(false);
    if (!this.tutorial) return;
    const s = T.steps[T.i];
    UI.tutorialCard(T.i + 1, T.steps.length, s.text(), inp.isRemote ? 'The tutorial can be turned off in Settings.' : `Hold ${inp.glyph('l1')} + ${inp.glyph('r1')} to skip the tutorial`, T.doneT > 0);
  }
  endTutorial(done) {
    this.tutorial = null; this.tutorialCalm = false; UI.tutorialCard();
    if (done) this.message('Tutorial complete. Good luck.', 3);
  }

  // ------------------------------------------------------------------ interaction
  findInteract() {
    const p = this.player, f = tmp.set(Math.sin(p.ry), 0, Math.cos(p.ry));
    let best = null, bd = 9;
    const consider = (x, z, r, obj) => {
      const dx = x - p.pos.x, dz = z - p.pos.z, d = Math.hypot(dx, dz);
      if (d > r) return;
      const facing = d < 0.3 ? 1 : (dx * f.x + dz * f.z) / d;
      if (facing < 0.2) return;
      const score = d - facing;
      if (score < bd) { bd = score; best = obj; }
    };
    for (const d of this.room.doors) consider(d.x, d.z, 1.4, { type: 'door', d, label: d.label });
    for (const i of this.room.interacts) consider(i.x, i.z, i.r, { type: 'use', i, label: i.label });
    if (this.room.itemGroup) for (const g of this.room.itemGroup.children) { const it = g.userData.it; consider(it.x, it.z, 1.3, { type: 'item', it, g, label: it.item.startsWith('file:') ? 'Read' : 'Pick up' }); }
    // Pavilion winches are reached by walking under a chandelier's wall rope – represented by shooting instead
    return best;
  }

  async interact(o) {
    if (o.type === 'door') return this.useDoor(o.d);
    if (o.type === 'item') return this.pickup(o.it);
    if (o.type === 'use') return this.useThing(o.i);
  }

  async useDoor(d) {
    const key = this.roomId + ':' + d.id, s = this.state;
    if (!s.opened[key]) {
      if (d.lock === 'shutter') { A.sfx('locked'); return this.message('The storm shutters are down over the entrance. There is no way back out.'); }
      if (d.lock === 'otherside') { A.sfx('locked'); return this.message('Locked from the other side.'); }
      if (d.lock === 'heritage') {
        if (!s.flags.heritage) { A.sfx('locked'); return this.message('The brass lift will not answer. The Centennial Plaque beside it has empty settings.'); }
      } else if (d.unlockHere) {
        if (!(await this.confirm('Unlock the staff door to the lobby?'))) return;
        A.sfx('key'); s.opened[key] = true; s.opened[d.to + ':' + d.toDoor] = true; this.message('The staff door is unlocked. A shortcut back to the Grand Lobby.'); return;
      } else if (d.lock) {
        if (!this.hasItem(d.lock)) { A.sfx('locked'); return this.message(LOCK_MSG[d.lock] || 'It is locked.'); }
        if (!(await this.confirm(`Use the <span class="item-name">${ITEMS[d.lock].name}</span>?`))) return;
        this.removeItem(d.lock); A.sfx('key'); s.opened[key] = true; s.opened[d.to + ':' + d.toDoor] = true;
        this.message(`You used the ${ITEMS[d.lock].name}.`); await this.wait(0.3);
      }
    }
    if (this.manager && this.manager.alive && this.state.nm.active && !ROOMS[d.to].safe) {
      // he will follow through the same door after a while
      const dist = this.manager.pos.distanceTo(this.player.pos);
      this.state.nm.follow = { room: d.to, door: d.toDoor, t: 5 + dist / 1.45 };
    } else if (this.manager && this.state.nm.active) this.state.nm.follow = null;
    await this.doorTransition(d);
  }

  async doorTransition(d) {
    this.mode = 'door'; UI.prompt(null); A.sfx(d.kind === 'elevator' ? 'elevator' : 'doorCreak');
    await UI.fade(1, 0.35);
    const fromRoom = this.roomId;
    // the Night Manager's whereabouts when the player leaves
    const nm = this.state.nm;
    if (nm.active && this.manager) { nm.room = fromRoom; nm.arriveDoor = null; }
    UI.showScreen(this.doorScene(d), 'clear');
    const t0 = performance.now();
    this.enterRoomPending = this.enterRoom(d.to, 'door:' + d.toDoor);
    await this.enterRoomPending;
    // the door view stays up for a moment for the classic suspense, longer for the lift
    const min = d.kind === 'elevator' ? 2600 : 1300;
    const el = performance.now() - t0; if (el < min) await new Promise((r) => setTimeout(r, min - el));
    this.renderer.compile(this.scene, this.camera);
    A.sfx('doorShut', { vol: 0.6 });
    UI.hideScreen(); this.mode = 'play'; await UI.fade(0, 0.45);
    UI.showScreen(UI.roomNameHTML(d.to), 'clear'); this.roomNameT = 2.4;
    if (!ROOMS[fromRoom].safe && ROOMS[d.to].safe) this.message('A quiet room. The radio here saves your game; the luggage trolley stores items.', 3.5);
  }
  doorScene(d) {
    // a dark doorway that slowly opens onto dim light (drawn in CSS for speed)
    return `<div style="position:absolute;inset:0;background:#000;display:flex;align-items:center;justify-content:center;perspective:80vh">
      <div style="position:relative;width:36vh;height:64vh;background:radial-gradient(ellipse at 50% 40%, rgba(255,210,150,0.35), rgba(0,0,0,1) 70%)">
        <div style="position:absolute;inset:0;transform-origin:left center;animation:dooropen ${d.kind === 'elevator' ? 2.4 : 1.25}s ease-in forwards;background:linear-gradient(90deg,#2a1308,#4a2410 40%,#2a1308);box-shadow:inset 0 0 6vh #000;border:0.6vh solid #1a0b04">
          <div style="position:absolute;right:3vh;top:50%;width:2vh;height:2vh;border-radius:50%;background:#c9a24e;box-shadow:0 0 1vh #000"></div>
          <div style="position:absolute;left:12%;right:12%;top:8%;height:36%;border:0.5vh solid rgba(0,0,0,0.45)"></div><div style="position:absolute;left:12%;right:12%;bottom:8%;height:40%;border:0.5vh solid rgba(0,0,0,0.45)"></div>
        </div></div></div>
      <style>@keyframes dooropen{0%{transform:rotateY(0)}15%{transform:rotateY(-4deg)}100%{transform:rotateY(-95deg)}}</style>`;
  }

  async pickup(it) {
    const s = this.state;
    if (it.item.startsWith('file:')) {
      const f = it.item.slice(5); s.picked[it.id] = true; if (!s.files.includes(f)) s.files.push(f);
      A.sfx('pickup'); this.placeItems(); await this.readFile(f); return;
    }
    const def = ITEMS[it.item], qty = Math.max(1, Math.round((it.qty || 1) * (def.kind === 'ammo' ? this.diff.ammoMul : 1)));
    const label = `${def.name}${def.kind === 'ammo' || qty > 1 ? ` ×${qty}` : ''}`;
    if (!(await this.confirm(`Take the <span class="item-name">${label}</span>?`))) return;
    const ok = it.item === 'shotgun' ? this.give('shotgun', 1, { loaded: it.qty || 4 }) : this.give(it.item, qty);
    if (!ok) { A.sfx('locked'); return this.message('You cannot carry any more. Leave something on a luggage trolley.'); }
    s.picked[it.id] = true; A.sfx('pickup'); this.placeItems();
    s.flags[it.id] = true;
    if (it.id === 'sun') { this.say([`<b>${this.playerName}:</b> The Sun Medallion. The plaque in the lobby had a space for this.`]); }
    if (it.id === 'pavKey') this.managerSuiteAmbush();
    if (it.id === 'shotgun') UI.toast(`Shotgun – ${this.input.glyph('l1')} switches weapons.`, 3);
  }
  managerSuiteAmbush() {
    // after taking the Pavilion key, the lift dings: he has come up for you
    this.state.nm.active = true;
    setTimeout(() => { if (this.roomId !== 'suite') return; A.sfx('elevator'); const lift = this.room.doors.find((d) => d.id === 'lift'); this.state.nm.room = 'suite'; this.spawnManager({ x: lift.x, z: lift.z, ry: Math.PI }, 2.5); A.sfx('sting', { vol: 0.9 }); }, 1500);
  }

  async useThing(i) {
    const s = this.state, f = s.flags;
    switch (i.use) {
      case 'save': if (await this.confirm('Use the police radio to report in? <span style="color:#9a9385">(Save the game)</span>')) { this.saveGame(); A.sfx('radio'); this.message('Report logged. (Game saved.)'); } return;
      case 'box': return this.openBox();
      case 'carRadio':
        if (!f.carRadio) { f.carRadio = true; if (!s.files.includes('radioNote')) s.files.push('radioNote'); A.sfx('radio'); await this.readFile('radioNote'); }
        else this.message('Only static now.');
        return;
      case 'desk':
        if (!f.deskDone) { f.deskDone = true; s.hasMap = true; s.files.push('deskNotice'); A.sfx('pickup'); this.message('You found a hotel floor plan. (Map available from the Items screen.)'); await this.wait(1.2); await this.readFile('deskNotice'); }
        else this.message('Room keys hang in their pigeonholes. Every guest is still checked in.');
        return;
      case 'till':
        if (!f.tillDone) { if (!(await this.confirm('Open the till?'))) return; if (!this.give('champKey')) return this.message('You cannot carry any more.'); f.tillDone = true; A.sfx('key'); this.message('Under the coin tray: the <span class="item-name">Champagne Room Key</span>.'); }
        else this.message('Pesos and receipts. Nothing useful.');
        return;
      case 'plaque': return this.usePlaque();
      case 'case':
        if (f.caseOpen) return this.message('The cornerstone case stands open.');
        return this.keypad();
      case 'seagate':
        if (!f.boat) return this.message(f.finale ? 'Not with him behind you.' : 'Beyond the gate, only black water and rain.');
        if (!(await this.confirm('Go through the seawall gate to the boat?'))) return;
        return this.ending();
    }
  }

  async usePlaque() {
    const s = this.state, have = ['sun', 'star', 'sea'].filter((k) => this.hasItem(k));
    if (!have.length) { const n = Object.keys(s.placed).length; return this.message(n ? `The Centennial Plaque: ${n} of 3 medallions in place.` : 'The Centennial Plaque. Three round settings are empty: a sun, a star and the sea.'); }
    if (!(await this.confirm(`Place the ${have.map((k) => ITEMS[k].name).join(', ')}?`))) return;
    const first = !Object.keys(s.placed).length;
    for (const k of have) { s.placed[k] = true; this.removeItem(k); }
    for (const sl of this.room.slots) sl.disc.visible = !!s.placed[sl.k];
    A.sfx('key');
    if (Object.keys(s.placed).length === 3) { s.flags.heritage = true; A.sfx('elevator'); this.message('With a deep chime, the private lift comes to life.'); }
    else this.message(`${Object.keys(s.placed).length} of 3 medallions in place.`);
    if (first && !s.nm.active) { this.cutscene = true; await this.wait(1.6); await this.managerIntro(); }
  }

  async keypad() {
    const digits = [0, 0, 0, 0]; let sel = 0;
    this.mode = 'keypad';
    return new Promise((res) => {
      const render = () => UI.showScreen(UI.keypadHTML(digits, sel, this.input));
      render();
      this.modal = (inp) => {
        const n = inp.nav;
        if (n.left) { sel = (sel + 3) % 4; A.sfx('menu'); render(); }
        if (n.right) { sel = (sel + 1) % 4; A.sfx('menu'); render(); }
        if (n.up) { digits[sel] = (digits[sel] + 1) % 10; A.sfx('menu'); render(); }
        if (n.down) { digits[sel] = (digits[sel] + 9) % 10; A.sfx('menu'); render(); }
        if (n.back) { this.modal = null; UI.hideScreen(); this.mode = 'play'; res(); }
        if (n.ok) {
          if (digits.join('') === '1912') {
            A.sfx('key'); this.state.flags.caseOpen = true; this.modal = null; UI.hideScreen(); this.mode = 'play';
            this.placeItems(); this.message('The lock clicks open. Inside lies the <span class="item-name">Star Medallion</span>.'); res();
          } else { A.sfx('locked'); this.input.rumble(0.3, 0.2, 100); }
        }
      };
    });
  }

  // ------------------------------------------------------------------ modal helpers
  message(html, secs) { UI.toast(html, secs || 3.2); }
  confirm(html) {
    this.mode = 'modal';
    return new Promise((res) => {
      let sel = 0; const opts = ['Yes', 'No'];
      const render = () => UI.showScreen(UI.dialogHTML(html, opts, sel), 'clear');
      render();
      this.modal = (inp) => {
        const n = inp.nav;
        if (n.left || n.right || n.up || n.down) { sel = 1 - sel; A.sfx('menu'); render(); }
        if (n.ok || n.back) { const yes = n.ok && sel === 0; A.sfx(yes ? 'select' : 'cancel'); this.modal = null; UI.hideScreen(); this.mode = 'play'; res(yes); }
      };
    });
  }
  readFile(f) {
    this.mode = 'modal';
    return new Promise((res) => {
      let page = 0; const n = FILES[f].pages.length;
      const render = () => UI.showScreen(UI.docHTML(f, page, this.input));
      render();
      this.modal = (inp) => {
        const k = inp.nav;
        if ((k.right || k.ok) && page < n - 1) { page++; A.sfx('menu'); render(); return; }
        if (k.left && page > 0) { page--; A.sfx('menu'); render(); return; }
        if (k.back || k.ok) { this.modal = null; UI.hideScreen(); this.mode = this.prevMode || 'play'; this.prevMode = null; res(); }
      };
    });
  }

  openBox() {
    this.mode = 'modal';
    const st = { side: 'inv', sel: 0 };
    const render = () => UI.showScreen(UI.boxHTML(this, st));
    render(); A.sfx('select');
    this.modal = (inp) => {
      const n = inp.nav, inv = this.state.inv, box = this.state.box;
      const cols = 4;
      if (n.left) { if (st.side === 'box' && st.sel % cols === 0) { st.side = 'inv'; st.sel = Math.min(7, st.sel + 3); } else st.sel = Math.max(0, st.sel - 1); A.sfx('menu'); render(); }
      if (n.right) { if (st.side === 'inv' && st.sel % cols === cols - 1) { st.side = 'box'; st.sel = Math.max(0, st.sel - 3); } else st.sel = Math.min(st.side === 'inv' ? 7 : Math.max(7, box.length), st.sel + 1); A.sfx('menu'); render(); }
      if (n.up) { st.sel = Math.max(0, st.sel - cols); A.sfx('menu'); render(); }
      if (n.down) { st.sel = Math.min(st.side === 'inv' ? 7 : Math.max(7, box.length), st.sel + cols); A.sfx('menu'); render(); }
      if (n.ok) {
        if (st.side === 'inv' && inv[st.sel]) { box.push(inv[st.sel]); inv[st.sel] = null; if (this.state.equip === st.sel) this.state.equip = null; A.sfx('select'); }
        else if (st.side === 'box' && box[st.sel]) { const free = inv.findIndex((s) => !s); if (free < 0) { A.sfx('locked'); } else { inv[free] = box.splice(st.sel, 1)[0]; if (this.state.equip == null && ITEMS[inv[free].item].kind === 'weapon') this.state.equip = free; A.sfx('select'); } }
        render();
      }
      if (n.back) { this.modal = null; UI.hideScreen(); this.mode = 'play'; A.sfx('cancel'); }
    };
  }

  openInventory(tab = 'items') {
    this.mode = 'inventory'; A.sfx('select');
    const st = { tab, sel: this.state.equip ?? 0, ctx: null, fileSel: 0, floor: ROOMS[this.roomId].map.f };
    const render = () => {
      if (st.tab === 'map') { UI.showScreen(UI.mapHTML(this, st.floor)); UI.drawMap(this, st.floor, this.t); }
      else UI.showScreen(UI.inventoryHTML(this, st));
    };
    render();
    this.invRender = render; this.invState = st;
    this.modal = (inp) => {
      const n = inp.nav, inv = this.state.inv;
      if (n.tabL || n.tabR) { const tabs = ['items', 'files', 'map']; st.tab = tabs[(tabs.indexOf(st.tab) + (n.tabR ? 1 : 2)) % 3]; st.ctx = null; A.sfx('menu'); render(); return; }
      if (st.tab === 'map') {
        const floors = ['5', 'M', 'G'];
        if (n.up) { st.floor = floors[Math.max(0, floors.indexOf(st.floor) - 1)]; render(); }
        if (n.down) { st.floor = floors[Math.min(2, floors.indexOf(st.floor) + 1)]; render(); }
        if (n.back || inp.pressed.y || inp.pressed.select) this.closeModal();
        return;
      }
      if (st.tab === 'files') {
        const fl = this.state.files;
        if (n.up) { st.fileSel = Math.max(0, st.fileSel - 1); render(); }
        if (n.down) { st.fileSel = Math.min(fl.length - 1, st.fileSel + 1); render(); }
        if (n.ok && fl[st.fileSel]) { this.prevMode = 'inventory'; const back = this.modal; this.readFile(fl[st.fileSel]).then(() => { this.modal = back; this.mode = 'inventory'; render(); }); }
        if (n.back || inp.pressed.y) this.closeModal();
        return;
      }
      if (st.ctx) {
        if (n.up) { st.ctx.sel = Math.max(0, st.ctx.sel - 1); A.sfx('menu'); render(); }
        if (n.down) { st.ctx.sel = Math.min(st.ctx.items.length - 1, st.ctx.sel + 1); A.sfx('menu'); render(); }
        if (n.back) { st.ctx = null; render(); }
        if (n.ok) { const a = st.ctx.items[st.ctx.sel]; st.ctx = null; this.invAction(a.key, st.sel); render(); }
        return;
      }
      if (n.left) { st.sel = (st.sel + 7) % 8; A.sfx('menu'); render(); }
      if (n.right) { st.sel = (st.sel + 1) % 8; A.sfx('menu'); render(); }
      if (n.up) { st.sel = (st.sel + 4) % 8; A.sfx('menu'); render(); }
      if (n.down) { st.sel = (st.sel + 4) % 8; A.sfx('menu'); render(); }
      if (inp.pressed.x) { this.invAction('reload', st.sel); render(); }
      if (n.ok && inv[st.sel]) {
        const def = ITEMS[inv[st.sel].item], items = [];
        if (def.kind === 'weapon') { items.push({ key: 'equip', label: this.state.equip === st.sel ? 'Unequip' : 'Equip' }); if (def.mag) items.push({ key: 'reload', label: 'Load ammunition' }); }
        if (def.kind === 'heal') items.push({ key: 'use', label: 'Use' });
        if (def.kind === 'ammo') items.push({ key: 'loadInto', label: 'Load into weapon' });
        if (def.kind !== 'key') items.push({ key: 'drop', label: 'Discard' });
        items.push({ key: 'cancel', label: 'Cancel' });
        st.ctx = { items, sel: 0 }; A.sfx('select'); render();
      }
      if (n.back || inp.pressed.y) this.closeModal();
    };
  }
  closeModal() { this.modal = null; UI.hideScreen(); this.mode = 'play'; A.sfx('cancel'); }
  invAction(key, i) {
    const inv = this.state.inv, s = inv[i]; if (!s) return;
    const def = ITEMS[s.item];
    if (key === 'equip') { this.state.equip = this.state.equip === i ? null : i; A.sfx('reload', { vol: 0.5 }); }
    if (key === 'use' && def.kind === 'heal') {
      if (this.player.hp >= this.player.maxHp) { this.message('You are not hurt.'); return; }
      this.player.heal(def.heal); s.qty--; if (!s.qty) inv[i] = null; this.state.heals++; A.sfx('heal');
    }
    if (key === 'reload' && def.kind === 'weapon' && def.mag) { const need = def.mag - s.loaded; s.loaded += this.takeAmmo(def.ammo, need); A.sfx('reload'); }
    if (key === 'loadInto' && def.kind === 'ammo') {
      const w = inv.find((x) => x && ITEMS[x.item].ammo === s.item);
      if (!w) { this.message('No weapon takes this ammunition.'); return; }
      const wd = ITEMS[w.item]; w.loaded += this.takeAmmo(s.item, wd.mag - w.loaded); A.sfx('reload');
    }
    if (key === 'drop') { inv[i] = null; if (this.state.equip === i) this.state.equip = null; }
  }

  // ------------------------------------------------------------------ death
  onPlayerDeath() {
    this.state.deaths++;
    A.setChase(0); A.setHeartbeat(0);
    setTimeout(async () => {
      await UI.fade(1, 1.2);
      this.mode = 'gameover';
      const menu = new UI.Menu([
        { key: 'retry', label: 'Retry from the last door', dis: !this.checkpoint },
        { key: 'load', label: 'Load last save', dis: !this.hasSave() },
        { key: 'title', label: 'Quit to title' },
      ]);
      const render = () => UI.showScreen(UI.gameOverHTML(menu));
      menu.onRender = render; render(); UI.fade(0, 0.8);
      A.sfx('sting', { vol: 0.6 });
      this.modal = async (inp) => {
        const k = menu.update(inp); if (!k || k === '__back') return;
        this.modal = null;
        if (k === 'title') { UI.hideScreen(); this.onQuit && this.onQuit(); return; }
        const json = k === 'retry' ? this.checkpoint : null;
        const s = this.loadGame(json);
        await UI.fade(1, 0.3); UI.hideScreen();
        this.clearRooms(); // rebuild rooms so state (items, enemies) is fresh
        await this.enterRoom(s.room, s.spawn || this.lastSpawn, s.spawnPos);
        this.mode = 'play'; await UI.fade(0, 0.6);
      };
    }, 2200);
  }

  // ------------------------------------------------------------------ main update
  update(dt) {
    this.t += dt;
    const inp = this.input;
    // resolve waits
    if (this.waiters) for (const w of [...this.waiters]) if (this.t >= w.end || (w.skippable && inp.nav.ok && this.t > w.end - 100)) { this.waiters.splice(this.waiters.indexOf(w), 1); w.res(); }
    if (this.roomNameT > 0) { this.roomNameT -= dt; if (this.roomNameT <= 0 && this.mode === 'play') UI.hideScreen(); }
    if (this.modal) { this.modal(inp); if (this.mode === 'inventory' && this.invState?.tab === 'items') UI.drawECG(this, this.t); else if (this.mode === 'inventory' && this.invState?.tab === 'map' && ((this.t * 4) | 0) % 2 === 0) UI.drawMap(this, this.invState.floor, this.t); }
    if (!this.room || !this.player) return;
    const live = this.mode === 'play' && !this.modal;
    if (this.mode === 'play' || this.mode === 'ending') this.state.time += dt;
    // player
    if (live && !this.cutscene) {
      this.nearInteract = this.player.mode === 'move' ? this.findInteract() : null;
      UI.prompt(this.nearInteract ? `${inp.glyph('a')} ${this.nearInteract.type === 'door' ? 'Open' : this.nearInteract.type === 'item' ? '' : 'Examine'} ${this.nearInteract.label}` : null);
      if (inp.pressed.a && this.nearInteract && this.player.mode === 'move') { this.interact(this.nearInteract); }
      else if (inp.pressed.y && this.player.mode === 'move') { this.openInventory('items'); if (this.tutorial) this.tutorial.did.items = true; }
      else if (inp.pressed.select) { this.openInventory('map'); }
      else if (inp.pressed.start || inp.pressed.back || inp.pressed.menu) { this.onPause && this.onPause(); }
      if (this.mode === 'play') this.player.update(dt, inp);
      UI.corner(`${inp.glyph('start')} Menu<span class="sep"></span>${inp.isRemote ? '' : `${inp.glyph('y')} Items<span class="sep"></span>`}${inp.glyph('select')} Map`);
      this.updateTutorial(dt, inp);
    } else {
      UI.prompt(null); UI.corner(null); if (this.mode !== 'inventory') UI.tutorialCard();
      if (this.cutscene || this.mode === 'ending') { this.player.model.pose({ mode: 'idle', t: this.t }); this.player.model.apply(dt); this.player.updateTorch(dt); }
    }
    // enemies
    if (this.mode === 'play' || this.cutscene) {
      this.nav.age += dt;
      if (this.nav.age > 0.35) this.nav.build(this.player.pos.x, this.player.pos.z);
      for (const e of this.enemies) e.update(dt);
    }
    this.noise = Math.max(0, this.noise - dt * 2);
    this.updateManager(dt);
    this.updateRoomFx(dt);
    this.fx.update(dt, this.t, this.room.colliders);
    if (this.flashT > 0) { this.flashT -= dt; if (this.flashT <= 0) this.player.flash.visible = false; }
    // HUD
    const p = this.player;
    const hud = UI.hud();
    if (p.mode === 'aim' && p.slot) { const w = ITEMS[p.slot.item]; hud.ammo.classList.remove('hidden'); hud.ammo.innerHTML = `<div class="wname">${w.name}</div><span class="mag">${p.slot.loaded}</span> <span class="res">/ ${this.countAmmo(w.ammo)}</span>`; }
    else hud.ammo.classList.add('hidden');
    this.hurtFlash = Math.max(0, this.hurtFlash - dt * 1.5);
    const danger = p.hp < p.maxHp * 0.25 ? 1 : p.hp < p.maxHp * 0.6 ? 0.4 : 0;
    hud.hurt.style.opacity = String(Math.min(1, this.hurtFlash + danger * (0.35 + 0.15 * Math.sin(this.t * 4))));
    this.post.comp.uniforms.uHurt.value = Math.min(1, this.hurtFlash * 0.8 + danger * 0.5);
    A.setHeartbeat(this.mode === 'play' && p.hp > 0 ? (p.hp < p.maxHp * 0.25 ? 1 : p.hp < p.maxHp * 0.45 ? 0.4 : 0) : 0);
    UI.tickHud(dt);
    this.shake = Math.max(0, this.shake - dt);
    this.updateCamera(dt);
    const cp = this.camera.position, pp = this.player.pos;
    tmp.set(cp.x - pp.x, 0, cp.z - pp.z).normalize();
    this.charLight.position.set(pp.x + tmp.x * 1.1, 2.1, pp.z + tmp.z * 1.1);
    this.charLight.intensity = ROOMS[this.roomId].outdoor ? 1.6 : 2.4;
  }

  updateManager(dt) {
    const nm = this.state.nm;
    if (!nm.active) { A.setChase(0); return; }
    // following the player through a door
    if (nm.follow && this.roomId === nm.follow.room && !this.manager) {
      nm.follow.t -= dt;
      if (nm.follow.t <= 0) {
        const sp = this.room.spawns['door:' + nm.follow.door];
        nm.room = this.roomId; A.sfx('doorCreak', { vol: 0.7 }); A.sfx('bell', { vol: 0.6 });
        this.spawnManager(sp, 1.0); nm.follow = null;
      }
    } else if (nm.follow && this.roomId !== nm.follow.room) { nm.room = nm.follow.room; nm.follow = null; }
    // roaming when out of sight: drift to a random neighbouring room
    if (!this.manager && !nm.follow) {
      nm.roamT = (nm.roamT ?? 25) - dt;
      if (nm.roamT <= 0) {
        nm.roamT = 20 + Math.random() * 25;
        const R = this.rooms[nm.room]; const ns = R ? R.doors.map((d) => d.to).filter((r) => !ROOMS[r].safe && r !== 'pavilion' && r !== 'suite' && r !== 'pool' && r !== 'drive') : [];
        if (ns.length) nm.room = ns[(Math.random() * ns.length) | 0];
        if (nm.room === this.roomId && !ROOMS[this.roomId].safe) { const d = this.room.doors[(Math.random() * this.room.doors.length) | 0]; A.sfx('doorCreak', { vol: 0.6 }); this.spawnManager(this.room.spawns['door:' + d.id], 1); }
      }
      // footsteps from next door
      const neighbour = this.room.doors.some((d) => d.to === nm.room);
      nm.stepT = (nm.stepT || 0) - dt;
      if (neighbour && nm.stepT <= 0) { nm.stepT = 0.75; A.sfx('heavystep', { vol: 0.18, pan: (Math.random() - 0.5) * 0.8 }); }
    }
    const m_ = this.manager;
    let level = 0;
    if (m_ && m_.alive) { const d = m_.pos.distanceTo(this.player.pos); level = m_.state === 'kneel' ? 0.2 : Math.max(0.25, 1 - d / 16); }
    A.setChase(this.mode === 'play' ? level : 0);
  }

  updateRoomFx(dt) {
    const R = this.room, t = this.t;
    for (const fn of R.updaters) fn(dt, t);
    // flickering lights
    for (const f of R.flickers) {
      const base = f.L.userData.base; let k = 1;
      const ph = t + f.phase;
      switch (f.kind) {
        case 'faulty': k = Math.sin(ph * 13) > 0.92 || Math.sin(ph * 2.3) > 0.97 ? 0.05 : 0.85 + Math.sin(ph * 50) * 0.08; break;
        case 'fluoro': k = Math.random() < 0.06 ? 0.1 : Math.sin(ph * 0.7) > 0.95 ? (Math.random() < 0.5 ? 0 : 1) : 1; break;
        case 'candle': k = 0.8 + Math.sin(ph * 9) * 0.08 + Math.sin(ph * 23) * 0.06 + Math.random() * 0.05; break;
        case 'fire': k = 0.75 + Math.sin(ph * 7) * 0.12 + Math.sin(ph * 17) * 0.1 + Math.random() * 0.08; break;
        case 'spark': k = Math.random() < 0.08 ? 1.5 : 0.05; break;
        case 'tv': k = 0.7 + Math.random() * 0.3; break;
        case 'pool': k = 0.85 + Math.sin(ph * 1.3) * 0.1; break;
      }
      f.L.intensity = base * k;
      for (const o of f.extra) { if (o.isSprite) o.material.opacity = Math.min(1, k) * 0.6; else if (o.material && o.material.emissiveIntensity !== undefined) o.material.emissiveIntensity = 2 * k; }
    }
    // lightning through windows (or outdoors)
    const rain = ROOMS[this.roomId].rain;
    if (rain && rain !== 'off') {
      this.lightningT -= dt;
      if (this.lightningT <= 0) { this.lightningT = 9 + Math.random() * 14; this.flashSeq = [0, 0.08, 0.2, 0.28]; this.flashStart = t; A.sfx('thunder', { delay: 0.4 + Math.random() * 1.2, vol: rain === 'out' ? 1 : 0.6 }); }
      let f = 0;
      if (this.flashSeq) { const e = t - this.flashStart; for (let i = 0; i < this.flashSeq.length; i += 2) if (e > this.flashSeq[i] && e < this.flashSeq[i + 1]) f = 1; if (e > 0.6) this.flashSeq = null; }
      this.flash += (f - this.flash) * Math.min(1, dt * 30);
      if (R.lightning) R.lightning.intensity = this.flash * 3.5;
      if (R.windows) for (const w of R.windows) w.material.emissiveIntensity = 0.25 + this.flash * 2.5;
      this.hemi.intensity = this.hemi.userData.base * (1 + this.flash * (rain === 'out' ? 2.5 : 0.6));
      this.post.comp.uniforms.uFlash.value = rain === 'out' ? this.flash * 0.25 : this.flash * 0.05;
    } else { this.post.comp.uniforms.uFlash.value = 0; }
    // items shimmer
    if (R.itemGroup) for (const g of R.itemGroup.children) { g.rotation.y += dt * 0.8; if (g.userData.sp) g.userData.sp.material.opacity = 0.35 + Math.sin(t * 3 + g.position.x) * 0.25; }
    // falling chandeliers in the Pavilion
    if (R.fallers) for (const c of R.fallers) {
      if (c.landed) continue;
      c.fallT += dt; c.group.position.y = Math.max(0.6, c.group.position.y - c.fallT * c.fallT * 9);
      if (c.group.position.y <= 0.6 && !c.landed) {
        c.landed = true; c.group.rotation.z = 0.35; A.sfx('crash', { vol: 1.3 }); this.shake = 0.6; this.input.rumble(1, 1, 400);
        this.fx.sparks(new THREE.Vector3(c.x, 0.6, c.z), 50);
        this.room.collide(c.x - 1.4, c.z - 1.4, c.x + 1.4, c.z + 1.4, 1); this.nav = new NavGrid(this.room); this.nav.build(this.player.pos.x, this.player.pos.z);
        if (this.boss && this.boss.alive && Math.hypot(this.boss.pos.x - c.x, this.boss.pos.z - c.z) < 3.2) this.boss.crush();
        if (Math.hypot(this.player.pos.x - c.x, this.player.pos.z - c.z) < 2) this.player.damage(40, new THREE.Vector3(c.x, 0, c.z), 'slam');
        for (const e of this.enemies) if (!e.isBoss && e.alive && Math.hypot(e.pos.x - c.x, e.pos.z - c.z) < 2.2) e.hit(999, new THREE.Vector3(c.x, 0, c.z), {});
      }
    }
  }

  render() {
    // dynamic resolution: keep the frame rate up on the TV
    this.post.render(this.scene, this.camera, this.t);
  }

  trackFrame(ms) {
    this.frameTimes.push(ms); if (this.frameTimes.length < 40) return;
    const avg = this.frameTimes.reduce((a, b) => a + b, 0) / this.frameTimes.length; this.frameTimes = [];
    const before = this.dynScale;
    if (avg > 38) this.dynScale = Math.max(0.55, this.dynScale - 0.08);
    else if (avg < 22 && this.dynScale < 1) this.dynScale = Math.min(1, this.dynScale + 0.04);
    if (before !== this.dynScale) this.resize();
  }
}

const LOCK_MSG = {
  champKey: 'Locked. The keyhole is engraved with a champagne glass.',
  secCard: 'A keycard reader glows red: SECURITY – LEVEL 2.',
  pavKey: 'The Pavilion doors are locked with a heavy iron lock.',
  gateKey: 'The terrace doors are chained. The padlock is tagged "seawall gate".',
};

// small world models for pick-ups
function itemMesh(item) {
  const g = new THREE.Group();
  const add = (geo, mat, x = 0, y = 0, z = 0, rx = 0, ry = 0, rz = 0) => { const me = new THREE.Mesh(geo, typeof mat === 'string' ? m(mat) : mat); me.position.set(x, y, z); me.rotation.set(rx, ry, rz); me.castShadow = true; g.add(me); return me; };
  const box = (a, b, c) => new THREE.BoxGeometry(a, b, c);
  if (item.startsWith('file:')) { add(box(0.21, 0.004, 0.29), 'paper', 0, 0.003, 0, 0, 0.3); return g; }
  switch (item) {
    case 'ammo': add(box(0.16, 0.08, 0.1), new THREE.MeshStandardMaterial({ color: 0x3a4a2a, roughness: 0.7 }), 0, 0.04); break;
    case 'shells': add(box(0.16, 0.09, 0.1), new THREE.MeshStandardMaterial({ color: 0x8a1a12, roughness: 0.6 }), 0, 0.045); break;
    case 'lagundi': for (let i = 0; i < 5; i++) add(new THREE.SphereGeometry(0.04, 6, 4), 'leaf', Math.cos(i) * 0.05, 0.03, Math.sin(i) * 0.05, 0, 0, 0).scale.set(1, 0.3, 2.2); break;
    case 'bandage': add(new THREE.CylinderGeometry(0.06, 0.06, 0.07, 14), 'whiteCloth', 0, 0.035); break;
    case 'aidkit': add(box(0.3, 0.12, 0.2), 'whiteCloth', 0, 0.06); add(box(0.12, 0.002, 0.03), new THREE.MeshStandardMaterial({ color: 0xaa1111 }), 0, 0.121); add(box(0.03, 0.002, 0.12), new THREE.MeshStandardMaterial({ color: 0xaa1111 }), 0, 0.121); break;
    case 'shotgun': add(box(0.05, 0.06, 0.9), 'gunmetal', 0, 0.05, 0, 0, 0.5); break;
    case 'sun': case 'star': case 'sea': add(new THREE.CylinderGeometry(0.1, 0.1, 0.02, 24), item === 'sun' ? 'gold' : item === 'star' ? 'chrome' : 'brass', 0, 0.06, 0, Math.PI / 2 - 0.3); break;
    case 'secCard': add(box(0.085, 0.002, 0.054), new THREE.MeshStandardMaterial({ color: 0xdddde6 }), 0, 0.002); break;
    default: add(new THREE.TorusGeometry(0.03, 0.008, 6, 12), 'brass', 0, 0.03, 0, Math.PI / 2); add(box(0.08, 0.01, 0.015), 'brass', 0.05, 0.03, 0); break;
  }
  return g;
}
