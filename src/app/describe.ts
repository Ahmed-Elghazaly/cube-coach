import type { Face } from '../cube/facelets';
import type { Move } from '../cube/moves';
import { pieceFault, type Problem } from '../cube/validate';
import type { ColourName } from '../vision/names';

/** Plain-language text for problems, moves and solutions. */

const FACE_WORDS = ['top', 'right', 'front', 'bottom', 'left', 'back'] as const;

const list = (xs: readonly string[]): string =>
  xs.length <= 1 ? (xs[0] ?? '') : `${xs.slice(0, -1).join(', ')} and ${xs[xs.length - 1]!}`;

export function describeProblem(p: Problem, names: readonly ColourName[]): string {
  const n = (f: Face): string => names[f]!;
  switch (p.kind) {
    case 'count': {
      const c = p.count!;
      const f = p.faces[0]!;
      return `There ${c === 1 ? 'is' : 'are'} ${c} ${n(f)} sticker${c === 1 ? '' : 's'}; a cube has exactly 9 of each colour.`;
    }
    case 'impossible-corner':
    case 'impossible-edge': {
      const kind = p.kind === 'impossible-corner' ? 'corner' : 'edge';
      const cols = list(p.faces.map(n));
      const why = pieceFault(p.faces);
      if (why === 'repeated') return `One ${kind} has ${cols}: no piece has the same colour twice.`;
      if (why === 'opposite') return `One ${kind} has ${cols}, but those colours are on opposite sides of a cube.`;
      return `One corner has ${cols} in mirror-image order, which no real corner has. Two of its stickers are probably the wrong way round.`;
    }
    case 'duplicate-corner':
      return `The ${list(p.faces.map(n))} corner appears twice.`;
    case 'duplicate-edge':
      return `The ${list(p.faces.map(n))} edge appears twice.`;
    case 'twisted-corner':
      return "One corner is twisted in place. Turning can't do that, so a sticker is probably misread (or the cube was taken apart and put back twisted).";
    case 'flipped-edge':
      return "One edge is flipped over. Turning can't do that, so a sticker is probably misread (or an edge was popped out and put back flipped).";
    case 'parity':
      return "Two pieces are swapped. Turning can't do that alone, so two stickers are probably misread (or the cube was reassembled).";
  }
}

/** "Turn the right face (red centre) clockwise, a quarter turn, as you look at it." */
export function moveInWords(m: Move, names: readonly ColourName[]): string {
  const face = `${FACE_WORDS[m.face]} face (${names[m.face]!} centre)`;
  if (m.quarters === 2) return `Turn the ${face} a half turn.`;
  return `Turn the ${face} a quarter turn ${m.quarters === 1 ? 'clockwise' : 'anticlockwise'}, as you look straight at it.`;
}

export function summarise(moves: readonly Move[], phase1Length: number, optimal = false): string {
  if (moves.length === 0) return 'This cube is already solved.';
  const total = `${moves.length} move${moves.length === 1 ? '' : 's'}${optimal ? ' (the shortest possible)' : ''}`;
  if (phase1Length === 0 || phase1Length === moves.length)
    return `Solution: ${total}. Follow the arrow on the cube for each one.`;
  return `Solution: ${total}. The first ${phase1Length} line up every piece's orientation and the middle layer; the last ${moves.length - phase1Length} use only half turns of the sides to finish.`;
}
