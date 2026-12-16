/**
 * Firestore Emulator Rules Verification — Academic Integrity Phase 2 (Checkpoint 3).
 *
 * Covers:
 * - H4 / ACAD-03: `academicPeriodConfigs` (Director/Owner/Admin only, tenant-scoped, `historical_locked` immutable, delete forbidden)
 * - H2 / H4: `academicPeriodConfigs/{id}/revisions/{revId}` (append-only, immutable, delete forbidden)
 * - ACAD-13: `term_report_cards_archive` (confidential, read-only for same-school Director/Owner/Admin, all client writes blocked)
 * - ACAD-09: `report-cards/{id}/revisions/{revId}` (immutable published revision subcollection, mandatory correctionReason)
 * - H8: `academic_report_snapshots` (archived snapshots cannot be overwritten or deleted by clients)
 * - ACAD-08: `assessments` payload validation (rejects negative scores, non-positive maxScore, invalid status)
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, updateDoc, deleteDoc } from 'firebase/firestore';
import { createEnv, readRules, SCHOOL_A, SCHOOL_B } from './helpers';

let env: RulesTestEnvironment;

const seed = (path: string, data: Record<string, any>) =>
  env.withSecurityRulesDisabled(async (ctx: any) => {
    await setDoc(doc(ctx.firestore(), path), data);
  });

const dbFor = (uid: string) =>
  env.authenticatedContext(uid, { email: `${uid}@test.example` }).firestore();

beforeAll(async () => {
  env = await createEnv('demo-gam-edu-academic-integrity', { firestore: readRules('firestore.rules') });
});

afterAll(async () => {
  await env?.cleanup();
});

beforeEach(async () => {
  await env.clearFirestore();
  const actors = [
    ['dir-a', 'Director', SCHOOL_A],
    ['admin-a', 'Administrator', SCHOOL_A],
    ['teacher-a', 'Teacher', SCHOOL_A],
    ['accountant-a', 'Accountant', SCHOOL_A],
    ['bursar-a', 'Bursar', SCHOOL_A],
    ['cashier-a', 'Cashier', SCHOOL_A],
    ['parent-a', 'Parent', SCHOOL_A],
    ['student-a', 'Student', SCHOOL_A],
    ['dir-b', 'Director', SCHOOL_B],
    ['admin-b', 'Administrator', SCHOOL_B],
  ] as const;

  for (const [uid, role, schoolId] of actors) {
    await seed(`users/${uid}`, { uid, role, schoolId });
    await seed(`staff/${uid}`, { uid, role, schoolId, isActive: true });
  }
});

describe('H4 / ACAD-03 — academicPeriodConfigs & revisions immutability', () => {
  const cfgId = `${SCHOOL_A}__2026-2027_T1`;

  it('allows same-school Director/Admin to create/update draft config, blocks Teachers/Parents/Cross-School, and locks historical_locked', async () => {
    const payload = {
      schoolId: SCHOOL_A,
      academicYear: '2026-2027',
      term: 'First Term',
      termId: '2026-2027_T1',
      configVersion: 1,
      state: 'draft',
    };

    // Teacher, Parent, and Cross-school Director cannot create
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'academicPeriodConfigs', cfgId), payload));
    await assertFails(setDoc(doc(dbFor('parent-a'), 'academicPeriodConfigs', cfgId), payload));
    await assertFails(setDoc(doc(dbFor('dir-b'), 'academicPeriodConfigs', cfgId), payload));

    // Same-school Director creates draft
    await assertSucceeds(setDoc(doc(dbFor('dir-a'), 'academicPeriodConfigs', cfgId), payload));

    // Same-school Teacher can read, cross-school Director cannot
    await assertSucceeds(getDoc(doc(dbFor('teacher-a'), 'academicPeriodConfigs', cfgId)));
    await assertFails(getDoc(doc(dbFor('dir-b'), 'academicPeriodConfigs', cfgId)));

    // Director locks the period config
    await assertSucceeds(updateDoc(doc(dbFor('dir-a'), 'academicPeriodConfigs', cfgId), { state: 'historical_locked' }));

    // Once historical_locked, even Director & Admin cannot mutate or delete it
    await assertFails(updateDoc(doc(dbFor('dir-a'), 'academicPeriodConfigs', cfgId), { state: 'draft' }));
    await assertFails(updateDoc(doc(dbFor('admin-a'), 'academicPeriodConfigs', cfgId), { configVersion: 2 }));
    await assertFails(deleteDoc(doc(dbFor('dir-a'), 'academicPeriodConfigs', cfgId)));
  });

  it('enforces append-only immutable revisions under academicPeriodConfigs/{id}/revisions/{revId}', async () => {
    const revPath = `academicPeriodConfigs/${cfgId}/revisions/rev_1`;
    const revPayload = { schoolId: SCHOOL_A, configVersion: 1, state: 'historical_locked' };

    await assertFails(setDoc(doc(dbFor('teacher-a'), revPath), revPayload));
    await assertSucceeds(setDoc(doc(dbFor('dir-a'), revPath), revPayload));
    await assertFails(updateDoc(doc(dbFor('dir-a'), revPath), { configVersion: 99 }));
    await assertFails(deleteDoc(doc(dbFor('dir-a'), revPath)));
  });
});

describe('ACAD-13 — term_report_cards_archive confidentiality & immutability', () => {
  const archId = `archive_${SCHOOL_A}_st1_2026_T1`;

  beforeEach(async () => {
    await seed(`term_report_cards_archive/${archId}`, {
      schoolId: SCHOOL_A,
      studentId: 'st1',
      termId: '2026-2027_T1',
      overallTotal: 420,
    });
  });

  it('permits read only by same-school Director/Admin and denies Teachers, Parents, Cross-School, and ALL client writes', async () => {
    await assertSucceeds(getDoc(doc(dbFor('dir-a'), 'term_report_cards_archive', archId)));
    await assertSucceeds(getDoc(doc(dbFor('admin-a'), 'term_report_cards_archive', archId)));

    await assertFails(getDoc(doc(dbFor('teacher-a'), 'term_report_cards_archive', archId)));
    await assertFails(getDoc(doc(dbFor('parent-a'), 'term_report_cards_archive', archId)));
    await assertFails(getDoc(doc(dbFor('dir-b'), 'term_report_cards_archive', archId)));

    // Client writes/deletes always denied (server Admin SDK only)
    await assertFails(setDoc(doc(dbFor('dir-a'), 'term_report_cards_archive', 'new_arch'), { schoolId: SCHOOL_A }));
    await assertFails(updateDoc(doc(dbFor('dir-a'), 'term_report_cards_archive', archId), { overallTotal: 999 }));
    await assertFails(deleteDoc(doc(dbFor('dir-a'), 'term_report_cards_archive', archId)));
  });
});

describe('ACAD-09 — report-cards/{id}/revisions/{revId} immutability & mandatory reason', () => {
  const cardId = 'rc_a_1';

  beforeEach(async () => {
    await seed(`report-cards/${cardId}`, {
      schoolId: SCHOOL_A,
      studentId: 'st1',
      status: 'Published',
      overallAverage: 82,
    });
  });

  it('requires non-empty correctionReason on create and blocks update/delete', async () => {
    const revPath = `report-cards/${cardId}/revisions/rev_1`;
    await assertFails(setDoc(doc(dbFor('admin-a'), revPath), { schoolId: SCHOOL_A, correctionReason: '' }));
    await assertFails(setDoc(doc(dbFor('teacher-a'), revPath), { schoolId: SCHOOL_A, correctionReason: 'Fix typo' }));
    await assertSucceeds(setDoc(doc(dbFor('admin-a'), revPath), { schoolId: SCHOOL_A, correctionReason: 'Corrected Science CA' }));
    await assertFails(updateDoc(doc(dbFor('admin-a'), revPath), { correctionReason: 'Tampered' }));
    await assertFails(deleteDoc(doc(dbFor('dir-a'), revPath)));
  });
});

describe('H8 — archived academic_report_snapshots cannot be overwritten or deleted by clients', () => {
  const snapId = `${SCHOOL_A}__2025-2026_T3__cls1`;

  beforeEach(async () => {
    await seed(`academic_report_snapshots/${snapId}`, {
      schoolId: SCHOOL_A,
      classId: 'cls1',
      isArchived: true,
      caWeight: 50,
      examWeight: 50,
    });
  });

  it('blocks update and delete of archived snapshots even by Director/Admin', async () => {
    await assertFails(updateDoc(doc(dbFor('dir-a'), 'academic_report_snapshots', snapId), { caWeight: 30, examWeight: 70 }));
    await assertFails(deleteDoc(doc(dbFor('dir-a'), 'academic_report_snapshots', snapId)));
  });
});

describe('ACAD-08 — assessments authoritative payload validation', () => {
  it('allows valid recorded assessment and rejects negative scores, maxScore <= 0, and invalid status', async () => {
    const valid = {
      schoolId: SCHOOL_A,
      classId: 'cls1',
      subjectId: 'math',
      studentId: 'st1',
      score: 18,
      maxScore: 20,
      status: 'recorded',
    };
    await assertSucceeds(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_valid'), valid));
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_neg'), { ...valid, score: -5 }));
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_zero_max'), { ...valid, maxScore: 0 }));
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_bad_status'), { ...valid, status: 'forged' }));
    // ACAD-08 / ACAD-22 strengthened rules:
    // 1. Writer cannot self-authorise bonus marks on the assessment doc or spoof server freshness stamps.
    // 2. Non-academic finance roles (Accountant, Bursar, Cashier), Teacher, Parent, Student, and other-school Admin
    //    are ALL denied from modifying schoolSettings.allowBonusMarks, while Accountant retains unrelated settings access.
    // 3. Director & academic Administrator CAN modify schoolSettings.allowBonusMarks through the actual security boundary.
    // 4. Cross-school policy reference is rejected even when School B enables bonus marks.
    await seed(`schoolSettings/${SCHOOL_A}`, { schoolId: SCHOOL_A, allowBonusMarks: false, academicConfigVersion: 1 });
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_over_max'), { ...valid, score: 25, maxScore: 20 }));
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_spoofed_bonus'), { ...valid, score: 25, maxScore: 20, allowBonusMarks: true }));
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_spoofed_freshness'), { ...valid, markVersion: 999 }));
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'classAverages', `${SCHOOL_A}__2026-2027_T1__cls1`), { schoolId: SCHOOL_A, markVersion: 999 }));

    // Role matrix on schoolSettings.allowBonusMarks through the real security boundary:
    await assertFails(updateDoc(doc(dbFor('teacher-a'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true }));
    await assertFails(updateDoc(doc(dbFor('accountant-a'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true }));
    await assertFails(updateDoc(doc(dbFor('bursar-a'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true }));
    await assertFails(updateDoc(doc(dbFor('cashier-a'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true }));
    await assertFails(updateDoc(doc(dbFor('parent-a'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true }));
    await assertFails(updateDoc(doc(dbFor('student-a'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true }));
    await assertFails(updateDoc(doc(dbFor('admin-b'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true }));
    // Finance role preserves legitimate access to unrelated non-protected settings:
    await assertSucceeds(updateDoc(doc(dbFor('accountant-a'), 'schoolSettings', SCHOOL_A), { smsSenderId: 'GAMEDU' }));

    // Cross-school bonus policy rejected:
    await seed(`schoolSettings/${SCHOOL_B}`, { schoolId: SCHOOL_B, allowBonusMarks: true });
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_cross_school_bonus'), { ...valid, schoolId: SCHOOL_B, score: 25, maxScore: 20 }));

    // Authorised academic Administrator & Director enable allowBonusMarks through the REAL security boundary (not seed):
    await assertSucceeds(updateDoc(doc(dbFor('admin-a'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true, academicConfigVersion: 2 }));
    await assertSucceeds(updateDoc(doc(dbFor('dir-a'), 'schoolSettings', SCHOOL_A), { allowBonusMarks: true, academicConfigVersion: 3 }));
    await assertSucceeds(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_authoritative_bonus_ok'), { ...valid, score: 25, maxScore: 20 }));
    await assertFails(setDoc(doc(dbFor('teacher-a'), 'assessments', 'a_no_school'), { ...valid, schoolId: '' }));
  });
});
