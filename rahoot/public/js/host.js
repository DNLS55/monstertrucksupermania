// The host app: sign-in, the quiz library, the editor and the live game.

import { h } from './common.js';
import { openEditor } from './host-editor.js';
import { HostGame } from './host-game.js';
import { parseCsv } from './csv-import.js';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const KEY = 'rahoot-key';
const GAME = 'rahoot-host-game';

export const ctx = {
  key: '',
  info: null,
  socket: null,
  game: null
};

export function toast(msg, bad = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle('bad', bad);
  toastEl.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove('show'), 3500);
}

export async function api(method, path, body) {
  const res = await fetch(`/api${path}`, {
    method,
    headers: { 'x-rahoot-key': ctx.key, ...(body ? { 'content-type': 'application/json' } : {}) },
    body: body ? JSON.stringify(body) : undefined
  });
  const data = await res.json().catch(() => ({}));
  if (res.status === 401) {
    showLogin('Please type the host password again.');
    throw new Error('Host password needed.');
  }
  if (!res.ok) throw Object.assign(new Error(data.error || 'Something went wrong.'), { errors: data.errors || [] });
  return data;
}

export function setPage(...children) {
  app.replaceChildren(...children);
  window.scrollTo(0, 0);
}

export function hostBar(...right) {
  return h(
    'header',
    { class: 'host-bar' },
    h('a', { class: 'logo', href: '#', onclick: (e) => (e.preventDefault(), showLibrary()) }, h('img', { src: '/img/rahoot.svg', alt: '' }), 'Rahoot'),
    h('div', { class: 'spacer' }),
    ...right
  );
}

export function confirmDialog(title, text, okLabel = 'OK', danger = false) {
  return new Promise((resolve) => {
    const dlg = h(
      'dialog',
      {},
      h(
        'form',
        { method: 'dialog', class: 'dialog-body' },
        h('h2', {}, title),
        text ? h('p', {}, text) : null,
        h(
          'div',
          { class: 'dialog-actions' },
          h('button', { class: 'btn btn-ghost', value: 'cancel', type: 'submit' }, 'Cancel'),
          h('button', { class: `btn ${danger ? 'btn-danger' : 'btn-primary'}`, value: 'ok', type: 'submit' }, okLabel)
        )
      )
    );
    dlg.querySelector('.btn-ghost').style.setProperty('color', 'var(--ink)');
    dlg.addEventListener('close', () => {
      resolve(dlg.returnValue === 'ok');
      dlg.remove();
    });
    document.body.append(dlg);
    dlg.showModal();
  });
}

export function download(name, text, type = 'text/csv;charset=utf-8') {
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = h('a', { href: url, download: name });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 2000);
}

// ---------- sign in ----------

function showLogin(message = '') {
  const input = h('input', { type: 'password', placeholder: 'Host password', 'aria-label': 'Host password', autocomplete: 'current-password' });
  const err = h('div', { class: 'error-text', role: 'alert' }, message);
  const form = h(
    'form',
    { class: 'card login-card' },
    h('div', { class: 'logo wordmark' }, h('img', { src: '/img/rahoot.svg', alt: '' }), 'Ra', h('b', {}, 'hoot')),
    h('p', {}, 'Type the host password to make and run quizzes. Players join from the home page instead.'),
    input,
    h('button', { class: 'btn btn-primary', type: 'submit' }, 'Sign in'),
    err,
    h('a', { href: '/', class: 'muted' }, 'I want to join a game as a player')
  );
  form.querySelector('.wordmark').style.setProperty('color', 'var(--ink)');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    ctx.key = input.value;
    if (await loadInfo()) {
      sessionStorage.setItem(KEY, ctx.key);
      start();
    } else err.textContent = 'That password is not right.';
  });
  setPage(form);
  input.focus();
}

async function loadInfo() {
  const res = await fetch('/api/info', { headers: { 'x-rahoot-key': ctx.key } });
  if (!res.ok) return false;
  ctx.info = await res.json();
  return true;
}

// ---------- library ----------

export async function showLibrary() {
  if (ctx.game) return;
  let quizzes = [];
  try {
    quizzes = await api('GET', '/quizzes');
  } catch (err) {
    toast(err.message, true);
    return;
  }

  const fileInput = h('input', { type: 'file', accept: '.json,.csv,application/json,text/csv', hidden: true });
  fileInput.addEventListener('change', () => importFile(fileInput.files[0]).finally(() => (fileInput.value = '')));

  const grid = h('div', { class: 'quiz-grid' });
  for (const q of quizzes) grid.append(quizCard(q));

  const content = h(
    'main',
    { class: 'host-content' },
    h(
      'div',
      { class: 'library-head' },
      h('h1', {}, 'Your quizzes'),
      h('button', { class: 'btn btn-ghost', type: 'button', onclick: showImportHelp }, 'Import…'),
      h('button', { class: 'btn btn-primary', type: 'button', onclick: () => openEditor(null) }, '+ New quiz'),
      fileInput
    ),
    quizzes.length
      ? grid
      : h(
          'div',
          { class: 'empty' },
          h('img', { src: '/img/rahoot.svg', alt: '' }),
          h('h2', {}, 'No quizzes yet'),
          h('p', {}, 'Make your first quiz, or import one from a JSON or CSV file.')
        )
  );
  setPage(
    hostBar(h('a', { class: 'btn btn-ghost btn-small', href: '/', target: '_blank', rel: 'noopener' }, 'Player page ↗')),
    content
  );

  function showImportHelp() {
    const dlg = h(
      'dialog',
      {},
      h(
        'form',
        { method: 'dialog', class: 'dialog-body' },
        h('h2', {}, 'Import a quiz'),
        h('p', {}, 'Choose a Rahoot quiz file (.json, from Export) or a spreadsheet saved as CSV.'),
        h(
          'div',
          { class: 'help-box' },
          h('strong', {}, 'CSV layout'),
          h('p', {}, 'One question per row. Columns: ', h('code', {}, 'question, answer 1, answer 2, answer 3, answer 4, correct, time, type, points'), '.'),
          h('p', {}, h('code', {}, 'correct'), ' is the answer number (1–4); several correct answers as ', h('code', {}, '1;3'), '. ', h('code', {}, 'time'), ' is in seconds (default 20). ', h('code', {}, 'type'), ' is quiz, truefalse or poll. ', h('code', {}, 'points'), ' is standard, double or none. A header row is optional.'),
          h('p', {}, 'Example: ', h('code', {}, 'What is 7 × 8?,54,56,58,64,2,20'))
        ),
        h(
          'div',
          { class: 'dialog-actions' },
          h('button', { class: 'btn btn-ghost', value: 'cancel' }, 'Cancel'),
          h('button', { class: 'btn btn-primary', value: 'ok' }, 'Choose file…')
        )
      )
    );
    dlg.querySelector('.btn-ghost').style.setProperty('color', 'var(--ink)');
    dlg.addEventListener('close', () => {
      if (dlg.returnValue === 'ok') fileInput.click();
      dlg.remove();
    });
    document.body.append(dlg);
    dlg.showModal();
  }
}

function quizCard(q) {
  const cover = h('div', { class: 'cover' }, q.cover ? h('img', { src: q.cover, alt: '' }) : h('img', { class: 'mascot', src: '/img/rahoot.svg', alt: '' }), h('span', { class: 'count' }, `${q.questionCount} Q`));
  return h(
    'article',
    { class: 'card quiz-card' },
    cover,
    h(
      'div',
      { class: 'body' },
      h('h3', {}, q.title),
      h('p', {}, q.description || ' '),
      h(
        'div',
        { class: 'actions' },
        h('button', { class: 'btn btn-primary btn-small', type: 'button', onclick: () => hostQuiz(q) }, '▶ Host'),
        h('button', { class: 'btn btn-dark btn-small', type: 'button', onclick: () => openEditor(q.id) }, 'Edit'),
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => duplicateQuiz(q.id) }, 'Duplicate'),
        h('button', { class: 'btn btn-small', type: 'button', onclick: () => exportQuiz(q.id) }, 'Export'),
        h('button', { class: 'btn btn-small', type: 'button', 'aria-label': `Delete ${q.title}`, onclick: () => deleteQuiz(q) }, 'Delete')
      )
    )
  );
}

async function duplicateQuiz(id) {
  try {
    const quiz = await api('GET', `/quizzes/${id}`);
    await api('POST', '/quizzes', { ...quiz, id: undefined, title: `${quiz.title} (copy)`.slice(0, 120) });
    toast('Quiz duplicated.');
    showLibrary();
  } catch (err) {
    toast(err.message, true);
  }
}

async function exportQuiz(id) {
  try {
    const quiz = await api('GET', `/quizzes/${id}`);
    const safe = quiz.title.replace(/[\\/:*?"<>|]/g, '_').slice(0, 80) || 'quiz';
    download(`${safe}.rahoot.json`, JSON.stringify({ rahoot: 1, quiz }, null, 2), 'application/json');
  } catch (err) {
    toast(err.message, true);
  }
}

async function deleteQuiz(q) {
  if (!(await confirmDialog(`Delete “${q.title}”?`, 'This cannot be undone. Export it first if you might want it back.', 'Delete', true))) return;
  try {
    await api('DELETE', `/quizzes/${q.id}`);
    toast('Quiz deleted.');
    showLibrary();
  } catch (err) {
    toast(err.message, true);
  }
}

async function importFile(file) {
  if (!file) return;
  try {
    const text = await file.text();
    let quiz;
    if (/\.csv$/i.test(file.name) || (!text.trim().startsWith('{') && !text.trim().startsWith('['))) {
      quiz = { title: file.name.replace(/\.csv$/i, ''), description: '', questions: parseCsv(text) };
    } else {
      const data = JSON.parse(text);
      quiz = data && data.quiz ? data.quiz : data;
    }
    const saved = await api('POST', '/quizzes', { ...quiz, id: undefined });
    toast(`Imported “${saved.title}” with ${saved.questions.length} questions.`);
    showLibrary();
  } catch (err) {
    toast(err.errors && err.errors.length ? `Could not import: ${err.errors[0]}` : `Could not import: ${err.message}`, true);
  }
}

// ---------- hosting ----------

export function hostQuiz(q) {
  const shuffleQ = h('input', { type: 'checkbox' });
  const shuffleA = h('input', { type: 'checkbox' });
  const dlg = h(
    'dialog',
    {},
    h(
      'form',
      { method: 'dialog', class: 'dialog-body' },
      h('h2', {}, `Host “${q.title}”`),
      h('p', {}, `${q.questionCount} questions. Players join on their phones with a game PIN.`),
      h('label', { class: 'check' }, shuffleQ, 'Shuffle the question order'),
      h('label', { class: 'check' }, shuffleA, 'Shuffle the answers in each question'),
      h(
        'div',
        { class: 'dialog-actions' },
        h('button', { class: 'btn btn-ghost', value: 'cancel' }, 'Cancel'),
        h('button', { class: 'btn btn-primary', value: 'ok' }, 'Open the lobby')
      )
    )
  );
  dlg.querySelector('.btn-ghost').style.setProperty('color', 'var(--ink)');
  dlg.addEventListener('close', async () => {
    dlg.remove();
    if (dlg.returnValue !== 'ok') return;
    const res = await emit('host:create', { quizId: q.id, options: { shuffleQuestions: shuffleQ.checked, shuffleAnswers: shuffleA.checked } });
    if (res.error) return toast(res.error, true);
    sessionStorage.setItem(GAME, JSON.stringify({ pin: res.pin, hostToken: res.hostToken, quizId: q.id }));
    // The server sends the lobby state right away; HostGame picks it up.
  });
  document.body.append(dlg);
  dlg.showModal();
}

export function emit(event, payload = {}) {
  return new Promise((resolve) => {
    if (!ctx.socket || !ctx.socket.connected) return resolve({ error: 'Not connected to the Rahoot server.' });
    ctx.socket.timeout(8000).emit(event, payload, (err, res) => resolve(err ? { error: 'The server did not answer.' } : res || {}));
  });
}

export function leaveGame() {
  sessionStorage.removeItem(GAME);
  if (ctx.game) ctx.game.dispose();
  ctx.game = null;
  showLibrary();
}

export function savedGame() {
  try {
    return JSON.parse(sessionStorage.getItem(GAME));
  } catch {
    return null;
  }
}

function connectSocket() {
  const socket = window.io({ auth: { key: ctx.key }, transports: ['websocket', 'polling'], tryAllTransports: true });
  ctx.socket = socket;
  let first = true;
  socket.on('connect', async () => {
    const saved = savedGame();
    if (saved) {
      const res = await emit('host:resume', saved);
      if (res.error) {
        sessionStorage.removeItem(GAME);
        if (ctx.game) {
          ctx.game.dispose();
          ctx.game = null;
        }
        toast('The game you were hosting has ended.', true);
        showLibrary();
      }
    } else if (first) showLibrary();
    first = false;
  });
  socket.on('host:state', (state) => {
    if (!ctx.game) ctx.game = new HostGame();
    ctx.game.onState(state);
  });
  socket.on('host:players', (data) => ctx.game && ctx.game.onPlayers(data));
  socket.on('host:answered', (data) => ctx.game && ctx.game.onAnswered(data));
  socket.on('host:replaced', () => {
    if (ctx.game) ctx.game.dispose();
    ctx.game = null;
    setPage(
      hostBar(),
      h(
        'main',
        { class: 'host-content empty' },
        h('img', { src: '/img/rahoot.svg', alt: '' }),
        h('h2', {}, 'This game is now open in another window'),
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => emit('host:resume', savedGame()) }, 'Host it here instead'),
        ' ',
        h('button', { class: 'btn btn-ghost', type: 'button', onclick: leaveGame }, 'Back to my quizzes')
      )
    );
  });
  socket.on('connect_error', (err) => {
    if (/password/i.test(err.message)) showLogin();
  });
}

function start() {
  connectSocket();
}

async function boot() {
  const m = location.hash.match(/key=([^&]+)/);
  if (m) {
    sessionStorage.setItem(KEY, decodeURIComponent(m[1]));
    history.replaceState(null, '', location.pathname);
  }
  ctx.key = sessionStorage.getItem(KEY) || '';
  if (await loadInfo()) start();
  else showLogin();
}

boot();
