// Original artwork for the lounge slideshow, drawn as SVG in this file (no stock or
// third-party images). Art-deco poster style, glamorous but never explicit.
// `glam: true` scenes feature people in evening wear and are hidden in work-safe mode.

const W = 600;
const H = 800;

function rng(seed) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function rays(cx, cy, n, r, color, opacity) {
  let d = '';
  for (let i = 0; i < n; i++) {
    const a0 = (i / n) * Math.PI * 2;
    const a1 = a0 + (Math.PI / n) * 0.55;
    d += `M${cx} ${cy}L${(cx + Math.cos(a0) * r).toFixed(1)} ${(cy + Math.sin(a0) * r).toFixed(1)}L${(cx + Math.cos(a1) * r).toFixed(1)} ${(cy + Math.sin(a1) * r).toFixed(1)}Z`;
  }
  return `<path d="${d}" fill="${color}" opacity="${opacity}"/>`;
}

function sparkles(seed, n, box, color, maxR = 2.2) {
  const r = rng(seed);
  let s = '';
  for (let i = 0; i < n; i++) {
    const x = box[0] + r() * (box[2] - box[0]);
    const y = box[1] + r() * (box[3] - box[1]);
    s += `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(0.5 + r() * maxR).toFixed(2)}" fill="${color}" opacity="${(0.25 + r() * 0.75).toFixed(2)}"/>`;
  }
  return s;
}

function stars(seed, n, box) {
  return sparkles(seed, n, box, '#fff7e0', 1.3);
}

function decoFrame(color = '#d4af37') {
  return `<g fill="none" stroke="${color}" stroke-width="3" opacity="0.9">
    <rect x="18" y="18" width="${W - 36}" height="${H - 36}" rx="4"/>
    <rect x="30" y="30" width="${W - 60}" height="${H - 60}" stroke-width="1.2"/>
    <path d="M30 90 L90 30 M${W - 30} 90 L${W - 90} 30 M30 ${H - 90} L90 ${H - 30} M${W - 30} ${H - 90} L${W - 90} ${H - 30}" stroke-width="1.2"/>
  </g>`;
}

function title(text, sub, color = '#f3e2b3') {
  return `<g text-anchor="middle" font-family="Georgia, 'Times New Roman', serif">
    <text x="${W / 2}" y="${H - 78}" font-size="30" letter-spacing="6" fill="${color}">${text}</text>
    <text x="${W / 2}" y="${H - 50}" font-size="13" letter-spacing="5" fill="${color}" opacity="0.75">${sub}</text>
  </g>`;
}

function skyline(y, color, seed) {
  const r = rng(seed);
  let d = `M0 ${H}L0 ${y}`;
  let x = 0;
  let windows = '';
  while (x < W) {
    const bw = 30 + r() * 55;
    const bh = 60 + r() * 190;
    const top = y - bh;
    if (r() < 0.25) {
      // deco setback tower with spire
      d += `L${x} ${top + 30}L${x + bw * 0.2} ${top + 30}L${x + bw * 0.2} ${top}L${x + bw * 0.45} ${top}L${x + bw * 0.5} ${top - 45}L${x + bw * 0.55} ${top}L${x + bw * 0.8} ${top}L${x + bw * 0.8} ${top + 30}L${x + bw} ${top + 30}`;
    } else {
      d += `L${x} ${top}L${x + bw} ${top}`;
    }
    for (let wy = top + 14; wy < y - 6; wy += 14) {
      for (let wx = x + 6; wx < x + bw - 6; wx += 10) {
        if (r() < 0.28) windows += `<rect x="${wx.toFixed(1)}" y="${wy.toFixed(1)}" width="4" height="6" fill="#ffd98a" opacity="${(0.4 + r() * 0.6).toFixed(2)}"/>`;
      }
    }
    x += bw;
  }
  d += `L${W} ${y}L${W} ${H}Z`;
  return `<path d="${d}" fill="${color}"/>${windows}`;
}

// ------------------------------------------------------------------------ scenes

const singer = () => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="spot" cx="50%" cy="38%" r="65%">
      <stop offset="0" stop-color="#4f8dff"/><stop offset="0.45" stop-color="#1b3a8f"/><stop offset="1" stop-color="#070b1d"/>
    </radialGradient>
    <linearGradient id="gown" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#0a0f26"/><stop offset="1" stop-color="#121a44"/>
    </linearGradient>
    <linearGradient id="beam" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#bcd4ff" stop-opacity="0.35"/><stop offset="1" stop-color="#bcd4ff" stop-opacity="0"/>
    </linearGradient>
    <clipPath id="gownClip"><path id="gownPath" d="M262 318 C268 352 284 372 286 402 C270 440 262 470 268 520 C274 580 282 620 270 680 C254 700 222 716 206 726 L402 726 C380 714 348 700 334 682 C322 622 328 580 334 520 C340 470 332 440 316 402 C318 372 334 350 340 318 C318 328 284 328 262 318 Z"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#spot)"/>
  ${rays(300, 300, 36, 620, '#8fb6ff', 0.07)}
  <g transform="translate(30 -56) scale(0.9)">
  <path d="M230 0 L370 0 L470 726 L130 726 Z" fill="url(#beam)"/>
  <rect x="-200" y="726" width="${W + 400}" height="400" fill="#05081a"/>
  <ellipse cx="300" cy="728" rx="190" ry="14" fill="#9ec0ff" opacity="0.25"/>
  <!-- microphone stand -->
  <g stroke="#d4af37" stroke-width="5" fill="none" stroke-linecap="round">
    <line x1="392" y1="280" x2="392" y2="724"/>
    <path d="M362 724 L422 724"/>
  </g>
  <g fill="#d4af37">
    <rect x="378" y="232" width="28" height="48" rx="12"/>
    <rect x="382" y="240" width="20" height="3" fill="#7a5f12"/><rect x="382" y="248" width="20" height="3" fill="#7a5f12"/>
    <rect x="382" y="256" width="20" height="3" fill="#7a5f12"/><rect x="382" y="264" width="20" height="3" fill="#7a5f12"/>
  </g>
  <!-- singer: evening gown, long gloves, finger-waved bob -->
  <g>
    <path d="M262 318 C268 352 284 372 286 402 C270 440 262 470 268 520 C274 580 282 620 270 680 C254 700 222 716 206 726 L402 726 C380 714 348 700 334 682 C322 622 328 580 334 520 C340 470 332 440 316 402 C318 372 334 350 340 318 C318 328 284 328 262 318 Z" fill="url(#gown)" stroke="#9fc1ff" stroke-width="1.6"/>
    <g clip-path="url(#gownClip)">${sparkles(7, 260, [200, 310, 410, 730], '#cfe0ff', 1.6)}</g>
    <path d="M300 300 C280 300 262 306 258 318 C276 326 324 326 342 318 C338 306 320 300 300 300 Z" fill="#0a0f26" stroke="#9fc1ff" stroke-width="1.4"/>
    <rect x="292" y="270" width="16" height="34" rx="6" fill="#0a0f26"/>
    <ellipse cx="300" cy="246" rx="25" ry="31" fill="#0a0f26" stroke="#9fc1ff" stroke-width="1.6"/>
    <path d="M272 250 C266 222 282 206 302 206 C326 206 336 224 330 252 C334 238 324 230 318 236 C314 222 300 222 296 232 C290 222 276 228 280 244 C276 242 272 246 272 250 Z" fill="#05081a" stroke="#9fc1ff" stroke-width="1.2"/>
    <!-- right arm reaching to the microphone -->
    <path d="M338 320 C356 318 368 300 378 270 L388 272 C380 306 366 334 344 338 Z" fill="#05081a" stroke="#9fc1ff" stroke-width="1.4"/>
    <!-- left arm resting -->
    <path d="M262 320 C246 350 244 396 264 446 L272 440 C258 398 260 356 272 330 Z" fill="#05081a" stroke="#9fc1ff" stroke-width="1.4"/>
    <circle cx="300" cy="314" r="3" fill="#f3e2b3"/>
    <circle cx="290" cy="312" r="2.2" fill="#f3e2b3"/><circle cx="310" cy="312" r="2.2" fill="#f3e2b3"/>
    <circle cx="278" cy="262" r="2.4" fill="#f3e2b3"/>
  </g>
  </g>
  ${decoFrame('#9fc1ff')}
  ${title('BLUE', 'LIVE AT THE VELVET ROOM · TONIGHT')}
</svg>`;

const pianist = () => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="amber" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#3a1d0a"/><stop offset="0.6" stop-color="#9a5a1c"/><stop offset="1" stop-color="#2a1406"/>
    </linearGradient>
    <linearGradient id="slat" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#ffd59a" stop-opacity="0"/><stop offset="0.5" stop-color="#ffd59a" stop-opacity="0.35"/><stop offset="1" stop-color="#ffd59a" stop-opacity="0"/>
    </linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#amber)"/>
  ${Array.from({ length: 9 }, (_, i) => `<rect x="-60" y="${120 + i * 34}" width="760" height="14" fill="url(#slat)" transform="rotate(-14 300 300)"/>`).join('')}
  <rect y="640" width="${W}" height="160" fill="#1a0c03"/>
  <!-- grand piano, lid up -->
  <g fill="#0d0603" stroke="#f0c27a" stroke-width="1.6">
    <path d="M170 520 L520 520 C548 520 560 500 548 478 C528 446 470 440 430 452 C400 460 360 470 300 470 L170 470 Z"/>
    <path d="M190 470 L470 300 L486 312 L330 470 Z"/>
    <line x1="330" y1="470" x2="478" y2="306" stroke-width="2"/>
    <rect x="160" y="520" width="380" height="18"/>
    <path d="M190 538 L196 640 L208 640 L206 538 Z"/><path d="M500 538 L506 640 L518 640 L514 538 Z"/>
    <path d="M350 538 L354 620 L364 620 L362 538 Z"/>
  </g>
  <g>${Array.from({ length: 22 }, (_, i) => `<rect x="${172 + i * 7.6}" y="505" width="6.4" height="12" fill="#f7ead2"/>`).join('')}
     ${Array.from({ length: 22 }, (_, i) => ([1, 2, 4, 5, 6].includes(i % 7) ? `<rect x="${176.5 + i * 7.6}" y="505" width="4" height="7" fill="#0d0603"/>` : '')).join('')}</g>
  <!-- pianist in a dinner jacket -->
  <g fill="#0d0603" stroke="#f0c27a" stroke-width="1.6">
    <path d="M70 640 L76 560 L150 560 L156 640 L144 640 L140 576 L88 576 L84 640 Z"/>
    <path d="M86 560 C78 500 92 440 120 420 C140 410 160 414 168 430 C178 452 190 480 206 500 L200 512 C182 498 168 482 160 470 C158 500 156 530 150 560 Z"/>
    <path d="M150 470 C170 492 186 504 206 506" fill="none" stroke-width="12" stroke="#0d0603"/>
    <path d="M150 470 C170 492 186 504 206 506" fill="none"/>
    <ellipse cx="132" cy="392" rx="22" ry="27"/>
    <path d="M112 386 C110 364 124 356 138 358 C152 360 158 372 154 384 C146 374 130 372 112 386 Z" fill="#000" stroke-width="1.2"/>
    <path d="M124 420 L132 430 L140 420 Z" fill="#f0c27a"/>
  </g>
  <g fill="#f0c27a" opacity="0.8" font-family="Georgia, serif" font-size="34">
    <text x="420" y="210">♪</text><text x="470" y="170">♫</text><text x="380" y="150">♩</text>
  </g>
  ${decoFrame('#f0c27a')}
  ${title('ANDRÉW', 'AT THE KEYS · LATE SET')}
</svg>`;

const martini = () => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="night" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#060a1c"/><stop offset="1" stop-color="#1c2f73"/>
    </linearGradient>
    <linearGradient id="drink" x1="0" y1="0" x2="0" y2="1">
      <stop offset="0" stop-color="#cfe6ff" stop-opacity="0.85"/><stop offset="1" stop-color="#6fa3ff" stop-opacity="0.55"/>
    </linearGradient>
    <clipPath id="win"><path d="M110 120 L110 520 L490 520 L490 120 C490 40 110 40 110 120 Z"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" fill="#0b0f22"/>
  <g clip-path="url(#win)">
    <rect x="100" y="40" width="400" height="490" fill="url(#night)"/>
    ${stars(3, 60, [110, 50, 490, 300])}
    <circle cx="410" cy="150" r="34" fill="#f8ecc6"/><circle cx="424" cy="142" r="32" fill="#16245a" opacity="0.92"/>
    ${skyline(520, '#070b1c', 11)}
  </g>
  <path d="M110 120 L110 520 L490 520 L490 120 C490 40 110 40 110 120 Z" fill="none" stroke="#d4af37" stroke-width="6"/>
  <line x1="300" y1="62" x2="300" y2="520" stroke="#d4af37" stroke-width="3"/>
  <rect x="80" y="520" width="440" height="22" fill="#d4af37"/>
  <rect y="542" width="${W}" height="258" fill="#120c06"/>
  <!-- martini -->
  <g>
    <path d="M190 430 L410 430 L300 560 Z" fill="url(#drink)" stroke="#f3e2b3" stroke-width="3"/>
    <path d="M212 446 L388 446" stroke="#ffffff" stroke-width="2" opacity="0.6"/>
    <line x1="300" y1="560" x2="300" y2="690" stroke="#f3e2b3" stroke-width="6"/>
    <ellipse cx="300" cy="694" rx="70" ry="10" fill="#f3e2b3"/>
    <line x1="352" y1="400" x2="280" y2="520" stroke="#d4af37" stroke-width="4"/>
    <circle cx="300" cy="487" r="17" fill="#6c8a2c" stroke="#33461a" stroke-width="2"/>
    <circle cx="306" cy="482" r="5" fill="#c2456b"/>
  </g>
  ${decoFrame()}
  ${title('LAST CALL', 'ONE MORE FOR THE ROAD')}
</svg>`;

const vinyl = () => {
  const grooves = Array.from({ length: 22 }, (_, i) => `<circle cx="300" cy="370" r="${70 + i * 7}" fill="none" stroke="#2a2f45" stroke-width="1" opacity="${(0.35 + (i % 3) * 0.2).toFixed(2)}"/>`).join('');
  return `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs>
    <radialGradient id="glow" cx="50%" cy="45%" r="60%"><stop offset="0" stop-color="#26407f"/><stop offset="1" stop-color="#070b1d"/></radialGradient>
    <linearGradient id="sheen" x1="0" y1="0" x2="1" y2="1"><stop offset="0.35" stop-color="#fff" stop-opacity="0"/><stop offset="0.5" stop-color="#fff" stop-opacity="0.14"/><stop offset="0.65" stop-color="#fff" stop-opacity="0"/></linearGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#glow)"/>
  ${rays(300, 370, 48, 700, '#d4af37', 0.06)}
  <rect x="90" y="150" width="420" height="440" rx="18" fill="#1b1206" stroke="#d4af37" stroke-width="3"/>
  <circle cx="300" cy="370" r="230" fill="#0a0b12"/>
  ${grooves}
  <circle cx="300" cy="370" r="230" fill="url(#sheen)"/>
  <circle cx="300" cy="370" r="62" fill="#2b62d9"/>
  <circle cx="300" cy="370" r="62" fill="none" stroke="#d4af37" stroke-width="3"/>
  <text x="300" y="360" text-anchor="middle" font-family="Georgia, serif" font-size="12" fill="#f3e2b3" letter-spacing="2">BLUE AFTER</text>
  <text x="300" y="378" text-anchor="middle" font-family="Georgia, serif" font-size="12" fill="#f3e2b3" letter-spacing="2">HOURS</text>
  <text x="300" y="398" text-anchor="middle" font-family="Georgia, serif" font-size="8" fill="#f3e2b3" opacity="0.8">A &amp; B HOUSE BAND</text>
  <circle cx="300" cy="370" r="5" fill="#0a0b12"/>
  <g stroke="#e9e3d0" stroke-width="7" stroke-linecap="round" fill="none">
    <path d="M470 190 L470 250 L370 470"/>
  </g>
  <circle cx="470" cy="190" r="22" fill="#d4af37"/>
  <rect x="356" y="462" width="30" height="18" rx="3" fill="#d4af37" transform="rotate(25 370 470)"/>
  ${decoFrame()}
  ${title('THE HOUSE BAND', 'SPINNING ALL NIGHT')}
</svg>`;
};

const dancers = () => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="curtain" x1="0" y1="0" x2="1" y2="0">
      <stop offset="0" stop-color="#3b0a1e"/><stop offset="0.5" stop-color="#7d1838"/><stop offset="1" stop-color="#3b0a1e"/>
    </linearGradient>
    <radialGradient id="stage" cx="50%" cy="55%" r="55%"><stop offset="0" stop-color="#e6b35c"/><stop offset="0.5" stop-color="#7a3d1a"/><stop offset="1" stop-color="#1a0a06"/></radialGradient>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#stage)"/>
  ${rays(300, 760, 30, 800, '#ffe2a8', 0.07)}
  ${Array.from({ length: 6 }, (_, i) => `<rect x="${i * 16}" y="0" width="16" height="800" fill="url(#curtain)"/>`).join('')}
  ${Array.from({ length: 6 }, (_, i) => `<rect x="${504 + i * 16}" y="0" width="16" height="800" fill="url(#curtain)"/>`).join('')}
  <path d="M0 0 L600 0 L600 70 C520 110 420 80 300 100 C180 80 80 110 0 70 Z" fill="#5e1029"/>
  <path d="M0 70 C80 110 180 80 300 100 C420 80 520 110 600 70" fill="none" stroke="#d4af37" stroke-width="3"/>
  <rect y="640" width="${W}" height="160" fill="#140806"/>
  <!-- the couple -->
  <g fill="#120606" stroke="#ffd79a" stroke-width="1.5">
    <!-- him: dinner jacket -->
    <path d="M318 640 L324 520 L312 420 C312 380 324 352 346 346 C366 352 376 372 378 410 L372 520 L374 640 L360 640 L352 530 L340 530 L334 640 Z"/>
    <ellipse cx="350" cy="320" rx="19" ry="23"/>
    <path d="M332 318 C330 298 344 292 354 294 C366 296 372 306 369 316 C360 308 346 306 332 318 Z" fill="#050202" stroke-width="1"/>
    <path d="M318 380 C300 384 284 380 270 370" fill="none" stroke-width="11" stroke="#120606"/>
    <path d="M318 380 C300 384 284 380 270 370" fill="none"/>
    <!-- her: backless gown sweeping into a twirl -->
    <path d="M262 352 C252 372 252 402 262 432 C250 480 236 560 196 640 C236 650 300 652 330 640 C300 572 288 480 282 432 C292 402 292 372 282 352 C276 346 268 346 262 352 Z"/>
    <path d="M196 640 C170 628 158 606 168 590 C180 612 196 626 214 632 Z"/>
    <ellipse cx="270" cy="324" rx="17" ry="21"/>
    <path d="M253 326 C248 300 262 290 276 292 C290 296 294 310 288 324 C292 312 280 304 270 310 C262 304 252 312 253 326 Z" fill="#050202" stroke-width="1"/>
    <path d="M282 360 C300 352 316 346 332 352" fill="none" stroke-width="7" stroke="#120606"/>
    <path d="M262 362 C246 336 244 312 252 292" fill="none" stroke-width="6" stroke="#120606"/>
  </g>
  ${sparkles(21, 140, [196, 360, 330, 650], '#ffe9c2', 1.3)}
  <!-- candlelit tables in front -->
  <g fill="#0a0403">
    <ellipse cx="110" cy="700" rx="70" ry="14"/><rect x="104" y="700" width="12" height="80"/>
    <ellipse cx="490" cy="710" rx="70" ry="14"/><rect x="484" y="710" width="12" height="80"/>
  </g>
  <g><circle cx="110" cy="680" r="18" fill="#ffcf7a" opacity="0.25"/><rect x="106" y="676" width="8" height="18" fill="#f3e2b3"/><ellipse cx="110" cy="672" rx="3" ry="6" fill="#ffd37a"/>
     <circle cx="490" cy="690" r="18" fill="#ffcf7a" opacity="0.25"/><rect x="486" y="686" width="8" height="18" fill="#f3e2b3"/><ellipse cx="490" cy="682" rx="3" ry="6" fill="#ffd37a"/></g>
  ${decoFrame()}
  ${title('THE VELVET ROOM', 'ONE MORE DANCE')}
</svg>`;

const portrait = () => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="bgp" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#0e1a44"/><stop offset="1" stop-color="#2b5fd0"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#f7e3a1"/><stop offset="1" stop-color="#b8892a"/></linearGradient>
    <clipPath id="arch"><path d="M110 720 L110 260 C110 120 490 120 490 260 L490 720 Z"/></clipPath>
  </defs>
  <rect width="${W}" height="${H}" fill="#070b1d"/>
  <g clip-path="url(#arch)">
    <rect width="${W}" height="${H}" fill="url(#bgp)"/>
    ${rays(300, 330, 40, 600, '#ffffff', 0.05)}
    <!-- profile, facing right: forehead, nose, lips, chin, long neck -->
    <path d="M318 214 C340 216 352 236 354 258 C356 270 366 282 372 292 C374 296 370 300 362 300 C364 308 360 312 356 314 C360 320 356 326 350 328 C350 338 346 348 334 352 C326 356 318 356 314 366 L316 430 C340 446 380 456 420 470 L470 500 L480 720 L170 720 L176 520 C190 470 236 448 268 432 L270 372 C252 352 244 322 248 288 C252 246 278 214 318 214 Z" fill="#0b1230" stroke="#cfe0ff" stroke-width="1.6"/>
    <!-- finger-waved bob -->
    <path d="M246 300 C226 270 232 216 268 196 C300 178 340 186 352 216 C340 210 326 214 320 224 C312 214 294 214 288 230 C280 218 262 226 266 246 C256 244 250 258 258 270 C248 272 246 288 254 300 C250 304 248 304 246 300 Z" fill="#03050f" stroke="#cfe0ff" stroke-width="1.2"/>
    <path d="M262 210 C282 220 300 206 322 214 M252 240 C272 250 290 236 312 244 M250 268 C266 276 278 266 292 270" fill="none" stroke="#5f86d8" stroke-width="2" opacity="0.8"/>
    <!-- pearls and earring -->
    <circle cx="292" cy="318" r="4" fill="#f7f1e3"/><circle cx="292" cy="330" r="6" fill="#f7f1e3"/>
    ${Array.from({ length: 13 }, (_, i) => { const t = i / 12; const x = 276 + t * 60; const y = 412 + Math.sin(t * Math.PI) * 26; return `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="4.2" fill="#f7f1e3"/>`; }).join('')}
    <!-- opera glove and champagne coupe -->
    <path d="M384 462 C398 436 408 414 414 396 C418 388 428 386 434 392 C438 398 436 406 430 412 C422 432 412 456 404 476 Z" fill="#03050f" stroke="#cfe0ff" stroke-width="1.4"/>
    <g stroke="url(#gold)" stroke-width="3" fill="none">
      <path d="M392 330 C394 356 460 356 462 330 Z" fill="#f7e3a1" fill-opacity="0.35"/>
      <line x1="427" y1="350" x2="427" y2="392" stroke="#e6c873"/>
      <ellipse cx="427" cy="393" rx="10" ry="2.5" stroke="#e6c873"/>
    </g>
    ${sparkles(42, 18, [398, 300, 458, 334], '#fff6d8', 1.4)}
  </g>
  <path d="M110 720 L110 260 C110 120 490 120 490 260 L490 720" fill="none" stroke="url(#gold)" stroke-width="6"/>
  <path d="M96 720 L96 258 C96 104 504 104 504 258 L504 720" fill="none" stroke="#d4af37" stroke-width="1.5"/>
  ${decoFrame()}
  ${title('CHAMPAGNE', 'A TOAST TO THE NIGHT')}
</svg>`;

const neon = () => `
<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${W} ${H}">
  <defs>
    <linearGradient id="sky2" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#05071a"/><stop offset="1" stop-color="#2a1550"/></linearGradient>
    <filter id="glowf" x="-20%" y="-20%" width="140%" height="140%"><feGaussianBlur stdDeviation="4" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
  </defs>
  <rect width="${W}" height="${H}" fill="url(#sky2)"/>
  ${stars(5, 70, [30, 30, 570, 360])}
  ${skyline(600, '#0a0820', 29)}
  <rect y="600" width="${W}" height="200" fill="#07061a"/>
  ${Array.from({ length: 50 }, (_, i) => { const r = rng(100 + i); const x = r() * W; const y = r() * H; return `<line x1="${x.toFixed(0)}" y1="${y.toFixed(0)}" x2="${(x - 8).toFixed(0)}" y2="${(y + 26).toFixed(0)}" stroke="#9fb7ff" stroke-width="1" opacity="0.25"/>`; }).join('')}
  <g filter="url(#glowf)" font-family="Georgia, 'Times New Roman', serif" text-anchor="middle">
    <rect x="120" y="200" width="360" height="190" rx="20" fill="none" stroke="#ff5fa2" stroke-width="4"/>
    <text x="300" y="276" font-size="52" fill="none" stroke="#7fd4ff" stroke-width="2.5" font-style="italic">Andréw</text>
    <text x="300" y="318" font-size="30" fill="none" stroke="#ffd36e" stroke-width="2">&amp;</text>
    <text x="300" y="368" font-size="52" fill="none" stroke="#7fd4ff" stroke-width="2.5" font-style="italic">Blue</text>
  </g>
  <g fill="#ffd98a" opacity="0.4">${Array.from({ length: 7 }, (_, i) => `<ellipse cx="${60 + i * 80}" cy="660" rx="22" ry="4"/>`).join('')}</g>
  ${decoFrame('#ff5fa2')}
  ${title('LIVE TONIGHT', 'HEIC IN · PDF OUT')}
</svg>`;

export const SCENES = [
  { id: 'singer', title: 'Blue at the microphone', glam: true, svg: singer },
  { id: 'pianist', title: 'Andréw at the keys', glam: false, svg: pianist },
  { id: 'martini', title: 'Last call', glam: false, svg: martini },
  { id: 'portrait', title: 'Champagne', glam: true, svg: portrait },
  { id: 'vinyl', title: 'The house band', glam: false, svg: vinyl },
  { id: 'dancers', title: 'The Velvet Room', glam: true, svg: dancers },
  { id: 'neon', title: 'Live tonight', glam: false, svg: neon },
];

const cache = new Map();
export function sceneUrl(scene) {
  if (!cache.has(scene.id)) {
    const blob = new Blob([scene.svg()], { type: 'image/svg+xml' });
    cache.set(scene.id, URL.createObjectURL(blob));
  }
  return cache.get(scene.id);
}
