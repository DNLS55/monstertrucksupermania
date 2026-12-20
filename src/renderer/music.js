// "The House Band": an original, generative lounge-jazz trio + vibes, synthesised live
// with the Web Audio API. Nothing is sampled or copied: the tune ("Blue After Hours"),
// the walking bass, comping and drum patterns are all generated here, so there is no
// licensing question and no audio file to ship. Every chorus is a little different.

const BPM = 92;
const BEAT = 60 / BPM;
const SWING = 0.64; // where the off-beat eighth lands inside the beat (0.5 straight, 0.667 triplet)

// Chord qualities as intervals from the root: [third, fifth, seventh, ninth(+octave)]
const Q = {
  maj7: { tones: [0, 4, 7, 11], scale: [0, 2, 4, 5, 7, 9, 11], voicing: [4, 7, 11, 14] },
  six: { tones: [0, 4, 7, 9], scale: [0, 2, 4, 5, 7, 9, 11], voicing: [4, 7, 9, 14] },
  m7: { tones: [0, 3, 7, 10], scale: [0, 2, 3, 5, 7, 9, 10], voicing: [3, 7, 10, 14] },
  dom7: { tones: [0, 4, 7, 10], scale: [0, 2, 4, 5, 7, 9, 10], voicing: [4, 9, 10, 14] },
  dom7b9: { tones: [0, 4, 7, 10], scale: [0, 1, 4, 5, 7, 8, 10], voicing: [4, 7, 10, 13] },
  m7b5: { tones: [0, 3, 6, 10], scale: [0, 1, 3, 5, 6, 8, 10], voicing: [3, 6, 10, 12] },
};

// "Blue After Hours" (original). 32 bars, AABA, in F. Each bar: one or two chords.
const F = 41; // F2 (MIDI)
const ch = (semi, q) => ({ root: F + semi, q });
const A1 = [
  [ch(0, 'maj7')], [ch(9, 'dom7b9')], [ch(2, 'm7')], [ch(7, 'dom7')],
  [ch(4, 'm7'), ch(9, 'dom7')], [ch(2, 'm7'), ch(7, 'dom7')], [ch(0, 'six'), ch(9, 'dom7b9')], [ch(2, 'm7'), ch(7, 'dom7')],
];
const A2 = [...A1.slice(0, 6), [ch(0, 'six')], [ch(0, 'six')]];
const B = [
  [ch(7, 'm7')], [ch(0, 'dom7')], [ch(5, 'maj7')], [ch(5, 'six')],
  [ch(-1, 'm7b5'), ch(4, 'dom7b9')], [ch(9, 'm7'), ch(2, 'dom7')], [ch(2, 'm7')], [ch(7, 'dom7')],
];
const FORM = [...A1, ...A2, ...B, ...A1.slice(0, 6), [ch(0, 'six'), ch(2, 'm7')], [ch(4, 'm7'), ch(7, 'dom7')]];

// The head melody of "Blue After Hours" (original): [bar, beat (0-3.5 in eighths), semitone above F4, length in beats]
const HEAD = [
  [0, 1, 7, 0.5], [0, 1.5, 9, 0.5], [0, 2, 12, 1.5], [1, 0, 13, 1], [1, 1.5, 12, 0.5], [1, 2, 9, 2],
  [2, 0.5, 7, 0.5], [2, 1, 10, 0.5], [2, 1.5, 9, 0.5], [2, 2, 7, 1], [3, 0, 4, 2.5],
  [4, 1, 7, 0.5], [4, 1.5, 11, 0.5], [4, 2, 14, 1], [4, 3, 12, 1], [5, 0, 10, 1], [5, 1, 9, 0.5], [5, 1.5, 7, 1.5],
  [6, 0, 9, 3], [7, 2, 4, 0.5], [7, 2.5, 5, 0.5], [7, 3, 7, 1],
];

const mtof = (m) => 440 * Math.pow(2, (m - 69) / 12);

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class HouseBand {
  constructor(ctx) {
    this.ctx = ctx;
    this.playing = false;
    this.rand = mulberry32(Date.now() & 0xffffffff);
    this.out = ctx.createGain();
    this.out.gain.value = 0;
    const comp = ctx.createDynamicsCompressor();
    comp.threshold.value = -18; comp.ratio.value = 3; comp.attack.value = 0.01; comp.release.value = 0.25;
    this.dry = ctx.createGain();
    this.wet = ctx.createGain(); this.wet.gain.value = 0.22;
    this.reverb = ctx.createConvolver();
    this.reverb.buffer = this.makeImpulse(2.4);
    this.dry.connect(comp);
    this.wet.connect(this.reverb); this.reverb.connect(comp);
    comp.connect(this.out);
    this.noise = this.makeNoise(2);
    // Rhodes tremolo bus (auto-pan)
    this.keysBus = ctx.createStereoPanner();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 3.1;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.35;
    lfo.connect(lfoAmt); lfoAmt.connect(this.keysBus.pan); lfo.start();
    this.keysBus.connect(this.dry); this.keysBus.connect(this.wet);
    this.bar = 0;
    this.chorus = 0;
    this.nextBarTime = 0;
    this.timer = null;
    this.prevVoicing = null;
    this.prevBass = F - 12 + 12;
  }

  connect(dest) { this.out.connect(dest); }

  makeNoise(seconds) {
    const len = Math.floor(this.ctx.sampleRate * seconds);
    const buf = this.ctx.createBuffer(1, len, this.ctx.sampleRate);
    const d = buf.getChannelData(0);
    for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
    return buf;
  }

  makeImpulse(seconds) {
    const rate = this.ctx.sampleRate;
    const len = Math.floor(rate * seconds);
    const buf = this.ctx.createBuffer(2, len, rate);
    for (let c = 0; c < 2; c++) {
      const d = buf.getChannelData(c);
      for (let i = 0; i < len; i++) {
        const t = i / len;
        d[i] = (Math.random() * 2 - 1) * Math.pow(1 - t, 3.2) * (i < rate * 0.012 ? i / (rate * 0.012) : 1);
      }
    }
    return buf;
  }

  start(fadeSeconds = 2.5) {
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(1, now + fadeSeconds);
    if (this.playing) return;
    this.playing = true;
    this.nextBarTime = now + 0.15;
    this.timer = setInterval(() => this.schedule(), 50);
    this.schedule();
  }

  stop(fadeSeconds = 3) {
    if (!this.playing) return;
    const now = this.ctx.currentTime;
    this.out.gain.cancelScheduledValues(now);
    this.out.gain.setValueAtTime(this.out.gain.value, now);
    this.out.gain.linearRampToValueAtTime(0, now + fadeSeconds);
    clearTimeout(this.stopTimer);
    this.stopTimer = setTimeout(() => {
      if (this.out.gain.value < 0.01) { clearInterval(this.timer); this.timer = null; this.playing = false; }
    }, fadeSeconds * 1000 + 200);
  }

  schedule() {
    // Keep ~1.5 bars scheduled ahead, so a busy UI thread can't make the band stumble.
    while (this.nextBarTime < this.ctx.currentTime + BEAT * 6) {
      this.playBar(this.bar, this.nextBarTime);
      this.nextBarTime += BEAT * 4;
      this.bar++;
      if (this.bar >= FORM.length) { this.bar = 0; this.chorus++; }
    }
  }

  // ------------------------------------------------------------- one bar of music
  playBar(bar, t0) {
    const chords = FORM[bar];
    const next = FORM[(bar + 1) % FORM.length][0];
    const r = this.rand;
    const twoFeel = this.chorus === 0 && bar < 8;

    // Drums: ride "ding, ding-a, ding, ding-a", brushes on 2 and 4, feathered kick.
    for (let b = 0; b < 4; b++) {
      const t = t0 + b * BEAT;
      this.ride(t, b % 2 === 0 ? 0.20 : 0.26);
      if (b % 2 === 1) {
        this.ride(t + BEAT * SWING, 0.13);
        this.brush(t, 0.22);
        this.chick(t, 0.05);
      }
      this.kick(t, 0.08);
    }
    if (r() < 0.25) this.brush(t0 + BEAT * (2 + SWING), 0.08); // a little ghost note
    this.swirl(t0, BEAT * 4, 0.035);

    // Bass
    const beatsPerChord = 4 / chords.length;
    chords.forEach((c, i) => {
      const nextRoot = i + 1 < chords.length ? chords[i + 1].root : next.root;
      const notes = twoFeel ? this.twoFeelLine(c, beatsPerChord) : this.walkingLine(c, nextRoot, beatsPerChord);
      notes.forEach((n, k) => {
        const len = twoFeel ? BEAT * 1.9 : BEAT * 0.92;
        this.bass(t0 + (i * beatsPerChord + (twoFeel ? k * 2 : k)) * BEAT, mtof(n), len, k === 0 ? 0.55 : 0.45);
      });
    });

    // Keys: comping (Charleston, anticipations, sustained) with smooth voice leading.
    chords.forEach((c, i) => {
      const voicing = this.voice(c);
      const start = i * beatsPerChord;
      const pattern = r();
      const hits = beatsPerChord >= 4
        ? (pattern < 0.35 ? [[0, 1.4], [1 + SWING, 0.5]] : pattern < 0.65 ? [[SWING - 1 + 1, 0.6], [2 + SWING, 1.2]] : pattern < 0.85 ? [[0, 3.5]] : [[1, 0.4], [2 + SWING, 0.4], [3 + SWING, 0.5]])
        : (pattern < 0.5 ? [[0, 1.6]] : [[SWING, 1.2]]);
      for (const [beat, dur] of hits) this.rhodes(t0 + (start + beat) * BEAT, voicing, dur * BEAT, 0.16 + r() * 0.05);
    });

    // Vibes: the head on choruses 0 and 2, a sparse improvisation otherwise.
    const sectionBar = bar % 8;
    const inA = bar < 16 || bar >= 24;
    if (inA && (this.chorus % 3 !== 1)) {
      for (const [b, beat, semi, len] of HEAD) {
        if (b !== sectionBar) continue;
        const swung = Math.floor(beat) + (beat % 1 ? SWING : 0);
        const variation = this.chorus > 0 && r() < 0.15 ? (r() < 0.5 ? -1 : 1) * (r() < 0.5 ? 1 : 2) : 0;
        this.vibes(t0 + swung * BEAT, mtof(65 + semi + this.fitToChord(chords, beat, semi + variation) - semi), len * BEAT, 0.22);
      }
    } else {
      this.improvise(chords, t0, beatsPerChord);
    }
  }

  fitToChord(chords, beat, semi) {
    // Nudge a varied melody note onto the current chord's scale.
    const c = chords[Math.min(chords.length - 1, Math.floor(beat / (4 / chords.length)))];
    const pc = (((65 + semi - c.root) % 12) + 12) % 12;
    if (Q[c.q].scale.includes(pc)) return semi;
    return semi + (Q[c.q].scale.includes((pc + 1) % 12) ? 1 : -1);
  }

  improvise(chords, t0, beatsPerChord) {
    const r = this.rand;
    if (r() < 0.35) return; // leave space
    chords.forEach((c, i) => {
      let beat = i * beatsPerChord + (r() < 0.5 ? 0 : SWING);
      const scale = Q[c.q].scale;
      let degree = Math.floor(r() * scale.length);
      let octave = 5;
      const phrase = 2 + Math.floor(r() * 4);
      for (let k = 0; k < phrase && beat < (i + 1) * beatsPerChord; k++) {
        const semi = c.root % 12 + scale[degree] + octave * 12;
        const note = Math.max(67, Math.min(89, semi));
        const len = r() < 0.3 ? 1 : 0.5;
        this.vibes(t0 + beat * BEAT, mtof(note), len * BEAT * 1.2, 0.15 + r() * 0.05);
        degree += r() < 0.6 ? 1 : -1;
        if (degree >= scale.length) { degree = 0; octave++; }
        if (degree < 0) { degree = scale.length - 1; octave--; }
        beat += len === 1 ? 1 : (Math.round(beat) === beat ? SWING : 1 - SWING);
      }
    });
  }

  bassRange(n) {
    while (n < 28) n += 12; // E1
    while (n > 50) n -= 12; // D3
    return n;
  }

  twoFeelLine(c, beats) {
    const root = this.bassRange(c.root);
    return beats >= 4 ? [root, this.bassRange(c.root + 7)] : [root];
  }

  walkingLine(c, nextRoot, beats) {
    const r = this.rand;
    const tones = Q[c.q].tones;
    const scale = Q[c.q].scale;
    let root = this.bassRange(c.root);
    if (Math.abs(root - this.prevBass) > 7) root += root > this.prevBass ? -12 : 12;
    root = this.bassRange(root);
    const target = this.bassRange(nextRoot);
    const line = [root];
    for (let k = 1; k < beats; k++) {
      if (k === beats - 1) {
        // Chromatic or diatonic approach into the next chord.
        const up = r() < 0.5;
        const approach = r() < 0.65 ? target + (up ? 1 : -1) : target + (up ? 2 : -2);
        line.push(this.bassRange(approach));
      } else {
        const options = r() < 0.6 ? tones : scale;
        const pick = options[1 + Math.floor(r() * (options.length - 1))];
        let n = root + pick;
        if (r() < 0.3) n -= 12;
        line.push(this.bassRange(n));
      }
    }
    this.prevBass = line[line.length - 1];
    return line;
  }

  voice(c) {
    // Rootless voicing around middle C, choosing the inversion closest to the last one.
    const base = Q[c.q].voicing.map((iv) => c.root + 12 + iv);
    const candidates = [];
    for (let shift = -24; shift <= 24; shift += 12) {
      for (let inv = 0; inv < base.length; inv++) {
        const v = base.map((n, i) => n + shift + (i < inv ? 12 : 0)).sort((a, b) => a - b);
        if (v[0] >= 50 && v[v.length - 1] <= 76) candidates.push(v);
      }
    }
    if (!candidates.length) return base;
    const prev = this.prevVoicing;
    let best = candidates[0];
    let bestCost = Infinity;
    for (const v of candidates) {
      const cost = prev ? v.reduce((s, n, i) => s + Math.abs(n - prev[i]), 0) : Math.abs(v[0] - 58);
      if (cost < bestCost) { bestCost = cost; best = v; }
    }
    this.prevVoicing = best;
    return best;
  }

  // ------------------------------------------------------------------ instruments
  env(g, t, attack, peak, decay, sustain, release, end) {
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(peak, t + attack);
    g.gain.setTargetAtTime(sustain, t + attack, decay / 3);
    g.gain.setTargetAtTime(0.0001, end, release / 4);
  }

  rhodes(t, notes, dur, vel) {
    const ctx = this.ctx;
    for (const n of notes) {
      const f = mtof(n);
      const car = ctx.createOscillator(); car.frequency.value = f;
      const mod = ctx.createOscillator(); mod.frequency.value = f;
      const modGain = ctx.createGain();
      modGain.gain.setValueAtTime(f * 1.6, t);
      modGain.gain.setTargetAtTime(f * 0.25, t, 0.08);
      mod.connect(modGain); modGain.connect(car.frequency);
      const tine = ctx.createOscillator(); tine.frequency.value = f * 7.02;
      const tineGain = ctx.createGain();
      tineGain.gain.setValueAtTime(vel * 0.05, t);
      tineGain.gain.setTargetAtTime(0.0001, t, 0.03);
      const g = ctx.createGain();
      this.env(g, t, 0.006, vel / notes.length * 1.6, 1.2, vel / notes.length * 0.5, 0.25, t + dur);
      const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 2600;
      car.connect(g); tine.connect(tineGain); tineGain.connect(g); g.connect(lp); lp.connect(this.keysBus);
      const stop = t + dur + 1.2;
      for (const o of [car, mod, tine]) { o.start(t); o.stop(stop); }
    }
  }

  bass(t, f, dur, vel) {
    const ctx = this.ctx;
    const o1 = ctx.createOscillator(); o1.type = 'triangle'; o1.frequency.value = f;
    const o2 = ctx.createOscillator(); o2.type = 'sine'; o2.frequency.value = f;
    const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.Q.value = 2;
    lp.frequency.setValueAtTime(f * 7, t);
    lp.frequency.setTargetAtTime(f * 2.2, t, 0.06);
    const g = ctx.createGain();
    const level = vel * 0.2; // the bass carries far more energy than everything else
    this.env(g, t, 0.008, level, 0.35, level * 0.35, 0.12, t + dur);
    o1.connect(lp); o2.connect(lp); lp.connect(g); g.connect(this.dry);
    const wetSend = ctx.createGain(); wetSend.gain.value = 0.15; g.connect(wetSend); wetSend.connect(this.wet);
    for (const o of [o1, o2]) { o.start(t); o.stop(t + dur + 0.6); }
    // finger "thump"
    this.noiseHit(t, 0.004, 0.03, vel * 0.08, 'lowpass', 900, 0.7, this.dry);
  }

  vibes(t, f, dur, vel) {
    const ctx = this.ctx;
    const g = ctx.createGain();
    const trem = ctx.createGain();
    const lfo = ctx.createOscillator(); lfo.frequency.value = 5.2;
    const lfoAmt = ctx.createGain(); lfoAmt.gain.value = 0.28;
    lfo.connect(lfoAmt); lfoAmt.connect(trem.gain); trem.gain.value = 0.72;
    const partials = [[1, 1], [4, 0.12], [9.9, 0.03]];
    const end = t + Math.max(dur, 0.25);
    for (const [ratio, amp] of partials) {
      const o = ctx.createOscillator(); o.frequency.value = f * ratio;
      const pg = ctx.createGain();
      pg.gain.setValueAtTime(amp, t);
      pg.gain.setTargetAtTime(0.0001, t, ratio > 1 ? 0.08 : 1.2);
      o.connect(pg); pg.connect(g);
      o.start(t); o.stop(end + 1.5);
    }
    this.env(g, t, 0.003, vel, 1.5, vel * 0.4, 0.5, end);
    g.connect(trem);
    const pan = ctx.createStereoPanner(); pan.pan.value = 0.25;
    trem.connect(pan); pan.connect(this.dry);
    const send = ctx.createGain(); send.gain.value = 0.6; pan.connect(send); send.connect(this.wet);
    lfo.start(t); lfo.stop(end + 1.5);
  }

  noiseHit(t, attack, decay, vel, type, freq, q, dest, pan = 0) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource();
    src.buffer = this.noise;
    const f = ctx.createBiquadFilter(); f.type = type; f.frequency.value = freq; f.Q.value = q;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    g.gain.linearRampToValueAtTime(vel, t + attack);
    g.gain.setTargetAtTime(0.0001, t + attack, decay / 3);
    const p = ctx.createStereoPanner(); p.pan.value = pan;
    src.connect(f); f.connect(g); g.connect(p); p.connect(dest);
    src.start(t, Math.random() * 1.5, attack + decay * 2 + 0.05);
  }

  ride(t, vel) {
    this.noiseHit(t, 0.002, 0.55, vel * 0.5, 'bandpass', 7800, 0.9, this.dry, -0.3);
    this.noiseHit(t, 0.001, 0.08, vel * 0.35, 'highpass', 9000, 0.5, this.dry, -0.3);
    const send = this.wet;
    this.noiseHit(t, 0.002, 0.4, vel * 0.15, 'bandpass', 6000, 1, send, -0.3);
  }

  brush(t, vel) {
    this.noiseHit(t, 0.012, 0.16, vel, 'bandpass', 2600, 0.6, this.dry, 0.15);
    this.noiseHit(t, 0.01, 0.2, vel * 0.4, 'bandpass', 2000, 0.8, this.wet, 0.15);
  }

  chick(t, vel) {
    this.noiseHit(t, 0.002, 0.04, vel, 'highpass', 8000, 0.7, this.dry, 0.35);
  }

  swirl(t, dur, vel) {
    const ctx = this.ctx;
    const src = ctx.createBufferSource(); src.buffer = this.noise; src.loop = true;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3200; f.Q.value = 0.5;
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.0001, t);
    for (let b = 0; b < 4; b++) {
      g.gain.linearRampToValueAtTime(vel, t + (b + 0.5) * (dur / 4));
      g.gain.linearRampToValueAtTime(vel * 0.3, t + (b + 1) * (dur / 4));
    }
    src.connect(f); f.connect(g); g.connect(this.dry);
    src.start(t); src.stop(t + dur + 0.05);
  }

  kick(t, vel) {
    const ctx = this.ctx;
    const o = ctx.createOscillator();
    o.frequency.setValueAtTime(75, t);
    o.frequency.exponentialRampToValueAtTime(42, t + 0.12);
    const g = ctx.createGain();
    g.gain.setValueAtTime(vel, t);
    g.gain.setTargetAtTime(0.0001, t, 0.05);
    o.connect(g); g.connect(this.dry);
    o.start(t); o.stop(t + 0.3);
  }
}

/** Plays the user's own music files (shuffled) through the same volume control. */
export class FilePlayer {
  constructor(readFile) {
    this.readFile = readFile;
    this.audio = new Audio();
    this.audio.preload = 'auto';
    this.tracks = [];
    this.order = [];
    this.pos = 0;
    this.url = null;
    this.playing = false;
    this.volume = 0.5;
    this.audio.addEventListener('ended', () => this.next());
    this.audio.addEventListener('error', () => this.next());
  }

  setTracks(tracks) {
    this.tracks = tracks || [];
    this.order = this.tracks.map((_, i) => i).sort(() => Math.random() - 0.5);
    this.pos = 0;
  }

  get hasTracks() { return this.tracks.length > 0; }

  async load() {
    if (!this.tracks.length) return false;
    const track = this.tracks[this.order[this.pos % this.order.length]];
    try {
      const bytes = await this.readFile(track.id);
      if (this.url) URL.revokeObjectURL(this.url);
      this.url = URL.createObjectURL(new Blob([bytes]));
      this.audio.src = this.url;
      this.current = track.name;
      return true;
    } catch (_) {
      return false;
    }
  }

  async start() {
    if (this.playing || !this.tracks.length) return;
    this.playing = true;
    if (!this.audio.src && !(await this.load())) { this.playing = false; return; }
    this.fadeTo(this.volume, 1500);
    this.audio.play().catch(() => {});
  }

  async next() {
    this.pos++;
    if (await this.load()) { if (this.playing) this.audio.play().catch(() => {}); }
  }

  stop() {
    if (!this.playing) return;
    this.playing = false;
    this.fadeTo(0, 2500, () => this.audio.pause());
  }

  setVolume(v) {
    this.volume = v;
    if (this.playing) this.audio.volume = v;
  }

  fadeTo(target, ms, done) {
    clearInterval(this.fadeTimer);
    const startV = this.audio.volume;
    const t0 = performance.now();
    this.fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      this.audio.volume = Math.max(0, Math.min(1, startV + (target - startV) * k));
      if (k >= 1) { clearInterval(this.fadeTimer); if (done) done(); }
    }, 50);
  }
}
