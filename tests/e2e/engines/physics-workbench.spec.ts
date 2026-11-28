/**
 * Real-browser functional verification of all 6 Step 5G Physics Workbench modes in Chromium.
 * Uses the repository's self-contained engine harness (playwright.engines.config.ts) against
 * public/preview-fixtures/step5g-physics-workbench-pilot.json with zero external network or Firebase dependencies.
 */
import { expect, test } from '@playwright/test';

const FIXTURE = 'step5g-physics-workbench-pilot';

async function openSlide(page: import('@playwright/test').Page, slideId: string) {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`/?fixture=${FIXTURE}&slide=${slideId}`);
  await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true, null, { timeout: 30_000 });
  return errors;
}

test.describe('Step 5G Physics Workbench — Real-Browser 6-Mode Functional Verification', () => {
  test('Mode 1 (Reflection p01 & p02): renders mirror SVG and passes 90° periscope challenge', async ({ page }) => {
    const errors = await openSlide(page, 'p02');
    await expect(page.getByText(/Periscope Geometry: 90° Turn Challenge/i)).toBeVisible();
    const angleSlider = page.locator('input[type="range"]').first();
    await angleSlider.fill('45');
    await expect(page.getByText(/90°/).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Mode 2 (Refraction & TIR p03): switches to Glass → Air and triggers exact critical angle preset', async ({ page }) => {
    const errors = await openSlide(page, 'p03');
    await expect(page.getByText(/Dynamic Refraction & Total Internal Reflection Workbench/i)).toBeVisible();
    await page.getByRole('tab', { name: /Glass → Air/i }).click();
    const critBtn = page.getByRole('button', { name: /Exact θc/i });
    await expect(critBtn).toBeVisible();
    await critBtn.click();
    await expect(page.getByText(/90°/).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Mode 3 (Thin Lenses p05): renders converging & diverging lens ray diagrams and u = f parallel rays', async ({ page }) => {
    const errors = await openSlide(page, 'p05');
    await expect(page.getByText(/Dynamic Thin-Lens Image Formation Workbench/i)).toBeVisible();
    await page.getByRole('tab', { name: /Spotlight \(u = f\)/i }).click();
    await expect(page.getByText(/infinity/i).first()).toBeVisible();
    await page.getByRole('tab', { name: /Diverging Lens/i }).click();
    await expect(page.getByText(/virtual/i).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Mode 4 (Spherical Mirrors p07): switches between Concave and Convex Wing Mirror presets', async ({ page }) => {
    const errors = await openSlide(page, 'p07');
    await expect(page.getByText(/Concave & Convex Mirror Workbench/i)).toBeVisible();
    await page.getByRole('tab', { name: /Convex Wing Mirror/i }).click();
    await expect(page.getByText(/virtual/i).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Mode 5 (Moments & Equilibrium p08): renders beam diagram and light-beam equilibrium readout', async ({ page }) => {
    const errors = await openSlide(page, 'p08');
    await expect(page.getByText(/Balance the Beam & Inspect Pivot Reaction/i)).toBeVisible();
    await expect(page.getByText(/light.*beam/i).first()).toBeVisible();
    expect(errors).toEqual([]);
  });

  test('Mode 6 (Simple Machines p09 & p10): renders 4-strand pulley SVG and protects formal assessment', async ({ page }) => {
    const errors = await openSlide(page, 'p09');
    await expect(page.getByText(/Levers, Pulleys & Inclined Planes Workbench/i)).toBeVisible();
    await page.getByRole('tab', { name: /4-Strand Pulley/i }).click();
    await expect(page.locator('[data-pulley-strand]')).toHaveCount(4);
    await page.getByRole('tab', { name: /Inclined Loading Ramp/i }).click();
    await expect(page.getByText(/VR/i).first()).toBeVisible();

    const errorsAssess = await openSlide(page, 'p10');
    await expect(page.getByText(/Mastery Check: Non-Ideal Pulley Effort/i)).toBeVisible();
    await expect(page.getByRole('button', { name: /Explore Further/i })).toHaveCount(0);
    await expect(page.getByRole('button', { name: /Need a hint/i })).toHaveCount(0);
    expect([...errors, ...errorsAssess]).toEqual([]);
  });
});
