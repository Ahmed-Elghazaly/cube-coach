import { expect, test, type Page } from '@playwright/test';
import { readFileSync } from 'node:fs';

/** Browser tests of the real build: every screen, the virtual camera, real photos, and the fake camera. */

const TRUTH = (
  JSON.parse(readFileSync(new URL('../src/assets/samples/photos.json', import.meta.url), 'utf8')) as { truth: string }
).truth;

interface AppState {
  mode: string;
  labels: string;
  virtual: string;
  moves: string | null;
  index: number | null;
  corrected: number[];
}
const state = (page: Page): Promise<AppState> =>
  page.evaluate(() => (window as unknown as { facelet: { state(): AppState } }).facelet.state());

/** Fail the test on page errors, console errors, or any request that leaves the page's origin. */
function guard(page: Page): { outside: string[]; errors: string[] } {
  const outside: string[] = [];
  const errors: string[] = [];
  page.on('request', (r) => {
    const url = r.url();
    if (!url.startsWith('http://localhost:4173/') && !url.startsWith('data:') && !url.startsWith('blob:'))
      outside.push(url);
  });
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  return { outside, errors };
}

test('the start page offers every way in, and loads nothing from outside', async ({ page }) => {
  const g = guard(page);
  await page.goto('/');
  await expect(page.locator('#start-title')).toBeVisible();
  for (const id of ['#btn-start-camera', '#btn-start-virtual', '#btn-start-photos', '#btn-start-manual'])
    await expect(page.locator(id)).toBeVisible();
  await page.keyboard.press('h');
  await expect(page.locator('#help')).toBeVisible();
  await page.click('#btn-help-close');
  await expect(page.locator('#help')).toBeHidden();
  expect(g.outside).toEqual([]);
  expect(g.errors).toEqual([]);
});

test('virtual cube: scramble, scan with the virtual camera, solve, and follow every move to solved', async ({
  page,
}) => {
  const g = guard(page);
  await page.goto('/');
  await page.click('#btn-start-virtual');
  await page.fill('#scramble-input', "D' R2 F L' U2 B R' D2 L F' U R2 B' L2 D F2 U' R B2 L'");
  await page.click('#btn-apply-scramble');
  const scrambled = (await state(page)).virtual;
  expect(scrambled).not.toBe('UUUUUUUUURRRRRRRRRFFFFFFFFFDDDDDDDDDLLLLLLLLLBBBBBBBBB');
  await page.click('#btn-virtual-scan');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review', { timeout: 60_000 });
  // Six photographs, each under different light, read back exactly.
  await expect(page.locator('#virtual-thumbs figure')).toHaveCount(6);
  expect((await state(page)).labels).toBe(scrambled);
  await expect(page.locator('#btn-solve')).toBeEnabled();
  await page.click('#btn-solve');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'solve', { timeout: 30_000 });
  const moves = (await state(page)).moves!.split(' ');
  expect(moves.length).toBeGreaterThan(0);
  expect(moves.length).toBeLessThanOrEqual(21);
  await expect(page.locator('#move-notation')).toHaveText(moves[0]!);
  for (let i = 0; i < moves.length; i++) {
    await expect(page.locator('#move-notation')).toHaveText(moves[i]!);
    await page.keyboard.press('Space');
    await expect.poll(async () => (await state(page)).index).toBe(i + 1);
  }
  await expect(page.locator('#move-words')).toHaveText('Solved!');
  await expect(page.locator('#btn-next')).toBeDisabled();
  // Back steps one move.
  await page.click('#btn-prev');
  await expect(page.locator('#move-notation')).toHaveText(moves[moves.length - 1]!);
  expect(g.outside).toEqual([]);
  expect(g.errors).toEqual([]);
});

test('virtual cube: the virtual camera checks moves made by hand, and spots a slip', async ({ page }) => {
  await page.goto('/');
  await page.click('#btn-start-virtual');
  await page.fill('#scramble-input', "R U F'");
  await page.click('#btn-apply-scramble');
  await page.click('#btn-virtual-scan');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review', { timeout: 60_000 });
  await page.click('#btn-solve');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'solve', { timeout: 30_000 });
  expect((await state(page)).moves).toBe("F U' R'");
  // A slip: U instead of F.
  await page.keyboard.press('u');
  await expect(page.locator('#coach-status')).toHaveText("That looks like U. Turn U' to undo it, then try again.");
  await page.keyboard.press('Shift+U');
  await expect(page.locator('#coach-status')).toHaveText('Back on track.');
  // Now the three right moves, each seen by the virtual camera.
  await page.keyboard.press('f');
  await expect(page.locator('#coach-status')).toHaveText('Seen it: F was right.');
  await page.keyboard.press('Shift+U');
  await expect(page.locator('#coach-status')).toHaveText("Seen it: U' was right.");
  await page.keyboard.press('Shift+R');
  await expect(page.locator('#coach-status')).toHaveText("Seen it: R' was right. Solved!");
  await expect(page.locator('#move-words')).toHaveText('Solved!');
});

test('real photos: all 54 stickers read right; editing a sticker shows the problem and blocks solving', async ({
  page,
}) => {
  const g = guard(page);
  await page.goto('/');
  await page.click('#btn-start-photos');
  await expect(page.locator('#photo-thumbs .thumb')).toHaveCount(6);
  await page.click('#btn-photos-read');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review');
  const s = await state(page);
  expect(s.labels).toBe(TRUTH);
  // The stickers the piece rules settled are outlined for checking.
  await expect(page.locator('.sticker.check').first()).toBeVisible();

  // Paint a white sticker yellow: now there are 10 yellow and 8 white.
  const target = page.locator('.sticker[data-index="0"]');
  await target.click();
  await expect(page.locator('#palette')).toBeVisible();
  const yellow = page.locator('#palette .swatch[aria-label="yellow"]');
  await yellow.click();
  await expect(page.locator('#problems li')).toHaveCount(2);
  await expect(page.locator('#problems')).toContainText('There are 10 yellow stickers');
  await expect(page.locator('#btn-solve')).toBeDisabled();
  await expect(page.locator('.sticker.problem').first()).toBeVisible();
  // Put it back.
  await target.click();
  await page.locator('#palette .swatch[aria-label="white"]').click();
  await expect(page.locator('#problems li')).toHaveCount(0);
  await expect(page.locator('#btn-solve')).toBeEnabled();
  await page.click('#btn-solve');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'solve', { timeout: 30_000 });
  expect(g.outside).toEqual([]);
  expect(g.errors).toEqual([]);
});

test('entering a cube by hand explains impossible pieces', async ({ page }) => {
  await page.goto('/');
  await page.click('#btn-start-manual');
  await expect(page.locator('.sticker')).toHaveCount(54);
  // Swap the colours of two stickers of one edge: a flipped edge.
  await page.locator('.sticker[data-index="7"]').click(); // top face, bottom middle
  await page.locator('#palette .swatch[aria-label="green"]').click();
  await page.locator('.sticker[data-index="19"]').click(); // front face, top middle
  await page.locator('#palette .swatch[aria-label="white"]').click();
  await expect(page.locator('#problems')).toContainText('One edge is flipped over');
  await expect(page.locator('#btn-solve')).toBeDisabled();
});

test('the camera scanner starts, shows the guide, and explains each step', async ({ page }) => {
  test.skip(!!process.env.CUBE_VIDEO, 'covered by the real-photo camera test');
  const g = guard(page);
  await page.goto('/');
  await page.click('#btn-start-camera');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'scan');
  await expect(page.locator('#scan-steps li')).toHaveCount(6);
  await expect(page.locator('#scan-instruction')).toContainText('Hold any face');
  await expect(page.locator('#camera-error')).toBeHidden();
  // Frames are being drawn.
  await expect
    .poll(() =>
      page.evaluate(() => {
        const c = document.querySelector<HTMLCanvasElement>('#camview')!;
        return c.width > 0 && c.getContext('2d')!.getImageData(c.width / 2, 10, 1, 1).data[3]! > 0;
      }),
    )
    .toBe(true);
  // Capture by hand and take it back.
  await page.keyboard.press('Space');
  await expect(page.locator('#scan-steps li.done')).toHaveCount(1);
  await page.click('#btn-retake');
  await expect(page.locator('#scan-steps li.done')).toHaveCount(0);
  expect(g.outside).toEqual([]);
  expect(g.errors).toEqual([]);
});

test('camera with real photos: scans all six faces by itself and reads every sticker right', async ({ page }) => {
  test.skip(!process.env.CUBE_VIDEO, 'needs CUBE_VIDEO from scripts/make-camera-clip.mjs');
  const g = guard(page);
  await page.goto('/');
  await page.click('#btn-start-camera');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review', { timeout: 60_000 });
  expect((await state(page)).labels).toBe(TRUTH);
  await page.click('#btn-solve');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'solve', { timeout: 30_000 });
  await expect(page.locator('#camview')).toBeVisible();
  await expect(page.locator('#hold-hint')).toContainText('facing the camera');
  // The clip keeps cycling through the faces: when another face shows, the
  // coach asks for the front; when the front comes round, it is ready.
  await expect(page.locator('#coach-status')).toContainText('Turn the cube so the green centre faces the camera', {
    timeout: 30_000,
  });
  await expect(page.locator('#coach-status')).toHaveText('Watching for the move…', { timeout: 30_000 });
  expect(g.outside).toEqual([]);
  expect(g.errors).toEqual([]);
});

test('works inside a sandboxed frame, like an embedded preview, without the camera', async ({ page }) => {
  await page.route('http://localhost:4173/__host.html', (route) =>
    route.fulfill({
      contentType: 'text/html',
      body: '<!doctype html><iframe id="f" src="/" sandbox="allow-scripts" style="width:1200px;height:760px;border:0"></iframe>',
    }),
  );
  await page.goto('/__host.html');
  const frame = page.frameLocator('#f');
  await expect(frame.locator('#start-title')).toBeVisible();
  await expect(frame.locator('#btn-start-camera')).toHaveClass(/unavailable/);
  await frame.locator('#btn-start-photos').click();
  await frame.locator('#btn-photos-read').click();
  await expect(frame.locator('#app')).toHaveAttribute('data-mode', 'review');
  await frame.locator('#btn-solve').click();
  await expect(frame.locator('#app')).toHaveAttribute('data-mode', 'solve', { timeout: 30_000 });
  await expect(frame.locator('#move-notation')).not.toHaveText('');
});

test('phone layout fits the screen', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.click('#btn-start-photos');
  await page.click('#btn-photos-read');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review');
  const overflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  expect(overflow).toBeLessThanOrEqual(0);
});
