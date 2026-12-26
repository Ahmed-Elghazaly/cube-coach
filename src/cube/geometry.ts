import type { Face } from './facelets';

/**
 * Where each sticker sits in space, and what a face turn does to it.
 *
 * Axes: x points to R, y to U, z to F (out of the screen when F faces you).
 * Each cubie sits at integer coordinates in {-1, 0, 1}³, and a sticker is the
 * cubie position plus the outward normal of the face it is on.
 *
 * This module defines turns purely geometrically, by rotating stickers about
 * an axis. The faster permutation tables in `cubie.ts` are checked against it
 * in the tests, so a typo in either can't go unnoticed.
 */

export type Vec3 = readonly [number, number, number];

/** Outward normal of each face, in U R F D L B order. */
export const NORMALS: readonly Vec3[] = [
  [0, 1, 0],
  [1, 0, 0],
  [0, 0, 1],
  [0, -1, 0],
  [-1, 0, 0],
  [0, 0, -1],
];

/**
 * The cubie position of row r, column c on face f, as the face is seen from
 * outside with the neighbours given in `facelets.ts` at the top.
 */
export function stickerPosition(f: Face, r: number, c: number): Vec3 {
  switch (f) {
    case 0:
      return [c - 1, 1, r - 1];
    case 1:
      return [1, 1 - r, 1 - c];
    case 2:
      return [c - 1, 1 - r, 1];
    case 3:
      return [c - 1, -1, 1 - r];
    case 4:
      return [-1, 1 - r, c - 1];
    case 5:
      return [1 - c, 1 - r, -1];
  }
}

/** The inverse of `stickerPosition`: row and column of a cubie position on a face. */
export function stickerAt(f: Face, p: Vec3): { r: number; c: number } {
  const [x, y, z] = p;
  switch (f) {
    case 0:
      return { r: z + 1, c: x + 1 };
    case 1:
      return { r: 1 - y, c: 1 - z };
    case 2:
      return { r: 1 - y, c: x + 1 };
    case 3:
      return { r: 1 - z, c: x + 1 };
    case 4:
      return { r: 1 - y, c: z + 1 };
    case 5:
      return { r: 1 - y, c: 1 - x };
  }
}

const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [
  a[1] * b[2] - a[2] * b[1],
  a[2] * b[0] - a[0] * b[2],
  a[0] * b[1] - a[1] * b[0],
];

/**
 * Rotate v by a quarter turn about axis n (a unit axis vector), `quarters`
 * times, counter-clockwise when looking from the tip of n toward the origin.
 * Exact integer arithmetic.
 */
export function rotateQuarter(v: Vec3, n: Vec3, quarters: number): Vec3 {
  let out = v;
  const q = ((quarters % 4) + 4) % 4;
  for (let i = 0; i < q; i++) {
    // Rodrigues for 90°: v' = (n·v) n + n × v
    const k = dot(n, out);
    const c = cross(n, out);
    out = [k * n[0] + c[0], k * n[1] + c[1], k * n[2] + c[2]];
  }
  return out;
}

export const faceOfNormal = (n: Vec3): Face => NORMALS.findIndex((m) => dot(m, n) === 1) as Face;

/**
 * The sticker permutation of turning face `f` clockwise (as seen from outside
 * that face) `quarters` times: `perm[i]` is the index where the sticker at
 * index `i` goes.
 */
export function geometricMovePermutation(f: Face, quarters: number): number[] {
  const n = NORMALS[f]!;
  const perm: number[] = [];
  for (let g = 0 as Face; g < 6; g = (g + 1) as Face) {
    const gn = NORMALS[g]!;
    for (let r = 0; r < 3; r++) {
      for (let c = 0; c < 3; c++) {
        const p = stickerPosition(g, r, c);
        if (dot(p, n) !== 1) {
          perm.push(g * 9 + r * 3 + c);
          continue;
        }
        // Clockwise from outside is a negative rotation about the outward normal.
        const p2 = rotateQuarter(p, n, -quarters);
        const n2 = rotateQuarter(gn, n, -quarters);
        const g2 = faceOfNormal(n2);
        const rc = stickerAt(g2, p2);
        perm.push(g2 * 9 + rc.r * 3 + rc.c);
      }
    }
  }
  return perm;
}

/** Apply a sticker permutation to a facelet state. */
export function permuteFacelets<T>(state: readonly T[], perm: readonly number[]): T[] {
  const out = state.slice();
  for (let i = 0; i < perm.length; i++) out[perm[i]!] = state[i]!;
  return out;
}
