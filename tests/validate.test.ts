import { describe, expect, it } from 'vitest';
import { describeProblem, moveInWords, summarise } from '../src/app/describe';
import { DEFAULT_SETTINGS, loadSettings, parseSettings, saveSettings } from '../src/app/settings';
import { randomCubie } from '../src/cube/cubie';
import { solvedFacelets, type Face } from '../src/cube/facelets';
import { applyMovesToFacelets, parseMoves } from '../src/cube/moves';
import { findCorner, findEdge, pieceFault, validateFacelets } from '../src/cube/validate';
import { STANDARD_SCHEME, nameColours } from '../src/vision/names';
import { rng } from './helpers';

const names = [...STANDARD_SCHEME];
const scrambled = (): Face[] => applyMovesToFacelets(solvedFacelets(), parseMoves("R U2 F' L D B2 R'"));

describe('validating a cube', () => {
  it('accepts every reachable cube', () => {
    const rand = rng(1);
    for (let i = 0; i < 100; i++) expect(validateFacelets(randomCubie(rand).toFacelets())).toEqual([]);
  });

  it('counts colours first', () => {
    const f = scrambled();
    f[0] = 2; // one more green, one fewer of whatever was there
    const p = validateFacelets(f);
    expect(p.map((x) => x.kind)).toEqual(['count', 'count']);
    expect(p.find((x) => x.faces[0] === 2)!.count).toBe(10);
    expect(
      describeProblem(
        p.find((x) => x.faces[0] === 2)!,
        names,
      ),
    ).toBe('There are 10 green stickers; a cube has exactly 9 of each colour.');
  });

  it('names impossible pieces and why', () => {
    const f = solvedFacelets();
    // Swap two stickers between pieces so counts stay right: a U sticker and a D sticker.
    [f[8], f[29]] = [f[29]!, f[8]!];
    const p = validateFacelets(f);
    expect(p.map((x) => x.kind)).toEqual(['impossible-corner', 'impossible-corner']);
    expect(p[0]!.stickers).toEqual([8, 9, 20]);
    expect(describeProblem(p[0]!, names)).toMatch(/mirror-image/);
    expect(describeProblem({ kind: 'impossible-edge', stickers: [], faces: [0, 3] }, names)).toMatch(/opposite sides/);
    expect(pieceFault([0, 0, 1])).toBe('repeated');
    expect(pieceFault([0, 2, 1])).toBe('mirror');
    expect(describeProblem({ kind: 'impossible-corner', stickers: [], faces: [0, 2, 1] }, names)).toMatch(
      /mirror-image/,
    );
    expect(findCorner([0, 1, 2])).toBe(0);
    expect(findCorner([1, 2, 0])).toBe(0);
    expect(findCorner([0, 2, 1])).toBe(-1);
    expect(findEdge([1, 0])).toBe(0);
  });

  it('finds duplicate pieces', () => {
    const f = solvedFacelets();
    // The UFL corner made to read U-R-F (a second URF corner), and the UR edge
    // made to read U-L (a second UL edge): every colour still appears 9 times.
    f[18] = 1;
    f[38] = 2;
    f[10] = 4;
    const p = validateFacelets(f);
    expect(p.map((x) => x.kind)).toEqual(['duplicate-corner', 'duplicate-edge']);
    expect(p[0]!.stickers).toEqual([8, 9, 20, 6, 18, 38]);
    expect(describeProblem(p[0]!, names)).toBe('The white, red and green corner appears twice.');
    expect(describeProblem(p[1]!, names)).toBe('The white and orange edge appears twice.');
    // Two edges swapped with their colours intact: that's a parity problem, not a duplicate.
    const swap = solvedFacelets();
    [swap[5], swap[7]] = [swap[7]!, swap[5]!];
    [swap[10], swap[19]] = [swap[19]!, swap[10]!];
    expect(validateFacelets(swap).map((x) => x.kind)).toEqual(['parity']);
  });

  it('explains twists, flips and swaps', () => {
    const tw = solvedFacelets();
    [tw[8], tw[9], tw[20]] = [tw[20]!, tw[8]!, tw[9]!];
    expect(validateFacelets(tw)[0]!.kind).toBe('twisted-corner');
    const fl = solvedFacelets();
    [fl[5], fl[10]] = [fl[10]!, fl[5]!];
    expect(validateFacelets(fl)[0]!.kind).toBe('flipped-edge');
    for (const k of ['twisted-corner', 'flipped-edge', 'parity', 'duplicate-corner', 'duplicate-edge'] as const)
      expect(describeProblem({ kind: k, stickers: [], faces: [0, 1, 2] }, names).length).toBeGreaterThan(10);
  });
});

describe('words', () => {
  it('describes moves and solutions', () => {
    const [R, U2, Fp] = parseMoves("R U2 F'");
    expect(moveInWords(R!, names)).toBe(
      'Turn the right face (red centre) a quarter turn clockwise, as you look straight at it.',
    );
    expect(moveInWords(U2!, names)).toBe('Turn the top face (white centre) a half turn.');
    expect(moveInWords(Fp!, names)).toMatch(/anticlockwise/);
    expect(summarise([], 0)).toMatch(/already solved/);
    expect(summarise(parseMoves('R U'), 1)).toMatch(/^Solution: 2 moves\. The first 1/);
    expect(summarise(parseMoves('R'), 0)).toBe('Solution: 1 move. Follow the arrow on the cube for each one.');
  });

  it('names colour groups one to one, even pale yellow', () => {
    expect(
      nameColours([
        [247, 252, 252],
        [212, 13, 39],
        [44, 254, 228],
        [247, 253, 228],
        [253, 186, 186],
        [18, 148, 254],
      ]),
    ).toEqual(['white', 'red', 'green', 'yellow', 'orange', 'blue']);
  });
});

describe('settings', () => {
  it('save and load through local storage, surviving broken storage', () => {
    const store = new Map<string, string>();
    const fake = {
      getItem: (k: string) => store.get(k) ?? null,
      setItem: (k: string, v: string) => store.set(k, v),
    };
    Object.defineProperty(globalThis, 'localStorage', { value: fake, configurable: true });
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    saveSettings({ facing: 'environment', mirror: false });
    expect(loadSettings()).toEqual({ facing: 'environment', mirror: false });
    store.set('facelet.settings.v1', '{not json');
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    Object.defineProperty(globalThis, 'localStorage', {
      value: {
        getItem: () => {
          throw new Error('blocked');
        },
        setItem: () => {
          throw new Error('blocked');
        },
      },
      configurable: true,
    });
    expect(loadSettings()).toEqual(DEFAULT_SETTINGS);
    expect(() => {
      saveSettings(DEFAULT_SETTINGS);
    }).not.toThrow();
  });

  it('keeps only valid fields', () => {
    expect(parseSettings(null)).toEqual(DEFAULT_SETTINGS);
    expect(parseSettings({ facing: 'environment', mirror: true })).toEqual({ facing: 'environment', mirror: true });
    expect(parseSettings({ facing: 'sideways', mirror: 'yes' })).toEqual(DEFAULT_SETTINGS);
  });
});
