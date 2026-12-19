// Renders the app icon (build/icon.png, 1024 px) and the phone home-screen icon from the mascot SVG.
// Needs Playwright with Chromium: run `npm run icon`.
import { createRequire } from 'node:module';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const mascot = fs.readFileSync(path.join(root, 'public/img/rahoot.svg'), 'utf8');

const page = (size, inset, radius) => `<!DOCTYPE html><html><body style="margin:0;background:transparent">
<div style="width:${size}px;height:${size}px;display:grid;place-items:center">
  <div style="width:${size - inset * 2}px;height:${size - inset * 2}px;border-radius:${radius}px;
    background:radial-gradient(circle at 30% 20%,#5a49c4,transparent 60%),linear-gradient(180deg,#3a2f8f,#14123a);
    display:grid;place-items:center;overflow:hidden">
    <div style="width:88%;height:88%;margin-top:4%">${mascot}</div>
  </div>
</div></body></html>`;

const browser = await chromium.launch();
const p = await browser.newPage({ viewport: { width: 1024, height: 1024 } });
await p.setContent(page(1024, 100, 185));
await p.screenshot({ path: path.join(root, 'build/icon.png'), omitBackground: true });
await p.setViewportSize({ width: 180, height: 180 });
await p.setContent(page(180, 0, 0));
await p.screenshot({ path: path.join(root, 'public/img/icon-180.png'), omitBackground: true });
await browser.close();
console.log('Icons written.');
