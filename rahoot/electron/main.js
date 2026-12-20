'use strict';

// The Mac app: starts the Rahoot server on this Mac and opens the host screen in a window.
// Players on the same Wi-Fi join from their phones at the address shown in the lobby.

const { app, BrowserWindow, Menu, shell, dialog, clipboard } = require('electron');
const path = require('node:path');
const crypto = require('node:crypto');
const { startServer } = require('../server');

const isMac = process.platform === 'darwin';
let server = null;
let win = null;
// A fresh host password every launch: only this window can host, phones can only play.
const hostKey = crypto.randomBytes(24).toString('base64url');

if (!app.requestSingleInstanceLock()) {
  app.quit();
} else {
  app.on('second-instance', () => {
    if (win) {
      if (win.isMinimized()) win.restore();
      win.focus();
    }
  });
  app.whenReady().then(boot);
}

async function boot() {
  try {
    server = await startServer({
      port: Number(process.env.RAHOOT_PORT) || 3456,
      portFallback: true,
      dataDir: path.join(app.getPath('userData'), 'data'),
      hostKey,
      quiet: !process.env.RAHOOT_DEBUG
    });
  } catch (err) {
    dialog.showErrorBox('Rahoot could not start', String(err && err.message ? err.message : err));
    app.quit();
    return;
  }
  buildMenu();
  createWindow();
  app.on('activate', () => {
    if (!win) createWindow();
  });
}

function createWindow() {
  win = new BrowserWindow({
    width: 1280,
    height: 820,
    minWidth: 880,
    minHeight: 600,
    title: 'Rahoot',
    backgroundColor: '#1d1858',
    show: false,
    webPreferences: {
      contextIsolation: true,
      nodeIntegration: false,
      sandbox: true,
      spellcheck: true
    }
  });
  const origin = server.localUrl;
  win.once('ready-to-show', () => win.show());
  win.loadURL(`${origin}/host#key=${hostKey}`);

  // Links to other pages (the player page, anything external) open in the default browser.
  win.webContents.setWindowOpenHandler(({ url }) => {
    if (/^https?:\/\//.test(url)) shell.openExternal(url);
    return { action: 'deny' };
  });
  win.webContents.on('will-navigate', (e, url) => {
    if (!url.startsWith(origin)) {
      e.preventDefault();
      if (/^https?:\/\//.test(url)) shell.openExternal(url);
    }
  });
  win.on('closed', () => {
    win = null;
  });
}

function joinUrl() {
  return server.lanUrls()[0] || server.localUrl;
}

function buildMenu() {
  const template = [
    ...(isMac
      ? [
          {
            label: app.name,
            submenu: [{ role: 'about' }, { type: 'separator' }, { role: 'services' }, { type: 'separator' }, { role: 'hide' }, { role: 'hideOthers' }, { role: 'unhide' }, { type: 'separator' }, { role: 'quit' }]
          }
        ]
      : []),
    {
      label: 'File',
      submenu: [
        {
          label: 'Copy Join Link',
          accelerator: 'CmdOrCtrl+Shift+C',
          click: () => clipboard.writeText(joinUrl())
        },
        {
          label: 'Open Player Page in Browser',
          click: () => shell.openExternal(joinUrl())
        },
        { type: 'separator' },
        { label: 'Show Quiz Files', click: () => shell.openPath(path.join(server.dataDir, 'quizzes')) },
        {
          label: 'Show Game Results',
          click: async () => {
            const dir = path.join(server.dataDir, 'reports');
            require('node:fs').mkdirSync(dir, { recursive: true });
            shell.openPath(dir);
          }
        },
        { type: 'separator' },
        isMac ? { role: 'close' } : { role: 'quit' }
      ]
    },
    { role: 'editMenu' },
    {
      label: 'View',
      submenu: [{ role: 'reload' }, { role: 'toggleDevTools' }, { type: 'separator' }, { role: 'resetZoom' }, { role: 'zoomIn' }, { role: 'zoomOut' }, { type: 'separator' }, { role: 'togglefullscreen' }]
    },
    { role: 'windowMenu' },
    {
      role: 'help',
      submenu: [
        {
          label: 'How Players Join',
          click: () =>
            dialog.showMessageBox(win, {
              type: 'info',
              message: 'How players join',
              detail:
                `Players need to be on the same Wi-Fi as this Mac. They open ${joinUrl()} on their phone ` +
                'and type the game PIN, or scan the QR code in the lobby.\n\n' +
                'If phones cannot connect, allow Rahoot in System Settings › Network › Firewall, ' +
                'and check that the Wi-Fi does not isolate devices from each other (guest networks often do).'
            })
        }
      ]
    }
  ];
  Menu.setApplicationMenu(Menu.buildFromTemplate(template));
}

app.on('window-all-closed', () => {
  app.quit();
});

app.on('before-quit', () => {
  if (server) server.close();
});
