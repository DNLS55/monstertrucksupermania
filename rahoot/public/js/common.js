// Shared helpers for the host and player pages: DOM building, the answer symbols, bunny avatars and formatting.

export const SHAPES = ['carrot', 'moon', 'clover', 'star'];
export const SHAPE_NAMES = ['Carrot', 'Moon', 'Clover', 'Star'];

const SHAPE_PATHS = {
  carrot:
    '<path d="M3.2 21.2c2.3-5.6 5.6-10.4 9.4-13.4 1.7-1.3 4.6 1.4 3.3 3.2-3 3.8-7.3 7.4-12.7 10.2z"/>' +
    '<path d="M15 7.4c-.9-2.3-.6-4.6.9-6.1.8 2.1.6 4.2-.2 6.4z"/>' +
    '<path d="M16.4 8.6c1.6-2.2 3.8-3.4 6-3.1-1 2-2.8 3.4-5.3 3.9z"/>' +
    '<path d="M16.6 10.1c2.3-.6 4.5.1 5.9 1.6-2 .8-4.1.6-6.2-.6z"/>',
  moon: '<path d="M14.6 2.2A10 10 0 1 0 21.8 17 8 8 0 0 1 14.6 2.2z"/>',
  clover:
    '<circle cx="12" cy="6.6" r="4.4"/><circle cx="6.6" cy="12" r="4.4"/><circle cx="17.4" cy="12" r="4.4"/>' +
    '<circle cx="12" cy="17.4" r="4.4"/><path d="M12.6 15.5q1.6 4.6 5 7l-1.1 1.2q-4-3-5.4-8z"/>',
  star: '<path d="M12 1.8l3.1 6.6 7.2.8-5.4 4.9 1.5 7.1L12 17.6l-6.4 3.6 1.5-7.1-5.4-4.9 7.2-.8z"/>'
};

export function shapeSvg(i, cls = 'shape') {
  const name = SHAPES[i % SHAPES.length];
  return `<svg class="${cls}" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">${SHAPE_PATHS[name]}</svg>`;
}

// Bunny avatars: fur, inner ear and outline colours.
export const AVATARS = [
  { fur: '#ffffff', ear: '#f7b6c8', line: '#c9c3e6', name: 'Snow' },
  { fur: '#f3e2c3', ear: '#f2a7a0', line: '#cdb38a', name: 'Cream' },
  { fur: '#b9b6c8', ear: '#f0a8bd', line: '#8d89a3', name: 'Cloud' },
  { fur: '#a8754f', ear: '#e9a08f', line: '#7a5133', name: 'Cocoa' },
  { fur: '#3b3552', ear: '#d98aa4', line: '#25213a', name: 'Midnight' },
  { fur: '#e8a25c', ear: '#f6c39c', line: '#b8742f', name: 'Caramel' },
  { fur: '#f6c1d6', ear: '#ef86ad', line: '#d590ad', name: 'Blossom' },
  { fur: '#c7b5f2', ear: '#f2a8d4', line: '#9a86d1', name: 'Lilac' }
];

export function avatarSvg(i, cls = 'avatar') {
  const a = AVATARS[((i % AVATARS.length) + AVATARS.length) % AVATARS.length];
  const eye = a.fur === '#3b3552' ? '#ffffff' : '#2a2340';
  return (
    `<svg class="${cls}" viewBox="0 0 64 64" aria-hidden="true">` +
    `<ellipse cx="22" cy="17" rx="7" ry="16" transform="rotate(-12 22 17)" fill="${a.fur}" stroke="${a.line}" stroke-width="2"/>` +
    `<ellipse cx="22" cy="18" rx="3.2" ry="11" transform="rotate(-12 22 18)" fill="${a.ear}"/>` +
    `<ellipse cx="42" cy="17" rx="7" ry="16" transform="rotate(12 42 17)" fill="${a.fur}" stroke="${a.line}" stroke-width="2"/>` +
    `<ellipse cx="42" cy="18" rx="3.2" ry="11" transform="rotate(12 42 18)" fill="${a.ear}"/>` +
    `<ellipse cx="32" cy="42" rx="20" ry="18" fill="${a.fur}" stroke="${a.line}" stroke-width="2"/>` +
    `<circle cx="24.5" cy="39" r="2.8" fill="${eye}"/><circle cx="39.5" cy="39" r="2.8" fill="${eye}"/>` +
    `<circle cx="25.4" cy="38.1" r="0.9" fill="#fff"/><circle cx="40.4" cy="38.1" r="0.9" fill="#fff"/>` +
    `<ellipse cx="19" cy="46" rx="3.5" ry="2.2" fill="${a.ear}" opacity=".7"/><ellipse cx="45" cy="46" rx="3.5" ry="2.2" fill="${a.ear}" opacity=".7"/>` +
    `<path d="M29.6 44.2h4.8L32 47z" fill="#e5708f"/>` +
    `<path d="M32 47v2.2M32 49.2q-2.4 2.2-4.4.4M32 49.2q2.4 2.2 4.4.4" stroke="${eye}" stroke-width="1.4" fill="none" stroke-linecap="round"/>` +
    `</svg>`
  );
}

/** Tiny element builder. Text always goes in as text, never as HTML. */
export function h(tag, attrs = {}, ...children) {
  const el = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs || {})) {
    if (v == null || v === false) continue;
    if (k === 'class') el.className = v;
    else if (k === 'html') el.innerHTML = v; // only ever used with our own static SVG strings
    else if (k.startsWith('on') && typeof v === 'function') el.addEventListener(k.slice(2), v);
    else if (k === 'dataset') Object.assign(el.dataset, v);
    else if (v === true) el.setAttribute(k, '');
    else el.setAttribute(k, v);
  }
  for (const c of children.flat()) {
    if (c == null || c === false) continue;
    el.append(c instanceof Node ? c : document.createTextNode(String(c)));
  }
  return el;
}

export function svgNode(markup) {
  const t = document.createElement('template');
  t.innerHTML = markup.trim();
  return t.content.firstChild;
}

export function ordinal(n) {
  if (n == null) return '–';
  const s = ['th', 'st', 'nd', 'rd'];
  const v = n % 100;
  return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

export function formatPin(pin) {
  return String(pin).replace(/^(\d{3})(\d{3})$/, '$1 $2');
}

export function formatScore(n) {
  return Number(n || 0).toLocaleString('en-GB');
}

/** Counts down on an element until a local deadline; returns a stop function. */
export function countdown(remainingMs, onTick) {
  const end = performance.now() + remainingMs;
  let raf = 0;
  let last = null;
  const tick = () => {
    const left = Math.max(0, end - performance.now());
    const secs = Math.ceil(left / 1000);
    if (secs !== last) {
      last = secs;
      onTick(secs, left);
    }
    if (left > 0) raf = requestAnimationFrame(tick);
  };
  tick();
  return () => cancelAnimationFrame(raf);
}

export function pointsLabel(points) {
  return points === 'double' ? 'Double points' : points === 'none' ? 'No points' : '';
}

export function typeLabel(type) {
  return type === 'truefalse' ? 'True or false' : type === 'poll' ? 'Poll' : 'Quiz';
}
