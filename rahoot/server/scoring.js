'use strict';

// Scoring rules, kept apart from the game so they are easy to read and test.
//
// - A correct answer is worth between 50 % and 100 % of the question's points:
//   full points for an instant answer, falling evenly to half points at the buzzer.
// - Standard questions are worth 1000, double-points questions 2000, no-points questions 0.
// - Answer streak: from the 2nd correct answer in a row, +100 per extra answer in the streak
//   (doubled on double-points questions), capped at +500.
// - Wrong or missing answers score 0 and reset the streak. Polls never score and leave the streak alone.

const BASE_POINTS = { standard: 1000, double: 2000, none: 0 };
const STREAK_STEP = 100;
const STREAK_CAP = 500;

function multiplier(points) {
  return points === 'double' ? 2 : points === 'none' ? 0 : 1;
}

function answerPoints({ points = 'standard', elapsedMs, durationMs }) {
  const base = BASE_POINTS[points] ?? BASE_POINTS.standard;
  if (!base) return 0;
  const fraction = Math.min(1, Math.max(0, elapsedMs / Math.max(1, durationMs)));
  return Math.round(base * (1 - fraction / 2));
}

function streakBonus({ points = 'standard', streak }) {
  if (streak < 2) return 0;
  return Math.min(STREAK_CAP, (streak - 1) * STREAK_STEP) * multiplier(points);
}

/** Competition ranking (1, 2, 2, 4): equal scores share a rank. Input must be sorted by score, highest first. */
function assignRanks(sorted) {
  let lastScore = null;
  let lastRank = 0;
  sorted.forEach((p, i) => {
    if (p.score !== lastScore) {
      lastRank = i + 1;
      lastScore = p.score;
    }
    p.rank = lastRank;
  });
  return sorted;
}

module.exports = { answerPoints, streakBonus, assignRanks, BASE_POINTS, STREAK_STEP, STREAK_CAP };
