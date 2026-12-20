// Input for one player: a PS5 DualSense (or any gamepad) first, the TV remote and the keyboard as fallbacks.
// On the TV, MainActivity collects key and stick events and the game polls window.TV.poll() every frame.
// In a browser, the Gamepad API and the keyboard are used.

export const isTV = typeof window.TV !== 'undefined' && typeof window.TV.poll === 'function';
const BTN = ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'back', 'up', 'down', 'left', 'right', 'menu'];

// keyboard layout for testing on a computer
const KEYS = {
  KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right',
  KeyE: 'a', Enter: 'a', ShiftLeft: 'b', ShiftRight: 'b', KeyR: 'x', Tab: 'y', KeyI: 'y', KeyQ: 'l2', KeyK: 'l2', Space: 'r2', KeyJ: 'r2',
  KeyF: 'l1', KeyC: 'r1', KeyM: 'select', Escape: 'start', KeyP: 'start', Backspace: 'back',
};

export class Input {
  constructor() {
    this.held = {}; this.pressed = {}; this.released = {};
    this.lx = 0; this.ly = 0; this.rx = 0; this.ry = 0; this.lt = 0; this.rt = 0;
    this.kind = isTV ? 'remote' : 'keys'; // 'pad' | 'remote' | 'keys' – the device used last, for button prompts
    this.keys = new Set();
    this.keyLatch = new Set(); // presses since the last poll, so quick taps are never lost on a slow frame
    this.rep = {};
    this.nav = {};
    this.rumbleFn = null;
    if (!isTV) {
      addEventListener('keydown', (e) => {
        if (KEYS[e.code]) { e.preventDefault(); if (!e.repeat) this.keyLatch.add(e.code); this.keys.add(e.code); this.kind = 'keys'; }
      });
      addEventListener('keyup', (e) => this.keys.delete(e.code));
      addEventListener('blur', () => this.keys.clear());
    }
  }

  poll(dt) {
    const held = {}, latch = {};
    let lx = 0, ly = 0, rx = 0, ry = 0, lt = 0, rt = 0, used = null;
    if (isTV) {
      let data; try { data = JSON.parse(window.TV.poll()); } catch { data = { devices: [] }; }
      for (const d of data.devices) {
        const anyBtn = d.b || d.l;
        BTN.forEach((b, i) => { if (d.b & (1 << i)) held[b] = true; if (d.l & (1 << i)) latch[b] = true; });
        const ax = d.ax || [];
        const pick = (v, cur) => (Math.abs(v) > Math.abs(cur) ? v : cur);
        lx = pick(Math.abs(ax[6]) > 0.5 ? ax[6] : ax[0] || 0, lx);
        ly = pick(Math.abs(ax[7]) > 0.5 ? ax[7] : ax[1] || 0, ly);
        rx = pick(ax[2] || 0, rx); ry = pick(ax[3] || 0, ry);
        lt = Math.max(lt, ax[4] || 0); rt = Math.max(rt, ax[5] || 0);
        if (anyBtn || Math.abs(ax[0] || 0) > 0.4 || Math.abs(ax[1] || 0) > 0.4 || (ax[4] || 0) > 0.3 || (ax[5] || 0) > 0.3) used = d.pad ? 'pad' : 'remote';
      }
    } else {
      for (const k of this.keys) if (KEYS[k]) held[KEYS[k]] = true;
      for (const k of this.keyLatch) if (KEYS[k]) latch[KEYS[k]] = true;
      this.keyLatch.clear();
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const gp of pads) {
        if (!gp || !gp.connected) continue;
        const b = (i) => gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5);
        const map = { a: 0, b: 1, x: 2, y: 3, l1: 4, r1: 5, select: 8, start: 9, up: 12, down: 13, left: 14, right: 15, menu: 16 };
        let any = false;
        for (const [name, i] of Object.entries(map)) if (b(i)) { held[name] = true; any = true; }
        const ax = gp.axes;
        if (Math.abs(ax[0] || 0) > Math.abs(lx)) lx = ax[0] || 0;
        if (Math.abs(ax[1] || 0) > Math.abs(ly)) ly = ax[1] || 0;
        if (Math.abs(ax[2] || 0) > Math.abs(rx)) rx = ax[2] || 0;
        if (Math.abs(ax[3] || 0) > Math.abs(ry)) ry = ax[3] || 0;
        lt = Math.max(lt, gp.buttons[6] ? gp.buttons[6].value : 0); rt = Math.max(rt, gp.buttons[7] ? gp.buttons[7].value : 0);
        if (any || Math.abs(ax[0]) > 0.4 || Math.abs(ax[1]) > 0.4 || lt > 0.3 || rt > 0.3) used = 'pad';
        if (gp.vibrationActuator && !this.rumbleFn) {
          this.rumbleFn = (s, w, ms) => gp.vibrationActuator.playEffect('dual-rumble', { duration: ms, strongMagnitude: s, weakMagnitude: w }).catch(() => {});
        }
      }
      if (this.keys.size) used = used || 'keys';
    }
    if (used) this.kind = used;
    // triggers count as buttons too (some pads only send the axis, some only the key)
    if (lt > 0.35) held.l2 = true;
    if (rt > 0.35) held.r2 = true;
    const dz = (v) => (Math.abs(v) < 0.18 ? 0 : (v - Math.sign(v) * 0.18) / 0.82);
    this.lx = dz(lx); this.ly = dz(ly); this.rx = dz(rx); this.ry = dz(ry); this.lt = lt; this.rt = rt;
    // d-pad acts as the left stick when the stick is centred
    if (!this.lx && (held.left || held.right)) this.lx = held.left ? -1 : 1;
    if (!this.ly && (held.up || held.down)) this.ly = held.up ? -1 : 1;
    const pressed = {}, released = {};
    for (const b of BTN) { pressed[b] = (held[b] && !this.held[b]) || !!latch[b]; released[b] = !held[b] && !!this.held[b]; }
    // menu navigation with key repeat, from the d-pad or either stick
    const nav = {};
    const dirs = { up: this.ly < -0.55 || held.up, down: this.ly > 0.55 || held.down, left: this.lx < -0.55 || held.left, right: this.lx > 0.55 || held.right };
    for (const d of Object.keys(dirs)) {
      if (dirs[d]) {
        if (this.rep[d] === undefined) { nav[d] = true; this.rep[d] = -0.38; }
        else { this.rep[d] += dt; if (this.rep[d] > 0) { nav[d] = true; this.rep[d] = -0.11; } }
      } else this.rep[d] = undefined;
      if (latch[d] && !nav[d]) nav[d] = true;
    }
    nav.ok = pressed.a;
    nav.back = pressed.b || pressed.back;
    nav.start = pressed.start || pressed.menu;
    nav.tabL = pressed.l1; nav.tabR = pressed.r1;
    this.held = held; this.pressed = pressed; this.released = released; this.nav = nav;
  }

  // Remote controls have no triggers: OK and Back double up (see player.js).
  get isRemote() { return this.kind === 'remote'; }

  rumble(strong, weak, ms) {
    if (this.vibration === false) return;
    if (isTV && window.TV.rumble) { try { window.TV.rumble(Math.round(strong * 255), Math.round(weak * 255), ms | 0); } catch {} return; }
    if (this.rumbleFn) this.rumbleFn(strong, weak, ms);
  }

  // HTML for a button glyph in the style of the device being used
  glyph(name) {
    const pad = this.kind === 'pad';
    const remote = this.kind === 'remote';
    const P = {
      a: ['✕', 'g-cross', 'E', 'OK'], b: ['○', 'g-circle', 'Shift', 'Back'], x: ['□', 'g-square', 'R', ''], y: ['△', 'g-triangle', 'Tab', 'Back'],
      l1: ['L1', '', 'F', ''], r1: ['R1', '', 'C', ''], l2: ['L2', '', 'Q', ''], r2: ['R2', '', 'Space', 'OK'], start: ['OPTIONS', '', 'Esc', 'Back'], select: ['CREATE', '', 'M', ''],
      up: ['▲', '', 'W', '▲'], down: ['▼', '', 'S', '▼'], left: ['◀', '', 'A', '◀'], right: ['▶', '', 'D', '▶'],
    }[name] || [name, '', name, name];
    if (pad) return `<span class="btn-glyph ${P[1]} ${P[0].length > 1 ? 'rect' : ''}">${P[0]}</span>`;
    const label = remote ? (P[3] || P[2]) : P[2];
    return `<span class="btn-glyph rect">${label}</span>`;
  }
}
