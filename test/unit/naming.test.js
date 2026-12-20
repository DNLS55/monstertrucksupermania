'use strict';
const test = require('node:test');
const assert = require('node:assert');
const { sanitizeBaseName, NameAllocator } = require('../../src/shared/naming');

test('reserved Windows device names get a suffix', () => {
  for (const n of ['CON', 'con', 'PRN', 'AUX', 'NUL', 'COM1', 'LPT9', 'COM¹', 'nul.tar']) {
    assert.notStrictEqual(sanitizeBaseName(n).split('.')[0].toUpperCase(), n.split('.')[0].toUpperCase(), n);
  }
  assert.strictEqual(sanitizeBaseName('CONCERT'), 'CONCERT');
});

test('forbidden characters, trailing dots and spaces are cleaned', () => {
  assert.strictEqual(sanitizeBaseName('a<b>c:d"e/f\\g|h?i*j'), 'a_b_c_d_e_f_g_h_i_j');
  assert.strictEqual(sanitizeBaseName('  holiday...  '), 'holiday');
  assert.strictEqual(sanitizeBaseName('...'), 'Photo');
  assert.strictEqual(sanitizeBaseName('tab\there'), 'tab_here');
});

test('Unicode is kept and long names are cut without breaking emoji', () => {
  assert.strictEqual(sanitizeBaseName('Café 写真 📷'), 'Café 写真 📷');
  const long = '📷'.repeat(300);
  const s = sanitizeBaseName(long);
  assert.ok(Array.from(s).length <= 120);
  assert.ok(!/[\ud800-\udbff]$/.test(s), 'no dangling high surrogate');
});

test('decomposed (macOS/NFD) names are normalised to NFC', () => {
  assert.strictEqual(sanitizeBaseName('Cafe\u0301'), 'Caf\u00e9');
});

test('allocator avoids case-insensitive collisions and existing files', () => {
  const a = new NameAllocator(['IMG_0001.pdf']);
  assert.strictEqual(a.allocate('IMG_0001.HEIC'), 'IMG_0001 (2).pdf');
  assert.strictEqual(a.allocate('img_0001.heic'), 'img_0001 (3).pdf');
  assert.strictEqual(a.allocate('IMG_0002.heic'), 'IMG_0002.pdf');
  assert.strictEqual(a.allocate('photo.tar.heic'), 'photo.tar.pdf');
});

test('allocator respects a maximum length', () => {
  const a = new NameAllocator();
  const name = a.allocate(`${'x'.repeat(200)}.heic`, '.pdf', 40);
  assert.ok(name.length <= 40, name);
  assert.ok(name.endsWith('.pdf'));
});
