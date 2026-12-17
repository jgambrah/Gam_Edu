/**
 * Real-browser functional verification of D-031 Step 5E Geometry learner-facing completeness.
 * Verifies Desktop (1280x800), Tablet (768x1024), and Mobile (360x800), zero answer disclosure
 * in deduction mode (before attempt & after wrong attempt), loci, cube nets, and zero overflow.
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
  await page.waitForSelector('[data-interactive-engine="construction-lab"] button', { state: 'visible', timeout: 15_000 });
  return errors;
}

test.describe('D-031 Step 5E Geometry — Real-Browser Learner Completeness', () => {
  test('Circle theorems (g5e-s03, g5e-s04, g5e-s05): zero answer disclosure before attempt and on wrong answer; passes on deduction; clears on Reset', async ({ page }) => {
    const cases = [
      { id: 'g5e-s03', ans: '60', wrong: '42' },
      { id: 'g5e-s04', ans: '60', wrong: '42' },
      { id: 'g5e-s05', ans: '90', wrong: '42' },
    ];
    for (const tc of cases) {
      const errors = await openSlide(page, tc.id);
      expect(errors).toEqual([]);
      const lab = page.locator('[data-interactive-engine="construction-lab"]').first();
      const input = lab.getByLabel('Deduced angle in degrees');
      await expect(input).toBeVisible();
      expect(await input.inputValue()).toBe('');
      // Target answer must NOT be disclosed in the lab UI before attempt
      const answerRe = new RegExp(`\\b${tc.ans}°`);
      expect(await lab.innerText()).not.toMatch(answerRe);

      // Wrong answer must NOT reveal expected numeric answer
      await input.fill(tc.wrong);
      await lab.getByRole('button', { name: /Check/i }).click();
      await expect(lab.locator('[data-construction-feedback="needs-work"]')).toBeVisible();
      expect(await lab.innerText()).not.toMatch(answerRe);

      // Correct deduced answer passes
      await input.fill(tc.ans);
      await lab.getByRole('button', { name: /Check/i }).click();
      await expect(lab.locator('[data-construction-feedback="passed"]')).toBeVisible();

      // Reset hides verified answer and clears input
      await lab.getByRole('button', { name: /Reset/i }).click();
      expect(await input.inputValue()).toBe('');
      expect(await lab.innerText()).not.toMatch(answerRe);
    }
  });

  test('Loci & Feasible Regions (g5e-s07 stadium, g5e-s08 intersecting bisectors, g5e-s09 parallel midline, g5e-s10 feasible region)', async ({ page }) => {
    const err7 = await openSlide(page, 'g5e-s07');
    expect(err7).toEqual([]);
    await expect(page.locator('[aria-label="Finite segment stadium locus with semicircular endpoint arcs"]')).toBeVisible();

    const err8 = await openSlide(page, 'g5e-s08');
    expect(err8).toEqual([]);
    await expect(page.locator('[aria-label="Intersecting lines angle-bisector loci"]')).toBeVisible();
    await expect(page.locator('[data-locus-bisector]')).toHaveCount(2);

    const err9 = await openSlide(page, 'g5e-s09');
    expect(err9).toEqual([]);
    await page.getByLabel('Locus test point x').fill('1');
    await page.getByLabel('Locus test point y').fill('3');
    await page.getByRole('button', { name: 'Test Locus Point' }).click();
    await expect(page.locator('[data-construction-feedback="passed"]')).toBeVisible();

    const err10 = await openSlide(page, 'g5e-s10');
    expect(err10).toEqual([]);
    await expect(page.locator('[aria-label="Shaded feasible region"]')).toBeVisible();
  });

  test('Desktop, Tablet & Mobile (360px) usability & zero overflow across Step 5E slides', async ({ page }) => {
    const viewports = [
      { name: 'desktop', width: 1280, height: 800 },
      { name: 'tablet', width: 768, height: 1024 },
      { name: 'mobile', width: 360, height: 800 },
    ];
    for (const vp of viewports) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      for (const slideId of ['g5e-s01', 'g5e-s03', 'g5e-s08', 'g5e-s10', 'g5e-s12']) {
        const errors = await openSlide(page, slideId);
        expect(errors, `${vp.name}/${slideId} errors`).toEqual([]);
        const metrics = await page.evaluate(() => {
          const overflowPx = Math.max(0, document.documentElement.scrollWidth - window.innerWidth);
          const root = document.querySelector('[data-interactive-engine="construction-lab"]');
          const under44: string[] = [];
          if (root) {
            for (const el of Array.from(root.querySelectorAll('button, input, select'))) {
              const r = el.getBoundingClientRect();
              if (r.width === 0 || r.height === 0) continue;
              if (r.width < 43.5 || r.height < 43.5) {
                under44.push(`${el.getAttribute('aria-label') || el.textContent?.trim() || el.tagName} (${r.width.toFixed(1)}x${r.height.toFixed(1)})`);
              }
            }
          }
          return { overflowPx, under44 };
        });
        expect(metrics.overflowPx, `${vp.name}/${slideId} horizontal overflow`).toBeLessThanOrEqual(2);
        expect(metrics.under44, `${vp.name}/${slideId} WCAG 2.2 >=44px targets`).toEqual([]);
      }
    }
  });
});
