/* Family Pairs – the modern look: colours, type, rounded shapes, avatars. */
(function (JD) {
  'use strict';

  const FONT = '"Roboto", "Inter", "Helvetica Neue", "Segoe UI", Arial, sans-serif';
  const EMOJI_FONT = '"Noto Color Emoji", "Apple Color Emoji", "Segoe UI Emoji", sans-serif';

  const C = {
    bg: '#F4F1EA', bg2: '#ECE7DC', ink: '#1F2230', soft: '#6E6F7C', faint: '#A9A6A0', line: '#E2DDD2',
    card: '#FFFFFF', back: '#24304A', back2: '#2E3C5C', accent: '#FF7A59', good: '#2FB47C', gold: '#F2B33D',
  };

  // Fun cards (system colour emoji, so they look crisp at any size).
  const FUN = {
    truck: { name: 'Monster Truck', emoji: '🛻', tint: '#FFE3D6' },
    elephant: { name: 'Blue Elephant', emoji: '🐘', tint: '#DCEBFF' },
    hero: { name: 'Super Hero', emoji: '🦸', tint: '#FFE9C7' },
    spider: { name: 'Spider', emoji: '🕷️', tint: '#E8E6F0' },
    bat: { name: 'Bat', emoji: '🦇', tint: '#E3DDF2' },
    robot: { name: 'Space Robot', emoji: '🤖', tint: '#DDF0F4' },
    tuktuk: { name: 'Tuk-Tuk', emoji: '🛺', tint: '#E2F4E4' },
    cat: { name: 'Cat', emoji: '🐱', tint: '#FFF0D9' },
    dog: { name: 'Dog', emoji: '🐶', tint: '#F4E9DC' },
    rocket: { name: 'Rocket', emoji: '🚀', tint: '#E1E6FA' },
    mango: { name: 'Mango', emoji: '🥭', tint: '#FFF3CC' },
    icecream: { name: 'Ice Cream', emoji: '🍦', tint: '#FCE3EE' },
    star: { name: 'Star', emoji: '⭐', tint: '#FFF4D2' },
    ball: { name: 'Football', emoji: '⚽', tint: '#E3F2DF' },
    fish: { name: 'Fish', emoji: '🐠', tint: '#DDF1FA' },
    sun: { name: 'Sun', emoji: '☀️', tint: '#FFF1CF' },
    duck: { name: 'Duck', emoji: '🦆', tint: '#E4F3EC' },
    dino: { name: 'Dinosaur', emoji: '🦖', tint: '#E2F3DA' },
  };

  /** 'OMA SILVIA' -> 'Oma Silvia' */
  const nice = (s) => String(s || '').toLowerCase().replace(/(^|[\s-])\S/g, (m) => m.toUpperCase());
  const initials = (s) => nice(s).split(/\s+/).map((w) => w[0]).join('').slice(0, 2);

  function rr(ctx, x, y, w, h, r) {
    r = Math.max(0, Math.min(r, w / 2, h / 2));
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
  function fillRR(ctx, x, y, w, h, r, col, shadow) {
    ctx.save();
    if (shadow) { ctx.shadowColor = 'rgba(31,34,48,' + shadow + ')'; ctx.shadowBlur = 28; ctx.shadowOffsetY = 10; }
    rr(ctx, x, y, w, h, r); ctx.fillStyle = col; ctx.fill();
    ctx.restore();
  }
  function strokeRR(ctx, x, y, w, h, r, col, lw) {
    ctx.save(); rr(ctx, x, y, w, h, r); ctx.strokeStyle = col; ctx.lineWidth = lw || 2; ctx.stroke(); ctx.restore();
  }
  function text(ctx, s, x, y, o) {
    o = o || {};
    ctx.save();
    ctx.font = (o.weight || 500) + ' ' + (o.size || 32) + 'px ' + FONT;
    ctx.fillStyle = o.color || C.ink;
    ctx.textAlign = o.align || 'left';
    ctx.textBaseline = o.base || 'alphabetic';
    if (o.max) {
      let sz = o.size || 32;
      while (sz > 12 && ctx.measureText(s).width > o.max) { sz -= 2; ctx.font = (o.weight || 500) + ' ' + sz + 'px ' + FONT; }
    }
    if (o.alpha !== undefined) ctx.globalAlpha = o.alpha;
    ctx.fillText(s, x, y);
    ctx.restore();
  }
  function emoji(ctx, e, cx, cy, size) {
    ctx.save();
    ctx.font = Math.round(size) + 'px ' + EMOJI_FONT;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillText(e, cx, cy + size * 0.04);
    ctx.restore();
  }

  /** Draws an image to cover the box (centre crop), clipped to a rounded rectangle or a circle. */
  function cover(ctx, im, x, y, w, h, r, circle) {
    ctx.save();
    if (circle) { ctx.beginPath(); ctx.arc(x + w / 2, y + h / 2, w / 2, 0, Math.PI * 2); } else rr(ctx, x, y, w, h, r);
    ctx.clip();
    const s = Math.max(w / im.width, h / im.height);
    const iw = im.width * s, ih = im.height * s;
    ctx.imageSmoothingEnabled = true; ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(im, x + (w - iw) / 2, y + (h - ih) / 2, iw, ih);
    ctx.restore();
  }

  const L = JD.Look = { C, FONT, FUN, nice, initials, rr, fillRR, strokeRR, text, emoji, cover };

  /**
   * A person's picture: their real photo if the family photos are on, otherwise a clean
   * stand-in (initials on their colour, or a cat for the cats). Square or circle.
   */
  L.person = function (ctx, p, x, y, s, o) {
    o = o || {};
    const im = JD.Photos && JD.Photos.imgs[p.id];
    if (im) { cover(ctx, im, x, y, s, s, o.r === undefined ? s * 0.12 : o.r, o.circle); return; }
    ctx.save();
    if (o.circle) { ctx.beginPath(); ctx.arc(x + s / 2, y + s / 2, s / 2, 0, Math.PI * 2); } else rr(ctx, x, y, s, s, o.r === undefined ? s * 0.12 : o.r);
    const g = ctx.createLinearGradient(x, y, x + s, y + s);
    g.addColorStop(0, p.col || '#9ab'); g.addColorStop(1, shade(p.col || '#9ab', -0.18));
    ctx.fillStyle = g; ctx.fill();
    ctx.restore();
    if (p.kind === 'cat' || p.kind === 'dog') emoji(ctx, p.kind === 'cat' ? '🐱' : '🐶', x + s / 2, y + s / 2, s * 0.56);
    else if (p.guest) text(ctx, '?', x + s / 2, y + s / 2, { size: s * 0.46, weight: 600, color: '#fff', align: 'center', base: 'middle' });
    else text(ctx, initials(p.name), x + s / 2, y + s / 2 + s * 0.02, { size: s * 0.38, weight: 600, color: '#fff', align: 'center', base: 'middle' });
  };

  function shade(hex, f) {
    const n = parseInt(hex.slice(1), 16);
    let r = n >> 16, g = (n >> 8) & 255, b = n & 255;
    if (f < 0) { r *= 1 + f; g *= 1 + f; b *= 1 + f; } else { r += (255 - r) * f; g += (255 - g) * f; b += (255 - b) * f; }
    return '#' + ((1 << 24) | (Math.round(r) << 16) | (Math.round(g) << 8) | Math.round(b)).toString(16).slice(1);
  }
  L.shade = shade;

  const shuffle = (a, rnd) => { for (let i = a.length - 1; i > 0; i--) { const j = Math.floor(rnd() * (i + 1)); [a[i], a[j]] = [a[j], a[i]]; } return a; };
  // Every pair is a real person: the players first, then the family (those with a photo first),
  // then friends to fill the board. A different mix each game; a player is never left out.
  L.deckIds = function (pairs, rnd, playerIds, hasPhoto) {
    const rank = (p) => (p.friend ? 2 : 0) + (hasPhoto && hasPhoto(p.id) ? 0 : 4);
    const others = shuffle(JD.People.filter((p) => !playerIds.includes(p.id)), rnd);
    others.sort((a, b) => rank(a) - rank(b));
    return playerIds.filter((id) => JD.People.some((p) => p.id === id)).concat(others.map((p) => p.id)).slice(0, pairs);
  };
})(window.JD = window.JD || {});
