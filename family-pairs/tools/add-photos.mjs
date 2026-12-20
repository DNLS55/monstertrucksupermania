// Packs the real family photos into web/photos.enc, encrypted, so they can ship inside the public
// game without anyone else being able to see them.
//
// Usage: node family-pairs/tools/add-photos.mjs <folder with photos> [--code ABCD-EFGH-JKLM] [--size 256]
//
// The folder holds one JPEG or PNG per card, named by the id in web/js/people.js (lucas.jpg,
// omasilvia.jpg, londoncat.jpg …). Optional crops.json in the same folder picks the face for any photo:
//   { "lucas": { "x": 0.30, "y": 0.10, "w": 0.40 } }   (fractions of the photo's width/height; square)
// Without a crop the tool takes a centred square a little above the middle.
// The photos themselves are never written anywhere else: keep that folder outside the repository.
// Prints the family code (made up at random unless --code is given). Type it once on each TV.
import { createRequire } from 'node:module';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

const args = process.argv.slice(2);
const opt = (name, d) => { const i = args.indexOf(name); return i >= 0 ? args[i + 1] : d; };
const dir = args.find((a, i) => !a.startsWith('--') && !(i > 0 && args[i - 1].startsWith('--')));
if (!dir || !fs.existsSync(dir)) { console.error('Usage: node family-pairs/tools/add-photos.mjs <photo folder> [--code CODE] [--size 256]'); process.exit(1); }
const size = +opt('--size', 256);
const out = opt('--out', path.join(root, 'web', 'photos.enc'));
const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
let code = opt('--code', '');
if (!code) code = Array.from(crypto.randomBytes(12), (b) => ALPHABET[b % 32]).join('');
code = code.toUpperCase().replace(/[^A-Z0-9]/g, '');
if (code.length < 8) { console.error('The code needs at least 8 letters or digits.'); process.exit(1); }

// ids known to the game
const peopleSrc = fs.readFileSync(path.join(root, 'web', 'js', 'people.js'), 'utf8');
const known = new Set([...peopleSrc.split('JD.Guests')[0].matchAll(/\{ id: '([a-z0-9]+)'/g)].map((m) => m[1]));
const crops = fs.existsSync(path.join(dir, 'crops.json')) ? JSON.parse(fs.readFileSync(path.join(dir, 'crops.json'), 'utf8')) : {};

const files = fs.readdirSync(dir).filter((f) => /\.(jpe?g|png)$/i.test(f));
const browser = await chromium.launch();
const page = await browser.newPage();
const photos = {};
for (const f of files) {
  const id = path.basename(f).replace(/\.[^.]+$/, '').toLowerCase();
  if (!known.has(id)) { console.warn(`skipped ${f}: no one with id “${id}” in people.js`); continue; }
  const mime = /png$/i.test(f) ? 'image/png' : 'image/jpeg';
  const src = `data:${mime};base64,` + fs.readFileSync(path.join(dir, f)).toString('base64');
  photos[id] = await page.evaluate(async ({ src, size, crop }) => {
    const im = new Image();
    await new Promise((res, rej) => { im.onload = res; im.onerror = rej; im.src = src; });
    const W = im.naturalWidth, H = im.naturalHeight;
    let s, x, y;
    if (crop) { s = Math.min(W, H, crop.w * W); x = crop.x * W; y = crop.y * H; }
    else { s = Math.min(W, H); x = (W - s) / 2; y = Math.max(0, Math.min(H - s, H * 0.42 - s / 2)); }
    const c = document.createElement('canvas'); c.width = size; c.height = size;
    const g = c.getContext('2d'); g.imageSmoothingQuality = 'high';
    g.drawImage(im, x, y, s, s, 0, 0, size, size);
    return c.toDataURL('image/jpeg', 0.86);
  }, { src, size, crop: crops[id] || null });
  console.log(`added ${id}`);
}
await browser.close();

const ids = Object.keys(photos);
if (!ids.length) { console.error('No photos found.'); process.exit(1); }
// Same code again: keep the old salt, so TVs that already know the code keep the photos without retyping it.
let salt = crypto.randomBytes(16);
const iv = crypto.randomBytes(12), iter = 200000;
if (opt('--code', '') && fs.existsSync(out)) {
  try { salt = Buffer.from(JSON.parse(fs.readFileSync(out, 'utf8')).salt, 'base64'); } catch (e) { /* new salt */ }
}
const key = crypto.pbkdf2Sync(code, salt, iter, 32, 'sha256');
const cipher = crypto.createCipheriv('aes-256-gcm', key, iv);
const ct = Buffer.concat([cipher.update(JSON.stringify(photos), 'utf8'), cipher.final(), cipher.getAuthTag()]);
fs.writeFileSync(out, JSON.stringify({ v: 1, iter, salt: salt.toString('base64'), iv: iv.toString('base64'), count: ids.length, data: ct.toString('base64') }));
const missing = [...known].filter((id) => !photos[id]);
console.log(`\n${ids.length} photos packed into ${path.relative(process.cwd(), out)} (${Math.round(fs.statSync(out).size / 1024)} KB)`);
if (missing.length) console.log('Still shown as initials (no photo yet): ' + missing.join(', '));
console.log('\nFamily code (type it once on each TV, keep it private): ' + code.replace(/(.{4})(?=.)/g, '$1-'));
