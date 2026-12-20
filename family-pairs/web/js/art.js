/* Family Pairs – original pixel art, drawn in code: portraits, card pictures, card backs, background. */
(function (JD) {
  'use strict';

  const SZ = 24; // every picture is 24×24 pixels, drawn at 2× or 3×
  const SKIN = { light: '#f8dcc4', fair: '#f2c9a4', tan: '#e2ad80', medium: '#c98e62', brown: '#a06a44', deep: '#6e4529' };

  function makeCanvas(w, h) { const c = document.createElement('canvas'); c.width = w; c.height = h; return c; }
  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
    return '#' + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1);
  }

  /** A tiny pixel painter for one 24×24 picture. */
  function painter() {
    const c = makeCanvas(SZ, SZ), x = c.getContext('2d');
    const P = (px, py, col) => { x.fillStyle = col; x.fillRect(px, py, 1, 1); };
    const R = (px, py, w, h, col) => { x.fillStyle = col; x.fillRect(px, py, w, h); };
    const E = (cx, cy, rx, ry, col, test) => {
      x.fillStyle = col;
      for (let py = Math.floor(cy - ry); py <= Math.ceil(cy + ry); py++) {
        for (let px = Math.floor(cx - rx); px <= Math.ceil(cx + rx); px++) {
          const dx = (px + 0.5 - cx) / rx, dy = (py + 0.5 - cy) / ry;
          if (dx * dx + dy * dy <= 1 && (!test || test(px, py))) x.fillRect(px, py, 1, 1);
        }
      }
    };
    const D = (cx, cy, r, col, test) => E(cx, cy, r, r, col, test);
    const L = (x0, y0, x1, y1, col) => { // pixel line
      const n = Math.max(Math.abs(x1 - x0), Math.abs(y1 - y0)) || 1;
      for (let i = 0; i <= n; i++) P(Math.round(x0 + ((x1 - x0) * i) / n), Math.round(y0 + ((y1 - y0) * i) / n), col);
    };
    return { c, x, P, R, E, D, L };
  }

  // ---------------- portraits ----------------
  function portrait(o) {
    const { c, P, R, E, D } = painter();
    const skin = SKIN[o.skin] || o.skin || SKIN.fair, sk2 = shade(skin, -0.18), hair = o.hair || '#3a2a1a', h2 = shade(hair, 0.25);
    R(0, 0, SZ, SZ, o.bg || '#dde');
    // long hair behind the head
    if (o.style === 'long') { E(12, 13, 8, 10, hair); R(4, 13, 16, 8, hair); }
    if (o.style === 'bob') { E(12, 11, 8.2, 8.5, hair); R(4, 11, 16, 5, hair); }
    if (o.style === 'ponytail') { D(19.5, 7, 3, hair); R(19, 8, 3, 8, hair); P(20, 16, hair); P(19, 9, h2); }
    if (o.style === 'bun') D(12, 2.5, 3, hair);
    if (o.style === 'curly') { for (const [a, b] of [[6, 6], [9, 3.5], [12, 3], [15, 3.5], [18, 6], [5, 9.5], [19, 9.5]]) D(a, b, 3, hair); }
    // shoulders and shirt
    E(12, 25, 10, 6.5, o.shirt || '#58a');
    if (o.suit) {
      E(12, 25, 10, 6.5, o.suit);
      R(10, 19, 4, 5, '#ffffff'); P(9, 19, '#ffffff'); P(14, 19, '#ffffff');
      if (o.tie) { R(11, 19, 2, 1, o.tie); R(11, 20, 2, 4, o.tie); P(12, 23, shade(o.tie, -0.3)); }
    } else {
      E(12, 19.5, 2.6, 1.6, shade(o.shirt || '#58a', -0.25)); // collar shadow
    }
    R(10, 16, 4, 3, sk2); // neck
    // face
    E(12, 11, 6, 7, skin);
    P(5, 11, skin); P(5, 12, sk2); P(18, 11, skin); P(18, 12, sk2); // ears
    E(12, 17.3, 3.5, 0.8, sk2, (px, py) => py >= 17); // chin shadow
    // hair on top
    const top = (px, py) => py <= 7;
    switch (o.style) {
      case 'bald': E(12, 5.5, 5, 2, shade(skin, 0.15), top); R(6, 8, 1, 3, hair); R(17, 8, 1, 3, hair); break;
      case 'spiky':
        E(12, 7, 6.6, 4, hair, top); R(6, 6, 1, 4, hair); R(17, 6, 1, 4, hair);
        for (const sx of [6, 9, 12, 15]) { P(sx, 2, hair); P(sx + 1, 1, hair); P(sx + 1, 2, hair); }
        R(7, 7, 3, 1, hair); R(12, 7, 2, 1, hair); P(10, 4, h2); P(14, 4, h2);
        break;
      case 'side':
        E(12, 7, 6.6, 4, hair, top); R(6, 6, 1, 4, hair); R(17, 6, 1, 4, hair);
        R(9, 7, 8, 1, hair); P(8, 7, hair); P(15, 4, h2); P(16, 5, h2);
        break;
      case 'swept':
        E(12, 6.5, 7, 4.5, hair, (px, py) => py <= 7); R(5, 6, 2, 4, hair); R(17, 6, 2, 4, hair);
        R(6, 3, 12, 1, h2); R(8, 7, 9, 1, hair); P(18, 5, hair); P(19, 6, hair);
        break;
      case 'long': case 'bob': case 'ponytail': case 'bun':
        E(12, 7, 6.6, 4.2, hair, top); R(6, 6, 1, o.style === 'long' || o.style === 'bob' ? 8 : 4, hair);
        R(17, 6, 1, o.style === 'long' || o.style === 'bob' ? 8 : 4, hair);
        R(7, 7, 4, 1, hair); R(13, 7, 4, 1, hair); P(9, 4, h2); P(10, 4, h2);
        break;
      case 'curly': E(12, 7, 6.6, 4, hair, top); R(6, 6, 1, 3, hair); R(17, 6, 1, 3, hair); P(9, 7, hair); P(14, 7, hair); break;
      default: E(12, 7, 6.6, 4, hair, top); R(6, 6, 1, 4, hair); R(17, 6, 1, 4, hair); R(8, 7, 8, 1, hair); P(10, 4, h2);
    }
    if (o.bow) { R(6, 4, 2, 3, o.bow); R(9, 4, 2, 3, o.bow); P(8, 5, shade(o.bow, -0.3)); }
    // face details
    R(9, 10, 1, 2, o.eyes || '#222'); R(14, 10, 1, 2, o.eyes || '#222');
    P(8, 9, shade(hair, -0.1)); P(9, 9, shade(hair, -0.1)); P(14, 9, shade(hair, -0.1)); P(15, 9, shade(hair, -0.1)); // brows
    P(11, 12, sk2); P(12, 13, sk2); // nose
    P(8, 13, '#f09a9a'); P(15, 13, '#f09a9a'); // cheeks
    if (o.beard) { E(12, 15, 5, 3.4, o.beard, (px, py) => py >= 13); }
    R(10, 15, 4, 1, '#9a3a3a'); P(9, 14, '#9a3a3a'); P(14, 14, '#9a3a3a'); // smile
    if (o.glasses) {
      const g = '#2a2a3a';
      R(7, 9, 4, 1, g); R(7, 12, 4, 1, g); R(7, 9, 1, 4, g); R(10, 9, 1, 4, g);
      R(13, 9, 4, 1, g); R(13, 12, 4, 1, g); R(13, 9, 1, 4, g); R(16, 9, 1, 4, g);
      R(11, 10, 2, 1, g); P(6, 10, g); P(17, 10, g);
    }
    return c;
  }

  function catFace(o) {
    const { c, R, E, P } = painter();
    const fur = o.fur || '#999', f2 = shade(fur, -0.25), patch = o.patch || shade(fur, 0.5);
    R(0, 0, SZ, SZ, o.bg || '#dde');
    E(12, 24, 9, 5, f2);
    for (let i = 0; i < 5; i++) { R(4 + i, 2 + i, 5 - i, 1, fur); R(15, 2 + i, 5 - i, 1, fur); }
    R(15, 2, 1, 1, fur); for (let i = 0; i < 5; i++) R(20 - (5 - i), 2 + i, 5 - i, 1, fur);
    P(6, 5, '#f0a0b0'); P(17, 5, '#f0a0b0');
    E(12, 12.5, 8, 7, fur);
    E(12, 15.5, 4.5, 3.2, patch);
    R(8, 10, 2, 3, o.eyes || '#e0c030'); R(14, 10, 2, 3, o.eyes || '#e0c030'); P(8, 11, '#111'); P(15, 11, '#111');
    P(11, 14, '#e06070'); P(12, 14, '#e06070'); P(11, 16, '#7a4a4a'); P(12, 16, '#7a4a4a');
    for (const [a, b, d] of [[2, 14, -1], [2, 16, 0], [21, 14, -1], [21, 16, 0]]) { R(a, b, 3, 1, '#ffffff'); P(a + (a < 10 ? 0 : 2), b + d, '#ffffff'); }
    return c;
  }

  function guestFace(col) {
    const { c, R, E } = painter();
    R(0, 0, SZ, SZ, shade(col, 0.55));
    E(12, 25, 10, 6.5, shade(col, -0.2));
    E(12, 10.5, 6, 7, shade(col, -0.05));
    const F = JD.Font;
    F.draw(c.getContext('2d'), '?', 12, 7, '#ffffff', 1, 'center');
    return c;
  }

  // ---------------- card pictures (all original designs) ----------------
  const PICS = {
    truck: { name: 'MONSTER TRUCK', bg: '#cfe8ff', draw(p) {
      const { R, D, P } = p;
      R(0, 18, SZ, 6, '#9a7a50');
      R(4, 8, 16, 5, '#e0342c'); R(11, 4, 7, 5, '#e0342c'); R(12, 5, 2, 3, '#bfefff'); R(15, 5, 2, 3, '#bfefff');
      R(4, 8, 16, 1, '#ff6a50'); R(6, 10, 4, 1, '#ffd23f'); R(18, 9, 2, 1, '#ffe080');
      R(5, 13, 14, 1, '#555');
      for (const wx of [7, 17]) { D(wx, 17, 4.2, '#1e1e24'); D(wx, 17, 1.6, '#9a9aa8'); P(wx - 3, 15, '#444'); }
    } },
    elephant: { name: 'BLUE ELEPHANT', bg: '#fff0c0', draw(p) {
      const { R, E, D, P } = p;
      E(13, 13, 8, 6, '#4a8ad8'); D(7, 10, 5, '#4a8ad8'); E(9, 9, 3.5, 4, '#7aaef0');
      R(3, 13, 2, 7, '#4a8ad8'); P(2, 19, '#4a8ad8'); P(3, 20, '#4a8ad8');
      R(8, 17, 3, 5, '#3a72bf'); R(16, 17, 3, 5, '#3a72bf'); R(12, 17, 2, 4, '#3a72bf');
      P(6, 9, '#ffffff'); P(5, 9, '#1a1a2a'); P(5, 13, '#ffffff'); P(20, 11, '#3a72bf'); P(21, 12, '#3a72bf');
    } },
    hero: { name: 'SUPER HERO', bg: '#ffe7b0', draw(p) {
      const { R, E, P } = p;
      E(12, 18, 9, 6, '#d03040'); // cape
      R(8, 11, 8, 9, '#3060d0'); R(8, 14, 8, 2, '#ffd23f'); E(12, 13, 2, 1.5, '#ffd23f');
      E(12, 6.5, 4, 4.5, '#f2c9a4'); R(8, 2, 8, 3, '#2a1d16'); R(8, 6, 8, 2, '#3060d0'); P(10, 6, '#fff'); P(13, 6, '#fff');
      R(9, 20, 2, 4, '#3060d0'); R(13, 20, 2, 4, '#3060d0'); R(5, 11, 3, 2, '#3060d0'); R(16, 8, 3, 2, '#3060d0'); R(18, 6, 2, 2, '#f2c9a4');
      P(11, 9, '#9a3a3a'); P(12, 9, '#9a3a3a');
    } },
    spider: { name: 'SPIDER', bg: '#e0e8f0', draw(p) {
      const { E, D, L, P } = p;
      L(12, 0, 12, 6, '#9aa0b0');
      for (const [a, b, c2, d] of [[8, 10, 2, 6], [8, 12, 1, 12], [8, 14, 2, 19], [9, 15, 4, 22], [16, 10, 22, 6], [16, 12, 23, 12], [16, 14, 22, 19], [15, 15, 20, 22]]) L(a, b, c2, d, '#2a2030');
      E(12, 14, 5, 5, '#3a2a48'); D(12, 9, 3.2, '#3a2a48');
      P(11, 8, '#ffffff'); P(13, 8, '#ffffff'); P(11, 9, '#e03040'); P(13, 9, '#e03040');
      E(12, 14, 2, 2, '#e03040');
    } },
    bat: { name: 'BAT', bg: '#2a2448', draw(p) {
      const { E, D, P, R } = p;
      D(18, 5, 3, '#fff6c0');
      E(12, 13, 3.5, 4, '#3a3048');
      for (let i = 0; i < 9; i++) { R(3 + i, 10 - Math.abs(4 - i) * 0.5 | 0, 1, 4, '#4a3e5e'); R(12 + i, 10 - Math.abs(4 - i) * 0.5 | 0, 1, 4, '#4a3e5e'); }
      P(2, 13, '#4a3e5e'); P(21, 13, '#4a3e5e'); P(6, 14, '#4a3e5e'); P(17, 14, '#4a3e5e');
      P(10, 9, '#3a3048'); P(14, 9, '#3a3048');
      P(11, 12, '#ffd23f'); P(13, 12, '#ffd23f'); P(12, 15, '#ffffff');
    } },
    robot: { name: 'SPACE ROBOT', bg: '#1e2a48', draw(p) {
      const { R, P, D } = p;
      for (const [sx, sy] of [[2, 3], [20, 5], [4, 19], [21, 18], [17, 2]]) P(sx, sy, '#ffffff');
      R(11, 2, 2, 3, '#c0c0d0'); D(12, 2, 1.3, '#ff4040');
      R(7, 5, 10, 8, '#b8c0d8'); R(8, 7, 3, 3, '#40e0ff'); R(13, 7, 3, 3, '#40e0ff'); R(9, 11, 6, 1, '#606880');
      R(6, 14, 12, 8, '#9aa4c4'); R(9, 16, 6, 3, '#ffd23f'); P(10, 17, '#ff4040'); P(13, 17, '#40ff80');
      R(3, 14, 3, 6, '#b8c0d8'); R(18, 14, 3, 6, '#b8c0d8'); R(8, 22, 3, 2, '#606880'); R(13, 22, 3, 2, '#606880');
    } },
    tuktuk: { name: 'TUK-TUK', bg: '#ffe0d0', draw(p) {
      const { R, D } = p;
      R(0, 20, SZ, 4, '#888');
      R(3, 5, 17, 2, '#2a7a4a'); R(4, 7, 1, 7, '#333'); R(18, 7, 1, 7, '#333');
      R(3, 12, 18, 6, '#38a868'); R(9, 8, 8, 5, '#ffd23f'); R(20, 13, 2, 3, '#ffe080'); R(3, 12, 18, 1, '#5ac888');
      for (const wx of [6, 18]) { D(wx, 19, 2.6, '#1e1e24'); D(wx, 19, 1, '#aaa'); }
    } },
    cat: { name: 'CAT', bg: '#e8f0d8', draw(p) {
      const { E, P, R, L } = p;
      E(12, 17, 7, 6, '#f0a040'); E(12, 10, 6, 5, '#f0a040');
      for (let i = 0; i < 3; i++) { R(6 + i, 4 + i, 3 - i, 1, '#f0a040'); R(15 + i, 6 - i, 3 - i, 1, '#f0a040'); }
      R(7, 4, 1, 2, '#f0a040'); R(16, 4, 1, 2, '#f0a040');
      R(9, 9, 1, 2, '#2a4a2a'); R(14, 9, 1, 2, '#2a4a2a'); P(11, 12, '#e06070'); P(12, 12, '#e06070');
      L(4, 11, 8, 12, '#ffffff'); L(16, 12, 20, 11, '#ffffff');
      R(9, 15, 1, 4, '#d0802a'); R(14, 15, 1, 4, '#d0802a'); L(19, 21, 22, 15, '#f0a040');
    } },
    dog: { name: 'DOG', bg: '#d8ecff', draw(p) {
      const { E, P, R, D } = p;
      E(12, 18, 7, 5, '#c08a5a'); E(12, 10, 6, 5.5, '#c08a5a');
      E(5.5, 10, 2, 4, '#7a5030'); E(18.5, 10, 2, 4, '#7a5030');
      E(12, 13, 3, 2, '#e8c8a0'); D(12, 11.5, 1.2, '#2a1a10');
      P(9, 8, '#2a1a10'); P(15, 8, '#2a1a10'); R(11, 14, 2, 2, '#e05070');
      R(7, 21, 3, 3, '#a07040'); R(14, 21, 3, 3, '#a07040');
    } },
    rocket: { name: 'ROCKET', bg: '#202848', draw(p) {
      const { R, E, P, D } = p;
      for (const [sx, sy] of [[3, 4], [19, 3], [5, 16], [20, 14], [2, 10]]) P(sx, sy, '#ffffff');
      E(12, 10, 4, 8, '#e8e8f0'); E(12, 4, 2.5, 3, '#e03040', (x, y) => y <= 4);
      D(12, 9, 1.8, '#40a0ff'); R(7, 14, 2, 5, '#e03040'); R(15, 14, 2, 5, '#e03040');
      R(10, 18, 4, 1, '#888'); R(10, 19, 4, 2, '#ffd23f'); R(11, 21, 2, 2, '#ff7a30');
    } },
    mango: { name: 'MANGO', bg: '#e8ffe0', draw(p) {
      const { E, R, P } = p;
      E(12, 14, 7, 8, '#ffb020'); E(10, 12, 3, 4, '#ffd060'); E(15, 16, 3, 3, '#f08a10');
      R(12, 4, 1, 3, '#5a3a20'); E(15, 5, 3, 1.5, '#3aa040'); P(9, 10, '#fff0a0');
    } },
    icecream: { name: 'ICE CREAM', bg: '#e0f4ff', draw(p) {
      const { E, D, P, L } = p;
      for (let i = 0; i < 10; i++) L(7 + i * 0.3, 12 + i, 17 - i * 0.3, 12 + i, i % 2 ? '#c08040' : '#d89a50');
      D(12, 10, 5, '#ff9ac0'); D(9, 7, 3.5, '#fff0d8'); D(15, 7, 3.5, '#a0e0ff');
      D(12, 3, 1.5, '#e02030'); P(12, 1, '#2a8a2a'); P(10, 9, '#ffffff'); P(14, 11, '#e05080');
      E(12, 12, 6, 1, '#ff9ac0');
    } },
    star: { name: 'STAR', bg: '#283060', draw(p) {
      const { P } = p;
      const pts = []; for (let i = 0; i < 10; i++) { const r = i % 2 ? 4.5 : 10.5, a = -Math.PI / 2 + (i * Math.PI) / 5; pts.push([12 + r * Math.cos(a), 12.5 + r * Math.sin(a)]); }
      const inside = (x, y) => { let c = false; for (let i = 0, j = 9; i < 10; j = i++) { const [xi, yi] = pts[i], [xj, yj] = pts[j]; if ((yi > y) !== (yj > y) && x < ((xj - xi) * (y - yi)) / (yj - yi) + xi) c = !c; } return c; };
      for (let y = 0; y < SZ; y++) for (let x = 0; x < SZ; x++) if (inside(x + 0.5, y + 0.5)) P(x, y, y < 11 ? '#ffe060' : '#ffc820');
      P(10, 12, '#2a2a3a'); P(14, 12, '#2a2a3a'); P(11, 14, '#c05030'); P(12, 15, '#c05030'); P(13, 14, '#c05030');
    } },
    ball: { name: 'FOOTBALL', bg: '#bfe8a8', draw(p) {
      const { D, R } = p;
      R(0, 19, SZ, 5, '#5aa83a');
      D(12, 11, 8.5, '#f8f8f8'); D(12, 11, 2.6, '#22222a');
      for (const [a, b] of [[12, 3.6], [5, 9], [19, 9], [7.5, 17], [16.5, 17]]) D(a, b, 1.8, '#22222a');
    } },
    fish: { name: 'FISH', bg: '#9ad8ff', draw(p) {
      const { E, P, R } = p;
      for (const [bx, by] of [[3, 4], [5, 2], [19, 3]]) P(bx, by, '#e8f8ff');
      E(11, 12, 7, 5, '#ff8a30'); R(17, 8, 2, 9, '#ff6a20'); R(19, 6, 2, 13, '#ff6a20');
      R(9, 7, 1, 10, '#ffffff'); R(13, 8, 1, 8, '#ffffff'); P(6, 10, '#ffffff'); P(6, 11, '#1a1a2a'); P(4, 14, '#c03020');
    } },
    sun: { name: 'SUN', bg: '#9ad0ff', draw(p) {
      const { D, L, P, R } = p;
      for (let i = 0; i < 8; i++) { const a = (i * Math.PI) / 4; L(12 + 7 * Math.cos(a), 12 + 7 * Math.sin(a), 12 + 11 * Math.cos(a), 12 + 11 * Math.sin(a), '#ffb020'); }
      D(12, 12, 6.5, '#ffd23f');
      P(10, 10, '#5a3a10'); P(14, 10, '#5a3a10'); R(10, 14, 4, 1, '#c05030'); P(9, 13, '#c05030'); P(14, 13, '#c05030');
    } },
    duck: { name: 'DUCK', bg: '#a8dcff', draw(p) {
      const { E, D, R, P } = p;
      R(0, 18, SZ, 6, '#5aa0e0'); E(12, 16, 8, 4.5, '#ffd23f'); D(8, 9, 4, '#ffd23f'); R(2, 9, 3, 2, '#ff8a20');
      P(8, 8, '#1a1a2a'); E(14, 15, 4, 2, '#f0b820');
    } },
  };

  // friendly cartoon portraits of famous people (made with the same portrait painter)
  const FAMOUS = {
    trump: { name: 'TRUMP', portrait: { skin: '#f0b888', hair: '#f0d070', style: 'swept', eyes: '#3a5a8a', suit: '#1e2a58', tie: '#d02030', bg: '#ffe7b0' } },
    musk: { name: 'MUSK', portrait: { skin: 'light', hair: '#4a3626', style: 'side', eyes: '#3a5a4a', shirt: '#1e1e28', bg: '#c8d8f0' } },
  };

  // ---------------- card back and background ----------------
  function cardBack(w, h) {
    const c = makeCanvas(w, h), x = c.getContext('2d');
    x.fillStyle = '#2a1e5a'; x.fillRect(0, 0, w, h);
    for (let y = 2; y < h - 2; y += 6) for (let i = 2; i < w - 2; i += 6) {
      x.fillStyle = ((i + y) / 6) % 2 ? '#3a2c78' : '#33266a'; x.fillRect(i, y, 4, 4);
    }
    x.fillStyle = '#ffd23f'; x.fillRect(0, 0, w, 2); x.fillRect(0, h - 2, w, 2); x.fillRect(0, 0, 2, h); x.fillRect(w - 2, 0, 2, h);
    x.fillStyle = '#7a5cff'; x.fillRect(3, 3, w - 6, 1); x.fillRect(3, h - 4, w - 6, 1); x.fillRect(3, 3, 1, h - 6); x.fillRect(w - 4, 3, 1, h - 6);
    const s = w >= 70 ? 4 : 3;
    x.fillStyle = '#1a1240'; x.fillRect(w / 2 - 5 * s, h / 2 - 6 * s, 10 * s, 12 * s);
    JD.Font.draw(x, '?', Math.round(w / 2), Math.round(h / 2 - 3.5 * s), '#ffd23f', s, 'center');
    return c;
  }

  function background(w, h) {
    const c = makeCanvas(w, h), x = c.getContext('2d');
    for (let y = 0; y < h; y++) {
      const t = y / h;
      x.fillStyle = `rgb(${Math.round(24 + 30 * t)},${Math.round(18 + 10 * t)},${Math.round(52 + 30 * t)})`;
      x.fillRect(0, y, w, 1);
    }
    // little hearts and stars
    const heart = ['.#.#.', '#####', '.###.', '..#..'];
    for (let i = 0; i < 70; i++) {
      const px = (i * 97) % w, py = (i * 53 + (i % 7) * 31) % h;
      x.fillStyle = i % 3 ? 'rgba(255,255,255,0.10)' : 'rgba(255,140,200,0.14)';
      if (i % 4 === 0) heart.forEach((r, ry) => { for (let k = 0; k < 5; k++) if (r[k] === '#') x.fillRect(px + k, py + ry, 1, 1); });
      else { x.fillRect(px, py, 1, 1); if (i % 5 === 0) { x.fillRect(px - 1, py, 3, 1); x.fillRect(px, py - 1, 1, 3); } }
    }
    return c;
  }

  // ---------------- registry ----------------
  const A = JD.Art = { SZ, shade, makeCanvas, pics: {}, faces: {}, backs: {}, bg: null };

  A.init = function () {
    for (const p of JD.People) A.faces[p.id] = p.kind === 'cat' ? catFace(p) : portrait(p);
    for (const g of JD.Guests) A.faces[g.id] = guestFace(g.col);
    for (const [id, f] of Object.entries(FAMOUS)) A.pics[id] = { id, name: f.name, img: portrait(f.portrait), famous: true };
    for (const [id, d] of Object.entries(PICS)) {
      const p = painter();
      p.R(0, 0, SZ, SZ, d.bg);
      d.draw(p);
      A.pics[id] = { id, name: d.name, img: p.c };
    }
    for (const p of JD.People) A.pics[p.id] = { id: p.id, name: p.name, img: A.faces[p.id], person: true, col: p.col };
    A.bg = background(640, 360);
  };

  const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };

  /**
   * The deck's picture ids. Most cards are family: the players always, then a different mix of
   * everyone else each game (people with a real photo first). About one pair in five is a fun picture.
   */
  A.deckIds = function (pairs, rnd, playerIds, hasPhoto) {
    const fun = Math.max(1, Math.round(pairs / 5));
    const family = JD.People.map((p) => p.id);
    const others = shuffle(family.filter((id) => !(playerIds || []).includes(id)), rnd);
    if (hasPhoto) others.sort((a, b) => (hasPhoto(b) ? 1 : 0) - (hasPhoto(a) ? 1 : 0));
    const fam = family.filter((id) => (playerIds || []).includes(id)).concat(others).slice(0, pairs - fun);
    const rest = shuffle(Object.keys(A.pics).filter((id) => !family.includes(id)), rnd);
    return fam.concat(rest).slice(0, pairs);
  };

  A.back = function (w, h) {
    const k = w + 'x' + h;
    return A.backs[k] || (A.backs[k] = cardBack(w, h));
  };
})(window.JD = window.JD || {});
