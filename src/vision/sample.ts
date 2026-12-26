import type { RGB } from './colour';

/**
 * Reading the nine sticker colours of one face from a picture.
 *
 * The face is located by four corners (a quadrilateral, so a face seen at an
 * angle works too). A homography maps the unit square onto it, and each
 * sticker is sampled on a grid of points in the middle half of its cell,
 * which stays clear of the black gaps between stickers and of the rounded
 * sticker corners.
 *
 * Each sticker's colour is a robust average: the brightest 20% of points
 * (glare from a lamp or window) and the darkest 15% (shadow, gaps) are
 * dropped, then the per-channel median of the rest is taken. The spread of
 * the rest says how flat the colour was, which the live scanner uses to tell
 * a steady face from motion blur or a hand in the way.
 */

export interface Img {
  readonly width: number;
  readonly height: number;
  /** RGBA, row-major, 4 bytes per pixel (like ImageData). */
  readonly data: ArrayLike<number>;
}

export type Point = readonly [number, number];
/** Corners of a face in image pixels: top-left, top-right, bottom-right, bottom-left. */
export type Quad = readonly [Point, Point, Point, Point];

export interface CellSample {
  rgb: RGB;
  /** Median absolute deviation of the kept points, averaged over channels (0–255). */
  spread: number;
}

/** 3×3 homography (row-major) taking (u, v) in the unit square to the quad. */
export function squareToQuad(q: Quad): number[] {
  const [[x0, y0], [x1, y1], [x2, y2], [x3, y3]] = q;
  const dx1 = x1 - x2;
  const dx2 = x3 - x2;
  const dy1 = y1 - y2;
  const dy2 = y3 - y2;
  const sx = x0 - x1 + x2 - x3;
  const sy = y0 - y1 + y2 - y3;
  let g = 0;
  let h = 0;
  if (Math.abs(sx) > 1e-9 || Math.abs(sy) > 1e-9) {
    const den = dx1 * dy2 - dx2 * dy1;
    g = (sx * dy2 - dx2 * sy) / den;
    h = (dx1 * sy - sx * dy1) / den;
  }
  return [x1 - x0 + g * x1, x3 - x0 + h * x3, x0, y1 - y0 + g * y1, y3 - y0 + h * y3, y0, g, h, 1];
}

export function applyHomography(H: readonly number[], u: number, v: number): Point {
  const w = H[6]! * u + H[7]! * v + H[8]!;
  return [(H[0]! * u + H[1]! * v + H[2]!) / w, (H[3]! * u + H[4]! * v + H[5]!) / w];
}

/** Bilinear sample of one pixel position; out-of-range positions are clamped to the edge. */
function samplePixel(img: Img, x: number, y: number, out: number[]): void {
  const fx = Math.min(img.width - 1, Math.max(0, x - 0.5));
  const fy = Math.min(img.height - 1, Math.max(0, y - 0.5));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const x1 = Math.min(img.width - 1, x0 + 1);
  const y1 = Math.min(img.height - 1, y0 + 1);
  const ax = fx - x0;
  const ay = fy - y0;
  const d = img.data;
  for (let c = 0; c < 3; c++) {
    const p00 = d[(y0 * img.width + x0) * 4 + c]!;
    const p10 = d[(y0 * img.width + x1) * 4 + c]!;
    const p01 = d[(y1 * img.width + x0) * 4 + c]!;
    const p11 = d[(y1 * img.width + x1) * 4 + c]!;
    out[c] = (p00 * (1 - ax) + p10 * ax) * (1 - ay) + (p01 * (1 - ax) + p11 * ax) * ay;
  }
}

const median = (xs: number[]): number => {
  const s = xs.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
};

/** The middle part of each cell that is sampled, as a fraction of the cell. */
export const CELL_INSET = 0.25;

/** Sample the nine stickers of a face, row by row from the top-left corner of the quad. */
export function sampleFace(img: Img, quad: Quad, pointsPerSide = 9): CellSample[] {
  const H = squareToQuad(quad);
  const out: CellSample[] = [];
  const px = [0, 0, 0];
  for (let r = 0; r < 3; r++) {
    for (let c = 0; c < 3; c++) {
      const pts: [number, number, number, number][] = [];
      for (let i = 0; i < pointsPerSide; i++) {
        for (let j = 0; j < pointsPerSide; j++) {
          const u = (c + CELL_INSET + ((1 - 2 * CELL_INSET) * (j + 0.5)) / pointsPerSide) / 3;
          const v = (r + CELL_INSET + ((1 - 2 * CELL_INSET) * (i + 0.5)) / pointsPerSide) / 3;
          const [x, y] = applyHomography(H, u, v);
          samplePixel(img, x, y, px);
          pts.push([px[0]!, px[1]!, px[2]!, 0.2126 * px[0]! + 0.7152 * px[1]! + 0.0722 * px[2]!]);
        }
      }
      pts.sort((a, b) => a[3] - b[3]);
      const kept = pts.slice(Math.floor(pts.length * 0.15), Math.ceil(pts.length * 0.8));
      const rgb = [0, 1, 2].map((ch) => median(kept.map((p) => p[ch]!))) as unknown as RGB;
      const spread = [0, 1, 2].reduce((acc, ch) => acc + median(kept.map((p) => Math.abs(p[ch]! - rgb[ch]!))), 0) / 3;
      out.push({ rgb, spread });
    }
  }
  return out;
}

/** A square quad centred in an image, `fraction` of its shorter side wide: the live camera's guide. */
export function centredSquare(width: number, height: number, fraction: number): Quad {
  const s = Math.min(width, height) * fraction;
  const x = (width - s) / 2;
  const y = (height - s) / 2;
  return [
    [x, y],
    [x + s, y],
    [x + s, y + s],
    [x, y + s],
  ];
}
