'use strict';

// One live game: a lobby, then for each question an intro, an answer window, a reveal and a leaderboard,
// and finally the podium. The server owns all state; hosts and players only receive views of it.

const crypto = require('node:crypto');
const { answerPoints, streakBonus, assignRanks } = require('./scoring');
const { buildReport } = require('./report');

const PHASE = Object.freeze({
  LOBBY: 'lobby',
  INTRO: 'intro',
  QUESTION: 'question',
  REVEAL: 'reveal',
  LEADERBOARD: 'leaderboard',
  PODIUM: 'podium'
});

const AVATAR_COUNT = 8;
const MAX_PLAYERS = 300;
const NAME_MAX = 20;
const LEADERBOARD_SIZE = 5;

const token = () => crypto.randomBytes(18).toString('base64url');

function shuffle(list) {
  const a = list.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = crypto.randomInt(i + 1);
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function prepareQuestions(quiz, { shuffleQuestions = false, shuffleAnswers = false } = {}) {
  let qs = quiz.questions.map((q) => ({ ...q, answers: q.answers.map((a) => ({ ...a })) }));
  if (shuffleQuestions) qs = shuffle(qs);
  if (shuffleAnswers) {
    for (const q of qs) if (q.type !== 'truefalse') q.answers = shuffle(q.answers);
  }
  return qs;
}

function cleanName(raw) {
  if (typeof raw !== 'string') return '';
  return raw
    .normalize('NFC')
    .replace(/[\u0000-\u001F\u007F\u200B-\u200F\u202A-\u202E\u2060-\u206F\uFEFF]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
}

class Game {
  constructor({ io, pin, quiz, options = {}, timing = {}, onFinish }) {
    this.io = io;
    this.pin = pin;
    this.quizId = quiz.id;
    this.quizTitle = quiz.title;
    this.questions = prepareQuestions(quiz, options);
    this.hostToken = token();
    this.hostSocketId = null;
    this.hostLeftAt = null;
    this.players = new Map();
    this.byToken = new Map();
    this.banned = new Set();
    this.phase = PHASE.LOBBY;
    this.index = -1;
    this.locked = false;
    this.timing = { introMs: 4000, allAnsweredDelayMs: 600, graceMs: 400, ...timing };
    this.timers = new Set();
    this.createdAt = Date.now();
    this.finishedAt = null;
    this.onFinish = onFinish;
    this.answerOpenedAt = 0;
    this.answerEndsAt = 0;
    this.closing = false;
    this.reveal = null;
    this.report = null;
    this.ended = false;
  }

  get room() {
    return `game:${this.pin}`;
  }

  get question() {
    return this.questions[this.index];
  }

  get isLastQuestion() {
    return this.index >= this.questions.length - 1;
  }

  later(fn, ms) {
    const t = setTimeout(() => {
      this.timers.delete(t);
      fn();
    }, ms);
    this.timers.add(t);
  }

  clearTimers() {
    for (const t of this.timers) clearTimeout(t);
    this.timers.clear();
  }

  // ----- host -----

  attachHost(socket) {
    if (this.hostSocketId && this.hostSocketId !== socket.id) {
      const old = this.io.sockets.sockets.get(this.hostSocketId);
      if (old) {
        old.data.hostPin = null;
        old.emit('host:replaced');
      }
    }
    this.hostSocketId = socket.id;
    this.hostLeftAt = null;
    socket.data.hostPin = this.pin;
    this.sendHostState();
    this.sendHostPlayers();
  }

  detachHost(socket) {
    if (this.hostSocketId === socket.id) {
      this.hostSocketId = null;
      this.hostLeftAt = Date.now();
    }
  }

  // ----- players -----

  addPlayer(socket, rawName, avatar) {
    if (this.phase === PHASE.PODIUM || this.ended) return { error: 'This game has finished.' };
    if (this.locked) return { error: 'The host has locked this game.' };
    if (this.players.size >= MAX_PLAYERS) return { error: 'This game is full.' };
    const name = cleanName(rawName);
    if (!name) return { error: 'Type a nickname.' };
    const key = name.toLocaleLowerCase();
    for (const p of this.players.values()) {
      if (p.name.toLocaleLowerCase() === key) return { error: 'Someone already has that nickname. Try another.' };
    }
    const player = {
      id: crypto.randomUUID(),
      token: token(),
      name,
      avatar: Number.isInteger(avatar) && avatar >= 0 && avatar < AVATAR_COUNT ? avatar : crypto.randomInt(AVATAR_COUNT),
      score: 0,
      streak: 0,
      correct: 0,
      rank: null,
      prevRank: null,
      answers: [],
      joinedAt: Date.now(),
      connected: true,
      socketId: null
    };
    this.players.set(player.id, player);
    this.byToken.set(player.token, player.id);
    if (this.index >= 0) this.recomputeRanks();
    this.bindPlayerSocket(player, socket);
    this.sendHostPlayers();
    return { player };
  }

  rejoinPlayer(socket, playerToken) {
    if (this.banned.has(playerToken)) return { error: 'The host removed you from this game.' };
    const player = this.players.get(this.byToken.get(playerToken));
    if (!player) return { error: 'That game seat is no longer available. Join again.' };
    this.bindPlayerSocket(player, socket);
    this.sendHostPlayers();
    return { player };
  }

  bindPlayerSocket(player, socket) {
    if (player.socketId && player.socketId !== socket.id) {
      const old = this.io.sockets.sockets.get(player.socketId);
      if (old) {
        old.data.playerId = null;
        old.data.playerPin = null;
        old.leave(this.room);
        old.emit('player:replaced');
      }
    }
    player.socketId = socket.id;
    player.connected = true;
    socket.data.playerId = player.id;
    socket.data.playerPin = this.pin;
    socket.join(this.room);
    this.sendPlayerState(player);
  }

  playerDisconnected(socket) {
    const player = this.players.get(socket.data.playerId);
    if (!player || player.socketId !== socket.id) return;
    player.connected = false;
    player.socketId = null;
    this.sendHostPlayers();
    this.checkAllAnswered();
  }

  removePlayer(playerId, { ban = false } = {}) {
    const player = this.players.get(playerId);
    if (!player) return false;
    this.players.delete(playerId);
    this.byToken.delete(player.token);
    if (ban) this.banned.add(player.token);
    const sock = player.socketId && this.io.sockets.sockets.get(player.socketId);
    if (sock) {
      sock.data.playerId = null;
      sock.data.playerPin = null;
      sock.leave(this.room);
      sock.emit('player:removed', { kicked: ban });
    }
    if (this.index >= 0) this.recomputeRanks();
    this.sendHostPlayers();
    this.checkAllAnswered();
    return true;
  }

  setAvatar(player, avatar) {
    if (!Number.isInteger(avatar) || avatar < 0 || avatar >= AVATAR_COUNT) return;
    player.avatar = avatar;
    this.sendPlayerState(player);
    this.sendHostPlayers();
  }

  setLocked(locked) {
    this.locked = Boolean(locked);
    this.sendHostState();
  }

  // ----- flow -----

  start() {
    if (this.phase !== PHASE.LOBBY) return { error: 'The game has already started.' };
    if (this.players.size === 0) return { error: 'Wait for at least one player to join.' };
    this.beginQuestion(0);
    return {};
  }

  /** The host's one "Next" button: moves the game on from wherever it is. */
  next() {
    switch (this.phase) {
      case PHASE.LOBBY:
        return this.start();
      case PHASE.INTRO:
        this.clearTimers();
        this.openAnswers();
        return {};
      case PHASE.QUESTION:
        this.closeAnswers();
        return {};
      case PHASE.REVEAL:
        if (this.isLastQuestion) this.finish();
        else this.showLeaderboard();
        return {};
      case PHASE.LEADERBOARD:
        this.beginQuestion(this.index + 1);
        return {};
      default:
        return { error: 'The game is over.' };
    }
  }

  beginQuestion(i) {
    this.clearTimers();
    this.index = i;
    this.phase = PHASE.INTRO;
    this.reveal = null;
    this.broadcast();
    this.later(() => this.openAnswers(), this.timing.introMs);
  }

  openAnswers() {
    if (this.phase !== PHASE.INTRO) return;
    const durationMs = this.question.time * 1000;
    this.phase = PHASE.QUESTION;
    this.closing = false;
    this.answerOpenedAt = Date.now();
    this.answerEndsAt = this.answerOpenedAt + durationMs;
    this.broadcast();
    this.later(() => this.closeAnswers(), durationMs + this.timing.graceMs);
  }

  answeredCount() {
    let n = 0;
    for (const p of this.players.values()) if (p.answers[this.index]) n++;
    return n;
  }

  submitAnswer(player, choice) {
    if (this.phase !== PHASE.QUESTION || this.closing) return { error: 'Answers are closed.' };
    const q = this.question;
    if (!Number.isInteger(choice) || choice < 0 || choice >= q.answers.length) return { error: 'Pick one of the answers.' };
    if (player.answers[this.index]) return { error: 'You have already answered.' };
    const elapsedMs = Math.min(Date.now() - this.answerOpenedAt, q.time * 1000);
    player.answers[this.index] = { choice, elapsedMs, correct: false, points: 0, bonus: 0 };
    this.io.to(`host:${this.pin}`).emit('host:answered', { answeredCount: this.answeredCount(), playerCount: this.players.size });
    this.checkAllAnswered();
    return { ok: true };
  }

  checkAllAnswered() {
    if (this.phase !== PHASE.QUESTION || this.closing) return;
    const active = [...this.players.values()].filter((p) => p.connected || p.answers[this.index]);
    if (active.length > 0 && active.every((p) => p.answers[this.index])) {
      this.closing = true;
      this.later(() => this.closeAnswers(), this.timing.allAnsweredDelayMs);
    }
  }

  closeAnswers() {
    if (this.phase !== PHASE.QUESTION) return;
    this.clearTimers();
    const q = this.question;
    const isPoll = q.type === 'poll';
    const durationMs = q.time * 1000;
    const counts = q.answers.map(() => 0);

    for (const p of this.players.values()) p.prevRank = p.rank;

    for (const p of this.players.values()) {
      const a = p.answers[this.index];
      if (a) counts[a.choice]++;
      if (isPoll) continue;
      if (a && q.answers[a.choice].correct) {
        p.streak += 1;
        a.correct = true;
        a.points = answerPoints({ points: q.points, elapsedMs: a.elapsedMs, durationMs });
        a.bonus = streakBonus({ points: q.points, streak: p.streak });
        p.score += a.points + a.bonus;
        p.correct += 1;
      } else {
        p.streak = 0;
      }
    }
    this.recomputeRanks();

    this.reveal = {
      counts,
      correct: q.answers.map((a, i) => (a.correct ? i : -1)).filter((i) => i >= 0),
      answeredCount: counts.reduce((s, n) => s + n, 0)
    };
    this.phase = PHASE.REVEAL;
    this.broadcast();
  }

  recomputeRanks() {
    return assignRanks(this.sortedPlayers());
  }

  sortedPlayers() {
    return [...this.players.values()].sort((a, b) => b.score - a.score || a.joinedAt - b.joinedAt);
  }

  showLeaderboard() {
    this.phase = PHASE.LEADERBOARD;
    this.broadcast();
  }

  finish() {
    this.clearTimers();
    this.phase = PHASE.PODIUM;
    this.finishedAt = Date.now();
    const standings = this.recomputeRanks();
    this.report = {
      csv: buildReport({
        quizTitle: this.quizTitle,
        playedAt: new Date(this.createdAt).toLocaleString('en-GB'),
        questions: this.questions.slice(0, this.index + 1),
        standings
      }),
      fileName: `${new Date(this.createdAt).toISOString().slice(0, 16).replace(/[:T]/g, '-')} ${this.quizTitle}`
        .replace(/[\\/:*?"<>|\u0000-\u001F]/g, '_')
        .slice(0, 100) + '.csv'
    };
    this.broadcast();
    if (this.onFinish) {
      try {
        this.onFinish(this);
      } catch {
        // Saving the report is best effort; the host can still download it.
      }
    }
  }

  /** Host ends the game. After at least one question it goes to the podium; otherwise it simply closes. */
  end() {
    if (this.phase === PHASE.PODIUM) return { closed: false };
    if (this.index >= 0) {
      if (this.phase === PHASE.QUESTION) this.closeAnswers();
      this.finish();
      return { closed: false };
    }
    this.destroy('The host closed the game.');
    return { closed: true };
  }

  destroy(message = 'The game has ended.') {
    if (this.ended) return;
    this.ended = true;
    this.clearTimers();
    this.io.to(this.room).emit('game:closed', { message });
    this.io.in(this.room).socketsLeave(this.room);
    for (const p of this.players.values()) {
      const s = p.socketId && this.io.sockets.sockets.get(p.socketId);
      if (s) {
        s.data.playerId = null;
        s.data.playerPin = null;
      }
    }
    const host = this.hostSocketId && this.io.sockets.sockets.get(this.hostSocketId);
    if (host) host.data.hostPin = null;
  }

  // ----- views -----

  publicQuestion(withAnswers) {
    const q = this.question;
    return {
      type: q.type,
      text: q.text,
      image: q.image,
      time: q.time,
      points: q.points,
      answerCount: q.answers.length,
      answers: withAnswers ? q.answers.map((a) => ({ text: a.text })) : null
    };
  }

  hostView() {
    const base = {
      pin: this.pin,
      phase: this.phase,
      quizTitle: this.quizTitle,
      index: this.index,
      total: this.questions.length,
      playerCount: this.players.size,
      locked: this.locked,
      serverNow: Date.now()
    };
    switch (this.phase) {
      case PHASE.LOBBY:
        return base;
      case PHASE.INTRO:
        return { ...base, question: this.publicQuestion(false), introMs: this.timing.introMs };
      case PHASE.QUESTION:
        return {
          ...base,
          question: this.publicQuestion(true),
          remainingMs: Math.max(0, this.answerEndsAt - Date.now()),
          durationMs: this.question.time * 1000,
          answeredCount: this.answeredCount()
        };
      case PHASE.REVEAL:
        return { ...base, question: this.publicQuestion(true), ...this.reveal, isLast: this.isLastQuestion };
      case PHASE.LEADERBOARD:
        return {
          ...base,
          top: this.sortedPlayers()
            .slice(0, LEADERBOARD_SIZE)
            .map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, rank: p.rank, prevRank: p.prevRank, streak: p.streak, gained: this.gained(p) }))
        };
      case PHASE.PODIUM:
        return {
          ...base,
          standings: this.sortedPlayers().map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, score: p.score, rank: p.rank, correct: p.correct })),
          questionsPlayed: this.index + 1,
          report: this.report
        };
      default:
        return base;
    }
  }

  gained(p) {
    const a = p.answers[this.index];
    return a ? a.points + a.bonus : 0;
  }

  playerView(p) {
    const base = {
      pin: this.pin,
      phase: this.phase,
      quizTitle: this.quizTitle,
      name: p.name,
      avatar: p.avatar,
      score: p.score,
      rank: p.rank,
      playerCount: this.players.size,
      index: this.index,
      total: this.questions.length
    };
    switch (this.phase) {
      case PHASE.LOBBY:
        return base;
      case PHASE.INTRO:
        return { ...base, question: { type: this.question.type, points: this.question.points } };
      case PHASE.QUESTION: {
        const a = p.answers[this.index];
        return {
          ...base,
          question: this.publicQuestion(true),
          remainingMs: Math.max(0, this.answerEndsAt - Date.now()),
          durationMs: this.question.time * 1000,
          answered: a ? a.choice : null
        };
      }
      case PHASE.REVEAL:
      case PHASE.LEADERBOARD:
        return { ...base, result: this.playerResult(p) };
      case PHASE.PODIUM:
        return { ...base, correct: p.correct, questionsPlayed: this.index + 1 };
      default:
        return base;
    }
  }

  playerResult(p) {
    const q = this.question;
    const a = p.answers[this.index];
    const sorted = this.sortedPlayers();
    const pos = sorted.indexOf(p);
    const above = pos > 0 ? sorted[pos - 1] : null;
    return {
      isPoll: q.type === 'poll',
      answered: Boolean(a),
      choice: a ? a.choice : null,
      correct: Boolean(a && a.correct),
      points: a ? a.points : 0,
      bonus: a ? a.bonus : 0,
      streak: p.streak,
      correctAnswers: q.answers.filter((x) => x.correct).map((x) => x.text),
      ahead: above && above.score > p.score ? { name: above.name, gap: above.score - p.score } : null
    };
  }

  sendHostState() {
    if (this.hostSocketId) this.io.to(this.hostSocketId).emit('host:state', this.hostView());
  }

  sendHostPlayers() {
    if (!this.hostSocketId) return;
    this.io.to(this.hostSocketId).emit('host:players', {
      players: [...this.players.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => ({ id: p.id, name: p.name, avatar: p.avatar, connected: p.connected, score: p.score })),
      answeredCount: this.phase === PHASE.QUESTION ? this.answeredCount() : null
    });
  }

  sendPlayerState(p) {
    if (p.socketId) this.io.to(p.socketId).emit('state', this.playerView(p));
  }

  broadcast() {
    this.sendHostState();
    for (const p of this.players.values()) this.sendPlayerState(p);
  }
}

module.exports = { Game, PHASE, AVATAR_COUNT, MAX_PLAYERS, NAME_MAX, cleanName, prepareQuestions };
