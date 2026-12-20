// The quiz editor: questions down the side, the selected question on the right.

import { h, svgNode, shapeSvg, SHAPE_NAMES, typeLabel } from './common.js';
import { api, toast, setPage, hostBar, showLibrary, confirmDialog, hostQuiz } from './host.js';

const TIMES = [5, 10, 20, 30, 45, 60, 90, 120, 240];

function blankQuestion(type = 'quiz') {
  if (type === 'truefalse') {
    return { type, text: '', image: null, time: 10, points: 'standard', answers: [{ text: 'True', correct: true }, { text: 'False', correct: false }] };
  }
  return {
    type,
    text: '',
    image: null,
    time: 20,
    points: type === 'poll' ? 'none' : 'standard',
    answers: [0, 1, 2, 3].map(() => ({ text: '', correct: false }))
  };
}

function problems(q) {
  const out = [];
  if (!q.text.trim()) out.push('no question text');
  const filled = q.answers.filter((a) => a.text.trim());
  if (q.type !== 'truefalse' && filled.length < 2) out.push('needs at least 2 answers');
  if (q.type === 'quiz' && !q.answers.some((a) => a.correct && a.text.trim())) out.push('no correct answer marked');
  return out;
}

async function shrinkImage(file) {
  if (!/^image\/(png|jpeg|gif|webp)$/.test(file.type)) throw new Error('Choose a PNG, JPEG, GIF or WebP picture.');
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, 1280 / Math.max(bitmap.width, bitmap.height));
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  const g = canvas.getContext('2d');
  g.fillStyle = '#fff';
  g.fillRect(0, 0, canvas.width, canvas.height);
  g.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  const data = canvas.toDataURL('image/jpeg', 0.85);
  if (data.length > 3 * 1024 * 1024) throw new Error('That picture is too large even after shrinking.');
  return data;
}

export async function openEditor(id) {
  let quiz;
  try {
    quiz = id ? await api('GET', `/quizzes/${id}`) : { title: '', description: '', questions: [blankQuestion()] };
  } catch (err) {
    toast(err.message, true);
    return;
  }
  quiz = structuredClone(quiz);
  let current = 0;
  let dirty = false;
  let serverErrors = [];

  const markDirty = () => {
    dirty = true;
    saveBtn.textContent = 'Save';
  };
  const guard = (e) => {
    if (dirty) {
      e.preventDefault();
      e.returnValue = '';
    }
  };
  window.addEventListener('beforeunload', guard);
  const leave = async () => {
    if (dirty && !(await confirmDialog('Leave without saving?', 'Your changes to this quiz will be lost.', 'Leave', true))) return;
    window.removeEventListener('beforeunload', guard);
    showLibrary();
  };

  const titleInput = h('input', { value: quiz.title, placeholder: 'Quiz title', maxlength: '120', 'aria-label': 'Quiz title' });
  titleInput.addEventListener('input', () => {
    quiz.title = titleInput.value;
    markDirty();
  });
  const descInput = h('input', { value: quiz.description || '', placeholder: 'Short description (optional)', maxlength: '500', 'aria-label': 'Description' });
  descInput.addEventListener('input', () => {
    quiz.description = descInput.value;
    markDirty();
  });

  const saveBtn = h('button', { class: 'btn btn-primary', type: 'button' }, id ? 'Saved' : 'Save');
  const playBtn = h('button', { class: 'btn btn-dark', type: 'button' }, '▶ Save and host');
  const side = h('nav', { class: 'card editor-side', 'aria-label': 'Questions' });
  const main = h('section', { class: 'card editor-main' });
  const errorsBox = h('div', { class: 'editor-errors', role: 'alert', hidden: true });

  async function save() {
    saveBtn.disabled = true;
    try {
      const payload = { title: quiz.title, description: quiz.description, questions: quiz.questions };
      const saved = quiz.id ? await api('PUT', `/quizzes/${quiz.id}`, payload) : await api('POST', '/quizzes', payload);
      quiz = { ...quiz, id: saved.id, createdAt: saved.createdAt, updatedAt: saved.updatedAt };
      dirty = false;
      serverErrors = [];
      saveBtn.textContent = 'Saved';
      toast('Quiz saved.');
      renderErrors();
      return saved;
    } catch (err) {
      serverErrors = err.errors && err.errors.length ? err.errors : [err.message];
      renderErrors();
      toast('Not saved yet – see the list of things to fix.', true);
      return null;
    } finally {
      saveBtn.disabled = false;
    }
  }
  saveBtn.addEventListener('click', save);
  playBtn.addEventListener('click', async () => {
    const saved = await save();
    if (saved) {
      window.removeEventListener('beforeunload', guard);
      showLibrary().then(() => hostQuiz({ id: saved.id, title: saved.title, questionCount: saved.questions.length }));
    }
  });

  function renderErrors() {
    errorsBox.hidden = serverErrors.length === 0;
    errorsBox.replaceChildren('Fix these before saving:', h('ul', {}, serverErrors.slice(0, 8).map((e) => h('li', {}, e))));
  }

  function renderSide() {
    side.replaceChildren(
      ...quiz.questions.map((q, i) =>
        h(
          'button',
          {
            type: 'button',
            class: `q-item${problems(q).length ? ' invalid' : ''}`,
            'aria-current': String(i === current),
            title: problems(q).join(', ') || typeLabel(q.type),
            onclick: () => {
              current = i;
              renderAll();
            }
          },
          h('span', { class: 'num' }, String(i + 1)),
          h('span', { class: 'txt' }, q.text || `(${typeLabel(q.type)})`)
        )
      ),
      h(
        'div',
        { class: 'editor-tools' },
        h('button', { class: 'btn btn-small btn-dark', type: 'button', onclick: () => addQuestion('quiz') }, '+ Quiz'),
        h('button', { class: 'btn btn-small btn-dark', type: 'button', onclick: () => addQuestion('truefalse') }, '+ True/false'),
        h('button', { class: 'btn btn-small btn-dark', type: 'button', onclick: () => addQuestion('poll') }, '+ Poll')
      )
    );
  }

  function addQuestion(type) {
    if (quiz.questions.length >= 100) return toast('A quiz can have at most 100 questions.', true);
    quiz.questions.splice(current + 1, 0, blankQuestion(type));
    current += 1;
    markDirty();
    renderAll();
    main.querySelector('textarea').focus();
  }

  function renderMain() {
    const q = quiz.questions[current];
    if (!q) return main.replaceChildren();

    const typeSel = h('select', { 'aria-label': 'Question type' }, [['quiz', 'Quiz'], ['truefalse', 'True or false'], ['poll', 'Poll (no right answer)']].map(([v, l]) => h('option', { value: v, selected: q.type === v }, l)));
    typeSel.addEventListener('change', () => {
      const next = blankQuestion(typeSel.value);
      if (typeSel.value !== 'truefalse' && q.type !== 'truefalse') next.answers = q.answers.map((a) => ({ text: a.text, correct: typeSel.value === 'poll' ? false : a.correct }));
      Object.assign(q, { type: next.type, answers: next.answers, points: typeSel.value === 'poll' ? 'none' : q.points === 'none' ? 'standard' : q.points });
      markDirty();
      renderAll();
    });

    const timeSel = h('select', { 'aria-label': 'Time limit' }, TIMES.map((t) => h('option', { value: String(t), selected: q.time === t }, `${t} seconds`)));
    if (!TIMES.includes(q.time)) timeSel.prepend(h('option', { value: String(q.time), selected: true }, `${q.time} seconds`));
    timeSel.addEventListener('change', () => {
      q.time = Number(timeSel.value);
      markDirty();
    });

    const pointsSel = h(
      'select',
      { 'aria-label': 'Points', disabled: q.type === 'poll' },
      [['standard', 'Standard (up to 1000)'], ['double', 'Double points (up to 2000)'], ['none', 'No points']].map(([v, l]) => h('option', { value: v, selected: q.points === v }, l))
    );
    pointsSel.addEventListener('change', () => {
      q.points = pointsSel.value;
      markDirty();
    });

    const text = h('textarea', { placeholder: 'Type your question', maxlength: '300', 'aria-label': 'Question text' }, q.text);
    text.addEventListener('input', () => {
      q.text = text.value;
      markDirty();
      const btn = side.children[current];
      if (btn) btn.querySelector('.txt').textContent = q.text || `(${typeLabel(q.type)})`;
    });

    const fileIn = h('input', { type: 'file', accept: 'image/png,image/jpeg,image/gif,image/webp', hidden: true });
    fileIn.addEventListener('change', async () => {
      const f = fileIn.files[0];
      fileIn.value = '';
      if (!f) return;
      try {
        q.image = await shrinkImage(f);
        markDirty();
        renderMain();
      } catch (err) {
        toast(err.message, true);
      }
    });
    const imageBox = h(
      'div',
      { class: 'image-box' },
      q.image ? h('img', { src: q.image, alt: 'Question picture' }) : null,
      h('button', { class: 'btn btn-small', type: 'button', onclick: () => fileIn.click() }, q.image ? 'Change picture' : 'Add a picture'),
      q.image
        ? h('button', { class: 'btn btn-small btn-ghost', type: 'button', onclick: () => ((q.image = null), markDirty(), renderMain()) }, 'Remove picture')
        : h('span', { class: 'muted' }, 'Optional. Shown on the big screen.'),
      fileIn
    );
    imageBox.querySelectorAll('.btn-ghost').forEach((b) => b.style.setProperty('color', 'var(--ink)'));

    const answers = h('div', { class: 'editor-answers' });
    const count = q.type === 'truefalse' ? 2 : 4;
    for (let i = 0; i < count; i++) {
      const a = q.answers[i] || (q.answers[i] = { text: '', correct: false });
      const input = h('input', {
        type: 'text',
        value: a.text,
        maxlength: '120',
        placeholder: i < 2 ? `Answer ${i + 1}` : `Answer ${i + 1} (optional)`,
        'aria-label': `${SHAPE_NAMES[i]} answer`
      });
      input.addEventListener('input', () => {
        a.text = input.value;
        markDirty();
        refreshSideItem();
      });
      const box = h('input', { type: q.type === 'truefalse' ? 'radio' : 'checkbox', name: 'correct', checked: a.correct });
      box.addEventListener('change', () => {
        if (q.type === 'truefalse') q.answers.forEach((x, j) => (x.correct = j === i));
        else a.correct = box.checked;
        markDirty();
        refreshSideItem();
      });
      answers.append(
        h(
          'div',
          { class: `edit-answer c${i}` },
          svgNode(shapeSvg(i)),
          input,
          q.type === 'poll' ? null : h('label', { class: 'correct', title: 'Correct answer' }, box, '✓')
        )
      );
    }
    // Answers beyond 4 can't exist; trim trailing slots for true/false.
    if (q.type === 'truefalse') q.answers.length = 2;

    const move = (d) => {
      const j = current + d;
      if (j < 0 || j >= quiz.questions.length) return;
      [quiz.questions[current], quiz.questions[j]] = [quiz.questions[j], quiz.questions[current]];
      current = j;
      markDirty();
      renderAll();
    };

    main.replaceChildren(
      h(
        'div',
        { class: 'editor-row' },
        h('label', { class: 'field' }, h('span', {}, 'Type'), typeSel),
        h('label', { class: 'field' }, h('span', {}, 'Time limit'), timeSel),
        h('label', { class: 'field' }, h('span', {}, 'Points'), pointsSel)
      ),
      h('label', { class: 'field' }, h('span', {}, `Question ${current + 1}`), text),
      imageBox,
      h('div', { class: 'field' }, h('span', {}, q.type === 'poll' ? 'Answers' : 'Answers – tick the correct one(s)'), answers),
      h(
        'div',
        { class: 'editor-tools' },
        h('button', { class: 'btn btn-small', type: 'button', disabled: current === 0, onclick: () => move(-1) }, '↑ Move up'),
        h('button', { class: 'btn btn-small', type: 'button', disabled: current === quiz.questions.length - 1, onclick: () => move(1) }, '↓ Move down'),
        h(
          'button',
          {
            class: 'btn btn-small',
            type: 'button',
            onclick: () => {
              if (quiz.questions.length >= 100) return toast('A quiz can have at most 100 questions.', true);
              quiz.questions.splice(current + 1, 0, structuredClone({ ...q, id: undefined }));
              current += 1;
              markDirty();
              renderAll();
            }
          },
          'Duplicate'
        ),
        h(
          'button',
          {
            class: 'btn btn-small btn-danger',
            type: 'button',
            onclick: () => {
              if (quiz.questions.length === 1) {
                quiz.questions[0] = blankQuestion();
              } else {
                quiz.questions.splice(current, 1);
                current = Math.min(current, quiz.questions.length - 1);
              }
              markDirty();
              renderAll();
            }
          },
          'Delete question'
        )
      )
    );
  }

  function refreshSideItem() {
    const btn = side.children[current];
    if (btn) btn.classList.toggle('invalid', problems(quiz.questions[current]).length > 0);
  }

  function renderAll() {
    renderSide();
    renderMain();
  }

  setPage(
    hostBar(h('button', { class: 'btn btn-ghost', type: 'button', onclick: leave }, '← My quizzes'), playBtn, saveBtn),
    h(
      'main',
      { class: 'host-content' },
      h('div', { class: 'card editor-main' }, h('label', { class: 'field' }, h('span', {}, 'Quiz title'), titleInput), h('label', { class: 'field' }, h('span', {}, 'Description'), descInput)),
      errorsBox,
      h('div', { class: 'editor' }, side, main)
    )
  );
  // spacing between the title card and the editor
  app.querySelector('.host-content').style.setProperty('display', 'grid');
  app.querySelector('.host-content').style.setProperty('gap', '1rem');
  renderAll();
  if (!id) titleInput.focus();
}

const app = document.getElementById('app');
