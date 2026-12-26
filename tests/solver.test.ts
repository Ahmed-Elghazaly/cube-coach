import { describe, expect, it } from 'vitest';
import { CubieCube, randomCubie } from '../src/cube/cubie';
import { applyMovesToCubie, formatMoves, parseMoves, randomScramble, simplifyMoves } from '../src/cube/moves';
import {
  N_SLICE,
  SLICE_GOAL,
  getCornerPerm,
  getFlip,
  getSlice,
  getSlicePerm,
  getTwist,
  getUDEdgePerm,
  rankPermutation,
  setCornerPerm,
  setFlip,
  setSlice,
  setSlicePerm,
  setTwist,
  setUDEdgePerm,
  unrankPermutation,
} from '../src/solver/coords';
import { solve } from '../src/solver/search';
import { buildTables } from '../src/solver/tables';
import { rng } from './helpers';

describe('coordinates', () => {
  it('round-trip every value', () => {
    const c = new CubieCube();
    for (let x = 0; x < 2187; x++) {
      setTwist(c, x);
      expect(getTwist(c)).toBe(x);
      expect(c.co.reduce((a, b) => a + b, 0) % 3).toBe(0);
    }
    for (let x = 0; x < 2048; x++) {
      setFlip(c, x);
      expect(getFlip(c)).toBe(x);
    }
    for (let x = 0; x < N_SLICE; x++) {
      setSlice(c, x);
      expect(getSlice(c)).toBe(x);
      expect([...c.ep].sort((a, b) => a - b)).toEqual([0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11]);
    }
    for (const x of [0, 1, 777, 40319]) {
      setCornerPerm(c, x);
      expect(getCornerPerm(c)).toBe(x);
      setUDEdgePerm(c, x);
      expect(getUDEdgePerm(c)).toBe(x);
    }
    for (let x = 0; x < 24; x++) {
      setSlicePerm(c, x);
      expect(getSlicePerm(c)).toBe(x);
    }
    for (let x = 0; x < 120; x++) expect(rankPermutation(unrankPermutation(x, 5))).toBe(x);
  });

  it('give the solved cube the goal values', () => {
    const c = new CubieCube();
    expect([getTwist(c), getFlip(c), getSlice(c), getCornerPerm(c), getUDEdgePerm(c), getSlicePerm(c)]).toEqual([
      0,
      0,
      SLICE_GOAL,
      0,
      0,
      0,
    ]);
  });
});

describe('tables', () => {
  const t = buildTables();

  it('hold exact breadth-first distances', () => {
    expect(t.sliceTwistPrune.length).toBe(495 * 2187);
    expect(t.edgePrune.length).toBe(24 * 40320);
    // For every entry: 0 only at the goal, every neighbour within one move of
    // it, and (unless at the goal) at least one neighbour exactly one closer.
    const cases: [Int8Array, number, ArrayLike<number>, ArrayLike<number>, number, number][] = [
      [t.sliceTwistPrune, 2187, t.sliceMove, t.twistMove, 18, SLICE_GOAL * 2187],
      [t.sliceFlipPrune, 2048, t.sliceMove, t.flipMove, 18, SLICE_GOAL * 2048],
      [t.cornerPrune, 40320, t.slicePermMove, t.cornerPermMove, 10, 0],
      [t.edgePrune, 40320, t.slicePermMove, t.udEdgePermMove, 10, 0],
    ];
    for (const [prune, nb, moveA, moveB, nMoves, goal] of cases) {
      let bad = 0;
      for (let idx = 0; idx < prune.length; idx++) {
        const d = prune[idx]!;
        const a = Math.floor(idx / nb);
        const b = idx - a * nb;
        let closer = false;
        for (let m = 0; m < nMoves; m++) {
          const e = prune[moveA[a * nMoves + m]! * nb + moveB[b * nMoves + m]!]!;
          if (Math.abs(e - d) > 1) bad++;
          if (e === d - 1) closer = true;
        }
        if (d < 0 || (d === 0) !== (idx === goal) || (d > 0 && !closer)) bad++;
      }
      expect(bad).toBe(0);
    }
  });

  it('agree with turning a real cube', () => {
    const rand = rng(11);
    for (let i = 0; i < 300; i++) {
      const c = randomCubie(rand);
      const m = Math.floor(rand() * 18);
      const d = applyMovesToCubie(c, [{ face: Math.floor(m / 3) as 0, quarters: ((m % 3) + 1) as 1 }]);
      expect(t.twistMove[getTwist(c) * 18 + m]).toBe(getTwist(d));
      expect(t.flipMove[getFlip(c) * 18 + m]).toBe(getFlip(d));
      expect(t.sliceMove[getSlice(c) * 18 + m]).toBe(getSlice(d));
    }
  });
});

function check(cube: CubieCube, moves: ReturnType<typeof solve>['moves']): void {
  expect(applyMovesToCubie(cube, moves).isSolved()).toBe(true);
  // No wasted turns: nothing simplifies further.
  expect(simplifyMoves(moves)).toHaveLength(moves.length);
}

describe('two-phase solver', () => {
  it('returns no moves for a solved cube', () => {
    const sol = solve(new CubieCube());
    expect(sol.moves).toEqual([]);
    expect(sol.optimal).toBe(true);
  });

  it('finds the optimal solution of every 4-move scramble it is given', () => {
    const rand = rng(21);
    for (let i = 0; i < 40; i++) {
      const scramble = randomScramble(4, rand);
      const cube = applyMovesToCubie(new CubieCube(), scramble);
      const sol = solve(cube, { timeoutMs: Infinity });
      check(cube, sol.moves);
      expect(sol.optimal).toBe(true);
      expect(sol.moves.length, formatMoves(scramble)).toBeLessThanOrEqual(4);
    }
  });

  it('solves short scrambles optimally or close to it', () => {
    for (const s of ['R', "R U R' U'", 'F2 B2 U D', "L' D2 B"]) {
      const scramble = parseMoves(s);
      const cube = applyMovesToCubie(new CubieCube(), scramble);
      const sol = solve(cube, { timeoutMs: Infinity });
      check(cube, sol.moves);
      expect(sol.moves.length).toBeLessThanOrEqual(scramble.length);
      // With no target the search runs to completion, which proves optimality.
      expect(sol.optimal).toBe(true);
    }
  });

  it('solves the superflip, one of the hardest positions (optimal: 20 moves), in 21', () => {
    // Given about 320 million nodes (half a minute) it also finds an optimal 20.
    const cube = applyMovesToCubie(new CubieCube(), parseMoves("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2"));
    const sol = solve(cube, { targetLength: 21, timeoutMs: Infinity, nodeLimit: 60e6 });
    check(cube, sol.moves);
    expect(sol.moves.length).toBe(21);
  });

  it('refuses cubes that cannot be solved', () => {
    const c = new CubieCube();
    c.co[0] = 2;
    expect(() => solve(c)).toThrow(/can't be solved/);
  });

  it('solves 200 uniformly random cubes, each checked by applying the solution', () => {
    const rand = rng(2026);
    const lengths: number[] = [];
    let slowest = 0;
    for (let i = 0; i < 200; i++) {
      const cube = randomCubie(rand);
      const sol = solve(cube, { targetLength: 22, timeoutMs: Infinity, nodeLimit: 30e6 });
      check(cube, sol.moves);
      lengths.push(sol.moves.length);
      slowest = Math.max(slowest, sol.elapsedMs);
    }
    const mean = lengths.reduce((a, b) => a + b, 0) / lengths.length;
    expect(Math.max(...lengths)).toBeLessThanOrEqual(22);
    expect(mean).toBeLessThan(22);
    console.info(
      `200 random cubes: mean ${mean.toFixed(2)} moves, max ${Math.max(...lengths)}, slowest ${slowest.toFixed(0)} ms`,
    );
  });

  it('averages close to 20 moves with a budget like the app uses (about a second)', () => {
    const rand = rng(99);
    let total = 0;
    for (let i = 0; i < 25; i++) {
      const cube = randomCubie(rand);
      const sol = solve(cube, { targetLength: 20, timeoutMs: Infinity, nodeLimit: 18e6 });
      check(cube, sol.moves);
      total += sol.moves.length;
    }
    expect(total / 25).toBeLessThan(20.6);
  });

  it('solves scrambles of every length', () => {
    const rand = rng(5);
    for (let n = 1; n <= 30; n++) {
      const scramble = randomScramble(n, rand);
      const cube = applyMovesToCubie(new CubieCube(), scramble);
      const sol = solve(cube, { targetLength: 22, timeoutMs: Infinity, nodeLimit: 30e6 });
      check(cube, sol.moves);
      expect(sol.moves.length, formatMoves(scramble)).toBeLessThanOrEqual(Math.max(n, 22));
    }
  });
});
