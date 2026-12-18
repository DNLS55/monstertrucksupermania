import { HouseBand, FilePlayer } from './music.js';
import { SCENES, sceneUrl } from './art.js';

const ab = window.ab;
const $ = (id) => document.getElementById(id);

const QUALITY = {
  original: { maxEdge: 0, quality: 0.92 },
  balanced: { maxEdge: 3000, quality: 0.86 },
  compact: { maxEdge: 1600, quality: 0.78 },
};
const THUMB_EDGE = 480;
const PREVIEW_EDGE = 2200;
const RECYCLE_HEAP_BYTES = 256 * 1024 * 1024; // wasm memory never shrinks: recycle after big photos
const JOB_TIMEOUT_MS = 180000;
// Decoding needs ~16 bytes per pixel at peak. Photos above this size are decoded one at a
// time, so two 48 MP photos never sit in memory together.
const HEAVY_PIXELS = 20e6;

const state = {
  items: [], // {id, name, size, mtimeMs, kind, kindLabel, status, rotation, width, height, thumbUrl, error, ...}
  selected: null,
  settings: {},
  exporting: false,
  cancel: false,
  musicManual: false,
};

// ---------------------------------------------------------------- worker pool
class DecoderWorker {
  constructor() { this.spawn(); }

  spawn() {
    this.w = new Worker('decoder-worker.js');
    this.busy = null;
    this.w.onmessage = (e) => {
      const job = this.busy;
      if (!job || e.data.id !== job.id) return;
      this.busy = null;
      clearTimeout(job.timer);
      if (e.data.ok) job.resolve(e.data.result); else job.reject(Object.assign(new Error(e.data.error), { code: e.data.code }));
      const heap = e.data.ok ? e.data.result.heapBytes : e.data.heapBytes;
      // WebAssembly memory never shrinks. After a huge photo, start a fresh worker.
      if (heap > RECYCLE_HEAP_BYTES) this.restart();
    };
    this.w.onerror = (e) => {
      e.preventDefault();
      this.fail('This photo needs more memory than is available. Try "Balanced" quality, or close other programs.');
    };
  }

  fail(message) {
    const job = this.busy;
    this.busy = null;
    this.restart();
    if (job) { clearTimeout(job.timer); job.reject(new Error(message)); }
  }

  restart() {
    try { this.w.terminate(); } catch (_) { /* ignore */ }
    this.spawn();
  }

  run(msg, transfer = []) {
    return new Promise((resolve, reject) => {
      const id = Math.random().toString(36).slice(2);
      const job = { id, resolve, reject };
      job.timer = setTimeout(() => this.fail('Timed out while decoding this photo.'), JOB_TIMEOUT_MS);
      this.busy = job;
      this.w.postMessage({ ...msg, id }, transfer);
    });
  }

  terminate() { try { this.w.terminate(); } catch (_) { /* ignore */ } }
}

const thumbPool = {
  size: Math.max(1, Math.min(2, (navigator.hardwareConcurrency || 2) - 1)),
  workers: [],
  queue: [],
  paused: false,
  ensure() {
    while (this.workers.length < this.size) this.workers.push(new DecoderWorker());
  },
  push(item) {
    this.queue.push(item.id);
    this.pump();
  },
  heavyRunning: false,
  pump() {
    if (this.paused || this.heavyRunning) return;
    this.ensure();
    for (const w of this.workers) {
      if (w.busy || w.reserved) continue;
      const id = this.queue[0];
      if (!id) return;
      const item = byId(id);
      if (!item) { this.queue.shift(); this.pump(); return; }
      const others = this.workers.some((x) => x !== w && x.reserved);
      if (item.heavy && others) return; // wait until the big one can run alone
      this.queue.shift();
      w.reserved = true;
      if (item.heavy) this.heavyRunning = true;
      makeThumb(w, item).finally(() => {
        w.reserved = false;
        if (item.heavy) this.heavyRunning = false;
        this.pump();
      });
      if (item.heavy) return;
    }
  },
};

async function readBytes(id) {
  const bytes = await ab.readFile(id);
  // Make sure we own a tight, transferable buffer.
  return bytes.byteOffset === 0 && bytes.byteLength === bytes.buffer.byteLength ? bytes.buffer : bytes.slice().buffer;
}

async function makeThumb(worker, item) {
  item.status = 'loading';
  renderCard(item);
  try {
    const buf = await readBytes(item.id);
    const r = await worker.run({ type: 'thumb', bytes: buf, kind: item.kind, maxEdge: THUMB_EDGE }, [buf]);
    if (r.width * r.height > HEAVY_PIXELS) item.heavy = true;
    if (!byId(item.id)) return; // removed meanwhile
    item.width = r.width;
    item.height = r.height;
    item.colorSpace = r.colorSpace;
    item.colorProfile = r.colorProfile;
    item.imageCount = r.imageCount;
    item.thumbUrl = URL.createObjectURL(r.thumb);
    item.status = 'ready';
  } catch (err) {
    item.status = 'error';
    item.error = err.message;
  }
  renderCard(item);
  updateSummary();
}

// ---------------------------------------------------------------- items
const byId = (id) => state.items.find((i) => i.id === id);

function addResult(result) {
  if (!result) return;
  const { added = [], rejected = [], duplicates = [] } = result;
  for (const e of added) {
    const item = { ...e, status: 'queued', rotation: 0, heavy: e.pixels > HEAVY_PIXELS };
    state.items.push(item);
    thumbPool.push(item);
  }
  if (added.length) {
    $('sortSel').value = '';
    renderGrid();
    toast(`${added.length} photo${added.length === 1 ? '' : 's'} added.`);
  }
  if (rejected.length) {
    const list = rejected.slice(0, 4).map((r) => `${r.name}: ${r.reason}`).join('\n');
    toast(`${rejected.length} file${rejected.length === 1 ? ' was' : 's were'} skipped.\n${list}${rejected.length > 4 ? `\n…and ${rejected.length - 4} more.` : ''}`, 'warn', 9000);
  }
  if (duplicates.length) toast(`${duplicates.length} photo${duplicates.length === 1 ? ' is' : 's are'} already in the list.`, 'info');
  updateSummary();
}

function removeItems(ids) {
  for (const id of ids) {
    const it = byId(id);
    if (it && it.thumbUrl) URL.revokeObjectURL(it.thumbUrl);
  }
  state.items = state.items.filter((i) => !ids.includes(i.id));
  thumbPool.queue = thumbPool.queue.filter((q) => !ids.includes(q));
  ab.forget(ids);
  if (ids.includes(state.selected)) state.selected = null;
  renderGrid();
  updateSummary();
}

function move(id, delta) {
  const i = state.items.findIndex((x) => x.id === id);
  const j = i + delta;
  if (i < 0 || j < 0 || j >= state.items.length) return;
  const [it] = state.items.splice(i, 1);
  state.items.splice(j, 0, it);
  $('sortSel').value = '';
  renderGrid();
  focusCard(id);
}

function rotate(id, deg) {
  const it = byId(id);
  if (!it) return;
  it.rotation = (((it.rotation + deg) % 360) + 360) % 360;
  renderCard(it);
}

function sortItems(how) {
  const coll = new Intl.Collator(undefined, { numeric: true, sensitivity: 'base' });
  const cmp = {
    name: (a, b) => coll.compare(a.name, b.name),
    'name-desc': (a, b) => coll.compare(b.name, a.name),
    date: (a, b) => a.mtimeMs - b.mtimeMs || coll.compare(a.name, b.name),
    'date-desc': (a, b) => b.mtimeMs - a.mtimeMs || coll.compare(a.name, b.name),
  }[how];
  if (cmp) { state.items.sort(cmp); renderGrid(); }
}

// ---------------------------------------------------------------- rendering
function fmtSize(n) {
  if (n < 1024 * 1024) return `${Math.max(1, Math.round(n / 1024))} KB`;
  return `${(n / 1024 / 1024).toFixed(1)} MB`;
}

function icon(path) {
  return `<svg viewBox="0 0 24 24" aria-hidden="true">${path}</svg>`;
}
const ICONS = {
  rotL: icon('<path d="M7 7H3V3M3.5 7.5A8.5 8.5 0 1 1 4 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  rotR: icon('<path d="M17 7h4V3M20.5 7.5A8.5 8.5 0 1 0 20 15" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/>'),
  left: icon('<path d="M15 5l-7 7 7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  right: icon('<path d="M9 5l7 7-7 7" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
  remove: icon('<path d="M6 6l12 12M18 6L6 18" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/>'),
};

function cardHtml() {
  return `
    <div class="thumb">
      <img alt="" draggable="false">
      <div class="spinner"></div>
      <div class="err" hidden></div>
      <span class="pos"></span>
    </div>
    <div class="meta">
      <span class="name"></span>
      <span class="sub"></span>
    </div>
    <div class="actions">
      <button type="button" data-act="rotL" title="Rotate left (Shift+R)" aria-label="Rotate left">${ICONS.rotL}</button>
      <button type="button" data-act="rotR" title="Rotate right (R)" aria-label="Rotate right">${ICONS.rotR}</button>
      <button type="button" data-act="left" title="Move earlier (Alt+←)" aria-label="Move earlier">${ICONS.left}</button>
      <button type="button" data-act="right" title="Move later (Alt+→)" aria-label="Move later">${ICONS.right}</button>
      <button type="button" data-act="remove" class="danger" title="Remove (Delete)" aria-label="Remove">${ICONS.remove}</button>
    </div>`;
}

function renderCard(item) {
  const li = document.querySelector(`li[data-id="${item.id}"]`);
  if (!li) return;
  const img = li.querySelector('img');
  if (item.thumbUrl && img.getAttribute('src') !== item.thumbUrl) img.src = item.thumbUrl;
  img.style.transform = `rotate(${item.rotation}deg)`;
  li.querySelector('.spinner').hidden = !(item.status === 'loading' || item.status === 'queued');
  const err = li.querySelector('.err');
  err.hidden = item.status !== 'error';
  err.textContent = item.status === 'error' ? item.error : '';
  li.classList.toggle('is-error', item.status === 'error');
  li.classList.toggle('selected', state.selected === item.id);
  li.querySelector('.name').textContent = item.name;
  li.querySelector('.name').title = `${item.name}${item.folder ? `\nin ${item.folder}` : ''}`;
  const bits = [item.kindLabel];
  if (item.width) {
    const swap = item.rotation % 180 !== 0;
    bits.push(`${swap ? item.height : item.width}×${swap ? item.width : item.height}`);
  }
  bits.push(fmtSize(item.size));
  if (item.rotation) bits.push(`↻${item.rotation}°`);
  const sub = li.querySelector('.sub');
  sub.textContent = bits.join(' · ');
  const notes = [];
  if (item.extensionMismatch) notes.push(`This file is really a ${item.kindLabel}, despite its name. It will be converted correctly.`);
  if (item.imageCount > 1) notes.push(`This file holds ${item.imageCount} images; the main photo is used.`);
  if (item.colorSpace === 'display-p3') notes.push('Wide-colour (Display P3) photo: colours are converted for the PDF.');
  sub.title = notes.join('\n');
  li.classList.toggle('has-note', notes.length > 0);
  li.setAttribute('aria-label', `${item.name}, ${bits.join(', ')}${item.status === 'error' ? `, error: ${item.error}` : ''}`);
}

function renderGrid() {
  const grid = $('grid');
  const existing = new Map([...grid.children].map((li) => [li.dataset.id, li]));
  const frag = document.createDocumentFragment();
  state.items.forEach((item, idx) => {
    let li = existing.get(item.id);
    if (!li) {
      li = document.createElement('li');
      li.className = 'card';
      li.dataset.id = item.id;
      li.tabIndex = 0;
      li.draggable = true;
      li.innerHTML = cardHtml();
    }
    existing.delete(item.id);
    li.querySelector('.pos').textContent = String(idx + 1);
    frag.appendChild(li);
  });
  for (const li of existing.values()) li.remove();
  grid.appendChild(frag);
  state.items.forEach(renderCard);
  const has = state.items.length > 0;
  grid.hidden = !has;
  $('empty').hidden = has;
  $('kbdHint').hidden = !has;
}

function updateSummary() {
  const n = state.items.length;
  const errors = state.items.filter((i) => i.status === 'error').length;
  const loading = state.items.filter((i) => i.status === 'loading' || i.status === 'queued').length;
  const usable = n - errors;
  $('count').textContent = n ? `${n} photo${n === 1 ? '' : 's'}${loading ? ` · preparing ${loading}` : ''}${errors ? ` · ${errors} can't be read` : ''}` : '';
  const mode = formValue('exportMode');
  $('exportBtn').disabled = usable === 0 || state.exporting;
  $('exportBtn').textContent = usable === 0 ? 'Export PDF'
    : mode === 'merged' ? `Export ${usable} page${usable === 1 ? '' : 's'} as one PDF` : `Export ${usable} PDF${usable === 1 ? '' : 's'}`;
  $('exportHint').textContent = errors ? 'Photos that can’t be read are left out.' : '';
  $('orientation').disabled = $('pageSize').value === 'photo';
}

function focusCard(id) {
  const li = document.querySelector(`li[data-id="${id}"]`);
  if (li) li.focus();
}

function select(id) {
  state.selected = id;
  for (const li of $('grid').children) li.classList.toggle('selected', li.dataset.id === id);
}

// ---------------------------------------------------------------- grid interactions
function setupGrid() {
  const grid = $('grid');
  grid.addEventListener('click', (e) => {
    const li = e.target.closest('li.card');
    if (!li) return;
    const id = li.dataset.id;
    const btn = e.target.closest('button[data-act]');
    if (btn) {
      const act = btn.dataset.act;
      if (act === 'rotL') rotate(id, -90);
      if (act === 'rotR') rotate(id, 90);
      if (act === 'left') move(id, -1);
      if (act === 'right') move(id, 1);
      if (act === 'remove') { removeItems([id]); return; }
      select(id);
      return;
    }
    select(id);
  });
  grid.addEventListener('dblclick', (e) => {
    const li = e.target.closest('li.card');
    if (li && !e.target.closest('button')) openPreview(li.dataset.id);
  });
  grid.addEventListener('focusin', (e) => {
    const li = e.target.closest('li.card');
    if (li) select(li.dataset.id);
  });
  grid.addEventListener('keydown', (e) => {
    const li = e.target.closest('li.card');
    if (!li || e.target.closest('button')) return;
    const id = li.dataset.id;
    const idx = state.items.findIndex((i) => i.id === id);
    if (e.altKey && (e.key === 'ArrowLeft' || e.key === 'ArrowUp')) { e.preventDefault(); move(id, -1); return; }
    if (e.altKey && (e.key === 'ArrowRight' || e.key === 'ArrowDown')) { e.preventDefault(); move(id, 1); return; }
    if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
      e.preventDefault();
      const next = state.items[idx + (e.key === 'ArrowLeft' ? -1 : 1)];
      if (next) focusCard(next.id);
      return;
    }
    if (e.key === 'Delete' || e.key === 'Backspace') {
      e.preventDefault();
      const next = state.items[idx + 1] || state.items[idx - 1];
      removeItems([id]);
      if (next) focusCard(next.id);
      return;
    }
    if (e.key === 'r' || e.key === 'R') { e.preventDefault(); rotate(id, e.shiftKey ? -90 : 90); return; }
    if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openPreview(id); }
  });

  // Drag to reorder (internal drags carry our own type; files dropped from Explorer don't).
  let dragId = null;
  grid.addEventListener('dragstart', (e) => {
    const li = e.target.closest('li.card');
    if (!li) return;
    dragId = li.dataset.id;
    e.dataTransfer.effectAllowed = 'move';
    e.dataTransfer.setData('application/x-ab-item', dragId);
    li.classList.add('dragging');
  });
  grid.addEventListener('dragend', () => {
    dragId = null;
    for (const li of grid.children) li.classList.remove('dragging', 'drop-before', 'drop-after');
  });
  grid.addEventListener('dragover', (e) => {
    if (!dragId) return;
    e.preventDefault();
    e.stopPropagation();
    const li = e.target.closest('li.card');
    for (const x of grid.children) x.classList.remove('drop-before', 'drop-after');
    if (!li || li.dataset.id === dragId) return;
    const r = li.getBoundingClientRect();
    li.classList.add(e.clientX < r.left + r.width / 2 ? 'drop-before' : 'drop-after');
  });
  grid.addEventListener('drop', (e) => {
    if (!dragId) return;
    e.preventDefault();
    e.stopPropagation();
    const li = e.target.closest('li.card');
    if (li && li.dataset.id !== dragId) {
      const r = li.getBoundingClientRect();
      const after = e.clientX >= r.left + r.width / 2;
      const from = state.items.findIndex((i) => i.id === dragId);
      const [it] = state.items.splice(from, 1);
      let to = state.items.findIndex((i) => i.id === li.dataset.id);
      if (after) to += 1;
      state.items.splice(to, 0, it);
      $('sortSel').value = '';
      renderGrid();
    }
  });
}

// Files dragged in from Explorer.
function setupFileDrop() {
  let depth = 0;
  const hasFiles = (e) => e.dataTransfer && [...e.dataTransfer.types].includes('Files');
  window.addEventListener('dragenter', (e) => { if (hasFiles(e) && !state.exporting) { depth++; $('dropHint').hidden = false; } });
  window.addEventListener('dragleave', (e) => { if (hasFiles(e)) { depth = Math.max(0, depth - 1); if (!depth) $('dropHint').hidden = true; } });
  window.addEventListener('dragover', (e) => { if (hasFiles(e)) { e.preventDefault(); e.dataTransfer.dropEffect = state.exporting ? 'none' : 'copy'; } });
  window.addEventListener('drop', (e) => { if (hasFiles(e)) { e.preventDefault(); depth = 0; $('dropHint').hidden = true; } });
  ab.onDropped(async (pending) => {
    if (state.exporting) return;
    try { addResult(await pending); } catch (err) { toast(err.message, 'error'); }
  });
}

// ---------------------------------------------------------------- preview
let previewId = null;
let previewUrl = null;
const previewWorker = { w: null };

async function openPreview(id) {
  const it = byId(id);
  if (!it || it.status === 'error') return;
  previewId = id;
  const dlg = $('previewDlg');
  $('previewName').textContent = it.name;
  updatePreviewInfo();
  const img = $('previewImg');
  img.src = it.thumbUrl || '';
  img.style.transform = `rotate(${it.rotation}deg)`;
  $('previewSpin').hidden = false;
  if (!dlg.open) dlg.showModal();
  try {
    if (!previewWorker.w) previewWorker.w = new DecoderWorker();
    const buf = await readBytes(id);
    const r = await previewWorker.w.run({ type: 'thumb', bytes: buf, kind: it.kind, maxEdge: PREVIEW_EDGE }, [buf]);
    if (previewId !== id) return;
    if (previewUrl) URL.revokeObjectURL(previewUrl);
    previewUrl = URL.createObjectURL(r.thumb);
    img.src = previewUrl;
  } catch (err) {
    toast(err.message, 'error');
  } finally {
    if (previewId === id) $('previewSpin').hidden = true;
  }
}

function updatePreviewInfo() {
  const it = byId(previewId);
  if (!it) return;
  const swap = it.rotation % 180 !== 0;
  const dims = it.width ? `${swap ? it.height : it.width} × ${swap ? it.width : it.height} px` : '';
  const color = it.colorSpace === 'display-p3' ? 'Display P3 → sRGB' : 'sRGB';
  $('previewInfo').textContent = [it.kindLabel, dims, color, it.imageCount > 1 ? `main image of ${it.imageCount}` : ''].filter(Boolean).join(' · ');
  $('previewImg').style.transform = `rotate(${it.rotation}deg)${swap ? ` scale(${previewSwapScale(it)})` : ''}`;
}

function previewSwapScale(it) {
  // Rotated by 90°, the photo must shrink to stay inside the same box.
  const box = $('previewImg').parentElement.getBoundingClientRect();
  if (!it.width || !box.width) return 1;
  const fit = (w, h) => Math.min(box.width / w, box.height / h);
  return fit(it.height, it.width) / fit(it.width, it.height);
}

function setupPreview() {
  $('prevRotL').addEventListener('click', () => { rotate(previewId, -90); updatePreviewInfo(); });
  $('prevRotR').addEventListener('click', () => { rotate(previewId, 90); updatePreviewInfo(); });
  $('previewDlg').addEventListener('close', () => {
    previewId = null;
    if (previewUrl) { URL.revokeObjectURL(previewUrl); previewUrl = null; }
    if (previewWorker.w) { previewWorker.w.terminate(); previewWorker.w = null; }
  });
}

// ---------------------------------------------------------------- export
function formValue(name) {
  const el = document.querySelector(`input[name="${name}"]:checked`);
  return el ? el.value : null;
}

function suggestedName(items) {
  if (items.length === 1) return items[0].name.replace(/\.[^.]+$/, '');
  const d = new Date();
  const p = (n) => String(n).padStart(2, '0');
  return `Photos ${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
}

async function runExport() {
  if (state.exporting) return;
  const items = state.items.filter((i) => i.status !== 'error');
  if (!items.length) return;
  const mode = formValue('exportMode') || 'merged';
  const layout = { pageSize: $('pageSize').value, orientation: $('orientation').value, margin: $('margin').value };
  const q = QUALITY[$('quality').value] || QUALITY.balanced;

  const begin = await ab.exportBegin({ mode, suggestedName: suggestedName(items) });
  if (!begin || begin.cancelled) return;
  if (begin.error) { toast(begin.error, 'error', 10000); return; }

  state.exporting = true;
  state.cancel = false;
  thumbPool.paused = true; // keep memory and CPU for the export
  updateSummary();
  showOverlay(items.length, mode, begin.target);
  music.onWorkStart();

  const worker = new DecoderWorker();
  const failed = [];
  let done = 0;
  let pages = 0;
  try {
    for (const it of items) {
      if (state.cancel) break;
      setOverlayStatus(done, items.length, it.name);
      try {
        const buf = await readBytes(it.id);
        const r = await worker.run({ type: 'render', bytes: buf, kind: it.kind, rotation: it.rotation, maxEdge: q.maxEdge, quality: q.quality }, [buf]);
        if (state.cancel) break;
        await ab.exportPage(begin.jobId, { itemId: it.id, jpeg: new Uint8Array(r.jpeg), layout });
        pages++;
      } catch (err) {
        const msg = cleanIpcError(err);
        // A write error (disk full, folder blocked) will hit every page: stop now.
        if (/disk|blocked|denied|read-only|too long|locked|cancelled/i.test(msg) && !/photo/i.test(msg)) {
          failed.push({ name: it.name, reason: msg });
          state.cancel = true;
          state.fatal = msg;
          break;
        }
        failed.push({ name: it.name, reason: msg });
      }
      done++;
      setOverlayStatus(done, items.length, it.name);
    }

    if (state.cancel || pages === 0) {
      await ab.exportAbort(begin.jobId).catch(() => {});
      hideOverlay();
      if (state.fatal) showDone({ title: 'The PDF could not be saved', text: state.fatal, failed: [], result: null });
      else if (pages === 0 && !state.cancel) showDone({ title: 'Nothing was exported', text: 'None of the photos could be converted.', failed, result: null });
      else toast(mode === 'merged' ? 'Export cancelled. No PDF was saved.' : `Export cancelled after ${pages} PDF${pages === 1 ? '' : 's'}.`, 'info');
      return;
    }
    setOverlayStatus(items.length, items.length, null, 'Finishing the PDF…');
    const result = await ab.exportFinish(begin.jobId);
    hideOverlay();
    showDone({ mode, result, failed });
  } catch (err) {
    await ab.exportAbort(begin.jobId).catch(() => {});
    hideOverlay();
    showDone({ title: 'The PDF could not be saved', text: cleanIpcError(err), failed: [], result: null });
  } finally {
    worker.terminate();
    state.exporting = false;
    state.fatal = null;
    thumbPool.paused = false;
    thumbPool.pump();
    music.onWorkEnd();
    updateSummary();
  }
}

function cleanIpcError(err) {
  const m = String((err && err.message) || err);
  return m.replace(/^Error invoking remote method '[^']+': (Error: )?/, '');
}

let lastResult = null;
function showDone({ title, text, failed = [], result, mode }) {
  lastResult = result;
  const dlg = $('doneDlg');
  if (result) {
    $('doneTitle').textContent = 'That’s a wrap';
    $('doneText').textContent = mode === 'merged'
      ? `Saved ${result.pages} page${result.pages === 1 ? '' : 's'} to “${result.name}”.${result.lockedOriginal ? ' The original file was open in another program, so the PDF was saved under this new name.' : ''}`
      : `Saved ${result.pages} PDF${result.pages === 1 ? '' : 's'} in “${result.name}”.`;
    $('openPdfBtn').hidden = mode !== 'merged';
    $('revealBtn').hidden = false;
  } else {
    $('doneTitle').textContent = title;
    $('doneText').textContent = text;
    $('openPdfBtn').hidden = true;
    $('revealBtn').hidden = true;
  }
  const ul = $('doneErrors');
  ul.textContent = '';
  for (const f of failed.slice(0, 12)) {
    const li = document.createElement('li');
    li.textContent = `${f.name}: ${f.reason}`;
    ul.appendChild(li);
  }
  if (failed.length > 12) {
    const li = document.createElement('li');
    li.textContent = `…and ${failed.length - 12} more.`;
    ul.appendChild(li);
  }
  if (failed.length && result) $('doneText').textContent += ` ${failed.length} photo${failed.length === 1 ? ' was' : 's were'} skipped:`;
  dlg.showModal();
}

// ---------------------------------------------------------------- overlay & slideshow
function showOverlay(total, mode, target) {
  $('overlay').hidden = false;
  $('ovTitle').textContent = mode === 'merged' ? `Making “${target}”` : `Making ${total} PDF${total === 1 ? '' : 's'} in “${target}”`;
  $('ovBar').style.width = '0%';
  $('ovNow').textContent = music.nowPlaying();
  slideshow.attach([$('ovA'), $('ovB')]);
  $('cancelBtn').disabled = false;
  $('cancelBtn').focus();
}

function hideOverlay() {
  $('overlay').hidden = true;
  slideshow.detach([$('ovA'), $('ovB')]);
}

function setOverlayStatus(done, total, name, text) {
  const pct = Math.round((done / total) * 100);
  $('ovBar').style.width = `${pct}%`;
  $('ovBarWrap').setAttribute('aria-valuenow', String(pct));
  $('ovStatus').textContent = text || (done < total ? `Photo ${done + 1} of ${total}: ${name}` : `${total} of ${total} done`);
  $('ovNow').textContent = music.nowPlaying();
}

const slideshow = {
  sets: [],
  index: 0,
  timer: null,
  scenes() {
    if (!state.settings.slideshow) return [];
    return SCENES.filter((s) => !(state.settings.workSafe && s.glam));
  },
  attach(imgs) {
    if (!this.sets.includes(imgs)) this.sets.push(imgs);
    this.show(true);
    if (!this.timer) this.timer = setInterval(() => this.next(), 9000);
  },
  detach(imgs) {
    this.sets = this.sets.filter((s) => s[0] !== imgs[0]);
  },
  next() {
    this.index++;
    this.show(false);
  },
  show(immediate) {
    const list = this.scenes();
    $('stage').hidden = list.length === 0;
    if (!list.length) return;
    const scene = list[this.index % list.length];
    const url = sceneUrl(scene);
    for (const [a, b] of this.sets) {
      const front = a.classList.contains('on') ? a : b.classList.contains('on') ? b : null;
      const back = front === a ? b : a;
      if (front && front.getAttribute('src') === url) continue;
      back.src = url;
      back.alt = scene.title;
      if (immediate || !front) {
        back.classList.add('on', 'instant');
        if (front) front.classList.remove('on');
        requestAnimationFrame(() => back.classList.remove('instant'));
      } else {
        back.classList.add('on');
        front.classList.remove('on');
      }
    }
    $('artCaption').textContent = scene.title;
  },
};

// ---------------------------------------------------------------- music
const music = {
  ctx: null,
  band: null,
  player: null,
  master: null,
  active: false,
  ensure() {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'playback' });
      this.master = this.ctx.createGain();
      this.master.connect(this.ctx.destination);
      this.band = new HouseBand(this.ctx);
      this.band.connect(this.master);
      this.applyVolume();
    }
    if (this.ctx.state === 'suspended') this.ctx.resume();
  },
  get source() { return state.settings.musicSource === 'files' && this.player && this.player.hasTracks ? 'files' : 'band'; },
  applyVolume() {
    const v = state.settings.muted ? 0 : state.settings.volume;
    if (this.master) this.master.gain.setTargetAtTime(v * 0.9, this.ctx.currentTime, 0.05);
    if (this.player) this.player.setVolume(state.settings.muted ? 0 : v);
  },
  start() {
    this.ensure();
    this.active = true;
    if (this.source === 'files') { this.band.stop(0.5); this.player.start(); } else { if (this.player) this.player.stop(); this.band.start(); }
    updateMusicUi();
  },
  stop() {
    this.active = false;
    if (this.band) this.band.stop();
    if (this.player) this.player.stop();
    updateMusicUi();
  },
  onWorkStart() {
    if (state.settings.musicWhen !== 'never' && !this.active) { this.startedForWork = true; this.start(); }
  },
  onWorkEnd() {
    if (this.startedForWork && state.settings.musicWhen === 'working' && !state.musicManual) this.stop();
    this.startedForWork = false;
  },
  nowPlaying() {
    if (!this.active) return '';
    if (state.settings.muted) return 'Music muted';
    if (this.source === 'files' && this.player.current) return `Now playing: ${this.player.current}`;
    return 'Now playing: “Blue After Hours” · The A&B House Band (live)';
  },
};

function updateMusicUi() {
  $('musicBtn').setAttribute('aria-pressed', String(music.active));
  $('musicLabel').textContent = music.active ? 'Pause music' : 'Play music';
  $('muteBtn').setAttribute('aria-pressed', String(!!state.settings.muted));
  $('muteBtn').setAttribute('aria-label', state.settings.muted ? 'Unmute music' : 'Mute music');
  $('muteIconOn').hidden = !!state.settings.muted;
  $('muteIconOff').hidden = !state.settings.muted;
  $('volume').value = String(state.settings.volume);
  $('volume').disabled = !!state.settings.muted;
}

async function refreshMusicFiles() {
  const tracks = await ab.listMusic();
  if (!music.player) music.player = new FilePlayer((id) => readBytes(id));
  music.player.setTracks(tracks);
  $('musicFilesInfo').textContent = tracks.length ? `${tracks.length} file${tracks.length === 1 ? '' : 's'} chosen` : 'No files chosen';
}

// ---------------------------------------------------------------- settings
async function setSetting(key, value) {
  state.settings[key] = value;
  await ab.setSetting(key, value);
}

function bindSettings() {
  const s = state.settings;
  for (const r of document.querySelectorAll('input[name="exportMode"]')) {
    r.checked = r.value === s.exportMode;
    r.addEventListener('change', () => { setSetting('exportMode', r.value); updateSummary(); });
  }
  for (const key of ['pageSize', 'orientation', 'margin', 'quality', 'musicWhen', 'musicSource']) {
    const el = $(key);
    el.value = s[key];
    el.addEventListener('change', () => {
      setSetting(key, el.value);
      updateSummary();
      if (key === 'musicWhen') {
        if (el.value === 'always') { state.musicManual = true; music.start(); }
        if (el.value === 'never') { state.musicManual = false; music.stop(); }
      }
      if (key === 'musicSource' && music.active) music.start();
      if (key === 'musicSource' && el.value === 'files' && !(music.player && music.player.hasTracks)) pickMusic();
    });
  }
  $('workSafe').checked = s.workSafe;
  $('workSafe').addEventListener('change', () => toggleWorkSafe($('workSafe').checked));
  $('slideshow').checked = s.slideshow;
  $('slideshow').addEventListener('change', () => { setSetting('slideshow', $('slideshow').checked); slideshow.show(true); });
  $('volume').addEventListener('input', () => { state.settings.volume = Number($('volume').value); music.applyVolume(); });
  $('volume').addEventListener('change', () => setSetting('volume', Number($('volume').value)));
  $('muteBtn').addEventListener('click', toggleMute);
  $('musicBtn').addEventListener('click', () => {
    if (music.active) { state.musicManual = false; music.stop(); } else { state.musicManual = true; music.start(); }
  });
  $('pickMusicBtn').addEventListener('click', pickMusic);
  updateMusicUi();
}

async function pickMusic() {
  const picked = await ab.pickMusic();
  if (picked === null) return;
  await refreshMusicFiles();
  if (picked.length) {
    $('musicSource').value = 'files';
    await setSetting('musicSource', 'files');
    if (music.active) music.start();
  }
}

function toggleMute() {
  setSetting('muted', !state.settings.muted);
  music.applyVolume();
  updateMusicUi();
  $('ovNow').textContent = music.nowPlaying();
}

function toggleWorkSafe(on) {
  setSetting('workSafe', on);
  $('workSafe').checked = on;
  document.body.classList.toggle('work-safe', on);
  slideshow.index = 0;
  slideshow.show(true);
  toast(on ? 'Work-safe mode on: only instruments, cocktails and city lights.' : 'Work-safe mode off.', 'info', 2500);
}

// ---------------------------------------------------------------- toasts & dialogs
function toast(text, kind = 'ok', ms = 4000) {
  const div = document.createElement('div');
  div.className = `toast ${kind}`;
  div.textContent = text;
  div.setAttribute('role', kind === 'error' ? 'alert' : 'status');
  $('toasts').appendChild(div);
  setTimeout(() => { div.classList.add('out'); setTimeout(() => div.remove(), 400); }, ms);
}

function setupDialogs() {
  for (const btn of document.querySelectorAll('[data-close]')) btn.addEventListener('click', () => btn.closest('dialog').close());
  $('openPdfBtn').addEventListener('click', async () => {
    if (!lastResult) return;
    const err = await ab.openPath(lastResult.path);
    if (err) toast(`Windows could not open the PDF: ${err}`, 'error');
  });
  $('revealBtn').addEventListener('click', () => lastResult && ab.reveal(lastResult.path));
  $('aboutBtn').addEventListener('click', () => $('aboutDlg').showModal());
}

// ---------------------------------------------------------------- startup
async function addViaDialog() {
  if (state.exporting) return;
  addResult(await ab.pickFiles());
}

async function init() {
  state.settings = await ab.getSettings();
  document.body.classList.toggle('work-safe', !!state.settings.workSafe);
  const info = await ab.info();
  $('aboutVersion').textContent = `Version ${info.version} · Electron ${info.electron} · Chromium ${info.chrome}`;
  bindSettings();
  setupGrid();
  setupFileDrop();
  setupPreview();
  setupDialogs();
  $('addBtn').addEventListener('click', addViaDialog);
  $('addBtn2').addEventListener('click', addViaDialog);
  $('clearBtn').addEventListener('click', () => { if (!state.exporting) removeItems(state.items.map((i) => i.id)); });
  $('rotateAllBtn').addEventListener('click', () => { for (const it of state.items) rotate(it.id, 90); });
  $('sortSel').addEventListener('change', () => sortItems($('sortSel').value));
  $('options').addEventListener('submit', (e) => { e.preventDefault(); runExport(); });
  $('cancelBtn').addEventListener('click', () => {
    state.cancel = true;
    $('cancelBtn').disabled = true;
    $('ovStatus').textContent = 'Cancelling after this photo…';
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && state.exporting) { $('cancelBtn').click(); e.preventDefault(); }
  });
  ab.onOpened((result) => addResult(result));
  ab.onMenu((what) => {
    if (what === 'add') addViaDialog();
    if (what === 'export') runExport();
    if (what === 'clear' && !state.exporting) removeItems(state.items.map((i) => i.id));
    if (what === 'worksafe') toggleWorkSafe(!state.settings.workSafe);
    if (what === 'mute') toggleMute();
    if (what === 'about') $('aboutDlg').showModal();
  });
  // Browsers only allow sound after a click; start "always on" music on the first one.
  window.addEventListener('pointerdown', () => {
    if (state.settings.musicWhen === 'always' && !music.active) { state.musicManual = true; music.start(); }
  }, { once: true });
  window.addEventListener('resize', () => { if (previewId) updatePreviewInfo(); });

  slideshow.attach([$('artA'), $('artB')]);
  refreshMusicFiles();
  renderGrid();
  updateSummary();
  addResult(await ab.pendingFiles());
  window.__abReady = true;
}

// Exposed for automated end-to-end tests only (read-only snapshot + the normal export path).
window.__abTest = {
  items: () => state.items.map(({ id, name, status, error, width, height, rotation, colorSpace, imageCount, kind }) => ({ id, name, status, error, width, height, rotation, colorSpace, imageCount, kind })),
  rotate: (name, deg) => { const it = state.items.find((i) => i.name === name); if (it) rotate(it.id, deg); },
  setMode: (m) => { const r = document.querySelector(`input[name="exportMode"][value="${m}"]`); r.checked = true; r.dispatchEvent(new Event('change')); },
  musicActive: () => music.active,
};

init().catch((err) => { console.error(err); toast(`Startup problem: ${err.message}`, 'error', 15000); });
