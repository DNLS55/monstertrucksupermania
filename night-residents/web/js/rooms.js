// The hotel. Each room is built in its own local coordinates (x right, z towards the default camera, metres).
// The layout follows the real Manila Hotel in spirit: the porte-cochère drive, the long colonnaded Grand Lobby
// with its mahogany coffers, the Tap Room, the Champagne Room, Café Ilang-Ilang, the Fiesta Pavilion,
// the mezzanine archive and the MacArthur Suite on the fifth floor of the heritage wing, facing Manila Bay.
import * as THREE from '../vendor/three.module.js';
import { Room } from './build.js';
import * as P from './props.js';
import { m, lampMat, glowMat } from './mats.js';
import * as T from './tex.js';

// ---------- room shell with doors ----------
// spec.doors: [{ id, side: 'n'|'s'|'e'|'w', at, w, h, to, toDoor, label, lock, kind }]
function shell(R, w, d, h, spec) {
  const style = spec.style || { mat: 'damask', dado: 'panelWall', crown: true };
  const ops = { n: [], s: [], e: [], w: [] };
  for (const dr of spec.doors || []) ops[dr.side].push({ at: dr.at, w: dr.w || 1.2, h: dr.h || 2.4 });
  for (const wn of spec.windows || []) ops[wn.side].push({ at: wn.at, w: wn.w || 1.2, h: wn.top || 3, sill: wn.sill || 0.9, isWin: true });
  if (!spec.noWalls) {
    R.wall(0, 0, w, 0, h, spec.styleN || style, ops.n);
    R.wall(0, d, w, d, h, spec.styleS || style, ops.s);
    R.wall(0, 0, 0, d, h, spec.styleW || style, ops.w);
    R.wall(w, 0, w, d, h, spec.styleE || style, ops.e);
  }
  if (spec.floor !== false) R.floor(0, 0, w, d, spec.floor || 'marbleFloor', { uv: spec.floorUV || 3 });
  if (spec.ceil !== false) R.ceiling(0, 0, w, d, h, spec.ceil || 'plaster', { uv: 3 });
  for (const dr of spec.doors || []) addDoor(R, w, d, dr);
  for (const wn of spec.windows || []) {
    const [x, z, ry] = sidePos(w, d, wn.side, wn.at, 0.14);
    P.windowPane(R, x, wn.sill || 0.9, z, (wn.w || 1.2) - 0.05, (wn.top || 3) - (wn.sill || 0.9), ry + Math.PI, { arched: wn.arched !== false, curtains: wn.curtains, curtain: wn.curtain, lit: wn.lit });
  }
}
// position on a wall, `inset` metres inside the room; returns [x, z, ry facing out of the room]
function sidePos(w, d, side, at, inset = 0) {
  switch (side) {
    case 'n': return [at, inset, Math.PI];
    case 's': return [at, d - inset, 0];
    case 'w': return [inset, at, -Math.PI / 2];
    default: return [w - inset, at, Math.PI / 2];
  }
}
function addDoor(R, w, d, dr) {
  const [x, z, ry] = sidePos(w, d, dr.side, dr.at, 0);
  const [ix, iz] = sidePos(w, d, dr.side, dr.at, 0.95);
  const dw = dr.w || 1.2, dh = dr.h || 2.4;
  let leaf = null;
  if (dr.kind === 'elevator') leaf = P.elevatorDoor(R, x + Math.sin(ry) * -0.12, z + Math.cos(ry) * -0.12, ry);
  else if (dr.kind !== 'open') leaf = P.doorLeaf(R, x, z, ry, dw, dh, { double: dr.kind === 'double' || dw > 1.6, mat: dr.mat || 'door', frame: dr.frame });
  // the closed door blocks the opening
  if (dr.side === 'n' || dr.side === 's') R.collide(x - dw / 2, z - 0.15, x + dw / 2, z + 0.15, dh); else R.collide(x - 0.15, z - dw / 2, x + 0.15, z + dw / 2, dh);
  R.door({ ...dr, x: ix, z: iz, ry, leaf, wx: x, wz: z });
  R.spawn('door:' + dr.id, ix, iz, ry + Math.PI);
}

// ---------- 1. Hotel Driveway (exterior) ----------
function drive(R) {
  R.surface = 'wet';
  R.floor(-6, -2, 40, 30, 'asphalt', { uv: 6 });
  R.floor(0, 1, 34, 3.5, 'paving', { uv: 3, surface: 'stone' });
  R.floor(0, 22, 34, 30, 'grass', { uv: 3, y: 0.01 });
  // the white mission-style facade with arched windows, five storeys
  const W = 34, fz = 0.8;
  R.wall(-6, fz, 40, fz, 17, { mat: 'stucco', base: false, uv: 3 }, [{ at: 23, w: 2.4, h: 3.2 }]);
  for (let fl = 0; fl < 5; fl++) {
    const y = 0.6 + fl * 3.2;
    R.box(17, y + 2.95, fz + 0.2, 46, 0.18, 0.35, 'whitePaint', { cast: false }); // string course
    for (let i = 0; i < 12; i++) {
      const x = -4 + i * 4;
      if (fl === 0 && Math.abs(x - 17) < 4) continue;
      const lit = (fl * 7 + i * 3) % 9 === 0;
      const g = new THREE.Mesh(new THREE.PlaneGeometry(1.3, 2.2), new THREE.MeshStandardMaterial({ map: T.windowNight(true, lit).map, emissive: 0xffffff, emissiveMap: T.windowNight(true, lit).map, emissiveIntensity: lit ? 1.4 : 0.35, transparent: true }));
      g.position.set(x, y + 1.4, fz + 0.14); R.dynamic.add(g);
      R.box(x, y + 0.25, fz + 0.2, 1.6, 0.1, 0.3, 'whitePaint', { cast: false });
    }
  }
  R.box(17, 16.4, fz + 0.4, 46, 0.6, 0.8, 'whitePaint');
  // curved mission parapet over the centre with the hotel name in warm letters
  const gable = new THREE.Mesh(new THREE.CircleGeometry(5, 32, 0, Math.PI), m('stucco')); gable.position.set(17, 17, fz + 0.05); R.static.add(gable);
  // porte-cochère canopy and its columns
  R.box(17, 4.3, 5, 11, 0.5, 8.4, 'whitePaint');
  R.box(17, 4.8, 5, 11.4, 0.25, 8.8, 'stucco');
  for (const [x, z] of [[12.2, 8.6], [21.8, 8.6], [12.2, 2.4], [21.8, 2.4]]) P.doricColumn(R, x, z, 4.3, { r: 0.28, mat: 'whitePaint' });
  P.plaque(R, 17, 4.55, 9.23, 0, 'MANILA HOTEL', { w: 6, h: 0.45, bg: '#120c06', fg: '#ffd9a0', size: 70, border: false, glow: 1.6, font: 'Georgia, serif' });
  for (const x of [13.5, 15.5, 18.5, 20.5]) { const sp = new THREE.Sprite(glowMat('255,210,150', 0.5)); sp.scale.setScalar(1.6); sp.position.set(x, 4.2, 5); R.dynamic.add(sp); }
  R.light('point', 15, 4, 5, 0xffcc90, 10, { dist: 10, flicker: 'faulty' });
  R.light('point', 19.5, 4, 5, 0xffcc90, 10, { dist: 10 });
  // the entrance doors
  addDoor(R, W, 24, { id: 'lobby', side: 'n', at: 17, w: 2.4, h: 3.2, to: 'lobby', toDoor: 'drive', label: 'Hotel entrance', kind: 'double', mat: 'door' });
  // move the door trigger to the facade line
  const dr = R.doors[R.doors.length - 1]; dr.z = fz + 0.95; R.spawns['door:lobby'].z = fz + 1.2;
  // palms, lamps, hedges
  for (const x of [2, 8, 26, 32]) P.palmTree(R, x, 12.5, 7 + (x % 3));
  P.lampPost(R, 5, 9); P.lampPost(R, 29, 9, { flicker: 'faulty' }); P.lampPost(R, 5, 19, { off: true });
  for (let x = -2; x < 36; x += 2.2) R.box(x, 0, 22.4, 2.1, 1.1, 0.9, 'leaf', { collide: true });
  // the crash: a burning jeepney blocks Roxas Boulevard, a patrol car with its lights going
  P.jeepney(R, 28, 18.5, 0.9, { fire: true, tilt: 0.06 });
  P.policeCar(R, 11.5, 15.5, -0.55);
  P.barrierTape(R, 2, 20.6, 18, 21.2, 0.95);
  P.corpse(R, 20, 14, 1.2, { color: '#1d2a4a' });
  P.corpse(R, 7, 4, 2.2, { color: '#e0d6bc' });
  P.luggageTrolley(R, 24, 4.5, 0.4);
  // invisible bounds
  R.collide(-1, 0, 0, 23, 3); R.collide(34, 0, 35, 23, 3); R.collide(-1, 22.8, 35, 23.5, 3);
  // moonlight through cloud (shadow caster) and a cold ambient
  R.light('dir', 30, 26, 30, 0x5a6a90, 0.55, { target: [14, 0, 8], shadow: true, shadowExtent: 22, shadowSize: 1024 });
  R.spawn('start', 15.5, 19.6, Math.PI);
  R.cam('wide', [4, 5.2, 22.8], [17, 1.2, 9], 52, { x0: -5, z0: 9, x1: 14.5, z1: 30 }, { follow: 0.35 });
  R.cam('right', [25.5, 5.2, 27], [17, 1.2, 12], 46, { x0: 14.5, z0: 14.5, x1: 40, z1: 30 }, { follow: 0.4 });
  R.cam('east', [33, 3.4, 10.5], [22, 1.0, 14.5], 50, { x0: 14.5, z0: 9, x1: 40, z1: 14.5 }, { follow: 0.4 });
  R.cam('canopy', [17, 2.6, 12.5], [17, 2.2, 0.5], 58, { x0: -5, z0: -5, x1: 40, z1: 9 }, { follow: 0.4 });
  R.enemy({ id: 'd1', kind: 'infected', x: 21, z: 13.6, ry: 2, state: 'eat', seed: 3 });
  R.enemy({ id: 'd2', kind: 'infected', x: 31, z: 6, ry: -1.6, state: 'wander', seed: 8, type: 'waiter' });
  R.enemy({ id: 'd3', kind: 'infected', x: 6.5, z: 6, ry: 2.5, state: 'idle', seed: 12, type: 'bellhop' });
  R.item({ id: 'drAmmo', item: 'ammo', qty: 15, x: 10.5, y: 0.02, z: 17.2, label: 'by the patrol car' });
  R.interact({ id: 'carRadio', x: 12.6, z: 17, r: 1.4, label: 'Patrol car radio', use: 'carRadio' });
}

// ---------- 2. Grand Lobby ----------
function lobby(R) {
  const W = 36, D = 10, H = 6.6;
  shell(R, W, D, H, {
    style: { mat: 'wallCream', dado: 'panelWall', dadoH: 1.3, crown: 'whitePaint' },
    floor: 'marbleFloor', floorUV: 2.8, ceil: false,
    doors: [
      { id: 'drive', side: 's', at: 18, w: 2.4, h: 3.2, to: 'drive', toDoor: 'lobby', label: 'Main entrance', kind: 'double', lock: 'shutter' },
      { id: 'tap', side: 'w', at: 5, w: 1.6, h: 2.8, to: 'taproom', toDoor: 'lobby', label: 'The Tap Room' },
      { id: 'gallery', side: 'e', at: 5, w: 2.2, h: 3, to: 'gallery', toDoor: 'lobby', label: 'East Gallery', kind: 'double' },
      { id: 'staff', side: 'n', at: 15, w: 1.1, h: 2.3, to: 'service', toDoor: 'staff', label: 'Staff Only', lock: 'otherside', mat: 'doorDark' },
      { id: 'mezz', side: 'n', at: 31, w: 1.8, h: 3, to: 'mezz', toDoor: 'lobby', label: 'Stairs to the Mezzanine', kind: 'double' },
      { id: 'lift', side: 'n', at: 21, w: 1.4, h: 2.5, to: 'suite', toDoor: 'lift', label: 'Private lift', kind: 'elevator', lock: 'heritage' },
    ],
    windows: [{ side: 's', at: 6, w: 1.6, top: 4.2, sill: 1.0 }, { side: 's', at: 11, w: 1.6, top: 4.2, sill: 1.0 }, { side: 's', at: 25, w: 1.6, top: 4.2, sill: 1.0 }, { side: 's', at: 30, w: 1.6, top: 4.2, sill: 1.0 }],
  });
  P.coffers(R, 0, 0, W, D, H, 2.25, 'mahogany');
  // two rows of white Doric columns down the length of the hall
  for (let x = 4; x <= 32; x += 4) { P.doricColumn(R, x, 2.6, H, { r: 0.3 }); P.doricColumn(R, x, 7.4, H, { r: 0.3 }); }
  // long runner rugs
  P.rug(R, 18, 5, 30, 2.6, 'carpetRed');
  // front desk
  P.counter(R, 7.5, 1.9, 6.5, 0, { front: 'panelWall', top: 'marbleBlack', h: 1.15 });
  R.box(7.5, 0, 0.35, 7, 3.2, 0.4, 'darkwood', { collide: true });
  for (let i = 0; i < 28; i++) R.box(4.6 + (i % 14) * 0.42, 1.4 + Math.floor(i / 14) * 0.45, 0.58, 0.36, 0.38, 0.05, 'mahogany', { cast: false });
  P.deskLamp(R, 5.4, 1.15, 1.9, 0.3, { intensity: 2.2 }); P.deskLamp(R, 9.8, 1.15, 1.9, -0.3, { light: false });
  P.plaque(R, 7.5, 3.0, 0.57, 0, 'RECEPTION', { w: 2.2, h: 0.36, size: 56 });
  // the Centennial Plaque with three medallion slots, beside the private lift
  R.box(24.5, 0, 0.3, 1.8, 2.6, 0.3, 'marbleGreen', { collide: true });
  const plaque = P.plaque(R, 24.5, 1.85, 0.47, 0, 'CENTENNIAL', { w: 1.5, h: 0.4, size: 50, dynamic: true });
  R.slots = [];
  [['sun', 23.95], ['star', 24.5], ['sea', 25.05]].forEach(([k, x]) => {
    const ring = new THREE.Mesh(new THREE.TorusGeometry(0.17, 0.035, 8, 24), m('brass')); ring.position.set(x, 1.3, 0.47); R.dynamic.add(ring);
    const disc = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.16, 0.03, 24), m(k === 'sun' ? 'gold' : k === 'star' ? 'chrome' : 'brass')); disc.rotation.x = Math.PI / 2; disc.position.set(x, 1.3, 0.47); disc.visible = false; R.dynamic.add(disc);
    R.slots.push({ k, disc });
  });
  P.wallSconce(R, 23.2, 2.6, 0.2, 0); P.wallSconce(R, 26.8, 2.6, 0.2, 0, { flicker: 'faulty' });
  R.interact({ id: 'plaque', x: 24.5, z: 1.2, r: 1.2, label: 'Centennial Plaque', use: 'plaque' });
  R.interact({ id: 'desk', x: 7.5, z: 2.9, r: 1.6, label: 'Reception desk', use: 'desk' });
  // lounge with grand piano
  P.grandPiano(R, 28.2, 4.2, -0.6);
  P.sofa(R, 21, 6.0, 0, { w: 2.2, mat: 'leatherGreen' }); P.armchair(R, 19.2, 4.4, Math.PI / 2, 'leatherGreen'); P.armchair(R, 22.8, 4.4, -Math.PI / 2, 'leatherGreen');
  P.coffeeTable(R, 21, 4.4);
  P.sofa(R, 12, 6.0, 0, { w: 2.2 }); P.coffeeTable(R, 12, 4.6); P.armchair(R, 10.2, 4.4, Math.PI / 2);
  P.pottedPalm(R, 2, 1.2, 1.1); P.pottedPalm(R, 34, 1.2, 1.1); P.pottedPalm(R, 34, 8.8, 1.1); P.pottedPalm(R, 2, 8.8, 1.1);
  P.frame(R, 34.5, 2.5, 0.15, 0, 2, 1.0, 1.3); P.frame(R, 13.5, 3.2, 9.85, Math.PI, 1, 1.2, 0.9);
  // chandeliers – one has come down and lies shattered on the marble
  const c1 = P.chandelier(R, 7, H - 0.6, 5, { scale: 1.3, intensity: 16, dist: 16 });
  P.chandelier(R, 27, H - 0.6, 5, { scale: 1.3, intensity: 12, dist: 16, flicker: 'faulty' });
  const fallen = P.chandelier(R, 17, 0.75, 5.2, { scale: 1.3, dim: true, light: false }); fallen.group.rotation.z = 0.5; fallen.group.rotation.x = 0.2; fallen.sprite.visible = false;
  R.collide(15.8, 4, 18.2, 6.4, 1);
  for (let i = 0; i < 30; i++) { const g = new THREE.Mesh(new THREE.TetrahedronGeometry(0.03 + Math.random() * 0.03), m('crystal')); g.position.set(17 + (Math.random() - 0.5) * 4, 0.02, 5.2 + (Math.random() - 0.5) * 3); g.rotation.set(Math.random() * 3, Math.random() * 3, 0); R.dynamic.add(g); }
  R.light('point', 17, 0.6, 5.2, 0xffb070, 2.5, { dist: 4, flicker: 'spark' });
  // bodies and blood
  P.corpse(R, 3.2, 3.6, 0.4, { color: '#7a1a1a' }); P.bloodWall(R, 0.14, 1.3, 3.2, Math.PI / 2, 1.4, 2);
  P.bloodPool(R, 25, 7.8, 2.2, 5);
  // light through the windows when lightning strikes
  R.lightning = R.light('dir', 18, 8, 25, 0x9ab0ff, 0, { target: [18, 0, 2], shadow: true, shadowExtent: 20, shadowSize: 1024 });
  R.cam('west', [8.2, 4.6, 9.3], [2, 1.0, 3.5], 55, { x0: -1, z0: -1, x1: 8.5, z1: 11 });
  R.cam('desk', [16.5, 5.0, 9.4], [8.5, 0.8, 2.4], 50, { x0: 8.5, z0: -1, x1: 16, z1: 11 });
  R.cam('plaque', [19, 2.4, 8.6], [22.5, 1.6, 0.5], 56, { x0: 16, z0: -1, x1: 26.5, z1: 5.5 });
  R.cam('entrance', [23.5, 5.5, 1.2], [16, 0.4, 9], 52, { x0: 16, z0: 5.5, x1: 26.5, z1: 11 });
  R.cam('lounge', [35.4, 5.2, 9.4], [26, 0.8, 2.6], 52, { x0: 26.5, z0: -1, x1: 37, z1: 11 });
  R.enemy({ id: 'l1', kind: 'infected', x: 12.5, z: 8.4, ry: 0.5, state: 'idle', seed: 21, type: 'suit' });
  R.enemy({ id: 'l2', kind: 'infected', x: 31, z: 6.2, ry: 2.2, state: 'eat', seed: 33, type: 'dress' });
  R.enemy({ id: 'l3', kind: 'infected', x: 4, z: 7.8, ry: 1, state: 'down', seed: 44, type: 'attendee', after: 'sun' });
  R.enemy({ id: 'l4', kind: 'runner', x: 33, z: 2.5, ry: -2, state: 'idle', seed: 55, type: 'attendee', after: 'pavKey' });
  R.item({ id: 'lbAmmo', item: 'ammo', qty: 12, x: 12.4, y: 0.46, z: 4.6 });
  R.item({ id: 'lbHerb', item: 'lagundi', qty: 1, x: 34.2, y: 0.02, z: 7.4 });
}

// ---------- 3. The Tap Room (safe room) ----------
function taproom(R) {
  const W = 11, D = 8, H = 3.6;
  shell(R, W, D, H, {
    style: { mat: 'wallGreen', dado: 'panelDark', dadoH: 1.5, crown: 'darkwood', baseMat: 'darkwood' },
    floor: 'oak', floorUV: 1.6, ceil: 'darkwood',
    doors: [{ id: 'lobby', side: 'e', at: 4, w: 1.6, h: 2.8, to: 'lobby', toDoor: 'tap', label: 'Grand Lobby' }],
  });
  R.surface = 'wood';
  for (let x = 1.5; x < W; x += 2) R.box(x, H - 0.25, D / 2, 0.2, 0.25, D, 'darkwood', { cast: false });
  P.rug(R, 6, 5.2, 5, 3, 'carpetGreen');
  P.counter(R, 4.6, 1.7, 6, 0, { front: 'panelDark', top: 'darkwood', h: 1.12 });
  P.bottleShelf(R, 4.6, 0.3, 6.2, 0);
  for (let i = 0; i < 5; i++) P.barStool(R, 2.2 + i * 1.2, 2.5);
  // booths
  for (const x of [2, 5.5]) { P.sofa(R, x, 7.3, Math.PI, { w: 2.2, mat: 'leather' }); R.box(x, 0, 6.3, 1.2, 0.74, 0.7, 'mahogany', { collide: true }); P.deskLamp(R, x - 0.3, 0.74, 6.3, 0, { intensity: 1.4 }); }
  P.frame(R, 0.14, 2.1, 5.5, Math.PI / 2, 5); P.frame(R, 0.14, 2.1, 2.5, Math.PI / 2, 6);
  const db = new THREE.Mesh(new THREE.CylinderGeometry(0.23, 0.23, 0.04, 24), new THREE.MeshStandardMaterial({ color: 0x1a1a1a, roughness: 0.9 })); db.rotation.z = Math.PI / 2; db.position.set(10.85, 1.7, 1.4); R.dynamic.add(db);
  P.wallSconce(R, 3, 2.3, 7.85, Math.PI, { intensity: 2 }); P.wallSconce(R, 8, 2.3, 7.85, Math.PI, { intensity: 2 });
  R.light('point', 4.6, 2.6, 1.0, 0xffaa60, 4, { dist: 6 });
  P.radioSet(R, 7.2, 1.12, 1.6, 0.2);
  P.luggageTrolley(R, 9.6, 6.6, -0.3);
  R.interact({ id: 'radio', x: 7.2, z: 2.7, r: 1.1, label: 'Police radio', use: 'save' });
  R.interact({ id: 'box', x: 9.4, z: 5.6, r: 1.2, label: 'Luggage trolley', use: 'box' });
  R.interact({ id: 'till', x: 3.0, z: 2.7, r: 1.0, label: 'The till', use: 'till' });
  R.item({ id: 'tapNote', item: 'file:bartender', x: 3.6, y: 1.13, z: 1.75, label: 'Note' });
  R.item({ id: 'tapHerb', item: 'lagundi', qty: 1, x: 5.5, y: 0.76, z: 6.3 });
  R.item({ id: 'tapAmmo', item: 'ammo', qty: 10, x: 2, y: 0.76, z: 6.3 });
  R.cam('main', [10.5, 3.1, 7.5], [3.5, 0.9, 2.2], 55, null);
  R.cam('door', [0.6, 3.1, 0.6], [8, 0.8, 5.5], 55, { x0: -1, z0: 3.5, x1: 4, z1: 9 });
}

// ---------- 4. East Gallery ----------
function gallery(R) {
  const W = 22, D = 5, H = 4.4;
  shell(R, W, D, H, {
    style: { mat: 'wallRed', dado: 'panelWall', dadoH: 1.1, crown: 'whitePaint' },
    floor: 'marbleFloor', floorUV: 2.5, ceil: 'plaster',
    doors: [
      { id: 'lobby', side: 'w', at: 2.5, w: 2.2, h: 3, to: 'lobby', toDoor: 'gallery', label: 'Grand Lobby', kind: 'double' },
      { id: 'champ', side: 'n', at: 12, w: 1.8, h: 2.8, to: 'champagne', toDoor: 'gallery', label: 'The Champagne Room', kind: 'double', lock: 'champKey' },
      { id: 'cafe', side: 's', at: 14, w: 1.8, h: 2.8, to: 'cafe', toDoor: 'gallery', label: 'Café Ilang-Ilang', kind: 'double' },
      { id: 'pav', side: 'e', at: 2.5, w: 2.4, h: 3.2, to: 'pavilion', toDoor: 'gallery', label: 'Fiesta Pavilion', kind: 'double', lock: 'pavKey' },
    ],
  });
  P.rug(R, 11, 2.5, 20, 1.8, 'carpetRed');
  for (let x = 3; x < W - 1; x += 3.5) { P.wallSconce(R, x, 2.4, 0.15, 0, { intensity: 2.2, flicker: x > 14 ? 'faulty' : null, off: x > 17 }); }
  for (const [x, s] of [[5, 7], [8.5, 8], [16, 9], [19, 10]]) P.frame(R, x, 2.0, 4.85, Math.PI, s, 0.8, 1.0);
  P.plaque(R, 21.86, 3.6, 2.5, -Math.PI / 2, 'FIESTA PAVILION', { w: 2.2, h: 0.35, size: 50 });
  P.luggageTrolley(R, 7, 1.0, 0.1);
  P.bloodPool(R, 15, 2.2, 2, 3); P.corpse(R, 17.5, 3.4, 1.4, { color: '#2e3a4e' });
  P.chair(R, 10, 4.2, 0.4, { knocked: true });
  R.cam('west', [0.6, 3.6, 4.6], [12, 1, 1.8], 52, { x0: -1, z0: -1, x1: 11, z1: 6 });
  R.cam('east', [21.4, 3.6, 0.5], [9, 1, 3.6], 52, { x0: 11, z0: -1, x1: 23, z1: 6 });
  R.enemy({ id: 'g1', kind: 'infected', x: 17, z: 1.4, ry: -1.6, state: 'idle', seed: 61, type: 'attendee' });
  R.enemy({ id: 'g2', kind: 'infected', x: 20, z: 3.6, ry: -1.2, state: 'wander', seed: 62, type: 'suit', after: 'sun' });
  R.item({ id: 'galAmmo', item: 'ammo', qty: 10, x: 6.8, y: 0.3, z: 1.0 });
}

// ---------- 5. The Champagne Room ----------
function champagne(R) {
  const W = 16, D = 12, H = 5;
  shell(R, W, D, H, {
    style: { mat: 'marbleBlack', dado: 'panelWall', dadoH: 1.0, crown: 'gold' },
    floor: 'carpetBall', floorUV: 3, ceil: 'whitePaint',
    doors: [
      { id: 'gallery', side: 's', at: 6, w: 1.8, h: 2.8, to: 'gallery', toDoor: 'champ', label: 'East Gallery', kind: 'double' },
      { id: 'kitchen', side: 'w', at: 8, w: 1.2, h: 2.4, to: 'kitchen', toDoor: 'champ', label: 'Kitchen', mat: 'doorDark' },
    ],
  });
  R.surface = 'carpet';
  // crystal palm-tree light columns, the room's signature
  for (const [x, z] of [[3.5, 3.5], [12.5, 3.5], [3.5, 9], [12.5, 9]]) {
    R.cyl(x, 0, z, 0.18, 3.6, 'gold', { collide: true, seg: 12 });
    const g = new THREE.Group(); g.position.set(x, 3.6, z); R.dynamic.add(g);
    const crys = new THREE.MeshStandardMaterial({ color: 0xfff6e0, emissive: 0xffd9a0, emissiveIntensity: 0.35, roughness: 0.05, metalness: 0.2 });
    for (let i = 0; i < 10; i++) {
      const a = i / 10 * Math.PI * 2;
      for (let k = 0; k < 4; k++) { // a drooping crystal frond made of beads
        const b = new THREE.Mesh(new THREE.OctahedronGeometry(0.06 - k * 0.008), crys); const r = 0.18 + k * 0.2;
        b.position.set(Math.cos(a) * r, 0.05 - k * k * 0.06, Math.sin(a) * r); g.add(b);
      }
    }
    const sp = new THREE.Sprite(glowMat('255,215,160', 0.35)); sp.scale.setScalar(1.3); g.add(sp);
    R.light('point', x, 3.4, z, 0xffd0a0, 9, { dist: 8, flicker: x > 10 && z > 5 ? 'faulty' : null, flickerObjs: [sp] });
  }
  P.chandelier(R, 8, H - 0.5, 6, { scale: 1.1, intensity: 6, dist: 12, flicker: 'faulty' });
  // stage with the champagne tower
  R.box(8, 0, 1.3, 7, 0.4, 2.4, 'mahogany', { collide: true });
  R.box(8, 0.4, 1.3, 1.4, 0.75, 1.0, 'whiteCloth', { collide: true });
  for (let lv = 0; lv < 5; lv++) for (let i = 0; i < (5 - lv) * (5 - lv); i++) {
    const n = 5 - lv, gx = (i % n) - (n - 1) / 2, gz = Math.floor(i / n) - (n - 1) / 2;
    const gl = new THREE.Mesh(new THREE.CylinderGeometry(0.05, 0.02, 0.1, 8), m('crystal')); gl.position.set(8 + gx * 0.11, 1.2 + lv * 0.1, 1.3 + gz * 0.11); R.dynamic.add(gl);
  }
  P.grandPiano(R, 5, 1.1, 0.3);
  for (const [x, z, k] of [[5, 6, 0], [11, 6, 1], [3, 10.2, 0], [13, 10.2, 0], [8, 9, 1]]) P.diningTable(R, x, z, { knock: !!k, candle: k === 0 && x === 5, chairMat: 'mahogany' });
  P.corpse(R, 9.8, 7.6, 0.6, { color: '#2a1e3a' }); P.bloodPool(R, 7.8, 4.4, 2.5, 7); P.bloodWall(R, 15.86, 1.5, 4, -Math.PI / 2, 1.5, 4);
  R.cam('south', [15.4, 4.5, 11.5], [6.5, 0.6, 3.5], 52, { x0: -1, z0: 5.5, x1: 17, z1: 13 });
  R.cam('north', [0.6, 4.5, 0.6], [10, 0.6, 8], 52, { x0: -1, z0: -1, x1: 17, z1: 5.5 });
  R.enemy({ id: 'c1', kind: 'infected', x: 10.5, z: 7.8, ry: 2.5, state: 'eat', seed: 71, type: 'dress' });
  R.enemy({ id: 'c2', kind: 'infected', x: 2.2, z: 4, ry: 1, state: 'idle', seed: 72, type: 'waiter' });
  R.enemy({ id: 'c3', kind: 'infected', x: 13.5, z: 2, ry: -2, state: 'idle', seed: 73, type: 'suit' });
  R.enemy({ id: 'c4', kind: 'infected', x: 6, z: 9.6, ry: 0, state: 'down', seed: 74, type: 'attendee', wake: 'sun' });
  R.item({ id: 'sun', item: 'sun', x: 8, y: 1.18, z: 1.85, label: 'on the champagne table' });
  R.item({ id: 'chAmmo', item: 'ammo', qty: 8, x: 13, y: 0.76, z: 10.2 });
}

// ---------- 6. Kitchen ----------
function kitchen(R) {
  const W = 14, D = 10, H = 3.6;
  shell(R, W, D, H, {
    style: { mat: 'tileWhite', dado: 'tileGreen', dadoH: 1.2, crown: false, base: false },
    floor: 'tileTerracotta', floorUV: 1.5, ceil: 'plasterGrey',
    doors: [
      { id: 'champ', side: 'e', at: 8, w: 1.2, h: 2.4, to: 'champagne', toDoor: 'kitchen', label: 'Champagne Room', mat: 'doorDark' },
      { id: 'service', side: 'w', at: 6.5, w: 1.2, h: 2.4, to: 'service', toDoor: 'kitchen', label: 'Service corridor', mat: 'darkMetal' },
    ],
  });
  R.surface = 'tile';
  P.kitchenCounter(R, 5, 3.6, 6, 0); P.kitchenCounter(R, 5, 6.6, 6, 0);
  P.stove(R, 4, 0.6, 0); P.stove(R, 7, 0.6, 0);
  R.box(12, 0, 0.5, 3, 2.6, 0.9, 'kitchenSteel', { collide: true }); // walk-in freezer
  R.box(12, 0.1, 0.96, 1.2, 2.2, 0.05, 'chrome', { cast: false });
  for (let i = 0; i < 6; i++) { const pot = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.14, 0.2, 12), m('steel')); pot.position.set(2.8 + i * 0.9, 2.3, 5.1); R.dynamic.add(pot); }
  R.box(5, 2.45, 5.1, 6, 0.04, 0.05, 'steel', { cast: false });
  // flickering fluorescent tubes
  for (const [x, z, f] of [[3, 3, null], [7, 5, 'fluoro'], [11, 7, 'fluoro']]) {
    const tube = new THREE.Mesh(new THREE.BoxGeometry(1.2, 0.06, 0.12), lampMat(0xe8f4ff, 2)); tube.position.set(x, H - 0.05, z); R.dynamic.add(tube);
    R.light('point', x, H - 0.3, z, 0xdfeeff, 5, { dist: 8, flicker: f, flickerObjs: [tube] });
  }
  P.corpse(R, 11, 4.2, 2.6, { color: '#3a4a5a' }); P.bloodPool(R, 9.8, 4.6, 2.6, 9); P.bloodWall(R, 13.86, 1.2, 3, -Math.PI / 2, 1.4, 1);
  P.crate(R, 1, 9, 0.7, 0.2, 2); P.crate(R, 2, 9.1, 0.6, 0.5);
  R.cam('a', [0.5, 3.3, 9.5], [8, 0.6, 3.5], 55, { x0: -1, z0: -1, x1: 8, z1: 11 });
  R.cam('b', [13.5, 3.3, 9.5], [5, 0.6, 2.5], 55, { x0: 8, z0: -1, x1: 15, z1: 11 });
  R.enemy({ id: 'k1', kind: 'infected', x: 2.5, z: 5.1, ry: 1.4, state: 'idle', seed: 81, type: 'chef' });
  R.enemy({ id: 'k2', kind: 'infected', x: 9.8, z: 8.5, ry: 3, state: 'eat', seed: 82, type: 'chef' });
  R.enemy({ id: 'k3', kind: 'infected', x: 12, z: 2.2, ry: -2, state: 'idle', seed: 83, type: 'waiter', after: 'secCard' });
  R.item({ id: 'secCard', item: 'secCard', x: 10.6, y: 0.2, z: 4.0, label: 'on the guard' });
  R.item({ id: 'kiNote', item: 'file:chef', x: 6.5, y: 0.93, z: 3.6, label: 'Order slip' });
  R.item({ id: 'kiShells', item: 'shells', qty: 6, x: 3, y: 0.93, z: 6.6 });
  R.item({ id: 'kiHerb', item: 'lagundi', qty: 1, x: 1.2, y: 1.4, z: 9.0 });
}

// ---------- 7. Service Corridor ----------
function service(R) {
  const W = 18, D = 4, H = 3.0;
  shell(R, W, D, H, {
    style: { mat: 'plasterDirty', dado: 'plasterTeal', dadoH: 1.2, crown: false, baseMat: 'darkPaint' },
    floor: 'concrete', floorUV: 2, ceil: 'plasterGrey',
    doors: [
      { id: 'kitchen', side: 'e', at: 2, w: 1.2, h: 2.4, to: 'kitchen', toDoor: 'service', label: 'Kitchen', mat: 'darkMetal' },
      { id: 'staff', side: 's', at: 5, w: 1.1, h: 2.3, to: 'lobby', toDoor: 'staff', label: 'Grand Lobby (staff door)', mat: 'doorDark', unlockHere: true },
      { id: 'security', side: 'w', at: 2, w: 1.1, h: 2.3, to: 'security', toDoor: 'service', label: 'Security Office', mat: 'darkMetal', lock: 'secCard' },
    ],
  });
  R.surface = 'stone';
  for (let x = 0; x < W; x += 1.5) R.cyl(x, H - 0.35, 0.3, 0.07, 0.07, 'rust', { seg: 8 });
  R.box(W / 2, H - 0.36, 0.3, W, 0.12, 0.12, 'rust', { cast: false });
  for (const [x, f] of [[3, null], [9, 'faulty'], [15, null]]) {
    const em = new THREE.Mesh(new THREE.BoxGeometry(0.4, 0.15, 0.1), lampMat(0xff2010, 2)); em.position.set(x, H - 0.2, 3.8); R.dynamic.add(em);
    R.light('point', x, H - 0.4, 3.4, 0xff3020, 3.5, { dist: 7, flicker: f, flickerObjs: [em] });
  }
  R.light('point', 9, 2.4, 2, 0xc8d8ff, 1.2, { dist: 7, flicker: 'fluoro' });
  P.crate(R, 11, 3.3, 0.7, 0.1, 2); P.crate(R, 12, 3.4, 0.6, 0.6);
  R.box(7.5, 0, 0.6, 1.4, 1.0, 0.8, m('whiteCloth'), { collide: true }); // laundry cart
  P.bloodWall(R, 9, 1.2, 0.14, 0, 1.3, 5);
  R.cam('east', [17.6, 2.7, 3.6], [8, 0.8, 1.5], 56, { x0: 8, z0: -1, x1: 19, z1: 5 });
  R.cam('west', [0.5, 2.7, 3.6], [9, 0.8, 1.5], 56, { x0: -1, z0: -1, x1: 8, z1: 5 });
  R.enemy({ id: 's1', kind: 'infected', x: 9.5, z: 2.2, ry: 1.5, state: 'idle', seed: 91, type: 'guard' });
  R.enemy({ id: 's2', kind: 'runner', x: 3, z: 1.3, ry: 1.6, state: 'idle', seed: 92, type: 'bellhop', after: 'secCard' });
  R.item({ id: 'svBand', item: 'bandage', qty: 1, x: 7.5, y: 1.02, z: 0.6 });
}

// ---------- 8. Security Office (safe room) ----------
function security(R) {
  const W = 7, D = 6, H = 3.0;
  shell(R, W, D, H, {
    style: { mat: 'plasterGrey', dado: 'darkPaint', dadoH: 1.0, crown: false },
    floor: 'concrete', floorUV: 2, ceil: 'plasterGrey',
    doors: [{ id: 'service', side: 'e', at: 4, w: 1.1, h: 2.3, to: 'service', toDoor: 'security', label: 'Service corridor', mat: 'darkMetal' }],
  });
  // wall of CCTV monitors showing noise
  const c = document.createElement('canvas'); c.width = 128; c.height = 96; { const x0 = c.getContext('2d'); x0.fillStyle = '#223'; x0.fillRect(0, 0, 128, 96); }
  const tex = new THREE.CanvasTexture(c); tex.colorSpace = THREE.SRGBColorSpace;
  const scr = new THREE.MeshStandardMaterial({ color: 0, emissive: 0xffffff, emissiveMap: tex, emissiveIntensity: 1.2 });
  for (let i = 0; i < 6; i++) { const s = new THREE.Mesh(new THREE.PlaneGeometry(0.85, 0.62), scr); s.position.set(1.3 + (i % 3) * 0.95, 1.5 + Math.floor(i / 3) * 0.72, 0.18); R.dynamic.add(s); R.box(1.3 + (i % 3) * 0.95, 1.17 + Math.floor(i / 3) * 0.72, 0.1, 0.95, 0.68, 0.14, 'darkMetal', { cast: false }); }
  R.onUpdate((dt, t) => {
    if (((t * 15) | 0) % 2) return;
    const ctx = c.getContext('2d'), img = ctx.createImageData(128, 96), d = img.data;
    for (let i = 0; i < d.length; i += 4) { const v = Math.random() * 120 | 0; d[i] = v * 0.8; d[i + 1] = v; d[i + 2] = v * 0.85; d[i + 3] = 255; }
    ctx.putImageData(img, 0, 0); tex.needsUpdate = true;
  });
  R.light('point', 2.3, 1.8, 1.2, 0x9fd0b0, 3, { dist: 5, flicker: 'tv' });
  P.desk(R, 2.3, 1.2, 0, { w: 2.6, top: 'darkMetal', mat: 'darkMetal' });
  P.radioSet(R, 3.2, 0.79, 1.1, -0.2);
  P.luggageTrolley(R, 5.6, 4.7, 1.4);
  R.box(6.5, 0, 1.2, 0.6, 2.1, 1.6, 'darkMetal', { collide: true }); // gun locker
  R.box(6.18, 0.05, 1.2, 0.03, 2.0, 1.5, 'steel', { cast: false });
  P.chair(R, 2.3, 2.2, Math.PI, { mat: 'darkMetal', seat: 'leather' });
  R.light('point', 3.5, 2.7, 3, 0xffe8c8, 3, { dist: 7, flicker: 'faulty' });
  R.interact({ id: 'radio', x: 3.2, z: 2.0, r: 1.0, label: 'Police radio', use: 'save' });
  R.interact({ id: 'box', x: 4.8, z: 4.4, r: 1.2, label: 'Luggage trolley', use: 'box' });
  R.item({ id: 'shotgun', item: 'shotgun', qty: 4, x: 6.0, y: 1.0, z: 1.2, label: 'in the gun locker' });
  R.item({ id: 'seShells', item: 'shells', qty: 8, x: 1.5, y: 0.8, z: 1.1 });
  R.item({ id: 'seLog', item: 'file:secLog', x: 2.8, y: 0.8, z: 1.4, label: 'Security log' });
  R.cam('main', [6.6, 2.7, 5.6], [2.4, 0.8, 1.4], 58, null);
}

// ---------- 9. Café Ilang-Ilang ----------
function cafe(R) {
  const W = 18, D = 12, H = 4;
  shell(R, W, D, H, {
    style: { mat: 'wallCream', dado: 'oak', dadoH: 0.9, crown: 'whitePaint' },
    floor: 'tileWhite', floorUV: 1.4, ceil: 'plaster',
    doors: [
      { id: 'gallery', side: 'n', at: 8, w: 1.8, h: 2.8, to: 'gallery', toDoor: 'cafe', label: 'East Gallery', kind: 'double' },
      { id: 'pool', side: 's', at: 12, w: 1.8, h: 2.8, to: 'pool', toDoor: 'cafe', label: 'Garden terrace', kind: 'double', mat: 'door', lock: 'gateKey' },
    ],
    windows: [
      { side: 's', at: 3, w: 2.4, top: 3.4, sill: 0.5, arched: false, curtains: false }, { side: 's', at: 6.5, w: 2.4, top: 3.4, sill: 0.5, arched: false, curtains: false },
      { side: 's', at: 16, w: 2.4, top: 3.4, sill: 0.5, arched: false, curtains: false },
      { side: 'w', at: 3, w: 2.4, top: 3.4, sill: 0.5, arched: false, curtains: false }, { side: 'w', at: 7, w: 2.4, top: 3.4, sill: 0.5, arched: false, curtains: false },
    ],
  });
  R.surface = 'tile';
  // buffet stations with heat lamps
  for (const [x, z, ry] of [[4, 1.2, 0], [9, 1.2, 0], [16.8, 4, -Math.PI / 2], [16.8, 8, -Math.PI / 2]]) {
    P.counter(R, x, z, 3.2, ry, { front: 'oak', top: 'kitchenSteel', h: 0.95, d: 0.8 });
    const tray = new THREE.Mesh(new THREE.BoxGeometry(2.8, 0.06, 0.5), m('chrome')); tray.position.set(x, 0.99, z); tray.rotation.y = ry; R.dynamic.add(tray);
    for (let i = -1; i <= 1; i++) {
      const hx = x + Math.cos(ry) * i, hz = z - Math.sin(ry) * i;
      const lamp = new THREE.Mesh(new THREE.ConeGeometry(0.16, 0.22, 10, 1, true), lampMat(0xff5a1a, 1.6)); lamp.position.set(hx, 1.9, hz); R.dynamic.add(lamp);
    }
    R.light('point', x, 1.7, z + (ry ? 0 : 0.3), 0xff6a2a, 3.5, { dist: 4, flicker: x === 9 ? 'faulty' : null });
  }
  R.cyl(9, 0.99, 1.2, 0.5, 0.12, m('chrome'), {}); // ice display
  for (const [x, z, k] of [[3, 5, 0], [6.5, 5.5, 1], [10.5, 5, 0], [3, 9, 1], [7, 9.4, 0], [12, 9, 0]]) P.diningTable(R, x, z, { r: 0.55, knock: !!k, nChairs: 3, setting: true, chairMat: 'oak', candle: false });
  R.box(13.5, 0, 6.5, 0.9, 0.9, 0.6, 'kitchenSteel', { ry: 0.7, collide: true }); // overturned dessert cart
  P.pottedPalm(R, 1, 11, 1); P.pottedPalm(R, 17, 11, 1);
  R.light('point', 9, 3.6, 6, 0xfff0d8, 3, { dist: 12, flicker: 'faulty' });
  R.lightning = R.light('dir', -6, 9, 22, 0xa8b8ff, 0, { target: [9, 0, 4], shadow: true, shadowExtent: 16 });
  P.bloodPool(R, 6, 7.4, 2, 2); P.corpse(R, 14.5, 3, 0.3, { color: '#e0d6bc' });
  R.cam('sw', [0.6, 3.7, 11.4], [10, 0.6, 3.5], 54, { x0: -1, z0: -1, x1: 9.5, z1: 13 });
  R.cam('ne', [17.4, 3.7, 0.6], [8, 0.6, 8], 54, { x0: 9.5, z0: -1, x1: 19, z1: 13 });
  R.enemy({ id: 'f1', kind: 'infected', x: 10.5, z: 3, ry: 0, state: 'idle', seed: 101, type: 'waiter' });
  R.enemy({ id: 'f2', kind: 'runner', x: 14, z: 10, ry: -2.5, state: 'idle', seed: 102, type: 'tourist' });
  R.enemy({ id: 'f3', kind: 'infected', x: 3.5, z: 7.2, ry: 2, state: 'eat', seed: 103, type: 'chef' });
  R.enemy({ id: 'f4', kind: 'infected', x: 15.5, z: 1.8, ry: -2, state: 'idle', seed: 104, type: 'dress', after: 'sea' });
  R.item({ id: 'sea', item: 'sea', x: 9, y: 1.12, z: 1.2, label: 'on the seafood ice' });
  R.item({ id: 'cfAmmo', item: 'ammo', qty: 12, x: 4, y: 0.99, z: 1.2 });
  R.item({ id: 'cfAid', item: 'bandage', qty: 1, x: 16.8, y: 0.99, z: 8 });
}

// ---------- 10. Mezzanine – Heritage Archive ----------
function mezz(R) {
  const W = 14, D = 10, H = 4;
  shell(R, W, D, H, {
    style: { mat: 'damask', dado: 'panelWall', dadoH: 1.2, crown: 'whitePaint' },
    floor: 'oak', floorUV: 1.6, ceil: 'whitePaint',
    doors: [{ id: 'lobby', side: 's', at: 2.2, w: 1.8, h: 3, to: 'lobby', toDoor: 'mezz', label: 'Stairs down to the Grand Lobby', kind: 'double' }],
    windows: [{ side: 'n', at: 4, w: 1.4, top: 3.3, sill: 1.0 }, { side: 'n', at: 10, w: 1.4, top: 3.3, sill: 1.0 }],
  });
  R.surface = 'wood';
  P.rug(R, 7, 5.5, 8, 5, 'carpetBlue');
  // display cases along the walls with photographs of the hotel's history
  for (const [x, z] of [[4, 5], [7, 5], [10, 5]]) {
    R.box(x, 0, z, 1.6, 0.9, 0.8, 'mahogany', { collide: true });
    const gl = new THREE.Mesh(new THREE.BoxGeometry(1.5, 0.5, 0.7), m('glass')); gl.position.set(x, 1.15, z); R.dynamic.add(gl);
    for (let i = 0; i < 3; i++) R.box(x - 0.5 + i * 0.5, 0.91, z, 0.34, 0.01, 0.26, 'paper', { cast: false });
  }
  for (const [x, s] of [[3, 11], [6, 12], [9, 13]]) P.frame(R, x, 2.1, 9.85, Math.PI, s, 0.9, 0.7);
  P.frame(R, 13.85, 2.1, 5, -Math.PI / 2, 14, 1.2, 0.9);
  P.plaque(R, 13.84, 1.35, 5, -Math.PI / 2, 'OPENING DAY · 4 JULY 1912', { w: 1.5, h: 0.16, size: 30 });
  P.bookshelf(R, 0.3, 5, 3.6, Math.PI / 2, 2.6);
  // the cornerstone case with the combination lock
  R.box(12, 0, 1.2, 1.0, 1.1, 0.8, 'marbleGreen', { collide: true });
  const gl = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.5, 0.7), m('glass')); gl.position.set(12, 1.36, 1.2); R.dynamic.add(gl);
  R.box(12, 1.1, 1.66, 0.4, 0.14, 0.03, 'brass', { cast: false });
  R.interact({ id: 'case', x: 12, z: 2.2, r: 1.0, label: 'Cornerstone case', use: 'case' });
  P.desk(R, 3.5, 1.4, 0.2, {}); P.deskLamp(R, 3, 0.8, 1.3, 0, { intensity: 2.2, flicker: 'faulty' });
  P.chandelier(R, 7, H - 0.4, 5, { scale: 0.8, intensity: 4, dist: 10 });
  P.wallSconce(R, 13.85, 2.6, 7.5, -Math.PI / 2, { intensity: 1.5 });
  R.cam('se', [13.5, 3.6, 9.5], [5, 0.7, 2.5], 54, { x0: 6, z0: -1, x1: 15, z1: 11 });
  R.cam('nw', [0.5, 3.6, 0.5], [9, 0.7, 7], 54, { x0: -1, z0: -1, x1: 6, z1: 11 });
  R.enemy({ id: 'm1', kind: 'infected', x: 9, z: 7.8, ry: 2.5, state: 'idle', seed: 111, type: 'attendee' });
  R.enemy({ id: 'm2', kind: 'infected', x: 2, z: 3, ry: 1, state: 'eat', seed: 112, type: 'suit' });
  R.item({ id: 'arNote', item: 'file:archivist', x: 3.7, y: 0.8, z: 1.4, label: 'Archivist\'s note' });
  R.item({ id: 'arAmmo', item: 'ammo', qty: 10, x: 10, y: 0.92, z: 5 });
  R.item({ id: 'arHerb', item: 'lagundi', qty: 1, x: 0.6, y: 0.02, z: 8.8 });
}

// ---------- 11. The MacArthur Suite (fifth floor) ----------
function suite(R) {
  const W = 18, D = 12, H = 3.8;
  shell(R, W, D, H, {
    style: { mat: 'wallCream', dado: 'panelWall', dadoH: 1.0, crown: 'whitePaint' },
    floor: 'teak', floorUV: 1.6, ceil: 'whitePaint',
    doors: [{ id: 'lift', side: 's', at: 3, w: 1.4, h: 2.5, to: 'lobby', toDoor: 'lift', label: 'Private lift (down)', kind: 'elevator' }],
    windows: [{ side: 'n', at: 3, w: 1.6, top: 3.2, sill: 0.6, lit: false }, { side: 'n', at: 7, w: 1.6, top: 3.2, sill: 0.6 }, { side: 'n', at: 11, w: 1.6, top: 3.2, sill: 0.6 }, { side: 'n', at: 15, w: 1.6, top: 3.2, sill: 0.6 }],
  });
  R.surface = 'wood';
  P.rug(R, 6, 6, 7, 5, 'carpetRed');
  // capiz-shell lattice screen dividing the bedroom
  const capiz = new THREE.MeshStandardMaterial({ color: 0xf4ecd8, emissive: 0xffd9a0, emissiveIntensity: 0.35, transparent: true, opacity: 0.85, roughness: 0.3 });
  for (let i = 0; i < 6; i++) for (let j = 0; j < 4; j++) { const p = new THREE.Mesh(new THREE.PlaneGeometry(0.4, 0.5), capiz); p.position.set(12, 0.55 + j * 0.56, 1.5 + i * 0.6 + (j % 2) * 0.02); p.rotation.y = Math.PI / 2; R.dynamic.add(p); }
  R.box(12, 0, 3.0, 0.12, 2.8, 3.8, 'darkwood', { collide: true }).visible = false;
  R.box(12, 0, 6.5, 0.15, 2.8, 0.15, 'darkwood', { collide: true }); R.box(12, 2.75, 3.0, 0.15, 0.1, 3.8, 'darkwood');
  P.bed(R, 15.5, 3, 0);
  P.sofa(R, 6, 8.5, Math.PI, { w: 2.4 }); P.armchair(R, 3.6, 6, Math.PI / 2); P.armchair(R, 8.4, 6, -Math.PI / 2); P.coffeeTable(R, 6, 6.2, 0, { top: 'mahogany' });
  P.desk(R, 3.5, 1.5, 0, { w: 1.8 }); P.deskLamp(R, 2.8, 0.8, 1.3, 0.2, { intensity: 2.5 });
  P.bookshelf(R, 0.3, 8.5, 3.4, Math.PI / 2, 2.8);
  P.frame(R, 9, 2.1, 11.85, Math.PI, 15, 1.0, 1.25); P.frame(R, 17.85, 2.1, 9, -Math.PI / 2, 16, 0.9, 1.1);
  P.floorLamp(R, 9.5, 9.5, { intensity: 2.5 }); P.floorLamp(R, 1.2, 11, { off: true });
  P.chandelier(R, 6, H - 0.4, 6, { scale: 0.7, intensity: 3, dist: 9, flicker: 'faulty' });
  R.lightning = R.light('dir', 9, 10, -18, 0xa8b8ff, 0, { target: [9, 0, 6], shadow: true, shadowExtent: 14 });
  R.light('point', 15, 2.5, 8, 0xffb070, 1.4, { dist: 6 });
  P.bloodPool(R, 4.5, 3, 1.4, 4);
  R.cam('west', [0.6, 3.4, 11.4], [8, 0.6, 3.5], 55, { x0: -1, z0: -1, x1: 9.5, z1: 13 });
  R.cam('east', [17.4, 3.4, 11.4], [9.5, 0.6, 3.5], 55, { x0: 9.5, z0: -1, x1: 19, z1: 13 });
  R.item({ id: 'pavKey', item: 'pavKey', x: 3.9, y: 0.8, z: 1.4, label: 'on the desk' });
  R.item({ id: 'suJournal', item: 'file:aranas', x: 3.1, y: 0.8, z: 1.6, label: 'Journal' });
  R.item({ id: 'suAid', item: 'aidkit', qty: 1, x: 15.5, y: 0.7, z: 4.2 });
  R.item({ id: 'suShells', item: 'shells', qty: 8, x: 6, y: 0.46, z: 6.2 });
}

// ---------- 12. Fiesta Pavilion (boss) ----------
function pavilion(R) {
  const W = 28, D = 20, H = 9;
  shell(R, W, D, H, {
    style: { mat: 'wallRed', dado: 'panelWall', dadoH: 1.4, crown: 'gold' },
    floor: 'carpetBall', floorUV: 3.5, ceil: false,
    doors: [{ id: 'gallery', side: 'w', at: 10, w: 2.4, h: 3.2, to: 'gallery', toDoor: 'pav', label: 'East Gallery', kind: 'double' }],
  });
  R.surface = 'carpet';
  P.coffers(R, 0, 0, W, D, H, 3.5, 'gold');
  // stage and the summit banner
  R.box(25.5, 0, 10, 5, 0.9, 14, 'mahogany', { collide: true });
  P.plaque(R, 27.84, 5.2, 10, -Math.PI / 2, 'HALCYON BIOLOGICS · PACIFIC SUMMIT', { w: 10, h: 1.2, bg: '#0c1a2a', fg: '#9fd0ff', size: 58, border: false });
  for (const z of [4, 16]) R.light('spot', 22, 7, z, 0x9fd0ff, 30, { target: [26, 1, 10], angle: 0.5, dist: 20 });
  // banquet tables shoved to the walls
  for (const [x, z] of [[4, 2.5], [10, 2.5], [16, 2.5], [4, 17.5], [10, 17.5], [16, 17.5]]) P.diningTable(R, x, z, { r: 0.9, knock: (x + z) % 3 < 1, candle: false, nChairs: 4 });
  // the three great chandeliers; the middle one can be shot down
  R.chandeliers = [];
  for (const x of [8, 14, 20]) { const c = P.chandelier(R, x, H - 1.2, 10, { scale: 2, intensity: x === 14 ? 70 : 45, dist: 22, flicker: x === 20 ? 'faulty' : null }); c.x = x; c.z = 10; R.chandeliers.push(c); }
  for (let i = 0; i < 4; i++) { P.bloodPool(R, 6 + i * 5, 8 + (i % 2) * 4, 3, i + 2); }
  P.corpse(R, 12, 6, 0.2, { color: '#2e3a4e' }); P.corpse(R, 18, 13, 2.2, { color: '#1a1a20' }); P.corpse(R, 6, 14, 1.1, { color: '#2a1e3a' });
  R.cam('wide', [1.2, 7.2, 19.2], [15, 0.6, 8], 55, { x0: -1, z0: -1, x1: 14, z1: 21 }, { follow: 0.5 });
  R.cam('stage', [26.8, 7.2, 0.8], [12, 0.6, 12], 55, { x0: 14, z0: -1, x1: 29, z1: 21 }, { follow: 0.5 });
  R.item({ id: 'pvAmmo', item: 'ammo', qty: 15, x: 4, y: 0.76, z: 2.5 });
  R.item({ id: 'pvShells', item: 'shells', qty: 6, x: 16, y: 0.76, z: 17.5 });
}

// ---------- 13. Garden Terrace, pool and the seawall ----------
function pool(R) {
  R.surface = 'wet';
  const W = 30, D = 24;
  R.floor(-4, -1, 34, 28, 'paving', { uv: 2.5 });
  // hotel wall behind (north)
  R.wall(-4, 0, 34, 0, 9, { mat: 'stucco', base: false, uv: 3 }, [{ at: 22, w: 1.8, h: 2.8 }]);
  addDoor(R, W, D, { id: 'cafe', side: 'n', at: 18, w: 1.8, h: 2.8, to: 'cafe', toDoor: 'pool', label: 'Café Ilang-Ilang', kind: 'double' });
  for (let i = 0; i < 8; i++) { const g = new THREE.Mesh(new THREE.PlaneGeometry(2.2, 2.8), new THREE.MeshStandardMaterial({ map: T.windowNight(false, i % 3 === 0).map, emissive: 0xffffff, emissiveMap: T.windowNight(false, i % 3 === 0).map, emissiveIntensity: 0.8, transparent: true })); g.position.set(-2 + i * 3.6 + (i > 4 ? 2 : 0), 2, 0.14); R.dynamic.add(g); }
  // the pool
  R.box(13, -0.02, 10, 14.6, 0.32, 0.3, 'marbleWhite'); R.box(13, -0.02, 16, 14.6, 0.32, 0.3, 'marbleWhite');
  R.box(5.85, -0.02, 13, 0.3, 0.32, 6.3, 'marbleWhite'); R.box(20.15, -0.02, 13, 0.3, 0.32, 6.3, 'marbleWhite');
  const water = new THREE.Mesh(new THREE.PlaneGeometry(14, 5.7, 40, 16), m('water')); water.rotation.x = -Math.PI / 2; water.position.set(13, -0.12, 13); water.receiveShadow = true; R.dynamic.add(water);
  R.water = water;
  R.light('point', 13, -0.6, 13, 0x2aa0c8, 18, { dist: 10, decay: 1.5, flicker: 'pool' });
  R.collide(5.7, 9.8, 20.3, 16.2, 0.2);
  R.poolRect = { x0: 6, z0: 10.2, x1: 20, z1: 15.8 };
  R.onUpdate((dt, t) => { const p = water.geometry.attributes.position; for (let i = 0; i < p.count; i++) { const x = p.getX(i), y = p.getY(i); p.setZ(i, Math.sin(x * 2 + t * 2.2) * 0.03 + Math.cos(y * 3 + t * 1.7) * 0.03); } p.needsUpdate = true; water.geometry.computeVertexNormals(); });
  // loungers, umbrellas, palms, lamps
  for (let i = 0; i < 5; i++) { R.box(7.5 + i * 2.6, 0, 7.6, 0.8, 0.35, 1.9, 'whitePaint', { ry: 0.1 * (i % 2), collide: true }); }
  for (const [x, z] of [[2, 4], [2, 20], [27, 4], [27, 20], [24, 12]]) P.palmTree(R, x, z, 6 + (x % 3));
  for (const [x, z, f] of [[4, 9, null], [22.5, 9, 'faulty'], [4, 18, null], [22.5, 18, null]]) P.lampPost(R, x, z, { flicker: f, intensity: 12 });
  // seawall with its gate, and Manila Bay beyond
  R.box(W / 2 - 2, 0, 22.5, W + 8, 1.1, 0.6, 'stoneBlock', { collide: true });
  P.railing(R, -4, 22.2, 13, 22.2, 1.9, 'darkMetal'); P.railing(R, 17, 22.2, 34, 22.2, 1.9, 'darkMetal');
  R.box(15, 0, 22.5, 3.6, 0.04, 0.6, 'stoneBlock');
  R.gate = P.doorLeaf(R, 15, 22.4, 0, 3.4, 2.2, { double: true, mat: 'rust', frame: 'darkMetal' });
  R.collide(13, 22.2, 17, 22.8, 2);
  R.interact({ id: 'seagate', x: 15, z: 21.2, r: 1.5, label: 'Seawall gate', use: 'seagate' });
  const sea = new THREE.Mesh(new THREE.PlaneGeometry(120, 60, 1, 1), m('sea')); sea.rotation.x = -Math.PI / 2; sea.position.set(15, -1.2, 54); R.dynamic.add(sea);
  R.boat = P.boat(R, 18, 30, Math.PI * 0.95);
  R.boat.g.visible = false;
  R.collide(-3, 0, -2, 24, 3); R.collide(32, 0, 33, 24, 3);
  R.light('dir', 20, 25, 40, 0x5a6a90, 0.5, { target: [14, 0, 10], shadow: true, shadowExtent: 20 });
  R.cam('north', [3, 5.4, 1.4], [15, 0, 14], 54, { x0: -5, z0: -5, x1: 35, z1: 12.5 }, { follow: 0.45 });
  R.cam('south', [28.5, 4.8, 13], [13, 0.8, 21.5], 52, { x0: -5, z0: 12.5, x1: 35, z1: 30 }, { follow: 0.45 });
  R.item({ id: 'plAmmo', item: 'ammo', qty: 10, x: 25, y: 0.02, z: 7 });
}

export const ROOMS = {
  drive: { name: 'Hotel Driveway', sub: 'One Rizal Park, Manila', build: drive, outdoor: true, drone: 'dread', rain: 'out', amb: [0x5a6a90, 0x1a1410, 0.7], fog: [0x0a0e16, 0.018], exposure: 1.1, map: { f: 'G', r: [17, 50, 51, 74] } },
  lobby: { name: 'Grand Lobby', sub: 'Ground floor, heritage wing', build: lobby, drone: 'grand', rain: 'in', amb: [0x6a6a80, 0x2a1a10, 0.42], fog: [0x0a0806, 0.02], exposure: 1.15, map: { f: 'G', r: [16, 40, 52, 50] } },
  taproom: { name: 'The Tap Room', sub: 'Safe room', build: taproom, safe: true, drone: 'safe', rain: 'in', amb: [0x806a50, 0x201008, 0.5], fog: [0x0a0604, 0.02], exposure: 1.15, map: { f: 'G', r: [5, 41, 16, 49] } },
  gallery: { name: 'East Gallery', sub: 'Ground floor', build: gallery, drone: 'grand', rain: 'in', amb: [0x6a5a60, 0x1a0e0a, 0.36], fog: [0x080604, 0.025], exposure: 1.2, map: { f: 'G', r: [52, 42.5, 74, 47.5] } },
  champagne: { name: 'The Champagne Room', sub: 'Ground floor', build: champagne, drone: 'dread', rain: 'in', amb: [0x6a5a50, 0x1a0a08, 0.36], fog: [0x0a0604, 0.022], exposure: 1.15, map: { f: 'G', r: [58, 30.5, 74, 42.5] } },
  kitchen: { name: 'Main Kitchen', sub: 'Back of house', build: kitchen, drone: 'service', rain: 'off', amb: [0x6a7a80, 0x101010, 0.3], fog: [0x060808, 0.03], exposure: 1.2, map: { f: 'G', r: [44, 30.5, 58, 40.5] } },
  service: { name: 'Service Corridor', sub: 'Back of house', build: service, drone: 'service', rain: 'off', amb: [0x5a4a4a, 0x0a0606, 0.28], fog: [0x080404, 0.035], exposure: 1.25, map: { f: 'G', r: [26, 35, 44, 39] } },
  security: { name: 'Security Office', sub: 'Safe room', build: security, safe: true, drone: 'safe', rain: 'off', amb: [0x6a7a70, 0x101010, 0.45], fog: [0x060806, 0.02], exposure: 1.2, map: { f: 'G', r: [19, 33, 26, 39] } },
  cafe: { name: 'Café Ilang-Ilang', sub: 'Ground floor, facing the bay', build: cafe, drone: 'dread', rain: 'in', amb: [0x6a7088, 0x14100c, 0.4], fog: [0x080a0e, 0.02], exposure: 1.15, map: { f: 'G', r: [58, 47.5, 76, 59.5] } },
  mezz: { name: 'Heritage Archive', sub: 'Mezzanine', build: mezz, drone: 'grand', rain: 'in', amb: [0x6a6070, 0x1a100a, 0.38], fog: [0x080606, 0.022], exposure: 1.2, map: { f: 'M', r: [36, 30, 50, 40] } },
  suite: { name: 'The MacArthur Suite', sub: 'Fifth floor', build: suite, drone: 'suite', rain: 'in', amb: [0x707a90, 0x1a1008, 0.42], fog: [0x080808, 0.02], exposure: 1.15, map: { f: '5', r: [20, 30, 38, 42] } },
  pavilion: { name: 'Fiesta Pavilion', sub: 'The gala', build: pavilion, drone: 'boss', rain: 'in', amb: [0x6a6478, 0x2a1210, 0.6], fog: [0x080606, 0.016], exposure: 1.2, map: { f: 'G', r: [74, 35, 102, 55] } },
  pool: { name: 'Garden Terrace', sub: 'The seawall, Manila Bay', build: pool, outdoor: true, drone: 'dread', rain: 'out', amb: [0x5a6a90, 0x10141a, 0.65], fog: [0x0a0e16, 0.02], exposure: 1.1, map: { f: 'G', r: [52, 59.5, 82, 83] } },
};

export function buildRoom(id) {
  const def = ROOMS[id];
  const R = new Room({ ...def, id });
  def.build(R);
  return R.finish();
}
