'use strict';

// Validates and normalises a quiz that comes from the editor, an import or a file on disk.
// Everything a player or the host sees passes through here, so limits are enforced once.

const crypto = require('node:crypto');

const LIMITS = Object.freeze({
  titleMax: 120,
  descriptionMax: 500,
  questionsMax: 100,
  questionTextMax: 300,
  answerTextMax: 120,
  answersMin: 2,
  answersMax: 4,
  timeMin: 5,
  timeMax: 240,
  imageMaxChars: 3 * 1024 * 1024
});

const TYPES = ['quiz', 'truefalse', 'poll'];
const POINTS = ['standard', 'double', 'none'];
const TIME_CHOICES = [5, 10, 20, 30, 45, 60, 90, 120, 240];
const ID_RE = /^[A-Za-z0-9_-]{1,64}$/;
const DATA_IMAGE_RE = /^data:image\/(png|jpeg|gif|webp);base64,[A-Za-z0-9+/=]+$/;

function cleanText(value, max) {
  if (typeof value !== 'string' && typeof value !== 'number') return '';
  return String(value)
    .replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, max);
}

function cleanImage(value) {
  if (typeof value !== 'string' || value === '') return null;
  if (value.length > LIMITS.imageMaxChars) return { error: 'is larger than 3 MB' };
  if (DATA_IMAGE_RE.test(value)) return value;
  try {
    const url = new URL(value);
    if ((url.protocol === 'https:' || url.protocol === 'http:') && value.length <= 2000) return url.href;
  } catch {
    // fall through
  }
  return { error: 'must be an uploaded picture or an http(s) link' };
}

function newId() {
  return crypto.randomUUID();
}

/**
 * @returns {{ quiz: object|null, errors: string[] }}
 */
function normaliseQuiz(input, { keepId = true } = {}) {
  const errors = [];
  if (!input || typeof input !== 'object') return { quiz: null, errors: ['The quiz is empty.'] };

  const title = cleanText(input.title, LIMITS.titleMax);
  if (!title) errors.push('Give the quiz a title.');

  const rawQuestions = Array.isArray(input.questions) ? input.questions : [];
  if (rawQuestions.length === 0) errors.push('Add at least one question.');
  if (rawQuestions.length > LIMITS.questionsMax) errors.push(`A quiz can have at most ${LIMITS.questionsMax} questions.`);

  const questions = rawQuestions.slice(0, LIMITS.questionsMax).map((q, i) => {
    const n = i + 1;
    q = q && typeof q === 'object' ? q : {};
    const type = TYPES.includes(q.type) ? q.type : 'quiz';
    const text = cleanText(q.text, LIMITS.questionTextMax);
    if (!text) errors.push(`Question ${n} has no text.`);

    let time = Math.round(Number(q.time));
    if (!Number.isFinite(time)) time = 20;
    time = Math.min(LIMITS.timeMax, Math.max(LIMITS.timeMin, time));

    let points = POINTS.includes(q.points) ? q.points : 'standard';
    if (type === 'poll') points = 'none';

    let image = cleanImage(q.image);
    if (image && typeof image === 'object') {
      errors.push(`The picture in question ${n} ${image.error}.`);
      image = null;
    }

    let answers = (Array.isArray(q.answers) ? q.answers : [])
      .map((a) => (a && typeof a === 'object' ? a : { text: a }))
      .map((a) => ({ text: cleanText(a.text, LIMITS.answerTextMax), correct: type !== 'poll' && a.correct === true }));

    if (type === 'truefalse') {
      const wasTrueCorrect = answers[0] ? answers[0].correct : true;
      answers = [
        { text: (answers[0] && answers[0].text) || 'True', correct: wasTrueCorrect },
        { text: (answers[1] && answers[1].text) || 'False', correct: !wasTrueCorrect }
      ];
    } else {
      // Drop trailing empty answers; an empty answer between filled ones is an error.
      while (answers.length > 0 && !answers[answers.length - 1].text && !answers[answers.length - 1].correct) answers.pop();
      if (answers.length < LIMITS.answersMin) errors.push(`Question ${n} needs at least ${LIMITS.answersMin} answers.`);
      if (answers.length > LIMITS.answersMax) errors.push(`Question ${n} can have at most ${LIMITS.answersMax} answers.`);
      answers = answers.slice(0, LIMITS.answersMax);
      answers.forEach((a, j) => {
        if (!a.text) errors.push(`Answer ${j + 1} of question ${n} is empty.`);
      });
      if (type === 'quiz' && answers.length >= LIMITS.answersMin && !answers.some((a) => a.correct)) {
        errors.push(`Mark at least one correct answer in question ${n}.`);
      }
    }

    return {
      id: typeof q.id === 'string' && ID_RE.test(q.id) ? q.id : newId(),
      type,
      text,
      image,
      time,
      points,
      answers
    };
  });

  const now = new Date().toISOString();
  const quiz = {
    id: keepId && typeof input.id === 'string' && ID_RE.test(input.id) ? input.id : newId(),
    title,
    description: cleanText(input.description, LIMITS.descriptionMax),
    questions,
    createdAt: typeof input.createdAt === 'string' && !Number.isNaN(Date.parse(input.createdAt)) ? input.createdAt : now,
    updatedAt: now
  };
  return { quiz: errors.length ? null : quiz, errors };
}

module.exports = { normaliseQuiz, LIMITS, TYPES, POINTS, TIME_CHOICES, ID_RE };
