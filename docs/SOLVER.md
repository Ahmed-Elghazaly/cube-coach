# The solver

Facelet solves with **Herbert Kociemba's two-phase algorithm**, written from scratch in TypeScript ([`src/solver/`](../src/solver)). It runs in a Web Worker, so the page never freezes.

## Two models of the cube

- **Facelets** ([`src/cube/facelets.ts`](../src/cube/facelets.ts)): 54 stickers in U R F D L B order, each face read row by row as seen from outside. This is what the camera produces and the editor shows.
- **Cubies** ([`src/cube/cubie.ts`](../src/cube/cubie.ts)): for each of the 8 corner and 12 edge positions, which piece is there and how it's twisted or flipped. This is what the solver works in. A move is itself a cube, and making move M on state S is the product S · M.

The 18 face turns are defined twice, independently:

1. as permutation tables of pieces (Kociemba's conventions), and
2. geometrically ([`src/cube/geometry.ts`](../src/cube/geometry.ts)): each sticker has a position and a normal in space, and a turn rotates the stickers of one layer a quarter turn about the face's axis, with exact integer arithmetic.

The tests check that the two agree sticker for sticker on all 18 turns and on long random sequences, and check classic facts: every face turn has order 4, `R U R' U'` has order 6, `R U` has order 105, and the known 20-move superflip sequence flips all 12 edges in place.

## Phase 1 and phase 2

**G1** is the set of states you can reach using only U, D, R2, L2, F2 and B2. In G1 every corner and edge is oriented and the four middle-layer edges are in the middle layer.

- **Phase 1** finds a sequence that brings the cube into G1. It tracks three coordinates: corner twist (3⁷ = 2187 values), edge flip (2¹¹ = 2048) and which positions hold the middle edges (12 choose 4 = 495).
- **Phase 2** solves within G1 using only those ten moves. It tracks the corner permutation (8! = 40320), the permutation of the 8 top and bottom edges (40320) and of the 4 middle edges (4! = 24).

Each coordinate has a **move table**: the coordinate after each move, built once by constructing a cube with that coordinate, turning it, and reading the result. Pairs of coordinates have **pruning tables**: the exact number of moves to reach the goal for that pair alone, found by breadth-first search from the goal. They're lower bounds for the whole cube.

| Table                        | Entries   |
| ---------------------------- | --------- |
| slice × twist (phase 1)      | 1,082,565 |
| slice × flip (phase 1)       | 1,013,760 |
| middle-edge perm × corners   | 967,680   |
| middle-edge perm × U/D edges | 967,680   |

Everything together is about 7 MB and takes about half a second to build. The tests check every pruning entry for consistency: 0 only at the goal, every neighbour within one move, and always a neighbour one closer.

## The search

Both phases are iterative-deepening A* searches. A branch is cut when the larger of its two pruning values exceeds the moves left. Turns of the same face twice in a row are skipped, and of two opposite faces only one order is tried. A phase-1 sequence whose last move is itself a phase-2 move is skipped too, because a shorter phase 1 already reached G1.

The first solution comes quickly. The search then keeps trying longer phase-1 sequences, which often allow much shorter phase-2 finishes, until its time runs out (one second in the app). If it tries every phase-1 length shorter than its best answer before then, it has **proved** no shorter solution exists, and the app says "the shortest possible". That happens for short scrambles.

## How well it works

Measured in Node 22 on this project's test machine (`tests/solver.test.ts` and a benchmark run):

- **Correctness:** every solution in the tests is applied to its cube and must solve it; that covers 200 uniformly random cubes, scrambles of every length from 1 to 30, the superflip and short scrambles. None of the solutions contains a wasted turn.
- **Speed:** about 18 million search nodes a second.
- **Length**, with the app's one-second budget, over 60 random cubes: mean 20.2 moves (half-turn metric); 7 solved in 19, 35 in 20, 16 in 21, 2 in 22.
- **Short scrambles:** every random 4-move scramble in the tests is solved in at most 4 moves, proved optimal.
- **The superflip**, one of the hardest positions (optimal: 20): 22 moves at once, 21 after 46 million nodes (about 4 seconds), and an optimal 20 after 320 million (about 30 seconds).

## Checking a cube before solving

The solver refuses anything that can't be solved by turning. [`src/cube/validate.ts`](../src/cube/validate.ts) explains why, in the order that makes sense to fix: wrong colour counts, then pieces that can't exist (a colour twice, opposite colours, a mirror-image corner), then a piece that appears twice, then a twisted corner, a flipped edge or two swapped pieces. Each problem lists the stickers to outline.
