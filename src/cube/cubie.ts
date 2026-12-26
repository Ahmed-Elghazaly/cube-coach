import {
  CENTRES,
  CORNER_COLOURS,
  CORNER_FACELETS,
  EDGE_COLOURS,
  EDGE_FACELETS,
  type Face,
  type Facelets,
} from './facelets';

/**
 * The cubie model: which corner and edge piece sits in each position, and how
 * it is twisted or flipped. This is the representation the solver works in.
 *
 * Conventions follow Kociemba: `cp[i]` is the corner piece in position i,
 * `co[i]` its twist (0–2, clockwise turns needed to bring its U/D sticker up
 * or down), and likewise `ep`/`eo` for edges. A move is itself a CubieCube,
 * and applying move M to state S is the product S·M.
 */
export class CubieCube {
  constructor(
    readonly cp: number[] = [0, 1, 2, 3, 4, 5, 6, 7],
    readonly co: number[] = [0, 0, 0, 0, 0, 0, 0, 0],
    readonly ep: number[] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11],
    readonly eo: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0],
  ) {}

  clone(): CubieCube {
    return new CubieCube(this.cp.slice(), this.co.slice(), this.ep.slice(), this.eo.slice());
  }

  /** this · b, written into `out` (which may not alias either argument). */
  static multiply(a: CubieCube, b: CubieCube, out: CubieCube): CubieCube {
    for (let i = 0; i < 8; i++) {
      const j = b.cp[i]!;
      out.cp[i] = a.cp[j]!;
      out.co[i] = (a.co[j]! + b.co[i]!) % 3;
    }
    for (let i = 0; i < 12; i++) {
      const j = b.ep[i]!;
      out.ep[i] = a.ep[j]!;
      out.eo[i] = (a.eo[j]! + b.eo[i]!) % 2;
    }
    return out;
  }

  times(b: CubieCube): CubieCube {
    return CubieCube.multiply(this, b, new CubieCube());
  }

  inverse(): CubieCube {
    const inv = new CubieCube();
    for (let i = 0; i < 8; i++) inv.cp[this.cp[i]!] = i;
    for (let i = 0; i < 8; i++) inv.co[i] = (3 - this.co[inv.cp[i]!]!) % 3;
    for (let i = 0; i < 12; i++) inv.ep[this.ep[i]!] = i;
    for (let i = 0; i < 12; i++) inv.eo[i] = this.eo[inv.ep[i]!]!;
    return inv;
  }

  equals(o: CubieCube): boolean {
    return (
      this.cp.every((x, i) => x === o.cp[i]) &&
      this.co.every((x, i) => x === o.co[i]) &&
      this.ep.every((x, i) => x === o.ep[i]) &&
      this.eo.every((x, i) => x === o.eo[i])
    );
  }

  isSolved(): boolean {
    return this.equals(SOLVED_CUBIE);
  }

  cornerParity(): number {
    return permutationParity(this.cp);
  }

  edgeParity(): number {
    return permutationParity(this.ep);
  }

  /** The 54 stickers of this cube, held with U R F D L B centres in place. */
  toFacelets(): Face[] {
    const f: Face[] = [];
    for (let face = 0; face < 6; face++) for (let k = 0; k < 9; k++) f.push(face as Face);
    for (let i = 0; i < 8; i++) {
      const piece = this.cp[i]!;
      const ori = this.co[i]!;
      for (let k = 0; k < 3; k++) f[CORNER_FACELETS[i]![(k + ori) % 3]!] = CORNER_COLOURS[piece]![k]!;
    }
    for (let i = 0; i < 12; i++) {
      const piece = this.ep[i]!;
      const ori = this.eo[i]!;
      for (let k = 0; k < 2; k++) f[EDGE_FACELETS[i]![(k + ori) % 2]!] = EDGE_COLOURS[piece]![k]!;
    }
    return f;
  }

  /**
   * Read a facelet state into pieces. Throws if a position holds something
   * that isn't a real piece; use `validateFacelets` first for a friendly report.
   * The result may still be unsolvable (twist, flip or parity): see `verify`.
   */
  static fromFacelets(state: Facelets): CubieCube {
    if (CENTRES.some((c, f) => state[c] !== f)) throw new Error('Centres must be U R F D L B');
    const cc = new CubieCube([], [], [], []);
    for (let i = 0; i < 8; i++) {
      const fl = CORNER_FACELETS[i]!;
      let ori = 0;
      while (ori < 3 && state[fl[ori]!] !== 0 && state[fl[ori]!] !== 3) ori++;
      if (ori === 3) throw new Error(`Corner ${i} has no U or D sticker`);
      const c1 = state[fl[(ori + 1) % 3]!];
      const c2 = state[fl[(ori + 2) % 3]!];
      const piece = CORNER_COLOURS.findIndex((col) => col[0] === state[fl[ori]!] && col[1] === c1 && col[2] === c2);
      if (piece < 0) throw new Error(`Corner ${i} isn't a real corner`);
      cc.cp[i] = piece;
      cc.co[i] = ori;
    }
    for (let i = 0; i < 12; i++) {
      const fl = EDGE_FACELETS[i]!;
      const a = state[fl[0]];
      const b = state[fl[1]];
      let found = false;
      for (let j = 0; j < 12 && !found; j++) {
        const col = EDGE_COLOURS[j]!;
        if (col[0] === a && col[1] === b) {
          cc.ep[i] = j;
          cc.eo[i] = 0;
          found = true;
        } else if (col[0] === b && col[1] === a) {
          cc.ep[i] = j;
          cc.eo[i] = 1;
          found = true;
        }
      }
      if (!found) throw new Error(`Edge ${i} isn't a real edge`);
    }
    return cc;
  }

  /**
   * Why this cube can't be solved by turning, or null if it can. Every
   * reachable state has each piece exactly once, corner twists summing to a
   * multiple of 3, edge flips to a multiple of 2, and equal corner and edge
   * permutation parity.
   */
  verify(): CubeProblem | null {
    if (new Set(this.cp).size !== 8 || this.cp.some((x) => x < 0 || x > 7)) return 'duplicate-corner';
    if (new Set(this.ep).size !== 12 || this.ep.some((x) => x < 0 || x > 11)) return 'duplicate-edge';
    if (this.co.reduce((a, b) => a + b, 0) % 3 !== 0) return 'twisted-corner';
    if (this.eo.reduce((a, b) => a + b, 0) % 2 !== 0) return 'flipped-edge';
    if (this.cornerParity() !== this.edgeParity()) return 'parity';
    return null;
  }
}

export type CubeProblem = 'duplicate-corner' | 'duplicate-edge' | 'twisted-corner' | 'flipped-edge' | 'parity';

export const SOLVED_CUBIE = new CubieCube();

/** 0 for an even permutation, 1 for odd. */
export function permutationParity(p: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i]! > p[j]!) s++;
  return s % 2;
}

/* The six clockwise quarter turns, in U R F D L B order (Kociemba's definitions). */
const [URF, UFL, ULB, UBR, DFR, DLF, DBL, DRB] = [0, 1, 2, 3, 4, 5, 6, 7];
const [UR, UF, UL, UB, DR, DF, DL, DB, FR, FL, BL, BR] = [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 10, 11];
const Z8 = [0, 0, 0, 0, 0, 0, 0, 0];
const Z12 = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0];

export const BASIC_MOVES: readonly CubieCube[] = [
  // U
  new CubieCube([UBR, URF, UFL, ULB, DFR, DLF, DBL, DRB], Z8, [UB, UR, UF, UL, DR, DF, DL, DB, FR, FL, BL, BR], Z12),
  // R
  new CubieCube(
    [DFR, UFL, ULB, URF, DRB, DLF, DBL, UBR],
    [2, 0, 0, 1, 1, 0, 0, 2],
    [FR, UF, UL, UB, BR, DF, DL, DB, DR, FL, BL, UR],
    Z12,
  ),
  // F
  new CubieCube(
    [UFL, DLF, ULB, UBR, URF, DFR, DBL, DRB],
    [1, 2, 0, 0, 2, 1, 0, 0],
    [UR, FL, UL, UB, DR, FR, DL, DB, UF, DF, BL, BR],
    [0, 1, 0, 0, 0, 1, 0, 0, 1, 1, 0, 0],
  ),
  // D
  new CubieCube([URF, UFL, ULB, UBR, DLF, DBL, DRB, DFR], Z8, [UR, UF, UL, UB, DF, DL, DB, DR, FR, FL, BL, BR], Z12),
  // L
  new CubieCube(
    [URF, ULB, DBL, UBR, DFR, UFL, DLF, DRB],
    [0, 1, 2, 0, 0, 2, 1, 0],
    [UR, UF, BL, UB, DR, DF, FL, DB, FR, UL, DL, BR],
    Z12,
  ),
  // B
  new CubieCube(
    [URF, UFL, UBR, DRB, DFR, DLF, ULB, DBL],
    [0, 0, 1, 2, 0, 0, 2, 1],
    [UR, UF, UL, BR, DR, DF, DL, BL, FR, FL, UB, DB],
    [0, 0, 0, 1, 0, 0, 0, 1, 0, 0, 1, 1],
  ),
];

/** All 18 face turns as cubie cubes, index = face * 3 + (quarters - 1). */
export const MOVE_CUBES: readonly CubieCube[] = (() => {
  const out: CubieCube[] = [];
  for (const m of BASIC_MOVES) {
    let acc = new CubieCube();
    for (let q = 0; q < 3; q++) {
      acc = acc.times(m);
      out.push(acc);
    }
  }
  return out;
})();

/** A uniformly random solvable cube, from a supplied random source in [0, 1). */
export function randomCubie(rand: () => number): CubieCube {
  const shuffle = (n: number): number[] => {
    const a = Array.from({ length: n }, (_, i) => i);
    for (let i = n - 1; i > 0; i--) {
      const j = Math.floor(rand() * (i + 1));
      [a[i], a[j]] = [a[j]!, a[i]!];
    }
    return a;
  };
  const cc = new CubieCube(shuffle(8), [], shuffle(12), []);
  if (cc.cornerParity() !== cc.edgeParity()) [cc.ep[0], cc.ep[1]] = [cc.ep[1]!, cc.ep[0]!];
  let tw = 0;
  for (let i = 0; i < 7; i++) {
    cc.co[i] = Math.floor(rand() * 3);
    tw += cc.co[i]!;
  }
  cc.co[7] = (3 - (tw % 3)) % 3;
  let fl = 0;
  for (let i = 0; i < 11; i++) {
    cc.eo[i] = Math.floor(rand() * 2);
    fl += cc.eo[i]!;
  }
  cc.eo[11] = fl % 2;
  return cc;
}
