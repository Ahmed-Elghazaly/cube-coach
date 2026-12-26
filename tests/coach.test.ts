import { describe, expect, it } from 'vitest';
import { arrowOnFace, describeOnFace, faceAxes } from '../src/cube/arrows';
import { CubieCube, randomCubie } from '../src/cube/cubie';
import { F, solvedFacelets, type Face } from '../src/cube/facelets';
import { NORMALS, faceOfNormal, geometricMovePermutation, rotateQuarter, type Vec3 } from '../src/cube/geometry';
import { ALL_MOVES, applyMovesToFacelets, parseMoves } from '../src/cube/moves';
import { SCAN_STEPS, scanInstruction } from '../src/cube/scanPlan';
import { Coach, describeSlip } from '../src/app/coach';
import { solve } from '../src/solver/search';
import { rng } from './helpers';

describe('scan plan', () => {
  it('visits every face once', () => {
    expect(SCAN_STEPS.map((s) => s.face).sort()).toEqual([0, 1, 2, 3, 4, 5]);
  });

  it('brings each face to the camera the way up its sticker order expects', () => {
    for (const s of SCAN_STEPS) {
      const axis: Vec3 = s.pose.axis === 'x' ? [1, 0, 0] : [0, 1, 0];
      const turn = (v: Vec3): Vec3 => rotateQuarter(v, axis, s.pose.quarters).map((x) => x + 0) as unknown as Vec3;
      // The face points at the camera (+z)…
      expect(turn(NORMALS[s.face]!), s.title).toEqual([0, 0, 1]);
      // …and its picture's right and down are the camera picture's right (+x) and down (-y).
      const { right, down } = faceAxes(s.face);
      expect(turn(right), s.title).toEqual([1, 0, 0]);
      expect(turn(down), s.title).toEqual([0, -1, 0]);
    }
  });

  it('always asks for a face that is not already toward the camera', () => {
    for (let i = 1; i < SCAN_STEPS.length; i++) {
      const a = SCAN_STEPS[i - 1]!;
      const b = SCAN_STEPS[i]!;
      const where = rotateQuarter(NORMALS[b.face]!, a.pose.axis === 'x' ? [1, 0, 0] : [0, 1, 0], a.pose.quarters);
      expect(faceOfNormal(where), b.title).not.toBe(F);
    }
    expect(scanInstruction(SCAN_STEPS[1]!, true)).toContain('left');
    expect(scanInstruction(SCAN_STEPS[1]!, false)).toContain('right');
  });
});

describe('move arrows', () => {
  it('point along the stickers each move carries, onto the right neighbour face', () => {
    for (const m of ALL_MOVES) {
      if (m.quarters === 2) continue;
      const perm = geometricMovePermutation(m.face, m.quarters);
      for (let f = 0 as Face; f < 6; f = (f + 1) as Face) {
        const a = arrowOnFace(m, f);
        if (f === m.face || f === (m.face + 3) % 6) {
          expect(a.kind).toBe('arc');
          continue;
        }
        if (a.kind !== 'strip') throw new Error('expected a strip');
        const { right, down } = faceAxes(f);
        const dx = a.to[0] - a.from[0];
        const dy = a.to[1] - a.from[1];
        const dir: Vec3 = [0, 1, 2].map((k) =>
          Math.sign(Math.round(dx * right[k]! + dy * down[k]!)),
        ) as unknown as Vec3;
        const target = faceOfNormal(dir);
        // Middle sticker of the strip.
        const mid = { x: Math.floor((a.from[0] + a.to[0]) / 2), y: Math.floor((a.from[1] + a.to[1]) / 2) };
        const index = f * 9 + mid.y * 3 + mid.x;
        expect(Math.floor(perm[index]! / 9), `${m.face}/${m.quarters} on ${f}`).toBe(target);
      }
    }
  });

  it('draw circles that turn the face the right way', () => {
    for (const f of [0, 1, 2, 3, 4, 5] as Face[]) {
      const cw = geometricMovePermutation(f, 1);
      expect(cw[f * 9 + 0]).toBe(f * 9 + 2); // top-left sticker goes to top-right: clockwise
      expect(arrowOnFace({ face: f, quarters: 1 }, f)).toEqual({
        kind: 'arc',
        clockwise: true,
        half: false,
        hidden: false,
      });
      expect(arrowOnFace({ face: f, quarters: 3 }, f)).toMatchObject({ clockwise: false });
    }
    // The back face, seen from the front, turns the other way.
    expect(arrowOnFace({ face: 5, quarters: 1 }, F)).toEqual({
      kind: 'arc',
      clockwise: false,
      half: false,
      hidden: true,
    });
  });

  it('describe moves in words that match the picture, mirrored or not', () => {
    const [R, U, Fm, B, L2] = parseMoves('R U F B L2');
    expect(describeOnFace(R!, F, false)).toBe('Turn the right column up');
    expect(describeOnFace(R!, F, true)).toBe('Turn the left column up');
    expect(describeOnFace(U!, F, false)).toBe('Turn the top row to the left');
    expect(describeOnFace(U!, F, true)).toBe('Turn the top row to the right');
    expect(describeOnFace(Fm!, F, false)).toBe('Turn the front face clockwise');
    expect(describeOnFace(Fm!, F, true)).toBe('Turn the face toward the camera anticlockwise, as it looks on screen');
    expect(describeOnFace(B!, F, true)).toBe('Turn the face toward you clockwise');
    expect(describeOnFace(B!, F, false)).toBe('Turn the back face anticlockwise, as seen from the front');
    expect(describeOnFace(L2!, F, false)).toBe('Turn the left column down twice (a half turn)');
  });
});

describe('coach', () => {
  const front = (s: readonly Face[]): Face[] => s.slice(18, 27);
  const seen = (c: Coach, reading: Face[] | null, times = 4): ReturnType<Coach['observe']> => {
    let ev = c.observe(reading);
    for (let i = 1; i < times; i++) ev = c.observe(reading);
    return ev;
  };

  it('follows a whole solution from camera readings of the front face', () => {
    const rand = rng(8);
    const start = randomCubie(rand);
    const moves = solve(start, { timeoutMs: Infinity, nodeLimit: 5e6, targetLength: 22 }).moves;
    const c = new Coach(start.toFacelets(), moves);
    expect(c.states[moves.length]).toEqual(solvedFacelets());
    let state = start.toFacelets();
    for (const m of moves) {
      expect(seen(c, front(state)).kind).toBe('ready'); // held right, nothing done yet
      state = applyMovesToFacelets(state, [m]);
      if (c.nextIsVisible) {
        const ev = seen(c, front(state));
        expect(['advanced', 'finished']).toContain(ev.kind);
      } else c.goTo(c.current + 1); // the person presses Done
    }
    expect(c.done).toBe(true);
    expect(c.observe(front(state)).kind).toBe('finished');
  });

  it('needs a few identical readings before it believes one', () => {
    const start = applyMovesToFacelets(solvedFacelets(), parseMoves("F2 R U' L D2"));
    const moves = parseMoves("U R U' R'");
    const c = new Coach(start, moves);
    expect(c.nextIsVisible).toBe(true);
    const after = applyMovesToFacelets(start, [moves[0]!]);
    expect(c.observe(front(after)).kind).toBe('waiting');
    expect(c.observe(null).kind).toBe('waiting');
    expect(seen(c, front(after), 3).kind).toBe('waiting'); // the unreadable frame broke the run
    expect(c.observe(front(after)).kind).toBe('advanced');
  });

  it('spots a slip and says how to undo it', () => {
    const start = new CubieCube(); // any state works; use a scrambled one
    const s = applyMovesToFacelets(start.toFacelets(), parseMoves("F2 R U' L D2"));
    const c = new Coach(s, parseMoves('R'));
    const wrong = applyMovesToFacelets(s, parseMoves("R'"));
    const ev = seen(c, front(wrong));
    expect(ev).toMatchObject({ kind: 'slip', did: { face: 1, quarters: 3 }, undo: { face: 1, quarters: 1 } });
    if (ev.kind === 'slip')
      expect(describeSlip(ev.did, ev.undo)).toBe("That looks like R'. Turn R to undo it, then try again.");
  });

  it("doesn't call the halfway point of a half turn a slip", () => {
    const s = applyMovesToFacelets(solvedFacelets(), parseMoves("F2 R U' L D2"));
    const c = new Coach(s, parseMoves('U2'));
    expect(seen(c, front(applyMovesToFacelets(s, parseMoves('U')))).kind).toBe('waiting');
    expect(seen(c, front(applyMovesToFacelets(s, parseMoves('U2')))).kind).toBe('finished');
  });

  it('asks for the right face toward the camera, and knows moves it cannot see', () => {
    const s = applyMovesToFacelets(solvedFacelets(), parseMoves("F2 R U' L D2"));
    const c = new Coach(s, parseMoves('B'));
    expect(c.nextIsVisible).toBe(false);
    const sideways = s.slice(9, 18); // the right face held to the camera
    expect(seen(c, sideways).kind).toBe('wrong-face');
    c.goTo(99);
    expect(c.current).toBe(1);
    expect(c.nextMove).toBeNull();
  });
});

describe('reading the front while coaching', () => {
  // Distances that make every sticker look alike except for a faint hint, like overexposed white and yellow.
  const faint = (truth: readonly Face[], noise: () => number): number[][] =>
    truth.map((t) => [0, 1, 2, 3, 4, 5].map((k) => (k === t ? 0.1 : 0.18) + noise() * 0.03));

  it('picks the possible face that fits best, even when stickers look alike', () => {
    const rand = rng(31);
    const s = applyMovesToFacelets(solvedFacelets(), parseMoves("F2 R U' L D2 B R2"));
    const c = new Coach(s, parseMoves('U R'));
    const now = s.slice(18, 27);
    expect(c.readFront(faint(now, rand))).toEqual(now);
    const after = applyMovesToFacelets(s, parseMoves('U')).slice(18, 27);
    expect(c.readFront(faint(after, rand))).toEqual(after);
  });

  it('refuses a picture that fits nothing, or fits two faces equally', () => {
    const s = applyMovesToFacelets(solvedFacelets(), parseMoves("F2 R U' L D2"));
    const c = new Coach(s, parseMoves('U'));
    expect(c.readFront(Array.from({ length: 9 }, () => [1, 1, 1, 1, 1, 1]))).toBeNull();
    expect(c.readFront(null)).toBeNull();
  });

  it('reports the wrong face toward the camera', () => {
    const s = applyMovesToFacelets(solvedFacelets(), parseMoves("F2 R U' L D2"));
    const c = new Coach(s, parseMoves('U'));
    const right = s.slice(9, 18);
    const dist = right.map((t) => [0, 1, 2, 3, 4, 5].map((k) => (k === t ? 0.05 : 1)));
    expect(c.readFront(dist)![4]).toBe(1);
  });
});
