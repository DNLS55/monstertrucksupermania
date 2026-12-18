'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { PdfWriter, layoutPage, jpegInfo, pdfText } = require('../../src/main/pdf-writer');

// A real 2x1 baseline JPEG (made with Pillow).
const TINY_JPEG = Buffer.from('/9j/4AAQSkZJRgABAQAAAQABAAD/2wBDAAMCAgMCAgMDAwMEAwMEBQgFBQQEBQoHBwYIDAoMDAsKCwsNDhIQDQ4RDgsLEBYQERMUFRUVDA8XGBYUGBIUFRT/2wBDAQMEBAUEBQkFBQkUDQsNFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBQUFBT/wAARCAABAAIDASIAAhEBAxEB/8QAHwAAAQUBAQEBAQEAAAAAAAAAAAECAwQFBgcICQoL/8QAtRAAAgEDAwIEAwUFBAQAAAF9AQIDAAQRBRIhMUEGE1FhByJxFDKBkaEII0KxwRVS0fAkM2JyggkKFhcYGRolJicoKSo0NTY3ODk6Q0RFRkdISUpTVFVWV1hZWmNkZWZnaGlqc3R1dnd4eXqDhIWGh4iJipKTlJWWl5iZmqKjpKWmp6ipqrKztLW2t7i5usLDxMXGx8jJytLT1NXW19jZ2uHi4+Tl5ufo6erx8vP09fb3+Pn6/8QAHwEAAwEBAQEBAQEBAQAAAAAAAAECAwQFBgcICQoL/8QAtREAAgECBAQDBAcFBAQAAQJ3AAECAxEEBSExBhJBUQdhcRMiMoEIFEKRobHBCSMzUvAVYnLRChYkNOEl8RcYGRomJygpKjU2Nzg5OkNERUZHSElKU1RVVldYWVpjZGVmZ2hpanN0dXZ3eHl6goOEhYaHiImKkpOUlZaXmJmaoqOkpaanqKmqsrO0tba3uLm6wsPExcbHyMnK0tPU1dbX2Nna4uPk5ebn6Onq8vP09fb3+Pn6/9oADAMBAAIRAxEAPwDwKiiivzI/uM//2Q==', 'base64');

test('reads JPEG dimensions', () => {
  assert.deepStrictEqual(jpegInfo(TINY_JPEG), { width: 2, height: 1, components: 3 });
  assert.throws(() => jpegInfo(Buffer.from('not a jpeg')));
});

test('A4 auto orientation follows the photo and fits inside margins', () => {
  const portrait = layoutPage(3024, 4032, { pageSize: 'a4', orientation: 'auto', margin: 'small' });
  assert.ok(portrait.pageH > portrait.pageW);
  const landscape = layoutPage(4032, 3024, { pageSize: 'a4', orientation: 'auto', margin: 'small' });
  assert.ok(landscape.pageW > landscape.pageH);
  for (const L of [portrait, landscape]) {
    assert.ok(L.x >= 18 - 1e-6 && L.y >= 18 - 1e-6);
    assert.ok(L.x + L.w <= L.pageW - 18 + 1e-6 && L.y + L.h <= L.pageH - 18 + 1e-6);
    assert.ok(Math.abs(L.w / L.h - (L === portrait ? 3024 / 4032 : 4032 / 3024)) < 1e-6, 'aspect ratio kept');
  }
  const forced = layoutPage(4032, 3024, { pageSize: 'letter', orientation: 'portrait', margin: 'none' });
  assert.deepStrictEqual([forced.pageW, forced.pageH], [612, 792]);
});

test('photo-shaped pages have a sensible size', () => {
  const L = layoutPage(4032, 3024, { pageSize: 'photo', margin: 'none' });
  assert.ok(Math.abs(L.pageW - 841.89) < 0.01);
  assert.ok(Math.abs(L.pageH / L.pageW - 0.75) < 1e-6);
});

test('PDF text strings are UTF-16BE so any name survives', () => {
  assert.strictEqual(pdfText('é'), '<FEFF00E9>');
  assert.strictEqual(pdfText('📷'), '<FEFFD83DDCF7>');
});

test('writes a valid PDF and leaves no temp files; abort cleans up', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-pdf-'));
  const target = path.join(dir, 'Tést 写真.pdf');
  const w = await new PdfWriter(target).open();
  await w.addJpegPage(TINY_JPEG, { pageSize: 'a4' });
  await w.addJpegPage(TINY_JPEG, { pageSize: 'photo' });
  const res = await w.finish();
  assert.strictEqual(res.pages, 2);
  const pdf = fs.readFileSync(target, 'latin1');
  assert.ok(pdf.startsWith('%PDF-1.7'));
  assert.ok(pdf.trimEnd().endsWith('%%EOF'));
  assert.match(pdf, /\/Type \/Pages \/Count 2/);
  // xref offsets must point at the objects they name
  const startxref = Number(pdf.match(/startxref\n(\d+)/)[1]);
  const xref = pdf.slice(startxref).split('\n');
  const count = Number(xref[1].split(' ')[1]);
  for (let i = 1; i < count; i++) {
    const [off, , type] = xref[2 + i].split(' ');
    if (type === 'n') assert.ok(pdf.startsWith(`${i} 0 obj`, Number(off)), `object ${i} at ${off}`);
  }
  assert.deepStrictEqual(fs.readdirSync(dir), ['Tést 写真.pdf']);

  const w2 = await new PdfWriter(path.join(dir, 'cancelled.pdf')).open();
  await w2.addJpegPage(TINY_JPEG, {});
  await w2.abort();
  assert.deepStrictEqual(fs.readdirSync(dir), ['Tést 写真.pdf']);
  fs.rmSync(dir, { recursive: true, force: true });
});
