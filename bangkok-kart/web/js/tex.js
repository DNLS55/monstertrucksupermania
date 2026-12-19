// Procedural canvas textures. Everything is drawn in code: no image files needed.
import * as THREE from 'three';

export function canvas(w, h = w) {
  const c = document.createElement('canvas'); c.width = w; c.height = h;
  return [c, c.getContext('2d')];
}

export function toTexture(c, { repeat = false, srgb = true, aniso = 8 } = {}) {
  const t = new THREE.CanvasTexture(c);
  if (srgb) t.colorSpace = THREE.SRGBColorSpace;
  if (repeat) { t.wrapS = t.wrapT = THREE.RepeatWrapping; }
  t.anisotropy = aniso;
  t.needsUpdate = true;
  return t;
}

function rng(seed) { let s = seed >>> 0; return () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296); }

// Asphalt with fine grain; lane markings are drawn by the road builder separately.
export function asphalt(seed = 1) {
  const [c, g] = canvas(512); const r = rng(seed);
  g.fillStyle = '#5b5f66'; g.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 22000; i++) {
    const v = 70 + r() * 60 | 0; g.fillStyle = `rgba(${v},${v},${v + 6},${0.25 + r() * 0.3})`;
    g.fillRect(r() * 512, r() * 512, 1 + r() * 2, 1 + r() * 2);
  }
  for (let i = 0; i < 14; i++) { // tar patches
    g.fillStyle = `rgba(40,42,48,${0.10 + r() * 0.12})`;
    g.beginPath(); g.ellipse(r() * 512, r() * 512, 20 + r() * 60, 10 + r() * 30, r() * 3, 0, 7); g.fill();
  }
  return toTexture(c, { repeat: true });
}

// Road surface: asphalt plus white edge lines and dashed centre (u across 0..1, v along road).
export function roadTexture(kind) {
  const [c, g] = canvas(512, 1024); const r = rng(9);
  const base = kind === 'park' ? '#a9a192' : kind === 'market' ? '#8d8a86' : '#4f535b';
  g.fillStyle = base; g.fillRect(0, 0, 512, 1024);
  for (let i = 0; i < 40000; i++) {
    const v = kind === 'park' ? 140 + r() * 60 | 0 : 60 + r() * 60 | 0;
    g.fillStyle = `rgba(${v},${v},${v + 4},${0.2 + r() * 0.3})`;
    g.fillRect(r() * 512, r() * 1024, 1 + r() * 2, 1 + r() * 2);
  }
  if (kind === 'park') { // jogging-path style: coloured running lanes
    g.fillStyle = 'rgba(200,80,60,0.55)'; g.fillRect(30, 0, 452, 1024);
    g.fillStyle = 'rgba(255,255,255,0.85)';
    for (const x of [30, 143, 256, 369, 478]) g.fillRect(x - 2, 0, 4, 1024);
  } else {
    g.fillStyle = 'rgba(250,250,245,0.92)';
    g.fillRect(14, 0, 8, 1024); g.fillRect(490, 0, 8, 1024);
    if (kind === 'market') { g.fillStyle = 'rgba(255,210,60,0.9)'; g.fillRect(250, 0, 12, 1024); }
    else {
      g.fillStyle = 'rgba(250,250,245,0.9)';
      for (let y = 0; y < 1024; y += 256) { g.fillRect(170, y, 6, 140); g.fillRect(336, y, 6, 140); }
      g.fillStyle = 'rgba(255,205,40,0.95)'; g.fillRect(250, 0, 5, 1024); g.fillRect(258, 0, 5, 1024);
    }
  }
  return toTexture(c, { repeat: true, aniso: 16 });
}

export function kerbTexture() {
  const [c, g] = canvas(64, 256);
  for (let i = 0; i < 4; i++) { g.fillStyle = i % 2 ? '#f4f4f0' : '#d8262e'; g.fillRect(0, i * 64, 64, 64); }
  return toTexture(c, { repeat: true });
}

export function pavingTexture(seed = 3) {
  const [c, g] = canvas(256); const r = rng(seed);
  g.fillStyle = '#c9c2b5'; g.fillRect(0, 0, 256, 256);
  for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 32) {
    const v = 185 + r() * 35 | 0; g.fillStyle = `rgb(${v},${v - 6},${v - 16})`;
    g.fillRect(x + 1, y + 1, 30, 30);
  }
  return toTexture(c, { repeat: true });
}

export function grassTexture(seed = 5) {
  const [c, g] = canvas(256); const r = rng(seed);
  g.fillStyle = '#5fae46'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 9000; i++) {
    const gg = 140 + r() * 70 | 0; g.fillStyle = `rgba(${60 + r() * 50 | 0},${gg},${40 + r() * 30 | 0},0.5)`;
    g.fillRect(r() * 256, r() * 256, 1, 2 + r() * 3);
  }
  return toTexture(c, { repeat: true });
}

// Building facades. type: 'shop' (Bangkok shophouse), 'tower' (glass), 'condo', 'market'
// Building façades: a day texture (tinted per building by vertex colour) and a matching
// night map of lit windows (used as an emissive map, so windows glow after dark).
const facadeCache = {};
export function facadeTexture(type) { return facadeSet(type).map; }
export function facadeSet(type) {
  if (facadeCache[type]) return facadeCache[type];
  const S = 512;
  const [c, g] = canvas(S); const [lc, l] = canvas(S); const r = rng(type.length * 77 + 5);
  l.fillStyle = '#000'; l.fillRect(0, 0, S, S);
  const LIT = ['#ffd59a', '#ffe2b0', '#ffcf86', '#fff1d0', '#d8ecff', '#bfe0ff', '#ffc070'];
  const lit = (x, y, w, h, p) => { // maybe light this window in the night map
    if (r() > p) return;
    const col = LIT[(r() * LIT.length) | 0];
    const gr = l.createLinearGradient(x, y, x, y + h); gr.addColorStop(0, col); gr.addColorStop(1, shade(col, 0.55));
    l.fillStyle = gr; l.fillRect(x, y, w, h);
    if (r() < 0.45) { l.fillStyle = 'rgba(0,0,0,0.55)'; const cw = w * (0.25 + r() * 0.35); l.fillRect(r() < 0.5 ? x : x + w - cw, y, cw, h); } // curtain
    if (r() < 0.2) { l.fillStyle = 'rgba(120,160,255,0.5)'; l.fillRect(x + w * 0.2, y + h * 0.35, w * 0.3, h * 0.3); } // TV flicker
  };
  const grime = (n, a) => { for (let i = 0; i < n; i++) { const x = r() * S, y = r() * S, h = 20 + r() * 90; const gr = g.createLinearGradient(0, y, 0, y + h); gr.addColorStop(0, `rgba(40,35,30,${a})`); gr.addColorStop(1, 'rgba(40,35,30,0)'); g.fillStyle = gr; g.fillRect(x, y, 2 + r() * 5, h); } };
  const noise = (n, a) => { for (let i = 0; i < n; i++) { const v = (r() * 255) | 0; g.fillStyle = `rgba(${v},${v},${v},${a})`; g.fillRect(r() * S, r() * S, 2, 2); } };
  const ac = (x, y, w) => { // outdoor air-conditioning unit
    const h = w * 0.7; g.fillStyle = '#e7e5df'; g.fillRect(x, y, w, h); g.fillStyle = 'rgba(0,0,0,0.25)'; g.fillRect(x, y + h - 2, w, 2);
    g.fillStyle = '#9a9a96'; g.beginPath(); g.arc(x + w * 0.62, y + h * 0.5, h * 0.33, 0, 7); g.fill();
    g.strokeStyle = '#7a7a76'; g.lineWidth = 1; for (let k = -2; k <= 2; k++) { g.beginPath(); g.moveTo(x + w * 0.62 - h * 0.3, y + h * 0.5 + k * h * 0.12); g.lineTo(x + w * 0.62 + h * 0.3, y + h * 0.5 + k * h * 0.12); g.stroke(); }
    g.fillStyle = 'rgba(30,30,30,0.12)'; g.fillRect(x + w * 0.4, y + h, 3, 30 + r() * 30); // drip stain
  };
  if (type === 'tower') {
    g.fillStyle = '#a9c9db'; g.fillRect(0, 0, S, S);
    const cw = 64, ch = 64;
    for (let y = 0; y < S; y += ch) for (let x = 0; x < S; x += cw) {
      const v = r();
      const gr = g.createLinearGradient(x, y, x + cw * 0.4, y + ch);
      gr.addColorStop(0, `rgb(${150 + v * 50 | 0},${185 + v * 40 | 0},${210 + v * 30 | 0})`);
      gr.addColorStop(0.55, `rgb(${60 + v * 40 | 0},${95 + v * 40 | 0},${125 + v * 40 | 0})`);
      gr.addColorStop(1, `rgb(${40 + v * 30 | 0},${70 + v * 30 | 0},${95 + v * 30 | 0})`);
      g.fillStyle = gr; g.fillRect(x + 3, y + 10, cw - 6, ch - 12);
      if (r() < 0.25) { g.fillStyle = 'rgba(230,230,225,0.55)'; g.fillRect(x + 3, y + 10, cw - 6, (ch - 12) * (0.2 + r() * 0.6)); } // blinds
      lit(x + 3, y + 10, cw - 6, ch - 12, 0.38);
    }
    g.fillStyle = '#dfe8ee'; for (let y = 0; y < S; y += ch) g.fillRect(0, y, S, 9); // spandrels
    g.fillStyle = 'rgba(255,255,255,0.35)'; for (let y = 0; y < S; y += ch) g.fillRect(0, y + 9, S, 1);
    g.fillStyle = '#c9d4db'; for (let x = 0; x < S; x += cw) g.fillRect(x, 0, 3, S); // mullions
    noise(1500, 0.05);
  } else if (type === 'condo') {
    g.fillStyle = '#f4f1ea'; g.fillRect(0, 0, S, S);
    noise(5000, 0.06);
    const cw = 128;
    for (let y = 0; y < S; y += cw) for (let x = 0; x < S; x += cw) {
      // window with frame and sky reflection
      g.fillStyle = '#8e8a82'; g.fillRect(x + 16, y + 20, 96, 74);
      const gr = g.createLinearGradient(x, y + 22, x, y + 92); gr.addColorStop(0, '#9fc3dc'); gr.addColorStop(1, '#3e5a70');
      g.fillStyle = gr; g.fillRect(x + 19, y + 23, 90, 68);
      g.fillStyle = '#d8d6d0'; g.fillRect(x + 62, y + 23, 4, 68);
      if (r() < 0.5) { g.fillStyle = ['#e8d8c0', '#c9b8a6', '#f1ece4', '#b7c4cf'][(r() * 4) | 0]; g.fillRect(x + 19 + (r() < 0.5 ? 0 : 46), y + 23, 44, 68); } // curtains
      lit(x + 19, y + 23, 90, 68, 0.5);
      // balcony slab and railing
      g.fillStyle = '#dcd8cf'; g.fillRect(x + 4, y + 100, 120, 9);
      g.fillStyle = 'rgba(0,0,0,0.18)'; g.fillRect(x + 4, y + 109, 120, 4);
      g.fillStyle = 'rgba(160,190,205,0.45)'; g.fillRect(x + 6, y + 80, 116, 20);
      g.fillStyle = '#9aa1a6'; g.fillRect(x + 6, y + 79, 116, 3);
      if (r() < 0.55) ac(x + 88 - (r() < 0.5 ? 70 : 0), y + 82, 26);
      if (r() < 0.3) { g.fillStyle = '#4f7a3a'; g.beginPath(); g.arc(x + 20 + r() * 80, y + 78, 9, 0, 7); g.fill(); }
      if (r() < 0.25) { g.fillStyle = ['#e63946', '#3a86ff', '#ffd23f', '#ffffff'][(r() * 4) | 0]; g.fillRect(x + 30 + r() * 50, y + 82, 14, 12); } // laundry
    }
    grime(60, 0.08);
  } else { // Bangkok shophouse: ornate frames, shutters, AC units, a bit worn
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, S, S);
    noise(6000, 0.07);
    for (let i = 0; i < 18; i++) { g.fillStyle = `rgba(${200 + r() * 40 | 0},${190 + r() * 40 | 0},${170 + r() * 40 | 0},0.25)`; g.fillRect(r() * S, r() * S, 30 + r() * 120, 20 + r() * 80); } // faded paint
    const cw = 256;
    for (let y = 0; y < S; y += cw) for (let x = 0; x < S; x += cw) {
      for (const wx of [x + 34, x + 140]) {
        g.fillStyle = '#d9d0c0'; g.fillRect(wx - 6, y + 34, 94, 126); // frame
        g.fillStyle = '#ebe4d6'; g.beginPath(); g.moveTo(wx - 10, y + 36); g.lineTo(wx + 41, y + 14); g.lineTo(wx + 92, y + 36); g.fill(); // pediment
        const open = r();
        if (open < 0.5) { // shutters
          const col = ['#3d6b5a', '#6b4b3a', '#4a5f7a', '#7a3d3d'][(r() * 4) | 0];
          g.fillStyle = col; g.fillRect(wx, y + 40, 82, 112);
          g.strokeStyle = 'rgba(0,0,0,0.3)'; g.lineWidth = 2; for (let k = 0; k < 112; k += 8) { g.beginPath(); g.moveTo(wx, y + 40 + k); g.lineTo(wx + 82, y + 40 + k); g.stroke(); }
          g.fillStyle = 'rgba(0,0,0,0.4)'; g.fillRect(wx + 40, y + 40, 2, 112);
          lit(wx + 2, y + 42, 78, 108, 0.12);
        } else {
          const gr = g.createLinearGradient(0, y + 40, 0, y + 152); gr.addColorStop(0, '#6d8798'); gr.addColorStop(1, '#2c3a45');
          g.fillStyle = gr; g.fillRect(wx, y + 40, 82, 112);
          g.fillStyle = '#d9d0c0'; g.fillRect(wx + 39, y + 40, 4, 112); g.fillRect(wx, y + 92, 82, 4);
          g.strokeStyle = '#3a3a3a'; g.lineWidth = 2; for (let k = 6; k < 82; k += 10) { g.beginPath(); g.moveTo(wx + k, y + 40); g.lineTo(wx + k, y + 152); g.stroke(); } // window grille
          lit(wx, y + 40, 82, 112, 0.55);
        }
      }
      g.fillStyle = '#c8bfae'; g.fillRect(x + 10, y + 168, 236, 12); // ledge
      g.fillStyle = 'rgba(0,0,0,0.2)'; g.fillRect(x + 10, y + 180, 236, 5);
      if (r() < 0.75) ac(x + 30 + r() * 170, y + 186, 40);
      g.fillStyle = 'rgba(0,0,0,0.14)'; g.fillRect(x, y + 240, 256, 16);
    }
    grime(90, 0.1);
  }
  const map = toTexture(c, { repeat: true }); const emissiveMap = toTexture(lc, { repeat: true });
  facadeCache[type] = { map, emissiveMap }; return facadeCache[type];
}
function shade(hex, k) { const n = parseInt(hex.slice(1), 16); const f = (v) => Math.round(v * k); return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`; }

export function roofTexture() {
  const [c, g] = canvas(128); const r = rng(12);
  g.fillStyle = '#a7a39b'; g.fillRect(0, 0, 128, 128);
  for (let i = 0; i < 2000; i++) { const v = 140 + r() * 50 | 0; g.fillStyle = `rgba(${v},${v},${v},0.4)`; g.fillRect(r() * 128, r() * 128, 2, 2); }
  g.fillStyle = 'rgba(80,80,80,0.5)'; g.fillRect(20, 30, 26, 18); g.fillRect(80, 70, 30, 22);
  return toTexture(c, { repeat: true });
}

// Glowing sign with text (Thai, Chinese or English). Returns a texture.
export function signTexture(text, { bg = '#d4202b', fg = '#ffe680', vertical = false, border = '#ffd23f', w = 256, h = 128 } = {}) {
  const [c, g] = canvas(w, h);
  g.fillStyle = bg; g.fillRect(0, 0, w, h);
  g.strokeStyle = border; g.lineWidth = Math.max(4, w / 40); g.strokeRect(6, 6, w - 12, h - 12);
  g.fillStyle = fg; g.textAlign = 'center'; g.textBaseline = 'middle';
  const font = '"Noto Sans Thai","Noto Sans CJK SC","Noto Sans SC","Helvetica Neue",Arial,sans-serif';
  if (vertical) {
    const chars = [...text]; const step = (h - 30) / chars.length;
    g.font = `bold ${Math.min(w * 0.7, step * 0.9) | 0}px ${font}`;
    chars.forEach((ch, i) => g.fillText(ch, w / 2, 18 + step * (i + 0.5)));
  } else {
    let size = h * 0.55; g.font = `bold ${size | 0}px ${font}`;
    while (g.measureText(text).width > w - 30 && size > 10) { size -= 2; g.font = `bold ${size | 0}px ${font}`; }
    g.fillText(text, w / 2, h / 2 + 2);
  }
  return toTexture(c);
}

export function radialTexture(inner = 'rgba(255,255,255,1)', outer = 'rgba(255,255,255,0)', size = 128) {
  const [c, g] = canvas(size);
  const gr = g.createRadialGradient(size / 2, size / 2, 0, size / 2, size / 2, size / 2);
  gr.addColorStop(0, inner); gr.addColorStop(1, outer);
  g.fillStyle = gr; g.fillRect(0, 0, size, size);
  return toTexture(c);
}

export function cloudTexture(seed) {
  const [c, g] = canvas(256, 128); const r = rng(seed);
  for (let i = 0; i < 16; i++) {
    const x = 50 + r() * 156, y = 60 + r() * 30, rad = 18 + r() * 34;
    const gr = g.createRadialGradient(x, y - rad * 0.3, 0, x, y, rad);
    gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(0.7, 'rgba(245,248,255,0.8)'); gr.addColorStop(1, 'rgba(230,238,250,0)');
    g.fillStyle = gr; g.beginPath(); g.arc(x, y, rad, 0, 7); g.fill();
  }
  return toTexture(c);
}

export function checkerTexture(n = 8) {
  const [c, g] = canvas(256, 64);
  const s = 256 / (n * 4);
  for (let y = 0; y < 64 / s; y++) for (let x = 0; x < n * 4; x++) {
    g.fillStyle = (x + y) % 2 ? '#111' : '#fafafa'; g.fillRect(x * s, y * s, s, s);
  }
  return toTexture(c, { repeat: true });
}

export function waterTexture() {
  const [c, g] = canvas(256); const r = rng(4);
  g.fillStyle = '#2f8fb0'; g.fillRect(0, 0, 256, 256);
  for (let i = 0; i < 260; i++) {
    g.strokeStyle = `rgba(200,240,255,${0.15 + r() * 0.35})`; g.lineWidth = 1 + r() * 2;
    const x = r() * 256, y = r() * 256, l = 6 + r() * 20;
    g.beginPath(); g.moveTo(x, y); g.quadraticCurveTo(x + l / 2, y - 3, x + l, y); g.stroke();
  }
  return toTexture(c, { repeat: true });
}
