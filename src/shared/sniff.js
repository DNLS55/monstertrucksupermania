'use strict';
// Identify an image by its magic bytes, never by its file extension.
// iPhones, Android phones and messaging apps regularly produce files whose
// extension lies (".heic" files that are really JPEGs and vice versa).

const HEIC_BRANDS = new Set(['heic', 'heix', 'hevc', 'hevx', 'heim', 'heis', 'hevm', 'hevs']);
const HEIF_GENERIC = new Set(['mif1', 'msf1', 'mif2', 'miaf']);
const AVIF_BRANDS = new Set(['avif', 'avis']);
const SEQUENCE_BRANDS = new Set(['msf1', 'hevc', 'hevx', 'hevs', 'avis']);

function ascii(buf, start, len) {
  let s = '';
  for (let i = start; i < start + len && i < buf.length; i++) s += String.fromCharCode(buf[i]);
  return s;
}

function readU32(buf, o) {
  return ((buf[o] << 24) >>> 0) + (buf[o + 1] << 16) + (buf[o + 2] << 8) + buf[o + 3];
}

/**
 * @param {Uint8Array} buf the first bytes of a file (at least 64 recommended)
 * @returns {{kind: 'heic'|'heif'|'avif'|'jpeg'|'png'|'webp', brands?: string[], sequenceOnly?: boolean} | null}
 */
function sniff(buf) {
  if (!buf || buf.length < 12) return null;
  if (buf[0] === 0xff && buf[1] === 0xd8 && buf[2] === 0xff) return { kind: 'jpeg' };
  if (buf[0] === 0x89 && ascii(buf, 1, 3) === 'PNG' && buf[4] === 0x0d && buf[5] === 0x0a) return { kind: 'png' };
  if (ascii(buf, 0, 4) === 'RIFF' && ascii(buf, 8, 4) === 'WEBP') return { kind: 'webp' };
  if (ascii(buf, 4, 4) === 'ftyp') {
    const size = readU32(buf, 0);
    const major = ascii(buf, 8, 4);
    const brands = [major];
    const end = Math.min(size, buf.length);
    for (let o = 16; o + 4 <= end; o += 4) brands.push(ascii(buf, o, 4));
    const has = (set) => brands.some((b) => set.has(b));
    // Image (still) brands win over sequence brands: an iPhone Live Photo still
    // is 'heic', a .heics burst/sequence is 'msf1'/'hevc' with no 'mif1'.
    const hasStill = brands.includes('mif1') || brands.includes('mif2') || brands.includes('heic') ||
      brands.includes('heix') || brands.includes('avif') || brands.includes('miaf');
    const sequenceOnly = !hasStill && has(SEQUENCE_BRANDS);
    if (AVIF_BRANDS.has(major) || (!has(HEIC_BRANDS) && has(AVIF_BRANDS))) {
      return { kind: 'avif', brands, sequenceOnly };
    }
    if (has(HEIC_BRANDS)) return { kind: 'heic', brands, sequenceOnly };
    if (has(HEIF_GENERIC)) return { kind: 'heif', brands, sequenceOnly };
    return null;
  }
  return null;
}

const KIND_LABEL = { heic: 'HEIC', heif: 'HEIF', avif: 'AVIF', jpeg: 'JPEG', png: 'PNG', webp: 'WebP' };

module.exports = { sniff, KIND_LABEL };
