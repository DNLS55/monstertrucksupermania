// Drives the browser build with Playwright: menus, players, turns, matching, finishing, photo unlock.
// Usage: node family-pairs/test/smoke.mjs [outputDir] [photos.enc to test the unlock with]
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
const encFile = process.argv[3] || null; // made with: tools/add-photos.mjs <dir> --code TESTTESTTEST
fs.mkdirSync(out, { recursive: true });

const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.enc': 'application/json' };
let serveEnc = false;
const server = http.createServer((req, res) => {
  const u = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  if (u === '/photos.enc' && encFile && serveEnc) { res.writeHead(200, { 'content-type': 'application/json' }); return res.end(fs.readFileSync(encFile)); }
  const p = path.join(webRoot, u === '/' ? 'index.html' : u);
  if (!p.startsWith(webRoot) || !fs.existsSync(p) || fs.statSync(p).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'content-type': TYPES[path.extname(p)] || 'application/octet-stream' });
  res.end(fs.readFileSync(p));
});
await new Promise((r) => server.listen(0, '127.0.0.1', r));
const url = `http://127.0.0.1:${server.address().port}/`;

const errors = [];
const browser = await chromium.launch();
const page = await browser.newPage({ viewport: { width: 1920, height: 1080 }, deviceScaleFactor: 1 });
page.on('pageerror', (e) => errors.push('pageerror: ' + e.message));
page.on('console', (m) => { if (m.type() === 'error' && !/404/.test(m.text())) errors.push('console: ' + m.text()); });

const wait = (ms) => page.waitForTimeout(ms);
const press = async (key, hold = 50) => { await page.keyboard.down(key); await wait(hold); await page.keyboard.up(key); await wait(40); };
const shot = (name) => page.screenshot({ path: path.join(out, name + '.png') });
const state = () => page.evaluate(() => {
  const d = window.JD.debug;
  return {
    screen: Object.entries(d.screens).find(([, s]) => s === d.screen)?.[0],
    turn: d.g.turn, players: d.g.players.map((p) => ({ id: p.id, pairs: p.pairs })), over: d.g.over, moves: d.g.moves,
    cards: d.g.cards.map((c) => c.id), states: d.g.cards.map((c) => c.state),
  };
});
const check = (cond, msg) => { if (!cond) { errors.push('check failed: ' + msg); console.error('FAIL', msg); } else console.log('ok  ', msg); };
const goTo = async (i) => { // move the cursor to card i with the arrow keys
  const { cur, cols } = await page.evaluate(() => ({ cur: window.JD.debug.g.cur, cols: window.JD.debug.g.lay.cols }));
  let dc = (i % cols) - (cur % cols), dr = Math.floor(i / cols) - Math.floor(cur / cols);
  while (dc > 0) { await press('ArrowRight'); dc--; } while (dc < 0) { await press('ArrowLeft'); dc++; }
  while (dr > 0) { await press('ArrowDown'); dr--; } while (dr < 0) { await press('ArrowUp'); dr++; }
};
const flip = async (i) => { await goTo(i); await press('Enter'); await wait(120); };
const settle = () => page.waitForFunction(() => { const g = window.JD.debug.g; return !g.reveal && g.wait === 0 && g.open.length === 0; }, null, { timeout: 8000 });

await page.goto(url);
await wait(1500);
const window_people = await page.evaluate(() => window.JD.People.map((p) => p.id));
await shot('01-title');
check((await state()).screen === 'Title', 'title screen shows');

// players: Lucas plus Vanessa, medium deck (12 pairs)
await press('Enter'); await wait(200);
check((await state()).screen === 'Setup', 'PLAY opens the player list');
await press('ArrowRight'); await press('Enter'); // player 2 -> first free person (Vanessa)
await press('ArrowDown'); await press('ArrowRight'); // cards: 12 pairs
await wait(300); await shot('02-players');
await press('ArrowDown'); await press('Enter'); await wait(600);
let s = await state();
check(s.screen === 'Play' && s.players.length === 2 && s.players[1].id === 'vanessa', 'game starts with Lucas and Vanessa (' + s.players.map((p) => p.id) + ')');
check(s.cards.length === 24, '12 pairs make 24 cards');
check(s.cards.every((id) => window_people.includes(id)), 'every card is a family member or friend');
check(s.cards.includes('lucas') && s.cards.includes('vanessa'), "the players' own faces are in the deck");
const famous = s.cards.filter((id) => !['lucas', 'vanessa'].includes(id));
console.log('     deck:', [...new Set(s.cards)].join(', '));

// a pair: same player goes again
const first = s.cards.indexOf('lucas'), second = s.cards.lastIndexOf('lucas');
await flip(first); await flip(second); await wait(1300);
await shot('03-pair-found');
await settle();
s = await state();
check(s.players[0].pairs === 1 && s.turn === 0, 'Lucas finds his own pair and goes again');

// a miss: next player's turn
const ids = s.cards;
let a = ids.findIndex((id, i) => s.states[i] === 'down'), b = ids.findIndex((id, i) => s.states[i] === 'down' && id !== ids[a]);
await flip(a); await flip(b); await wait(900);
await shot('04-miss');
await settle(); await wait(300);
s = await state();
check(s.turn === 1, "a miss passes the turn to Vanessa");
await shot('05-vanessas-turn');

// pause
await press('Escape'); await wait(200); await shot('06-pause');
check(await page.evaluate(() => window.JD.debug.g.paused), 'pause menu opens');
await press('Enter'); await wait(200);

// Vanessa clears the rest of the board
for (;;) {
  s = await state();
  const i = s.states.findIndex((st) => st === 'down');
  if (i < 0) break;
  const j = s.cards.findIndex((id, k) => k !== i && id === s.cards[i] && s.states[k] === 'down');
  await flip(i); await flip(j); await settle();
}
await wait(2600);
await shot('07-result');
s = await state();
check(s.over && s.players[1].pairs === 11, 'all pairs found, Vanessa has 11');
const st = await page.evaluate(() => JSON.parse(localStorage.getItem('fp.stats')));
check(st.vanessa.wins === 1 && st.lucas.games === 1, 'win and games saved');
await press('Escape'); await wait(300);

// solo hard game, finished through the debug hook
await page.evaluate(() => { const d = window.JD.debug; d.settings.pairs = 18; d.startGame(['aimee']); });
await wait(1600); await shot('08-big');
s = await state();
check(s.cards.length === 36 && s.cards.includes('aimee'), '6 × 6 grid: 18 pairs make 36 cards, Aimee included');
check(new Set(s.cards).size === 18 && s.cards.every((id) => window_people.includes(id)), '18 different family members and friends, each exactly twice');
await page.evaluate(() => { const g = window.JD.debug.g; g.cards.forEach((c, i) => { if (i % 3 === 0) { c.state = 'up'; c.flip = 1; } }); });
await wait(300); await shot('08b-big-faces');

// how to play
await page.evaluate(() => window.JD.debug.go(window.JD.debug.screens.Title));
await page.evaluate(() => { window.JD.debug.screens.Title.sel = 6; });
await press('Enter'); await wait(300); await shot('09-help');
check((await state()).screen === 'Help', 'help opens');
await press('Enter'); await wait(200);

// family photos: unlock with the code, then the photos show on the cards
if (encFile) {
  serveEnc = true;
  await page.reload(); await wait(1500);
  check(await page.evaluate(() => window.JD.Photos.state) === 'locked', 'photos file found and locked');
  await page.evaluate(() => { window.JD.debug.screens.Title.sel = 5; });
  await press('Enter'); await wait(200);
  for (const ch of 'TESTTESTTESX') await page.evaluate((c) => window.JD.debug.screens.Unlock.press(c), ch);
  await page.evaluate(() => window.JD.debug.screens.Unlock.tryCode()); await wait(2500);
  check(await page.evaluate(() => window.JD.Photos.state) === 'locked', 'a wrong code is refused');
  await shot('10-code');
  await page.evaluate(() => { const u = window.JD.debug.screens.Unlock; u.code = ''; for (const c of 'TESTTESTTEST') u.press(c); return u.tryCode(); });
  await wait(2500);
  check(await page.evaluate(() => window.JD.Photos.state === 'on' && !!window.JD.Photos.imgs.lucas), 'the right code shows the photos');
  await page.reload(); await wait(2500);
  check(await page.evaluate(() => window.JD.Photos.state) === 'on', 'the TV remembers the photos after a restart');
  await page.evaluate(() => { const d = window.JD.debug; d.settings.pairs = 6; d.startGame(['lucas', 'aimee']); });
  await wait(500);
  await page.evaluate(() => { const g = window.JD.debug.g; g.cards.forEach((c) => { if (c.id === 'lucas' || c.id === 'londoncat' || c.id === 'aimee') { c.state = 'up'; c.flip = 1; } }); });
  await wait(300); await shot('11-photos-on');
}

// touch on a phone
const phone = await browser.newPage({ viewport: { width: 844, height: 390 }, deviceScaleFactor: 3, hasTouch: true, isMobile: true });
phone.on('pageerror', (e) => errors.push('phone pageerror: ' + e.message));
await phone.goto(url); await phone.waitForTimeout(1200);
await phone.evaluate(() => { const d = window.JD.debug; d.settings.pairs = 6; d.startGame(['lucas']); });
await phone.waitForTimeout(400);
const tapPos = await phone.evaluate(() => window.JD.debug.cardCss(0));
await phone.touchscreen.tap(tapPos.x, tapPos.y); await phone.waitForTimeout(400);
check(await phone.evaluate(() => window.JD.debug.g.cards[0].state === 'up'), 'tapping a card turns it over');
await phone.screenshot({ path: path.join(out, '12-phone.png') });

await browser.close();
server.close();
console.log(errors.length ? '\nERRORS:\n' + errors.join('\n') : '\nAll smoke checks passed.');
process.exit(errors.length ? 1 : 0);
