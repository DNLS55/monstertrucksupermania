'use strict';
// Safe, collision-free Windows file names for "one PDF per photo" export.

const RESERVED = /^(con|prn|aux|nul|com[0-9¹²³]|lpt[0-9¹²³]|conin\$|conout\$)$/i;
const MAX_BASE = 120; // characters, leaves room for " (999).pdf" and deep folders

function stripExtension(name) {
  const i = name.lastIndexOf('.');
  return i > 0 ? name.slice(0, i) : name;
}

/** Make one path segment safe on NTFS/FAT/OneDrive, keeping Unicode intact. */
function sanitizeBaseName(name, fallback = 'Photo') {
  let s = String(name || '').normalize('NFC');
  // Control chars and characters Windows forbids in names.
  s = s.replace(/[\u0000-\u001f\u007f<>:"/\\|?*]/g, '_');
  // Windows silently drops trailing dots and spaces; leading spaces confuse people.
  s = s.replace(/^[\s.]+/, '').replace(/[\s.]+$/, '');
  // Avoid splitting a surrogate pair when truncating.
  if (s.length > MAX_BASE) {
    s = Array.from(s).slice(0, MAX_BASE).join('').replace(/[\s.]+$/, '');
  }
  if (!s) s = fallback;
  // "CON", "nul.tar", "COM1 " are all reserved device names, regardless of extension.
  // Windows treats "NUL.anything" as the device too, so the marker goes right after the stem.
  const dot = s.indexOf('.');
  const stem = (dot < 0 ? s : s.slice(0, dot)).trim();
  if (RESERVED.test(stem)) s = dot < 0 ? `${s}_` : `${s.slice(0, dot)}_${s.slice(dot)}`;
  return s;
}

/**
 * Allocates unique "<base>.pdf" names, case-insensitively (NTFS is case-insensitive),
 * against names already in the folder and names handed out earlier in this batch.
 */
class NameAllocator {
  /** @param {Iterable<string>} existingNames names already present in the target folder */
  constructor(existingNames = []) {
    this.taken = new Set();
    for (const n of existingNames) this.taken.add(this.key(n));
  }

  key(n) {
    return String(n).normalize('NFC').toLocaleLowerCase('en-US');
  }

  /** @param {string} originalFileName e.g. "IMG_0001.HEIC" */
  allocate(originalFileName, ext = '.pdf', maxLength = Infinity) {
    let base = sanitizeBaseName(stripExtension(originalFileName));
    if (Number.isFinite(maxLength)) {
      const room = Math.max(8, maxLength - ext.length - 6);
      if (base.length > room) base = Array.from(base).slice(0, room).join('').replace(/[\s.]+$/, '') || 'Photo';
    }
    let candidate = base + ext;
    for (let i = 2; this.taken.has(this.key(candidate)); i++) candidate = `${base} (${i})${ext}`;
    this.taken.add(this.key(candidate));
    return candidate;
  }
}

module.exports = { sanitizeBaseName, stripExtension, NameAllocator, RESERVED };
