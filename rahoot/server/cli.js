#!/usr/bin/env node
'use strict';

// Runs Rahoot as a web server: `npm run serve` (or `node server/cli.js`).
//
// Environment variables:
//   PORT                   port to listen on (default 3456)
//   HOST                   address to bind (default 0.0.0.0)
//   RAHOOT_HOST_PASSWORD   password for the host pages; if unset, a random one is made and printed
//   RAHOOT_OPEN_HOST=1     no password at all (only on a machine nobody else can reach)
//   RAHOOT_DATA_DIR        where quizzes and reports are kept (default ./rahoot-data)
//   RAHOOT_PUBLIC_URL      the address players type, e.g. https://quiz.example.org (shown in the lobby)

const crypto = require('node:crypto');
const path = require('node:path');
const { startServer } = require('./index');

(async () => {
  const open = process.env.RAHOOT_OPEN_HOST === '1';
  let hostKey = process.env.RAHOOT_HOST_PASSWORD || null;
  let generated = false;
  // Under Phusion Passenger (cPanel's "Setup Node.js App", used by Bluehost and similar hosts) nobody sees this
  // console, so a password made up here could never be read: insist on one being set instead.
  const passenger = typeof PhusionPassenger !== 'undefined' || Boolean(process.env.PASSENGER_APP_ENV);
  if (!hostKey && !open && passenger) {
    throw new Error('Set the environment variable RAHOOT_HOST_PASSWORD in "Setup Node.js App", then restart the app.');
  }
  if (!hostKey && !open) {
    hostKey = crypto.randomBytes(9).toString('base64url');
    generated = true;
  }

  const srv = await startServer({
    port: Number(process.env.PORT) || 3456,
    host: process.env.HOST || '0.0.0.0',
    dataDir: path.resolve(process.env.RAHOOT_DATA_DIR || 'rahoot-data'),
    hostKey,
    publicUrl: process.env.RAHOOT_PUBLIC_URL ? process.env.RAHOOT_PUBLIC_URL.replace(/\/+$/, '') : undefined
  });

  const base = process.env.RAHOOT_PUBLIC_URL ? process.env.RAHOOT_PUBLIC_URL.replace(/\/+$/, '') : srv.localUrl;
  console.log('');
  console.log('  Rahoot is running.');
  console.log(`  Host the quiz:  ${base}/host${generated ? `#key=${hostKey}` : ''}`);
  if (generated) console.log(`  Host password:  ${hostKey}   (set RAHOOT_HOST_PASSWORD to choose your own)`);
  if (open) console.log('  Warning: RAHOOT_OPEN_HOST=1, so anyone who can reach this server can edit and host quizzes.');
  console.log(`  Players join:   ${process.env.RAHOOT_PUBLIC_URL ? base : srv.lanUrls()[0] || srv.localUrl}`);
  console.log(`  Quizzes saved in ${srv.dataDir}`);
  console.log('');

  const stop = () => srv.close().then(() => process.exit(0));
  process.on('SIGINT', stop);
  process.on('SIGTERM', stop);
})().catch((err) => {
  console.error(err.code === 'EADDRINUSE' ? `Port ${process.env.PORT || 3456} is in use. Set PORT to another number.` : err);
  process.exit(1);
});
