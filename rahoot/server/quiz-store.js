'use strict';

// Quizzes are plain JSON files, one per quiz, so they are easy to back up, copy and share.

const fs = require('node:fs');
const path = require('node:path');
const { normaliseQuiz, ID_RE } = require('./quiz-schema');

const LEGACY_SAMPLES = ['sample-moon-rabbit-trivia', 'sample-rahoot-tour'];

class QuizStore {
  constructor(dir) {
    this.dir = dir;
    fs.mkdirSync(dir, { recursive: true });
  }

  file(id) {
    if (typeof id !== 'string' || !ID_RE.test(id)) return null;
    return path.join(this.dir, `${id}.json`);
  }

  /**
   * Copy in each bundled sample quiz once. The `.seeded` file lists the samples already offered, so a sample
   * added in a later version still reaches an existing library, and one the user deleted does not come back.
   */
  seed(samplesDir) {
    if (!samplesDir || !fs.existsSync(samplesDir)) return;
    const marker = path.join(this.dir, '.seeded');
    let seen = [];
    if (fs.existsSync(marker)) {
      try {
        const parsed = JSON.parse(fs.readFileSync(marker, 'utf8'));
        seen = Array.isArray(parsed) ? parsed : LEGACY_SAMPLES.slice();
      } catch {
        seen = LEGACY_SAMPLES.slice(); // 1.0.0 wrote a date here, after seeding its two samples
      }
    }
    let changed = !fs.existsSync(marker);
    for (const name of fs.readdirSync(samplesDir).sort()) {
      if (!name.endsWith('.json')) continue;
      try {
        const raw = JSON.parse(fs.readFileSync(path.join(samplesDir, name), 'utf8'));
        const { quiz } = normaliseQuiz(raw);
        if (!quiz || seen.includes(quiz.id)) continue;
        if (!fs.existsSync(this.file(quiz.id))) this.write(quiz);
        seen.push(quiz.id);
        changed = true;
      } catch {
        // A broken sample should never stop the app from starting.
      }
    }
    if (changed) fs.writeFileSync(marker, JSON.stringify(seen, null, 2));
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
