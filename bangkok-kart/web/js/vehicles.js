// Vehicles: Bangkok rides built from simple shapes, each with its own handling.
// Every builder returns { g, wheels: [{ g, steer }], seat: y, cam, legs?, lights }.
import * as THREE from 'three';
import { signTexture } from './tex.js';
import { buildDriver } from './driver.js';
import { bake } from './bake.js';

export const VEHICLES = [
  { id: 'kart', name: 'Go-kart', th: 'โกคาร์ท', stats: { speed: 1.0, accel: 1.0, handling: 1.0, weight: 1.0 }, sound: 'kart' },
  { id: 'tuktuk', name: 'Tuk-tuk', th: 'ตุ๊กตุ๊ก', stats: { speed: 0.97, accel: 1.08, handling: 1.05, weight: 0.9 }, sound: 'tuktuk' },
  { id: 'etuktuk', name: 'e-Tuk-tuk', th: 'ตุ๊กตุ๊กไฟฟ้า', stats: { speed: 0.98, accel: 1.15, handling: 1.0, weight: 0.9 }, sound: 'electric' },
  { id: 'taxi', name: 'Taxi', th: 'แท็กซี่', stats: { speed: 1.04, accel: 0.9, handling: 0.93, weight: 1.3 }, sound: 'car' },
  { id: 'songthaew', name: 'Songthaew', th: 'สองแถว', stats: { speed: 1.03, accel: 0.88, handling: 0.9, weight: 1.4 }, sound: 'truck' },
  { id: 'motorbike', name: 'Motorbike taxi', th: 'วินมอเตอร์ไซค์', stats: { speed: 1.02, accel: 1.1, handling: 1.12, weight: 0.7 }, sound: 'bike' },
  { id: 'elephant', name: 'Elephant', th: 'ช้าง', stats: { speed: 0.99, accel: 0.88, handling: 0.9, weight: 1.8 }, sound: 'elephant' },
  { id: 'horse', name: 'Horse', th: 'ม้า', stats: { speed: 1.0, accel: 1.12, handling: 1.08, weight: 0.9 }, sound: 'horse' },
  { id: 'cart', name: 'Food cart', th: 'รถเข็น', stats: { speed: 0.96, accel: 1.06, handling: 1.15, weight: 0.8 }, sound: 'cart' },
];
export const VEHICLE_IDS = VEHICLES.map((v) => v.id);
export const vehicleById = (id) => VEHICLES.find((v) => v.id === id) || VEHICLES[0];

// ---------- shared parts
const M = {};
function mats(color) {
  const key = color;
  if (M[key]) return M[key];
  return (M[key] = {
    paint: new THREE.MeshPhysicalMaterial({ color, roughness: 0.22, metalness: 0.3, clearcoat: 1, clearcoatRoughness: 0.08, envMapIntensity: 1.3 }),
    cloth: new THREE.MeshStandardMaterial({ color, roughness: 0.75 }),
  });
}
const dark = new THREE.MeshStandardMaterial({ color: '#23262b', roughness: 0.55 });
const black = new THREE.MeshStandardMaterial({ color: '#121316', roughness: 0.8 });
const chrome = new THREE.MeshStandardMaterial({ color: '#e8e8e8', roughness: 0.12, metalness: 1 });
const white = new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.35 });
const glass = new THREE.MeshPhysicalMaterial({ color: '#1b2a3a', roughness: 0.05, metalness: 0.2, clearcoat: 1, envMapIntensity: 2 });
const lampOn = new THREE.MeshStandardMaterial({ color: '#fff7d6', emissive: '#fff2c4', emissiveIntensity: 2 });
const tailOn = new THREE.MeshStandardMaterial({ color: '#ff3040', emissive: '#ff2030', emissiveIntensity: 1.6 });

function box(w, h, d, mat, x, y, z, parent) { const m = new THREE.Mesh(new THREE.BoxGeometry(w, h, d), mat); m.position.set(x, y, z); parent.add(m); return m; }
function rbox(w, h, d, r, mat, x, y, z, parent) { // rounded box
  const sh = new THREE.Shape(); const hw = w / 2 - r, hd = d / 2 - r;
  sh.moveTo(-hw, -d / 2); sh.lineTo(hw, -d / 2); sh.quadraticCurveTo(w / 2, -d / 2, w / 2, -hd); sh.lineTo(w / 2, hd); sh.quadraticCurveTo(w / 2, d / 2, hw, d / 2);
  sh.lineTo(-hw, d / 2); sh.quadraticCurveTo(-w / 2, d / 2, -w / 2, hd); sh.lineTo(-w / 2, -hd); sh.quadraticCurveTo(-w / 2, -d / 2, -hw, -d / 2);
  const g = new THREE.ExtrudeGeometry(sh, { depth: h - 0.1, bevelEnabled: true, bevelThickness: 0.05, bevelSize: 0.05, bevelSegments: 2, curveSegments: 6 }).rotateX(Math.PI / 2).translate(0, h / 2 - 0.05, 0);
  const m = new THREE.Mesh(g, mat); m.position.set(x, y, z); parent.add(m); return m;
}
function cyl(rt, rb, h, mat, x, y, z, parent, seg = 12) { const m = new THREE.Mesh(new THREE.CylinderGeometry(rt, rb, h, seg), mat); m.position.set(x, y, z); parent.add(m); return m; }
function wheel(parent, x, z, r = 0.36, w = 0.32, steer = false) {
  const wg = new THREE.Group();
  wg.add(new THREE.Mesh(new THREE.CylinderGeometry(r, r, w, 20).rotateZ(Math.PI / 2), dark));
  wg.add(new THREE.Mesh(new THREE.CylinderGeometry(r * 0.55, r * 0.55, w + 0.02, 10).rotateZ(Math.PI / 2), chrome));
  wg.position.set(x, r, z); parent.add(wg); return { g: wg, steer };
}
function headlights(g, xs, y, z) {
  for (const x of xs) { const l = new THREE.Mesh(new THREE.CircleGeometry(0.13, 12), lampOn); l.position.set(x, y, z); g.add(l); }
}
function taillights(g, xs, y, z) {
  for (const x of xs) { const l = new THREE.Mesh(new THREE.PlaneGeometry(0.22, 0.12), tailOn); l.position.set(x, y, z); l.rotation.y = Math.PI; g.add(l); }
}

// ---------- vehicles
// Real Bangkok liveries: the racer's own colour shows on their shirt, the pennant and the photo tag.
export const LIVERY = {
  tuktuk: { body: '#1c4fc4', roof: '#ffc914', trim: '#ffc914' },   // the classic blue tuk-tuk with a yellow canopy
  taxi: { upper: '#ffd200', lower: '#1f9a48' },                    // yellow-green: the owner-driven taxi
  songthaew: { body: '#c8102e' },                                  // the red songthaew ("rot daeng")
  motorbike: { body: '#b3122a', vest: '#ff7b00' },                 // a red step-through with the orange win vest
  elephant: { cloth: '#b3122a' },                                  // red and gold ceremonial cloth
};
function kart(color) {
  const g = new THREE.Group(); const { paint } = mats(color);
  const sh = new THREE.Shape(); const w = 0.75, l = 1.25, r = 0.38;
  sh.moveTo(-w + r, -l); sh.lineTo(w - r, -l); sh.quadraticCurveTo(w, -l, w, -l + r); sh.lineTo(w, l - r); sh.quadraticCurveTo(w, l, w - r * 1.6, l + 0.12); sh.lineTo(-w + r * 1.6, l + 0.12); sh.quadraticCurveTo(-w, l, -w, l - r); sh.lineTo(-w, -l + r); sh.quadraticCurveTo(-w, -l, -w + r, -l);
  const body = new THREE.Mesh(new THREE.ExtrudeGeometry(sh, { depth: 0.32, bevelEnabled: true, bevelThickness: 0.12, bevelSize: 0.1, bevelSegments: 3, curveSegments: 8 }).rotateX(Math.PI / 2), paint);
  body.position.y = 0.62; g.add(body);
  const nose = new THREE.Mesh(new THREE.SphereGeometry(0.5, 16, 10).scale(1.2, 0.55, 1.1), paint); nose.position.set(0, 0.5, 1.15); g.add(nose);
  box(1.7, 0.22, 0.3, white, 0, 0.34, 1.55, g);
  const seat = box(0.85, 0.6, 0.25, dark, 0, 0.95, -0.55, g); seat.rotation.x = -0.25;
  const sw = new THREE.Mesh(new THREE.TorusGeometry(0.22, 0.05, 8, 16), dark); sw.position.set(0, 1.08, 0.38); sw.rotation.x = -1.0; g.add(sw);
  box(0.9, 0.45, 0.5, dark, 0, 0.68, -1.25, g);
  for (const x of [-0.3, 0.3]) { const e = cyl(0.1, 0.13, 0.45, chrome, x, 0.78, -1.55, g, 10); e.rotation.x = Math.PI / 2; }
  box(1.7, 0.08, 0.42, paint, 0, 1.28, -1.35, g);
  for (const x of [-0.55, 0.55]) box(0.06, 0.45, 0.2, dark, x, 1.05, -1.35, g);
  const wheels = [wheel(g, -0.86, 0.95, 0.36, 0.34, true), wheel(g, 0.86, 0.95, 0.36, 0.34, true), wheel(g, -0.9, -0.95, 0.41, 0.38), wheel(g, 0.9, -0.95, 0.41, 0.38)];
  headlights(g, [-0.35, 0.35], 0.55, 1.62);
  return { g, wheels, seat: [0, 0.95, -0.45], cam: { back: 6.4, up: 2.7 } };
}

function tuktuk(color, electric = false) {
  const g = new THREE.Group(); const { paint } = mats(electric ? color : LIVERY.tuktuk.body); const cloth = mats(LIVERY.tuktuk.roof).cloth;
  const bodyMat = electric ? new THREE.MeshPhysicalMaterial({ color: '#f4f7fb', roughness: 0.25, clearcoat: 1 }) : paint;
  // front cab (narrow) and rear passenger tub (wide)
  rbox(0.9, 0.7, 1.1, 0.25, bodyMat, 0, 0.55, 0.95, g);
  rbox(1.6, 0.75, 1.5, 0.3, bodyMat, 0, 0.55, -0.55, g);
  box(1.4, 0.35, 0.6, dark, 0, 1.05, -0.75, g); // bench
  box(1.4, 0.6, 0.12, dark, 0, 1.35, -1.05, g); // backrest
  // pillars and canopy roof
  // the canopy sits high enough for a big bobble head underneath
  const up = 0.95;
  for (const [x, z] of [[-0.7, -1.25], [0.7, -1.25], [-0.42, 0.55], [0.42, 0.55]]) cyl(0.035, 0.035, 1.5 + up, chrome, x, 1.65 + up / 2, z, g, 6);
  const roofMat = electric ? new THREE.MeshStandardMaterial({ color: '#16335c', roughness: 0.25, metalness: 0.5 }) : cloth;
  const roof = new THREE.Mesh(new THREE.CylinderGeometry(1.2, 1.2, 2.2, 18, 1, false, -0.62, 1.24).rotateX(Math.PI / 2).rotateZ(Math.PI / 2), roofMat);
  roof.scale.set(0.75, 0.32, 1); roof.position.set(0, 2.05 + up, -0.3); roof.rotation.y = Math.PI / 2; g.add(roof);
  roof.userData.canopy = true;
  const roofTop = box(1.65, 0.08, 2.3, roofMat, 0, 2.38 + up, -0.3, g); roofTop.userData.canopy = true;
  if (electric) { // solar roof and glowing trim
    box(1.5, 0.02, 2.0, new THREE.MeshStandardMaterial({ color: '#0d1b3d', metalness: 0.6, roughness: 0.2 }), 0, 2.43 + up, -0.3, g).userData.canopy = true;
    const trim = new THREE.MeshStandardMaterial({ color: '#43e7ff', emissive: '#22d3ff', emissiveIntensity: 1.6 });
    box(1.62, 0.06, 1.5, trim, 0, 0.62, -0.55, g); box(0.92, 0.06, 1.1, trim, 0, 0.62, 0.95, g);
    box(0.5, 0.25, 0.04, paint, 0, 1.0, 1.51, g); // colour badge on the nose
  } else {
    // fringe and chrome flourish typical of Bangkok tuk-tuks
    for (let i = -3; i <= 3; i++) box(0.04, 0.16, 0.04, chrome, i * 0.22, 1.95 + up, 0.8, g).userData.canopy = true;
    box(1.0, 0.12, 0.06, chrome, 0, 0.92, 1.5, g);
    const trim = mats(LIVERY.tuktuk.trim).paint; // yellow waist stripe around the tub and the cab
    for (const s of [-1, 1]) { box(0.04, 0.1, 1.3, trim, s * 0.82, 0.78, -0.55, g); box(0.04, 0.1, 0.9, trim, s * 0.47, 0.78, 0.95, g); }
    box(1.42, 0.1, 0.04, trim, 0, 0.78, -1.32, g);
  }
  // handlebar
  box(0.9, 0.05, 0.05, chrome, 0, 1.35, 0.95, g);
  const wheels = [wheel(g, 0, 1.25, 0.3, 0.22, true), wheel(g, -0.72, -0.85, 0.33, 0.26), wheel(g, 0.72, -0.85, 0.33, 0.26)];
  headlights(g, [0], 0.95, 1.52); taillights(g, [-0.6, 0.6], 0.7, -1.31);
  return { g, wheels, seat: [0, 0.95, 0.75], cam: { back: 7, up: 3.1 } };
}

function taxi() {
  const g = new THREE.Group(); const { paint } = mats(LIVERY.taxi.upper);
  const lower = mats(LIVERY.taxi.lower).paint;
  rbox(1.8, 0.55, 3.9, 0.35, lower, 0, 0.35, 0, g);
  rbox(1.8, 0.35, 3.9, 0.35, paint, 0, 0.88, 0, g);
  rbox(1.6, 0.62, 2.0, 0.3, glass, 0, 1.28, -0.25, g);
  rbox(1.62, 0.1, 1.8, 0.3, paint, 0, 1.62, -0.3, g);
  const signT = signTexture('TAXI-METER', { bg: '#1b1b1b', fg: '#ff4040', border: '#ff4040', w: 256, h: 64 });
  const sign = new THREE.Mesh(new THREE.BoxGeometry(0.9, 0.22, 0.3), new THREE.MeshStandardMaterial({ map: signT, emissive: '#ffffff', emissiveMap: signT, emissiveIntensity: 0.8 }));
  sign.position.set(0, 1.8, -0.95); g.add(sign); // behind the driver's head
  const wheels = [wheel(g, -0.85, 1.25, 0.36, 0.3, true), wheel(g, 0.85, 1.25, 0.36, 0.3, true), wheel(g, -0.85, -1.25, 0.36, 0.3), wheel(g, 0.85, -1.25, 0.36, 0.3)];
  headlights(g, [-0.6, 0.6], 0.75, 1.97); taillights(g, [-0.65, 0.65], 0.85, -1.97);
  return { g, wheels, seat: [0, 0.9, -0.2], cam: { back: 7.6, up: 3.2 }, headOnly: true };
}

function songthaew() {
  const g = new THREE.Group(); const { paint } = mats(LIVERY.songthaew.body);
  rbox(1.9, 0.9, 1.6, 0.25, paint, 0, 0.45, 1.25, g); // cab
  rbox(1.7, 0.55, 1.2, 0.2, glass, 0, 1.38, 1.35, g);
  box(1.95, 0.25, 2.7, paint, 0, 0.6, -0.9, g); // bed
  for (const s of [-1, 1]) { box(0.08, 1.1, 2.6, paint, s * 0.95, 1.3, -0.9, g); box(0.45, 0.35, 2.4, dark, s * 0.6, 0.9, -0.9, g); }
  box(2.0, 0.1, 3.0, paint, 0, 1.95, -0.75, g); // roof
  for (let i = 0; i < 5; i++) box(1.8, 0.05, 0.05, chrome, 0, 2.06, -2 + i * 0.6, g); // roof rack
  const wheels = [wheel(g, -0.9, 1.3, 0.4, 0.32, true), wheel(g, 0.9, 1.3, 0.4, 0.32, true), wheel(g, -0.9, -1.4, 0.4, 0.32), wheel(g, 0.9, -1.4, 0.4, 0.32)];
  headlights(g, [-0.65, 0.65], 0.75, 2.07); taillights(g, [-0.8, 0.8], 0.7, -2.26);
  return { g, wheels, seat: [0, 0.95, 1.2], cam: { back: 8, up: 3.4 }, headOnly: true };
}

function motorbike() {
  const g = new THREE.Group(); const { paint } = mats(LIVERY.motorbike.body);
  rbox(0.4, 0.45, 1.5, 0.15, paint, 0, 0.55, 0.05, g);
  box(0.45, 0.2, 0.8, black, 0, 0.88, -0.35, g); // seat
  const fork = cyl(0.04, 0.04, 1.0, chrome, 0, 0.75, 0.78, g, 6); fork.rotation.x = -0.35;
  box(0.9, 0.05, 0.05, chrome, 0, 1.25, 0.6, g);
  rbox(0.5, 0.3, 0.3, 0.1, paint, 0, 0.95, 0.85, g);
  const ex = cyl(0.06, 0.07, 0.7, chrome, 0.22, 0.4, -0.55, g, 8); ex.rotation.x = Math.PI / 2;
  const wheels = [wheel(g, 0, 0.95, 0.38, 0.14, true), wheel(g, 0, -0.85, 0.38, 0.16)];
  headlights(g, [0], 1.0, 1.01); taillights(g, [0], 0.9, -0.76);
  return { g, wheels, seat: [0, 1.0, -0.35], cam: { back: 6.4, up: 2.8 }, vest: LIVERY.motorbike.vest, lean: 0.35, flagAt: [0.16, -0.72, 0.9] };
}

function legsGeo(len, r) { return new THREE.CylinderGeometry(r, r * 0.85, len, 8).translate(0, -len / 2, 0); }

function elephant() {
  const g = new THREE.Group(); const { cloth } = mats(LIVERY.elephant.cloth);
  const skin = new THREE.MeshStandardMaterial({ color: '#8e8a8a', roughness: 0.95 });
  const pink = new THREE.MeshStandardMaterial({ color: '#d99aa5', roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.SphereGeometry(1, 20, 14).scale(1.05, 0.95, 1.55), skin); body.position.set(0, 2.15, -0.1); g.add(body);
  const head = new THREE.Mesh(new THREE.SphereGeometry(0.72, 18, 12), skin); head.position.set(0, 2.6, 1.45); g.add(head);
  for (const s of [-1, 1]) {
    const ear = new THREE.Mesh(new THREE.CircleGeometry(0.62, 16), skin); ear.position.set(s * 0.68, 2.6, 1.2); ear.rotation.y = s * 1.1; ear.material.side = THREE.DoubleSide; g.add(ear);
    const inner = new THREE.Mesh(new THREE.CircleGeometry(0.42, 14), pink); inner.position.set(s * 0.7, 2.6, 1.23); inner.rotation.y = s * 1.1 + Math.PI; g.add(inner);
    const tusk = new THREE.Mesh(new THREE.ConeGeometry(0.07, 0.6, 8), white); tusk.position.set(s * 0.28, 2.05, 1.95); tusk.rotation.x = 1.9; g.add(tusk);
    const eye = new THREE.Mesh(new THREE.SphereGeometry(0.07, 8, 6), black); eye.position.set(s * 0.36, 2.8, 2.05); g.add(eye);
  }
  const trunk = new THREE.Mesh(new THREE.TubeGeometry(new THREE.CatmullRomCurve3([new THREE.Vector3(0, 2.4, 1.95), new THREE.Vector3(0, 1.7, 2.35), new THREE.Vector3(0, 0.9, 2.3), new THREE.Vector3(0, 0.6, 2.55)]), 16, 0.17, 8), skin);
  g.add(trunk);
  // howdah (seat) with a coloured cloth
  box(1.9, 0.08, 2.0, cloth, 0, 3.0, -0.2, g);
  for (const s of [-1, 1]) box(0.06, 0.9, 1.9, cloth, s * 0.96, 2.55, -0.2, g);
  box(1.2, 0.35, 1.0, new THREE.MeshStandardMaterial({ color: '#c9a227', roughness: 0.4, metalness: 0.6 }), 0, 3.2, -0.3, g);
  const tail = cyl(0.04, 0.02, 0.9, skin, 0, 1.8, -1.65, g, 6); tail.rotation.x = 0.4;
  const legs = [];
  for (const [x, z, ph] of [[-0.55, 0.75, 0], [0.55, 0.75, Math.PI], [-0.55, -0.9, Math.PI], [0.55, -0.9, 0]]) {
    const leg = new THREE.Mesh(legsGeo(1.6, 0.3), skin); leg.position.set(x, 1.65, z); g.add(leg); legs.push({ m: leg, ph, amp: 0.45 });
  }
  return { g, wheels: [], seat: [0, 3.3, -0.3], cam: { back: 9.5, up: 5.2 }, legs, gait: 0.55, bob: 0.08 };
}

function horse(color) {
  const g = new THREE.Group(); const { cloth } = mats(color);
  const coat = new THREE.MeshStandardMaterial({ color: '#8a5a33', roughness: 0.8 });
  const mane = new THREE.MeshStandardMaterial({ color: '#2b1d14', roughness: 0.9 });
  const body = new THREE.Mesh(new THREE.CapsuleGeometry(0.42, 1.3, 6, 12).rotateX(Math.PI / 2), coat); body.position.set(0, 1.45, 0); g.add(body);
  const neck = new THREE.Mesh(new THREE.CapsuleGeometry(0.22, 0.7, 4, 8), coat); neck.position.set(0, 1.95, 0.95); neck.rotation.x = 0.6; g.add(neck);
  const head = new THREE.Mesh(new THREE.BoxGeometry(0.32, 0.32, 0.75), coat); head.position.set(0, 2.25, 1.35); head.rotation.x = 0.5; g.add(head);
  box(0.08, 0.5, 0.7, mane, 0, 2.15, 0.85, g).rotation.x = 0.6;
  for (const s of [-1, 1]) { const ear = new THREE.Mesh(new THREE.ConeGeometry(0.06, 0.2, 6), coat); ear.position.set(s * 0.1, 2.52, 1.2); g.add(ear); }
  const tail = new THREE.Mesh(new THREE.CapsuleGeometry(0.08, 0.6, 3, 6), mane); tail.position.set(0, 1.4, -1.05); tail.rotation.x = -0.6; g.add(tail);
  box(0.95, 0.1, 0.8, cloth, 0, 1.86, -0.05, g); // saddle cloth
  box(0.5, 0.12, 0.55, black, 0, 1.95, -0.05, g);
  const legs = [];
  for (const [x, z, ph] of [[-0.22, 0.55, 0], [0.22, 0.55, 0.6], [-0.22, -0.55, Math.PI], [0.22, -0.55, Math.PI + 0.6]]) {
    const leg = new THREE.Mesh(legsGeo(1.15, 0.09), coat); leg.position.set(x, 1.2, z); g.add(leg); legs.push({ m: leg, ph, amp: 0.7 });
  }
  return { g, wheels: [], seat: [0, 2.0, -0.05], cam: { back: 7.2, up: 3.5 }, legs, gait: 1.0, bob: 0.12, flagAt: [0.22, -0.6, 1.8] };
}

function cart(color) {
  const g = new THREE.Group(); const { cloth } = mats(color);
  const wood = new THREE.MeshStandardMaterial({ color: '#b07a45', roughness: 0.7 });
  box(1.4, 0.9, 1.7, wood, 0, 1.0, 0.2, g);
  box(1.3, 0.45, 1.5, new THREE.MeshPhysicalMaterial({ color: '#ffffff', transmission: 0, transparent: true, opacity: 0.35, roughness: 0.05 }), 0, 1.7, 0.2, g);
  for (let i = 0; i < 6; i++) { const f = new THREE.Mesh(new THREE.SphereGeometry(0.1, 8, 6), new THREE.MeshStandardMaterial({ color: ['#ff9f1c', '#e63946', '#ffd23f', '#7cb518'][i % 4], roughness: 0.6 })); f.position.set(-0.45 + (i % 3) * 0.45, 1.6, -0.2 + (i >> 1 & 1) * 0.6); g.add(f); }
  cyl(0.03, 0.03, 1.8, chrome, 0, 2.6, 0.2, g, 6);
  const umb = new THREE.Mesh(new THREE.ConeGeometry(1.5, 0.6, 12, 1, true), cloth); umb.material.side = THREE.DoubleSide; umb.position.set(0, 3.55, 0.2); g.add(umb);
  const stripes = new THREE.Mesh(new THREE.ConeGeometry(1.51, 0.61, 12, 1, true, 0, Math.PI / 6), white); stripes.material = white.clone(); stripes.material.side = THREE.DoubleSide; stripes.position.copy(umb.position); g.add(stripes);
  const wheels = [wheel(g, -0.78, 0.2, 0.5, 0.08), wheel(g, 0.78, 0.2, 0.5, 0.08), wheel(g, 0, 1.25, 0.2, 0.1, true)];
  box(0.6, 0.1, 0.5, black, 0, 1.15, -1.0, g); // saddle at the back
  return { g, wheels, seat: [0, 1.05, -1.0], cam: { back: 7.4, up: 3.6 } };
}

const BUILDERS = { kart, tuktuk, etuktuk: (c) => tuktuk(c, true), taxi, songthaew, motorbike, elephant, horse, cart };

/** Vehicle + 3D driver. Returns the model object the Kart class drives. char may be null (thumbnails). */
export function buildVehicleModel(vehicleId, color, char) {
  const v = (BUILDERS[vehicleId] || kart)(color);
  const g = v.g; const [sx, sy, sz] = v.seat;
  // the racer's pennant on a whip aerial at the back
  if (v.flag !== false) {
    const top = new THREE.Box3().setFromObject(g).max.y;
    const fx = v.flagAt ? v.flagAt[0] : 0.55, fz = v.flagAt ? v.flagAt[1] : -0.9, fy = v.flagAt ? v.flagAt[2] : top - 0.2;
    cyl(0.02, 0.025, 1.3, chrome, fx, fy + 0.65, fz, g, 5);
    const sh = new THREE.Shape(); sh.moveTo(0, 0); sh.lineTo(0, 0.42); sh.lineTo(-0.8, 0.21); sh.closePath();
    const pen = new THREE.Mesh(new THREE.ShapeGeometry(sh), new THREE.MeshStandardMaterial({ color, roughness: 0.6, side: THREE.DoubleSide, emissive: color, emissiveIntensity: 0.25 }));
    pen.position.set(fx, fy + 0.85, fz); pen.rotation.y = Math.PI / 2; g.add(pen);
  }
  let driver = null;
  if (char) {
    driver = buildDriver(char, { headOnly: v.headOnly, vest: v.vest });
    driver.group.position.set(sx, sy + 0.86, sz); g.add(driver.group);
  }
  // night: headlight beam on the road
  const beam = new THREE.Mesh(new THREE.PlaneGeometry(4.5, 9).rotateX(-Math.PI / 2).translate(0, 0.09, 6.5), new THREE.MeshBasicMaterial({ map: beamTexture(), transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, opacity: 0 }));
  beam.renderOrder = 2;
  const blob = new THREE.Mesh(new THREE.PlaneGeometry(2.6, 3.8).rotateX(-Math.PI / 2), new THREE.MeshBasicMaterial({ map: blobTexture(), transparent: true, depthWrite: false, opacity: 0.55 }));
  blob.position.y = 0.04; blob.renderOrder = 1;
  g.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  // merge everything that does not move on its own into a few meshes (fewer draw calls on the TV);
  // wheels other than the steering ones are merged too: a spinning round tyre looks the same standing still
  // a canopy (tuk-tuks) gets its own group: the racer's own camera hides it so the chase view stays clear
  let canopy = null;
  const roofParts = []; g.traverse((o) => { if (o.userData.canopy) roofParts.push(o); });
  if (roofParts.length) { canopy = new THREE.Group(); g.add(canopy); for (const o of roofParts) canopy.attach(o); bake(canopy); }
  const steerWheels = v.wheels.filter((w) => w.steer);
  const keep = [...steerWheels.map((w) => w.g), ...(v.legs || []).map((l) => l.m), driver ? driver.head : null, driver ? driver.neck : null, canopy].filter(Boolean);
  bake(g, keep);
  if (driver) bake(driver.group, [driver.neck]);
  const root = new THREE.Group(); root.add(g); root.add(blob); g.add(beam);
  return { root, body: g, canopy, wheels: steerWheels, driver, head: driver ? driver.head : null, neck: driver ? driver.neck : null, blob, beam, legs: v.legs || null, gait: v.gait || 1, bob: v.bob || 0, lean: v.lean || 0.06, cam: v.cam, vehicle: vehicleId };
}

let _blob, _beam;
function blobTexture() {
  if (_blob) return _blob;
  const c = document.createElement('canvas'); c.width = c.height = 64; const x = c.getContext('2d');
  const gr = x.createRadialGradient(32, 32, 4, 32, 32, 32); gr.addColorStop(0, 'rgba(0,0,0,0.9)'); gr.addColorStop(1, 'rgba(0,0,0,0)');
  x.fillStyle = gr; x.fillRect(0, 0, 64, 64); _blob = new THREE.CanvasTexture(c); return _blob;
}
function beamTexture() { // canvas top = next to the kart, bottom = far ahead
  if (_beam) return _beam;
  const c = document.createElement('canvas'); c.width = 128; c.height = 256; const x = c.getContext('2d');
  x.filter = 'blur(10px)';
  const gr = x.createLinearGradient(0, 0, 0, 256); gr.addColorStop(0, 'rgba(255,238,200,0.95)'); gr.addColorStop(0.45, 'rgba(255,236,196,0.55)'); gr.addColorStop(1, 'rgba(255,236,196,0)');
  x.fillStyle = gr; x.beginPath(); x.moveTo(48, 6); x.lineTo(80, 6); x.lineTo(118, 250); x.lineTo(10, 250); x.closePath(); x.fill();
  _beam = new THREE.CanvasTexture(c); _beam.colorSpace = THREE.SRGBColorSpace; return _beam;
}

// ---------- thumbnails for the selection screen
const thumbs = new Map();
let thumbScene, thumbCam, thumbRT;
export function vehicleThumb(renderer, vehicleId, color, size = 256, char = null) {
  const key = vehicleId + color + size + (char ? char.id + (char.facePts ? '3d' : '') : '');
  if (thumbs.has(key)) return thumbs.get(key);
  const m = buildVehicleModel(vehicleId, color, char); m.blob.visible = false; m.beam.visible = false;
  m.root.rotation.y = 0.12;
  return renderThumb(renderer, m.root, size, key, 1);
}

/** A 3D portrait of a racer (head and shoulders, turned a little), for menus and the podium. */
export function portraitThumb(renderer, char, size = 256) {
  const key = 'p' + char.id + size + (char.facePts ? '3d' : '');
  if (thumbs.has(key)) return thumbs.get(key);
  const d = buildDriver(char, {});
  d.group.rotation.y = -0.32; d.neck.rotation.x = 0.06;
  const wrap = new THREE.Group(); wrap.add(d.group);
  return renderThumb(renderer, wrap, size, key, 0.62, true);
}

function renderThumb(renderer, root, size, key, dist, portrait = false) {
  if (!thumbScene) {
    thumbScene = new THREE.Scene();
    thumbScene.add(new THREE.HemisphereLight('#ffffff', '#8a7f70', 2.2));
    const d = new THREE.DirectionalLight('#ffffff', 2.4); d.position.set(4, 8, 6); thumbScene.add(d);
    thumbCam = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  }
  if (!thumbRT || thumbRT.width !== size) { if (thumbRT) thumbRT.dispose(); thumbRT = new THREE.WebGLRenderTarget(size, size, { samples: 4 }); thumbRT.texture.colorSpace = THREE.SRGBColorSpace; }
  const m = { root };
  thumbScene.add(m.root);
  m.root.updateMatrixWorld(true);
  const bb = new THREE.Box3(); const tmp = new THREE.Box3(); m.root.traverseVisible((o) => { if (o.isMesh && !o.isInstancedMesh) { if (!o.geometry.boundingBox) o.geometry.computeBoundingBox(); bb.union(tmp.copy(o.geometry.boundingBox).applyMatrix4(o.matrixWorld)); } });
  const c = bb.getCenter(new THREE.Vector3()); const r = bb.getSize(new THREE.Vector3()).length() * 0.5;
  if (portrait) { c.y = bb.max.y - 0.78; thumbCam.position.set(c.x + 0.15, c.y + 0.2, c.z + 3.6); }
  else thumbCam.position.set(c.x + r * 1.8 * dist, c.y + r * 0.95 * dist, c.z + r * 2.4 * dist);
  thumbCam.lookAt(c); thumbCam.updateProjectionMatrix();
  const prevRT = renderer.getRenderTarget(), prevScissor = renderer.getScissorTest(), prevClear = renderer.getClearAlpha();
  renderer.setRenderTarget(thumbRT); renderer.setScissorTest(false); renderer.setClearColor(0x000000, 0); renderer.clear(); renderer.render(thumbScene, thumbCam);
  const px = new Uint8Array(size * size * 4); renderer.readRenderTargetPixels(thumbRT, 0, 0, size, size, px);
  renderer.setRenderTarget(prevRT); renderer.setScissorTest(prevScissor); renderer.setClearAlpha(prevClear);
  thumbScene.remove(m.root);
  const cv = document.createElement('canvas'); cv.width = cv.height = size; const g = cv.getContext('2d'); const id = g.createImageData(size, size);
  for (let y = 0; y < size; y++) id.data.set(px.subarray((size - 1 - y) * size * 4, (size - y) * size * 4), y * size * 4);
  g.putImageData(id, 0, 0);
  const url = cv.toDataURL(); thumbs.set(key, url); return url;
}
