// Web Audio, all synthesised (no sound files):
// - synthwave music: drums with gated-reverb snare, rolling sidechained bass, detuned pads,
//   an arpeggio through a tempo delay and a lead that plays Thai-flavoured pentatonic phrases
// - an engine (or hooves, or feet) for each human player's ride
// - sound effects
let ctx, master, comp, musicGain, duck, sfxGain, engineGain, noiseBuf, reverb, verbSend, gate, gateSend, delay, delaySend;
const engines = [];
let musicOn = true, musicTimer = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.knee.value = 8; comp.ratio.value = 3; comp.attack.value = 0.004; comp.release.value = 0.2;
  master = ctx.createGain(); master.gain.value = 0.8; master.connect(comp); comp.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.34; musicGain.connect(master);
  duck = ctx.createGain(); duck.connect(musicGain); // pads, bass and arp dip under the kick
  sfxGain = ctx.createGain(); sfxGain.gain.value = 0.6; sfxGain.connect(master);
  engineGain = ctx.createGain(); engineGain.gain.value = 1; engineGain.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  // hall reverb
  reverb = ctx.createConvolver(); reverb.buffer = impulse(2.8, 2.6);
  const verbOut = ctx.createGain(); verbOut.gain.value = 0.55; reverb.connect(verbOut); verbOut.connect(musicGain);
  verbSend = ctx.createGain(); verbSend.connect(reverb);
  // gated reverb for the 80s snare: a short, dense room whose output is chopped off
  const gverb = ctx.createConvolver(); gverb.buffer = impulse(0.9, 0.5);
  gate = ctx.createGain(); gate.gain.value = 0; gverb.connect(gate); gate.connect(musicGain);
  gateSend = ctx.createGain(); gateSend.connect(gverb);
  // dotted-eighth delay for the arp and lead
  delay = ctx.createDelay(2); const fb = ctx.createGain(); fb.gain.value = 0.38; const dl = ctx.createBiquadFilter(); dl.type = 'lowpass'; dl.frequency.value = 2600;
  delay.connect(dl); dl.connect(fb); fb.connect(delay); const dOut = ctx.createGain(); dOut.gain.value = 0.42; dl.connect(dOut); dOut.connect(duck); dOut.connect(verbSend);
  delaySend = ctx.createGain(); delaySend.connect(delay);
}

function impulse(seconds, decay) {
  const len = Math.floor(ctx.sampleRate * seconds), b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) { const d = b.getChannelData(ch); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, decay); }
  return b;
}

function tone(freq, t0, dur, type = 'square', vol = 0.2, dest = sfxGain, slide = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05);
  return g;
}
function noise(t0, dur, vol = 0.2, filt = 2000, type = 'bandpass', dest = sfxGain, sweep = 0, q = 1) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf; s.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.Q.value = q; f.frequency.setValueAtTime(filt, t0); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t0 + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t0, Math.random() * 1.5); s.stop(t0 + dur + 0.05);
  return g;
}
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);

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
    bpm: 124,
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
    bpm: 96,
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

let song, songName = '', stepIdx = 0, nextT = 0;
export function music(on, which = 'menu') {
  musicOn = on;
  const name = typeof which === 'number' ? (which >= 136 ? 'race' : 'menu') : which;
  if (!ctx) return;
  if (!on) { stopMusic(); return; }
  if (musicTimer && name === songName) return; // keep playing the same song
  stopMusic();
  song = SONGS[name]; songName = name; stepIdx = 0; nextT = ctx.currentTime + 0.32;
  duck.gain.cancelScheduledValues(0); duck.gain.value = 1;
  musicTimer = setInterval(schedule, 25);
}
function stopMusic() {
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  songName = '';
  if (ctx) { const t = ctx.currentTime; musicGain.gain.cancelScheduledValues(t); musicGain.gain.setValueAtTime(musicGain.gain.value, t); musicGain.gain.linearRampToValueAtTime(0.0001, t + 0.15); musicGain.gain.linearRampToValueAtTime(0.34, t + 0.3); }
}

function schedule() {
  if (!ctx || !song) return;
  const sixteenth = 60 / song.bpm / 4;
  delay.delayTime.value = sixteenth * 3;
  while (nextT < ctx.currentTime + 0.18) {
    const step = stepIdx % 16, bar = Math.floor(stepIdx / 16);
    const sectionIdx = Math.floor(bar / 4) % song.form.length, sec = song.form[sectionIdx], barIn = bar % 4;
    playStep(nextT, step, barIn, sec, sixteenth, barIn === 3 && step >= 12 && song.form[(sectionIdx + 1) % song.form.length] !== sec);
    nextT += sixteenth; stepIdx++;
  }
}

function playStep(t, step, barIn, sec, s16, fill) {
  const S = song, alt = sec === 'B2' || sec === 'D';
  const chord = (alt ? S.chords2 : S.chords)[barIn], root = (alt ? S.bass2 : S.bass)[barIn];
  const drums = sec !== 'I' && sec !== 'D', full = sec === 'B' || sec === 'B2', race = songName === 'race';
  // pads: one swell per bar
  if (step === 0) for (const n of chord) pad(mtof(n), t, s16 * 16, sec === 'I' || sec === 'D' ? 0.05 : 0.04);
  // arpeggio: chord tones over two octaves, sixteenths (eighths in the intro)
  if (sec !== 'I' || step % 2 === 0) {
    const pat = [0, 1, 2, 3, 4, 3, 2, 1], tones = [...chord.map((n) => n + 12), chord[1] + 24];
    pluck(mtof(tones[pat[step % 8]]), t, s16 * 1.6, race ? 0.05 : 0.04);
  }
  // bass: rolling sixteenths with an octave jump (synthwave) or eighths for the menu
  if (sec !== 'I' && (race || step % 2 === 0)) {
    const oct = race && step % 4 === 2 ? 12 : 0;
    bassNote(mtof(root + 12 + oct), t, s16 * (race ? 0.9 : 1.8), race ? 0.16 : 0.13);
  }
  if (drums && !fill) {
    if (step % 4 === 0 && (race || step % 8 === 0)) kick(t);
    if (step === 4 || step === 12) snare(t, race ? 0.5 : 0.35);
    if (race ? true : step % 2 === 0) hat(t, step % 4 === 2 ? 0.11 : 0.05, step % 4 === 2 && full);
  } else if (sec === 'D' && step % 2 === 0) hat(t, 0.04, false);
  if (fill) { // tom fill into the next section
    tom(t, [196, 165, 131, 98][step - 12]); if (step === 15) snare(t, 0.5);
    if (step === 12) kick(t);
  }
  if (full && sec !== 'I') {
    const phrase = S.lead[barIn].find((p) => p[0] === step);
    if (phrase) leadNote(phrase[1], t, phrase[2] * s16, sec === 'B2' ? 12 : 0, barIn);
  }
  if (step === 0 && barIn === 0 && sec !== 'I') crash(t, 0.12);
}

function kick(t) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.frequency.setValueAtTime(160, t); o.frequency.exponentialRampToValueAtTime(42, t + 0.14);
  g.gain.setValueAtTime(0.9, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.42);
  o.connect(g); g.connect(musicGain); o.start(t); o.stop(t + 0.45);
  noise(t, 0.012, 0.25, 3000, 'highpass', musicGain);
  duck.gain.cancelScheduledValues(t); duck.gain.setValueAtTime(0.28, t); duck.gain.setTargetAtTime(1, t + 0.03, 0.09); // sidechain pump
}
function snare(t, vol) {
  noise(t, 0.2, vol, 1900, 'bandpass', musicGain, 900, 0.8);
  tone(190, t, 0.12, 'triangle', vol * 0.5, musicGain, 0.7);
  const send = noise(t, 0.18, vol * 1.6, 2500, 'bandpass', gateSend, 1200, 0.6); void send;
  gate.gain.cancelScheduledValues(t); gate.gain.setValueAtTime(1.1, t); gate.gain.setValueAtTime(1.1, t + 0.24); gate.gain.linearRampToValueAtTime(0, t + 0.27); // the 80s gate
}
function hat(t, vol, open) { noise(t, open ? 0.16 : 0.035, vol, 9000, 'highpass', musicGain); }
function crash(t, vol) { const g = noise(t, 1.6, vol, 6000, 'highpass', musicGain); const s = ctx.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(verbSend); }
function tom(t, f) {
  const o = ctx.createOscillator(), g = ctx.createGain(); o.frequency.setValueAtTime(f, t); o.frequency.exponentialRampToValueAtTime(f * 0.55, t + 0.25);
  g.gain.setValueAtTime(0.45, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.35); o.connect(g); g.connect(musicGain); g.connect(gateSend); o.start(t); o.stop(t + 0.4);
  gate.gain.cancelScheduledValues(t); gate.gain.setValueAtTime(0.9, t); gate.gain.setValueAtTime(0.9, t + 0.15); gate.gain.linearRampToValueAtTime(0, t + 0.17);
}
function pad(freq, t, dur, vol) {
  const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.Q.value = 2;
  f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(1700, t + dur * 0.5); f.frequency.linearRampToValueAtTime(700, t + dur);
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(vol, t + dur * 0.25); g.gain.setValueAtTime(vol, t + dur * 0.75); g.gain.linearRampToValueAtTime(0, t + dur + 0.25);
  for (const d of [-9, 9]) { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = freq; o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + 0.3); }
  f.connect(g); g.connect(duck); const s = ctx.createGain(); s.gain.value = 0.6; g.connect(s); s.connect(verbSend);
}
function pluck(freq, t, dur, vol) {
  const o = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain(); o.type = 'square'; o.frequency.value = freq;
  f.type = 'lowpass'; f.Q.value = 4; f.frequency.setValueAtTime(4200, t); f.frequency.exponentialRampToValueAtTime(500, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
  o.connect(f); f.connect(g); g.connect(duck); g.connect(delaySend); o.start(t); o.stop(t + dur + 0.05);
}
function bassNote(freq, t, dur, vol) {
  const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.Q.value = 6;
  f.frequency.setValueAtTime(1400, t); f.frequency.exponentialRampToValueAtTime(220, t + dur);
  g.gain.setValueAtTime(vol, t); g.gain.setValueAtTime(vol, t + dur * 0.7); g.gain.exponentialRampToValueAtTime(0.001, t + dur + 0.02);
  for (const [type, d] of [['sawtooth', -6], ['sawtooth', 6]]) { const o = ctx.createOscillator(); o.type = type; o.frequency.value = freq; o.detune.value = d; o.connect(f); o.start(t); o.stop(t + dur + 0.05); }
  const sub = ctx.createOscillator(); sub.type = 'sine'; sub.frequency.value = freq / 2; const sg = ctx.createGain(); sg.gain.value = 0.8; sub.connect(sg); sg.connect(g); sub.start(t); sub.stop(t + dur + 0.05);
  f.connect(g); g.connect(duck);
}
function leadNote(midi, t, dur, up, barIn) {
  const freq = mtof(midi + up);
  const f = ctx.createBiquadFilter(), g = ctx.createGain(); f.type = 'lowpass'; f.frequency.value = 3200; f.Q.value = 1;
  g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.075, t + 0.02); g.gain.setValueAtTime(0.075, t + dur * 0.8); g.gain.linearRampToValueAtTime(0, t + dur + 0.08);
  const vib = ctx.createOscillator(), vg = ctx.createGain(); vib.frequency.value = 5.5; vg.gain.setValueAtTime(0, t); vg.gain.linearRampToValueAtTime(14, t + dur); vib.connect(vg);
  for (const [type, d] of [['sawtooth', -7], ['square', 7]]) {
    const o = ctx.createOscillator(); o.type = type; o.detune.value = d;
    // Thai-style ornament: scoop up into some notes from a step below
    if ((barIn + midi) % 3 === 0) { o.frequency.setValueAtTime(freq * 0.89, t); o.frequency.exponentialRampToValueAtTime(freq, t + 0.07); } else o.frequency.value = freq;
    vg.connect(o.detune); o.connect(f); o.start(t); o.stop(t + dur + 0.1);
  }
  vib.start(t); vib.stop(t + dur + 0.1);
  f.connect(g); g.connect(musicGain); g.connect(delaySend); const s = ctx.createGain(); s.gain.value = 0.5; g.connect(s); s.connect(verbSend);
}

/** For tests: the context and the final node. */
export function audioDebug() { return { ctx, out: comp }; }
