// Renders the Family Apps icon and banner, and the catalogue banners, to PNG with Playwright.
// Run from anywhere: node appstore/tools/make-art.cjs   (needs the playwright package and Chromium)
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const ROOT = path.resolve(__dirname, '..', '..');
const STORE = path.join(ROOT, 'appstore');

const COLS = [['#ff5d73', '#e3173e'], ['#4cc9ff', '#1565e0'], ['#7cf29c', '#16a34a'], ['#ffe14d', '#f59e0b']];

function defs() {
  return `<defs>
    <linearGradient id="sky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#070a2e"/><stop offset="0.5" stop-color="#2a0f5c"/><stop offset="0.85" stop-color="#8a1f7c"/><stop offset="1" stop-color="#ff5f8f"/></linearGradient>
    <linearGradient id="gold" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#fff3a8"/><stop offset="0.5" stop-color="#ffc53d"/><stop offset="1" stop-color="#ff8a00"/></linearGradient>
    <linearGradient id="screen" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="#1b1f6b"/><stop offset="1" stop-color="#3a0c64"/></linearGradient>
    <linearGradient id="arrow" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="#7de2ff"/><stop offset="1" stop-color="#1d7bf2"/></linearGradient>
    ${COLS.map(([a, b], i) => `<linearGradient id="k${i}" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient>`).join('')}
    <filter id="glow" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8" result="b"/><feMerge><feMergeNode in="b"/><feMergeNode in="SourceGraphic"/></feMerge></filter>
    <filter id="shadow" x="-20%" y="-20%" width="140%" height="160%"><feDropShadow dx="0" dy="10" stdDeviation="8" flood-color="#12052b" flood-opacity="0.8"/></filter>
  </defs>`;
}

function stars(w, h, n, seed) {
  let s = seed; const r = () => ((s = (s * 1664525 + 1013904223) >>> 0) / 4294967296);
  let out = '';
  for (let i = 0; i < n; i++) out += `<circle cx="${(r() * w).toFixed(0)}" cy="${(r() * h).toFixed(0)}" r="${(1 + r() * 2.6).toFixed(1)}" fill="#fff" opacity="${(0.35 + r() * 0.65).toFixed(2)}"/>`;
  return out;
}

// a smiling TV with a download arrow and sparkles, in a 512 x 512 box
function tv() {
  return `<g filter="url(#shadow)">
    <path d="M200 118 L160 64 M312 118 L352 64" stroke="url(#gold)" stroke-width="14" stroke-linecap="round"/>
    <circle cx="160" cy="62" r="16" fill="#ff5d73"/><circle cx="352" cy="62" r="16" fill="#7cf29c"/>
    <rect x="66" y="112" width="380" height="290" rx="58" fill="url(#gold)"/>
    <rect x="94" y="140" width="324" height="234" rx="38" fill="url(#screen)"/>
    <path d="M190 408 L170 448 M322 408 L342 448" stroke="#ff8a00" stroke-width="16" stroke-linecap="round"/>
  </g>
  <g filter="url(#glow)">
    <path d="M256 166 V276" stroke="url(#arrow)" stroke-width="40" stroke-linecap="round"/>
    <path d="M196 236 L256 300 L316 236" fill="none" stroke="url(#arrow)" stroke-width="40" stroke-linecap="round" stroke-linejoin="round"/>
    <path d="M168 330 H344" stroke="#ff5fd8" stroke-width="22" stroke-linecap="round"/>
  </g>
  <g fill="#fff6c9" filter="url(#glow)">
    <path d="M128 176 l8 18 18 8 -18 8 -8 18 -8 -18 -18 -8 18 -8 z"/>
    <path d="M382 186 l6 13 13 6 -13 6 -6 13 -6 -13 -13 -6 13 -6 z"/>
  </g>`;
}

function iconSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 512 512">${defs()}
    <rect width="512" height="512" fill="url(#sky)"/>${stars(512, 300, 40, 11)}
    <g transform="translate(46 40) scale(0.82)">${tv()}</g></svg>`;
}

function word(text, x, y, size, start) {
  let out = '', cx = x;
  [...text].forEach((ch, i) => {
    if (ch === ' ') { cx += size * 0.32; return; }
    const k = (start + i) % 4, rot = ((i % 2) ? 4 : -4);
    out += `<text x="${cx}" y="${y}" font-size="${size}" transform="rotate(${rot} ${cx + size * 0.3} ${y - size * 0.35})" fill="url(#k${k})" stroke="#1b1b2f" stroke-width="${size * 0.11}" paint-order="stroke fill" stroke-linejoin="round">${ch}</text>`;
    cx += size * (ch === 'i' || ch === 'l' ? 0.36 : ch === 'm' ? 0.86 : ch === 'F' ? 0.54 : ch === 'A' ? 0.66 : 0.6);
  });
  return out;
}

function bannerSVG() {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 360">${defs()}
    <rect width="640" height="360" fill="url(#sky)"/>${stars(640, 220, 50, 5)}
    <g transform="translate(16 46) scale(0.56)">${tv()}</g>
    <g font-family="'Titan One', sans-serif">${word('Family', 300, 160, 86, 0)}${word('Apps', 330, 268, 96, 2)}</g>
    <text x="612" y="336" text-anchor="end" font-family="'Titan One', sans-serif" font-size="22" fill="#ffd23f" opacity="0.9">games for the whole family</text></svg>`;
}

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.ttf': 'font/ttf', '.png': 'image/png', '.svg': 'image/svg+xml' };

(async () => {
  const server = http.createServer((q, s) => {
    const f = path.join(ROOT, decodeURIComponent(q.url.split('?')[0]));
    if (!f.startsWith(ROOT) || !fs.existsSync(f)) { s.writeHead(404); return s.end(); }
    s.writeHead(200, { 'Content-Type': MIME[path.extname(f)] || 'application/octet-stream' });
    fs.createReadStream(f).pipe(s);
  }).listen(0);
  const base = `http://127.0.0.1:${server.address().port}`;
  fs.writeFileSync(path.join(STORE, 'tools', '.art.html'), `<!DOCTYPE html><style>
    @font-face { font-family: 'Titan One'; src: url(/bangkok-kart/web/fonts/TitanOne-Regular.ttf); }
    html, body { margin: 0; background: transparent; }</style><body></body>`);

  const b = await chromium.launch();
  const jobs = [
    // [what, width, height, output, corner radius]
    ['icon', 512, 512, 'android/web/img/icon.png', '22%'],
    ['icon', 144, 144, 'android/res/mipmap-xxhdpi/ic_launcher.png', '22%'],
    ['banner', 320, 180, 'android/res/drawable-xhdpi/banner.png', 0],
    ['banner', 640, 360, 'art/th.family.appstore.png', 0],
    ['kart', 640, 360, 'art/th.family.bangkokkart.png', 0],
  ];
  for (const [what, w, h, out, radius] of jobs) {
    const p = await b.newPage({ viewport: { width: w, height: h } });
    await p.goto(base + '/appstore/tools/.art.html');
    const svg = what === 'icon' ? iconSVG() : what === 'banner' ? bannerSVG() : null;
    await p.evaluate(async ([svg, w, h, radius]) => {
      if (!svg) svg = (await import('/bangkok-kart/web/js/logo.js')).bannerSVG();
      const box = document.createElement('div');
      Object.assign(box.style, { position: 'absolute', inset: 0, width: w + 'px', height: h + 'px', overflow: 'hidden', borderRadius: radius || 0 });
      box.innerHTML = svg;
      const s = box.querySelector('svg');
      Object.assign(s.style, { width: '100%', height: '100%', display: 'block' });
      s.setAttribute('preserveAspectRatio', 'xMidYMid slice');
      document.body.appendChild(box);
      await document.fonts.load("40px 'Titan One'");
      await document.fonts.ready;
    }, [svg, w, h, radius]);
    await p.waitForTimeout(150);
    await p.screenshot({ path: path.join(STORE, out), omitBackground: true });
    await p.close();
    console.log('wrote', out);
  }
  await b.close();
  server.close();
  fs.unlinkSync(path.join(STORE, 'tools', '.art.html'));
})();
