// Unit tests for the game rules (node --test junkyard-drop/test).
'use strict';
const test = require('node:test');
const assert = require('node:assert');
require('../web/js/core.js');

const C = globalThis.JD.Core;
const pad = () => C.newPad();

function player(o) {
  const events = [];
  const p = new C.Player(Object.assign({ seed: 42, onEvent: (t, pl, a) => events.push([t, a]) }, o));
  p.events = events;
  return p;
}

test('every piece has four cells in all four rotations', () => {
  for (let t = 1; t <= 7; t++) for (let r = 0; r < 4; r++) assert.strictEqual(C.ROT[t][r].length, 4);
});

test('the bag deals each of the seven pieces once per seven', () => {
  const p = player();
  const seen = [p.piece.type];
  while (seen.length < 7) { seen.push(p.queue.shift()); p.fillQueue(); }
  assert.deepStrictEqual(seen.slice().sort(), [1, 2, 3, 4, 5, 6, 7]);
});

test('the same seed gives both players the same pieces', () => {
  const a = player({ seed: 9, index: 0 }), b = player({ seed: 9, index: 1 });
  assert.strictEqual(a.piece.type, b.piece.type);
  assert.deepStrictEqual(a.queue, b.queue);
});

test('pieces cannot leave the yard', () => {
  const p = player();
  for (let i = 0; i < 20; i++) p.move(-1);
  for (const [x] of p.cells()) assert.ok(x >= 0);
  for (let i = 0; i < 20; i++) p.move(1);
  for (const [x] of p.cells()) assert.ok(x < C.COLS);
});

test('rotation kicks away from the wall', () => {
  const p = player();
  p.piece = { type: 1, rot: 1, x: -2, y: 5 };
  assert.ok(p.rotate(1));
  for (const [x] of p.cells()) assert.ok(x >= 0);
});

test('gravity eventually locks a piece and spawns the next', () => {
  const p = player();
  const first = p.piece.type;
  for (let i = 0; i < 4000 && p.events.filter((e) => e[0] === 'lock').length === 0; i++) p.tick(pad());
  assert.ok(p.events.some((e) => e[0] === 'lock'));
  for (let i = 0; i < 20; i++) p.tick(pad());
  assert.ok(p.piece);
  assert.ok(first);
});

test('a slam drops the piece to the floor and scores 2 per row', () => {
  const p = player();
  p.piece = { type: 2, rot: 0, x: 0, y: 2 };
  p.hardDrop();
  assert.strictEqual(p.board[C.TOTAL - 1][0], 2);
  assert.strictEqual(p.score, 2 * (C.TOTAL - 2 - 2));
});

test('four full rows are crushed and scored as a monster crush', () => {
  const p = player();
  for (let r = C.TOTAL - 4; r < C.TOTAL; r++) p.board[r] = p.board[r].map((v, c) => (c === 0 ? 0 : 3));
  p.board[C.TOTAL - 5][5] = 6;
  p.piece = { type: 1, rot: 1, x: -2, y: 4 };
  p.hardDrop();
  assert.ok(p.clearing);
  assert.strictEqual(p.clearing.rows.length, 4);
  const pd = pad();
  while (p.clearing) p.tick(pd);
  assert.strictEqual(p.lines, 4);
  assert.strictEqual(p.crushes, 1);
  assert.strictEqual(p.board[C.TOTAL - 1][5], 6, 'the crate above falls down four rows');
  assert.ok(p.score >= 800);
});

test('a double crush sends junk; junk arrives with a single gap', () => {
  const sent = [];
  const p = new C.Player({ seed: 3, versus: true, onEvent: (t, pl, a) => { if (t === 'send') sent.push(a); } });
  for (let r = C.TOTAL - 2; r < C.TOTAL; r++) p.board[r] = p.board[r].map((v, c) => (c === 5 || c === 6 ? 0 : 4));
  p.piece = { type: 2, rot: 0, x: 5, y: 4 };
  p.hardDrop();
  const pd = pad();
  while (p.clearing) p.tick(pd);
  assert.deepStrictEqual(sent, [1]);

  const q = player({ seed: 5, versus: true });
  q.addJunk(3);
  q.piece = { type: 2, rot: 0, x: 0, y: 4 };
  q.hardDrop();
  const bottom = q.board[C.TOTAL - 1];
  assert.strictEqual(bottom.filter((v) => v === C.JUNK).length, C.COLS - 1);
  assert.strictEqual(q.board[C.TOTAL - 3].filter((v) => v === 0).length, 1);
  assert.strictEqual(q.board[C.TOTAL - 4][0], 2, 'the slammed crate sits on top of the junk');
});

test('the game ends when the stack reaches the top', () => {
  const p = player();
  for (let r = C.HIDDEN; r < C.TOTAL; r++) p.board[r] = p.board[r].map((v, c) => (c === 11 ? 0 : 5));
  p.piece = null;
  p.spawn();
  assert.ok(p.dead);
});

test('level rises every ten lines and the speed increases', () => {
  const p = player({ level: 2 });
  p.lines = 9;
  p.board[C.TOTAL - 1] = p.board[C.TOTAL - 1].map((v, c) => (c < 10 ? 1 : 0));
  p.piece = { type: 2, rot: 0, x: 10, y: 4 };
  p.hardDrop();
  const pd = pad();
  while (p.clearing) p.tick(pd);
  assert.strictEqual(p.level, 3);
  assert.ok(C.framesPerRow(3) < C.framesPerRow(2));
});

test('holding a direction auto-repeats the move', () => {
  const p = player();
  const pd = pad();
  const x0 = p.piece.x;
  pd.held.left = true; pd.pressed.left = true;
  p.tick(pd); pd.pressed = {};
  assert.strictEqual(p.piece.x, x0 - 1);
  for (let i = 0; i < 16; i++) p.tick(pd);
  assert.ok(p.piece.x <= x0 - 3);
});
