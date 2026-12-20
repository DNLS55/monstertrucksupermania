/* Family Pairs – screens, turns, cards and animation, drawn sharp at the screen's full resolution. */
(function (JD) {
  'use strict';

  const L = JD.Look, A = JD.Audio, I = JD.Input, PH = JD.Photos, C = L.C;
  const W = 1920, H = 1080; // layout units; everything is drawn at the real screen resolution
  const VERSION = 'Version 2.0';
  const SPOTIFY_URI = 'spotify:search:Dikka';
  const SPOTIFY_WEB = 'https://open.spotify.com/search/Dikka';
  const T = (s, x, y, o) => L.text(ctx, s, x, y, o);
  const LEVELS_OK = (n) => n === 6 || n === 12 || n === 18;

  // ---------------- canvas ----------------
  const view = document.getElementById('screen');
  const ctx = view.getContext('2d', { alpha: false });
  let scale = 1, offX = 0, offY = 0;
  function resize() {
    const dpr = window.devicePixelRatio || 1;
    view.width = Math.max(1, Math.round(window.innerWidth * dpr));
    view.height = Math.max(1, Math.round(window.innerHeight * dpr));
    scale = Math.min(view.width / W, view.height / H);
    offX = (view.width - W * scale) / 2; offY = (view.height - H * scale) / 2;
  }
  window.addEventListener('resize', resize);
  resize();

  // ---------------- storage ----------------
  function load(k, d) { try { const v = localStorage.getItem(k); return v ? JSON.parse(v) : d; } catch (e) { return d; } }
  function save(k, v) { try { localStorage.setItem(k, JSON.stringify(v)); } catch (e) { /* storage unavailable */ } }
  const settings = Object.assign({ pairs: 6, sound: 'all', names: true, lineup: ['lucas', null, null, null] }, load('fp.settings', {}));
  const saveSettings = () => save('fp.settings', settings);
  if (!LEVELS_OK(settings.pairs)) settings.pairs = 6;
  A.setMode(settings.sound);
  let stats = load('fp.stats', {});
  if (!stats || typeof stats !== 'object') stats = {};
  const pstat = (id) => stats[id] || (stats[id] = { wins: 0, games: 0, best: {} });
  const saveStats = () => save('fp.stats', stats);

  // ---------------- people ----------------
  const PLAYERS = JD.People.filter((p) => p.play !== false).concat(JD.Guests);
  const who = (id) => JD.People.find((p) => p.id === id) || JD.Guests.find((p) => p.id === id) || JD.Guests[0];
  const hasPhoto = (id) => !!PH.imgs[id];
  const possessive = (n) => n + (/s$/i.test(n) ? '’' : '’s');

  // ---------------- helpers ----------------
  const ease = (t) => 1 - Math.pow(1 - Math.max(0, Math.min(1, t)), 3);
  const pulse = (t, p) => 0.5 + 0.5 * Math.sin((t / (p || 60)) * Math.PI * 2);
  function background() {
    ctx.fillStyle = C.bg; ctx.fillRect(-offX / scale, -offY / scale, view.width / scale, view.height / scale);
    const g = ctx.createRadialGradient(W * 0.8, -100, 50, W * 0.8, -100, 1300);
    g.addColorStop(0, 'rgba(255,122,89,0.10)'); g.addColorStop(1, 'rgba(255,122,89,0)');
    ctx.fillStyle = g; ctx.fillRect(0, 0, W, H);
  }
  function dim(a) { ctx.fillStyle = 'rgba(20,22,32,' + a + ')'; ctx.fillRect(-offX / scale, -offY / scale, view.width / scale, view.height / scale); }
  function pill(x, y, w, h, on, label, value, o) {
    o = o || {};
    if (on) L.fillRR(ctx, x, y, w, h, h / 2, C.ink, 0.25);
    else L.fillRR(ctx, x, y, w, h, h / 2, C.card, 0.06);
    T(label, x + 40, y + h / 2 + 12, { size: o.size || 34, weight: 600, color: on ? '#fff' : C.ink });
    if (value) T(on ? '‹  ' + value + '  ›' : value, x + w - 40, y + h / 2 + 11, { size: 30, weight: 500, color: on ? '#fff' : C.soft, align: 'right' });
  }
  function toast(s, col) {
    app.toast = { s, col: col || C.ink, t: 150 };
  }

  // ---------------- effects: soft confetti ----------------
  const parts = [];
  function confetti(x, y, n, cols) {
    cols = cols || ['#FF7A59', '#F2B33D', '#4C8DF6', '#45B36B', '#E0679A', '#9B7BD4'];
    for (let i = 0; i < n; i++) {
      if (parts.length > 400) break;
      parts.push({ x, y, vx: (Math.random() - 0.5) * 22, vy: -Math.random() * 18 - 6, r: Math.random() * Math.PI, vr: (Math.random() - 0.5) * 0.3,
        w: 10 + Math.random() * 10, h: 6 + Math.random() * 6, c: cols[i % cols.length], life: 90 + Math.random() * 50 });
    }
  }
  function updateParts() {
    for (let i = parts.length - 1; i >= 0; i--) {
      const p = parts[i];
      p.x += p.vx; p.y += p.vy; p.vy += 0.6; p.vx *= 0.98; p.r += p.vr;
      if (--p.life <= 0 || p.y > H + 40) parts.splice(i, 1);
    }
  }
  function drawParts() {
    for (const p of parts) {
      ctx.save(); ctx.globalAlpha = Math.min(1, p.life / 30); ctx.translate(p.x, p.y); ctx.rotate(p.r);
      ctx.fillStyle = p.c; ctx.fillRect(-p.w / 2, -p.h / 2, p.w, p.h); ctx.restore();
    }
  }

  // ---------------- screens ----------------
  let screen = null, screenT = 0;
  function go(s, arg) { screen = s; screenT = 0; if (s.enter) s.enter(arg); }
  const app = { exitArmed: 0, touchUI: false, toast: null };

  function openSpotify() {
    settings.sound = 'fx'; A.setMode('fx'); saveSettings();
    let ok = false;
    if (window.JDAndroid && window.JDAndroid.openSpotify) {
      try { ok = window.JDAndroid.openSpotify(SPOTIFY_URI); } catch (e) { ok = false; }
    } else {
      try { ok = !!window.open(SPOTIFY_WEB, '_blank', 'noopener'); } catch (e) { ok = false; }
    }
    toast(ok ? 'Game music off – enjoy Dikka!' : 'Spotify is not installed on this TV', ok ? C.good : C.accent);
  }

  // ---- title ----
  const SOUND_NAMES = { all: 'Music and sounds', fx: 'Sounds only', off: 'Off' };
  const PAIR_NAMES = { 6: 'Easy · 6 pairs', 12: 'Medium · 12 pairs', 18: 'Big · 18 pairs' };
  const LEVELS = [6, 12, 18];
  const cyclePairs = (d) => { const o = LEVELS; settings.pairs = o[(o.indexOf(settings.pairs) + d + 3) % 3]; };
  const Title = {
    sel: 0, rects: [],
    items() {
      const photoVal = PH.state === 'on' ? 'On' : PH.state === 'locked' ? 'Enter code' : 'Not added yet';
      return [
        { label: 'Play', act: () => go(Setup), big: true },
        { label: 'Cards', value: () => PAIR_NAMES[settings.pairs], change: cyclePairs },
        { label: 'Names on cards', value: () => (settings.names ? 'On' : 'Off'), change: () => { settings.names = !settings.names; } },
        { label: 'Sound', value: () => SOUND_NAMES[settings.sound], change: (d) => { const o = ['all', 'fx', 'off']; settings.sound = o[(o.indexOf(settings.sound) + d + 3) % 3]; A.setMode(settings.sound); } },
        { label: 'Dikka on Spotify', value: () => '♫', act: openSpotify },
        { label: 'Family photos', value: () => photoVal, act: () => go(Unlock) },
        { label: 'How to play', act: () => go(Help) },
      ];
    },
    enter() { A.playSong('title'); app.exitArmed = 0; },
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
        if (app.exitArmed > 0) window.JDAndroid.exitApp(); else { app.exitArmed = 150; A.sfx('back'); toast('Press Back again to exit'); }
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
    update() { if (app.exitArmed > 0) app.exitArmed--; },
    render() {
      background();
      // a slow drifting row of family cards
      const ids = JD.People.map((p) => p.id), cw = 150, gap = 36, span = ids.length * (cw + gap);
      for (let k = 0; k < ids.length + 12; k++) {
        const x = (((k * (cw + gap) - screenT * 0.7) % span) + span) % span - cw;
        if (x < -cw || x > W) continue;
        const y = 70 + Math.sin((screenT + k * 40) / 70) * 10;
        L.fillRR(ctx, x, y, cw, cw * 1.18, 22, C.card, 0.10);
        L.person(ctx, who(ids[k % ids.length]), x + 12, y + 12, cw - 24, { r: 14 });
        T(who(ids[k % ids.length]).name, x + cw / 2, y + cw * 1.18 - 16, { size: 20, weight: 500, color: C.soft, align: 'center', max: cw - 16 });
      }
      T('Family Pairs', W / 2, 390, { size: 112, weight: 700, color: C.ink, align: 'center' });
      T('Find the matching cards – and learn who is who', W / 2, 446, { size: 34, weight: 400, color: C.soft, align: 'center' });
      const items = this.items();
      const x = W / 2 - 380, w = 760, h = 64, gap2 = 14, y0 = 500;
      this.rects = [];
      items.forEach((m, i) => {
        const y = y0 + i * (h + gap2);
        this.rects.push({ x, y, w, h, i });
        pill(x, y, w, h, i === this.sel, m.label, m.value ? m.value() : null, { size: m.big ? 38 : 32 });
      });
      T(I.native ? '▲ ▼ choose   ◀ ▶ change   OK select   Back exit' : '↑ ↓ choose   ← → change   Enter select', W / 2, 1056, { size: 24, color: C.faint, align: 'center' });
      T(VERSION, W - 40, 1056, { size: 20, color: C.faint, align: 'right' });
    },
  };

  // ---- players ----
  const Setup = {
    row: 0, col: 0,
    enter() {
      const ids = PLAYERS.map((p) => p.id);
      this.lineup = settings.lineup.map((id) => (id && ids.includes(id) ? id : null));
      if (!this.lineup[0]) this.lineup[0] = PLAYERS[0].id;
      this.lineup = this.lineup.map((id, i) => (id && this.lineup.indexOf(id) === i ? id : null));
      this.row = 0; this.col = 0;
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
    start() { settings.lineup = this.lineup.slice(); saveSettings(); A.sfx('select'); startGame(this.lineup.filter(Boolean)); },
    input(src, a, down) {
      if (!down) return;
      if (this.row === 0) {
        if (a === 'left') { this.col = (this.col + 3) % 4; A.sfx('menu'); }
        else if (a === 'right') { this.col = (this.col + 1) % 4; A.sfx('menu'); }
        else if (a === 'up') this.cycle(this.col, -1);
        else if (a === 'down') { this.row = 1; A.sfx('menu'); }
        else if (a === 'ok') this.cycle(this.col, 1);
      } else if (this.row === 1) {
        if (a === 'left' || a === 'right') { cyclePairs(a === 'left' ? -1 : 1); saveSettings(); A.sfx('menu'); }
        else if (a === 'up') { this.row = 0; A.sfx('menu'); }
        else if (a === 'down') { this.row = 2; A.sfx('menu'); }
        else if (a === 'ok') { this.row = 2; A.sfx('menu'); }
      } else {
        if (a === 'up') { this.row = 1; A.sfx('menu'); }
        else if (a === 'ok') this.start();
      }
      if (a === 'start') this.start();
      else if (a === 'back' || a === 'b') { A.sfx('back'); go(Title); }
    },
    slot(i) { const w = 360, gap = 40, x0 = (W - (4 * w + 3 * gap)) / 2; return { x: x0 + i * (w + gap), y: 210, w, h: 470 }; },
    tap(x, y) {
      for (let i = 0; i < 4; i++) {
        const r = this.slot(i);
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) { this.row = 0; this.col = i; this.cycle(i, x < r.x + r.w / 2 ? -1 : 1); return; }
      }
      if (y >= 730 && y < 800) { this.row = 1; cyclePairs(x < W / 2 ? -1 : 1); saveSettings(); return; }
      if (y >= 840 && y < 940) this.start();
    },
    render() {
      background();
      T('Who is playing?', W / 2, 140, { size: 72, weight: 700, align: 'center' });
      for (let i = 0; i < 4; i++) {
        const r = this.slot(i), id = this.lineup[i], on = this.row === 0 && this.col === i;
        const lift = on ? -10 : 0;
        L.fillRR(ctx, r.x, r.y + lift, r.w, r.h, 32, C.card, on ? 0.18 : 0.07);
        if (on) L.strokeRR(ctx, r.x, r.y + lift, r.w, r.h, 32, id ? who(id).col : C.ink, 5);
        T('Player ' + (i + 1), r.x + r.w / 2, r.y + lift + 56, { size: 26, weight: 500, color: C.faint, align: 'center' });
        if (id) {
          const p = who(id), st = pstat(id);
          L.person(ctx, p, r.x + 70, r.y + lift + 86, 220, { circle: true });
          T(p.name, r.x + r.w / 2, r.y + lift + 370, { size: 46, weight: 700, color: C.ink, align: 'center', max: r.w - 40 });
          T(st.wins === 1 ? '1 win' : st.wins + ' wins', r.x + r.w / 2, r.y + lift + 414, { size: 26, color: C.soft, align: 'center' });
        } else {
          ctx.save(); ctx.setLineDash([12, 12]); ctx.lineWidth = 4; ctx.strokeStyle = C.line;
          ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + lift + 196, 110, 0, Math.PI * 2); ctx.stroke(); ctx.restore();
          T('+', r.x + r.w / 2, r.y + lift + 230, { size: 96, weight: 300, color: C.faint, align: 'center' });
          T('Nobody', r.x + r.w / 2, r.y + lift + 370, { size: 40, weight: 500, color: C.faint, align: 'center' });
        }
        if (on) T('▲ ▼  change', r.x + r.w / 2, r.y + lift + r.h - 18, { size: 22, color: C.soft, align: 'center' });
      }
      const pon = this.row === 1;
      const segs = LEVELS, sw = 260, sx = W / 2 - (3 * sw) / 2, sy = 730;
      L.fillRR(ctx, sx - 8, sy - 8, 3 * sw + 16, 86, 43, pon ? C.ink : C.bg2);
      segs.forEach((n, k) => {
        const sel = settings.pairs === n;
        if (sel) L.fillRR(ctx, sx + k * sw, sy, sw, 70, 35, C.card, 0.1);
        T(['Easy', 'Medium', 'Big'][k] + ' · ' + n, sx + k * sw + sw / 2, sy + 46, { size: 30, weight: sel ? 700 : 500, color: sel ? C.ink : pon ? '#fff' : C.soft, align: 'center' });
      });
      const son = this.row === 2;
      const bw = 420, bx = W / 2 - bw / 2, by = 850, sc = son ? 1 + 0.03 * pulse(screenT, 50) : 1;
      ctx.save(); ctx.translate(W / 2, by + 44); ctx.scale(sc, sc); ctx.translate(-W / 2, -(by + 44));
      L.fillRR(ctx, bx, by, bw, 88, 44, son ? C.accent : C.card, son ? 0.3 : 0.08);
      T('Start', W / 2, by + 58, { size: 42, weight: 700, color: son ? '#fff' : C.ink, align: 'center' });
      ctx.restore();
      T('◀ ▶ player   ▲ ▼ change   ▼ cards and Start   Back menu', W / 2, 1040, { size: 24, color: C.faint, align: 'center' });
    },
  };

  // ---- the game ----
  const g = { cards: [], players: [], turn: 0, cur: 0, open: [], wait: 0, moves: 0, over: false, paused: false, pauseSel: 0, lay: null, result: null };
  let seed = 1;
  const rnd = () => { seed = (seed * 1664525 + 1013904223) >>> 0; return seed / 4294967296; };
  const GRID = { 6: [4, 3], 12: [6, 4], 18: [6, 6] };

  function layout(pairs) {
    const [cols, rows] = GRID[pairs];
    const ax = 420, ay = pairs === 18 ? 16 : 40, aw = W - ax - 40, ah = H - 2 * ay, gap = pairs === 6 ? 36 : pairs === 12 ? 26 : 16, ratio = pairs === 18 ? 1.08 : 1.16;
    const cw = Math.floor(Math.min((aw - (cols - 1) * gap) / cols, (ah - (rows - 1) * gap) / rows / ratio));
    const ch = Math.floor(cw * ratio);
    const bw = cols * cw + (cols - 1) * gap, bh = rows * ch + (rows - 1) * gap;
    return { cols, rows, cw, ch, gap, bx: ax + (aw - bw) / 2, by: ay + (ah - bh) / 2 };
  }
  const cardRect = (i) => { const l = g.lay, c = i % l.cols, r = (i / l.cols) | 0; return { x: l.bx + c * (l.cw + l.gap), y: l.by + r * (l.ch + l.gap), w: l.cw, h: l.ch }; };
  const picOf = (id) => (L.FUN[id] ? Object.assign({ id, fun: true }, L.FUN[id]) : who(id));

  function startGame(ids) {
    g.ids = ids;
    seed = (Math.random() * 4294967296) >>> 0;
    g.lay = layout(settings.pairs);
    const deck = L.deckIds(settings.pairs, rnd, ids, hasPhoto);
    const cards = [];
    for (const id of deck) for (let k = 0; k < 2; k++) cards.push({ id, state: 'down', flip: 0, owner: -1, glow: 0, deal: 0 });
    for (let i = cards.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [cards[i], cards[j]] = [cards[j], cards[i]]; }
    cards.forEach((c, i) => { c.deal = -i * 2; });
    g.cards = cards;
    g.players = ids.map((id) => ({ id, pairs: 0 }));
    g.turn = 0; g.cur = 0; g.open = []; g.wait = 0; g.moves = 0; g.over = false; g.paused = false; g.result = null; g.reveal = null; g.missing = false;
    parts.length = 0;
    go(Play);
    if (ids.length > 1) toast(possessive(who(ids[0]).name) + ' turn', who(ids[0]).col);
    A.jingle('ready');
  }

  function flipCard(i) {
    const c = g.cards[i];
    if (g.wait > 0 || g.over || g.reveal || c.state !== 'down' || g.open.length >= 2) { A.sfx('nope'); c.shake = 14; return; }
    c.state = 'up'; A.sfx('flip');
    g.open.push(i);
    if (g.open.length === 2) { g.moves++; g.wait = 40; }
  }
  function resolvePair() {
    const [a, b] = g.open, ca = g.cards[a], cb = g.cards[b];
    if (ca.id === cb.id) {
      ca.state = cb.state = 'done'; ca.owner = cb.owner = g.turn; ca.glow = cb.glow = 50;
      g.players[g.turn].pairs++;
      const pic = picOf(ca.id);
      A.jingle(pic.fun ? 'match' : 'family');
      const ra = cardRect(a), rb = cardRect(b);
      confetti(ra.x + ra.w / 2, ra.y + ra.h / 2, 26); confetti(rb.x + rb.w / 2, rb.y + rb.h / 2, 26);
      g.reveal = { id: ca.id, t: 0 };
      g.open = [];
    } else {
      g.wait = 80; g.missing = true;
      A.jingle('miss');
    }
  }
  function nextTurn() {
    for (const i of g.open) g.cards[i].state = 'down';
    g.open = []; g.missing = false;
    if (g.players.length > 1) {
      g.turn = (g.turn + 1) % g.players.length;
      const p = who(g.players[g.turn].id);
      toast(possessive(p.name) + ' turn', p.col);
      A.sfx('turn');
    }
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
    A.jingle('win');
  }
  function moveCursor(dx, dy) {
    const l = g.lay;
    let c = g.cur % l.cols, r = (g.cur / l.cols) | 0;
    c = Math.max(0, Math.min(l.cols - 1, c + dx)); r = Math.max(0, Math.min(l.rows - 1, r + dy));
    const n = r * l.cols + c;
    if (n !== g.cur) { g.cur = n; A.sfx('menu'); }
  }

  function drawFace(c, r, pic, alpha) {
    const pad = Math.round(r.w * 0.06), showName = settings.names;
    const ph = showName ? r.h - pad - Math.round(r.h * 0.2) : r.h - 2 * pad;
    const pw = r.w - 2 * pad;
    if (pic.fun) {
      L.fillRR(ctx, r.x + pad, r.y + pad, pw, ph, r.w * 0.08, pic.tint);
      L.emoji(ctx, pic.emoji, r.x + r.w / 2, r.y + pad + ph / 2, Math.min(pw, ph) * 0.62);
    } else {
      const s = Math.min(pw, ph);
      if (s === pw && ph > pw) { L.person(ctx, pic, r.x + pad, r.y + pad + (ph - s) / 2, s, { r: r.w * 0.08 }); }
      else { L.person(ctx, pic, r.x + pad + (pw - s) / 2, r.y + pad, s, { r: r.w * 0.08 }); }
    }
    if (showName) T(pic.name, r.x + r.w / 2, r.y + r.h - Math.round(r.h * 0.07), { size: Math.round(r.w * 0.12), weight: 600, color: C.ink, align: 'center', max: r.w - 2 * pad, alpha });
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
      if (g.reveal && g.reveal.t > 30 && (a === 'ok' || a === 'back')) { g.reveal.t = 1000; return; }
      if (a === 'back' || a === 'start') { g.paused = true; g.pauseSel = 0; A.sfx('pause'); return; }
      if (a === 'left') moveCursor(-1, 0);
      else if (a === 'right') moveCursor(1, 0);
      else if (a === 'up') moveCursor(0, -1);
      else if (a === 'down') moveCursor(0, 1);
      else if (a === 'ok' || a === 'x' || a === 'y') flipCard(g.cur);
    },
    tap(x, y) {
      if (g.paused || g.over || g.reveal) { this.input('touch', 'ok', true); return; }
      if (x >= W - 120 && y < 100) { this.input('touch', 'start', true); return; }
      for (let i = 0; i < g.cards.length; i++) {
        const r = cardRect(i);
        if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) { g.cur = i; flipCard(i); return; }
      }
    },
    update() {
      if (g.paused) return;
      for (const c of g.cards) {
        const target = c.state === 'down' ? 0 : 1;
        if (c.flip < target) c.flip = Math.min(1, c.flip + 0.09); else if (c.flip > target) c.flip = Math.max(0, c.flip - 0.09);
        if (c.glow > 0) c.glow--;
        if (c.shake > 0) c.shake--;
        if (c.deal < 30) c.deal++;
      }
      if (g.reveal) {
        g.reveal.t++;
        if (g.reveal.t > 150) { g.reveal = null; if (g.cards.every((c) => c.state === 'done')) finish(); }
      }
      if (g.wait > 0 && --g.wait === 0) { if (g.missing) nextTurn(); else resolvePair(); }
      if (g.over) { g.overT++; if (g.overT % 8 === 0 && g.overT < 360) confetti(Math.random() * W, -20, 6); }
    },
    render() {
      background();
      // players
      const px = 40, pw = 340;
      g.players.forEach((p, i) => {
        const pp = who(p.id), on = i === g.turn && !g.over, y = 40 + i * 176, h = 156;
        L.fillRR(ctx, px, y, pw, h, 28, C.card, on ? 0.16 : 0.05);
        if (on) L.strokeRR(ctx, px, y, pw, h, 28, pp.col, 5);
        L.person(ctx, pp, px + 22, y + 22, 112, { circle: true });
        T(pp.name, px + 152, y + 64, { size: 34, weight: 700, max: pw - 170 });
        T(String(p.pairs), px + 152, y + 124, { size: 52, weight: 700, color: on ? pp.col : C.ink });
        T(p.pairs === 1 ? 'pair' : 'pairs', px + 152 + (p.pairs > 9 ? 66 : 36), y + 122, { size: 26, color: C.soft });
      });
      const left = g.cards.filter((c) => c.state !== 'done').length / 2;
      const iy = 40 + Math.max(1, g.players.length) * 176 + 10;
      T(left + (left === 1 ? ' pair left' : ' pairs left'), px + 8, iy + 30, { size: 28, weight: 500, color: C.soft });
      T(g.moves + (g.moves === 1 ? ' move' : ' moves'), px + 8, iy + 70, { size: 28, weight: 500, color: C.soft });
      if (!app.touchUI) T(I.native ? 'OK turns a card · Back pauses' : 'Enter turns a card · Esc pauses', px + 8, H - 40, { size: 22, color: C.faint });
      else { L.fillRR(ctx, W - 110, 20, 90, 64, 32, C.card, 0.1); T('❚❚', W - 65, 64, { size: 28, color: C.ink, align: 'center' }); }

      // cards
      const curCol = g.players.length ? who(g.players[g.turn].id).col : C.ink;
      g.cards.forEach((c, i) => {
        const r0 = cardRect(i);
        const d = ease(Math.max(0, c.deal) / 30);
        if (d <= 0) return;
        const focus = i === g.cur && !g.over;
        const lift = focus ? 10 : 0, shake = c.shake ? Math.sin(c.shake * 1.6) * 8 : 0;
        const r = { x: r0.x + shake, y: r0.y - lift + (1 - d) * 60, w: r0.w, h: r0.h };
        ctx.save(); ctx.globalAlpha = d;
        const k = Math.abs(Math.cos(c.flip * Math.PI)), faceUp = c.flip > 0.5;
        ctx.translate(r.x + r.w / 2, r.y + r.h / 2); ctx.scale(Math.max(0.02, k), 1); ctx.translate(-(r.x + r.w / 2), -(r.y + r.h / 2));
        if (!faceUp) {
          L.fillRR(ctx, r.x, r.y, r.w, r.h, r.w * 0.1, C.back, focus ? 0.28 : 0.12);
          ctx.save(); L.rr(ctx, r.x, r.y, r.w, r.h, r.w * 0.1); ctx.clip();
          ctx.strokeStyle = 'rgba(255,255,255,0.06)'; ctx.lineWidth = r.w * 0.05;
          for (let s = -r.h; s < r.w + r.h; s += r.w * 0.16) { ctx.beginPath(); ctx.moveTo(r.x + s, r.y); ctx.lineTo(r.x + s - r.h, r.y + r.h); ctx.stroke(); }
          ctx.restore();
          ctx.beginPath(); ctx.arc(r.x + r.w / 2, r.y + r.h / 2, r.w * 0.17, 0, Math.PI * 2); ctx.fillStyle = 'rgba(255,255,255,0.12)'; ctx.fill();
          T('?', r.x + r.w / 2, r.y + r.h / 2 + r.w * 0.075, { size: Math.round(r.w * 0.22), weight: 700, color: 'rgba(255,255,255,0.85)', align: 'center' });
        } else {
          const done = c.state === 'done';
          L.fillRR(ctx, r.x, r.y, r.w, r.h, r.w * 0.1, C.card, focus ? 0.24 : 0.1);
          drawFace(c, r, picOf(c.id), done ? 0.9 : 1);
          if (done) {
            const oc = who(g.players[c.owner].id).col;
            L.strokeRR(ctx, r.x + 2, r.y + 2, r.w - 4, r.h - 4, r.w * 0.1, oc, 4);
            if (c.glow > 0) L.strokeRR(ctx, r.x - 6, r.y - 6, r.w + 12, r.h + 12, r.w * 0.12, 'rgba(242,179,61,' + c.glow / 50 + ')', 6);
          }
        }
        ctx.restore();
        if (focus) L.strokeRR(ctx, r.x - 10, r.y - 10, r.w + 20, r.h + 20, r.w * 0.13, curCol, 6 + 2 * pulse(screenT, 40));
      });

      drawParts();

      // the big reveal of a found pair
      if (g.reveal) {
        const t = g.reveal.t, a = ease(t / 18) * (t > 132 ? Math.max(0, (150 - t) / 18) : 1);
        ctx.save(); ctx.globalAlpha = a;
        dim(0.45);
        const pic = picOf(g.reveal.id), s = 520 * (0.85 + 0.15 * ease(t / 22));
        const x = W / 2 - s / 2, y = H / 2 - s / 2 - 60;
        L.fillRR(ctx, x - 28, y - 28, s + 56, s + 170, 44, C.card, 0.35);
        if (pic.fun) { L.fillRR(ctx, x, y, s, s, 30, pic.tint); L.emoji(ctx, pic.emoji, W / 2, y + s / 2, s * 0.6); }
        else L.person(ctx, pic, x, y, s, { r: 30 });
        T(pic.name, W / 2, y + s + 100, { size: 76, weight: 700, color: pic.fun ? C.ink : (pic.col || C.ink), align: 'center' });
        ctx.restore();
      }

      // toast (whose turn, Spotify, …)
      drawToast();

      if (g.over && g.overT > 30) {
        const a = ease((g.overT - 30) / 24);
        ctx.save(); ctx.globalAlpha = a; dim(0.5);
        const R = g.result, w0 = R.winners, bw = 900, bh = R.solo ? 560 : 300 + g.players.length * 84;
        const bx = W / 2 - bw / 2, by = H / 2 - bh / 2;
        L.fillRR(ctx, bx, by, bw, bh, 44, C.card, 0.35);
        if (R.solo) {
          const p = who(g.players[0].id);
          L.person(ctx, p, W / 2 - 110, by + 50, 220, { circle: true });
          T('All pairs found!', W / 2, by + 340, { size: 60, weight: 700, align: 'center' });
          T(g.moves + ' moves' + (R.newBest ? ' – a new best!' : ' · best ' + pstat(p.id).best[settings.pairs]), W / 2, by + 400, { size: 36, color: R.newBest ? C.good : C.soft, align: 'center' });
        } else {
          const title = w0.length === 1 ? who(w0[0].id).name + ' wins!' : 'It’s a draw!';
          w0.forEach((p, i) => L.person(ctx, who(p.id), W / 2 - (w0.length * 150) / 2 + i * 150 + 10, by + 40, 130, { circle: true }));
          T(title, W / 2, by + 240, { size: 60, weight: 700, align: 'center', color: w0.length === 1 ? who(w0[0].id).col : C.ink });
          g.players.slice().sort((p, q) => q.pairs - p.pairs).forEach((p, i) => {
            const y = by + 290 + i * 84, pp = who(p.id);
            L.person(ctx, pp, bx + 200, y, 64, { circle: true });
            T(pp.name, bx + 290, y + 44, { size: 36, weight: 600 });
            T(p.pairs + (p.pairs === 1 ? ' pair' : ' pairs'), bx + bw - 200, y + 44, { size: 36, weight: 500, color: C.soft, align: 'right' });
          });
        }
        T('OK  play again        Back  menu', W / 2, by + bh - 50, { size: 30, color: C.soft, align: 'center' });
        ctx.restore();
      }
      if (g.paused) {
        dim(0.45);
        const bw = 560, bh = 380, bx = W / 2 - bw / 2, by = H / 2 - bh / 2;
        L.fillRR(ctx, bx, by, bw, bh, 40, C.card, 0.3);
        T('Paused', W / 2, by + 90, { size: 56, weight: 700, align: 'center' });
        ['Carry on', 'New game', 'Menu'].forEach((s, i) => pill(bx + 60, by + 140 + i * 74, bw - 120, 60, g.pauseSel === i, s));
      }
    },
  };

  function drawToast() {
    const t = app.toast;
    if (!t || t.t <= 0) return;
    const a = Math.min(1, t.t / 20, (150 - t.t + 1) / 12);
    ctx.save(); ctx.globalAlpha = Math.max(0, a);
    ctx.font = '600 38px ' + L.FONT;
    const w = ctx.measureText(t.s).width + 96, y = 36 + (1 - Math.min(1, (150 - t.t) / 12)) * -30;
    L.fillRR(ctx, W / 2 - w / 2 + 190, y, w, 76, 38, C.card, 0.2);
    ctx.beginPath(); ctx.arc(W / 2 - w / 2 + 190 + 38, y + 38, 12, 0, Math.PI * 2); ctx.fillStyle = t.col; ctx.fill();
    T(t.s, W / 2 + 190 + 16, y + 51, { size: 38, weight: 600, color: C.ink, align: 'center' });
    ctx.restore();
  }

  // ---- family photos code ----
  const KEYS = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789'.split('').concat(['⌫', 'OK']);
  const Unlock = {
    enter() { this.code = ''; this.k = 0; this.msg = ''; this.busy = false; },
    press(kv) {
      if (this.busy) return;
      if (kv === '⌫' || kv === 'DEL') { this.code = this.code.slice(0, -1); A.sfx('back'); return; }
      if (kv === 'OK') { this.tryCode(); return; }
      if (this.code.length < 12) { this.code += kv; A.sfx('letter'); }
      if (this.code.length === 12) this.tryCode();
    },
    async tryCode() {
      if (PH.state !== 'locked') { go(Title); return; }
      this.busy = true; this.msg = 'Checking…';
      const ok = await PH.unlock(this.code);
      this.busy = false;
      if (ok) { A.jingle('family'); this.msg = 'Photos on!'; setTimeout(() => go(Title), 1200); } else { A.jingle('miss'); this.msg = 'That code is not right – try again'; this.code = ''; }
    },
    input(src, a, down) {
      if (!down || this.busy) return;
      if (PH.state !== 'locked') { if (a === 'x' && PH.state === 'on') { PH.lock(); A.sfx('back'); } go(Title); return; }
      const cols = 9, n = KEYS.length;
      if (a === 'left') this.k = (this.k + n - 1) % n;
      else if (a === 'right') this.k = (this.k + 1) % n;
      else if (a === 'up') this.k = (this.k - cols + n) % n;
      else if (a === 'down') this.k = (this.k + cols) % n;
      else if (a === 'ok') { this.press(KEYS[this.k]); return; }
      else if (a === 'start') { this.tryCode(); return; }
      else if (a === 'b') { this.press('⌫'); return; }
      else if (a === 'back') { A.sfx('back'); go(Title); return; }
      A.sfx('menu');
    },
    keyRect(i) { const c = i % 9, r = (i / 9) | 0, s = 110, gap = 16, x0 = (W - (9 * s + 8 * gap)) / 2; return { x: x0 + c * (s + gap), y: 470 + r * (s - 10 + gap), w: s, h: s - 10 }; },
    tap(x, y) {
      if (PH.state !== 'locked') { go(Title); return; }
      for (let i = 0; i < KEYS.length; i++) { const r = this.keyRect(i); if (x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h) { this.k = i; this.press(KEYS[i]); return; } }
    },
    render() {
      background();
      T('Family photos', W / 2, 170, { size: 72, weight: 700, align: 'center' });
      if (PH.state === 'none') {
        T('This version has no family photos yet.', W / 2, 400, { size: 40, align: 'center' });
        T('Until they arrive, the cards show everyone’s initials.', W / 2, 460, { size: 32, color: C.soft, align: 'center' });
        T('Press any button', W / 2, 620, { size: 28, color: C.faint, align: 'center' });
        return;
      }
      if (PH.state === 'on') {
        T('The family photos are on.', W / 2, 400, { size: 48, weight: 600, color: C.good, align: 'center' });
        T('X hides them on this TV (the code brings them back) · any other button goes back', W / 2, 470, { size: 28, color: C.soft, align: 'center' });
        return;
      }
      T('The real family photos are ready. Type the 12-character family code once and this TV remembers it.', W / 2, 250, { size: 34, color: C.soft, align: 'center' });
      L.fillRR(ctx, W / 2 - 420, 300, 840, 110, 55, C.card, 0.1);
      const shown = this.code.replace(/(.{4})(?=.)/g, '$1 ');
      T(shown + (pulse(screenT, 50) > 0.5 ? '|' : ' '), W / 2, 374, { size: 56, weight: 600, align: 'center' });
      if (this.msg) T(this.msg, W / 2, 448, { size: 30, color: this.msg === 'Photos on!' ? C.good : C.accent, align: 'center' });
      KEYS.forEach((kv, i) => {
        const r = this.keyRect(i), on = i === this.k;
        L.fillRR(ctx, r.x, r.y, r.w, r.h, 22, on ? C.ink : C.card, on ? 0.25 : 0.06);
        T(kv, r.x + r.w / 2, r.y + r.h / 2 + 16, { size: 42, weight: 600, color: on ? '#fff' : C.ink, align: 'center' });
      });
      T('Arrows choose · OK types · B deletes · Back goes to the menu', W / 2, 1000, { size: 26, color: C.faint, align: 'center' });
    },
  };

  // ---- how to play ----
  const HELP = [
    ['h', 'How to play'],
    ['p', 'All cards lie face down, and each picture is on two cards. Turn over two cards.'],
    ['p', 'If they match, you keep the pair and go again. If not, it is the next player’s turn.'],
    ['p', 'Whoever finds the most pairs wins. Playing alone? Use as few moves as you can.'],
    ['h', 'Who is who'],
    ['p', 'Most cards show the family and friends with their names. Find a pair and the person'],
    ['p', 'appears big on the screen – say their name out loud!'],
    ['h', 'Players and controls'],
    ['p', '1 to 4 players take turns, and one remote is enough: just pass it on.'],
    ['p', 'Arrows move, OK turns a card, Back pauses. On a phone or tablet, tap a card.'],
  ];
  const Help = {
    input(src, a, down) { if (down && screenT > 15) { A.sfx('back'); go(Title); } },
    tap() { if (screenT > 15) go(Title); },
    render() {
      background();
      L.fillRR(ctx, 220, 110, W - 440, 820, 44, C.card, 0.08);
      let y = 210;
      for (const [k, s] of HELP) {
        if (k === 'h') { y += 30; T(s, 300, y, { size: 48, weight: 700 }); y += 70; } else { T(s, 300, y, { size: 32, color: C.soft }); y += 52; }
      }
      T('Press any button', W / 2, 1010, { size: 28, color: C.faint, align: 'center' });
    },
  };

  // ---------------- input ----------------
  I.onAction = (src, a, down) => { A.unlock(); if (screen && screen.input) screen.input(src, a, down); };
  function toLogical(e) {
    const r = view.getBoundingClientRect(), k = view.width / r.width;
    return [((e.clientX - r.left) * k - offX) / scale, ((e.clientY - r.top) * k - offY) / scale];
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
  function loop(now) {
    acc += Math.min(250, now - last);
    last = now;
    I.poll();
    while (acc >= STEP) {
      acc -= STEP; screenT++;
      if (screen.update) screen.update();
      if (app.toast && app.toast.t > 0) app.toast.t--;
      updateParts();
    }
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.fillStyle = C.bg; ctx.fillRect(0, 0, view.width, view.height);
    ctx.setTransform(scale, 0, 0, scale, offX, offY);
    screen.render();
    if (screen !== Play) drawToast();
    requestAnimationFrame(loop);
  }

  // test hook (used by the automated smoke test only)
  JD.debug = {
    app, g, go, settings, startGame, screens: { Title, Setup, Play, Unlock, Help },
    get screen() { return screen; }, get stats() { return stats; },
    cardCss(i) { const r = cardRect(i), b = view.getBoundingClientRect(), k = b.width / view.width; return { x: (offX + (r.x + r.w / 2) * scale) * k, y: (offY + (r.y + r.h / 2) * scale) * k }; },
  };

  go(Title);
  if (I.native) A.unlock();
  // A version with photos that this TV cannot open yet: ask for the code straight away.
  PH.load().then(() => { if (PH.state === 'locked' && screen === Title) go(Unlock); });
  requestAnimationFrame(loop);
})(window.JD = window.JD || {});
