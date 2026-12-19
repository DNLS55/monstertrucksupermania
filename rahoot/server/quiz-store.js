'use strict';

// Quizzes are plain JSON files, one per quiz, so they are easy to back up, copy and share.

const fs = require('node:fs');
const path = require('node:path');
const { normaliseQuiz, ID_RE } = require('./quiz-schema');

class QuizStore {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
  }

  file(id) {
    if (typeof id !== 'string' || !ID_RE.test(id)) return null;
    return path.join(this.dir, `${id}.json`);
  }

  /** Copy the bundled sample quizzes in once, the first time this folder is used. */
  seed(samplesDir) {
    const marker = path.join(this.dir, '.seeded');
    if (fs.existsSync(marker) || !samplesDir || !fs.existsSync(samplesDir)) return;
    for (const name of fs.readdirSync(samplesDir)) {
      if (!name.endsWith('.json')) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(samplesDir, name), 'utf8'));
        const { quiz } = normaliseQuiz(raw);
        if (quiz && !fs.existsSync(this.file(quiz.id))) this.write(quiz);
      } catch {
        // A broken sample should never stop the app from starting.
      }
    }
    fs.writeFileSync(marker, new Date().toISOString());
  }

  write(quiz) {
    const target = this.file(quiz.id);
    const tmp = `${target}.${process.pid}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(quiz, null, 2));
    fs.renameSync(tmp, target);
    return quiz;
  }

  list() {
    const out = [];
    for (const name of fs.readdirSync(this.dir)) {
      if (!name.endsWith('.json')) continue;
      const quiz = this.get(name.slice(0, -5));
      if (!quiz) continue;
      out.push({
        id: quiz.id,
        title: quiz.title,
        description: quiz.description,
        questionCount: quiz.questions.length,
        updatedAt: quiz.updatedAt,
        cover: (quiz.questions.find((q) => q.image) || {}).image || null
      });
    }
    return out.sort((a, b) => String(b.updatedAt).localeCompare(String(a.updatedAt)));
  }

  get(id) {
    const file = this.file(id);
    if (!file || !fs.existsSync(file)) return null;
    try {
      const quiz = JSON.parse(fs.readFileSync(file, 'utf8'));
      return quiz && quiz.id === id && Array.isArray(quiz.questions) ? quiz : null;
    } catch {
      return null;
    }
  }

  /** @returns {{ quiz: object|null, errors: string[] }} */
  save(input, id) {
    const existing = id ? this.get(id) : null;
    const { quiz, errors } = normaliseQuiz({ ...input, id: id || undefined, createdAt: existing && existing.createdAt });
    if (!quiz) return { quiz: null, errors };
    return { quiz: this.write(quiz), errors: [] };
  }

  remove(id) {
    const file = this.file(id);
    if (!file || !fs.existsSync(file)) return false;
    fs.unlinkSync(file);
    return true;
  }
}

module.exports = { QuizStore };
