/** Independent audit: PAY-F08 settlement confirmation is Director/Administrator-only and school-scoped. Synthetic data only. */
import { describe, it, expect, beforeEach, vi } from 'vitest';

const h = vi.hoisted(() => ({ db: null as any, caller: { uid: 'u', name: 'U', role: 'Accountant', isApprover: false } as any }));
vi.mock('@/lib/finance-guard', () => ({ requireFinanceStaff: async () => h.caller }));
vi.mock('@/lib/firebaseAdmin', () => ({ getAdminDb: () => h.db }));
import { POST } from '@/app/api/finance/paystack/settlements/confirm/route';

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
  collection(p: string) { return new Coll(this, p); }
  batch() { return new Writer(this); }
  async runTransaction<T>(fn: (tx: any) => Promise<T>): Promise<T> {
    const w = new Writer(this);
    const tx = {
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
      if (!this.db.store.has(r.path)) throw new Error('NOT_FOUND ' + r.path);
      this.db.store.set(r.path, resolve(this.db.store.get(r.path), d, true));
    });
    return this;
  }
  delete(r: Doc) { this.ops.push(() => this.db.store.delete(r.path)); return this; }
  async commit() { this.ops.forEach(f => f()); }
}
const snap = (path: string, d: Data | undefined, ref: Doc) => ({
  id: path.split('/').pop()!, exists: d !== undefined, ref, data: () => (d ? { ...d } : undefined),
});
class Doc {
  constructor(private db: FakeDb, public path: string) {}
  get id() { return this.path.split('/').pop()!; }
  collection(c: string) { return new Coll(this.db, `${this.path}/${c}`); }
  async get() { return snap(this.path, this.db.store.get(this.path), this); }
  async set(d: Data, o?: any) { await new Writer(this.db).set(this, d, o).commit(); }
  async update(d: Data) { await new Writer(this.db).update(this, d).commit(); }
}
class Coll {
  constructor(private db: FakeDb, public path: string, private filters: Array<[string, string, any]> = []) {}
  doc(id?: string) { return new Doc(this.db, `${this.path}/${id ?? `auto${++this.db.auto}`}`); }
  where(f: string, op: string, v: any) { return new Coll(this.db, this.path, [...this.filters, [f, op, v]]); }
  async add(d: Data) { const r = this.doc(); await r.set(d); return r; }
  async get() {
    const docs = [...this.db.store.entries()]
      .filter(([p]) => p.startsWith(this.path + '/') && !p.slice(this.path.length + 1).includes('/'))
      .filter(([, d]) =>
        this.filters.every(([f, op, v]) =>
          op === 'array-contains' ? Array.isArray(d[f]) && d[f].includes(v) : d[f] === v,
        ),
      )
      .map(([p, d]) => snap(p, d, new Doc(this.db, p)));
    return { docs, size: docs.length, empty: docs.length === 0, forEach: (cb: any) => docs.forEach(cb) };
  }
}


const SID = 'school_a';
const post = (body: any) => POST(new Request('http://x/api', { method: 'POST', body: JSON.stringify({ schoolId: SID, ...body }) }));
const base = { settlementDate: '2026-12-14', bankStatementReference: 'BANK-1', actualConfirmedReceiptGhs: 14707.5, expectedGrossGhs: 15000, expectedFeesGhs: 292.5, transactionReferences: ['REF_A1'] };

beforeEach(async () => {
  h.db = new FakeDb();
  await h.db.collection('paymentRequests').doc('REF_A1').set({ reference: 'REF_A1', schoolId: SID, settlementStatus: 'pending_settlement' });
  await h.db.collection('paymentRequests').doc('REF_B1').set({ reference: 'REF_B1', schoolId: 'school_b', settlementStatus: 'pending_settlement' });
});

describe('audit PAY-F08: settlement confirmation', () => {
  it('an Accountant (not an approver) is refused and nothing is written', async () => {
    h.caller = { uid: 'acc', name: 'Mavis', role: 'Accountant', isApprover: false };
    const res = await post(base);
    expect(res.status).toBe(403);
    expect((await h.db.collection('paystackSettlements').get()).size).toBe(0);
  });
  it('the Director confirms 15,000.00 - 292.50 = 14,707.50 with a GHS 0.00 difference, once (idempotent)', async () => {
    h.caller = { uid: 'dir', name: 'Director', role: 'Director', isApprover: true };
    const res = await post(base);
    expect(res.status).toBe(200);
    const j: any = await res.json();
    expect(j.result.reconciliationDifferenceGhs).toBe(0);
    const again = await post(base);
    expect(again.status).toBe(200);
    expect((await h.db.collection('tills').doc('online-' + SID).get()).data()?.confirmedSettlementTotal).toBe(14707.5);
    expect((await h.db.collection('paymentRequests').doc('REF_A1').get()).data()?.settlementBatchId).toBeTruthy();
  });
  it('a reference of another school, or one that does not exist, is refused and the other school is untouched', async () => {
    h.caller = { uid: 'dir', name: 'Director', role: 'Director', isApprover: true };
    const res = await post({ ...base, transactionReferences: ['REF_A1', 'REF_B1'] });
    expect(res.status).toBe(400);
    expect((await h.db.collection('paymentRequests').doc('REF_B1').get()).data()?.settlementStatus).toBe('pending_settlement');
    const res2 = await post({ ...base, transactionReferences: ['NOPE'] });
    expect(res2.status).toBe(400);
    expect((await h.db.collection('paymentRequests').doc('NOPE').get()).exists).toBe(false);
  });
});