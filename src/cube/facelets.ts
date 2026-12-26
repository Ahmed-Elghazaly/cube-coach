/**
 * The facelet model: the 54 stickers of a 3×3 cube.
 *
 * Faces are numbered U R F D L B (0–5), the order Kociemba's solver uses.
 * Each face's nine stickers are read row by row as you look straight at that
 * face from outside, with these neighbours at the top of the picture:
 *
 * ```
 *              U0 U1 U2
 *              U3 U4 U5            U is seen from above with B at the top,
 *              U6 U7 U8            D from below with F at the top,
 *  L36 L37 L38 F18 F19 F20 R9  R10 R11 B45 B46 B47
 *  L39 L40 L41 F21 F22 F23 R12 R13 R14 B48 B49 B50
 *  L42 L43 L44 F24 F25 F26 R15 R16 R17 B51 B52 B53
 *              D27 D28 D29         and the four side faces with U at the top.
 *              D30 D31 D32
 *              D33 D34 D35
 * ```
 *
 * A facelet state is a string or array of 54 face labels: the label of the
 * face whose centre has the same colour as that sticker. The solved cube is
 * `UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB`.
 */

export const FACES = ['U', 'R', 'F', 'D', 'L', 'B'] as const;
export type FaceName = (typeof FACES)[number];
/** A face index 0–5 in U R F D L B order. */
export type Face = 0 | 1 | 2 | 3 | 4 | 5;

export const U: Face = 0;
export const R: Face = 1;
export const F: Face = 2;
export const D: Face = 3;
export const L: Face = 4;
export const B: Face = 5;

/** A cube as 54 face indices, one per sticker. */
export type Facelets = readonly Face[];

/** The index of the centre sticker of each face. */
export const CENTRES: readonly number[] = [4, 13, 22, 31, 40, 49];

export const SOLVED_STRING = 'UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB';

export const opposite = (f: Face): Face => ((f + 3) % 6) as Face;

/** Corner positions, named by the faces they touch. */
export const CORNER_NAMES = ['URF', 'UFL', 'ULB', 'UBR', 'DFR', 'DLF', 'DBL', 'DRB'] as const;
/** Edge positions. */
export const EDGE_NAMES = ['UR', 'UF', 'UL', 'UB', 'DR', 'DF', 'DL', 'DB', 'FR', 'FL', 'BL', 'BR'] as const;

/**
 * The three stickers of each corner position, clockwise, starting with the
 * sticker on the U or D face.
 */
export const CORNER_FACELETS: readonly (readonly [number, number, number])[] = [
  [8, 9, 20], // URF
  [6, 18, 38], // UFL
  [0, 36, 47], // ULB
  [2, 45, 11], // UBR
  [29, 26, 15], // DFR
  [27, 44, 24], // DLF
  [33, 53, 42], // DBL
  [35, 17, 51], // DRB
];

/** The faces of each corner piece, in the same order as its stickers. */
export const CORNER_COLOURS: readonly (readonly [Face, Face, Face])[] = [
  [U, R, F],
  [U, F, L],
  [U, L, B],
  [U, B, R],
  [D, F, R],
  [D, L, F],
  [D, B, L],
  [D, R, B],
];

/** The two stickers of each edge position, the U/D or F/B sticker first. */
export const EDGE_FACELETS: readonly (readonly [number, number])[] = [
  [5, 10], // UR
  [7, 19], // UF
  [3, 37], // UL
  [1, 46], // UB
  [32, 16], // DR
  [28, 25], // DF
  [30, 43], // DL
  [34, 52], // DB
  [23, 12], // FR
  [21, 41], // FL
  [50, 39], // BL
  [48, 14], // BR
];

export const EDGE_COLOURS: readonly (readonly [Face, Face])[] = [
  [U, R],
  [U, F],
  [U, L],
  [U, B],
  [D, R],
  [D, F],
  [D, L],
  [D, B],
  [F, R],
  [F, L],
  [B, L],
  [B, R],
];

export function parseFacelets(text: string): Face[] {
  const clean = text.replace(/\s+/g, '');
  if (clean.length !== 54) throw new Error(`A cube needs 54 stickers, got ${clean.length}`);
  return Array.from({ length: 54 }, (_, i) => clean.charAt(i)).map((ch, i) => {
    const f = FACES.indexOf(ch as FaceName);
    if (f < 0) throw new Error(`Sticker ${i} is "${ch}", expected one of ${FACES.join(' ')}`);
    return f as Face;
  });
}

export const faceletsToString = (f: Facelets): string => f.map((x) => FACES[x]).join('');

export const solvedFacelets = (): Face[] => parseFacelets(SOLVED_STRING);

export const isSolvedFacelets = (f: Facelets): boolean => f.every((x, i) => x === f[CENTRES[Math.floor(i / 9)]!]);
