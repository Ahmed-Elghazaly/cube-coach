# Facelet

**A cube coach that reads your cube.** Show your scrambled 3×3 puzzle cube to the camera, one face at a time. Facelet reads the colours, makes sure they form a real cube, lets you fix anything it was unsure of, then draws every move of the solution as an arrow over the live cube in your hands, and watches to check you made it.

![Solving the virtual cube: arrows on the 3D cube show the next move, F, and the panel explains it](docs/images/hero.jpg)

Everything runs in your browser. Camera frames never leave the device, and a strict Content-Security-Policy blocks every outside connection ([privacy](docs/PRIVACY.md)).

|                                                                                                                |                                                                                                   |
| -------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------- |
| ![Scanning: real photos through a fake camera, with the guide grid and the steps](docs/images/camera-scan.jpg) | ![Coaching over the camera picture: an arrow up the column to turn](docs/images/camera-coach.jpg) |
| ![Checking the colours read from six real photos, with unsure stickers outlined](docs/images/review.jpg)       | ![Reading a real photo: drag the four corners onto the face](docs/images/photos.jpg)              |

**Try it:** [live site](https://ahmed-elghazaly.github.io/cube-coach/) · run it locally (below) · or deploy your own copy to GitHub Pages with the included workflow. The live site works on a phone too, camera included.

---

## Contents

- [What it does](#what-it-does)
- [How well it works](#how-well-it-works)
- [Quick start](#quick-start)
- [Using the camera](#using-the-camera)
- [How it works, in one minute](#how-it-works-in-one-minute)
- [Engineering highlights](#engineering-highlights)
- [Tech stack and why](#tech-stack-and-why)
- [Project layout](#project-layout)
- [Scripts](#scripts)
- [Testing](#testing)
- [Accessibility](#accessibility)
- [Browser support](#browser-support)
- [Limitations and ideas](#limitations-and-ideas)
- [Licence](#licence)

Deep dives: [Colour reading](docs/COLOUR-READING.md) · [Solver](docs/SOLVER.md) · [Scanning and coaching](docs/COACHING.md) · [Architecture](docs/ARCHITECTURE.md) · [Privacy](docs/PRIVACY.md)

## What it does

- **Scans with your camera.** Hold each face in the square; it captures by itself once you hold still, warns you if you show the same face twice, and tells you how to turn the cube for the next face.
- **Reads colours under real lighting.** All 54 stickers are decided together: each face's light is corrected, every colour gets exactly nine stickers, and the answer must be a cube that could really exist. A face held the wrong way up is found and turned back.
- **Lets you check.** A flat map of the cube outlines the stickers it was least sure of. Tap one to change it. Anything impossible is explained in plain words ("One edge is flipped over…").
- **Solves in about 20 moves.** Kociemba's two-phase algorithm, written from scratch, in a Web Worker. For short scrambles it proves it found the shortest solution.
- **Coaches every move.** The next move is drawn as an arrow over the live camera picture, and on a 3D cube. The camera checks each move, and if you slip it names the move you made and how to undo it.
- **Works without a camera.** Scramble a 3D virtual cube and let a virtual camera scan it, under a different light for each face, through exactly the same reading code. Or read the six bundled real photos, your own photos, or paint the colours in by hand.

## How well it works

Measured by the tests (details in [docs/COLOUR-READING.md](docs/COLOUR-READING.md) and [docs/SOLVER.md](docs/SOLVER.md)):

| What                                                                                     | Result                                               |
| ---------------------------------------------------------------------------------------- | ---------------------------------------------------- |
| 10 real cubes read by a robot's camera (540 stickers), with known answers                | **540 of 540** right                                 |
| The same cubes, each face re-lit with a different exposure and colour temperature        | **1000 of 1000** (moderate), 985 of 1000 (strong)    |
| Six real photos of a cube, white and yellow badly overexposed                            | **54 of 54** right (nearest colour alone: 50)        |
| The same photos played through Chromium's fake camera                                    | all six faces captured by themselves, 54 of 54 right |
| The virtual camera, random light on every face                                           | reads back exactly the scrambled cube                |
| Solutions, applied back to their cubes (200 random cubes, scrambles of 1–30 moves, more) | all solve; none has a wasted turn                    |
| Solution length with the app's one-second budget                                         | mean **20.2** moves (19–22)                          |

The real readings and photos are Daniel Walton's MIT-licensed test data from [rubiks-color-resolver](https://github.com/dwalton76/rubiks-color-resolver) and [rubiks-cube-tracker](https://github.com/dwalton76/rubiks-cube-tracker). The lighting changes in the second row are simulated on top of the real readings.

## Quick start

Requirements: Node.js 20.19 or newer (22 recommended, see `.nvmrc`), and a webcam for the camera.

```bash
npm install
npm run dev
```

Open the printed `http://localhost:5173` address and press **Scan my cube**. Browsers only allow the camera on `localhost` or `https://` pages.

## Using the camera

- **On a computer:** `npm run dev` (or `npm run build && npm run preview`) and open the localhost address. The preview is shown like a mirror, and the instructions and arrows follow it.
- **On a phone:** the camera needs https, so the easiest route is GitHub Pages. Push the repository to GitHub, and `.github/workflows/pages.yml` builds it on every push to `main` and publishes it to the `gh-pages` branch, which GitHub Pages serves. **Switch camera** picks the rear camera.
- **Tips:** even light, no lamp reflected in the stickers, and the face filling the square. Keep the same face on top for the first four faces.

## How it works, in one minute

```
camera ─▶ guide square ─▶ 9 glare-trimmed medians per face ─▶ held still 0.7 s ─▶ capture
6 faces ─▶ log-RGB, clipped channels handled ─▶ per-face light ─▶ exactly nine of each
       ─▶ most likely cube of real pieces (Hungarian + Murty + twist/flip DP) ─▶ review
       ─▶ two-phase solver (worker) ─▶ coach: expected front after each move
camera ─▶ which possible front fits best? ─▶ next move / "that looks like R', turn R"
```

1. **Sample.** A homography maps the guide square (or the corners you drag on a photo) to nine cells; each sticker is a median of points in the middle of its cell, after dropping glare and shadow.
2. **Resolve.** Colours are compared as logs of linear RGB, where a change of light is a shift. Each face's light is estimated, the stickers are shared out nine per colour, and then the exact most likely set of real pieces is found: each piece once, twists summing to a multiple of 3, flips to a multiple of 2, matching parity.
3. **Solve.** Phase 1 reaches the subgroup where only U, D and half turns of the sides are needed; phase 2 finishes. Both are IDA* searches over move and pruning tables built at start-up.
4. **Coach.** For each move the coach knows exactly what the front face should look like, and picks whichever possible face best fits the camera picture.

## Engineering highlights

- **Two independent move models.** Moves are defined as piece tables (for speed) and by rotating stickers in 3D (for certainty). Tests check that they agree on every move and long sequences, and check classic group facts (R U has order 105; the superflip flips all twelve edges).
- **Every solution is proved.** Each one in the tests is applied to its cube and must solve it. Pruning tables are checked entry by entry for exactness. Short scrambles are solved provably optimally.
- **Colour reading as an exact optimisation.** The "most likely real cube" is found exactly, not by trial and error: optimal assignments of pieces to positions, Murty's k-best enumeration for permutation parity, and a dynamic programme for the twist and flip sums.
- **Measured on real cubes, not just made-up ones.** 10 real robot scans and 6 real photos with known answers are in the test suite, plus a camera test that plays the photos through Chromium's fake camera. One measured change (handling clipped camera channels) took overexposed cubes from 13 failures in 200 to none.
- **The demo is a test.** The virtual cube is photographed by a WebGL camera under random light and read by the same code as the real camera; the browser tests check it reads back exactly what was scrambled, and that typing a wrong move gets caught.
- **Privacy enforced.** A Content-Security-Policy keeps every connection on the page's own origin, and every browser test fails if a request leaves it.

## Tech stack and why

| Choice                  | Why                                                                                                            |
| ----------------------- | -------------------------------------------------------------------------------------------------------------- |
| TypeScript (strict)     | The cube, solver and colour code are full of indices; strict types and `noUncheckedIndexedAccess` catch slips. |
| Vite 8                  | Fast dev server, Web Worker bundling, two build modes.                                                         |
| three.js                | A good-looking 3D cube with lighting and animated layer turns, and a render target for the virtual camera.     |
| No framework            | Six screens and one controller; the hard parts are pure functions.                                             |
| No vision or ML library | Sticker reading is sampling plus arithmetic, which is small, fast, explainable and private.                    |
| Vitest + Playwright     | Unit tests in Node for the pure core; browser tests of the real build with a fake camera.                      |

## Project layout

```
src/
  cube/      facelets, cubies, geometry (independent move model), moves, validation, scan order, arrows
  solver/    coordinates, tables, two-phase search, worker + client
  vision/    colour spaces, sampling, Hungarian + Murty, the resolver, colour names, live helpers
  app/       App.ts (screens and wiring), coach, camera, photos, wording, settings
  render/    CubeView (three.js), camera overlay
  assets/samples/  six real photos and their face corners
tests/       unit tests, accuracy benchmarks, real-scan fixture
e2e/         Playwright browser tests (and the screenshot maker)
scripts/     import the real scans, make the fake-camera clip
docs/        deep dives and screenshots
```

## Scripts

| Command                                     | What                                                                        |
| ------------------------------------------- | --------------------------------------------------------------------------- |
| `npm run dev`                               | Dev server                                                                  |
| `npm run build`                             | Production build in `dist/`                                                 |
| `npm run build:artifact`                    | Build for sandboxed frames in `dist-artifact/`                              |
| `npm run check`                             | Types, lint, formatting, unit tests with coverage thresholds (what CI runs) |
| `npm test`                                  | Unit tests                                                                  |
| `npm run bench`                             | Colour-reading benchmark (`BENCH_TRIALS=200` for a bigger run)              |
| `npm run test:e2e`                          | Build and run the browser tests                                             |
| `node scripts/make-camera-clip.mjs out.y4m` | Make the fake-camera clip from the sample photos (needs ffmpeg)             |

## Testing

- **69 unit tests** (`npm run check`), 99% of lines in the cube, solver, vision and coach code. DOM and WebGL wiring is left to the browser tests.
- **9 browser tests** (`npm run test:e2e`) on the production build in Chromium: every screen; the virtual cube scanned, solved and followed move by move to solved; a slip caught by the virtual camera; real photos read exactly; a sticker edited to an impossible colour; a flipped edge entered by hand; the camera scanner with Chromium's fake camera; a sandboxed frame with no camera; the phone layout. Each fails on any console error or any request that leaves the page's origin.
- **Real photos through the camera:** `node scripts/make-camera-clip.mjs /tmp/cube.y4m`, then `CUBE_VIDEO=/tmp/cube.y4m npm run test:e2e`. The scanner captures all six faces by itself and must read all 54 stickers right, then recognise the front face while coaching.

## Accessibility

- Everything works from the keyboard: `Space` captures a face or goes to the next move, `Backspace` goes back, `U R F D L B` turn the virtual cube (with `Shift` for anticlockwise), `H` opens help.
- Every sticker on the flat map is a labelled button ("Front face, row 1, column 2: green"), and stickers to check are outlined, not just coloured.
- Moves are described in words as well as arrows, and status changes are announced to screen readers.
- Works on phones, in portrait.

## Browser support

Built and tested in Chromium. It needs WebGL, ES2022 and, for the camera, `getUserMedia` on a secure page. Without a camera (or inside a frame that blocks it) the start screen says so and offers the virtual cube and photos.

## Limitations and ideas

- **Not yet tested with a person and a webcam.** The camera path is tested with real photos played through Chromium's fake camera, and the coaching with the virtual camera; a real hand turning a real cube under a webcam hasn't been tried.
- The camera only sees the front face, so a slip on the back face is only noticed when it comes round.
- The solver finds near-optimal solutions, not move sequences people memorise. A beginner's layer-by-layer method would make it a better teacher.
- Ideas: auto-detecting the face anywhere in the picture instead of the guide square; 2×2 and 4×4 cubes; saving a solve as an animation.

## Licence

MIT, see [LICENSE](LICENSE). Third-party work, including the sample photos and real colour readings, is listed in [THIRD_PARTY_NOTICES.md](THIRD_PARTY_NOTICES.md). Facelet is an independent project and isn't affiliated with any cube maker.
