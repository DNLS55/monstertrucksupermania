// Photo → 3D head.
// A face-mesh model (MediaPipe Face Landmarker, run on this device, once per photo) finds 468 points of the face in 3D.
// Those points, textured with the photo itself, become the front of the racer's head; skull, hair, ears and neck are
// added around it in colours sampled from the same photo. The points are cached, so the model only runs for new photos.
import * as THREE from 'three';
import { FACE_TRIS } from './facetris.js';
import { store } from './platform.js';

const OVAL = [10, 338, 297, 332, 284, 251, 389, 356, 454, 323, 361, 288, 397, 365, 379, 378, 400, 377, 152, 148, 176, 149, 150, 136, 172, 58, 132, 93, 234, 127, 162, 21, 54, 103, 67, 109];
const VERSION = 1;
const MODEL_URL = 'https://storage.googleapis.com/mediapipe-models/face_landmarker/face_landmarker/float16/1/face_landmarker.task';

// ---------- detection (lazy: the 14 MB engine is only loaded when a photo has not been seen before)
let engine = null;
function landmarker() {
  if (!engine) engine = (async () => {
    const base = new URL('../vendor/mediapipe/', import.meta.url).href;
    const { FaceLandmarker } = await import('../vendor/mediapipe/vision_bundle.mjs');
    // the model ships with the TV and Mac apps; where a web host cannot serve it, it comes from Google's public model store
    let res = await fetch(base + 'face_landmarker.task').catch(() => null);
    if (!res || !res.ok) res = await fetch(MODEL_URL);
    if (!res.ok) throw new Error('face model ' + res.status);
    const model = new Uint8Array(await res.arrayBuffer());
    return FaceLandmarker.createFromOptions(
      { wasmLoaderPath: base + 'vision_wasm_internal.js', wasmBinaryPath: base + 'vision_wasm_internal.wasm' },
      { baseOptions: { modelAssetBuffer: model, delegate: 'CPU' }, runningMode: 'IMAGE', numFaces: 1, minFaceDetectionConfidence: 0.4 });
  })().catch((e) => { console.warn('face mesh unavailable', e); return null; });
  return engine;
}

function hash(s) { let h = 2166136261; for (let i = 0; i < s.length; i++) { h ^= s.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0).toString(36) + s.length.toString(36); }

/** Cached face points for a photo, or undefined if this photo has not been analysed yet (null: no face in it). */
export function cachedFace(src) {
  const c = store.get('face3d.' + hash(src), undefined);
  return c && c.v === VERSION ? c.p : undefined;
}

/** Finds the face in a photo (an <img>). Returns 478×3 normalised numbers, or null. */
export async function detectFace(img, src) {
  const hit = cachedFace(src); if (hit !== undefined) return hit;
  const lm = await landmarker(); if (!lm) return null;
  let p = null;
  try {
    const r = lm.detect(img);
    if (r.faceLandmarks && r.faceLandmarks.length) p = r.faceLandmarks[0].slice(0, 468).flatMap((q) => [+q.x.toFixed(4), +q.y.toFixed(4), +q.z.toFixed(4)]);
  } catch (e) { console.warn('face mesh', e); return null; }
  store.set('face3d.' + hash(src), { v: VERSION, p });
  return p;
}

// ---------- colours from the photo
function sampler(img) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const c = document.createElement('canvas'); c.width = W; c.height = H; const g = c.getContext('2d', { willReadFrequently: true });
  g.drawImage(img, 0, 0); const d = g.getImageData(0, 0, W, H).data;
  return (nx, ny, r = 0.012) => { // average of a small square around a normalised point; null outside the photo
    const cx = nx * W, cy = ny * H, rr = Math.max(1, r * W);
    if (cx < 0 || cy < 0 || cx >= W || cy >= H) return null;
    let n = 0, R = 0, G = 0, B = 0;
    for (let y = Math.max(0, cy - rr | 0); y <= Math.min(H - 1, cy + rr); y++) for (let x = Math.max(0, cx - rr | 0); x <= Math.min(W - 1, cx + rr); x++) { const i = (y * W + x) * 4; R += d[i]; G += d[i + 1]; B += d[i + 2]; n++; }
    return [R / n, G / n, B / n];
  };
}
const dist = (a, b) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);
const median = (list) => [0, 1, 2].map((k) => list.map((c) => c[k]).sort((a, b) => a - b)[list.length >> 1]);
const toColor = (c) => new THREE.Color().setRGB(c[0] / 255, c[1] / 255, c[2] / 255, THREE.SRGBColorSpace);

function analyse(img, p) {
  const at = sampler(img); const pt = (i) => [p[i * 3], p[i * 3 + 1]];
  const skin = median([50, 280, 151, 36, 266].map((i) => at(...pt(i), 0.015)).filter(Boolean));
  const top = pt(10), chin = pt(152), fh = Math.hypot(top[0] - chin[0], top[1] - chin[1]);
  const ux = (top[0] - chin[0]) / fh, uy = (top[1] - chin[1]) / fh; // "up" along the face, in photo coordinates
  const L = pt(234), R = pt(454), fw = Math.hypot(R[0] - L[0], R[1] - L[1]);
  // hair: pixels just above the forehead and at the temples that clearly differ from the skin
  const hairS = [];
  for (let k = 0.04; k < 0.31; k += 0.045) for (const s of [-0.24, 0, 0.24]) { const c = at(top[0] + ux * fh * k - uy * fw * s, top[1] + uy * fh * k + ux * fw * s, 0.01); if (c) hairS.push(c); }
  for (const i of [54, 284, 103, 332, 21, 251]) { const q = pt(i); for (const k of [0.03, 0.07, 0.11]) { const c = at(q[0] + ux * fh * k, q[1] + uy * fh * k, 0.01); if (c) hairS.push(c); } }
  const strong = hairS.filter((c) => dist(c, skin) > 75), differs = hairS.filter((c) => dist(c, skin) > 50);
  const bald = hairS.length >= 8 && differs.length < 2;
  let hair = strong.length >= 2 ? median(strong) : differs.length >= 3 ? median(differs) : bald ? skin.map((v) => v * 0.82) : [38, 28, 22];
  // long hair: hair-coloured pixels beside the temples, beside the jaw and below the chin line, on both sides
  const side = (sx, temple, jaw, low) => {
    const probes = [[pt(temple), 0.1, 0], [pt(jaw), 0.16, 0.04], [pt(low), 0.22, 0.14]];
    let n = 0, ok = 0;
    for (const [q, out, down] of probes) { const c = at(q[0] + sx * fw * out, q[1] + fh * down, 0.012); if (!c) continue; n++; const dh = dist(c, hair), ds = dist(c, skin); if (dh < 95 && ds > 60 && dh < ds * 0.6) ok++; }
    return n >= 2 && ok === n;
  };
  const longHair = !bald && side(-1, 127, 172, 150) && side(1, 356, 397, 379);
  return { skin: toColor(skin), hair: toColor(hair), longHair };
}

// ---------- geometry
function pointInPoly(x, y, poly) {
  let inside = false;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > y) !== (yj > y) && x < (xj - xi) * (y - yi) / (yj - yi) + xi) inside = !inside;
  }
  return inside;
}

/** Face points in a head-aligned frame: x to the racer's left (viewer's right), y up, z out of the face; cheek width = 1. */
function alignedPoints(img, p) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height;
  const v = (i) => new THREE.Vector3(p[i * 3] * W, -p[i * 3 + 1] * H, -p[i * 3 + 2] * W);
  const L = v(234), R = v(454), o = L.clone().add(R).multiplyScalar(0.5);
  const x = R.clone().sub(L); const s = 1 / x.length(); x.normalize();
  const y = v(10).sub(v(152)); y.sub(x.clone().multiplyScalar(y.dot(x))).normalize();
  const z = new THREE.Vector3().crossVectors(x, y);
  const out = new Float32Array(468 * 3);
  for (let i = 0; i < 468; i++) { const q = v(i).sub(o); out[i * 3] = q.dot(x) * s; out[i * 3 + 1] = q.dot(y) * s; out[i * 3 + 2] = q.dot(z) * s; }
  // keep the depth within friendly cartoon proportions (some photos come out flat or very deep)
  const nose = out[4 * 3 + 2], want = 0.72; const k = nose > 0.2 ? Math.min(1.4, Math.max(0.75, want / nose)) : 1;
  for (let i = 0; i < 468; i++) out[i * 3 + 2] *= k;
  return out;
}

function faceGeometry(P, p) {
  const g = new THREE.BufferGeometry();
  g.setAttribute('position', new THREE.BufferAttribute(P, 3));
  const uv = new Float32Array(468 * 2); for (let i = 0; i < 468; i++) { uv[i * 2] = p[i * 3]; uv[i * 2 + 1] = 1 - p[i * 3 + 1]; }
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2));
  const idx = Array.from(FACE_TRIS);
  g.setIndex(idx); g.computeVertexNormals();
  // make sure the triangles face outwards (the nose tip's normal must point forward)
  if (g.attributes.normal.getZ(4) < 0) { for (let i = 0; i < idx.length; i += 3) [idx[i + 1], idx[i + 2]] = [idx[i + 2], idx[i + 1]]; g.setIndex(idx); g.computeVertexNormals(); }
  return g;
}

/** Depth of the face surface under (x, y), or -Infinity. Triangle bounds are kept so most triangles are skipped at once. */
function faceDepth(P, x, y, box) {
  let best = -Infinity;
  for (let t = 0, b = 0; t < FACE_TRIS.length; t += 3, b += 4) {
    if (x < box[b] || x > box[b + 1] || y < box[b + 2] || y > box[b + 3]) continue;
    const a = FACE_TRIS[t] * 3, b1 = FACE_TRIS[t + 1] * 3, c = FACE_TRIS[t + 2] * 3;
    const x0 = P[a], y0 = P[a + 1], x1 = P[b1], y1 = P[b1 + 1], x2 = P[c], y2 = P[c + 1];
    const d = (y1 - y2) * (x0 - x2) + (x2 - x1) * (y0 - y2); if (Math.abs(d) < 1e-9) continue;
    const l0 = ((y1 - y2) * (x - x2) + (x2 - x1) * (y - y2)) / d, l1 = ((y2 - y0) * (x - x2) + (x0 - x2) * (y - y2)) / d, l2 = 1 - l0 - l1;
    if (l0 < -1e-4 || l1 < -1e-4 || l2 < -1e-4) continue;
    const z = l0 * P[a + 2] + l1 * P[b1 + 2] + l2 * P[c + 2]; if (z > best) best = z;
  }
  return best;
}
function triBoxes(P) {
  const box = new Float32Array(FACE_TRIS.length / 3 * 4);
  for (let t = 0, b = 0; t < FACE_TRIS.length; t += 3, b += 4) {
    const xs = [0, 1, 2].map((k) => P[FACE_TRIS[t + k] * 3]), ys = [0, 1, 2].map((k) => P[FACE_TRIS[t + k] * 3 + 1]);
    box[b] = Math.min(...xs); box[b + 1] = Math.max(...xs); box[b + 2] = Math.min(...ys); box[b + 3] = Math.max(...ys);
  }
  return box;
}

function colored(geo, col) { // non-indexed copy with a flat vertex colour
  const g = geo.index ? geo.toNonIndexed() : geo; g.deleteAttribute('uv');
  const c = new Float32Array(g.attributes.position.count * 3); for (let i = 0; i < c.length; i += 3) { c[i] = col.r; c[i + 1] = col.g; c[i + 2] = col.b; }
  g.setAttribute('color', new THREE.BufferAttribute(c, 3)); return g;
}
function merge(list) {
  const n = list.reduce((s, g) => s + g.attributes.position.count, 0);
  const out = new THREE.BufferGeometry();
  for (const name of ['position', 'normal', 'color']) {
    const arr = new Float32Array(n * 3); let o = 0;
    for (const g of list) { arr.set(g.attributes[name].array, o); o += g.attributes[name].array.length; }
    out.setAttribute(name, new THREE.BufferAttribute(arr, 3));
  }
  return out;
}

function skullGeometry(P, look) {
  // an egg-shaped skull behind the face; where it would poke through the face it is pressed in behind it
  const C = new THREE.Vector3(0, 0.24, -0.12), A = new THREE.Vector3(0.6, 0.74, 0.72);
  const g = new THREE.SphereGeometry(1, 64, 44);
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  const oval = OVAL.map((i) => [P[i * 3], P[i * 3 + 1], P[i * 3 + 2]]); const box = triBoxes(P);
  const hairline = (z, x) => (z > 0.1 ? 0.5 - Math.abs(x) * 0.25 : 0.5 + (z - 0.1) * 1.05) ; // lower towards the nape
  const tmp = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    let x = pos.getX(i) * A.x + C.x, y = pos.getY(i) * A.y + C.y, z = pos.getZ(i) * A.z + C.z;
    if (y > 0.45) { const k = (y - 0.45) * 0.12; x *= 1 + k; z += k * 0.2; } // a little hair volume on top
    if (z > -0.1) {
      const fz = faceDepth(P, x, y, box);
      if (fz > -Infinity) z = Math.min(z, fz - 0.035);
      else { // just outside the face: recede smoothly towards its edge so no jagged lip shows
        let bd = Infinity, bz = 0; for (const [ox, oy, oz] of oval) { const d = Math.hypot(x - ox, y - oy); if (d < bd) { bd = d; bz = oz; } }
        if (bd < 0.3 && !pointInPoly(x, y, oval)) z = Math.min(z, bz - 0.07 + bd * 0.75);
      }
    }
    pos.setXYZ(i, x, y, z);
    // colour: hair above the hairline (and everywhere behind for long hair), skin below
    const h = look.longHair && (z < -0.05 || Math.abs(x) > 0.42) ? -2 : hairline(z, x);
    const t = THREE.MathUtils.smoothstep(y, h - 0.05, h + 0.05);
    tmp.copy(look.skin).lerp(look.hair, t);
    col[i * 3] = tmp.r; col[i * 3 + 1] = tmp.g; col[i * 3 + 2] = tmp.b;
  }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3)); g.computeVertexNormals();
  const parts = [g.toNonIndexed()]; parts[0].deleteAttribute('uv');
  // ears (hidden under long hair)
  if (!look.longHair) for (const s of [-1, 1]) {
    const e = new THREE.SphereGeometry(0.13, 12, 10); e.scale(0.55, 1.15, 0.9); e.rotateY(s * 0.35); e.translate(s * 0.57, 0.08, -0.08);
    parts.push(colored(e, look.skin));
  }
  // neck
  parts.push(colored(new THREE.CylinderGeometry(0.2, 0.23, 0.5, 16).translate(0, -0.68, -0.14), look.skin.clone().multiplyScalar(0.9)));
  // long hair falls behind the shoulders
  if (look.longHair) {
    const lh = new THREE.CylinderGeometry(0.55, 0.72, 1.15, 28, 1, true, Math.PI * 0.4, Math.PI * 1.2); lh.translate(0, -0.36, -0.14);
    const back = colored(lh, look.hair.clone().multiplyScalar(0.92));
    const inner = back.clone(); const ip = inner.attributes.position.array; // double-sided without a second material
    for (let i = 0; i < ip.length; i += 9) { for (let k = 0; k < 3; k++) { const t = ip[i + 3 + k]; ip[i + 3 + k] = ip[i + 6 + k]; ip[i + 6 + k] = t; } }
    inner.computeVertexNormals();
    parts.push(back, inner);
  }
  return merge(parts);
}

/**
 * Builds the 3D head for a photo with known face points. Returns a Group whose origin is the middle of the head
 * (between the ears), about 1 unit wide; or null if there is no face.
 */
export function buildFaceHead(img, p) {
  if (!p) return null;
  const P = alignedPoints(img, p), look = analyse(img, p);
  const tex = new THREE.CanvasTexture(toCanvas(img)); tex.colorSpace = THREE.SRGBColorSpace; tex.anisotropy = 4;
  const face = new THREE.Mesh(faceGeometry(P, p), new THREE.MeshStandardMaterial({ map: tex, roughness: 0.72, emissive: '#ffffff', emissiveMap: tex, emissiveIntensity: 0.12, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 }));
  const skull = new THREE.Mesh(skullGeometry(P, look), new THREE.MeshStandardMaterial({ vertexColors: true, roughness: 0.82 }));
  const g = new THREE.Group(); g.add(face, skull);
  g.userData.look = look;
  return g;
}

function toCanvas(img) {
  const W = img.naturalWidth || img.width, H = img.naturalHeight || img.height, k = Math.min(1, 512 / Math.max(W, H));
  const c = document.createElement('canvas'); c.width = Math.round(W * k); c.height = Math.round(H * k);
  c.getContext('2d').drawImage(img, 0, 0, c.width, c.height); return c;
}
