// The Bangkok Kart logo, drawn in SVG: a night-time Bangkok emblem (moon, temple spire,
// towers, neon road) with a tuk-tuk, and bubbly lettering. Original artwork.
// logoSVG()  – the full logo (title screen, banner)
// iconSVG()  – a square app icon

const LETTER_COLS = [['#ff5d73', '#e3173e'], ['#4cc9ff', '#1565e0'], ['#7cf29c', '#16a34a'], ['#ffe14d', '#f59e0b']];

function defs(p) {
  return `<defs>
    <linearGradient id="${p}sky" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#070a2e"/><stop offset="0.45" stop-color="#2a0f5c"/><stop offset="0.78" stop-color="#8a1f7c"/><stop offset="1" stop-color="#ff5f8f"/>
    </linearGradient>
    <radialGradient id="${p}moonGlow"><stop offset="0.35" stop-color="#fff4c9" stop-opacity="0.9"/><stop offset="1" stop-color="#ff9ad5" stop-opacity="0"/></radialGradient>
    <linearGradient id="${p}road" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#2a0a4a"/><stop offset="1" stop-color="#0c0420"/></linearGradient>
    <linearGradient id="${p}gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3a8"/><stop offset="0.5" stop-color="#ffc53d"/><stop offset="1" stop-color="#ff8a00"/></linearGradient>
    <linearGradient id="${p}bk" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff7b0"/><stop offset="0.45" stop-color="#ffd23f"/><stop offset="1" stop-color="#ff7a00"/></linearGradient>
    ${LETTER_COLS.map(([a, b], i) => `<linearGradient id="${p}k${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}
    <pattern id="${p}win" width="14" height="16" patternUnits="userSpaceOnUse"><rect width="14" height="16" fill="#1a0d3d"/><rect x="3" y="4" width="6" height="7" fill="#ffd27a" opacity="0.9"/></pattern>
    <pattern id="${p}win2" width="12" height="14" patternUnits="userSpaceOnUse"><rect width="12" height="14" fill="#22114a"/><rect x="3" y="3" width="5" height="6" fill="#8fe3ff" opacity="0.75"/></pattern>
    <filter id="${p}glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="6" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="${p}soft" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="14"/></filter>
    <filter id="${p}shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="6" flood-color="#12052b" flood-opacity="0.75"/></filter>
  </defs>`;
}

// the night scene, drawn into a 900 x 480 box at (ox, oy), clipped by `clip`
function scene(p, ox, oy) {
  const stars = [];
  let s = 7; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  for (let i = 0; i < 60; i++) stars.push(`<circle cx="${(r() * 900).toFixed(0)}" cy="${(r() * 230).toFixed(0)}" r="${(0.8 + r() * 2.2).toFixed(1)}" fill="#fff" opacity="${(0.4 + r() * 0.6).toFixed(2)}"/>`);
  // perspective road grid
  const vx = 450, vy = 330, grid = [];
  for (let i = -9; i <= 9; i++) grid.push(`<line x1="${vx}" y1="${vy}" x2="${vx + i * 120}" y2="480" stroke="${i === 0 ? '#ffd23f' : '#ff4fd8'}" stroke-width="${i === 0 ? 4 : 2.5}" opacity="${i === 0 ? 0.9 : 0.75}"/>`);
  for (let k = 0; k < 7; k++) { const y = vy + Math.pow(k / 7, 1.9) * 150 + 4; grid.push(`<line x1="0" y1="${y.toFixed(1)}" x2="900" y2="${y.toFixed(1)}" stroke="#41e0ff" stroke-width="${(1.5 + k * 0.5).toFixed(1)}" opacity="0.8"/>`); }
  return `<g transform="translate(${ox} ${oy})">
    <rect width="900" height="480" fill="url(#${p}sky)"/>
    ${stars.join('')}
    <circle cx="690" cy="110" r="120" fill="url(#${p}moonGlow)"/>
    <circle cx="690" cy="110" r="62" fill="#fff6d8"/>
    <circle cx="668" cy="96" r="10" fill="#efe0b4" opacity="0.7"/><circle cx="708" cy="128" r="14" fill="#efe0b4" opacity="0.6"/><circle cx="714" cy="88" r="6" fill="#efe0b4" opacity="0.6"/>
    <!-- far skyline -->
    <g fill="#3a1670" opacity="0.9">
      <rect x="20" y="230" width="60" height="110"/><rect x="95" y="200" width="44" height="140"/><rect x="520" y="215" width="50" height="125"/><rect x="800" y="225" width="70" height="115"/><rect x="600" y="245" width="44" height="95"/>
    </g>
    <!-- towers with lit windows -->
    <rect x="150" y="150" width="70" height="190" fill="url(#${p}win)"/><rect x="146" y="142" width="78" height="10" fill="#1a0d3d"/>
    <rect x="745" y="175" width="58" height="165" fill="url(#${p}win2)"/>
    <!-- a pixel-stepped skyscraper -->
    <path d="M590 340 V120 h26 v-26 h20 V60 h22 v280 Z" fill="url(#${p}win)"/>
    <path d="M616 120 h20 v40 h-20 Z M636 94 h22 v30 h-22 Z M600 190 h16 v26 h-16 Z" fill="#0d0626" opacity="0.85"/>
    <!-- temple spire (prang) -->
    <g fill="#24104f" stroke="#ffcf5a" stroke-width="2.5">
      <path d="M330 340 L330 300 L345 300 L352 262 L366 262 L372 222 L384 222 L389 180 L397 180 L401 120 L405 180 L413 180 L418 222 L430 222 L436 262 L450 262 L457 300 L472 300 L472 340 Z"/>
    </g>
    <path d="M401 120 L401 60" stroke="#ffcf5a" stroke-width="3"/><circle cx="401" cy="58" r="4" fill="#ffd23f" filter="url(#${p}glow)"/>
    <!-- temple roof with chofa -->
    <g fill="#24104f" stroke="#ff8a3d" stroke-width="2.5">
      <path d="M250 340 L250 300 L232 300 L270 262 L258 262 L292 232 L326 262 L314 262 L352 300 L334 300 L334 340 Z"/>
      <path d="M232 300 q-10 -6 -8 -20" fill="none"/><path d="M352 300 q10 -6 8 -20" fill="none"/><path d="M292 232 q2 -14 12 -18" fill="none"/>
    </g>
    <!-- palms -->
    <g stroke="#1a0b38" stroke-width="7" fill="none" stroke-linecap="round">
      <path d="M58 340 q6 -60 -4 -110"/><path d="M860 340 q-8 -70 4 -120"/>
    </g>
    <g fill="#1a0b38">
      <path d="M54 230 q-40 -6 -58 18 q30 -10 58 -10 Z M54 230 q40 -10 60 12 q-30 -8 -60 -4 Z M54 230 q-20 -30 -50 -28 q30 8 50 32 Z M54 230 q24 -30 52 -26 q-30 6 -52 30 Z"/>
      <path d="M864 220 q-40 -6 -58 18 q30 -10 58 -10 Z M864 220 q40 -10 60 12 q-30 -8 -60 -4 Z M864 220 q-20 -30 -50 -28 q30 8 50 32 Z M864 220 q24 -30 52 -26 q-30 6 -52 30 Z"/>
    </g>
    <!-- skytrain viaduct -->
    <rect x="0" y="300" width="900" height="12" fill="#2a0f55"/><rect x="0" y="296" width="900" height="4" fill="#41e0ff" opacity="0.8"/>
    ${[60, 240, 520, 700, 860].map((x) => `<rect x="${x}" y="312" width="12" height="30" fill="#2a0f55"/>`).join('')}
    <!-- neon road -->
    <rect y="330" width="900" height="150" fill="url(#${p}road)"/>
    <g>${grid.join('')}</g>
    <rect y="326" width="900" height="6" fill="#ff4fd8" filter="url(#${p}glow)"/>
  </g>`;
}

// a cute tuk-tuk, roughly 260 x 210, origin at its bottom centre
function tuktuk(p) {
  return `<g filter="url(#${p}shadow)">
    <ellipse cx="0" cy="4" rx="135" ry="16" fill="#12052b" opacity="0.55"/>
    <!-- headlight beams -->
    <path d="M-70 -70 L-210 40 L-20 40 Z" fill="#fff3b0" opacity="0.18"/><path d="M70 -70 L210 40 L20 40 Z" fill="#fff3b0" opacity="0.18"/>
    <!-- roof canopy -->
    <path d="M-118 -188 Q0 -226 118 -188 L110 -164 Q0 -196 -110 -164 Z" fill="#ff3d8b" stroke="#2a0a3d" stroke-width="6" stroke-linejoin="round"/>
    <path d="M-110 -168 L-110 -150 M110 -168 L110 -150" stroke="#2a0a3d" stroke-width="6"/>
    ${[-90, -54, -18, 18, 54, 90].map((x, i) => `<path d="M${x - 18} -170 q18 18 36 0" fill="${i % 2 ? '#ffd23f' : '#ffffff'}" stroke="#2a0a3d" stroke-width="3"/>`).join('')}
    <!-- pillars -->
    <rect x="-104" y="-152" width="12" height="80" rx="5" fill="#d9d9e8" stroke="#2a0a3d" stroke-width="4"/><rect x="92" y="-152" width="12" height="80" rx="5" fill="#d9d9e8" stroke="#2a0a3d" stroke-width="4"/>
    <!-- windscreen -->
    <path d="M-84 -150 L84 -150 L92 -86 L-92 -86 Z" fill="#7fe3ff" stroke="#2a0a3d" stroke-width="6" stroke-linejoin="round" opacity="0.92"/>
    <path d="M-64 -142 L-30 -142 L-52 -96 L-80 -96 Z" fill="#ffffff" opacity="0.55"/>
    <!-- body -->
    <path d="M-124 -88 Q-130 -40 -118 -14 L118 -14 Q130 -40 124 -88 Q0 -104 -124 -88 Z" fill="#14c0a8" stroke="#2a0a3d" stroke-width="6" stroke-linejoin="round"/>
    <path d="M-112 -80 Q0 -94 112 -80 L110 -66 Q0 -80 -110 -66 Z" fill="#ffffff" opacity="0.35"/>
    <rect x="-34" y="-62" width="68" height="26" rx="8" fill="#ffd23f" stroke="#2a0a3d" stroke-width="5"/>
    <text x="0" y="-42" text-anchor="middle" font-family="'Titan One', sans-serif" font-size="20" fill="#2a0a3d">BKK</text>
    <!-- headlights -->
    <circle cx="-86" cy="-56" r="20" fill="#fff8d0" stroke="#2a0a3d" stroke-width="5"/><circle cx="86" cy="-56" r="20" fill="#fff8d0" stroke="#2a0a3d" stroke-width="5"/>
    <circle cx="-86" cy="-56" r="34" fill="#fff3a0" opacity="0.35" filter="url(#${p}glow)"/><circle cx="86" cy="-56" r="34" fill="#fff3a0" opacity="0.35" filter="url(#${p}glow)"/>
    <circle cx="-92" cy="-62" r="6" fill="#fff"/><circle cx="80" cy="-62" r="6" fill="#fff"/>
    <!-- wheels -->
    <rect x="-118" y="-22" width="52" height="34" rx="14" fill="#1b1030" stroke="#2a0a3d" stroke-width="4"/><rect x="66" y="-22" width="52" height="34" rx="14" fill="#1b1030" stroke="#2a0a3d" stroke-width="4"/>
    <rect x="-20" y="-20" width="40" height="30" rx="12" fill="#1b1030" stroke="#2a0a3d" stroke-width="4"/>
    <!-- bumper -->
    <rect x="-128" y="-20" width="256" height="12" rx="6" fill="#c7c9d9" stroke="#2a0a3d" stroke-width="4"/>
  </g>`;
}

// one line of bubbly letters along a gentle arc
function letters(p, text, { x, y, size, spacing, arc, fills, tilt = 6, outline = '#1d0b3b' }) {
  const chars = [...text]; const n = chars.length;
  const widths = chars.map((c) => (c === 'M' || c === 'W' ? 0.98 : c === 'I' ? 0.42 : 0.76));
  const total = widths.reduce((a, b) => a + b, 0) * size * spacing;
  let cx = x - total / 2;
  const out = [];
  chars.forEach((c, i) => {
    const w = widths[i] * size * spacing; const lx = cx + w / 2; cx += w;
    const t = n > 1 ? i / (n - 1) - 0.5 : 0;
    const ly = y + arc * (4 * t * t - 1) * -1 - arc;
    const rot = t * tilt * 2 + (i % 2 ? 2.5 : -2.5);
    const fill = fills[i % fills.length];
    const base = `x="${lx.toFixed(1)}" y="${ly.toFixed(1)}" text-anchor="middle" font-family="'Titan One', 'Baloo 2', sans-serif" font-size="${size}" transform="rotate(${rot.toFixed(1)} ${lx.toFixed(1)} ${(ly - size * 0.35).toFixed(1)})"`;
    out.push(`<g filter="url(#${p}shadow)"><text ${base} fill="${outline}" stroke="${outline}" stroke-width="${(size * 0.2).toFixed(1)}" stroke-linejoin="round">${c}</text>
      <text ${base} fill="#ffffff" stroke="#ffffff" stroke-width="${(size * 0.1).toFixed(1)}" stroke-linejoin="round">${c}</text>
      <text ${base} fill="${fill}">${c}</text></g>`);
  });
  return out.join('');
}

export function logoSVG({ id = 'lg', thai = 'กรุงเทพฯ คาร์ท' } = {}) {
  const p = id + '_';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1200 760" class="bk-logo">
  ${defs(p)}
  <clipPath id="${p}badge"><path d="M150 330 Q150 60 600 40 Q1050 60 1050 330 L1050 470 Q600 520 150 470 Z"/></clipPath>
  <!-- emblem -->
  <path d="M150 330 Q150 60 600 40 Q1050 60 1050 330 L1050 470 Q600 520 150 470 Z" fill="#1d0b3b" stroke="#1d0b3b" stroke-width="40" stroke-linejoin="round"/>
  <g clip-path="url(#${p}badge)">${scene(p, 150, 20)}</g>
  <path d="M150 330 Q150 60 600 40 Q1050 60 1050 330 L1050 470 Q600 520 150 470 Z" fill="none" stroke="url(#${p}gold)" stroke-width="14" stroke-linejoin="round"/>
  <path d="M150 330 Q150 60 600 40 Q1050 60 1050 330 L1050 470 Q600 520 150 470 Z" fill="none" stroke="#ff4fd8" stroke-width="5" opacity="0.8" filter="url(#${p}glow)" transform="translate(600 280) scale(0.975) translate(-600 -280)"/>
  <!-- tuk-tuk on the road -->
  <g transform="translate(600 458) scale(0.78)">${tuktuk(p)}</g>
  <!-- lettering -->
  ${letters(p, 'BANGKOK', { x: 600, y: 300, size: 150, spacing: 0.98, arc: 26, fills: [`url(#${p}bk)`], tilt: 5 })}
  ${letters(p, 'KART', { x: 600, y: 640, size: 230, spacing: 1.0, arc: -10, fills: [0, 1, 2, 3].map((i) => `url(#${p}k${i})`), tilt: 4 })}
  <!-- Thai name on a neon sign -->
  <g transform="translate(600 712)">
    <rect x="-190" y="-34" width="380" height="64" rx="32" fill="#1d0b3b" stroke="#ff4fd8" stroke-width="5"/>
    <rect x="-190" y="-34" width="380" height="64" rx="32" fill="none" stroke="#ff4fd8" stroke-width="6" opacity="0.7" filter="url(#${p}glow)"/>
    <text x="0" y="12" text-anchor="middle" font-family="'Noto Sans Thai', Sarabun, Thonburi, sans-serif" font-weight="700" font-size="38" fill="#ffe9ff" filter="url(#${p}glow)">${thai}</text>
  </g>
</svg>`;
}

/** Square app icon: the emblem scene with a tuk-tuk and a big "BK". */
export function iconSVG({ id = 'ic', text = true } = {}) {
  const p = id + '_';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1024 1024">
  ${defs(p)}
  <clipPath id="${p}sq"><rect x="0" y="0" width="1024" height="1024" rx="0"/></clipPath>
  <rect width="1024" height="1024" fill="#0c0420"/>
  <g clip-path="url(#${p}sq)"><g transform="translate(-446 0) scale(2.13)">${scene(p, 0, 0)}</g></g>
  <g transform="translate(512 930) scale(1.15)">${tuktuk(p)}</g>
  ${text ? letters(p, 'BKK', { x: 512, y: 450, size: 300, spacing: 1.0, arc: 14, fills: [0, 1, 3].map((i) => `url(#${p}k${i})`), tilt: 5 }) : ''}
  </svg>`;
}

/** Wide TV banner (16:9). */
export function bannerSVG({ id = 'bn' } = {}) {
  const p = id + '_';
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1600 900">
  ${defs(p)}
  <g transform="scale(1.78 1.875)">${scene(p, 0, 0)}</g>
  <g transform="translate(1240 860) scale(1.05)">${tuktuk(p)}</g>
  ${letters(p, 'BANGKOK', { x: 650, y: 370, size: 205, spacing: 0.98, arc: 22, fills: [`url(#${p}bk)`], tilt: 4 })}
  ${letters(p, 'KART', { x: 640, y: 690, size: 290, spacing: 1.0, arc: -8, fills: [0, 1, 2, 3].map((i) => `url(#${p}k${i})`), tilt: 4 })}
  </svg>`;
}
