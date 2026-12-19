// Track geometry for physics: centreline samples, projection, progress.
export class Track {
  constructor(course) {
    const P = course.path;
    this.closed = course.type === 'circuit';
    this.half = course.half;
    this.n = P.length;
    this.x = new Float32Array(this.n); this.z = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) { this.x[i] = P[i][0]; this.z[i] = P[i][1]; }
    this.s = new Float32Array(this.n + 1);
    this.tx = new Float32Array(this.n); this.tz = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const j = this.next(i);
      let dx = this.x[j] - this.x[i], dz = this.z[j] - this.z[i];
      if (!this.closed && i === this.n - 1) { dx = this.x[i] - this.x[i - 1]; dz = this.z[i] - this.z[i - 1]; }
      const l = Math.hypot(dx, dz) || 1;
      this.tx[i] = dx / l; this.tz[i] = dz / l;
      this.s[i + 1] = this.s[i] + (this.closed || i < this.n - 1 ? l : 0);
    }
    this.length = this.closed ? this.s[this.n] : this.s[this.n - 1];
    // curvature (heading change over ~20 m ahead) used by AI
    this.curv = new Float32Array(this.n);
    for (let i = 0; i < this.n; i++) {
      const j = this.idx(i + 5);
      const a = Math.atan2(this.tz[i], this.tx[i]), b = Math.atan2(this.tz[j], this.tx[j]);
      this.curv[i] = wrapAngle(b - a);
    }
  }
  next(i) { return this.closed ? (i + 1) % this.n : Math.min(i + 1, this.n - 1); }
  idx(i) { return this.closed ? ((i % this.n) + this.n) % this.n : Math.max(0, Math.min(this.n - 1, i)); }
  // Project a point; hint = previous sample index (search locally) or -1 (global).
  project(px, pz, hint = -1, out = {}) {
    let best = 1e18, bi = 0;
    if (hint < 0) {
      for (let i = 0; i < this.n; i++) { const d = (this.x[i] - px) ** 2 + (this.z[i] - pz) ** 2; if (d < best) { best = d; bi = i; } }
    } else {
      for (let k = -14; k <= 14; k++) {
        const i = this.idx(hint + k); const d = (this.x[i] - px) ** 2 + (this.z[i] - pz) ** 2;
        if (d < best) { best = d; bi = i; }
      }
    }
    // refine on segment bi..bi+1 or bi-1..bi
    let i0 = bi, fwd = (px - this.x[bi]) * this.tx[bi] + (pz - this.z[bi]) * this.tz[bi];
    if (fwd < 0 && (this.closed || bi > 0)) { i0 = this.idx(bi - 1); fwd = (px - this.x[i0]) * this.tx[i0] + (pz - this.z[i0]) * this.tz[i0]; }
    const seg = this.s[i0 + 1] - this.s[i0] || 1;
    const t = Math.max(0, Math.min(1, fwd / seg));
    const cx = this.x[i0] + this.tx[i0] * t * seg, cz = this.z[i0] + this.tz[i0] * t * seg;
    const rx = -this.tz[i0], rz = this.tx[i0];
    out.i = i0; out.t = t;
    out.s = this.s[i0] + t * seg;
    out.lat = (px - cx) * rx + (pz - cz) * rz;
    out.tx = this.tx[i0]; out.tz = this.tz[i0];
    out.cx = cx; out.cz = cz;
    return out;
  }
  // Point at distance s along the centreline with lateral offset (right positive).
  at(s, lat = 0, out = {}) {
    if (this.closed) s = ((s % this.length) + this.length) % this.length;
    else s = Math.max(0, Math.min(this.length, s));
    let lo = 0, hi = this.closed ? this.n : this.n - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (this.s[m] <= s) lo = m; else hi = m; }
    const i = Math.min(lo, this.n - 1), seg = this.s[i + 1] - this.s[i] || 1, t = (s - this.s[i]) / seg;
    const j = this.next(i);
    const x = this.x[i] + (this.x[j] - this.x[i]) * t, z = this.z[i] + (this.z[j] - this.z[i]) * t;
    const tx = this.tx[i], tz = this.tz[i];
    out.x = x - tz * lat; out.z = z + tx * lat; out.tx = tx; out.tz = tz; out.i = i;
    out.x = x + (-tz) * lat; out.z = z + tx * lat;
    return out;
  }
}

export function wrapAngle(a) { while (a > Math.PI) a -= 2 * Math.PI; while (a < -Math.PI) a += 2 * Math.PI; return a; }
