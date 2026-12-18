'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { sniff } = require('../../src/shared/sniff');

function ftyp(major, ...compat) {
  const brands = [major, '\0\0\0\0', ...compat].join('');
  const size = 8 + brands.length;
  const b = Buffer.alloc(Math.max(size, 64));
  b.writeUInt32BE(size, 0);
  b.write('ftyp', 4, 'latin1');
  b.write(brands, 8, 'latin1');
  return b;
}

test('detects formats by magic bytes', () => {
  assert.strictEqual(sniff(Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0, 0, 0, 0, 0, 0, 0, 0])).kind, 'jpeg');
  assert.strictEqual(sniff(Buffer.from('\x89PNG\r\n\x1a\n\0\0\0\0', 'latin1')).kind, 'png');
  assert.strictEqual(sniff(Buffer.from('RIFF\0\0\0\0WEBPVP8 ', 'latin1')).kind, 'webp');
  assert.strictEqual(sniff(ftyp('heic', 'mif1', 'heic')).kind, 'heic');
  assert.strictEqual(sniff(ftyp('mif1', 'mif1', 'heic')).kind, 'heic');
  assert.strictEqual(sniff(ftyp('mif1', 'mif1', 'MiHE')).kind, 'heif');
  assert.strictEqual(sniff(ftyp('avif', 'mif1', 'avif')).kind, 'avif');
});

test('rejects non-images and too-short files', () => {
  assert.strictEqual(sniff(Buffer.from('hello, I am a text file')), null);
  assert.strictEqual(sniff(Buffer.from([0xff, 0xd8])), null);
  assert.strictEqual(sniff(ftyp('isom', 'mp41')), null, 'MP4 video');
  assert.strictEqual(sniff(ftyp('qt  ')), null, 'MOV / Live Photo video');
});

test('flags HEIF sequences that hold no still image', () => {
  assert.strictEqual(sniff(ftyp('msf1', 'msf1', 'hevc')).sequenceOnly, true);
  assert.strictEqual(sniff(ftyp('heic', 'mif1', 'heic', 'hevc')).sequenceOnly, false);
});
