// Renders the launcher icons, the Android TV banner and Play Store graphics from the game's own
// pixel art. Usage: node junkyard-drop/tools/make-art.mjs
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
for (const f of ['font.js', 'core.js', 'gfx.js']) await page.addScriptTag({ content: js(f) });

const images = await page.evaluate(() => {
  const G = window.JD.Gfx, F = window.JD.Font;
  G.init();
  const S = G.S;
  const canvas = (w, h) => { const c = G.makeCanvas(w, h); const x = c.getContext('2d'); x.imageSmoothingEnabled = false; return [c, x]; };
  const scaleTo = (src, w, h, smooth) => {
    const [c, x] = canvas(w, h);
    x.imageSmoothingEnabled = !!smooth; x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, w, h);
    return c;
  };
  const crateRow = (x, cx, y, types) => types.forEach((t, i) => x.drawImage(S.blocks[t], cx + i * 14, y));

  // ---- banner 320×180 (Android TV launcher) ----
  const [b, bx] = canvas(320, 180);
  bx.drawImage(S.bg, 170, 120, 320, 180, 0, 0, 320, 180);
  G.blockWord(bx, 'JUNKYARD', 160, 14, 4, [1, 2, 3, 4, 5, 6, 7]);
  G.blockWord(bx, 'DROP', 160, 52, 7, [7, 2, 3, 6]);
  for (let i = 0; i < 6; i++) bx.drawImage(S.flats[1 + (i % 7)], 4 + i * 14, 172);
  crateRow(bx, 4, 158, [6, 6, 3]); crateRow(bx, 4, 144, [6]);
  crateRow(bx, 232, 158, [2, 2, 4, 4, 5, 5]);
  G.drawTruck(bx, 196, 176, 1, 0);

  // ---- Play icon 512 (from 128) ----
  const [ic, ix] = canvas(128, 128);
  ix.drawImage(S.bg, 300, 20, 128, 128, 0, 0, 128, 128);
  crateRow(ix, 8, 114, [7, 7, 2, 2, 3, 3, 6, 6]);
  crateRow(ix, 22, 100, [5, 5, 1, 1]);
  crateRow(ix, 78, 100, [4, 4, 3]);
  G.drawTruck(ix, 108, 100, 2, 0);

  // ---- adaptive icon foreground (108 logical, safe zone centre 66) ----
  const [fg, fx] = canvas(108, 108);
  G.drawTruck(fx, 74, 60, 1, 0);
  crateRow(fx, 33, 60, [7, 2, 3]);

  // ---- legacy launcher icon (64 logical) ----
  const [lg, lx] = canvas(64, 64);
  lx.fillStyle = '#120c2a'; lx.fillRect(0, 0, 64, 64);
  lx.drawImage(S.bg, 300, 40, 64, 64, 0, 0, 64, 64);
  G.drawTruck(lx, 52, 40, 1, 0);
  crateRow(lx, 4, 40, [7, 2, 3, 6]);
  crateRow(lx, 4, 54, [5, 5, 1, 1]);

  // ---- feature graphic 1024×500 (from 256×125) ----
  const [fe, ex] = canvas(256, 125);
  ex.drawImage(S.bg, 120, 100, 256, 125, 0, 0, 256, 125);
  G.blockWord(ex, 'JUNKYARD', 128, 10, 4, [1, 2, 3, 4, 5, 6, 7]);
  G.blockWord(ex, 'DROP', 128, 46, 7, [7, 2, 3, 6]);
  crateRow(ex, 0, 111, [6, 6, 3, 3, 2]);
  crateRow(ex, 0, 97, [5, 5]);
  G.drawTruck(ex, 254, 125, 1, 0);
  F.draw(ex, 'FOR 1 OR 2 PLAYERS', 128, 104, '#ffd23f', 1, 'center');

  const out = {};
  const put = (name, c) => { out[name] = c.toDataURL('image/png'); };
  put('banner-320x180', b);
  put('tv-banner-1280x720', scaleTo(b, 1280, 720));
  put('icon-512', scaleTo(ic, 512, 512));
  put('feature-1024x500', scaleTo(fe, 1024, 500));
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
write('store/icon-512.png', images['icon-512']);
write('store/tv-banner-1280x720.png', images['tv-banner-1280x720']);
write('store/feature-graphic-1024x500.png', images['feature-1024x500']);
