/* Family Pairs – input (shared with Junkyard Drop). Every controller is a "source"; sources emit
 * left/right/up/down/ok/b/x/y/start/back presses and releases. */
(function (JD) {
  'use strict';

  const I = JD.Input = {
    onAction: null,
    native: typeof window.JDAndroid !== 'undefined',
    labels: new Map([['kb1', 'KEYBOARD ARROWS'], ['kb2', 'KEYBOARD WASD'], ['touch', 'TOUCH SCREEN']]),
    lastSource: null,
  };

  function emit(src, action, down) {
    if (down) I.lastSource = src;
    if (I.onAction) I.onAction(src, action, down);
  }
  I.emit = emit;

  // ---- keyboard (browser) ----
  const KEYS = {
    ArrowLeft: ['kb1', 'left'], ArrowRight: ['kb1', 'right'], ArrowUp: ['kb1', 'up'], ArrowDown: ['kb1', 'down'],
    Enter: ['kb1', 'ok'], NumpadEnter: ['kb1', 'ok'], Period: ['kb1', 'ok'], KeyX: ['kb1', 'ok'],
    Comma: ['kb1', 'b'], KeyZ: ['kb1', 'b'],
    Space: ['kb1', 'x'], Slash: ['kb1', 'x'], ShiftRight: ['kb1', 'x'],
    Escape: ['kb1', 'back'], Backspace: ['kb1', 'back'], KeyP: ['kb1', 'start'],
    KeyA: ['kb2', 'left'], KeyD: ['kb2', 'right'], KeyW: ['kb2', 'up'], KeyS: ['kb2', 'down'],
    KeyF: ['kb2', 'ok'], KeyE: ['kb2', 'ok'], KeyQ: ['kb2', 'b'], KeyG: ['kb2', 'x'],
  };
  function keyOf(e) {
    if (KEYS[e.code]) return KEYS[e.code];
    if (e.key === 'GoBack' || e.key === 'BrowserBack') return ['kb1', 'back'];
    if (e.key === 'MediaPlayPause') return ['kb1', 'start'];
    return null;
  }
  window.addEventListener('keydown', (e) => {
    const k = keyOf(e);
    if (!k) return;
    e.preventDefault();
    if (e.repeat) return;
    emit(k[0], k[1], true);
  });
  window.addEventListener('keyup', (e) => {
    const k = keyOf(e);
    if (!k) return;
    e.preventDefault();
    emit(k[0], k[1], false);
  });

  // ---- gamepads (browser Gamepad API; Android uses the native bridge instead) ----
  const prev = [];
  function readPad(gp) {
    const b = (j) => !!(gp.buttons[j] && gp.buttons[j].pressed);
    const ax = gp.axes[0] || 0, ay = gp.axes[1] || 0;
    return {
      left: b(14) || ax < -0.5, right: b(15) || ax > 0.5, up: b(12) || ay < -0.5, down: b(13) || ay > 0.5,
      ok: b(0), b: b(1), x: b(2), y: b(3), start: b(9), back: b(8),
    };
  }
  I.poll = function () {
    if (I.native || !navigator.getGamepads) return;
    let pads;
    try { pads = navigator.getGamepads(); } catch (e) { return; }
    for (let i = 0; i < pads.length; i++) {
      const gp = pads[i];
      if (!gp) { prev[i] = null; continue; }
      const src = 'gp' + i;
      if (!I.labels.has(src)) I.labels.set(src, 'GAMEPAD ' + (i + 1));
      const st = readPad(gp), pv = prev[i] || {};
      for (const k in st) if (st[k] !== !!pv[k]) emit(src, k, st[k]);
      prev[i] = st;
    }
  };

  // ---- Android TV native bridge: MainActivity calls JD.nativeKey(...) ----
  const ALLOWED = /[^A-Z0-9 .\-]/g;
  JD.nativeKey = function (dev, action, down, name) {
    const src = dev < 0 ? 'sys' : 'a' + dev;
    if (name && !I.labels.has(src)) {
      const clean = String(name).toUpperCase().replace(ALLOWED, ' ').replace(/\s+/g, ' ').trim().slice(0, 18);
      I.labels.set(src, clean || 'CONTROLLER');
    }
    emit(src, action, down);
  };

  I.label = function (src) {
    return I.labels.get(src) || 'CONTROLLER';
  };
})(window.JD = window.JD || {});
