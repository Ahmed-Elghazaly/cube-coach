import { describe, expect, it } from 'vitest';
import { hungarian, kBestAssignments } from '../src/vision/assignment';
import { chromaOf, hueOf, linearToSrgb, rgbToLab, srgbToLinear, toHex, type RGB } from '../src/vision/colour';
import { SteadyDetector, colourDistances, logDistance } from '../src/vision/live';
import { DISPLAY, nameColours } from '../src/vision/names';
import { bestValidCube, resolveColours } from '../src/vision/resolve';
import { applyHomography, centredSquare, sampleFace, squareToQuad, type Img, type Quad } from '../src/vision/sample';
import { CubieCube, randomCubie } from '../src/cube/cubie';
import type { Face } from '../src/cube/facelets';
import { rng } from './helpers';

describe('colour', () => {
  it('round-trips sRGB and knows reference Lab values', () => {
    for (let v = 0; v <= 255; v += 15) expect(linearToSrgb(srgbToLinear(v))).toBeCloseTo(v, 6);
    const white = rgbToLab([255, 255, 255]);
    expect(white[0]).toBeCloseTo(100, 1);
    expect(Math.abs(white[1]) + Math.abs(white[2])).toBeLessThan(0.05);
    const red = rgbToLab([255, 0, 0]); // CIELAB of sRGB red: 53.24, 80.09, 67.20
    expect(red[0]).toBeCloseTo(53.24, 1);
    expect(red[1]).toBeCloseTo(80.09, 0);
    expect(red[2]).toBeCloseTo(67.2, 0);
    expect(hueOf(red)).toBeGreaterThan(30);
    expect(chromaOf(rgbToLab([128, 128, 128]))).toBeLessThan(0.05);
    expect(toHex([255, 0, 16.4])).toBe('#ff0010');
  });
});

describe('homography sampling', () => {
  it('maps the unit square onto any quad', () => {
    const q: Quad = [
      [10, 20],
      [110, 30],
      [120, 140],
      [5, 125],
    ];
    const H = squareToQuad(q);
    const corners = [
      [0, 0],
      [1, 0],
      [1, 1],
      [0, 1],
    ];
    corners.forEach(([u, v], i) => {
      const [x, y] = applyHomography(H, u!, v!);
      expect(x).toBeCloseTo(q[i]![0], 9);
      expect(y).toBeCloseTo(q[i]![1], 9);
    });
    // Squares map to squares by an affine special case.
    const sq = centredSquare(640, 480, 0.5);
    expect(sq[0]).toEqual([200, 120]);
    expect(sq[2]).toEqual([440, 360]);
  });

  /** Paint a face: nine cells, black gaps, a glare spot and noise, seen through a perspective quad. */
  function paint(colours: RGB[], quad: Quad, w = 320, h = 240, seed = 1): Img {
    const rand = rng(seed);
    const data = new Uint8ClampedArray(w * h * 4);
    // Inverse mapping by brute force: for each pixel, solve which cell via the inverse homography.
    const H = squareToQuad(quad);
    const inv = invert3(H);
    for (let y = 0; y < h; y++)
      for (let x = 0; x < w; x++) {
        const d = inv[6]! * x + inv[7]! * y + inv[8]!;
        const u = (inv[0]! * x + inv[1]! * y + inv[2]!) / d;
        const v = (inv[3]! * x + inv[4]! * y + inv[5]!) / d;
        let c: RGB = [40, 60, 50];
        if (u >= 0 && u < 1 && v >= 0 && v < 1) {
          const cu = u * 3;
          const cv = v * 3;
          const inGap = cu % 1 < 0.07 || cu % 1 > 0.93 || cv % 1 < 0.07 || cv % 1 > 0.93;
          c = inGap ? [12, 12, 14] : colours[Math.floor(cv) * 3 + Math.floor(cu)]!;
          // A small glare spot in the upper part of each sticker.
          if (!inGap && Math.hypot((cu % 1) - 0.4, (cv % 1) - 0.3) < 0.07) c = [255, 255, 255];
        }
        const i = (y * w + x) * 4;
        for (let ch = 0; ch < 3; ch++) data[i + ch] = c[ch]! + (rand() - 0.5) * 16;
        data[i + 3] = 255;
      }
    return { width: w, height: h, data };
  }

  function invert3(m: number[]): number[] {
    const [a, b, c, d, e, f, g, h, i] = m as [number, number, number, number, number, number, number, number, number];
    const A = e * i - f * h;
    const B = -(d * i - f * g);
    const C = d * h - e * g;
    const det = a * A + b * B + c * C;
    return [
      A,
      -(b * i - c * h),
      b * f - c * e,
      B,
      a * i - c * g,
      -(a * f - c * d),
      C,
      -(a * h - b * g),
      a * e - b * d,
    ].map((x) => x / det);
  }

  it('reads nine stickers through a tilted view, ignoring gaps, glare and noise', () => {
    const colours: RGB[] = [
      [200, 30, 40],
      [240, 120, 30],
      [30, 160, 80],
      [30, 70, 190],
      [240, 240, 235],
      [235, 210, 40],
      [200, 30, 40],
      [30, 160, 80],
      [240, 120, 30],
    ];
    const quad: Quad = [
      [70, 40],
      [250, 52],
      [240, 215],
      [80, 200],
    ];
    const cells = sampleFace(paint(colours, quad), quad);
    cells.forEach((c, i) => {
      for (let ch = 0; ch < 3; ch++) expect(Math.abs(c.rgb[ch]! - colours[i]![ch]!)).toBeLessThan(6);
      expect(c.spread).toBeLessThan(8);
    });
  });

  it('reports a large spread when a cell holds two colours', () => {
    const colours: RGB[] = Array.from({ length: 9 }, () => [30, 160, 80] as RGB);
    const quad: Quad = [
      [60, 30],
      [260, 30],
      [260, 230],
      [60, 230],
    ];
    const img = paint(colours, quad);
    // Paint the left half of the centre cell red: like a hand or a layer mid-turn.
    const d = img.data as Uint8ClampedArray;
    for (let y = 97; y < 163; y++) for (let x = 127; x < 160; x++) d.set([220, 20, 30], (y * img.width + x) * 4);
    const cells = sampleFace(img, quad);
    expect(cells[4]!.spread).toBeGreaterThan(30);
    expect(cells[0]!.spread).toBeLessThan(8);
  });
});

describe('assignment', () => {
  const brute = (cost: number[], n: number): number => {
    let best = Infinity;
    const perm = (p: number[], used: boolean[]): void => {
      if (p.length === n) {
        best = Math.min(
          best,
          p.reduce((a, c, r) => a + cost[r * n + c]!, 0),
        );
        return;
      }
      for (let c = 0; c < n; c++)
        if (!used[c]) {
          used[c] = true;
          perm([...p, c], used);
          used[c] = false;
        }
    };
    perm([], []);
    return best;
  };

  it('finds the optimum (checked by brute force)', () => {
    const rand = rng(4);
    for (let t = 0; t < 40; t++) {
      const n = 2 + (t % 5);
      const cost = Array.from({ length: n * n }, () => Math.round(rand() * 100));
      expect(hungarian(cost, n)!.cost).toBe(brute(cost, n));
    }
    expect(hungarian([Infinity, Infinity, 1, 2], 2)).toBeNull();
  });

  it('lists the k best assignments in order, each once (Murty)', () => {
    const rand = rng(9);
    const n = 5;
    const cost = Array.from({ length: n * n }, () => Math.round(rand() * 50));
    const all: number[] = [];
    const perm = (p: number[]): void => {
      if (p.length === n) all.push(p.reduce((a, c, r) => a + cost[r * n + c]!, 0));
      else for (let c = 0; c < n; c++) if (!p.includes(c)) perm([...p, c]);
    };
    perm([]);
    all.sort((a, b) => a - b);
    const k = kBestAssignments(cost, n, 30);
    expect(k.map((a) => a.cost)).toEqual(all.slice(0, 30));
    expect(new Set(k.map((a) => a.cols.join(''))).size).toBe(30);
    expect(kBestAssignments(cost, n, 5, () => false)).toHaveLength(1);
  });
});

describe('the most likely valid cube', () => {
  it('recovers a random cube from noisy colour costs, exactly', () => {
    const rand = rng(12);
    for (let t = 0; t < 20; t++) {
      const truth = randomCubie(rand).toFacelets();
      // Cost: 0 for the true colour, noise elsewhere, and a few stickers made ambiguous.
      const noise = Array.from({ length: 54 * 6 }, () => 1 + rand() * 4);
      const ambiguous = new Set([3, 17, 30, 41, 50]);
      const cost = (s: number, k: Face): number => {
        if (k === truth[s]) return ambiguous.has(s) ? 1.2 : 0;
        return ambiguous.has(s) && k === (truth[s]! + 1) % 6 ? 1 : noise[s * 6 + k]!;
      };
      const r = bestValidCube(cost)!;
      expect(CubieCube.fromFacelets(r.labels).verify()).toBeNull();
      expect(r.labels).toEqual(truth);
    }
  });

  it('reads a cleanly lit random cube, and warns about a face scanned twice', () => {
    const rand = rng(3);
    const palette: RGB[] = [
      [235, 238, 240],
      [190, 25, 35],
      [20, 165, 80],
      [245, 215, 40],
      [250, 110, 30],
      [20, 80, 190],
    ];
    const truth = randomCubie(rand).toFacelets();
    const samples = truth.map((f) => ({ rgb: palette[f]!.map((v) => v + (rand() - 0.5) * 10) as unknown as RGB }));
    const r = resolveColours(samples);
    expect(r.facelets).toEqual(truth);
    expect(r.similarCentres).toEqual([]);
    expect(nameColours(r.clusterColours)).toEqual(['white', 'red', 'green', 'yellow', 'orange', 'blue']);
    const twice = samples.slice();
    for (let k = 0; k < 9; k++) twice[18 + k] = samples[9 + k]!; // front face is a copy of the right face
    expect(resolveColours(twice, { tryRotations: false }).similarCentres).toContainEqual([1, 2]);
  });
});

describe('live helpers', () => {
  const cell = (rgb: RGB, spread = 2): { rgb: RGB; spread: number } => ({ rgb, spread });

  it('capture a face once it has been held still long enough', () => {
    const d = new SteadyDetector({ holdMs: 500 });
    const face = Array.from({ length: 9 }, (_, i) => cell([100 + i, 50, 50]));
    expect(d.push(0, face)).toBe(0);
    expect(d.push(250, face)).toBeCloseTo(0.5);
    expect(d.push(520, face)).toBe(1);
    expect(d.capture()[3]!.rgb).toEqual([103, 50, 50]);
    // A jump in colour restarts the clock.
    expect(
      d.push(
        600,
        face.map((c) => cell([c.rgb[0] * 1.6, 50, 50])),
      ),
    ).toBe(0);
    // Blur (large spread) restarts it too.
    expect(
      d.push(
        700,
        face.map((c) => cell(c.rgb, 40)),
      ),
    ).toBe(0);
    expect(d.frameCount).toBe(0);
  });

  it('reads a face against learned colours, calibrating on its centre', () => {
    const palette: RGB[] = [
      [235, 238, 240],
      [190, 25, 35],
      [20, 165, 80],
      [245, 215, 40],
      [250, 110, 30],
      [20, 80, 190],
    ];
    const want: Face[] = [1, 4, 0, 3, 2, 5, 1, 4, 2];
    // The same face under dimmer, warmer light.
    const lit = want.map((f) =>
      cell(palette[f]!.map((v, ch) => linearToSrgb(srgbToLinear(v) * [0.75, 0.62, 0.5][ch]!)) as unknown as RGB),
    );
    const nearest = colourDistances(lit, palette, 2)!.map((d) => d.indexOf(Math.min(...d)));
    expect(nearest).toEqual(want);
    const blurred = lit.map((c) => ({ ...c, spread: 50 }));
    expect(colourDistances(blurred, palette, 2)).toBeNull();
    expect(logDistance([100, 100, 100], [100, 100, 100])).toBe(0);
  });

  it('display colours exist for every name', () => {
    expect(Object.keys(DISPLAY)).toHaveLength(6);
  });
});
