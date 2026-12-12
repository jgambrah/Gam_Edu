/**
 * BILL-33 — Academic vs. Financial Term Separation Regression Suite.
 *
 * Guarantees that academic term unlocking (`requestTermUnlock`, served via `/api/terms/unlock`)
 * NEVER reopens archived `financialRecords` — even when called directly with a canonical
 * closed-term ID and `updateRawRecords: true` — while preserving legitimate academic unlocking,
 * school scoping, rollover reconciliation, and source ↔ compiled `functions/lib` parity.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { FakeFirestore } from './__tests__/fake-admin-firestore';
import * as srcTermMgmt from '../../functions/src/term-management';
import * as srcRollover from '../../functions/src/financial-rollover';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const libTermMgmt = require('../../functions/lib/term-management.js');
// eslint-disable-next-line @typescript-eslint/no-var-requires
const libRollover = require('../../functions/lib/financial-rollover.js');

function seedBillingAndAcademicScenario() {
  const db = new FakeFirestore();
  const sA = 'syn-school-a';
  const sB = 'syn-school-b';

  db.seed(`schoolSettings/${sA}`, {
    schoolId: sA,
    name: 'Synthetic School A',
    academicYear: '2025-2026',
    term: 'Third Term',
    currentTermId: '2025-2026_T3',
    rolledOverTermIds: ['2025-2026_T2'],
  });

  // Closed T2 archived financial record: GHc 1,000 billed, GHc 400 paid => GHc 600 carried forward
  db.seed('financialRecords/fin-t2-tuition', {
    schoolId: sA,
    studentId: 'stu-1',
    studentName: 'Kofi Mensah',
    type: 'Tuition Fee',
    billedAmount: 1000,
    amountPaid: 400,
    waiverAmount: 0,
    status: 'Unpaid',
    academicYear: '2025-2026',
    term: 'Second Term',
    termId: '2025-2026_T2',
    isArchived: true,
    closedInTermId: '2025-2026_T2',
  });

  // Active T3 Arrears B/F (GHc 600) + T3 Tuition (GHc 800) => Open balance = GHc 1,400
  db.seed('financialRecords/fin-t3-arrears', {
    schoolId: sA,
    studentId: 'stu-1',
    studentName: 'Kofi Mensah',
    type: 'Arrears B/F',
    billedAmount: 600,
    amountPaid: 0,
    waiverAmount: 0,
    status: 'Unpaid',
    academicYear: '2025-2026',
    term: 'Third Term',
    termId: '2025-2026_T3',
    sourceTermId: '2025-2026_T2',
    isArrearsCarryForward: true,
    isArchived: false,
  });

  db.seed('financialRecords/fin-t3-tuition', {
    schoolId: sA,
    studentId: 'stu-1',
    studentName: 'Kofi Mensah',
    type: 'Tuition Fee',
    billedAmount: 800,
    amountPaid: 0,
    waiverAmount: 0,
    status: 'Unpaid',
    academicYear: '2025-2026',
    term: 'Third Term',
    termId: '2025-2026_T3',
    isArchived: false,
  });

  // Archived payment receipt, credit/waiver & audit history (must remain untouched)
  db.seed('financialRecords/fin-t2-tuition/payments/pay-1', {
    schoolId: sA,
    amount: 400,
    method: 'Cash',
    receiptNo: 'RCP-001',
  });
  db.seed('auditLogs/fin-audit-1', {
    schoolId: sA,
    action: 'TERM_ROLLOVER_COMPLETED',
    termId: '2025-2026_T2',
  });

  // Rollover run record so reconcileCorrectedTerm can run
  db.seed(`termRollovers/${sA}__2025-2026_T2__2025-2026_T3`, {
    schoolId: sA,
    fromTermId: '2025-2026_T2',
    toTermId: '2025-2026_T3',
    toAcademicYear: '2025-2026',
    toTerm: 'Third Term',
    status: 'completed',
    planStored: true,
    studentChunks: 1,
    recordChunks: 1,
  });
  db.seed(`termRollovers/${sA}__2025-2026_T2__2025-2026_T3/students/0`, {
    lines: [{ studentId: 'stu-1', studentName: 'Kofi Mensah', classId: 'cls-1', net: 600 }],
  });
  db.seed(`termRollovers/${sA}__2025-2026_T2__2025-2026_T3/records/0`, {
    ids: ['fin-t2-tuition'],
  });

  // Archived academic records for school A (SHOULD be unlocked when updateRawRecords: true)
  db.seed('attendance/att-t2-1', { schoolId: sA, studentId: 'stu-1', isArchived: true, closedInTermId: '2025-2026_T2' });
  db.seed('assessments/asmt-t2-1', { schoolId: sA, studentId: 'stu-1', isArchived: true, closedInTermId: '2025-2026_T2' });
  db.seed('report-cards/rc-t2-1', { schoolId: sA, studentId: 'stu-1', isArchived: true, closedInTermId: '2025-2026_T2' });
  db.seed('behavioral_records/beh-t2-1', { schoolId: sA, studentId: 'stu-1', isArchived: true, closedInTermId: '2025-2026_T2' });

  // Cross-school archived records for school B (MUST NEVER be touched)
  db.seed('assessments/asmt-b-t2-1', { schoolId: sB, studentId: 'stu-b1', isArchived: true, closedInTermId: '2025-2026_T2' });
  db.seed('financialRecords/fin-b-t2-1', {
    schoolId: sB,
    studentId: 'stu-b1',
    billedAmount: 500,
    amountPaid: 0,
    waiverAmount: 0,
    isArchived: true,
    closedInTermId: '2025-2026_T2',
  });

  return { db, sA, sB };
}

function sumOpenBalance(db: FakeFirestore, schoolId: string) {
  let total = 0;
  let openCount = 0;
  let archivedCount = 0;
  for (const [key, val] of db.store.entries()) {
    if (!key.startsWith('financialRecords/') || key.split('/').length !== 2) continue;
    if (val.schoolId !== schoolId) continue;
    if (val.isArchived) {
      archivedCount++;
    } else {
      openCount++;
      total += Number(val.billedAmount || 0) - Number(val.amountPaid || 0) - Number(val.waiverAmount || 0);
    }
  }
  return { total, openCount, archivedCount };
}

describe('BILL-33: Academic term unlock strictly protects archived financialRecords', () => {
  it('source and compiled functions/lib both exclude financialRecords from ACADEMIC_UNLOCK_COLLECTIONS', () => {
    expect(srcTermMgmt.ACADEMIC_UNLOCK_COLLECTIONS).not.toContain('financialRecords');
    expect(libTermMgmt.ACADEMIC_UNLOCK_COLLECTIONS).not.toContain('financialRecords');
    expect([...libTermMgmt.ACADEMIC_UNLOCK_COLLECTIONS]).toEqual([...srcTermMgmt.ACADEMIC_UNLOCK_COLLECTIONS]);
  });

  for (const [label, termMgmt, rollover] of [
    ['functions/src (Next.js server route)', srcTermMgmt, srcRollover],
    ['functions/lib (compiled Cloud Functions)', libTermMgmt, libRollover],
  ] as const) {
    it(`${label}: direct canonical unlock with updateRawRecords=true keeps GHc 1,400 invariant and never touches financialRecords`, async () => {
      const { db, sA, sB } = seedBillingAndAcademicScenario();
      const baseline = sumOpenBalance(db, sA);
      expect(baseline).toEqual({ total: 1400, openCount: 2, archivedCount: 1 });

      const t2FinBefore = JSON.stringify(db.store.get('financialRecords/fin-t2-tuition'));
      const paymentBefore = JSON.stringify(db.store.get('financialRecords/fin-t2-tuition/payments/pay-1'));
      const auditBefore = JSON.stringify(db.store.get('auditLogs/fin-audit-1'));

      // 1. Direct admin API unlock with canonical closed-term ID + updateRawRecords: true
      const res = await termMgmt.requestTermUnlock({
        schoolId: sA,
        termId: '2025-2026_T2',
        requestedDurationHours: 24,
        reason: 'Correcting Science exam score',
        requestedBy: 'School Admin',
        updateRawRecords: true,
        db: db as any,
      });

      expect(res.success).toBe(true);
      // Only the 4 academic docs in school A were updated (NOT financialRecords, NOT school B)
      expect(res.rawRecordsUpdated).toBe(4);
      expect(db.store.get('attendance/att-t2-1')?.isArchived).toBe(false);
      expect(db.store.get('assessments/asmt-t2-1')?.isArchived).toBe(false);
      expect(db.store.get('report-cards/rc-t2-1')?.isArchived).toBe(false);
      expect(db.store.get('behavioral_records/beh-t2-1')?.isArchived).toBe(false);

      // Financial invariant: GHc 1,400 unchanged, archived T2 bill untouched, no Arrears B/F duplication
      expect(sumOpenBalance(db, sA)).toEqual({ total: 1400, openCount: 2, archivedCount: 1 });
      expect(JSON.stringify(db.store.get('financialRecords/fin-t2-tuition'))).toBe(t2FinBefore);
      expect(JSON.stringify(db.store.get('financialRecords/fin-t2-tuition/payments/pay-1'))).toBe(paymentBefore);
      expect(JSON.stringify(db.store.get('auditLogs/fin-audit-1'))).toBe(auditBefore);

      // Cross-school isolation: school B academic & financial records untouched
      expect(db.store.get('assessments/asmt-b-t2-1')?.isArchived).toBe(true);
      expect(db.store.get('financialRecords/fin-b-t2-1')?.isArchived).toBe(true);

      // 2. Repeated unlock call remains safe and preserves GHc 1,400
      const res2 = await termMgmt.requestTermUnlock({
        schoolId: sA,
        termId: '2025-2026_T2',
        requestedDurationHours: 12,
        reason: 'Repeated unlock safety check',
        requestedBy: 'School Admin',
        updateRawRecords: true,
        db: db as any,
      });
      expect(res2.success).toBe(true);
      expect(sumOpenBalance(db, sA)).toEqual({ total: 1400, openCount: 2, archivedCount: 1 });

      // 3. Subsequent reconcileCorrectedTerm remains functional and produces 0 adjustments
      const rec = await rollover.reconcileCorrectedTerm(sA, '2025-2026_T2', 'Auto re-lock', db as any);
      expect(rec).toEqual({ adjustments: 0, netChange: 0 });
      expect(sumOpenBalance(db, sA)).toEqual({ total: 1400, openCount: 2, archivedCount: 1 });
      expect(db.store.get('financialRecords/fin-t2-tuition')?.isArchived).toBe(true);
    });
  }
});
