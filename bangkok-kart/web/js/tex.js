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
export function facadeTexture(type) {
  const [c, g] = canvas(256); const r = rng(type.length * 77);
  if (type === 'tower') {
    g.fillStyle = '#9fc4d8'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 32) for (let x = 0; x < 256; x += 32) {
      const v = r(); g.fillStyle = `rgba(${30 + v * 40 | 0},${70 + v * 50 | 0},${100 + v * 60 | 0},0.75)`;
      g.fillRect(x + 2, y + 3, 28, 26);
    }
    g.fillStyle = 'rgba(235,245,255,0.9)';
    for (let y = 0; y < 256; y += 32) g.fillRect(0, y, 256, 3);
  } else if (type === 'condo') {
    g.fillStyle = '#f1ede4'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 64) for (let x = 0; x < 256; x += 64) {
      g.fillStyle = '#5b7f98'; g.fillRect(x + 10, y + 14, 44, 34);
      g.fillStyle = 'rgba(255,255,255,0.35)'; g.fillRect(x + 10, y + 14, 44, 6);
      g.fillStyle = '#d9d3c6'; g.fillRect(x + 4, y + 50, 56, 6); // balcony slab
    }
  } else { // shophouse: shutter on ground floor, windows with frames above
    g.fillStyle = '#ffffff'; g.fillRect(0, 0, 256, 256);
    for (let y = 0; y < 256; y += 128) for (let x = 0; x < 256; x += 128) {
      g.fillStyle = '#3d4b5a'; g.fillRect(x + 18, y + 22, 40, 54); g.fillRect(x + 70, y + 22, 40, 54);
      g.fillStyle = 'rgba(160,200,230,0.55)'; g.fillRect(x + 22, y + 26, 32, 20); g.fillRect(x + 74, y + 26, 32, 20);
      g.fillStyle = '#b9b2a6'; g.fillRect(x + 12, y + 80, 104, 8);
      g.fillStyle = 'rgba(0,0,0,0.12)'; g.fillRect(x, y + 120, 128, 8);
      if (r() < 0.5) { g.fillStyle = 'rgba(70,90,60,0.6)'; g.fillRect(x + 20, y + 76, 86, 6); }
    }
  }
  return toTexture(c, { repeat: true });
}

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
