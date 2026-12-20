// Boot, the main loop, and the front-end screens: title, survivor and difficulty select, settings, pause.
import * as THREE from '../vendor/three.module.js';
import { Input, isTV } from './input.js';
import { Game } from './game.js';
import { buildRoom, ROOMS } from './rooms.js';
import { CHARACTERS, DIFFICULTY } from './data.js';
import * as A from './audio.js';
import * as UI from './ui.js';

const canvas = document.getElementById('view');
const input = new Input();
let game;
try { game = new Game(canvas, input, isTV); }
catch (e) { document.querySelector('#boot .boot-sub').textContent = 'This device cannot start WebGL: ' + e.message; throw e; }
window.__game = game; // for testing

let front = null; // the active front-end screen handler
let frontAt = 0; // a short guard so one press does not go through two screens
let backdrop = null;

// ---------------------------------------------------------------- the title backdrop: the driveway in the storm
function showBackdrop() {
  if (game.room) game.scene.remove(game.room.group);
  game.dropPlayer();
  for (const e of game.enemies) game.scene.remove(e.root);
  game.enemies = []; game.room = null; game.player = null;
  const R = game.rooms.__title || (game.rooms.__title = buildRoom('drive'));
  game.scene.add(R.group);
  const def = ROOMS.drive;
  game.hemi.color.setHex(def.amb[0]); game.hemi.groundColor.setHex(def.amb[1]); game.hemi.intensity = def.amb[2]; game.hemi.userData.base = def.amb[2];
  game.scene.fog = new THREE.FogExp2(def.fog[0], def.fog[1]); game.scene.background = new THREE.Color(def.fog[0]);
  game.post.comp.uniforms.uExposure.value = def.exposure * game.settings.brightness;
  game.fx.setRoom(R, true);
  backdrop = { R, t: 0 };
  A.setRain('out'); A.setDrone('dread');
}
function updateBackdrop(dt) {
  const b = backdrop; if (!b) return;
  b.t += dt;
  for (const fn of b.R.updaters) fn(dt, game.t);
  game.fx.update(dt, game.t, b.R.colliders);
  // slow dolly towards the hotel's façade
  const k = (Math.sin(b.t * 0.05) + 1) / 2;
  game.camera.fov = 42; game.camera.updateProjectionMatrix();
  game.camera.position.set(4 + k * 10, 1.6 + k * 0.8, 27 - k * 3);
  game.camera.lookAt(17, 4.5, 2);
  // lightning
  game.lightningT -= dt;
  if (game.lightningT <= 0) { game.lightningT = 7 + Math.random() * 10; game.flashSeq = [0, 0.08, 0.2, 0.3]; game.flashStart = game.t; A.sfx('thunder', { delay: 0.5 + Math.random(), vol: 0.9 }); }
  let f = 0;
  if (game.flashSeq) { const e = game.t - game.flashStart; for (let i = 0; i < game.flashSeq.length; i += 2) if (e > game.flashSeq[i] && e < game.flashSeq[i + 1]) f = 1; if (e > 0.6) game.flashSeq = null; }
  game.flash += (f - game.flash) * Math.min(1, dt * 30);
  if (b.R.lightning) b.R.lightning.intensity = game.flash * 3.5;
  game.hemi.intensity = game.hemi.userData.base * (1 + game.flash * 2.5);
  game.post.comp.uniforms.uFlash.value = game.flash * 0.25;
}
function hideBackdrop() { if (!backdrop) return; game.scene.remove(backdrop.R.group); backdrop = null; }

// ---------------------------------------------------------------- title
function title() {
  game.mode = 'title';
  showBackdrop();
  A.playMusic('title');
  const items = [
    { key: 'continue', label: 'Continue', dis: !game.hasSave() },
    { key: 'new', label: 'New game' },
    { key: 'settings', label: 'Settings' },
    { key: 'controls', label: 'Controls' },
  ];
  const menu = new UI.Menu(items, { sel: game.hasSave() ? 0 : 1 });
  const note = localStorage.getItem('night-residents-cleared') ? 'You have survived the night once. The hotel remembers.' : 'A survival horror story set in Manila’s grand old hotel. All characters and events are fictional.';
  frontAt = performance.now();
  const render = () => UI.showScreen(UI.titleHTML(menu, input, note), 'title');
  menu.onRender = render; render();
  UI.fade(0, 1.2);
  front = (inp) => {
    const k = menu.update(inp);
    if (k === 'new') charSelect();
    else if (k === 'continue') continueGame();
    else if (k === 'settings') settings(title);
    else if (k === 'controls') controls(title);
  };
}

function charSelect() {
  let sel = 0;
  const render = () => UI.showScreen(UI.charSelectHTML(sel, input), 'title');
  render();
  front = (inp) => {
    const n = inp.nav;
    if (n.left || n.right) { sel = 1 - sel; A.sfx('menu'); render(); }
    if (n.ok) { A.sfx('select'); difficulty(sel ? 'mira' : 'raf'); }
    if (n.back) { A.sfx('cancel'); title(); }
  };
}

function difficulty(who) {
  const keys = Object.keys(DIFFICULTY);
  const menu = new UI.Menu(keys.map((k) => ({ key: k, label: DIFFICULTY[k].name })), { sel: 1 });
  const render = () => UI.showScreen(`<div class="title-wrap" style="top:12vh"><div class="heading">Difficulty<small>${CHARACTERS[who].name}</small></div>${menu.html()}
    <div class="desc" style="max-width:70vh;margin:4vh auto 0;text-align:center">${DIFFICULTY[keys[menu.sel]].desc}</div></div>
    <div class="hint">${input.glyph('a')} Begin &nbsp; ${input.glyph('b')} Back</div>`, 'title');
  menu.onRender = render; render();
  front = async (inp) => {
    const k = menu.update(inp);
    if (k === '__back') { A.sfx('cancel'); charSelect(); return; }
    if (!k) return;
    front = null;
    A.stopMusic();
    await UI.fade(1, 1.2);
    UI.hideScreen(); hideBackdrop();
    game.clearRooms();
    game.newGame(who, k);
    game.mode = 'play';
    await game.enterRoom('drive', 'start');
  };
}

async function continueGame() {
  front = null;
  A.stopMusic();
  await UI.fade(1, 1);
  UI.hideScreen(); hideBackdrop();
  game.clearRooms();
  const s = game.loadGame();
  game.mode = 'play';
  await game.enterRoom(s.room, null, s.spawnPos);
  await UI.fade(0, 0.8);
}

// ---------------------------------------------------------------- settings and controls
function settings(back) {
  const S = game.settings;
  const qual = ['low', 'medium', 'high'];
  const pct = (v) => `${Math.round(v * 100)}%`;
  const items = [
    { key: 'controls', label: 'Movement', val: () => (S.controls === 'modern' ? 'Modern (camera-relative)' : 'Classic (tank)'), adjust: () => { S.controls = S.controls === 'modern' ? 'classic' : 'modern'; } },
    { key: 'brightness', label: 'Brightness', val: () => pct(S.brightness), adjust: (d) => { S.brightness = Math.max(0.6, Math.min(1.8, Math.round((S.brightness + d * 0.1) * 10) / 10)); } },
    { key: 'quality', label: 'Graphics', val: () => S.quality[0].toUpperCase() + S.quality.slice(1), adjust: (d) => { S.quality = qual[Math.max(0, Math.min(2, qual.indexOf(S.quality) + d))]; } },
    { key: 'music', label: 'Music', val: () => pct(S.music), adjust: (d) => { S.music = Math.max(0, Math.min(1, Math.round((S.music + d * 0.1) * 10) / 10)); } },
    { key: 'sfx', label: 'Sound effects', val: () => pct(S.sfx), adjust: (d) => { S.sfx = Math.max(0, Math.min(1, Math.round((S.sfx + d * 0.1) * 10) / 10)); } },
    { key: 'subtitles', label: 'Subtitles', val: () => (S.subtitles ? 'On' : 'Off'), adjust: () => { S.subtitles = !S.subtitles; } },
    { key: 'vibration', label: 'Vibration', val: () => (S.vibration ? 'On' : 'Off'), adjust: () => { S.vibration = !S.vibration; } },
    { key: 'done', label: 'Done' },
  ];
  const menu = new UI.Menu(items);
  const render = () => UI.showScreen(`<div class="title-wrap" style="top:10vh"><div class="heading">Settings</div>${menu.html()}</div>
    <div class="hint">${input.glyph('left')}${input.glyph('right')} Change &nbsp; ${input.glyph('b')} Back</div>`, 'title');
  menu.onRender = () => { game.applySettings(); input.vibration = S.vibration; if (game.room) game.post.comp.uniforms.uExposure.value = ROOMS[game.roomId]?.exposure * S.brightness || game.post.comp.uniforms.uExposure.value; render(); };
  render();
  front = (inp) => {
    const k = menu.update(inp);
    if (k === 'done' || k === '__back') { A.sfx('cancel'); game.applySettings(); back(); }
    else if (k && items.find((i) => i.key === k)?.adjust) { items.find((i) => i.key === k).adjust(1); menu.onRender(); }
  };
}

function controls(back) {
  const g = (b) => input.glyph(b);
  UI.showScreen(`<div class="title-wrap" style="top:8vh"><div class="heading">Controls<small>PS5 DualSense or any controller</small></div>
    <div class="controls-list">
      <div><span>Left stick / D-pad</span><b>Move</b></div>
      <div><span>${g('b')} (hold)</span><b>Run</b></div>
      <div><span>${g('l2')} (hold)</span><b>Aim – auto-targets the nearest threat</b></div>
      <div><span>${g('r2')} while aiming</span><b>Fire</b></div>
      <div><span>Right stick while aiming</span><b>Aim high (head) / low (legs), switch target</b></div>
      <div><span>${g('x')}</span><b>Reload</b></div>
      <div><span>${g('a')}</span><b>Open, examine, pick up</b></div>
      <div><span>${g('y')}</span><b>Items, files and map</b></div>
      <div><span>${g('l1')}</span><b>Switch weapon</b></div>
      <div><span>${g('r1')}</span><b>Quick turn</b></div>
      <div><span>Create / Options</span><b>Map / Pause</b></div>
      <div><span>TV remote</span><b>D-pad moves · OK acts or aims · Back opens items</b></div>
    </div></div><div class="hint">${g('b')} Back</div>`, 'title');
  front = (inp) => { if (inp.nav.back || inp.nav.ok) { A.sfx('cancel'); back(); } };
}

// ---------------------------------------------------------------- pause
function pause() {
  if (game.mode !== 'play' || game.modal || game.cutscene) return;
  game.mode = 'paused'; A.sfx('select');
  const menu = new UI.Menu([
    { key: 'resume', label: 'Resume' },
    { key: 'settings', label: 'Settings' },
    { key: 'controls', label: 'Controls' },
    { key: 'quit', label: 'Quit to title' },
  ]);
  const render = () => UI.showScreen(`<div class="title-wrap" style="top:18vh"><div class="heading">Paused<small>${ROOMS[game.roomId].name} · ${UI.fmtTime(game.state.time)}</small></div>${menu.html()}</div>
    <div class="hint">Saving is only possible at the radios in safe rooms.</div>`);
  menu.onRender = render; render();
  front = (inp) => {
    if (inp.pressed.start) { resume(); return; }
    const k = menu.update(inp);
    if (k === 'resume' || k === '__back') resume();
    else if (k === 'settings') settings(pause2);
    else if (k === 'controls') controls(pause2);
    else if (k === 'quit') quitToTitle();
  };
  function pause2() { game.mode = 'play'; pause(); }
}
function resume() { front = null; UI.hideScreen(); game.mode = 'play'; A.sfx('cancel'); }
async function quitToTitle() {
  front = null;
  await UI.fade(1, 0.8);
  UI.hideScreen(); UI.clearSubs(); UI.prompt(null);
  A.stopAll();
  game.modal = null; game.cutscene = false; game.cineCam = null; game.waiters = [];
  title();
}
game.onPause = pause;
game.onQuit = quitToTitle;

// ---------------------------------------------------------------- loop
let last = performance.now(), started = false;
function frame(now) {
  requestAnimationFrame(frame);
  const ms = now - last; last = now;
  const dt = Math.min(0.05, ms / 1000);
  input.poll(dt);
  if (!started) {
    // audio may only start after a key press or button; the TV WebView allows it at once
    if (Object.keys(input.pressed).length || isTV) { started = true; A.initAudio(); A.setVolumes(game.settings.sfx, game.settings.music); title(); }
  } else if (front && performance.now() - frontAt > 250) front(input);
  else if (game.mode === 'results') { if (input.nav.ok) { UI.hideScreen(); A.stopAll(); title(); } }
  if (backdrop) { game.t += dt; updateBackdrop(dt); }
  else game.update(dt);
  game.render();
  if (game.mode === 'play') game.trackFrame(ms);
}

// boot: build the title scene, compile shaders, then wait for the first press
(async () => {
  showBackdrop();
  game.renderer.compile(game.scene, game.camera);
  updateBackdrop(0.016); game.render();
  const boot = document.getElementById('boot');
  if (isTV) { boot.style.transition = 'opacity 1s'; boot.style.opacity = '0'; setTimeout(() => boot.remove(), 1000); }
  else {
    boot.querySelector('.boot-sub').innerHTML = 'Press any key or button';
    const go = () => { boot.style.transition = 'opacity 1s'; boot.style.opacity = '0'; setTimeout(() => boot.remove(), 1000); };
    const check = setInterval(() => { if (started) { clearInterval(check); go(); } }, 100);
  }
  document.getElementById('fade').style.opacity = '1';
  requestAnimationFrame(frame);
})();

// test hook: jump straight into a room (used by the automated checks)
window.__start = async (who = 'raf', diff = 'standard', room = 'drive', flags = {}) => {
  front = null; started = true; UI.hideScreen(); hideBackdrop();
  game.clearRooms(); game.newGame(who, diff); Object.assign(game.state.flags, { intro: true }, flags);
  game.mode = 'play';
  await game.enterRoom(room, 'start');
  document.getElementById('fade').style.opacity = '0';
  const b = document.getElementById('boot'); if (b) b.remove();
};
