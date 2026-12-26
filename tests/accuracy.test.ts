import { readFileSync } from 'node:fs';
import jpeg from 'jpeg-js';
import { describe, expect, it } from 'vitest';
import { CubieCube } from '../src/cube/cubie';
import { FACES, faceletsToString, parseFacelets } from '../src/cube/facelets';
import { linearToSrgb, srgbToLinear, type RGB } from '../src/vision/colour';
import { resolveColours, rotateFaceSamples, type StickerSample } from '../src/vision/resolve';
import { sampleFace, type Quad } from '../src/vision/sample';
import { rng } from './helpers';

/**
 * How well the colour reader does on real cubes.
 *
 * - tests/fixtures/real-scans.json: 10 real cubes read by a robot's camera
 *   (Daniel Walton's rubiks-color-resolver test data, MIT), with their known
 *   answers. Red and orange overlap badly in several of them.
 * - src/assets/samples: six real photos of one more cube (Walton's
 *   rubiks-cube-tracker test data, MIT), read here from the pixels up.
 *
 * To test lighting that changes between faces, each face of the real
 * readings is also re-lit: a random exposure and colour temperature per face,
 * applied in linear light and clipped like a camera would. Those variations
 * are simulated; the readings underneath are real.
 *
 * `BENCH_TRIALS=200 npm run bench` runs the lighting test at a larger size.
 */

interface Case {
  name: string;
  truth: string;
  rgb: [number, number, number][];
}
const data = JSON.parse(readFileSync(new URL('./fixtures/real-scans.json', import.meta.url), 'utf8')) as {
  cases: Case[];
};
const TRIALS = Number(process.env.BENCH_TRIALS ?? 25);

/** Re-light each face: exposure e^±exposure, colour temperature shifting red against blue by e^±warmth. */
function relight(rgb: readonly RGB[], rand: () => number, exposure: number, warmth: number): StickerSample[] {
  const gains = Array.from({ length: 6 }, () => {
    const t = (rand() - 0.5) * 2 * warmth;
    const e = Math.exp((rand() - 0.5) * 2 * exposure);
    return [e * Math.exp(t / 2), e, e * Math.exp(-t / 2)];
  });
  return rgb.map((c, i) => ({
    rgb: [0, 1, 2].map((ch) => Math.round(linearToSrgb(srgbToLinear(c[ch]!) * gains[Math.floor(i / 9)]![ch]!))) as [
      number,
      number,
      number,
    ],
  }));
}

function score(samples: StickerSample[], truth: string, options = {}): number {
  const r = resolveColours(samples, options);
  const t = parseFacelets(truth);
  return r.facelets.filter((x, i) => x !== t[i]).length;
}

describe('real cube readings (10 cubes, 540 stickers)', () => {
  it('have valid known answers', () => {
    for (const c of data.cases) expect(CubieCube.fromFacelets(parseFacelets(c.truth)).verify()).toBeNull();
  });

  it('are all read exactly right', () => {
    for (const c of data.cases)
      expect(
        score(
          c.rgb.map((rgb) => ({ rgb })),
          c.truth,
        ),
        c.name,
      ).toBe(0);
  });

  it('would get stickers wrong without the real-pieces step', () => {
    let wrong = 0;
    for (const c of data.cases)
      wrong += score(
        c.rgb.map((rgb) => ({ rgb })),
        c.truth,
        { realPieces: false },
      );
    console.info(`Nearest colour alone: ${wrong} of 540 stickers wrong`);
    expect(wrong).toBeGreaterThan(0);
  });

  it(`are read right when every face is lit differently (${TRIALS} relightings per cube)`, () => {
    const results: string[] = [];
    for (const [label, exposure, warmth, minRate] of [
      ['moderate', 0.3, 0.3, 0.99],
      ['strong', 0.5, 0.5, 0.95],
    ] as const) {
      const rand = rng(label === 'moderate' ? 1 : 2);
      let perfect = 0;
      let total = 0;
      for (let t = 0; t < TRIALS; t++)
        for (const c of data.cases) {
          total++;
          if (score(relight(c.rgb, rand, exposure, warmth), c.truth) === 0) perfect++;
        }
      results.push(`${label}: ${perfect}/${total} cubes perfect`);
      expect(perfect / total, label).toBeGreaterThanOrEqual(minRate);
    }
    console.info(results.join('; '));
  });
});

/** The bundled photos and their face corners. */
export function loadPhotoSamples(): { samples: StickerSample[]; truth: string } {
  const meta = JSON.parse(readFileSync(new URL('../src/assets/samples/photos.json', import.meta.url), 'utf8')) as {
    truth: string;
    faces: Record<string, { file: string; quad: Quad }>;
  };
  const samples: StickerSample[] = [];
  for (const f of FACES) {
    const img = jpeg.decode(readFileSync(new URL(`../src/assets/samples/${meta.faces[f]!.file}`, import.meta.url)), {
      useTArray: true,
    });
    samples.push(...sampleFace(img, meta.faces[f]!.quad).map((c) => ({ rgb: c.rgb })));
  }
  return { samples, truth: meta.truth };
}

describe('real photos of a cube (six JPEGs, read from the pixels)', () => {
  const { samples, truth } = loadPhotoSamples();

  it('have a valid known answer', () => {
    expect(CubieCube.fromFacelets(parseFacelets(truth)).verify()).toBeNull();
  });

  it('are read exactly right, despite white and yellow both being overexposed', () => {
    const r = resolveColours(samples);
    expect(faceletsToString(r.facelets)).toBe(truth);
    expect(r.valid).toBe(true);
    // The stickers the real-pieces step had to settle are reported for checking.
    expect(r.corrected.length).toBeLessThanOrEqual(4);
  });

  it('get white and yellow muddled without the real-pieces step', () => {
    const wrong = score(samples, truth, { realPieces: false });
    console.info(`Photos, nearest colour alone: ${wrong} of 54 stickers wrong`);
    expect(wrong).toBeGreaterThan(0);
  });

  it('notice a face that was held rotated, and turn it back', () => {
    for (const [face, q] of [
      [2, 1],
      [0, 2],
      [5, 3],
    ] as const) {
      const r = resolveColours(rotateFaceSamples(samples, face, q));
      expect(faceletsToString(r.facelets), `face ${face} rotated ${q}`).toBe(truth);
      expect(r.rotatedFaces).toEqual([{ face, quarters: (4 - q) % 4 }]);
    }
  });
});
