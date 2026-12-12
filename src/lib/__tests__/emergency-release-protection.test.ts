import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';

const h = vi.hoisted(() => ({ db: null as any, caller: null as any }));
vi.mock('@/lib/finance-guard', () => ({ requireFinanceStaff: async () => h.caller }));
vi.mock('@/lib/firebaseAdmin', () => ({ getAdminDb: () => h.db, getAdminAuth: () => ({}) }));

import { POST as postRoute } from '@/app/api/finance/billing/post/route';
import { POST as reverseRoute } from '@/app/api/finance/billing/reverse/route';
import {
  executeAuthoritativeBillingPost,
  loadSchoolBillingContext,
  validateSingleModeScope,
} from '../billing-post-service';
import { computeAuthoritativeBulkPreview, type BulkPreviewRequest } from '../bulk-billing-preview';
import { makeTermStamp } from '../term';

// Minimal in-memory Firestore stand-in matching Admin SDK semantics
type Data = Record<string, any>;
function resolve(prev: Data | undefined, data: Data, merge: boolean): Data {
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
  collection(p: string) {
    return new Coll(this, p);
  }
  batch() {
    return new Writer(this);
  }
  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const w = new Writer(this);
    const tx = {
      get: async (r: any) => r.get(),
      getAll: async (...rs: any[]) => Promise.all(rs.map(r => r.get())),
      create: (r: any, d: Data) => {
        w.create(r, d);
        return tx;
      },
      set: (r: any, d: Data, o?: any) => {
        w.set(r, d, o);
        return tx;
      },
      update: (r: any, d: Data) => {
        w.update(r, d);
        return tx;
      },
      delete: (r: any) => {
        w.delete(r);
        return tx;
      },
    };
    const res = await fn(tx);
    await w.commit();
    return res;
  }
}
class Writer {
  ops: Array<() => void> = [];
  constructor(private db: FakeDb) {}
  create(r: Doc, d: Data) {
    this.ops.push(() => {
      if (this.db.store.has(r.path)) throw new Error('ALREADY_EXISTS ' + r.path);
      this.db.store.set(r.path, resolve(undefined, d, false));
    });
    return this;
  }
  set(r: Doc, d: Data, o?: any) {
    this.ops.push(() => this.db.store.set(r.path, resolve(this.db.store.get(r.path), d, !!o?.merge)));
    return this;
  }
  update(r: Doc, d: Data) {
    this.ops.push(() => {
      if (!this.db.store.has(r.path)) throw new Error('NOT_FOUND');
      this.db.store.set(r.path, resolve(this.db.store.get(r.path), d, true));
    });
    return this;
  }
  delete(r: Doc) {
    this.ops.push(() => this.db.store.delete(r.path));
    return this;
  }
  async commit() {
    this.ops.forEach(f => f());
  }
}
const snap = (path: string, d: Data | undefined, ref: Doc) => ({
  id: path.split('/').pop()!,
  exists: d !== undefined,
  ref,
  data: () => (d ? { ...d } : undefined),
});
class Doc {
  constructor(private db: FakeDb, public path: string) {}
  get id() {
    return this.path.split('/').pop()!;
  }
  collection(c: string) {
    return new Coll(this.db, `${this.path}/${c}`);
  }
  async get() {
    return snap(this.path, this.db.store.get(this.path), this);
  }
  async set(d: Data, o?: any) {
    await new Writer(this.db).set(this, d, o).commit();
  }
  async update(d: Data) {
    await new Writer(this.db).update(this, d).commit();
  }
}
class Coll {
  constructor(private db: FakeDb, public path: string, private filters: Array<[string, any]> = []) {}
  doc(id?: string) {
    return new Doc(this.db, `${this.path}/${id ?? `auto${++this.db.auto}`}`);
  }
  where(f: string, _op: string, v: any) {
    return new Coll(this.db, this.path, [...this.filters, [f, v]]);
  }
  async add(d: Data) {
    const r = this.doc();
    await r.set(d);
    return r;
  }
  async get() {
    const docs = [...this.db.store.entries()]
      .filter(([p]) => p.startsWith(this.path + '/') && !p.slice(this.path.length + 1).includes('/'))
      .filter(([, d]) => this.filters.every(([f, v]) => d[f] === v))
      .map(([p, d]) => snap(p, d, new Doc(this.db, p)));
    return { docs, size: docs.length, empty: docs.length === 0, forEach: (cb: any) => docs.forEach(cb) };
  }
}

const SID = 'school_emerg_test';
const ACCOUNTANT = { uid: 'acc_1', name: 'Accountant', role: 'Accountant', isApprover: false };
const DIRECTOR = { uid: 'dir_1', name: 'Director', role: 'Director', isApprover: true };
const T2 = makeTermStamp('2026-2027', 'Second Term')!;

async function seed(db: FakeDb, n = 3) {
  await db.collection('classes').doc('c1').set({ schoolId: SID, name: 'KG 1', section: 'KG' });
  await db.collection('schoolSettings').doc(SID).collection('feeSchedules').doc('sch_tuition').set({
    schoolId: SID,
    feeType: 'Tuition Fee',
    label: 'T2 Tuition',
    academicYear: '2026-2027',
    term: 'Second Term',
    termId: T2.termId,
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 450,
    classAmounts: { c1: 500 },
  });
  for (let i = 1; i <= n; i++) {
    await db.collection('students').doc(`stu_${i}`).set({
      uid: `stu_${i}`,
      schoolId: SID,
      studentId: `ID${i}`,
      firstName: 'Learner',
      lastName: String(i),
      classId: 'c1',
      enrollmentStatus: 'Active',
    });
  }
}

const BASE_REQ: BulkPreviewRequest = {
  schoolId: SID,
  academicYear: '2026-2027',
  term: 'Second Term',
  dueDate: '2099-02-20',
  targetScope: 'school',
  feeItems: [{ scheduleId: 'sch_tuition' }],
};

const mkReq = (body: any) =>
  new Request('http://localhost/api/finance/billing/post', {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });

const getBills = async (db: FakeDb): Promise<Array<Record<string, any>>> =>
  (await db.collection('financialRecords').where('schoolId', '==', SID).get()).docs.map(d => ({
    id: d.id,
    ...d.data()!,
  }));

async function buildPreview(db: FakeDb, request: BulkPreviewRequest, caller = ACCOUNTANT) {
  const ctx = await loadSchoolBillingContext(db as any, SID);
  return computeAuthoritativeBulkPreview({
    request,
    caller: { uid: caller.uid, isApprover: caller.isApprover },
    students: ctx.students,
    classes: ctx.classes,
    schedules: ctx.schedules,
    existingRecords: ctx.existingRecords,
    concessionsByStudent: ctx.concessionsByStudent,
    closedTermIds: ctx.closedTermIds,
  });
}

beforeEach(() => {
  delete process.env.GAM_EDU_ENABLE_BULK_BILLING_POST;
  h.db = new FakeDb();
  h.caller = ACCOUNTANT;
});

afterEach(() => {
  vi.useRealTimers();
  delete process.env.GAM_EDU_ENABLE_BULK_BILLING_POST;
});

describe('AUD-FIN-32 Emergency Release Protection (route & service level)', () => {
  it('gate unset: mode "bulk" returns 503 and creates 0 records', async () => {
    await seed(h.db, 3);
    const res = await postRoute(mkReq({ mode: 'bulk', request: BASE_REQ, previewHash: 'x', previewToken: 'y' }));
    expect(res.status).toBe(503);
    expect((await getBills(h.db)).length).toBe(0);
  });

  it('gate unset: batch reversal returns 503', async () => {
    h.caller = DIRECTOR;
    const res = await reverseRoute(mkReq({ schoolId: SID, batchId: 'b1', reason: 'test' }));
    expect(res.status).toBe(503);
  });

  it('gate unset: mode "single" + targetScope "school" returns 400 and creates 0 records', async () => {
    await seed(h.db, 3);
    const res = await postRoute(mkReq({ mode: 'single', request: BASE_REQ }));
    expect(res.status).toBe(400);
    expect((await getBills(h.db)).length).toBe(0);
  });

  it('gate unset: mode "single" + targetScope "classes" returns 400 and creates 0 records', async () => {
    await seed(h.db, 3);
    const res = await postRoute(
      mkReq({ mode: 'single', request: { ...BASE_REQ, targetScope: 'classes', classIds: ['c1'] } }),
    );
    expect(res.status).toBe(400);
    expect((await getBills(h.db)).length).toBe(0);
  });

  it('gate unset: mode "single" + two studentIds returns 400 and creates 0 records', async () => {
    await seed(h.db, 3);
    const res = await postRoute(
      mkReq({ mode: 'single', request: { ...BASE_REQ, targetScope: 'selected', studentIds: ['stu_1', 'stu_2'] } }),
    );
    expect(res.status).toBe(400);
    expect((await getBills(h.db)).length).toBe(0);
  });

  it('gate unset: mode "single" + resumeBatchId returns 400 and creates 0 records', async () => {
    await seed(h.db, 3);
    const res = await postRoute(
      mkReq({
        mode: 'single',
        resumeBatchId: 'batch_existing_1',
        request: { ...BASE_REQ, targetScope: 'selected', studentIds: ['stu_1'] },
      }),
    );
    expect(res.status).toBe(400);
    expect((await getBills(h.db)).length).toBe(0);
  });

  it('gate unset: mode "single" without authoritative previewHash/previewToken returns 409 and creates 0 records', async () => {
    await seed(h.db, 1);
    const res = await postRoute(
      mkReq({ mode: 'single', request: { ...BASE_REQ, targetScope: 'selected', studentIds: ['stu_1'] } }),
    );
    expect(res.status).toBe(409);
    expect((await getBills(h.db)).length).toBe(0);
  });

  it('gate unset: valid mode "single" (1 student + signed preview) succeeds and ignores request-level isOpeningBalance (AUD-FIN-33)', async () => {
    await seed(h.db, 1);
    const singleReq: BulkPreviewRequest = { ...BASE_REQ, targetScope: 'selected', studentIds: ['stu_1'] };
    const prev = await buildPreview(h.db, singleReq);
    const res = await postRoute(
      mkReq({
        mode: 'single',
        isOpeningBalance: true,
        request: singleReq,
        previewHash: prev.previewHash,
        previewToken: prev.previewToken,
      }),
    );
    expect(res.status).toBe(200);
    const bills = await getBills(h.db);
    expect(bills.length).toBe(1);
    expect(bills[0].type).toBe('Tuition Fee');
    expect(bills[0].billedAmount).toBe(500);
    expect(bills[0].isOpeningBalance).toBe(false);
    expect(bills[0].isCarryForward).toBe(false);
  });

  it('AUD-FIN-24: omitting previewToken skips nothing — rejected with 409 even when previewHash matches', async () => {
    await seed(h.db, 1);
    process.env.GAM_EDU_ENABLE_BULK_BILLING_POST = 'true';
    vi.useFakeTimers({ toFake: ['Date'] });
    vi.setSystemTime(new Date('2026-12-12T08:00:00Z'));
    const prev = await buildPreview(h.db, BASE_REQ);
    vi.setSystemTime(new Date('2027-01-12T08:00:00Z'));
    await expect(
      executeAuthoritativeBillingPost(h.db as any, ACCOUNTANT, {
        mode: 'bulk',
        request: BASE_REQ,
        previewHash: prev.previewHash,
      }),
    ).rejects.toThrow(/Authoritative preview confirmation/);
    expect((await getBills(h.db)).length).toBe(0);
  });

  it('validateSingleModeScope unit guards reject empty studentIds and classIds', () => {
    expect(() =>
      validateSingleModeScope({
        mode: 'single',
        request: { ...BASE_REQ, targetScope: 'selected', studentIds: [] },
      }),
    ).toThrow(/exactly one student/);
    expect(() =>
      validateSingleModeScope({
        mode: 'single',
        request: { ...BASE_REQ, targetScope: 'selected', studentIds: ['stu_1'], classIds: ['c1'] },
      }),
    ).toThrow(/classIds/);
  });
});
