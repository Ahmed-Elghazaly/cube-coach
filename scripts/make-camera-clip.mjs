#!/usr/bin/env node
// Make a fake-camera clip for the browser tests from the six bundled real
// photos: each face in scanning order (front, right, back, left, top,
// bottom), framed so the face fills the app's guide square, held for a few
// seconds each.
//
// Usage: node scripts/make-camera-clip.mjs /tmp/cube.y4m
//        CUBE_VIDEO=/tmp/cube.y4m npm run test:e2e
//
// Needs ffmpeg. The clip is about 150 MB of raw video; it is not committed.
import { spawnSync } from 'node:child_process';
import { readFileSync } from 'node:fs';
import { fileURLToPath } from 'node:url';

const out = process.argv[2];
if (!out) throw new Error('Pass the output .y4m path');
const dir = fileURLToPath(new URL('../src/assets/samples/', import.meta.url));
const meta = JSON.parse(readFileSync(dir + 'photos.json', 'utf8'));
const W = 640;
const H = 480;
const GUIDE = 0.62; // must match src/app/App.ts
const SECONDS = 3.5;
const PAD = 400;
const side = Math.min(W, H) * GUIDE;
const gx = (W - side) / 2;
const gy = (H - side) / 2;

const inputs = [];
const filters = [];
['F', 'R', 'B', 'L', 'U', 'D'].forEach((face, i) => {
  const [[x0, y0], [x1], [, y1]] = meta.faces[face].quad;
  const kx = side / (x1 - x0);
  const ky = side / (y1 - y0);
  const cw = W / kx;
  const ch = H / ky;
  const cx = x0 - gx / kx + PAD;
  const cy = y0 - gy / ky + PAD;
  inputs.push('-loop', '1', '-t', String(SECONDS), '-i', dir + meta.faces[face].file);
  filters.push(
    `[${i}]pad=iw+${2 * PAD}:ih+${2 * PAD}:${PAD}:${PAD}:color=0x303030,` +
      `crop=${cw.toFixed(2)}:${ch.toFixed(2)}:${cx.toFixed(2)}:${cy.toFixed(2)},` +
      `scale=${W}:${H},setsar=1,fps=15,format=yuv420p[v${i}]`,
  );
});
const graph = filters.join(';') + ';' + [0, 1, 2, 3, 4, 5].map((i) => `[v${i}]`).join('') + 'concat=n=6:v=1[out]';
const r = spawnSync('ffmpeg', ['-loglevel', 'error', '-y', ...inputs, '-filter_complex', graph, '-map', '[out]', out], {
  stdio: 'inherit',
});
if (r.status !== 0) process.exit(r.status ?? 1);
console.log(`Wrote ${out}`);
