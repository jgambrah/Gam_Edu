import { test, expect } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ARTIFACT_DIR = path.resolve(process.cwd(), 'test-results/academics-app-e2e');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

const ROUTES = [
  { key: 'home', path: '/' },
  { key: 'manual-entry', path: '/dashboard/academics/gradebook/manual-entry' },
  { key: 'report-cards', path: '/dashboard/report-cards' },
  { key: 'master-sheet', path: '/dashboard/reports/academics' },
  { key: 'my-grades', path: '/dashboard/my-grades' },
] as const;

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

test.describe('Actual Next.js Application Routes — Academic Integrity Phase II (Emulator CI)', () => {
  for (const vp of VIEWPORTS) {
    test(`Next.js production routes render without 500s, uncaught errors, or overflow (${vp.name})`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      await page.setViewportSize({ width: vp.width, height: vp.height });

      for (const route of ROUTES) {
        const res = await page.goto(route.path, { waitUntil: 'domcontentloaded' });
        expect(res, `Response missing for ${route.path}`).not.toBeNull();
        expect(res!.status(), `HTTP 5xx on ${route.path}`).toBeLessThan(500);
        await page.waitForTimeout(400);

        const bodyText = await page.locator('body').innerText();
        expect(bodyText.trim().length, `Blank body on ${route.path}`).toBeGreaterThan(0);

        const hasOverflow = await page.evaluate(
          () => document.documentElement.scrollWidth > document.documentElement.clientWidth + 2
        );
        expect(hasOverflow, `Horizontal overflow on ${route.path} (${vp.name})`).toBe(false);

        if (vp.name === 'desktop' || route.key === 'master-sheet' || route.key === 'report-cards') {
          await page.screenshot({
            path: path.join(ARTIFACT_DIR, `${vp.name}-${route.key}.png`),
            fullPage: false,
          });
        }
      }

      expect(pageErrors, `Uncaught pageerrors (${vp.name}): ${pageErrors.join('; ')}`).toEqual([]);
    });
  }
});
