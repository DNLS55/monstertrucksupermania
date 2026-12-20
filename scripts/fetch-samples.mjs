// Downloads real-world HEIC test photos (pinned to exact commits, checked by SHA-256).
// They are not committed to this repository because they belong to other projects.
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';

const SAMPLES = [
  {
    name: 'arrow.heic', // iPhone, portrait via 'irot', 512px tile grid, Display P3 ICC
    url: 'https://raw.githubusercontent.com/bigcat88/pillow_heif/43c45d46a2f8d1fa89a47bedf9a988b3a684cc4e/tests/images/heif_other/arrow.heic',
    sha256: '73f604d7353df4848505a1f45a5517f736857fe047372f95c2f3d671df92c22c',
  },
  {
    name: 'pug.heic', // iPhone portrait-mode photo with depth map, Display P3 ICC
    url: 'https://raw.githubusercontent.com/bigcat88/pillow_heif/43c45d46a2f8d1fa89a47bedf9a988b3a684cc4e/tests/images/heif_other/pug.heic',
    sha256: '1ddce96766efbfa0f6bdf634bdab26bdeff831393df8d67f4cdc7b7a7afebc67',
  },
  {
    name: 'example.heic', // libheif example: two top-level images
    url: 'https://raw.githubusercontent.com/strukturag/libheif/12a259a5882dd99d45ec5fc77e296a3b620d1e2e/examples/example.heic',
    sha256: '7f8b363e4936c0666a25f64f3a92fda10bd8e5453be4592530b65a55dd98f3f2',
  },
];

const dir = path.resolve(process.argv[2] || 'test/fixtures/real');
fs.mkdirSync(dir, { recursive: true });
for (const s of SAMPLES) {
  const target = path.join(dir, s.name);
  if (fs.existsSync(target) && crypto.createHash('sha256').update(fs.readFileSync(target)).digest('hex') === s.sha256) continue;
  let lastErr;
  for (let attempt = 1; attempt <= 4; attempt++) {
    try {
      const res = await fetch(s.url);
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      const buf = Buffer.from(await res.arrayBuffer());
      const sum = crypto.createHash('sha256').update(buf).digest('hex');
      if (sum !== s.sha256) throw new Error(`checksum mismatch for ${s.name}: ${sum}`);
      fs.writeFileSync(target, buf);
      lastErr = null;
      break;
    } catch (err) {
      lastErr = err;
      await new Promise((r) => setTimeout(r, attempt * 2000));
    }
  }
  if (lastErr) throw lastErr;
  console.log('downloaded', s.name);
}
console.log('real samples ready in', dir);
