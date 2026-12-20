'use strict';
// The only place that touches the user's photos on disk. The renderer never sees or
// sends raw paths for reading: it gets opaque ids for files the user picked, dropped
// or opened with the app, and can only read those.

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');
const { sniff, KIND_LABEL } = require('../shared/sniff');
const { readHeifColorInfo } = require('../shared/heif-box');
const { jpegInfo } = require('./pdf-writer');

/** Pixel count from headers only, so huge photos can be scheduled carefully. 0 = unknown. */
function probePixels(head, kind) {
  try {
    if (kind === 'heic' || kind === 'heif' || kind === 'avif') {
      const info = readHeifColorInfo(new Uint8Array(head.buffer, head.byteOffset, head.byteLength));
      return info.width * info.height;
    }
    if (kind === 'png' && head.length > 24) return head.readUInt32BE(16) * head.readUInt32BE(20);
    if (kind === 'jpeg') { const j = jpegInfo(head); return j.width * j.height; }
  } catch (_) { /* unknown */ }
  return 0;
}

const MAX_IMAGE_BYTES = 400 * 1024 * 1024;
const MAX_AUDIO_BYTES = 300 * 1024 * 1024;
const MAX_FILES_PER_ADD = 2000;
const MAX_DIR_DEPTH = 4;
const IMAGE_EXT = /\.(heic|heif|hif|avif|jpe?g|png|webp)$/i;
const AUDIO_EXT = /\.(mp3|m4a|aac|ogg|oga|opus|wav|flac|webm)$/i;

function friendlyFsError(err) {
  switch (err && err.code) {
    case 'ENOENT': return 'The file was moved or deleted.';
    case 'EACCES':
    case 'EPERM': return 'Windows denied access to this file.';
    case 'EBUSY': return 'Another program is using this file.';
    case 'EISDIR': return 'This is a folder, not a photo.';
    case 'ETIMEDOUT':
    case 'EIO':
    case 'UNKNOWN':
      // OneDrive "online-only" files fail like this when the download can't happen.
      return 'The file could not be read. If it lives in OneDrive, make sure it is downloaded ("Always keep on this device").';
    default: return (err && err.message) || 'The file could not be read.';
  }
}

async function readHead(file, n = 64) {
  const fh = await fsp.open(file, 'r');
  try {
    const buf = Buffer.alloc(n);
    const { bytesRead } = await fh.read(buf, 0, n, 0);
    return buf.subarray(0, bytesRead);
  } finally {
    await fh.close();
  }
}

class FileRegistry {
  constructor() {
    this.byId = new Map();
    this.idByPath = new Map();
  }

  key(p) {
    const n = path.resolve(p).normalize('NFC');
    return process.platform === 'win32' ? n.toLowerCase() : n;
  }

  get(id) { return this.byId.get(id) || null; }

  forget(id) {
    const e = this.byId.get(id);
    if (!e) return;
    this.byId.delete(id);
    this.idByPath.delete(this.key(e.path));
  }

  /** Expands folders and validates every file by its magic bytes. */
  async addImages(paths) {
    const added = [];
    const rejected = [];
    const duplicates = [];
    const queue = [];
    for (const p of paths) if (typeof p === 'string' && p) queue.push({ p, depth: 0, explicit: true });
    while (queue.length) {
      const { p, depth, explicit } = queue.shift();
      if (added.length + rejected.length >= MAX_FILES_PER_ADD) {
        rejected.push({ name: path.basename(p), reason: `Only ${MAX_FILES_PER_ADD} files can be added at once.` });
        break;
      }
      let st;
      try {
        st = await fsp.stat(p);
      } catch (err) {
        rejected.push({ name: path.basename(p), reason: friendlyFsError(err) });
        continue;
      }
      if (st.isDirectory()) {
        if (depth >= MAX_DIR_DEPTH) continue;
        let names = [];
        try { names = await fsp.readdir(p); } catch (err) { rejected.push({ name: path.basename(p), reason: friendlyFsError(err) }); continue; }
        names.sort((a, b) => a.localeCompare(b, undefined, { numeric: true, sensitivity: 'base' }));
        for (const n of names) {
          if (n.startsWith('.') || n.startsWith('~$')) continue;
          const child = path.join(p, n);
          // Inside folders only look at image-looking names; Explorer-picked files are always sniffed.
          if (IMAGE_EXT.test(n)) queue.push({ p: child, depth: depth + 1, explicit: false });
          else if (!path.extname(n)) queue.push({ p: child, depth: depth + 1, explicit: false }); // maybe a subfolder
        }
        continue;
      }
      if (!st.isFile()) continue;
      const name = path.basename(p);
      if (st.size === 0) { rejected.push({ name, reason: 'The file is empty.' }); continue; }
      if (st.size > MAX_IMAGE_BYTES) { rejected.push({ name, reason: 'The file is larger than 400 MB.' }); continue; }
      const k = this.key(p);
      if (this.idByPath.has(k)) { duplicates.push(name); continue; }
      let info;
      let head;
      try {
        head = await readHead(p, 256 * 1024);
        info = sniff(head);
      } catch (err) {
        rejected.push({ name, reason: friendlyFsError(err) });
        continue;
      }
      if (!info) {
        if (explicit) rejected.push({ name, reason: 'This is not a HEIC, HEIF, JPEG, PNG, WebP or AVIF image.' });
        continue;
      }
      if (info.sequenceOnly) {
        rejected.push({ name, reason: 'This is a HEIF image sequence (burst or animation), not a single photo.' });
        continue;
      }
      const id = crypto.randomUUID();
      const ext = path.extname(name).slice(1).toLowerCase();
      const entry = {
        id,
        path: p,
        name,
        size: st.size,
        mtimeMs: st.mtimeMs,
        kind: info.kind,
        kindLabel: KIND_LABEL[info.kind],
        // e.g. a ".heic" file that is really a JPEG. We decode by content, but tell the user.
        extensionMismatch: !!ext && !extMatches(ext, info.kind),
        pixels: probePixels(head, info.kind),
        role: 'image',
      };
      this.byId.set(id, entry);
      this.idByPath.set(k, id);
      added.push(entry);
    }
    return { added: added.map(publicEntry), rejected, duplicates };
  }

  async addAudio(paths) {
    const added = [];
    for (const p of paths) {
      try {
        const st = await fsp.stat(p);
        if (!st.isFile() || st.size === 0 || st.size > MAX_AUDIO_BYTES || !AUDIO_EXT.test(p)) continue;
        const id = crypto.randomUUID();
        const entry = { id, path: p, name: path.basename(p), size: st.size, role: 'audio' };
        this.byId.set(id, entry);
        added.push({ id, name: entry.name });
      } catch (_) { /* skip missing music files silently */ }
    }
    return added;
  }

  async read(id) {
    const e = this.byId.get(id);
    if (!e) throw new Error('Unknown file.');
    try {
      return await fsp.readFile(e.path);
    } catch (err) {
      const e2 = new Error(friendlyFsError(err));
      e2.code = err.code;
      throw e2;
    }
  }
}

function extMatches(ext, kind) {
  switch (kind) {
    case 'heic':
    case 'heif': return ['heic', 'heif', 'hif'].includes(ext);
    case 'avif': return ext === 'avif';
    case 'jpeg': return ['jpg', 'jpeg', 'jpe', 'jfif'].includes(ext);
    case 'png': return ext === 'png';
    case 'webp': return ext === 'webp';
    default: return false;
  }
}

function publicEntry(e) {
  // Folder shown as a hint only; the full path never needs to leave the main process.
  return { id: e.id, name: e.name, size: e.size, mtimeMs: e.mtimeMs, kind: e.kind, kindLabel: e.kindLabel, extensionMismatch: e.extensionMismatch, pixels: e.pixels, folder: path.basename(path.dirname(e.path)) };
}

module.exports = { FileRegistry, friendlyFsError, IMAGE_EXT, AUDIO_EXT };
