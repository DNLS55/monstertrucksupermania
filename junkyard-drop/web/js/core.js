/* Junkyard Drop – game rules. No DOM access here, so Node can test it. */
(function (JD) {
  'use strict';

  const COLS = 12;
  const ROWS = 20;          // visible rows
  const HIDDEN = 2;         // spawn rows above the visible yard
  const TOTAL = ROWS + HIDDEN;
  const JUNK = 8;           // cell value of scrap rows sent by the rival

  // Shapes in an n×n box; rotations are generated clockwise.
  const SHAPES = [
    null,
    { n: 4, cells: [[0, 1], [1, 1], [2, 1], [3, 1]] }, // 1 girder
    { n: 2, cells: [[0, 0], [1, 0], [0, 1], [1, 1]] }, // 2 crate
    { n: 3, cells: [[1, 0], [0, 1], [1, 1], [2, 1]] }, // 3 bolt
    { n: 3, cells: [[1, 0], [2, 0], [0, 1], [1, 1]] }, // 4 zig
    { n: 3, cells: [[0, 0], [1, 0], [1, 1], [2, 1]] }, // 5 zag
    { n: 3, cells: [[0, 0], [0, 1], [1, 1], [2, 1]] }, // 6 hook
    { n: 3, cells: [[2, 0], [0, 1], [1, 1], [2, 1]] }, // 7 crank
  ];
  const ROT = SHAPES.map((s) => {
    if (!s) return null;
    const r = [s.cells];
    for (let i = 1; i < 4; i++) r.push(r[i - 1].map(([x, y]) => [s.n - 1 - y, x]));
    return r;
  });

  const DAS_DELAY = 10;     // frames before a held direction repeats
  const DAS_RATE = 3;       // frames between repeats
  const LOCK_DELAY = 30;    // frames a grounded piece may still slide
  const MAX_RESETS = 15;
  const ARE = 8;            // pause between pieces
  const LINE_SCORE = [0, 100, 300, 500, 800];
  const JUNK_SEND = [0, 0, 1, 2, 4];

  function framesPerRow(level) {
    return Math.max(1, 50 * Math.pow(0.82, level));
  }

  function mulberry32(a) {
    return function () {
      a |= 0; a = (a + 0x6D2B79F5) | 0;
      let t = Math.imul(a ^ (a >>> 15), 1 | a);
      t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
      return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
  }

  function newPad() {
    return { held: {}, pressed: {} };
  }

  class Player {
    constructor(o) {
      o = o || {};
      this.index = o.index || 0;
      this.startLevel = o.level || 0;
      this.seed = (o.seed >>> 0) || 1;
      this.versus = !!o.versus;
      this.upMode = o.upMode || 'turn';
      this.onEvent = o.onEvent || function () {};
      this.reset();
    }

    reset() {
      this.board = [];
      for (let r = 0; r < TOTAL; r++) this.board.push(new Array(COLS).fill(0));
      this.rng = mulberry32(this.seed);
      this.junkRng = mulberry32((this.seed ^ 0x9e3779b9) + (this.index + 1) * 7919);
      this.bag = [];
      this.queue = [];
      this.fillQueue();
      this.score = 0;
      this.lines = 0;
      this.level = this.startLevel;
      this.combo = -1;
      this.crushes = 0;
      this.piece = null;
      this.fall = 0;
      this.lockT = 0;
      this.resets = 0;
      this.dasDir = 0;
      this.dasT = 0;
      this.clearing = null;
      this.spawnDelay = 0;
      this.pendingJunk = 0;
      this.dead = false;
      this.deadT = 0;
      this.downArmed = true;
      this.frame = 0;
      this.spawn();
    }

    fillQueue() {
      while (this.queue.length < 3) {
        if (!this.bag.length) {
          this.bag = [1, 2, 3, 4, 5, 6, 7];
          for (let i = 6; i > 0; i--) {
            const j = Math.floor(this.rng() * (i + 1));
            const t = this.bag[i]; this.bag[i] = this.bag[j]; this.bag[j] = t;
          }
        }
        this.queue.push(this.bag.pop());
      }
    }

    get next() { return this.queue[0]; }

    cells(p) {
      p = p || this.piece;
      return ROT[p.type][p.rot].map(([x, y]) => [p.x + x, p.y + y]);
    }

    fits(type, rot, x, y) {
      const cs = ROT[type][rot];
      for (let i = 0; i < cs.length; i++) {
        const X = x + cs[i][0], Y = y + cs[i][1];
        if (X < 0 || X >= COLS || Y >= TOTAL) return false;
        if (Y >= 0 && this.board[Y][X]) return false;
      }
      return true;
    }

    spawn() {
      const type = this.queue.shift();
      this.fillQueue();
      const n = SHAPES[type].n;
      const x = Math.floor((COLS - n) / 2);
      let y = type === 1 ? HIDDEN - 1 : HIDDEN;
      if (!this.fits(type, 0, x, y)) y--;
      this.piece = { type, rot: 0, x, y };
      this.fall = 0;
      this.lockT = 0;
      this.resets = 0;
      this.downArmed = false;
      if (!this.fits(type, 0, x, y)) this.die();
    }

    grounded() {
      const p = this.piece;
      return !this.fits(p.type, p.rot, p.x, p.y + 1);
    }

    slideReset() {
      if (this.grounded() && this.resets < MAX_RESETS) {
        this.lockT = 0;
        this.resets++;
      }
    }

    move(dx) {
      const p = this.piece;
      if (!p || !this.fits(p.type, p.rot, p.x + dx, p.y)) return false;
      p.x += dx;
      this.slideReset();
      this.onEvent('move', this);
      return true;
    }

    rotate(dir) {
      const p = this.piece;
      if (!p || p.type === 2) return false;
      const nr = (p.rot + dir + 4) % 4;
      const kicks = p.type === 1
        ? [[0, 0], [-1, 0], [1, 0], [-2, 0], [2, 0], [0, -1]]
        : [[0, 0], [-1, 0], [1, 0], [0, -1], [-1, -1], [1, -1]];
      for (const [kx, ky] of kicks) {
        if (this.fits(p.type, nr, p.x + kx, p.y + ky)) {
          p.x += kx; p.y += ky; p.rot = nr;
          this.slideReset();
          this.onEvent('rotate', this);
          return true;
        }
      }
      return false;
    }

    ghostY() {
      const p = this.piece;
      let y = p.y;
      while (this.fits(p.type, p.rot, p.x, y + 1)) y++;
      return y;
    }

    hardDrop() {
      const p = this.piece;
      const y = this.ghostY();
      const d = y - p.y;
      p.y = y;
      this.score += 2 * d;
      this.onEvent('slam', this, d);
      this.lock();
    }

    lock() {
      const p = this.piece;
      let above = true;
      for (const [x, y] of this.cells()) {
        if (y >= 0) this.board[y][x] = p.type;
        if (y >= HIDDEN) above = false;
      }
      this.lastLocked = this.cells();
      this.piece = null;
      this.onEvent('lock', this);
      if (above) { this.die(); return; }
      const full = [];
      for (let r = 0; r < TOTAL; r++) if (this.board[r].every((v) => v)) full.push(r);
      if (full.length) {
        this.combo++;
        const n = full.length, lv = this.level + 1;
        this.score += LINE_SCORE[n] * lv + (this.combo > 0 ? 50 * this.combo * lv : 0);
        if (n === 4) this.crushes++;
        this.clearing = { rows: full, t: 0, dur: n === 4 ? 72 : 44, crushed: full.map(() => 0) };
        this.onEvent('clear', this, n);
        if (this.combo > 0) this.onEvent('combo', this, this.combo);
      } else {
        this.combo = -1;
        this.applyJunk();
        if (!this.dead) this.spawnDelay = ARE;
      }
    }

    finishClear() {
      const rows = this.clearing.rows;
      this.clearing = null;
      for (const r of rows) {
        this.board.splice(r, 1);
        this.board.unshift(new Array(COLS).fill(0));
      }
      const n = rows.length;
      const before = this.level;
      this.lines += n;
      this.level = this.startLevel + Math.floor(this.lines / 10);
      if (this.level > before) this.onEvent('levelup', this);
      if (this.board.every((row) => row.every((v) => !v))) {
        this.score += 2000 * (this.level + 1);
        this.onEvent('allclear', this);
      }
      if (this.versus) {
        this.pendingJunk -= Math.min(n, this.pendingJunk);
        const send = JUNK_SEND[n];
        if (send > 0) this.onEvent('send', this, send);
      }
      this.spawnDelay = ARE;
    }

    addJunk(n) {
      if (this.dead) return;
      this.pendingJunk = Math.min(this.pendingJunk + n, 12);
      this.onEvent('junkwarn', this, n);
    }

    applyJunk() {
      const n = this.pendingJunk;
      if (!n) return;
      this.pendingJunk = 0;
      const hole = Math.floor(this.junkRng() * COLS);
      let overflow = false;
      for (let i = 0; i < n; i++) {
        const top = this.board.shift();
        if (top.some((v) => v)) overflow = true;
        const row = new Array(COLS).fill(JUNK);
        row[hole] = 0;
        this.board.push(row);
      }
      this.onEvent('junk', this, n);
      if (overflow) this.die();
    }

    die() {
      if (this.dead) return;
      this.dead = true;
      this.deadT = 0;
      this.onEvent('dead', this);
    }

    /** Height of the stack in visible rows (0 = empty yard). */
    stackHeight() {
      for (let r = 0; r < TOTAL; r++) if (this.board[r].some((v) => v)) return TOTAL - r;
      return 0;
    }

    get danger() { return this.stackHeight() >= ROWS - 5; }

    tick(pad) {
      this.frame++;
      const jp = pad.pressed, held = pad.held;
      if (this.dead) { this.deadT++; return; }
      if (this.clearing) {
        this.clearing.t++;
        if (this.clearing.t >= this.clearing.dur) this.finishClear();
        return;
      }
      if (this.spawnDelay > 0) {
        if (this.dasDir && !(this.dasDir < 0 ? held.left : held.right)) this.dasDir = 0;
        if (--this.spawnDelay === 0) this.spawn();
        return;
      }
      if (!this.piece) return;

      if (!held.down || jp.down) this.downArmed = true;
      const upTurn = jp.up && this.upMode === 'turn';
      const upSlam = jp.up && this.upMode === 'slam';
      if (jp.turn || upTurn) this.rotate(1);
      if (jp.turnBack) this.rotate(-1);

      if (jp.left) { this.move(-1); this.dasDir = -1; this.dasT = 0; }
      else if (jp.right) { this.move(1); this.dasDir = 1; this.dasT = 0; }
      else if (this.dasDir) {
        const still = this.dasDir < 0 ? held.left : held.right;
        if (!still) {
          this.dasDir = held.left ? -1 : held.right ? 1 : 0;
          this.dasT = 0;
        } else {
          this.dasT++;
          if (this.dasT >= DAS_DELAY && (this.dasT - DAS_DELAY) % DAS_RATE === 0) this.move(this.dasDir);
        }
      }

      if (jp.slam || upSlam) { this.hardDrop(); return; }

      const soft = held.down && this.downArmed;
      let g = 1 / framesPerRow(this.level);
      if (soft) g = Math.max(g, 0.5);
      this.fall += g;
      while (this.fall >= 1) {
        this.fall -= 1;
        const p = this.piece;
        if (this.fits(p.type, p.rot, p.x, p.y + 1)) {
          p.y++;
          if (soft) this.score += 1;
        } else { this.fall = 0; break; }
      }
      if (this.grounded()) {
        this.lockT += soft ? 4 : 1;
        if (this.lockT >= LOCK_DELAY) this.lock();
      } else {
        this.lockT = 0;
      }
    }
  }

  JD.Core = {
    COLS, ROWS, HIDDEN, TOTAL, JUNK, SHAPES, ROT, LINE_SCORE, JUNK_SEND,
    framesPerRow, mulberry32, newPad, Player,
  };
})(typeof window !== 'undefined' ? (window.JD = window.JD || {}) : (globalThis.JD = globalThis.JD || {}));
