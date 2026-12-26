import { defineConfig } from '@playwright/test';

/**
 * Browser tests against the production build.
 *
 * `npm run test:e2e` builds the app, serves it with `vite preview` and drives
 * it in Chromium with a fake camera. By default the fake camera shows
 * Chromium's own test pattern; set CUBE_VIDEO to a .y4m clip made by
 * `scripts/make-camera-clip.mjs` (the six bundled real photos, one after
 * another) to also run the real-photo camera scan. Set CHROMIUM_PATH to use an
 * already-installed Chromium instead of Playwright's own download.
 */
const executablePath = process.env.CHROMIUM_PATH;
const cubeVideo = process.env.CUBE_VIDEO;

export default defineConfig({
  testDir: './e2e',
  timeout: 120_000,
  expect: { timeout: 20_000 },
  fullyParallel: false,
  workers: 1,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: 'http://localhost:4173',
    viewport: { width: 1280, height: 800 },
    launchOptions: {
      ...(executablePath ? { executablePath } : {}),
      args: [
        '--no-sandbox',
        '--use-fake-ui-for-media-stream',
        '--use-fake-device-for-media-stream',
        '--enable-unsafe-swiftshader',
        ...(cubeVideo ? [`--use-file-for-fake-video-capture=${cubeVideo}`] : []),
      ],
    },
  },
  webServer: {
    command: 'npm run build && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
});
