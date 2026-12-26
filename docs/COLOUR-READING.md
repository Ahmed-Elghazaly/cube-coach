# Colour reading

How Facelet turns six pictures into a cube, and how well it does on real cubes.

Code: [`src/vision/sample.ts`](../src/vision/sample.ts), [`src/vision/resolve.ts`](../src/vision/resolve.ts), [`src/vision/assignment.ts`](../src/vision/assignment.ts). Measurements: [`tests/accuracy.test.ts`](../tests/accuracy.test.ts).

## Why it's hard

A camera doesn't see "orange". It sees numbers that depend on the light. In the real data used here:

- **Red and orange overlap.** In one robot scan, orange stickers range from RGB (71, 21, 13) to (167, 49, 24) and red ones from (93, 23, 14) to (147, 32, 22). Several oranges are darker than several reds.
- **White and yellow merge.** In the six bundled photos the camera was so overexposed that white reads (247, 252, 252) and yellow (247, 252, 250): the only difference is two units in the blue channel.
- **Orange turns pink** when overexposed, and can end up with a redder hue than the red stickers.
- **Each face has its own light.** Faces are scanned one at a time, and the camera's automatic exposure and white balance change as the cube turns.

So naming each sticker on its own, by its nearest colour, can't be made reliable. Facelet decides all 54 together.

## 1. Sampling a face

Each face is located by four corners. For the live camera these are the guide square; for photos you drag them. A homography (Heckbert's square-to-quad mapping) maps the unit square onto the quadrilateral, so a face seen at an angle is sampled correctly.

Each sticker is sampled on a 9 × 9 grid of points (7 × 7 live) in the middle half of its cell, which stays clear of the black gaps and rounded sticker corners. The brightest 20% of points (glare) and darkest 15% (shadow, gaps) are dropped, and the per-channel median of the rest is the sticker's colour. Their spread (median absolute deviation) says how flat the colour was; the live scanner only captures when all nine are flat and unchanged for 0.7 s, and then takes the median over that time.

## 2. The colour space

Comparisons are made on the natural logarithm of linear-light RGB (sRGB decoded with the IEC 61966-2-1 curve), plus a small offset so dark channels don't blow up.

In log space a change of light is an addition, the same for every sticker on the face. That makes per-face correction simple and exact (next section). Overall brightness (the mean of the three log channels) is weighted at 0.6 of colour.

**Clipped channels.** A channel at 250 or more was clipped by the camera: the true value is at least that bright. The distance only penalises a clipped channel if the reference colour is darker than the reading, never brighter. This one change mattered more than any other: it's what lets overexposed yellow be told from overexposed white.

The first version used CIELAB distances. On the relit real scans (below) it got 13 of 200 cubes wrong with exposure changes alone; log RGB with clipping handled gets 0 of 200.

## 3. Deciding all 54 together

1. **Anchors.** The six centres never move and are six different colours, so each starts one colour group.
2. **Exactly nine each.** The other 48 stickers are assigned to the six groups, eight more each, by an optimal assignment (the Hungarian algorithm on a 48 × 48 matrix), not by nearest colour.
3. **Each face's own light.** With an assignment in hand, each face gets a gain per channel: the median difference, in log space, between its stickers and their group's colour, leaving out dark and clipped channels. Gains are normalised to average zero over the six faces and limited to ±0.4 (a factor of 1.5), so a face's light can't explain away a genuinely different colour.
4. Groups and gains are re-estimated until the assignment stops changing.

## 4. Only real pieces

The result so far still might not be a cube: two stickers can be swapped between colours in a way that breaks a piece. So the reader looks for **the most likely cube that can actually exist**.

Each sticker gets a cost for each colour: a Gaussian negative log-likelihood from its distance to the group colour and the group's spread. A corner position gets a cost for each of the 8 corner pieces in each of its 3 twists, and an edge position for each of the 12 edges in 2 flips. Then:

- **Pieces once each:** an optimal assignment of pieces to positions (8 × 8 for corners, 12 × 12 for edges).
- **Twist and flip:** the twists of the 8 corners must sum to a multiple of 3, the flips of the 12 edges to a multiple of 2. For a given assignment the best twists under that rule come from a small dynamic programme over positions.
- **Parity:** the corner and edge permutations must have the same parity. **Murty's algorithm** lists assignments in increasing cost; enumeration stops once no later assignment could beat the best found for either parity. The cheapest corner and edge solutions of matching parity give the answer. This is exact, not a heuristic search.

Then the groups and per-face light are re-estimated from that answer and the step is repeated (up to three rounds), because a better answer gives better light estimates.

Stickers whose colour this step changed from their nearest colour are reported as **corrected**, and stickers with a small margin to their second-best colour as **unsure**. Both get a dashed outline on the review screen.

## 5. A face held the wrong way up

If the answer still needed several corrections, each face is tried rotated by a quarter, half and three-quarter turn (18 tries). A rotation that leaves far fewer corrections and a lower cost wins, and the review screen says which face was turned back. The tests rotate faces of the real photos and check that they're found and fixed.

## 6. Names and display colours

The solver only needs to know which stickers match. For people, each group is matched one-to-one to white, yellow, red, orange, green and blue (by CIELAB distance, with lightness counted fully, since lightness is what still separates pink-looking orange from red). The screen then draws the app's own palette.

## How well it works

All numbers are from `npm run bench` (`BENCH_TRIALS=100`).

### Ten real cubes, 540 stickers

[`tests/fixtures/real-scans.json`](../tests/fixtures/real-scans.json): RGB readings of 10 real cubes by a robot's camera, with known answers, from Daniel Walton's [rubiks-color-resolver](https://github.com/dwalton76/rubiks-color-resolver) test data (MIT). They include solved, checkerboard, cross, tetris, superflip and four random states.

| Method                              | Stickers wrong | Cubes right |
| ----------------------------------- | -------------- | ----------- |
| Each sticker's nearest group colour | 1 of 540       | 9 of 10     |
| Facelet (with the real-pieces step) | 0 of 540       | 10 of 10    |

### The same cubes, every face lit differently

Each face's readings are re-lit in linear light by a random exposure and colour temperature, then clipped to 0–255 like a camera. The readings underneath are real; the lighting changes are simulated.

| Per-face change                                                | Cubes read perfectly |
| -------------------------------------------------------------- | -------------------- |
| Moderate: exposure × e^±0.3 (0.74–1.35), red/blue balance ±35% | 1000 of 1000         |
| Strong: exposure × e^±0.5 (0.61–1.65), red/blue balance ±65%   | 985 of 1000          |

The strong case is harsher than a typical room, where the camera's own white balance changes much less between faces. Facelet also asks the camera to lock its exposure and white balance after the first face, where the browser and camera allow it.

### The real photos

[`src/assets/samples/`](../src/assets/samples): six photos of one cube, one per face, from Walton's [rubiks-cube-tracker](https://github.com/dwalton76/rubiks-cube-tracker) test data (MIT), read from the pixels up.

- **All 54 stickers are read right.** Nearest colour alone gets 4 wrong.
- Read through Chromium's fake camera (the photos played as a video, `scripts/make-camera-clip.mjs`), the scanner captures all six faces by itself and reads all 54 right.

#### The real photos' known answer

The source has no answer for these photos, so it was established here. Every sticker except the white and yellow ones is unambiguous by eye. The 16 white and yellow stickers are overexposed to within a few units of each other, so they were checked in the original 1920 × 1080 PNGs: the whites read 252 in the blue channel and the yellows 250 or less, a clean split, and the resulting state is a solvable cube. That answer is `truth` in [`photos.json`](../src/assets/samples/photos.json).

### The virtual camera

Every face of the virtual cube is photographed by a WebGL camera under a random light (brightness 0.75–1.25, warm to cool tint, moving key light) and read by exactly the same code. The browser tests check that the scan reads back the exact state that was scrambled.

## Limits

- Glare that covers most of a sticker can't be removed by trimming.
- Cubes with non-standard colours work, but get the nearest standard names.
- Stickerless cubes with no gaps work as long as each colour is flat.
- The lighting benchmark simulates light changes on real readings; real rooms weren't varied systematically.
