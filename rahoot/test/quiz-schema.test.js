'use strict';
const test = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const path = require('node:path');
const { normaliseQuiz } = require('../server/quiz-schema');
const { csvCell } = require('../server/report');

const q = (over = {}) => ({ type: 'quiz', text: 'Q?', time: 20, points: 'standard', answers: [{ text: 'A', correct: true }, { text: 'B' }], ...over });

test('a valid quiz is accepted and cleaned', () => {
  const { quiz, errors } = normaliseQuiz({ title: '  My   quiz ', questions: [q({ time: 3 }), q({ time: 999 })] });
  assert.deepEqual(errors, []);
  assert.equal(quiz.title, 'My quiz');
  assert.equal(quiz.questions[0].time, 5);
  assert.equal(quiz.questions[1].time, 240);
  assert.ok(quiz.id);
});

test('missing title, empty questions and no correct answer are reported', () => {
  assert.match(normaliseQuiz({ title: '', questions: [q()] }).errors[0], /title/);
  assert.match(normaliseQuiz({ title: 'x', questions: [] }).errors[0], /at least one question/);
  const { errors } = normaliseQuiz({ title: 'x', questions: [q({ answers: [{ text: 'A' }, { text: 'B' }] })] });
  assert.match(errors[0], /correct answer/);
});

test('trailing empty answers are dropped; a gap in the middle is an error', () => {
  const ok = normaliseQuiz({ title: 'x', questions: [q({ answers: [{ text: 'A', correct: true }, { text: 'B' }, { text: '' }, { text: '' }] })] });
  assert.equal(ok.quiz.questions[0].answers.length, 2);
  const bad = normaliseQuiz({ title: 'x', questions: [q({ answers: [{ text: 'A', correct: true }, { text: '' }, { text: 'C' }] })] });
  assert.match(bad.errors[0], /Answer 2 of question 1 is empty/);
});

test('polls have no correct answers or points; true/false has exactly one correct answer', () => {
  const { quiz } = normaliseQuiz({
    title: 'x',
    questions: [
      { type: 'poll', text: 'P', points: 'double', answers: [{ text: 'A', correct: true }, { text: 'B' }] },
      { type: 'truefalse', text: 'T', answers: [{ text: 'True', correct: false }, { text: 'False', correct: false }] }
    ]
  });
  assert.equal(quiz.questions[0].points, 'none');
  assert.ok(quiz.questions[0].answers.every((a) => !a.correct));
  assert.deepEqual(quiz.questions[1].answers.map((a) => a.correct), [false, true]);
});

test('pictures must be data URLs of images or web links', () => {
  const good = normaliseQuiz({ title: 'x', questions: [q({ image: 'data:image/png;base64,iVBORw0KGgo=' })] });
  assert.ok(good.quiz.questions[0].image.startsWith('data:image/png'));
  const bad = normaliseQuiz({ title: 'x', questions: [q({ image: 'javascript:alert(1)' })] });
  assert.match(bad.errors[0], /picture/);
});

test('the bundled sample quizzes are valid', () => {
  const dir = path.join(__dirname, '..', 'samples');
  for (const f of fs.readdirSync(dir)) {
    const { errors } = normaliseQuiz(JSON.parse(fs.readFileSync(path.join(dir, f), 'utf8')));
    assert.deepEqual(errors, [], f);
  }
});

test('CSV cells are quoted and formula-like names are neutralised', () => {
  assert.equal(csvCell('a,b'), '"a,b"');
  assert.equal(csvCell('say "hi"'), '"say ""hi"""');
  assert.equal(csvCell('=HYPERLINK("x")'), `"'=HYPERLINK(""x"")"`);
  assert.equal(csvCell(42), '42');
});
