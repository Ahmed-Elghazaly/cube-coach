import type { Face } from '../cube/facelets';
import { srgbToLinear, type RGB } from './colour';
import type { CellSample } from './sample';

/**
 * Live camera helpers: deciding when a face is held still enough to capture,
 * and reading a face against colours already learned (while coaching).
 */

const EPS = 0.01;
export const logRgb = (c: RGB): [number, number, number] => [
  Math.log(srgbToLinear(c[0]) + EPS),
  Math.log(srgbToLinear(c[1]) + EPS),
  Math.log(srgbToLinear(c[2]) + EPS),
];

/** Largest per-channel log difference: 0.1 is about a 10% change in light. */
export const logDistance = (a: RGB, b: RGB): number => {
  const x = logRgb(a);
  const y = logRgb(b);
  return Math.max(Math.abs(x[0] - y[0]), Math.abs(x[1] - y[1]), Math.abs(x[2] - y[2]));
};

export interface SteadyOptions {
  /** How long the face must stay still, ms (default 700). */
  holdMs?: number;
  /** Largest allowed change of any sticker over that time, in log units (default 0.12). */
  maxChange?: number;
  /** Largest allowed within-sticker spread, sRGB units (default 16). */
  maxSpread?: number;
}

/**
 * Watches successive readings of the guide square and reports when the same
 * nine colours have been seen, sharply, for long enough. The captured colour
 * of each sticker is the median over the steady period, which also averages
 * away camera noise.
 */
export class SteadyDetector {
  private frames: { t: number; cells: CellSample[] }[] = [];
  private readonly holdMs: number;
  private readonly maxChange: number;
  private readonly maxSpread: number;

  constructor(options: SteadyOptions = {}) {
    this.holdMs = options.holdMs ?? 700;
    this.maxChange = options.maxChange ?? 0.12;
    this.maxSpread = options.maxSpread ?? 16;
  }

  reset(): void {
    this.frames = [];
  }

  /** Readings in the current steady run. */
  get frameCount(): number {
    return this.frames.length;
  }

  /** Add a reading; returns 0–1 progress toward a steady capture. */
  push(t: number, cells: CellSample[]): number {
    const sharp = cells.every((c) => c.spread <= this.maxSpread);
    const last = this.frames[this.frames.length - 1];
    const moved = last ? cells.some((c, i) => logDistance(c.rgb, last.cells[i]!.rgb) > this.maxChange) : false;
    const start = this.frames[0];
    const drifted = start
      ? cells.some((c, i) => logDistance(c.rgb, start.cells[i]!.rgb) > this.maxChange * 1.5)
      : false;
    if (!sharp || moved || drifted) this.frames = [];
    if (sharp) this.frames.push({ t, cells });
    if (this.frames.length < 2) return 0;
    return Math.min(1, (t - this.frames[0]!.t) / this.holdMs);
  }

  /** The averaged face, once `push` has returned 1. */
  capture(): CellSample[] {
    const med = (xs: number[]): number => {
      const s = xs.slice().sort((a, b) => a - b);
      return s[s.length >> 1]!;
    };
    return Array.from({ length: 9 }, (_, i) => ({
      rgb: [0, 1, 2].map((ch) => med(this.frames.map((f) => f.cells[i]!.rgb[ch]!))) as unknown as RGB,
      spread: med(this.frames.map((f) => f.cells[i]!.spread)),
    }));
  }
}

/**
 * How far each of the nine stickers is from each learned colour (9 × 6, log
 * units), after calibrating this frame's light on the centre, whose colour
 * is known. Null if the face isn't a clean read (blur, a hand in the way).
 */
export function colourDistances(
  cells: readonly CellSample[],
  palette: readonly RGB[],
  centre: Face,
  maxSpread = 20,
): number[][] | null {
  if (cells.some((c) => c.spread > maxSpread)) return null;
  const logs = palette.map(logRgb);
  const c = logRgb(cells[4]!.rgb);
  const ref = logs[centre]!;
  const gain = [c[0] - ref[0], c[1] - ref[1], c[2] - ref[2]].map((g) => Math.max(-0.7, Math.min(0.7, g)));
  return cells.map((cell) => {
    const v = logRgb(cell.rgb).map((x, ch) => x - gain[ch]!);
    return logs.map((p) => Math.hypot(v[0]! - p[0], v[1]! - p[1], v[2]! - p[2]));
  });
}
