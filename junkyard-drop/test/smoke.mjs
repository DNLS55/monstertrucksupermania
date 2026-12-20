// Drives the browser build with Playwright: menus, 1-player, 2-player, pause, high-score entry.
// Usage: node junkyard-drop/test/smoke.mjs [outputDir]
import { createRequire } from 'node:module';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium } = require('playwright');
const here = path.dirname(fileURLToPath(import.meta.url));
const webRoot = path.resolve(here, '..', 'web');
const out = path.resolve(process.argv[2] || path.join(here, '..', 'test-output'));
fs.mkdirSync(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png' };
const server = http.createServer((req, res) => {
  const p = path.join(webRoot, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!p.startsWith(webRoot) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) {
    const idx = path.join(webRoot, 'index.html');
    if (req.url === '/') { res.writeHead(200, { 'content-type': 'text/html' }); return res.end(fs.readFileSync(idx)); }
    res.writeHead(404); return res.end();
  }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  res.end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

const wait = (ms) => page.waitForTimeout(ms);
const press = async (key, hold = 60) => { await page.keyboard.down(key); await wait(hold); await page.keyboard.up(key); await wait(40); };
const shot = (name) => page.screenshot({ path: path.join(out, name + '.png') });
const state = () => page.evaluate(() => {
  const d = window.JD.debug;
  return {
    screen: Object.entries(d.screens).find(([, s]) => s === d.screen)?.[0],
    phase: d.app.phase,
    players: d.app.players.map((p) => ({ score: p.score, lines: p.lines, dead: p.dead, piece: !!p.piece, level: p.level })),
  };
});
const check = (cond, msg) => { if (!cond) { errors.push('check failed: ' + msg); console.error('FAIL', msg); } else console.log('ok  ', msg); };

await page.goto(url);
await wait(2200);
await shot('01-title');
check((await state()).screen === 'Title', 'title screen shows');

// options cycle
await press('ArrowDown'); await press('ArrowDown'); await press('ArrowRight');
check(await page.evaluate(() => window.JD.debug.settings.up) === 'slam', 'up-button option changes to slam');
await press('ArrowRight');
await press('ArrowUp'); await press('ArrowUp');

// help and scores
for (let i = 0; i < 6; i++) await press('ArrowDown');
await press('Enter'); await wait(400); await shot('02-help');
check((await state()).screen === 'Help', 'help screen opens');
await press('Enter'); await wait(200);
await press('ArrowUp'); await press('Enter'); await wait(400); await shot('03-scores');
check((await state()).screen === 'Scores', 'high-score screen opens');
await press('Enter'); await wait(200);
await press('ArrowDown'); // back to "1 PLAYER" (wraps from HIGH SCORES +2)
await page.evaluate(() => { window.JD.debug.screens.Title.sel = 0; });

// 1 player: driver select (Lucas -> Vanessa -> Daniel), Daniel's level up to 2
await press('Enter'); await wait(300);
check((await state()).screen === 'Pick', '1 PLAYER opens the driver select');
await press('ArrowRight'); await press('ArrowRight'); await press('ArrowUp'); await press('ArrowUp');
await wait(600); await shot('04a-driver-select');
check(await page.evaluate(() => window.JD.debug.stats.daniel.level) === 2, "Daniel's own start level is 2");
await press('Enter');
await wait(1500); await shot('04-countdown');
await wait(2200);
let s = await state();
check(s.screen === 'Play' && s.phase === 'run' && s.players[0].level === 2, '1-player game running at level 2 for Daniel');
for (let i = 0; i < 4; i++) { await press('ArrowLeft'); }
await press('ArrowUp'); await press('Space');
await wait(300);
for (let i = 0; i < 6; i++) { await press('ArrowRight', 30); await press('Space'); await wait(250); }
await shot('05-play-1p');
s = await state();
check(s.players[0].score > 0, '1-player score increases after slams (' + s.players[0].score + ')');

// force a line clear: fill the bottom row except one column and drop a girder there
await page.evaluate(() => {
  const p = window.JD.debug.app.players[0];
  const C = window.JD.Core;
  for (let r = C.TOTAL - 4; r < C.TOTAL; r++) p.board[r] = p.board[r].map((v, c) => (c === 0 ? 0 : 1 + (c % 7)));
  p.piece = { type: 1, rot: 1, x: -2, y: 4 };
});
await press('Space');
await wait(450);
await shot('06-monster-crush');
await wait(1400);
s = await state();
check(s.players[0].lines === 4, 'four-row monster crush clears 4 lines (' + s.players[0].lines + ')');

// pause
await press('Escape'); await wait(300); await shot('07-pause');
check(await page.evaluate(() => window.JD.debug.app.paused), 'pause menu opens');
await press('Enter'); await wait(200);

// game over and name entry
await page.evaluate(() => { const p = window.JD.debug.app.players[0]; p.score = 999999; p.die(); });
await wait(1800); await shot('08-game-over');
check((await state()).phase === 'over', 'game over phase');
await press('Enter'); await wait(400); await shot('09-new-high-score');
check((await state()).screen === 'Scores', 'named driver skips name entry and sees the table');
let top = await page.evaluate(() => JSON.parse(localStorage.getItem('jd.scores'))[0]);
check(top.score === 999999 && top.name === 'DANIEL', 'score stored under DANIEL (' + top.name + ')');
check(await page.evaluate(() => JSON.parse(localStorage.getItem('jd.drivers')).daniel.best) === 999999, "Daniel's best score saved");
await press('Enter'); await wait(300);

// a guest still types their initials
await page.evaluate(() => { window.JD.debug.screens.Title.sel = 0; });
await press('Enter'); await wait(200);
await page.evaluate(() => { window.JD.debug.screens.Pick.sel = 3; });
await press('Enter'); await wait(3800);
await page.evaluate(() => { const p = window.JD.debug.app.players[0]; p.score = 888888; p.die(); });
await wait(1800);
await press('Enter'); await wait(400);
check((await state()).screen === 'Initials', 'guest gets name entry for a high score');
await press('ArrowUp'); await press('ArrowUp'); await press('Enter'); await press('Enter'); await press('Enter');
await wait(400);
top = await page.evaluate(() => JSON.parse(localStorage.getItem('jd.scores'))[1]);
check(top.score === 888888 && top.who === 'guest1', 'guest score saved with initials (' + top.name + ')');
await press('Enter'); await wait(300);

// 2 players: keyboard arrows (kb1) and WASD (kb2)
await page.evaluate(() => { window.JD.debug.screens.Title.sel = 1; });
await press('Enter'); await wait(300);
await press('Enter'); await press('KeyF'); await wait(200);
let duo = await page.evaluate(() => window.JD.debug.screens.Join.slots.map((x) => x.driver));
check(duo[0] === 'lucas' && duo[1] === 'vanessa', 'players join as Lucas and Vanessa (' + duo + ')');
await press('KeyD'); // Vanessa -> Daniel (level 2 from his own record)
await press('ArrowRight'); await press('ArrowRight'); await press('ArrowLeft'); // Lucas -> Vanessa -> Guest 1 (skips Daniel) -> Vanessa
await press('ArrowLeft'); // Vanessa -> Lucas
await press('ArrowUp'); await press('KeyW');
await wait(300); await shot('10-join');
duo = await page.evaluate(() => window.JD.debug.screens.Join.slots.map((x) => x.driver));
check(duo[0] === 'lucas' && duo[1] === 'daniel', 'drivers change and never clash (' + duo + ')');
await press('Enter'); await press('KeyF');
await wait(3800);
s = await state();
check(s.screen === 'Play' && s.players.length === 2 && s.phase === 'run', '2-player game running');
check(s.players[0].level === 1 && s.players[1].level === 3, 'each player keeps their own start level');
for (let i = 0; i < 5; i++) { await press('Space'); await press('KeyG'); await wait(200); }
// make player 1 send junk with a double clear
await page.evaluate(() => {
  const p = window.JD.debug.app.players[0];
  const C = window.JD.Core;
  for (let r = 0; r < C.TOTAL; r++) p.board[r] = p.board[r].map(() => 0);
  for (let r = C.TOTAL - 2; r < C.TOTAL; r++) p.board[r] = p.board[r].map((v, c) => (c === 5 || c === 6 ? 0 : 2));
  p.piece = { type: 2, rot: 0, x: 5, y: 4 };
});
await press('Space'); await wait(300);
await shot('11-play-2p');
await wait(1200);
s = await state();
const junk = await page.evaluate(() => window.JD.debug.app.players[1].pendingJunk + window.JD.debug.app.players[1].board.flat().filter((v) => v === 8).length);
check(junk > 0, 'double crush sends junk to player 2');
await page.evaluate(() => window.JD.debug.app.players[1].die());
await wait(1200); await shot('12-round-won');
check(await page.evaluate(() => window.JD.debug.app.wins[0]) === 1, 'Lucas wins the round');
await page.waitForFunction(() => window.JD.debug.app.phase === 'run', null, { timeout: 15000 });
await page.evaluate(() => window.JD.debug.app.players[1].die());
await page.waitForFunction(() => window.JD.debug.app.phase === 'match', null, { timeout: 15000 });
await wait(800); await shot('12b-match-won');
const rec = await page.evaluate(() => ({ d: JSON.parse(localStorage.getItem('jd.drivers')), h: JSON.parse(localStorage.getItem('jd.h2h')) }));
check(rec.d.lucas.trophies === 1 && rec.h['daniel|lucas'].lucas === 1, 'Lucas gets the trophy and a head-to-head win');

// touch controls on a phone-sized screen
const phone = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
phone.on('pageerror', (e) => errors.push('phone pageerror: ' + e.message));
await phone.goto(url);
await phone.waitForTimeout(1500);
await phone.touchscreen.tap(422, 164); // first menu row: 1 PLAYER
await phone.waitForTimeout(400);
await phone.touchscreen.tap(422, 315); // GO!
await phone.waitForTimeout(4200);
const ph = await phone.evaluate(() => ({ screen: window.JD.debug.screen === window.JD.debug.screens.Play, touch: window.JD.debug.app.touchUI }));
check(ph.screen && ph.touch, 'tapping 1 PLAYER starts a touch game');
await phone.screenshot({ path: path.join(out, '13-phone-touch.png') });

await browser.close();
server.close();
console.log(errors.length ? '\nERRORS:\n' + errors.join('\n') : '\nAll smoke checks passed.');
process.exit(errors.length ? 1 : 0);
