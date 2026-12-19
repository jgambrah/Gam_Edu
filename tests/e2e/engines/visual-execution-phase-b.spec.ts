import { test, expect } from '@playwright/test';

const VIEWPORTS = [
  { name: 'desktop-1280', width: 1280, height: 800 },
  { name: 'tablet-768', width: 768, height: 1024 },
  { name: 'mobile-portrait-360', width: 360, height: 800 },
  { name: 'mobile-landscape-667', width: 667, height: 375 },
] as const;

test.describe('Step 5H Phase B — VisualExecutionInspector Real-Browser Verification (Chromium)', () => {
  for (const vp of VIEWPORTS) {
    test(`${vp.name} (${vp.width}x${vp.height}): >=44px touch targets, 0 horizontal overflow, keyboard stepping & non-disclosing prediction`, async ({
      page,
    }) => {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto('/?mode=visual-execution');
      await page.waitForSelector('[data-testid="visual-execution-inspector"]');

      // 1. Zero page-level horizontal overflow
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `Horizontal overflow on ${vp.name}`).toBeLessThanOrEqual(0);

      // 2. Every visible button meets >= 44x44px touch target
      const smallButtons = await page.evaluate(() => {
        const btns = Array.from(document.querySelectorAll('button'));
        return btns
          .map((b) => {
            const r = b.getBoundingClientRect();
            return { text: (b.textContent || '').trim(), w: Math.round(r.width), h: Math.round(r.height) };
          })
          .filter((b) => b.w > 0 && b.h > 0 && (b.w < 44 || b.h < 44));
      });
      expect(smallButtons, `Sub-44px buttons on ${vp.name}`).toEqual([]);

      // 3. DB4 negative control: End key from step 0 clamps to checkpoint (step 4) and hides answer "12"
      const inspector = page.getByTestId('visual-execution-inspector');
      await inspector.focus();
      const t0 = await page.evaluate(() => performance.now());
      await page.keyboard.press('End');
      const stepMs = await page.evaluate((start) => performance.now() - start, t0);
      expect(stepMs).toBeLessThan(200);
      await expect(inspector).toHaveAttribute('data-active-step', '4');
      await expect(page.getByTestId('variables-hidden-for-prediction')).toBeVisible();
      await expect(page.getByTestId('step-caption')).not.toContainText('12');

      // Reset to step 0 and verify stepping forward + Value Snapshot collection view
      await page.keyboard.press('Home');
      await expect(inspector).toHaveAttribute('data-active-step', '0');
      await page.keyboard.press('ArrowRight'); // step 1
      await expect(inspector).toHaveAttribute('data-active-step', '1');
      await page.keyboard.press('ArrowRight'); // step 2 (Nums[1] <- 5)
      await expect(page.getByTestId('collections-panel')).toContainText('Value Snapshot');
      await page.keyboard.press('ArrowRight'); // step 3
      await page.keyboard.press('ArrowRight'); // step 4 (prediction checkpoint)

      // 4. Non-disclosure before submission
      await expect(page.getByTestId('variables-hidden-for-prediction')).toBeVisible();
      await expect(page.getByTestId('step-caption')).not.toContainText('12');

      // 5. Wrong answer does not disclose "12"
      await page.fill('#vex-prediction-input', '99');
      await page.getByRole('button', { name: /Check Prediction/i }).click();
      await expect(page.getByTestId('prediction-result')).toHaveAttribute('data-outcome-tier', 'needs-work');
      await expect(page.getByTestId('prediction-result')).not.toContainText('12');

      // 6. Correct answer AFTER wrong attempt unlocks step & classifies as guided-completion (PHASEB-C12-TIER)
      await page.fill('#vex-prediction-input', '12');
      await page.getByRole('button', { name: /Check Prediction/i }).click();
      await expect(page.getByTestId('prediction-result')).toHaveAttribute(
        'data-outcome-tier',
        'guided-completion',
      );
      await expect(page.getByTestId('variables-hidden-for-prediction')).toHaveCount(0);

      // 6b. CX03-03: Reset MUST NOT erase prior wrong attempt history — remains guided-completion
      await page.getByRole('button', { name: /Reset to first step/i }).click();
      await inspector.focus();
      await page.keyboard.press('End');
      await page.fill('#vex-prediction-input', '12');
      await page.getByRole('button', { name: /Check Prediction/i }).click();
      await expect(page.getByTestId('prediction-result')).toHaveAttribute(
        'data-outcome-tier',
        'guided-completion',
      );

      // 6c. C13-05: Full page reload MUST preserve prior wrong attempt history (no false independence)
      if (vp.name === 'desktop-1280') {
        await page.reload();
        await page.waitForSelector('[data-testid="visual-execution-inspector"]');
        const reloadedInspector = page.getByTestId('visual-execution-inspector');
        await reloadedInspector.focus();
        await page.keyboard.press('End');
        await page.fill('#vex-prediction-input', '12');
        await page.getByRole('button', { name: /Check Prediction/i }).click();
        await expect(page.getByTestId('prediction-result')).toHaveAttribute(
          'data-outcome-tier',
          'guided-completion',
        );
      }

      // 7. Low-Data Table fallback toggles cleanly with zero page overflow
      await page.getByRole('button', { name: /Low-Data Table/i }).click();
      await expect(page.getByTestId('low-data-trace-table')).toContainText('Step | Line | Event');
      const overflowAfter = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflowAfter, `Overflow after Low-Data toggle on ${vp.name}`).toBeLessThanOrEqual(0);
    });
  }
});
