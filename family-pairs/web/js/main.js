/* Family Pairs – screens, turns, cards and effects. */
(function (JD) {
  'use strict';

  const F = JD.Font, A = JD.Audio, I = JD.Input, ART = JD.Art, PH = JD.Photos;
  const W = 640, H = 360;
  const VERSION = 'V1.0';
  const SPOTIFY_URI = 'spotify:search:Dikka';
  const SPOTIFY_WEB = 'https://open.spotify.com/search/Dikka';

  ART.init();

  // ---------------- canvas: base layer, photos, top layer, photos on top ----------------
  const view = document.getElementById('screen');
  const vctx = view.getContext('2d', { alpha: false });
  const base = ART.makeCanvas(W, H), bctx = base.getContext('2d');
  const top = ART.makeCanvas(W, H), tctx = top.getContext('2d');
  bctx.imageSmoothingEnabled = false; tctx.imageSmoothingEnabled = false;
  const hi = [[], []]; // real photos, drawn sharp at screen resolution above layer 0 / layer 1
  let ctx = bctx, layer = 0;
  const useLayer = (n) => { layer = n; ctx = n ? tctx : bctx; };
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
  function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  const settings = Object.assign({ pairs: 6, sound: 'all', names: true, lineup: ['lucas', null, null, null] }, load('fp.settings', {}));
  const saveSettings = () => save('fp.settings', settings);
  A.setMode(settings.sound);
  let stats = load('fp.stats', {});
  if (!stats || typeof stats !== 'object') stats = {};
  const pstat = (id) => stats[id] || (stats[id] = { wins: 0, games: 0, best: {} });
  const saveStats = () => save('fp.stats', stats);

  // ---------------- people ----------------
  const PLAYERS = JD.People.filter((p) => p.play !== false).concat(JD.Guests);
  const who = (id) => JD.People.find((p) => p.id === id) || JD.Guests.find((p) => p.id === id) || JD.Guests[0];
  const hasPhoto = (id) => !!PH.imgs[id];

  // ---------------- drawing helpers ----------------
  const text = (s, x, y, col, sc, align) => F.draw(ctx, s, x, y, col, sc, align);
  const blink = (t, n) => ((t / (n || 16)) | 0) % 2 === 0;
  function panel(x, y, w, h, solid, border) {
    ctx.fillStyle = solid ? '#100a24' : 'rgba(12,8,30,0.84)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = border || '#4a3c80';
    ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
  }
  function frame(x, y, w, h, col, t) {
    ctx.fillStyle = col;
    t = t || 1;
    ctx.fillRect(x, y, w, t); ctx.fillRect(x, y + h - t, w, t); ctx.fillRect(x, y, t, h); ctx.fillRect(x + w - t, y, t, h);
  }
  /** Draws a picture: the real photo (sharp, on the photo layer) or the pixel art. */
  function picture(id, x, y, w, h) {
    const im = PH.imgs[id];
    if (im) { hi[layer].push({ im, x, y, w, h }); return; }
    const p = ART.pics[id] || { img: ART.faces[id] };
    const img = p.img || ART.faces[id];
    if (img) ctx.drawImage(img, Math.round(x), Math.round(y), Math.round(w), Math.round(h));
  }
  function face(id, x, y, s) {
    if (PH.imgs[id]) { hi[layer].push({ im: PH.imgs[id], x, y, w: s, h: s }); return; }
    ctx.drawImage(ART.faces[id] || ART.faces.guest1, x, y, s, s);
  }
  function overlay(title, lines, sel, w, tcol) {
    w = w || 300;
    const h = 44 + lines.length * 16;
    const x = Math.round((W - w) / 2), y = Math.round((H - h) / 2) - 10;
    panel(x, y, w, h, true, '#ffd23f');
    text(title, W / 2, y + 10, tcol || '#ffd23f', 2, 'center');
    lines.forEach((l, i) => {
      const on = sel === i;
      text((on ? '> ' : '') + l + (on ? ' <' : ''), W / 2, y + 36 + i * 16, on ? '#ffffff' : '#b8b0d8', 1, 'center');
    });
    return { x, y, w, h };
  }

  // ---------------- effects ----------------
  const fx = { parts: [], texts: [] };
  function particle(x, y, vx, vy, color, life, size, g) {
    if (fx.parts.length > 600) return;
    fx.parts.push({ x, y, vx, vy, color, life, max: life, size: size || 2, g: g === undefined ? 0.08 : g });
  }
  function floatText(t, x, y, color, s, life) { fx.texts.push({ t, x, y, color, s: s || 1, life: life || 80, max: life || 80 }); }
  function confetti(x, y, n) {
    const cols = ['#ffd23f', '#ff7aa8', '#7cc8ff', '#9be05a', '#ffffff', '#c8a0ff'];
    for (let i = 0; i < n; i++) particle(x, y, (Math.random() - 0.5) * 5, -Math.random() * 4 - 1, cols[i % cols.length], 50 + Math.random() * 40, 2, 0.1);
  }
  function updateFx() {
    for (let i = fx.parts.length - 1; i >= 0; i--) {
      const p = fx.parts[i];
      p.x += p.vx; p.y += p.vy; p.vy += p.g;
      if (--p.life <= 0) fx.parts.splice(i, 1);
    }
    for (let i = fx.texts.length - 1; i >= 0; i--) { const t = fx.texts[i]; t.y -= 0.3; if (--t.life <= 0) fx.texts.splice(i, 1); }
  }
  function drawFx() {
    for (const p of fx.parts) {
      ctx.globalAlpha = Math.min(1, (p.life / p.max) * 1.5);
      ctx.fillStyle = p.color; ctx.fillRect(Math.round(p.x), Math.round(p.y), p.size, p.size);
    }
    ctx.globalAlpha = 1;
    for (const t of fx.texts) {
      if (t.life < 16 && (t.life & 2)) continue;
      text(t.t, Math.round(t.x), Math.round(t.y), t.color, t.s, 'center');
    }
  }
  const clearFx = () => { fx.parts.length = 0; fx.texts.length = 0; };

  // ---------------- screens ----------------
  let screen = null, screenT = 0;
  function go(s, arg) { screen = s; screenT = 0; if (s.enter) s.enter(arg); }
  const app = { exitArmed: 0, touchUI: false };

  function openSpotify() {
    settings.sound = 'fx'; A.setMode('fx'); saveSettings();
    let ok = false;
    if (window.JDAndroid && window.JDAndroid.openSpotify) {
      try { ok = window.JDAndroid.openSpotify(SPOTIFY_URI); } catch (e) { ok = false; }
    } else {
      try { ok = !!window.open(SPOTIFY_WEB, '_blank', 'noopener'); } catch (e) { ok = false; }
    }
    app.spotifyMsg = ok ? 'GAME MUSIC OFF – ENJOY DIKKA!' : 'SPOTIFY IS NOT INSTALLED ON THIS TV';
    app.spotifyT = 240;
  }

  // ---- title ----
  const SOUND_NAMES = { all: 'MUSIC + FX', fx: 'FX ONLY', off: 'OFF' };
  const PAIR_NAMES = { 6: 'EASY: 6 PAIRS', 10: 'MEDIUM: 10 PAIRS', 15: 'HARD: 15 PAIRS' };
  const PARADE = JD.People.map((p) => p.id);
  const Title = {
    sel: 0, rects: [],
    items() {
      const photoVal = PH.state === 'on' ? 'ON' : PH.state === 'locked' ? 'LOCKED' : 'NOT ADDED YET';
      return [
        { label: 'PLAY', act: () => go(Setup) },
        { label: 'CARDS', value: () => PAIR_NAMES[settings.pairs], change: (d) => { const o = [6, 10, 15]; settings.pairs = o[(o.indexOf(settings.pairs) + d + 3) % 3]; } },
        { label: 'NAMES ON CARDS', value: () => (settings.names ? 'ON' : 'OFF'), change: () => { settings.names = !settings.names; } },
        { label: 'SOUND', value: () => SOUND_NAMES[settings.sound], change: (d) => { const o = ['all', 'fx', 'off']; settings.sound = o[(o.indexOf(settings.sound) + d + 3) % 3]; A.setMode(settings.sound); } },
        { label: 'DIKKA ON SPOTIFY', act: openSpotify },
        { label: 'FAMILY PHOTOS', value: () => photoVal, act: () => go(Unlock) },
        { label: 'HOW TO PLAY', act: () => go(Help) },
      ];
    },
    enter() { A.playSong('title'); app.exitArmed = 0; clearFx(); },
    activate(i, dir) {
      const m = this.items()[i];
      if (m.act) { A.sfx('select'); m.act(); } else if (m.change) { m.change(dir || 1); saveSettings(); A.sfx('menu'); }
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
        if (app.exitArmed > 0) window.JDAndroid.exitApp(); else { app.exitArmed = 150; A.sfx('back'); }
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
      if (app.spotifyT > 0) app.spotifyT--;
    },
    render() {
      ctx.drawImage(ART.bg, 0, 0);
      // parade of cards flipping along the top
      const n = 9, cw = 56, gap = 14, total = PARADE.length * (cw + gap);
      for (let i = 0; i < PARADE.length + n; i++) {
        const id = PARADE[i % PARADE.length];
        const x = Math.round(((i * (cw + gap) - screenT * 0.6) % total + total) % total) - cw;
        if (x < -cw || x > W) continue;
        const ph = ((screenT + i * 37) % 240) / 240;
        const up = ph > 0.15 && ph < 0.65;
        if (up) {
          ctx.fillStyle = '#fff6e0'; ctx.fillRect(x, 4, cw, 62); picture(id, x + 8, 6, 40, 40);
          const nm = who(id).name, two = F.width(nm, 1) > cw - 2 ? nm.split(' ') : [nm];
          two.slice(0, 2).forEach((s2, li) => text(s2, x + cw / 2, (two.length > 1 ? 48 : 52) + li * 9, '#3a2a5a', 1, 'center'));
        } else ctx.drawImage(ART.back(cw, 62), x, 4);
      }
      text('FAMILY', W / 2, 70, '#ff9ae0', 4, 'center');
      text('PAIRS', W / 2, 100, '#ffd23f', 4, 'center');
      text('FIND THE MATCHING CARDS – AND LEARN WHO IS WHO!', W / 2, 132, '#c8c0e8', 1, 'center');
      const items = this.items();
      const py = 146, rh = 17;
      panel(150, py, 340, items.length * rh + 10);
      this.rects = [];
      items.forEach((m, i) => {
        const y = py + 6 + i * rh, on = i === this.sel;
        this.rects.push({ x: 150, y: y - 3, w: 340, h: rh, i });
        if (on) { ctx.fillStyle = 'rgba(255,210,63,0.12)'; ctx.fillRect(152, y - 3, 336, rh); if (blink(screenT, 12)) text('>', 158, y, '#ffd23f', 2); }
        text(m.label, 172, y, on ? '#ffd23f' : '#d0c8f0', 2);
        if (m.value) text(on ? '< ' + m.value() + ' >' : m.value(), 482, y + 4, on ? '#ffffff' : '#9a90c0', 1, 'right');
      });
      const hint = I.native ? '^ _ CHOOSE   [ ] CHANGE   OK SELECT   BACK EXIT' : '^ _ CHOOSE   [ ] CHANGE   ENTER SELECT';
      text(hint, W / 2, 284, '#9a90c0', 1, 'center');
      if (app.spotifyT > 0) { panel(150, 300, 340, 22, true, '#9be05a'); text(app.spotifyMsg, W / 2, 307, '#9be05a', 1, 'center'); }
      if (app.exitArmed > 0) { panel(200, 300, 240, 22, true); text('PRESS BACK AGAIN TO EXIT', W / 2, 307, '#ffffff', 1, 'center'); }
      text(VERSION, 632, 350, '#5a5080', 1, 'right');
    },
  };

  // ---- players setup ----
  const Setup = {
    row: 0,
    enter() {
      const ids = PLAYERS.map((p) => p.id);
      this.lineup = settings.lineup.map((id) => (id && ids.includes(id) ? id : null));
      if (!this.lineup[0]) this.lineup[0] = PLAYERS[0].id;
      // no one twice
      this.lineup = this.lineup.map((id, i) => (id && this.lineup.indexOf(id) === i ? id : null));
      this.row = 0;
      A.playSong('title');
    },
    cycle(i, d) {
      const used = this.lineup.filter((x, k) => k !== i && x);
      const opts = (i === 0 ? [] : [null]).concat(PLAYERS.map((p) => p.id).filter((id) => !used.includes(id)));
      let k = opts.indexOf(this.lineup[i]);
      k = (k + d + opts.length) % opts.length;
      this.lineup[i] = opts[k];
      A.sfx('menu');
    },
    start() {
      const ids = this.lineup.filter(Boolean);
      settings.lineup = this.lineup.slice(); saveSettings();
      A.sfx('select');
      startGame(ids);
    },
    input(src, a, down) {
      if (!down) return;
      if (a === 'up') { this.row = (this.row + 5) % 6; A.sfx('menu'); }
      else if (a === 'down') { this.row = (this.row + 1) % 6; A.sfx('menu'); }
      else if (a === 'left' || a === 'right') {
        const d = a === 'left' ? -1 : 1;
        if (this.row < 4) this.cycle(this.row, d);
        else if (this.row === 4) { const o = [6, 10, 15]; settings.pairs = o[(o.indexOf(settings.pairs) + d + 3) % 3]; saveSettings(); A.sfx('menu'); }
      } else if (a === 'ok' || a === 'start') {
        if (this.row === 5 || a === 'start') this.start();
        else if (this.row < 4) { this.row = 5; A.sfx('menu'); }
        else { this.row = 5; A.sfx('menu'); }
      } else if (a === 'back' || a === 'b') { A.sfx('back'); go(Title); }
    },
    tap(x, y) {
      for (let i = 0; i < 4; i++) {
        const ry = 48 + i * 58;
        if (y >= ry && y < ry + 54 && x >= 110 && x < 530) { this.row = i; this.cycle(i, x < W / 2 ? -1 : 1); return; }
      }
      if (y >= 282 && y < 300) { this.row = 4; const o = [6, 10, 15]; settings.pairs = o[(o.indexOf(settings.pairs) + (x < W / 2 ? 2 : 1)) % 3]; saveSettings(); return; }
      if (y >= 306 && y < 334 && x >= 250 && x < 390) this.start();
    },
    render() {
      ctx.drawImage(ART.bg, 0, 0);
      text('WHO IS PLAYING?', W / 2, 14, '#ffd23f', 3, 'center');
      for (let i = 0; i < 4; i++) {
        const id = this.lineup[i], on = this.row === i, ry = 48 + i * 58;
        panel(110, ry, 420, 54, false, on ? '#ffd23f' : '#4a3c80');
        text('PLAYER ' + (i + 1), 120, ry + 6, '#9a90c0', 1);
        if (id) {
          const p = who(id), st = pstat(id);
          face(id, 200, ry + 3, 48);
          text(p.name, 260, ry + 12, p.col, 2);
          text('WINS ' + st.wins + (st.best[settings.pairs] ? '   BEST ' + st.best[settings.pairs] + ' MOVES' : ''), 260, ry + 34, '#9a90c0', 1);
        } else text(i === 0 ? '' : '- NOBODY -', 320, ry + 22, '#6a6090', 1, 'center');
        if (on) { text('[', 186, ry + 20, '#ffffff', 2); text(']', 512, ry + 20, '#ffffff', 2); }
      }
      const pon = this.row === 4;
      text((pon ? '< ' : '') + PAIR_NAMES[settings.pairs] + (pon ? ' >' : ''), W / 2, 286, pon ? '#ffd23f' : '#d0c8f0', 1, 'center');
      const son = this.row === 5;
      panel(250, 306, 140, 28, true, son ? '#9be05a' : '#4a3c80');
      text('START!', W / 2, 313, son && blink(screenT, 12) ? '#9be05a' : '#ffffff', 2, 'center');
      text('^ _ CHOOSE   [ ] CHANGE   OK START   ' + (I.native ? 'BACK' : 'ESC') + ' MENU', W / 2, 344, '#9a90c0', 1, 'center');
    },
  };

  // ---- the game ----
  const LAYOUTS = {
    6: { cols: 4, rows: 3, cw: 80, ch: 96, gap: 8, art: 72, label: true },
    10: { cols: 5, rows: 4, cw: 64, ch: 72, gap: 6, art: 48, label: true },
    15: { cols: 6, rows: 5, cw: 56, ch: 58, gap: 4, art: 48, label: false },
  };
  const g = { cards: [], players: [], turn: 0, cur: 0, open: [], wait: 0, moves: 0, over: false, paused: false, pauseSel: 0, L: null, bx: 0, by: 0, result: null, firstSeen: {} };
  let seed = 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };

  function startGame(ids) {
    g.ids = ids;
    seed = (Math.random() * 4294967296) >>> 0;
    const L = g.L = LAYOUTS[settings.pairs];
    const deck = ART.deckIds(settings.pairs, rnd, ids, hasPhoto);
    const cards = [];
    for (const id of deck) for (let k = 0; k < 2; k++) cards.push({ id, state: 'down', flip: 0, owner: -1, glow: 0 });
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    g.cards = cards;
    const bw = L.cols * L.cw + (L.cols - 1) * L.gap, bh = L.rows * L.ch + (L.rows - 1) * L.gap;
    g.bx = Math.round((W - bw) / 2); g.by = Math.round(22 + (330 - bh) / 2);
    g.players = ids.map((id) => ({ id, pairs: 0 }));
    g.turn = 0; g.cur = 0; g.open = []; g.wait = 0; g.moves = 0; g.over = false; g.paused = false; g.result = null; g.bannerT = 90;
    clearFx();
    go(Play);
    A.jingle('ready');
  }

  function cardRect(i) {
    const L = g.L, c = i % L.cols, r = (i / L.cols) | 0;
    return { x: g.bx + c * (L.cw + L.gap), y: g.by + r * (L.ch + L.gap), w: L.cw, h: L.ch };
  }

  function flipCard(i) {
    const c = g.cards[i];
    if (g.wait > 0 || g.over || c.state !== 'down' || g.open.length >= 2) { A.sfx('nope'); return; }
    c.state = 'up'; A.sfx('flip');
    g.open.push(i);
    if (g.open.length === 2) { g.moves++; g.wait = 36; }
  }

  function resolvePair() {
    const [a, b] = g.open, ca = g.cards[a], cb = g.cards[b];
    const P = g.players[g.turn];
    if (ca.id === cb.id) {
      ca.state = cb.state = 'done'; ca.owner = cb.owner = g.turn; ca.glow = cb.glow = 60;
      P.pairs++;
      const pic = ART.pics[ca.id], person = !!(pic && pic.person);
      A.jingle(person ? 'family' : 'match');
      const ra = cardRect(a), rb = cardRect(b);
      confetti(ra.x + ra.w / 2, ra.y + ra.h / 2, 18); confetti(rb.x + rb.w / 2, rb.y + rb.h / 2, 18);
      g.reveal = { id: ca.id, t: 110 };
      g.open = [];
      if (g.cards.every((c) => c.state === 'done')) finish();
      // a match means the same player goes again
    } else {
      g.wait = 70; g.missing = true;
      A.jingle('miss');
    }
  }

  function nextTurn() {
    for (const i of g.open) g.cards[i].state = 'down';
    g.open = []; g.missing = false;
    if (g.players.length > 1) { g.turn = (g.turn + 1) % g.players.length; g.bannerT = 70; A.sfx('turn'); }
  }

  function finish() {
    g.over = true; g.overT = 0;
    const best = Math.max(...g.players.map((p) => p.pairs));
    const winners = g.players.filter((p) => p.pairs === best);
    const solo = g.players.length === 1;
    let newBest = false;
    for (const p of g.players) {
      const st = pstat(p.id);
      st.games++;
      if (!solo && winners.length === 1 && winners[0] === p) st.wins++;
    }
    if (solo) {
      const st = pstat(g.players[0].id), k = settings.pairs;
      if (!st.best[k] || g.moves < st.best[k]) { st.best[k] = g.moves; newBest = true; }
    }
    saveStats();
    g.result = { winners, solo, newBest };
    setTimeout(() => A.jingle('win'), 900);
  }

  function moveCursor(dx, dy) {
    const L = g.L;
    let c = g.cur % L.cols, r = (g.cur / L.cols) | 0;
    c = Math.max(0, Math.min(L.cols - 1, c + dx)); r = Math.max(0, Math.min(L.rows - 1, r + dy));
    const n = r * L.cols + c;
    if (n !== g.cur) { g.cur = n; A.sfx('menu'); }
  }

  const Play = {
    enter() { A.playSong('game'); },
    input(src, a, down) {
      if (!down) return;
      if (g.paused) {
        if (a === 'up') { g.pauseSel = (g.pauseSel + 2) % 3; A.sfx('menu'); }
        else if (a === 'down') { g.pauseSel = (g.pauseSel + 1) % 3; A.sfx('menu'); }
        else if (a === 'back' || a === 'b' || a === 'start') { g.paused = false; A.sfx('select'); }
        else if (a === 'ok') {
          A.sfx('select');
          if (g.pauseSel === 0) g.paused = false; else if (g.pauseSel === 1) startGame(g.ids); else go(Title);
        }
        return;
      }
      if (g.over) {
        if (g.overT < 60) return;
        if (a === 'ok' || a === 'start') startGame(g.ids);
        else if (a === 'back' || a === 'b') go(Title);
        return;
      }
      if (a === 'back' || a === 'start') { g.paused = true; g.pauseSel = 0; A.sfx('pause'); return; }
      if (a === 'left') moveCursor(-1, 0);
      else if (a === 'right') moveCursor(1, 0);
      else if (a === 'up') moveCursor(0, -1);
      else if (a === 'down') moveCursor(0, 1);
      else if (a === 'ok' || a === 'x' || a === 'y') flipCard(g.cur);
    },
    tap(x, y) {
      if (g.paused || g.over) { this.input('touch', 'ok', true); return; }
      if (x >= 600 && y < 24) { this.input('touch', 'start', true); return; }
      for (let i = 0; i < g.cards.length; i++) {
        const r = cardRect(i);
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) { g.cur = i; flipCard(i); return; }
      }
    },
    update() {
      if (g.paused) return;
      for (const c of g.cards) {
        const target = c.state === 'down' ? 0 : 1;
        if (c.flip < target) c.flip = Math.min(1, c.flip + 0.12); else if (c.flip > target) c.flip = Math.max(0, c.flip - 0.12);
        if (c.glow > 0) c.glow--;
      }
      if (g.bannerT > 0) g.bannerT--;
      if (g.reveal && --g.reveal.t <= 0) g.reveal = null;
      if (g.wait > 0 && --g.wait === 0) { if (g.missing) nextTurn(); else resolvePair(); }
      if (g.over) {
        g.overT++;
        if (g.overT % 5 === 0 && g.overT < 400) confetti(Math.random() * W, -4, 3);
      }
    },
    render() {
      ctx.drawImage(ART.bg, 0, 0);
      const L = g.L;
      // cards
      g.cards.forEach((c, i) => {
        const r = cardRect(i);
        const k = Math.abs(Math.cos(c.flip * Math.PI)), showFace = c.flip > 0.5;
        const w = Math.max(2, Math.round(r.w * k)), x = r.x + Math.round((r.w - w) / 2);
        if (!showFace) ctx.drawImage(ART.back(r.w, r.h), 0, 0, r.w, r.h, x, r.y, w, r.h);
        else {
          const pic = ART.pics[c.id] || {};
          ctx.fillStyle = c.state === 'done' ? '#fff8e8' : '#ffffff'; ctx.fillRect(x, r.y, w, r.h);
          const owner = c.owner >= 0 ? who(g.players[c.owner].id).col : null;
          frame(x, r.y, w, r.h, owner || '#c8b8e8', owner ? 2 : 1);
          if (k > 0.85) {
            const ax = r.x + Math.round((r.w - L.art) / 2), ay = r.y + (L.label && settings.names ? 4 : Math.round((r.h - L.art) / 2));
            picture(c.id, ax, ay, L.art, L.art);
            if (L.label && settings.names) {
              const nm = pic.name || '';
              const lines = F.width(nm, 1) > r.w - 4 ? nm.split(' ') : [nm];
              lines.slice(0, 2).forEach((s, li) => text(s, r.x + r.w / 2, ay + L.art + 3 + li * 9 - (lines.length > 1 && L.art === 48 ? 1 : 0), pic.person ? '#3a2a6a' : '#6a5a8a', 1, 'center'));
            }
          } else {
            ctx.fillStyle = '#e8e0f8'; ctx.fillRect(x + 2, r.y + 2, Math.max(0, w - 4), r.h - 4);
          }
          if (c.glow > 0 && (c.glow & 4)) frame(x - 2, r.y - 2, w + 4, r.h + 4, '#ffd23f', 2);
        }
      });
      // cursor
      if (!g.over) {
        const r = cardRect(g.cur), col = g.players.length ? who(g.players[g.turn].id).col : '#ffd23f';
        const b = blink(screenT, 10) ? 3 : 2;
        frame(r.x - 4, r.y - 4, r.w + 8, r.h + 8, col, b);
        frame(r.x - 5, r.y - 5, r.w + 10, r.h + 10, '#1a1030', 1);
      }
      // players (left) and turn (right)
      const lx = 6, lw = Math.max(96, g.bx - 14);
      g.players.forEach((p, i) => {
        const ph = 64, y = 22 + i * (ph + 6), on = i === g.turn && !g.over, pp = who(p.id);
        panel(lx, y, lw, ph, false, on ? pp.col : '#4a3c80');
        if (on && blink(screenT, 14)) frame(lx - 1, y - 1, lw + 2, ph + 2, pp.col, 1);
        face(p.id, lx + 6, y + 8, 48);
        text(pp.name.length > 8 ? pp.name.split(' ').pop() : pp.name, lx + 60, y + 10, pp.col, 1);
        text(String(p.pairs), lx + 60, y + 26, '#ffffff', 3);
        text(p.pairs === 1 ? 'PAIR' : 'PAIRS', lx + 82, y + 34, '#9a90c0', 1);
      });
      const rx = g.bx + (L.cols * L.cw + (L.cols - 1) * L.gap) + 8, rw = W - rx - 6;
      if (!g.over && rw > 60) {
        const P = g.players[g.turn], pp = who(P.id);
        panel(rx, 22, rw, 132, false, pp.col);
        text(g.players.length > 1 ? 'TURN' : 'PLAYER', rx + rw / 2, 30, '#9a90c0', 1, 'center');
        face(P.id, rx + Math.round((rw - 72) / 2), 42, 72);
        text(pp.name.length > 9 ? pp.name.split(' ').pop() : pp.name, rx + rw / 2, 120, pp.col, rw >= 96 && pp.name.length <= 7 ? 2 : 1, 'center');
        panel(rx, 162, rw, 64);
        const left = g.cards.filter((c) => c.state !== 'done').length / 2;
        text('PAIRS LEFT', rx + rw / 2, 170, '#9a90c0', 1, 'center');
        text(String(left), rx + rw / 2, 182, '#ffd23f', 2, 'center');
        text('MOVES ' + g.moves, rx + rw / 2, 206, '#c8c0e8', 1, 'center');
        if (!app.touchUI) {
          text('OK  FLIP', rx + 8, 240, '#7a70a0', 1);
          text(I.native ? 'BACK PAUSE' : 'ESC PAUSE', rx + 8, 252, '#7a70a0', 1);
        } else {
          panel(600, 2, 36, 20); text('II', 618, 8, '#ffffff', 1, 'center');
        }
      }
      // overlays on the top layer
      useLayer(1);
      drawFx();
      if (g.reveal) {
        const pic = ART.pics[g.reveal.id] || {}, t = g.reveal.t;
        if (pic.person || pic.famous) {
          const s = 96, x = W / 2 - s / 2, y = 90;
          if (t > 10 || (t & 2)) {
            panel(x - 10, y - 10, s + 20, s + 46, true, pic.col || '#ffd23f');
            picture(g.reveal.id, x, y, s, s);
            text(pic.name, W / 2, y + s + 10, pic.col || '#ffd23f', 2, 'center');
          }
        } else if (t > 10 || (t & 2)) {
          panel(W / 2 - 110, 150, 220, 40, true, '#ffd23f');
          text(pic.name + '!', W / 2, 163, '#ffd23f', 2, 'center');
        }
      } else if (!g.over && g.bannerT > 0 && g.players.length > 1) {
        const pp = who(g.players[g.turn].id);
        panel(W / 2 - 120, 150, 240, 40, true, pp.col);
        text(pp.name + "'S TURN", W / 2, 163, pp.col, 2, 'center');
      }
      if (g.over && g.overT > 50) {
        const R = g.result, w0 = R.winners;
        let title, lines;
        if (R.solo) {
          title = 'ALL PAIRS FOUND!';
          lines = [who(g.players[0].id).name + ' – ' + g.moves + ' MOVES', R.newBest ? 'NEW BEST!' : 'BEST ' + pstat(g.players[0].id).best[settings.pairs] + ' MOVES'];
        } else {
          title = w0.length === 1 ? who(w0[0].id).name + ' WINS!' : 'A DRAW!';
          lines = g.players.slice().sort((a, b) => b.pairs - a.pairs).map((p) => who(p.id).name + '  ' + p.pairs + (p.pairs === 1 ? ' PAIR' : ' PAIRS'));
        }
        const o = overlay(title, lines.concat(['', 'OK: PLAY AGAIN', 'BACK: MENU']), -1, 340, w0.length === 1 ? who(w0[0].id).col : '#ffd23f');
        w0.forEach((p, i) => face(p.id, o.x + 10 + i * 52, o.y - 44, 40));
      }
      if (g.paused) overlay('PAUSED', ['CARRY ON', 'NEW GAME', 'MENU'], g.pauseSel, 220);
      useLayer(0);
    },
  };

  // ---- family photos code ----
  const KEYS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.split('').concat(['DEL', 'OK']);
  const Unlock = {
    enter() { this.code = ''; this.k = 0; this.msg = ''; this.busy = false; },
    press(kv) {
      if (this.busy) return;
      if (kv === 'DEL') { this.code = this.code.slice(0, -1); A.sfx('back'); return; }
      if (kv === 'OK') { this.tryCode(); return; }
      if (this.code.length < 16) { this.code += kv; A.sfx('letter'); }
    },
    async tryCode() {
      if (PH.state !== 'locked') { go(Title); return; }
      this.busy = true; this.msg = 'CHECKING...';
      const ok = await PH.unlock(this.code);
      this.busy = false;
      if (ok) { A.jingle('family'); this.msg = 'PHOTOS ON!'; setTimeout(() => go(Title), 1200); }
      else { A.jingle('miss'); this.msg = 'WRONG CODE – TRY AGAIN'; }
    },
    input(src, a, down) {
      if (!down || this.busy) return;
      if (PH.state !== 'locked') {
        if (a === 'x' && PH.state === 'on') { PH.lock(); A.sfx('back'); }
        go(Title); return;
      }
      const cols = 9, n = KEYS.length;
      if (a === 'left') this.k = (this.k + n - 1) % n;
      else if (a === 'right') this.k = (this.k + 1) % n;
      else if (a === 'up') this.k = (this.k - cols + n) % n;
      else if (a === 'down') this.k = (this.k + cols) % n;
      else if (a === 'ok') { this.press(KEYS[this.k]); return; }
      else if (a === 'start') { this.tryCode(); return; }
      else if (a === 'b') { this.press('DEL'); return; }
      else if (a === 'back') { A.sfx('back'); go(Title); return; }
      A.sfx('menu');
    },
    tap(x, y) {
      if (PH.state !== 'locked') { go(Title); return; }
      for (let i = 0; i < KEYS.length; i++) {
        const r = this.keyRect(i);
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) { this.k = i; this.press(KEYS[i]); return; }
      }
    },
    keyRect(i) { const c = i % 9, r = (i / 9) | 0; return { x: 140 + c * 40, y: 150 + r * 34, w: 36, h: 30 }; },
    render() {
      ctx.drawImage(ART.bg, 0, 0);
      text('FAMILY PHOTOS', W / 2, 18, '#ffd23f', 3, 'center');
      if (PH.state === 'none') {
        text('THIS VERSION HAS NO FAMILY PHOTOS YET.', W / 2, 120, '#ffffff', 1, 'center');
        text('THE CARDS SHOW DRAWN PORTRAITS UNTIL THEY ARRIVE.', W / 2, 136, '#c8c0e8', 1, 'center');
        text('PRESS ANY BUTTON', W / 2, 200, '#9a90c0', 1, 'center');
        return;
      }
      if (PH.state === 'on') {
        text('THE FAMILY PHOTOS ARE ON.', W / 2, 110, '#9be05a', 2, 'center');
        text('X: HIDE THEM ON THIS TV (THE CODE BRINGS THEM BACK)', W / 2, 150, '#c8c0e8', 1, 'center');
        text('ANY OTHER BUTTON: BACK', W / 2, 166, '#9a90c0', 1, 'center');
        return;
      }
      text('ENTER THE FAMILY CODE ONCE TO SHOW THE REAL PHOTOS ON THIS TV.', W / 2, 56, '#c8c0e8', 1, 'center');
      panel(170, 76, 300, 40, true, '#ffd23f');
      const shown = this.code.replace(/(.{4})(?=.)/g, '$1 ');
      text(shown + (blink(screenT, 12) ? '_' : ' '), W / 2, 88, '#ffffff', 2, 'center');
      text(this.msg, W / 2, 126, this.msg === 'PHOTOS ON!' ? '#9be05a' : '#ff9a9a', 1, 'center');
      KEYS.forEach((kv, i) => {
        const r = this.keyRect(i), on = i === this.k;
        const w = kv.length > 1 ? r.w : r.w;
        panel(r.x, r.y, w, r.h, true, on ? '#ffd23f' : '#4a3c80');
        text(kv, r.x + w / 2, r.y + (kv.length > 1 ? 11 : 8), on ? '#ffd23f' : '#ffffff', kv.length > 1 ? 1 : 2, 'center');
      });
      text('ARROWS CHOOSE   OK TYPE   B DELETE   BACK MENU', W / 2, 300, '#9a90c0', 1, 'center');
    },
  };

  // ---- how to play ----
  const HELP = [
    ['#ffd23f', 'THE GOAL'],
    ['#d0c8f0', 'ALL CARDS LIE FACE DOWN. EACH PICTURE IS ON TWO CARDS.'],
    ['#d0c8f0', 'TURN OVER TWO CARDS. IF THEY MATCH, YOU KEEP THE PAIR AND GO AGAIN.'],
    ['#d0c8f0', 'IF NOT, THEY TURN BACK AND IT IS THE NEXT PLAYER\'S TURN.'],
    ['#d0c8f0', 'WHOEVER FINDS THE MOST PAIRS WINS. PLAYING ALONE? USE AS FEW MOVES AS YOU CAN.'],
    ['', ''],
    ['#ffd23f', 'WHO IS WHO'],
    ['#d0c8f0', 'MOST CARDS SHOW THE FAMILY AND FRIENDS, WITH THEIR NAMES.'],
    ['#d0c8f0', 'FIND A PAIR AND THE PERSON POPS UP BIG WITH THEIR NAME. SAY IT OUT LOUD!'],
    ['', ''],
    ['#ffd23f', 'PLAYERS'],
    ['#d0c8f0', '1 TO 4 PLAYERS TAKE TURNS. ONE REMOTE IS ENOUGH: PASS IT ON.'],
    ['', ''],
    ['#ffd23f', 'CONTROLS'],
    ['#d0c8f0', 'REMOTE OR GAMEPAD   ARROWS MOVE   OK FLIP   BACK PAUSE'],
    ['#d0c8f0', 'KEYBOARD   ARROWS   ENTER FLIP   ESC PAUSE      TOUCH   TAP A CARD'],
  ];
  const Help = {
    input(src, a, down) { if (down && screenT > 15) { A.sfx('back'); go(Title); } },
    tap() { if (screenT > 15) go(Title); },
    render() {
      ctx.drawImage(ART.bg, 0, 0);
      text('HOW TO PLAY', W / 2, 14, '#ffd23f', 3, 'center');
      panel(40, 44, 560, 262);
      HELP.forEach(([col, s], i) => { if (s) text(s, 56, 56 + i * 15, col, 1); });
      text('PRESS ANY BUTTON', W / 2, 318, '#9a90c0', 1, 'center');
    },
  };

  // ---------------- input wiring ----------------
  I.onAction = (src, a, down) => { A.unlock(); if (screen && screen.input) screen.input(src, a, down); };
  function toLogical(e) {
    const r = view.getBoundingClientRect();
    const dpr = view.width / r.width;
    return [((e.clientX - r.left) * dpr - offX) / scale, ((e.clientY - r.top) * dpr - offY) / scale];
  }
  view.addEventListener('pointerdown', (e) => {
    e.preventDefault();
    A.unlock();
    if (e.pointerType === 'touch') app.touchUI = true;
    const [x, y] = toLogical(e);
    if (screen.tap) screen.tap(x, y); else { I.emit('touch', 'ok', true); I.emit('touch', 'ok', false); }
  });
  view.addEventListener('contextmenu', (e) => e.preventDefault());
  const pauseIfPlaying = () => { if (screen === Play && !g.over && !g.paused) { g.paused = true; g.pauseSel = 0; } };
  document.addEventListener('visibilitychange', () => { if (document.hidden) { pauseIfPlaying(); A.suspend(); } else A.resume(); });
  JD.appPaused = () => { pauseIfPlaying(); A.suspend(); };
  JD.appResumed = () => A.resume();

  // ---------------- main loop ----------------
  const STEP = 1000 / 60;
  let last = performance.now(), acc = 0;
  function drawHi(list) {
    vctx.imageSmoothingEnabled = true; vctx.imageSmoothingQuality = 'high';
    for (const d of list) vctx.drawImage(d.im, offX + d.x * scale, offY + d.y * scale, d.w * scale, d.h * scale);
    list.length = 0;
    vctx.imageSmoothingEnabled = false;
  }
  function loop(now) {
    acc += Math.min(250, now - last);
    last = now;
    I.poll();
    while (acc >= STEP) { acc -= STEP; screenT++; if (screen.update) screen.update(); updateFx(); }
    hi[0].length = 0; hi[1].length = 0;
    tctx.clearRect(0, 0, W, H);
    useLayer(0);
    screen.render();
    vctx.fillStyle = '#000'; vctx.fillRect(0, 0, view.width, view.height);
    vctx.imageSmoothingEnabled = false;
    vctx.drawImage(base, offX, offY, W * scale, H * scale);
    drawHi(hi[0]);
    vctx.drawImage(top, offX, offY, W * scale, H * scale);
    drawHi(hi[1]);
    requestAnimationFrame(loop);
  }

  // test hook (used by the automated smoke test only)
  JD.debug = { app, g, go, settings, screens: { Title, Setup, Play, Unlock, Help }, startGame, get screen() { return screen; }, get stats() { return stats; } };

  go(Title);
  if (I.native) A.unlock();
  PH.load();
  requestAnimationFrame(loop);
})(window.JD = window.JD || {});
