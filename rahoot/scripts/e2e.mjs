// End-to-end check in a real browser: the host makes a quiz, hosts it, two phones join and play to the podium.
// Needs Playwright with Chromium. Screenshots go to RAHOOT_E2E_OUT (default: test-results/e2e).
import { createRequire } from 'node:module';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);
const { chromium, devices } = require('playwright');
const { startServer } = require('../server/index.js');

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.resolve(process.env.RAHOOT_E2E_OUT || path.join(root, 'test-results/e2e'));
fs.mkdirSync(out, { recursive: true });
const dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rahoot-e2e-'));
const KEY = 'e2e-key';
const srv = await startServer({ port: 0, host: '127.0.0.1', dataDir, hostKey: KEY, quiet: true, timing: { introMs: 1500 } });

const problems = [];
const watch = (page, who) => {
  page.on('console', (m) => {
    if (m.type() === 'error') problems.push(`${who} console: ${m.text()}`);
  });
  page.on('pageerror', (e) => problems.push(`${who} page error: ${e.message}`));
};
const shot = (page, name) => page.screenshot({ path: path.join(out, `${name}.png`) });
const step = (msg) => console.log(`- ${msg}`);

const browser = await chromium.launch();
try {
  const hostCtx = await browser.newContext({ viewport: { width: 1366, height: 820 }, acceptDownloads: true });
  const host = await hostCtx.newPage();
  watch(host, 'host');

  step('host signs in with a wrong password, then the right one');
  await host.goto(`${srv.localUrl}/host`);
  await host.fill('input[type=password]', 'wrong');
  await host.click('text=Sign in');
  await host.waitForSelector('text=That password is not right.');
  await host.fill('input[type=password]', KEY);
  await host.click('text=Sign in');
  await host.waitForSelector('text=Your quizzes');
  await host.waitForSelector('text=Moon Rabbit Trivia');
  await shot(host, '01-library');

  step('host makes a new two-question quiz in the editor');
  await host.click('text=+ New quiz');
  await host.fill('input[aria-label="Quiz title"]', 'E2E Bunny Quiz');
  await host.fill('textarea[aria-label="Question text"]', 'Which animal lives in the Moon?');
  await host.fill('input[aria-label="Carrot answer"]', 'Rabbit');
  await host.fill('input[aria-label="Moon answer"]', 'Cat');
  await host.fill('input[aria-label="Clover answer"]', 'Frog');
  // Save without a correct answer: the editor should refuse and explain.
  await host.click('header >> text="Save"');
  await host.waitForSelector('text=Mark at least one correct answer in question 1.');
  await host.locator('.edit-answer.c0 label.correct').click();
  await host.click('text=+ True/false');
  await host.fill('textarea[aria-label="Question text"]', 'Rabbits can see behind themselves without turning their heads.');
  await host.selectOption('select[aria-label="Points"]', 'double');
  await shot(host, '02-editor');
  await host.click('header >> text="Save"');
  await host.waitForSelector('text=Quiz saved.');

  step('host opens the lobby');
  await host.click('button:has-text("Save and host")');
  await host.waitForSelector('dialog >> text=Open the lobby');
  await host.click('dialog >> text=Open the lobby');
  await host.waitForSelector('.join-panel .pin');
  const pin = (await host.textContent('.join-panel .pin')).replace(/\D/g, '');
  if (!/^\d{6}$/.test(pin)) throw new Error(`bad PIN on screen: ${pin}`);

  step('two phones join, one through the QR-code link');
  const phones = [];
  for (const [i, name] of ['Nok', 'บอส'].entries()) {
    const c = await browser.newContext({ ...devices['iPhone 13'] });
    const p = await c.newPage();
    watch(p, name);
    await p.goto(i === 0 ? `${srv.localUrl}/` : `${srv.localUrl}/?pin=${pin}`);
    if (i === 0) {
      await p.fill('input[aria-label="Game PIN"]', '123456');
      await p.click('text=Enter');
      await p.waitForSelector('text=We could not find a game with that PIN.');
      await p.fill('input[aria-label="Game PIN"]', pin);
    }
    await p.click('text=Enter');
    await p.fill('input[aria-label="Nickname"]', name);
    await p.click('text=OK, go!');
    await p.waitForSelector("text=You're in!");
    phones.push(p);
  }
  await phones[1].click('.avatar-picker button[aria-label="Midnight"]');
  await host.waitForSelector('.chip >> text=บอส');
  await host.waitForSelector('.chip >> text=Nok');
  await host.waitForTimeout(400);
  await shot(host, '03-lobby');
  await shot(phones[1], '04-phone-lobby');

  step('a phone reloads in the lobby and keeps its seat');
  await phones[0].reload();
  await phones[0].waitForSelector("text=You're in!");

  step('question 1: Nok answers right, บอส answers wrong');
  await host.click('#next-btn');
  await host.waitForSelector('.intro');
  await shot(host, '05-intro');
  await host.waitForSelector('.timer');
  await phones[0].waitForSelector('.answer.c0');
  await shot(phones[0], '06-phone-question');
  await host.waitForTimeout(300);
  await shot(host, '07-question');
  await phones[0].click('.answer.c0');
  await phones[0].waitForSelector('text=Answer locked in!');
  await phones[1].click('.answer.c1');
  await host.waitForSelector('.bars');
  await phones[0].waitForSelector('text=Correct!');
  await phones[1].waitForSelector('text=Not this time');
  await host.waitForTimeout(900);
  await shot(host, '08-reveal');
  await shot(phones[0], '09-phone-correct');
  await shot(phones[1], '10-phone-wrong');

  step('leaderboard');
  await host.click('#next-btn');
  await host.waitForSelector('.lb-row');
  await host.waitForTimeout(1400);
  await shot(host, '11-leaderboard');
  const firstRow = await host.textContent('.lb-row:first-child .nm');
  if (!firstRow.includes('Nok')) throw new Error(`Nok should lead, got ${firstRow}`);

  step('question 2 (true/false, double points): both answer True');
  await host.click('#next-btn');
  await phones[0].waitForSelector('.answer.c0');
  await phones[1].waitForSelector('.answer.c0');
  await phones[0].click('.answer.c0');
  await phones[1].click('.answer.c0');
  await host.waitForSelector('.bars');
  await phones[0].waitForSelector('text=Answer streak 2');

  step('podium and results download');
  await host.click('#next-btn');
  await host.waitForSelector('.podium');
  await host.waitForTimeout(5200);
  await shot(host, '12-podium');
  await phones[1].waitForSelector('text=2nd place');
  await shot(phones[1], '13-phone-podium');
  const [dl] = await Promise.all([host.waitForEvent('download'), host.click('text=Download results (CSV)')]);
  const csv = fs.readFileSync(await dl.path(), 'utf8');
  if (!csv.includes('Nok') || !csv.includes('บอส')) throw new Error('CSV is missing players');
  fs.writeFileSync(path.join(out, 'results.csv'), csv);

  step('back to the library');
  await host.click('text=Back to my quizzes');
  await host.waitForSelector('text=E2E Bunny Quiz');
} catch (err) {
  for (const [i, pg] of browser.contexts().flatMap((c) => c.pages()).entries()) await pg.screenshot({ path: path.join(out, `failure-${i}.png`) }).catch(() => {});
  throw err;
} finally {
  await browser.close();
  await srv.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
}

// 401 and 422 come from the deliberate wrong password and the deliberately invalid save above.
const real = problems.filter((p) => !/favicon|status of (401|422)/.test(p));
if (real.length) {
  console.error('Browser problems:\n' + real.join('\n'));
  process.exit(1);
}
console.log(`End-to-end test passed. Screenshots in ${out}`);
