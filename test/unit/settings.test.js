'use strict';
const test = require('node:test');
const assert = require('node:assert');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { Settings } = require('../../src/main/settings');

test('settings whitelist keys, validate values and persist', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'ab-settings-'));
  const s = new Settings(dir);
  assert.strictEqual(s.get('muted'), false);
  assert.strictEqual(s.set('muted', true), true);
  assert.strictEqual(s.set('volume', 7), false, 'out of range');
  assert.strictEqual(s.set('pageSize', 'tabloid'), false, 'unknown enum');
  assert.strictEqual(s.set('__proto__', 1), false, 'unknown key');
  assert.strictEqual(s.set('lastExportDir', 'C:\\x'), false, 'internal key is not writable from the page');
  assert.strictEqual(s.set('lastExportDir', 'C:\\x', { internal: true }), true);
  assert.ok(!('lastExportDir' in s.public()));
  s.saveNow();
  const again = new Settings(dir);
  assert.strictEqual(again.get('muted'), true);
  fs.writeFileSync(path.join(dir, 'settings.json'), '{broken');
  assert.strictEqual(new Settings(dir).get('muted'), false, 'corrupt file falls back to defaults');
  fs.rmSync(dir, { recursive: true, force: true });
});
