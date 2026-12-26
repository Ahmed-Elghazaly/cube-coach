import type { Face } from './facelets';

/**
 * The order faces are shown to the camera, and how to get from one to the next.
 *
 * The picture of each face is read row by row exactly as the camera sees it,
 * which is the facelet order of that face, provided the cube is held as below:
 *
 * 1. Front: any face toward the camera. Whatever is on top stays on top for steps 1–4.
 * 2. Right: turn the whole cube a quarter turn about the vertical, so the face
 *    that was on the camera's right comes round to face it.
 * 3. Back, 4. Left: the same turn again, twice.
 * 5. Up: one more turn brings the front back; then tip the top toward the
 *    camera (the front goes to the bottom).
 * 6. Down: tip it over the other way, a half turn, so the bottom faces the
 *    camera (the front is now on top).
 *
 * Seen this way, U arrives with B at the top of the picture and D with F at
 * the top: exactly the orientation the facelet order expects, so no picture
 * needs rotating.
 */

export interface ScanStep {
  face: Face;
  /** Short name of the step. */
  title: string;
  /**
   * How to get here from the previous step. `{side}` is filled with "left" or
   * "right": the side of the picture where the camera's right appears.
   */
  howTo: string;
  /** Whole-cube rotation (axis, quarter turns, counter-clockwise from the axis tip) that brings this face to the camera from the front pose. */
  pose: { axis: 'x' | 'y'; quarters: number };
}

export const SCAN_STEPS: readonly ScanStep[] = [
  {
    face: 2,
    title: 'Front',
    howTo: 'Hold any face toward the camera, inside the square. Keep the same face on top for the next three faces.',
    pose: { axis: 'y', quarters: 0 },
  },
  {
    face: 1,
    title: 'Right',
    howTo:
      'Turn the whole cube a quarter turn so the face on the {side} of the picture comes round to the front. Keep the top on top.',
    pose: { axis: 'y', quarters: -1 },
  },
  {
    face: 5,
    title: 'Back',
    howTo: 'Turn it the same way again: the face on the {side} comes round to the front.',
    pose: { axis: 'y', quarters: -2 },
  },
  {
    face: 4,
    title: 'Left',
    howTo: 'And once more, the same way.',
    pose: { axis: 'y', quarters: -3 },
  },
  {
    face: 0,
    title: 'Top',
    howTo:
      'Turn it once more so the first face is back in front, then tip the top toward the camera (the first face goes underneath).',
    pose: { axis: 'x', quarters: 1 },
  },
  {
    face: 3,
    title: 'Bottom',
    howTo: 'Tip it right over, a half turn, so the bottom faces the camera (the first face is now on top).',
    pose: { axis: 'x', quarters: -1 },
  },
];

export const scanInstruction = (step: ScanStep, mirrored: boolean): string =>
  step.howTo.replaceAll('{side}', mirrored ? 'left' : 'right');
