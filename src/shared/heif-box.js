'use strict';
// Minimal ISOBMFF/HEIF box reader. libheif hands us RGB values in the photo's own
// colour space but does not tell the browser which space that is. iPhones shoot in
// Display P3; if those values are shown as sRGB, skin and sky look dull and washed out.
// We read the primary item's 'colr' property ourselves so the renderer can tag the
// pixels correctly and let Chromium convert them to sRGB for the PDF.

function u8(b, o) { return b[o]; }
function u16(b, o) { return (b[o] << 8) | b[o + 1]; }
function u32(b, o) { return ((b[o] << 24) >>> 0) + (b[o + 1] << 16) + (b[o + 2] << 8) + b[o + 3]; }
function s15f16(b, o) { const v = u32(b, o) | 0; return v / 65536; }
function type(b, o) { return String.fromCharCode(b[o], b[o + 1], b[o + 2], b[o + 3]); }

/** Iterate child boxes in [start, end). Yields {type, start, headerSize, end}. */
function* boxes(b, start, end) {
  let o = start;
  while (o + 8 <= end) {
    let size = u32(b, o);
    const t = type(b, o + 4);
    let header = 8;
    if (size === 1) {
      if (o + 16 > end) return;
      const hi = u32(b, o + 8);
      const lo = u32(b, o + 12);
      size = hi * 4294967296 + lo;
      header = 16;
    } else if (size === 0) {
      size = end - o;
    }
    if (size < header || o + size > end) return;
    yield { type: t, start: o, headerSize: header, end: o + size };
    o += size;
  }
}

function find(b, start, end, t) {
  for (const x of boxes(b, start, end)) if (x.type === t) return x;
  return null;
}

/** Parse an ICC profile just enough to classify its gamut. */
function classifyIcc(icc) {
  if (icc.length < 132) return { space: 'srgb', profile: 'unknown ICC' };
  const tagCount = u32(icc, 128);
  let desc = '';
  let redX = null;
  for (let i = 0; i < tagCount && 132 + i * 12 + 12 <= icc.length; i++) {
    const p = 132 + i * 12;
    const sig = type(icc, p);
    const off = u32(icc, p + 4);
    const len = u32(icc, p + 8);
    if (off + len > icc.length) continue;
    const ttype = type(icc, off);
    if (sig === 'desc') {
      if (ttype === 'desc') {
        const n = u32(icc, off + 8);
        for (let k = 0; k < n - 1 && off + 12 + k < icc.length; k++) desc += String.fromCharCode(icc[off + 12 + k]);
      } else if (ttype === 'mluc') {
        const recLen = u32(icc, off + 12);
        if (u32(icc, off + 8) > 0 && recLen === 12) {
          const sLen = u32(icc, off + 20);
          const sOff = u32(icc, off + 24);
          for (let k = 0; k + 1 < sLen && off + sOff + k + 1 < icc.length; k += 2) {
            desc += String.fromCharCode(u16(icc, off + sOff + k));
          }
        }
      }
    } else if (sig === 'rXYZ' && ttype === 'XYZ ') {
      redX = s15f16(icc, off + 8);
    }
  }
  desc = desc.trim();
  if (/p3/i.test(desc)) return { space: 'display-p3', profile: desc };
  if (/srgb|iec61966|bt\.?709|rec\.?\s?709/i.test(desc)) return { space: 'srgb', profile: desc };
  // Unknown name: judge by where the red primary sits (D50 PCS). sRGB red X≈0.436,
  // Display P3≈0.515, Adobe RGB≈0.609. Anything clearly wider than sRGB is shown via P3,
  // which is far closer than pretending it is sRGB.
  if (redX !== null && redX > 0.47) return { space: 'display-p3', profile: desc || 'wide-gamut ICC' };
  return { space: 'srgb', profile: desc || 'ICC' };
}

function classifyNclx(primaries) {
  // ITU-T H.273 colour primaries: 1 = BT.709/sRGB, 12 = Display P3 (SMPTE EG 432-1),
  // 11 = DCI-P3, 9 = BT.2020. P3 is the nearest canvas colour space for the wide ones.
  if (primaries === 12 || primaries === 11 || primaries === 9) return { space: 'display-p3', profile: `nclx primaries ${primaries}` };
  return { space: 'srgb', profile: `nclx primaries ${primaries}` };
}

function parseColr(b, box) {
  const o = box.start + box.headerSize;
  const ctype = type(b, o);
  if (ctype === 'nclx') return classifyNclx(u16(b, o + 4));
  if (ctype === 'prof' || ctype === 'rICC') return classifyIcc(b.subarray(o + 4, box.end));
  return null;
}

/**
 * @param {Uint8Array} b whole file
 * @returns {{space: 'srgb'|'display-p3', profile: string, itemCount: number, width: number, height: number}}
 * width/height come from the primary item's 'ispe' (before rotation); 0 if unknown.
 */
function readHeifColorInfo(b) {
  const result = { space: 'srgb', profile: 'none (assumed sRGB)', itemCount: 0, width: 0, height: 0 };
  try {
    const meta = find(b, 0, b.length, 'meta');
    if (!meta) return result;
    const mStart = meta.start + meta.headerSize + 4; // FullBox
    let primary = null;
    const pitm = find(b, mStart, meta.end, 'pitm');
    if (pitm) {
      const v = u8(b, pitm.start + pitm.headerSize);
      primary = v === 0 ? u16(b, pitm.start + pitm.headerSize + 4) : u32(b, pitm.start + pitm.headerSize + 4);
    }
    const iinf = find(b, mStart, meta.end, 'iinf');
    if (iinf) {
      const v = u8(b, iinf.start + iinf.headerSize);
      result.itemCount = v === 0 ? u16(b, iinf.start + iinf.headerSize + 4) : u32(b, iinf.start + iinf.headerSize + 4);
    }
    const iprp = find(b, mStart, meta.end, 'iprp');
    if (!iprp) return result;
    const ipco = find(b, iprp.start + iprp.headerSize, iprp.end, 'ipco');
    if (!ipco) return result;
    const props = Array.from(boxes(b, ipco.start + ipco.headerSize, ipco.end));
    const colrIndexes = [];
    props.forEach((p, i) => { if (p.type === 'colr') colrIndexes.push(i + 1); });

    let chosen = null;
    let ispe = null;
    const ipma = find(b, iprp.start + iprp.headerSize, iprp.end, 'ipma');
    if (ipma && primary !== null) {
      const base = ipma.start + ipma.headerSize;
      const version = u8(b, base);
      const flags = (u8(b, base + 1) << 16) | (u8(b, base + 2) << 8) | u8(b, base + 3);
      let o = base + 4;
      const count = u32(b, o); o += 4;
      for (let e = 0; e < count && o < ipma.end; e++) {
        const id = version < 1 ? u16(b, o) : u32(b, o);
        o += version < 1 ? 2 : 4;
        const n = u8(b, o); o += 1;
        for (let a = 0; a < n; a++) {
          let idx;
          if (flags & 1) { idx = u16(b, o) & 0x7fff; o += 2; } else { idx = u8(b, o) & 0x7f; o += 1; }
          if (id === primary && !chosen && colrIndexes.includes(idx)) chosen = props[idx - 1];
          if (id === primary && !ispe && props[idx - 1] && props[idx - 1].type === 'ispe') ispe = props[idx - 1];
        }
      }
    }
    if (ispe) {
      const o = ispe.start + ispe.headerSize + 4;
      result.width = u32(b, o);
      result.height = u32(b, o + 4);
    }
    if (!colrIndexes.length) return result;
    // Grid images often carry colr only on their tiles; any colr is then representative.
    const colr = chosen || props[colrIndexes[0] - 1];
    const info = parseColr(b, colr);
    if (info) Object.assign(result, info);
  } catch (_) {
    // Malformed boxes: fall back to sRGB, decoding itself will report real errors.
  }
  return result;
}

module.exports = { readHeifColorInfo, classifyIcc };
