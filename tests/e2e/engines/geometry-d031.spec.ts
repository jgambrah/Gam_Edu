/**
 * Real-browser functional verification of D-031 Step 5E Geometry learner-facing completeness.
 * Runs against public/preview-fixtures/step5e-geometry-extensions-pilot.json via playwright.engines.config.ts.
 */
import { expect, test } from '@playwright/test';

const FIXTURE = 'step5e-geometry-extensions-pilot';

async function openSlide(page: import('@playwright/test').Page, slideId: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`/?fixture=${FIXTURE}&slide=${slideId}`);
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true, null, { timeout: 30_000 });
  await page.locator('[data-interactive-engine="construction-lab"]').first().waitFor({ state: 'visible', timeout: 15_000 });
  return errors;
}

test.describe('D-031 Step 5E Geometry — Real-Browser Learner Completeness', () => {
  test('Circle theorems (g5e-s03, g5e-s04, g5e-s05): render SVG without pre-filling expected angle', async ({ page }) => {
    for (const slideId of ['g5e-s03', 'g5e-s04', 'g5e-s05']) {
      const errors = await openSlide(page, slideId);
      expect(errors).toEqual([]);
      const input = page.getByLabel('Deduced angle in degrees');
      await expect(input).toBeVisible();
      expect(await input.inputValue()).toBe('');
      expect(await page.locator('svg line').count()).toBeGreaterThanOrEqual(4);
    }
  });

  test('Loci & Feasible Regions (g5e-s07 stadium, g5e-s08 intersecting bisectors, g5e-s10 feasible region)', async ({ page }) => {
    // g5e-s07: finite-segment stadium with semicircular endpoint arcs
    const err7 = await openSlide(page, 'g5e-s07');
    expect(err7).toEqual([]);
    await expect(page.locator('[aria-label="Finite segment stadium locus with semicircular endpoint arcs"]')).toBeVisible();

    // g5e-s08: intersecting lines renders BOTH orthogonal angle-bisector locus lines
    const err8 = await openSlide(page, 'g5e-s08');
    expect(err8).toEqual([]);
    await expect(page.locator('[aria-label="Intersecting lines angle-bisector loci"]')).toBeVisible();
    await expect(page.locator('[data-locus-bisector]')).toHaveCount(2);

    // g5e-s10: shaded feasible region + interactive point test
    const err10 = await openSlide(page, 'g5e-s10');
    expect(err10).toEqual([]);
    await expect(page.locator('[aria-label="Shaded feasible region"]')).toBeVisible();
  });

  test('Cube nets (g5e-s01 valid cross net, g5e-s02 cuboid metrics) & Compass (g5e-s12)', async ({ page }) => {
    const err1 = await openSlide(page, 'g5e-s01');
    expect(err1).toEqual([]);
    await page.getByRole('button', { name: 'Test 3D Foldability' }).click();
    await expect(page.locator('[data-construction-feedback]')).toBeVisible();

    const err2 = await openSlide(page, 'g5e-s02');
    expect(err2).toEqual([]);
    await expect(page.getByText(/Cuboid Reference \(4 × 3 × 2\)/i)).toBeVisible();

    const err12 = await openSlide(page, 'g5e-s12');
    expect(err12).toEqual([]);
    await expect(page.getByRole('button', { name: 'Draw Arc' })).toBeVisible();
    await expect(page.getByRole('button', { name: 'Show Protractor' })).toBeVisible();
  });
});
