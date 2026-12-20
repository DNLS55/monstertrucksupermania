/* Family Pairs – original chiptune music and sound effects, synthesised live with Web Audio. */
(function (JD) {
  'use strict';

  const A = JD.Audio = { ctx: null, mode: 'all', tempo: 1, songName: null, wanted: null };
  let master, musicBus, sfxBus, noiseBuf, pulse25, pulse12, timer = null, nextTime = 0, step = 0;

  // ---- original tunes (8th-note steps; '.' rest, '-' hold) ----
  const GAME_LEAD = [
    'G4 . B4 D5 . B4 . G4', 'A4 . C5 E5 . D5 . .', 'B4 . D5 G5 . F#5 . E5', 'D5 . B4 . A4 . . .',
    'G4 . B4 D5 . B4 . G4', 'A4 . C5 E5 . G5 . F#5', 'E5 . C5 . A4 . F#4 .', 'G4 - - - . . . .',
    'E5 . E5 D5 . C5 . B4', 'C5 . E5 . A4 . . .', 'D5 . D5 C5 . B4 . A4', 'B4 . D5 . G4 . . .',
    'E5 . G5 . F#5 . E5 .', 'D5 . B4 . G4 . B4 .', 'A4 . C5 . F#5 . A5 .', 'G5 - - - . . . .',
  ];
  const GAME_ROOTS = ['G', 'A', 'G', 'D', 'G', 'A', 'D', 'G', 'C', 'A', 'D', 'G', 'C', 'G', 'D', 'G'];
  const GAME_DRUMS = 'K . H . S . H H';
  const GAME_FILL = 'K . S . S S S S';

  const TITLE_LEAD = [
    'D5 . . B4 G4 . B4 .', 'C5 . . A4 F#4 . A4 .', 'B4 . D5 . G5 . D5 .', 'C5 - - - . . . .',
    'D5 . . B4 G4 . B4 .', 'C5 . . A4 F#4 . D5 .', 'E5 . D5 . C5 . A4 .', 'G4 - - - . . . .',
  ];
  const TITLE_ROOTS = ['G', 'D', 'G', 'C', 'G', 'D', 'C', 'G'];
  const TITLE_DRUMS = 'K . H . S . H .';

  const JINGLES = {
    match: { bpm: 420, notes: 'G5 B5 D6 G6 - -' },
    family: { bpm: 360, notes: 'C5 E5 G5 C6 E6 - G6 - -' },
    miss: { bpm: 260, notes: 'E4 C4 - -' },
    win: { bpm: 240, notes: 'C5 E5 G5 C6 - G5 C6 - - -' },
    ready: { bpm: 200, notes: 'G5 C6 - -' },
  };

  function tokens(bars) { return bars.join(' ').trim().split(/\s+/); }
  function parseTrack(toks) {
    const ev = new Array(toks.length).fill(null);
    for (let i = 0; i < toks.length; i++) {
      const t = toks[i];
      if (t === '.' || t === '-') continue;
      let len = 1;
      while (toks[i + len] === '-') len++;
      ev[i] = { n: t, len };
    }
    return ev;
  }
  function bassBars(roots, pattern) {
    const p = pattern.split(' ');
    const out = [];
    for (const r of roots) for (const t of p) out.push(t === 'R' ? r + '2' : t === 'O' ? r + '3' : t);
    return out;
  }
  function drumBars(n, pattern, fill) {
    let out = [];
    for (let i = 0; i < n; i++) out = out.concat(((i % 8 === 7 && fill) ? fill : pattern).split(' '));
    return out;
  }

  const SONGS = {
    game: {
      bpm: 116,
      lead: parseTrack(tokens(GAME_LEAD)),
      bass: parseTrack(bassBars(GAME_ROOTS, 'R . O . R R O .')),
      drums: drumBars(16, GAME_DRUMS, GAME_FILL),
      leadVol: 0.08,
    },
    title: {
      bpm: 100,
      lead: parseTrack(tokens(TITLE_LEAD)),
      bass: parseTrack(bassBars(TITLE_ROOTS, 'R . . R O . R .')),
      drums: drumBars(8, TITLE_DRUMS, null),
      leadVol: 0.09,
    },
  };

  const NOTE = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };
  function freq(n) {
    const m = /^([A-G])(#|b)?(\d)$/.exec(n);
    const midi = (+m[3] + 1) * 12 + NOTE[m[1]] + (m[2] === '#' ? 1 : m[2] === 'b' ? -1 : 0);
    return 440 * Math.pow(2, (midi - 69) / 12);
  }

  function makePulse(c, duty) {
    const n = 32, re = new Float32Array(n), im = new Float32Array(n);
    for (let i = 1; i < n; i++) re[i] = (2 * Math.sin(Math.PI * i * duty)) / (Math.PI * i);
    return c.createPeriodicWave(re, im);
  }

  function init() {
    if (A.ctx) return true;
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!AC) return false;
    try { A.ctx = new AC(); } catch (e) { return false; }
    const c = A.ctx;
    master = c.createGain(); master.gain.value = 0.7; master.connect(c.destination);
    musicBus = c.createGain(); musicBus.connect(master);
    sfxBus = c.createGain(); sfxBus.connect(master);
    noiseBuf = c.createBuffer(1, c.sampleRate, c.sampleRate);
    const d = noiseBuf.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    pulse25 = makePulse(c, 0.25);
    pulse12 = makePulse(c, 0.125);
    applyMode();
    return true;
  }

  function applyMode() {
    if (!A.ctx) return;
    musicBus.gain.value = A.mode === 'all' ? 0.55 : 0;
    sfxBus.gain.value = A.mode === 'off' ? 0 : 0.8;
  }

  function tone(dest, wave, f, t, dur, vol, o) {
    o = o || {};
    const c = A.ctx;
    const osc = c.createOscillator();
    // soft, round tones only: no chiptune pulse or square waves
    if (typeof wave !== 'string' || wave === 'square' || wave === 'sawtooth') wave = 'sine';
    if (typeof wave === 'string') osc.type = wave; else osc.setPeriodicWave(wave);
    osc.frequency.setValueAtTime(f, t);
    if (o.to) osc.frequency.exponentialRampToValueAtTime(o.to, t + (o.slide || dur));
    const g = c.createGain();
    const a = o.a || 0.012, r = Math.min(o.r || 0.08, dur / 2);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vol, t + a);
    g.gain.setValueAtTime(vol, t + Math.max(a, dur - r));
    g.gain.linearRampToValueAtTime(0.0001, t + dur);
    let node = osc;
    if (o.lp) {
      const f2 = c.createBiquadFilter(); f2.type = 'lowpass'; f2.frequency.value = o.lp;
      osc.connect(f2); node = f2;
    }
    node.connect(g); g.connect(dest);
    osc.start(t); osc.stop(t + dur + 0.03);
  }

  function noise(dest, t, dur, vol, type, f, q) {
    const c = A.ctx;
    const s = c.createBufferSource(); s.buffer = noiseBuf;
    const fl = c.createBiquadFilter(); fl.type = type; fl.frequency.value = f; fl.Q.value = q || 1;
    const g = c.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(fl); fl.connect(g); g.connect(dest);
    s.start(t, Math.random() * 0.5); s.stop(t + dur + 0.03);
  }

  function stepDur() { return 60 / (A.song.bpm * A.tempo) / 2; }

  function scheduleStep(s, t) {
    const so = A.song, sd = stepDur();
    const L = so.lead[s % so.lead.length];
    if (L) {
      tone(musicBus, 'sine', freq(L.n), t, L.len * sd * 0.9, so.leadVol * 1.3, { r: 0.2 });
      tone(musicBus, 'triangle', freq(L.n) * 2, t, Math.min(0.18, L.len * sd * 0.5), so.leadVol * 0.18);
    }
    const B = so.bass[s % so.bass.length];
    if (B) tone(musicBus, 'sine', freq(B.n), t, B.len * sd * 0.85, 0.3, { r: 0.12 });
    const D = so.drums[s % so.drums.length];
    if (D === 'K') tone(musicBus, 'sine', 120, t, 0.12, 0.3, { to: 50, slide: 0.1 });
    else if (D === 'S') noise(musicBus, t, 0.07, 0.05, 'highpass', 5000);
    else if (D === 'H') noise(musicBus, t, 0.03, 0.025, 'highpass', 8000);
  }

  function tick() {
    const c = A.ctx;
    if (!c || !A.song) return;
    if (nextTime < c.currentTime - 0.2) nextTime = c.currentTime + 0.05;
    while (nextTime < c.currentTime + 0.15) {
      scheduleStep(step, nextTime);
      nextTime += stepDur();
      step++;
    }
  }

  A.setMode = function (m) { A.mode = m; applyMode(); };

  A.unlock = function () {
    if (!init()) return;
    if (A.ctx.state === 'suspended') A.ctx.resume();
    if (A.wanted !== null && A.wanted !== A.songName) A.playSong(A.wanted);
  };

  A.suspend = function () { if (A.ctx && A.ctx.state === 'running') A.ctx.suspend(); };
  A.resume = function () { if (A.ctx && A.ctx.state === 'suspended') A.ctx.resume(); };

  A.playSong = function (name) {
    A.wanted = name;
    if (!A.ctx) return;
    if (A.songName === name) return;
    A.songName = name;
    A.song = name ? SONGS[name] : null;
    A.tempo = 1;
    step = 0;
    nextTime = A.ctx.currentTime + 0.08;
    if (!timer) timer = setInterval(tick, 25);
  };

  A.setTempo = function (f) { A.tempo = f; };

  A.jingle = function (name) {
    if (!A.ctx || A.mode === 'off') return;
    const j = JINGLES[name];
    const toks = j.notes.split(' ');
    const ev = parseTrack(toks);
    const sd = 60 / j.bpm, t0 = A.ctx.currentTime + 0.02;
    ev.forEach((e, i) => {
      if (!e) return;
      tone(sfxBus, 'sine', freq(e.n), t0 + i * sd, e.len * sd * 0.95, 0.16, { r: 0.15 });
      tone(sfxBus, 'triangle', freq(e.n) * 2, t0 + i * sd, Math.min(0.2, e.len * sd * 0.6), 0.03);
    });
    const total = toks.length * sd;
    musicBus.gain.cancelScheduledValues(t0);
    if (A.mode === 'all') {
      musicBus.gain.setValueAtTime(0.15, t0);
      musicBus.gain.setValueAtTime(0.15, t0 + total);
      musicBus.gain.linearRampToValueAtTime(0.55, t0 + total + 0.3);
    }
  };

  A.sfx = function (name, arg) {
    if (!A.ctx || A.mode === 'off' || A.ctx.state !== 'running') return;
    const t = A.ctx.currentTime + 0.005, b = sfxBus;
    switch (name) {
      case 'flip': noise(b, t, 0.08, 0.05, 'bandpass', 1400, 0.8); tone(b, 'sine', 520, t, 0.1, 0.08, { to: 780 }); break;
      case 'nope': tone(b, 'sine', 220, t, 0.12, 0.08, { to: 180 }); break;
      case 'turn': tone(b, pulse25, 523, t, 0.06, 0.07); tone(b, pulse25, 784, t + 0.07, 0.08, 0.07); break;
      case 'menu': tone(b, pulse25, 880, t, 0.04, 0.07); break;
      case 'select': tone(b, pulse25, 660, t, 0.05, 0.08); tone(b, pulse25, 990, t + 0.05, 0.08, 0.08); break;
      case 'back': tone(b, pulse25, 660, t, 0.05, 0.07); tone(b, pulse25, 440, t + 0.05, 0.08, 0.07); break;
      case 'letter': tone(b, pulse12, 1200, t, 0.03, 0.06); break;
      case 'pause': tone(b, pulse25, 500, t, 0.06, 0.08); tone(b, pulse25, 375, t + 0.07, 0.1, 0.08); break;
      default: break;
    }
  };
})(window.JD = window.JD || {});
