// Unified input: Android TV bridge (remote + Bluetooth gamepads), browser keyboard and Gamepad API.
import { isTV } from './platform.js';

const BTN = ['a', 'b', 'x', 'y', 'l1', 'r1', 'l2', 'r2', 'select', 'start', 'back', 'up', 'down', 'left', 'right', 'menu'];
const KEYMAPS = [
  { id: 'keys1', name: 'Keyboard (arrows)', map: { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'a', ' ': 'r1', KeyX: 'l1', ShiftRight: 'l1', Escape: 'back', Backspace: 'back', KeyP: 'start' } },
  { id: 'keys2', name: 'Keyboard (WASD)', map: { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right', KeyF: 'a', KeyQ: 'r1', KeyE: 'l1', Tab: 'back' } },
];

class Controller {
  constructor(id, kind, name) { this.id = id; this.kind = kind; this.name = name; this.held = {}; this.pressed = {}; this.lx = 0; this.ly = 0; this.rt = 0; this.lt = 0; this.rep = {}; this.lastActive = 0; }
  // race controls
  race() {
    const h = this.held, p = this.pressed;
    let steer = Math.abs(this.lx) > 0.15 ? this.lx : 0;
    if (h.left) steer = -1; if (h.right) steer = 1;
    if (this.kind === 'remote') return { steer, accel: 1, brake: h.down ? 1 : 0, driftHeld: false, driftPressed: false, item: !!(p.a || p.up) };
    if (this.kind === 'keys') return { steer, accel: h.up ? 1 : 0, brake: h.down ? 1 : 0, driftHeld: !!h.r1, driftPressed: !!p.r1, item: !!(p.l1) };
    return {
      steer, accel: h.a || this.rt > 0.3 ? 1 : 0, brake: h.x || this.lt > 0.3 ? 1 : 0,
      driftHeld: !!(h.r1 || h.b), driftPressed: !!(p.r1 || p.b), item: !!(p.l1 || p.y),
    };
  }
  // menu navigation edges
  nav() {
    const p = this.pressed;
    return { up: p.up, down: p.down, left: p.left, right: p.right, ok: p.a || (this.kind === 'keys' && p.r1), back: p.back || (this.kind === 'pad' && p.b), start: p.start || p.menu };
  }
}

export class Input {
  constructor() {
    this.controllers = new Map();
    this.keys = new Set(); this.keysPrev = new Set();
    if (!isTV) {
      for (const km of KEYMAPS) this.controllers.set(km.id, Object.assign(new Controller(km.id, 'keys', km.name), { keymap: km.map }));
      addEventListener('keydown', (e) => {
        const code = e.code === 'Space' ? ' ' : e.key === 'Escape' || e.key === 'Enter' || e.key === 'Backspace' || e.key.startsWith('Arrow') ? e.key : e.code;
        this.keys.add(code); this.keys.add(e.code);
        if (e.target.tagName !== 'INPUT' && (e.key.startsWith('Arrow') || e.key === ' ' || e.key === 'Tab' || e.key === 'Backspace')) e.preventDefault();
      });
      addEventListener('keyup', (e) => { const code = e.code === 'Space' ? ' ' : e.key; this.keys.delete(code); this.keys.delete(e.code); this.keys.delete(e.key); });
      addEventListener('blur', () => this.keys.clear());
    }
  }

  poll(dt) {
    const now = performance.now();
    if (isTV) {
      let data; try { data = JSON.parse(window.TV.poll()); } catch { data = { devices: [] }; }
      for (const d of data.devices) {
        const id = 'tv' + d.id;
        let c = this.controllers.get(id);
        if (!c) { c = new Controller(id, d.pad ? 'pad' : 'remote', d.name); this.controllers.set(id, c); }
        c.kind = d.pad ? 'pad' : 'remote';
        const held = {}, latch = {};
        BTN.forEach((b, i) => { held[b] = !!(d.b & (1 << i)); latch[b] = !!(d.l & (1 << i)); });
        const [lx, ly, , , lt, rt, hx, hy] = d.ax;
        c.lx = Math.abs(hx) > 0.5 ? hx : lx; c.ly = Math.abs(hy) > 0.5 ? hy : ly; c.lt = lt; c.rt = rt;
        this.applyButtons(c, held, latch, dt, now);
      }
    } else {
      for (const c of this.controllers.values()) {
        if (c.kind !== 'keys') continue;
        const held = {};
        for (const [k, b] of Object.entries(c.keymap)) if (this.keys.has(k)) held[b] = true;
        c.lx = held.left ? -1 : held.right ? 1 : 0; c.ly = 0;
        this.applyButtons(c, held, {}, dt, now);
      }
      const pads = navigator.getGamepads ? navigator.getGamepads() : [];
      for (const gp of pads) {
        if (!gp || !gp.connected) continue;
        const id = 'gp' + gp.index; let c = this.controllers.get(id);
        if (!c) { c = new Controller(id, 'pad', gp.id.replace(/\(.*\)/, '').trim() || 'Gamepad'); this.controllers.set(id, c); }
        const b = (i) => gp.buttons[i] && (gp.buttons[i].pressed || gp.buttons[i].value > 0.5);
        const held = { a: b(0), b: b(1), x: b(2), y: b(3), l1: b(4), r1: b(5), l2: b(6), r2: b(7), select: b(8), start: b(9), up: b(12), down: b(13), left: b(14), right: b(15), menu: b(16) };
        c.lx = gp.axes[0] || 0; c.ly = gp.axes[1] || 0; c.lt = gp.buttons[6] ? gp.buttons[6].value : 0; c.rt = gp.buttons[7] ? gp.buttons[7].value : 0;
        this.applyButtons(c, held, {}, dt, now);
      }
    }
  }

  applyButtons(c, held, latch, dt, now) {
    // analogue stick acts as d-pad in menus, with key repeat
    const stick = { left: c.lx < -0.6, right: c.lx > 0.6, up: c.ly < -0.6, down: c.ly > 0.6 };
    const pressed = {};
    for (const b of BTN) {
      const h = !!held[b];
      pressed[b] = (h && !c.held[b]) || !!latch[b];
    }
    for (const dir of ['up', 'down', 'left', 'right']) {
      const h = held[dir] || stick[dir];
      if (h) {
        c.rep[dir] = (c.rep[dir] ?? -0.4) + dt;
        if (c.rep[dir] === -0.4 + dt) pressed[dir] = true;
        if (c.rep[dir] > 0) { pressed[dir] = true; c.rep[dir] = -0.12; }
      } else c.rep[dir] = undefined;
      if (stick[dir] && !c.stickPrev?.[dir]) pressed[dir] = true;
    }
    c.stickPrev = stick;
    c.held = held; c.pressed = pressed;
    if (Object.values(pressed).some(Boolean) || Math.abs(c.lx) > 0.5) c.lastActive = now;
  }

  list() { return [...this.controllers.values()]; }
  anyNav() { // combined menu navigation from every controller
    const out = { up: false, down: false, left: false, right: false, ok: false, back: false, start: false, from: null };
    for (const c of this.controllers.values()) { const n = c.nav(); for (const k of Object.keys(n)) if (n[k]) { out[k] = true; out.from = out.from || c; } }
    return out;
  }
}
