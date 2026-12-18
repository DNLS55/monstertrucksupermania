// Bundles the renderer (UI + decoder worker) into app-dist/renderer.
import { build } from 'esbuild';
import fs from 'node:fs';
import path from 'node:path';

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1')), '..');
const out = path.join(root, 'app-dist', 'renderer');
fs.rmSync(path.join(root, 'app-dist'), { recursive: true, force: true });
fs.mkdirSync(out, { recursive: true });

const common = { bundle: true, platform: 'browser', target: 'chrome130', minify: true, sourcemap: false, legalComments: 'external', logLevel: 'info' };
await build({ ...common, entryPoints: [path.join(root, 'src/renderer/app.js')], outfile: path.join(out, 'app.js'), format: 'iife' });
await build({ ...common, entryPoints: [path.join(root, 'src/renderer/decoder-worker.js')], outfile: path.join(out, 'decoder-worker.js'), format: 'iife' });
for (const f of ['index.html', 'styles.css', 'icon.svg']) fs.copyFileSync(path.join(root, 'src/renderer', f), path.join(out, f));
console.log('renderer built to', path.relative(root, out));
