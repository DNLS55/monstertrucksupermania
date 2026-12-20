'use strict';

// Builds the end-of-game results table (CSV) that the host downloads and that is saved to the reports folder.

function csvCell(value) {
  let s = value == null ? '' : String(value);
  // Stop spreadsheet apps from treating a player's nickname as a formula.
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

function toCsv(rows) {
  // BOM so Excel opens Thai and other non-Latin names correctly.
  return '\uFEFF' + rows.map((r) => r.map(csvCell).join(',')).join('\r\n') + '\r\n';
}

/**
 * @param {{ quizTitle: string, playedAt: string, questions: object[], standings: object[] }} game
 */
function buildReport({ quizTitle, playedAt, questions, standings }) {
  const header = ['Rank', 'Player', 'Score', 'Correct', 'Answered'];
  questions.forEach((q, i) => header.push(`Q${i + 1}: ${q.text}`));

  const rows = [['Quiz', quizTitle], ['Played', playedAt], [], header];
  for (const p of standings) {
    const row = [p.rank, p.name, p.score, p.correct, p.answers.filter(Boolean).length];
    questions.forEach((q, i) => {
      const a = p.answers[i];
      if (!a) row.push('no answer');
      else {
        const text = q.answers[a.choice] ? q.answers[a.choice].text : '';
        if (q.type === 'poll') row.push(text);
        else row.push(`${a.correct ? 'correct' : 'wrong'} (${text}) ${a.points + a.bonus} pts`);
      }
    });
    rows.push(row);
  }

  rows.push([]);
  rows.push(['Question', 'Type', 'Correct answer(s)', 'Answered', 'Answered correctly']);
  questions.forEach((q, i) => {
    const answered = standings.filter((p) => p.answers[i]).length;
    const right = standings.filter((p) => p.answers[i] && p.answers[i].correct).length;
    rows.push([
      `Q${i + 1}: ${q.text}`,
      q.type,
      q.type === 'poll' ? '(poll)' : q.answers.filter((a) => a.correct).map((a) => a.text).join(' | '),
      answered,
      q.type === 'poll' ? '' : right
    ]);
  });
  return toCsv(rows);
}

module.exports = { buildReport, toCsv, csvCell };
