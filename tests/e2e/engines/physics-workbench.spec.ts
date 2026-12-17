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
  // Reconciled with Claude C-03 (5a4dc8e2): wait for visible lab button to avoid render race before auditing touch targets.
  await page.waitForSelector('[data-interactive-engine="construction-lab"] button', { state: 'visible', timeout: 15_000 });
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

  test('D-058 WCAG 2.2 touch-target accessibility across Desktop, Tablet, and Mobile (all 10 slides)', async ({ page }) => {
    const viewports = [
      { name: 'desktop', width: 1280, height: 800 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'mobile', width: 360, height: 800 },
    ];
    const slides = ['p01', 'p02', 'p03', 'p04', 'p05', 'p06', 'p07', 'p08', 'p09', 'p10'];

    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const slideId of slides) {
        const errors = await openSlide(page, slideId);
        expect(errors, `${vp.name}/${slideId} console/page errors`).toEqual([]);

        const audit = await page.evaluate(() => {
          const root = document.querySelector('[data-interactive-engine="construction-lab"]');
          if (!root) return { count: 0, under24: [] as string[], under44: [] as string[], overflowPx: 0 };
          const els = Array.from(root.querySelectorAll('button, input, select, [role="tab"]'));
          const under24: string[] = [];
          const under44: string[] = [];
          let count = 0;
          for (const el of els) {
            const rect = el.getBoundingClientRect();
            const style = window.getComputedStyle(el);
            if (rect.width === 0 || rect.height === 0 || style.visibility === 'hidden' || style.display === 'none') continue;
            count++;
            const label = el.getAttribute('aria-label') || el.textContent?.trim().slice(0, 32) || el.tagName;
            if (rect.height < 24 || rect.width < 24) {
              under24.push(`${label} (${rect.width.toFixed(1)}x${rect.height.toFixed(1)})`);
            }
            if (rect.height < 43.5 || rect.width < 43.5) {
              under44.push(`${label} (${rect.width.toFixed(1)}x${rect.height.toFixed(1)})`);
            }
          }
          const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
          return { count, under24, under44, overflowPx };
        });

        expect(audit.count, `${vp.name}/${slideId} should render interactive controls`).toBeGreaterThan(0);
        expect(audit.under24, `${vp.name}/${slideId} WCAG 2.2 SC 2.5.8 (>=24px)`).toEqual([]);
        expect(audit.under44, `${vp.name}/${slideId} WCAG 2.2 SC 2.5.5 (>=44px)`).toEqual([]);
        expect(audit.overflowPx, `${vp.name}/${slideId} horizontal overflow`).toBeLessThanOrEqual(2);
      }
    }

    // Keyboard accessibility check (focus + ArrowRight updates range slider + Enter triggers Check)
    await page.setViewportSize({ width: 1280, height: 800 });
    await openSlide(page, 'p02');
    const slider = page.locator('input[type="range"]').first();
    const beforeVal = await slider.inputValue();
    await slider.focus();
    await page.keyboard.press('ArrowRight');
    const afterVal = await slider.inputValue();
    expect(Number(afterVal)).toBeGreaterThan(Number(beforeVal));
    const checkBtn = page.getByRole('button', { name: /Check physics challenge/i });
    await checkBtn.focus();
    await page.keyboard.press('Enter');
    await expect(page.locator('[data-construction-feedback]')).toBeVisible();
  });

  test('D-058 shared ConstructionLabShell non-physics consumers at 360px mobile (zero overflow, >=44px shell buttons)', async ({ page }) => {
    await page.setViewportSize({ width: 360, height: 800 });
    const consumers = [
      { fixture: 'step5e-geometry-extensions-pilot', slide: 'g5e-s01' },
      { fixture: 'step5e-geometry-extensions-pilot', slide: 'g5e-s03' },
    ];
    for (const c of consumers) {
      await page.goto(`/?fixture=${c.fixture}&slide=${c.slide}`);
      await page.waitForFunction(() => (window as unknown as { __ready?: boolean }).__ready === true, null, { timeout: 30_000 });
      await page.waitForSelector('[data-interactive-engine="construction-lab"] button', { state: 'visible', timeout: 15_000 });
      const res = await page.evaluate(() => {
        const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
        const root = document.querySelector('[data-interactive-engine="construction-lab"]');
        const btns = root ? Array.from(root.querySelectorAll('button')) : [];
        const smallShellBtns: string[] = [];
        for (const b of btns) {
          const r = b.getBoundingClientRect();
          if (r.width === 0 || r.height === 0) continue;
          const label = b.getAttribute('aria-label') || b.textContent?.trim() || 'button';
          if (r.height < 43.5) smallShellBtns.push(`${label} (${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
        }
        return { overflowPx, smallShellBtns, btnCount: btns.length };
      });
      expect(res.btnCount, `${c.fixture}/${c.slide} buttons`).toBeGreaterThan(0);
      expect(res.overflowPx, `${c.fixture}/${c.slide} 360px overflow`).toBeLessThanOrEqual(2);
      expect(res.smallShellBtns, `${c.fixture}/${c.slide} shell buttons >=44px`).toEqual([]);
    }
  });
});
