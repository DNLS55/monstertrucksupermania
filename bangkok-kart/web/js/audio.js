// Web Audio: engine hum per player, sound effects and a cheerful Thai-pentatonic music loop. No sound files.
let ctx, master, musicGain, sfxGain, noiseBuf;
const engines = [];
let musicOn = true, musicTimer = null;

export function initAudio() {
  if (ctx) { if (ctx.state === 'suspended') ctx.resume(); return; }
  try { ctx = new (window.AudioContext || window.webkitAudioContext)(); } catch { return; }
  master = ctx.createGain(); master.gain.value = 0.7; master.connect(ctx.destination);
  musicGain = ctx.createGain(); musicGain.gain.value = 0.22; musicGain.connect(master);
  sfxGain = ctx.createGain(); sfxGain.gain.value = 0.6; sfxGain.connect(master);
  noiseBuf = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const d = noiseBuf.getChannelData(0); for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
}

function tone(freq, t0, dur, type = 'square', vol = 0.2, dest = sfxGain, slide = 0) {
  const o = ctx.createOscillator(), g = ctx.createGain();
  o.type = type; o.frequency.setValueAtTime(freq, t0); if (slide) o.frequency.exponentialRampToValueAtTime(Math.max(20, freq * slide), t0 + dur);
  g.gain.setValueAtTime(0, t0); g.gain.linearRampToValueAtTime(vol, t0 + 0.01); g.gain.exponentialRampToValueAtTime(0.0008, t0 + dur);
  o.connect(g); g.connect(dest); o.start(t0); o.stop(t0 + dur + 0.05);
}
function noise(t0, dur, vol = 0.2, filt = 2000, type = 'bandpass', dest = sfxGain, sweep = 0) {
  const s = ctx.createBufferSource(); s.buffer = noiseBuf;
  const f = ctx.createBiquadFilter(); f.type = type; f.frequency.setValueAtTime(filt, t0); if (sweep) f.frequency.exponentialRampToValueAtTime(sweep, t0 + dur);
  const g = ctx.createGain(); g.gain.setValueAtTime(vol, t0); g.gain.exponentialRampToValueAtTime(0.001, t0 + dur);
  s.connect(f); f.connect(g); g.connect(dest); s.start(t0); s.stop(t0 + dur + 0.05);
}

export function sfx(type, n) {
  if (!ctx) return; const t = ctx.currentTime;
  switch (type) {
    case 'count': tone(n === 0 ? 880 : 440, t, n === 0 ? 0.6 : 0.25, 'square', 0.18); break;
    case 'go': tone(880, t, 0.6, 'square', 0.2); tone(1320, t, 0.6, 'triangle', 0.12); break;
    case 'box': for (let i = 0; i < 6; i++) tone(700 + i * 120, t + i * 0.05, 0.08, 'triangle', 0.1); break;
    case 'gotItem': tone(1046, t, 0.12, 'triangle', 0.15); tone(1568, t + 0.08, 0.2, 'triangle', 0.15); break;
    case 'boost': noise(t, 0.6, 0.35, 400, 'lowpass', sfxGain, 3000); tone(200, t, 0.5, 'sawtooth', 0.08, sfxGain, 3); break;
    case 'turbo': for (let i = 0; i < 3; i++) tone(520, t + i * 0.12, 0.1, 'square', 0.15); noise(t, 1.2, 0.3, 300, 'lowpass', sfxGain, 2500); break;
    case 'horn': tone(440, t, 0.35, 'sawtooth', 0.2); tone(554, t, 0.35, 'sawtooth', 0.15); tone(440, t + 0.4, 0.4, 'sawtooth', 0.2); tone(554, t + 0.4, 0.4, 'sawtooth', 0.15); break;
    case 'throw': noise(t, 0.2, 0.25, 1500, 'bandpass', sfxGain, 600); break;
    case 'drop': tone(180, t, 0.2, 'sine', 0.3, sfxGain, 0.5); break;
    case 'hit': tone(600, t, 0.5, 'square', 0.15, sfxGain, 0.25); noise(t, 0.3, 0.3, 900); break;
    case 'bump': noise(t, 0.12, 0.25, 300, 'lowpass'); break;
    case 'lap': [784, 988, 1175].forEach((f, i) => tone(f, t + i * 0.1, 0.18, 'triangle', 0.15)); break;
    case 'finalLap': [659, 784, 988, 1319].forEach((f, i) => tone(f, t + i * 0.12, 0.25, 'square', 0.12)); break;
    case 'finish': [523, 659, 784, 1046, 784, 1046].forEach((f, i) => tone(f, t + i * 0.13, 0.3, 'triangle', 0.18)); break;
    case 'menu': tone(660, t, 0.06, 'triangle', 0.1); break;
    case 'ok': tone(880, t, 0.08, 'triangle', 0.12); tone(1320, t + 0.06, 0.1, 'triangle', 0.1); break;
    case 'back': tone(440, t, 0.1, 'triangle', 0.1, sfxGain, 0.6); break;
    case 'drift': noise(t, 0.15, 0.08, 3000, 'highpass'); break;
  }
}

export function setEngines(n) {
  if (!ctx) return;
  while (engines.length < n) {
    const o1 = ctx.createOscillator(), o2 = ctx.createOscillator(), f = ctx.createBiquadFilter(), g = ctx.createGain();
    o1.type = 'sawtooth'; o2.type = 'square'; o2.detune.value = -1200 + 7; f.type = 'lowpass'; f.frequency.value = 700; g.gain.value = 0;
    o1.connect(f); o2.connect(f); f.connect(g); g.connect(master); o1.start(); o2.start();
    engines.push({ o1, o2, f, g });
  }
  engines.forEach((e, i) => { if (i >= n) e.g.gain.setTargetAtTime(0, ctx.currentTime, 0.1); });
}
export function engine(i, speed, boost, active) {
  if (!ctx || !engines[i]) return; const e = engines[i], t = ctx.currentTime;
  const f = 55 + Math.abs(speed) * 4.2 + (boost ? 40 : 0);
  e.o1.frequency.setTargetAtTime(f, t, 0.05); e.o2.frequency.setTargetAtTime(f, t, 0.05);
  e.f.frequency.setTargetAtTime(400 + Math.abs(speed) * 40, t, 0.05);
  e.g.gain.setTargetAtTime(active ? 0.045 / Math.max(1, engines.length * 0.6) : 0, t, 0.08);
}

// --- music: 16-step loop, C major pentatonic with a ching-chap (Thai finger cymbal) rhythm
const MEL = [[72, 0, 76, 79, 0, 76, 74, 72, 74, 76, 0, 79, 81, 79, 76, 0], [79, 0, 81, 84, 0, 81, 79, 76, 74, 72, 74, 76, 79, 0, 72, 0], [76, 79, 81, 0, 84, 81, 79, 0, 76, 74, 72, 74, 76, 0, 79, 0], [81, 79, 76, 74, 72, 0, 74, 76, 79, 76, 74, 0, 72, 0, 0, 0]];
const BASS = [48, 48, 55, 55, 45, 45, 52, 52, 41, 41, 48, 48, 43, 43, 50, 50];
const mtof = (m) => 440 * 2 ** ((m - 69) / 12);
export function music(on, tempo = 132) {
  musicOn = on;
  if (musicTimer) { clearInterval(musicTimer); musicTimer = null; }
  if (!ctx || !on) return;
  let step = 0, bar = 0, next = ctx.currentTime + 0.1; const dur = 60 / tempo / 2;
  musicTimer = setInterval(() => {
    while (next < ctx.currentTime + 0.25) {
      const m = MEL[bar % 4][step]; if (m) tone(mtof(m), next, dur * 1.6, 'triangle', 0.16, musicGain);
      if (step % 2 === 0) tone(mtof(BASS[(step + bar * 4) % 16] - 12 + 12), next, dur * 1.8, 'sine', 0.22, musicGain);
      if (step % 4 === 0) tone(110, next, 0.15, 'sine', 0.35, musicGain, 0.35); // kick
      if (step % 8 === 4) noise(next, 0.12, 0.18, 1800, 'bandpass', musicGain);  // snare
      if (step % 2 === 1) noise(next, 0.05, step % 4 === 3 ? 0.12 : 0.05, 9000, 'highpass', musicGain); // "chap"
      if (step % 4 === 2) { tone(2637, next, 0.25, 'sine', 0.03, musicGain); tone(3520, next, 0.2, 'sine', 0.02, musicGain); } // "ching"
      next += dur; step++; if (step === 16) { step = 0; bar++; }
    }
  }, 60);
}
