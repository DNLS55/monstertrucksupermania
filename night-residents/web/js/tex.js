// Procedural textures drawn on canvases: marble, mahogany, carpet, wallpaper, tiles, asphalt and more.
// Each returns { map, normalMap?, roughnessMap? } ready for MeshStandardMaterial. Results are cached.
import * as THREE from '../vendor/three.module.js';

const cache = new Map();
let maxAniso = 4;
export function setAniso(a) { maxAniso = a; }

function rng(seed) { let s = seed >>> 0 || 1; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }
function canvas(w, h = w) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }

// value noise helper for organic patterns
function makeNoise(seed) {
  const r = rng(seed), N = 256, p = new Float32Array(N * N);
  for (let i = 0; i < p.length; i++) p[i] = r();
  const lerp = (a, b, t) => a + (b - a) * (t * t * (3 - 2 * t));
  const v = (x, y) => {
    const xi = Math.floor(x), yi = Math.floor(y), xf = x - xi, yf = y - yi;
    const g = (i, j) => p[((j & 255) * N) + (i & 255)];
    return lerp(lerp(g(xi, yi), g(xi + 1, yi), xf), lerp(g(xi, yi + 1), g(xi + 1, yi + 1), xf), yf);
  };
  return (x, y, oct = 4) => { let s = 0, a = 0.5, f = 1, t = 0; for (let o = 0; o < oct; o++) { s += v(x * f, y * f) * a; t += a; a *= 0.5; f *= 2; } return s / t; };
}

// Normal map from a height function sampled over the canvas grid (tileable when the noise is periodic enough)
function normalFromHeight(hc, strength = 2) {
  const w = hc.width, h = hc.height, src = hc.getContext('2d').getImageData(0, 0, w, h).data;
  const out = canvas(w, h), ctx = out.getContext('2d'), img = ctx.createImageData(w, h), d = img.data;
  const H = (x, y) => src[(((y + h) % h) * w + ((x + w) % w)) * 4] / 255;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const dx = (H(x - 1, y) - H(x + 1, y)) * strength, dy = (H(x, y - 1) - H(x, y + 1)) * strength;
    const l = Math.hypot(dx, dy, 1), i = (y * w + x) * 4;
    d[i] = (dx / l * 0.5 + 0.5) * 255; d[i + 1] = (dy / l * 0.5 + 0.5) * 255; d[i + 2] = (1 / l * 0.5 + 0.5) * 255; d[i + 3] = 255;
  }
  ctx.putImageData(img, 0, 0);
  return out;
}

function tex(c, srgb = true, repeat = true) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) t.wrapS = t.wrapT = THREE.RepeatWrapping;
  t.anisotropy = maxAniso;
  t.generateMipmaps = true; t.minFilter = THREE.LinearMipmapLinearFilter;
  return t;
}

function cached(key, fn) { if (!cache.has(key)) cache.set(key, fn()); return cache.get(key); }

// ---------- marble ----------
export function marble(kind = 'white') {
  return cached('marble-' + kind, () => {
    const S = 512, c = canvas(S), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
    const n = makeNoise(kind.length * 31 + 7);
    const base = { white: [232, 226, 214], cream: [222, 205, 176], black: [24, 22, 22], green: [30, 58, 48], red: [96, 30, 26] }[kind];
    const vein = { white: [120, 112, 104], cream: [150, 120, 90], black: [190, 180, 160], green: [160, 190, 170], red: [200, 160, 130] }[kind];
    const hc = canvas(S), hctx = hc.getContext('2d'), himg = hctx.createImageData(S, S), hd = himg.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S * 6, v = y / S * 6;
      const t = n(u, v, 5);
      const veinv = Math.abs(Math.sin((u * 0.9 + v * 0.6 + t * 6.5) * 1.3));
      const vv = Math.pow(1 - veinv, 14) * 0.95 + Math.pow(1 - veinv, 40) * 0.6;
      const cloud = n(u * 2 + 9, v * 2, 4) * 0.18 - 0.09;
      const i = (y * S + x) * 4;
      for (let k = 0; k < 3; k++) d[i + k] = Math.max(0, Math.min(255, base[k] * (1 + cloud) * (1 - vv) + vein[k] * vv));
      d[i + 3] = 255;
      hd[i] = hd[i + 1] = hd[i + 2] = 128 - vv * 40; hd[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); hctx.putImageData(himg, 0, 0);
    return { map: tex(c), normalMap: tex(normalFromHeight(hc, 1.2), false) };
  });
}

// checkerboard marble floor tiles (two marbles), with grout lines
export function marbleFloor() {
  return cached('marblefloor', () => {
    const a = marble('cream').map.image, b = marble('black').map.image;
    const S = 1024, c = canvas(S), ctx = c.getContext('2d');
    const T = S / 4;
    for (let y = 0; y < 4; y++) for (let x = 0; x < 4; x++) {
      const img = (x + y) % 2 ? b : a;
      ctx.save(); ctx.translate(x * T + T / 2, y * T + T / 2); ctx.rotate(((x * 3 + y) % 4) * Math.PI / 2);
      ctx.drawImage(img, (x * 97) % 256, (y * 131) % 256, 256, 256, -T / 2, -T / 2, T, T); ctx.restore();
    }
    // brass inlay border and grout
    ctx.strokeStyle = 'rgba(40,30,20,0.55)'; ctx.lineWidth = 3;
    for (let i = 0; i <= 4; i++) { ctx.beginPath(); ctx.moveTo(i * T, 0); ctx.lineTo(i * T, S); ctx.moveTo(0, i * T); ctx.lineTo(S, i * T); ctx.stroke(); }
    const hc = canvas(256), h = hc.getContext('2d'); h.fillStyle = '#888'; h.fillRect(0, 0, 256, 256); h.strokeStyle = '#333'; h.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { h.beginPath(); h.moveTo(i * 64, 0); h.lineTo(i * 64, 256); h.moveTo(0, i * 64); h.lineTo(256, i * 64); h.stroke(); }
    // roughness: polished tiles, rougher grout
    const rc = canvas(256), r = rc.getContext('2d'); r.fillStyle = '#2a2a2a'; r.fillRect(0, 0, 256, 256); r.strokeStyle = '#bbb'; r.lineWidth = 2;
    for (let i = 0; i <= 4; i++) { r.beginPath(); r.moveTo(i * 64, 0); r.lineTo(i * 64, 256); r.moveTo(0, i * 64); r.lineTo(256, i * 64); r.stroke(); }
    return { map: tex(c), normalMap: tex(normalFromHeight(hc, 3), false), roughnessMap: tex(rc, false) };
  });
}

// ---------- wood ----------
export function wood(kind = 'mahogany') {
  return cached('wood-' + kind, () => {
    const S = 512, c = canvas(S), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data;
    const n = makeNoise(kind === 'mahogany' ? 3 : kind === 'oak' ? 5 : 9);
    const base = { mahogany: [92, 34, 20], dark: [44, 24, 16], oak: [140, 96, 56], teak: [120, 70, 36] }[kind];
    const hc = canvas(S), hctx = hc.getContext('2d'), himg = hctx.createImageData(S, S), hd = himg.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const u = x / S, v = y / S;
      const w = n(u * 3, v * 40, 4);
      const ring = Math.sin((u * 60 + w * 9 + n(u * 2, v * 3, 2) * 14)) * 0.5 + 0.5;
      const k = 0.72 + ring * 0.28 + (n(u * 80, v * 4, 2) - 0.5) * 0.2;
      const i = (y * S + x) * 4;
      d[i] = base[0] * k; d[i + 1] = base[1] * k; d[i + 2] = base[2] * k; d[i + 3] = 255;
      hd[i] = hd[i + 1] = hd[i + 2] = 110 + ring * 40; hd[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); hctx.putImageData(himg, 0, 0);
    return { map: tex(c), normalMap: tex(normalFromHeight(hc, 0.8), false) };
  });
}

// raised wooden panels (wainscot / doors / ceiling coffers)
export function panels(kind = 'mahogany', cols = 2, rows = 1) {
  return cached(`panels-${kind}-${cols}-${rows}`, () => {
    const W = wood(kind).map.image, S = 512, c = canvas(S), ctx = c.getContext('2d');
    ctx.drawImage(W, 0, 0, S, S);
    const hc = canvas(256), h = hc.getContext('2d'); h.fillStyle = '#808080'; h.fillRect(0, 0, 256, 256);
    const pw = S / cols, ph = S / rows;
    for (let y = 0; y < rows; y++) for (let x = 0; x < cols; x++) {
      const m = pw * 0.14, px = x * pw + m, py = y * ph + m * (ph / pw), iw = pw - 2 * m, ih = ph - 2 * m * (ph / pw);
      const g = ctx.createLinearGradient(px, py, px + iw, py + ih); g.addColorStop(0, 'rgba(255,220,180,0.10)'); g.addColorStop(1, 'rgba(0,0,0,0.35)');
      ctx.strokeStyle = g; ctx.lineWidth = 10; ctx.strokeRect(px, py, iw, ih);
      ctx.strokeStyle = 'rgba(0,0,0,0.45)'; ctx.lineWidth = 2; ctx.strokeRect(px - 6, py - 6, iw + 12, ih + 12);
      const s = 256 / S; h.strokeStyle = '#c0c0c0'; h.lineWidth = 6 * s * 2; h.strokeRect(px * s, py * s, iw * s, ih * s);
      h.strokeStyle = '#404040'; h.lineWidth = 2; h.strokeRect((px - 6) * s, (py - 6) * s, (iw + 12) * s, (ih + 12) * s);
    }
    return { map: tex(c), normalMap: tex(normalFromHeight(hc, 4), false) };
  });
}

// ---------- fabrics ----------
export function carpet(kind = 'burgundy') {
  return cached('carpet-' + kind, () => {
    const S = 512, c = canvas(S), ctx = c.getContext('2d');
    const col = { burgundy: ['#4a0f14', '#7a5a2a', '#2a070a'], green: ['#16301f', '#8a7440', '#0b1a10'], blue: ['#14203e', '#8b7a4a', '#0a1020'], red: ['#5a1010', '#c09050', '#300808'] }[kind];
    ctx.fillStyle = col[0]; ctx.fillRect(0, 0, S, S);
    // ornamental medallion pattern
    ctx.strokeStyle = col[1]; ctx.globalAlpha = 0.55; ctx.lineWidth = 5;
    for (let y = 0; y < 2; y++) for (let x = 0; x < 2; x++) {
      const cx = x * 256 + 128, cy = y * 256 + 128;
      ctx.beginPath(); for (let i = 0; i < 8; i++) { const a = i / 8 * Math.PI * 2; ctx.moveTo(cx, cy); ctx.quadraticCurveTo(cx + Math.cos(a + 0.4) * 70, cy + Math.sin(a + 0.4) * 70, cx + Math.cos(a) * 95, cy + Math.sin(a) * 95); } ctx.stroke();
      ctx.beginPath(); ctx.arc(cx, cy, 40, 0, Math.PI * 2); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(cx - 128, cy - 128); ctx.lineTo(cx - 100, cy - 100); ctx.stroke();
    }
    ctx.globalAlpha = 0.35; ctx.strokeStyle = col[2]; ctx.lineWidth = 14; ctx.strokeRect(10, 10, S - 20, S - 20);
    ctx.globalAlpha = 1;
    // fibre noise
    const img = ctx.getImageData(0, 0, S, S), d = img.data, r = rng(11);
    for (let i = 0; i < d.length; i += 4) { const k = 0.82 + r() * 0.3; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    ctx.putImageData(img, 0, 0);
    return { map: tex(c) };
  });
}

export function wallpaper(kind = 'damask') {
  return cached('wallpaper-' + kind, () => {
    const S = 512, c = canvas(S), ctx = c.getContext('2d');
    const col = { damask: ['#c9b893', '#a8936a'], green: ['#3c4a3a', '#566a50'], red: ['#5a1a18', '#74302a'], cream: ['#d9cdb0', '#c5b48e'], blue: ['#2c3548', '#3e4a63'] }[kind];
    ctx.fillStyle = col[0]; ctx.fillRect(0, 0, S, S);
    ctx.fillStyle = col[1];
    const motif = (cx, cy, s) => {
      ctx.save(); ctx.translate(cx, cy); ctx.scale(s, s);
      ctx.beginPath(); ctx.moveTo(0, -60);
      ctx.bezierCurveTo(30, -40, 40, -10, 0, 10); ctx.bezierCurveTo(-40, -10, -30, -40, 0, -60);
      ctx.moveTo(0, 10); ctx.bezierCurveTo(50, 20, 50, 60, 0, 70); ctx.bezierCurveTo(-50, 60, -50, 20, 0, 10);
      ctx.fill();
      ctx.beginPath(); ctx.arc(0, -75, 8, 0, Math.PI * 2); ctx.fill();
      for (const sx of [-1, 1]) { ctx.beginPath(); ctx.ellipse(sx * 42, 0, 12, 26, sx * 0.5, 0, Math.PI * 2); ctx.fill(); }
      ctx.restore();
    };
    for (const [x, y] of [[128, 128], [384, 128], [0, 384], [256, 384], [512, 384], [128, 640], [384, 640], [128, -128], [384, -128]]) motif(x, y, 1.1);
    // stripes + ageing
    const img = ctx.getImageData(0, 0, S, S), d = img.data, n = makeNoise(5);
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, k = 0.78 + n(x / 80, y / 80, 3) * 0.3; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    ctx.putImageData(img, 0, 0);
    return { map: tex(c) };
  });
}

export function plaster(kind = 'white') {
  return cached('plaster-' + kind, () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data, n = makeNoise(17);
    const base = { white: [226, 220, 206], dirty: [170, 160, 140], grey: [120, 118, 112], teal: [70, 92, 90] }[kind];
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const k = 0.86 + n(x / 30, y / 30, 4) * 0.2 - (kind === 'dirty' ? Math.pow(n(x / 60 + 3, y / 20, 3), 3) * 0.5 : 0);
      const i = (y * S + x) * 4; d[i] = base[0] * k; d[i + 1] = base[1] * k; d[i + 2] = base[2] * k; d[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0);
    return { map: tex(c) };
  });
}

export function tiles(kind = 'white') {
  return cached('tiles-' + kind, () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d'), r = rng(3);
    const base = { white: [214, 214, 206], green: [70, 100, 86], terracotta: [150, 70, 40], blue: [60, 90, 120] }[kind];
    const T = 32;
    for (let y = 0; y < S / T; y++) for (let x = 0; x < S / T; x++) {
      const k = 0.88 + r() * 0.16; ctx.fillStyle = `rgb(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0})`; ctx.fillRect(x * T, y * T, T, T);
    }
    ctx.strokeStyle = 'rgba(40,40,36,0.8)'; ctx.lineWidth = 2;
    for (let i = 0; i <= S / T; i++) { ctx.beginPath(); ctx.moveTo(i * T, 0); ctx.lineTo(i * T, S); ctx.moveTo(0, i * T); ctx.lineTo(S, i * T); ctx.stroke(); }
    // grime
    const g = ctx.createRadialGradient(S * 0.3, S * 0.7, 10, S * 0.3, S * 0.7, S * 0.6); g.addColorStop(0, 'rgba(50,40,20,0.25)'); g.addColorStop(1, 'rgba(0,0,0,0)'); ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    const hc = canvas(S), h = hc.getContext('2d'); h.fillStyle = '#909090'; h.fillRect(0, 0, S, S); h.strokeStyle = '#303030'; h.lineWidth = 3;
    for (let i = 0; i <= S / T; i++) { h.beginPath(); h.moveTo(i * T, 0); h.lineTo(i * T, S); h.moveTo(0, i * T); h.lineTo(S, i * T); h.stroke(); }
    return { map: tex(c), normalMap: tex(normalFromHeight(hc, 3), false) };
  });
}

export function asphalt() {
  return cached('asphalt', () => {
    const S = 512, c = canvas(S), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data, n = makeNoise(23), r = rng(5);
    const rc = canvas(S), rctx = rc.getContext('2d'), rimg = rctx.createImageData(S, S), rd = rimg.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const puddle = n(x / 90, y / 90, 3) > 0.56 ? 1 : 0;
      const k = 40 + r() * 22 + n(x / 20, y / 20, 3) * 18 - puddle * 18;
      const i = (y * S + x) * 4; d[i] = k; d[i + 1] = k * 1.02; d[i + 2] = k * 1.06; d[i + 3] = 255;
      const rough = puddle ? 0.05 : 0.45 + r() * 0.3; rd[i] = rd[i + 1] = rd[i + 2] = rough * 255; rd[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); rctx.putImageData(rimg, 0, 0);
    return { map: tex(c), roughnessMap: tex(rc, false) };
  });
}

export function stone(kind = 'paving') {
  return cached('stone-' + kind, () => {
    const S = 512, c = canvas(S), ctx = c.getContext('2d'), r = rng(9), n = makeNoise(4);
    const hc = canvas(S), h = hc.getContext('2d');
    ctx.fillStyle = '#4a4640'; ctx.fillRect(0, 0, S, S); h.fillStyle = '#202020'; h.fillRect(0, 0, S, S);
    const T = kind === 'paving' ? 64 : 128;
    for (let y = 0; y < S / T; y++) for (let x = 0; x < S / T; x++) {
      const k = 0.75 + r() * 0.35, ox = (y % 2) * T / 2;
      ctx.fillStyle = `rgb(${120 * k | 0},${114 * k | 0},${104 * k | 0})`; ctx.fillRect(x * T + ox + 2, y * T + 2, T - 4, T - 4);
      if (ox) ctx.fillRect(-T / 2 + 2, y * T + 2, T - 4, T - 4);
      h.fillStyle = '#a0a0a0'; h.fillRect(x * T + ox + 3, y * T + 3, T - 6, T - 6); if (ox) h.fillRect(-T / 2 + 3, y * T + 3, T - 6, T - 6);
    }
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, k = 0.8 + n(x / 25, y / 25, 4) * 0.35; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    ctx.putImageData(img, 0, 0);
    return { map: tex(c), normalMap: tex(normalFromHeight(hc, 2.5), false) };
  });
}

export function grass() {
  return cached('grass', () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d'), r = rng(12);
    ctx.fillStyle = '#1c2a14'; ctx.fillRect(0, 0, S, S);
    for (let i = 0; i < 4000; i++) { ctx.strokeStyle = `rgba(${40 + r() * 40 | 0},${70 + r() * 50 | 0},${20 + r() * 20 | 0},0.7)`; const x = r() * S, y = r() * S; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 4, y - 3 - r() * 6); ctx.stroke(); }
    return { map: tex(c) };
  });
}

export function metal(kind = 'brushed') {
  return cached('metal-' + kind, () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d'), r = rng(2);
    const base = { brushed: [150, 150, 150], brass: [170, 130, 60], dark: [40, 40, 42], rust: [110, 60, 35] }[kind];
    ctx.fillStyle = `rgb(${base})`; ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < S; y++) { const k = 0.85 + r() * 0.3; ctx.fillStyle = `rgba(${base[0] * k | 0},${base[1] * k | 0},${base[2] * k | 0},0.6)`; ctx.fillRect(0, y, S, 1); }
    if (kind === 'rust') for (let i = 0; i < 300; i++) { ctx.fillStyle = `rgba(${80 + r() * 60 | 0},${30 + r() * 20 | 0},10,0.4)`; ctx.beginPath(); ctx.arc(r() * S, r() * S, r() * 8, 0, 7); ctx.fill(); }
    return { map: tex(c) };
  });
}

// stucco for the white mission-style facade
export function stucco() {
  return cached('stucco', () => {
    const S = 512, c = canvas(S), ctx = c.getContext('2d'), img = ctx.createImageData(S, S), d = img.data, n = makeNoise(31);
    const hc = canvas(S), hctx = hc.getContext('2d'), himg = hctx.createImageData(S, S), hd = himg.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) {
      const t = n(x / 6, y / 6, 3), stain = Math.pow(n(x / 120, y / 40 + 5, 3), 2.5);
      const k = 0.9 + t * 0.12 - stain * 0.5;
      const i = (y * S + x) * 4; d[i] = 232 * k; d[i + 1] = 226 * k; d[i + 2] = 212 * k; d[i + 3] = 255;
      hd[i] = hd[i + 1] = hd[i + 2] = t * 255; hd[i + 3] = 255;
    }
    ctx.putImageData(img, 0, 0); hctx.putImageData(himg, 0, 0);
    return { map: tex(c), normalMap: tex(normalFromHeight(hc, 1.5), false) };
  });
}

export function roofTiles() {
  return cached('rooftiles', () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d'), r = rng(8);
    ctx.fillStyle = '#5a2414'; ctx.fillRect(0, 0, S, S);
    for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) {
      const k = 0.8 + r() * 0.35; const g = ctx.createLinearGradient(x * 32, 0, x * 32 + 32, 0);
      g.addColorStop(0, `rgb(${90 * k | 0},${36 * k | 0},${20 * k | 0})`); g.addColorStop(0.5, `rgb(${150 * k | 0},${66 * k | 0},${36 * k | 0})`); g.addColorStop(1, `rgb(${80 * k | 0},${30 * k | 0},${18 * k | 0})`);
      ctx.fillStyle = g; ctx.fillRect(x * 32 + (y % 2) * 16, y * 32, 30, 30);
    }
    return { map: tex(c) };
  });
}

// ---------- special-purpose canvases ----------
// arched window seen from inside at night: glass with rain streaks, mullions, dim bay lights beyond
export function windowNight(arched = true, lit = false) {
  return cached(`window-${arched}-${lit}`, () => {
    const W = 256, H = 512, c = canvas(W, H), ctx = c.getContext('2d'), r = rng(arched ? 4 : 6);
    ctx.clearRect(0, 0, W, H);
    ctx.save();
    ctx.beginPath();
    if (arched) { ctx.moveTo(10, H - 4); ctx.lineTo(10, W / 2); ctx.arc(W / 2, W / 2, W / 2 - 10, Math.PI, 0); ctx.lineTo(W - 10, H - 4); ctx.closePath(); }
    else ctx.rect(10, 10, W - 20, H - 14);
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, lit ? '#3a4a66' : '#0c1424'); g.addColorStop(0.7, lit ? '#2a3550' : '#101a2c'); g.addColorStop(1, lit ? '#4a4030' : '#1a1a1e');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    for (let i = 0; i < 14; i++) { ctx.fillStyle = `rgba(255,${190 + r() * 50 | 0},${120 + r() * 60 | 0},${0.35 + r() * 0.4})`; ctx.beginPath(); ctx.arc(r() * W, H * 0.62 + r() * H * 0.12, 1.5 + r() * 3, 0, 7); ctx.fill(); }
    ctx.strokeStyle = 'rgba(200,220,255,0.16)';
    for (let i = 0; i < 70; i++) { const x = r() * W, y = r() * H; ctx.lineWidth = 0.6 + r() * 1.6; ctx.beginPath(); ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 6, y + 10 + r() * 50); ctx.stroke(); }
    ctx.restore();
    // mullions
    ctx.strokeStyle = '#2a211a'; ctx.lineWidth = 9;
    ctx.beginPath(); ctx.moveTo(W / 2, arched ? 12 : 10); ctx.lineTo(W / 2, H); for (const y of [H * 0.45, H * 0.72]) { ctx.moveTo(10, y); ctx.lineTo(W - 10, y); } ctx.stroke();
    ctx.lineWidth = 14; ctx.beginPath();
    if (arched) { ctx.moveTo(10, H - 4); ctx.lineTo(10, W / 2); ctx.arc(W / 2, W / 2, W / 2 - 10, Math.PI, 0); ctx.lineTo(W - 10, H - 4); } else ctx.rect(10, 10, W - 20, H - 14);
    ctx.stroke();
    const t = tex(c, true, false);
    return { map: t };
  });
}

// soft round glow sprite (for lamps, muzzle flash, chandeliers)
export function glow(color = '255,210,150') {
  return cached('glow-' + color, () => {
    const S = 128, c = canvas(S), ctx = c.getContext('2d'), g = ctx.createRadialGradient(S / 2, S / 2, 0, S / 2, S / 2, S / 2);
    g.addColorStop(0, `rgba(${color},1)`); g.addColorStop(0.18, `rgba(${color},0.55)`); g.addColorStop(0.5, `rgba(${color},0.12)`); g.addColorStop(1, `rgba(${color},0)`);
    ctx.fillStyle = g; ctx.fillRect(0, 0, S, S);
    return tex(c, true, false);
  });
}

// blood splat decal with alpha
export function bloodSplat(seed = 1) {
  return cached('blood-' + seed, () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d'), r = rng(seed * 77 + 1);
    ctx.fillStyle = 'rgba(70,4,6,0.92)';
    ctx.beginPath(); ctx.arc(S / 2, S / 2, 40 + r() * 25, 0, 7); ctx.fill();
    for (let i = 0; i < 26; i++) { const a = r() * 7, d = 30 + r() * 90, s = 3 + r() * 16; ctx.beginPath(); ctx.arc(S / 2 + Math.cos(a) * d, S / 2 + Math.sin(a) * d, s, 0, 7); ctx.fill(); }
    for (let i = 0; i < 8; i++) { const a = r() * 7; ctx.lineWidth = 4 + r() * 8; ctx.strokeStyle = 'rgba(60,3,5,0.85)'; ctx.beginPath(); ctx.moveTo(S / 2, S / 2); ctx.lineTo(S / 2 + Math.cos(a) * (60 + r() * 60), S / 2 + Math.sin(a) * (60 + r() * 60)); ctx.stroke(); }
    const t = tex(c, true, false);
    return t;
  });
}

// blood smears baked onto clothing / walls (transparent overlay canvas)
export function grime(seed = 1, amount = 1) {
  return cached(`grime-${seed}-${amount}`, () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d'), r = rng(seed * 13 + 5);
    for (let i = 0; i < 10 * amount; i++) {
      ctx.fillStyle = `rgba(${60 + r() * 30 | 0},${r() * 8 | 0},${r() * 8 | 0},${0.3 + r() * 0.5})`;
      ctx.beginPath(); ctx.ellipse(r() * S, r() * S, 6 + r() * 30, 4 + r() * 50, r() * 3, 0, 7); ctx.fill();
    }
    return c;
  });
}

// text sign (lettering on a canvas), e.g. room plaques
export function sign(text, opts = {}) {
  return cached('sign-' + text + JSON.stringify(opts), () => {
    const W = opts.w || 512, H = opts.h || 128, c = canvas(W, H), ctx = c.getContext('2d');
    ctx.fillStyle = opts.bg || '#1e140c'; ctx.fillRect(0, 0, W, H);
    if (opts.border !== false) { ctx.strokeStyle = opts.fg || '#c9a85a'; ctx.lineWidth = 6; ctx.strokeRect(8, 8, W - 16, H - 16); }
    ctx.fillStyle = opts.fg || '#d9b86a'; ctx.font = `${opts.size || 54}px ${opts.font || 'Georgia, serif'}`; ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(text, W / 2, H / 2 + 2);
    return tex(c, true, false);
  });
}

// painting for frames on walls: dim, moody landscapes and portraits
export function painting(seed) {
  return cached('painting-' + seed, () => {
    const W = 256, H = 320, c = canvas(W, H), ctx = c.getContext('2d'), r = rng(seed * 31 + 3);
    const portrait = seed % 2 === 0;
    const g = ctx.createLinearGradient(0, 0, 0, H); g.addColorStop(0, portrait ? '#2a2018' : '#3a3a48'); g.addColorStop(1, portrait ? '#120c08' : '#4a3a20');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
    if (portrait) {
      ctx.fillStyle = '#1a1410'; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.85, 90, 80, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = `rgb(${150 + r() * 40 | 0},${110 + r() * 30 | 0},${80 + r() * 20 | 0})`; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.42, 42, 54, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#100a06'; ctx.beginPath(); ctx.ellipse(W / 2, H * 0.32, 46, 30, 0, Math.PI, 0); ctx.fill();
      ctx.fillStyle = 'rgba(0,0,0,0.5)'; ctx.fillRect(W / 2 - 22, H * 0.4, 14, 5); ctx.fillRect(W / 2 + 8, H * 0.4, 14, 5);
    } else {
      ctx.fillStyle = '#1e2a20'; ctx.beginPath(); ctx.moveTo(0, H * 0.7); for (let x = 0; x <= W; x += 16) ctx.lineTo(x, H * 0.6 + Math.sin(x / 30 + seed) * 18 + r() * 10); ctx.lineTo(W, H); ctx.lineTo(0, H); ctx.fill();
      ctx.fillStyle = '#d8b070'; ctx.globalAlpha = 0.6; ctx.beginPath(); ctx.arc(W * 0.7, H * 0.4, 22, 0, 7); ctx.fill(); ctx.globalAlpha = 1;
      ctx.strokeStyle = '#2a3a2a'; ctx.lineWidth = 5; for (let i = 0; i < 3; i++) { const x = 40 + i * 70; ctx.beginPath(); ctx.moveTo(x, H * 0.75); ctx.quadraticCurveTo(x + 10, H * 0.5, x + 4, H * 0.35); ctx.stroke(); }
    }
    // craquelure + varnish
    ctx.strokeStyle = 'rgba(0,0,0,0.25)'; ctx.lineWidth = 0.7; for (let i = 0; i < 80; i++) { ctx.beginPath(); const x = r() * W, y = r() * H; ctx.moveTo(x, y); ctx.lineTo(x + (r() - 0.5) * 20, y + (r() - 0.5) * 20); ctx.stroke(); }
    const v = ctx.createRadialGradient(W / 2, H / 2, 40, W / 2, H / 2, W); v.addColorStop(0, 'rgba(255,200,120,0.08)'); v.addColorStop(1, 'rgba(0,0,0,0.6)'); ctx.fillStyle = v; ctx.fillRect(0, 0, W, H);
    return tex(c, true, false);
  });
}

// palm frond with alpha
export function frond() {
  return cached('frond', () => {
    const W = 128, H = 512, c = canvas(W, H), ctx = c.getContext('2d');
    ctx.strokeStyle = '#3a4a20'; ctx.lineWidth = 4; ctx.beginPath(); ctx.moveTo(W / 2, 0); ctx.lineTo(W / 2, H); ctx.stroke();
    for (let y = 10; y < H; y += 9) {
      const len = Math.sin((y / H) * Math.PI) * 60 + 6;
      ctx.strokeStyle = `rgb(${30 + (y % 3) * 6},${60 + (y % 5) * 5},${22})`; ctx.lineWidth = 5;
      ctx.beginPath(); ctx.moveTo(W / 2, y); ctx.lineTo(W / 2 - len, y + 26); ctx.moveTo(W / 2, y); ctx.lineTo(W / 2 + len, y + 26); ctx.stroke();
    }
    return tex(c, true, false);
  });
}

// faces for characters: drawn onto the front of the head
export function face(opts) {
  const key = 'face-' + JSON.stringify(opts);
  return cached(key, () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d');
    ctx.fillStyle = opts.skin; ctx.fillRect(0, 0, S, S);
    // shading under brow and cheeks
    const sh = ctx.createRadialGradient(S / 2, S * 0.45, 20, S / 2, S * 0.5, S * 0.55); sh.addColorStop(0, 'rgba(255,255,255,0.05)'); sh.addColorStop(1, 'rgba(0,0,0,0.35)'); ctx.fillStyle = sh; ctx.fillRect(0, 0, S, S);
    const ex = S * 0.5, ey = S * 0.44, sp = S * 0.105;
    if (opts.dead) {
      // infected: sunken grey-white eyes, dark veins, gore around the mouth
      for (const sx of [-1, 1]) {
        ctx.fillStyle = 'rgba(20,10,10,0.7)'; ctx.beginPath(); ctx.ellipse(ex + sx * sp, ey, 20, 14, 0, 0, 7); ctx.fill();
        ctx.fillStyle = '#c9c6a8'; ctx.beginPath(); ctx.ellipse(ex + sx * sp, ey, 11, 7, 0, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(120,10,10,0.6)'; ctx.beginPath(); ctx.arc(ex + sx * sp, ey, 3, 0, 7); ctx.fill();
      }
      ctx.strokeStyle = 'rgba(60,20,50,0.45)'; ctx.lineWidth = 1.5;
      for (let i = 0; i < 20; i++) { ctx.beginPath(); let x = S * (0.2 + Math.random() * 0.6), y = S * (0.2 + Math.random() * 0.7); ctx.moveTo(x, y); for (let k = 0; k < 4; k++) { x += (Math.random() - 0.5) * 20; y += (Math.random() - 0.5) * 20; ctx.lineTo(x, y); } ctx.stroke(); }
      ctx.fillStyle = '#2a0505'; ctx.beginPath(); ctx.ellipse(S / 2, S * 0.7, 26, 14, 0, 0, 7); ctx.fill();
      ctx.fillStyle = '#d8ceb0'; for (let i = -3; i <= 3; i++) ctx.fillRect(S / 2 + i * 7 - 2, S * 0.66, 4, 7);
      ctx.fillStyle = 'rgba(110,6,8,0.8)'; ctx.beginPath(); ctx.moveTo(S * 0.38, S * 0.7); ctx.lineTo(S * 0.62, S * 0.7); ctx.lineTo(S * 0.58, S * 0.98); ctx.lineTo(S * 0.47, S * 0.9); ctx.lineTo(S * 0.42, S); ctx.closePath(); ctx.fill();
    } else {
      for (const sx of [-1, 1]) {
        ctx.fillStyle = '#f2efe8'; ctx.beginPath(); ctx.ellipse(ex + sx * sp, ey, 13, 7.5, 0, 0, 7); ctx.fill();
        ctx.fillStyle = opts.iris || '#3a2414'; ctx.beginPath(); ctx.arc(ex + sx * sp, ey, 6, 0, 7); ctx.fill();
        ctx.fillStyle = '#000'; ctx.beginPath(); ctx.arc(ex + sx * sp, ey, 2.6, 0, 7); ctx.fill();
        ctx.fillStyle = 'rgba(255,255,255,0.9)'; ctx.beginPath(); ctx.arc(ex + sx * sp + 2, ey - 2, 1.4, 0, 7); ctx.fill();
        ctx.strokeStyle = 'rgba(30,15,10,0.8)'; ctx.lineWidth = 2; ctx.beginPath(); ctx.ellipse(ex + sx * sp, ey, 13, 7.5, 0, Math.PI * 1.05, Math.PI * 1.95); ctx.stroke();
        ctx.strokeStyle = opts.brow || '#1a0f08'; ctx.lineWidth = opts.female ? 3.5 : 6; ctx.beginPath(); ctx.moveTo(ex + sx * (sp - 15), ey - 17); ctx.quadraticCurveTo(ex + sx * sp, ey - 24, ex + sx * (sp + 16), ey - 16); ctx.stroke();
      }
      ctx.strokeStyle = 'rgba(80,40,30,0.35)'; ctx.lineWidth = 3; ctx.beginPath(); ctx.moveTo(S / 2 - 3, ey + 8); ctx.lineTo(S / 2 - 7, S * 0.6); ctx.lineTo(S / 2 + 4, S * 0.61); ctx.stroke();
      ctx.fillStyle = opts.lips || 'rgba(140,60,55,0.85)'; ctx.beginPath(); ctx.ellipse(S / 2, S * 0.7, opts.female ? 17 : 19, opts.female ? 6 : 4.5, 0, 0, 7); ctx.fill();
      ctx.strokeStyle = 'rgba(60,20,20,0.6)'; ctx.lineWidth = 1.5; ctx.beginPath(); ctx.moveTo(S / 2 - 18, S * 0.7); ctx.lineTo(S / 2 + 18, S * 0.7); ctx.stroke();
      if (opts.stubble) { ctx.fillStyle = 'rgba(20,14,10,0.18)'; ctx.beginPath(); ctx.ellipse(S / 2, S * 0.76, 60, 36, 0, 0, Math.PI); ctx.fill(); }
      if (opts.pale) { ctx.fillStyle = 'rgba(200,210,220,0.25)'; ctx.fillRect(0, 0, S, S); }
    }
    return tex(c, true, false);
  });
}

// cloth with optional blood: returns a CanvasTexture tinted to a base colour
export function cloth(color, opts = {}) {
  return cached('cloth-' + color + JSON.stringify(opts), () => {
    const S = 256, c = canvas(S), ctx = c.getContext('2d'), r = rng((opts.seed || 1) * 7);
    ctx.fillStyle = color; ctx.fillRect(0, 0, S, S);
    const img = ctx.getImageData(0, 0, S, S), d = img.data;
    for (let y = 0; y < S; y++) for (let x = 0; x < S; x++) { const i = (y * S + x) * 4, k = 0.9 + ((x + y) % 4 === 0 ? 0.08 : 0) + r() * 0.06; d[i] *= k; d[i + 1] *= k; d[i + 2] *= k; }
    ctx.putImageData(img, 0, 0);
    if (opts.stripes) { ctx.fillStyle = opts.stripes; for (let x = 0; x < S; x += 32) ctx.fillRect(x, 0, 3, S); }
    if (opts.blood) ctx.drawImage(grime(opts.seed || 1, opts.blood), 0, 0);
    if (opts.dirt) { ctx.fillStyle = 'rgba(40,30,20,0.3)'; for (let i = 0; i < 20; i++) { ctx.beginPath(); ctx.ellipse(r() * S, r() * S, r() * 40, r() * 20, r() * 3, 0, 7); ctx.fill(); } }
    return tex(c);
  });
}
