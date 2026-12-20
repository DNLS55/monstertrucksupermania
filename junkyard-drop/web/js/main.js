/* Junkyard Drop – screens, game flow and effects. */
(function (JD) {
  'use strict';

  const C = JD.Core, G = JD.Gfx, F = JD.Font, A = JD.Audio, I = JD.Input;
  const W = 640, H = 360, CELL = G.CELL, BW = G.BW, BH = G.BH;
  const VERSION = 'V1.0';

  G.init();

  // ---------------- canvas ----------------
  const view = document.getElementById('screen');
  const vctx = view.getContext('2d', { alpha: false });
  const low = G.makeCanvas(W, H);
  const ctx = low.getContext('2d');
  let scale = 1, offX = 0, offY = 0;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    const cw = Math.max(1, Math.round(window.innerWidth * dpr));
    const ch = Math.max(1, Math.round(window.innerHeight * dpr));
    view.width = cw; view.height = ch;
    let s = Math.min(cw / W, ch / H);
    if (s >= 2) s = Math.floor(s);
    scale = s;
    offX = Math.floor((cw - W * s) / 2);
    offY = Math.floor((ch - H * s) / 2);
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------- storage ----------------
  function load(k, d) {
    try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; }
  }
  function save(k, v) {
    try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ }
  }
  const settings = Object.assign({ level: 0, up: 'turn', shadow: true, sound: 'all', name: 'AAA', driver: 'lucas', duo: ['lucas', 'vanessa'] },
    load('jd.settings', {}));
  A.setMode(settings.sound);
  const saveSettings = () => save('jd.settings', settings);
  const DEFAULT_SCORES = [['RUS', 12000], ['BOB', 10000], ['ZAP', 8000], ['DOT', 6500], ['JAX', 5000],
    ['KIT', 4000], ['ACE', 3000], ['SAM', 2000], ['LOU', 1200], ['MOE', 600]]
    .map(([n, s]) => ({ name: n, score: s, lines: Math.floor(s / 250), level: Math.floor(s / 2500) }));
  let scores = load('jd.scores', null);
  if (!Array.isArray(scores) || !scores.length) scores = DEFAULT_SCORES.slice();

  // ---------------- drivers ----------------
  // Each family member keeps their own start level, best score and trophies on this device.
  const DRIVERS = [
    { id: 'lucas', name: 'LUCAS', crate: 6, col: '#7cc8ff' },
    { id: 'vanessa', name: 'VANESSA', crate: 4, col: '#ff9ae0' },
    { id: 'daniel', name: 'DANIEL', crate: 1, col: '#ff7a5c' },
    { id: 'guest1', name: 'GUEST 1', crate: 5, col: '#9be05a', guest: true },
    { id: 'guest2', name: 'GUEST 2', crate: 2, col: '#ffd23f', guest: true },
  ];
  const driverIndex = (id) => Math.max(0, DRIVERS.findIndex((d) => d.id === id));
  const driver = (id) => DRIVERS[driverIndex(id)];
  let stats = load('jd.drivers', {});
  if (!stats || typeof stats !== 'object') stats = {};
  function dstat(id) {
    if (!stats[id]) stats[id] = { level: settings.level || 0, best: 0, games: 0, trophies: 0 };
    return stats[id];
  }
  const saveStats = () => save('jd.drivers', stats);
  let h2h = load('jd.h2h', {});
  if (!h2h || typeof h2h !== 'object') h2h = {};
  const h2hKey = (a, b) => [a, b].sort().join('|');
  const h2hWins = (a, b) => (h2h[h2hKey(a, b)] || {})[a] || 0;

  function addScore(name, who, o) {
    const e = { name, who, score: o.score, lines: o.lines, level: o.level, t: Date.now() };
    scores.push(e);
    scores.sort((a, b) => b.score - a.score);
    scores = scores.slice(0, 10);
    save('jd.scores', scores);
    return e;
  }

  // ---------------- helpers ----------------
  const text = (s, x, y, col, sc, align) => F.draw(ctx, s, x, y, col, sc, align);
  const CRATES = [1, 2, 3, 4, 5, 6, 7];
  const blink = (t, n) => ((t / (n || 16)) | 0) % 2 === 0;

  function overlay(title, lines, sel, w) {
    w = w || 300;
    const h = 44 + lines.length * 16;
    const x = Math.round((W - w) / 2), y = Math.round((H - h) / 2) - 10;
    G.panel(ctx, x, y, w, h, true);
    text(title, W / 2, y + 10, '#ffd23f', 2, 'center');
    lines.forEach((l, i) => {
      const on = sel === i;
      text((on ? '> ' : '') + l + (on ? ' <' : ''), W / 2, y + 36 + i * 16, on ? '#ffffff' : '#a8a4c0', 1, 'center');
    });
  }

  // ---------------- effects ----------------
  const fx = { parts: [], texts: [], shake: 0, mag: 0 };
  function shake(mag, t) { fx.mag = Math.max(fx.mag, mag); fx.shake = Math.max(fx.shake, t); }
  function particle(x, y, vx, vy, color, life, size, g) {
    if (fx.parts.length > 700) return;
    fx.parts.push({ x, y, vx, vy, color, life, max: life, size: size || 2, g: g === undefined ? 0.14 : g });
  }
  function floatText(t, x, y, color, s, life) {
    fx.texts.push({ t, x, y, color, s: s || 1, life: life || 70, max: life || 70 });
  }
  function updateFx() {
    for (let i = fx.parts.length - 1; i >= 0; i--) {
      const p = fx.parts[i];
      p.x += p.vx; p.y += p.vy; p.vy += p.g;
      if (--p.life <= 0) fx.parts.splice(i, 1);
    }
    for (let i = fx.texts.length - 1; i >= 0; i--) {
      const t = fx.texts[i];
      t.y -= 0.35;
      if (--t.life <= 0) fx.texts.splice(i, 1);
    }
    if (fx.shake > 0) fx.shake--; else fx.mag = 0;
  }
  function drawFx() {
    for (const p of fx.parts) {
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.5);
      ctx.fillStyle = p.color;
      ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (const t of fx.texts) {
      if (t.life < 20 && (t.life & 2)) continue;
      text(t.t, Math.round(t.x), Math.round(t.y), t.color, t.s, 'center');
    }
  }
  function clearFx() { fx.parts.length = 0; fx.texts.length = 0; fx.shake = 0; fx.mag = 0; }

  // ---------------- screens ----------------
  let screen = null, screenT = 0;
  function go(s, arg) {
    screen = s; screenT = 0;
    if (s.enter) s.enter(arg);
  }

  const app = {
    mode: '1p', players: [], pads: [], owners: new Map(), layout: [], wins: [0, 0], slots: null,
    phase: 'count', countdown: 0, goT: 0, paused: false, pauseSel: 0, phaseT: 0, winner: -1, seed: 1,
    touchUI: false, exitArmed: 0, titleTruck: 0,
  };

  // ---- title ----
  const SOUND_NAMES = { all: 'MUSIC + FX', fx: 'FX ONLY', off: 'OFF' };
  const Title = {
    sel: 0,
    rects: [],
    items() {
      return [
        { label: '1 PLAYER', act: () => go(Pick) },
        { label: '2 PLAYERS', act: () => go(Join) },
        { label: 'UP BUTTON', value: () => (settings.up === 'turn' ? 'TURN' : 'SLAM'), change: () => { settings.up = settings.up === 'turn' ? 'slam' : 'turn'; } },
        { label: 'DROP SHADOW', value: () => (settings.shadow ? 'ON' : 'OFF'), change: () => { settings.shadow = !settings.shadow; } },
        {
          label: 'SOUND', value: () => SOUND_NAMES[settings.sound],
          change: (d) => { const o = ['all', 'fx', 'off']; settings.sound = o[(o.indexOf(settings.sound) + d + 3) % 3]; A.setMode(settings.sound); },
        },
        { label: 'HIGH SCORES', act: () => go(Scores) },
        { label: 'HOW TO PLAY', act: () => go(Help) },
      ];
    },
    enter() { A.playSong('title'); app.exitArmed = 0; clearFx(); },
    activate(i, dir) {
      const m = this.items()[i];
      if (m.act) { A.sfx('select'); m.act(); }
      else if (m.change) { m.change(dir || 1); saveSettings(); A.sfx('menu'); }
    },
    input(src, a, down) {
      if (!down) return;
      const n = this.items().length;
      if (a === 'up') { this.sel = (this.sel + n - 1) % n; A.sfx('menu'); }
      else if (a === 'down') { this.sel = (this.sel + 1) % n; A.sfx('menu'); }
      else if (a === 'left' || a === 'right') {
        const m = this.items()[this.sel];
        if (m.change) { m.change(a === 'left' ? -1 : 1); saveSettings(); A.sfx('menu'); }
      } else if (a === 'ok' || a === 'start') this.activate(this.sel, 1);
      else if (a === 'back' || a === 'b') {
        if (!I.native) return;
        if (app.exitArmed > 0) window.JDAndroid.exitApp();
        else { app.exitArmed = 150; A.sfx('back'); }
      }
    },
    tap(x, y) {
      for (const r of this.rects) {
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) {
          this.sel = r.i;
          const m = this.items()[r.i];
          this.activate(r.i, m.change && x < r.x + r.w / 2 ? -1 : 1);
          return;
        }
      }
    },
    update() {
      if (app.exitArmed > 0) app.exitArmed--;
      app.titleTruck++;
      const t = app.titleTruck % 520;
      if (t < 380 && t % 5 === 0) particle(-50 + t * 2 - 30, 318, -0.3, -0.4, '#5a5470', 40, 3, -0.01);
      if (t === 20) A.sfx('honk');
    },
    render() {
      ctx.drawImage(G.S.bg, 0, 0);
      const drop = (offset) => (i) => {
        const t = screenT - offset - i * 5;
        if (t < 0) return -400;
        if (t < 18) { const p = t / 18; return -120 * (1 - p) * (1 - p); }
        const b = t - 18;
        return b < 10 ? -Math.sin((b / 10) * Math.PI) * 5 : 0;
      };
      G.blockWord(ctx, 'JUNKYARD', W / 2, 20, 4, CRATES, drop(0));
      G.blockWord(ctx, 'DROP', W / 2, 58, 7, [7, 2, 3, 6], drop(40));
      if (screenT > 70) text('A MONSTER TRUCK CRATE-CRUSHING GAME', W / 2, 120, '#ffd23f', 1, 'center');

      G.panel(ctx, 160, 136, 320, 136);
      const items = this.items();
      this.rects = [];
      items.forEach((m, i) => {
        const y = 144 + i * 17;
        const on = i === this.sel;
        this.rects.push({ x: 160, y: y - 3, w: 320, h: 17, i });
        if (on) {
          ctx.fillStyle = 'rgba(255,210,63,0.12)'; ctx.fillRect(162, y - 3, 316, 17);
          if (blink(screenT, 12)) text('>', 168, y, '#ffd23f', 2);
        }
        text(m.label, 184, y, on ? '#ffd23f' : '#c8c4dc', 2);
        if (m.value) text(on ? '< ' + m.value() + ' >' : m.value(), 466, y, on ? '#ffffff' : '#8f8aa8', 2, 'right');
      });
      const hint = I.native ? '^ _ CHOOSE   [ ] CHANGE   OK SELECT   BACK EXIT' : '^ _ CHOOSE   [ ] CHANGE   ENTER SELECT';
      text(hint, W / 2, 284, '#8f8aa8', 1, 'center');
      if (app.exitArmed > 0) {
        G.panel(ctx, 200, 150, 240, 40, true);
        text('PRESS BACK AGAIN TO EXIT', W / 2, 166, '#ffffff', 1, 'center');
      }
      const t = app.titleTruck % 520;
      if (t < 380) G.drawTruck(ctx, -50 + t * 2, 352, 1, app.titleTruck);
      drawFx();
      text(VERSION, 632, 350, '#5a5470', 1, 'right');
    },
  };

  // ---- 1-player driver select ----
  const CARD_W = 112, CARD_GAP = 8, CARD_X = Math.round((W - 5 * CARD_W - 4 * CARD_GAP) / 2), CARD_Y = 100, CARD_H = 124;

  function drawDriverName(d, cx, y, t) {
    const drop = (i) => {
      const k = t - i * 4;
      if (k < 0) return -300;
      if (k < 14) { const p = k / 14; return -70 * (1 - p) * (1 - p); }
      const b = k - 14;
      return b < 8 ? -Math.sin((b / 8) * Math.PI) * 4 : 0;
    };
    G.blockWord(ctx, d.name, cx, y, 7, [d.crate], drop);
  }

  const Pick = {
    sel: 0, changedT: 0,
    enter() { this.sel = driverIndex(settings.driver); this.changedT = 0; A.playSong('title'); },
    get d() { return DRIVERS[this.sel]; },
    choose(i) { if (i !== this.sel) { this.sel = i; this.changedT = screenT; A.sfx('menu'); } },
    level(dlt) { const st = dstat(this.d.id); st.level = (st.level + dlt + 16) % 16; saveStats(); A.sfx('menu'); },
    start() {
      const d = this.d;
      settings.driver = d.id; saveSettings();
      A.sfx('select');
      startGame('1p', [{ src: null, driver: d.id, level: dstat(d.id).level, ready: true }]);
    },
    input(src, a, down) {
      if (!down) return;
      const n = DRIVERS.length;
      if (a === 'left') this.choose((this.sel + n - 1) % n);
      else if (a === 'right') this.choose((this.sel + 1) % n);
      else if (a === 'up') this.level(1);
      else if (a === 'down') this.level(-1);
      else if (a === 'ok' || a === 'start') this.start();
      else if (a === 'back' || a === 'b') { A.sfx('back'); go(Title); }
    },
    tap(x, y) {
      if (y >= CARD_Y && y < CARD_Y + CARD_H) {
        const i = Math.floor((x - CARD_X) / (CARD_W + CARD_GAP));
        if (i >= 0 && i < DRIVERS.length) { if (i === this.sel) this.start(); else this.choose(i); }
        return;
      }
      if (y >= 234 && y < 280 && x >= 220 && x < 420) { this.level(x < W / 2 ? -1 : 1); return; }
      if (y >= 290 && x >= 250 && x < 390) this.start();
    },
    render() {
      ctx.drawImage(G.S.bg, 0, 0);
      text('WHO IS DRIVING?', W / 2, 12, '#ffd23f', 2, 'center');
      const d = this.d;
      drawDriverName(d, W / 2, 36, screenT - this.changedT);
      DRIVERS.forEach((dr, i) => {
        const x = CARD_X + i * (CARD_W + CARD_GAP), y = CARD_Y, on = i === this.sel;
        const st = dstat(dr.id);
        G.panel(ctx, x, y, CARD_W, CARD_H);
        if (on) {
          ctx.fillStyle = 'rgba(255,210,63,0.10)'; ctx.fillRect(x + 1, y + 1, CARD_W - 2, CARD_H - 2);
          ctx.fillStyle = blink(screenT, 12) ? dr.col : '#ffffff';
          ctx.fillRect(x, y, CARD_W, 2); ctx.fillRect(x, y + CARD_H - 2, CARD_W, 2);
          ctx.fillRect(x, y, 2, CARD_H); ctx.fillRect(x + CARD_W - 2, y, 2, CARD_H);
        }
        text(dr.name, x + CARD_W / 2, y + 10, on ? dr.col : '#c8c4dc', 2, 'center');
        for (let k = 0; k < 3; k++) ctx.drawImage(G.S.blocks[dr.crate], x + CARD_W / 2 - 21 + k * CELL, y + 30);
        G.drawTruck(ctx, x + CARD_W / 2 + 20, y + 78, 1, on ? screenT : 0);
        text('BEST', x + 8, y + 86, '#8f8aa8', 1);
        text(String(st.best), x + CARD_W - 8, y + 86, '#ffffff', 1, 'right');
        text('TROPHIES', x + 8, y + 98, '#8f8aa8', 1);
        text(String(st.trophies), x + CARD_W - 8, y + 98, '#ffd23f', 1, 'right');
        text('LEVEL', x + 8, y + 110, '#8f8aa8', 1);
        text(String(st.level), x + CARD_W - 8, y + 110, '#7cbd3a', 1, 'right');
      });
      G.panel(ctx, 220, 234, 200, 46);
      text(d.name + "'S START LEVEL", W / 2, 240, '#8f8aa8', 1, 'center');
      text('_  ' + dstat(d.id).level + '  ^', W / 2, 254, '#ffd23f', 2, 'center');
      G.panel(ctx, 270, 288, 100, 24, true);
      text('GO!', W / 2, 293, blink(screenT, 16) ? '#7cbd3a' : '#ffffff', 2, 'center');
      const hint = app.touchUI ? 'TAP A DRIVER, THEN TAP AGAIN OR GO!'
        : '[ ] DRIVER   ^ _ LEVEL   OK GO!   ' + (I.native ? 'BACK' : 'ESC') + ' MENU';
      text(hint, W / 2, 326, '#8f8aa8', 1, 'center');
    },
  };

  // ---- 2-player join ----
  const Join = {
    slots: [null, null],
    enter() { this.slots = [null, null]; A.playSong('title'); },
    taken(idx) { const o = this.slots[1 - idx]; return o ? o.driver : null; },
    /** The next driver from `from` in direction `dir` that the other player has not taken. */
    nextFree(idx, from, dir) {
      const n = DRIVERS.length, t = this.taken(idx);
      let i = driverIndex(from);
      for (let k = 0; k < n; k++) {
        if (DRIVERS[i].id !== t) return DRIVERS[i].id;
        i = (i + dir + n) % n;
      }
      return DRIVERS[0].id;
    },
    setDriver(s, id) { s.driver = id; s.level = dstat(id).level; },
    input(src, a, down) {
      if (!down) return;
      const idx = this.slots.findIndex((s) => s && s.src === src);
      if (a === 'back' || ((a === 'b') && idx < 0)) { A.sfx('back'); go(Title); return; }
      if (src === 'touch' || src === 'sys') return;
      if (idx < 0) {
        if (a === 'ok' || a === 'start') {
          const free = this.slots.indexOf(null);
          if (free >= 0) {
            const s = { src, driver: null, level: 0, ready: false };
            this.slots[free] = s;
            this.setDriver(s, this.nextFree(free, settings.duo[free] || DRIVERS[free].id, 1));
            A.sfx('select');
          }
        }
        return;
      }
      const s = this.slots[idx];
      if (a === 'b') {
        if (s.ready) s.ready = false; else this.slots[idx] = null;
        A.sfx('back');
        return;
      }
      if (s.ready) return;
      const n = DRIVERS.length;
      if (a === 'left' || a === 'right') {
        const dir = a === 'left' ? -1 : 1;
        const id = this.nextFree(idx, DRIVERS[(driverIndex(s.driver) + dir + n) % n].id, dir);
        if (id !== s.driver) { this.setDriver(s, id); A.sfx('menu'); }
      } else if (a === 'down') { s.level = (s.level + 15) % 16; A.sfx('menu'); }
      else if (a === 'up') { s.level = (s.level + 1) % 16; A.sfx('menu'); }
      else if (a === 'ok' || a === 'start') {
        s.ready = true; A.sfx('select');
        dstat(s.driver).level = s.level; saveStats();
        settings.duo[idx] = s.driver; saveSettings();
        if (this.slots.every((x) => x && x.ready)) startGame('2p', this.slots);
      }
    },
    render() {
      ctx.drawImage(G.S.bg, 0, 0);
      text('2 PLAYERS', W / 2, 18, '#ffd23f', 3, 'center');
      text('FIRST TO WIN 2 ROUNDS TAKES THE TROPHY', W / 2, 46, '#c8c4dc', 1, 'center');
      for (let i = 0; i < 2; i++) {
        const x = i === 0 ? 70 : 340, y = 62;
        G.panel(ctx, x, y, 230, 186);
        text('PLAYER ' + (i + 1), x + 115, y + 8, i === 0 ? '#ff7a5c' : '#7cc8ff', 1, 'center');
        const s = this.slots[i];
        if (!s) {
          if (blink(screenT, 20)) text('PRESS OK TO JOIN', x + 115, y + 60, '#ffffff', 1, 'center');
          text(i === 0 ? 'REMOTE, GAMEPAD OR' : 'USE A DIFFERENT', x + 115, y + 90, '#8f8aa8', 1, 'center');
          text(i === 0 ? 'KEYBOARD (ENTER OR F)' : 'CONTROLLER FROM PLAYER 1', x + 115, y + 102, '#8f8aa8', 1, 'center');
        } else {
          const d = driver(s.driver), st = dstat(s.driver);
          text(d.name, x + 115, y + 24, d.col, 3, 'center');
          if (!s.ready) { text('[', x + 14, y + 28, '#ffffff', 2); text(']', x + 204, y + 28, '#ffffff', 2); }
          text('TROPHIES ' + st.trophies + '   BEST ' + st.best, x + 115, y + 52, '#8f8aa8', 1, 'center');
          text('START LEVEL', x + 115, y + 70, '#8f8aa8', 1, 'center');
          text(s.ready ? String(s.level) : '_  ' + s.level + '  ^', x + 115, y + 82, '#ffd23f', 3, 'center');
          if (s.ready) text('READY!', x + 115, y + 116, '#7cbd3a', 2, 'center');
          else {
            text('[ ] DRIVER   ^ _ LEVEL', x + 115, y + 112, '#c8c4dc', 1, 'center');
            if (blink(screenT, 20)) text('PRESS OK WHEN READY', x + 115, y + 126, '#ffffff', 1, 'center');
          }
          text(I.label(s.src), x + 115, y + 142, '#5a5470', 1, 'center');
        }
        G.drawTruck(ctx, x + 135, y + 182, 1, screenT + i * 3, false);
      }
      const [a, b] = this.slots;
      if (a && b) {
        const da = driver(a.driver), db = driver(b.driver);
        text('HEAD TO HEAD', W / 2, 256, '#8f8aa8', 1, 'center');
        text(da.name, W / 2 - 40, 268, da.col, 2, 'right');
        text(h2hWins(a.driver, b.driver) + ' - ' + h2hWins(b.driver, a.driver), W / 2, 268, '#ffffff', 2, 'center');
        text(db.name, W / 2 + 40, 268, db.col, 2);
      } else {
        text('LUCAS VS VANESSA VS DANIEL VS GUESTS', W / 2, 262, '#ffd23f', 1, 'center');
      }
      text('GOOGLE TV: PAIR A BLUETOOTH GAMEPAD FOR THE SECOND PLAYER', W / 2, 292, '#c8c4dc', 1, 'center');
      text('PARENTS CAN PICK A HIGHER LEVEL THAN THE KIDS!', W / 2, 304, '#8f8aa8', 1, 'center');
      text('BACK: MENU', W / 2, 322, '#8f8aa8', 1, 'center');
    },
  };

  // ---- playing ----
  const TOUCH_BTNS = [
    { a: 'left', x: 8, y: 292, w: 56, h: 56, label: '[' },
    { a: 'down', x: 69, y: 292, w: 56, h: 56, label: '_' },
    { a: 'right', x: 130, y: 292, w: 56, h: 56, label: ']' },
    { a: 'ok', x: 516, y: 292, w: 56, h: 56, label: 'TURN' },
    { a: 'x', x: 577, y: 292, w: 56, h: 56, label: 'SLAM' },
    { a: 'start', x: 600, y: 4, w: 34, h: 22, label: 'II' },
  ];

  function startGame(mode, slots) {
    app.mode = mode;
    app.slots = slots || null;
    app.owners = new Map();
    if (mode === '2p') slots.forEach((s, i) => app.owners.set(s.src, i));
    app.wins = [0, 0];
    app.layout = mode === '1p'
      ? [{ bx: 236, by: 40 }]
      : [{ bx: 40, by: 40 }, { bx: 432, by: 40 }];
    newRound();
    go(Play);
  }

  function newRound() {
    app.seed = (Math.random() * 4294967296) >>> 0;
    const n = app.mode === '1p' ? 1 : 2;
    app.players = [];
    app.pads = [];
    for (let i = 0; i < n; i++) {
      const level = app.slots[i].level;
      app.players.push(new C.Player({ index: i, level, seed: app.seed, versus: n === 2, upMode: settings.up, onEvent: makeHandler(i) }));
      app.pads.push(C.newPad());
    }
    app.phase = 'count';
    app.countdown = 200;
    app.goT = 0;
    app.paused = false;
    app.phaseT = 0;
    app.winner = -1;
    app.prevBest = dstat(app.slots[0].driver).best;
    clearFx();
  }

  const nameOf = (i) => driver(app.slots[i].driver).name;
  const colOf = (i) => driver(app.slots[i].driver).col;

  /** Saves the end of a 1-player game to the driver's own record. */
  function recordGame(p) {
    const st = dstat(app.slots[0].driver);
    st.games++;
    st.best = Math.max(st.best, p.score);
    saveStats();
  }
  /** Saves a won 2-player match: a trophy for the winner and the head-to-head tally. */
  function recordMatch(w) {
    const win = app.slots[w].driver, lose = app.slots[1 - w].driver;
    dstat(win).trophies++;
    dstat(win).games++; dstat(lose).games++;
    saveStats();
    const k = h2hKey(win, lose);
    h2h[k] = h2h[k] || {};
    h2h[k][win] = (h2h[k][win] || 0) + 1;
    save('jd.h2h', h2h);
  }

  function makeHandler(i) {
    return (type, p, arg) => {
      const L = app.layout[i];
      if (!L) return;
      const cx = L.bx + BW / 2;
      switch (type) {
        case 'move': A.sfx('move'); break;
        case 'rotate': A.sfx('rotate'); break;
        case 'lock': A.sfx('lock'); break;
        case 'slam': {
          A.sfx('slam'); shake(2, 8);
          if (p.piece) {
            for (const [x, y] of p.cells()) {
              if (y < C.HIDDEN) continue;
              const px = L.bx + x * CELL, py = L.by + (y - C.HIDDEN + 1) * CELL;
              particle(px + 2, py, -0.8 - Math.random(), -Math.random() * 1.5, '#a89c80', 22, 2);
              particle(px + 12, py, 0.8 + Math.random(), -Math.random() * 1.5, '#a89c80', 22, 2);
            }
          }
          break;
        }
        case 'clear': {
          A.sfx(arg === 4 ? 'crush4' : 'clear');
          const words = ['', 'CRUNCH!', 'DOUBLE CRUNCH!', 'TRIPLE CRUNCH!', 'MONSTER CRUSH!'];
          const ry = L.by + (p.clearing.rows[0] - C.HIDDEN) * CELL - 16;
          floatText(words[arg], cx, Math.max(L.by + 8, ry), arg === 4 ? '#ffd23f' : '#ffffff', arg === 4 ? 2 : 1, 90);
          floatText('+' + C.LINE_SCORE[arg] * (p.level + 1), cx, Math.max(L.by + 24, ry + 16), '#7cf0ff', 1, 70);
          if (arg === 4) shake(5, 40); else shake(1 + arg, 12);
          break;
        }
        case 'combo': floatText('COMBO X' + (arg + 1), cx, L.by + BH / 2 + 30, '#ff9ae0', 1, 70); break;
        case 'levelup': A.jingle('levelup'); floatText('LEVEL ' + p.level + '!', cx, L.by + 70, '#7cbd3a', 2, 100); break;
        case 'allclear': floatText('CLEAN YARD!', cx, L.by + 110, '#ffd23f', 2, 120); floatText('BIG BONUS', cx, L.by + 130, '#ffffff', 1, 120); break;
        case 'send': {
          const other = app.players[1 - i];
          if (!other) break;
          other.addJunk(arg);
          A.sfx('send');
          const L2 = app.layout[1 - i];
          const sx = cx, sy = L.by + 40, tx = L2.bx + BW / 2, ty = L2.by + BH - 20;
          for (let k = 0; k < 8 + arg * 3; k++) {
            const life = 34 + Math.floor(Math.random() * 6);
            particle(sx + (Math.random() - 0.5) * 30, sy, (tx - sx) / life, (ty - sy) / life - 2.2, k % 2 ? '#74747f' : '#a0a0ae', life, 4, 4.4 / life);
          }
          floatText('JUNK X' + arg + '!', cx, L.by + 40, '#ff7a5c', 2, 70);
          break;
        }
        case 'junkwarn': A.sfx('warn'); break;
        case 'junk': A.sfx('junk'); shake(2, 10); break;
        case 'dead': A.sfx('dead'); shake(4, 20); break;
        default: break;
      }
    };
  }

  const GAME_ACTIONS = { left: 'left', right: 'right', down: 'down', up: 'up', ok: 'turn', b: 'turnBack', x: 'slam', y: 'slam' };

  function pause() {
    if (app.paused) return;
    app.paused = true; app.pauseSel = 0;
    for (const pad of app.pads) { pad.held = {}; pad.pressed = {}; }
    A.sfx('pause');
    A.playSong(null);
  }
  function resume() {
    app.paused = false;
    A.playSong('game');
  }

  function qualifies(score) {
    return score > 0 && (scores.length < 10 || score > scores[scores.length - 1].score);
  }

  const Play = {
    enter() { A.playSong('game'); },
    input(src, a, down) {
      if (app.paused) {
        if (!down) return;
        if (a === 'up') { app.pauseSel = (app.pauseSel + 2) % 3; A.sfx('menu'); }
        else if (a === 'down') { app.pauseSel = (app.pauseSel + 1) % 3; A.sfx('menu'); }
        else if (a === 'back' || a === 'b' || a === 'start') { resume(); A.sfx('select'); }
        else if (a === 'ok') {
          A.sfx('select');
          if (app.pauseSel === 0) resume();
          else if (app.pauseSel === 1) { app.wins = [0, 0]; newRound(); A.playSong('game'); }
          else go(Title);
        }
        return;
      }
      if (app.phase === 'over') {
        if (!down || screenT < 20 || app.phaseT < 60) return;
        if (a === 'ok' || a === 'start') {
          const p = app.players[0], d = driver(app.slots[0].driver);
          const entry = { score: p.score, lines: p.lines, level: p.level };
          if (!qualifies(p.score)) { newRound(); A.playSong('game'); }
          else if (d.guest) go(Initials, Object.assign(entry, { who: d.id }));
          else { const e = addScore(d.name, d.id, entry); A.jingle('win'); go(Scores, e); }
        } else if (a === 'back' || a === 'b') go(Title);
        return;
      }
      if (app.phase === 'match') {
        if (!down || app.phaseT < 60) return;
        if (a === 'ok' || a === 'start') { app.wins = [0, 0]; newRound(); A.playSong('game'); }
        else if (a === 'back' || a === 'b') go(Title);
        return;
      }
      if (down && (a === 'start' || a === 'back')) { pause(); return; }
      const idx = app.mode === '1p' ? 0 : app.owners.get(src);
      if (idx === undefined) return;
      const pad = app.pads[idx];
      const act = GAME_ACTIONS[a];
      if (!pad || !act) return;
      if (down) { if (!pad.held[act]) pad.pressed[act] = true; pad.held[act] = true; }
      else pad.held[act] = false;
    },
    update() {
      if (app.paused) return;
      app.phaseT++;
      if (app.goT > 0) app.goT--;
      if (app.phase === 'count') {
        const c = app.countdown--;
        if (c === 180 || c === 120 || c === 60) A.sfx('count', 0);
        if (app.countdown <= 0) {
          app.phase = 'run'; app.goT = 40; A.sfx('count', 1);
          for (const pad of app.pads) pad.pressed = {};
        }
        return;
      }
      const ps = app.players;
      if (app.phase === 'run') {
        ps.forEach((p, i) => { p.tick(app.pads[i]); app.pads[i].pressed = {}; });
      } else {
        ps.forEach((p) => { if (p.dead) p.tick(C.newPad()); });
      }
      ps.forEach((p, i) => crushEffects(p, i));
      // music speeds up with the level and when the stack is high
      let lv = 0, danger = false;
      for (const p of ps) { lv = Math.max(lv, p.level); danger = danger || (p.danger && !p.dead); }
      A.setTempo(1 + Math.min(lv, 15) * 0.025 + (danger ? 0.1 : 0));

      if (app.phase === 'run') {
        if (app.mode === '1p') {
          if (ps[0].dead) { app.phase = 'over'; app.phaseT = 0; recordGame(ps[0]); }
        } else {
          const dead = ps.map((p) => p.dead);
          if (dead[0] || dead[1]) {
            app.phase = 'round'; app.phaseT = 0;
            app.winner = dead[0] && dead[1] ? -1 : dead[0] ? 1 : 0;
            if (app.winner >= 0) app.wins[app.winner]++;
          }
        }
      }
      if (app.phase === 'over' && app.phaseT === 50) { A.playSong(null); A.jingle('gameover'); }
      if (app.phase === 'round') {
        if (app.phaseT === 40) { A.playSong(null); A.jingle('win'); }
        if (app.phaseT === 200) {
          if (app.wins[0] >= 2 || app.wins[1] >= 2) {
            app.phase = 'match'; app.phaseT = 0; A.jingle('win');
            recordMatch(app.wins[0] >= 2 ? 0 : 1);
          }
          else { newRound(); A.playSong('game'); }
        }
      }
      if (app.phase === 'match' && app.phaseT % 6 === 0) {
        const w = app.wins[0] >= 2 ? 0 : 1, L = app.layout[w];
        particle(L.bx + Math.random() * BW, L.by, (Math.random() - 0.5) * 2, Math.random() * 1.5, G.COLORS[1 + ((Math.random() * 7) | 0)], 120, 3, 0.03);
      }
    },
    render() {
      ctx.drawImage(G.S.bg, 0, 0);
      const ps = app.players;
      ps.forEach((p, i) => {
        const L = app.layout[i];
        G.drawBoard(ctx, p, L.bx, L.by, { shadow: settings.shadow });
        if (app.mode === '1p') drawPanels1P(p, L); else drawPanel2P(p, i, L);
      });
      drawFx();
      if (app.phase === 'count') {
        const n = Math.ceil(app.countdown / 60);
        if (n <= 3 && n >= 1) {
          for (const L of app.layout) {
            G.panel(ctx, L.bx + BW / 2 - 30, L.by + 100, 60, 64, true);
            text(String(n), L.bx + BW / 2, L.by + 108, '#ffd23f', 7, 'center');
          }
        } else {
          for (const L of app.layout) text('GET READY', L.bx + BW / 2, L.by + 120, '#ffffff', 2, 'center');
        }
      }
      if (app.goT > 0 && (app.goT & 4)) for (const L of app.layout) text('DROP!', L.bx + BW / 2, L.by + 120, '#7cbd3a', 4, 'center');
      if (app.phase === 'over' && app.phaseT > 40) {
        const p = ps[0];
        const hi = qualifies(p.score), d = driver(app.slots[0].driver);
        const pb = p.score > app.prevBest;
        overlay('GAME OVER', [
          'SCORE ' + p.score + '   LINES ' + p.lines,
          hi ? 'NEW HIGH SCORE!' : pb ? 'NEW BEST FOR ' + d.name + '!' : 'LEVEL ' + p.level,
          '',
          hi ? (d.guest ? 'OK: ENTER YOUR NAME' : 'OK: SAVE AS ' + d.name) : 'OK: PLAY AGAIN',
          'BACK: MENU',
        ], (hi || pb) && blink(screenT, 16) ? 1 : -1);
      }
      if (app.phase === 'round' && app.phaseT > 30) {
        const msg = app.winner < 0 ? 'DRAW!' : nameOf(app.winner) + ' WINS THE ROUND!';
        G.panel(ctx, 120, 150, 400, 50, true);
        text(msg, W / 2, 160, '#ffd23f', 2, 'center');
        text(nameOf(0) + '  ' + app.wins[0] + ' - ' + app.wins[1] + '  ' + nameOf(1), W / 2, 182, '#ffffff', 1, 'center');
      }
      if (app.phase === 'match') {
        const w = app.wins[0] >= 2 ? 0 : 1;
        const a = app.slots[0].driver, b = app.slots[1].driver;
        overlay(nameOf(w) + ' WINS!', [
          'THE JUNKYARD TROPHY IS YOURS',
          'ROUNDS ' + app.wins[0] + ' - ' + app.wins[1],
          'HEAD TO HEAD ' + nameOf(0) + ' ' + h2hWins(a, b) + ' - ' + h2hWins(b, a) + ' ' + nameOf(1),
          'OK: REMATCH',
          'BACK: MENU',
        ], -1, 360);
        const L = app.layout[w];
        G.drawTruck(ctx, L.bx + ((app.phaseT * 2) % (BW + 80)), L.by + 70, 1, app.phaseT);
      }
      if (app.paused) overlay('PAUSED', ['RESUME', 'RESTART', 'QUIT TO MENU'], app.pauseSel, 220);
      if (app.touchUI && app.mode === '1p' && !app.paused && (app.phase === 'run' || app.phase === 'count')) {
        for (const b of TOUCH_BTNS) {
          ctx.globalAlpha = 0.55;
          G.panel(ctx, b.x, b.y, b.w, b.h);
          ctx.globalAlpha = 1;
          text(b.label, b.x + b.w / 2, b.y + b.h / 2 - (b.label.length > 2 ? 3 : 7), '#ffffff', b.label.length > 2 ? 1 : 2, 'center');
        }
      }
    },
  };

  function crushEffects(p, i) {
    const c = p.clearing;
    if (!c) return;
    const L = app.layout[i];
    c.rows.forEach((r, ri) => {
      const front = G.truckFront(c, ri);
      const n = G.crushedCount(front);
      while (c.crushed[ri] < n) {
        const col = c.crushed[ri]++;
        const v = p.board[r][col];
        const x = L.bx + col * CELL + 7, y = L.by + (r - C.HIDDEN) * CELL + 7;
        const colr = G.COLORS[v] || '#888';
        for (let k = 0; k < 4; k++) particle(x, y, Math.random() * 2.6 - 0.3, -Math.random() * 2.6 - 0.6, colr, 28 + Math.random() * 20, 2);
        if (col % 2 === 0) particle(x, y + 4, Math.random() * 2, -Math.random() * 2, '#ffd23f', 12, 1);
      }
      if (p.frame % 4 === 0 && (c.rows.length < 4 || ri === 0) && front > 0 && front < BW + 60) {
        const s = c.rows.length === 4 ? 2 : 1;
        const ground = L.by + (c.rows[c.rows.length === 4 ? 3 : ri] - C.HIDDEN + 1) * CELL;
        const ex = L.bx + front - (G.TRUCK_W - 10) * s;
        if (ex > L.bx && ex < L.bx + BW) particle(ex, ground - G.TRUCK_H * s, -0.4, -0.5, '#6a6480', 30, 2 * s, -0.01);
      }
    });
  }

  function drawPanels1P(p, L) {
    const lx = 108, rx = 412, y = L.by;
    const d = driver(app.slots[0].driver);
    text(d.name, lx + 56, y - 26, d.col, 2, 'center');
    G.panel(ctx, lx, y, 112, 152);
    text('SCORE', lx + 8, y + 8, '#8f8aa8', 1);
    text(String(p.score), lx + 104, y + 19, '#ffffff', 2, 'right');
    text('HIGH SCORE', lx + 8, y + 44, '#8f8aa8', 1);
    text(String(Math.max(scores[0] ? scores[0].score : 0, p.score)), lx + 104, y + 55, '#ffd23f', 2, 'right');
    text('LINES', lx + 8, y + 80, '#8f8aa8', 1);
    text(String(p.lines), lx + 104, y + 91, '#ffffff', 2, 'right');
    text('LEVEL', lx + 8, y + 116, '#8f8aa8', 1);
    text(String(p.level), lx + 104, y + 127, '#7cbd3a', 2, 'right');
    G.panel(ctx, lx, y + 166, 112, 40);
    text(d.name + "'S BEST", lx + 8, y + 174, '#8f8aa8', 1);
    text(String(Math.max(app.prevBest, p.score)), lx + 104, y + 185, d.col, 2, 'right');

    G.panel(ctx, rx, y, 112, 152);
    text('NEXT', rx + 56, y + 8, '#8f8aa8', 1, 'center');
    G.drawNext(ctx, p.next, rx + 28, y + 24);
    text('MONSTER', rx + 56, y + 84, '#8f8aa8', 1, 'center');
    text('CRUSHES', rx + 56, y + 94, '#8f8aa8', 1, 'center');
    text(String(p.crushes), rx + 56, y + 108, '#ffd23f', 3, 'center');

    if (!app.touchUI) {
      G.panel(ctx, rx, y + 166, 112, 72);
      const turn = settings.up === 'turn';
      text('[ ] MOVE', rx + 8, y + 174, '#8f8aa8', 1);
      text('_   FASTER', rx + 8, y + 186, '#8f8aa8', 1);
      text(turn ? '^ OK TURN' : 'OK  TURN', rx + 8, y + 198, '#8f8aa8', 1);
      text(turn ? '' : '^   SLAM', rx + 8, y + 210, '#8f8aa8', 1);
      text(I.native ? 'BACK PAUSE' : 'ESC PAUSE', rx + 8, turn ? y + 210 : y + 222, '#8f8aa8', 1);
    }
  }

  function drawPanel2P(p, i, L) {
    const px = i === 0 ? L.bx + BW + 12 : L.bx - 12 - 96;
    const y = L.by;
    G.panel(ctx, px, y, 96, 230);
    text(nameOf(i), px + 48, y + 7, colOf(i), 1, 'center');
    for (let k = 0; k < 2; k++) text('*', px + 40 + k * 12, y + 19, app.wins[i] > k ? '#ffd23f' : '#3a3650', 1);
    text('NEXT', px + 48, y + 32, '#8f8aa8', 1, 'center');
    G.drawNext(ctx, p.next, px + 20, y + 46);
    text('SCORE', px + 8, y + 104, '#8f8aa8', 1);
    text(String(p.score), px + 88, y + 115, '#ffffff', 2, 'right');
    text('LINES', px + 8, y + 136, '#8f8aa8', 1);
    text(String(p.lines), px + 88, y + 147, '#ffffff', 2, 'right');
    text('LEVEL', px + 8, y + 168, '#8f8aa8', 1);
    text(String(p.level), px + 88, y + 179, '#7cbd3a', 2, 'right');
    if (app.slots && app.slots[i]) {
      const lab = I.label(app.slots[i].src).slice(0, 15);
      text(lab, px + 48, y + 212, '#5a5470', 1, 'center');
    }
    if (p.pendingJunk > 0) {
      const mx = i === 0 ? L.bx + BW + 5 : L.bx - 10;
      const h = Math.min(BH, p.pendingJunk * CELL);
      ctx.fillStyle = (p.frame & 8) ? '#ff3040' : '#a01828';
      ctx.fillRect(mx, L.by + BH - h, 5, h);
    }
  }

  // ---- name entry ----
  const LETTERS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789.!- ';
  const Initials = {
    enter(o) {
      this.entry = o;
      const n = (settings.name || 'AAA').padEnd(3, 'A').slice(0, 3);
      this.letters = n.split('').map((ch) => Math.max(0, LETTERS.indexOf(ch)));
      this.pos = 0;
      A.playSong('title');
    },
    change(d) { this.letters[this.pos] = (this.letters[this.pos] + d + LETTERS.length) % LETTERS.length; A.sfx('letter'); },
    finish() {
      const name = this.letters.map((i) => LETTERS[i]).join('');
      settings.name = name; saveSettings();
      const e = addScore(name, this.entry.who, this.entry);
      A.jingle('win');
      go(Scores, e);
    },
    input(src, a, down) {
      if (!down) return;
      if (a === 'up') this.change(1);
      else if (a === 'down') this.change(-1);
      else if (a === 'right') { this.pos = Math.min(2, this.pos + 1); A.sfx('menu'); }
      else if (a === 'left' || a === 'b' || a === 'back') { this.pos = Math.max(0, this.pos - 1); A.sfx('menu'); }
      else if (a === 'ok' || a === 'start') {
        if (this.pos < 2) { this.pos++; A.sfx('select'); } else this.finish();
      }
    },
    tap(x, y) {
      for (let i = 0; i < 3; i++) {
        const bx = 250 + i * 50;
        if (x >= bx && x < bx + 40 && y >= 130 && y < 190) { this.pos = i; this.change(y < 160 ? 1 : -1); return; }
      }
      if (x >= 270 && x < 370 && y >= 210 && y < 240) this.finish();
    },
    render() {
      ctx.drawImage(G.S.bg, 0, 0);
      text('NEW HIGH SCORE!', W / 2, 40, '#ffd23f', 3, 'center');
      text(String(this.entry.score), W / 2, 76, '#ffffff', 3, 'center');
      text('ENTER YOUR NAME', W / 2, 110, '#c8c4dc', 1, 'center');
      for (let i = 0; i < 3; i++) {
        const bx = 250 + i * 50;
        G.panel(ctx, bx, 130, 40, 60);
        const on = i === this.pos;
        if (on) { text('^', bx + 20, 134, '#8f8aa8', 1, 'center'); text('_', bx + 20, 178, '#8f8aa8', 1, 'center'); }
        text(LETTERS[this.letters[i]], bx + 20, 146, on && blink(screenT, 10) ? '#ffd23f' : '#ffffff', 4, 'center');
      }
      G.panel(ctx, 270, 210, 100, 30);
      text('OK', W / 2, 218, this.pos === 2 ? '#ffd23f' : '#8f8aa8', 2, 'center');
      text('^ _ LETTER   [ ] MOVE   OK NEXT', W / 2, 260, '#8f8aa8', 1, 'center');
    },
  };

  // ---- high scores ----
  const Scores = {
    enter(e) { this.hl = e || null; if (!e) A.playSong('title'); },
    input(src, a, down) { if (down && screenT > 15) { A.sfx('back'); go(Title); } },
    tap() { if (screenT > 15) go(Title); },
    render() {
      ctx.drawImage(G.S.bg, 0, 0);
      text('TOP DRIVERS', W / 2, 20, '#ffd23f', 3, 'center');
      G.panel(ctx, 130, 56, 380, 240);
      text('NAME', 196, 64, '#8f8aa8', 1);
      text('SCORE', 380, 64, '#8f8aa8', 1, 'right');
      text('LINES', 440, 64, '#8f8aa8', 1, 'right');
      text('LEVEL', 496, 64, '#8f8aa8', 1, 'right');
      scores.forEach((s, i) => {
        const y = 80 + i * 21;
        const hl = this.hl && s === this.hl;
        const own = s.who && DRIVERS.some((d) => d.id === s.who && !d.guest) ? driver(s.who).col : null;
        const col = hl ? (blink(screenT, 10) ? '#ffd23f' : '#ffffff') : own || (i === 0 ? '#ffd23f' : '#c8c4dc');
        text((i + 1) + '.', 176, y, col, 2, 'right');
        text(s.name, 196, y, col, 2);
        text(String(s.score), 380, y, col, 2, 'right');
        text(String(s.lines), 440, y, col, 1, 'right');
        text(String(s.level), 496, y, col, 1, 'right');
      });
      text('PRESS ANY BUTTON', W / 2, 310, '#8f8aa8', 1, 'center');
    },
  };

  // ---- how to play ----
  const HELP = [
    ['#ffd23f', 'THE GOAL'],
    ['#c8c4dc', 'STACK THE FALLING CRATES SO THEY FILL WHOLE ROWS.'],
    ['#c8c4dc', 'EVERY FULL ROW GETS FLATTENED BY THE MONSTER TRUCK.'],
    ['#c8c4dc', 'CRUSH 4 ROWS AT ONCE FOR A MONSTER CRUSH AND HUGE POINTS.'],
    ['#c8c4dc', 'IF THE CRATES REACH THE TOP, THE GAME IS OVER.'],
    ['', ''],
    ['#ffd23f', 'DRIVERS AND 2 PLAYERS'],
    ['#c8c4dc', 'PICK LUCAS, VANESSA, DANIEL OR A GUEST. EACH KEEPS THEIR OWN LEVEL.'],
    ['#c8c4dc', 'CRUSH 2 OR MORE ROWS TO DUMP JUNK ON YOUR RIVAL. WIN 2 ROUNDS.'],
    ['', ''],
    ['#ffd23f', 'CONTROLS'],
    ['#c8c4dc', 'TV REMOTE   [ ] MOVE   _ FASTER   ^ OR OK TURN   BACK PAUSE'],
    ['#c8c4dc', 'GAMEPAD     [ ] MOVE   _ FASTER   A TURN   B TURN BACK   X SLAM'],
    ['#c8c4dc', 'KEYBOARD 1  ARROWS   ENTER TURN   SPACE SLAM   ESC PAUSE'],
    ['#c8c4dc', 'KEYBOARD 2  W A S D   F TURN   Q TURN BACK   G SLAM'],
    ['#c8c4dc', 'TOUCH       BUTTONS AT THE BOTTOM OF THE SCREEN'],
    ['#8f8aa8', 'TIP: SET UP BUTTON TO SLAM IN THE MENU TO DROP CRATES INSTANTLY.'],
  ];
  const Help = {
    input(src, a, down) { if (down && screenT > 15) { A.sfx('back'); go(Title); } },
    tap() { if (screenT > 15) go(Title); },
    render() {
      ctx.drawImage(G.S.bg, 0, 0);
      text('HOW TO PLAY', W / 2, 16, '#ffd23f', 3, 'center');
      G.panel(ctx, 64, 46, 512, 258);
      HELP.forEach(([col, s], i) => { if (s) text(s, 80, Math.round(54 + i * 14.6), col, 1); });
      text('PRESS ANY BUTTON', W / 2, 316, '#8f8aa8', 1, 'center');
      G.drawTruck(ctx, 560, 300, 1, screenT);
    },
  };

  // ---------------- input wiring ----------------
  I.onAction = (src, a, down) => {
    A.unlock();
    if (screen && screen.input) screen.input(src, a, down);
  };

  function toLogical(e) {
    const r = view.getBoundingClientRect();
    const dpr = view.width / r.width;
    return [((e.clientX - r.left) * dpr - offX) / scale, ((e.clientY - r.top) * dpr - offY) / scale];
  }
  const pointers = new Map();
  view.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    A.unlock();
    if (e.pointerType === 'touch') app.touchUI = true;
    const [x, y] = toLogical(e);
    if (screen === Play) {
      if (!app.touchUI || app.mode !== '1p' || app.paused || app.phase === 'over' || app.phase === 'match') {
        I.emit('touch', 'ok', true); I.emit('touch', 'ok', false);
        return;
      }
      for (const b of TOUCH_BTNS) {
        if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) {
          pointers.set(e.pointerId, b.a);
          I.emit('touch', b.a, true);
          return;
        }
      }
      return;
    }
    if (screen.tap) screen.tap(x, y);
    else { I.emit('touch', 'ok', true); I.emit('touch', 'ok', false); }
  });
  const release = (e) => {
    const a = pointers.get(e.pointerId);
    if (a) { pointers.delete(e.pointerId); I.emit('touch', a, false); }
  };
  view.addEventListener('pointerup', release);
  view.addEventListener('pointercancel', release);
  view.addEventListener('contextmenu', (e) => e.preventDefault());

  function pauseIfPlaying() {
    if (screen === Play && (app.phase === 'run' || app.phase === 'count')) pause();
  }
  document.addEventListener('visibilitychange', () => {
    if (document.hidden) { pauseIfPlaying(); A.suspend(); } else A.resume();
  });
  JD.appPaused = () => { pauseIfPlaying(); A.suspend(); };
  JD.appResumed = () => A.resume();

  // ---------------- main loop ----------------
  const STEP = 1000 / 60;
  let last = performance.now(), acc = 0;
  function frame(now) {
    acc += Math.min(250, now - last);
    last = now;
    I.poll();
    while (acc >= STEP) {
      acc -= STEP;
      screenT++;
      if (screen.update) screen.update();
      updateFx();
    }
    screen.render();
    vctx.fillStyle = '#000';
    vctx.fillRect(0, 0, view.width, view.height);
    vctx.imageSmoothingEnabled = false;
    let dx = 0, dy = 0;
    if (fx.shake > 0) {
      dx = Math.round((Math.random() * 2 - 1) * fx.mag) * scale;
      dy = Math.round((Math.random() * 2 - 1) * fx.mag) * scale;
    }
    vctx.drawImage(low, offX + dx, offY + dy, W * scale, H * scale);
    requestAnimationFrame(frame);
  }

  // test hook (used by the automated smoke test only)
  JD.debug = { app, go, screens: { Title, Pick, Join, Play, Initials, Scores, Help }, startGame, settings, get stats() { return stats; }, get screen() { return screen; } };

  go(Title);
  if (I.native) A.unlock(); // the Android app allows sound without a first key press
  requestAnimationFrame(frame);
})(window.JD = window.JD || {});
