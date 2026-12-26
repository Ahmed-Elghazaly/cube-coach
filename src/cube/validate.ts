import { CubieCube } from './cubie';
import {
  CENTRES,
  CORNER_COLOURS,
  CORNER_FACELETS,
  EDGE_COLOURS,
  EDGE_FACELETS,
  opposite,
  type Face,
  type Facelets,
} from './facelets';

/**
 * Checking a cube someone has scanned or typed in, with explanations a
 * person can act on. Each problem names the stickers involved, so the editor
 * can outline them.
 *
 * The checks run from the most local to the most global, and stop at the
 * first level that fails, because later checks only make sense once the
 * earlier ones pass:
 * 1. nine stickers of each colour;
 * 2. every corner and edge is a real piece (right colours, right order);
 * 3. no piece appears twice;
 * 4. the twist, flip and parity rules that every scrambled cube obeys.
 */

export type ProblemKind =
  | 'count'
  | 'impossible-corner'
  | 'impossible-edge'
  | 'duplicate-corner'
  | 'duplicate-edge'
  | 'twisted-corner'
  | 'flipped-edge'
  | 'parity';

export interface Problem {
  kind: ProblemKind;
  /** Stickers to outline. */
  stickers: number[];
  /** Faces (colours) involved, for wording such as "10 green". */
  faces: Face[];
  /** For count problems: how many of that colour there are. */
  count?: number;
}

export function validateFacelets(state: Facelets): Problem[] {
  const problems: Problem[] = [];
  // 1. Counts.
  const counts = [0, 0, 0, 0, 0, 0];
  for (const f of state) counts[f]!++;
  for (let f = 0; f < 6; f++) {
    if (counts[f] !== 9) {
      problems.push({
        kind: 'count',
        faces: [f as Face],
        count: counts[f]!,
        stickers: state.flatMap((x, i) => (x === f && !CENTRES.includes(i) ? [i] : [])),
      });
    }
  }
  if (problems.length) return problems;

  // 2. Real pieces.
  const cornerPieces: number[] = [];
  for (let i = 0; i < 8; i++) {
    const fl = CORNER_FACELETS[i]!;
    const cols = fl.map((s) => state[s]!);
    const piece = findCorner(cols);
    if (piece < 0) problems.push({ kind: 'impossible-corner', stickers: [...fl], faces: cols });
    cornerPieces.push(piece);
  }
  const edgePieces: number[] = [];
  for (let i = 0; i < 12; i++) {
    const fl = EDGE_FACELETS[i]!;
    const cols = fl.map((s) => state[s]!);
    const piece = findEdge(cols);
    if (piece < 0) problems.push({ kind: 'impossible-edge', stickers: [...fl], faces: cols });
    edgePieces.push(piece);
  }
  if (problems.length) return problems;

  // 3. Duplicates.
  for (let p = 0; p < 8; p++) {
    const where = cornerPieces.flatMap((x, i) => (x === p ? [i] : []));
    if (where.length > 1)
      problems.push({
        kind: 'duplicate-corner',
        stickers: where.flatMap((i) => [...CORNER_FACELETS[i]!]),
        faces: [...CORNER_COLOURS[p]!],
      });
  }
  for (let p = 0; p < 12; p++) {
    const where = edgePieces.flatMap((x, i) => (x === p ? [i] : []));
    if (where.length > 1)
      problems.push({
        kind: 'duplicate-edge',
        stickers: where.flatMap((i) => [...EDGE_FACELETS[i]!]),
        faces: [...EDGE_COLOURS[p]!],
      });
  }
  if (problems.length) return problems;

  // 4. Group rules.
  const why = CubieCube.fromFacelets(state).verify();
  if (why === 'twisted-corner')
    problems.push({ kind: 'twisted-corner', stickers: CORNER_FACELETS.flatMap((f) => [...f]), faces: [] });
  else if (why === 'flipped-edge')
    problems.push({ kind: 'flipped-edge', stickers: EDGE_FACELETS.flatMap((f) => [...f]), faces: [] });
  else if (why === 'parity') problems.push({ kind: 'parity', stickers: [], faces: [] });
  return problems;
}

/** Which corner piece has these colours in this clockwise order (any starting sticker), or -1. */
export function findCorner(cols: readonly Face[]): number {
  for (let p = 0; p < 8; p++) {
    const pc = CORNER_COLOURS[p]!;
    for (let o = 0; o < 3; o++) if (pc.every((c, k) => cols[(k + o) % 3] === c)) return p;
  }
  return -1;
}

export function findEdge(cols: readonly Face[]): number {
  for (let p = 0; p < 12; p++) {
    const pc = EDGE_COLOURS[p]!;
    if ((pc[0] === cols[0] && pc[1] === cols[1]) || (pc[0] === cols[1] && pc[1] === cols[0])) return p;
  }
  return -1;
}

/** Why a set of corner or edge colours can't be a real piece, for the message. */
export function pieceFault(cols: readonly Face[]): 'repeated' | 'opposite' | 'mirror' {
  if (new Set(cols).size < cols.length) return 'repeated';
  for (let a = 0; a < cols.length; a++)
    for (let b = a + 1; b < cols.length; b++) if (cols[b] === opposite(cols[a]!)) return 'opposite';
  return 'mirror';
}
