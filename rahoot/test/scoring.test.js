'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const { answerPoints, streakBonus, assignRanks } = require('../server/scoring');

test('instant correct answer earns full points, buzzer answer earns half', () => {
  assert.equal(answerPoints({ points: 'standard', elapsedMs: 0, durationMs: 20000 }), 1000);
  assert.equal(answerPoints({ points: 'standard', elapsedMs: 20000, durationMs: 20000 }), 500);
  assert.equal(answerPoints({ points: 'standard', elapsedMs: 10000, durationMs: 20000 }), 750);
  assert.equal(answerPoints({ points: 'double', elapsedMs: 0, durationMs: 20000 }), 2000);
  assert.equal(answerPoints({ points: 'none', elapsedMs: 0, durationMs: 20000 }), 0);
  assert.equal(answerPoints({ points: 'standard', elapsedMs: 99999, durationMs: 20000 }), 500, 'late answers are clamped');
});

test('streak bonus starts at the second answer in a row and is capped', () => {
  assert.equal(streakBonus({ points: 'standard', streak: 1 }), 0);
  assert.equal(streakBonus({ points: 'standard', streak: 2 }), 100);
  assert.equal(streakBonus({ points: 'standard', streak: 4 }), 300);
  assert.equal(streakBonus({ points: 'standard', streak: 20 }), 500);
  assert.equal(streakBonus({ points: 'double', streak: 3 }), 400);
  assert.equal(streakBonus({ points: 'none', streak: 5 }), 0);
});

test('equal scores share a rank', () => {
  const r = assignRanks([{ score: 900 }, { score: 800 }, { score: 800 }, { score: 100 }]);
  assert.deepEqual(r.map((p) => p.rank), [1, 2, 2, 4]);
});
