/**
 * Colour conversions for reading sticker colours.
 *
 * Camera pixels arrive as 8-bit sRGB. Comparisons are made in CIELAB (D65),
 * where equal distances look roughly equally different to people, and where
 * lightness (L*) is separate from colour (a*, b*). That separation matters:
 * lighting mostly changes how bright a sticker looks, so the reader weighs
 * lightness less than hue when it tells colours apart.
 */

export type RGB = readonly [number, number, number];
export type Lab = readonly [number, number, number];

/** sRGB 0–255 to linear light 0–1. */
export function srgbToLinear(v: number): number {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
}

/** Linear light 0–1 to sRGB 0–255 (clamped). */
export function linearToSrgb(v: number): number {
  const c = Math.min(1, Math.max(0, v));
  const s = c <= 0.0031308 ? 12.92 * c : 1.055 * c ** (1 / 2.4) - 0.055;
  return s * 255;
}

const D65 = [0.95047, 1, 1.08883] as const;
const f = (t: number): number => (t > 216 / 24389 ? Math.cbrt(t) : (t * 24389) / 27 / 116 + 16 / 116);

/** Linear RGB (0–1) to CIELAB. */
export function linearRgbToLab(r: number, g: number, b: number): Lab {
  const x = (0.4124564 * r + 0.3575761 * g + 0.1804375 * b) / D65[0];
  const y = (0.2126729 * r + 0.7151522 * g + 0.072175 * b) / D65[1];
  const z = (0.0193339 * r + 0.119192 * g + 0.9503041 * b) / D65[2];
  const fx = f(x);
  const fy = f(y);
  const fz = f(z);
  return [116 * fy - 16, 500 * (fx - fy), 200 * (fy - fz)];
}

export const rgbToLab = (c: RGB): Lab => linearRgbToLab(srgbToLinear(c[0]), srgbToLinear(c[1]), srgbToLinear(c[2]));

/** Hue angle in degrees (0–360) and chroma of a Lab colour. */
export const hueOf = (lab: Lab): number => ((Math.atan2(lab[2], lab[1]) * 180) / Math.PI + 360) % 360;
export const chromaOf = (lab: Lab): number => Math.hypot(lab[1], lab[2]);

export const toHex = (c: RGB): string =>
  '#' +
  c
    .map((v) =>
      Math.round(Math.min(255, Math.max(0, v)))
        .toString(16)
        .padStart(2, '0'),
    )
    .join('');
