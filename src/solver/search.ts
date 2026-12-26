import { CubieCube, MOVE_CUBES } from '../cube/cubie';
import { moveFromIndex, type Move } from '../cube/moves';
import {
  N_CORNER_PERM,
  N_FLIP,
  N_TWIST,
  N_UD_EDGE_PERM,
  SLICE_GOAL,
  getCornerPerm,
  getFlip,
  getSlice,
  getSlicePerm,
  getTwist,
  getUDEdgePerm,
} from './coords';
import { PHASE2_MOVES, buildTables, type Tables } from './tables';

/**
 * Kociemba's two-phase algorithm.
 *
 * Phase 1 searches for move sequences that bring the cube into G1, the set
 * of states reachable with U, D, R2, L2, F2 and B2 only: all corners and
 * edges oriented and the four middle edges in the middle layer. Phase 2 then
 * solves within G1 using only those ten moves. Both phases are iterative
 * deepening A* searches guided by exact pruning tables.
 *
 * The search keeps going after its first solution, trying longer phase-1
 * sequences that allow shorter phase-2 finishes, until it runs out of time,
 * reaches `targetLength`, or has tried every split shorter than its best
 * answer, which proves that answer optimal. Short scrambles get their
 * shortest solution; random cubes get 19 to 21 moves (half-turn metric) in
 * about a second.
 */

export interface SolveOptions {
  /**
   * Stop as soon as a solution this short is found. Default 0: keep improving
   * until the time runs out or the search has proved the solution is the
   * shortest possible.
   */
  targetLength?: number;
  /** Never return a solution longer than this. Default 30 (always achievable). */
  maxLength?: number;
  /** Keep improving for at most this long once a first solution exists. Default 1500 ms. */
  timeoutMs?: number;
  /**
   * Keep improving for at most this many search nodes once a first solution
   * exists. Unlike the timeout this is deterministic, so tests use it.
   */
  nodeLimit?: number;
  /** Clock, injectable for tests. */
  now?: () => number;
}

export interface Solution {
  moves: Move[];
  /** How many of the moves belong to phase 1 (orienting and sorting the middle layer). */
  phase1Length: number;
  /** True when the search finished: no shorter solution exists. */
  optimal: boolean;
  /** Search statistics. */
  nodes: number;
  elapsedMs: number;
}

const MOVE_FACE = Array.from({ length: 18 }, (_, i) => Math.floor(i / 3));
const IS_PHASE2_MOVE = Array.from({ length: 18 }, (_, i) => PHASE2_MOVES.includes(i));

/** Turning `next` after `prev` is pointless: same face, or opposite faces in the non-canonical order. */
function redundant(prev: number, next: number): boolean {
  if (prev < 0) return false;
  const pf = MOVE_FACE[prev]!;
  const nf = MOVE_FACE[next]!;
  return pf === nf || (pf === (nf + 3) % 6 && nf < pf);
}

export function solve(cube: CubieCube, options: SolveOptions = {}): Solution {
  const problem = cube.verify();
  if (problem) throw new Error(`This cube can't be solved by turning (${problem})`);
  const t = buildTables();
  const now = options.now ?? (() => performance.now());
  const target = options.targetLength ?? 0;
  const maxLength = options.maxLength ?? 30;
  const timeout = options.timeoutMs ?? 1500;
  const nodeLimit = options.nodeLimit ?? Infinity;
  const started = now();

  // Search state, shared by the nested searches (an object, so it isn't narrowed away).
  const st = { best: null as number[] | null, bestPhase1: 0, bestLen: maxLength + 1, nodes: 0, stop: false };

  const p1 = new Int32Array(32);
  const p2 = new Int32Array(32);
  const work = new CubieCube();
  const tmp = new CubieCube();

  const timeUp = (): boolean => st.best !== null && (st.nodes > nodeLimit || now() - started > timeout);

  const phase1Heuristic = (slice: number, twist: number, flip: number): number =>
    Math.max(t.sliceTwistPrune[slice * N_TWIST + twist]!, t.sliceFlipPrune[slice * N_FLIP + flip]!);

  function phase2(cp: number, ep: number, sp: number, depth: number, togo: number, n1: number): boolean {
    if (togo === 0) return cp === 0 && ep === 0 && sp === 0;
    const prev = depth > 0 ? p2[depth - 1]! : n1 > 0 ? p1[n1 - 1]! : -1;
    for (let k = 0; k < 10; k++) {
      const m = PHASE2_MOVES[k]!;
      if (redundant(prev, m)) continue;
      st.nodes++;
      const cp2 = t.cornerPermMove[cp * 10 + k]!;
      const ep2 = t.udEdgePermMove[ep * 10 + k]!;
      const sp2 = t.slicePermMove[sp * 10 + k]!;
      const h = Math.max(t.cornerPrune[sp2 * N_CORNER_PERM + cp2]!, t.edgePrune[sp2 * N_UD_EDGE_PERM + ep2]!);
      if (h >= togo) continue;
      p2[depth] = m;
      if (phase2(cp2, ep2, sp2, depth + 1, togo - 1, n1)) return true;
    }
    return false;
  }

  function startPhase2(n1: number): void {
    // Rebuild the cube after the phase-1 moves to read its phase-2 coordinates.
    let a = work;
    let b = tmp;
    for (let i = 0; i < 8; i++) [a.cp[i], a.co[i]] = [cube.cp[i]!, cube.co[i]!];
    for (let i = 0; i < 12; i++) [a.ep[i], a.eo[i]] = [cube.ep[i]!, cube.eo[i]!];
    for (let i = 0; i < n1; i++) {
      CubieCube.multiply(a, MOVE_CUBES[p1[i]!]!, b);
      [a, b] = [b, a];
    }
    const cp = getCornerPerm(a);
    const ep = getUDEdgePerm(a);
    const sp = getSlicePerm(a);
    const h = Math.max(t.cornerPrune[sp * N_CORNER_PERM + cp]!, t.edgePrune[sp * N_UD_EDGE_PERM + ep]!);
    const limit = Math.min(st.bestLen - 1 - n1, 18);
    for (let d2 = h; d2 <= limit; d2++) {
      if (phase2(cp, ep, sp, 0, d2, n1)) {
        st.best = [...p1.slice(0, n1), ...p2.slice(0, d2)];
        st.bestPhase1 = n1;
        st.bestLen = n1 + d2;
        if (st.bestLen <= target) st.stop = true;
        return;
      }
    }
  }

  function phase1(slice: number, twist: number, flip: number, depth: number, togo: number): void {
    if (togo === 0) {
      if (slice === SLICE_GOAL && twist === 0 && flip === 0) {
        // A last phase-1 move that is also a phase-2 move means a shorter phase 1 was already tried.
        if (depth === 0 || !IS_PHASE2_MOVE[p1[depth - 1]!]) startPhase2(depth);
      }
      return;
    }
    const prev = depth > 0 ? p1[depth - 1]! : -1;
    for (let m = 0; m < 18; m++) {
      if (st.stop) return;
      if (redundant(prev, m)) continue;
      st.nodes++;
      if ((st.nodes & 0x3fff) === 0 && timeUp()) {
        st.stop = true;
        return;
      }
      const s2 = t.sliceMove[slice * 18 + m]!;
      const t2 = t.twistMove[twist * 18 + m]!;
      const f2 = t.flipMove[flip * 18 + m]!;
      if (phase1Heuristic(s2, t2, f2) >= togo) continue;
      p1[depth] = m;
      phase1(s2, t2, f2, depth + 1, togo - 1);
    }
  }

  const s0 = getSlice(cube);
  const t0 = getTwist(cube);
  const f0 = getFlip(cube);
  let finished = false;
  for (let d1 = phase1Heuristic(s0, t0, f0); !st.stop; d1++) {
    if (d1 >= st.bestLen) {
      // Every split into phase 1 + phase 2 shorter than the best has been tried.
      finished = true;
      break;
    }
    phase1(s0, t0, f0, 0, d1);
    if (timeUp()) break;
  }
  if (!st.best) throw new Error('No solution found within the length limit');
  return {
    moves: st.best.map(moveFromIndex),
    phase1Length: st.bestPhase1,
    optimal: finished || st.bestLen === 0,
    nodes: st.nodes,
    elapsedMs: now() - started,
  };
}

/** Exposed so the worker can report when the tables are ready. */
export const warmUp = (): Tables => buildTables();
