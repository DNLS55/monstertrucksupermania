// Decoder worker: every heavy pixel operation happens here, off the UI thread.
// One photo at a time, full-size pixels are dropped as soon as the JPEG is made.

import libheifFactory from 'libheif-js/libheif-wasm/libheif-bundle.mjs';
import { readHeifColorInfo } from '../shared/heif-box.js';

let libheif = null;
function lib() {
  if (!libheif) libheif = libheifFactory();
  return libheif;
}

class DecodeError extends Error {
  constructor(message, code) { super(message); this.code = code; }
}

function heapBytes() {
  try {
    const m = libheif;
    if (!m) return 0;
    const heap = m.HEAPU8 || (m.wasmMemory && { byteLength: m.wasmMemory.buffer.byteLength });
    return heap ? heap.byteLength : 0;
  } catch (_) { return 0; }
}

/** Decodes the primary image of a HEIC/HEIF file to sRGB-ready ImageBitmap. */
async function decodeHeif(bytes) {
  const L = lib();
  const color = readHeifColorInfo(bytes);
  const decoder = new L.HeifDecoder();
  let images = [];
  try {
    images = decoder.decode(bytes);
    if (!images || !images.length) {
      throw new DecodeError('No still photo was found in this HEIF file. It may be damaged, or a video/sequence.', 'NO_IMAGE');
    }
    // Bursts, Live Photo stills and edited copies: the primary image is the photo the user sees.
    const primary = images.find((im) => im.is_primary()) || images[0];
    const width = primary.get_width();
    const height = primary.get_height();
    if (!width || !height) throw new DecodeError('This HEIF file has no image size.', 'BAD_SIZE');
    if (width * height > 200e6) throw new DecodeError(`This photo is too large (${width}×${height}).`, 'TOO_LARGE');
    const data = new Uint8ClampedArray(width * height * 4);
    await new Promise((resolve, reject) => {
      // libheif applies the HEIF 'irot'/'imir'/'clap' transforms itself, so the pixels are
      // already upright. EXIF Orientation must NOT be applied again (that is the classic
      // double-rotation bug); per the HEIF spec the EXIF tag is informational only.
      primary.display({ data, width, height }, (out) => (out ? resolve() : reject(new DecodeError('The HEIF image data could not be decoded. The file may be damaged or use an unsupported codec.', 'DECODE'))));
    });
    let imageData;
    try {
      imageData = new ImageData(data, width, height, { colorSpace: color.space });
    } catch (_) {
      imageData = new ImageData(data, width, height);
      color.space = 'srgb';
    }
    // Tagging the pixels with their real colour space lets Chromium convert P3 to sRGB
    // when we draw onto the sRGB canvas, instead of showing P3 numbers as sRGB.
    const bitmap = await createImageBitmap(imageData, { colorSpaceConversion: 'default', premultiplyAlpha: 'none' });
    return { bitmap, width, height, colorSpace: color.space, colorProfile: color.profile, imageCount: images.length };
  } finally {
    for (const im of images) { try { im.free(); } catch (_) { /* ignore */ } }
    try { if (decoder.decoder) L.heif_context_free(decoder.decoder); decoder.decoder = null; } catch (_) { /* ignore */ }
  }
}

async function decodeOther(bytes, kind) {
  const type = { jpeg: 'image/jpeg', png: 'image/png', webp: 'image/webp', avif: 'image/avif' }[kind] || '';
  const blob = new Blob([bytes], { type });
  try {
    // JPEG EXIF orientation is honoured here ('from-image'); colour profiles are managed by Chromium.
    const bitmap = await createImageBitmap(blob, { imageOrientation: 'from-image', colorSpaceConversion: 'default' });
    return { bitmap, width: bitmap.width, height: bitmap.height, colorSpace: 'srgb', colorProfile: 'managed by Chromium', imageCount: 1 };
  } catch (_) {
    throw new DecodeError('This image could not be decoded. The file may be damaged.', 'DECODE');
  }
}

async function decode(bytes, kind) {
  if (kind === 'heic' || kind === 'heif') return decodeHeif(bytes);
  if (kind === 'avif') {
    // Chromium decodes AVIF natively; fall back to libheif only if that fails.
    try { return await decodeOther(bytes, kind); } catch (_) { return decodeHeif(bytes); }
  }
  return decodeOther(bytes, kind);
}

/** Draws the bitmap rotated (clockwise degrees) and scaled into an sRGB canvas. */
function draw(bitmap, rotation, maxEdge) {
  const quarter = ((rotation % 360) + 360) % 360;
  const swap = quarter === 90 || quarter === 270;
  const srcW = bitmap.width;
  const srcH = bitmap.height;
  const scale = maxEdge ? Math.min(1, maxEdge / Math.max(srcW, srcH)) : 1;
  const dw = Math.max(1, Math.round(srcW * scale));
  const dh = Math.max(1, Math.round(srcH * scale));
  const outW = swap ? dh : dw;
  const outH = swap ? dw : dh;
  const canvas = new OffscreenCanvas(outW, outH);
  const ctx = canvas.getContext('2d', { alpha: false, colorSpace: 'srgb' });
  // Transparent PNG/HEIF areas become white paper, not black.
  ctx.fillStyle = '#ffffff';
  ctx.fillRect(0, 0, outW, outH);
  ctx.imageSmoothingEnabled = true;
  ctx.imageSmoothingQuality = 'high';
  ctx.translate(outW / 2, outH / 2);
  ctx.rotate((quarter * Math.PI) / 180);
  ctx.drawImage(bitmap, -dw / 2, -dh / 2, dw, dh);
  return canvas;
}

/** Large downscales look softer in one step; halve first, then finish. */
function stepDown(bitmapOrCanvas, maxEdge) {
  let src = bitmapOrCanvas;
  let w = src.width;
  let h = src.height;
  while (Math.max(w, h) / 2 >= maxEdge * 1.5) {
    w = Math.round(w / 2); h = Math.round(h / 2);
    const c = new OffscreenCanvas(w, h);
    const x = c.getContext('2d', { colorSpace: 'srgb' });
    x.imageSmoothingQuality = 'high';
    x.drawImage(src, 0, 0, w, h);
    if (src !== bitmapOrCanvas && src.close) src.close();
    src = c;
  }
  return src;
}

async function handleThumb(msg) {
  const d = await decode(new Uint8Array(msg.bytes), msg.kind);
  try {
    const small = stepDown(d.bitmap, msg.maxEdge);
    const canvas = draw(small, 0, msg.maxEdge);
    const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: 0.82 });
    return {
      thumb: blob,
      width: d.width,
      height: d.height,
      colorSpace: d.colorSpace,
      colorProfile: d.colorProfile,
      imageCount: d.imageCount,
    };
  } finally {
    d.bitmap.close();
  }
}

async function handleRender(msg) {
  const d = await decode(new Uint8Array(msg.bytes), msg.kind);
  let canvas;
  try {
    const src = msg.maxEdge ? stepDown(d.bitmap, msg.maxEdge) : d.bitmap;
    canvas = draw(src, msg.rotation || 0, msg.maxEdge || 0);
  } finally {
    d.bitmap.close();
  }
  const { width, height } = canvas;
  const blob = await canvas.convertToBlob({ type: 'image/jpeg', quality: msg.quality || 0.9 });
  canvas.width = 1; canvas.height = 1; // release the backing store now
  const jpeg = await blob.arrayBuffer();
  return { jpeg, width, height };
}

self.onmessage = async (e) => {
  const msg = e.data;
  try {
    let result;
    if (msg.type === 'thumb') result = await handleThumb(msg);
    else if (msg.type === 'render') result = await handleRender(msg);
    else if (msg.type === 'ping') result = { pong: true };
    else throw new Error(`Unknown job ${msg.type}`);
    result.heapBytes = heapBytes();
    self.postMessage({ id: msg.id, ok: true, result }, result.jpeg ? [result.jpeg] : []);
  } catch (err) {
    const message = err instanceof DecodeError ? err.message
      : /memory|allocation|RangeError/i.test(String(err && (err.message || err)))
        ? 'Not enough memory to open this photo. Close other programs or convert it on its own.'
        : `This photo could not be processed (${(err && err.message) || err}).`;
    self.postMessage({ id: msg.id, ok: false, error: message, code: err && err.code, heapBytes: heapBytes() });
  }
};
