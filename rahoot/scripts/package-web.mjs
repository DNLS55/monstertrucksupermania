// Builds dist/rahoot-web.zip: everything a web host needs to run Rahoot, and nothing for the Mac app.
// Upload it, unzip it, install the two dependencies and start app.js (see README.md, "Hosting on Bluehost").
import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const pkg = JSON.parse(fs.readFileSync(path.join(root, 'package.json'), 'utf8'));
const stage = path.join(root, 'dist', 'rahoot-web');
const zip = path.join(root, 'dist', 'rahoot-web.zip');
fs.rmSync(stage, { recursive: true, force: true });
fs.rmSync(zip, { force: true });
fs.mkdirSync(stage, { recursive: true });

for (const item of ['app.js', 'server', 'public', 'samples', 'README.md']) {
  fs.cpSync(path.join(root, item), path.join(stage, item), { recursive: true });
}
// Only what the server needs: no Electron, no build tools (they are large and some hosts cannot install them).
const webPkg = {
  name: pkg.name,
  version: pkg.version,
  private: true,
  description: pkg.description,
  main: 'app.js',
  license: pkg.license,
  engines: pkg.engines,
  scripts: { start: 'node app.js' },
  dependencies: pkg.dependencies
};
fs.writeFileSync(path.join(stage, 'package.json'), JSON.stringify(webPkg, null, 2) + '\n');

execFileSync('zip', ['-qr', zip, '.'], { cwd: stage });
console.log(`Wrote ${path.relative(root, zip)} (${Math.round(fs.statSync(zip).size / 1024)} KB)`);
