import { expect, test, type Page } from '@playwright/test';

/**
 * Makes the README screenshots in docs/images (PNG; convert to JPEG after).
 * Run with: SCREENSHOTS=1 CUBE_VIDEO=/tmp/cube.y4m npx playwright test e2e/screenshots.spec.ts
 */
test.skip(!process.env.SCREENSHOTS, 'only when making screenshots');

const shot = (page: Page, name: string): Promise<Buffer> => page.screenshot({ path: `docs/images/${name}.png` });

test('start, virtual cube, review and solve', async ({ page }) => {
  await page.goto('/');
  await shot(page, 'start');
  await page.click('#btn-start-virtual');
  await page.fill('#scramble-input', "D' R2 F L' U2 B R' D2 L F' U R2 B' L2 D F2 U' R B2 L'");
  await page.click('#btn-apply-scramble');
  await page.click('#btn-virtual-scan');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review', { timeout: 60_000 });
  await page.click('#btn-solve');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'solve', { timeout: 30_000 });
  await page.keyboard.press('Space');
  await page.keyboard.press('Space');
  await page.waitForTimeout(1200);
  await shot(page, 'hero');
  await page.click('#btn-edit');
  await page.click('#btn-rescan');
  await page.click('#btn-start-virtual');
  await page.click('#btn-virtual-scan');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review', { timeout: 60_000 });
  await page.click('#btn-home');
  await page.click('#btn-start-virtual');
});

test('virtual scan in progress', async ({ page }) => {
  await page.goto('/');
  await page.click('#btn-start-virtual');
  await page.fill('#scramble-input', "R U2 F' L D2 B R' U F2 L'");
  await page.click('#btn-apply-scramble');
  await page.click('#btn-virtual-scan');
  await expect(page.locator('#virtual-thumbs figure')).toHaveCount(4, { timeout: 30_000 });
  await shot(page, 'virtual-scan');
});

test('real photos: corners and review', async ({ page }) => {
  await page.goto('/');
  await page.click('#btn-start-photos');
  await page.click('#photo-thumbs .thumb:nth-child(5)');
  await page.waitForTimeout(300);
  await shot(page, 'photos');
  await page.click('#btn-photos-read');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review');
  await page.waitForTimeout(500);
  await shot(page, 'review');
});

test('camera: scanning and coaching over real photos', async ({ page }) => {
  test.skip(!process.env.CUBE_VIDEO, 'needs CUBE_VIDEO');
  await page.goto('/');
  await page.click('#btn-start-camera');
  await expect(page.locator('#scan-steps li.done')).toHaveCount(1, { timeout: 30_000 });
  await page.waitForTimeout(1800);
  await shot(page, 'camera-scan');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'review', { timeout: 60_000 });
  await page.click('#btn-solve');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'solve', { timeout: 30_000 });
  // Wait until the clip shows the front face again.
  await page.waitForTimeout(2500);
  await shot(page, 'camera-coach');
});

test('phone', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto('/');
  await page.click('#btn-start-photos');
  await page.click('#btn-photos-read');
  await page.click('#btn-solve');
  await expect(page.locator('#app')).toHaveAttribute('data-mode', 'solve', { timeout: 30_000 });
  await page.waitForTimeout(800);
  await shot(page, 'phone');
});
