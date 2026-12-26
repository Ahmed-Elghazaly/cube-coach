# Contributing

1. `npm install`, then `npm run dev` and open the printed localhost address. The camera needs `localhost` or `https://`.
2. The cube model (`src/cube`), solver (`src/solver`), colour reading (`src/vision`) and coach (`src/app/coach.ts`) are pure TypeScript with no DOM, covered by tests in `tests/`. Keep the DOM and WebGL code (`src/app/App.ts`, `src/render`) thin.
3. If you change the colour reader, run `npm run bench` (`BENCH_TRIALS=200 npm run bench` for a bigger run) and put the before and after numbers in your pull request.
4. If you change the solver, keep the tests that apply every solution to its cube; never relax them.
5. Before pushing, run `npm run check` (types, lint, formatting, unit tests with coverage thresholds) and `npm run test:e2e`. For the real-photo camera test: `node scripts/make-camera-clip.mjs /tmp/cube.y4m` then `CUBE_VIDEO=/tmp/cube.y4m npm run test:e2e`.
6. Write in plain words, in comments and in the interface. Say what was measured and what was simulated.
