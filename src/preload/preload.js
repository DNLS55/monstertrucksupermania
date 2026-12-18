'use strict';
// Sandboxed preload: the page gets a small, fixed API and never Node.js or ipcRenderer.

const { contextBridge, ipcRenderer, webUtils } = require('electron');

const invoke = (ch, ...args) => ipcRenderer.invoke(ch, ...args);
const dropListeners = new Set();

// Dropped files: their real paths are only available here, from genuine File objects.
window.addEventListener('drop', (e) => {
  const files = e.dataTransfer && e.dataTransfer.files;
  if (!files || !files.length) return;
  const paths = [];
  for (const f of files) {
    try {
      const p = webUtils.getPathForFile(f);
      if (p) paths.push(p);
    } catch (_) { /* not a file from disk (e.g. dragged from a browser) */ }
  }
  if (!paths.length) return;
  const pending = invoke('files:add-paths', paths);
  for (const cb of dropListeners) cb(pending);
}, true);

contextBridge.exposeInMainWorld('ab', {
  info: () => invoke('app:info'),
  getSettings: () => invoke('settings:get'),
  setSetting: (key, value) => invoke('settings:set', key, value),

  pickFiles: () => invoke('files:pick'),
  pendingFiles: () => invoke('files:pending'),
  readFile: (id) => invoke('files:read', id),
  forget: (ids) => invoke('files:forget', ids),
  onDropped: (cb) => { dropListeners.add(cb); },
  onOpened: (cb) => { ipcRenderer.on('files:opened', (_e, result) => cb(result)); },
  onMenu: (cb) => { ipcRenderer.on('menu', (_e, what) => cb(what)); },

  pickMusic: () => invoke('music:pick'),
  listMusic: () => invoke('music:list'),

  exportBegin: (opts) => invoke('export:begin', opts),
  exportPage: (jobId, page) => invoke('export:page', jobId, page),
  exportFinish: (jobId) => invoke('export:finish', jobId),
  exportAbort: (jobId) => invoke('export:abort', jobId),

  reveal: (p) => invoke('shell:reveal', p),
  openPath: (p) => invoke('shell:open', p),
});
