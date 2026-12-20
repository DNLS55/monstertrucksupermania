// Renders the launcher icons, the Android TV banner and the Family Apps store picture in the game's
// modern style (never from the family photos). Usage: node family-pairs/tools/make-art.mjs
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const js = (f) => fs.readFileSync(path.join(root, 'web', 'js', f), 'utf8');

const browser = await chromium.launch();
const page = await browser.newPage();
await page.setContent('<!DOCTYPE html><html><body></body></html>');
for (const f of ['people.js', 'look.js']) await page.addScriptTag({ content: js(f) });

const images = await page.evaluate(async () => {
  const L = window.JD.Look, C = L.C;
  await document.fonts.ready;
  const canvas = (w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; return [c, c.getContext('2d')]; };
  // one card: a face-down back, or a face with a person's initials disc
  const back = (x, cx, cy, w, h) => {
    L.fillRR(x, cx, cy, w, h, w * 0.12, C.back, 0.25);
    x.beginPath(); x.arc(cx + w / 2, cy + h / 2, w * 0.2, 0, Math.PI * 2); x.fillStyle = 'rgba(255,255,255,0.14)'; x.fill();
    L.text(x, '?', cx + w / 2, cy + h / 2 + w * 0.1, { size: Math.round(w * 0.3), weight: 700, color: '#fff', align: 'center' });
  };
  const face = (x, cx, cy, w, h, id) => {
    L.fillRR(x, cx, cy, w, h, w * 0.12, C.card, 0.25);
    const p = window.JD.People.find((q) => q.id === id), pad = w * 0.1;
    L.person(x, p, cx + pad, cy + pad, w - 2 * pad, { r: w * 0.08 });
    L.text(x, p.name, cx + w / 2, cy + h - pad * 0.9, { size: Math.round(w * 0.15), weight: 600, color: C.ink, align: 'center', max: w - 2 * pad });
  };
  const bg = (x, w, h) => {
    x.fillStyle = C.bg; x.fillRect(0, 0, w, h);
    const g = x.createRadialGradient(w * 0.85, -h * 0.1, 10, w * 0.85, -h * 0.1, w);
    g.addColorStop(0, 'rgba(255,122,89,0.16)'); g.addColorStop(1, 'rgba(255,122,89,0)');
    x.fillStyle = g; x.fillRect(0, 0, w, h);
  };
  const banner = (w, h) => {
    const [c, x] = canvas(w, h), k = w / 320;
    bg(x, w, h);
    L.text(x, 'Family', 22 * k, 74 * k, { size: Math.round(44 * k), weight: 700, color: C.ink });
    L.text(x, 'Pairs', 22 * k, 118 * k, { size: Math.round(44 * k), weight: 700, color: C.accent });
    L.text(x, '1 to 4 players', 24 * k, 150 * k, { size: Math.round(15 * k), weight: 500, color: C.soft });
    x.save(); x.translate(222 * k, 92 * k); x.rotate(-0.12); back(x, -46 * k, -58 * k, 80 * k, 104 * k); x.restore();
    x.save(); x.translate(262 * k, 96 * k); x.rotate(0.1); face(x, -40 * k, -54 * k, 80 * k, 104 * k, 'lucas'); x.restore();
    return c;
  };
  const icon = (px, legacy) => {
    const [c, x] = canvas(px, px), k = px / 108;
    if (legacy) { L.fillRR(x, 0, 0, px, px, px * 0.22, C.bg); }
    x.save(); x.translate(46 * k, 56 * k); x.rotate(-0.14); back(x, -15 * k, -20 * k, 30 * k, 40 * k); x.restore();
    x.save(); x.translate(62 * k, 54 * k); x.rotate(0.1);
    L.fillRR(x, -15 * k, -20 * k, 30 * k, 40 * k, 3.6 * k, C.card, 0.25);
    x.beginPath(); x.arc(0, -3 * k, 9 * k, 0, Math.PI * 2); x.fillStyle = C.accent; x.fill();
    L.text(x, '♥', 0, 1.5 * k, { size: Math.round(11 * k), weight: 700, color: '#fff', align: 'center' });
    x.fillStyle = C.line; x.fillRect(-9 * k, 11 * k, 18 * k, 2.4 * k);
    x.restore();
    return c;
  };

  const out = {};
  const put = (name, c) => { out[name] = c.toDataURL('image/png'); };
  put('banner-320x180', banner(320, 180));
  put('store-640x360', banner(640, 360));
  for (const [d, px] of [['mdpi', 108], ['hdpi', 162], ['xhdpi', 216], ['xxhdpi', 324], ['xxxhdpi', 432]]) put('fg-' + d, icon(px, false));
  for (const [d, px] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) put('legacy-' + d, icon(px, true));
  return out;
});
await browser.close();

const write = (rel, dataUrl) => {
  const p = path.join(root, rel);
  fs.mkdirSync(path.dirname(p), { recursive: true });
  fs.writeFileSync(p, Buffer.from(dataUrl.split(',')[1], 'base64'));
  console.log('wrote', rel);
};
const res = 'android/app/src/main/res';
write(`${res}/drawable-xhdpi/banner.png`, images['banner-320x180']);
for (const d of ['mdpi', 'hdpi', 'xhdpi', 'xxhdpi', 'xxxhdpi']) {
  write(`${res}/mipmap-${d}/ic_launcher.png`, images['legacy-' + d]);
  write(`${res}/mipmap-${d}/ic_launcher_foreground.png`, images['fg-' + d]);
}
write('store/family-apps-640x360.png', images['store-640x360']);
