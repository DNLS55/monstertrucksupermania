'use strict';

const { app, BrowserWindow, ipcMain, dialog, protocol, session, shell, Menu, nativeTheme } = require('electron');
const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { FileRegistry, friendlyFsError } = require('./files');
const { PdfWriter } = require('./pdf-writer');
const { NameAllocator, sanitizeBaseName } = require('../shared/naming');
const { Settings } = require('./settings');

const APP_NAME = 'Andréw & Blue';
const SCHEME = 'app';
const HOST = 'lounge';
const UI_ROOT = path.join(__dirname, '..', '..', 'app-dist', 'renderer');
// Test hook: when set, save/folder dialogs are skipped and exports go to this folder.
const E2E_DIR = process.env.AB_E2E_DIR || '';

// Keep the userData folder ASCII ("Andrew and Blue") so paths stay simple everywhere.
app.setName('Andrew and Blue');
if (E2E_DIR && process.env.AB_E2E_USER_DATA) app.setPath('userData', process.env.AB_E2E_USER_DATA);
if (process.platform === 'win32') app.setAppUserModelId('com.andrewandblue.heic2pdf');
app.enableSandbox();

protocol.registerSchemesAsPrivileged([
  { scheme: SCHEME, privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } },
]);

const CSP = [
  "default-src 'none'",
  "script-src 'self' 'wasm-unsafe-eval'",
  "worker-src 'self'",
  "style-src 'self'",
  "img-src 'self' blob: data:",
  "media-src 'self' blob:",
  "connect-src 'self'",
  "font-src 'self'",
  "base-uri 'none'",
  "form-action 'none'",
  "frame-ancestors 'none'",
].join('; ');

const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.wasm': 'application/wasm',
  '.json': 'application/json',
  '.woff2': 'font/woff2',
  '.txt': 'text/plain; charset=utf-8',
};

const registry = new FileRegistry();
let settings;
let win = null;
const pendingOpen = []; // paths from "Open with" before the window was ready
const producedFiles = new Set(); // only files we wrote may be opened/revealed
const jobs = new Map();

function argvFiles(argv) {
  // Packaged: [exe, ...files]; dev: [electron, appDir, ...files]
  const args = argv.slice(app.isPackaged ? 1 : 2);
  return args.filter((a) => a && !a.startsWith('-') && fs.existsSync(a) && path.resolve(a) !== path.resolve(app.getAppPath()));
}

const gotLock = E2E_DIR ? true : app.requestSingleInstanceLock();
if (!gotLock) {
  app.quit();
} else {
  app.on('second-instance', (_e, argv) => {
    const files = argvFiles(argv);
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
      if (files.length) openPaths(files);
    }
  });
  app.whenReady().then(start);
}

async function openPaths(paths) {
  if (!win || win.isDestroyed()) { pendingOpen.push(...paths); return; }
  const result = await registry.addImages(paths);
  win.webContents.send('files:opened', result);
}

function serveUi() {
  protocol.handle(SCHEME, async (request) => {
    const url = new URL(request.url);
    if (url.host !== HOST) return new Response('Not found', { status: 404 });
    let rel = decodeURIComponent(url.pathname);
    if (rel === '/' || rel === '') rel = '/index.html';
    const file = path.normalize(path.join(UI_ROOT, rel));
    if (!file.startsWith(UI_ROOT + path.sep)) return new Response('Forbidden', { status: 403 });
    try {
      const body = await fsp.readFile(file);
      return new Response(body, {
        headers: {
          'Content-Type': MIME[path.extname(file).toLowerCase()] || 'application/octet-stream',
          'Content-Security-Policy': CSP,
          'X-Content-Type-Options': 'nosniff',
          'Cache-Control': 'no-cache',
        },
      });
    } catch (_) {
      return new Response('Not found', { status: 404 });
    }
  });
}

function lockDownSession() {
  const ses = session.defaultSession;
  ses.setPermissionRequestHandler((_wc, _perm, cb) => cb(false));
  ses.setPermissionCheckHandler(() => false);
  // Offline by design: nothing may leave the machine.
  ses.webRequest.onBeforeRequest({ urls: ['http://*/*', 'https://*/*', 'ws://*/*', 'wss://*/*', 'ftp://*/*'] }, (_d, cb) => cb({ cancel: true }));
  ses.on('will-download', (e) => e.preventDefault());
  // Chromium would otherwise fetch a spell-check dictionary from Google on first start.
  ses.setSpellCheckerEnabled(false);
  try { ses.setSpellCheckerLanguages([]); } catch (_) { /* not supported on macOS */ }
  ses.setSpellCheckerDictionaryDownloadURL('https://127.0.0.1:9/');
}

function createWindow() {
  win = new BrowserWindow({
    width: 1320,
    height: 860,
    minWidth: 980,
    minHeight: 640,
    show: false,
    title: APP_NAME,
    backgroundColor: '#0b1020',
    icon: path.join(__dirname, '..', '..', 'build', 'icon.png'),
    autoHideMenuBar: true,
    webPreferences: {
      preload: path.join(__dirname, '..', 'preload', 'preload.js'),
      sandbox: true,
      contextIsolation: true,
      nodeIntegration: false,
      nodeIntegrationInWorker: false,
      webSecurity: true,
      spellcheck: false,
      devTools: !app.isPackaged || !!process.env.AB_DEVTOOLS,
      backgroundThrottling: false, // keep converting and playing music when minimised
    },
  });
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (e, url) => { if (!url.startsWith(`${SCHEME}://${HOST}/`)) e.preventDefault(); });
  win.webContents.on('will-attach-webview', (e) => e.preventDefault());
  win.webContents.on('render-process-gone', async (_e, details) => {
    if (details.reason === 'clean-exit') return;
    const r = await dialog.showMessageBox(win, {
      type: 'error',
      title: APP_NAME,
      message: 'The app window stopped unexpectedly.',
      detail: details.reason === 'oom'
        ? 'It ran out of memory. Try converting fewer very large photos at once, or choose "Balanced" quality.'
        : `Reason: ${details.reason}`,
      buttons: ['Reload', 'Quit'],
    });
    if (r.response === 0) win.reload(); else app.quit();
  });
  win.on('closed', () => { win = null; });
  win.loadURL(`${SCHEME}://${HOST}/index.html`);
}

function buildMenu() {
  const send = (ch) => () => win && win.webContents.send('menu', ch);
  const template = [
    {
      label: '&File',
      submenu: [
        { label: 'Add photos…', accelerator: 'CmdOrCtrl+O', click: send('add') },
        { label: 'Export PDF…', accelerator: 'CmdOrCtrl+E', click: send('export') },
        { type: 'separator' },
        { label: 'Clear all photos', click: send('clear') },
        { type: 'separator' },
        { role: 'quit', label: 'Exit' },
      ],
    },
    {
      label: '&View',
      submenu: [
        { label: 'Work-safe mode', accelerator: 'CmdOrCtrl+Shift+W', click: send('worksafe') },
        { label: 'Mute music', accelerator: 'CmdOrCtrl+M', click: send('mute') },
        { type: 'separator' },
        { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' },
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged && !process.env.AB_DEVTOOLS ? [] : [{ role: 'toggleDevTools' }]),
      ],
    },
    { label: '&Help', submenu: [{ label: 'About and credits', click: send('about') }] },
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

function senderOk(e) {
  // Only our own page may call into the main process.
  return win && e.sender === win.webContents && e.senderFrame && e.senderFrame.url.startsWith(`${SCHEME}://${HOST}/`);
}

function handle(channel, fn) {
  ipcMain.handle(channel, async (e, ...args) => {
    if (!senderOk(e)) throw new Error('Blocked');
    return fn(...args);
  });
}

function documentsDir() {
  try { return app.getPath('documents'); } catch (_) { return app.getPath('home'); }
}

function exportDir() {
  const last = settings.get('lastExportDir');
  return last && fs.existsSync(last) ? last : documentsDir();
}

function writeErrorMessage(err) {
  switch (err && err.code) {
    case 'ENOSPC': return 'The disk is full. Free up some space or choose another drive.';
    case 'EACCES':
    case 'EPERM': return 'Windows blocked writing to this folder. If "Controlled folder access" is on, allow Andrew and Blue in Windows Security, or choose another folder.';
    case 'EROFS': return 'This drive is read-only.';
    case 'ENAMETOOLONG': return 'The folder path is too long. Choose a folder closer to the top of the drive.';
    case 'ELOCKED': return err.message;
    default: return friendlyFsError(err);
  }
}

function registerIpc() {
  handle('app:info', () => ({
    name: APP_NAME,
    version: app.getVersion(),
    electron: process.versions.electron,
    chrome: process.versions.chrome,
    platform: process.platform,
    e2e: !!E2E_DIR,
  }));

  handle('settings:get', () => settings.public());
  handle('settings:set', (key, value) => settings.set(String(key), value));

  handle('files:pick', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Add photos',
      defaultPath: settings.get('lastImportDir') || app.getPath('pictures'),
      properties: ['openFile', 'multiSelections'],
      filters: [
        { name: 'Photos', extensions: ['heic', 'heif', 'hif', 'avif', 'jpg', 'jpeg', 'png', 'webp'] },
        { name: 'All files', extensions: ['*'] },
      ],
    });
    if (r.canceled || !r.filePaths.length) return { added: [], rejected: [], duplicates: [] };
    settings.set('lastImportDir', path.dirname(r.filePaths[0]), { internal: true });
    return registry.addImages(r.filePaths);
  });

  handle('files:add-paths', async (paths) => {
    // Paths come from webUtils.getPathForFile on real dropped File objects in the preload.
    if (!Array.isArray(paths)) return { added: [], rejected: [], duplicates: [] };
    return registry.addImages(paths.filter((p) => typeof p === 'string' && path.isAbsolute(p)).slice(0, 2000));
  });

  handle('files:pending', async () => {
    const paths = pendingOpen.splice(0);
    if (!paths.length) return { added: [], rejected: [], duplicates: [] };
    return registry.addImages(paths);
  });

  handle('files:read', async (id) => {
    const buf = await registry.read(String(id));
    // Hand over a tightly sized ArrayBuffer (Node Buffers may share a larger pool).
    return new Uint8Array(buf.buffer, buf.byteOffset, buf.byteLength);
  });

  handle('files:forget', (ids) => { if (Array.isArray(ids)) ids.forEach((id) => registry.forget(String(id))); });

  handle('music:pick', async () => {
    const r = await dialog.showOpenDialog(win, {
      title: 'Choose your own music',
      defaultPath: app.getPath('music'),
      properties: ['openFile', 'multiSelections'],
      filters: [{ name: 'Audio', extensions: ['mp3', 'm4a', 'aac', 'ogg', 'oga', 'opus', 'wav', 'flac', 'webm'] }],
    });
    if (r.canceled) return null;
    settings.set('musicFiles', r.filePaths.slice(0, 500), { internal: true });
    return registry.addAudio(r.filePaths);
  });

  handle('music:list', () => registry.addAudio(settings.get('musicFiles') || []));

  handle('export:begin', async (opts = {}) => {
    const mode = opts.mode === 'individual' ? 'individual' : 'merged';
    const jobId = crypto.randomUUID();
    if (mode === 'merged') {
      const suggested = `${sanitizeBaseName(String(opts.suggestedName || 'Photos'), 'Photos')}.pdf`;
      let target;
      if (E2E_DIR) {
        target = path.join(E2E_DIR, suggested);
      } else {
        const r = await dialog.showSaveDialog(win, {
          title: 'Save PDF',
          defaultPath: path.join(exportDir(), suggested),
          filters: [{ name: 'PDF document', extensions: ['pdf'] }],
          properties: ['showOverwriteConfirmation', 'createDirectory'],
        });
        if (r.canceled || !r.filePath) return { cancelled: true };
        target = r.filePath;
      }
      if (!/\.pdf$/i.test(target)) target += '.pdf';
      try {
        const writer = await new PdfWriter(target, { title: path.basename(target, path.extname(target)) }).open();
        jobs.set(jobId, { mode, writer, target });
      } catch (err) {
        return { error: writeErrorMessage(err) };
      }
      settings.set('lastExportDir', path.dirname(target), { internal: true });
      return { jobId, target: path.basename(target) };
    }
    let dir;
    if (E2E_DIR) {
      dir = path.join(E2E_DIR, 'individual');
      await fsp.mkdir(dir, { recursive: true });
    } else {
      const r = await dialog.showOpenDialog(win, {
        title: 'Choose a folder for the PDFs',
        defaultPath: exportDir(),
        buttonLabel: 'Save PDFs here',
        properties: ['openDirectory', 'createDirectory', 'promptToCreate'],
      });
      if (r.canceled || !r.filePaths.length) return { cancelled: true };
      dir = r.filePaths[0];
      await fsp.mkdir(dir, { recursive: true }).catch(() => {});
    }
    let existing = [];
    try { existing = await fsp.readdir(dir); } catch (err) { return { error: writeErrorMessage(err) }; }
    settings.set('lastExportDir', dir, { internal: true });
    jobs.set(jobId, { mode, dir, alloc: new NameAllocator(existing), written: [] });
    return { jobId, target: path.basename(dir) || dir };
  });

  handle('export:page', async (jobId, page = {}) => {
    const job = jobs.get(jobId);
    if (!job) throw new Error('Export was cancelled.');
    const item = registry.get(String(page.itemId));
    if (!item) throw new Error('Unknown photo.');
    if (!(page.jpeg instanceof Uint8Array)) throw new Error('Bad page data.');
    const layout = sanitizeLayout(page.layout);
    try {
      if (job.mode === 'merged') {
        await job.writer.addJpegPage(page.jpeg, layout);
        return { ok: true };
      }
      // Leave headroom under Windows' classic 260-character path limit.
      const maxName = Math.max(24, 255 - job.dir.length - 1);
      const name = job.alloc.allocate(item.name, '.pdf', Math.min(maxName, 160));
      const target = path.join(job.dir, name);
      const writer = await new PdfWriter(target, { title: path.basename(item.name, path.extname(item.name)) }).open();
      try {
        await writer.addJpegPage(page.jpeg, layout);
        const res = await writer.finish();
        job.written.push(res.path);
        producedFiles.add(res.path);
        return { ok: true, name: path.basename(res.path) };
      } catch (err) {
        await writer.abort();
        throw err;
      }
    } catch (err) {
      throw new Error(writeErrorMessage(err));
    }
  });

  handle('export:finish', async (jobId) => {
    const job = jobs.get(jobId);
    if (!job) throw new Error('Export was cancelled.');
    jobs.delete(jobId);
    if (job.mode === 'merged') {
      try {
        const res = await job.writer.finish();
        producedFiles.add(res.path);
        return { path: res.path, name: path.basename(res.path), pages: res.pages, bytes: res.bytes, lockedOriginal: res.lockedOriginal };
      } catch (err) {
        await job.writer.abort();
        throw new Error(writeErrorMessage(err));
      }
    }
    return { path: job.dir, name: path.basename(job.dir), files: job.written.map((p) => path.basename(p)), pages: job.written.length };
  });

  handle('export:abort', async (jobId) => {
    const job = jobs.get(jobId);
    if (!job) return;
    jobs.delete(jobId);
    if (job.mode === 'merged') await job.writer.abort();
  });

  handle('shell:reveal', (p) => {
    if (typeof p === 'string' && (producedFiles.has(p) || [...jobs.values()].some((j) => j.dir === p) || isProducedDir(p))) shell.showItemInFolder(p);
  });
  handle('shell:open', async (p) => {
    if (typeof p === 'string' && (producedFiles.has(p) || isProducedDir(p))) {
      const err = await shell.openPath(p);
      return err || null;
    }
    return 'Not allowed';
  });
}

function isProducedDir(p) {
  for (const f of producedFiles) if (path.dirname(f) === p) return true;
  return false;
}

function sanitizeLayout(l = {}) {
  return {
    pageSize: ['photo', 'a4', 'letter', 'legal'].includes(l.pageSize) ? l.pageSize : 'a4',
    orientation: ['auto', 'portrait', 'landscape'].includes(l.orientation) ? l.orientation : 'auto',
    margin: ['none', 'small', 'normal'].includes(l.margin) ? l.margin : 'small',
  };
}

async function start() {
  nativeTheme.themeSource = 'dark';
  settings = new Settings(app.getPath('userData'));
  lockDownSession();
  serveUi();
  registerIpc();
  buildMenu();
  pendingOpen.push(...argvFiles(process.argv));
  createWindow();
  app.on('window-all-closed', () => app.quit());
}

app.on('before-quit', async () => {
  settings && settings.saveNow();
  for (const job of jobs.values()) if (job.mode === 'merged') job.writer.abort();
});

app.on('web-contents-created', (_e, contents) => {
  contents.setWindowOpenHandler(() => ({ action: 'deny' }));
});
