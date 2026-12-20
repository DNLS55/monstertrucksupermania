/* Junkyard Drop – pixel-art sprites and drawing helpers (all art is original and procedural). */
(function (JD) {
  'use strict';

  const C = JD.Core, F = JD.Font;
  const W = 640, H = 360, CELL = 14;
  const BW = C.COLS * CELL, BH = C.ROWS * CELL;
  const TRUCK_W = 40, TRUCK_H = 28;

  // Crate colours: 1 girder, 2 crate, 3 bolt, 4 zig, 5 zag, 6 hook, 7 crank, 8 scrap.
  const COLORS = [null, '#d0642c', '#e0b030', '#2fa48f', '#b84aa8', '#7cbd3a', '#4a8ad8', '#d04848', '#74747f'];

  function makeCanvas(w, h) {
    const c = document.createElement('canvas');
    c.width = w; c.height = h;
    return c;
  }

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; }
    else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
    return '#' + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1);
  }

  // ---------- crate sprites ----------
  function makeBlock(t) {
    const c = makeCanvas(CELL, CELL), x = c.getContext('2d');
    const base = COLORS[t], lt = shade(base, 0.38), dk = shade(base, -0.4), dd = shade(base, -0.7);
    const px = (X, Y, w, h, col) => { x.fillStyle = col; x.fillRect(X, Y, w, h); };
    px(0, 0, CELL, CELL, dd);
    px(1, 1, CELL - 2, CELL - 2, base);
    px(1, 1, CELL - 2, 1, lt); px(1, 1, 1, CELL - 2, lt);
    px(1, CELL - 2, CELL - 2, 1, dk); px(CELL - 2, 1, 1, CELL - 2, dk);
    const inner = (fn) => { for (let yy = 3; yy <= 10; yy++) for (let xx = 3; xx <= 10; xx++) if (fn(xx, yy)) px(xx, yy, 1, 1, dk); };
    switch (t) {
      case 1: px(2, 5, 10, 1, dk); px(2, 9, 10, 1, dk); px(2, 6, 10, 1, shade(base, 0.15)); break;
      case 2: inner((a, b) => a === b || a === 13 - b); break;
      case 3: px(5, 5, 4, 4, dk); px(6, 6, 2, 2, lt); break;
      case 4: inner((a, b) => (a + b) % 4 === 0); break;
      case 5: inner((a, b) => (a - b + 16) % 4 === 0); break;
      case 6: px(5, 2, 1, 10, dk); px(9, 2, 1, 10, dk); break;
      case 7: px(4, 4, 6, 1, dk); px(4, 9, 6, 1, dk); px(4, 4, 1, 6, dk); px(9, 4, 1, 6, dk); px(6, 6, 2, 2, lt); break;
      case 8: {
        const rnd = C.mulberry32(77);
        for (let i = 0; i < 14; i++) {
          const xx = 2 + Math.floor(rnd() * 10), yy = 2 + Math.floor(rnd() * 10);
          px(xx, yy, 1, 1, i % 3 === 0 ? '#8a4a2a' : i % 3 === 1 ? dk : lt);
        }
        px(3, 7, 7, 1, dk);
        break;
      }
      default: break;
    }
    if (t !== 8) { px(2, 2, 1, 1, lt); px(11, 2, 1, 1, lt); px(2, 11, 1, 1, lt); px(11, 11, 1, 1, lt); }
    return c;
  }

  function makeGhost(t) {
    const c = makeCanvas(CELL, CELL), x = c.getContext('2d');
    x.fillStyle = COLORS[t];
    x.fillRect(1, 1, CELL - 2, 1); x.fillRect(1, CELL - 2, CELL - 2, 1);
    x.fillRect(1, 1, 1, CELL - 2); x.fillRect(CELL - 2, 1, 1, CELL - 2);
    x.globalAlpha = 0.18; x.fillRect(2, 2, CELL - 4, CELL - 4);
    return c;
  }

  function makeFlat(t) {
    const c = makeCanvas(CELL, 4), x = c.getContext('2d');
    x.fillStyle = shade(COLORS[t], -0.6); x.fillRect(0, 0, CELL, 4);
    x.fillStyle = shade(COLORS[t], -0.2); x.fillRect(0, 1, CELL, 2);
    x.fillStyle = shade(COLORS[t], 0.2);
    for (let i = 1; i < CELL; i += 3) x.fillRect(i, 1, 1, 1);
    return c;
  }

  function makeMini(col, s) {
    const c = makeCanvas(s, s), x = c.getContext('2d');
    x.fillStyle = shade(col, -0.55); x.fillRect(0, 0, s, s);
    x.fillStyle = col; x.fillRect(0, 0, s - 1, s - 1);
    x.fillStyle = shade(col, 0.4); x.fillRect(0, 0, s - 1, 1); x.fillRect(0, 0, 1, s - 1);
    return c;
  }

  // ---------- monster truck ----------
  function makeTruck(frame) {
    const c = makeCanvas(TRUCK_W, TRUCK_H), x = c.getContext('2d');
    const px = (X, Y, w, h, col) => { x.fillStyle = col; x.fillRect(X, Y, w, h); };
    const R = '#e2402f', r = '#9c2619', hi = '#ff7a5c', Y = '#ffd23f', K = '#141418', G = '#8c8c99', g = '#50505c';
    // exhaust stack
    px(9, 0, 2, 8, g); px(8, 0, 4, 1, K);
    // bed
    px(1, 6, 15, 1, r); px(1, 7, 16, 5, R); px(1, 7, 16, 1, hi);
    // cab
    px(16, 1, 11, 11, R); px(16, 1, 11, 1, hi);
    px(18, 3, 7, 4, '#a8e6ff'); px(18, 6, 7, 1, '#5fb1d6'); px(21, 3, 1, 4, R);
    px(16, 1, 1, 11, r);
    // hood with flame decal
    px(27, 5, 9, 7, R); px(27, 5, 9, 1, hi);
    px(29, 9, 1, 1, Y); px(30, 8, 1, 2, Y); px(31, 9, 1, 1, '#ff9a2e'); px(32, 8, 1, 2, Y); px(33, 9, 1, 1, '#ff9a2e');
    // bumper and headlight
    px(36, 7, 2, 5, g); px(35, 6, 2, 2, '#fff6b0');
    // stripe and chassis
    px(1, 10, 35, 1, Y);
    px(3, 12, 32, 2, K);
    // springs
    px(9, 14, 2, 2, G); px(29, 14, 2, 2, G);
    // wheels
    wheel(x, 10, 19, frame);
    wheel(x, 30, 19, frame);
    return c;
  }

  function wheel(x, cx, cy, frame) {
    for (let yy = -8; yy <= 8; yy++) {
      for (let xx = -8; xx <= 8; xx++) {
        const d = Math.sqrt(xx * xx + yy * yy);
        if (d > 8.4) continue;
        let col = '#141418';
        if (d > 6.6) {
          const ang = Math.atan2(yy, xx) + frame * (Math.PI / 8);
          col = (Math.floor((ang / (Math.PI * 2)) * 16 + 32) % 2) ? '#2c2c34' : '#141418';
        } else if (d <= 3.2) col = d <= 1.2 ? '#50505c' : '#a0a0ae';
        x.fillStyle = col;
        x.fillRect(cx + xx, cy + yy, 1, 1);
      }
    }
  }

  // ---------- frames and grid ----------
  function makeFrame(w, h) {
    const c = makeCanvas(w + 8, h + 8), x = c.getContext('2d');
    x.fillStyle = '#1a1824'; x.fillRect(0, 0, w + 8, h + 8);
    x.fillStyle = '#5a5868'; x.fillRect(1, 1, w + 6, h + 6);
    x.fillStyle = '#8c8a9c'; x.fillRect(1, 1, w + 6, 1); x.fillRect(1, 1, 1, h + 6);
    x.fillStyle = '#34323f'; x.fillRect(1, h + 6, w + 6, 1); x.fillRect(w + 6, 1, 1, h + 6);
    x.fillStyle = '#1a1824'; x.fillRect(3, 3, w + 2, h + 2);
    x.fillStyle = '#b0aec0';
    for (let i = 8; i < w; i += 28) { x.fillRect(i + 4, 2, 1, 1); x.fillRect(i + 4, h + 5, 1, 1); }
    for (let i = 8; i < h; i += 28) { x.fillRect(2, i + 4, 1, 1); x.fillRect(w + 5, i + 4, 1, 1); }
    x.clearRect(4, 4, w, h);
    return c;
  }

  function makeGrid() {
    const c = makeCanvas(BW, BH), x = c.getContext('2d');
    x.fillStyle = '#0e0c18'; x.fillRect(0, 0, BW, BH);
    x.fillStyle = '#141224';
    for (let col = 0; col < C.COLS; col += 2) x.fillRect(col * CELL, 0, CELL, BH);
    x.fillStyle = '#26233c';
    for (let r = 1; r < C.ROWS; r++) for (let col = 1; col < C.COLS; col++) x.fillRect(col * CELL, r * CELL, 1, 1);
    return c;
  }

  // ---------- background ----------
  const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5];
  function makeBackground() {
    const c = makeCanvas(W, H), x = c.getContext('2d');
    const sky = ['#0a0718', '#120c2a', '#1c1238', '#2a1846', '#3c1f52', '#542858', '#6e3358'];
    const horizon = 250;
    const rgb = sky.map((h) => { const n = parseInt(h.slice(1), 16); return [n >> 16, (n >> 8) & 255, n & 255]; });
    const img = x.createImageData(W, horizon);
    for (let y = 0; y < horizon; y++) {
      const t = (y / horizon) * (sky.length - 1);
      for (let xx = 0; xx < W; xx++) {
        const th = BAYER[(y % 4) * 4 + (xx % 4)] / 16;
        const col = rgb[Math.min(sky.length - 1, Math.floor(t + th))];
        const o = (y * W + xx) * 4;
        img.data[o] = col[0]; img.data[o + 1] = col[1]; img.data[o + 2] = col[2]; img.data[o + 3] = 255;
      }
    }
    x.putImageData(img, 0, 0);
    const rnd = C.mulberry32(2026);
    for (let i = 0; i < 140; i++) {
      const sx = Math.floor(rnd() * W), sy = Math.floor(rnd() * 190);
      x.fillStyle = rnd() < 0.2 ? '#fff6c8' : '#9a90c8';
      x.fillRect(sx, sy, 1, 1);
    }
    // moon
    for (let yy = -15; yy <= 15; yy++) for (let xx = -15; xx <= 15; xx++) {
      const d = Math.sqrt(xx * xx + yy * yy);
      if (d <= 14.5) { x.fillStyle = d > 12.5 ? '#d8d0a0' : '#f4eec8'; x.fillRect(575 + xx, 44 + yy, 1, 1); }
    }
    x.fillStyle = '#d0c898'; x.fillRect(570, 38, 4, 3); x.fillRect(579, 48, 3, 3); x.fillRect(568, 50, 2, 2);
    // far junk hills
    hills(x, rnd, 205, 34, '#24163c', 5);
    // crane
    x.fillStyle = '#1a1030';
    x.fillRect(560, 120, 6, 160); x.fillRect(470, 118, 120, 4);
    for (let i = 0; i < 160; i += 8) { x.fillRect(556, 120 + i, 14, 1); }
    x.fillRect(500, 122, 1, 40); x.fillRect(490, 162, 21, 6);
    // near junk hills with car and tyre silhouettes
    hills(x, rnd, 245, 30, '#170e28', 3);
    for (let i = 0; i < 9; i++) {
      const cx = Math.floor(rnd() * W), cy = 236 + Math.floor(rnd() * 20);
      x.fillStyle = '#170e28';
      x.fillRect(cx, cy, 34, 9); x.fillRect(cx + 8, cy - 6, 16, 6);
      x.fillStyle = '#2a1c40'; x.fillRect(cx + 10, cy - 4, 5, 3); x.fillRect(cx + 17, cy - 4, 5, 3);
    }
    // ground
    x.fillStyle = '#120a1e'; x.fillRect(0, 268, W, H - 268);
    for (let i = 0; i < 300; i++) {
      x.fillStyle = rnd() < 0.5 ? '#1c1230' : '#0c0614';
      x.fillRect(Math.floor(rnd() * W), 268 + Math.floor(rnd() * (H - 268)), 2, 1);
    }
    // tyre stacks at the edges
    tyreStack(x, 8, 330, 4); tyreStack(x, 612, 330, 3); tyreStack(x, 36, 330, 2);
    return c;
  }

  function hills(x, rnd, base, amp, col, step) {
    x.fillStyle = col;
    let h = amp / 2;
    for (let xx = 0; xx < W; xx += step) {
      h += (rnd() - 0.5) * 10;
      h = Math.max(4, Math.min(amp, h));
      x.fillRect(xx, base - h, step, H - base + h);
    }
  }

  function tyreStack(x, cx, by, n) {
    for (let i = 0; i < n; i++) {
      const y = by - i * 7;
      x.fillStyle = '#08040e'; x.fillRect(cx - 10, y - 6, 20, 7);
      x.fillStyle = '#241a34'; x.fillRect(cx - 9, y - 5, 18, 1);
      x.fillStyle = '#04020a'; x.fillRect(cx - 4, y - 4, 8, 3);
    }
  }

  // ---------- sprite store ----------
  const S = {};
  function init() {
    S.blocks = COLORS.map((c, i) => (c ? makeBlock(i) : null));
    S.ghosts = COLORS.map((c, i) => (c ? makeGhost(i) : null));
    S.flats = COLORS.map((c, i) => (c ? makeFlat(i) : null));
    S.minis = { 4: COLORS.map((c) => (c ? makeMini(c, 4) : null)), 7: COLORS.map((c) => (c ? makeMini(c, 7) : null)) };
    S.truck = [0, 1, 2, 3].map(makeTruck);
    S.frame = makeFrame(BW, BH);
    S.nextFrame = makeFrame(4 * CELL, 3 * CELL);
    S.grid = makeGrid();
    S.bg = makeBackground();
  }

  // ---------- drawing ----------
  function truckFront(c, i) {
    const big = c.rows.length === 4;
    const n = big ? 1 : c.rows.length;
    const idx = big ? 0 : i;
    const travel = c.dur - 14 - (n - 1) * 5;
    const p = Math.max(0, Math.min(1, (c.t - idx * 5) / travel));
    const len = big ? TRUCK_W * 2 : TRUCK_W;
    return -12 + p * (BW + len + 12);
  }

  function crushedCount(front) {
    return Math.max(0, Math.min(C.COLS, Math.ceil((front - 13) / CELL)));
  }

  function drawTruck(ctx, front, groundY, s, frame, flip) {
    const img = S.truck[(frame >> 1) & 3];
    const bounce = ((frame >> 2) & 1) ? 0 : s;
    const w = TRUCK_W * s, h = TRUCK_H * s;
    if (flip) {
      ctx.save();
      ctx.translate(front, 0); ctx.scale(-1, 1);
      ctx.drawImage(img, 0, groundY - h - bounce + (s > 1 ? 0 : 0), w, h);
      ctx.restore();
    } else {
      ctx.drawImage(img, front - w, groundY - h - bounce, w, h);
    }
  }

  function drawPiece(ctx, type, rot, x, y, cells) {
    for (const [cx, cy] of C.ROT[type][rot]) ctx.drawImage(cells[type], x + cx * CELL, y + cy * CELL);
  }

  function drawNext(ctx, type, x, y) {
    ctx.drawImage(S.nextFrame, x - 4, y - 4);
    ctx.fillStyle = '#0e0c18'; ctx.fillRect(x, y, 4 * CELL, 3 * CELL);
    if (!type) return;
    const cs = C.ROT[type][0];
    let minX = 9, maxX = -1, minY = 9, maxY = -1;
    for (const [a, b] of cs) { minX = Math.min(minX, a); maxX = Math.max(maxX, a); minY = Math.min(minY, b); maxY = Math.max(maxY, b); }
    const w = (maxX - minX + 1) * CELL, h = (maxY - minY + 1) * CELL;
    const ox = x + Math.round((4 * CELL - w) / 2) - minX * CELL;
    const oy = y + Math.round((3 * CELL - h) / 2) - minY * CELL;
    drawPiece(ctx, type, 0, ox, oy, S.blocks);
  }

  function drawBoard(ctx, pl, bx, by, o) {
    o = o || {};
    ctx.drawImage(S.frame, bx - 4, by - 4);
    if (pl.danger && !pl.dead && (pl.frame % 40) < 20) {
      ctx.fillStyle = '#ff3040';
      ctx.fillRect(bx - 3, by - 3, BW + 6, 1); ctx.fillRect(bx - 3, by + BH + 2, BW + 6, 1);
      ctx.fillRect(bx - 3, by - 3, 1, BH + 6); ctx.fillRect(bx + BW + 2, by - 3, 1, BH + 6);
    }
    ctx.drawImage(S.grid, bx, by);
    const c = pl.clearing;
    const rowIndex = c ? new Map(c.rows.map((r, i) => [r, i])) : null;
    for (let r = C.HIDDEN; r < C.TOTAL; r++) {
      const y = by + (r - C.HIDDEN) * CELL;
      const ci = rowIndex ? rowIndex.get(r) : undefined;
      const crushed = ci !== undefined ? crushedCount(truckFront(c, ci)) : 0;
      const row = pl.board[r];
      for (let col = 0; col < C.COLS; col++) {
        const v = row[col];
        if (!v) continue;
        const x = bx + col * CELL;
        if (ci !== undefined) {
          if (col < crushed) { ctx.drawImage(S.flats[v], x, y + CELL - 4); continue; }
          ctx.drawImage(S.blocks[v], x, y);
          if ((pl.frame >> 2) & 1) { ctx.fillStyle = 'rgba(255,255,255,0.4)'; ctx.fillRect(x, y, CELL, CELL); }
          continue;
        }
        ctx.drawImage(S.blocks[v], x, y);
      }
    }
    if (pl.dead) {
      const n = Math.min(C.ROWS, pl.deadT >> 1);
      for (let i = 0; i < n; i++) {
        const y = by + (C.ROWS - 1 - i) * CELL;
        for (let col = 0; col < C.COLS; col++) ctx.drawImage(S.blocks[8], bx + col * CELL, y);
      }
    } else if (pl.piece) {
      const p = pl.piece;
      if (o.shadow) {
        const gy = pl.ghostY();
        if (gy !== p.y) {
          for (const [cx, cy] of C.ROT[p.type][p.rot]) {
            const rr = gy + cy;
            if (rr >= C.HIDDEN) ctx.drawImage(S.ghosts[p.type], bx + (p.x + cx) * CELL, by + (rr - C.HIDDEN) * CELL);
          }
        }
      }
      for (const [cx, cy] of C.ROT[p.type][p.rot]) {
        const rr = p.y + cy;
        if (rr >= C.HIDDEN) ctx.drawImage(S.blocks[p.type], bx + (p.x + cx) * CELL, by + (rr - C.HIDDEN) * CELL);
      }
    }
    if (c) {
      ctx.save();
      ctx.beginPath(); ctx.rect(bx, by - 40, BW, BH + 40); ctx.clip();
      if (c.rows.length === 4) {
        const bottom = by + (c.rows[3] - C.HIDDEN + 1) * CELL;
        drawTruck(ctx, bx + truckFront(c, 0), bottom, 2, pl.frame);
      } else {
        c.rows.forEach((r, i) => drawTruck(ctx, bx + truckFront(c, i), by + (r - C.HIDDEN + 1) * CELL, 1, pl.frame + i));
      }
      ctx.restore();
    }
  }

  function panel(ctx, x, y, w, h, solid) {
    ctx.fillStyle = solid ? '#0a0814' : 'rgba(8,6,16,0.82)'; ctx.fillRect(x, y, w, h);
    ctx.fillStyle = '#3a3650';
    ctx.fillRect(x, y, w, 1); ctx.fillRect(x, y + h - 1, w, 1); ctx.fillRect(x, y, 1, h); ctx.fillRect(x + w - 1, y, 1, h);
  }

  /** Draws a word built from little crates (used for the logo). */
  function blockWord(ctx, word, cx, y, s, colors, drop) {
    const adv = 6 * s;
    const w = word.length * adv - s;
    let x0 = Math.round(cx - w / 2);
    for (let i = 0; i < word.length; i++) {
      const g = F.GLYPHS[word[i]] || F.GLYPHS[' '];
      const dy = drop ? drop(i) : 0;
      const img = S.minis[s][colors[i % colors.length]];
      for (let r = 0; r < 7; r++) for (let k = 0; k < 5; k++) {
        if (g[r].charCodeAt(k) === 35) {
          ctx.fillStyle = '#000';
          ctx.fillRect(x0 + k * s + 1, y + dy + r * s + 1, s, s);
          ctx.drawImage(img, x0 + k * s, y + dy + r * s);
        }
      }
      x0 += adv;
    }
  }

  JD.Gfx = {
    W, H, CELL, BW, BH, TRUCK_W, TRUCK_H, COLORS, S,
    init, makeCanvas, shade, truckFront, crushedCount, drawTruck, drawPiece, drawNext, drawBoard, panel, blockWord,
  };
})(window.JD = window.JD || {});
