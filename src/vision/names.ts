import { hungarian } from './assignment';
import { rgbToLab, type RGB } from './colour';

/**
 * Giving the six colour groups names and display colours.
 *
 * The solver doesn't care what the colours are called, only which stickers
 * share one. People do, so each group is matched to one of six usual sticker
 * colours by an optimal one-to-one assignment in CIELAB. A cube with unusual
 * colours (pink instead of orange, say) still works; it just gets the nearest
 * names.
 */

export type ColourName = 'white' | 'yellow' | 'red' | 'orange' | 'green' | 'blue';

export const COLOUR_NAMES: readonly ColourName[] = ['white', 'yellow', 'red', 'orange', 'green', 'blue'];

/** Reference colours for matching (typical sticker colours under daylight). */
const REFERENCE: Record<ColourName, RGB> = {
  white: [235, 238, 240],
  yellow: [245, 215, 40],
  red: [190, 25, 35],
  orange: [250, 110, 30],
  green: [20, 165, 80],
  blue: [20, 80, 190],
};

/** Display colours used on screen (this app's own palette). */
export const DISPLAY: Record<ColourName, string> = {
  white: '#f4f6f8',
  yellow: '#ffd23a',
  red: '#e0313c',
  orange: '#ff8a1f',
  green: '#1fbf6b',
  blue: '#2f6fe0',
};

/** The usual scheme for a virtual cube: white top, green front. */
export const STANDARD_SCHEME: readonly ColourName[] = ['white', 'red', 'green', 'yellow', 'orange', 'blue'];

/**
 * Name each face's colour group from its measured average colour, by plain
 * CIELAB distance with a one-to-one matching. Lightness counts fully: when a
 * camera overexposes, orange can look pinker than red, and its lightness is
 * what still tells them apart. The matching also settles overexposed yellow
 * (nearly white), since only one group can be "white".
 */
export function nameColours(groups: readonly RGB[]): ColourName[] {
  const n = 6;
  const cost = new Float64Array(n * n);
  for (let i = 0; i < n; i++) {
    const a = rgbToLab(groups[i]!);
    for (let j = 0; j < n; j++) {
      const b = rgbToLab(REFERENCE[COLOUR_NAMES[j]!]);
      cost[i * n + j] = (a[0] - b[0]) ** 2 + (a[1] - b[1]) ** 2 + (a[2] - b[2]) ** 2;
    }
  }
  const a = hungarian(cost, n)!;
  return a.cols.map((j) => COLOUR_NAMES[j]!);
}
