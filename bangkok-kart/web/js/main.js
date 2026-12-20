// Bangkok Kart – app shell: renderer, screens, race loop.
import * as THREE from 'three';
import qrcode from '../vendor/qrcode.mjs';
import { Track } from './track.js';
import { buildWorld } from './world.js';
import { Race, ITEM_NAMES } from './race.js';
import { HUD, fmtTime, drawItemIcon } from './hud.js';
import { Input } from './input.js';
import { buildRoster as buildRoster0, saveFamilyMember, deleteFamilyMember, importFamilyFile, PALETTE, prepareFaces, needsFaces } from './roster.js';
import { initAudio, sfx, music, setEngines, engine } from './audio.js';
import { vehicleById, vehicleThumb, portraitThumb, VEHICLE_IDS } from './vehicles.js';
import { faceHead } from './driver.js';
import { resolveHour } from './sky.js';
import { logoSVG } from './logo.js';
import { isTV, exitApp, tvInfo, store } from './platform.js';
import { openCropper } from './cropper.js';
import { PLACES } from './places.js';

const COURSES = [ // every course is a circuit round real Bangkok streets (OpenStreetMap)
  'lumpini', 'siam', 'chatuchak', 'sukhumvit', 'silom', 'silomsathorn', 'yaowarat', 'charoenkrung', 'grandpalace', 'ratchadamnoen',
].map((id) => ({ id, kind: 'Circuit' }));
const PCOL = ['#e63946', '#1d7bf2', '#2bb673', '#ffb703'];
// Grand Prix cups: a series of races; points as in Formula 1, and the most points wins the cup
const CUPS = [
  { id: 'royal', name: 'Royal Cup', icon: '👑', races: ['grandpalace', 'ratchadamnoen', 'yaowarat', 'charoenkrung'] },
  { id: 'skyline', name: 'Skyline Cup', icon: '🏙️', races: ['silomsathorn', 'silom', 'siam', 'sukhumvit'] },
  { id: 'weekend', name: 'Weekend Cup', icon: '🌳', races: ['lumpini', 'chatuchak', 'siam', 'yaowarat'] },
  { id: 'tour', name: 'Grand Bangkok Tour', icon: '🏆', races: ['lumpini', 'siam', 'chatuchak', 'sukhumvit', 'silom', 'silomsathorn', 'yaowarat', 'charoenkrung', 'grandpalace', 'ratchadamnoen'] },
];
const POINTS = [25, 18, 15, 12, 10, 8, 6, 4, 2, 1];
let gp = null; // {cup, i, points: Map(charId -> {char, pts, last}), humans}
let pendingCup = null; // the cup chosen before the join screen (null = single race)
let selCup = 0;
let placeCredits = {};

const $ = (s) => document.querySelector(s);
const ui = $('#ui'), loading = $('#loading');
const settings = Object.assign({ speed: 'normal', laps: 'auto', kidMode: true, music: true, quality: 'auto', time: 'now' }, store.get('settings', {}));
const quality = () => (settings.quality === 'auto' ? (isTV ? 'medium' : 'high') : settings.quality);

// ---------- renderer
const canvas = $('#game');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, powerPreference: 'high-performance', stencil: false });
renderer.outputColorSpace = THREE.SRGBColorSpace;
renderer.toneMapping = THREE.ACESFilmicToneMapping; renderer.toneMappingExposure = 1.05;
renderer.shadowMap.enabled = true; renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.setScissorTest(true);
const hud = new HUD($('#hud'));
const input = new Input();
let W = 0, H = 0, renderScale = 1, maxScale = 1;
function resize() {
  W = innerWidth; H = innerHeight;
  const dpr = Math.min(devicePixelRatio || 1, 2);
  // never render more than ~1920x1080 on a TV, 2560x1440 on a computer: the TV upscales to 4K itself
  const cap = isTV ? 1920 * 1080 : 2560 * 1440;
  maxScale = Math.min(dpr, Math.sqrt(cap / (W * H)));
  renderScale = Math.min(renderScale === 1 ? maxScale : renderScale, maxScale);
  renderer.setPixelRatio(renderScale); renderer.setSize(W, H, false);
  hud.resize(W, H, Math.min(dpr, 1.5));
}
addEventListener('resize', resize); resize();

// ---------- data
const courseData = {};
let roster = [];
async function loadCourses() {
  await Promise.all(COURSES.map(async (c) => { courseData[c.id] = await (await fetch(`courses/${c.id}.json`)).json(); }));
}

// ---------- time of day (Bangkok clock, or a fixed time from the settings)
function applyTime(world, force) {
  if (!world) return;
  const now = performance.now();
  if (!force && world.timeSetting === settings.time && (settings.time !== 'now' || now - world.timeAt < 60000)) return;
  const { hour, doy } = resolveHour(settings.time);
  world.setTime(hour, doy); world.timeSetting = settings.time; world.timeAt = now;
}

// ---------- world cache (one at a time to save TV memory)
let worldCache = null; // {id, quality, world, track}
async function getWorld(id) {
  if (worldCache && worldCache.id === id && worldCache.quality === quality()) { applyTime(worldCache.world, true); return worldCache; }
  // drop the old world first so the frame loop cannot draw (and re-upload) it while the new one is built
  if (worldCache) { const old = worldCache; worldCache = null; disposeScene(old.world.scene); old.world.dispose(); }
  const course = courseData[id];
  const intro = loading.classList.contains('place'); // the race intro is already showing
  if (!intro) { loading.querySelector('.name').textContent = course.name; loading.querySelector('.th').textContent = course.th; loading.classList.add('on'); }
  await new Promise((r) => setTimeout(r, 60));
  const track = new Track(course);
  const { hour, doy } = resolveHour(settings.time);
  const world = buildWorld(course, track, { renderer, shadows: quality() === 'high', hour, doy });
  world.timeSetting = settings.time; world.timeAt = performance.now();
  renderer.shadowMap.enabled = quality() === 'high';
  worldCache = { id, quality: quality(), world, track, course };
  // compile shaders before the first frame
  const cam = new THREE.PerspectiveCamera(70, W / H, 0.5, 4000); renderer.compile(world.scene, cam);
  if (!intro) loading.classList.remove('on');
  return worldCache;
}
function disposeScene(scene) {
  scene.traverse((o) => { if (o.isLight && o.shadow) o.shadow.dispose(); if (o.geometry) o.geometry.dispose(); if (o.material) (Array.isArray(o.material) ? o.material : [o.material]).forEach((m) => { for (const k in m) if (m[k] && m[k].isTexture) m[k].dispose(); m.dispose(); }); });
}

// ---------- screens
let screen = null; // {name, nav(n, ctrl), tick?(dt)}
let mode = 'menu'; // 'menu' | 'race'
let race = null, views = [], attract = { s: 0 };
let menuCourse = 'siam';
let selCourse = 0;

function show(name, arg) {
  const r = SCREENS[name](arg);
  if (r && typeof r.then === 'function') { screen = null; r.then((sc) => { screen = sc; screen.name = name; }); }
  else { screen = r; screen.name = name; }
}

function html(s) { ui.innerHTML = s; ui.className = 'on'; }
function toast(msg) { const d = document.createElement('div'); d.className = 'toast'; d.textContent = msg; document.body.appendChild(d); setTimeout(() => d.remove(), 3500); }
function hideUI() { ui.className = ''; ui.innerHTML = ''; }

function listScreen(title, items, opts = {}) {
  let i = opts.index || 0;
  const render = () => html(`<div class="panel ${opts.cls || ''}"><h2>${title}</h2>${opts.before || ''}<div class="list">${items.map((it, k) => `<div class="item ${k === i ? 'sel' : ''}">${typeof it.label === 'function' ? it.label() : it.label}</div>`).join('')}</div>${opts.after || ''}<p class="hint">${opts.hint || '▲▼ choose · OK select · BACK return'}</p></div>`);
  render();
  return {
    nav(n) {
      if (n.up) { i = (i + items.length - 1) % items.length; sfx('menu'); render(); }
      if (n.down) { i = (i + 1) % items.length; sfx('menu'); render(); }
      if ((n.left || n.right) && items[i].change) { items[i].change(n.left ? -1 : 1); sfx('menu'); render(); }
      if (n.ok) { sfx('ok'); items[i].ok ? items[i].ok() : items[i].change && (items[i].change(1), render()); }
      if (n.back && opts.back) { sfx('back'); opts.back(); }
    },
    render,
  };
}

// ---------- race intro: a photo of the real place, a little about it, and what is on the track
function showPlace(id) {
  const c = courseData[id], P = PLACES[id] || { about: '', track: [] }, cr = placeCredits[id];
  const laps = settings.laps === 'auto' ? Math.max(1, Math.min(3, Math.round(3200 / c.length))) : settings.laps;
  const lapInfo = `${laps} ${laps === 1 ? 'lap' : 'laps'} · ${(c.length / 1000).toFixed(1)} km`;
  const q = (s) => loading.querySelector(s);
  q('.kicker').textContent = gp ? `${gp.cup.icon} ${gp.cup.name} · Race ${gp.i + 1} of ${gp.cup.races.length} · ${lapInfo}` : `🏁 Single race · ${lapInfo}`;
  q('.name').textContent = c.name; q('.th').textContent = c.th; q('.about').textContent = P.about;
  q('.track').innerHTML = P.track.map((t) => `<li>${esc(t)}</li>`).join('');
  q('.credit').textContent = cr ? `Photo: ${cr.author} · ${cr.licence} · Wikimedia Commons · colours adapted · Map data © OpenStreetMap contributors` : 'Map data © OpenStreetMap contributors';
  q('.tip').textContent = 'Building real Bangkok streets…';
  const bg = q('.bg'); bg.style.backgroundImage = `url(img/places/${id}.jpg)`;
  loading.classList.add('on', 'place');
  for (const el of [bg, q('.card')]) { el.style.animation = 'none'; void el.offsetWidth; el.style.animation = ''; }
  showPlace.at = performance.now();
}
async function endPlace(minMs = 5200) {
  loading.querySelector('.tip').textContent = 'Ready – start your engines!';
  const wait = minMs - (performance.now() - (showPlace.at || 0));
  if (wait > 0) await new Promise((r) => setTimeout(r, wait));
  loading.classList.remove('on', 'place');
}

const SCREENS = {
  // in-game dialogs: confirm() and prompt() are blocked in the TV WebView and in embedded viewers
  confirmRemove(c) {
    return listScreen(`Remove ${esc(c.name)}?`, [
      { label: 'No, keep', ok: () => show('family') },
      { label: 'Yes, remove', ok: async () => { await deleteFamilyMember(c.famId); roster = await buildRoster(); show('family'); } },
    ], { back: () => show('family'), before: `<p><img class="mini big" src="${c.face.toDataURL()}"></p>` });
  },
  nameRacer({ photo, color }) {
    html(`<div class="panel"><h2>Name this racer</h2><p><img class="mini big" src="${photo}"></p>
      <form id="nameForm"><input id="racerName" maxlength="16" autocomplete="off" placeholder="Name" value="">
      <p><button type="submit">Save</button> <button type="button" id="nameCancel">Cancel</button></p></form>
      <p class="hint">Type the name · Enter to save · Esc to cancel</p></div>`);
    const inp = document.getElementById('racerName'); inp.focus();
    const save = async () => {
      const name = (inp.value.trim() || 'Racer').slice(0, 16);
      await saveFamilyMember({ id: Date.now().toString(36), name, color, photo });
      roster = await buildRoster(); show('family');
    };
    document.getElementById('nameForm').onsubmit = (e) => { e.preventDefault(); save(); };
    document.getElementById('nameCancel').onclick = () => show('family');
    inp.onkeydown = (e) => { e.stopPropagation(); if (e.key === 'Escape') show('family'); };
    return { nav() {} }; // keyboard goes to the text field here
  },
  title() {
    html(`<div class="title">${logoSVG()}
      <p class="blink">${isTV ? 'Press OK to start' : 'Press Enter, or A on a gamepad, to start'}</p><p class="small">Real Bangkok streets · up to 4 players · family photo racers</p></div>`);
    const go = () => { initAudio(); music(settings.music); sfx('ok'); show('main'); };
    ui.querySelector('.title').onclick = go;
    return { nav(n) { if (n.ok || n.start) { initAudio(); music(settings.music); sfx('ok'); show('main'); } if (n.back && isTV) exitApp(); } };
  },
  main() {
    const items = [
      { label: '🏆 Grand Prix', ok: () => show('cups') },
      { label: '🏁 Single race', ok: () => { pendingCup = null; show('course'); } },
      { label: '👨‍👩‍👦 Family racers', ok: () => show('family') },
      { label: '🎮 Controllers', ok: () => show('controllers') },
      { label: '⚙️ Settings', ok: () => show('settings') },
    ];
    if (isTV) items.push({ label: '⏻ Exit', ok: () => exitApp() });
    return listScreen('Bangkok Kart', items, { back: () => show('title'), cls: 'main' });
  },
  async controllers() {
    const info = isTV ? (await tvInfo()) || {} : {};
    let padUrl = ''; try { padUrl = info.url ? new URL('/pad', info.url).href : ''; } catch { }
    const qr = padUrl ? (() => { const q = qrcode(0, 'M'); q.addData(padUrl); q.make(); return q.createSvgTag({ cellSize: 6, margin: 2, scalable: true }); })() : '';
    const ICON = { gamepad: '🎮', pad: '🎮', remote: '📺', keyboard: '⌨️', keys: '⌨️', phone: '📱' };
    const list = () => {
      const live = new Map(input.list().map((c) => [c.id, c]));
      let devs;
      if (isTV) {
        let d = []; try { d = JSON.parse(window.TV.devices()).devices; } catch { }
        devs = d.map((x) => ({ id: 'tv' + x.id, name: x.name, kind: x.kind }));
      } else {
        devs = input.list().map((c) => ({ id: c.id, name: c.name, kind: c.kind }));
      }
      return devs.map((d) => { const c = live.get(d.id); const act = c && (Object.values(c.held).some(Boolean) || Math.abs(c.lx) > 0.3 || Math.abs(c.ly) > 0.3); return { ...d, act, used: !!c }; });
    };
    let last = '';
    const render = () => {
      const devs = list();
      const key = JSON.stringify(devs);
      if (key === last) return; last = key;
      html(`<div class="panel wide ctrls"><h2>Controllers</h2><div class="ctrlgrid">
        <div><h3>Connected now</h3><div class="devs">${devs.length ? devs.map((d) => `<div class="dev ${d.act ? 'act' : ''}"><span class="ic">${ICON[d.kind] || '🎮'}</span><span class="nm">${esc(d.name)}</span><span class="kd">${d.kind === 'phone' ? 'phone' : d.kind === 'gamepad' || d.kind === 'pad' ? 'game controller' : d.kind === 'keyboard' || d.kind === 'keys' ? 'keyboard' : 'remote'}</span></div>`).join('') : '<p>No controllers found yet.</p>'}</div>
          <p class="small">Press any button: the controller lights up here. Every controller can join a race: press OK (✕ / A) on the “Who is racing?” screen.</p></div>
        <div class="howto"><h3>Add a controller</h3>
          ${qr ? `<div class="phoneqr">${qr}<p><b>📱 Phone as a controller</b><br>Scan with the phone's camera (same Wi-Fi as the TV), turn it sideways and drive. Up to four phones.<br><small>${esc(padUrl)}</small></p></div>` : '<p><b>📱 Phones</b> work as controllers with the TV app.</p>'}
          <p><b>🎮 PlayStation controller (DualSense, DualShock 4)</b><br>${isTV ? 'TV: Settings → Remotes &amp; Accessories → Pair remote or accessory.' : 'Mac: System Settings → Bluetooth.'} Then hold <b>PS</b> + <b>Create</b> (or <b>Share</b>) until the light bar flashes.</p>
          <p><b>🎮 Nintendo Switch Pro Controller</b><br>Same menu, then hold the small sync button on top until the lights run.</p>
          <p><b>🎮 Xbox controller</b><br>Hold the Xbox button, then the pair button on top until it flashes.</p>
          ${isTV ? '<p><b>📺 Sony TV remote</b><br>Works already: OK joins and fires items, ◀ ▶ steer, gas is automatic.</p>' : '<p><b>⌨️ Keyboard</b><br>Player 1: arrows to drive, X = item, Space = drift, Enter = OK. Player 2: W A S D, E = item, Q = drift, F = OK.</p>'}
        </div></div><p class="hint">BACK return</p></div>`);
    };
    render();
    let t = 0;
    return { tick(dt) { t += dt; if (t > 0.2) { t = 0; render(); } }, nav(n) { if (n.back) show('main'); } };
  },
  settings() {
    const opt = (key, vals, names) => ({
      label: () => `${names.title} <b>‹ ${names[settings[key]] ?? settings[key]} ›</b>`,
      change: (d) => { const i = vals.indexOf(settings[key]); settings[key] = vals[(i + d + vals.length) % vals.length]; store.set('settings', settings); if (key === 'music') music(settings.music); },
    });
    return listScreen('Settings', [
      opt('speed', ['easy', 'normal', 'fast'], { title: 'Speed', easy: 'Easy (tuk-tuk)', normal: 'Normal (scooter)', fast: 'Fast (rocket)' }),
      opt('laps', ['auto', 1, 2, 3, 5], { title: 'Laps on circuits', auto: 'Auto' }),
      opt('kidMode', [true, false], { title: 'Kid mode (auto-gas, steering help)', true: 'On', false: 'Off' }),
      opt('music', [true, false], { title: 'Music', true: 'On', false: 'Off' }),
      opt('time', ['now', 'morning', 'midday', 'sunset', 'night'], { title: 'Time of day', now: 'Bangkok now', morning: 'Morning', midday: 'Midday', sunset: 'Sunset', night: 'Night' }),
      opt('quality', ['auto', 'high', 'medium', 'low'], { title: 'Graphics', auto: 'Auto', high: 'High (shadows)', medium: 'Medium', low: 'Low (fastest)' }),
      { label: 'Done', ok: () => show('main') },
    ], { back: () => show('main'), hint: '▲▼ choose · ◀▶ change · BACK return' });
  },
  cups() {
    const items = CUPS.map((c, k) => ({ label: `${c.icon} ${c.name} <span class="cupinfo">${c.races.length} races · ${c.races.map((r) => courseData[r].name).join(' · ')}</span>`, ok: () => { selCup = k; pendingCup = c; show('join'); } }));
    return listScreen('Grand Prix', items, { index: selCup, cls: 'cups', back: () => show('main'), before: '<p class="small">Points for every race, as in Formula 1: 25 for a win, then 18, 15, 12, 10, 8, 6, 4, 2 and 1. Most points after the last race wins the cup!</p>' });
  },
  course() {
    const render = () => {
      html(`<div class="panel wide"><h2>Choose a Bangkok route</h2><div class="courses">${COURSES.map((c, k) => {
        const d = courseData[c.id];
        const info = `Circuit · ${(d.length / 1000).toFixed(1)} km lap`;
        return `<div class="course ${k === selCourse ? 'sel' : ''}"><canvas data-id="${c.id}" width="240" height="150"></canvas><div class="cname">${d.name}</div><div class="cth">${d.th}</div><div class="cinfo">${info}</div></div>`;
      }).join('')}</div><p class="hint">◀▶▲▼ choose · OK select · BACK return · Map data © OpenStreetMap contributors</p></div>`);
      ui.querySelectorAll('canvas[data-id]').forEach((cv) => drawMiniMap(cv, courseData[cv.dataset.id]));
    };
    render();
    return {
      nav(n) {
        const c = selCourse;
        const N = COURSES.length, cols = 5;
        if (n.left) selCourse = (selCourse + N - 1) % N; if (n.right) selCourse = (selCourse + 1) % N;
        if (n.up || n.down) selCourse = (selCourse + cols) % N;
        if (c !== selCourse) { sfx('menu'); render(); }
        if (n.ok) { sfx('ok'); show('join'); }
        if (n.back) { sfx('back'); show('main'); }
      },
    };
  },
  join() {
    const players = []; // {ctrl, cursor, stage: 'char'|'veh'|'ready', veh}
    const cols = roster.length <= 12 ? 6 : roster.length <= 20 ? 10 : 12;
    const bars = (st) => ['speed', 'accel', 'handling', 'weight'].map((k) => `<div class="bar"><span>${{ speed: 'Speed', accel: 'Accel', handling: 'Handling', weight: 'Weight' }[k]}</span><i style="width:${Math.round(Math.max(0.15, Math.min(1, k === 'weight' ? st[k] / 1.8 : (st[k] - 0.8) / 0.4)) * 100)}%"></i></div>`).join('');
    const slot = (i) => {
      const p = players[i];
      if (!p) return `<div class="slot" style="--p:${PCOL[i]}"><b>P${i + 1}</b><br><small>press OK to join</small></div>`;
      const ch = roster[p.cursor];
      if (p.stage === 'char') return `<div class="slot" style="--p:${PCOL[i]}"><b>P${i + 1}</b> ${esc(ch.name)}<br><small>${esc(p.ctrl.name)} · choose a driver</small></div>`;
      const v = vehicleById(p.veh);
      return `<div class="slot veh ${p.stage}" style="--p:${PCOL[i]}"><div class="vtop"><b>P${i + 1}</b> ${esc(ch.name)} ${p.stage === 'ready' ? '✓' : ''}</div>
        <div class="vpick"><span class="arr">${p.stage === 'veh' ? '◀' : ''}</span><img data-vid="${ch.id}" src="${vehicleThumb(renderer, v.id, ch.color, 224, ch)}"><span class="arr">${p.stage === 'veh' ? '▶' : ''}</span></div>
        <div class="vinfo"><div class="vname">${esc(v.name)}<small>${v.th}</small></div>${bars(v.stats)}</div></div>`;
    };
    const render = () => {
      html(`<div class="panel wide join"><h2>Who is racing? <small>${courseData[COURSES[selCourse].id].name}</small></h2>
        <div class="chars" style="grid-template-columns:repeat(${cols},1fr);font-size:${cols > 6 ? 0.72 : 1}em">${roster.map((c, k) => {
          const here = players.map((p, i) => (p.cursor === k ? `<span class="pc" style="background:${PCOL[i]}">P${i + 1}${p.stage !== 'char' ? ' ✓' : ''}</span>` : '')).join('');
          const taken = players.find((p) => p.stage !== 'char' && p.cursor === k);
          return `<div class="char ${taken ? 'taken' : ''}" style="--c:${c.color}"><img data-pid="${c.id}" src="${portraitThumb(renderer, c, 160)}"><div class="nm">${esc(c.name)}</div><div class="pcs">${here}</div></div>`;
        }).join('')}</div>
        <div class="slots">${[0, 1, 2, 3].map(slot).join('')}</div>
        <p class="hint">${players.length && players.every((p) => p.stage === 'ready') ? '<b class="go">Press OK to race!</b> · ' : ''}OK to join · arrows choose a driver, OK · ◀ ▶ choose a ride, OK · BACK undo${isTV ? ' · 📱 phones can join too (see Controllers)' : ''}</p></div>`);
    };
    // the controller that opened this screen joins straight away
    const opener = input.anyNav().from;
    if (opener) players.push({ ctrl: opener, cursor: 0, stage: 'char' });
    render();
    return {
      perController: true,
      nav(n, ctrl) {
        let p = players.find((q) => q.ctrl === ctrl);
        if (!p) {
          if (n.ok && players.length < 4) { let cur = 0; while (players.some((q) => q.cursor === cur)) cur++; players.push({ ctrl, cursor: cur, stage: 'char' }); sfx('ok'); render(); }
          else if (n.back && !players.length) { show(pendingCup ? 'cups' : 'course'); }
          return;
        }
        if (p.stage === 'char') {
          const before = p.cursor;
          if (n.left) p.cursor = (p.cursor + roster.length - 1) % roster.length;
          if (n.right) p.cursor = (p.cursor + 1) % roster.length;
          if (n.up) p.cursor = Math.max(0, p.cursor - cols); if (n.down) p.cursor = Math.min(roster.length - 1, p.cursor + cols);
          if (before !== p.cursor) { sfx('menu'); render(); }
          if (n.ok && !players.some((q) => q !== p && q.stage !== 'char' && q.cursor === p.cursor)) { p.stage = 'veh'; p.veh = roster[p.cursor].vehicle || 'kart'; sfx('ok'); render(); return; }
          if (n.back) { players.splice(players.indexOf(p), 1); sfx('back'); if (!players.length) show(pendingCup ? 'cups' : 'course'); else render(); }
        } else if (p.stage === 'veh') {
          const i = Math.max(0, VEHICLE_IDS.indexOf(p.veh));
          if (n.left || n.up) { p.veh = VEHICLE_IDS[(i + VEHICLE_IDS.length - 1) % VEHICLE_IDS.length]; sfx('menu'); render(); }
          if (n.right || n.down) { p.veh = VEHICLE_IDS[(i + 1) % VEHICLE_IDS.length]; sfx('menu'); render(); }
          if (n.ok) { p.stage = 'ready'; const ch = roster[p.cursor]; ch.vehicle = p.veh; store.set('veh.' + ch.id, p.veh); sfx('ok'); render(); return; }
          if (n.back) { p.stage = 'char'; sfx('back'); render(); }
        } else {
          if (n.ok && players.every((q) => q.stage === 'ready')) { sfx('go'); beginRaces(players.map((q) => ({ controller: q.ctrl, char: roster[q.cursor], vehicle: q.veh }))); return; }
          if (n.back) { p.stage = 'veh'; sfx('back'); render(); }
        }
      },
    };
  },
  family() { return isTV ? familyTV() : familyBrowser(); },
  pause() {
    return listScreen('Paused', [
      { label: 'Resume', ok: () => { race.paused = false; hideUI(); screen = null; } },
      { label: 'Restart race', ok: () => startRace(worldCache.id, race.humans.map((h) => ({ controller: h.controller, char: h.char, vehicle: h.m.vehicle }))) },
      { label: 'Quit to menu', ok: () => endRace() },
    ], { back: () => { race.paused = false; hideUI(); screen = null; } });
  },
  results() {
    const res = race.results();
    const humans = race.humans.map((h) => ({ controller: h.controller, char: h.char, vehicle: h.m.vehicle }));
    if (gp) { // add this race's points, then show the race and the standings so far
      if (!gp.scored) { gp.scored = true; res.forEach((k, i) => { const e = gp.points.get(k.char.id) || { char: k.char, pts: 0, human: k.human, player: k.player }; e.last = POINTS[i] || 0; e.pts += e.last; gp.points.set(k.char.id, e); }); }
      const rows = res.map((k) => `<div class="res ${k.human ? 'me' : ''}" style="--c:${k.char.color}"><span class="rp">${k.place}</span><img src="${k.char.face.toDataURL()}"><span class="rn">${esc(k.char.name)}${k.human ? ` <i>P${k.player + 1}</i>` : ''}</span><span class="rt">+${POINTS[k.place - 1] || 0}</span></div>`).join('');
      const table = standings().map((e, i) => `<div class="res ${e.human ? 'me' : ''}" style="--c:${e.char.color}"><span class="rp">${i + 1}</span><img src="${e.char.face.toDataURL()}"><span class="rn">${esc(e.char.name)}</span><span class="rt">${e.pts} pts</span></div>`).join('');
      const last = gp.i >= gp.cup.races.length - 1;
      const nextId = last ? null : gp.cup.races[gp.i + 1];
      return listScreen(`${gp.cup.icon} ${gp.cup.name} – race ${gp.i + 1} of ${gp.cup.races.length}`, [
        last ? { label: '🏆 And the winner is…', ok: () => show('champion') } : { label: `➡️ Next race: ${courseData[nextId].name}`, ok: () => { gp.i++; gp.scored = false; startRace(nextId, gp.humans); } },
        { label: '🏠 Leave the Grand Prix', ok: () => { gp = null; endRace(); } },
      ], { before: `<div class="gpres"><div><h3>This race</h3><div class="results one">${rows}</div></div><div><h3>Standings</h3><div class="results one">${table}</div></div></div>`, cls: 'resultsPanel', back: () => {} });
    }
    return SCREENS.champion({ single: true, humans });
  },
  champion(arg = {}) { // the celebration: podium with the photos, confetti and a fanfare
    const single = !!arg.single;
    const top = single ? race.results().slice(0, 3).map((k) => ({ char: k.char, human: k.human, player: k.player, txt: k.finished ? fmtTime(k.finishTime - race.goT) : '' }))
      : standings().slice(0, 3).map((e) => ({ char: e.char, human: e.human, player: e.player, txt: `${e.pts} points` }));
    const w = top[0];
    const title = single ? `${esc(courseData[worldCache.id].name)} – winner!` : `${gp.cup.icon} ${esc(gp.cup.name)} champion!`;
    const step = (e, place) => e ? `<div class="step p${place}" style="--c:${e.char.color}"><img src="${portraitThumb(renderer, e.char, 256)}"><div class="pn">${esc(e.char.name)}${e.human ? ` <i>P${e.player + 1}</i>` : ''}</div><div class="pt">${e.txt}</div><div class="block">${place}</div></div>` : '';
    const cheer = w.human ? `Congratulations, ${esc(w.char.name)}!` : `${esc(w.char.name)} takes the ${single ? 'win' : 'cup'}!`;
    const humans = single ? arg.humans : gp.humans, cup = gp && gp.cup;
    music(settings.music, 'menu'); sfx('fanfare');
    const items = single
      ? [{ label: '🔁 Race again', ok: () => startRace(worldCache.id, humans) }, { label: '🏠 Menu', ok: () => endRace() }]
      : [{ label: '🔁 Play this cup again', ok: () => startGP(cup, humans) }, { label: '🏠 Menu', ok: () => { gp = null; endRace(); } }];
    const scr = listScreen(title, items, { cls: 'champion', before: `<p class="cheer">${cheer}</p><div class="podium">${step(top[1], 2)}${step(top[0], 1)}${step(top[2], 3)}</div>`, back: () => { gp = null; endRace(); } });
    confetti(); if (!single) gp.done = true;
    return scr;
  },

};

function standings() { return [...gp.points.values()].sort((a, b) => b.pts - a.pts || (b.last - a.last)); }
function beginRaces(humans) { if (pendingCup) startGP(pendingCup, humans); else { gp = null; startRace(COURSES[selCourse].id, humans); } }
function startGP(cup, humans) { gp = { cup, i: 0, points: new Map(), humans, scored: false }; startRace(cup.races[0], humans); }
function confetti() {
  const box = document.createElement('div'); box.className = 'confetti'; const cols = ['#ffd23f', '#ff2a6d', '#05d9e8', '#2bb673', '#ffffff', '#a020f0'];
  for (let i = 0; i < 90; i++) { const d = document.createElement('i'); d.style.left = Math.random() * 100 + 'vw'; d.style.background = cols[i % cols.length]; d.style.animationDelay = (Math.random() * 2.5) + 's'; d.style.animationDuration = (2.8 + Math.random() * 2.5) + 's'; d.style.transform = `rotate(${Math.random() * 360}deg)`; box.appendChild(d); }
  document.body.appendChild(box); setTimeout(() => box.remove(), 9000);
}

// ---------- live standings tower (right-hand side, like the F1 timing graphic): rows slide when places change
const tower = { el: null, rows: new Map(), t: 0 };
function buildTower() {
  removeTower();
  const el = document.createElement('div'); el.id = 'tower'; el.className = race.humans.length > 1 ? 'split' : '';
  el.innerHTML = `<div class="th">${race.track.closed ? 'LAP' : ''} <b></b></div>`;
  for (const k of race.karts) {
    const r = document.createElement('div'); r.className = 'tw' + (k.human ? ' me' : ''); r.style.setProperty('--c', k.char.color);
    r.innerHTML = `<b class="p"></b><img src="${k.char.face.toDataURL()}"><span class="n">${esc(k.char.name)}</span><span class="g"></span>`;
    el.appendChild(r); tower.rows.set(k, { r, place: 0, p: r.querySelector('.p'), g: r.querySelector('.g'), cls: '' });
  }
  document.body.appendChild(el); tower.el = el;
}
function removeTower() { if (tower.el) tower.el.remove(); tower.el = null; tower.h = 0; tower.rows.clear(); hud.rightInset = 0; }
function updateTower(dt) {
  if (!tower.el) return;
  const row = tower.el.querySelector('.tw'), rh = row.offsetHeight + 3;
  if (!tower.h) { tower.h = row.offsetTop + rh * race.karts.length; tower.el.style.height = tower.h + 'px'; } // rows are absolute: give the box its full height
  hud.rightInset = tower.el.offsetWidth + 16;
  const lead = race.karts.find((k) => k.place === 1);
  tower.el.querySelector('.th b').textContent = race.track.closed ? `${Math.min(race.laps, Math.max(1, lead.lap + 1))}/${race.laps}` : '';
  tower.t -= dt; const gaps = tower.t <= 0; if (gaps) tower.t = 0.25;
  const speed = Math.max(8, (lead.progress + race.track.length) / Math.max(1, race.t - race.goT)); // the leader's average speed, m/s
  for (const [k, o] of tower.rows) {
    if (o.place !== k.place) {
      if (o.place && race.state === 'race') { o.r.classList.remove('up', 'down'); void o.r.offsetWidth; o.r.classList.add(k.place < o.place ? 'up' : 'down'); }
      o.place = k.place; o.p.textContent = k.place; o.r.style.transform = `translateY(${(k.place - 1) * rh}px)`;
    }
    if (gaps) {
      let g = '';
      if (k.place === 1) g = k.finished ? 'WINNER' : race.state === 'race' ? 'Leader' : '';
      else if (k.finished && lead.finished) g = '+' + (k.finishTime - lead.finishTime).toFixed(1) + 's';
      else if (race.state === 'race') { const d = lead.progress - k.progress; g = d > race.track.length * 0.98 ? '+1 lap' : '+' + (d / speed).toFixed(1) + 's'; }
      if (g !== o.gtxt) { o.gtxt = g; o.g.textContent = g; }
    }
  }
}

// Family photos become 3D heads: new photos are analysed in the background, then the menus swap in the 3D portraits.
async function buildRoster() { const r = await buildRoster0(); roster = r; makeFaces(); return r; }
let facesBusy = false;
async function makeFaces() {
  if (facesBusy) return;
  facesBusy = true;
  try {
    if (needsFaces(roster)) {
      toast('Turning family photos into 3D faces…');
      await prepareFaces(roster, (c) => {
        if (!c.facePts) return;
        document.querySelectorAll(`img[data-pid="${c.id}"]`).forEach((im) => (im.src = portraitThumb(renderer, c, 160)));
      });
    }
    // build the heads now, a little at a time, so menus and race starts do not wait for them later
    for (const c of roster) if (c.family && c.facePts && c._head3d === undefined) { await new Promise((r) => setTimeout(r, 40)); faceHead(c); }
  } finally { facesBusy = false; }
  if (needsFaces(roster)) makeFaces();
}
function esc(s) { return String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[c])); }

function drawMiniMap(cv, d) {
  const g = cv.getContext('2d'); const P = d.path;
  let a = 1e9, b = -1e9, c = 1e9, e = -1e9; for (const [x, z] of P) { a = Math.min(a, x); b = Math.max(b, x); c = Math.min(c, z); e = Math.max(e, z); }
  const s = Math.min((cv.width - 30) / (b - a), (cv.height - 30) / (e - c)), ox = (cv.width - (b - a) * s) / 2, oy = (cv.height - (e - c) * s) / 2;
  g.fillStyle = d.theme === 'park' ? '#bfe3b4' : d.theme === 'chinatown' ? '#ffd6d6' : d.theme === 'market' ? '#ffe9b8' : '#d6e6f5'; g.fillRect(0, 0, cv.width, cv.height);
  g.fillStyle = 'rgba(0,0,0,0.12)';
  for (const bd of d.buildings) { if (bd.h < 4) continue; g.beginPath(); bd.p.forEach(([x, z], i) => (i ? g.lineTo(ox + (x - a) * s, oy + (z - c) * s) : g.moveTo(ox + (x - a) * s, oy + (z - c) * s))); g.fill(); }
  g.lineJoin = g.lineCap = 'round';
  for (const [col, w] of [['#1b1b2f', 9], ['#ffffff', 5]]) { g.strokeStyle = col; g.lineWidth = w; g.beginPath(); P.forEach(([x, z], i) => (i ? g.lineTo(ox + (x - a) * s, oy + (z - c) * s) : g.moveTo(ox + (x - a) * s, oy + (z - c) * s))); if (d.type === 'circuit') g.closePath(); g.stroke(); }
  const [sx, sz] = P[d.type === 'circuit' ? 0 : 15]; g.fillStyle = '#2bb673'; g.beginPath(); g.arc(ox + (sx - a) * s, oy + (sz - c) * s, 6, 0, 7); g.fill();
  if (d.type !== 'circuit') { const [ex, ez] = P[P.length - 10]; g.fillStyle = '#e63946'; g.beginPath(); g.arc(ox + (ex - a) * s, oy + (ez - c) * s, 6, 0, 7); g.fill(); }
}

// ----- family screens
async function familyTV() {
  const info = (await tvInfo()) || {};
  const url = info.url || '';
  const qr = qrcode(0, 'M'); qr.addData(url); qr.make();
  let i = 0;
  const fam = roster.filter((c) => c.family);
  const render = () => html(`<div class="panel wide family"><h2>Family racers</h2><div class="famgrid">
    <div class="qr">${qr.createSvgTag({ cellSize: 6, margin: 2, scalable: true })}<p>Scan with your phone (same Wi-Fi), or open<br><b>${esc(url)}</b><br>PIN <b class="pin">${esc(info.pin || '----')}</b></p>
      <p class="small">Pick photos from your iPhone or Mac Photos library, crop the face, add the name. They appear here straight away.</p></div>
    <div class="fams">${fam.length ? fam.map((c, k) => `<div class="fam ${k === i ? 'sel' : ''}"><img src="${c.face.toDataURL()}"><span>${esc(c.name)}</span><em>OK = remove</em></div>`).join('') : '<p>No family racers yet.</p>'}</div></div>
    <p class="hint">▲▼ choose · OK remove · BACK return</p></div>`);
  render();
  const timer = setInterval(async () => { // live refresh while phones upload
    const nr = await buildRoster0(); if (nr.filter((c) => c.family).length !== fam.length && screen && screen.name === 'family') { roster = nr; makeFaces(); show('family'); }
  }, 2500);
  return {
    nav(n) {
      if (n.up && i > 0) { i--; render(); } if (n.down && i < fam.length - 1) { i++; render(); }
      if (n.ok && fam[i]) { clearInterval(timer); show('confirmRemove', fam[i]); }
      if (n.back) { clearInterval(timer); show('main'); }
    },
  };
}
function familyBrowser() {
  const fam = roster.filter((c) => c.family); let i = 0;
  const items = [{ label: '➕ Add family member (photo)', ok: addMember }, { label: '📂 Import family file (.json)', ok: importFile }, ...fam.map((c) => ({ label: `<img class="mini" src="${c.face.toDataURL()}"> ${esc(c.name)} <small>${esc(vehicleById(c.vehicle).name)}</small> <em>(OK = remove)</em>`, ok: () => show('confirmRemove', c) })), { label: 'Done', ok: () => show('main') }];
  const s = listScreen('Family racers', items, { back: () => show('main'), after: '<p class="small">Choose a photo from your Photos library (on a Mac the file picker shows “Photos” in the sidebar), crop the face and type the name. On the Google TV app you add photos from your phone instead.</p>' });
  return s;
  function importFile() {
    const f = document.createElement('input'); f.type = 'file'; f.accept = '.json,application/json'; f.hidden = true; document.body.appendChild(f);
    f.onchange = async () => {
      const file = f.files[0]; f.remove();
      if (!file) return;
      try {
        const data = JSON.parse(await file.text());
        if (data.format !== 'bangkok-kart-family') throw new Error('not a Bangkok Kart family file');
        const n = await importFamilyFile(data);
        roster = await buildRoster(); show('family'); sfx('gotItem'); toast(`${n} family racers imported`);
      } catch (e) { sfx('back'); toast('Could not import that file: ' + e.message); }
    };
    f.click();
  }
  function addMember() {
    const f = document.createElement('input'); f.type = 'file'; f.accept = 'image/*'; f.hidden = true; document.body.appendChild(f);
    f.onchange = () => {
      const file = f.files[0]; f.remove();
      if (!file) return;
      openCropper(file, {
        onDone: (data) => show('nameRacer', { photo: data, color: PALETTE[fam.length % PALETTE.length] }),
      });
    };
    f.click();
  }
}

// ---------- race
async function startRace(id, humans) {
  hideUI(); screen = null; removeTower();
  if (race) { race.dispose(); race = null; }
  mode = 'menu'; views = [];
  showPlace(id);
  const wc = await getWorld(id);
  await endPlace();
  race = new Race({ course: wc.course, track: wc.track, world: wc.world, roster, humans, settings });
  mode = 'race';
  views = layoutViews(race.humans);
  buildTower();
  initAudio(); setEngines(race.humans.length, race.humans.map((h) => vehicleById(h.m.vehicle).sound)); music(settings.music, 'race');
}
function endRace() {
  removeTower(); gp = null;
  if (race) { race.dispose(); race = null; }
  setEngines(0); mode = 'menu'; views = []; show('main'); music(settings.music);
}
function layoutViews(humans) {
  const n = humans.length;
  const rects = n === 1 ? [[0, 0, 1, 1]] : n === 2 ? [[0, 0, 1, 0.5], [0, 0.5, 1, 0.5]] : [[0, 0, 0.5, 0.5], [0.5, 0, 0.5, 0.5], [0, 0.5, 0.5, 0.5], [0.5, 0.5, 0.5, 0.5]];
  return humans.map((k, i) => {
    const cam = new THREE.PerspectiveCamera(70, 1, 0.3, 3500);
    cam.layers.enableAll(); cam.layers.disable(1 + k.idx); // the player's own photo tag would block the view
    const v = { kart: k, rect: rects[i], cam, camPos: new THREE.Vector3(), look: new THREE.Vector3(), init: false, fov: 70 };
    return v;
  });
}
function updateCamera(v, dt) {
  if (v.shot) { v.shot(v.cam); return; } // a fixed shot (used by the screenshot tests)
  const k = v.kart; const fx = Math.sin(k.heading), fz = Math.cos(k.heading);
  const cam = k.m.cam || { back: 6.4, up: 2.7 };
  const back = cam.back + Math.max(0, k.speed) * 0.04, up = cam.up;
  const tx = k.pos.x - fx * back, tz = k.pos.z - fz * back, ty = k.pos.y * 0.5 + up;
  if (!v.init) { v.camPos.set(tx, ty, tz); v.look.set(k.pos.x + fx * 4, 1.3 + (cam.up - 2.7) * 0.6, k.pos.z + fz * 4); v.init = true; }
  const a = 1 - Math.exp(-dt * (k.drift ? 5 : 7));
  v.camPos.x += (tx - v.camPos.x) * a; v.camPos.z += (tz - v.camPos.z) * a; v.camPos.y += (ty - v.camPos.y) * (1 - Math.exp(-dt * 5));
  const lx = k.pos.x + fx * 4, lz = k.pos.z + fz * 4;
  v.look.x += (lx - v.look.x) * Math.min(1, a * 1.6); v.look.z += (lz - v.look.z) * Math.min(1, a * 1.6); v.look.y = 1.3 + (cam.up - 2.7) * 0.6 + k.pos.y * 0.5;
  v.cam.position.copy(v.camPos); v.cam.lookAt(v.look);
  const fov = 68 + (k.boost > 0 || k.turbo > 0 ? 12 : 0) + Math.max(0, k.speed) * 0.12;
  v.fov += (fov - v.fov) * (1 - Math.exp(-dt * 4)); v.cam.fov = v.fov;
  if (k.spin > 0) v.cam.position.y += Math.sin(performance.now() / 30) * 0.05;
}

function handleRaceEvents() {
  for (const e of race.events) {
    const k = e.kart;
    switch (e.type) {
      case 'count': sfx('count', e.n); break;
      case 'go': sfx('go'); break;
      case 'box': if (k.human) sfx('box'); break;
      case 'gotItem': if (k.human) { sfx('gotItem'); hud.message(k, ITEM_NAMES[k.item], '#ffffff', 1.0); } break;
      case 'boost': if (k.human) { sfx('boost'); if (k.m.vehicle === 'elephant') sfx('trumpet'); if (k.m.vehicle === 'horse') sfx('neigh'); } break;
      case 'chilli': if (k.human) { sfx('chilli'); hud.message(k, 'CHILLI SUPER BOOST!', '#ff5a1f'); } break;
      case 'stink': if (k.human) { sfx('stink'); hud.message(k, 'Pee-yew! Durian!', '#9fd14a', 1.4); } break;
      case 'splat': sfx('splat'); break;
      case 'turbo': if (k.human) { sfx('turbo'); hud.message(k, 'TURBO TUK-TUK!', '#ffd23f'); } break;
      case 'horn': sfx(k && k.m.vehicle === 'elephant' ? 'trumpet' : k && k.m.vehicle === 'horse' ? 'neigh' : 'horn'); break;
      case 'throw': if (k.human) sfx('throw'); break;
      case 'drop': if (k.human) sfx('drop'); break;
      case 'hit': if (k.human) { sfx('hit'); hud.message(k, 'Oops!', '#ff8fab', 1); } break;
      case 'bump': if (Math.random() < 0.3) sfx('bump'); break;
      case 'lap': sfx('lap'); hud.message(k, `LAP ${k.lap + 1}`, '#ffffff'); break;
      case 'finalLap': sfx('finalLap'); hud.message(k, 'FINAL LAP!', '#ffd23f', 2); break;
      case 'finish': sfx('finish'); break;
    }
  }
  race.events.length = 0;
}

// ---------- main loop
let last = performance.now(), frameAvg = 16, adaptT = 0;
const attractCam = new THREE.PerspectiveCamera(60, 1, 1, 4000); attractCam.layers.enableAll();
function frame(now) {
  requestAnimationFrame(frame);
  if (worldCache) { applyTime(worldCache.world, false); renderer.toneMappingExposure = worldCache.world.exposure; }
  if (screen && screen.tick) screen.tick(Math.min(0.1, (now - (frame.lastTick || now)) / 1000)); frame.lastTick = now;
  let dt = Math.min(0.05, (now - last) / 1000); last = now;
  frameAvg += ((now - (frame.prev || now)) - frameAvg) * 0.05; frame.prev = now;
  input.poll(dt);

  // menu navigation (per controller for the join screen)
  if (screen) {
    if (screen.perController) { for (const c of input.list()) { const n = c.nav(); if (Object.values(n).some(Boolean)) screen.nav(n, c); if (!screen || !screen.perController) break; } }
    else { const n = input.anyNav(); if (Object.values(n).some(Boolean)) screen.nav(n, n.from); }
  }

  renderer.setScissorTest(true);
  if (mode === 'race' && race) {
    if (!race.paused) {
      for (const h of race.humans) { const n = h.controller.nav(); if ((n.start || (n.back && h.controller.kind !== 'pad') || (h.controller.kind === 'pad' && h.controller.pressed.start)) && race.state !== 'done' && !screen) { race.paused = true; show('pause'); break; } }
    }
    if (!race.paused) {
      // fixed physics steps for stable handling
      race.acc = (race.acc || 0) + dt; let steps = 0;
      const inputs = race.humans.map((h) => h.controller.race());
      while (race.acc >= 1 / 120 && steps < 12) { race.update(1 / 120, inputs); race.acc -= 1 / 120; steps++; inputs.forEach((i) => { i.driftPressed = false; i.item = false; }); }
      handleRaceEvents();
      race.humans.forEach((h, i) => engine(i, h.speed, h.boost > 0 || h.turbo > 0 || h.chilli > 0, race.state !== 'done'));
      if (race.state === 'done' && !screen) { removeTower(); show('results'); }
    }
    const wc = worldCache;
    wc.world.update(race.t, race.humans[0].pos);
    const px = []; // viewports in pixels
    for (const v of views) {
      updateCamera(v, dt);
      const [rx, ry, rw, rh] = v.rect; const x = rx * W, y = ry * H, w = rw * W, h = rh * H;
      v.cam.aspect = w / h; v.cam.updateProjectionMatrix();
      renderer.setViewport(x, H - y - h, w, h); renderer.setScissor(x, H - y - h, w, h);
      race.sparks.setScale(h); race.dust.setScale(h);
      renderer.render(wc.world.scene, v.cam);
      px.push({ kart: v.kart, x, y, w, h });
    }
    if (views.length === 3) { // fourth quadrant: overview camera following the leader
      const lead = race.karts.find((k) => k.place === 1); const x = W / 2, y = H / 2, w = W / 2, h = H / 2;
      attractCam.aspect = w / h; attractCam.updateProjectionMatrix(); attractCam.position.set(lead.pos.x + 40, 60, lead.pos.z + 40); attractCam.lookAt(lead.pos.x, 0, lead.pos.z);
      renderer.setViewport(x, 0, w, h); renderer.setScissor(x, 0, w, h); renderer.render(wc.world.scene, attractCam);
    }
    hud.draw(race, px, dt); updateTower(dt);
  } else if (worldCache) {
    // attract mode: fly over the current course
    const wc = worldCache, tr = wc.track; attract.s += dt * 18;
    const p = tr.at(attract.s, 0), q = tr.at(attract.s + 90, 0);
    attractCam.position.set(p.x - p.tz * 30, 32, p.z + p.tx * 30); attractCam.lookAt(q.x, 4, q.z);
    attractCam.aspect = W / H; attractCam.updateProjectionMatrix();
    wc.world.update(performance.now() / 1000, { x: p.x, z: p.z });
    renderer.setViewport(0, 0, W, H); renderer.setScissor(0, 0, W, H);
    renderer.render(wc.world.scene, attractCam);
    hud.clear();
  }

  // adaptive resolution: keep the frame rate up on slower TV chips
  adaptT += dt;
  if (adaptT > 2) {
    adaptT = 0;
    if (frameAvg > 21 && renderScale > maxScale * 0.5) { renderScale *= 0.87; renderer.setPixelRatio(renderScale); renderer.setSize(W, H, false); }
    else if (frameAvg < 15 && renderScale < maxScale) { renderScale = Math.min(maxScale, renderScale * 1.08); renderer.setPixelRatio(renderScale); renderer.setSize(W, H, false); }
  }
  window.__perf = { frameAvg, renderScale, maxScale };
}

// ---------- boot
(async function boot() {
  loading.classList.add('on'); loading.querySelector('.name').textContent = 'Bangkok Kart';
  await loadCourses();
  placeCredits = await fetch('img/places/credits.json').then((r) => r.json()).catch(() => ({}));
  roster = await buildRoster();
  await getWorld(menuCourse);
  show('title');
  requestAnimationFrame(frame);
  // test hooks
  window.__game = { startRace: (id, n = 1, vehs = []) => { const cs = input.list(); gp = null; startRace(id, Array.from({ length: n }, (_, i) => ({ controller: cs[i % cs.length], char: roster[i], vehicle: vehs[i] }))); },
    startGP: (cupId, n = 1) => { const cs = input.list(); startGP(CUPS.find((c) => c.id === cupId), Array.from({ length: n }, (_, i) => ({ controller: cs[i % cs.length], char: roster[i] }))); }, get gp() { return gp; }, CUPS, roster: () => roster, renderer, get race() { return race; }, get views() { return views; }, show, settings, input };
})();
