/**
 * Financial integrity of the authoritative daily-billing path (Cloud Functions planner + executor), with an
 * in-memory store that enforces Firestore create semantics (a create on an existing id fails with
 * ALREADY_EXISTS; a batch is all-or-nothing). Synthetic data only.
 */
import { describe, expect, it } from 'vitest';
import {
  planDailyBillsForStudents, executePlannedBillOps, fixedTermBillIdsFor, buildRestoreVoidedPatch,
  type BillableStudentRecord, type ExistingBillState,
} from '../../functions/src/daily-billing';

function store(opts: { failBatchNo?: number } = {}) {
  const docs = new Map<string, any>();
  let batches = 0;
  const exists = () => Object.assign(new Error('6 ALREADY_EXISTS: document exists'), { code: 6 });
  const ref = (id: string) => ({
    id,
    create: async (data: any) => { await Promise.resolve(); if (docs.has(id)) throw exists(); docs.set(id, { ...data }); },
    update: async (patch: any) => { await Promise.resolve(); if (!docs.has(id)) throw new Error('NOT_FOUND'); docs.set(id, { ...docs.get(id), ...patch }); },
  });
  const db: any = {
    collection: () => ({ doc: (id: string) => ref(id) }),
    batch: () => {
      const ops: Array<() => void> = [];
      const checks: Array<() => void> = [];
      return {
        create: (r: any, data: any) => { checks.push(() => { if (docs.has(r.id)) throw exists(); }); ops.push(() => docs.set(r.id, { ...data })); },
        update: (r: any, patch: any) => { checks.push(() => { if (!docs.has(r.id)) throw new Error('NOT_FOUND'); }); ops.push(() => docs.set(r.id, { ...docs.get(r.id), ...patch })); },
        commit: async () => {
          await Promise.resolve();
          batches++;
          if (opts.failBatchNo === batches) throw Object.assign(new Error('UNAVAILABLE: interrupted'), { code: 14 });
          checks.forEach(c => c()); // all-or-nothing
          ops.forEach(o => o());
        },
      };
    },
  };
  return { db, docs };
}

const term = { termId: '2026-2027_T2', academicYear: '2026-2027', term: 'Second Term' };
const canteenConfig = { pricingModel: 'Flat', dailyRate: 10, classRates: {} };
const students = (n: number): BillableStudentRecord[] =>
  Array.from({ length: n }, (_, i) => ({ uid: `u${i}`, classId: 'b4', usesCanteen: true, canteenBillingMode: 'Daily', usesBusService: true, transportBillingModel: 'Daily' }));
const plan = (st: BillableStudentRecord[], extra: any = {}) => planDailyBillsForStudents({
  students: st, schoolId: 's1', dateStr: '2027-01-14', canteenConfig,
  transportRateMap: new Map(st.map(s => [s.uid, 7])), existingBills: new Map(), termStamp: term, ...extra,
});
const sum = (docs: Map<string, any>) => [...docs.values()].reduce((t, d) => t + (Number(d.billedAmount) || 0), 0);

describe('daily billing integrity', () => {
  it('two concurrent runs of the same day create each bill exactly once', async () => {
    const { db, docs } = store();
    const p = plan(students(30));
    const [a, b] = await Promise.all([executePlannedBillOps({ db, plan: p, dryRun: false }), executePlannedBillOps({ db, plan: p, dryRun: false })]);
    expect(docs.size).toBe(60);
    expect(a.created + b.created).toBe(60);
    expect(a.failed + b.failed).toBe(0);
    expect(sum(docs)).toBe(30 * 17);
  });

  it('a run interrupted part-way can be repeated: only the missing bills are created', async () => {
    const st = students(300); // 600 ops → two batches of the executor
    const { db, docs } = store({ failBatchNo: 2 });
    const first = await executePlannedBillOps({ db, plan: plan(st), dryRun: false });
    // the failed batch falls back to single creates, so the run still completes
    expect(docs.size).toBe(600);
    const again = await executePlannedBillOps({ db, plan: plan(st), dryRun: false });
    expect(again.created).toBe(0);
    expect(again.skipped).toBeGreaterThanOrEqual(600);
    expect(first.failed + again.failed).toBe(0);
    expect(sum(docs)).toBe(300 * 17);
  });

  it('a retry planned from existing bills plans nothing for them (never overwrites, paid or not)', () => {
    const existing = new Map<string, ExistingBillState>([
      ['canteen-u0-2027-01-14', { id: 'canteen-u0-2027-01-14', billedAmount: 10, amountPaid: 10, status: 'Paid' }],
      ['transport-u0-2027-01-14', { id: 'transport-u0-2027-01-14', billedAmount: 7 }],
    ]);
    const p = plan(students(1), { existingBills: existing });
    expect(p.ops).toEqual([]);
    expect(p.existingActiveCount).toBe(2);
  });

  it('fixed-term cover, calendar services and exemptions suppress daily charges', () => {
    const st = students(3);
    const fixed = new Map<string, ExistingBillState>();
    fixedTermBillIdsFor('canteen', 'u0', term).slice(0, 1).forEach(id => fixed.set(id, { id, billedAmount: 650 }));
    const p = plan(st, {
      fixedTermBills: fixed,
      dayServices: { canteen: true, transport: false },
      arrangements: [{ id: 'a', schoolId: 's1', studentId: 'u1', service: 'canteen', method: 'Exempt', effectiveFrom: '2027-01-01', status: 'Approved' },
        { id: 'b', schoolId: 's1', studentId: 'u2', service: 'canteen', method: 'Daily', rate: 6, effectiveFrom: '2027-01-01', status: 'Approved' }],
    });
    const ops = p.ops.map(o => [o.billId, o.amount]);
    expect(ops).toEqual([['canteen-u2-2027-01-14', 6]]); // u0 covered by fixed term, u1 exempt, transport closed today
  });

  it('a voided (reversed) bill is restored at its original amount, not today\'s rate', () => {
    const patch = buildRestoreVoidedPatch({ id: 'x', voided: true, billedAmount: 0, originalBilledAmount: 12 } as any, 10, 'now');
    expect(patch.billedAmount).toBe(12);
  });
});
