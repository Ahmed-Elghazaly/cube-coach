#!/usr/bin/env node
// Convert the real 3x3 colour scans from Daniel Walton's rubiks-color-resolver
// test data (MIT licence) into tests/fixtures/real-scans.json.
//
// Usage: git clone --depth 1 https://github.com/dwalton76/rubiks-color-resolver
//        node scripts/import-real-scans.mjs path/to/rubiks-color-resolver
//
// The source numbers stickers 1-54 face by face in U L F R B D order, each
// face row by row as seen from outside (the same orientation this project
// uses); its expected answers are 54-letter strings in U R F D L B order.
import { readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';

const repo = process.argv[2];
if (!repo) throw new Error('Pass the path of a rubiks-color-resolver checkout');
const src = readFileSync(join(repo, 'tests', 'test-cubes.py'), 'utf8');
const re = /"(3x3x3 [^"]+)",\s*"test-data\/(3x3x3-[^"]+)\.txt",\s*"([URFDLB]{54})"/g;
const SOURCE_ORDER = 'ULFRBD';
const OUR_ORDER = 'URFDLB';
const cases = [];
for (const [, name, file, truth] of src.matchAll(re)) {
  const raw = JSON.parse(readFileSync(join(repo, 'tests', 'test-data', `${file}.txt`), 'utf8'));
  const rgb = new Array(54);
  for (let k = 1; k <= 54; k++) {
    const face = SOURCE_ORDER[Math.floor((k - 1) / 9)];
    rgb[OUR_ORDER.indexOf(face) * 9 + ((k - 1) % 9)] = raw[String(k)];
  }
  cases.push({ name, truth, rgb });
}
const out = {
  source:
    'https://github.com/dwalton76/rubiks-color-resolver (tests/test-data), MIT licence, Copyright (c) 2019 Daniel Walton',
  note: 'Real RGB readings of real cubes taken by a robot camera. rgb[i] is sticker i in U R F D L B facelet order; truth is the expected state.',
  cases,
};
writeFileSync(new URL('../tests/fixtures/real-scans.json', import.meta.url), JSON.stringify(out, null, 1) + '\n');
console.log(`Wrote ${cases.length} cases`);
