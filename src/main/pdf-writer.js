'use strict';
// Streaming PDF writer for JPEG pages.
//
// Why not build the whole PDF in memory (pdf-lib)? A merged export of 200 phone photos
// is easily 1 GB of JPEG data. Here each page's JPEG is appended to a temporary file
// as soon as it arrives and then dropped, so memory stays flat however long the batch.
// The temporary file sits next to the destination and is only renamed into place once
// the PDF is complete, so a crash or cancel never leaves a half-written PDF behind.

const fs = require('fs');
const fsp = fs.promises;
const path = require('path');
const crypto = require('crypto');

const PT_PER_INCH = 72;
const PAGE_SIZES = {
  a4: [595.28, 841.89],
  letter: [612, 792],
  legal: [612, 1008],
};
const MARGINS = { none: 0, small: 18, normal: 36 };

function pdfDate(d = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  const off = -d.getTimezoneOffset();
  const sign = off >= 0 ? '+' : '-';
  const a = Math.abs(off);
  return `D:${d.getFullYear()}${p(d.getMonth() + 1)}${p(d.getDate())}${p(d.getHours())}${p(d.getMinutes())}${p(d.getSeconds())}${sign}${p(Math.floor(a / 60))}'${p(a % 60)}'`;
}

/** PDF text string as UTF-16BE hex with BOM: safe for any Unicode (é, CJK, emoji). */
function pdfText(s) {
  const str = String(s);
  let hex = 'FEFF';
  for (let i = 0; i < str.length; i++) hex += str.charCodeAt(i).toString(16).padStart(4, '0').toUpperCase();
  return `<${hex}>`;
}

function num(n) {
  const r = Math.round(n * 1000) / 1000;
  return Number.isInteger(r) ? String(r) : r.toFixed(3).replace(/0+$/, '').replace(/\.$/, '');
}

/**
 * Works out the page box and where the photo goes on it.
 * @param {number} imgW pixel width (after rotation)
 * @param {number} imgH pixel height (after rotation)
 * @param {{pageSize: 'photo'|'a4'|'letter'|'legal', orientation: 'auto'|'portrait'|'landscape', margin: 'none'|'small'|'normal'}} opts
 */
function layoutPage(imgW, imgH, opts = {}) {
  const pageSize = opts.pageSize || 'a4';
  const margin = MARGINS[opts.margin] ?? MARGINS.small;
  const landscapeImg = imgW > imgH;
  if (pageSize === 'photo') {
    // Page shaped like the photo, long edge as long as A4's, so it prints and
    // reads at a normal size instead of a 56-inch page for a 4032 px image.
    const longEdge = PAGE_SIZES.a4[1];
    const scale = longEdge / Math.max(imgW, imgH);
    const w = imgW * scale + 2 * margin;
    const h = imgH * scale + 2 * margin;
    return { pageW: w, pageH: h, x: margin, y: margin, w: imgW * scale, h: imgH * scale };
  }
  let [pw, ph] = PAGE_SIZES[pageSize] || PAGE_SIZES.a4;
  const orientation = opts.orientation || 'auto';
  const wantLandscape = orientation === 'landscape' || (orientation === 'auto' && landscapeImg);
  if (wantLandscape) [pw, ph] = [ph, pw];
  const boxW = pw - 2 * margin;
  const boxH = ph - 2 * margin;
  const scale = Math.min(boxW / imgW, boxH / imgH);
  const w = imgW * scale;
  const h = imgH * scale;
  return { pageW: pw, pageH: ph, x: (pw - w) / 2, y: (ph - h) / 2, w, h };
}

/** Reads width/height/components from a baseline or progressive JPEG's SOF marker. */
function jpegInfo(buf) {
  if (buf[0] !== 0xff || buf[1] !== 0xd8) throw new Error('Page image is not a JPEG');
  let o = 2;
  while (o + 9 < buf.length) {
    if (buf[o] !== 0xff) { o++; continue; }
    const marker = buf[o + 1];
    if (marker === 0xd8 || marker === 0x01 || (marker >= 0xd0 && marker <= 0xd7)) { o += 2; continue; }
    const len = (buf[o + 2] << 8) | buf[o + 3];
    if (marker >= 0xc0 && marker <= 0xcf && marker !== 0xc4 && marker !== 0xc8 && marker !== 0xcc) {
      return { height: (buf[o + 5] << 8) | buf[o + 6], width: (buf[o + 7] << 8) | buf[o + 8], components: buf[o + 9] };
    }
    o += 2 + len;
  }
  throw new Error('JPEG has no frame header');
}

class PdfWriter {
  /**
   * @param {string} finalPath where the finished PDF should end up
   * @param {{title?: string}} meta
   */
  constructor(finalPath, meta = {}) {
    this.finalPath = finalPath;
    this.title = meta.title || path.basename(finalPath, path.extname(finalPath));
    const dir = path.dirname(finalPath);
    this.tempPath = path.join(dir, `.${crypto.randomBytes(6).toString('hex')}.andrew-and-blue.partial`);
    this.fh = null;
    this.offset = 0;
    this.xref = [null]; // xref[n] = byte offset of object n
    this.pageIds = [];
    this.nextId = 3; // 1 = catalog, 2 = page tree
    this.closed = false;
  }

  async open() {
    this.fh = await fsp.open(this.tempPath, 'wx');
    // Binary comment marks the file as binary for transfer tools.
    await this.write(Buffer.from('%PDF-1.7\n%\xE2\xE3\xCF\xD3\n', 'latin1'));
    return this;
  }

  async write(buf) {
    let done = 0;
    while (done < buf.length) {
      const { bytesWritten } = await this.fh.write(buf, done, buf.length - done, this.offset + done);
      done += bytesWritten;
    }
    this.offset += buf.length;
  }

  async object(id, body, stream) {
    this.xref[id] = this.offset;
    if (stream) {
      await this.write(Buffer.from(`${id} 0 obj\n${body}\nstream\n`, 'latin1'));
      await this.write(stream);
      await this.write(Buffer.from('\nendstream\nendobj\n', 'latin1'));
    } else {
      await this.write(Buffer.from(`${id} 0 obj\n${body}\nendobj\n`, 'latin1'));
    }
  }

  /**
   * @param {Uint8Array} jpeg sRGB JPEG bytes (already rotated)
   * @param {object} layoutOpts see layoutPage
   */
  async addJpegPage(jpeg, layoutOpts) {
    if (this.closed) throw new Error('PDF already finished');
    const buf = Buffer.from(jpeg.buffer, jpeg.byteOffset, jpeg.byteLength);
    const info = jpegInfo(buf);
    const colorSpace = info.components === 1 ? '/DeviceGray' : info.components === 4 ? '/DeviceCMYK' : '/DeviceRGB';
    const L = layoutPage(info.width, info.height, layoutOpts);
    const imgId = this.nextId++;
    const contentId = this.nextId++;
    const pageId = this.nextId++;
    await this.object(imgId,
      `<< /Type /XObject /Subtype /Image /Width ${info.width} /Height ${info.height} /ColorSpace ${colorSpace} /BitsPerComponent 8 /Filter /DCTDecode /Length ${buf.length} >>`,
      buf);
    const content = Buffer.from(`q\n${num(L.w)} 0 0 ${num(L.h)} ${num(L.x)} ${num(L.y)} cm\n/Im0 Do\nQ\n`, 'latin1');
    await this.object(contentId, `<< /Length ${content.length} >>`, content);
    await this.object(pageId,
      `<< /Type /Page /Parent 2 0 R /MediaBox [0 0 ${num(L.pageW)} ${num(L.pageH)}] /Resources << /XObject << /Im0 ${imgId} 0 R >> /ProcSet [/PDF /ImageC /ImageB] >> /Contents ${contentId} 0 R >>`);
    this.pageIds.push(pageId);
    return { width: info.width, height: info.height, pageW: L.pageW, pageH: L.pageH };
  }

  get pageCount() { return this.pageIds.length; }

  /** Writes page tree, info, xref and trailer, then moves the file into place. */
  async finish() {
    if (!this.pageIds.length) throw new Error('No pages to write');
    const infoId = this.nextId++;
    await this.object(2, `<< /Type /Pages /Count ${this.pageIds.length} /Kids [${this.pageIds.map((i) => `${i} 0 R`).join(' ')}] >>`);
    const now = pdfDate();
    await this.object(infoId, `<< /Title ${pdfText(this.title)} /Producer ${pdfText('Andréw & Blue')} /Creator ${pdfText('Andréw & Blue HEIC to PDF')} /CreationDate (${now}) /ModDate (${now}) >>`);
    await this.object(1, '<< /Type /Catalog /Pages 2 0 R /ViewerPreferences << /DisplayDocTitle true >> >>');
    const size = this.nextId;
    const xrefOffset = this.offset;
    let xref = `xref\n0 ${size}\n0000000000 65535 f \n`;
    for (let i = 1; i < size; i++) {
      const off = this.xref[i];
      xref += off === undefined || off === null ? '0000000000 65535 f \n' : `${String(off).padStart(10, '0')} 00000 n \n`;
    }
    const id = crypto.randomBytes(16).toString('hex').toUpperCase();
    xref += `trailer\n<< /Size ${size} /Root 1 0 R /Info ${infoId} 0 R /ID [<${id}> <${id}>] >>\nstartxref\n${xrefOffset}\n%%EOF\n`;
    await this.write(Buffer.from(xref, 'latin1'));
    await this.fh.sync();
    await this.fh.close();
    this.fh = null;
    this.closed = true;
    let finalPath = this.finalPath;
    let lockedOriginal = false;
    try {
      await renameWithRetry(this.tempPath, finalPath);
    } catch (err) {
      if (!['EPERM', 'EBUSY', 'EACCES'].includes(err.code)) {
        await fsp.rm(this.tempPath, { force: true }).catch(() => {});
        throw err;
      }
      // The old file is probably open in a PDF viewer. Keep the user's work under a new name.
      lockedOriginal = true;
      finalPath = await placeBesideLocked(this.tempPath, this.finalPath);
    }
    return { path: finalPath, pages: this.pageIds.length, bytes: this.offset, lockedOriginal };
  }

  async abort() {
    this.closed = true;
    try { if (this.fh) await this.fh.close(); } catch (_) { /* already closed */ }
    this.fh = null;
    await fsp.rm(this.tempPath, { force: true }).catch(() => {});
  }
}

/**
 * Windows Defender, OneDrive sync and Explorer's preview pane briefly lock fresh files,
 * which makes a plain rename fail with EPERM/EBUSY. Retry for a short while.
 */
async function renameWithRetry(from, to, attempts = 8) {
  for (let i = 0; ; i++) {
    try {
      await fsp.rename(from, to);
      return;
    } catch (err) {
      const retryable = ['EPERM', 'EBUSY', 'EACCES'].includes(err.code);
      if (!retryable || i >= attempts - 1) throw err;
      await new Promise((r) => setTimeout(r, 150 * (i + 1)));
    }
  }
}

async function placeBesideLocked(tempPath, wanted) {
  const ext = path.extname(wanted);
  const base = wanted.slice(0, wanted.length - ext.length);
  for (let i = 2; i < 100; i++) {
    const candidate = `${base} (${i})${ext}`;
    if (fs.existsSync(candidate)) continue;
    try {
      await renameWithRetry(tempPath, candidate, 3);
      return candidate;
    } catch (_) { /* try the next name */ }
  }
  await fsp.rm(tempPath, { force: true }).catch(() => {});
  const err = new Error('The PDF could not be saved because the file is locked by another program.');
  err.code = 'ELOCKED';
  throw err;
}

module.exports = { PdfWriter, layoutPage, jpegInfo, pdfText, PAGE_SIZES, MARGINS, PT_PER_INCH };
