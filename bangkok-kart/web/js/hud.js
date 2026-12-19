// 2D heads-up display drawn on a canvas above the 3D view, one block per split-screen viewport.
import { ITEMS } from './race.js';

const ORD = (n) => n + (n === 1 ? 'st' : n === 2 ? 'nd' : n === 3 ? 'rd' : 'th');
const FONT = '"Baloo 2","Arial Rounded MT Bold","Helvetica Neue",Arial,sans-serif';

export function drawItemIcon(g, item, x, y, r) {
  g.save(); g.translate(x, y); g.lineJoin = 'round';
  if (item === 'chilli') {
    g.fillStyle = '#ff7b00'; for (const [dx, h] of [[-0.55, 0.5], [-0.75, 0.3], [-0.35, 0.35]]) { g.beginPath(); g.moveTo(r * dx, r * 0.5); g.quadraticCurveTo(r * (dx - 0.25), r * (0.5 - h), r * (dx - 0.05), r * (0.15 - h)); g.quadraticCurveTo(r * (dx + 0.2), r * (0.45 - h), r * (dx + 0.2), r * 0.5); g.fill(); }
    g.rotate(-0.5); g.fillStyle = '#e5383b'; g.beginPath(); g.moveTo(-r * 0.15, -r * 0.6); g.quadraticCurveTo(r * 0.9, -r * 0.3, r * 0.2, r * 0.85); g.quadraticCurveTo(r * 0.15, r * 0.1, -r * 0.45, -r * 0.35); g.fill();
    g.fillStyle = '#2bb673'; g.fillRect(-r * 0.35, -r * 0.8, r * 0.3, r * 0.3); g.fillStyle = 'rgba(255,255,255,0.5)'; g.beginPath(); g.ellipse(r * 0.1, -r * 0.2, r * 0.08, r * 0.25, -0.5, 0, 7); g.fill();
  } else if (item === 'coconut') {
    g.fillStyle = '#6aa84f'; g.beginPath(); g.arc(0, r * 0.1, r * 0.7, 0, 7); g.fill();
    g.fillStyle = '#f5f0dc'; g.beginPath(); g.ellipse(0, -r * 0.45, r * 0.35, r * 0.15, 0, 0, 7); g.fill();
    g.strokeStyle = '#ff6fb5'; g.lineWidth = r * 0.12; g.beginPath(); g.moveTo(r * 0.05, -r * 0.45); g.lineTo(r * 0.35, -r * 0.95); g.stroke();
  } else if (item === 'durian') {
    g.fillStyle = '#9bb33c'; g.beginPath();
    for (let i = 0; i < 24; i++) { const a = i / 24 * Math.PI * 2, rr = i % 2 ? r * 0.62 : r * 0.82; g.lineTo(Math.cos(a) * rr, Math.sin(a) * rr * 1.1); }
    g.fill(); g.fillStyle = '#6b7f22'; g.fillRect(-r * 0.08, -r * 1.0, r * 0.16, r * 0.3);
    g.strokeStyle = '#7fb800'; g.lineWidth = r * 0.1; g.lineCap = 'round';
    for (const dx of [-0.5, 0.45]) { g.beginPath(); g.moveTo(r * dx, -r * 0.7); g.bezierCurveTo(r * (dx - 0.2), -r * 0.9, r * (dx + 0.2), -r * 1.0, r * dx, -r * 1.25); g.stroke(); }
  } else if (item === 'horn') {
    g.fillStyle = '#ffd23f'; g.beginPath(); g.moveTo(-r * 0.7, -r * 0.15); g.lineTo(r * 0.2, -r * 0.6); g.lineTo(r * 0.2, r * 0.6); g.lineTo(-r * 0.7, r * 0.15); g.fill();
    g.fillStyle = '#e63946'; g.beginPath(); g.arc(-r * 0.75, 0, r * 0.22, 0, 7); g.fill();
    g.strokeStyle = '#ffd23f'; g.lineWidth = r * 0.1; for (const k of [0.45, 0.7]) { g.beginPath(); g.arc(r * 0.2, 0, r * k, -0.7, 0.7); g.stroke(); }
  } else if (item === 'turbo') {
    g.fillStyle = '#1d7bf2'; g.fillRect(-r * 0.7, -r * 0.1, r * 1.3, r * 0.5); g.fillStyle = '#ffd23f'; g.fillRect(-r * 0.75, -r * 0.6, r * 1.2, r * 0.12);
    g.fillStyle = '#ccc'; g.fillRect(-r * 0.65, -r * 0.5, r * 0.06, r * 0.45); g.fillRect(r * 0.3, -r * 0.5, r * 0.06, r * 0.45);
    g.fillStyle = '#222'; for (const xx of [-r * 0.45, r * 0.45]) { g.beginPath(); g.arc(xx, r * 0.45, r * 0.2, 0, 7); g.fill(); }
    g.fillStyle = '#ff9f1c'; g.beginPath(); g.moveTo(-r * 0.75, r * 0.05); g.lineTo(-r * 1.0, r * 0.15); g.lineTo(-r * 0.75, r * 0.3); g.fill();
  }
  g.restore();
}

function outlined(g, text, x, y, size, fill, stroke = '#1b1b2f', align = 'center') {
  g.font = `900 ${size | 0}px ${FONT}`; g.textAlign = align; g.textBaseline = 'middle';
  g.lineWidth = Math.max(3, size * 0.14); g.strokeStyle = stroke; g.lineJoin = 'round'; g.strokeText(text, x, y);
  g.fillStyle = fill; g.fillText(text, x, y);
}

export class HUD {
  constructor(cv) { this.cv = cv; this.g = cv.getContext('2d'); this.msgs = new Map(); }
  resize(w, h, dpr) { this.cv.width = w * dpr; this.cv.height = h * dpr; this.cv.style.width = w + 'px'; this.cv.style.height = h + 'px'; this.dpr = dpr; this.w = w; this.h = h; }
  message(kart, text, color = '#ffd23f', time = 1.6) { this.msgs.set(kart, { text, color, t: time, max: time }); }
  clear() { this.g.setTransform(1, 0, 0, 1, 0, 0); this.g.clearRect(0, 0, this.cv.width, this.cv.height); }

  draw(race, views, dt) {
    const g = this.g; this.clear(); g.setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
    for (const [k, m] of this.msgs) { m.t -= dt; if (m.t <= 0) this.msgs.delete(k); }
    for (const v of views) this.drawView(race, v);
    // countdown, centred on the whole screen
    if (race.state === 'countdown' && race.countdown < 3.2) {
      const n = Math.ceil(race.countdown), f = race.countdown % 1;
      outlined(g, String(n), this.w / 2, this.h / 2, Math.min(this.w, this.h) * (0.22 + (1 - f) * 0.05), ['#2bb673', '#ffd23f', '#e63946'][n - 1] || '#fff');
    } else if (race.state === 'race' && race.t - race.goT < 1) {
      const a = 1 - (race.t - race.goT); g.globalAlpha = a; outlined(g, 'GO!', this.w / 2, this.h / 2, Math.min(this.w, this.h) * 0.28 * (1 + (1 - a) * 0.4), '#2bb673'); g.globalAlpha = 1;
    }
    this.drawMinimap(race, views);
  }

  drawView(race, v) {
    const g = this.g, k = v.kart, { x, y, w, h } = v; const s = Math.min(w, h) / 540;
    g.save(); g.beginPath(); g.rect(x, y, w, h); g.clip();
    // speed lines when boosting
    if (k.boost > 0 || k.turbo > 0) {
      g.strokeStyle = 'rgba(255,255,255,0.35)'; g.lineWidth = 2 * s;
      for (let i = 0; i < 26; i++) { const a = Math.random() * Math.PI * 2, r0 = Math.max(w, h) * (0.38 + Math.random() * 0.1); g.beginPath(); g.moveTo(x + w / 2 + Math.cos(a) * r0, y + h / 2 + Math.sin(a) * r0); g.lineTo(x + w / 2 + Math.cos(a) * r0 * 1.6, y + h / 2 + Math.sin(a) * r0 * 1.6); g.stroke(); }
    }
    // Chilli Super Boost: a red-hot glow round the edges; Durian Stink Attack: a green haze with stink lines
    if (k.chilli > 0 || k.stink > 0) {
      const hot = k.chilli > 0, a = Math.min(1, (hot ? k.chilli : k.stink) / 0.6);
      const vg = g.createRadialGradient(x + w / 2, y + h / 2, Math.min(w, h) * (hot ? 0.38 : 0.2), x + w / 2, y + h / 2, Math.max(w, h) * 0.72);
      vg.addColorStop(0, 'rgba(0,0,0,0)'); vg.addColorStop(1, hot ? `rgba(255,60,0,${0.5 * a})` : `rgba(120,190,40,${0.62 * a})`);
      g.fillStyle = vg; g.fillRect(x, y, w, h);
      if (!hot) {
        g.strokeStyle = `rgba(110,160,30,${0.7 * a})`; g.lineWidth = 5 * s; g.lineCap = 'round';
        for (let i = 0; i < 6; i++) { const cx = x + w * (0.15 + i * 0.14), cy = y + h * (0.25 + 0.5 * ((i * 37) % 5) / 5) - (race.t * 40 * s) % (40 * s);
          g.beginPath(); for (let j = 0; j <= 10; j++) { const yy = cy - j * 7 * s; g[j ? 'lineTo' : 'moveTo'](cx + Math.sin(j * 0.9 + race.t * 5 + i) * 8 * s, yy); } g.stroke(); }
      }
    }
    const pad = 18 * s;
    // item box
    const R = 46 * s, bx = x + pad + R, by = y + pad + R;
    const gr = g.createRadialGradient(bx, by - R * 0.4, R * 0.2, bx, by, R); gr.addColorStop(0, 'rgba(255,255,255,0.95)'); gr.addColorStop(1, 'rgba(200,225,255,0.85)');
    g.fillStyle = gr; g.beginPath(); g.arc(bx, by, R, 0, 7); g.fill(); g.lineWidth = 5 * s; g.strokeStyle = k.char.color; g.stroke();
    const item = k.roulette > 0 ? ITEMS[Math.floor(race.t * 14) % ITEMS.length] : k.item;
    if (item) drawItemIcon(g, item, bx, by, R * 0.75);
    // face + name
    const fx = bx + R + 14 * s;
    g.drawImage(k.char.face, fx, by - 26 * s, 52 * s, 52 * s);
    outlined(g, k.char.name, fx + 60 * s, by - 6 * s, 24 * s, '#fff', '#1b1b2f', 'left');
    // lap or distance
    let lapTxt;
    if (race.track.closed) lapTxt = `LAP ${Math.min(race.laps, Math.max(1, k.lap + 1))}/${race.laps}`;
    else { const left = Math.max(0, race.finishS - k.s); lapTxt = left > 950 ? `${(left / 1000).toFixed(1)} km` : `${Math.round(left / 10) * 10} m`; }
    outlined(g, lapTxt, fx + 60 * s, by + 22 * s, 26 * s, '#ffd23f', '#1b1b2f', 'left');
    // place
    const ri = x + w >= this.w - 2 ? (this.rightInset || 0) : 0; // leave room for the standings tower
    const pl = k.place; const pc = pl === 1 ? '#ffd23f' : pl === 2 ? '#e0e6ef' : pl === 3 ? '#ffae6b' : '#ffffff';
    outlined(g, String(pl), x + w - ri - pad - 70 * s, y + h - pad - 58 * s, 118 * s, pc);
    outlined(g, ORD(pl).slice(-2), x + w - ri - pad - 18 * s, y + h - pad - 86 * s, 40 * s, pc);
    // timer (single player)
    if (race.humans.length === 1 && race.state !== 'countdown') {
      const tt = k.finished ? k.finishTime - race.goT : race.t - race.goT;
      outlined(g, fmtTime(tt), x + w - pad, y + pad + 20 * s, 30 * s, '#fff', '#1b1b2f', 'right');
    }
    // drift charge pips
    if (k.drift) { const l = k.driftLevel(); for (let i = 0; i < 3; i++) { g.fillStyle = i < l ? ['#5ab0ff', '#ff9f1c', '#ff4fd8'][i] : 'rgba(255,255,255,0.35)'; g.beginPath(); g.arc(x + w / 2 + (i - 1) * 26 * s, y + h - 40 * s, 9 * s, 0, 7); g.fill(); } }
    // messages
    const m = this.msgs.get(k);
    if (m) { const a = Math.min(1, m.t / 0.3); g.globalAlpha = a; outlined(g, m.text, x + w / 2, y + h * 0.32, 64 * s * (1 + (1 - Math.min(1, (m.max - m.t) / 0.2)) * 0.4), m.color); g.globalAlpha = 1; }
    if (k.finished) outlined(g, k.place === 1 ? 'WINNER!' : 'FINISH!', x + w / 2, y + h * 0.45, 84 * s, k.place === 1 ? '#ffd23f' : '#ffffff');
    if (k.spin > 0) outlined(g, '★', x + w / 2 + Math.sin(race.t * 20) * 30 * s, y + h * 0.55, 40 * s, '#ffe066');
    g.restore();
  }

  drawMinimap(race, views) {
    const g = this.g, tr = race.track;
    if (!this.mapPts) {
      let a = 1e9, b = -1e9, c = 1e9, d = -1e9; for (let i = 0; i < tr.n; i++) { a = Math.min(a, tr.x[i]); b = Math.max(b, tr.x[i]); c = Math.min(c, tr.z[i]); d = Math.max(d, tr.z[i]); }
      this.mapB = [a, b, c, d];
    }
    const [a, b, c, d] = this.mapB;
    const split = views.length > 1; const size = Math.min(this.w, this.h) * (split ? 0.22 : 0.26);
    const sc = size / Math.max(b - a, d - c); const mw = (b - a) * sc, mh = (d - c) * sc;
    const ox = split ? this.w / 2 - mw / 2 : 24, oy = split ? this.h / 2 - mh / 2 : this.h - mh - 24;
    if (split && views.length === 2) { /* centred between halves */ }
    const P = (px, pz) => [ox + (px - a) * sc, oy + (pz - c) * sc];
    g.lineJoin = 'round'; g.lineCap = 'round';
    for (const [col, lw] of [['rgba(20,20,40,0.55)', 11], ['rgba(255,255,255,0.92)', 6]]) {
      g.strokeStyle = col; g.lineWidth = lw; g.beginPath();
      for (let i = 0; i < tr.n; i += 2) { const [X, Y] = P(tr.x[i], tr.z[i]); i ? g.lineTo(X, Y) : g.moveTo(X, Y); }
      if (tr.closed) g.closePath(); g.stroke();
    }
    const f = race.track.at(race.finishS); const [fx, fy] = P(f.x, f.z); g.fillStyle = '#111'; g.fillRect(fx - 4, fy - 4, 8, 8);
    const ks = [...race.karts].sort((p, q) => q.place - p.place);
    for (const k of ks) {
      const [X, Y] = P(k.pos.x, k.pos.z); const r = k.human ? 13 : 9;
      g.drawImage(k.char.face, X - r, Y - r, r * 2, r * 2);
    }
  }
}

export function fmtTime(t) { t = Math.max(0, t); const m = Math.floor(t / 60), s = t % 60; return `${m}:${s < 10 ? '0' : ''}${s.toFixed(2)}`; }
