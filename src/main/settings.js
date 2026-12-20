'use strict';
// Small JSON settings store with a whitelist, so a compromised renderer can't write
// arbitrary keys, and atomic writes, so a crash can't leave a truncated file.

const fs = require('fs');
const path = require('path');

const SCHEMA = {
  muted: { type: 'boolean', def: false },
  volume: { type: 'number', def: 0.55, min: 0, max: 1 },
  workSafe: { type: 'boolean', def: false },
  slideshow: { type: 'boolean', def: true },
  musicWhen: { type: 'enum', def: 'working', values: ['working', 'always', 'never'] },
  musicSource: { type: 'enum', def: 'band', values: ['band', 'files'] },
  exportMode: { type: 'enum', def: 'merged', values: ['merged', 'individual'] },
  pageSize: { type: 'enum', def: 'a4', values: ['photo', 'a4', 'letter', 'legal'] },
  orientation: { type: 'enum', def: 'auto', values: ['auto', 'portrait', 'landscape'] },
  margin: { type: 'enum', def: 'small', values: ['none', 'small', 'normal'] },
  quality: { type: 'enum', def: 'balanced', values: ['original', 'balanced', 'compact'] },
  // Main-process only (not writable from the renderer):
  lastExportDir: { type: 'string', def: '', internal: true },
  lastImportDir: { type: 'string', def: '', internal: true },
  musicFiles: { type: 'paths', def: [], internal: true },
  firstRunDone: { type: 'boolean', def: false },
};

function valid(spec, v) {
  switch (spec.type) {
    case 'boolean': return typeof v === 'boolean';
    case 'number': return typeof v === 'number' && Number.isFinite(v) && v >= spec.min && v <= spec.max;
    case 'enum': return spec.values.includes(v);
    case 'string': return typeof v === 'string' && v.length < 4096;
    case 'paths': return Array.isArray(v) && v.length <= 500 && v.every((p) => typeof p === 'string' && p.length < 4096);
    default: return false;
  }
}

class Settings {
  constructor(dir) {
    this.file = path.join(dir, 'settings.json');
    this.values = {};
    for (const [k, spec] of Object.entries(SCHEMA)) this.values[k] = spec.def;
    try {
      const raw = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      for (const [k, v] of Object.entries(raw)) if (Object.hasOwn(SCHEMA, k) && valid(SCHEMA[k], v)) this.values[k] = v;
    } catch (_) { /* first run or unreadable: defaults */ }
    this.timer = null;
  }

  /** What the renderer may see. */
  public() {
    const out = {};
    for (const [k, spec] of Object.entries(SCHEMA)) if (!spec.internal) out[k] = this.values[k];
    return out;
  }

  get(k) { return this.values[k]; }

  set(k, v, { internal = false } = {}) {
    const spec = Object.hasOwn(SCHEMA, k) ? SCHEMA[k] : null;
    if (!spec || (spec.internal && !internal) || !valid(spec, v)) return false;
    this.values[k] = v;
    this.scheduleSave();
    return true;
  }

  scheduleSave() {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => this.saveNow(), 250);
  }

  saveNow() {
    clearTimeout(this.timer);
    try {
      fs.mkdirSync(path.dirname(this.file), { recursive: true });
      const tmp = `${this.file}.tmp`;
      fs.writeFileSync(tmp, JSON.stringify(this.values, null, 2));
      fs.renameSync(tmp, this.file);
    } catch (_) { /* settings are a convenience; never crash over them */ }
  }
}

module.exports = { Settings, SCHEMA };
