'use strict';
// Plays whole games over real sockets: one host and several phones.
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const { io: connect } = require('socket.io-client');
const { startServer } = require('../server');

const KEY = 'test-key';
let srv;
let dataDir;

test.before(async () => {
  dataDir = fs.mkdtempSync(path.join(os.tmpdir(), 'rahoot-test-'));
  srv = await startServer({ port: 0, host: '127.0.0.1', dataDir, hostKey: KEY, quiet: true, timing: { introMs: 50, allAnsweredDelayMs: 20, graceMs: 50 } });
});
test.after(async () => {
  await srv.close();
  fs.rmSync(dataDir, { recursive: true, force: true });
});

const sock = (auth) => connect(srv.localUrl, { auth, transports: ['websocket'], forceNew: true });
const call = (s, ev, payload = {}) => s.timeout(3000).emitWithAck(ev, payload);
function next(s, ev, pred = () => true) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`timeout waiting for ${ev}`)), 4000);
    const fn = (data) => {
      if (pred(data)) {
        clearTimeout(t);
        s.off(ev, fn);
        resolve(data);
      }
    };
    s.on(ev, fn);
  });
}
const api = async (method, p, body, key = KEY) => {
  const res = await fetch(srv.localUrl + '/api' + p, { method, headers: { 'x-rahoot-key': key, 'content-type': 'application/json' }, body: body && JSON.stringify(body) });
  const text = await res.text();
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    data = text;
  }
  return { status: res.status, body: data };
};

const QUIZ = {
  title: 'Test quiz',
  questions: [
    { type: 'quiz', text: 'One?', time: 5, points: 'standard', answers: [{ text: 'right', correct: true }, { text: 'wrong' }, { text: 'nope' }] },
    { type: 'poll', text: 'Pick', time: 5, answers: [{ text: 'a' }, { text: 'b' }] },
    { type: 'truefalse', text: 'True?', time: 5, points: 'double', answers: [{ text: 'True', correct: true }, { text: 'False' }] }
  ]
};

test('host pages and API need the host password; samples are seeded', async () => {
  assert.equal((await api('GET', '/quizzes', null, 'wrong')).status, 401);
  const list = await api('GET', '/quizzes');
  assert.equal(list.status, 200);
  assert.ok(list.body.some((q) => q.title === 'Moon Rabbit Trivia'));
  const bad = sock({ key: 'nope' });
  await next(bad, 'connect');
  assert.match((await call(bad, 'host:create', { quizId: 'sample-rahoot-tour' })).error, /password/);
  bad.close();
});

test('quiz CRUD with validation', async () => {
  const bad = await api('POST', '/quizzes', { title: '', questions: [] });
  assert.equal(bad.status, 422);
  const created = await api('POST', '/quizzes', QUIZ);
  assert.equal(created.status, 201);
  const upd = await api('PUT', `/quizzes/${created.body.id}`, { ...created.body, title: 'Renamed' });
  assert.equal(upd.body.title, 'Renamed');
  assert.equal(upd.body.createdAt, created.body.createdAt);
  assert.equal((await api('GET', '/quizzes/../../etc/passwd')).status, 404);
  assert.equal((await api('DELETE', `/quizzes/${created.body.id}`)).status, 200);
  assert.equal((await api('GET', `/quizzes/${created.body.id}`)).status, 404);
});

test('a full game: join, answer, reveal, leaderboard, podium, report', async () => {
  const quizId = (await api('POST', '/quizzes', QUIZ)).body.id;
  const host = sock({ key: KEY });
  await next(host, 'connect');
  const lobby = next(host, 'host:state', (s) => s.phase === 'lobby');
  const created = await call(host, 'host:create', { quizId });
  assert.match(created.pin, /^\d{6}$/);
  await lobby;

  const names = ['Nok', 'Ploy', 'Ben'];
  const players = [];
  for (const name of names) {
    const s = sock();
    await next(s, 'connect');
    assert.equal((await call(s, 'player:check', { pin: '000000' })).error.includes('could not find'), true);
    assert.equal((await call(s, 'player:check', { pin: created.pin })).ok, true);
    const st = next(s, 'state', (v) => v.phase === 'lobby');
    const res = await call(s, 'player:join', { pin: created.pin, name });
    assert.ok(res.token);
    await st;
    players.push({ s, name, token: res.token });
  }
  // Nicknames are unique regardless of case.
  const dup = sock();
  await next(dup, 'connect');
  assert.match((await call(dup, 'player:join', { pin: created.pin, name: 'nok' })).error, /already has that nickname/);
  dup.close();

  // Q1: Nok right fast, Ploy wrong, Ben no answer.
  const q1 = players.map((p) => next(p.s, 'state', (v) => v.phase === 'question'));
  assert.deepEqual(await call(host, 'host:next'), { ok: true }); // start
  const [nokQ] = await Promise.all(q1);
  assert.deepEqual(nokQ.question.answers.map((a) => a.text), ['right', 'wrong', 'nope']);
  assert.equal(nokQ.question.answers[0].correct, undefined, 'players never see which answer is correct');
  assert.equal((await call(players[0].s, 'player:answer', { choice: 0 })).ok, true);
  assert.match((await call(players[0].s, 'player:answer', { choice: 1 })).error, /already answered/);
  assert.equal((await call(players[1].s, 'player:answer', { choice: 1 })).ok, true);
  const reveal1 = next(host, 'host:state', (s) => s.phase === 'reveal');
  const nokResult = next(players[0].s, 'state', (v) => v.phase === 'reveal');
  await call(host, 'host:next'); // skip the timer: Ben never answers
  const r1 = await reveal1;
  assert.deepEqual(r1.counts, [1, 1, 0]);
  assert.deepEqual(r1.correct, [0]);
  const nr = (await nokResult).result;
  assert.equal(nr.correct, true);
  assert.ok(nr.points > 900 && nr.points <= 1000, `fast answer points ${nr.points}`);

  const lb = next(host, 'host:state', (s) => s.phase === 'leaderboard');
  await call(host, 'host:next');
  const board = await lb;
  assert.equal(board.top[0].name, 'Nok');
  assert.equal(board.top[0].rank, 1);
  assert.equal(board.top[1].rank, 2, 'Ploy and Ben tie on 0');
  assert.equal(board.top[2].rank, 2);

  // Q2 poll: everyone answers, so it closes by itself.
  const q2 = next(host, 'host:state', (s) => s.phase === 'question');
  await call(host, 'host:next');
  await q2;
  const reveal2 = next(host, 'host:state', (s) => s.phase === 'reveal');
  for (const p of players) await call(p.s, 'player:answer', { choice: 1 });
  const r2 = await reveal2;
  assert.deepEqual(r2.counts, [0, 3]);
  assert.deepEqual(r2.correct, []);

  // A phone reloads mid-game and gets its seat back.
  players[2].s.close();
  const ben = sock();
  await next(ben, 'connect');
  const benState = next(ben, 'state');
  assert.equal((await call(ben, 'player:rejoin', { pin: created.pin, token: players[2].token })).ok, true);
  assert.equal((await benState).phase, 'reveal');
  players[2].s = ben;

  // Q3 double points: Nok again (streak 2), Ben right.
  await call(host, 'host:next'); // leaderboard
  const q3 = next(host, 'host:state', (s) => s.phase === 'question');
  await call(host, 'host:next');
  await q3;
  const reveal3 = next(host, 'host:state', (s) => s.phase === 'reveal');
  const nok3 = next(players[0].s, 'state', (v) => v.phase === 'reveal');
  await call(players[0].s, 'player:answer', { choice: 0 });
  await call(players[1].s, 'player:answer', { choice: 1 });
  await call(players[2].s, 'player:answer', { choice: 0 });
  const r3 = await reveal3;
  assert.equal(r3.isLast, true);
  const n3 = (await nok3).result;
  assert.equal(n3.streak, 2);
  assert.equal(n3.bonus, 200, 'double-points streak bonus');
  assert.ok(n3.points > 1800);

  const podium = next(host, 'host:state', (s) => s.phase === 'podium');
  const benPodium = next(players[2].s, 'state', (v) => v.phase === 'podium');
  await call(host, 'host:next');
  const final = await podium;
  assert.deepEqual(final.standings.map((p) => p.name), ['Nok', 'Ben', 'Ploy']);
  assert.equal(final.standings[0].correct, 2);
  assert.equal((await benPodium).rank, 2);
  assert.match(final.report.csv, /Rank,Player,Score,Correct,Answered/);
  assert.match(final.report.csv, /Nok/);
  const reports = fs.readdirSync(path.join(dataDir, 'reports'));
  assert.equal(reports.length, 1);

  for (const p of players) p.s.close();
  host.close();
});

test('host can kick, lock, resume after reload, and cancel a lobby', async () => {
  const host = sock({ key: KEY });
  await next(host, 'connect');
  const { pin, hostToken } = await call(host, 'host:create', { quizId: 'sample-rahoot-tour' });
  const p = sock();
  await next(p, 'connect');
  await call(p, 'player:join', { pin, name: 'Troll' });
  const players = await next(host, 'host:players', (d) => d.players.length === 1);
  const removed = next(p, 'player:removed');
  await call(host, 'host:kick', { playerId: players.players[0].id });
  assert.equal((await removed).kicked, true);

  await call(host, 'host:lock', { locked: true });
  const p2 = sock();
  await next(p2, 'connect');
  assert.match((await call(p2, 'player:join', { pin, name: 'Late' })).error, /locked/);
  await call(host, 'host:lock', { locked: false });
  assert.equal((await call(p2, 'player:join', { pin, name: 'Late' })).ok, true);

  host.close();
  const host2 = sock({ key: KEY });
  await next(host2, 'connect');
  const st = next(host2, 'host:state');
  assert.equal((await call(host2, 'host:resume', { pin, hostToken })).ok, true);
  assert.equal((await st).playerCount, 1);
  assert.match((await call(host2, 'host:resume', { pin, hostToken: 'forged' })).error, /no longer running/);

  const closed = next(p2, 'game:closed');
  assert.equal((await call(host2, 'host:end')).closed, true);
  await closed;
  assert.match((await call(p2, 'player:check', { pin })).error, /could not find/);
  p.close();
  p2.close();
  host2.close();
});

test('static files are served with a strict content policy and no path traversal', async () => {
  const res = await fetch(srv.localUrl + '/');
  assert.equal(res.status, 200);
  assert.match(res.headers.get('content-security-policy'), /script-src 'self'/);
  assert.equal((await fetch(srv.localUrl + '/host')).status, 200);
  assert.equal((await fetch(srv.localUrl + '/%2e%2e/package.json')).status, 404);
  assert.equal((await fetch(srv.localUrl + '/socket.io/socket.io.min.js')).status, 200);
});
