import { CubieCube } from '../cube/cubie';
import { CENTRES, CORNER_COLOURS, CORNER_FACELETS, EDGE_COLOURS, EDGE_FACELETS, type Face } from '../cube/facelets';
import { hungarian, kBestAssignments } from './assignment';
import { srgbToLinear, type RGB } from './colour';

/**
 * Turning 54 measured sticker colours into a cube.
 *
 * Reading each sticker on its own fails under real lighting: orange in shadow
 * looks like red, yellow under a bright lamp looks like white. So the reader
 * decides all 54 stickers together, using what is known about every cube:
 *
 * 1. **Anchors.** The six centres are six different colours, and they never
 *    move. Each centre starts its colour's cluster.
 * 2. **Each face's own light.** Faces are scanned one at a time, often under
 *    different light. A per-face colour correction (a von Kries gain on each
 *    linear RGB channel) is estimated together with the clusters, so a face
 *    lit by a warm lamp is compared fairly with one lit by a window.
 * 3. **Exactly nine of each.** Stickers are assigned to colours with every
 *    colour taking exactly nine stickers (an optimal assignment, not a greedy
 *    nearest-colour choice), and the clusters are re-estimated until stable.
 * 4. **Only real pieces.** Finally the reader picks the most likely cube that
 *    could actually exist: every corner and edge is a real piece, used once,
 *    with corner twists, edge flips and permutation parity all consistent.
 *    It finds this exactly, with optimal assignments over the 8 corners and
 *    12 edges, Murty's k-best enumeration, and a small dynamic programme for
 *    the twist and flip sums. A sticker whose colour this step changes is
 *    reported as "corrected", so the person can check it.
 * 5. **A rotated face.** If the result still needed many corrections, each
 *    face is tried rotated by a quarter or half turn, in case it was held the
 *    wrong way up while scanning.
 */

export interface StickerSample {
  /** Robust average colour of the sticker, sRGB 0–255. */
  rgb: RGB;
}

export interface ResolveOptions {
  /** Estimate a colour correction per face (default true). */
  perFaceLighting?: boolean;
  /** Search for faces scanned rotated when many stickers had to be corrected (default true). */
  tryRotations?: boolean;
  /** Rounds of re-estimating lighting from the real-pieces answer (default 3). */
  refineRounds?: number;
  /** Use the real-pieces step (default true). Off, each sticker just takes its nearest colour. */
  realPieces?: boolean;
  /** Weight of overall brightness relative to colour in distances (default 0.6). */
  lightnessWeight?: number;
}

export interface Resolution {
  /** The cube, as face labels per sticker (the label of the matching centre). */
  facelets: Face[];
  /** True if `facelets` is a cube that can be solved by turning. */
  valid: boolean;
  /** 0–1 per sticker: how clearly its colour stood out from the next-best colour. */
  confidence: number[];
  /** Stickers whose colour the real-pieces step changed from their nearest colour. */
  corrected: number[];
  /** A face found to have been scanned rotated, and the clockwise quarter turns applied to its picture. */
  rotatedFaces: { face: Face; quarters: number }[];
  /** The average measured colour of each colour group, in face order, for display. */
  clusterColours: RGB[];
  /** Total cost of the chosen cube (lower is better); for diagnostics. */
  cost: number;
  /** Pairs of faces whose centres look alike (probably the same face scanned twice). */
  similarCentres: [Face, Face][];
}

const N = 54;
const isCentre = (i: number): boolean => i % 9 === 4;
const EPS = 0.01;
/** sRGB values at or above this are treated as clipped by the camera. */
const CLIP = 250;
/** Largest per-face correction, as a factor: e^0.4 ≈ 1.5. */
const GAIN_LIMIT = 0.4;

/** Rotate a face's nine samples clockwise by `quarters`. */
export function rotateFaceSamples<T>(samples: readonly T[], face: number, quarters: number): T[] {
  const out = samples.slice();
  for (let r = 0; r < 3; r++)
    for (let c = 0; c < 3; c++) {
      let rr = r;
      let cc = c;
      for (let q = 0; q < quarters; q++) [rr, cc] = [cc, 2 - rr];
      out[face * 9 + rr * 3 + cc] = samples[face * 9 + r * 3 + c]!;
    }
  return out;
}

type Lin = [number, number, number];

/** Assign the 48 non-centre stickers to colours, exactly 8 more of each, minimising total cost. */
function capacitatedAssign(cost: (s: number, k: number) => number): Face[] {
  const rows: number[] = [];
  for (let s = 0; s < N; s++) if (!isCentre(s)) rows.push(s);
  const n = rows.length; // 48 = 6 colours × 8 slots
  const m = new Float64Array(n * n);
  for (let i = 0; i < n; i++) for (let j = 0; j < n; j++) m[i * n + j] = cost(rows[i]!, Math.floor(j / 8));
  const a = hungarian(m, n)!;
  const labels = new Array<Face>(N);
  for (let f = 0; f < 6; f++) labels[CENTRES[f]!] = f as Face;
  rows.forEach((s, i) => (labels[s] = Math.floor(a.cols[i]! / 8) as Face));
  return labels;
}

interface PieceResult {
  labels: Face[];
  cost: number;
}

/**
 * The cheapest set of real, solvable pieces, given each sticker's cost for
 * each colour. Exact: corners and edges are enumerated in cost order until no
 * cheaper consistent combination can exist.
 */
export function bestValidCube(cost: (s: number, k: Face) => number, maxCandidates = 400): PieceResult | null {
  // Corners: cost of piece j in position i with twist o.
  const cornerCost = (i: number, j: number, o: number): number => {
    let c = 0;
    for (let k = 0; k < 3; k++) c += cost(CORNER_FACELETS[i]![(k + o) % 3]!, CORNER_COLOURS[j]![k]!);
    return c;
  };
  const edgeCost = (i: number, j: number, o: number): number => {
    let c = 0;
    for (let k = 0; k < 2; k++) c += cost(EDGE_FACELETS[i]![(k + o) % 2]!, EDGE_COLOURS[j]![k]!);
    return c;
  };

  interface Best {
    cost: number;
    perm: number[];
    ori: number[];
  }

  function enumerate(n: number, nOri: number, pc: (i: number, j: number, o: number) => number): (Best | null)[] {
    const matrix = new Float64Array(n * n);
    for (let i = 0; i < n; i++)
      for (let j = 0; j < n; j++) {
        let b = Infinity;
        for (let o = 0; o < nOri; o++) b = Math.min(b, pc(i, j, o));
        matrix[i * n + j] = b;
      }
    const best: (Best | null)[] = [null, null]; // by permutation parity
    kBestAssignments(matrix, n, maxCandidates, (a) => {
      // Exact cost with the orientation sum constraint, by DP over positions.
      let dp = new Float64Array(nOri).fill(Infinity);
      dp[0] = 0;
      const choice: Int8Array[] = [];
      for (let i = 0; i < n; i++) {
        const next = new Float64Array(nOri).fill(Infinity);
        const ch = new Int8Array(nOri);
        for (let s = 0; s < nOri; s++) {
          if (dp[s] === Infinity) continue;
          for (let o = 0; o < nOri; o++) {
            const t = (s + o) % nOri;
            const v = dp[s]! + pc(i, a.cols[i]!, o);
            if (v < next[t]!) {
              next[t] = v;
              ch[t] = o;
            }
          }
        }
        choice.push(ch);
        dp = next;
      }
      const exact = dp[0]!;
      const parity = permParity(a.cols);
      if (!best[parity] || exact < best[parity].cost) {
        const ori = new Array<number>(n);
        let s = 0;
        for (let i = n - 1; i >= 0; i--) {
          const o = choice[i]![s]!;
          ori[i] = o;
          s = (s - o + nOri) % nOri;
        }
        best[parity] = { cost: exact, perm: a.cols.slice(), ori };
      }
      // Later assignments cost at least a.cost; stop once neither parity can improve.
      return !(best[0] && best[1] && a.cost >= Math.max(best[0].cost, best[1].cost));
    });
    return best;
  }

  const corners = enumerate(8, 3, cornerCost);
  const edges = enumerate(12, 2, edgeCost);
  let pick: [Best, Best] | null = null;
  for (const p of [0, 1]) {
    const c = corners[p];
    const e = edges[p];
    if (c && e && (!pick || c.cost + e.cost < pick[0].cost + pick[1].cost)) pick = [c, e];
  }
  if (!pick) return null;
  const cc = new CubieCube(pick[0].perm, pick[0].ori, pick[1].perm, pick[1].ori);
  return { labels: cc.toFacelets(), cost: pick[0].cost + pick[1].cost };
}

function permParity(p: readonly number[]): number {
  let s = 0;
  for (let i = 0; i < p.length; i++) for (let j = i + 1; j < p.length; j++) if (p[i]! > p[j]!) s++;
  return s % 2;
}

/** Resolve 54 samples, in U R F D L B facelet order, into the most likely real cube. */
export function resolveColours(samples: readonly StickerSample[], options: ResolveOptions = {}): Resolution {
  if (samples.length !== N) throw new Error('Need 54 samples');
  const first = resolveOnce(samples, options);
  if (options.tryRotations === false || (first.valid && first.corrected.length < 3)) return first;
  let best = first;
  for (let f = 0; f < 6; f++) {
    for (const q of [1, 2, 3]) {
      const r = resolveOnce(rotateFaceSamples(samples, f, q), options);
      const better = !best.valid || (r.corrected.length + 2 < best.corrected.length && r.cost < best.cost);
      if (r.valid && better) best = { ...r, rotatedFaces: [{ face: f as Face, quarters: q }] };
    }
  }
  return best;
}

/**
 * Sticker colours as natural logs of linear RGB, after removing the face's
 * light. In log space a change of light is a shift, so differences between
 * stickers are differences in what they are, not in how they're lit.
 */
function resolveOnce(samples: readonly StickerSample[], options: ResolveOptions): Resolution {
  const wL = options.lightnessWeight ?? 0.6;
  const perFace = options.perFaceLighting ?? true;
  const faceOf = (s: number): number => Math.floor(s / 9);
  const lin: Lin[] = samples.map((x) => [srgbToLinear(x.rgb[0]), srgbToLinear(x.rgb[1]), srgbToLinear(x.rgb[2])]);
  const clipped = samples.map((x) => [x.rgb[0] >= CLIP, x.rgb[1] >= CLIP, x.rgb[2] >= CLIP]);
  /** Log gain of each face's light, per channel. */
  const gains: Lin[] = Array.from({ length: 6 }, () => [0, 0, 0]);
  let feats: Lin[] = [];
  const refreshFeatures = (): void => {
    feats = lin.map((c, s) => {
      const g = gains[faceOf(s)]!;
      return [0, 1, 2].map((ch) => Math.log(c[ch]! / Math.exp(g[ch]!) + EPS)) as Lin;
    });
  };
  refreshFeatures();

  // Prototypes start at the centres.
  const protos: Lin[] = CENTRES.map((c) => feats[c]!.slice() as Lin);
  /** Squared distance, in units of 10 × log: 1.0 is about a 10% difference. */
  const dist2 = (s: number, k: number): number => {
    const v = feats[s]!;
    const p = protos[k]!;
    const d = [0, 1, 2].map((ch) => {
      const x = v[ch]! - p[ch]!;
      // A clipped channel only tells us the true value is at least this bright.
      return clipped[s]![ch] && x < 0 ? 0 : x;
    });
    const mean = (d[0]! + d[1]! + d[2]!) / 3;
    let sum = 0;
    for (let ch = 0; ch < 3; ch++) sum += (d[ch]! - (1 - wL) * mean) ** 2;
    return 100 * sum;
  };

  let labels: Face[] = [];
  const reestimate = (): void => {
    for (let k = 0; k < 6; k++) {
      const members = labels.flatMap((l, s) => (l === k ? [s] : []));
      protos[k] = [0, 1, 2].map((ch) => median(members.map((s) => feats[s]![ch]!))) as Lin;
    }
    if (perFace) {
      estimateGains(lin, clipped, labels, protos, gains);
      refreshFeatures();
    }
  };

  for (let iter = 0; iter < 12; iter++) {
    const next = capacitatedAssign(dist2);
    const changed = labels.length === 0 || next.some((x, i) => x !== labels[i]);
    labels = next;
    reestimate();
    if (!changed && iter > 1) break;
  }

  let variance: number[] = [];
  const updateVariance = (): void => {
    variance = protos.map((_, k) => {
      const members = labels.flatMap((l, s) => (l === k ? [s] : []));
      const v = members.reduce((a, s) => a + dist2(s, k), 0) / Math.max(1, members.length);
      return Math.max(v, 1); // floor: stickers within ~10% of each other count as identical
    });
  };
  /** Negative log-likelihood of sticker s being colour k, up to a constant. */
  const stickerCost = (s: number, k: Face): number => {
    if (isCentre(s)) return k === faceOf(s) ? 0 : 1e6;
    return dist2(s, k) / (2 * variance[k]!) + 1.5 * Math.log(variance[k]!);
  };
  updateVariance();
  const usePieces = options.realPieces ?? true;
  let valid = usePieces ? bestValidCube(stickerCost) : null;
  // Let the real-pieces answer refine the lighting and the clusters, and repeat.
  for (let round = 0; round < (options.refineRounds ?? 3) && valid; round++) {
    const before = valid.labels;
    labels = valid.labels;
    reestimate();
    updateVariance();
    valid = bestValidCube(stickerCost);
    if (!valid || valid.labels.every((x, i) => x === before[i])) break;
  }

  const nearest = Array.from({ length: N }, (_, s) => {
    let best = 0;
    for (let k = 1; k < 6; k++) if (stickerCost(s, k as Face) < stickerCost(s, best as Face)) best = k;
    return best as Face;
  });
  const finalLabels = valid ? valid.labels : usePieces ? labels : nearest;
  const confidence = finalLabels.map((k, s) => {
    if (isCentre(s)) return 1;
    let other = Infinity;
    for (let j = 0; j < 6; j++) if (j !== k) other = Math.min(other, stickerCost(s, j as Face));
    return Math.max(0, Math.min(1, (other - stickerCost(s, k)) / 6));
  });

  const similarCentres: [Face, Face][] = [];
  for (let a = 0; a < 6; a++)
    for (let b = a + 1; b < 6; b++) {
      const d = [0, 1, 2].map((ch) => Math.log(lin[CENTRES[a]!]![ch]! + EPS) - Math.log(lin[CENTRES[b]!]![ch]! + EPS));
      const mean = (d[0]! + d[1]! + d[2]!) / 3;
      // Same colour up to brightness, within about 15%.
      if (d.every((x) => Math.abs(x - mean) < 0.15)) similarCentres.push([a as Face, b as Face]);
    }

  const clusterColours: RGB[] = Array.from({ length: 6 }, (_, k) => {
    const members = finalLabels.flatMap((l, s) => (l === k ? [samples[s]!.rgb] : []));
    const avg = (ch: number): number => members.reduce((a, m) => a + m[ch]!, 0) / Math.max(1, members.length);
    return [avg(0), avg(1), avg(2)] as const;
  });

  return {
    facelets: finalLabels,
    valid: valid !== null || isSolvable(finalLabels),
    confidence,
    corrected: finalLabels.flatMap((k, s) => (k !== nearest[s] ? [s] : [])),
    rotatedFaces: [],
    clusterColours,
    cost: valid ? valid.cost : Infinity,
    similarCentres,
  };
}

function isSolvable(labels: readonly Face[]): boolean {
  try {
    return CubieCube.fromFacelets(labels).verify() === null;
  } catch {
    return false;
  }
}

function median(vals: number[]): number {
  if (vals.length === 0) return 0;
  const s = vals.slice().sort((a, b) => a - b);
  const m = s.length >> 1;
  return s.length % 2 ? s[m]! : (s[m - 1]! + s[m]!) / 2;
}

/**
 * Per-face light, as a log gain per channel: the median difference between
 * the face's stickers and their colour's prototype, ignoring dark and clipped
 * channels (they say nothing about the light). Gains are normalised so the
 * six faces average to zero, since only differences between faces matter,
 * and limited so a face's light can't explain away a genuinely different colour.
 */
function estimateGains(
  lin: readonly Lin[],
  clipped: readonly boolean[][],
  labels: readonly Face[],
  protos: readonly Lin[],
  gains: Lin[],
): void {
  for (let f = 0; f < 6; f++) {
    const g: Lin = [0, 0, 0];
    for (let ch = 0; ch < 3; ch++) {
      const diffs: number[] = [];
      for (let s = f * 9; s < f * 9 + 9; s++) {
        const p = Math.exp(protos[labels[s]!]![ch]!) - EPS;
        const v = lin[s]![ch]!;
        if (p > 0.02 && v > 0.02 && !clipped[s]![ch]) diffs.push(Math.log(v / p));
      }
      if (diffs.length >= 3) g[ch] = Math.max(-GAIN_LIMIT, Math.min(GAIN_LIMIT, median(diffs)));
    }
    gains[f] = g;
  }
  for (let ch = 0; ch < 3; ch++) {
    const mean = gains.reduce((a, g) => a + g[ch]!, 0) / 6;
    for (const g of gains) g[ch] = g[ch]! - mean;
  }
}
