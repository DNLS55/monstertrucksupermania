'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const path = require('path');
const { readHeifColorInfo } = require('../../src/shared/heif-box');

const real = path.join(__dirname, '..', 'fixtures', 'real');
const have = (n) => fs.existsSync(path.join(real, n));

test('iPhone photos are recognised as Display P3', { skip: !have('arrow.heic') && 'run npm run fixtures' }, () => {
  for (const n of ['arrow.heic', 'pug.heic']) {
    const info = readHeifColorInfo(new Uint8Array(fs.readFileSync(path.join(real, n))));
    assert.strictEqual(info.space, 'display-p3', n);
    assert.match(info.profile, /P3/);
    assert.strictEqual(info.width * info.height, 3024 * 4032, `${n} size from ispe`);
  }
});

test('files without colour info fall back to sRGB', { skip: !have('example.heic') && 'run npm run fixtures' }, () => {
  const info = readHeifColorInfo(new Uint8Array(fs.readFileSync(path.join(real, 'example.heic'))));
  assert.strictEqual(info.space, 'srgb');
});

test('garbage never throws', () => {
  assert.strictEqual(readHeifColorInfo(new Uint8Array([0, 0, 0, 8, 109, 101, 116, 97, 1, 2, 3])).space, 'srgb');
  assert.strictEqual(readHeifColorInfo(new Uint8Array(0)).space, 'srgb');
});
