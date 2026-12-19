// Web Audio, all synthesised (no sound files):
// - synthwave with a hint of Thailand: drums with a gated-reverb snare, rolling sidechained bass,
//   detuned pads, an arpeggio through a tempo delay, a synth lead, a ranat (Thai xylophone) playing
//   pentatonic lines with its trademark tremolo, and soft ching cymbals on the off-beats
// - an engine (or hooves, or feet) for each human player's ride
// - sound effects
//
// Smooth playback on TV chips: each song is rendered once, in the background, into a looping buffer
// (an OfflineAudioContext), so the live audio thread only plays one buffer instead of thousands of
// notes. Until the buffer is ready the song is scheduled live, then it hands over on a step boundary.
// A watchdog resumes or rebuilds the audio if the TV suspends or stalls it.
let ctx, master, comp, musicGain, sfxGain, engineGain, noiseBuf, verbSend, live;
const engines = [];
let engineKinds = [], engineN = 0;
let musicOn = true, musicTimer = null;

export function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'playback' }); } catch { try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; } }
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.2;
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(comp); comp.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.34; musicGain.connect(master);
  sfxGain = ctx.createGain(); sfxGain.gain.value = 0.6; sfxGain.connect(master);
  engineGain = ctx.createGain(); engineGain.gain.value = 1; engineGain.connect(master);
  makeNoise(ctx.sampleRate);
  // a small hall for the sound effects (the music has its own effects inside its bus)
  const reverb = ctx.createConvolver(); reverb.buffer = impulse(1.6, 2.6);
  const verbOut = ctx.createGain(); verbOut.gain.value = 0.4; reverb.connect(verbOut); verbOut.connect(master);
  verbSend = ctx.createGain(); verbSend.connect(reverb);
  live = null;
  startWatchdog();
}

function makeNoise(sr) {
  if (noiseBuf) return;
  noiseBuf = new AudioBuffer({ numberOfChannels: 1, length: sr * 2, sampleRate: sr });
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}
// AudioBuffers are not tied to a context, so the impulses are made once and shared
const IMPULSES = {};
function impulse(seconds, decay, sr = ctx.sampleRate) {
  const key = seconds + ':' + decay + ':' + sr;
  if (IMPULSES[key]) return IMPULSES[key];
  const len = Math.floor(sr * seconds), b = new AudioBuffer({ numberOfChannels: 2, length: len, sampleRate: sr });
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return (IMPULSES[key] = b);
}

// tone() and noise() play into any node of any context (live or offline)
function tone(freq, t0, dur, type = 'square', vol = 0.2, dest = sfxGain, slide = 0) {
  const ac = dest.context, o = ac.createOscillator(), g = ac.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05);
  return g;
}
function noise(t0, dur, vol = 0.2, filt = 2000, type = 'bandpass', dest = sfxGain, sweep = 0, q = 1) {
  const ac = dest.context, s = ac.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ac.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(filt, t0); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t0 + dur);
  const g = ac.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
  return g;
}
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

// ---------------------------------------------------------------- watchdog
// Android TV can suspend the audio when focus changes, and some chips stall the audio thread.
let wdTimer = null, wdCT = -1, wdStalls = 0;
function startWatchdog() {
  if (wdTimer) return;
  wdTimer = setInterval(() => {
    if (!ctx || document.hidden) return;
    if (ctx.state === 'suspended' || ctx.state === 'interrupted') { ctx.resume().catch(() => {}); return; }
    if (ctx.state !== 'running') return;
    const ct = ctx.currentTime;
    wdStalls = ct - wdCT < 0.05 ? wdStalls + 1 : 0; wdCT = ct;
    if (wdStalls >= 3) rebuildAudio(); // the clock has not moved for 3 s: start the audio afresh
  }, 1000);
  const wake = () => { if (ctx && ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {}); };
  document.addEventListener('visibilitychange', () => { if (!document.hidden) wake(); });
  for (const ev of ['keydown', 'pointerdown', 'touchstart']) window.addEventListener(ev, wake, true);
  window.addEventListener('focus', wake);
}
function rebuildAudio() {
  const name = songName, on = musicOn;
  stopMusic(true);
  for (const e of engines) try { stopEngine(e); } catch { /* old context */ }
  engines.length = 0;
  try { ctx.close(); } catch { /* already closed */ }
  ctx = null; wdStalls = 0; wdCT = -1;
  initAudio();
  setEngines(engineN, engineKinds);
  if (on && name) music(true, name);
}

// ---------------------------------------------------------------- sound effects
export function sfx(type, n) {
  if (!ctx) return; const t = ctx.currentTime;
  const shine = (g, amt = 0.4) => { const s = ctx.createGain(); s.gain.value = amt; g.connect(s); s.connect(verbSend); };
  switch (type) {
    case 'count': shine(tone(n === 0 ? 880 : 440, t, n === 0 ? 0.7 : 0.3, 'sawtooth', 0.12)); tone(n === 0 ? 1760 : 880, t, 0.2, 'square', 0.04); break;
    case 'go': [523, 659, 784, 1046].forEach((f) => shine(tone(f, t, 0.9, 'sawtooth', 0.07))); break;
    case 'box': for (let i = 0; i < 6; i++) shine(tone(700 + i * 120, t + i * 0.05, 0.12, 'triangle', 0.1), 0.3); break;
    case 'gotItem': shine(tone(1046, t, 0.14, 'square', 0.1)); shine(tone(1568, t + 0.08, 0.3, 'square', 0.1)); break;
    case 'boost': noise(t, 0.7, 0.35, 400, 'lowpass', sfxGain, 4000); tone(180, t, 0.6, 'sawtooth', 0.1, sfxGain, 3.5); break;
    case 'chilli': // a fiery whoosh with a rising roar
      noise(t, 1.1, 0.45, 300, 'lowpass', sfxGain, 5000); tone(140, t, 0.9, 'sawtooth', 0.12, sfxGain, 4.5); tone(70, t, 0.9, 'square', 0.08, sfxGain, 3);
      [880, 1109, 1319].forEach((f, i) => shine(tone(f, t + 0.05 + i * 0.06, 0.25, 'square', 0.06))); break;
    case 'stink': // a wobbly, disgusted "bleurgh"
      { const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), l = ctx.createOscillator(), lg = ctx.createGain(); o.type = 'sawtooth';
        o.frequency.setValueAtTime(240, t); o.frequency.exponentialRampToValueAtTime(110, t + 0.8); l.frequency.value = 11; lg.gain.value = 30; l.connect(lg); lg.connect(o.frequency);
        f.type = 'bandpass'; f.frequency.value = 700; f.Q.value = 2; g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.25, t + 0.05); g.gain.exponentialRampToValueAtTime(0.001, t + 0.9);
        o.connect(f); f.connect(g); g.connect(sfxGain); o.start(t); o.stop(t + 0.95); l.start(t); l.stop(t + 0.95); }
      break;
    case 'splat': noise(t, 0.5, 0.35, 500, 'lowpass', sfxGain, 150); tone(90, t, 0.35, 'sine', 0.25, sfxGain, 0.5); noise(t + 0.05, 1.2, 0.12, 1200, 'bandpass', sfxGain, 400, 0.7); break;
    case 'turbo': for (let i = 0; i < 3; i++) shine(tone(520 * (1 + i * 0.25), t + i * 0.1, 0.12, 'square', 0.12)); noise(t, 1.2, 0.3, 300, 'lowpass', sfxGain, 3000); break;
    case 'horn': for (const k of [0, 0.4]) { tone(440, t + k, 0.35, 'sawtooth', 0.18); tone(554, t + k, 0.35, 'sawtooth', 0.13); } break;
    case 'trumpet': { // elephant
      const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'sawtooth';
      o.frequency.setValueAtTime(320, t); o.frequency.exponentialRampToValueAtTime(760, t + 0.25); o.frequency.exponentialRampToValueAtTime(620, t + 0.9);
      f.type = 'bandpass'; f.Q.value = 3; f.frequency.setValueAtTime(900, t); f.frequency.linearRampToValueAtTime(1600, t + 0.3);
      g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.35, t + 0.06); g.gain.exponentialRampToValueAtTime(0.001, t + 1.0);
      o.connect(f); f.connect(g); g.connect(sfxGain); shine(g, 0.5); o.start(t); o.stop(t + 1.05); break;
    }
    case 'neigh': for (let i = 0; i < 6; i++) tone(900 - i * 60, t + i * 0.07, 0.09, 'sawtooth', 0.08, sfxGain, 1.3); break;
    case 'throw': noise(t, 0.22, 0.25, 1500, 'bandpass', sfxGain, 500); break;
    case 'drop': tone(180, t, 0.2, 'sine', 0.3, sfxGain, 0.5); break;
    case 'hit': tone(600, t, 0.5, 'square', 0.13, sfxGain, 0.25); noise(t, 0.35, 0.3, 900); break;
    case 'bump': noise(t, 0.12, 0.25, 300, 'lowpass'); break;
    case 'lap': [784, 988, 1175].forEach((f, i) => shine(tone(f, t + i * 0.1, 0.22, 'square', 0.09))); break;
    case 'finalLap': [659, 784, 988, 1319].forEach((f, i) => shine(tone(f, t + i * 0.12, 0.3, 'sawtooth', 0.09))); break;
    case 'finish': [523, 659, 784, 1046, 784, 1046, 1318].forEach((f, i) => shine(tone(f, t + i * 0.13, 0.4, 'sawtooth', 0.08))); break;
    case 'fanfare': { // drum roll, then a brass-style victory fanfare with cymbal
      for (let i = 0; i < 22; i++) noise(t + i * 0.045, 0.06, 0.05 + i * 0.006, 260, 'lowpass', sfxGain, 260);
      const T0 = t + 1.05, N = [[523, 0, 0.18], [523, 0.2, 0.18], [523, 0.4, 0.18], [659, 0.6, 0.55], [523, 1.2, 0.22], [659, 1.45, 0.22], [784, 1.7, 1.2]];
      for (const [f, d, l] of N) for (const [m, v] of [[1, 0.09], [1.5, 0.04], [2, 0.03]]) shine(tone(f * m, T0 + d, l, 'sawtooth', v), 0.5);
      for (const f of [262, 330, 392]) tone(f, T0 + 1.7, 1.4, 'triangle', 0.08);
      noise(T0 + 1.7, 1.6, 0.18, 6000, 'highpass', sfxGain, 3000, 0.9); noise(T0, 0.25, 0.3, 120, 'lowpass', sfxGain, 120); noise(T0 + 1.7, 0.4, 0.35, 120, 'lowpass', sfxGain, 120);
      break;
    }
    case 'menu': tone(660, t, 0.06, 'triangle', 0.1); break;
    case 'ok': shine(tone(880, t, 0.08, 'square', 0.07), 0.25); tone(1320, t + 0.06, 0.12, 'triangle', 0.1); break;
    case 'back': tone(440, t, 0.12, 'triangle', 0.1, sfxGain, 0.6); break;
    case 'drift': noise(t, 0.15, 0.08, 3000, 'highpass'); break;
  }
}

// ---------------------------------------------------------------- engines
// Continuous voices (two oscillators through a filter, optional putt-putt tremolo) for motors,
// and footstep / clip-clop / rattle triggers for animals and carts.
const VOICES = {
  kart: { w1: 'sawtooth', w2: 'square', base: 55, k: 4.2, det: -1193, fl: 400, fk: 40, vol: 0.045 },
  tuktuk: { w1: 'square', w2: 'sawtooth', base: 36, k: 2.4, det: -1195, fl: 520, fk: 26, vol: 0.055, am: 0.5 },
  electric: { w1: 'triangle', w2: 'sine', base: 170, k: 24, det: 1205, fl: 2600, fk: 60, vol: 0.026 },
  car: { w1: 'sawtooth', w2: 'sine', base: 42, k: 3.1, det: -1200, fl: 320, fk: 26, vol: 0.05 },
  truck: { w1: 'sawtooth', w2: 'square', base: 30, k: 2.1, det: -1196, fl: 260, fk: 17, vol: 0.055, am: 0.55 },
  bike: { w1: 'sawtooth', w2: 'square', base: 72, k: 6.2, det: -1188, fl: 700, fk: 62, vol: 0.04 },
  elephant: { steps: 'stomp', base: 30, k: 0.3, fl: 120, fk: 2, vol: 0.012, w1: 'sine', w2: 'sine', det: 0 },
  horse: { steps: 'gallop', base: 30, k: 0.3, fl: 120, fk: 2, vol: 0.0, w1: 'sine', w2: 'sine', det: 0 },
  cart: { steps: 'rattle', base: 26, k: 1.5, fl: 180, fk: 8, vol: 0.02, w1: 'triangle', w2: 'sine', det: 7 },
};
export function setEngines(n, kinds = []) {
  engineN = n; engineKinds = kinds;
  if (!ctx) return;
  for (let i = 0; i < Math.max(n, engines.length); i++) {
    const kind = VOICES[kinds[i]] ? kinds[i] : 'kart';
    if (i < n && (!engines[i] || engines[i].kind !== kind)) {
      if (engines[i]) stopEngine(engines[i]);
      engines[i] = makeEngine(kind);
    }
    if (i >= n && engines[i]) engines[i].g.gain.setTargetAtTime(0, ctx.currentTime, 0.1);
  }
}
function makeEngine(kind) {
  const v = VOICES[kind];
  const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(), am = ctx.createGain();
  o1.type = v.w1; o2.type = v.w2; o2.detune.value = v.det; f.type = 'lowpass'; f.frequency.value = v.fl; g.gain.value = 0; am.gain.value = 1;
  o1.connect(f); o2.connect(f); f.connect(am); am.connect(g); g.connect(engineGain); o1.start(); o2.start();
  let lfo = null;
  if (v.am) { lfo = ctx.createOscillator(); lfo.type = 'square'; const lg = ctx.createGain(); lg.gain.value = v.am; am.gain.value = 1 - v.am; lfo.connect(lg); lg.connect(am.gain); lfo.frequency.value = 12; lfo.start(); }
  return { kind, v, o1, o2, f, g, lfo, phase: 0, last: 0 };
}
function stopEngine(e) { const t = ctx.currentTime; e.g.gain.setTargetAtTime(0, t, 0.05); for (const o of [e.o1, e.o2, e.lfo]) if (o) o.stop(t + 0.3); }

export function engine(i, speed, boost, active) {
  if (!ctx || !engines[i]) return; const e = engines[i], v = e.v, t = ctx.currentTime;
  const sp = Math.abs(speed);
  const f = v.base + sp * v.k + (boost ? v.base * 0.7 : 0);
  e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f, t, 0.05);
  e.f.frequency.setTargetAtTime(v.fl + sp * v.fk, t, 0.05);
  if (e.lfo) e.lfo.frequency.setTargetAtTime(8 + sp * 1.1, t, 0.05);
  const share = 1 / Math.max(1, engines.length * 0.6);
  e.g.gain.setTargetAtTime(active ? v.vol * share : 0, t, 0.08);
  // footsteps and rattles
  if (!v.steps || !active) { e.last = t; return; }
  const dt = Math.min(0.1, t - e.last); e.last = t;
  const rate = v.steps === 'stomp' ? 0.6 + sp * 0.045 : v.steps === 'gallop' ? 0.9 + sp * 0.07 : 2 + sp * 0.5; // cycles per second
  if (sp < 1.5) return;
  const before = e.phase; e.phase += dt * rate;
  const vol = 0.9 * share;
  if (Math.floor(e.phase) !== Math.floor(before)) {
    if (v.steps === 'stomp') { tone(60, t, 0.25, 'sine', 0.45 * vol, engineGain, 0.5); noise(t, 0.18, 0.25 * vol, 140, 'lowpass', engineGain); }
    else if (v.steps === 'gallop') { for (const [k, a] of [[0, 1], [0.09, 0.8], [0.2, 1.1]]) { noise(t + k / (rate * 0.9), 0.05, 0.22 * a * vol, 2300, 'bandpass', engineGain, 0, 4); tone(780, t + k / (rate * 0.9), 0.04, 'triangle', 0.06 * vol, engineGain, 0.7); } }
    else { noise(t, 0.04, 0.12 * vol, 1400 + Math.random() * 1600, 'bandpass', engineGain, 0, 6); if (Math.random() < 0.08) tone(2093, t, 0.3, 'sine', 0.05 * vol, engineGain); }
  }
}

// ---------------------------------------------------------------- music
const SONGS = {
  // "Neon Sukhumvit": A minor, i–VI–III–VII, driving
  race: {
    bpm: 124, scale: [9, 0, 2, 4, 7], // A minor pentatonic, close to the Thai five-note modes
    chords: [[57, 60, 64, 69], [53, 57, 60, 65], [55, 60, 64, 67], [55, 59, 62, 67]],
    chords2: [[50, 53, 57, 62], [53, 57, 60, 65], [52, 55, 60, 64], [55, 59, 62, 67]],
    bass: [33, 29, 36, 31], bass2: [26, 29, 28, 31],
    lead: [
      [[0, 76, 3], [3, 79, 3], [6, 81, 2], [8, 79, 2], [10, 76, 2], [12, 74, 4]],
      [[0, 72, 2], [2, 74, 2], [4, 76, 4], [8, 74, 2], [10, 72, 2], [12, 69, 4]],
      [[0, 81, 2], [2, 84, 4], [6, 81, 2], [8, 79, 4], [12, 76, 4]],
      [[0, 79, 3], [3, 76, 3], [6, 74, 2], [8, 72, 2], [10, 74, 2], [12, 76, 4]],
    ],
    form: ['A', 'B', 'B', 'D', 'A', 'B2', 'B2', 'D'],
  },
  // "Chao Phraya Moon": F minor, slower and dreamy, for the menus
  menu: {
    bpm: 96, scale: [5, 8, 10, 0, 3], // F minor pentatonic
    chords: [[53, 56, 60, 65], [49, 53, 56, 61], [51, 56, 60, 63], [51, 55, 58, 63]],
    chords2: [[53, 56, 60, 65], [49, 53, 56, 61], [48, 51, 56, 60], [51, 55, 58, 63]],
    bass: [29, 25, 32, 27], bass2: [29, 25, 32, 27],
    lead: [
      [[0, 77, 4], [4, 75, 2], [6, 72, 2], [8, 70, 6]],
      [[0, 68, 2], [2, 70, 2], [4, 72, 6], [10, 75, 2], [12, 72, 4]],
      [[0, 80, 4], [4, 77, 4], [8, 75, 2], [10, 77, 2], [12, 72, 4]],
      [[0, 70, 3], [3, 72, 3], [6, 68, 2], [8, 65, 8]],
    ],
    form: ['I', 'A', 'B', 'A', 'B', 'D'],
  },
};
// ranat running lines for the A sections: steps through the five-note scale, eight quavers a bar
const RANAT = [[0, 1, 2, 3, 2, 1, 0, 1], [2, 1, 0, -1, 0, 1, 2, 4], [0, 0, 1, 2, 4, 2, 1, 0], [4, 3, 2, 1, 0, 1, 0, -1]];
for (const S of Object.values(SONGS)) {
  S.notes = []; for (let m = 55; m <= 100; m++) if (S.scale.includes(m % 12)) S.notes.push(m);
  S.steps = S.form.length * 64; // four bars of sixteen steps per section
}

let song, songName = '', stepIdx = 0, nextT = 0, loop = null;
// ready-made loops: { buf, start } – the song's loop runs from start to start + its length
const rendered = {};
let renderChain = Promise.resolve(), filesTried = false;
const songLength = (S) => S.steps * 60 / S.bpm / 4;

// The songs ship pre-rendered (tools/render-music.cjs) with half a second of the loop's end before
// it and of its start after it, so the loop points sit inside real music: the loop stays seamless
// even if a decoder adds a little delay. Opus where it plays, AAC otherwise (Safari, older Macs).
export const MUSIC_PAD = 0.5;
function loadFiles() {
  if (filesTried || !ctx) return; filesTried = true;
  const opus = (() => { try { return new Audio().canPlayType('audio/ogg; codecs=opus') !== ''; } catch { return false; } })();
  const exts = opus ? ['ogg', 'm4a', 'mp4'] : ['m4a', 'mp4', 'ogg']; // .mp4 is the same AAC file where .m4a cannot be served
  const levels = fetch('music/music.json').then((r) => r.json()).catch(() => ({}));
  for (const name of Object.keys(SONGS)) {
    (async () => {
      for (const ext of exts) {
        try {
          const r = await fetch(`music/${name}.${ext}`); if (!r.ok) continue;
          const buf = await ctx.decodeAudioData(await r.arrayBuffer());
          if (buf.duration < songLength(SONGS[name]) + MUSIC_PAD) continue;
          if (!rendered[name]) rendered[name] = { buf, start: MUSIC_PAD, gain: ((await levels)[name] || {}).gain || 1 };
          if (songName === name && musicTimer) handOver();
          return;
        } catch { /* try the next format */ }
      }
      // no file could be played: render it here instead
      ensureRendered(name).then((b) => { if (b && songName === name && musicTimer) handOver(); });
    })();
  }
}

export function music(on, which = 'menu') {
  musicOn = on;
  const name = typeof which === 'number' ? (which >= 136 ? 'race' : 'menu') : which;
  if (!ctx) return;
  loadFiles();
  if (!on) { stopMusic(); return; }
  if ((musicTimer || loop) && name === songName) return; // keep playing the same song
  stopMusic();
  song = SONGS[name]; songName = name;
  const t0 = ctx.currentTime + 0.3;
  if (rendered[name]) startLoop(name, t0, 0);
  else { // play it live until the ready-made loop is decoded
    live = makeBus(ctx, musicGain, song); stepIdx = 0; nextT = t0;
    musicTimer = setInterval(schedule, 25);
  }
}

function stopMusic(hard) {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  songName = '';
  if (!ctx) return;
  const t = ctx.currentTime;
  if (loop) { const { src, g } = loop; loop = null; if (!hard) { g.gain.setValueAtTime(g.gain.value, t); g.gain.linearRampToValueAtTime(0, t + 0.15); } try { src.stop(t + (hard ? 0 : 0.2)); } catch { /* stopped */ } }
  if (live) { const old = live; live = null; if (!hard) { old.out.gain.setValueAtTime(1, t); old.out.gain.linearRampToValueAtTime(0, t + 0.15); } setTimeout(() => { try { old.out.disconnect(); } catch { /* gone */ } }, 400); }
}

function startLoop(name, when, offset) {
  const { buf, start } = rendered[name], L = songLength(SONGS[name]), now = ctx.currentTime;
  if (when < now) { offset += now - when; when = now; }
  const src = ctx.createBufferSource(), g = ctx.createGain();
  src.buffer = buf; src.loop = true; src.loopStart = start; src.loopEnd = start + L; g.gain.value = rendered[name].gain || 1;
  src.connect(g); g.connect(musicGain);
  src.start(when, start + (offset % L));
  loop = { src, g };
}
// the loop is ready: carry on from exactly where the live scheduler got to
function handOver() {
  if (!musicTimer || !live) return;
  clearInterval(musicTimer); musicTimer = null;
  startLoop(songName, nextT, stepIdx * (60 / song.bpm / 4));
  const old = live; live = null; // the notes already scheduled live ring out, then the live bus goes
  setTimeout(() => { try { old.out.disconnect(); } catch { /* gone */ } }, 5000);
}

function stepInfo(S, i) {
  const step = i % 16, bar = Math.floor(i / 16);
  const si = Math.floor(bar / 4) % S.form.length, sec = S.form[si], barIn = bar % 4;
  return [step, barIn, sec, barIn === 3 && step >= 12 && S.form[(si + 1) % S.form.length] !== sec];
}
function schedule() {
  if (!ctx || !song || !live) return;
  const s16 = 60 / song.bpm / 4;
  while (nextT < ctx.currentTime + 0.2) {
    const [step, barIn, sec, fill] = stepInfo(song, stepIdx);
    playStep(live, song, songName, nextT, step, barIn, sec, s16, fill);
    nextT += s16; stepIdx++;
  }
}

function ensureRendered(name) {
  if (rendered[name]) return Promise.resolve(rendered[name]);
  if (!window.OfflineAudioContext || !ctx) return Promise.resolve(null);
  renderChain = renderChain.then(async () => rendered[name] || (rendered[name] = { buf: await renderLoop(name, ctx.sampleRate), start: 0 })).catch(() => null);
  return renderChain;
}
/** Renders one pass of a song as a seamless loop (exactly one loop long). Also used by tools/render-music.cjs. */
export async function renderLoop(name, sr) {
  makeNoise(sr);
  const S = SONGS[name], s16 = 60 / S.bpm / 4, L = songLength(S), tail = 4;
  const oc = new OfflineAudioContext(2, Math.ceil((L + tail) * sr), sr);
  const B = makeBus(oc, oc.destination, S);
  // Feed the notes in one bar at a time, two bars ahead of the renderer: notes that are set up but
  // not yet playing still cost time on every block, so setting up the whole song at once is slow.
  let next = 0;
  const upTo = (end) => { for (; next < Math.min(end, S.steps); next++) { const [step, barIn, sec, fill] = stepInfo(S, next); playStep(B, S, name, next * s16, step, barIn, sec, s16, fill); } };
  upTo(32);
  const bars = S.steps / 16;
  for (let bar = 1; bar < bars - 1; bar++) oc.suspend(bar * 16 * s16).then(() => { upTo((bar + 2) * 16); oc.resume(); });
  const buf = await oc.startRendering();
  // fold the reverb and delay tails that run past the end back onto the start: a seamless loop
  const n = Math.round(L * sr), out = new AudioBuffer({ numberOfChannels: 2, length: n, sampleRate: sr });
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch), o = out.getChannelData(ch);
    o.set(d.subarray(0, n)); for (let i = n; i < d.length; i++) o[i - n] += d[i];
  }
  return out;
}
export const SONG_NAMES = Object.keys(SONGS);

// the effects one rendering of a song goes through (on the live context, or an offline one)
function makeBus(ac, dest, S) {
  const B = { ac };
  B.out = ac.createGain(); B.out.connect(dest);
  B.duck = ac.createGain(); B.duck.connect(B.out); // pads, bass and arp dip under the kick
  // hall reverb
  const reverb = ac.createConvolver(); reverb.buffer = impulse(2.8, 2.6, ac.sampleRate);
  const vo = ac.createGain(); vo.gain.value = 0.55; reverb.connect(vo); vo.connect(B.out);
  B.verb = ac.createGain(); B.verb.connect(reverb);
  // gated reverb for the 80s snare: a short, dense room whose output is chopped off
  const gverb = ac.createConvolver(); gverb.buffer = impulse(0.9, 0.5, ac.sampleRate);
  B.gate = ac.createGain(); B.gate.gain.value = 0; gverb.connect(B.gate); B.gate.connect(B.out);
  B.gateSend = ac.createGain(); B.gateSend.connect(gverb);
  // dotted-eighth delay for the arp, lead and ranat
  const delay = ac.createDelay(2); delay.delayTime.value = 60 / S.bpm / 4 * 3;
  const fb = ac.createGain(); fb.gain.value = 0.38; const dl = ac.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2600;
  delay.connect(dl); dl.connect(fb); fb.connect(delay); const dOut = ac.createGain(); dOut.gain.value = 0.42; dl.connect(dOut); dOut.connect(B.duck); dOut.connect(B.verb);
  B.delaySend = ac.createGain(); B.delaySend.connect(delay);
  return B;
}

function playStep(B, S, name, t, step, barIn, sec, s16, fill) {
  const alt = sec === 'B2' || sec === 'D';
  const chord = (alt ? S.chords2 : S.chords)[barIn], root = (alt ? S.bass2 : S.bass)[barIn];
  const drums = sec !== 'I' && sec !== 'D', full = sec === 'B' || sec === 'B2', race = name === 'race';
  // pads: one swell per bar
  if (step === 0) for (const n of chord) pad(B, mtof(n), t, s16 * 16, sec === 'I' || sec === 'D' ? 0.05 : 0.04);
  // arpeggio: chord tones over two octaves, sixteenths (eighths in the intro)
  if (sec !== 'I' || step % 2 === 0) {
    const pat = [0, 1, 2, 3, 4, 3, 2, 1], tones = [...chord.map((n) => n + 12), chord[1] + 24];
    pluck(B, mtof(tones[pat[step % 8]]), t, s16 * 1.6, (race ? 0.05 : 0.04) * (sec === 'A' ? 0.7 : 1));
  }
  // bass: rolling sixteenths with an octave jump (synthwave) or eighths for the menu
  if (sec !== 'I' && (race || step % 2 === 0)) {
    const oct = race && step % 4 === 2 ? 12 : 0;
    bassNote(B, mtof(root + 12 + oct), t, s16 * (race ? 0.9 : 1.8), race ? 0.16 : 0.13);
  }
  if (drums && !fill) {
    if (step % 4 === 0 && (race || step % 8 === 0)) kick(B, t);
    if (step === 4 || step === 12) snare(B, t, race ? 0.5 : 0.35);
    if (race ? true : step % 2 === 0) hat(B, t, step % 4 === 2 ? 0.09 : 0.045, step % 4 === 2 && full);
  } else if (sec === 'D' && step % 2 === 0) hat(B, t, 0.035, false);
  if (fill) { // tom fill into the next section
    tom(B, t, [196, 165, 131, 98][step - 12]); if (step === 15) snare(B, t, 0.5);
    if (step === 12) kick(B, t);
  }
  // ching and chap, the little Thai hand cymbals, softly on the off-beats
  if (sec !== 'I') {
    if (step === 6 || step === 14) ching(B, t, race ? 0.06 : 0.05, true);
    else if ((step === 2 || step === 10) && drums) ching(B, t, 0.035, false);
  }
  // the ranat: a running pentatonic line in the A sections...
  if (sec === 'A' && step % 2 === 0) {
    const base = nearest(S.notes, chord[0] + 24), k = base + RANAT[barIn][step / 2];
    const m = S.notes[Math.max(0, Math.min(S.notes.length - 1, k))];
    ranat(B, m, t, step === 14 && barIn === 3 ? s16 * 2 : s16, race ? 0.11 : 0.1);
  }
  const phrase = S.lead[barIn].find((p) => p[0] === step);
  if (phrase) {
    // ...the synth lead in the choruses, doubled an octave up by the ranat...
    if (full) { leadNote(B, phrase[1], t, phrase[2] * s16, sec === 'B2' ? 12 : 0, barIn); ranat(B, phrase[1] + 12, t, phrase[2] * s16, 0.045); }
    // ...and the ranat alone, rolling its long notes, in the breakdowns
    else if (sec === 'D') ranat(B, phrase[1], t, phrase[2] * s16, 0.1);
  }
  if (step === 0 && barIn === 0 && sec !== 'I') crash(B, t, 0.12);
}
function nearest(list, m) { let b = 0; for (let i = 1; i < list.length; i++) if (Math.abs(list[i] - m) < Math.abs(list[b] - m)) b = i; return b; }

function kick(B, t) {
  const ac = B.ac, o = ac.createOscillator(), g = ac.createGain();
  o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
  o.connect(g); g.connect(B.out); o.start(t); o.stop(t + 0.45);
  noise(t, 0.012, 0.25, 3000, 'highpass', B.out);
  B.duck.gain.cancelScheduledValues(t); B.duck.gain.setValueAtTime(0.28, t); B.duck.gain.setTargetAtTime(1, t + 0.03, 0.09); // sidechain pump
}
function snare(B, t, vol) {
  noise(t, 0.2, vol, 1900, 'bandpass', B.out, 900, 0.8);
  tone(190, t, 0.12, 'triangle', vol * 0.5, B.out, 0.7);
  noise(t, 0.18, vol * 1.6, 2500, 'bandpass', B.gateSend, 1200, 0.6);
  B.gate.gain.cancelScheduledValues(t); B.gate.gain.setValueAtTime(1.1, t); B.gate.gain.setValueAtTime(1.1, t + 0.24); B.gate.gain.linearRampToValueAtTime(0, t + 0.27); // the 80s gate
}
function hat(B, t, vol, open) { noise(t, open ? 0.16 : 0.035, vol, 9000, 'highpass', B.out); }
function crash(B, t, vol) { const g = noise(t, 1.6, vol, 6000, 'highpass', B.out); const s = B.ac.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(B.verb); }
function tom(B, t, f) {
  const ac = B.ac, o = ac.createOscillator(), g = ac.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.25);
  g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.connect(g); g.connect(B.out); g.connect(B.gateSend); o.start(t); o.stop(t + 0.4);
  B.gate.gain.cancelScheduledValues(t); B.gate.gain.setValueAtTime(0.9, t); B.gate.gain.setValueAtTime(0.9, t + 0.15); B.gate.gain.linearRampToValueAtTime(0, t + 0.17);
}
function pad(B, freq, t, dur, vol) {
  const ac = B.ac, f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.Q.value = 2;
  f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1700, t + dur * 0.5); f.frequency.linearRampToValueAtTime(700, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.25); g.gain.setValueAtTime(vol, t + dur * 0.75); g.gain.linearRampToValueAtTime(0, t + dur + 0.25);
  for (const d of [-9, 9]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + 0.3); }
  f.connect(g); g.connect(B.duck); const s = ac.createGain(); s.gain.value = 0.6; g.connect(s); s.connect(B.verb);
}
function pluck(B, freq, t, dur, vol) {
  const ac = B.ac, o = ac.createOscillator(), f = ac.createBiquadFilter(), g = ac.createGain(); o.type = 'square'; o.frequency.value = freq;
  f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(500, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(f); f.connect(g); g.connect(B.duck); g.connect(B.delaySend); o.start(t); o.stop(t + dur + 0.05);
}
function bassNote(B, freq, t, dur, vol) {
  const ac = B.ac, f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.Q.value = 6;
  f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(220, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.02);
  for (const d of [-6, 6]) { const o = ac.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
  const sub = ac.createOscillator(); sub.type = 'sine'; sub.frequency.value = freq / 2; const sg = ac.createGain(); sg.gain.value = 0.8; sub.connect(sg); sg.connect(g); sub.start(t); sub.stop(t + dur + 0.05);
  f.connect(g); g.connect(B.duck);
}
function leadNote(B, midi, t, dur, up, barIn) {
  const ac = B.ac, freq = mtof(midi + up);
  const f = ac.createBiquadFilter(), g = ac.createGain(); f.type = 'lowpass'; f.frequency.value = 3200; f.Q.value = 1;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.07, t + 0.02); g.gain.setValueAtTime(0.07, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur + 0.08);
  const vib = ac.createOscillator(), vg = ac.createGain(); vib.frequency.value = 5.5; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(14, t + dur); vib.connect(vg);
  for (const [type, d] of [['sawtooth', -7], ['square', 7]]) {
    const o = ac.createOscillator(); o.type = type; o.detune.value = d;
    // Thai-style ornament: scoop up into some notes from a step below
    if ((barIn + midi) % 3 === 0) { o.frequency.setValueAtTime(freq * 0.89, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.07); } else o.frequency.value = freq;
    vg.connect(o.detune); o.connect(f); o.start(t); o.stop(t + dur + 0.1);
  }
  vib.start(t); vib.stop(t + dur + 0.1);
  f.connect(g); g.connect(B.out); g.connect(B.delaySend); const s = ac.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(B.verb);
}
// ranat ek: a Thai xylophone of hardwood bars struck with hard mallets – a bright, woody knock with
// an inharmonic overtone; long notes are rolled (fast repeated strokes), as ranat players do
function ranat(B, midi, t, dur, vol) {
  const ac = B.ac, f = mtof(midi), g = ac.createGain();
  g.connect(B.out);
  const sv = ac.createGain(); sv.gain.value = 0.35; g.connect(sv); sv.connect(B.verb);
  const sd = ac.createGain(); sd.gain.value = 0.22; g.connect(sd); sd.connect(B.delaySend);
  const roll = dur >= 0.3, hits = roll ? Math.max(2, Math.floor(dur / 0.07)) : 1;
  for (let h = 0; h < hits; h++) {
    const th = t + h * 0.07, v = vol * (h === 0 ? 1 : 0.5 + 0.15 * Math.sin(h * 1.7)) * (roll && h === hits - 1 ? 0.8 : 1);
    for (const [r, a, d] of [[1, 1, 0.42], [3.93, 0.3, 0.1], [9.1, 0.09, 0.04]]) {
      const dd = roll && h < hits - 1 ? Math.min(d, 0.12) : d;
      const o = ac.createOscillator(), og = ac.createGain(); o.type = 'sine'; o.frequency.value = f * r;
      og.gain.setValueAtTime(0, th); og.gain.linearRampToValueAtTime(v * a, th + 0.002); og.gain.exponentialRampToValueAtTime(0.0005, th + dd);
      o.connect(og); og.connect(g); o.start(th); o.stop(th + dd + 0.02);
    }
  }
  noise(t, 0.018, vol * 0.45, 2600, 'bandpass', g, 0, 1.4); // the mallet's knock
}
// ching (open, ringing) and chap (pressed together, short): a pair of small, thick brass cymbals
function ching(B, t, vol, open) {
  const ac = B.ac, g = ac.createGain(); g.connect(B.out);
  const s = ac.createGain(); s.gain.value = 0.45; g.connect(s); s.connect(B.verb);
  const len = open ? 0.95 : 0.07;
  for (const [r, a] of [[1, 1], [1.47, 0.7], [2.09, 0.5], [2.76, 0.35], [3.41, 0.22]]) {
    const o = ac.createOscillator(), og = ac.createGain(); o.type = 'sine'; o.frequency.value = 2380 * r;
    const end = t + len / (0.7 + r * 0.2);
    og.gain.setValueAtTime(vol * a * 0.3, t); og.gain.exponentialRampToValueAtTime(0.0003, end);
    o.connect(og); og.connect(g); o.start(t); o.stop(end + 0.02);
  }
  noise(t, open ? 0.05 : 0.025, vol * 0.7, 7500, 'highpass', g);
}

/** For tests: the context, the final node and which songs are pre-rendered. */
export function audioDebug() { return { ctx, out: comp, rendered: Object.keys(rendered), looping: !!loop, live: !!musicTimer }; }
