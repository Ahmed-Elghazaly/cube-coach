import { CubieCube, MOVE_CUBES } from '../cube/cubie';
import {
  N_CORNER_PERM,
  N_FLIP,
  N_SLICE,
  N_SLICE_PERM,
  N_TWIST,
  N_UD_EDGE_PERM,
  SLICE_GOAL,
  getCornerPerm,
  getFlip,
  getSlice,
  getSlicePerm,
  getTwist,
  getUDEdgePerm,
  setCornerPerm,
  setFlip,
  setSlice,
  setSlicePerm,
  setTwist,
  setUDEdgePerm,
} from './coords';

/**
 * Move tables and pruning tables for the two-phase solver.
 *
 * A move table answers "which coordinate do I get if I make move m from
 * coordinate x" in one array read. A pruning table stores, for a pair of
 * coordinates, the exact number of moves needed to reach the phase goal for
 * that pair alone. That is a lower bound for the whole cube, which is what
 * lets the IDA* search skip almost every branch.
 *
 * Everything is computed at start-up (about half a second in a browser,
 * roughly 7 MB), in a worker so the page stays responsive.
 */

/** The ten moves that keep a cube in G1: U, U2, U', D, D2, D', R2, L2, F2, B2 (as 0–17 indices). */
export const PHASE2_MOVES: readonly number[] = [0, 1, 2, 9, 10, 11, 4, 13, 7, 16];

export interface Tables {
  twistMove: Uint16Array; // [twist * 18 + m]
  flipMove: Uint16Array; // [flip * 18 + m]
  sliceMove: Uint16Array; // [slice * 18 + m]
  cornerPermMove: Uint16Array; // [perm * 10 + phase-2 move]
  udEdgePermMove: Uint16Array; // [perm * 10 + phase-2 move]
  slicePermMove: Uint8Array; // [perm * 10 + phase-2 move]
  /** Distance to G1 for (slice, twist): index slice * N_TWIST + twist. */
  sliceTwistPrune: Int8Array;
  /** Distance to G1 for (slice, flip): index slice * N_FLIP + flip. */
  sliceFlipPrune: Int8Array;
  /** Distance to solved within G1 for (slicePerm, cornerPerm): index slicePerm * N_CORNER_PERM + cornerPerm. */
  cornerPrune: Int8Array;
  /** Distance to solved within G1 for (slicePerm, udEdgePerm). */
  edgePrune: Int8Array;
}

function moveTable(
  n: number,
  moves: readonly number[],
  set: (c: CubieCube, x: number) => void,
  get: (c: CubieCube) => number,
  Ctor: typeof Uint16Array | typeof Uint8Array,
): Uint16Array | Uint8Array {
  const table = new Ctor(n * moves.length);
  const a = new CubieCube();
  const out = new CubieCube();
  for (let x = 0; x < n; x++) {
    set(a, x);
    for (let k = 0; k < moves.length; k++) {
      CubieCube.multiply(a, MOVE_CUBES[moves[k]!]!, out);
      table[x * moves.length + k] = get(out);
    }
  }
  return table;
}

const ALL18 = Array.from({ length: 18 }, (_, i) => i);

/**
 * Breadth-first search outward from the goal over a pair of coordinates (a, b),
 * filling the exact distance of every pair. Index = a * nb + b.
 */
function pruneTable(
  na: number,
  nb: number,
  nMoves: number,
  moveA: ArrayLike<number>,
  moveB: ArrayLike<number>,
  goalA: number,
  goalB: number,
): Int8Array {
  const size = na * nb;
  const dist = new Int8Array(size).fill(-1);
  const queue = new Uint32Array(size);
  let head = 0;
  let tail = 0;
  const start = goalA * nb + goalB;
  dist[start] = 0;
  queue[tail++] = start;
  while (head < tail) {
    const idx = queue[head++]!;
    const a = Math.floor(idx / nb);
    const b = idx - a * nb;
    const d = dist[idx]! + 1;
    for (let m = 0; m < nMoves; m++) {
      const next = moveA[a * nMoves + m]! * nb + moveB[b * nMoves + m]!;
      if (dist[next] === -1) {
        dist[next] = d;
        queue[tail++] = next;
      }
    }
  }
  return dist;
}

let cached: Tables | null = null;

export function buildTables(): Tables {
  if (cached) return cached;
  const twistMove = moveTable(N_TWIST, ALL18, setTwist, getTwist, Uint16Array) as Uint16Array;
  const flipMove = moveTable(N_FLIP, ALL18, setFlip, getFlip, Uint16Array) as Uint16Array;
  const sliceMove = moveTable(N_SLICE, ALL18, setSlice, getSlice, Uint16Array) as Uint16Array;
  const cornerPermMove = moveTable(
    N_CORNER_PERM,
    PHASE2_MOVES,
    setCornerPerm,
    getCornerPerm,
    Uint16Array,
  ) as Uint16Array;
  const udEdgePermMove = moveTable(
    N_UD_EDGE_PERM,
    PHASE2_MOVES,
    setUDEdgePerm,
    getUDEdgePerm,
    Uint16Array,
  ) as Uint16Array;
  const slicePermMove = moveTable(N_SLICE_PERM, PHASE2_MOVES, setSlicePerm, getSlicePerm, Uint8Array) as Uint8Array;

  cached = {
    twistMove,
    flipMove,
    sliceMove,
    cornerPermMove,
    udEdgePermMove,
    slicePermMove,
    sliceTwistPrune: pruneTable(N_SLICE, N_TWIST, 18, sliceMove, twistMove, SLICE_GOAL, 0),
    sliceFlipPrune: pruneTable(N_SLICE, N_FLIP, 18, sliceMove, flipMove, SLICE_GOAL, 0),
    cornerPrune: pruneTable(N_SLICE_PERM, N_CORNER_PERM, 10, slicePermMove, cornerPermMove, 0, 0),
    edgePrune: pruneTable(N_SLICE_PERM, N_UD_EDGE_PERM, 10, slicePermMove, udEdgePermMove, 0, 0),
  };
  return cached;
}
