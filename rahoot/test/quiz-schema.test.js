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

test('new bundled samples reach an existing library; deleted samples stay deleted', () => {
  const os = require('node:os');
  const { QuizStore } = require('../server/quiz-store');
  const lib = fs.mkdtempSync(path.join(os.tmpdir(), 'rahoot-seed-'));
  const samples = fs.mkdtempSync(path.join(os.tmpdir(), 'rahoot-samples-'));
  const sample = (id) => JSON.stringify({ id, title: id, questions: [q()] });
  try {
    fs.writeFileSync(path.join(samples, 'a.json'), sample('a'));
    const store = new QuizStore(lib);
    store.seed(samples);
    assert.deepEqual(store.list().map((x) => x.id), ['a']);
    store.remove('a');
    fs.writeFileSync(path.join(samples, 'b.json'), sample('b'));
    store.seed(samples);
    assert.deepEqual(store.list().map((x) => x.id), ['b'], 'b added, a not restored');
    // A library made by version 1.0.0 (date in the marker) gets only the new sample.
    const old = fs.mkdtempSync(path.join(os.tmpdir(), 'rahoot-old-'));
    fs.writeFileSync(path.join(old, '.seeded'), '2026-12-19T10:00:00.000Z');
    fs.writeFileSync(path.join(samples, 'moon.json'), sample('sample-moon-rabbit-trivia'));
    new QuizStore(old).seed(samples);
    assert.deepEqual(new QuizStore(old).list().map((x) => x.id).sort(), ['a', 'b']);
    fs.rmSync(old, { recursive: true, force: true });
  } finally {
    fs.rmSync(lib, { recursive: true, force: true });
    fs.rmSync(samples, { recursive: true, force: true });
  }
});
