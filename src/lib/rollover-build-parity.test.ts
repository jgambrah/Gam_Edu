/**
 * Dashboard ↔ Cloud Functions parity for the end-of-term rollover.
 *
 * The dashboard (Next.js route /api/terms/rollover) imports functions/src/financial-rollover.ts directly.
 * The scheduled Cloud Function (enforceTermRolloverSafetyNet → reconcileCorrectedTerm) runs the COMPILED
 * functions/lib build. This test runs the same synthetic school through both and requires identical results,
 * so a stale functions/lib build is caught before deployment.
 */
import { describe, it, expect } from 'vitest';
import { createRequire } from 'node:module';
import { FakeFirestore } from './__tests__/fake-admin-firestore';
import * as src from '../../functions/src/financial-rollover';
import { makeTermStamp } from '@/lib/term';

const require = createRequire(import.meta.url);
// eslint-disable-next-line @typescript-eslint/no-var-requires
const lib = require('../../functions/lib/financial-rollover.js');

const T1 = makeTermStamp('2026-2027', 'First Term')!;
const T2 = makeTermStamp('2026-2027', 'Second Term')!;
const d = (iso: string) => new Date(`${iso}T00:00:00Z`);

function school() {
  const db = new FakeFirestore();
  const profile = { academicYear: '2026-2027', term: 'First Term', termStartDate: '2026-09-08', termEndDate: '2026-12-11', nextTermDate: '2027-01-12' };
  db.seed('schools/s1', profile);
  db.seed('schoolSettings/s1', profile);
  const base = { schoolId: 's1', isArchived: false, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', createdAt: d('2026-09-10'), dueDate: d('2026-09-30') };
  db.seed('financialRecords/a', { ...base, ...T1, studentId: 'u1', studentName: 'A', type: 'Tuition Fee', billedAmount: 1000, amountPaid: 400, waiverAmount: 100 });
  db.seed('financialRecords/b', { ...base, ...T1, studentId: 'u1', studentName: 'A', type: 'Canteen Fee (Daily)', billedAmount: 30 });
  db.seed('financialRecords/c', { ...base, ...T2, studentId: 'u1', studentName: 'A', type: 'Tuition Fee', billedAmount: 1200, amountPaid: 500, dueDate: d('2027-01-05') });
  db.seed('financialRecords/e', { ...base, ...T1, studentId: 'u2', studentName: 'B', type: 'Tuition Fee', billedAmount: 300, amountPaid: 450 });
  db.seed('financialRecords/f', { ...base, ...T1, studentId: 'u3', studentName: 'C', type: 'Tuition Fee', billedAmount: 900, createdAt: d('2026-12-15'), dueDate: d('2027-01-12') });
  return db;
}

const normalise = (db: FakeFirestore) =>
  JSON.stringify(Array.from(db.store.entries()).sort(([a], [b]) => a.localeCompare(b)), (k, v) => (k === 'leaseUntil' ? '<lease>' : v));

describe('rollover: dashboard source and compiled Cloud Functions build agree', () => {
  it('the compiled build exposes the same API', () => {
    for (const fn of ['computePlan', 'planTermRollover', 'executeTermFinancialRollover', 'reconcileCorrectedTerm']) {
      expect(typeof lib[fn]).toBe('function');
    }
  });

  it('dry run plans are identical', async () => {
    const a = await src.planTermRollover('s1', school() as any);
    const b = await lib.planTermRollover('s1', school() as any);
    expect(JSON.parse(JSON.stringify(b))).toEqual(JSON.parse(JSON.stringify(a)));
    expect(a.reviewItems.map(x => x.recordId)).toEqual(['f']);
  });

  it('executed closes write identical data', async () => {
    const dbA = school();
    const dbB = school();
    const opts = { expectedFromTermId: T1.termId, performedBy: 'Parity', reviewAcknowledged: true };
    const ra = await src.executeTermFinancialRollover('s1', { ...opts, db: dbA as any });
    const rb = await lib.executeTermFinancialRollover('s1', { ...opts, db: dbB as any });
    expect(rb).toEqual(ra);
    expect(normalise(dbB)).toBe(normalise(dbA));
  });
});
