import { opposite, type Face } from './facelets';
import { NORMALS, cross, stickerPosition, type Vec3 } from './geometry';
import type { Move } from './moves';

/**
 * Where to draw the arrow for a move, on any one face.
 *
 * Coordinates are the face's own picture, as seen from outside with its
 * usual neighbour at the top: x runs 0–3 left to right across the three
 * columns, y runs 0–3 top to bottom. The same description is drawn on the
 * live camera picture (through the face's homography) and on the 3D cube.
 *
 * - On the turning face itself: a circular arrow, clockwise or not.
 * - On a face beside it: a straight arrow along the row or column of three
 *   stickers that the turn carries, pointing the way they travel.
 * - On the opposite face: the circular arrow as seen from this side (so the
 *   other way round), marked as hidden, because that layer is out of sight.
 */
export type FaceArrow =
  | { kind: 'arc'; clockwise: boolean; half: boolean; hidden: boolean }
  | { kind: 'strip'; from: readonly [number, number]; to: readonly [number, number]; half: boolean };

const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: Vec3, b: Vec3): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];

/** The face's picture axes in 3D: one column to the right, one row down. */
export function faceAxes(f: Face): { right: Vec3; down: Vec3 } {
  return {
    right: sub(stickerPosition(f, 0, 1), stickerPosition(f, 0, 0)),
    down: sub(stickerPosition(f, 1, 0), stickerPosition(f, 0, 0)),
  };
}

export function arrowOnFace(move: Move, f: Face): FaceArrow {
  const half = move.quarters === 2;
  const clockwise = move.quarters !== 3;
  if (move.face === f) return { kind: 'arc', clockwise, half, hidden: false };
  if (move.face === opposite(f)) return { kind: 'arc', clockwise: !clockwise, half, hidden: true };
  const n = NORMALS[move.face]!;
  const { right, down } = faceAxes(f);
  // Stickers of face f in the turning layer, and how they move: clockwise
  // seen from outside is a negative rotation, velocity -(n × p).
  const cells: { x: number; y: number }[] = [];
  let dir: [number, number] = [0, 0];
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      const p = stickerPosition(f, r, c);
      if (dot(p, n) !== 1) continue;
      cells.push({ x: c + 0.5, y: r + 0.5 });
      const v = cross(n, p).map((x) => -x) as unknown as Vec3;
      const s = clockwise ? 1 : -1;
      dir = [s * dot(v, right), s * dot(v, down)];
    }
  const len = Math.hypot(dir[0], dir[1]);
  const d: [number, number] = [dir[0] / len, dir[1] / len];
  cells.sort((a, b) => a.x * d[0] + a.y * d[1] - (b.x * d[0] + b.y * d[1]));
  const first = cells[0]!;
  const last = cells[cells.length - 1]!;
  return {
    kind: 'strip',
    from: [first.x - d[0] * 0.3, first.y - d[1] * 0.3],
    to: [last.x + d[0] * 0.3, last.y + d[1] * 0.3],
    half,
  };
}

/**
 * Describe the move in words, as it looks in a picture of face `f` that may
 * be mirrored (a selfie-style camera preview). For example R, seen on the
 * front face un-mirrored, is "Turn the right column up".
 */
export function describeOnFace(move: Move, f: Face, mirrored: boolean): string {
  const a = arrowOnFace(move, f);
  const times = a.half ? ' twice (a half turn)' : '';
  if (a.kind === 'arc') {
    // The direction as drawn on the picture (mirroring flips it).
    const cw = mirrored ? !a.clockwise : a.clockwise;
    const way = a.half ? 'a half turn' : cw ? 'clockwise' : 'anticlockwise';
    // A mirrored preview means a camera facing the person: the front faces the
    // camera, and the back faces the person.
    if (!a.hidden)
      return mirrored ? `Turn the face toward the camera ${way}, as it looks on screen` : `Turn the front face ${way}`;
    return mirrored ? `Turn the face toward you ${way}` : `Turn the back face ${way}, as seen from the front`;
  }
  let dx = a.to[0] - a.from[0];
  const dy = a.to[1] - a.from[1];
  if (mirrored) dx = -dx;
  const vertical = Math.abs(dy) > Math.abs(dx);
  const mid = vertical ? (a.from[0] + a.to[0]) / 2 : (a.from[1] + a.to[1]) / 2;
  let pos = mid < 1 ? 0 : mid > 2 ? 2 : 1;
  if (vertical && mirrored) pos = 2 - pos;
  if (vertical) {
    const which = ['left', 'middle', 'right'][pos]!;
    return `Turn the ${which} column ${dy < 0 ? 'up' : 'down'}${times}`;
  }
  const which = ['top', 'middle', 'bottom'][pos]!;
  return `Turn the ${which} row to the ${dx < 0 ? 'left' : 'right'}${times}`;
}
