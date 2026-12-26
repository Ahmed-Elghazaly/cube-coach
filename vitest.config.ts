import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['tests/**/*.test.ts'],
    environment: 'node',
    testTimeout: 120_000,
    coverage: {
      provider: 'v8',
      include: ['src/**/*.ts'],
      // DOM wiring, the camera, WebGL drawing and the worker plumbing are
      // exercised by the Playwright tests in e2e/; the cube model, solver,
      // colour reading, coach and wording they call are covered here.
      exclude: [
        'src/main.ts',
        'src/app/App.ts',
        'src/app/camera.ts',
        'src/app/photos.ts',
        'src/app/dom.ts',
        'src/render/**',
        'src/solver/worker.ts',
        'src/solver/client.ts',
      ],
      thresholds: { lines: 95, functions: 95, branches: 90, statements: 95 },
    },
  },
});
