// Renders the launcher icons, the Android TV banner and the Family Apps store picture from the
// game's own pixel art (never from the family photos). Usage: node family-pairs/tools/make-art.mjs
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
for (const f of ['font.js', 'people.js', 'art.js']) await page.addScriptTag({ content: js(f) });

const images = await page.evaluate(() => {
  const ART = window.JD.Art, F = window.JD.Font;
  ART.init();
  const canvas = (w, h) => { const c = ART.makeCanvas(w, h); const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; };
  const scaleTo = (src, w, h, smooth) => { const [c, x] = canvas(w, h); x.imageSmoothingEnabled = !!smooth; x.drawImage(src, 0, 0, w, h); return c; };
  const card = (x, cx, cy, w, h, pic) => {
    if (!pic) { x.drawImage(ART.back(w, h), cx, cy); return; }
    x.fillStyle = '#ffffff'; x.fillRect(cx, cy, w, h);
    x.fillStyle = '#ffd23f'; x.fillRect(cx, cy, w, 2); x.fillRect(cx, cy + h - 2, w, 2); x.fillRect(cx, cy, 2, h); x.fillRect(cx + w - 2, cy, 2, h);
    const s = Math.floor((w - 8) / 24) * 24;
    x.drawImage(ART.pics[pic].img, cx + (w - s) / 2, cy + (h - s) / 2, s, s);
  };

  // ---- banner 320×180 (Android TV launcher) ----
  const [b, bx] = canvas(320, 180);
  bx.drawImage(ART.bg, 0, 0, 320, 180, 0, 0, 320, 180);
  F.draw(bx, 'FAMILY', 160, 12, '#ff9ae0', 4, 'center');
  F.draw(bx, 'PAIRS', 160, 46, '#ffd23f', 4, 'center');
  [[null], ['elephant'], [null], ['elephant'], [null]].forEach(([p], i) => card(bx, 22 + i * 58, 90, 50, 62, p));
  F.draw(bx, '1-4 PLAYERS', 160, 162, '#c8c0e8', 1, 'center');

  // ---- store picture 640×360 (Family Apps) ----
  const st = scaleTo(b, 640, 360);

  // ---- adaptive icon foreground (108 logical, safe zone centre 66) ----
  const [fg, fx] = canvas(108, 108);
  card(fx, 26, 30, 34, 44, null);
  card(fx, 48, 34, 34, 44, 'star');

  // ---- legacy launcher icon (64 logical) ----
  const [lg, lx] = canvas(64, 64);
  lx.drawImage(ART.bg, 0, 0, 64, 64, 0, 0, 64, 64);
  card(lx, 6, 12, 28, 38, null);
  card(lx, 30, 16, 28, 38, 'star');

  const out = {};
  const put = (name, c) => { out[name] = c.toDataURL('image/png'); };
  put('banner-320x180', b);
  put('store-640x360', st);
  for (const [d, px] of [['mdpi', 108], ['hdpi', 162], ['xhdpi', 216], ['xxhdpi', 324], ['xxxhdpi', 432]]) put('fg-' + d, scaleTo(fg, px, px, px % 108 !== 0));
  for (const [d, px] of [['mdpi', 48], ['hdpi', 72], ['xhdpi', 96], ['xxhdpi', 144], ['xxxhdpi', 192]]) put('legacy-' + d, scaleTo(lg, px, px, px % 64 !== 0));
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
