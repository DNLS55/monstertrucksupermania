// Screens and overlays: title, character select, inventory, map, documents, dialogs, keypad, game over, results.
import { ITEMS, FILES, CHARACTERS, DIFFICULTY } from './data.js';
import { ROOMS } from './rooms.js';
import { sfx } from './audio.js';

const $ = (id) => document.getElementById(id);
const screen = $('screen');

export function hud() {
  return { ammo: $('ammo'), prompt: $('prompt'), toast: $('toast'), subtitle: $('subtitle'), hurt: $('vignette-hurt'), fade: $('fade') };
}

let toastT = 0;
export function toast(text, secs = 3) { const t = $('toast'); t.innerHTML = text; t.classList.remove('hidden'); toastT = secs; }
let subQ = [], subT = 0;
export function subtitle(lines) { subQ.push(...(Array.isArray(lines) ? lines : [lines])); if (subT <= 0) nextSub(); }
function nextSub() { const s = $('subtitle'); const l = subQ.shift(); if (!l) { s.classList.add('hidden'); subT = 0; return; } s.innerHTML = l; s.classList.remove('hidden'); subT = 3 + l.replace(/<[^>]+>/g, '').length * 0.06; }
export function tickHud(dt) {
  if (toastT > 0) { toastT -= dt; if (toastT <= 0) $('toast').classList.add('hidden'); }
  if (subT > 0) { subT -= dt; if (subT <= 0) nextSub(); }
}
export function corner(html) { const c = $('corner'); if (!html) { c.classList.add('hidden'); return; } if (c.dataset.h !== html) { c.innerHTML = html; c.dataset.h = html; } c.classList.remove('hidden'); }
export function tutorialCard(step, n, text, skip, done) {
  const c = $('tutorial');
  if (!text) { c.classList.add('hidden'); return; }
  const h = `<div class="tt">Tutorial · ${step} of ${n}</div><div class="tx">${text}</div><div class="bar"><i style="width:${(done ? step : step - 1) / n * 100}%"></i></div><div class="sk">${skip}</div>`;
  if (c.dataset.h !== h) { c.innerHTML = h; c.dataset.h = h; }
  c.classList.toggle('done', !!done); c.classList.remove('hidden');
}
export function clearSubs() { subQ = []; subT = 0; $('subtitle').classList.add('hidden'); }
export function prompt(html) { const p = $('prompt'); if (!html) { p.classList.add('hidden'); return; } p.innerHTML = html; p.classList.remove('hidden'); }

export function fade(to, secs = 0.5) { const f = $('fade'); f.style.transition = `opacity ${secs}s`; f.style.opacity = String(to); return new Promise((r) => setTimeout(r, secs * 1000 + 30)); }

export function showScreen(html, cls = '') { screen.innerHTML = `<div class="panel ${cls}">${html}</div>`; screen.classList.add('on'); document.body.classList.add('screen-on'); }
export function hideScreen() { screen.classList.remove('on'); screen.innerHTML = ''; document.body.classList.remove('screen-on'); }

// ---------- generic menu helper ----------
// A Menu is driven by the game loop: menu.update(input) returns a chosen key or null.
export class Menu {
  constructor(items, opts = {}) { this.items = items; this.sel = opts.sel || 0; this.onRender = opts.render; this.horizontal = opts.horizontal; this.skip(); }
  skip(dir = 1) { let n = 0; while (this.items[this.sel] && this.items[this.sel].dis && n++ < this.items.length) this.sel = (this.sel + dir + this.items.length) % this.items.length; }
  update(inp) {
    const n = inp.nav, prev = this.sel;
    if (this.horizontal ? n.left : n.up) { this.sel = (this.sel - 1 + this.items.length) % this.items.length; this.skip(-1); }
    if (this.horizontal ? n.right : n.down) { this.sel = (this.sel + 1) % this.items.length; this.skip(1); }
    if (prev !== this.sel) { sfx('menu'); this.onRender && this.onRender(); }
    const it = this.items[this.sel];
    if (it && it.adjust && (this.horizontal ? (n.up || n.down) : (n.left || n.right))) { it.adjust(this.horizontal ? (n.up ? 1 : -1) : (n.right ? 1 : -1)); sfx('menu'); this.onRender && this.onRender(); }
    if (n.ok && it && !it.dis) { sfx('select'); return it.key; }
    if (n.back) return '__back';
    return null;
  }
  html() { return `<div class="menu">${this.items.map((it, i) => `<div class="item ${i === this.sel ? 'sel' : ''} ${it.dis ? 'dis' : ''}">${it.label}${it.val !== undefined ? `<span class="val">${typeof it.val === 'function' ? it.val() : it.val}</span>` : ''}</div>`).join('')}</div>`; }
}

export function titleHTML(menu, inp, note) {
  return `<div class="title-wrap"><div class="game-title">NIGHT <span>RESIDENTS</span></div><div class="game-sub">Manila Hotel Horror</div>${menu.html()}</div>
    <div class="hint">${inp.glyph('a')} Select &nbsp; ${inp.glyph('b')} Back &nbsp;&nbsp; Best with a controller · ${inp.kind === 'pad' ? 'Controller connected' : inp.kind === 'remote' ? 'Using the TV remote – a controller is recommended' : 'Keyboard'}</div>
    <div class="footer-note">${note || ''}</div>`;
}

export function charSelectHTML(sel, inp) {
  const c = ['raf', 'mira'].map((k, i) => { const ch = CHARACTERS[k]; return `<div class="char ${i === sel ? 'sel' : ''}"><div class="nm">${ch.name}</div><div class="rl">${ch.role}</div><div class="ds">${ch.desc}</div></div>`; }).join('');
  return `<div class="title-wrap" style="top:8vh"><div class="heading">Choose your survivor<small>Typhoon signal no. 3 · Manila · 00:40</small></div></div><div class="chars">${c}</div><div class="hint">${inp.glyph('a')} Choose &nbsp; ${inp.glyph('b')} Back</div>`;
}

// ---------- inventory ----------
const ICON_CACHE = {};
function icon(item) {
  if (ICON_CACHE[item]) return ICON_CACHE[item];
  const c = document.createElement('canvas'); c.width = c.height = 128; const x = c.getContext('2d');
  x.translate(64, 64); x.lineJoin = 'round';
  const it = ITEMS[item] || {};
  const metal = (a, b) => { const g = x.createLinearGradient(-40, -40, 40, 40); g.addColorStop(0, a); g.addColorStop(1, b); return g; };
  if (item === 'pistol' || item === 'compact') { x.rotate(-0.2); x.fillStyle = metal('#666', '#222'); x.fillRect(-42, -18, 80, 18); x.fillStyle = '#1a1a1a'; x.beginPath(); x.moveTo(-36, 0); x.lineTo(-14, 0); x.lineTo(-20, 38); x.lineTo(-40, 36); x.fill(); x.strokeStyle = '#555'; x.lineWidth = 3; x.beginPath(); x.arc(-6, 6, 8, 0, Math.PI); x.stroke(); }
  else if (item === 'shotgun') { x.rotate(-0.5); x.fillStyle = '#7a4a22'; x.fillRect(-58, -6, 34, 14); x.fillStyle = metal('#555', '#222'); x.fillRect(-26, -8, 86, 8); x.fillRect(-26, 2, 70, 6); x.fillStyle = '#8a5a2a'; x.fillRect(14, 0, 22, 10); }
  else if (item === 'knife') { x.rotate(-0.7); x.fillStyle = metal('#eee', '#888'); x.beginPath(); x.moveTo(-10, -6); x.lineTo(46, -2); x.lineTo(-10, 6); x.fill(); x.fillStyle = '#111'; x.fillRect(-44, -7, 34, 14); }
  else if (item === 'ammo') { x.fillStyle = '#3a4a2a'; x.fillRect(-34, -24, 68, 50); x.fillStyle = '#c9b06a'; for (let i = 0; i < 5; i++) { x.fillRect(-28 + i * 12, -38, 8, 16); x.beginPath(); x.arc(-24 + i * 12, -38, 4, Math.PI, 0); x.fill(); } x.fillStyle = '#ddd'; x.font = 'bold 14px Arial'; x.fillText('9mm', -16, 6); }
  else if (item === 'shells') { x.fillStyle = '#8a1a12'; x.fillRect(-34, -24, 68, 50); x.fillStyle = '#c33'; for (let i = 0; i < 4; i++) { x.fillRect(-28 + i * 15, -40, 11, 20); x.fillStyle = '#c9a24a'; x.fillRect(-28 + i * 15, -24, 11, 6); x.fillStyle = '#c33'; } x.fillStyle = '#eee'; x.font = 'bold 14px Arial'; x.fillText('12G', -14, 8); }
  else if (item === 'lagundi') { x.strokeStyle = '#3a5a22'; x.lineWidth = 4; x.beginPath(); x.moveTo(0, 44); x.lineTo(0, -10); x.stroke(); for (const [a, l] of [[-0.9, 0], [0.9, 0], [-0.6, 14], [0.6, 14], [0, -8]]) { x.save(); x.translate(0, -10 + l); x.rotate(a); x.fillStyle = '#4a7a2e'; x.beginPath(); x.ellipse(0, -22, 9, 24, 0, 0, 7); x.fill(); x.restore(); } }
  else if (item === 'bandage') { x.fillStyle = '#e8e4da'; x.beginPath(); x.arc(0, 0, 32, 0, 7); x.fill(); x.fillStyle = '#c9c2b0'; x.beginPath(); x.arc(0, 0, 10, 0, 7); x.fill(); }
  else if (item === 'aidkit') { x.fillStyle = '#e8e4da'; x.fillRect(-40, -28, 80, 56); x.fillStyle = '#b11'; x.fillRect(-7, -20, 14, 40); x.fillRect(-20, -7, 40, 14); }
  else if (item === 'champKey' || item === 'pavKey' || item === 'gateKey') { x.strokeStyle = item === 'pavKey' ? '#777' : item === 'gateKey' ? '#8a6a4a' : '#d4a640'; x.lineWidth = 9; x.beginPath(); x.arc(-26, 0, 16, 0, 7); x.stroke(); x.beginPath(); x.moveTo(-10, 0); x.lineTo(44, 0); x.moveTo(30, 0); x.lineTo(30, 16); x.moveTo(42, 0); x.lineTo(42, 12); x.stroke(); if (item === 'champKey') { x.fillStyle = '#c22'; x.fillRect(-30, 16, 8, 26); } }
  else if (item === 'secCard') { x.fillStyle = '#dde'; x.fillRect(-40, -26, 80, 52); x.fillStyle = '#2a4a8a'; x.fillRect(-40, -26, 80, 14); x.fillStyle = '#8a1010'; x.globalAlpha = 0.6; x.beginPath(); x.arc(18, 12, 14, 0, 7); x.fill(); }
  else if (item === 'sun' || item === 'star' || item === 'sea') {
    x.fillStyle = metal(item === 'sun' ? '#ffe08a' : item === 'star' ? '#f4f4f4' : '#d49a5a', item === 'sun' ? '#a87420' : item === 'star' ? '#8a8a8a' : '#6a4420'); x.beginPath(); x.arc(0, 0, 44, 0, 7); x.fill();
    x.strokeStyle = 'rgba(0,0,0,0.45)'; x.lineWidth = 3; x.beginPath(); x.arc(0, 0, 36, 0, 7); x.stroke(); x.fillStyle = 'rgba(0,0,0,0.4)';
    if (item === 'sun') { x.beginPath(); x.arc(0, 0, 12, 0, 7); x.fill(); for (let i = 0; i < 8; i++) { x.save(); x.rotate(i * Math.PI / 4); x.beginPath(); x.moveTo(-4, -16); x.lineTo(0, -32); x.lineTo(4, -16); x.fill(); x.restore(); } }
    if (item === 'star') { x.beginPath(); for (let i = 0; i < 10; i++) { const r = i % 2 ? 12 : 28, a = i * Math.PI / 5 - Math.PI / 2; x.lineTo(Math.cos(a) * r, Math.sin(a) * r); } x.fill(); }
    if (item === 'sea') { x.lineWidth = 5; x.strokeStyle = 'rgba(0,0,0,0.45)'; for (let k = 0; k < 3; k++) { x.beginPath(); for (let i = -28; i <= 28; i += 4) x.lineTo(i, -10 + k * 12 + Math.sin(i / 6) * 5); x.stroke(); } }
  }
  else { x.fillStyle = '#aaa'; x.fillRect(-30, -30, 60, 60); }
  ICON_CACHE[item] = c.toDataURL();
  return ICON_CACHE[item];
}

export function inventoryHTML(g, st) {
  const p = g.player, inv = g.state.inv;
  const status = p.hp > p.maxHp * 0.6 ? ['FINE', '#7bd389'] : p.hp > p.maxHp * 0.25 ? ['CAUTION', '#e8c14a'] : ['DANGER', '#e0503a'];
  const slots = [];
  for (let i = 0; i < 8; i++) {
    const s = inv[i];
    if (!s) { slots.push(`<div class="slot ${st.sel === i ? 'sel' : ''}"></div>`); continue; }
    const it = ITEMS[s.item];
    const cnt = it.kind === 'weapon' && it.mag ? `<div class="cnt ${s.loaded === 0 ? 'low' : ''}">${s.loaded}</div>` : (s.qty > 1 || it.kind === 'ammo') ? `<div class="cnt">${s.qty}</div>` : '';
    slots.push(`<div class="slot ${st.sel === i ? 'sel' : ''} ${g.state.equip === i ? 'equip' : ''}"><img src="${icon(s.item)}" style="width:13vh;height:13vh">${cnt}</div>`);
  }
  const cur = inv[st.sel];
  const desc = st.tab === 'files' ? '' : cur ? `<b>${ITEMS[cur.item].name}</b>${ITEMS[cur.item].desc}` : '<b>—</b>Empty slot.';
  const ctx = st.ctx ? `<div class="ctx" style="left:${40 + (st.sel % 4) * 18.6}vh;top:${30 + Math.floor(st.sel / 4) * 18.6}vh">${st.ctx.items.map((c, i) => `<div class="${i === st.ctx.sel ? 'sel' : ''}">${c.label}</div>`).join('')}</div>` : '';
  const equipped = g.state.equip != null && inv[g.state.equip] ? ITEMS[inv[g.state.equip].item].name : 'Combat Knife';
  const tabs = `<div class="tabs"><span class="${st.tab === 'items' ? 'on' : ''}">Items</span><span class="${st.tab === 'files' ? 'on' : ''}">Files</span><span class="${st.tab === 'map' ? 'on' : ''}">Map</span></div>`;
  if (st.tab === 'files') {
    const files = g.state.files;
    const list = files.length ? files.map((f, i) => `<div class="item ${i === st.fileSel ? 'sel' : ''}">${FILES[f].title}</div>`).join('') : '<div class="item dis">No documents yet.</div>';
    return `${tabs}<div class="inv" style="grid-template-columns:1fr"><div class="menu" style="margin-top:2vh">${list}</div></div><div class="hint">${g.input.glyph('a')} Read &nbsp; ${g.input.glyph('l1')}${g.input.glyph('r1')} Tabs &nbsp; ${g.input.glyph('b')} Close</div>`;
  }
  return `${tabs}<div class="inv">
    <div class="vitals"><div class="who">${CHARACTERS[g.state.who].name}</div><div class="st" style="color:${status[1]}">${status[0]}</div><canvas id="ecg" width="300" height="100"></canvas>
      <div class="eq">Equipped<b>${equipped}</b></div><div class="eq">Time<b>${fmtTime(g.state.time)}</b></div></div>
    <div><div class="slots">${slots.join('')}</div><div class="desc" style="margin-top:3vh">${desc}</div></div></div>${ctx}
    <div class="hint">${g.input.glyph('a')} Use / Equip &nbsp; ${g.input.glyph('x')} Combine ammo &nbsp; ${g.input.glyph('l1')}${g.input.glyph('r1')} Tabs &nbsp; ${g.input.glyph('b')} Close</div>`;
}

export function drawECG(g, t) {
  const c = document.getElementById('ecg'); if (!c) return;
  const x = c.getContext('2d'), p = g.player, w = c.width, h = c.height;
  const col = p.hp > p.maxHp * 0.6 ? '#7bd389' : p.hp > p.maxHp * 0.25 ? '#e8c14a' : '#e0503a';
  const rate = p.hp > p.maxHp * 0.6 ? 1.1 : p.hp > p.maxHp * 0.25 ? 1.6 : 2.3;
  x.fillStyle = '#060806'; x.fillRect(0, 0, w, h);
  x.strokeStyle = 'rgba(120,200,140,0.08)'; for (let i = 0; i < w; i += 20) { x.beginPath(); x.moveTo(i, 0); x.lineTo(i, h); x.stroke(); }
  x.strokeStyle = col; x.lineWidth = 2.5; x.beginPath();
  for (let i = 0; i < w; i++) {
    const ph = ((i / w) * 2 - t * rate * 0.6) % 1, u = (ph + 1) % 1;
    let y = 0; if (u > 0.4 && u < 0.43) y = -10; else if (u > 0.45 && u < 0.48) y = 38; else if (u > 0.48 && u < 0.51) y = -18; else if (u > 0.6 && u < 0.68) y = 6 * Math.sin((u - 0.6) / 0.08 * Math.PI);
    if (i === 0) x.moveTo(i, h / 2 - y); else x.lineTo(i, h / 2 - y);
  }
  x.stroke();
}

export function fmtTime(s) { s = Math.floor(s); return `${Math.floor(s / 3600)}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; }

// ---------- map ----------
export function mapHTML(g, floor) {
  return `<div class="tabs"><span>Items</span><span>Files</span><span class="on">Map</span></div>
  <div class="mapwrap"><canvas id="mapc" width="1400" height="900"></canvas><div class="legend"><div class="heading" style="font-size:3vh">${floor === 'G' ? 'Ground floor' : floor === 'M' ? 'Mezzanine' : 'Fifth floor'}<small>${g.state.hasMap ? 'Manila Hotel' : 'No hotel map yet'}</small></div><br>
  <div><span class="sw" style="background:#3a6a8a"></span>Explored</div><div><span class="sw" style="background:#7a2a2a"></span>Items left</div><div><span class="sw" style="background:#2a2a2a"></span>Not visited</div><div><span class="sw" style="background:#3a7a4a"></span>Safe room</div><br>
  <div>${g.input.glyph('up')}${g.input.glyph('down')} Floors</div></div></div>
  <div class="hint">${g.input.glyph('l1')}${g.input.glyph('r1')} Tabs &nbsp; ${g.input.glyph('b')} Close</div>`;
}
export function drawMap(g, floor, t) {
  const c = document.getElementById('mapc'); if (!c) return;
  const x = c.getContext('2d'); x.clearRect(0, 0, c.width, c.height);
  const rooms = Object.entries(ROOMS).filter(([, r]) => r.map.f === floor);
  if (!rooms.length) return;
  let bx0 = 1e9, by0 = 1e9, bx1 = -1e9, by1 = -1e9;
  for (const [, r] of rooms) { const [a, b, cc, d] = r.map.r; bx0 = Math.min(bx0, a); by0 = Math.min(by0, b); bx1 = Math.max(bx1, cc); by1 = Math.max(by1, d); }
  const s = Math.min((c.width - 80) / (bx1 - bx0), (c.height - 80) / (by1 - by0), 26);
  const ox = (c.width - (bx1 - bx0) * s) / 2 - bx0 * s, oy = (c.height - (by1 - by0) * s) / 2 - by0 * s;
  for (const [id, r] of rooms) {
    const [a, b, cc, d] = r.map.r, visited = g.state.visited[id], known = g.state.hasMap || visited;
    if (!known) continue;
    const left = visited && g.itemsLeft(id);
    x.fillStyle = !visited ? '#1e1e1e' : r.safe ? '#2c5a38' : left ? '#5a2222' : '#2a4a62';
    x.fillRect(ox + a * s, oy + b * s, (cc - a) * s, (d - b) * s);
    x.strokeStyle = '#c9bea0'; x.lineWidth = 3; x.strokeRect(ox + a * s, oy + b * s, (cc - a) * s, (d - b) * s);
    x.fillStyle = '#e8e0c9'; x.font = `${Math.max(14, Math.min(24, s * 1.1))}px Georgia`; x.textAlign = 'center';
    x.fillText(r.name, ox + (a + cc) / 2 * s, oy + (b + d) / 2 * s + 6);
  }
  // player marker
  const cur = ROOMS[g.roomId];
  if (cur.map.f === floor && g.room) {
    const [a, b, cc, d] = cur.map.r, B = g.room.bounds;
    const px = a + (g.player.pos.x - B.x0) / (B.x1 - B.x0) * (cc - a), py = b + (g.player.pos.z - B.z0) / (B.z1 - B.z0) * (d - b);
    if (Math.sin(t * 6) > -0.3) { x.fillStyle = '#ff3b30'; x.beginPath(); x.arc(ox + px * s, oy + py * s, 9, 0, 7); x.fill(); }
  }
}

// ---------- documents ----------
export function docHTML(file, page, inp) {
  const f = FILES[file], n = f.pages.length;
  return `<div class="doc">${f.pages[page][0]}${n > 1 ? `<div class="page">${page + 1} / ${n}</div>` : ''}</div><div class="hint">${n > 1 ? `${inp.glyph('left')}${inp.glyph('right')} Page &nbsp; ` : ''}${inp.glyph('b')} Close</div>`;
}

export function dialogHTML(text, opts, sel) {
  return `<div class="dialog">${text}${opts ? `<div class="opts">${opts.map((o, i) => `<div class="${i === sel ? 'sel' : ''}">${o}</div>`).join('')}</div>` : ''}</div>`;
}

export function keypadHTML(digits, sel, inp) {
  return `<div class="keypad"><div class="lbl">Cornerstone case – combination</div><div class="digits">${digits.map((d, i) => `<div class="digit ${i === sel ? 'sel' : ''}">${d}</div>`).join('')}</div></div>
  <div class="hint">${inp.glyph('left')}${inp.glyph('right')} Choose wheel &nbsp; ${inp.glyph('up')}${inp.glyph('down')} Turn &nbsp; ${inp.glyph('a')} Try &nbsp; ${inp.glyph('b')} Leave</div>`;
}

export function boxHTML(g, st) {
  const inv = g.state.inv, box = g.state.box;
  const cell = (s, i, side) => {
    const sel = st.side === side && st.sel === i;
    if (!s) return `<div class="slot ${sel ? 'sel' : ''}"></div>`;
    const it = ITEMS[s.item];
    const cnt = it.kind === 'weapon' && it.mag ? `<div class="cnt">${s.loaded}</div>` : (s.qty > 1 || it.kind === 'ammo') ? `<div class="cnt">${s.qty}</div>` : '';
    return `<div class="slot ${sel ? 'sel' : ''}"><img src="${icon(s.item)}" style="width:13vh;height:13vh">${cnt}</div>`;
  };
  const boxRows = []; for (let i = 0; i < Math.max(8, box.length + 1); i++) boxRows.push(cell(box[i], i, 'box'));
  const cur = st.side === 'inv' ? inv[st.sel] : box[st.sel];
  return `<div class="tabs"><span class="on">Luggage trolley</span></div>
  <div class="inv" style="grid-template-columns:1fr 1fr">
    <div><div class="heading" style="font-size:2.6vh;margin-bottom:2vh">Carrying</div><div class="slots">${[0, 1, 2, 3, 4, 5, 6, 7].map((i) => cell(inv[i], i, 'inv')).join('')}</div></div>
    <div><div class="heading" style="font-size:2.6vh;margin-bottom:2vh">On the trolley</div><div class="slots" style="max-height:56vh;overflow:hidden">${boxRows.slice(Math.max(0, st.side === 'box' ? st.sel - 11 : 0)).join('')}</div></div>
  </div><div class="desc" style="position:absolute;left:6vw;bottom:10vh">${cur ? `<b>${ITEMS[cur.item].name}</b>` : ''}</div>
  <div class="hint">${g.input.glyph('a')} Move item &nbsp; ${g.input.glyph('left')}${g.input.glyph('right')} Switch side &nbsp; ${g.input.glyph('b')} Close</div>`;
}

export function roomNameHTML(id) { const r = ROOMS[id]; return `<div class="room-name">${r.name}<small>${r.sub}</small></div>`; }

export function gameOverHTML(menu) { return `<div class="big-center"><div class="dead">CHECKED OUT</div><div style="margin-top:6vh">${menu.html()}</div></div>`; }

export function resultsHTML(g, rank) {
  const s = g.state;
  return `<div class="big-center"><div class="heading">The seawall – first light<small>${CHARACTERS[s.who].name} · ${DIFFICULTY[s.diff].name}</small></div>
  <div class="results">Clear time: ${fmtTime(s.time)}<br>Saves: ${s.saves} &nbsp;·&nbsp; Infected put down: ${s.kills}<br>Accuracy: ${s.shots ? Math.round(s.hits / s.shots * 100) : 0}% &nbsp;·&nbsp; Healing used: ${s.heals}</div>
  <div class="rank">${rank}</div><div class="hint" style="text-align:center">${g.input.glyph('a')} Return to the title</div></div>`;
}
