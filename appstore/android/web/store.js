// Family Apps – the TV screen. Talks to the app through window.Store (see MainActivity.Bridge).
// Native events arrive through window.storeEvent(type, a, b, c).
'use strict';

const S = window.Store;
const $ = (id) => document.getElementById(id);
const esc = (s) => String(s == null ? '' : s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

const st = {
  info: {},
  catalog: null,      // the parsed catalogue
  catalogUrl: '',
  checked: 0,         // when the catalogue was last fetched
  offline: '',        // last fetch error
  checking: false,
  inst: {},           // pkg -> installed info
  tv: [],             // every launchable app
  jobs: {},           // pkg -> { s: state, pct, msg }
  queue: [],          // packages waiting to install
  art: {},            // pkg -> 'B<data url>' | 'I<data url>' | ''
};
let focusEl = null, detailPkg = null, lastFocusKey = null, moved = false;

// ------------------------------------------------------------------ data

function parse(text) { try { return JSON.parse(text); } catch (e) { return null; } }
function abs(u) { try { return u ? new URL(u, st.catalogUrl).href : ''; } catch (e) { return ''; } }
function apps() { return (st.catalog && Array.isArray(st.catalog.apps)) ? st.catalog.apps.filter((a) => a && a.id && a.apk) : []; }
function picks() { return (st.catalog && Array.isArray(st.catalog.play)) ? st.catalog.play.filter((a) => a && a.id) : []; }
function appById(pkg) { return apps().find((a) => a.id === pkg); }

function readInstalled() {
  st.tv = parse(S.apps()) || [];
  st.inst = {};
  for (const a of st.tv) st.inst[a.pkg] = a;
  for (const a of apps().concat(picks())) if (!st.inst[a.id]) st.inst[a.id] = parse(S.pkg(a.id)) || { installed: false, versionCode: -1 };
  st.tv.sort((a, b) => (b.tv - a.tv) || String(a.name).localeCompare(String(b.name)));
}

function stateOf(app) {
  const i = st.inst[app.id] || {};
  if (!i.installed) return 'new';
  return (i.versionCode || 0) < (app.versionCode || 0) ? 'update' : 'ok';
}
function updates() { return apps().filter((a) => stateOf(a) === 'update'); }

// ------------------------------------------------------------------ native events

window.storeEvent = function (type, a, b, c) {
  if (type === 'catalog') {
    st.checking = false;
    if (a) {
      const cat = parse(a);
      if (cat) { st.catalog = cat; st.catalogUrl = c || st.catalogUrl; st.checked = Date.now(); st.offline = ''; }
    } else {
      st.offline = b || 'No connection';
    }
    readInstalled();
    render();
    return;
  }
  if (type === 'progress') { job(a, 'downloading', +b); return; }
  if (type === 'status') {
    const prev = st.jobs[a];
    if (b === 'done') {
      readInstalled();
      job(a, 'done');
      const app = appById(a);
      toast(`${esc(app ? app.name : a)} is ready to play`);
      next();
      render();
    } else if (b === 'error' || b === 'cancelled') {
      job(a, b, 0, c);
      if (b === 'error') toast(esc(c || 'Install failed'));
      next();
    } else job(a, b, prev ? prev.pct : 0);
  }
};

// Back from the system's confirm or uninstall screen: look again at what is installed.
window.onTvResume = function () {
  if (!S) return;
  st.info = parse(S.info()) || st.info;
  readInstalled();
  render();
  // After the confirm screen closes the install carries on for a few seconds. If no result has come
  // after 20 s (older TVs do not report a cancelled confirm), decide by the installed version.
  for (const pkg of Object.keys(st.jobs)) {
    if (st.jobs[pkg].s !== 'confirm') continue;
    job(pkg, 'installing');
    setTimeout(() => {
      if (!st.jobs[pkg] || st.jobs[pkg].s !== 'installing') return;
      readInstalled();
      const app = appById(pkg), i = st.inst[pkg];
      storeEvent('status', pkg, app && i && i.installed && i.versionCode >= app.versionCode ? 'done' : 'cancelled');
    }, 20000);
  }
};

function job(pkg, s, pct, msg) {
  st.jobs[pkg] = { s, pct: pct || 0, msg: msg || '' };
  paintStatus(pkg);
}

// ------------------------------------------------------------------ actions

function check() {
  if (st.checking) return;
  st.checking = true;
  paintHeader();
  S.fetchCatalog();
}

function install(pkg) {
  const app = appById(pkg);
  if (!app) return;
  if (!st.info.canInstall) { st.info = parse(S.info()) || st.info; }
  if (!st.info.canInstall) { toast('First allow Family Apps to install apps'); S.installSettings(); return; }
  if (st.queue.includes(pkg) || busy(pkg)) return;
  st.queue.push(pkg);
  job(pkg, 'queued');
  next();
}

function busy(pkg) { const j = st.jobs[pkg]; return !!j && ['queued', 'downloading', 'checking', 'installing', 'confirm'].includes(j.s); }

function next() {
  if (Object.keys(st.jobs).some((p) => busy(p) && st.jobs[p].s !== 'queued')) return;
  // the store itself goes last: installing it restarts this screen
  st.queue.sort((a, b) => (a === st.info.pkg) - (b === st.info.pkg));
  const pkg = st.queue.shift();
  if (!pkg) return;
  const app = appById(pkg);
  if (!app) return next();
  job(pkg, 'downloading', 0);
  if (!S.install(pkg, abs(app.apk) + '?v=' + app.versionCode, app.sha256 || '', app.size || 0)) { job(pkg, 'error', 0, 'Already busy with this app'); next(); }
}

function updateAll() { for (const a of updates()) install(a.id); }

// ------------------------------------------------------------------ drawing

function ago(t) {
  if (!t) return 'never';
  const m = Math.round((Date.now() - t) / 60000);
  return m < 1 ? 'just now' : m < 60 ? `${m} min ago` : m < 1440 ? `${Math.round(m / 60)} h ago` : `${Math.round(m / 1440)} days ago`;
}

function paintHeader() {
  let s = st.checking ? 'Checking for updates…' : `Checked ${ago(st.checked)}`;
  if (st.offline) s = `Offline – showing the saved list (${esc(st.offline)})`;
  $('status').innerHTML = `${s}<br><span style="opacity:.7">Family Apps ${esc(st.info.versionName || '')}</span>`;
}

function statusHTML(app, big) {
  const j = st.jobs[app.id], i = st.inst[app.id] || {};
  if (j && j.s !== 'done') {
    const label = { queued: 'Waiting…', downloading: `Downloading ${j.pct}%`, checking: 'Checking…', 
      confirm: 'Confirm on screen…', installing: app.id === st.info.pkg ? 'Installing… Family Apps will close – open it again' : 'Installing…', error: `<span class="b-err">⚠ ${esc(j.msg || 'Failed')}</span>`, cancelled: 'Cancelled' }[j.s] || j.s;
    const bar = (j.s === 'downloading' || j.s === 'checking' || j.s === 'installing' || j.s === 'confirm')
      ? `<div class="bar"><i style="width:${j.s === 'downloading' ? j.pct : 100}%"></i></div>` : '';
    return label + bar;
  }
  const s = stateOf(app);
  if (s === 'new') return `<span class="badge b-new">Install</span>${big ? ` &nbsp;${esc(app.versionName || '')}` : ''}`;
  if (s === 'update') return `<span class="badge b-update">Update</span> &nbsp;${esc(i.versionName || '')} → ${esc(app.versionName || '')}`;
  return `<span class="b-ok">✓ Up to date</span>${big ? ` &nbsp;${esc(i.versionName || '')}` : ''}`;
}

function artHTML(pkg, url, name) {
  const a = st.art[pkg];
  if (url) return `<img class="B" src="${esc(url)}" alt="" data-fallback="${esc(pkg)}">`;
  if (a) return `<img class="${a[0]}" src="${a.slice(1)}" alt="">`;
  return `<span class="letter">${esc(String(name || pkg).trim().charAt(0).toUpperCase())}</span>`;
}

function card(key, pkg, name, artUrl, st2) {
  return `<div class="card f" data-key="${esc(key)}" data-pkg="${esc(pkg)}"><div class="art">${artHTML(pkg, artUrl, name)}</div>
    <div class="meta"><div class="name">${esc(name)}</div><div class="st">${st2}</div></div></div>`;
}

function render() {
  if (focusEl && moved) lastFocusKey = focusEl.dataset.key;
  paintHeader();

  const ups = updates();
  $('toolbar').innerHTML =
    (ups.length ? `<div class="btn hot f" data-key="t:all" data-act="all">⬆ Update all (${ups.length})</div>` : '') +
    `<div class="btn f" data-key="t:check" data-act="check">⟳ Check for updates</div>`;

  $('notice').innerHTML = st.info.canInstall === false
    ? `Family Apps is not allowed to install apps yet. Choose the button, then switch <b>Family Apps</b> on.<br>
       <div class="btn hot f" data-key="t:allow" data-act="allow">Allow installs</div>` : '';

  const list = apps();
  $('family').innerHTML = list.length
    ? list.map((a) => card('a:' + a.id, a.id, a.name, abs(a.banner), statusHTML(a, true))).join('')
    : `<div class="empty">${st.offline ? 'Connect the TV to the internet to see the family apps.' : 'Loading…'}</div>`;

  const pp = picks();
  $('sec-play').hidden = !pp.length;
  $('play').innerHTML = pp.map((p) => card('p:' + p.id, p.id, p.name, abs(p.banner),
    (st.inst[p.id] || {}).installed ? '<span class="b-ok">✓ Installed</span>' : 'Get it on Google Play')).join('');

  $('tv').innerHTML = st.tv.map((a) => { const c = appById(a.pkg) || picks().find((x) => x.id === a.pkg);
    return card('i:' + a.pkg, a.pkg, a.name, c ? abs(c.banner) : '', esc(a.versionName || '')); }).join('') ||
    '<div class="empty">No apps found.</div>';

  for (const img of document.querySelectorAll('img[data-fallback]')) {
    img.onerror = () => { const a = art(img.dataset.fallback); if (a) { img.className = a[0]; img.src = a.slice(1); } else img.remove(); };
  }
  if (!$('detail').hidden && detailPkg) openDetail(detailPkg, true);

  const want = lastFocusKey && document.querySelector(`#main .f[data-key="${CSS.escape(lastFocusKey)}"]`);
  if ($('detail').hidden) setFocus(want || document.querySelector('#family .f') || document.querySelector('#main .f'), true);
  loadArt();
}

// load banners for installed apps a few at a time, so the screen appears at once
let artTimer = 0;
function art(pkg) { if (!(pkg in st.art)) st.art[pkg] = S.art(pkg) || ''; return st.art[pkg]; }
function loadArt() {
  clearTimeout(artTimer);
  const todo = st.tv.map((a) => a.pkg).filter((p) => !(p in st.art) && !document.querySelector(`#tv .card[data-pkg="${CSS.escape(p)}"] img[data-fallback]`));
  if (!todo.length) return;
  artTimer = setTimeout(() => {
    for (const pkg of todo.slice(0, 4)) {
      const a = art(pkg);
      const el = document.querySelector(`#tv .card[data-pkg="${CSS.escape(pkg)}"] .art`);
      if (el && a) el.innerHTML = `<img class="${a[0]}" src="${a.slice(1)}" alt="">`;
    }
    loadArt();
  }, 30);
}

function paintStatus(pkg) {
  const app = appById(pkg);
  if (!app) return;
  const el = document.querySelector(`#family .card[data-pkg="${CSS.escape(pkg)}"] .st`);
  if (el) el.innerHTML = statusHTML(app, true);
  if (detailPkg === pkg && !$('detail').hidden) {
    const d = $('detail').querySelector('.st');
    if (d) d.innerHTML = statusHTML(app, true);
  }
}

// ------------------------------------------------------------------ detail sheet

function openDetail(pkg, refresh) {
  detailPkg = pkg;
  const app = appById(pkg), pick = picks().find((p) => p.id === pkg), i = st.inst[pkg] || {};
  const name = app ? app.name : pick ? pick.name : i.name || pkg;
  const acts = [];
  let ver = '', body = '';
  if (app) {
    const s = stateOf(app);
    if (s === 'new') acts.push(['install', '⬇ Install']);
    if (s === 'update') acts.push(['install', '⬆ Update']);
    if (i.installed) acts.push(['open', '▶ Open']);
    ver = i.installed ? `On this TV: ${esc(i.versionName)} &nbsp;·&nbsp; Newest: ${esc(app.versionName)}` : `Newest: ${esc(app.versionName)}`;
    if (app.size) ver += ` &nbsp;·&nbsp; ${(app.size / 1048576).toFixed(1)} MB`;
    body = `<div class="sum">${esc(app.summary || '')}</div>` + (app.changes ? `<div class="chg"><b>What is new:</b> ${esc(app.changes)}</div>` : '');
  } else {
    if (i.installed) acts.push(['open', '▶ Open']);
    acts.push(['play', i.installed ? 'Google Play page' : '⬇ Get it on Google Play']);
    ver = i.installed ? `Version ${esc(i.versionName)}` : '';
    const from = !i.installed ? '' : i.installer === 'com.android.vending' ? 'Installed from Google Play, which keeps it up to date.'
      : i.installer === st.info.pkg ? 'Installed by Family Apps.' : i.system ? 'Came with the TV.' : 'Installed from a computer or another app.';
    body = `<div class="sum">${esc(pick && pick.summary ? pick.summary : '')}</div><div class="chg">${from}</div>`;
  }
  if (i.installed && !i.system && pkg !== st.info.pkg) acts.push(['uninstall', 'Uninstall']);
  acts.push(['close', 'Back']);

  const keep = refresh && focusEl && $('detail').contains(focusEl) ? focusEl.dataset.key : null;
  $('detail').innerHTML = `<div class="sheet"><div><div class="art">${artHTML(pkg, app ? abs(app.banner) : pick ? abs(pick.banner) : '', name)}</div></div>
    <div><h1>${esc(name)}</h1><div class="ver">${ver}</div>${body}
    <div class="acts">${acts.map(([k, l], n) => `<div class="btn f${n === 0 && k !== 'close' ? ' hot' : ''}" data-key="d:${k}" data-act="${k}">${l}</div>`).join('')}</div>
    ${app ? `<div class="st">${statusHTML(app, true)}</div>` : ''}</div></div>`;
  for (const img of $('detail').querySelectorAll('img[data-fallback]')) img.onerror = () => { const a = art(pkg); if (a) { img.className = a[0]; img.src = a.slice(1); } };
  $('detail').hidden = false;
  const k = keep && $('detail').querySelector(`.f[data-key="${CSS.escape(keep)}"]`);
  setFocus(k || $('detail').querySelector('.f'), true);
}

function closeDetail() {
  $('detail').hidden = true;
  const pkg = detailPkg;
  detailPkg = null;
  const back = document.querySelector(`#main .card[data-pkg="${CSS.escape(pkg || '')}"]`);
  setFocus(back || document.querySelector('#main .f'), true);
}

function act(el) {
  const a = el.dataset.act;
  if (a === 'all') return updateAll();
  if (a === 'check') return check();
  if (a === 'allow') return S.installSettings();
  if (a === 'close') return closeDetail();
  if (a === 'install') return install(detailPkg);
  if (a === 'open') { if (!S.open(detailPkg)) toast('This app cannot be opened from here'); return; }
  if (a === 'play') { if (!S.play(detailPkg)) toast('Google Play is not available'); return; }
  if (a === 'uninstall') return S.uninstall(detailPkg);
  if (el.classList.contains('card')) openDetail(el.dataset.pkg);
}

// ------------------------------------------------------------------ remote control

function layer() { return $('detail').hidden ? $('main') : $('detail'); }

function setFocus(el, instant) {
  if (focusEl) focusEl.classList.remove('focus');
  focusEl = el || null;
  if (!focusEl) return;
  focusEl.classList.add('focus');
  if (layer() === $('main')) {
    if (focusEl.closest('#toolbar,#notice') || focusEl.closest('#sec-family') && focusEl === document.querySelector('#family .f')) $('main').scrollTo({ top: 0, behavior: instant ? 'auto' : 'smooth' });
    else focusEl.scrollIntoView({ block: 'nearest', behavior: instant ? 'auto' : 'smooth' });
  }
}

function move(dir) {
  const els = [...layer().querySelectorAll('.f')].filter((e) => e.offsetParent !== null);
  if (!els.length) return;
  if (!focusEl || !els.includes(focusEl)) return setFocus(els[0]);
  const r = focusEl.getBoundingClientRect(), cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let best = null, bestScore = Infinity;
  for (const e of els) {
    if (e === focusEl) continue;
    const q = e.getBoundingClientRect(), ex = q.left + q.width / 2, ey = q.top + q.height / 2;
    const dx = ex - cx, dy = ey - cy;
    let p, side;
    if (dir === 'right' || dir === 'left') {
      p = dir === 'right' ? dx : -dx;
      if (Math.abs(dy) > (r.height + q.height) / 2 * 0.8) continue; // only within the same row
      side = Math.abs(dy) * 4;
    } else {
      p = dir === 'down' ? dy : -dy;
      side = Math.abs(dx);
    }
    if (p <= 4) continue;
    const score = p + side;
    if (score < bestScore) { bestScore = score; best = e; }
  }
  if (best) setFocus(best);
}

window.nav = function (k) {
  if (k === 'back') {
    if (!$('detail').hidden) { closeDetail(); return true; }
    const first = document.querySelector('#main .f');
    if (focusEl && first && focusEl !== first && $('main').scrollTop > 10) { setFocus(first); return true; }
    return false; // leave the app
  }
  if (k === 'ok') { moved = true; if (focusEl) act(focusEl); return true; }
  if (k === 'menu') { check(); return true; }
  moved = true;
  move(k);
  return true;
};

// keyboard (for testing in a browser)
document.addEventListener('keydown', (e) => {
  const k = { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right', Enter: 'ok', Escape: 'back', Backspace: 'back' }[e.key];
  if (k) { e.preventDefault(); nav(k); }
});

let toastTimer = 0;
function toast(html) {
  const t = $('toast');
  t.innerHTML = html;
  t.classList.add('on');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove('on'), 4000);
}

// ------------------------------------------------------------------ start

function boot() {
  if (!S) { document.body.innerHTML = '<p style="padding:3rem;font-size:1.5rem">Family Apps runs on the TV.</p>'; return; }
  st.info = parse(S.info()) || {};
  st.catalogUrl = st.info.catalogUrl || '';
  const cached = S.cachedCatalog();
  if (cached) { st.catalog = parse(cached); st.checked = S.catalogTime(); }
  readInstalled();
  render();
  check();
  setInterval(paintHeader, 30000);
  setInterval(() => { if (Date.now() - st.checked > 3 * 3600e3 && !Object.keys(st.jobs).some(busy)) check(); }, 600000);
}
boot();
