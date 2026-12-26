# Third-party notices

Facelet's own code is MIT-licensed (see [LICENSE](LICENSE)). It ships with, or was tested with, the following work by others.

## three.js (`three` 0.187)

- **What:** the WebGL library that draws the 3D cube.
- **Licence:** MIT. Copyright 2010–2026 three.js authors.
- **Where:** bundled into the build by Vite.

## Sample photos (`src/assets/samples/*.jpg`)

- **What:** six photos of one real cube, one per face, taken inside a LEGO cube-solving robot.
- **Source:** [dwalton76/rubiks-cube-tracker](https://github.com/dwalton76/rubiks-cube-tracker), `test-data/3x3x3-random-01/`.
- **Licence:** MIT. Copyright (c) 2019 Daniel Walton.
- **Changes:** cropped around the cube and scaled from 1920 × 1080 PNG to 400 × 400 JPEG. The face corners and the known answer in `photos.json` were added here (see [docs/COLOUR-READING.md](docs/COLOUR-READING.md#the-real-photos)).

## Real colour readings (`tests/fixtures/real-scans.json`)

- **What:** RGB readings of 10 real cubes taken by a robot's camera, with the known answer for each. Used only by the tests.
- **Source:** [dwalton76/rubiks-color-resolver](https://github.com/dwalton76/rubiks-color-resolver), `tests/test-data/` and the expected answers in `tests/test-cubes.py`.
- **Licence:** MIT. Copyright (c) 2019 Daniel Walton.
- **Changes:** reordered into this project's sticker order by `scripts/import-real-scans.mjs`. None of that project's code is used or included.

## `jpeg-js` (development only)

- **What:** decodes the sample photos in the unit tests (Node has no image decoder). Not shipped in the app.
- **Licence:** BSD 3-Clause, Copyright (c) 2014 Eugene Ware; its decoder is Apache 2.0, Copyright 2011 notmasteryet.

## Algorithms and published facts

- **Two-phase solver** (`src/solver/`): an original TypeScript implementation of the algorithm Herbert Kociemba published in 1992, using his coordinate conventions (corner and edge numbering, the 18 face turns, the phase 1 and phase 2 coordinates). No code from his or other implementations was copied.
- **Murty's k-best assignments** (1968) and the **Hungarian algorithm** (Kuhn 1955, with the shortest-augmenting-path formulation) in `src/vision/assignment.ts` are original implementations.
- **CIELAB and sRGB** conversions use the published CIE and IEC 61966-2-1 constants (D65 white).
- **The superflip** test sequence is a well-known 20-move maneuver; the fact that 20 moves is optimal for it is from Michael Reid (1995).

## Names

"Rubik's Cube" is a trademark of Spin Master Ltd. Facelet is an independent project, not affiliated with or endorsed by any cube maker, and uses its own name, logo and colours.
