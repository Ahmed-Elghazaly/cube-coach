import { describe, expect, it } from 'vitest';
import { CubieCube, MOVE_CUBES, SOLVED_CUBIE, permutationParity, randomCubie } from '../src/cube/cubie';
import {
  CORNER_FACELETS,
  EDGE_FACELETS,
  SOLVED_STRING,
  faceletsToString,
  isSolvedFacelets,
  parseFacelets,
  solvedFacelets,
} from '../src/cube/facelets';
import { geometricMovePermutation, rotateQuarter, stickerAt, stickerPosition } from '../src/cube/geometry';
import {
  ALL_MOVES,
  applyMovesToCubie,
  applyMovesToFacelets,
  formatMoves,
  invertMoves,
  moveFromIndex,
  moveIndex,
  parseMoves,
  quarterTurnCount,
  randomScramble,
  simplifyMoves,
} from '../src/cube/moves';
import { rng } from './helpers';

describe('geometry', () => {
  it('maps every sticker to a distinct surface position and back', () => {
    const seen = new Set<string>();
    for (let f = 0; f < 6; f++)
      for (let r = 0; r < 3; r++)
        for (let c = 0; c < 3; c++) {
          const p = stickerPosition(f as 0, r, c);
          expect(stickerAt(f as 0, p)).toEqual({ r, c });
          seen.add(`${f}:${p.join(',')}`);
        }
    expect(seen.size).toBe(54);
  });

  it('puts each corner and edge sticker group on one cubie', () => {
    for (const fl of [...CORNER_FACELETS, ...EDGE_FACELETS]) {
      const ps = fl.map((i) => stickerPosition(Math.floor(i / 9) as 0, Math.floor((i % 9) / 3), i % 3).join(','));
      expect(new Set(ps).size).toBe(1);
    }
  });

  it('rotates a quarter turn counter-clockwise about the axis', () => {
    expect(rotateQuarter([1, 0, 0], [0, 0, 1], 1)).toEqual([0, 1, 0]);
    expect(rotateQuarter([1, 0, 0], [0, 0, 1], -1)).toEqual([0, -1, 0]);
    expect(rotateQuarter([0, 0, 1], [0, 1, 0], 4)).toEqual([0, 0, 1]);
  });

  it('turns U so the front top row goes to the left face', () => {
    const perm = geometricMovePermutation(0, 1);
    expect(perm[19]).toBe(37); // F top middle -> L top middle
    expect(perm[37]).toBe(46); // L -> B
    expect(perm[46]).toBe(10); // B -> R
    expect(perm[10]).toBe(19); // R -> F
  });
});

describe('cubie moves', () => {
  it('agree sticker for sticker with the geometric turns, for all 18 moves', () => {
    const solved = solvedFacelets();
    for (let i = 0; i < 18; i++) {
      const m = moveFromIndex(i);
      expect(faceletsToString(MOVE_CUBES[i]!.toFacelets())).toBe(faceletsToString(applyMovesToFacelets(solved, [m])));
    }
  });

  it('agree with the geometric model on long random sequences', () => {
    const rand = rng(7);
    for (let t = 0; t < 50; t++) {
      const seq = randomScramble(30, rand);
      const viaCubie = applyMovesToCubie(new CubieCube(), seq).toFacelets();
      const viaGeom = applyMovesToFacelets(solvedFacelets(), seq);
      expect(faceletsToString(viaCubie)).toBe(faceletsToString(viaGeom));
    }
  });

  it('have order 4, and the known orders of classic sequences', () => {
    for (let f = 0; f < 6; f++) {
      const m = { face: f as 0, quarters: 1 as const };
      expect(applyMovesToCubie(new CubieCube(), [m, m, m, m]).isSolved()).toBe(true);
    }
    const sexy = parseMoves("R U R' U'");
    const six = Array.from({ length: 6 }, () => sexy).flat();
    expect(applyMovesToCubie(new CubieCube(), six).isSolved()).toBe(true);
    expect(applyMovesToCubie(new CubieCube(), sexy).isSolved()).toBe(false);
    // R U has order 105.
    const ru = parseMoves('R U');
    let c = new CubieCube();
    let order = 0;
    do {
      c = applyMovesToCubie(c, ru);
      order++;
    } while (!c.isSolved() && order < 200);
    expect(order).toBe(105);
  });

  it('produce the superflip from its known 20-move sequence', () => {
    const superflip = parseMoves("U R2 F B R B2 R U2 L B2 R U' D' R2 F R' L B2 U2 F2");
    const c = applyMovesToCubie(new CubieCube(), superflip);
    expect(c.cp).toEqual(SOLVED_CUBIE.cp);
    expect(c.ep).toEqual(SOLVED_CUBIE.ep);
    expect(c.co).toEqual(SOLVED_CUBIE.co);
    expect(c.eo).toEqual(Array(12).fill(1));
  });

  it('round-trip through facelets, and inverses undo moves', () => {
    const rand = rng(3);
    for (let t = 0; t < 200; t++) {
      const c = randomCubie(rand);
      expect(c.verify()).toBeNull();
      expect(CubieCube.fromFacelets(c.toFacelets()).equals(c)).toBe(true);
      expect(c.times(c.inverse()).isSolved()).toBe(true);
      expect(c.inverse().times(c).isSolved()).toBe(true);
    }
  });

  it('spot each kind of unsolvable cube', () => {
    const twisted = new CubieCube();
    twisted.co[0] = 1;
    expect(twisted.verify()).toBe('twisted-corner');
    const flipped = new CubieCube();
    flipped.eo[3] = 1;
    expect(flipped.verify()).toBe('flipped-edge');
    const swapped = new CubieCube();
    [swapped.ep[0], swapped.ep[1]] = [1, 0];
    expect(swapped.verify()).toBe('parity');
    const dup = new CubieCube();
    dup.cp[0] = 1;
    expect(dup.verify()).toBe('duplicate-corner');
    const dupE = new CubieCube();
    dupE.ep[0] = 1;
    expect(dupE.verify()).toBe('duplicate-edge');
    expect(permutationParity([1, 0, 2])).toBe(1);
  });

  it('refuses facelets that are not made of real pieces', () => {
    const f = solvedFacelets();
    f[8] = 3; // URF corner gets a D sticker on top: U-D-? isn't a corner
    expect(() => CubieCube.fromFacelets(f)).toThrow();
    const g = solvedFacelets();
    [g[5], g[10]] = [g[10]!, g[5]!]; // flip the UR edge stickers... valid piece, flipped
    expect(CubieCube.fromFacelets(g).verify()).toBe('flipped-edge');
  });
});

describe('notation', () => {
  it('parses and prints standard notation', () => {
    const ms = parseMoves("R U2 F' (L, B’) Di U2'");
    expect(formatMoves(ms)).toBe("R U2 F' L B' D' U2");
    expect(() => parseMoves('R X')).toThrow(/X/);
    expect(parseMoves('')).toEqual([]);
  });

  it('inverts and simplifies sequences', () => {
    const ms = parseMoves("R U F' L2");
    expect(formatMoves(invertMoves(ms))).toBe("L2 F U' R'");
    expect(formatMoves(simplifyMoves(parseMoves("R R U U' D U D'")))).toBe('R2 U');
    expect(formatMoves(simplifyMoves(parseMoves("R R'")))).toBe('');
    expect(formatMoves(simplifyMoves(parseMoves('U D U')))).toBe('U2 D');
    expect(quarterTurnCount(parseMoves('R2 U'))).toBe(3);
    for (const m of ALL_MOVES) expect(moveFromIndex(moveIndex(m))).toEqual(m);
  });

  it('makes scrambles without repeated faces', () => {
    const s = randomScramble(25, rng(1));
    expect(s).toHaveLength(25);
    for (let i = 1; i < s.length; i++) expect(s[i]!.face).not.toBe(s[i - 1]!.face);
    expect(simplifyMoves(s)).toHaveLength(25);
  });

  it('knows a solved facelet string', () => {
    expect(isSolvedFacelets(parseFacelets(SOLVED_STRING))).toBe(true);
    expect(() => parseFacelets('UUU')).toThrow(/54/);
    expect(() => parseFacelets('X'.repeat(54))).toThrow(/X/);
  });
});
