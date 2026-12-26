import { F, type Face, type Facelets } from '../cube/facelets';
import { ALL_MOVES, applyMoveToFacelets, formatMove, invertMove, type Move } from '../cube/moves';

/**
 * Following the solution on a real cube, watched through the camera.
 *
 * The coach knows the whole cube at every step, so it knows what the front
 * face should look like after the next move. Each camera reading of the
 * front is compared with:
 * - the front now (held the right way, nothing done yet: "ready"),
 * - the front after the expected move (done: move on),
 * - the front after each of the other 17 moves (a slip: say which, and how to undo it).
 *
 * A reading has to repeat for a few frames before it counts, so the blur of
 * a layer mid-turn never triggers anything. Some moves don't change the
 * front at all (turns of the back face, or a turn that happens to bring the
 * same colours round); for those the person taps Done.
 */

export type CoachEvent =
  | { kind: 'waiting' }
  | { kind: 'ready' }
  | { kind: 'advanced'; index: number }
  | { kind: 'slip'; did: Move; undo: Move }
  | { kind: 'wrong-face' }
  | { kind: 'finished' };

const front = (s: Facelets): Face[] => s.slice(18, 27);
const same = (a: readonly Face[], b: readonly Face[]): boolean => a.every((x, i) => x === b[i]);

export class Coach {
  /** states[i] is the cube before move i; states[moves.length] is solved. */
  readonly states: Face[][];
  private index = 0;
  private streak: { key: string; count: number } = { key: '', count: 0 };

  constructor(
    start: Facelets,
    readonly moves: readonly Move[],
    /** How many identical readings in a row count as seen (default 4). */
    private readonly confirmFrames = 4,
  ) {
    this.states = [start.slice()];
    for (const m of moves) this.states.push(applyMoveToFacelets(this.states[this.states.length - 1]!, m));
  }

  get current(): number {
    return this.index;
  }

  get done(): boolean {
    return this.index >= this.moves.length;
  }

  get nextMove(): Move | null {
    return this.moves[this.index] ?? null;
  }

  /** True if the camera can see the next move happen (it changes the front face). */
  get nextIsVisible(): boolean {
    if (this.done) return false;
    return !same(front(this.states[this.index]!), front(this.states[this.index + 1]!));
  }

  /** Step forward or back by hand (Done / Back buttons, or the virtual cube). */
  goTo(index: number): void {
    this.index = Math.max(0, Math.min(this.moves.length, index));
    this.streak = { key: '', count: 0 };
  }

  /**
   * Turn colour distances (from `colourDistances`) into a reading, by asking
   * which face that could really be there fits best: the front now, or after
   * any one move. Matching whole faces is far more reliable than naming each
   * sticker on its own, because colours that look alike (overexposed white
   * and yellow, say) are settled by the stickers around them. Returns null if
   * nothing fits well, or two different faces fit about equally.
   */
  readFront(dist: readonly (readonly number[])[] | null, maxMean = 0.45, minMargin = 0.06): Face[] | null {
    if (!dist) return null;
    // Wrong face toward the camera: its centre is clearly another colour.
    const centre = dist[4]!;
    const nearest = centre.indexOf(Math.min(...centre));
    if (nearest !== F && centre[F]! - centre[nearest]! > minMargin) {
      return dist.map((d) => d.indexOf(Math.min(...d)) as Face);
    }
    const now = this.states[this.index] ?? this.states[this.states.length - 1]!;
    const options = new Map<string, Face[]>();
    options.set(front(now).join(''), front(now));
    for (const m of ALL_MOVES) {
      const f = front(applyMoveToFacelets(now, m));
      options.set(f.join(''), f);
    }
    const scored = [...options.values()]
      .map((f) => ({ f, cost: f.reduce<number>((a, colour, i) => a + dist[i]![colour]!, 0) }))
      .sort((a, b) => a.cost - b.cost);
    const best = scored[0]!;
    const second = scored[1];
    if (best.cost / 9 > maxMean) return null;
    if (second && second.cost - best.cost < minMargin) return null;
    return best.f;
  }

  /** Feed one reading of the front face (or null when it couldn't be read). */
  observe(reading: readonly Face[] | null): CoachEvent {
    if (this.done) return { kind: 'finished' };
    if (!reading) {
      this.streak = { key: '', count: 0 };
      return { kind: 'waiting' };
    }
    const key = reading.join('');
    this.streak = key === this.streak.key ? { key, count: this.streak.count + 1 } : { key, count: 1 };
    if (this.streak.count < this.confirmFrames) return { kind: 'waiting' };

    const now = this.states[this.index]!;
    if (reading[4] !== F) return { kind: 'wrong-face' };
    if (same(reading, front(now))) return { kind: 'ready' };
    const expected = this.states[this.index + 1]!;
    if (same(reading, front(expected))) {
      this.index++;
      this.streak = { key: '', count: 0 };
      return this.index >= this.moves.length ? { kind: 'finished' } : { kind: 'advanced', index: this.index };
    }
    // A half turn passes through a quarter turn on the way: don't call that a slip.
    const m = this.moves[this.index]!;
    if (m.quarters === 2) {
      const halfway = applyMoveToFacelets(now, { face: m.face, quarters: 1 });
      const otherWay = applyMoveToFacelets(now, { face: m.face, quarters: 3 });
      if (same(reading, front(halfway)) || same(reading, front(otherWay))) return { kind: 'waiting' };
    }
    for (const did of ALL_MOVES) {
      if (did.face === m.face && did.quarters === m.quarters) continue;
      if (same(reading, front(applyMoveToFacelets(now, did)))) return { kind: 'slip', did, undo: invertMove(did) };
    }
    return { kind: 'waiting' };
  }
}

export const describeSlip = (did: Move, undo: Move): string =>
  `That looks like ${formatMove(did)}. Turn ${formatMove(undo)} to undo it, then try again.`;
