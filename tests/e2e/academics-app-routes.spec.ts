import { test, expect, type Page } from '@playwright/test';
import fs from 'node:fs';
import path from 'node:path';

const ARTIFACT_DIR = path.resolve(process.cwd(), 'test-results/academics-app-e2e');
fs.mkdirSync(ARTIFACT_DIR, { recursive: true });

const PROJECT_ID = 'demo-gam-edu';
const AUTH_EMU = 'http://127.0.0.1:9099/identitytoolkit.googleapis.com/v1';
const FS_EMU = `http://127.0.0.1:8080/v1/projects/${PROJECT_ID}/databases/(default)/documents`;
const SCHOOL_ID = 'syn-school-e2e';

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

const PASSWORD = 'TestPass123!';
const DIRECTOR_EMAIL = 'ui-director@syn.test';
const TEACHER_EMAIL = 'ui-teacher@syn.test';
const STUDENT_EMAIL = 'ui-student@syn.test';
const UI_SCHOOL = 'syn-school-ui';

/** Emit a GitHub Actions error annotation (readable without log access) then rethrow, so a failing step is always identifiable. */
const DIAG: string[] = [];
function attachDiagnostics(page: Page) {
  page.on('console', (m) => { if (m.type() === 'error') DIAG.push('console:' + m.text().slice(0, 220)); });
  page.on('response', (r) => { if (r.status() >= 400) DIAG.push(`http${r.status()}:${r.url().slice(0, 140)}`); });
  page.on('requestfailed', (r) => { if (!/_next\/static|Listen\/channel/.test(r.url())) DIAG.push('reqfailed:' + r.url().slice(0, 140)); });
  page.on('pageerror', (e) => DIAG.push('pageerror:' + String(e.message).slice(0, 200)));
}

async function step<T>(name: string, fn: () => Promise<T>, page?: Page): Promise<T> {
  try {
    return await fn();
  } catch (e: any) {
    if (page) {
      const txt = await page.evaluate(() => (document.querySelector('main')?.textContent || '').replace(/\s+/g, ' ').slice(0, 1200) + ' || TOASTLOG: ' + ((window as any).__toastLog || []).join(' / ').slice(0, 600) + ' || TOASTS: ' + Array.from(document.querySelectorAll('[role="status"],[data-state="open"][role="alert"],li[data-state="open"]')).map((e) => (e as HTMLElement).innerText).join(' / ').slice(0, 500)).catch(() => '(page text unavailable)');
      console.log(`::error title=ACAD-14 page state at failure of ${name}::${page.url()} :: ${txt}`);
      console.log(`::error title=ACAD-14 diagnostics for ${name}::${DIAG.filter((d) => !/^reqfailed:/.test(d)).slice(-20).join(' ## ').replace(/[\r\n]+/g, ' ')}`);
    }
    const msg = String(e?.message || e).split('\n').slice(0, 4).join(' | ').slice(0, 400);
    console.log(`::error title=ACAD-14 step failed: ${name}::${msg}`);
    throw e;
  }
}

/**
 * Real sign-in through the application's own login modal. FAILS when the login entry control or the form fields are
 * missing, when authentication fails, or when the authenticated dashboard is not reached.
 */
async function loginThroughUi(page: Page, email: string, password: string) {
  attachDiagnostics(page);
  await step('open login', async () => {
    await page.goto('/', { waitUntil: 'networkidle' });
    const entry = page.getByText('School Portal Sign In').last();
    await expect(entry, 'login entry control is missing').toBeVisible();
    await entry.click();
    await expect(page.locator('#login-email'), 'login email field missing').toBeVisible({ timeout: 15_000 });
    await expect(page.locator('#login-password'), 'login password field missing').toBeVisible({ timeout: 15_000 });
  });
  await step('submit credentials and reach dashboard', async () => {
    await page.locator('#login-email').fill(email);
    await page.locator('#login-password').fill(password);
    await page.getByRole('button', { name: /Sign In to Dashboard/i }).click();
    await page.waitForURL(/\/dashboard/, { timeout: 40_000 });
    await expect(page.locator('main'), 'authenticated dashboard shell not rendered').toBeVisible({ timeout: 40_000 });
    await expect(page.locator('#login-email'), 'login form still present after sign-in').toHaveCount(0);
  });
}

function fv(v: any): any {
  if (v === null || v === undefined) return { nullValue: null };
  if (typeof v === 'string') return { stringValue: v };
  if (typeof v === 'boolean') return { booleanValue: v };
  if (typeof v === 'number') return Number.isInteger(v) ? { integerValue: String(v) } : { doubleValue: v };
  if (Array.isArray(v)) return { arrayValue: { values: v.map(fv) } };
  return { mapValue: { fields: Object.fromEntries(Object.entries(v).map(([k, x]) => [k, fv(x)])) } };
}
async function seed(docPath: string, data: Record<string, any>) {
  const res = await fsWrite(docPath, Object.fromEntries(Object.entries(data).map(([k, v]) => [k, fv(v)])));
  expect(res.status, `seed ${docPath}`).toBe(200);
}

/** Synthetic school with two pupils. Expected End-of-Term totals at 30/70: Ama 50%*30 + 80%*70 = 15 + 56 = 71; Kofi 100%*30 + 50%*70 = 30 + 35 = 65. */
async function seedUiSchool() {
  const director = await createAndSignInEmulatorUser(DIRECTOR_EMAIL, PASSWORD);
  const teacher = await createAndSignInEmulatorUser(TEACHER_EMAIL, PASSWORD);
  const student = await createAndSignInEmulatorUser(STUDENT_EMAIL, PASSWORD);
  for (const [acct, role, email] of [[director, 'Director', DIRECTOR_EMAIL], [teacher, 'Teacher', TEACHER_EMAIL], [student, 'Student', STUDENT_EMAIL]] as const) {
    await seed(`users/${acct.uid}`, { uid: acct.uid, role, schoolId: UI_SCHOOL, email, firstName: role, lastName: 'E2E' });
    if (role !== 'Student') await seed(`staff/${acct.uid}`, { uid: acct.uid, role, schoolId: UI_SCHOOL, email, isActive: true, firstName: role, lastName: 'E2E' });
  }
  await seed(`schools/${UI_SCHOOL}`, { name: 'Synthetic E2E Academy', isSetupComplete: true, plan: 'Premium', academicYear: '2026-2027', term: 'First Term', activeAcademicYear: '2026-2027', activeTerm: 'First Term', caWeight: 30, examWeight: 70 });
  await seed(`schoolSettings/${UI_SCHOOL}`, { schoolId: UI_SCHOOL, academicYear: '2026-2027', term: 'First Term', caWeight: 30, examWeight: 70, academicConfigVersion: 1, allowBonusMarks: false, termStartDate: '2026-09-07', termEndDate: '2026-12-18' });
  await seed('classes/cls_ui', { schoolId: UI_SCHOOL, name: 'Basic 4A', teacherId: teacher.uid });
  await seed('subjects/sub_math', { schoolId: UI_SCHOOL, name: 'Mathematics' });
  const pupils = [
    { id: 'stu_ui_1', first: 'Ama', last: 'Mensah', ca: 10, caMax: 20, exam: 80 },
    { id: 'stu_ui_2', first: 'Kofi', last: 'Boateng', ca: 20, caMax: 20, exam: 50 },
  ];
  for (const p of pupils) {
    await seed(`students/${p.id}`, { uid: p.id, studentId: p.id, schoolId: UI_SCHOOL, classId: 'cls_ui', firstName: p.first, lastName: p.last, status: 'Active' });
    const base = { schoolId: UI_SCHOOL, classId: 'cls_ui', studentId: p.id, studentName: `${p.first} ${p.last}`, subjectId: 'sub_math', subjectName: 'Mathematics', teacherId: teacher.uid, academicYear: '2026-2027', term: 'First Term', termId: '2026-2027_T1', status: 'recorded' };
    await seed(`assessments/ui_ca_${p.id}`, { ...base, assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: p.ca, maxScore: p.caMax });
    await seed(`assessments/ui_exam_${p.id}`, { ...base, assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: p.exam, maxScore: 100 });
  }
  return { director, teacher, student };
}

async function chooseOption(page: Page, triggerText: RegExp, optionText: RegExp) {
  const trigger = page.getByRole('combobox').filter({ hasText: triggerText }).first();
  await expect(trigger, `select control ${triggerText} missing`).toBeVisible({ timeout: 30_000 });
  await trigger.click();
  const opt = page.getByRole('option', { name: optionText }).first();
  await expect(opt, `option ${optionText} missing`).toBeVisible({ timeout: 30_000 });
  await opt.click();
}

async function createAndSignInEmulatorUser(email: string, password: string): Promise<{ uid: string; idToken: string }> {
  const res = await fetch(`${AUTH_EMU}/accounts:signUp?key=fake-api-key`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ email, password, returnSecureToken: true }),
  });
  if (!res.ok) {
    const signIn = await fetch(`${AUTH_EMU}/accounts:signInWithPassword?key=fake-api-key`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email, password, returnSecureToken: true }),
    });
    const j: any = await signIn.json();
    return { uid: j.localId, idToken: j.idToken };
  }
  const j: any = await res.json();
  return { uid: j.localId, idToken: j.idToken };
}

async function fsWrite(docPath: string, fields: Record<string, any>, token = 'owner') {
  return fetch(`${FS_EMU}/${docPath}`, {
    method: 'PATCH',
    headers: {
      'Content-Type': 'application/json',
      Authorization: `Bearer ${token}`,
    },
    body: JSON.stringify({ fields }),
  });
}

async function fsRead(docPath: string, token: string) {
  return fetch(`${FS_EMU}/${docPath}`, {
    headers: { Authorization: `Bearer ${token}` },
  });
}

test.describe('Actual Next.js Application + Authenticated Firebase Emulator Acceptance', () => {
  test('Authenticated Auth & Firestore emulator workflows: assessment validation, bonus policy, revisions, archives & role isolation', async () => {
    // 1. Create & authenticate real Firebase Auth Emulator accounts for all 4 roles
    const director = await createAndSignInEmulatorUser('director-e2e@syn.test', 'TestPass123!');
    const teacher = await createAndSignInEmulatorUser('teacher-e2e@syn.test', 'TestPass123!');
    const student = await createAndSignInEmulatorUser('student-e2e@syn.test', 'TestPass123!');
    const parent = await createAndSignInEmulatorUser('parent-e2e@syn.test', 'TestPass123!');

    // 2. Seed synthetic school, roles, period config, and preserved archive via emulator admin
    for (const [acct, role] of [
      [director, 'Director'],
      [teacher, 'Teacher'],
      [student, 'Student'],
      [parent, 'Parent'],
    ] as const) {
      const r1 = await fsWrite(`users/${acct.uid}`, {
        uid: { stringValue: acct.uid },
        role: { stringValue: role },
        schoolId: { stringValue: SCHOOL_ID },
      });
      expect(r1.status).toBe(200);
      if (role === 'Director' || role === 'Teacher') {
        await fsWrite(`staff/${acct.uid}`, {
          uid: { stringValue: acct.uid },
          role: { stringValue: role },
          schoolId: { stringValue: SCHOOL_ID },
          isActive: { booleanValue: true },
        });
      }
    }

    await fsWrite(`schoolSettings/${SCHOOL_ID}`, {
      schoolId: { stringValue: SCHOOL_ID },
      caWeight: { integerValue: '30' },
      examWeight: { integerValue: '70' },
      allowBonusMarks: { booleanValue: false },
    });

    await fsWrite(`academicPeriodConfigs/${SCHOOL_ID}__2025-2026_T1`, {
      schoolId: { stringValue: SCHOOL_ID },
      termId: { stringValue: '2025-2026_T1' },
      state: { stringValue: 'historical_locked' },
      configVersion: { integerValue: '1' },
    });

    await fsWrite(`report-cards/rc_e2e_1`, {
      schoolId: { stringValue: SCHOOL_ID },
      studentId: { stringValue: student.uid },
      status: { stringValue: 'Published' },
      overallTotal: { integerValue: '79' },
      caWeight: { integerValue: '50' },
      examWeight: { integerValue: '50' },
    });

    await fsWrite(`term_report_cards_archive/arch_e2e_1`, {
      schoolId: { stringValue: SCHOOL_ID },
      studentId: { stringValue: student.uid },
      termId: { stringValue: '2025-2026_T1' },
      overallTotal: { integerValue: '78' },
      archivedReason: { stringValue: 'Verified script remarking' },
    });

    // 3. Teacher valid assessment write persists; negative & self-authorised bonus (ACAD-22) DENIED
    const validMark = await fsWrite(
      'assessments/a_e2e_valid',
      {
        schoolId: { stringValue: SCHOOL_ID },
        studentId: { stringValue: student.uid },
        classId: { stringValue: 'cls_4a' },
        subjectId: { stringValue: 'math' },
        score: { integerValue: '57' },
        maxScore: { integerValue: '100' },
        status: { stringValue: 'recorded' },
      },
      teacher.idToken
    );
    expect(validMark.status).toBe(200);

    const negMark = await fsWrite(
      'assessments/a_e2e_neg',
      {
        schoolId: { stringValue: SCHOOL_ID },
        studentId: { stringValue: student.uid },
        score: { integerValue: '-5' },
        maxScore: { integerValue: '100' },
        status: { stringValue: 'recorded' },
      },
      teacher.idToken
    );
    expect(negMark.status).toBe(403);

    const spoofedBonus = await fsWrite(
      'assessments/a_e2e_spoof_bonus',
      {
        schoolId: { stringValue: SCHOOL_ID },
        studentId: { stringValue: student.uid },
        score: { integerValue: '110' },
        maxScore: { integerValue: '100' },
        allowBonusMarks: { booleanValue: true },
        status: { stringValue: 'recorded' },
      },
      teacher.idToken
    );
    expect(spoofedBonus.status).toBe(403);

    // 4. Director creates immutable Published report-card revision; Teacher DENIED
    const dirRev = await fsWrite(
      'report-cards/rc_e2e_1/revisions/rev_1',
      {
        schoolId: { stringValue: SCHOOL_ID },
        correctionReason: { stringValue: 'Verified mathematics script remark' },
        previousOverallTotal: { integerValue: '79' },
      },
      director.idToken
    );
    expect(dirRev.status).toBe(200);

    const teacherRev = await fsWrite(
      'report-cards/rc_e2e_1/revisions/rev_2',
      {
        schoolId: { stringValue: SCHOOL_ID },
        correctionReason: { stringValue: 'Unauthorised teacher edit' },
      },
      teacher.idToken
    );
    expect(teacherRev.status).toBe(403);

    // 5. Director retrieves preserved frozen archive (ACAD-13); Student/Teacher DENIED
    const dirArch = await fsRead('term_report_cards_archive/arch_e2e_1', director.idToken);
    expect(dirArch.status).toBe(200);
    const archJson: any = await dirArch.json();
    expect(archJson.fields?.overallTotal?.integerValue).toBe('78');

    const stuArch = await fsRead('term_report_cards_archive/arch_e2e_1', student.idToken);
    expect(stuArch.status).toBe(403);
    const teacherArch = await fsRead('term_report_cards_archive/arch_e2e_1', teacher.idToken);
    expect(teacherArch.status).toBe(403);

    // 6. Student & Parent denied from writing assessments or schoolSettings
    const stuWrite = await fsWrite(
      'assessments/a_e2e_stu_write',
      {
        schoolId: { stringValue: SCHOOL_ID },
        studentId: { stringValue: student.uid },
        score: { integerValue: '100' },
        maxScore: { integerValue: '100' },
        status: { stringValue: 'recorded' },
      },
      student.idToken
    );
    expect(stuWrite.status).toBe(403);

    const parentSettingsWrite = await fsWrite(
      `schoolSettings/${SCHOOL_ID}`,
      { allowBonusMarks: { booleanValue: true } },
      parent.idToken
    );
    expect(parentSettingsWrite.status).toBe(403);
  });

  test.beforeAll(async () => {
    await seedUiSchool();
    await seed('term_report_cards_archive/arch_ui_1', { schoolId: UI_SCHOOL, studentId: 'stu_ui_1', termId: '2026-2027_T1', overallTotal: 70, archivedReason: 'Verified script remarking' });
  });

  async function openReportCard(page: Page) {
    await page.goto('/dashboard/report-cards', { waitUntil: 'domcontentloaded' });
    await chooseOption(page, /Select Class/i, /Basic 4A/);
    await chooseOption(page, /Choose Student/i, /Ama Mensah/);
    const compile = page.getByRole('button', { name: /^Compile/ }).first();
    await expect(compile, 'Compile control unavailable').toBeEnabled({ timeout: 30_000 });
    await compile.click();
  }

  test('SIGNED-IN Master Sheet: generate analytics through the UI, then download the real CSV and compare with the synthetic records', async ({ page }) => {
    test.setTimeout(200_000);
    const pageErrors: string[] = [];
    const masterSheetConsoleErrors: string[] = [];
    page.on('pageerror', (err) => pageErrors.push(err.message));
    page.on('console', (msg) => {
      if (msg.type() === 'error') {
        masterSheetConsoleErrors.push(msg.text());
      }
    });
    await loginThroughUi(page, DIRECTOR_EMAIL, PASSWORD);
    masterSheetConsoleErrors.length = 0; // scope console-error audit strictly to the Master Sheet workflow
    await step('open Master Sheet and generate', async () => {
      await page.goto('/dashboard/reports/academics', { waitUntil: 'domcontentloaded' });
      await chooseOption(page, /Choose a Class/i, /Basic 4A/);
      const gen = page.getByRole('button', { name: /Generate Analytics/i });
      await expect(gen, 'Generate Analytics control unavailable').toBeEnabled({ timeout: 30_000 });
      await gen.click();
      await expect(page.getByText('Ama Mensah').first(), 'pupil not shown in Master Sheet').toBeVisible({ timeout: 45_000 });
      await expect(page.getByText('Academic Data Retrieval Failed'), 'Master Sheet reported a data retrieval failure').toHaveCount(0);
    }, page);
    const csv = await step('download CSV', async () => {
      const listTab = page.getByRole('button', { name: /Master List/i }).first();
      await expect(listTab, 'Master List view control unavailable').toBeVisible({ timeout: 30_000 });
      await listTab.click();
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'workflow-master-sheet-compiled.png'), fullPage: true });
      const exportBtn = page.getByRole('button', { name: /Export Excel \/ CSV/i });
      await expect(exportBtn, 'CSV export control unavailable').toBeVisible({ timeout: 30_000 });
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 30_000 }), exportBtn.click()]);
      expect(download.suggestedFilename()).toMatch(/\.csv$/i);
      const target = path.join(ARTIFACT_DIR, 'master-sheet-export.csv');
      await download.saveAs(target);
      return fs.readFileSync(target, 'utf8');
    }, page);
    await step('CSV figures equal the synthetic records', async () => {
      const rows = csv.split(/\r?\n/).filter((l) => l.trim().length > 0);
      const ama = rows.find((r) => /Mensah/.test(r));
      const kofi = rows.find((r) => /Boateng/.test(r));
      expect(ama, 'Ama row missing in CSV:\n' + csv.slice(0, 600)).toBeTruthy();
      expect(kofi, 'Kofi row missing in CSV').toBeTruthy();
      const nums = (r: string) => r.split(',').map((c) => Number(c.replace(/"/g, ''))).filter((n) => Number.isFinite(n));
      expect(nums(ama!)).toEqual(expect.arrayContaining([71, 15, 56]));
      expect(nums(kofi!)).toEqual(expect.arrayContaining([65, 30, 35]));
      expect(rows.indexOf(ama!)).toBeLessThan(rows.indexOf(kofi!));   // 71 ranks above 65
    });
    const permissionOrQueryErrors = masterSheetConsoleErrors.filter((m) =>
      /permission[- ]denied|missing or insufficient permissions|useOnceQuery failed for/i.test(m)
    );
    expect(
      permissionOrQueryErrors,
      'Master Sheet produced unexpected permission-denied or query errors: ' + permissionOrQueryErrors.join(' | ')
    ).toEqual([]);
    expect(pageErrors, 'uncaught page errors: ' + pageErrors.join('; ')).toEqual([]);
  });

  test('SIGNED-IN Report Card: compile through the UI, see the expected total, open Version History, and download the real PDF', async ({ page }) => {
    test.setTimeout(200_000);
    await loginThroughUi(page, DIRECTOR_EMAIL, PASSWORD);
    await step('compile report card', async () => {
      await openReportCard(page);
      await expect(page.getByRole('button', { name: /Download PDF/i }), 'compiled report card controls did not appear').toBeVisible({ timeout: 45_000 });
      // the print area is intentionally display:none (capture host), so assert attachment and content, not visibility
      await expect(page.locator('#print-area .print-page-break').first(), 'report card template not rendered').toBeAttached({ timeout: 30_000 });
      await expect(page.locator('#print-area .print-page-break').first()).toContainText('71');
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'workflow-report-card-compiled.png'), fullPage: true });
    }, page);
    await step('Version History (authorised role, archive retrieved)', async () => {
      const vh = page.getByRole('button', { name: /Version History/i });
      await expect(vh, 'Version History control unavailable to the Director').toBeVisible({ timeout: 30_000 });
      await vh.click();
      const dialog = page.getByRole('dialog', { name: /Version History/i });
      await expect(dialog).toBeVisible();
      await expect(dialog, 'Version History still loading').not.toContainText(/Loading|Retrieving/i, { timeout: 20_000 });
      await page.waitForTimeout(1500);
      await expect(dialog.getByText(/Access Denied|Permission denied|Temporary Retrieval Failure/i), 'archive/revision retrieval reported an error').toHaveCount(0);
      await page.screenshot({ path: path.join(ARTIFACT_DIR, 'workflow-version-history-dialog.png'), fullPage: true });
      await dialog.getByRole('button', { name: /^Close$/ }).click();
      await expect(dialog, 'Version History dialog did not close').toBeHidden();
    });
    await step('download PDF', async () => {
      const btn = page.getByRole('button', { name: /Download PDF/i });
      await expect(btn, 'PDF control unavailable').toBeEnabled({ timeout: 30_000 });
      await page.evaluate(() => {
        (window as any).__toastLog = [];
        new MutationObserver((ms) => ms.forEach((m) => m.addedNodes.forEach((n) => { const t = (n as HTMLElement).innerText; if (t && t.trim()) (window as any).__toastLog.push(t.trim().slice(0, 160)); }))).observe(document.body, { childList: true, subtree: true });
      });
      const t0 = Date.now();
      const [download] = await Promise.all([page.waitForEvent('download', { timeout: 120_000 }), btn.click()]);
      const pdfMs = Date.now() - t0;
      console.log(`::notice title=ACAD-14 PDF generation time::${pdfMs} ms for one report card`);
      // the longer wait above is only a diagnostic ceiling: one card must export within the performance budget
      expect(pdfMs, 'PDF export exceeded the 40 s performance budget for a single report card').toBeLessThan(40_000);
      expect(download.suggestedFilename()).toMatch(/\.pdf$/i);
      const target = path.join(ARTIFACT_DIR, 'report-card.pdf');
      await download.saveAs(target);
      const bytes = fs.readFileSync(target);
      expect(bytes.subarray(0, 5).toString('latin1'), 'not a PDF').toBe('%PDF-');
      expect(bytes.length, 'PDF suspiciously small').toBeGreaterThan(10_000);
      expect((bytes.toString('latin1').match(/\/Type\s*\/Page[^s]/g) || []).length, 'PDF has no pages').toBeGreaterThan(0);
    }, page);
  });

  test('SIGNED-IN role enforcement in the UI: a Student cannot use the Master Sheet and a Teacher is not offered Version History', async ({ page, browser }) => {
    test.setTimeout(200_000);
    await loginThroughUi(page, STUDENT_EMAIL, PASSWORD);
    await step('student blocked from Master Sheet', async () => {
      await page.goto('/dashboard/reports/academics', { waitUntil: 'domcontentloaded' });
      await page.waitForURL((u) => !u.pathname.startsWith('/dashboard/reports/academics'), { timeout: 30_000 });
      await expect(page.getByRole('button', { name: /Export Excel \/ CSV/i })).toHaveCount(0);
    });
    const ctx = await browser.newContext();
    const tpage = await ctx.newPage();
    await loginThroughUi(tpage, TEACHER_EMAIL, PASSWORD);
    await step('teacher has no Version History', async () => {
      await openReportCard(tpage);
      await expect(tpage.getByRole('button', { name: /Download PDF/i }), 'teacher compiled report card controls did not appear').toBeVisible({ timeout: 45_000 });
      await expect(tpage.getByRole('button', { name: /Version History/i })).toHaveCount(0);
    });
    await ctx.close();
  });

  for (const vp of VIEWPORTS) {
    test(`Signed-in Next.js browser session & academic routes render without 500s, uncaught errors, or overflow (${vp.name})`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // ACAD-14: genuine sign-in is REQUIRED (the helper throws when controls are missing, auth fails or the dashboard is not reached).
      await loginThroughUi(page, DIRECTOR_EMAIL, PASSWORD);

      for (const route of ROUTES) {
        const res = await page.goto(route.path, { waitUntil: 'domcontentloaded' });
        expect(res, `Response missing for ${route.path}`).not.toBeNull();
        expect(res!.status(), `HTTP 5xx on ${route.path}`).toBeLessThan(500);
        await page.waitForTimeout(500);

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
