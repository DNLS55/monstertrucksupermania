'use strict';

// The Rahoot server: serves the host and player pages, the quiz library API and the live game (Socket.IO).
// The Mac app runs it inside Electron; `node server/cli.js` runs the same server for the web.

const http = require('node:http');
const fs = require('node:fs');
const path = require('node:path');
const os = require('node:os');
const crypto = require('node:crypto');
const { Server } = require('socket.io');
const QRCode = require('qrcode');
const { QuizStore } = require('./quiz-store');
const { Game, PHASE } = require('./game');
const { LIMITS, TIME_CHOICES } = require('./quiz-schema');
const pkg = require('../package.json');

const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const SAMPLES_DIR = path.join(__dirname, '..', 'samples');
const MAX_BODY = 40 * 1024 * 1024;

const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.ico': 'image/x-icon',
  '.json': 'application/json; charset=utf-8',
  '.webmanifest': 'application/manifest+json'
};

const SECURITY_HEADERS = {
  'Content-Security-Policy':
    "default-src 'self'; img-src 'self' data: blob: https: http:; style-src 'self'; script-src 'self'; " +
    "connect-src 'self' ws: wss:; media-src 'self' blob:; object-src 'none'; base-uri 'none'; frame-ancestors 'none'; form-action 'self'",
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer',
  'Cross-Origin-Opener-Policy': 'same-origin'
};

function lanAddresses() {
  const out = [];
  for (const [name, list] of Object.entries(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family !== 'IPv4' || a.internal || a.address.startsWith('169.254.')) continue;
      let score = 0;
      if (/^(en|eth|wl|wlan|wi-?fi|ethernet)/i.test(name)) score += 10;
      if (/^(utun|bridge|docker|veth|vbox|vmnet|awdl|llw|tun|tap|zt)/i.test(name)) score -= 20;
      if (/^(192\.168\.|10\.)/.test(a.address)) score += 5;
      if (/^172\.(1[6-9]|2\d|3[01])\./.test(a.address)) score += 2;
      out.push({ name, address: a.address, score });
    }
  }
  return out.sort((a, b) => b.score - a.score).map((a) => a.address);
}

function hashKey(k) {
  return crypto.createHash('sha256').update(String(k)).digest();
}

/**
 * @param {object} opts
 * @param {number} [opts.port=3456]
 * @param {string} [opts.host='0.0.0.0']
 * @param {boolean} [opts.portFallback=false] try the next ports when the port is busy
 * @param {string} opts.dataDir where quizzes and reports are kept
 * @param {string|null} opts.hostKey password for the host pages; null leaves hosting open to anyone
 * @param {string} [opts.publicUrl] the address players should use, when it differs from what the server can see
 * @param {object} [opts.timing] game timing overrides (tests)
 * @param {boolean} [opts.quiet]
 */
async function startServer(opts = {}) {
  const dataDir = opts.dataDir || path.join(process.cwd(), 'rahoot-data');
  const store = new QuizStore(path.join(dataDir, 'quizzes'));
  store.seed(SAMPLES_DIR);
  const reportsDir = path.join(dataDir, 'reports');
  const hostKeyHash = opts.hostKey ? hashKey(opts.hostKey) : null;
  const games = new Map();
  const log = opts.quiet ? () => {} : (...a) => console.log('[rahoot]', ...a);

  const keyOk = (k) => !hostKeyHash || (typeof k === 'string' && crypto.timingSafeEqual(hashKey(k), hostKeyHash));

  // ---------- HTTP ----------

  function send(res, status, body, type = 'application/json; charset=utf-8', extra = {}) {
    const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
    res.writeHead(status, { 'Content-Type': type, 'Cache-Control': 'no-store', ...SECURITY_HEADERS, ...extra });
    res.end(data);
  }

  function readJson(req) {
    return new Promise((resolve, reject) => {
      let size = 0;
      const chunks = [];
      req.on('data', (c) => {
        size += c.length;
        if (size > MAX_BODY) {
          reject(Object.assign(new Error('The quiz is too large (pictures are limited to 3 MB each).'), { status: 413 }));
          req.destroy();
        } else chunks.push(c);
      });
      req.on('end', () => {
        try {
          resolve(JSON.parse(Buffer.concat(chunks).toString('utf8') || '{}'));
        } catch {
          reject(Object.assign(new Error('That is not valid JSON.'), { status: 400 }));
        }
      });
      req.on('error', reject);
    });
  }

  function serveStatic(req, res, pathname) {
    let rel = pathname === '/' ? '/index.html' : pathname === '/host' || pathname === '/host/' ? '/host.html' : pathname;
    try {
      rel = decodeURIComponent(rel);
    } catch {
      return send(res, 400, { error: 'Bad path' });
    }
    const file = path.normalize(path.join(PUBLIC_DIR, rel));
    if (!file.startsWith(PUBLIC_DIR + path.sep)) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
    fs.readFile(file, (err, data) => {
      if (err) return send(res, 404, 'Not found', 'text/plain; charset=utf-8');
      res.writeHead(200, {
        'Content-Type': TYPES[path.extname(file).toLowerCase()] || 'application/octet-stream',
        'Cache-Control': 'no-cache',
        ...SECURITY_HEADERS
      });
      res.end(req.method === 'HEAD' ? undefined : data);
    });
  }

  async function handleApi(req, res, url) {
    const parts = url.pathname.split('/').filter(Boolean); // ['api', ...]
    if (parts[1] === 'health') return send(res, 200, { ok: true });
    if (!keyOk(req.headers['x-rahoot-key'])) return send(res, 401, { error: 'Host password needed.' });

    if (parts[1] === 'info' && req.method === 'GET') {
      return send(res, 200, {
        version: pkg.version,
        port: server.address().port,
        publicUrl: opts.publicUrl || null,
        lanUrls: lanAddresses().map((a) => `http://${a}:${server.address().port}`),
        limits: LIMITS,
        timeChoices: TIME_CHOICES,
        passwordProtected: Boolean(hostKeyHash)
      });
    }

    if (parts[1] === 'qr' && req.method === 'GET') {
      const text = String(url.searchParams.get('text') || '').slice(0, 500);
      if (!text) return send(res, 400, { error: 'Nothing to encode.' });
      const svg = await QRCode.toString(text, { type: 'svg', margin: 1, errorCorrectionLevel: 'M', color: { dark: '#14123a', light: '#ffffff' } });
      return send(res, 200, svg, 'image/svg+xml');
    }

    if (parts[1] === 'quizzes') {
      const id = parts[2];
      if (!id && req.method === 'GET') return send(res, 200, store.list());
      if (!id && req.method === 'POST') {
        const { quiz, errors } = store.save(await readJson(req));
        return quiz ? send(res, 201, quiz) : send(res, 422, { error: errors[0], errors });
      }
      if (id && req.method === 'GET') {
        const quiz = store.get(id);
        return quiz ? send(res, 200, quiz) : send(res, 404, { error: 'Quiz not found.' });
      }
      if (id && req.method === 'PUT') {
        if (!store.get(id)) return send(res, 404, { error: 'Quiz not found.' });
        const { quiz, errors } = store.save(await readJson(req), id);
        return quiz ? send(res, 200, quiz) : send(res, 422, { error: errors[0], errors });
      }
      if (id && req.method === 'DELETE') {
        return store.remove(id) ? send(res, 200, { ok: true }) : send(res, 404, { error: 'Quiz not found.' });
      }
    }
    return send(res, 404, { error: 'Not found.' });
  }

  const server = http.createServer(async (req, res) => {
    let url;
    try {
      url = new URL(req.url, 'http://localhost');
    } catch {
      return send(res, 400, { error: 'Bad request' });
    }
    try {
      if (url.pathname.startsWith('/api/')) return await handleApi(req, res, url);
      if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, { error: 'Method not allowed' });
      return serveStatic(req, res, url.pathname);
    } catch (err) {
      if (!res.headersSent) send(res, err.status || 500, { error: err.status ? err.message : 'Something went wrong on the server.' });
      if (!err.status) log('error', err);
    }
  });

  // ---------- live games ----------

  const io = new Server(server, { maxHttpBufferSize: 64 * 1024, pingInterval: 10000, pingTimeout: 8000 });

  function newPin() {
    for (let i = 0; i < 1000; i++) {
      const pin = String(crypto.randomInt(100000, 1000000));
      if (!games.has(pin)) return pin;
    }
    throw new Error('No free game PIN');
  }

  function saveReport(game) {
    fs.mkdirSync(reportsDir, { recursive: true });
    fs.writeFileSync(path.join(reportsDir, game.report.fileName), game.report.csv);
  }

  // Tidy up games nobody is running any more.
  const sweeper = setInterval(() => {
    const now = Date.now();
    for (const [pin, g] of games) {
      const hostGone = g.hostLeftAt && now - g.hostLeftAt > 20 * 60 * 1000;
      const finishedLongAgo = g.finishedAt && now - g.finishedAt > 60 * 60 * 1000;
      const tooOld = now - g.createdAt > 12 * 60 * 60 * 1000;
      if (g.ended || hostGone || finishedLongAgo || tooOld) {
        g.destroy();
        games.delete(pin);
      }
    }
  }, 60 * 1000);
  sweeper.unref();

  io.on('connection', (socket) => {
    const isHost = keyOk(socket.handshake.auth && socket.handshake.auth.key);
    const ip = socket.handshake.address;
    let events = 0;
    let failedPins = 0;
    const budget = setInterval(() => {
      events = 0;
    }, 10000);
    budget.unref();

    const on = (event, handler) =>
      socket.on(event, (payload, ack) => {
        if (++events > 300) return socket.disconnect(true);
        const reply = typeof ack === 'function' ? ack : () => {};
        try {
          const result = handler(payload && typeof payload === 'object' ? payload : {});
          reply(result && result.error ? result : { ok: true, ...(result || {}) });
        } catch (err) {
          log('socket error', event, err);
          reply({ error: 'Something went wrong on the server.' });
        }
      });

    const playerGame = () => games.get(socket.data.playerPin);
    const currentPlayer = () => {
      const g = playerGame();
      return g ? g.players.get(socket.data.playerId) : null;
    };
    const hostGame = () => (isHost ? games.get(socket.data.hostPin) : null);

    // ----- players -----

    on('player:check', ({ pin }) => {
      if (failedPins >= 15) return { error: 'Too many tries. Wait a minute and try again.' };
      const g = games.get(String(pin || '').replace(/\D/g, ''));
      if (!g || g.ended || g.phase === PHASE.PODIUM) {
        failedPins++;
        setTimeout(() => failedPins--, 60000).unref();
        return { error: 'We could not find a game with that PIN.' };
      }
      if (g.locked) return { error: 'The host has locked this game.' };
      return { ok: true, quizTitle: g.quizTitle };
    });

    on('player:join', ({ pin, name, avatar }) => {
      const g = games.get(String(pin || '').replace(/\D/g, ''));
      if (!g || g.ended) return { error: 'We could not find a game with that PIN.' };
      if (socket.data.playerId) {
        const prev = playerGame();
        if (prev && prev.pin === g.pin) return { error: 'You have already joined this game.' };
      }
      const { player, error } = g.addPlayer(socket, name, avatar);
      if (error) return { error };
      log(`game ${g.pin}: ${player.name} joined from ${ip}`);
      return { ok: true, token: player.token, pin: g.pin };
    });

    on('player:rejoin', ({ pin, token }) => {
      const g = games.get(String(pin || ''));
      if (!g || g.ended || typeof token !== 'string') return { error: 'That game has ended.' };
      const { player, error } = g.rejoinPlayer(socket, token);
      return error ? { error } : { ok: true, pin: g.pin, name: player.name };
    });

    on('player:answer', ({ choice }) => {
      const g = playerGame();
      const p = currentPlayer();
      if (!g || !p) return { error: 'You are not in a game.' };
      return g.submitAnswer(p, choice);
    });

    on('player:avatar', ({ avatar }) => {
      const g = playerGame();
      const p = currentPlayer();
      if (g && p && g.phase === PHASE.LOBBY) g.setAvatar(p, avatar);
    });

    on('player:leave', () => {
      const g = playerGame();
      if (g && socket.data.playerId) g.removePlayer(socket.data.playerId);
    });

    // ----- host -----

    const hostOnly = (event, handler) =>
      on(event, (payload) => (isHost ? handler(payload) : { error: 'Host password needed.' }));

    hostOnly('host:create', ({ quizId, options }) => {
      const quiz = store.get(quizId);
      if (!quiz) return { error: 'Quiz not found.' };
      if (!quiz.questions.length) return { error: 'This quiz has no questions.' };
      const prev = hostGame();
      if (prev && prev.phase !== PHASE.PODIUM) prev.destroy('The host started a new game.');
      const pin = newPin();
      const game = new Game({
        io,
        pin,
        quiz,
        options: {
          shuffleQuestions: Boolean(options && options.shuffleQuestions),
          shuffleAnswers: Boolean(options && options.shuffleAnswers)
        },
        timing: opts.timing,
        onFinish: saveReport
      });
      games.set(pin, game);
      game.attachHost(socket);
      log(`game ${pin} created: ${quiz.title}`);
      return { ok: true, pin, hostToken: game.hostToken };
    });

    hostOnly('host:resume', ({ pin, hostToken }) => {
      const g = games.get(String(pin || ''));
      if (!g || g.ended || typeof hostToken !== 'string' || hostToken !== g.hostToken) return { error: 'That game is no longer running.' };
      g.attachHost(socket);
      return { ok: true, pin: g.pin };
    });

    const withGame = (fn) => () => {
      const g = hostGame();
      return g ? fn(g) : { error: 'No game is running.' };
    };

    hostOnly('host:next', withGame((g) => g.next()));
    hostOnly('host:end', withGame((g) => {
      const { closed } = g.end();
      if (closed) games.delete(g.pin);
      return { ok: true, closed };
    }));
    hostOnly('host:lock', ({ locked }) => withGame((g) => g.setLocked(locked))());
    hostOnly('host:kick', ({ playerId }) => withGame((g) => ({ ok: g.removePlayer(playerId, { ban: true }) }))());
    hostOnly('host:leave', withGame((g) => {
      g.destroy('The host closed the game.');
      games.delete(g.pin);
      return { ok: true };
    }));

    socket.on('disconnect', () => {
      clearInterval(budget);
      const pg = playerGame();
      if (pg) pg.playerDisconnected(socket);
      const hg = games.get(socket.data.hostPin);
      if (hg) hg.detachHost(socket);
    });
  });

  // ---------- listen ----------

  const port = opts.port ?? 3456;
  const host = opts.host || '0.0.0.0';
  const candidates = opts.portFallback ? [port, port + 1, port + 2, port + 3, port + 4, 0] : [port];
  let lastErr;
  for (const p of candidates) {
    try {
      await new Promise((resolve, reject) => {
        const onError = (err) => {
          server.off('listening', onListening);
          reject(err);
        };
        const onListening = () => {
          server.off('error', onError);
          resolve();
        };
        server.once('error', onError);
        server.once('listening', onListening);
        server.listen(p, host);
      });
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      if (err.code !== 'EADDRINUSE') break;
    }
  }
  if (lastErr) throw lastErr;

  const actualPort = server.address().port;
  return {
    port: actualPort,
    localUrl: `http://127.0.0.1:${actualPort}`,
    lanUrls: () => lanAddresses().map((a) => `http://${a}:${actualPort}`),
    dataDir,
    games,
    store,
    close: () =>
      new Promise((resolve) => {
        clearInterval(sweeper);
        for (const g of games.values()) g.destroy('The host closed Rahoot.');
        io.close();
        server.close(() => resolve());
        server.closeAllConnections?.();
      })
  };
}

module.exports = { startServer, lanAddresses };
