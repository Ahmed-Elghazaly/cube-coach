import { CubieCube } from '../cube/cubie';

/**
 * Coordinates: each one numbers one aspect of a cube state with a small
 * integer, so the solver can look moves and distances up in tables instead of
 * moving pieces around.
 *
 * Phase 1 (reach the subgroup G1 = ⟨U, D, R2, L2, F2, B2⟩):
 * - twist: the orientations of the corners, 0–2186 (3⁷)
 * - flip: the orientations of the edges, 0–2047 (2¹¹)
 * - slice: which 4 of the 12 edge positions hold the FR FL BL BR edges, 0–494 (12 choose 4)
 *
 * Phase 2 (solve within G1):
 * - cornerPerm: the corner permutation, 0–40319 (8!)
 * - udEdgePerm: the permutation of the 8 U and D layer edges, 0–40319
 * - slicePerm: the permutation of the 4 middle-layer edges, 0–23 (4!)
 *
 * Every getter has a setter that builds some cube with that coordinate; the
 * move tables are made by building such a cube, turning it, and reading the
 * coordinate back.
 */

export const N_TWIST = 2187;
export const N_FLIP = 2048;
export const N_SLICE = 495;
export const N_CORNER_PERM = 40320;
export const N_UD_EDGE_PERM = 40320;
export const N_SLICE_PERM = 24;

/** The slice coordinate of every G1 state: the four middle edges in the middle layer. */
export const SLICE_GOAL = 494;

const binom = (n: number, k: number): number => {
  if (k < 0 || k > n) return 0;
  let r = 1;
  for (let i = 0; i < k; i++) r = (r * (n - i)) / (i + 1);
  return Math.round(r);
};

export function getTwist(c: CubieCube): number {
  let t = 0;
  for (let i = 0; i < 7; i++) t = 3 * t + c.co[i]!;
  return t;
}

export function setTwist(c: CubieCube, twist: number): void {
  let t = twist;
  let sum = 0;
  for (let i = 6; i >= 0; i--) {
    c.co[i] = t % 3;
    sum += c.co[i]!;
    t = Math.floor(t / 3);
  }
  c.co[7] = (3 - (sum % 3)) % 3;
}

export function getFlip(c: CubieCube): number {
  let f = 0;
  for (let i = 0; i < 11; i++) f = 2 * f + c.eo[i]!;
  return f;
}

export function setFlip(c: CubieCube, flip: number): void {
  let f = flip;
  let sum = 0;
  for (let i = 10; i >= 0; i--) {
    c.eo[i] = f % 2;
    sum += c.eo[i]!;
    f = Math.floor(f / 2);
  }
  c.eo[11] = sum % 2;
}

/** Rank of the set of positions holding middle-layer edges (pieces 8–11), by the combinatorial number system. */
export function getSlice(c: CubieCube): number {
  let rank = 0;
  let k = 0;
  for (let pos = 0; pos < 12; pos++) {
    if (c.ep[pos]! >= 8) {
      k++;
      rank += binom(pos, k);
    }
  }
  return rank;
}

export function setSlice(c: CubieCube, slice: number): void {
  const positions: number[] = [];
  let rank = slice;
  for (let k = 4; k >= 1; k--) {
    let pos = k - 1;
    while (binom(pos + 1, k) <= rank) pos++;
    positions.push(pos);
    rank -= binom(pos, k);
  }
  positions.reverse();
  let nextSlice = 8;
  let nextOther = 0;
  for (let pos = 0; pos < 12; pos++) c.ep[pos] = positions.includes(pos) ? nextSlice++ : nextOther++;
}

const FACT = [1, 1, 2, 6, 24, 120, 720, 5040, 40320];

/** Lehmer rank of a permutation of 0..n-1. */
export function rankPermutation(p: readonly number[]): number {
  const n = p.length;
  let r = 0;
  for (let i = 0; i < n; i++) {
    let smaller = 0;
    for (let j = i + 1; j < n; j++) if (p[j]! < p[i]!) smaller++;
    r += smaller * FACT[n - 1 - i]!;
  }
  return r;
}

export function unrankPermutation(rank: number, n: number): number[] {
  const pool = Array.from({ length: n }, (_, i) => i);
  const out: number[] = [];
  let r = rank;
  for (let i = 0; i < n; i++) {
    const f = FACT[n - 1 - i]!;
    const idx = Math.floor(r / f);
    r %= f;
    out.push(pool.splice(idx, 1)[0]!);
  }
  return out;
}

export const getCornerPerm = (c: CubieCube): number => rankPermutation(c.cp);

export function setCornerPerm(c: CubieCube, rank: number): void {
  const p = unrankPermutation(rank, 8);
  for (let i = 0; i < 8; i++) c.cp[i] = p[i]!;
}

/** Only meaningful in G1, where positions 0–7 hold the U and D edges. */
export const getUDEdgePerm = (c: CubieCube): number => rankPermutation(c.ep.slice(0, 8));

export function setUDEdgePerm(c: CubieCube, rank: number): void {
  const p = unrankPermutation(rank, 8);
  for (let i = 0; i < 8; i++) c.ep[i] = p[i]!;
  for (let i = 8; i < 12; i++) c.ep[i] = i;
}

/** Only meaningful in G1, where positions 8–11 hold the middle edges. */
export const getSlicePerm = (c: CubieCube): number => rankPermutation(c.ep.slice(8).map((x) => x - 8));

export function setSlicePerm(c: CubieCube, rank: number): void {
  const p = unrankPermutation(rank, 4);
  for (let i = 0; i < 8; i++) c.ep[i] = i;
  for (let i = 0; i < 4; i++) c.ep[8 + i] = 8 + p[i]!;
}
