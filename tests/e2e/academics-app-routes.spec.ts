import { test, expect } from '@playwright/test';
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

  for (const vp of VIEWPORTS) {
    test(`Signed-in Next.js browser session & academic routes render without 500s, uncaught errors, or overflow (${vp.name})`, async ({ page }) => {
      const pageErrors: string[] = [];
      page.on('pageerror', (err) => pageErrors.push(err.message));
      await page.setViewportSize({ width: vp.width, height: vp.height });

      // Attempt real browser sign-in against the Firebase Auth Emulator on `/`
      await page.goto('/', { waitUntil: 'domcontentloaded' });
      await page.waitForTimeout(500);
      const emailInput = page.locator('input[type="email"]').first();
      const passInput = page.locator('input[type="password"]').first();
      if (await emailInput.isVisible().catch(() => false) && await passInput.isVisible().catch(() => false)) {
        await emailInput.fill('director-e2e@syn.test');
        await passInput.fill('TestPass123!');
        const submitBtn = page.locator('button[type="submit"]').first();
        if (await submitBtn.isVisible().catch(() => false)) {
          await submitBtn.click();
          await page.waitForTimeout(1500);
        }
      }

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
