import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const PROJECT_ID = 'demo-gam-edu';
const AUTH_EMU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const FS_EMU = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const PASSWORD = 'TestPass123!';

const V211R5_LESSON_PATH = path.resolve(
  process.cwd(),
  'docs/audit/2026-12-19/phase-b-visual-execution-lesson.v211r5.json',
);
const V211R5_LESSON = JSON.parse(fs.readFileSync(V211R5_LESSON_PATH, 'utf8'));

function fv(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fv) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fv(x)])) } };
}

async function seedFirestoreDoc(docPath: string, data: Record<string, any>) {
  const res = await fetch(`${FS_EMU}/${docPath}`, {
    method: 'PATCH',
    headers: { 'Content-Type': 'application/json', Authorization: 'Bearer owner' },
    body: JSON.stringify({ fields: Object.fromEntries(Object.entries(data).map(([k, v]) => [k, fv(v)])) }),
  });
  if (!res.ok) throw new Error(`Firestore seed failed (${res.status}) for ${docPath}: ${await res.text()}`);
}

async function createAuthUser(email: string, displayName: string): Promise<string> {
  const res = await fetch(`${AUTH_EMU}/accounts:signUp?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, displayName, returnSecureToken: true }),
  });
  const body = await res.json();
  if (body.localId) return body.localId;
  // Already exists -> sign in to get localId
  const signIn = await fetch(`${AUTH_EMU}/accounts:signInWithPassword?key=demo-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password: PASSWORD, returnSecureToken: true }),
  });
  const sb = await signIn.json();
  if (!sb.localId) throw new Error(`Auth setup failed for ${email}: ${JSON.stringify(sb)}`);
  return sb.localId;
}

async function seedSyntheticAccount(email: string, name: string, schoolId: string, role: 'Teacher' | 'Student' = 'Teacher') {
  const uid = await createAuthUser(email, name);
  await seedFirestoreDoc(`schools/${schoolId}`, {
    name: `Synthetic School ${schoolId}`,
    status: 'active',
    schoolId,
  });
  await seedFirestoreDoc(`users/${uid}`, {
    uid,
    email,
    displayName: name,
    role,
    schoolId,
    status: 'active',
  });
  if (role === 'Teacher') {
    await seedFirestoreDoc(`staff/${uid}`, {
      uid,
      email,
      firstName: name.split(' ')[0],
      lastName: name.split(' ')[1] || 'Reviewer',
      role: 'Teacher',
      schoolId,
      status: 'Active',
    });
  } else {
    await seedFirestoreDoc(`students/${uid}`, {
      uid,
      email,
      firstName: name.split(' ')[0],
      lastName: name.split(' ')[1] || 'Learner',
      role: 'Student',
      schoolId,
      classId: 'class-jhs3',
      className: 'JHS 3',
      status: 'Active',
    });
  }
  return uid;
}

async function loginThroughUi(page: Page, email: string) {
  await page.goto('/', { waitUntil: 'networkidle' });
  const entry = page.getByText('School Portal Sign In').last();
  await expect(entry).toBeVisible({ timeout: 20_000 });
  for (let attempt = 0; attempt < 3; attempt++) {
    await entry.click();
    const visible = await page.locator('#login-email').isVisible().catch(() => false);
    if (visible) break;
    await page.waitForTimeout(500);
  }
  await expect(page.locator('#login-email')).toBeVisible({ timeout: 15_000 });
  await page.locator('#login-email').fill(email);
  await page.locator('#login-password').fill(PASSWORD);
  await page.getByRole('button', { name: /Sign In to Dashboard/i }).click();
  await page.waitForURL(/\/dashboard/, { timeout: 40_000, waitUntil: 'commit' });
  await expect(page.locator('main')).toBeVisible({ timeout: 30_000 });
}

async function logoutInSameTab(page: Page) {
  // Sign out via Firebase Auth IndexedDB + cookie clear + reload (simulates clicking Sign Out in the same shared-computer tab,
  // while INTENTIONALLY preserving localStorage so we prove C13-01/C13-05 learner-scoped keys never contaminate!)
  await page.context().clearCookies();
  await page.evaluate(async () => {
    const dbs = await indexedDB.databases?.() || [];
    for (const db of dbs) {
      if (db.name && /firebase/i.test(db.name)) {
        await new Promise<void>((resolve) => {
          const req = indexedDB.deleteDatabase(db.name!);
          req.onsuccess = () => resolve();
          req.onerror = () => resolve();
          req.onblocked = () => resolve();
        });
      }
    }
    sessionStorage.clear();
  });
  await page.goto('/', { waitUntil: 'networkidle' });
}

async function installSyntheticLessonRoutes(page: Page) {
  const catalogue = {
    catalogueVersion: 1,
    updatedAt: '2026-12-19T00:00:00Z',
    entries: [
      {
        lessonId: V211R5_LESSON.lessonId,
        slug: V211R5_LESSON.lessonId,
        title: V211R5_LESSON.meta.title,
        topic: V211R5_LESSON.meta.topic,
        curriculum: 'cambridge',
        class: V211R5_LESSON.meta.class,
        subject: V211R5_LESSON.meta.subject,
        term: 1,
        slideCount: V211R5_LESSON.slides.length,
        estimatedNarrationMinutes: 3,
        estimatedTotalMinutes: 18,
        schemaVersion: '1.0',
        packagePath: 'packages/phase-b-visual-execution-pilot-lesson.v211r5.json',
        packageHash: 'h04synthetic',
        status: 'pilot',
        updatedAt: '2026-12-19T00:00:00Z',
      },
    ],
  };

  await page.route('**/*catalogue.json*', async (route) => {
    await route.fulfill({
      status: 200,
      contentType: 'application/json',
      body: JSON.stringify(catalogue),
    });
  });

  await page.route('**/*phase-b-visual-execution-pilot-lesson*', async (route) => {
    if (route.request().url().includes('firebasestorage.googleapis.com')) {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(V211R5_LESSON),
      });
    } else {
      await route.continue();
    }
  });
}

test.use({ serviceWorkers: 'block' });

test.describe('Phase B H-04 Real Authenticated App Verification (C13-01, C13-05, C13-06)', () => {
  test.beforeAll(async () => {
    // Student Enrichment remains Under Construction for Student accounts; Teacher accounts are authorised preview users.
    await seedSyntheticAccount('h04-learner-a@syn.test', 'Ama Mensah', 'syn-school-h04-a', 'Teacher');
    await seedSyntheticAccount('h04-learner-b@syn.test', 'Kojo Boateng', 'syn-school-h04-a', 'Teacher');
    await seedSyntheticAccount('h04-learner-c@syn.test', 'Abena Osei', 'syn-school-h04-b', 'Teacher');
  });

  test('C13-01 & C13-05: Shared-computer authenticated learner isolation, reload durability & transfer lesson misconception feedback', async ({ page }) => {
    test.slow();
    await installSyntheticLessonRoutes(page);

    const openCanteenCheckpointAndPredict = async (answer: string) => {
      await page.goto(`/dashboard/narrated-lessons/${V211R5_LESSON.lessonId}`, { waitUntil: 'domcontentloaded' });
      // Wait for either the landing screen ("Open in Reviewer Mode") OR direct resume onto Slide 5 ("School Canteen Sales")
      const reviewerBtn = page.getByRole('button', { name: /Open in Reviewer Mode/i });
      const canteenHeading = page.getByRole('heading', { name: /School Canteen Sales/i });
      await expect(reviewerBtn.or(canteenHeading)).toBeVisible({ timeout: 25_000 });
      if (await reviewerBtn.isVisible()) {
        await reviewerBtn.click({ timeout: 5_000 }).catch(() => {});
        if (!(await canteenHeading.isVisible().catch(() => false))) {
          await page.getByRole('button', { name: '5', exact: true }).click();
        }
      }
      await expect(canteenHeading).toBeVisible({ timeout: 15_000 });
      // Switch to Pseudocode tab so it runs host-deterministically without external Pyodide latency
      const psTab = page.getByRole('button', { name: 'Pseudocode', exact: true }).first();
      await expect(psTab).toBeVisible({ timeout: 15_000 });
      await psTab.click();
      await expect(page.getByRole('textbox', { name: /Inline code runner editor/i })).toHaveValue(/DECLARE Sales/, { timeout: 10_000 });
      await page.getByRole('button', { name: 'Run', exact: true }).first().click();
      const inspector = page.getByTestId('visual-execution-inspector');
      await expect(inspector).toBeVisible({ timeout: 15_000 });
      await inspector.focus();
      await page.keyboard.press('End');
      await expect(page.locator('#vex-prediction-input')).toBeVisible({ timeout: 10_000 });
      await page.fill('#vex-prediction-input', answer);
      await page.getByRole('button', { name: /Check Prediction/i }).click();
    };

    // 1. Learner A (School A) submits misconception "36" -> non-disclosing float feedback
    await loginThroughUi(page, 'h04-learner-a@syn.test');
    await openCanteenCheckpointAndPredict('36');
    const resA1 = page.getByTestId('prediction-result');
    await expect(resA1).toHaveAttribute('data-outcome-tier', 'needs-work');
    await expect(resA1).toContainText(/opening float/i);
    await expect(resA1).not.toContainText('51');

    // 2. C13-05: Reload page as Learner A -> enter correct "51" -> MUST still be guided-completion!
    await openCanteenCheckpointAndPredict('51');
    await expect(page.getByTestId('prediction-result')).toHaveAttribute('data-outcome-tier', 'guided-completion');

    // 3. C13-01: Same tab logout -> Learner B (SAME School A) logs in -> enters "51" first try -> independent-step-prediction (fresh!)
    await logoutInSameTab(page);
    await loginThroughUi(page, 'h04-learner-b@syn.test');
    await openCanteenCheckpointAndPredict('51');
    await expect(page.getByTestId('prediction-result')).toHaveAttribute('data-outcome-tier', 'independent-step-prediction');

    // 4. C13-01: Same tab logout -> Learner C (DIFFERENT School B) logs in -> enters "51" first try -> independent-step-prediction (fresh!)
    await logoutInSameTab(page);
    await loginThroughUi(page, 'h04-learner-c@syn.test');
    await openCanteenCheckpointAndPredict('51');
    await expect(page.getByTestId('prediction-result')).toHaveAttribute('data-outcome-tier', 'independent-step-prediction');

    // 5. Return as Learner A -> prior history on Slide 5 is STILL preserved as guided-completion!
    await logoutInSameTab(page);
    await loginThroughUi(page, 'h04-learner-a@syn.test');
    await openCanteenCheckpointAndPredict('51');
    await expect(page.getByTestId('prediction-result')).toHaveAttribute('data-outcome-tier', 'guided-completion');
  });

  test('C13-06: Real Python Academy route — local Monaco assets, blocked-asset fallback + code preservation + retry, mobile layout, and offline Pyodide notice', async ({ page }) => {
    test.slow();
    const monacoRequests: string[] = [];
    const cdnMonacoRequests: string[] = [];
    page.on('request', (req) => {
      const url = req.url();
      if (url.includes('/vendor/monaco/')) monacoRequests.push(url);
      if (url.includes('cdn.jsdelivr.net/npm/monaco-editor')) cdnMonacoRequests.push(url);
    });

    await loginThroughUi(page, 'h04-learner-a@syn.test');

    // 1. Normal connectivity (Desktop 1280x800): loads local /vendor/monaco/vs, ZERO external Monaco CDN requests
    await page.setViewportSize({ width: 1280, height: 800 });
    await page.goto('/dashboard/coding-club/python-academy', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 25_000 });
    expect(monacoRequests.length).toBeGreaterThan(0);
    expect(cdnMonacoRequests).toEqual([]);

    // 2. Blocked editor asset delivery -> disable HTTP cache and abort /vendor/monaco/ ->
    //    fallback textarea appears cleanly, learner edits code, code is preserved
    const cdp = await page.context().newCDPSession(page);
    await cdp.send('Network.setCacheDisabled', { cacheDisabled: true });
    await page.route(/\/vendor\/monaco\//, (route) => route.abort('failed'));
    await page.goto('/dashboard/coding-club/python-academy?h04=blocked-monaco', { waitUntil: 'domcontentloaded' });
    const fallback = page.getByTestId('python-fallback-editor');
    await expect(fallback).toBeVisible({ timeout: 20_000 });
    await fallback.fill('# H04 fallback edit\nprint(51)\n');
    await expect(fallback).toHaveValue('# H04 fallback edit\nprint(51)\n');

    // 3. Unblock & Retry -> Monaco recovers and preserves learner's edited code
    await page.unroute(/\/vendor\/monaco\//);
    await page.getByTestId('python-editor-retry').click();
    await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 25_000 });
    // Verify learner's edited code was preserved in the active editor
    await expect(page.locator('.monaco-editor').first()).toContainText('print(51)');

    // 4. Mobile 390x844 layout check — zero horizontal overflow
    await page.setViewportSize({ width: 390, height: 844 });
    await page.waitForTimeout(300);
    const mobileOverflow = await page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    expect(mobileOverflow).toBeLessThanOrEqual(2);

    // 5. Blocked Pyodide -> honest offline notice + Retry Python button while editor stays usable
    await page.route(/cdn\.jsdelivr\.net\/pyodide\//i, (route) => route.abort('failed'));
    await page.goto('/dashboard/coding-club/python-academy?h04=offline-runtime', { waitUntil: 'domcontentloaded' });
    await expect(page.locator('.monaco-editor').first()).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('python-runtime-offline-notice')).toBeVisible({ timeout: 25_000 });
    await expect(page.getByTestId('python-runtime-retry')).toBeVisible();
  });
});
