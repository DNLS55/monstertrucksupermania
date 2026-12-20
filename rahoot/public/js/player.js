// The player's phone: join with a PIN and nickname, then answer, see results and your rank.

import { h, svgNode, avatarSvg, shapeSvg, SHAPE_NAMES, AVATARS, ordinal, formatScore, countdown, pointsLabel } from './common.js';

const app = document.getElementById('app');
const toastEl = document.getElementById('toast');
const SEAT_KEY = 'rahoot-seat';

let socket;
let view = null; // last state from the server
let stopTimer = () => {};
let pendingPin = null;
let pendingTitle = '';
let sending = false;

function toast(msg, bad = false) {
  toastEl.textContent = msg;
  toastEl.classList.toggle('bad', bad);
  toastEl.classList.add('show');
  clearTimeout(toast.t);
  toast.t = setTimeout(() => toastEl.classList.remove('show'), 3200);
}

const seat = {
  get() {
    try {
      return JSON.parse(localStorage.getItem(SEAT_KEY));
    } catch {
      return null;
    }
  },
  set(v) {
    localStorage.setItem(SEAT_KEY, JSON.stringify(v));
  },
  clear() {
    localStorage.removeItem(SEAT_KEY);
  }
};

function emit(event, payload) {
  return new Promise((resolve) => {
    if (!socket.connected) return resolve({ error: 'Not connected. Check your Wi-Fi.' });
    socket.timeout(8000).emit(event, payload, (err, res) => resolve(err ? { error: 'The game did not answer. Try again.' } : res || {}));
  });
}

function mascot(cls = 'hero-bunny') {
  return h('img', { class: cls, src: '/img/rahoot.svg', alt: '' });
}

function setScreen(...children) {
  stopTimer();
  app.replaceChildren(...children);
}

// ---------- join ----------

function showPinScreen(prefill = '', error = '') {
  view = null;
  const input = h('input', {
    inputmode: 'numeric',
    autocomplete: 'off',
    placeholder: 'Game PIN',
    'aria-label': 'Game PIN',
    maxlength: '7',
    value: prefill
  });
  const err = h('div', { class: 'error-text', role: 'alert' }, error);
  const btn = h('button', { class: 'btn btn-dark', type: 'submit' }, 'Enter');
  const form = h('form', { class: 'card join-card', novalidate: true }, input, btn, err);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const pin = input.value.replace(/\D/g, '');
    if (pin.length !== 6) {
      err.textContent = 'The PIN has 6 digits.';
      return;
    }
    btn.disabled = true;
    const res = await emit('player:check', { pin });
    btn.disabled = false;
    if (res.error) {
      err.textContent = res.error;
      return;
    }
    pendingPin = pin;
    pendingTitle = res.quizTitle || '';
    showNameScreen();
  });
  setScreen(
    h('main', { class: 'player-main' }, mascot(), h('div', { class: 'wordmark' }, 'Ra', h('b', {}, 'hoot')), form),
    h('div', { class: 'player-bottom' }, 'Hop in! Type the PIN on the big screen.')
  );
  if (!prefill) input.focus();
}

function showNameScreen(error = '') {
  const input = h('input', { placeholder: 'Nickname', 'aria-label': 'Nickname', maxlength: '20', autocomplete: 'nickname', autocapitalize: 'words' });
  const err = h('div', { class: 'error-text', role: 'alert' }, error);
  const btn = h('button', { class: 'btn btn-dark', type: 'submit' }, 'OK, go!');
  const form = h('form', { class: 'card join-card', novalidate: true }, input, btn, err);
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const name = input.value.trim();
    if (!name) {
      err.textContent = 'Type a nickname.';
      return;
    }
    btn.disabled = true;
    const res = await emit('player:join', { pin: pendingPin, name });
    btn.disabled = false;
    if (res.error) {
      err.textContent = res.error;
      return;
    }
    seat.set({ pin: res.pin, token: res.token });
  });
  setScreen(
    h('main', { class: 'player-main' }, mascot(), pendingTitle ? h('div', { class: 'sub-msg' }, pendingTitle) : null, form),
    h('div', { class: 'player-bottom' }, `PIN ${pendingPin}`)
  );
  input.focus();
}

// ---------- in game ----------

function topBar(s) {
  return h(
    'header',
    { class: 'player-top' },
    h('div', { class: 'who' }, h('div', { class: 'mini', html: avatarSvg(s.avatar) }), h('span', {}, s.name)),
    h('div', { class: 'score' }, formatScore(s.score))
  );
}

function bottomBar(s) {
  const left = s.index >= 0 && s.phase !== 'lobby' && s.phase !== 'podium' ? `Question ${s.index + 1} of ${s.total}` : `PIN ${s.pin}`;
  return h('footer', { class: 'player-bottom' }, left);
}

function renderLobby(s) {
  const me = h('div', { class: 'me-avatar', html: avatarSvg(s.avatar) });
  const picker = h(
    'div',
    { class: 'avatar-picker', role: 'group', 'aria-label': 'Choose your bunny' },
    AVATARS.map((a, i) =>
      h('button', {
        type: 'button',
        'aria-label': a.name,
        'aria-pressed': String(i === s.avatar),
        html: avatarSvg(i),
        onclick: () => emit('player:avatar', { avatar: i })
      })
    )
  );
  return [
    h('div', { class: 'big-msg' }, "You're in!"),
    me,
    h('div', { class: 'sub-msg' }, 'See your name on the big screen?'),
    picker,
    h('div', { class: 'muted' }, 'Pick a bunny while you wait.')
  ];
}

function renderIntro(s) {
  const label = pointsLabel(s.question && s.question.points);
  return [
    h('div', { class: 'sub-msg' }, `Question ${s.index + 1}`),
    h('div', { class: 'big-msg' }, 'Get ready…'),
    label ? h('span', { class: 'tag' }, label) : null,
    svgNode(avatarSvg(s.avatar, 'spinner-bunny'))
  ];
}

function renderWaiting(s) {
  const choice = s.answered;
  return [
    h('div', { class: 'big-msg' }, 'Answer locked in!'),
    svgNode(avatarSvg(s.avatar, 'spinner-bunny')),
    choice != null ? h('div', { class: 'sub-msg' }, `You picked ${SHAPE_NAMES[choice]}: ${s.question.answers[choice].text}`) : null,
    h('div', { class: 'muted' }, 'Waiting for the others…')
  ];
}

function renderQuestion(s, main) {
  if (s.answered != null) return renderWaiting(s);
  const q = s.question;
  const timer = h('span', { class: 'timer-pill' }, '');
  const grid = h('div', { class: `answer-grid ${q.answers.length === 3 ? 'three' : q.answers.length === 2 ? 'two' : ''}` });
  q.answers.forEach((a, i) => {
    const b = h(
      'button',
      { class: `answer c${i}`, type: 'button', 'aria-label': `${SHAPE_NAMES[i]}: ${a.text}` },
      svgNode(shapeSvg(i)),
      h('span', {}, a.text)
    );
    b.addEventListener('click', () => answer(i, grid));
    grid.append(b);
  });
  queueMicrotask(() => {
    stopTimer = countdown(s.remainingMs, (secs) => {
      timer.textContent = `${secs}s`;
    });
  });
  return [h('div', { class: 'question-mini' }, q.text, ' ', timer), grid];
}

async function answer(i, grid) {
  if (sending) return;
  sending = true;
  [...grid.children].forEach((b, j) => {
    b.disabled = true;
    if (j !== i) b.classList.add('dim');
  });
  if (navigator.vibrate) navigator.vibrate(30);
  const res = await emit('player:answer', { choice: i });
  sending = false;
  if (res.error) {
    toast(res.error, true);
    if (view && view.phase === 'question') render(view);
    return;
  }
  if (view && view.phase === 'question') render({ ...view, answered: i, remainingMs: 0 });
}

function renderResult(s) {
  const r = s.result;
  let box;
  if (r.isPoll) {
    box = h(
      'div',
      { class: 'result neutral' },
      h('div', { class: 'badge', html: avatarSvg(s.avatar) }),
      h('div', { class: 'big-msg' }, r.answered ? 'Thanks for voting!' : 'You did not vote'),
      h('div', { class: 'note' }, 'Polls are just for fun – no points.')
    );
  } else if (r.correct) {
    box = h(
      'div',
      { class: 'result good' },
      h('div', { class: 'badge' }, '✓'),
      h('div', { class: 'big-msg' }, 'Correct!'),
      h('div', { class: 'points' }, `+ ${formatScore(r.points + r.bonus)}`),
      r.streak >= 2 ? h('div', { class: 'streak' }, `Answer streak ${r.streak}  (+${formatScore(r.bonus)} bonus)`) : null
    );
  } else {
    box = h(
      'div',
      { class: 'result bad' },
      h('div', { class: 'badge' }, '✕'),
      h('div', { class: 'big-msg' }, r.answered ? 'Not this time' : "Time's up"),
      r.correctAnswers.length ? h('div', { class: 'note' }, `Correct: ${r.correctAnswers.join(' / ')}`) : null,
      h('div', { class: 'note' }, 'Your streak starts again on the next one.')
    );
  }
  const rankLine = s.rank ? `You're in ${ordinal(s.rank)} place` : '';
  const ahead = r.ahead ? `${formatScore(r.ahead.gap)} points behind ${r.ahead.name}` : s.rank === 1 ? 'Top of the leaderboard!' : '';
  return [box, h('div', { class: 'sub-msg' }, rankLine), ahead ? h('div', { class: 'muted' }, ahead) : null];
}

function renderPodium(s) {
  const medal = s.rank === 1 ? '🥇' : s.rank === 2 ? '🥈' : s.rank === 3 ? '🥉' : '';
  const again = h('button', { class: 'btn btn-primary', type: 'button' }, 'Join another game');
  again.addEventListener('click', () => {
    seat.clear();
    showPinScreen();
  });
  return [
    svgNode(avatarSvg(s.avatar, 'spinner-bunny')),
    h('div', { class: 'big-msg' }, `${medal} ${ordinal(s.rank)} place`),
    h('div', { class: 'sub-msg' }, `${formatScore(s.score)} points · ${s.correct} of ${s.questionsPlayed} correct`),
    h('div', { class: 'muted' }, `${s.playerCount} players in this game`),
    again
  ];
}

function render(s) {
  view = s;
  let content;
  switch (s.phase) {
    case 'lobby':
      content = renderLobby(s);
      break;
    case 'intro':
      content = renderIntro(s);
      break;
    case 'question':
      content = renderQuestion(s);
      break;
    case 'reveal':
    case 'leaderboard':
      content = renderResult(s);
      break;
    case 'podium':
      content = renderPodium(s);
      break;
    default:
      content = [h('div', { class: 'big-msg' }, 'Look at the big screen')];
  }
  setScreen(topBar(s), h('main', { class: 'player-main' }, content), bottomBar(s));
}

function showMessage(title, detail) {
  seat.clear();
  const btn = h('button', { class: 'btn btn-primary', type: 'button', onclick: () => showPinScreen() }, 'Join a game');
  setScreen(h('main', { class: 'player-main' }, mascot(), h('div', { class: 'big-msg' }, title), detail ? h('div', { class: 'sub-msg' }, detail) : null, btn));
}

// ---------- connection ----------

function connect() {
  socket = window.io({ transports: ['websocket', 'polling'], tryAllTransports: true });
  socket.on('connect', async () => {
    const saved = seat.get();
    if (saved && saved.pin && saved.token) {
      const res = await emit('player:rejoin', saved);
      if (res.error) {
        seat.clear();
        if (!view) showPinScreen(new URLSearchParams(location.search).get('pin') || '');
        else showMessage('That game has ended', res.error);
      }
    } else if (!app.querySelector('form')) {
      showPinScreen(new URLSearchParams(location.search).get('pin') || '');
    }
  });
  socket.on('disconnect', () => {
    if (view) toast('Connection lost – reconnecting…', true);
  });
  socket.on('state', (s) => {
    const prev = view && view.phase;
    render(s);
    if (prev && prev !== s.phase && s.phase === 'question' && navigator.vibrate) navigator.vibrate([40, 40, 40]);
  });
  socket.on('player:removed', ({ kicked }) => showMessage(kicked ? 'The host removed you from the game' : 'You left the game'));
  socket.on('player:replaced', () => {
    view = null;
    setScreen(h('main', { class: 'player-main' }, mascot(), h('div', { class: 'big-msg' }, 'You opened this game somewhere else'), h('div', { class: 'sub-msg' }, 'Keep playing in the other tab or device.')));
  });
  socket.on('game:closed', ({ message }) => showMessage('The game has ended', message));
}

function boot() {
  const prefill = new URLSearchParams(location.search).get('pin') || '';
  const saved = seat.get();
  if (saved && prefill && saved.pin !== prefill) seat.clear();
  setScreen(h('main', { class: 'player-main' }, mascot(), h('div', { class: 'sub-msg' }, 'Connecting…')));
  if (!window.io) {
    showMessage('Could not reach the game', 'Make sure you are on the same Wi-Fi as the host.');
    return;
  }
  connect();
}

boot();
