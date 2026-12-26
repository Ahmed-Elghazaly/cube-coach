import { CubieCube, MOVE_CUBES } from './cubie';
import { FACES, type Face, type FaceName, type Facelets } from './facelets';
import { geometricMovePermutation, permuteFacelets } from './geometry';

/**
 * Face turns in standard notation. A move is a face (U R F D L B) and a
 * number of clockwise quarter turns as seen from outside that face:
 * 1 = clockwise (`R`), 2 = half turn (`R2`), 3 = counter-clockwise (`R'`).
 * As an index 0–17 it is `face * 3 + quarters - 1`.
 */
export interface Move {
  readonly face: Face;
  readonly quarters: 1 | 2 | 3;
}

export const moveIndex = (m: Move): number => m.face * 3 + m.quarters - 1;
export const moveFromIndex = (i: number): Move => ({
  face: Math.floor(i / 3) as Face,
  quarters: ((i % 3) + 1) as 1 | 2 | 3,
});

export const ALL_MOVES: readonly Move[] = Array.from({ length: 18 }, (_, i) => moveFromIndex(i));

export function formatMove(m: Move): string {
  return FACES[m.face] + (m.quarters === 1 ? '' : m.quarters === 2 ? '2' : "'");
}

export const formatMoves = (ms: readonly Move[]): string => ms.map(formatMove).join(' ');

export const invertMove = (m: Move): Move => ({ face: m.face, quarters: (4 - m.quarters) as 1 | 2 | 3 });

export const invertMoves = (ms: readonly Move[]): Move[] => ms.slice().reverse().map(invertMove);

/**
 * Parse a move sequence such as `R U R' U'` or `F2 B2`. Accepts the prime as
 * `'`, `’` or `i`, half turns as `2` (and `2'`), and ignores spaces, commas
 * and brackets. Throws with the offending text on anything else.
 */
export function parseMoves(text: string): Move[] {
  const out: Move[] = [];
  const re = /([URFDLB])(2'|2’|2|'|’|i)?/gy;
  const cleaned = text.replace(/[\s,()[\]]+/g, ' ').trim();
  let pos = 0;
  while (pos < cleaned.length) {
    if (cleaned[pos] === ' ') {
      pos++;
      continue;
    }
    re.lastIndex = pos;
    const m = re.exec(cleaned);
    if (!m) throw new Error(`Can't read "${cleaned.slice(pos, pos + 6)}" as a move`);
    const face = FACES.indexOf(m[1] as FaceName) as Face;
    const suffix = m[2] ?? '';
    const quarters = suffix.startsWith('2') ? 2 : suffix ? 3 : 1;
    out.push({ face, quarters });
    pos = re.lastIndex;
  }
  return out;
}

/**
 * Merge consecutive turns of the same face (R R → R2, R R' → nothing) and
 * repeat until nothing changes. Turns of opposite faces commute, so `U D U`
 * becomes `U2 D`.
 */
export function simplifyMoves(ms: readonly Move[]): Move[] {
  const out: Move[] = [];
  for (const m of ms) {
    let merged = false;
    for (let k = out.length - 1; k >= 0; k--) {
      const prev = out[k]!;
      if (prev.face === m.face) {
        const q = (prev.quarters + m.quarters) % 4;
        if (q === 0) out.splice(k, 1);
        else out[k] = { face: m.face, quarters: q as 1 | 2 | 3 };
        merged = true;
        break;
      }
      if (prev.face !== (m.face + 3) % 6) break; // only opposite faces commute
    }
    if (!merged) out.push(m);
  }
  return out;
}

export function applyMovesToCubie(cube: CubieCube, ms: readonly Move[]): CubieCube {
  let c = cube;
  for (const m of ms) c = c.times(MOVE_CUBES[moveIndex(m)]!);
  return c;
}

const PERMS: readonly (readonly number[])[] = ALL_MOVES.map((m) => geometricMovePermutation(m.face, m.quarters));

/** Apply moves to a facelet state geometrically (works for any stickers, valid or not). */
export function applyMovesToFacelets<T>(state: readonly T[], ms: readonly Move[]): T[] {
  let s = state.slice();
  for (const m of ms) s = permuteFacelets(s, PERMS[moveIndex(m)]!);
  return s;
}

export const applyMoveToFacelets = (state: Facelets, m: Move): Face[] => applyMovesToFacelets(state, [m]);

/** A random scramble of `length` turns that never turns the same face twice in a row. */
export function randomScramble(length: number, rand: () => number): Move[] {
  const out: Move[] = [];
  while (out.length < length) {
    const face = Math.floor(rand() * 6) as Face;
    const prev = out[out.length - 1];
    if (prev && (prev.face === face || (prev.face === (face + 3) % 6 && out[out.length - 2]?.face === face))) continue;
    out.push({ face, quarters: (1 + Math.floor(rand() * 3)) as 1 | 2 | 3 });
  }
  return out;
}

/** Half-turn metric: every listed turn counts as one. */
export const moveCount = (ms: readonly Move[]): number => ms.length;
/** Quarter-turn metric: half turns count as two. */
export const quarterTurnCount = (ms: readonly Move[]): number => ms.reduce((n, m) => n + (m.quarters === 2 ? 2 : 1), 0);
