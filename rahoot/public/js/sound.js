// Original music and sound effects, generated live with Web Audio (no audio files).

const midi = (m) => 440 * Math.pow(2, (m - 69) / 12);

export class Sound {
  constructor() {
    this.ctx = null;
    this.muted = localStorage.getItem('rahoot-muted') === '1';
    this.loopTimer = null;
    this.loopKind = null;
  }

  ensure() {
    if (!this.ctx) {
      const AC = window.AudioContext || window.webkitAudioContext;
      if (!AC) return null;
      this.ctx = new AC();
      this.master = this.ctx.createGain();
      this.master.gain.value = this.muted ? 0 : 0.55;
      const comp = this.ctx.createDynamicsCompressor();
      this.master.connect(comp).connect(this.ctx.destination);
      const len = this.ctx.sampleRate * 0.5;
      this.noise = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
      const d = this.noise.getChannelData(0);
      for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
    return this.ctx;
  }

  setMuted(m) {
    this.muted = m;
    localStorage.setItem('rahoot-muted', m ? '1' : '0');
    if (this.ctx) this.master.gain.setTargetAtTime(m ? 0 : 0.55, this.ctx.currentTime, 0.05);
  }

  tone(freq, t, dur, { type = 'triangle', vol = 0.15, attack = 0.008, release = null } = {}) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.type = type;
    o.frequency.setValueAtTime(freq, t);
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + attack);
    g.gain.exponentialRampToValueAtTime(0.0001, t + (release ?? dur));
    o.connect(g).connect(this.master);
    o.start(t);
    o.stop(t + (release ?? dur) + 0.05);
  }

  hiss(t, dur, vol = 0.03, freq = 7000) {
    const src = this.ctx.createBufferSource();
    src.buffer = this.noise;
    const f = this.ctx.createBiquadFilter();
    f.type = 'highpass';
    f.frequency.value = freq;
    const g = this.ctx.createGain();
    g.gain.setValueAtTime(vol, t);
    g.gain.exponentialRampToValueAtTime(0.0001, t + dur);
    src.connect(f).connect(g).connect(this.master);
    src.start(t);
    src.stop(t + dur + 0.02);
  }

  play(name) {
    if (!this.ensure()) return;
    const t = this.ctx.currentTime + 0.01;
    switch (name) {
      case 'join': {
        const base = [72, 74, 76, 79, 81][Math.floor(Math.random() * 5)];
        this.tone(midi(base), t, 0.12, { vol: 0.12 });
        this.tone(midi(base + 7), t + 0.07, 0.18, { vol: 0.1 });
        break;
      }
      case 'tick':
        this.tone(1800, t, 0.04, { type: 'square', vol: 0.04 });
        break;
      case 'answer':
        this.tone(midi(84), t, 0.08, { vol: 0.06, type: 'sine' });
        break;
      case 'timeup':
        this.tone(midi(43), t, 1.4, { type: 'sine', vol: 0.3 });
        this.tone(midi(55), t, 1.0, { type: 'triangle', vol: 0.08 });
        this.hiss(t, 0.5, 0.05, 2500);
        break;
      case 'reveal':
        [72, 76, 79, 84].forEach((n, i) => this.tone(midi(n), t + i * 0.08, 0.5, { vol: 0.12 }));
        break;
      case 'leaderboard':
        [67, 72, 76].forEach((n, i) => this.tone(midi(n), t + i * 0.12, 0.35, { vol: 0.1, type: 'sine' }));
        break;
      case 'drumroll':
        for (let i = 0; i < 28; i++) this.hiss(t + i * 0.07, 0.06, 0.02 + i * 0.002, 1500);
        break;
      case 'fanfare': {
        const seq = [
          [67, 0], [72, 0.16], [76, 0.32], [79, 0.48], [76, 0.72], [79, 0.88], [84, 1.04]
        ];
        seq.forEach(([n, at]) => {
          this.tone(midi(n), t + at, 0.5, { vol: 0.13, type: 'sawtooth', release: 0.45 });
          this.tone(midi(n - 12), t + at, 0.5, { vol: 0.08 });
        });
        this.tone(midi(48), t + 1.04, 1.6, { type: 'sine', vol: 0.25 });
        break;
      }
      default:
    }
  }

  startLoop(kind) {
    if (this.loopKind === kind) return;
    this.stopLoop();
    if (!this.ensure()) return;
    this.loopKind = kind;
    const bpm = kind === 'lobby' ? 108 : 132;
    const step = 60 / bpm / 2;
    let next = this.ctx.currentTime + 0.08;
    let i = 0;
    this.loopTimer = setInterval(() => {
      while (next < this.ctx.currentTime + 0.25) {
        if (kind === 'lobby') this.lobbyStep(i, next, step);
        else this.thinkStep(i, next, step);
        next += step;
        i++;
      }
    }, 60);
  }

  stopLoop() {
    clearInterval(this.loopTimer);
    this.loopTimer = null;
    this.loopKind = null;
  }

  // A light, bouncy pentatonic tune for the lobby: C - Am - F - G.
  lobbyStep(i, t, step) {
    const chords = [
      [60, 64, 67, 72],
      [57, 60, 64, 69],
      [53, 57, 60, 65],
      [55, 59, 62, 67]
    ];
    const bar = Math.floor(i / 8) % 4;
    const pos = i % 8;
    const c = chords[bar];
    if (pos === 0 || pos === 3 || pos === 6) this.tone(midi(c[0] - 24), t, step * 1.6, { type: 'sine', vol: 0.22 });
    const arp = [0, 1, 2, 3, 2, 1, 2, 3][pos];
    this.tone(midi(c[arp] + 12), t, step * 0.9, { vol: 0.05 });
    const tune = [[79, 76, null, 74, 76, null, 72, null], [76, null, 72, 74, 72, null, 69, null], [72, 74, 76, null, 77, 76, 74, null], [74, null, 71, 74, 79, null, null, null]];
    const n = tune[bar][pos];
    if (n && Math.floor(i / 32) % 2 === 0) this.tone(midi(n), t, step * 1.8, { type: 'sine', vol: 0.09 });
    if (pos % 2 === 1) this.hiss(t, 0.04, 0.018);
  }

  // A ticking, slightly tense loop while players think: A minor ostinato.
  thinkStep(i, t, step) {
    const pos = i % 8;
    const bar = Math.floor(i / 8) % 4;
    const bass = [[45, 45, 52, 45, 48, 45, 52, 47], [45, 45, 52, 45, 48, 45, 52, 47], [41, 41, 48, 41, 45, 41, 48, 43], [43, 43, 50, 43, 47, 43, 50, 44]][bar];
    this.tone(midi(bass[pos]), t, step * 0.9, { type: 'triangle', vol: 0.12 });
    if (pos % 2 === 0) this.tone(2200, t, 0.03, { type: 'square', vol: 0.015 });
    this.hiss(t, 0.03, pos % 2 ? 0.01 : 0.02);
    if (pos === 0 && bar % 2 === 0) [69, 72, 76].forEach((n) => this.tone(midi(n), t, step * 7, { type: 'sine', vol: 0.025, attack: 0.3 }));
  }
}
