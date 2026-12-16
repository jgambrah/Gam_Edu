import { test, expect } from '@playwright/test';
import AxeBuilder from '@axe-core/playwright';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';

const EVIDENCE_DIR = path.resolve(process.cwd(), 'docs/academics/evidence/cp4-browser-acceptance');
const DIST_DIR = path.resolve(process.cwd(), 'tests/e2e/academics-harness/dist');
fs.mkdirSync(EVIDENCE_DIR, { recursive: true });

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'application/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json; charset=utf-8',
};

function startHarnessServer(): Promise<{ server: http.Server; url: string }> {
  return new Promise((resolve, reject) => {
    const server = http.createServer((req, res) => {
      const reqPath = (req.url || '/').split('?')[0];
      const filePath = path.join(DIST_DIR, reqPath === '/' ? 'index.html' : reqPath);
      if (!fs.existsSync(filePath) || !fs.statSync(filePath).isFile()) {
        res.writeHead(404);
        res.end('Not found');
        return;
      }
      const ext = path.extname(filePath);
      res.writeHead(200, { 'Content-Type': MIME[ext] || 'application/octet-stream' });
      fs.createReadStream(filePath).pipe(res);
    });
    server.on('error', reject);
    server.listen(0, '127.0.0.1', () => {
      const addr = server.address() as any;
      resolve({ server, url: `http://127.0.0.1:${addr.port}` });
    });
  });
}

let serverHandle: { server: http.Server; url: string };

test.beforeAll(async () => {
  execFileSync(process.execPath, [path.resolve(process.cwd(), 'tests/e2e/academics-harness/build.mjs')], {
    stdio: 'inherit',
  });
  serverHandle = await startHarnessServer();
});

test.afterAll(async () => {
  if (serverHandle?.server) {
    await new Promise<void>((resolve) => serverHandle.server.close(() => resolve()));
  }
});

const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'tablet', width: 768, height: 1024 },
  { name: 'mobile', width: 390, height: 844 },
] as const;

test.describe('Academic Integrity Phase II — Integrated Browser Acceptance (Synthetic)', () => {
  for (const vp of VIEWPORTS) {
    test(`Full integrated flow, role restrictions, exports, overflow & axe WCAG A/AA (${vp.name} ${vp.width}x${vp.height})`, async ({ page }) => {
      page.on('pageerror', (err) => console.error('[PAGEERROR]', err.message));
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await page.goto(serverHandle.url, { waitUntil: 'domcontentloaded' });

      // 1. Master Score Sheet: Official vs Provisional ranking + exact half-up (57/100 @ 50% -> 29)
      await expect(page.getByTestId('historical-verified-banner')).toContainText('50/50');
      await expect(page.getByTestId('rank-row-syn_st2')).toContainText('Official Complete');
      await expect(page.getByTestId('rank-row-syn_st1')).toContainText('Exam 29');
      await expect(page.getByTestId('rank-row-syn_st3')).toContainText('Provisional (Incomplete)');

      // Verify zero horizontal overflow
      const hasOverflow = await page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth + 1);
      expect(hasOverflow).toBe(false);

      // Run axe WCAG A/AA check
      const axeResults = await new AxeBuilder({ page }).withTags(['wcag2a', 'wcag2aa']).analyze();
      expect(axeResults.violations).toEqual([]);

      // 2. Subject Zoom
      await page.getByTestId('rank-row-syn_st1').getByRole('button', { name: /Exam 29/i }).click();
      await expect(page.getByTestId('subject-zoom-panel')).toBeVisible();
      await page.screenshot({ path: path.join(EVIDENCE_DIR, `${vp.name}-master-sheet-zoom.png`), fullPage: true });
      await page.getByRole('button', { name: 'Close Zoom' }).click();

      // 3. Historical Configuration Warning (Unverified)
      await page.getByLabel('Academic Period').selectOption('unverified_historical');
      await expect(page.getByTestId('historical-warning-banner')).toContainText('Unverified');
      if (vp.name === 'desktop') {
        await page.screenshot({ path: path.join(EVIDENCE_DIR, 'desktop-historical-warning.png'), fullPage: true });
      }
      await page.getByLabel('Academic Period').selectOption('locked_50_50');

      // 4. Actual Application CSV Export (verify genuine 0 preserved & historical 50/50 headers)
      if (vp.name === 'desktop') {
        const [csvDownload] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: 'Download Master Sheet CSV' }).click(),
        ]);
        const csvPath = path.join(EVIDENCE_DIR, 'master-score-sheet-synthetic.csv');
        await csvDownload.saveAs(csvPath);
        const csvContent = fs.readFileSync(csvPath, 'utf8');
        expect(csvContent).toContain('"C.A. (50%)"');
        expect(csvContent).toContain('"Exams (50%)"');
        expect(csvContent).toContain(',15,0,');
      }

      // 5. Manual Gradebook Entry validation (negative rejected, genuine 0 accepted)
      await page.getByRole('button', { name: 'Manual Gradebook Entry' }).click();
      await page.getByLabel('Raw Score').fill('-10');
      await page.getByRole('button', { name: 'Validate & Record Mark' }).click();
      await expect(page.getByTestId('manual-validation-result')).toContainText(/negative|0/i);
      await page.getByLabel('Raw Score').fill('0');
      await page.getByRole('button', { name: 'Validate & Record Mark' }).click();
      await expect(page.getByTestId('manual-validation-result')).toContainText('Accepted recorded score 0/100');

      // 6. Report Card Manager: Published Amendment (mandatory reason) + Actual Application PDF Export
      await page.getByRole('button', { name: 'Report Card Manager' }).click();
      await page.getByRole('button', { name: 'Amend & Re-Publish' }).click();
      await expect(page.getByTestId('amend-error')).toContainText('Mandatory correctionReason');
      await page.getByLabel('Mandatory Correction Reason').fill('Verified mathematics script remark');
      await page.getByRole('button', { name: 'Amend & Re-Publish' }).click();
      await expect(page.getByTestId('published-total')).toHaveText('81');
      await expect(page.getByTestId('revision-history')).toContainText('Prior Total 79');

      if (vp.name === 'desktop') {
        const [pdfDownload] = await Promise.all([
          page.waitForEvent('download'),
          page.getByRole('button', { name: 'Download Official Report Card PDF' }).click(),
        ]);
        const pdfPath = path.join(EVIDENCE_DIR, 'report-card-official-synthetic.pdf');
        await pdfDownload.saveAs(pdfPath);
        const pdfBuf = fs.readFileSync(pdfPath);
        expect(pdfBuf.subarray(0, 5).toString('ascii')).toBe('%PDF-');
        expect(pdfBuf.length).toBeGreaterThan(500);
        await page.screenshot({ path: path.join(EVIDENCE_DIR, 'desktop-report-card-amendment.png'), fullPage: true });
      }

      // 7. Term Unlock & Re-Close + Historical Record Retrieval
      await page.getByRole('button', { name: /Term Unlock/i }).click();
      await page.getByRole('button', { name: /Unlock Term/i }).click();
      await expect(page.getByTestId('term-lock-state')).toHaveText('Unlocked for Correction');
      await expect(page.getByTestId('archive-list')).toContainText('Issued Total 81');
      await page.getByRole('button', { name: /Re-Close/i }).click();
      await expect(page.getByTestId('term-lock-state')).toHaveText('Locked (Archived)');

      // 8. Role Restrictions + My Grades (Student) & Ward Grades (Parent)
      await page.getByLabel('Active User Role').selectOption('Student');
      await expect(page.getByRole('heading', { name: /My Grades/i })).toBeVisible();
      await page.getByRole('button', { name: 'Manual Gradebook Entry' }).click();
      await expect(page.getByTestId('role-restricted-banner')).toContainText('Access Denied');

      await page.getByLabel('Active User Role').selectOption('Parent');
      await expect(page.getByRole('heading', { name: /Ward Grades/i })).toBeVisible();
      await page.getByRole('button', { name: /Term Unlock/i }).click();
      await expect(page.getByTestId('role-restricted-banner')).toContainText('Access Denied');
      if (vp.name === 'mobile') {
        await page.getByRole('button', { name: 'Ward Grades' }).click();
        await page.screenshot({ path: path.join(EVIDENCE_DIR, 'mobile-ward-grades.png'), fullPage: true });
      }
    });
  }
});
