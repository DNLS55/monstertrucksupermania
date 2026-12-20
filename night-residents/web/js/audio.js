// All sound is synthesised live with Web Audio: no recorded files, so every sound and the music are original.
let ctx = null, master, sfxBus, musicBus, ambBus, verb, noiseBuf, pinkBuf;
const state = { music: null, amb: {}, heart: null, chase: 0, volume: 1, musicVol: 0.7 };

export function audioReady() { return !!ctx && ctx.state === 'running'; }

export function initAudio() {
  if (ctx) { if (ctx.state !== 'running') ctx.resume().catch(() => {}); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)({ latencyHint: 'interactive' }); } catch { return; }
  master = ctx.createGain(); master.gain.value = state.volume;
  const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -14; comp.ratio.value = 4;
  master.connect(comp).connect(ctx.destination);
  sfxBus = ctx.createGain(); sfxBus.connect(master);
  musicBus = ctx.createGain(); musicBus.gain.value = state.musicVol; musicBus.connect(master);
  ambBus = ctx.createGain(); ambBus.gain.value = 0.9; ambBus.connect(master);
  // a hall reverb made from decaying noise, shared by everything
  verb = ctx.createConvolver();
  const len = ctx.sampleRate * 2.6, ir = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let c = 0; c < 2; c++) { const d = ir.getChannelData(c); for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.6); }
  verb.buffer = ir;
  const vg = ctx.createGain(); vg.gain.value = 0.32; verb.connect(vg).connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate * 2, ctx.sampleRate);
  { const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1; }
  pinkBuf = ctx.createBuffer(1, ctx.sampleRate * 4, ctx.sampleRate);
  { const d = pinkBuf.getChannelData(0); let b0 = 0, b1 = 0, b2 = 0; for (let i = 0; i < d.length; i++) { const w = Math.random() * 2 - 1; b0 = 0.997 * b0 + w * 0.029; b1 = 0.985 * b1 + w * 0.032; b2 = 0.95 * b2 + w * 0.048; d[i] = (b0 + b1 + b2) * 0.9; } }
  const wake = () => { if (ctx.state !== 'running' && ctx.state !== 'closed') ctx.resume().catch(() => {}); };
  addEventListener('keydown', wake); addEventListener('pointerdown', wake);
  setInterval(wake, 2000);
}

export function setVolumes(sfx, music) {
  state.volume = sfx; state.musicVol = music;
  if (master) master.gain.value = sfx;
  if (musicBus) musicBus.gain.value = music;
}

const now = () => ctx.currentTime;
function env(g, t, a, peak, d, end = 0.0001) { g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + a); g.gain.exponentialRampToValueAtTime(end, t + a + d); }
function out(opts = {}) {
  // a gain + stereo panner chain into the sfx bus, with an optional reverb send
  const g = ctx.createGain(); g.gain.value = opts.vol ?? 1;
  const p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
  if (p) { p.pan.value = Math.max(-1, Math.min(1, opts.pan || 0)); g.connect(p).connect(opts.bus || sfxBus); if (opts.wet !== 0) { const s = ctx.createGain(); s.gain.value = opts.wet ?? 0.5; p.connect(s).connect(verb); } }
  else g.connect(opts.bus || sfxBus);
  return g;
}
function noise(dest, t, dur, type = 'bandpass', freq = 1000, q = 1, pink = false) {
  const src = ctx.createBufferSource(); src.buffer = pink ? pinkBuf : noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  src.connect(f).connect(dest); src.start(t, Math.random() * 1.5); src.stop(t + dur + 0.05);
  return { src, f };
}
function tone(dest, t, dur, type, freq, to) {
  const o = ctx.createOscillator(); o.type = type; o.frequency.setValueAtTime(freq, t);
  if (to) o.frequency.exponentialRampToValueAtTime(to, t + dur);
  o.connect(dest); o.start(t); o.stop(t + dur + 0.05);
  return o;
}

// ---------- one-shot sounds ----------
const SFX = {
  pistol(o) {
    const t = now(), g = out({ ...o, wet: 0.9 });
    const a = ctx.createGain(); env(a, t, 0.002, 1.2, 0.22); a.connect(g);
    noise(a, t, 0.25, 'lowpass', 5200, 0.7);
    const b = ctx.createGain(); env(b, t, 0.001, 1.0, 0.12); b.connect(g); tone(b, t, 0.12, 'sine', 160, 40);
    const c = ctx.createGain(); env(c, t + 0.01, 0.01, 0.25, 0.6); c.connect(g); noise(c, t, 0.7, 'lowpass', 700, 0.5, true);
  },
  shotgun(o) {
    const t = now(), g = out({ ...o, wet: 1 });
    const a = ctx.createGain(); env(a, t, 0.002, 1.6, 0.45); a.connect(g); noise(a, t, 0.5, 'lowpass', 3200, 0.5);
    const b = ctx.createGain(); env(b, t, 0.001, 1.4, 0.25); b.connect(g); tone(b, t, 0.25, 'sine', 110, 30);
    const c = ctx.createGain(); env(c, t + 0.02, 0.02, 0.4, 1.2); c.connect(g); noise(c, t, 1.3, 'lowpass', 500, 0.4, true);
    // pump
    const p = ctx.createGain(); env(p, t + 0.45, 0.003, 0.35, 0.06); p.connect(g); noise(p, t + 0.45, 0.08, 'bandpass', 1800, 3);
    const p2 = ctx.createGain(); env(p2, t + 0.62, 0.003, 0.4, 0.07); p2.connect(g); noise(p2, t + 0.62, 0.09, 'bandpass', 1300, 3);
  },
  knife(o) { const t = now(), g = out({ ...o, wet: 0.2 }); const a = ctx.createGain(); env(a, t, 0.01, 0.5, 0.12); a.connect(g); noise(a, t, 0.15, 'highpass', 3000, 0.8); },
  empty(o) { const t = now(), g = out({ ...o, wet: 0.2 }); const a = ctx.createGain(); env(a, t, 0.001, 0.6, 0.04); a.connect(g); noise(a, t, 0.05, 'bandpass', 3500, 6); },
  reload(o) {
    const t = now(), g = out({ ...o, wet: 0.2 });
    [0, 0.35, 0.75].forEach((d, i) => { const a = ctx.createGain(); env(a, t + d, 0.002, 0.5, 0.05); a.connect(g); noise(a, t + d, 0.07, 'bandpass', [2400, 1500, 2900][i], 5); });
  },
  step(o) {
    const t = now(), g = out({ ...o, wet: o.surface === 'carpet' ? 0.05 : 0.35 });
    const a = ctx.createGain(); env(a, t, 0.003, o.surface === 'carpet' ? 0.12 : o.surface === 'wet' ? 0.25 : 0.3, o.surface === 'wet' ? 0.12 : 0.07); a.connect(g);
    noise(a, t, 0.15, o.surface === 'carpet' ? 'lowpass' : 'bandpass', o.surface === 'carpet' ? 500 : o.surface === 'wet' ? 2400 : 1400 + Math.random() * 400, 1.2);
  },
  heavystep(o) {
    const t = now(), g = out({ ...o, wet: 0.7 });
    const a = ctx.createGain(); env(a, t, 0.004, 0.9, 0.25); a.connect(g); tone(a, t, 0.25, 'sine', 70, 35);
    const b = ctx.createGain(); env(b, t, 0.003, 0.3, 0.1); b.connect(g); noise(b, t, 0.12, 'lowpass', 900, 1);
  },
  bell(o) {
    const t = now(), g = out({ ...o, wet: 1.2 });
    [1, 2.76, 5.4, 8.93].forEach((m, i) => { const a = ctx.createGain(); env(a, t, 0.002, 0.25 / (i + 1), 2.2 / (i * 0.5 + 1)); a.connect(g); tone(a, t, 2.5, 'sine', 1320 * m); });
  },
  moan(o) {
    const t = now(), g = out({ ...o, wet: 0.8 }), dur = 1.2 + Math.random() * 1.2, f0 = (o.pitch || 1) * (70 + Math.random() * 40);
    const a = ctx.createGain(); env(a, t, 0.25, 0.35, dur);
    const os = ctx.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(f0, t); os.frequency.linearRampToValueAtTime(f0 * (0.75 + Math.random() * 0.2), t + dur);
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5 + Math.random() * 4; const lg = ctx.createGain(); lg.gain.value = f0 * 0.06; lfo.connect(lg).connect(os.frequency);
    const f1 = ctx.createBiquadFilter(); f1.type = 'bandpass'; f1.frequency.value = 500 + Math.random() * 200; f1.Q.value = 4;
    const f2 = ctx.createBiquadFilter(); f2.type = 'bandpass'; f2.frequency.value = 1000 + Math.random() * 300; f2.Q.value = 6;
    const m = ctx.createGain(); m.gain.value = 1;
    os.connect(f1).connect(m); os.connect(f2).connect(m); m.connect(a).connect(g);
    const nz = ctx.createGain(); nz.gain.value = 0.25; noise(nz, t, dur + 0.3, 'bandpass', 900, 2); nz.connect(a);
    os.start(t); lfo.start(t); os.stop(t + dur + 0.3); lfo.stop(t + dur + 0.3);
  },
  growl(o) { SFX.moan({ ...o, pitch: 0.55 }); const t = now(), g = out({ ...o, wet: 0.6 }); const a = ctx.createGain(); env(a, t, 0.05, 0.4, 0.8); a.connect(g); noise(a, t, 0.9, 'lowpass', 400, 3); },
  roar(o) {
    const t = now(), g = out({ ...o, wet: 1.4 });
    const a = ctx.createGain(); env(a, t, 0.1, 1.1, 2.2); a.connect(g);
    const os = ctx.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(55, t); os.frequency.linearRampToValueAtTime(90, t + 0.5); os.frequency.linearRampToValueAtTime(40, t + 2.2);
    const f = ctx.createBiquadFilter(); f.type = 'lowpass'; f.frequency.value = 600; os.connect(f).connect(a); os.start(t); os.stop(t + 2.5);
    noise(a, t, 2.4, 'bandpass', 300, 1.5);
  },
  hit(o) { const t = now(), g = out({ ...o, wet: 0.3 }); const a = ctx.createGain(); env(a, t, 0.002, 0.5, 0.12); a.connect(g); noise(a, t, 0.15, 'lowpass', 800, 1.5); tone(a, t, 0.1, 'sine', 120, 60); },
  splat(o) { const t = now(), g = out({ ...o, wet: 0.3 }); const a = ctx.createGain(); env(a, t, 0.005, 0.45, 0.25); a.connect(g); noise(a, t, 0.3, 'bandpass', 600, 0.8); },
  bite(o) {
    const t = now(), g = out({ ...o, wet: 0.3 });
    const a = ctx.createGain(); env(a, t, 0.01, 0.8, 0.4); a.connect(g); noise(a, t, 0.45, 'bandpass', 700, 1.2);
    SFX.hurt(o);
  },
  hurt(o) {
    const t = now(), g = out({ ...o, wet: 0.3 }), f = o.female ? 330 : 190;
    const a = ctx.createGain(); env(a, t, 0.02, 0.35, 0.35); a.connect(g);
    const os = ctx.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(f * 1.2, t); os.frequency.exponentialRampToValueAtTime(f * 0.8, t + 0.35);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = o.female ? 1100 : 750; bp.Q.value = 3;
    os.connect(bp).connect(a); os.start(t); os.stop(t + 0.45);
    const n = ctx.createGain(); n.gain.value = 0.25; noise(n, t, 0.4, 'bandpass', 1500, 1); n.connect(a);
  },
  thud(o) { const t = now(), g = out({ ...o, wet: 0.6 }); const a = ctx.createGain(); env(a, t, 0.003, 0.9, 0.35); a.connect(g); tone(a, t, 0.35, 'sine', 90, 30); noise(a, t, 0.2, 'lowpass', 500, 1); },
  crash(o) {
    const t = now(), g = out({ ...o, wet: 1.2 });
    const a = ctx.createGain(); env(a, t, 0.005, 1.4, 1.6); a.connect(g); noise(a, t, 1.8, 'highpass', 2500, 0.5);
    const b = ctx.createGain(); env(b, t, 0.003, 1.2, 0.6); b.connect(g); tone(b, t, 0.6, 'sine', 60, 25);
    for (let i = 0; i < 14; i++) { const c = ctx.createGain(); const d = 0.05 + Math.random() * 1.1; env(c, t + d, 0.001, 0.3 * Math.random(), 0.1); c.connect(g); tone(c, t + d, 0.15, 'sine', 2500 + Math.random() * 4000); }
  },
  pickup(o) { const t = now(), g = out({ ...o, wet: 0.6 }); [0, 0.09].forEach((d, i) => { const a = ctx.createGain(); env(a, t + d, 0.005, 0.18, 0.5); a.connect(g); tone(a, t + d, 0.6, 'triangle', i ? 988 : 659); }); },
  key(o) { const t = now(), g = out({ ...o, wet: 0.3 }); [0, 0.12, 0.2].forEach((d) => { const a = ctx.createGain(); env(a, t + d, 0.002, 0.4, 0.05); a.connect(g); noise(a, t + d, 0.07, 'bandpass', 3800, 8); }); },
  locked(o) { const t = now(), g = out({ ...o, wet: 0.3 }); [0, 0.13].forEach((d) => { const a = ctx.createGain(); env(a, t + d, 0.002, 0.5, 0.08); a.connect(g); noise(a, t + d, 0.1, 'bandpass', 900, 4); }); },
  menu(o) { const t = now(), g = out({ ...o, vol: 0.5, wet: 0.1 }); const a = ctx.createGain(); env(a, t, 0.002, 0.12, 0.06); a.connect(g); tone(a, t, 0.07, 'square', 1400); },
  select(o) { const t = now(), g = out({ ...o, vol: 0.6, wet: 0.2 }); const a = ctx.createGain(); env(a, t, 0.002, 0.15, 0.25); a.connect(g); tone(a, t, 0.3, 'triangle', 520, 780); },
  cancel(o) { const t = now(), g = out({ ...o, vol: 0.6, wet: 0.2 }); const a = ctx.createGain(); env(a, t, 0.002, 0.15, 0.2); a.connect(g); tone(a, t, 0.25, 'triangle', 600, 330); },
  heal(o) { const t = now(), g = out({ ...o, wet: 0.8 }); [523, 659, 784].forEach((f, i) => { const a = ctx.createGain(); env(a, t + i * 0.07, 0.01, 0.12, 0.9); a.connect(g); tone(a, t + i * 0.07, 1, 'sine', f); }); },
  thunder(o) {
    const t = now() + (o.delay || 0), g = out({ ...o, bus: ambBus, wet: 1.5 });
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(0.9 * (o.vol || 1), t + 0.08); a.gain.exponentialRampToValueAtTime(0.3, t + 0.9); a.gain.exponentialRampToValueAtTime(0.0001, t + 4.5);
    a.connect(g); noise(a, t, 4.6, 'lowpass', 260, 0.6, true);
    const b = ctx.createGain(); env(b, t, 0.01, 0.4, 0.4); b.connect(g); noise(b, t, 0.5, 'lowpass', 1600, 0.5);
  },
  radio(o) { const t = now(), g = out({ ...o, wet: 0.2 }); const a = ctx.createGain(); env(a, t, 0.01, 0.25, 0.7); a.connect(g); noise(a, t, 0.8, 'bandpass', 2200, 1.5); SFX.select(o); },
  doorCreak(o) {
    const t = now(), g = out({ ...o, wet: 1 });
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(0.25, t + 0.3); a.gain.exponentialRampToValueAtTime(0.0001, t + 2.2); a.connect(g);
    const os = ctx.createOscillator(); os.type = 'sawtooth'; os.frequency.setValueAtTime(180, t); os.frequency.linearRampToValueAtTime(260, t + 0.8); os.frequency.linearRampToValueAtTime(150, t + 2);
    const fm = ctx.createOscillator(); fm.frequency.value = 23; const fg = ctx.createGain(); fg.gain.value = 60; fm.connect(fg).connect(os.frequency);
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 1300; bp.Q.value = 5;
    os.connect(bp).connect(a); os.start(t); fm.start(t); os.stop(t + 2.3); fm.stop(t + 2.3);
    const l = ctx.createGain(); env(l, t, 0.002, 0.5, 0.06); l.connect(g); noise(l, t, 0.08, 'bandpass', 2000, 5);
  },
  doorShut(o) { const t = now() + (o.delay || 0), g = out({ ...o, wet: 1 }); const a = ctx.createGain(); env(a, t, 0.003, 0.8, 0.3); a.connect(g); tone(a, t, 0.3, 'sine', 80, 40); noise(a, t, 0.2, 'lowpass', 1200, 1); },
  elevator(o) { const t = now(), g = out({ ...o, wet: 0.5 }); const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(0.3, t + 0.5); a.gain.setValueAtTime(0.3, t + 3); a.gain.exponentialRampToValueAtTime(0.0001, t + 4); a.connect(g); tone(a, t, 4, 'sawtooth', 55); noise(a, t, 4, 'lowpass', 300, 1, true); SFX.bell({ ...o, vol: 0.4 }); },
  glass(o) { const t = now(), g = out({ ...o, wet: 0.9 }); for (let i = 0; i < 8; i++) { const a = ctx.createGain(); const d = Math.random() * 0.3; env(a, t + d, 0.001, 0.25, 0.25); a.connect(g); tone(a, t + d, 0.3, 'sine', 3000 + Math.random() * 3500); } const n = ctx.createGain(); env(n, t, 0.002, 0.5, 0.3); n.connect(g); noise(n, t, 0.35, 'highpass', 4000, 0.5); },
  sting(o) {
    // a sudden dissonant orchestral-style hit for scares
    const t = now(), g = out({ ...o, bus: musicBus, wet: 1.5 });
    [55, 58.3, 82.4, 116.5, 233, 246.9].forEach((f) => { const a = ctx.createGain(); env(a, t, 0.01, 0.16, 2.6); a.connect(g); const os = tone(a, t, 2.8, 'sawtooth', f); const lp = ctx.createBiquadFilter(); });
    const n = ctx.createGain(); env(n, t, 0.005, 0.6, 0.5); n.connect(g); noise(n, t, 0.6, 'lowpass', 2500, 0.5);
  },
  riser(o) {
    const t = now(), d = o.dur || 8, g = out({ ...o, wet: 1 });
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(o.vol || 0.5, t + d); a.gain.exponentialRampToValueAtTime(0.0001, t + d + 0.4); a.connect(g);
    const n = noise(a, t, d + 0.5, 'bandpass', 200, 2, true); n.f.frequency.setValueAtTime(200, t); n.f.frequency.exponentialRampToValueAtTime(5000, t + d);
    [55, 82.4, 110].forEach((f) => { const os = tone(a, t, d + 0.5, 'sawtooth', f, f * 2); });
  },
  whoosh(o) {
    const t = now(), d = o.dur || 1.6, g = out({ ...o, wet: 0.8 });
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(o.vol || 0.6, t + d * 0.6); a.gain.exponentialRampToValueAtTime(0.0001, t + d); a.connect(g);
    const n = noise(a, t, d, 'bandpass', 300, 1.2, true); n.f.frequency.setValueAtTime(300, t); n.f.frequency.exponentialRampToValueAtTime(2400, t + d * 0.6); n.f.frequency.exponentialRampToValueAtTime(400, t + d);
  },
  boom(o) {
    const t = now(), g = out({ ...o, wet: 1 });
    const a = ctx.createGain(); env(a, t, 0.01, 1.3, 3.5); a.connect(g); tone(a, t, 3.5, 'sine', 70, 24);
    const b = ctx.createGain(); env(b, t, 0.005, 0.8, 2.2); b.connect(g); noise(b, t, 2.3, 'lowpass', 600, 0.7, true);
  },
  pad(o) {
    // a slow, wide chord that blooms and fades: the space shot
    const t = now(), d = o.dur || 10, g = out({ ...o, wet: 1 });
    const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(o.vol || 0.18, t + d * 0.4); a.gain.setValueAtTime(o.vol || 0.18, t + d * 0.7); a.gain.exponentialRampToValueAtTime(0.0001, t + d); a.connect(g);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 1400; lp.connect(a);
    (o.notes || [110, 164.8, 220, 277.2, 329.6]).forEach((f, i) => { const os = tone(lp, t, d, i % 2 ? 'triangle' : 'sawtooth', f); os.detune.value = (Math.random() - 0.5) * 16; });
  },
  engine(o) { const t = now(), g = out({ ...o, wet: 0.6 }); const a = ctx.createGain(); a.gain.setValueAtTime(0.0001, t); a.gain.exponentialRampToValueAtTime(0.5, t + 1.5); a.gain.setValueAtTime(0.5, t + 6); a.gain.exponentialRampToValueAtTime(0.0001, t + 9); a.connect(g); const os = tone(a, t, 9, 'sawtooth', 42); const lp = ctx.createBiquadFilter(); noise(a, t, 9, 'lowpass', 250, 2); },
};

export function sfx(name, opts = {}) {
  if (!ctx || ctx.state !== 'running' || !SFX[name]) return;
  try { SFX[name](opts); } catch (e) { /* never let a sound break the game */ }
}

// ---------- ambience loops ----------
function loopNoise(bus, type, freq, q, vol, pink = true) {
  const src = ctx.createBufferSource(); src.buffer = pink ? pinkBuf : noiseBuf; src.loop = true;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
  const g = ctx.createGain(); g.gain.value = 0;
  src.connect(f).connect(g).connect(bus); src.start();
  g.gain.setTargetAtTime(vol, now(), 1.2);
  return { src, f, g, stop() { g.gain.setTargetAtTime(0.0001, now(), 0.8); setTimeout(() => { try { src.stop(); } catch {} }, 3000); } };
}

// rain: 'out' (outside, loud), 'in' (muffled through windows), or 'off'
// Built from layers rather than one hiss: a dark, gusting body of rain, a soft mid wash, and individual
// drops, splashes and gutter drips scheduled at random across the stereo field.
export function setRain(mode) {
  if (!ctx) return;
  if (state.rainMode === mode) return;
  state.rainMode = mode;
  if (state.amb.rain) { state.amb.rain.forEach((r) => r.stop()); state.amb.rain = null; }
  if (state.rainTimer) { clearInterval(state.rainTimer); state.rainTimer = null; }
  if (mode === 'off') return;
  const outside = mode === 'out';
  const body = loopNoise(ambBus, 'lowpass', outside ? 1100 : 420, 0.4, outside ? 0.42 : 0.26);
  const wash = loopNoise(ambBus, 'bandpass', outside ? 2300 : 900, 0.35, outside ? 0.07 : 0.035);
  const rumble = loopNoise(ambBus, 'lowpass', 140, 0.8, outside ? 0.3 : 0.16);
  // slow gusts: the body of the rain swells and fades
  const lfo = ctx.createOscillator(), lg = ctx.createGain(); lfo.frequency.value = 0.07; lg.gain.value = outside ? 0.16 : 0.08;
  lfo.connect(lg).connect(body.g.gain); lfo.start();
  const lfo2 = ctx.createOscillator(), lg2 = ctx.createGain(); lfo2.frequency.value = 0.045; lg2.gain.value = outside ? 380 : 120;
  lfo2.connect(lg2).connect(body.f.frequency); lfo2.start();
  state.amb.rain = [body, wash, rumble, { stop() { try { lfo.stop(); lfo2.stop(); } catch {} } }];
  // drops: each a tiny filtered tick; heavier splashes and the occasional tuned drip from a gutter
  const dropBus = ctx.createGain(); dropBus.gain.value = outside ? 1 : 0.5; dropBus.connect(ambBus);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = outside ? 7000 : 1800; lp.connect(dropBus);
  const drop = (t, heavy) => {
    const g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    const peak = heavy ? 0.09 + Math.random() * 0.08 : 0.025 + Math.random() * 0.05;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(peak, t + 0.002); g.gain.exponentialRampToValueAtTime(0.0001, t + (heavy ? 0.09 : 0.03));
    if (p) { p.pan.value = Math.random() * 2 - 1; g.connect(p).connect(lp); } else g.connect(lp);
    const src = ctx.createBufferSource(); src.buffer = noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = heavy ? 600 + Math.random() * 900 : 1800 + Math.random() * 3800; f.Q.value = heavy ? 1.2 : 2.5;
    src.connect(f).connect(g); src.start(t, Math.random()); src.stop(t + 0.12);
  };
  const drip = (t) => {
    const g = ctx.createGain(), p = ctx.createStereoPanner ? ctx.createStereoPanner() : null;
    g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(0.05, t + 0.003); g.gain.exponentialRampToValueAtTime(0.0001, t + 0.18);
    if (p) { p.pan.value = (Math.random() - 0.5) * 1.4; g.connect(p).connect(lp); } else g.connect(lp);
    const s2 = ctx.createGain(); s2.gain.value = 0.4; g.connect(s2).connect(verb);
    const o = ctx.createOscillator(); o.type = 'sine'; const f0 = 900 + Math.random() * 1400; o.frequency.setValueAtTime(f0, t); o.frequency.exponentialRampToValueAtTime(f0 * 1.6, t + 0.06);
    o.connect(g); o.start(t); o.stop(t + 0.2);
  };
  const perTick = outside ? 2.2 : 0.8; // drops per 50 ms
  state.rainTimer = setInterval(() => {
    if (ctx.state !== 'running') return;
    const t0 = now() + 0.06;
    let n = Math.floor(perTick + Math.random()); while (n-- > 0) drop(t0 + Math.random() * 0.05, Math.random() < 0.12);
    if (Math.random() < (outside ? 0.025 : 0.04)) drip(t0 + Math.random() * 0.05);
  }, 50);
}

// a slow, unsettling drone for each area: 'dread', 'grand', 'service', 'safe', 'suite', 'boss', 'none'
export function setDrone(kind) {
  if (!ctx || state.droneKind === kind) return;
  state.droneKind = kind;
  if (state.drone) { const d = state.drone; d.g.gain.setTargetAtTime(0.0001, now(), 1.5); setTimeout(() => d.nodes.forEach((n) => { try { n.stop(); } catch {} }), 5000); state.drone = null; }
  if (kind === 'none' || kind === 'safe') return;
  const base = { dread: 41.2, grand: 46.25, service: 38.9, suite: 49, boss: 36.7 }[kind] || 41.2;
  const g = ctx.createGain(); g.gain.value = 0; g.connect(musicBus);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 420; lp.Q.value = 2; lp.connect(g);
  const nodes = [];
  [1, 1.5, 2.01, 2.83].forEach((m, i) => {
    const o = ctx.createOscillator(); o.type = i % 2 ? 'triangle' : 'sawtooth'; o.frequency.value = base * m; o.detune.value = (Math.random() - 0.5) * 14;
    const og = ctx.createGain(); og.gain.value = [0.16, 0.08, 0.05, 0.03][i];
    const lfo = ctx.createOscillator(); lfo.frequency.value = 0.05 + Math.random() * 0.1; const lg = ctx.createGain(); lg.gain.value = [0.1, 0.06, 0.04, 0.03][i];
    lfo.connect(lg).connect(og.gain);
    o.connect(og).connect(lp); o.start(); lfo.start(); nodes.push(o, lfo);
  });
  const flt = ctx.createOscillator(); flt.frequency.value = 0.03; const fg = ctx.createGain(); fg.gain.value = 220; flt.connect(fg).connect(lp.frequency); flt.start(); nodes.push(flt);
  g.gain.setTargetAtTime(kind === 'boss' ? 0.9 : 0.55, now(), 2);
  state.drone = { g, nodes };
}

// ---------- music (safe rooms, title, chase, ending) ----------
// Soft electric-piano chords for the safe rooms: an original progression with a slow arpeggio.
const SAFE_PROG = [[50, 57, 62, 65, 69], [46, 53, 58, 62, 65], [43, 50, 55, 58, 62], [45, 52, 57, 61, 64]];
const TITLE_PROG = [[38, 45, 50, 53, 57], [34, 41, 46, 50, 53], [36, 43, 48, 51, 55], [37, 44, 49, 52, 56]];
const ENDING_PROG = [[48, 55, 60, 64, 67], [45, 52, 57, 60, 64], [41, 48, 53, 57, 60], [43, 50, 55, 59, 62]];
const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);
function epiano(dest, t, m, vel, dur) {
  const f = mtof(m), g = ctx.createGain(); env(g, t, 0.008, vel, dur); g.connect(dest);
  const c = ctx.createOscillator(); c.frequency.value = f; const mo = ctx.createOscillator(); mo.frequency.value = f * 7; const mg = ctx.createGain(); mg.gain.setValueAtTime(f * 1.6, t); mg.gain.exponentialRampToValueAtTime(f * 0.05, t + 0.6);
  mo.connect(mg).connect(c.frequency); c.connect(g); c.start(t); mo.start(t); c.stop(t + dur + 0.1); mo.stop(t + dur + 0.1);
}
function pad(dest, t, m, vel, dur) {
  const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t); g.gain.exponentialRampToValueAtTime(vel, t + dur * 0.35); g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 900; g.connect(dest); lp.connect(g);
  [-7, 7].forEach((d) => { const o = ctx.createOscillator(); o.type = 'sawtooth'; o.frequency.value = mtof(m); o.detune.value = d; o.connect(lp); o.start(t); o.stop(t + dur + 0.1); });
}

export function playMusic(kind) {
  if (!ctx) return;
  if (state.music && state.music.kind === kind) return;
  stopMusic();
  if (!kind) return;
  const prog = kind === 'safe' ? SAFE_PROG : kind === 'ending' ? ENDING_PROG : TITLE_PROG;
  const beat = kind === 'safe' ? 0.62 : kind === 'ending' ? 0.55 : 0.8;
  const g = ctx.createGain(); g.gain.value = 0; g.connect(musicBus);
  const wet = ctx.createGain(); wet.gain.value = 0.8; g.connect(wet).connect(verb);
  g.gain.setTargetAtTime(kind === 'title' ? 0.55 : 0.4, now(), 1.5);
  const m = { kind, g, next: now() + 0.2, bar: 0, timer: null };
  const schedule = () => {
    while (m.next < now() + 1.5) {
      const ch = prog[m.bar % prog.length];
      const t0 = m.next;
      if (kind === 'title') {
        pad(g, t0, ch[0], 0.08, beat * 8.5); pad(g, t0, ch[2], 0.05, beat * 8.5); pad(g, t0, ch[3] + 12, 0.025, beat * 8.5);
        [0, 3, 5, 6].forEach((s, i) => epiano(g, t0 + s * beat, ch[(i + 2) % 5] + 12, 0.07, 2.5));
      } else {
        epiano(g, t0, ch[0] - 12, 0.16, beat * 8);
        const order = [1, 2, 3, 4, 3, 2, 3, 4];
        order.forEach((ix, i) => epiano(g, t0 + i * beat, ch[ix], 0.07 + (i === 0 ? 0.04 : 0), beat * 3));
        pad(g, t0, ch[2], 0.025, beat * 8.4);
      }
      m.next += beat * 8; m.bar++;
    }
  };
  schedule(); m.timer = setInterval(schedule, 400);
  state.music = m;
}
export function stopMusic() {
  if (!state.music) return;
  const m = state.music; clearInterval(m.timer); m.g.gain.setTargetAtTime(0.0001, now(), 0.6);
  setTimeout(() => m.g.disconnect(), 4000);
  state.music = null;
}

// tension: a pulse that rises while the Night Manager hunts you (0..1)
export function setChase(level) {
  if (!ctx) return;
  if (!state.chaseNodes && level > 0.01) {
    const g = ctx.createGain(); g.gain.value = 0; g.connect(musicBus);
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 500; lp.connect(g);
    const o1 = ctx.createOscillator(); o1.type = 'sawtooth'; o1.frequency.value = 36.7;
    const o2 = ctx.createOscillator(); o2.type = 'sawtooth'; o2.frequency.value = 38.9;
    const trem = ctx.createGain(); trem.gain.value = 0.5; const lfo = ctx.createOscillator(); lfo.type = 'square'; lfo.frequency.value = 2.2; const lg = ctx.createGain(); lg.gain.value = 0.5; lfo.connect(lg).connect(trem.gain);
    o1.connect(trem); o2.connect(trem); trem.connect(lp);
    o1.start(); o2.start(); lfo.start();
    state.chaseNodes = { g, lfo, lp, nodes: [o1, o2, lfo] };
  }
  if (state.chaseNodes) {
    const c = state.chaseNodes;
    c.g.gain.setTargetAtTime(level * 0.5, now(), 0.6);
    c.lfo.frequency.setTargetAtTime(1.6 + level * 2.4, now(), 0.5);
    c.lp.frequency.setTargetAtTime(300 + level * 900, now(), 0.5);
  }
}

// heartbeat when hurt (0 = off, 1 = danger)
export function setHeartbeat(level) {
  if (!ctx) return;
  state.heartLevel = level;
  if (!state.heart && level > 0) {
    const beat = () => {
      if (!state.heartLevel) { state.heart = null; return; }
      const t = now(), v = 0.25 + state.heartLevel * 0.35;
      [0, 0.22].forEach((d, i) => { const g = out({ vol: v * (i ? 0.7 : 1), wet: 0.05 }); const a = ctx.createGain(); env(a, t + d, 0.005, 1, 0.16); a.connect(g); tone(a, t + d, 0.2, 'sine', 58, 40); });
      state.heart = setTimeout(beat, (1.05 - state.heartLevel * 0.45) * 1000);
    };
    state.heart = setTimeout(beat, 100);
  }
}

export function stopAll() {
  stopMusic(); setDrone('none'); setRain('off'); setChase(0); setHeartbeat(0);
}
