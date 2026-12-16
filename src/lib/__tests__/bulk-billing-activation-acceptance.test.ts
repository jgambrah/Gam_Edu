/**
 * Bulk Billing activation acceptance (independent audit, 16 Dec 2026). Synthetic data in an in-memory Firestore
 * stand-in only: no real school, student or financial record is read or written.
 *
 * Every expected amount below comes from an INDEPENDENT oracle written from the fee rules (rate by class, Boarding
 * category rate, approved exemption and discounts, active students only, one bill per student/fee/term), not from
 * the engine under test.
 *
 * Transaction model: Firestore serialises conflicting transactions (a loser retries and then sees the winner's
 * lock). The stand-in therefore runs transactions one at a time, which is the observable outcome of that retry.
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ db: null as any, caller: null as any }));
vi.mock('@/lib/finance-guard', () => ({ requireFinanceStaff: async () => h.caller }));
vi.mock('@/lib/firebaseAdmin', () => ({ getAdminDb: () => h.db, getAdminAuth: () => ({}) }));

import { POST as postRoute } from '@/app/api/finance/billing/post/route';
import { executeAuthoritativeBillingPost, loadSchoolBillingContext, isBulkBillingPostingEnabled } from '../billing-post-service';
import { computeAuthoritativeBulkPreview, signPreviewToken, type BulkPreviewRequest } from '../bulk-billing-preview';
import { resolveScheduledFeeAmount } from '../billing-engine';
import { buildTermBill } from '../term-bill';
import { makeTermStamp } from '../term';

type Data = Record<string, any>;
function resolveData(prev: Data | undefined, data: Data, merge: boolean): Data {
  const out: Data = merge && prev ? { ...prev } : {};
  for (const [k, v] of Object.entries(data)) {
    const n = v?.constructor?.name || '';
    if (/ServerTimestamp/i.test(n)) out[k] = new Date();
    else if (/Increment/i.test(n)) out[k] = (Number(out[k]) || 0) + Number((v as any).operand ?? (v as any)._operand);
    else if (/Delete/i.test(n)) delete out[k];
    else out[k] = v;
  }
  return out;
}
class FakeDb {
  store = new Map<string, Data>();
  auto = 0;
  txCount = 0;
  failTxOnce: number | null = null; // fail the Nth transaction once (simulated outage / timeout)
  private chain: Promise<unknown> = Promise.resolve();
  collection(p: string) { return new Coll(this, p); }
  batch() { return new Writer(this); }
  runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const run = async () => {
      const n = ++this.txCount;
      if (this.failTxOnce === n) { this.failTxOnce = null; throw new Error('Simulated Firestore outage'); }
      const w = new Writer(this);
      const tx: any = {
        get: async (r: any) => r.get(),
        getAll: async (...rs: any[]) => Promise.all(rs.map(r => r.get())),
        create: (r: any, d: Data) => { w.create(r, d); return tx; },
        set: (r: any, d: Data, o?: any) => { w.set(r, d, o); return tx; },
        update: (r: any, d: Data) => { w.update(r, d); return tx; },
        delete: (r: any) => { w.delete(r); return tx; },
      };
      const res = await fn(tx);
      await w.commit();
      return res;
    };
    const p = this.chain.then(run, run);
    this.chain = p.catch(() => undefined);
    return p as Promise<T>;
  }
}
class Writer {
  ops: Array<() => void> = [];
  constructor(private db: FakeDb) {}
  create(r: Doc, d: Data) { this.ops.push(() => { if (this.db.store.has(r.path)) throw new Error('ALREADY_EXISTS ' + r.path); this.db.store.set(r.path, resolveData(undefined, d, false)); }); return this; }
  set(r: Doc, d: Data, o?: any) { this.ops.push(() => this.db.store.set(r.path, resolveData(this.db.store.get(r.path), d, !!o?.merge))); return this; }
  update(r: Doc, d: Data) { this.ops.push(() => { if (!this.db.store.has(r.path)) throw new Error('NOT_FOUND'); this.db.store.set(r.path, resolveData(this.db.store.get(r.path), d, true)); }); return this; }
  delete(r: Doc) { this.ops.push(() => this.db.store.delete(r.path)); return this; }
  async commit() { this.ops.forEach(f => f()); }
}
const snapOf = (path: string, d: Data | undefined, ref: Doc) => ({ id: path.split('/').pop()!, exists: d !== undefined, ref, data: () => (d ? { ...d } : undefined) });
class Doc {
  constructor(private db: FakeDb, public path: string) {}
  get id() { return this.path.split('/').pop()!; }
  collection(c: string) { return new Coll(this.db, `${this.path}/${c}`); }
  async get() { return snapOf(this.path, this.db.store.get(this.path), this); }
  async set(d: Data, o?: any) { await new Writer(this.db).set(this, d, o).commit(); }
  async update(d: Data) { await new Writer(this.db).update(this, d).commit(); }
}
class Coll {
  constructor(private db: FakeDb, public path: string, private filters: Array<[string, any]> = []) {}
  doc(id?: string) { return new Doc(this.db, `${this.path}/${id ?? `auto${++this.db.auto}`}`); }
  where(f: string, _o: string, v: any) { return new Coll(this.db, this.path, [...this.filters, [f, v]]); }
  async add(d: Data) { const r = this.doc(); await r.set(d); return r; }
  async get() {
    const docs = [...this.db.store.entries()]
      .filter(([p]) => p.startsWith(this.path + '/') && !p.slice(this.path.length + 1).includes('/'))
      .filter(([, d]) => this.filters.every(([f, v]) => d[f] === v))
      .map(([p, d]) => snapOf(p, d, new Doc(this.db, p)));
    return { docs, size: docs.length, empty: docs.length === 0, forEach: (cb: any) => docs.forEach(cb) };
  }
}

// ---------------------------------------------------------------- synthetic school
const SA = 'school_A_synth', SB = 'school_B_synth';
const T = makeTermStamp('2027-2028', 'First Term')!; // upcoming term, before reopening
const ACCOUNTANT = { uid: 'acc_1', name: 'Accountant', role: 'Accountant', isApprover: false };
const DIRECTOR = { uid: 'dir_1', name: 'Director', role: 'Director', isApprover: true };

// class id -> [name, section, tuition rate or undefined (not configured)]
const CLASSES: Array<[string, string, string, number | undefined]> = [
  ['c_nur', 'Nursery 1', 'Early Years', 500],
  ['c_kg', 'KG 1', 'KG', 500],
  ['c_p3', 'Basic 3', 'Primary', 650],
  ['c_jhs', 'JHS 1', 'JHS', 800],
  ['c_new', 'Basic 9 NEW', 'JHS', undefined], // no rate configured anywhere (and the schedule default is absent)
];
const BOARDING_RATE = 1200;

async function seedSchool(db: FakeDb, schoolId: string, n: number) {
  for (const [id, name, section] of CLASSES) await db.collection('classes').doc(`${schoolId}_${id}`).set({ schoolId, name, section });
  const classAmounts: Record<string, number> = {};
  for (const [id, , , rate] of CLASSES) if (rate !== undefined) classAmounts[`${schoolId}_${id}`] = rate;
  const sched = db.collection('schoolSettings').doc(schoolId).collection('feeSchedules');
  await sched.doc('tuition').set({ schoolId, feeType: 'Tuition Fee', label: 'Tuition', academicYear: '2027-2028', term: 'First Term', termId: T.termId, version: 1, status: 'Approved', compulsory: true, classAmounts });
  await sched.doc('boarding').set({ schoolId, feeType: 'Boarding Fee', label: 'Boarding', academicYear: '2027-2028', term: 'First Term', termId: T.termId, version: 1, status: 'Approved', compulsory: false, categoryAmounts: { Boarding: BOARDING_RATE, Day: 0 } });
  await sched.doc('admission').set({ schoolId, feeType: 'Admission Fee', label: 'Admission (one-time)', academicYear: '2027-2028', term: 'First Term', termId: T.termId, version: 1, status: 'Approved', compulsory: false, defaultAmount: 300 });
  await sched.doc('draft_pta').set({ schoolId, feeType: 'PTA Levy', label: 'PTA', academicYear: '2027-2028', term: 'First Term', termId: T.termId, version: 1, status: 'Draft', compulsory: false, defaultAmount: 50 });
  await sched.doc('old_term').set({ schoolId, feeType: 'Tuition Fee', label: 'Tuition 2026', academicYear: '2026-2027', term: 'Third Term', termId: makeTermStamp('2026-2027', 'Third Term')!.termId, version: 1, status: 'Approved', compulsory: true, defaultAmount: 999 });
  const students: Array<{ id: string; classId: string; boarding: boolean; status: string; concession: 'none' | 'exempt' | 'p25' | 'fixed50'; existing: boolean }> = [];
  for (let i = 0; i < n; i++) {
    const cls = CLASSES[i % CLASSES.length];
    const status = i % 31 === 7 ? 'Withdrawn' : i % 37 === 11 ? 'Inactive' : 'Active';
    const concession = i % 53 === 5 ? 'exempt' : i % 41 === 3 ? 'p25' : i % 47 === 9 ? 'fixed50' : 'none';
    const boarding = i % 9 === 4;
    const existing = i % 29 === 2; // already has this term's tuition bill
    const sid = `${schoolId}_stu_${i}`;
    students.push({ id: sid, classId: `${schoolId}_${cls[0]}`, boarding, status, concession, existing });
    await db.collection('students').doc(sid).set({ uid: sid, schoolId, studentId: `ID${i}`, firstName: 'L', lastName: String(i), classId: `${schoolId}_${cls[0]}`, enrollmentStatus: status, boardingStatus: boarding ? 'Boarding' : 'Day' });
    if (concession !== 'none') {
      const base = { schoolId, studentId: sid, status: 'Approved', feeType: 'Tuition Fee' };
      await db.collection('serviceArrangements').doc(`arr_${sid}`).set(
        concession === 'exempt' ? { ...base, kind: 'exempt' } : concession === 'p25' ? { ...base, discountPercent: 25 } : { ...base, fixedDiscount: 50 },
      );
    }
    // historical arrears from an earlier (already billed and partly paid) period: must never change
    if (i % 5 === 0) {
      await db.collection('financialRecords').doc(`arr_${sid}`).set({ schoolId, studentId: sid, type: 'Arrears B/F', description: 'Arrears B/F (2026-2027 Third Term)', billedAmount: 200 + (i % 7) * 10, amountPaid: i % 10 === 0 ? 50 : 0, waiverAmount: 0, status: 'Unpaid', academicYear: '2026-2027', term: 'Third Term', termId: makeTermStamp('2026-2027', 'Third Term')!.termId, isOpeningBalance: true, isCarryForward: true, createdAt: new Date('2026-12-01') });
    }
    if (existing) {
      const cls0 = cls;
      await db.collection('financialRecords').doc(`legacy_${sid}`).set({ schoolId, studentId: sid, type: 'Tuition Fee', description: 'Tuition', billedAmount: cls0[3] ?? 0, amountPaid: 100, waiverAmount: 0, status: 'Partially Paid', academicYear: '2027-2028', term: 'First Term', termId: T.termId, createdAt: new Date('2026-12-10') });
    }
  }
  return students;
}

type Syn = Awaited<ReturnType<typeof seedSchool>>[number];
/** Independent oracle for ONE student's expected tuition and boarding lines. */
function oracle(s: Syn, feeNames: string[]): Array<{ fee: string; net: number }> {
  if (s.status !== 'Active') return [];
  const out: Array<{ fee: string; net: number }> = [];
  const cls = CLASSES.find(c => s.classId.endsWith(c[0]))!;
  if (feeNames.includes('Tuition Fee')) {
    const rate = cls[3];
    if (rate !== undefined && !s.existing) {
      let net = rate;
      if (s.concession === 'exempt') net = 0;
      else if (s.concession === 'p25') net = Math.round((rate * 0.75 + Number.EPSILON) * 100) / 100;
      else if (s.concession === 'fixed50') net = rate - 50;
      if (s.concession !== 'exempt') out.push({ fee: 'Tuition Fee', net });
    }
  }
  if (feeNames.includes('Boarding Fee') && s.boarding) out.push({ fee: 'Boarding Fee', net: BOARDING_RATE });
  return out;
}
const r2 = (n: number) => Math.round((n + Number.EPSILON) * 100) / 100;

const reqFor = (schoolId: string, over: Partial<BulkPreviewRequest> = {}): BulkPreviewRequest => ({
  schoolId, academicYear: '2027-2028', term: 'First Term', dueDate: '2099-02-20', targetScope: 'school',
  feeItems: [{ scheduleId: 'tuition' }, { scheduleId: 'boarding' }], ...over,
});
async function previewOf(db: FakeDb, request: BulkPreviewRequest, caller = ACCOUNTANT) {
  const ctx = await loadSchoolBillingContext(db as any, request.schoolId);
  return computeAuthoritativeBulkPreview({ request, caller: { uid: caller.uid, isApprover: caller.isApprover }, students: ctx.students, classes: ctx.classes, schedules: ctx.schedules, existingRecords: ctx.existingRecords, concessionsByStudent: ctx.concessionsByStudent, closedTermIds: ctx.closedTermIds });
}
const postInput = (request: BulkPreviewRequest, p: any, extra: any = {}) => ({ mode: 'bulk' as const, request, previewHash: p.previewHash, previewToken: p.previewToken, previewExpiresAt: p.previewExpiresAt, ...extra });
const newBills = async (db: FakeDb, schoolId: string) => (await db.collection('financialRecords').where('schoolId', '==', schoolId).get()).docs.map(d => ({ id: d.id, ...d.data()! })).filter((r: any) => r.batchId);

beforeEach(() => { delete process.env.GAM_EDU_ENABLE_BULK_BILLING_POST; h.db = new FakeDb(); h.caller = ACCOUNTANT; });
afterEach(() => { delete process.env.GAM_EDU_ENABLE_BULK_BILLING_POST; });

// ================================================================ A. approved schedules and rates
describe('A. Rates: approved schedules, missing rates, conflicts, periods', () => {
  it('missing rate is NEVER billed as zero: a class with no rate and no default is needs_review, with the reason', async () => {
    const db = h.db as FakeDb; const stu = await seedSchool(db, SA, 25);
    const p = await previewOf(db, reqFor(SA, { feeItems: [{ scheduleId: 'tuition' }] }));
    const newClass = p.lines.filter(l => l.classId.endsWith('c_new') && l.feeType === 'Tuition Fee');
    expect(newClass.some(l => l.status === 'needs_review' && /Rate Not Configured/.test(l.reason || ''))).toBe(true);
    expect(newClass.some(l => l.status === 'eligible')).toBe(false);
    expect(p.lines.filter(l => l.status === 'eligible').every(l => l.netAmount > 0)).toBe(true);
    expect(stu.length).toBe(25);
  });
  it('an explicit GH₵0 category rate (Day students on a Boarding fee) is "not applicable" and skipped, never an eligible zero bill', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 40);
    const p = await previewOf(db, reqFor(SA, { feeItems: [{ scheduleId: 'boarding' }] }));
    const day = p.lines.filter(l => l.status === 'excluded' && /Not applicable/.test(l.reason || ''));
    expect(day.length).toBeGreaterThan(0);
    expect(p.lines.filter(l => l.status === 'eligible').every(l => l.feeType === 'Boarding Fee' && l.netAmount === BOARDING_RATE)).toBe(true);
  });
  it('resolver unit: unconfigured, explicit zero, exempt and approved custom amount keep distinct meanings', () => {
    const base: any = { id: 's', schoolId: SA, feeType: 'Tuition Fee', label: 'T', academicYear: '2027-2028', term: 'First Term', termId: T.termId, version: 1, status: 'Approved', compulsory: true };
    expect(resolveScheduledFeeAmount({ schedule: { ...base, classAmounts: { c1: 500 } }, student: { classId: 'zz' } }).rateNotConfigured).toBe(true);
    expect(resolveScheduledFeeAmount({ schedule: { ...base, classAmounts: { c1: 0 } }, student: { classId: 'c1' } }).notApplicable).toBe(true);
    expect(resolveScheduledFeeAmount({ schedule: { ...base, defaultAmount: 450 }, student: { classId: 'zz' } })).toMatchObject({ grossAmount: 450, netAmount: 450 });
    expect(resolveScheduledFeeAmount({ schedule: { ...base, classAmounts: { c1: 500 } }, student: { classId: 'zz' }, concessions: [{ id: 'x', status: 'Approved', kind: 'exempt' }] }).exempt).toBe(true);
    expect(resolveScheduledFeeAmount({ schedule: { ...base }, student: { classId: 'zz' }, concessions: [{ id: 'x', status: 'Approved', kind: 'custom_amount', value: 120 }] }).netAmount).toBe(120);
  });
  it('conflicting class vs category rates are needs_review (not posted)', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 20);
    await db.collection('schoolSettings').doc(SA).collection('feeSchedules').doc('conflict').set({ schoolId: SA, feeType: 'Lab Fee', label: 'Lab', academicYear: '2027-2028', term: 'First Term', termId: T.termId, version: 1, status: 'Approved', compulsory: false, classAmounts: { [`${SA}_c_kg`]: 80 }, categoryAmounts: { Boarding: 120 } });
    await db.collection('students').doc('conf').set({ uid: 'conf', schoolId: SA, firstName: 'C', lastName: 'C', classId: `${SA}_c_kg`, enrollmentStatus: 'Active', boardingStatus: 'Boarding' });
    const p = await previewOf(db, reqFor(SA, { feeItems: [{ scheduleId: 'conflict' }] }));
    expect(p.lines.find(l => l.studentUid === 'conf')!.status).toBe('needs_review');
  });
  it('rejects Draft, wrong-term and other-school schedules and never substitutes another period\'s schedule', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 10); await seedSchool(db, SB, 10);
    await expect(previewOf(db, reqFor(SA, { feeItems: [{ scheduleId: 'draft_pta' }] }))).rejects.toThrow(/Draft|Approved/);
    await expect(previewOf(db, reqFor(SA, { feeItems: [{ scheduleId: 'old_term' }] }))).rejects.toThrow(/not 1st|not First|approved for/i);
    await db.collection('schoolSettings').doc(SB).collection('feeSchedules').doc('b_only').set({ schoolId: SB, feeType: 'X Fee', label: 'X', academicYear: '2027-2028', term: 'First Term', termId: T.termId, version: 1, status: 'Approved', compulsory: false, defaultAmount: 10 });
    await expect(previewOf(db, reqFor(SA, { feeItems: [{ scheduleId: 'b_only' }] }))).rejects.toThrow(/not found for this school/);
  });
  it('a closed academic term cannot receive new scheduled bills', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 5);
    await db.collection('schoolSettings').doc(SA).set({ closedTermIds: [T.termId] }, { merge: true });
    await expect(previewOf(db, reqFor(SA))).rejects.toThrow(/closed/);
  });
});

// ================================================================ B/D. accuracy at 50, 200, 500, 1000
describe.each([50, 200, 500, 1000])('B. Financial accuracy: whole school of %i students', n => {
  it('preview equals the independent oracle line by line; posting equals the preview exactly; arrears and existing bills untouched', async () => {
    const db = h.db as FakeDb; const stu = await seedSchool(db, SA, n);
    const before = new Map([...db.store.entries()].filter(([p]) => p.startsWith('financialRecords/')).map(([p, d]) => [p, JSON.stringify(d)]));
    const fees = ['Tuition Fee', 'Boarding Fee'];
    const p = await previewOf(db, reqFor(SA));

    // oracle
    const exp = new Map<string, number>();
    let expTotal = 0, expCount = 0;
    for (const s of stu) for (const o of oracle(s, fees)) { exp.set(`${s.id}|${o.fee}`, o.net); expTotal = r2(expTotal + o.net); expCount++; }
    const got = new Map<string, number>(); p.lines.filter(l => l.status === 'eligible').forEach(l => got.set(`${l.studentUid}|${l.feeType}`, l.netAmount));
    expect(got.size).toBe(exp.size);
    for (const [k, v] of exp) expect(got.get(k), k).toBe(v);
    expect(p.summary.proposedRecords).toBe(expCount);
    expect(p.summary.totalNetProposed).toBe(expTotal);

    // post
    const input = postInput(reqFor(SA), p);
    const result = await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, input);
    expect(result.status).toBe('completed');
    expect(result.postedCount).toBe(expCount);
    expect(result.postedTotal).toBe(expTotal);
    expect(result.proposedTotal).toBe(p.summary.totalNetProposed);
    expect(result.reconciliation.delta).toBe(0);

    const posted = await newBills(db, SA);
    expect(posted.length).toBe(expCount);
    expect(r2(posted.reduce((s: number, r: any) => s + r.billedAmount, 0))).toBe(expTotal);
    for (const r of posted as any[]) {
      expect(exp.get(`${r.studentId}|${r.type}`), r.id).toBe(r.billedAmount);
      expect(r.billedAmount).toBeGreaterThan(0);
      expect(r.termId).toBe(T.termId); expect(r.createdBy).toBe(ACCOUNTANT.uid); expect(r.batchId).toBe(result.batchId);
      expect(r.academicYear).toBe('2027-2028'); expect(r.term).toBe('First Term');
    }
    // no inactive/withdrawn, no unconfigured class, no day-student boarding, no admission fee
    const badStudents = new Set(stu.filter(s => s.status !== 'Active').map(s => s.id));
    expect((posted as any[]).some(r => badStudents.has(r.studentId))).toBe(false);
    expect((posted as any[]).some(r => r.type === 'Tuition Fee' && String(r.classId).endsWith('c_new'))).toBe(false);
    expect((posted as any[]).some(r => r.type === 'Admission Fee')).toBe(false);
    expect((posted as any[]).filter(r => r.type === 'Boarding Fee').every((r: any) => stu.find(s => s.id === r.studentId)!.boarding)).toBe(true);

    // pre-existing records (arrears, partly paid legacy bills) are byte-for-byte unchanged
    for (const [path, json] of before) expect(JSON.stringify(db.store.get(path)), path).toBe(json);

    // audit trail, batch record
    const batch = db.store.get(`billingBatches/${result.batchId}`)!;
    expect(batch).toMatchObject({ schoolId: SA, initiatedBy: ACCOUNTANT.uid, status: 'completed', termId: T.termId, previewHash: p.previewHash });
    const audit = [...db.store.entries()].find(([k, d]) => k.startsWith('auditLogs/') && d.batchId === result.batchId)![1];
    expect(audit).toMatchObject({ schoolId: SA, userId: ACCOUNTANT.uid, action: 'BULK_BILLING_BATCH_POSTED' });
  }, 120_000);
});

// ================================================================ C. scopes, duplicates, idempotency
describe('C. Scopes, duplicate prevention, retries, concurrency, recovery', () => {
  it('selected-class and selected-student scopes bill only the chosen students', async () => {
    const db = h.db as FakeDb; const stu = await seedSchool(db, SA, 100);
    const cReq = reqFor(SA, { targetScope: 'classes', classIds: [`${SA}_c_kg`] });
    const p = await previewOf(db, cReq);
    await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(cReq, p));
    expect((await newBills(db, SA)).every((r: any) => r.classId === `${SA}_c_kg`)).toBe(true);
    const picks = stu.filter(s => s.classId.endsWith('c_p3') && s.status === 'Active' && !s.existing).slice(0, 3).map(s => s.id);
    const sReq = reqFor(SA, { targetScope: 'selected', studentIds: picks, feeItems: [{ scheduleId: 'tuition' }] });
    const p2 = await previewOf(db, sReq);
    const r2res = await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(sReq, p2));
    expect(r2res.postedCount).toBeGreaterThan(0);
    expect(new Set((await newBills(db, SA)).filter((r: any) => r.batchId === r2res.batchId).map((r: any) => r.studentId))).toEqual(new Set(picks.filter(id => oracle(stu.find(s => s.id === id)!, ['Tuition Fee']).length > 0)));
  });
  it('students with valid existing bills are shown as duplicates and skipped; a repeat submission posts nothing and stale tokens are refused', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 120);
    const req = reqFor(SA); const p = await previewOf(db, req);
    expect(p.summary.duplicateConflicts).toBeGreaterThan(0);
    const first = await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p));
    const count1 = (await newBills(db, SA)).length;
    // double-click / network retry with the SAME (now stale) preview
    await expect(executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p))).rejects.toThrow(/stale|does not match/i);
    // fresh preview after posting finds nothing to post
    const p2 = await previewOf(db, req);
    expect(p2.summary.proposedRecords).toBe(0);
    const again = await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p2));
    expect(again.status).toBe('noop');
    expect((await newBills(db, SA)).length).toBe(count1);
    expect(first.status).toBe('completed');
  });
  it('two concurrent posts of the same preview create each obligation exactly once', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 300);
    const req = reqFor(SA); const p = await previewOf(db, req);
    const results = await Promise.allSettled([
      executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p)),
      executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p)),
    ]);
    expect(results.every(r => r.status === 'fulfilled')).toBe(true);
    const bills = await newBills(db, SA);
    const keys = (bills as any[]).map(b => b.billingKey);
    expect(new Set(keys).size).toBe(keys.length);
    expect(bills.length).toBe(p.summary.proposedRecords);
    expect(r2(bills.reduce((s: number, r: any) => s + r.billedAmount, 0))).toBe(p.summary.totalNetProposed);
  }, 60_000);
  it('interrupted posting (stop after 1 chunk) is recoverable by resume with no duplicate and an exact total', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 500);
    const req = reqFor(SA); const p = await previewOf(db, req);
    const part = await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p, { stopAfterChunks: 1 }));
    expect(part.status).toBe('partial'); expect(part.postedCount).toBeLessThan(p.summary.proposedRecords);
    const done = await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, { mode: 'bulk', request: req, resumeBatchId: part.batchId });
    expect(done.status).toBe('completed'); expect(done.postedCount).toBe(p.summary.proposedRecords);
    const bills = await newBills(db, SA);
    expect(new Set((bills as any[]).map(b => b.billingKey)).size).toBe(bills.length);
    expect(r2(bills.reduce((s: number, r: any) => s + r.billedAmount, 0))).toBe(p.summary.totalNetProposed);
    expect(done.reconciliation.delta).toBe(0);
  }, 60_000);
  it('an outage mid-post (a chunk throws) is recovered through the screen path: fresh preview shows posted charges as already billed, then only the remainder posts', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 500);
    const req = reqFor(SA); const p = await previewOf(db, req);
    db.failTxOnce = db.txCount + 2; // second chunk fails
    await expect(executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p))).rejects.toThrow(/outage/);
    const afterFail = (await newBills(db, SA)).length;
    expect(afterFail).toBeGreaterThan(0); expect(afterFail).toBeLessThan(p.summary.proposedRecords);
    const p2 = await previewOf(db, req);
    expect(p2.summary.proposedRecords).toBe(p.summary.proposedRecords - afterFail);
    expect(p2.summary.duplicateConflicts).toBeGreaterThanOrEqual(afterFail);
    await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p2));
    const bills = await newBills(db, SA);
    expect(bills.length).toBe(p.summary.proposedRecords);
    expect(new Set((bills as any[]).map(b => b.billingKey)).size).toBe(bills.length);
    expect(r2(bills.reduce((s: number, r: any) => s + r.billedAmount, 0))).toBe(p.summary.totalNetProposed);
  }, 60_000);
  it('resume of an already completed batch posts nothing new', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 60);
    const req = reqFor(SA); const p = await previewOf(db, req);
    const first = await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p));
    const n1 = (await newBills(db, SA)).length;
    await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, { mode: 'bulk', request: req, resumeBatchId: first.batchId });
    expect((await newBills(db, SA)).length).toBe(n1);
  });
});

// ================================================================ preview integrity and security
describe('D. Preview integrity, authorisation, school isolation, release gate', () => {
  it('a tampered, expired, other-officer or other-school token is refused and nothing is posted', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 30);
    const req = reqFor(SA); const p = await previewOf(db, req);
    const run = (over: any, caller = ACCOUNTANT) => executeAuthoritativeBillingPost(db as any, caller, postInput(req, p, over));
    await expect(run({ previewToken: p.previewToken!.slice(0, -4) + 'abcd' })).rejects.toThrow(/invalid|authenticity/i);
    await expect(run({}, DIRECTOR)).rejects.toThrow(/invalid|authenticity/i); // token is bound to the officer who previewed
    const past = new Date(Date.now() - 60_000).toISOString();
    await expect(run({ previewToken: signPreviewToken({ schoolId: SA, callerUid: ACCOUNTANT.uid, previewHash: p.previewHash, previewExpiresAt: past }) })).rejects.toThrow(/expired/i);
    await expect(run({ previewHash: 'f'.repeat(64) })).rejects.toThrow(/invalid|authenticity/i);
    await expect(executeAuthoritativeBillingPost(db as any, ACCOUNTANT, { mode: 'bulk', request: req })).rejects.toThrow(/preview confirmation/i);
    expect((await newBills(db, SA)).length).toBe(0);
  });
  it('a changed fee schedule after the preview makes the preview stale (amounts cannot be altered between preview and post)', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 30);
    const req = reqFor(SA); const p = await previewOf(db, req);
    await db.collection('schoolSettings').doc(SA).collection('feeSchedules').doc('tuition').set({ classAmounts: { [`${SA}_c_kg`]: 9999 } }, { merge: true });
    await expect(executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p))).rejects.toThrow(/stale|does not match/i);
    expect((await newBills(db, SA)).length).toBe(0);
  });
  it('school isolation: school B posting never touches school A, cannot use A\'s schedules or resume A\'s batch', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 40); await seedSchool(db, SB, 40);
    const reqA = reqFor(SA); const pA = await previewOf(db, reqA);
    const a = await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(reqA, pA));
    const reqB = reqFor(SB); const pB = await previewOf(db, reqB);
    await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(reqB, pB));
    expect((await newBills(db, SB)).every((r: any) => r.schoolId === SB && String(r.studentId).startsWith(SB))).toBe(true);
    expect((await newBills(db, SA)).every((r: any) => r.schoolId === SA && String(r.studentId).startsWith(SA))).toBe(true);
    await expect(executeAuthoritativeBillingPost(db as any, ACCOUNTANT, { mode: 'bulk', request: reqB, resumeBatchId: a.batchId })).rejects.toThrow(/Cross-school/);
    // B's request that names an A-only schedule id is rejected
    await db.collection('schoolSettings').doc(SA).collection('feeSchedules').doc('a_only').set({ schoolId: SA, feeType: 'Z Fee', label: 'Z', academicYear: '2027-2028', term: 'First Term', termId: T.termId, version: 1, status: 'Approved', compulsory: false, defaultAmount: 5 });
    await expect(previewOf(db, reqFor(SB, { feeItems: [{ scheduleId: 'a_only' }] }))).rejects.toThrow(/not found for this school/);
  });
  it('only a Director may override amounts or post custom charges; an Accountant is refused', async () => {
    const db = h.db as FakeDb; await seedSchool(db, SA, 10);
    await expect(previewOf(db, reqFor(SA, { feeItems: [{ scheduleId: 'tuition', overrideAmount: 100, overrideReason: 'x' }] }))).rejects.toThrow(/Director/);
    await expect(previewOf(db, reqFor(SA, { feeItems: [{ customFeeType: 'Trip Fee', customAmount: 40, overrideReason: 'trip', occurrenceKey: 'once' } as any] }))).rejects.toThrow(/Director|Approved/);
  });
  it('release gate: unset/false/1/yes keep bulk posting OFF (503, nothing written); exactly "true" turns it ON (case-insensitive, trimmed)', async () => {
    for (const v of [undefined, 'false', '1', 'yes', '']) {
      if (v === undefined) delete process.env.GAM_EDU_ENABLE_BULK_BILLING_POST; else process.env.GAM_EDU_ENABLE_BULK_BILLING_POST = v;
      expect(isBulkBillingPostingEnabled()).toBe(false);
    }
    const db = h.db as FakeDb; await seedSchool(db, SA, 20);
    const req = reqFor(SA); const p = await previewOf(db, req);
    const body = { mode: 'bulk', request: req, previewHash: p.previewHash, previewToken: p.previewToken, previewExpiresAt: p.previewExpiresAt };
    const mk = () => new Request('http://localhost/api/finance/billing/post', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });
    const off = await postRoute(mk()); expect(off.status).toBe(503); expect((await newBills(db, SA)).length).toBe(0);
    process.env.GAM_EDU_ENABLE_BULK_BILLING_POST = ' TRUE ';
    const on = await postRoute(mk()); expect(on.status).toBe(200);
    expect((await newBills(db, SA)).length).toBe(p.summary.proposedRecords);
    process.env.GAM_EDU_ENABLE_BULK_BILLING_POST = 'false'; // emergency disable works again immediately
    expect((await postRoute(mk())).status).toBe(503);
  });
  it('the production signing configuration fails closed when no secret exists (no public fallback constant)', () => {
    const saved = { n: process.env.NODE_ENV, a: process.env.BILLING_PREVIEW_SIGNING_SECRET, b: process.env.FIREBASE_SERVICE_ACCOUNT, c: process.env.FIREBASE_PRIVATE_KEY };
    try {
      (process.env as any).NODE_ENV = 'production'; delete process.env.BILLING_PREVIEW_SIGNING_SECRET; delete process.env.FIREBASE_SERVICE_ACCOUNT; delete process.env.FIREBASE_PRIVATE_KEY;
      expect(() => signPreviewToken({ schoolId: SA, callerUid: 'u', previewHash: 'h', previewExpiresAt: new Date().toISOString() })).toThrow(/not configured/);
      process.env.BILLING_PREVIEW_SIGNING_SECRET = 'synthetic-test-secret';
      expect(signPreviewToken({ schoolId: SA, callerUid: 'u', previewHash: 'h', previewExpiresAt: 'x' })).toMatch(/^x\./);
    } finally {
      (process.env as any).NODE_ENV = saved.n;
      for (const [k, v] of [['BILLING_PREVIEW_SIGNING_SECRET', saved.a], ['FIREBASE_SERVICE_ACCOUNT', saved.b], ['FIREBASE_PRIVATE_KEY', saved.c]] as const) { if (v === undefined) delete process.env[k]; else process.env[k] = v; }
    }
  });
});

// ================================================================ E. Term Bill printing after posting
describe('E. Term Bill after posting: itemised, arrears preserved, reconciled', () => {
  it('buildTermBill on posted records shows the itemised current charges, keeps arrears as previous balance and reconciles to zero', async () => {
    const db = h.db as FakeDb; const stu = await seedSchool(db, SA, 60);
    const req = reqFor(SA); const p = await previewOf(db, req);
    await executeAuthoritativeBillingPost(db as any, ACCOUNTANT, postInput(req, p));
    const all = (await db.collection('financialRecords').where('schoolId', '==', SA).get()).docs.map(d => ({ id: d.id, ...d.data()! }));
    let checked = 0;
    for (const s of stu.filter(x => x.status === 'Active')) {
      const mine = all.filter((r: any) => r.studentId === s.id);
      const bill = buildTermBill({ studentKey: s.id, term: T, records: mine, today: '2027-01-05' });
      const exp = oracle(s, ['Tuition Fee', 'Boarding Fee']);
      const expNew = exp.reduce((a, o) => a + o.net, 0);
      const existingTuition = s.existing ? (CLASSES.find(c => s.classId.endsWith(c[0]))![3] ?? 0) : 0;
      expect(bill.current.grossCharges).toBe(r2(expNew + existingTuition));
      const arr = mine.find((r: any) => r.type === 'Arrears B/F') as any;
      const arrBal = arr ? r2(arr.billedAmount - (arr.amountPaid || 0)) : 0;
      expect(bill.previous.total).toBe(arrBal);
      expect(bill.reconciliation.difference).toBe(0);
      checked++;
    }
    expect(checked).toBeGreaterThan(30);
  });
});
