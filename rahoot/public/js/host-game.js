// The big screen while a game runs: lobby, question, reveal, leaderboard and podium.

import { h, svgNode, avatarSvg, shapeSvg, SHAPE_NAMES, ordinal, formatPin, formatScore, countdown, pointsLabel, typeLabel } from './common.js';
import { ctx, emit, toast, setPage, confirmDialog, leaveGame, savedGame, download } from './host.js';
import { Sound } from './sound.js';

const JOIN_KEY = 'rahoot-join-url';

function joinChoices() {
  const info = ctx.info || {};
  if (info.publicUrl) return [info.publicUrl];
  const loopback = ['localhost', '127.0.0.1', '[::1]', '::1'].includes(location.hostname);
  if (!loopback) return [location.origin];
  return info.lanUrls && info.lanUrls.length ? info.lanUrls : [location.origin];
}

export class HostGame {
  constructor() {
    this.sound = new Sound();
    this.state = null;
    this.players = [];
    this.stopTimer = () => {};
    this.timeouts = [];
    this.qrUrl = null;
    this.choices = joinChoices();
    const saved = sessionStorage.getItem(JOIN_KEY);
    this.joinUrl = this.choices.includes(saved) ? saved : this.choices[0];
    this.onKey = (e) => this.key(e);
    window.addEventListener('keydown', this.onKey);
  }

  dispose() {
    this.clear();
    this.sound.stopLoop();
    window.removeEventListener('keydown', this.onKey);
    stopConfetti();
    if (this.qrUrl) URL.revokeObjectURL(this.qrUrl);
  }

  clear() {
    this.stopTimer();
    this.stopTimer = () => {};
    this.timeouts.forEach(clearTimeout);
    this.timeouts = [];
  }

  later(fn, ms) {
    this.timeouts.push(setTimeout(fn, ms));
  }

  key(e) {
    if (e.target.closest('input, textarea, select, dialog')) return;
    if (e.key === 'm' || e.key === 'M') this.toggleMute();
    else if (e.key === 'f' || e.key === 'F') this.toggleFullscreen();
    else if ((e.key === ' ' || e.key === 'Enter' || e.key === 'ArrowRight') && !e.target.closest('button')) {
      e.preventDefault();
      if (this.state && this.state.phase !== 'podium') this.next();
    }
  }

  async next() {
    const res = await emit('host:next');
    if (res.error) toast(res.error, true);
  }

  toggleMute() {
    this.sound.setMuted(!this.sound.muted);
    const b = document.getElementById('mute-btn');
    if (b) b.textContent = this.sound.muted ? '🔇' : '🔊';
    if (!this.sound.muted && this.state) this.musicFor(this.state.phase);
  }

  toggleFullscreen() {
    if (document.fullscreenElement) document.exitFullscreen();
    else document.documentElement.requestFullscreen().catch(() => {});
  }

  musicFor(phase) {
    if (phase === 'lobby') this.sound.startLoop('lobby');
    else if (phase === 'question') this.sound.startLoop('think');
    else this.sound.stopLoop();
  }

  onState(s) {
    const prev = this.state ? this.state.phase : null;
    this.state = s;
    this.clear();
    if (prev !== s.phase) this.musicFor(s.phase);
    switch (s.phase) {
      case 'lobby':
        return this.renderLobby();
      case 'intro':
        return this.renderIntro();
      case 'question':
        return this.renderQuestion();
      case 'reveal':
        if (prev === 'question') this.sound.play('reveal');
        return this.renderReveal();
      case 'leaderboard':
        this.sound.play('leaderboard');
        return this.renderLeaderboard();
      case 'podium':
        return this.renderPodium(prev !== 'podium');
      default:
    }
  }

  onPlayers({ players, answeredCount }) {
    const before = this.players.length;
    this.players = players;
    const count = document.getElementById('player-count');
    if (count) count.textContent = `${players.length} ${players.length === 1 ? 'player' : 'players'}`;
    if (this.state && this.state.phase === 'lobby') {
      if (players.length > before) this.sound.play('join');
      this.fillCloud();
    }
    if (answeredCount != null) this.onAnswered({ answeredCount, playerCount: players.length });
  }

  onAnswered({ answeredCount }) {
    const n = document.getElementById('answered-n');
    if (n) {
      n.textContent = String(answeredCount);
      this.sound.play('answer');
    }
  }

  // ---------- frame ----------

  frame(main, foot = []) {
    const s = this.state;
    const muteBtn = h('button', { id: 'mute-btn', class: 'btn btn-ghost btn-icon', type: 'button', title: 'Music and sound (M)', onclick: () => this.toggleMute() }, this.sound.muted ? '🔇' : '🔊');
    const fsBtn = h('button', { class: 'btn btn-ghost btn-icon', type: 'button', title: 'Full screen (F)', onclick: () => this.toggleFullscreen() }, '⛶');
    const endBtn =
      s.phase === 'podium'
        ? null
        : h('button', { class: 'btn btn-ghost btn-small', type: 'button', onclick: () => this.end() }, s.phase === 'lobby' ? 'Cancel game' : 'End game');
    const bar = h(
      'header',
      { class: 'stage-bar' },
      h('img', { src: '/img/rahoot.svg', alt: '', width: '34', height: '34' }),
      h('div', { class: 'title' }, s.quizTitle),
      s.index >= 0 && s.phase !== 'podium' ? h('span', { class: 'pill' }, `${s.index + 1} / ${s.total}`) : null,
      h('span', { class: 'pill' }, `PIN ${formatPin(s.pin)}`),
      h('span', { class: 'pill', id: 'player-count' }, `${s.playerCount} ${s.playerCount === 1 ? 'player' : 'players'}`),
      muteBtn,
      fsBtn,
      endBtn
    );
    setPage(h('div', { class: 'stage' }, bar, h('main', { class: 'stage-main' }, main), h('footer', { class: 'stage-foot' }, foot)));
  }

  nextButton(label, disabled = false) {
    return h('button', { class: 'btn btn-primary btn-big', type: 'button', id: 'next-btn', disabled, onclick: () => this.next() }, label);
  }

  async end() {
    const lobby = this.state.phase === 'lobby';
    const ok = await confirmDialog(
      lobby ? 'Cancel this game?' : 'End the game now?',
      lobby ? 'Players in the lobby will be sent back to the join screen.' : 'Everyone goes straight to the final results.',
      lobby ? 'Cancel game' : 'End game',
      true
    );
    if (!ok) return;
    const res = await emit('host:end');
    if (res.error) toast(res.error, true);
    else if (res.closed) leaveGame();
  }

  // ---------- lobby ----------

  renderLobby() {
    const s = this.state;
    const qrImg = h('img', { alt: 'QR code to join' });
    const urlEl = h('div', { class: 'url' }, this.joinUrl.replace(/^https?:\/\//, ''));
    const loadQr = async () => {
      try {
        const res = await fetch(`/api/qr?text=${encodeURIComponent(`${this.joinUrl}/?pin=${s.pin}`)}`, { headers: { 'x-rahoot-key': ctx.key } });
        if (!res.ok) return;
        if (this.qrUrl) URL.revokeObjectURL(this.qrUrl);
        this.qrUrl = URL.createObjectURL(await res.blob());
        qrImg.src = this.qrUrl;
      } catch {
        // The QR code is a convenience; the URL and PIN are on screen anyway.
      }
    };
    loadQr();

    let picker = null;
    if (this.choices.length > 1) {
      picker = h('select', { 'aria-label': 'Network address for players' }, this.choices.map((u) => h('option', { value: u, selected: u === this.joinUrl }, u.replace(/^https?:\/\//, ''))));
      picker.addEventListener('change', () => {
        this.joinUrl = picker.value;
        sessionStorage.setItem(JOIN_KEY, this.joinUrl);
        urlEl.textContent = this.joinUrl.replace(/^https?:\/\//, '');
        loadQr();
      });
    }
    const loopbackOnly = /^https?:\/\/(127\.0\.0\.1|localhost)/.test(this.joinUrl);

    const lockBtn = h(
      'button',
      { class: 'btn btn-ghost', type: 'button', onclick: () => emit('host:lock', { locked: !s.locked }) },
      s.locked ? '🔒 Locked – unlock' : '🔓 Lock the game'
    );

    this.cloud = h('div', { class: 'player-cloud', 'aria-live': 'polite' });
    this.fillCloud();
    this.startBtn = this.nextButton('Start', this.players.length === 0);

    this.frame(
      [
        h(
          'div',
          { class: 'lobby' },
          h(
            'div',
            { class: 'card join-panel' },
            h(
              'div',
              {},
              h('div', { class: 'how' }, 'Join on your phone at'),
              urlEl,
              picker,
              loopbackOnly ? h('div', { class: 'error-text' }, 'This computer is not on a network, so phones cannot reach it yet.') : null,
              h('div', { class: 'pin-label' }, 'Game PIN'),
              h('div', { class: 'pin' }, formatPin(s.pin))
            ),
            h('div', { class: 'qr' }, qrImg)
          ),
          h('img', { class: 'lobby-mascot', src: '/img/rahoot.svg', alt: '' })
        ),
        h('div', { class: 'lobby-count' }, h('div', { class: 'n', id: 'lobby-n' }, String(this.players.length)), h('div', { class: 'muted' }, s.locked ? 'The game is locked – nobody new can join.' : 'Click a name to remove that player.'), lockBtn),
        this.cloud
      ],
      [this.startBtn]
    );
  }

  fillCloud() {
    if (!this.cloud) return;
    const n = document.getElementById('lobby-n');
    if (n) n.textContent = String(this.players.length);
    if (this.startBtn) this.startBtn.disabled = this.players.length === 0;
    if (!this.players.length) {
      this.cloud.replaceChildren(h('div', { class: 'waiting-note' }, 'Waiting for bunnies to hop in…'));
      return;
    }
    const existing = new Map([...this.cloud.querySelectorAll('.chip')].map((c) => [c.dataset.id, c]));
    const chips = this.players.map((p) => {
      let chip = existing.get(p.id);
      if (!chip || chip.dataset.avatar !== String(p.avatar)) {
        chip = h(
          'button',
          {
            type: 'button',
            class: 'chip kickable',
            dataset: { id: p.id, avatar: String(p.avatar) },
            title: `Remove ${p.name}`,
            onclick: async () => {
              if (await confirmDialog(`Remove ${p.name}?`, 'They will not be able to rejoin with this device.', 'Remove', true)) emit('host:kick', { playerId: p.id });
            }
          },
          h('span', { class: 'mini', html: avatarSvg(p.avatar) }),
          p.name
        );
      }
      chip.classList.toggle('offline', !p.connected);
      return chip;
    });
    this.cloud.replaceChildren(...chips);
  }

  // ---------- question ----------

  questionCard() {
    return h('div', { class: 'card q-text' }, this.state.question.text);
  }

  renderIntro() {
    const s = this.state;
    const q = s.question;
    const bar = h('div');
    const tags = [typeLabel(q.type), pointsLabel(q.points)].filter(Boolean);
    this.frame(
      h(
        'div',
        { class: 'intro' },
        h('div', { class: 'counter' }, `Question ${s.index + 1} of ${s.total}`),
        h('div', {}, tags.map((t) => h('span', { class: 'tag' }, t)).reduce((a, t) => (a.length ? [...a, ' ', t] : [t]), [])),
        this.questionCard(),
        h('div', { class: 'intro-bar', style: null }, bar)
      ),
      [this.nextButton('Skip')]
    );
    const wrap = bar.parentElement;
    wrap.style.setProperty('width', 'min(600px, 90%)');
    bar.style.setProperty('transition', `width ${s.introMs}ms linear`);
    requestAnimationFrame(() => requestAnimationFrame(() => bar.style.setProperty('width', '100%')));
  }

  answerTiles(reveal) {
    const s = this.state;
    const isPoll = s.question.type === 'poll';
    return h(
      'div',
      { class: 'host-answers' },
      s.question.answers.map((a, i) => {
        const right = reveal && !isPoll && s.correct.includes(i);
        const wrong = reveal && !isPoll && !right;
        return h(
          'div',
          { class: `host-answer c${i}${right ? ' right' : ''}${wrong ? ' wrong' : ''}` },
          svgNode(shapeSvg(i)),
          h('span', { class: 'text' }, a.text),
          right ? h('span', { class: 'tick', 'aria-label': 'correct' }, '✓') : wrong ? h('span', { class: 'tick', 'aria-label': 'wrong' }, '✕') : null
        );
      })
    );
  }

  media() {
    const q = this.state.question;
    return h('div', { class: 'q-media' }, q.image ? h('img', { src: q.image, alt: '' }) : h('img', { class: 'mascot', src: '/img/rahoot.svg', alt: '' }));
  }

  renderQuestion() {
    const s = this.state;
    const timer = h('div', { class: 'timer' }, h('span', {}, ''));
    const answered = h('div', { class: 'answered-box' }, h('span', { class: 'n', id: 'answered-n' }, String(s.answeredCount)), 'answers');
    this.frame(
      [this.questionCard(), h('div', { class: 'q-middle' }, timer, this.media(), answered), this.answerTiles(false)],
      [this.nextButton('Skip')]
    );
    const label = timer.querySelector('span');
    this.stopTimer = countdown(s.remainingMs, (secs, left) => {
      label.textContent = String(secs);
      timer.style.setProperty('--p', String(left / s.durationMs));
      timer.classList.toggle('hurry', secs <= 5 && secs > 0);
      if (secs <= 5 && secs > 0) this.sound.play('tick');
      if (secs === 0) {
        this.sound.stopLoop();
        this.sound.play('timeup');
      }
    });
    // Smooth ring between whole seconds.
    const ring = () => {
      if (!timer.isConnected) return;
      const left = Math.max(0, s.remainingMs - (performance.now() - started));
      timer.style.setProperty('--p', String(left / s.durationMs));
      if (left > 0) requestAnimationFrame(ring);
    };
    const started = performance.now();
    requestAnimationFrame(ring);
  }

  renderReveal() {
    const s = this.state;
    const isPoll = s.question.type === 'poll';
    const max = Math.max(1, ...s.counts);
    const cols = [];
    const bars = h(
      'div',
      { class: 'bars' },
      s.counts.map((n, i) => {
        const col = h('div', { class: 'col' });
        cols.push([col, n]);
        const right = !isPoll && s.correct.includes(i);
        return h(
          'div',
          { class: `bar c${i}${!isPoll && !right ? ' wrong' : ''}`, 'aria-label': `${SHAPE_NAMES[i]}: ${n}` },
          h('div', { class: 'cnt' }, right ? '✓ ' : '', String(n)),
          col,
          h('div', { class: 'foot', html: shapeSvg(i) })
        );
      })
    );
    this.frame(
      [this.questionCard(), bars, this.answerTiles(true)],
      [h('span', { class: 'muted' }, `${s.answeredCount} of ${s.playerCount} answered`), this.nextButton(s.isLast ? 'Final results' : 'Leaderboard')]
    );
    requestAnimationFrame(() => requestAnimationFrame(() => cols.forEach(([c, n]) => c.style.setProperty('height', `${Math.max(3, (n / max) * 100)}%`))));
  }

  // ---------- leaderboard ----------

  renderLeaderboard() {
    const s = this.state;
    const list = h('div', { class: 'lb-list' });
    s.top.forEach((p, i) => {
      const moved = p.prevRank && p.rank ? p.prevRank - p.rank : 0;
      const scoreEl = h('span', {}, formatScore(p.score - p.gained));
      const row = h(
        'div',
        { class: 'lb-row' },
        h('span', { class: 'rk' }, String(p.rank)),
        h('span', { class: 'mini', html: avatarSvg(p.avatar) }),
        h('span', { class: 'nm' }, p.name, p.streak >= 3 ? ` 🔥${p.streak}` : ''),
        h('span', { class: `move ${moved > 0 ? 'up' : moved < 0 ? 'down' : ''}` }, moved > 0 ? `▲${moved}` : moved < 0 ? `▼${-moved}` : ''),
        p.gained ? h('span', { class: 'gain' }, `+${formatScore(p.gained)}`) : null,
        scoreEl
      );
      row.animate([{ transform: 'translateX(-40px)', opacity: 0 }, { transform: 'none', opacity: 1 }], { duration: 400, delay: i * 120, fill: 'backwards', easing: 'cubic-bezier(.2,1.3,.4,1)' });
      list.append(row);
      this.countUp(scoreEl, p.score - p.gained, p.score, 900 + i * 120);
    });
    this.frame(
      h('div', { class: 'leaderboard' }, h('h2', {}, h('img', { src: '/img/rahoot.svg', alt: '', width: '56', height: '56' }), 'Leaderboard'), list),
      [this.nextButton('Next question')]
    );
  }

  countUp(el, from, to, ms) {
    if (from === to) return;
    const t0 = performance.now();
    const step = () => {
      if (!el.isConnected) return;
      const k = Math.min(1, (performance.now() - t0) / ms);
      el.textContent = formatScore(Math.round(from + (to - from) * (1 - Math.pow(1 - k, 3))));
      if (k < 1) requestAnimationFrame(step);
    };
    requestAnimationFrame(step);
  }

  // ---------- podium ----------

  renderPodium(fresh) {
    const s = this.state;
    const top = [1, 2, 3].map((place) => s.standings[place - 1] || null);
    const step = (p, cls, place) =>
      p
        ? h(
            'div',
            { class: `step ${cls}` },
            h('div', { class: 'who', html: avatarSvg(p.avatar) }),
            h('div', { class: 'nm' }, p.name),
            h('div', { class: 'block' }, h('div', { class: 'place' }, ordinal(place)), h('div', { class: 'pts' }, formatScore(p.score)), h('div', { class: 'pts muted' }, `${p.correct} of ${s.questionsPlayed} correct`))
          )
        : h('div', { class: `step ${cls} empty-step` });
    const second = step(top[1], 'second', top[1] ? top[1].rank : 2);
    const first = step(top[0], 'first', top[0] ? top[0].rank : 1);
    const third = step(top[2], 'third', top[2] ? top[2].rank : 3);
    const rest = s.standings.slice(3).map((p) => h('span', { class: 'chip' }, h('span', { class: 'mini', html: avatarSvg(p.avatar) }), `${ordinal(p.rank)} ${p.name} · ${formatScore(p.score)}`));

    const saved = savedGame();
    this.frame(
      h('div', { class: 'podium-wrap' }, h('div', { class: 'podium' }, second, first, third), rest.length ? h('div', { class: 'podium-rest' }, rest) : null),
      [
        h('button', { class: 'btn', type: 'button', onclick: () => download(s.report.fileName, s.report.csv) }, '⬇ Download results (CSV)'),
        saved && saved.quizId
          ? h(
              'button',
              {
                class: 'btn btn-ghost',
                type: 'button',
                onclick: async () => {
                  const res = await emit('host:create', { quizId: saved.quizId, options: {} });
                  if (res.error) return toast(res.error, true);
                  sessionStorage.setItem('rahoot-host-game', JSON.stringify({ pin: res.pin, hostToken: res.hostToken, quizId: saved.quizId }));
                }
              },
              'Play again'
            )
          : null,
        h('button', { class: 'btn btn-primary', type: 'button', onclick: () => leaveGame() }, 'Back to my quizzes')
      ]
    );

    const reveal = (el, ms, sound) =>
      this.later(() => {
        el.classList.add('show');
        if (sound) this.sound.play(sound);
      }, ms);
    if (!fresh) {
      [third, second, first].forEach((el) => el.classList.add('show'));
      return;
    }
    this.sound.play('drumroll');
    reveal(third, 1200, 'answer');
    reveal(second, 2300, 'answer');
    reveal(first, 3600, 'fanfare');
    this.later(() => startConfetti(), 3700);
  }
}

// ---------- confetti ----------

let confettiRaf = 0;
function startConfetti(duration = 6000) {
  const canvas = document.getElementById('confetti');
  if (!canvas || matchMedia('(prefers-reduced-motion: reduce)').matches) return;
  canvas.hidden = false;
  const g = canvas.getContext('2d');
  const dpr = window.devicePixelRatio || 1;
  canvas.width = innerWidth * dpr;
  canvas.height = innerHeight * dpr;
  g.scale(dpr, dpr);
  const colours = ['#f5c84c', '#ef7d1a', '#4c6ef5', '#2fa36b', '#d6428a', '#ffffff', '#f7b6c8'];
  const bits = Array.from({ length: 180 }, () => ({
    x: Math.random() * innerWidth,
    y: -20 - Math.random() * innerHeight * 0.6,
    vx: (Math.random() - 0.5) * 2,
    vy: 2 + Math.random() * 3,
    r: Math.random() * Math.PI,
    vr: (Math.random() - 0.5) * 0.2,
    w: 6 + Math.random() * 6,
    c: colours[Math.floor(Math.random() * colours.length)]
  }));
  const t0 = performance.now();
  cancelAnimationFrame(confettiRaf);
  const draw = (t) => {
    g.clearRect(0, 0, innerWidth, innerHeight);
    for (const b of bits) {
      b.x += b.vx;
      b.y += b.vy;
      b.r += b.vr;
      b.vx += Math.sin((t + b.w * 100) / 400) * 0.03;
      g.save();
      g.translate(b.x, b.y);
      g.rotate(b.r);
      g.fillStyle = b.c;
      g.fillRect(-b.w / 2, -b.w / 4, b.w, b.w / 2);
      g.restore();
    }
    if (t - t0 < duration) confettiRaf = requestAnimationFrame(draw);
    else stopConfetti();
  };
  confettiRaf = requestAnimationFrame(draw);
}

function stopConfetti() {
  cancelAnimationFrame(confettiRaf);
  const canvas = document.getElementById('confetti');
  if (canvas) canvas.hidden = true;
}
