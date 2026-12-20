// 3D drivers: a cute racer in a helmet, with the family member's photo (or a mascot) as the face.
// The head sits on a neck pivot so it can look into corners, bob, and react to hits and boosts.
import * as THREE from 'three';
import { buildFaceHead } from './facehead.js';

const R = 0.62;           // helmet radius (big, friendly bobble-head proportions)
const OPEN = 0.64;        // the helmet opening: faces whose normal points within ~50° of forward
const geoCache = {};

function helmetGeometry() {
  if (geoCache.helmet) return geoCache.helmet;
  const g = new THREE.SphereGeometry(R, 40, 28).toNonIndexed();
  const p = g.attributes.position, keep = [];
  for (let i = 0; i < p.count; i += 3) { // drop the triangles of the face opening
    let x = 0, y = 0, z = 0;
    for (let k = 0; k < 3; k++) { x += p.getX(i + k); y += p.getY(i + k); z += p.getZ(i + k); }
    const l = Math.hypot(x, y, z); if ((z / l) * 1 + (y / l) * -0.25 > OPEN) continue;
    keep.push(i);
  }
  // a padded rubber rim around the opening, merged in so it costs no extra draw call;
  // its uv points at the dark trim patch painted into the corner of the helmet texture
  const axis = new THREE.Vector3(0, -0.25, 1); const th = OPEN / axis.length(); axis.normalize();
  const ring = R * Math.sqrt(1 - th * th);
  const rim = new THREE.TorusGeometry(ring, 0.055, 8, 40).toNonIndexed();
  rim.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(new THREE.Vector3(0, 0, 1), axis));
  rim.translate(axis.x * R * th, axis.y * R * th, axis.z * R * th);
  const ruv = rim.attributes.uv; for (let i = 0; i < ruv.count; i++) ruv.setXY(i, 0.985, 0.02);
  const n0 = keep.length * 3, n1 = rim.attributes.position.count;
  const out = new THREE.BufferGeometry();
  for (const [name, a] of Object.entries(g.attributes)) {
    const arr = new Float32Array((n0 + n1) * a.itemSize);
    keep.forEach((i, n) => arr.set(a.array.subarray(i * a.itemSize, (i + 3) * a.itemSize), n * 3 * a.itemSize));
    arr.set(rim.attributes[name].array, n0 * a.itemSize);
    out.setAttribute(name, new THREE.BufferAttribute(arr, a.itemSize));
  }
  return (geoCache.helmet = out);
}

function faceGeometry() {
  if (geoCache.face) return geoCache.face;
  // the front of a slightly smaller sphere, with the photo projected straight on from the front
  const r = R * 0.93;
  const g = new THREE.SphereGeometry(r, 32, 24, Math.PI * 0.05, Math.PI * 0.9, Math.PI * 0.12, Math.PI * 0.8);
  const p = g.attributes.position, uv = g.attributes.uv;
  const k = 0.5 / (r * Math.sin(Math.acos(OPEN)) * 1.02) * 0.9; // the opening shows the photo's central circle
  for (let i = 0; i < p.count; i++) uv.setXY(i, 0.5 + p.getX(i) * k, 0.5 + (p.getY(i) + 0.03) * k);
  return (geoCache.face = g);
}

function helmetTexture(color, name) {
  const c = document.createElement('canvas'); c.width = 512; c.height = 256; const g = c.getContext('2d');
  g.fillStyle = color; g.fillRect(0, 0, 512, 256);
  // racing stripes over the top, front to back (u = 0.25 is the front, 0.75 the back)
  g.fillStyle = 'rgba(255,255,255,0.92)';
  for (const u of [0.25, 0.75]) for (const d of [-22, 14]) g.fillRect(u * 512 + d, 0, 8, 256);
  // a little shine band and the racer's name on the back
  g.fillStyle = 'rgba(255,255,255,0.18)'; g.fillRect(0, 70, 512, 10);
  g.font = 'bold 34px "Baloo 2", Arial, sans-serif'; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.lineWidth = 6; g.strokeStyle = 'rgba(0,0,0,0.55)'; g.fillStyle = '#fff';
  const n = String(name || '').slice(0, 10);
  g.strokeText(n, 384, 118); g.fillText(n, 384, 118);
  g.fillStyle = '#1d1d24'; g.fillRect(496, 240, 16, 16); // trim patch for the rim around the face opening
  const t = new THREE.CanvasTexture(c); t.colorSpace = THREE.SRGBColorSpace; t.anisotropy = 4;
  return t;
}

/**
 * Builds a driver. char: { name, color, faceRaw (canvas) }.
 * Returns { group, head, neck } – add group at the seat; animate neck.rotation and head.
 */
export function buildDriver(char, opts = {}) {
  const color = char.color || '#e63946';
  const group = new THREE.Group();
  const neck = new THREE.Group(); group.add(neck);
  const head = new THREE.Group(); neck.add(head);
  let parts;
  const real = faceHead(char);
  if (real) { // the racer's own head, made in 3D from their photo
    const h = real.clone(); h.scale.setScalar(0.85); head.add(h);
    head.position.y = 0.72; parts = h.children;
  } else { // mascots (and photos without a face): a helmet with the picture in the opening
    const helmet = new THREE.Mesh(helmetGeometry(), new THREE.MeshPhysicalMaterial({ map: helmetTexture(color, char.name), roughness: 0.25, clearcoat: 1, clearcoatRoughness: 0.1, envMapIntensity: 1.2 }));
    head.add(helmet);
    const faceTex = new THREE.CanvasTexture(char.faceRaw || char.face); faceTex.colorSpace = THREE.SRGBColorSpace; faceTex.anisotropy = 4;
    const face = new THREE.Mesh(faceGeometry(), new THREE.MeshStandardMaterial({ map: faceTex, roughness: 0.65 }));
    head.add(face);
    // a smoked visor peak above the face opening
    const visor = new THREE.Mesh(new THREE.SphereGeometry(R * 1.04, 24, 6, Math.PI * 0.12, Math.PI * 0.76, Math.PI * 0.2, Math.PI * 0.1),
      new THREE.MeshPhysicalMaterial({ color: '#1b2a3a', roughness: 0.05, metalness: 0.3, clearcoat: 1, transparent: true, opacity: 0.85, side: THREE.DoubleSide }));
    head.add(visor);
    head.position.y = R * 0.95; // the neck pivot is at the bottom of the head
    parts = [helmet, face, visor];
  }
  if (!opts.headOnly) {
    const shirt = new THREE.MeshStandardMaterial({ color: opts.vest || color, roughness: 0.6 });
    const skin = new THREE.MeshStandardMaterial({ color: '#f1c27d', roughness: 0.7 });
    const glove = new THREE.MeshStandardMaterial({ color: '#fafafa', roughness: 0.5 });
    const torso = new THREE.Mesh(new THREE.CapsuleGeometry(0.34, 0.42, 6, 12), shirt); torso.position.y = -0.5; group.add(torso);
    const collar = new THREE.Mesh(new THREE.CylinderGeometry(0.16, 0.2, 0.18, 12), skin); collar.position.y = -0.04; group.add(collar);
    for (const s of [-1, 1]) {
      const arm = new THREE.Mesh(new THREE.CapsuleGeometry(0.11, 0.42, 4, 8), shirt); arm.position.set(s * 0.33, -0.45, 0.28); arm.rotation.x = 1.15; arm.rotation.z = s * 0.15; group.add(arm);
      const hand = new THREE.Mesh(new THREE.SphereGeometry(0.12, 10, 8), glove); hand.position.set(s * 0.3, -0.56, 0.6); group.add(hand);
    }
  }
  group.traverse((o) => { if (o.isMesh) o.castShadow = true; });
  return { group, neck, head, parts };
}

/** The 3D head made from the racer's photo (built once per racer and shared), or null. */
export function faceHead(char) {
  if (!char || !char.facePts || !char.photoImg) return null;
  if (char._head3d === undefined || char._head3dFor !== char.facePts) { char._head3dFor = char.facePts; try { char._head3d = buildFaceHead(char.photoImg, char.facePts); } catch (e) { console.warn('3D head', e); char._head3d = null; } }
  return char._head3d;
}

/** The raw square face picture for a character (photo crop without the round frame). */
export function rawFace(source, color) {
  const c = document.createElement('canvas'); c.width = c.height = 256; const g = c.getContext('2d');
  g.fillStyle = color || '#f1c27d'; g.fillRect(0, 0, 256, 256);
  if (typeof source === 'function') { g.translate(0, 4); source(g); }
  else if (source) {
    const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height, s = Math.min(w, h);
    g.drawImage(source, (w - s) / 2, (h - s) / 2, s, s, 0, 0, 256, 256);
  }
  return c;
}
