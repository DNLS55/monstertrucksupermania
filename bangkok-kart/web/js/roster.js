// Characters: family members (from photos) and eight original Bangkok mascots.
import { isTV, store } from './platform.js';
import { canvas } from './tex.js';

import { PALETTE } from './palette.js';
import { VEHICLE_IDS } from './vehicles.js';
import { rawFace } from './driver.js';
import { cachedFace, detectFace } from './facehead.js';
const okVeh = (v, d = 'kart') => (VEHICLE_IDS.includes(v) ? v : d);
export { PALETTE };

// Each mascot face is drawn on a 256px canvas, centred, radius ~100.
const MASCOTS = [
  { id: 'chang', name: 'Chang', color: '#8d99ae', draw: elephant, vehicle: 'elephant' },
  { id: 'maew', name: 'Maew', color: '#f4a261', draw: cat, vehicle: 'tuktuk' },
  { id: 'ling', name: 'Ling', color: '#a0522d', draw: monkey, vehicle: 'motorbike' },
  { id: 'tukkae', name: 'Tukkae', color: '#43aa8b', draw: gecko, vehicle: 'etuktuk' },
  { id: 'hanuman', name: 'Lizzy', color: '#6a994e', draw: monitor, vehicle: 'cart' },
  { id: 'nok', name: 'Nok', color: '#4cc9f0', draw: bird, vehicle: 'kart' },
  { id: 'moo', name: 'Moo', color: '#ff8fab', draw: pig, vehicle: 'taxi' },
  { id: 'suea', name: 'Suea', color: '#f77f00', draw: tiger, vehicle: 'horse' },
];

function eyes(g, x1, x2, y, r = 13) {
  for (const x of [x1, x2]) {
    g.fillStyle = '#fff'; g.beginPath(); g.ellipse(x, y, r, r * 1.2, 0, 0, 7); g.fill();
    g.fillStyle = '#1b1b1b'; g.beginPath(); g.arc(x + 2, y + 3, r * 0.6, 0, 7); g.fill();
    g.fillStyle = '#fff'; g.beginPath(); g.arc(x + 5, y - 1, r * 0.22, 0, 7); g.fill();
  }
}
function smile(g, y, w = 30) { g.strokeStyle = '#3a1d1d'; g.lineWidth = 6; g.lineCap = 'round'; g.beginPath(); g.arc(128, y - w * 0.6, w, 0.25 * Math.PI, 0.75 * Math.PI); g.stroke(); }
function cheeks(g, y) { g.fillStyle = 'rgba(255,110,120,0.45)'; for (const x of [78, 178]) { g.beginPath(); g.ellipse(x, y, 16, 10, 0, 0, 7); g.fill(); } }
function head(g, color) { g.fillStyle = color; g.beginPath(); g.arc(128, 136, 88, 0, 7); g.fill(); }

function elephant(g) {
  g.fillStyle = '#9aa5b8'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 82, 128, 46, 62, s * 0.2, 0, 7); g.fill(); }
  g.fillStyle = '#f4b6c2'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 86, 130, 28, 42, s * 0.2, 0, 7); g.fill(); }
  head(g, '#aeb8c9'); eyes(g, 98, 158, 116);
  g.fillStyle = '#aeb8c9'; g.beginPath(); g.moveTo(110, 150); g.quadraticCurveTo(128, 250, 165, 222); g.lineTo(152, 206); g.quadraticCurveTo(138, 210, 146, 150); g.fill();
  cheeks(g, 160);
}
function cat(g) {
  g.fillStyle = '#f4a261'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(128 + s * 40, 70); g.lineTo(128 + s * 88, 22); g.lineTo(128 + s * 86, 104); g.fill(); }
  head(g, '#f4a261'); g.fillStyle = '#fff3e6'; g.beginPath(); g.ellipse(128, 176, 50, 36, 0, 0, 7); g.fill();
  eyes(g, 96, 160, 126); g.fillStyle = '#e76f51'; g.beginPath(); g.moveTo(118, 160); g.lineTo(138, 160); g.lineTo(128, 172); g.fill();
  g.strokeStyle = '#5a3d2b'; g.lineWidth = 3; for (const s of [-1, 1]) for (const d of [-8, 4]) { g.beginPath(); g.moveTo(128 + s * 30, 175 + d / 2); g.lineTo(128 + s * 86, 168 + d); g.stroke(); }
  smile(g, 196, 16);
}
function monkey(g) {
  g.fillStyle = '#8b5a2b'; for (const s of [-1, 1]) { g.beginPath(); g.arc(128 + s * 90, 130, 30, 0, 7); g.fill(); }
  head(g, '#8b5a2b'); g.fillStyle = '#f1d3b3'; g.beginPath(); g.ellipse(128, 150, 66, 62, 0, 0, 7); g.fill();
  eyes(g, 102, 154, 128); smile(g, 196, 24); cheeks(g, 170);
}
function gecko(g) {
  head(g, '#58c48c'); g.fillStyle = '#f9844a'; for (let i = 0; i < 6; i++) { g.beginPath(); g.arc(70 + i * 24, 80 + (i % 2) * 14, 7, 0, 7); g.fill(); }
  eyes(g, 92, 164, 118, 22); smile(g, 200, 40);
}
function monitor(g) { // friendly Lumpini monitor lizard
  head(g, '#6a7f4f'); g.fillStyle = '#e9d8a6'; for (let i = 0; i < 9; i++) { g.beginPath(); g.arc(60 + (i % 3) * 64 + (i / 3 | 0) * 10, 80 + (i / 3 | 0) * 36, 6, 0, 7); g.fill(); }
  eyes(g, 96, 160, 126, 15); g.fillStyle = '#ff5d8f'; g.beginPath(); g.moveTo(128, 196); g.lineTo(122, 232); g.lineTo(128, 224); g.lineTo(134, 232); g.fill(); smile(g, 196, 34);
}
function bird(g) {
  head(g, '#4cc9f0'); g.fillStyle = '#f72585'; g.beginPath(); g.moveTo(110, 52); g.quadraticCurveTo(128, 10, 146, 52); g.fill();
  eyes(g, 98, 158, 124); g.fillStyle = '#ffb703'; g.beginPath(); g.moveTo(108, 158); g.lineTo(148, 158); g.lineTo(128, 190); g.fill(); cheeks(g, 166);
}
function pig(g) {
  g.fillStyle = '#ff8fab'; for (const s of [-1, 1]) { g.beginPath(); g.moveTo(128 + s * 36, 64); g.lineTo(128 + s * 82, 40); g.lineTo(128 + s * 78, 96); g.fill(); }
  head(g, '#ffafcc'); eyes(g, 96, 160, 118); g.fillStyle = '#ff8fab'; g.beginPath(); g.ellipse(128, 166, 34, 24, 0, 0, 7); g.fill();
  g.fillStyle = '#b5546b'; for (const s of [-1, 1]) { g.beginPath(); g.ellipse(128 + s * 12, 166, 6, 9, 0, 0, 7); g.fill(); } smile(g, 206, 16);
}
function tiger(g) {
  g.fillStyle = '#f77f00'; for (const s of [-1, 1]) { g.beginPath(); g.arc(128 + s * 66, 66, 26, 0, 7); g.fill(); }
  head(g, '#f77f00'); g.fillStyle = '#222'; for (const [x, y, a] of [[70, 110, 0.3], [186, 110, -0.3], [128, 62, 0], [80, 160, 0.1], [176, 160, -0.1]]) { g.save(); g.translate(x, y); g.rotate(a); g.fillRect(-4, -18, 8, 36); g.restore(); }
  g.fillStyle = '#fff'; g.beginPath(); g.ellipse(128, 176, 46, 32, 0, 0, 7); g.fill(); eyes(g, 98, 158, 124); g.fillStyle = '#333'; g.beginPath(); g.ellipse(128, 162, 12, 8, 0, 0, 7); g.fill(); smile(g, 200, 16);
}

// Round "bobble-head" token: picture clipped to a circle with a white and a coloured ring.
export function makeFace(source, color, crop) {
  const [c, g] = canvas(256);
  g.save(); g.beginPath(); g.arc(128, 128, 112, 0, 7); g.clip();
  g.fillStyle = '#fff'; g.fillRect(0, 0, 256, 256);
  if (typeof source === 'function') { g.translate(0, -4); source(g); }
  else if (source) {
    const w = source.naturalWidth || source.width, h = source.naturalHeight || source.height, s = Math.min(w, h);
    g.drawImage(source, (w - s) / 2, (h - s) / 2, s, s, 16, 16, 224, 224);
  }
  g.restore();
  g.lineWidth = 10; g.strokeStyle = '#fff'; g.beginPath(); g.arc(128, 128, 112, 0, 7); g.stroke();
  g.lineWidth = 10; g.strokeStyle = color; g.beginPath(); g.arc(128, 128, 122, 0, 7); g.stroke();
  return c;
}

function loadImage(src) {
  return new Promise((res) => { const i = new Image(); i.onload = () => res(i); i.onerror = () => res(null); i.src = src; });
}

// Family members: [{id, name, color, photo (URL or data URL)}]
export async function loadFamily() {
  if (isTV) {
    try { const r = await fetch('/api/players', { cache: 'no-store' }); if (r.ok) return (await r.json()).players || []; }
    catch (e) { console.warn('family', e); }
    return [];
  }
  return store.get('family', []);
}

export async function saveFamilyMember(m) { // browser mode only
  const list = store.get('family', []);
  const i = list.findIndex((x) => x.id === m.id);
  if (i >= 0) list[i] = m; else list.push(m);
  store.set('family', list);
}

/** Import a family-racers.json file (made on a Mac from Photos). TV: sent to the app's server; browser: kept in local storage. */
export async function importFamilyFile(data) {
  const racers = (data && data.racers) || [];
  if (isTV) { const r = await fetch('/api/family', { method: 'POST', body: JSON.stringify({ racers }) }); return r.ok ? (await r.json()).added : 0; }
  const list = store.get('family', []).filter((m) => !racers.some((r) => r.name.toLowerCase() === (m.name || '').toLowerCase()));
  racers.forEach((r, i) => list.push({ id: Date.now().toString(36) + i, name: String(r.name || 'Player').slice(0, 20), color: r.color, vehicle: okVeh(r.vehicle), photo: r.image }));
  store.set('family', list); return racers.length;
}

export async function deleteFamilyMember(id) {
  if (isTV) { await fetch('/api/players/delete', { method: 'POST', body: JSON.stringify({ id }) }); return; }
  store.set('family', store.get('family', []).filter((m) => m.id !== id));
}

export async function buildRoster() {
  const fam = await loadFamily();
  const out = [];
  for (const [i, m] of fam.entries()) {
    const img = await loadImage(m.photo);
    const color = m.color || PALETTE[i % PALETTE.length];
    out.push({ id: 'fam-' + m.id, famId: m.id, name: m.name || 'Player', color, family: true, face: makeFace(img, color), faceRaw: rawFace(img, color), vehicle: okVeh(store.get('veh.fam-' + m.id, m.vehicle)),
      photoImg: img, photoSrc: m.photo, facePts: img && m.photo ? cachedFace(m.photo) : null });
  }
  for (const m of MASCOTS) out.push({ id: m.id, name: m.name, color: m.color, family: false, face: makeFace(m.draw, m.color), faceRaw: rawFace(m.draw, m.color), vehicle: okVeh(store.get('veh.' + m.id, m.vehicle), m.vehicle) });
  return out;
}

/** Turns family photos that have not been seen before into 3D faces (one at a time, in the background). */
export async function prepareFaces(list, onFace) {
  for (const c of list) {
    if (!c.family || c.facePts !== undefined) continue;
    c.facePts = await detectFace(c.photoImg, c.photoSrc);
    onFace && onFace(c);
  }
}
export const needsFaces = (list) => list.some((c) => c.family && c.facePts === undefined);
