// End-to-end test: launches the real app (packaged .exe in CI, or `electron .` locally)
// with test photos as "Open with" arguments, drives the UI over the Chrome DevTools
// protocol, exports a merged PDF and one-PDF-per-photo, then checks the PDFs with Python.
//
//   AB_APP_EXE=path\to\AndrewAndBlue.exe node test/e2e/run-e2e.mjs
//   node test/e2e/run-e2e.mjs            (uses node_modules/.bin/electron .)

import { spawn, spawnSync } from 'node:child_process';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright-core');

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..', '..');
const fixtures = path.join(root, 'test', 'fixtures');
const outDir = path.resolve(process.env.AB_E2E_OUT || path.join(root, 'test-results', 'e2e'));
const pdfDir = path.join(outDir, 'pdf');
const shotDir = path.join(outDir, 'screens');
fs.rmSync(outDir, { recursive: true, force: true });
fs.mkdirSync(pdfDir, { recursive: true });
fs.mkdirSync(shotDir, { recursive: true });

const PORT = 9333 + Math.floor(Math.random() * 500);
const realDir = path.join(fixtures, 'real');
const genDir = path.join(fixtures, 'generated');
const inputs = [
  path.join(realDir, 'arrow.heic'),
  path.join(realDir, 'pug.heic'),
  path.join(realDir, 'example.heic'),
  path.join(genDir, 'not_an_image.heic'), // explicit non-image: must be rejected
  genDir, // a whole folder, as if dropped from Explorer
];
for (const p of inputs) if (!fs.existsSync(p)) throw new Error(`Missing fixture ${p}. Run "npm run fixtures" first.`);

const exe = process.env.AB_APP_EXE;
const cmd = exe || path.join(root, 'node_modules', '.bin', process.platform === 'win32' ? 'electron.cmd' : 'electron');
const args = [...(exe ? [] : ['.']), ...inputs, `--remote-debugging-port=${PORT}`];
if (process.platform === 'linux' && process.getuid && process.getuid() === 0) args.push('--no-sandbox');
const userData = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-e2e-profile-'));
const env = { ...process.env, AB_E2E_DIR: pdfDir, ELECTRON_ENABLE_LOGGING: '1', AB_E2E_USER_DATA: userData };
delete env.ELECTRON_RUN_AS_NODE;

console.log('launching', cmd, args.join(' '));
const app = spawn(cmd, args, { cwd: root, env, stdio: ['ignore', 'pipe', 'pipe'], shell: process.platform === 'win32' && !exe });
const log = fs.createWriteStream(path.join(outDir, 'app.log'));
app.stdout.pipe(log);
app.stderr.pipe(log);

const failures = [];
const check = (cond, msg) => { if (!cond) failures.push(msg); console.log(`${cond ? 'PASS' : 'FAIL'} ${msg}`); };

async function connect() {
  for (let i = 0; i < 120; i++) {
    try { return await chromium.connectOverCDP(`http://127.0.0.1:${PORT}`); } catch (_) { await new Promise((r) => setTimeout(r, 500)); }
  }
  throw new Error('Could not connect to the app');
}

let browser;
try {
  browser = await connect();
  const ctx = browser.contexts()[0];
  let page;
  for (let i = 0; i < 60 && !page; i++) {
    page = ctx.pages().find((p) => p.url().startsWith('app://lounge/'));
    if (!page) await new Promise((r) => setTimeout(r, 500));
  }
  if (!page) throw new Error('App window not found');
  const consoleLines = [];
  page.on('console', (m) => consoleLines.push(`${m.type()}: ${m.text()}`));
  page.on('pageerror', (e) => { consoleLines.push(`pageerror: ${e.message}`); failures.push(`page error: ${e.message}`); });

  await page.waitForFunction(() => window.__abReady === true, null, { timeout: 30000 });
  const t0 = Date.now();
  await page.waitForFunction(() => {
    const items = window.__abTest.items();
    return items.length >= 17 && items.every((i) => i.status === 'ready' || i.status === 'error');
  }, null, { timeout: 180000 });
  console.log(`thumbnails ready in ${Date.now() - t0} ms`);
  await page.screenshot({ path: path.join(shotDir, '1-main.png') });

  const items = await page.evaluate(() => window.__abTest.items());
  const get = (n) => items.find((i) => i.name === n);
  fs.writeFileSync(path.join(outDir, 'items.json'), JSON.stringify(items, null, 2));

  // ---- import checks
  check(!get('not_an_image.heic'), 'a text file named .heic is rejected');
  check(get('truncated.heic') && get('truncated.heic').status === 'error', 'a truncated HEIC shows an error instead of crashing');
  check(get('arrow.heic') && get('arrow.heic').width === 3024 && get('arrow.heic').height === 4032, 'iPhone portrait (irot) photo is upright: 3024×4032');
  check(get('arrow.heic') && get('arrow.heic').colorSpace === 'display-p3', 'iPhone Display P3 profile detected');
  check(get('pug.heic') && get('pug.heic').status === 'ready' && get('pug.heic').imageCount === 1, 'photo with depth map decodes as one image');
  check(get('example.heic') && get('example.heic').imageCount === 2, 'multi-image HEIC reports 2 images');
  check(get('multi_primary_second.heic') && get('multi_primary_second.heic').status === 'ready', 'multi-image HEIC with second primary decodes');
  check(get('really_a_jpeg.heic') && get('really_a_jpeg.heic').kind === 'jpeg' && get('really_a_jpeg.heic').status === 'ready', 'a JPEG named .heic is detected by content');
  check(get('really_a_heic.jpg') && get('really_a_heic.jpg').kind === 'heic' && get('really_a_heic.jpg').status === 'ready', 'a HEIC named .jpg is detected by content');
  check(get('ten_bit.heic') && get('ten_bit.heic').status === 'ready', '10-bit HEIC decodes');
  check(get('alpha.heic') && get('alpha.heic').status === 'ready', 'HEIC with transparency decodes');
  check(get('huge_48mp.heic') && get('huge_48mp.heic').status === 'ready', '48 MP HEIC decodes');
  check(get('Café Ünïcødé 写真 📷.heic') && get('Café Ünïcødé 写真 📷.heic').status === 'ready', 'Unicode file name opens');

  // ---- merged export: rotate one landscape photo to portrait first
  await page.evaluate(() => window.__abTest.rotate('landscape_srgb.heic', 90));
  await page.evaluate(() => window.__abTest.setMode('merged'));
  await page.click('#exportBtn');
  await page.waitForSelector('#overlay:not([hidden])', { timeout: 15000 }).catch(() => {});
  await page.waitForTimeout(800);
  await page.screenshot({ path: path.join(shotDir, '2-converting.png') });
  const musicDuringExport = await page.evaluate(() => window.__abTest.musicActive());
  check(musicDuringExport, 'the house band plays while converting');
  await page.waitForSelector('#doneDlg[open]', { timeout: 300000 });
  await page.screenshot({ path: path.join(shotDir, '3-done.png') });
  const doneText = await page.textContent('#doneText');
  console.log('done:', doneText);
  check(/Saved 17 pages/.test(doneText), 'merged export reports 17 pages');
  await page.click('#doneDlg [data-close]');

  // ---- one PDF per photo
  await page.evaluate(() => window.__abTest.setMode('individual'));
  await page.click('#exportBtn');
  await page.waitForSelector('#doneDlg[open]', { timeout: 300000 });
  const doneText2 = await page.textContent('#doneText');
  console.log('done:', doneText2);
  check(/Saved 17 PDFs/.test(doneText2), 'individual export reports 17 PDFs');
  await page.click('#doneDlg [data-close]');

  // ---- work-safe mode hides the glamour scenes
  await page.click('label.switch');
  await page.waitForTimeout(400);
  const caption = await page.textContent('#artCaption');
  check(!['Blue at the microphone', 'Champagne', 'The Velvet Room'].includes(caption), `work-safe mode shows a non-glamour scene (${caption})`);
  await page.screenshot({ path: path.join(shotDir, '4-work-safe.png') });
  await page.click('#aboutBtn');
  await page.waitForTimeout(300);
  await page.screenshot({ path: path.join(shotDir, '5-credits.png') });

  fs.writeFileSync(path.join(outDir, 'console.log'), consoleLines.join('\n'));
} catch (err) {
  failures.push(`runner: ${err.stack || err}`);
  console.error(err);
} finally {
  try { if (browser) await browser.close(); } catch (_) { /* ignore */ }
  app.kill();
  if (process.platform === 'win32') spawnSync('taskkill', ['/F', '/T', '/PID', String(app.pid)]);
}

// ---- verify the PDFs themselves
const py = process.env.PYTHON || (process.platform === 'win32' ? 'python' : 'python3');
const v = spawnSync(py, [path.join(root, 'test', 'e2e', 'verify_pdfs.py'), pdfDir, realDir, genDir], { encoding: 'utf8', env: { ...process.env, PYTHONIOENCODING: 'utf-8', PYTHONUTF8: '1' } });
process.stdout.write(v.stdout || '');
process.stderr.write(v.stderr || '');
if (v.status !== 0) failures.push('PDF verification failed');

if (failures.length) {
  console.error(`\n${failures.length} check(s) failed:\n - ${failures.join('\n - ')}`);
  process.exit(1);
}
console.log('\nAll end-to-end checks passed.');
process.exit(0);
