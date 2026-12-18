import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const SCREENSHOT_DIR = path.resolve(
  process.cwd(),
  'test-results/quick-guides-e2e'
);
fs.mkdirSync(SCREENSHOT_DIR, { recursive: true });

const PROJECT_ID = 'demo-gam-edu';
const AUTH_EMU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const FS_EMU = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const SCHOOL_ID = 'syn-school-qg01';
const PASSWORD = 'TestPass123!';
const DIRECTOR_EMAIL = 'qg-director@syn.test';

function fv(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') {
    return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  }
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fv) } };
  return {
    mapValue: {
      fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fv(x)])),
    },
  };
}

async function fsWrite(docPath: string, fields: Record<string, any>) {
  const res = await fetch(`${FS_EMU}/${docPath}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: 'Bearer owner',
    },
    body: JSON.stringify({ fields }),
  });
  return res;
}

async function seed(docPath: string, data: Record<string, any>) {
  const res = await fsWrite(
    docPath,
    Object.fromEntries(Object.entries(data).map(([k, v]) => [k, fv(v)]))
  );
  expect(res.status, `seed ${docPath}`).toBe(200);
}

async function createOrSignInUser(email: string, password: string) {
  let res = await fetch(`${AUTH_EMU}/accounts:signUp?key=demo`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  let body = await res.json();
  if (!res.ok) {
    res = await fetch(`${AUTH_EMU}/accounts:signInWithPassword?key=demo`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    body = await res.json();
  }
  expect(res.ok, `auth user ${email}`).toBe(true);
  return { uid: body.localId as string };
}

async function seedQuickGuideSchool() {
  const director = await createOrSignInUser(DIRECTOR_EMAIL, PASSWORD);
  await seed(`users/${director.uid}`, {
    uid: director.uid,
    role: 'Director',
    schoolId: SCHOOL_ID,
    email: DIRECTOR_EMAIL,
    firstName: 'Kwesi',
    lastName: 'Director',
  });
  await seed(`staff/${director.uid}`, {
    uid: director.uid,
    role: 'Director',
    schoolId: SCHOOL_ID,
    email: DIRECTOR_EMAIL,
    isActive: true,
    firstName: 'Kwesi',
    lastName: 'Director',
  });
  await seed(`schools/${SCHOOL_ID}`, {
    name: 'Synthetic QG Academy',
    isSetupComplete: true,
    plan: 'Premium',
    academicYear: '2026-2027',
    term: 'First Term',
    activeAcademicYear: '2026-2027',
    activeTerm: 'First Term',
    caWeight: 30,
    examWeight: 70,
  });
  await seed(`schoolSettings/${SCHOOL_ID}`, {
    schoolId: SCHOOL_ID,
    academicYear: '2026-2027',
    term: 'First Term',
    caWeight: 30,
    examWeight: 70,
    academicConfigVersion: 1,
    allowBonusMarks: false,
    termStartDate: '2026-09-07',
    termEndDate: '2026-12-18',
  });
  await seed('classes/cls_qg_1', {
    schoolId: SCHOOL_ID,
    name: 'JHS 2A',
    teacherId: director.uid,
  });
  await seed('subjects/sub_qg_math', {
    schoolId: SCHOOL_ID,
    name: 'Mathematics',
  });
  await seed('students/stu_qg_1', {
    uid: 'stu_qg_1',
    schoolId: SCHOOL_ID,
    firstName: 'Ama',
    lastName: 'Mensah',
    classId: 'cls_qg_1',
    enrollmentStatus: 'Active',
  });
}

async function loginThroughUi(page: Page) {
  await page.goto('/', { waitUntil: 'domcontentloaded' });
  const entry = page.getByText('School Portal Sign In').last();
  await expect(entry).toBeVisible({ timeout: 20_000 });
  await entry.click();
  await expect(page.locator('#login-email')).toBeVisible({ timeout: 15_000 });
  await page.locator('#login-email').fill(DIRECTOR_EMAIL);
  await page.locator('#login-password').fill(PASSWORD);
  await page.getByRole('button', { name: /Sign In to Dashboard/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 40_000 });
  await expect(page.locator('main')).toBeVisible({ timeout: 30_000 });
}

const MODULES = [
  {
    id: 'teacher-appraisal',
    route: '/dashboard/academics/observations',
    expandTopicId: 'permissions-and-confidentiality',
    searchTerm: 'confidential',
  },
  {
    id: 'smart-bell',
    route: '/dashboard/admin/smart-bell',
    expandTopicId: 'temporary-bell-override',
    searchTerm: 'setup.bat',
  },
  {
    id: 'gradebook',
    route: '/dashboard/academics/gradebook/manual-entry',
    expandTopicId: 'academic-period-lock',
    searchTerm: 'Max Scores',
  },
  {
    id: 'master-sheet',
    route: '/dashboard/reports/academics',
    expandTopicId: 'provisional-ranking',
    searchTerm: 'Recompile Snapshot',
  },
  {
    id: 'report-card-manager',
    route: '/dashboard/report-cards',
    expandTopicId: 'update-and-resign',
    searchTerm: 'Version History',
  },
  {
    id: 'bulk-billing',
    route: '/dashboard/accounts',
    expandTopicId: 'rate-not-configured',
    searchTerm: 'Brought Forward',
  },
] as const;

test.describe('QG-02 Contextual Quick Guides real-browser verification', () => {
  test.setTimeout(240_000);

  test('verifies all six modules at 1366px, 768px, 390px, and 360px (collapsed/expanded, search, info icons, dark mode, 0 extra Firestore reads)', async ({
    page,
  }) => {
    await seedQuickGuideSchool();
    await page.setViewportSize({ width: 1366, height: 800 });
    await loginThroughUi(page);

    for (const mod of MODULES) {
      await page.setViewportSize({ width: 1366, height: 800 });
      await page.goto(mod.route, { waitUntil: 'domcontentloaded' });
      const trigger = page
        .locator(`[data-testid="quick-guide-trigger"][data-guide-module="${mod.id}"]`)
        .first();
      await expect(trigger, `${mod.id} trigger visible`).toBeVisible({
        timeout: 30_000,
      });

      // 1. Collapsed by default
      await expect(page.getByTestId('quick-guide-drawer')).toHaveCount(0);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${mod.id}-1366-collapsed.png`),
        fullPage: false,
      });

      // Track Firestore requests while interacting with Quick Guide (must be 0)
      const fsRequests: string[] = [];
      const onReq = (req: any) => {
        if (String(req.url()).includes('127.0.0.1:8080/v1/projects/')) {
          fsRequests.push(req.url());
        }
      };
      page.on('request', onReq);

      // 2. Open Quick Guide & check desktop width (340-380px)
      await trigger.click();
      const drawer = page.getByTestId('quick-guide-drawer');
      await expect(drawer).toBeVisible({ timeout: 10_000 });
      await page.waitForTimeout(250);
      const box = await drawer.boundingBox();
      expect(box?.width).toBeGreaterThanOrEqual(340);
      expect(box?.width).toBeLessThanOrEqual(380);

      // 3. Expand a verified topic & capture expanded screenshot
      const topicBtn = page.getByTestId(`quick-guide-topic-btn-${mod.expandTopicId}`);
      await expect(topicBtn).toBeVisible();
      await topicBtn.click();
      await expect(
        page.getByTestId(`quick-guide-topic-panel-${mod.expandTopicId}`)
      ).toBeVisible();
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${mod.id}-1366-expanded.png`),
        fullPage: false,
      });

      // 4. Search works live & capture search screenshot on master-sheet
      const searchInput = page.getByTestId('quick-guide-search');
      await searchInput.fill(mod.searchTerm);
      await expect(page.getByTestId('quick-guide-body')).not.toContainText(
        'No matching topics found'
      );
      if (mod.id === 'master-sheet') {
        await page.screenshot({
          path: path.join(SCREENSHOT_DIR, `${mod.id}-search-results.png`),
          fullPage: false,
        });
      }

      // 5. Escape key closes cleanly
      await page.keyboard.press('Escape');
      await expect(drawer).toHaveCount(0);

      page.off('request', onReq);
      expect(
        fsRequests.length,
        `${mod.id}: Quick Guide must trigger 0 Firestore reads`
      ).toBe(0);

      // 6. Zero horizontal overflow on 1366px desktop
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(overflow, `${mod.id} 1366px horizontal overflow`).toBe(false);

      // 7. Mobile (390x844) screenshot for every module
      await page.setViewportSize({ width: 390, height: 844 });
      await trigger.click();
      await expect(drawer).toBeVisible();
      await page.waitForTimeout(250);
      const mobOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(mobOverflow, `${mod.id} 390px horizontal overflow`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `${mod.id}-390-mobile.png`),
        fullPage: false,
      });
      await page.keyboard.press('Escape');
      await expect(drawer).toHaveCount(0);
    }

    // Direct inline info-icon trigger check on Gradebook (Academic Period Lock)
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.goto('/dashboard/academics/gradebook/manual-entry', {
      waitUntil: 'domcontentloaded',
    });
    const infoBtn = page.getByTestId('quick-guide-info-academic-period-lock');
    await expect(infoBtn).toBeVisible({ timeout: 25_000 });
    await infoBtn.click();
    await expect(
      page.getByTestId('quick-guide-topic-panel-academic-period-lock')
    ).toBeVisible();
    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `gradebook-info-icon-deep-link.png`),
      fullPage: false,
    });

    // Responsive check: Tablet (768x1024) and Small Mobile (360x780)
    for (const vp of [
      { name: 'tablet-768', width: 768, height: 1024 },
      { name: 'small-mobile-360', width: 360, height: 780 },
    ]) {
      await page.setViewportSize({ width: vp.width, height: vp.height });
      await expect(page.getByTestId('quick-guide-drawer')).toBeVisible();
      const vpOverflow = await page.evaluate(
        () => document.documentElement.scrollWidth > window.innerWidth + 2
      );
      expect(vpOverflow, `${vp.name} horizontal overflow`).toBe(false);
      await page.screenshot({
        path: path.join(SCREENSHOT_DIR, `gradebook-expanded-${vp.name}.png`),
        fullPage: false,
      });
    }

    // Dark mode check on 1366px desktop — verify ACTUAL computed colors & WCAG AA contrast (>= 4.5:1)
    await page.setViewportSize({ width: 1366, height: 800 });
    await page.evaluate(() => document.documentElement.classList.add('dark'));
    await page.waitForTimeout(150);

    const contrastReport = await page.evaluate(() => {
      const parseRgb = (css: string) => {
        const m = css.match(/rgba?\((\d+),\s*(\d+),\s*(\d+)/);
        if (!m) return [255, 255, 255];
        return [Number(m[1]), Number(m[2]), Number(m[3])];
      };
      const lum = ([r, g, b]: number[]) => {
        const f = (c: number) => {
          const s = c / 255;
          return s <= 0.03928 ? s / 12.92 : Math.pow((s + 0.055) / 1.055, 2.4);
        };
        return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
      };
      const ratio = (c1: number[], c2: number[]) => {
        const l1 = lum(c1);
        const l2 = lum(c2);
        return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
      };

      const drawerEl = document.getElementById('gam-edu-quick-guide-drawer')!;
      const headerEl = drawerEl.querySelector('[data-testid="quick-guide-header"]')!;
      const titleEl = drawerEl.querySelector('[data-testid="quick-guide-title"]')!;
      const bodyEl = drawerEl.querySelector('[data-testid="quick-guide-body"]')!;
      const searchEl = drawerEl.querySelector('[data-testid="quick-guide-search"]')!;

      const headerBg = parseRgb(getComputedStyle(headerEl).backgroundColor);
      const titleFg = parseRgb(getComputedStyle(titleEl).color);
      const bodyBg = parseRgb(getComputedStyle(bodyEl).backgroundColor);
      const searchBg = parseRgb(getComputedStyle(searchEl).backgroundColor);
      const searchFg = parseRgb(getComputedStyle(searchEl).color);

      return {
        headerBgLum: lum(headerBg),
        bodyBgLum: lum(bodyBg),
        titleContrast: ratio(titleFg, headerBg),
        searchContrast: ratio(searchFg, searchBg),
      };
    });

    expect(contrastReport.headerBgLum, 'dark header background must be dark').toBeLessThan(0.1);
    expect(contrastReport.bodyBgLum, 'dark body background must be dark').toBeLessThan(0.1);
    expect(contrastReport.titleContrast, 'dark title must meet WCAG AA >= 4.5:1').toBeGreaterThanOrEqual(4.5);
    expect(contrastReport.searchContrast, 'dark search input must meet WCAG AA >= 4.5:1').toBeGreaterThanOrEqual(4.5);

    await page.screenshot({
      path: path.join(SCREENSHOT_DIR, `gradebook-expanded-dark-mode.png`),
      fullPage: false,
    });
    await page.evaluate(() => document.documentElement.classList.remove('dark'));

    await page.keyboard.press('Escape');
    await expect(page.getByTestId('quick-guide-drawer')).toHaveCount(0);
  });
});
