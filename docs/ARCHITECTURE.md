# Architecture

Facelet is a static web app: TypeScript, Vite, three.js for the 3D cube, and no framework. Everything clever is pure TypeScript with no DOM, so it runs and is tested in Node; the DOM, camera and WebGL code is a thin layer on top.

```
camera / photos / virtual camera
        │  pixels + the face's four corners
        ▼
vision/sample.ts     homography sampling, glare-trimmed median per sticker
        │  54 colours
        ▼
vision/resolve.ts    per-face light, exactly-nine assignment, most likely REAL cube
        │  54 face labels (+ confidence, corrections, rotated faces)
        ▼
cube/validate.ts     friendly checks for anything edited by hand
        │  a solvable cube
        ▼
solver/ (worker)     Kociemba two-phase: tables, IDA* for both phases
        │  moves
        ▼
app/coach.ts         expected cube after every move; reads the live front face
        │  next move, slips
        ▼
cube/arrows.ts ──▶ render/overlay.ts (camera picture) and render/CubeView.ts (3D)
```

## Folders

| Folder       | What                                                                                                                | Tested by                                                        |
| ------------ | ------------------------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `src/cube`   | Facelet and cubie models, geometric moves (the independent check), notation, validation, the scanning order, arrows | `tests/cube.test.ts`, `validate.test.ts`, `coach.test.ts`        |
| `src/solver` | Coordinates, move and pruning tables, the two-phase search, the worker and its client                               | `tests/solver.test.ts`                                           |
| `src/vision` | Colour spaces, sampling, assignment algorithms, the resolver, colour names, live helpers                            | `tests/vision.test.ts`, `accuracy.test.ts`                       |
| `src/app`    | The controller (`App.ts`), coach, camera, photos, wording, settings                                                 | `tests/coach.test.ts`, `validate.test.ts`, and the browser tests |
| `src/render` | The three.js cube and the camera overlay                                                                            | the browser tests                                                |

## Decisions

- **Two move models.** Piece tables are fast and what the solver needs; a geometric model is slow but hard to get wrong. Defining both and testing that they agree on all 18 moves catches a typo in either.
- **One reader for every source.** The live camera, the bundled photos, your own photos and the virtual camera all produce pixels and four corners, and all go through the same sampler and resolver. So the virtual cube is a real end-to-end test of the reading code, and the browser tests check it reads back exactly what was scrambled.
- **Decide globally, not per sticker.** See [COLOUR-READING.md](COLOUR-READING.md). The same idea drives the coach, which matches whole possible faces rather than naming stickers one at a time.
- **Solve off the main thread.** The tables take about half a second to build and the search runs for up to a second, in a Web Worker. Where workers aren't allowed (some sandboxed frames), the client falls back to solving on the page, after letting the button repaint.
- **The scanning order needs no picture rotation.** Each face arrives the way up its sticker order expects. A test proves it with the geometry model, and the resolver still catches a face held turned.
- **Pixels are read where they can be.** The bundled photos are inlined as data URLs, so their pixels can be read even in a sandboxed frame, where images from the frame's own server would count as cross-origin and taint the canvas. They load in a separate chunk, only when the photos screen opens.

## Two builds

- `npm run build` → `dist/`: the full app, with its Content-Security-Policy. The `pages.yml` workflow deploys this to GitHub Pages.
- `npm run build:artifact` → `dist-artifact/`: for hosting inside a sandboxed frame, such as a Claude artifact. Relative paths, unminified, and without the page's own policy (the host applies its own). The camera isn't available in such frames, which the start screen detects and says.

## Sizes

The main bundle is 615 kB (160 kB gzipped), mostly three.js. The solver worker is 9 kB, and the sample photos chunk 241 kB, loaded only on the photos screen.

## The test hook

The app exposes `window.facelet.state()` (mode, current labels, the virtual cube, the moves and the current move). The browser tests read it to compare scanned cubes with the truth; the app never reads it.
