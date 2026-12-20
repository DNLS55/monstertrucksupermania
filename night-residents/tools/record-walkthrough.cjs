// Records a real-time walkthrough of Night Residents on a computer with a GPU (used on a Mac for the YouTube video).
// A virtual DualSense plays (so the prompts show PlayStation buttons); the page records its own tab plus the game's
// audio and writes the chunks to disk as they arrive. Every stage checks where it is and falls back to a direct room
// change if a door is missed, and the hero is never killed (damage stops at 40 % health).
//
//   cd night-residents/tools && npm i playwright && npx playwright install chromium
//   cd night-residents/tools && node record-walkthrough.cjs          (about 5 minutes: do not touch the computer)
//   cd night-residents/tools && node record-walkthrough.cjs trial    (12 seconds, to check picture and sound)
// Then, for YouTube (1080p60 MP4, normalised loudness):
//   ffmpeg -i walkthrough.webm -vf "fps=60,scale=1920:1050,pad=1920:1080:0:15:black,format=yuv420p" -c:v libx264 -crf 18 \
//     -af "loudnorm=I=-15:TP=-1.5:LRA=11" -c:a aac -b:a 192k -movflags +faststart walkthrough.mp4
// Needs Node 18+ (Playwright's Chromium must support the OS; older Playwright builds crash on new macOS).
const { chromium } = require('playwright');
const http = require('http');
const fs = require('fs');
const path = require('path');

const WEB = path.join(__dirname, '../web');
const OUT = path.join(__dirname, process.argv[2] === 'trial' ? 'trial.webm' : 'walkthrough.webm');
const TYPES = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.jpg': 'image/jpeg', '.png': 'image/png', '.json': 'application/json', '.txt': 'text/plain' };
const server = http.createServer((req, res) => {
  const p = path.join(WEB, decodeURIComponent(req.url.split('?')[0]).replace(/\.\.+/g, ''));
  fs.readFile(p.endsWith('/') ? p + 'index.html' : p, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'Content-Type': TYPES[path.extname(p)] || 'application/octet-stream' }); res.end(data);
  });
}).listen(8741);

const INIT = () => {
  // a virtual DualSense
  const btn = () => ({ pressed: false, touched: false, value: 0 });
  window.__pad = { id: 'DualSense Wireless Controller (STANDARD GAMEPAD Vendor: 054c Product: 0ce6)', index: 0, connected: true, mapping: 'standard', timestamp: 0, axes: [0, 0, 0, 0], buttons: Array.from({ length: 17 }, btn) };
  navigator.getGamepads = () => [window.__pad, null, null, null];
  // copy everything sent to the speakers into a stream we can record
  const orig = AudioNode.prototype.connect;
  AudioNode.prototype.connect = function (dest, ...rest) {
    const r = orig.call(this, dest, ...rest);
    try { if (dest && dest === this.context.destination) { const c = this.context; if (!c.__msd) c.__msd = c.createMediaStreamDestination(); orig.call(this, c.__msd); window.__actx = c; } } catch (e) {}
    return r;
  };
  window.__rec = {
    async start() {
      const vs = await navigator.mediaDevices.getDisplayMedia({ video: { frameRate: 60, width: 1920, height: 1080 }, audio: false, preferCurrentTab: true, selfBrowserSurface: 'include' });
      const tracks = [...vs.getVideoTracks()];
      if (window.__actx && window.__actx.__msd) tracks.push(...window.__actx.__msd.stream.getAudioTracks());
      const mime = ['video/webm;codecs=vp9,opus', 'video/webm;codecs=vp8,opus', 'video/webm'].find((m) => MediaRecorder.isTypeSupported(m));
      const r = new MediaRecorder(new MediaStream(tracks), { mimeType: mime, videoBitsPerSecond: 18e6, audioBitsPerSecond: 192000 });
      let chain = Promise.resolve();
      r.ondataavailable = (e) => {
        if (!e.data.size) return;
        chain = chain.then(async () => {
          const b = new Uint8Array(await e.data.arrayBuffer()); let s = '';
          for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode.apply(null, b.subarray(i, i + 0x8000));
          await window.__saveChunk(btoa(s));
        });
      };
      r.start(1000); window.__recorder = r; window.__recChain = () => chain;
      return { mime, video: tracks.filter((t) => t.kind === 'video').map((t) => JSON.stringify(t.getSettings())), audio: tracks.filter((t) => t.kind === 'audio').length };
    },
    stop() { return new Promise((res) => { window.__recorder.onstop = () => setTimeout(() => window.__recChain().then(res), 500); window.__recorder.stop(); }); },
  };
};

(async () => {
  fs.writeFileSync(OUT, Buffer.alloc(0));
  const browser = await chromium.launch({ headless: false, args: ['--auto-accept-this-tab-capture', '--autoplay-policy=no-user-gesture-required', '--hide-scrollbars', '--disable-features=Translate'] });
  // a small window at 2× density: it fits on any screen and still records at 1920 pixels wide
  const ctx = await browser.newContext({ viewport: { width: 960, height: 540 }, deviceScaleFactor: 2 });
  const page = await ctx.newPage();
  await page.exposeFunction('__saveChunk', (b64) => { fs.appendFileSync(OUT, Buffer.from(b64, 'base64')); });
  await page.addInitScript(INIT);
  const errs = [];
  page.on('pageerror', (e) => errs.push('PAGEERROR ' + e.message));
  page.on('console', (m) => { if (m.type() === 'error') errs.push('console: ' + m.text()); });
  await page.goto('http://localhost:8741/index.html');
  await page.waitForTimeout(3500);

  const W = (ms) => page.waitForTimeout(ms);
  const ev = (fn, arg) => page.evaluate(fn, arg);
  const B = { cross: 0, circle: 1, square: 2, triangle: 3, l1: 4, r1: 5, l2: 6, r2: 7, create: 8, options: 9, up: 12, down: 13, left: 14, right: 15 };
  const set = (i, v) => ev(([i, v]) => { const b = window.__pad.buttons[i]; b.pressed = v > 0.5; b.value = v; window.__pad.timestamp = performance.now(); }, [i, v]);
  const press = async (name, after = 450) => { await set(B[name], 1); await W(130); await set(B[name], 0); await W(after); };
  const holdBtn = (name, v = 1) => set(B[name], v);
  const stick = (x, y) => ev(([x, y]) => { window.__pad.axes[0] = x; window.__pad.axes[1] = y; }, [x, y]);
  const walk = async (x, y, ms) => { await stick(x, y); await W(ms); await stick(0, 0); };
  const st = () => ev(() => { const g = window.__game; return { mode: g.mode, room: g.roomId, cut: !!g.cutscene, tut: !!g.tutorial }; });
  const until = async (fn, ms = 30000) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await ev(fn)) return true; await W(250); } return false; };
  const heal = () => ev(() => { const g = window.__game; if (g.player) g.player.hp = g.player.maxHp; });

  // user activation for the capture, then the first press: the opening starts and audio comes alive
  await page.mouse.click(480, 270);
  await press('cross', 600);
  const info = await ev(() => window.__rec.start());
  console.log('recording', JSON.stringify(info));

  if (process.argv[2] === 'trial') { await W(12000); }
  else {
    // the opening, in full
    await until(() => window.__game.mode === 'title', 60000);
    await W(3500);
    // title: How to play, then a new game as Raf on Standard
    await press('down', 700); await press('cross', 6500); await press('down', 600); await press('down', 1800); await press('circle', 1500);
    await press('cross', 2200);
    await press('right', 1800); await press('left', 1400); await press('cross', 2200);
    await press('cross', 500);
    // the arrival cutscene and the tutorial
    await until(() => window.__game.mode === 'play' && !window.__game.cutscene, 60000);
    await W(1500);
    // the hero is never killed during the recording: damage still shows, but stops at 40 % health
    await ev(() => { const P = Object.getPrototypeOf(window.__game.player); if (!P.__safe) { const d = P.damage; P.damage = function (n, from, kind) { n = Math.min(n, Math.max(0, this.hp - this.maxHp * 0.4)); return d.call(this, n, from, kind); }; P.__safe = true; } });
    await walk(0, -1, 3200); await W(1600);
    await holdBtn('circle'); await walk(0.3, -1, 2200); await holdBtn('circle', 0); await W(1500);
    await holdBtn('l2'); await W(1600);
    await press('r2', 700); await press('r2', 1400); await holdBtn('l2', 0); await W(600);
    await press('square', 2600);
    await press('r1', 2200);
    await press('triangle', 2600); await press('r1', 1500); await press('r1', 1500); await press('circle', 1600);
    await walk(-0.6, 0.5, 2500); await W(4500);
    await press('options', 3000); await press('cross', 1200);
    await W(6500);
    if (!(await until(() => !window.__game.tutorial, 25000))) await ev(() => window.__game.endTutorial(true));
    await W(1500);
    console.log('after tutorial', JSON.stringify(await st()));
    // every stage checks where it is, and a missed door falls back to a direct room change
    const stage = async (name, fn) => { try { await fn(); console.log('ok', name, JSON.stringify(await st())); } catch (e) { console.log('STAGE FAIL', name, e.message.split('\n')[0]); } };
    const inRoom = (room) => ev((room) => window.__game.roomId === room, room);
    const waitRoom = async (room, ms) => { const t0 = Date.now(); while (Date.now() - t0 < ms) { if (await inRoom(room)) return true; await W(250); } return false; };
    const door = async (doorId, room, entry) => {
      await ev(([doorId]) => { const g = window.__game, d = g.room.doors.find((d) => d.id === doorId); if (!d) return; for (const e of g.enemies) if (e.state !== 'dead') e.state = 'idle'; g.player.place(d.x, d.z, (d.ry || 0) + Math.PI); }, [doorId]);
      await W(400); await press('cross', 300);
      if (!(await waitRoom(room, 7000))) { console.log('door fallback', doorId); await ev(([room, entry]) => window.__game.enterRoom(room, entry), [room, entry]); }
      await until(() => !window.__game.cutscene && window.__game.mode === 'play', 20000); await W(1200);
    };
    const near = (use, dx, dz, ry) => ev(([use, dx, dz, ry]) => { const g = window.__game, i = g.room.interacts.find((i) => i.use === use); if (!i) return false; const p = g.player; p.pos.x = i.x + dx; p.pos.z = i.z + dz; p.ry = ry; return true; }, [use, dx, dz, ry]);
    const enemiesCalm = () => ev(() => { for (const e of window.__game.enemies) if (e.state !== 'dead') e.state = 'idle'; });

    await stage('driveway fight', async () => {
      await heal();
      await ev(() => { const g = window.__game, e = g.enemies.find((e) => e.hp > 0); if (e) { const p = g.player; e.pos.set(p.pos.x + Math.sin(p.ry) * 6, 0, p.pos.z + Math.cos(p.ry) * 6); e.state = 'chase'; e.hp = Math.min(e.hp, 40); } });
      await W(1200);
      await holdBtn('l2'); await W(700);
      for (let i = 0; i < 5; i++) { await press('r2', 650); await heal(); }
      await holdBtn('l2', 0); await W(1500); await heal();
    });
    await stage('lobby', async () => { await door('lobby', 'lobby', 'door:drive'); await enemiesCalm(); await walk(0.3, -1, 2200); await W(800); });
    await stage('desk', async () => { if (await near('desk', 0, 0.8, Math.PI)) { await W(500); await press('cross', 4500); await press('circle', 1000); } });
    await stage('plaque', async () => {
      await ev(() => window.__game.give('sun'));
      if (await near('plaque', 0, 0.8, Math.PI)) { await W(500); await press('cross', 1200); await press('cross', 500); }
      await until(() => !window.__game.cutscene, 30000); await W(2500); await heal();
    });
    await stage('tap room', async () => { await door('tap', 'taproom', 'door:lobby'); await ev(() => { const g = window.__game; if (g.state.nm) g.state.nm.active = false; }); });
    await stage('save', async () => { if (await near('save', -Math.sin(0.4) * 0.6, -Math.cos(0.4) * 0.6, 0.4)) { await W(500); await press('cross', 900); await press('cross', 2500); await press('circle', 600); } });
    await stage('item box', async () => { if (await near('box', 0, -0.6, 0)) { await W(500); await press('cross', 2500); await press('circle', 600); await press('circle', 1500); } });
    await stage('mezzanine keypad', async () => {
      await ev(async () => { const g = window.__game; if (g.state.nm) g.state.nm.active = false; await g.enterRoom('mezz', 'door:lobby'); });
      await until(() => !window.__game.cutscene, 15000); await W(1500); await enemiesCalm(); await walk(0.5, -0.8, 2000);
      if (await near('case', 0, 0.6, Math.PI)) {
        await W(500); await press('cross', 1200);
        for (const n of [1, 9, 1, 2]) { for (let i = 0; i < n; i++) await press('up', 220); await W(250); await press('right', 400); }
        await W(800); await press('cross', 3500); await press('circle', 800); await press('circle', 1200);
      }
    });
    await stage('pavilion boss', async () => {
      await ev(async () => { const g = window.__game; g.give('shotgun', 1, { loaded: 4 }); g.give('shells', 20); await g.enterRoom('pavilion', 'door:gallery'); });
      await until(() => !window.__game.cutscene, 30000); await W(2500); await heal();
      await holdBtn('l1'); await W(150); await holdBtn('l1', 0); await W(600);
      await holdBtn('l2'); await W(800);
      for (let i = 0; i < 4; i++) { await press('r2', 1300); await heal(); }
      await holdBtn('l2', 0);
      await ev(() => { const g = window.__game; const c = g.room.chandeliers[1]; g.boss.pos.set(c.x, 0, c.z); g.boss.state = 'walk'; g.dropChandelier(c); });
      await W(3500); await heal();
      await holdBtn('l2'); await W(600); await press('r2', 900);
      await ev(() => { const g = window.__game; g.boss.hp = 1; g.boss.hit(50, g.player.pos, {}); });
      await holdBtn('l2', 0); await W(7000); await heal();
    });
    await stage('pool finale', async () => {
      await ev(async () => { const g = window.__game; await g.enterRoom('pool', 'door:cafe'); });
      await until(() => !window.__game.cutscene, 30000); await W(3000); await heal();
      await holdBtn('l2'); await W(800);
      for (let i = 0; i < 3; i++) { await press('r2', 1100); await heal(); }
      await holdBtn('l2', 0);
      await ev(() => { const g = window.__game; const m = g.manager; for (let i = 0; i < 3; i++) { if (m) m.hit(999, g.player.pos, {}); } });
      await W(5000);
      await ev(() => { const g = window.__game; g.onManagerDefeated(); });
      await W(4000);
    });
    await stage('ending', async () => { await ev(() => { window.__game.ending(); }); await W(26000); });
    console.log('end', JSON.stringify(await st()));
  }
  await ev(() => window.__rec.stop());
  console.log('saved', OUT, fs.statSync(OUT).size);
  console.log(errs.slice(0, 30).join('\n'));
  await browser.close(); server.close();
})().catch((e) => { console.error('FAILED', e); process.exit(1); });
