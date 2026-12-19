#!/usr/bin/env node
// Renders the game's songs (defined in web/js/audio.js) to web/music/<song>.ogg (Opus) and .m4a (AAC).
// The game plays these ready-made loops so the TV's audio thread only has to play one buffer.
// Run after changing the music:  node bangkok-kart/tools/render-music.cjs   (needs Playwright and ffmpeg)
const { chromium } = require('playwright');
const http = require('http'), fs = require('fs'), path = require('path'), { execFileSync } = require('child_process');
const WEB = path.join(__dirname, '..', 'web'), OUT = path.join(WEB, 'music'), SR = 48000;

const server = http.createServer((req, res) => {
  const f = path.join(WEB, decodeURIComponent(req.url.split('?')[0]));
  if (!f.startsWith(WEB) || !fs.existsSync(f) || fs.statSync(f).isDirectory()) { res.writeHead(404); return res.end(); }
  res.writeHead(200, { 'Content-Type': f.endsWith('.js') ? 'text/javascript' : 'text/html' }); fs.createReadStream(f).pipe(res);
});

function wav(file, chans) {
  const n = chans[0].length, b = Buffer.alloc(44 + n * 4);
  b.write('RIFF', 0); b.writeUInt32LE(36 + n * 4, 4); b.write('WAVEfmt ', 8); b.writeUInt32LE(16, 16); b.writeUInt16LE(1, 20); b.writeUInt16LE(2, 22);
  b.writeUInt32LE(SR, 24); b.writeUInt32LE(SR * 4, 28); b.writeUInt16LE(4, 32); b.writeUInt16LE(16, 34); b.write('data', 36); b.writeUInt32LE(n * 4, 40);
  for (let i = 0; i < n; i++) for (let c = 0; c < 2; c++) b.writeInt16LE(Math.max(-32768, Math.min(32767, Math.round(chans[c][i] * 32767))), 44 + i * 4 + c * 2);
  fs.writeFileSync(file, b);
}

(async () => {
  await new Promise((r) => server.listen(0, r));
  const port = server.address().port;
  const browser = await chromium.launch();
  const page = await browser.newPage();
  await page.goto(`http://127.0.0.1:${port}/index.html`.replace('index.html', 'js/audio.js'));
  fs.mkdirSync(OUT, { recursive: true });
  const names = await page.evaluate(async () => (await import('/js/audio.js')).SONG_NAMES);
  const levels = {};
  for (const name of names) {
    const t0 = Date.now();
    const r = await page.evaluate(async ({ name, sr }) => {
      const a = await import('/js/audio.js');
      const buf = await a.renderLoop(name, sr), pad = Math.round(a.MUSIC_PAD * sr), n = buf.length;
      let peak = 0; const chans = [];
      for (let c = 0; c < 2; c++) {
        const d = buf.getChannelData(c), o = new Float32Array(n + 2 * pad);
        o.set(d.subarray(n - pad), 0); o.set(d, pad); o.set(d.subarray(0, pad), pad + n); // end | loop | start
        for (const v of o) peak = Math.max(peak, Math.abs(v));
        chans.push(o);
      }
      const b64 = (f) => { const u = new Uint8Array(f.buffer); let s = ''; for (let i = 0; i < u.length; i += 0x8000) s += String.fromCharCode.apply(null, u.subarray(i, i + 0x8000)); return btoa(s); };
      return { peak, chans: chans.map(b64) };
    }, { name, sr: SR });
    const scale = 0.89 / Math.max(r.peak, 1e-6); // leave headroom for the codecs
    const chans = r.chans.map((s) => { const f = new Float32Array(new Uint8Array(Buffer.from(s, 'base64')).buffer); for (let i = 0; i < f.length; i++) f[i] *= scale; return f; });
    const tmp = path.join(OUT, `.${name}.wav`); wav(tmp, chans);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-c:a', 'libopus', '-b:a', '160k', '-vbr', 'on', path.join(OUT, `${name}.ogg`)]);
    execFileSync('ffmpeg', ['-y', '-loglevel', 'error', '-i', tmp, '-c:a', 'aac', '-b:a', '192k', path.join(OUT, `${name}.m4a`)]);
    fs.unlinkSync(tmp);
    levels[name] = { gain: +(1 / scale).toFixed(4) };
    console.log(`${name}: ${((chans[0].length) / SR).toFixed(1)} s, peak ${r.peak.toFixed(2)}, rendered in ${((Date.now() - t0) / 1000).toFixed(0)} s`);
  }
  fs.writeFileSync(path.join(OUT, 'music.json'), JSON.stringify(levels, null, 1) + '\n');
  await browser.close(); server.close();
})();
