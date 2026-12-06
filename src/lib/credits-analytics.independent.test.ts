/**
 * Independent tests for the Learning Analytics charging path (auditor-authored, P2A-039 / P2A-036, iteration 8).
 * Same optimistic-concurrency Firestore mock as credits-integrity.independent.test.ts (call-time snapshots, commit-time validation).
 * Synthetic data only; no network, no production access.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';

const db = vi.hoisted(() => ({ docs: new Map<string, any>(), ver: new Map<string, number>(), conflicts: 0 }));
const auth = vi.hoisted(() => ({ signedIn: true, uid: 'u1', schools: new Set<string>(['s1']) }));
const aiState = vi.hoisted(() => ({ calls: 0, fn: async (): Promise<any> => ({ output: null }) }));

vi.mock('@/lib/firebaseAdmin', () => {
  const ref = (path: string): any => ({
    path,
    collection: (c: string) => ({
      doc: (id: string) => ref(`${path}/${c}/${id}`),
      where: (f1: string, _o1: string, v1: any) => ({ where: (f2: string, _o2: string, v2: any) => ({ get: async () => ({
        docs: [...db.docs.entries()].filter(([k, d]) => k.startsWith(`${path}/${c}/`) && d[f1] === v1 && d[f2] < v2).map(([k]) => ({ id: k.split('/').pop() })),
      }) }) }),
    }),
  });
  return {
    getAdminDb: () => ({
      collection: (c: string) => ({ doc: (id: string) => ref(`${c}/${id}`) }),
      runTransaction: async (fn: any) => {
        outer: for (let attempt = 0; attempt < 50; attempt++) {
          const reads = new Map<string, number>();
          const writes: Array<[string, any, 'u' | 's']> = [];
          const t = {
            get: async (r: any) => {
              reads.set(r.path, db.ver.get(r.path) ?? 0);
              const d = db.docs.get(r.path); const snap = d ? structuredClone(d) : undefined; const exists = db.docs.has(r.path);
              await new Promise(res => setTimeout(res, 0));
              return { exists, data: () => snap };
            },
            update: (r: any, d: any) => { writes.push([r.path, d, 'u']); },
            set: (r: any, d: any) => { writes.push([r.path, d, 's']); },
          };
          const out = await fn(t);
          for (const [p, v] of reads) if ((db.ver.get(p) ?? 0) !== v) { db.conflicts++; continue outer; }
          for (const [p, d, kind] of writes) { db.docs.set(p, kind === 's' ? d : { ...db.docs.get(p), ...d }); db.ver.set(p, (db.ver.get(p) ?? 0) + 1); }
          return out;
        }
        throw new Error('too much contention');
      },
    }),
  };
});
vi.mock('@/lib/session-guard', () => {
  class SessionError extends Error { status: number; constructor(m: string, s: number) { super(m); this.status = s; } }
  return {
    SessionError,
    requireSignedInAction: async () => { if (!auth.signedIn) throw new SessionError('Please sign in.', 401); },
    requireSchoolMember: async (sid: string) => {
      if (!auth.signedIn) throw new SessionError('Please sign in.', 401);
      if (!auth.schools.has(sid)) throw new SessionError('You are not a member of this school.', 403);
      return { uid: auth.uid };
    },
  };
});
vi.mock('@/ai/genkit', () => ({ ai: { generate: (...a: any[]) => { aiState.calls++; return (aiState.fn as any)(...a); } } }));

import { refundStaleCharges } from './credits-server';
import { generateLearningInsights } from '@/ai/flows/learning-analytics';

const flowSrc = () => readFileSync(resolve(__dirname, '../ai/flows/learning-analytics.ts'), 'utf8');
const bal = (s = 's1') => db.docs.get(`schools/${s}`).aiCredits as number;
const ledgerKeys = (s = 's1') => [...db.docs.keys()].filter(k => k.startsWith(`schools/${s}/credit_ledger/`));
const good = { output: { atRiskStudents: [{ studentName: 'A', riskLevel: 'High', reason: 'r', intervention: 'i' }], classTrends: 't', teachingStrategy: 's' } };
const classData = [{ studentName: 'A', attendanceRate: 50, averageGrade: 40, missedAssessments: 3 }];
const call = (over: Record<string, any> = {}) => generateLearningInsights({ classData, schoolId: 's1', requestId: 'an-1', ...over });
// A rejected call (session guard) and a {success:false} result both mean "refused"; both must leave balance and AI untouched.
const refused = async (p: Promise<any>) => { try { const r = await p; return r && r.success === false; } catch { return true; } };

beforeEach(() => {
  db.docs.clear(); db.ver.clear(); db.conflicts = 0;
  db.docs.set('schools/s1', { aiCredits: 30 }); db.docs.set('schools/s2', { aiCredits: 30 });
  auth.signedIn = true; auth.uid = 'u1'; auth.schools = new Set(['s1']);
  aiState.calls = 0; aiState.fn = async () => good;
});

describe('P2A-039: one logical analytics operation costs exactly 10 credits', () => {
  it('a successful analysis charges 10 once, runs the AI once and marks the ledger entry completed', async () => {
    const r = await call();
    expect(r.success).toBe(true);
    expect(bal()).toBe(20); expect(aiState.calls).toBe(1);
    const keys = ledgerKeys(); expect(keys).toHaveLength(1);
    expect(db.docs.get(keys[0]).status).toBe('completed'); expect(db.docs.get(keys[0]).amount).toBe(10);
  });
  it('the client page no longer spends credits itself (the original double charge path is gone from the source)', () => {
    const page = readFileSync(resolve(__dirname, '../app/dashboard/academics/analytics/page.tsx'), 'utf8');
    expect(page).not.toMatch(/checkAndSpendCredits/);
    expect(page).toMatch(/generateLearningInsights\(/);
    const flow = readFileSync(resolve(__dirname, '../ai/flows/learning-analytics.ts'), 'utf8');
    expect(flow).not.toMatch(/checkAndSpendCredits/);
    expect((flow.match(/chargeCreditsIdempotent\(/g) || []).length).toBe(1);
  });
  it('the price is fixed on the server (10) and cannot be influenced by the caller', async () => {
    await generateLearningInsights({ classData, schoolId: 's1', requestId: 'an-1', amount: 1, cost: 0 } as any);
    expect(bal()).toBe(20);
  });
});

describe('failure, refund and invalid output', () => {
  it('AI throws -> full refund, entry refunded, success=false', async () => {
    aiState.fn = async () => { throw new Error('model down'); };
    const r = await call();
    expect(r.success).toBe(false); expect(bal()).toBe(30);
    expect(db.docs.get(ledgerKeys()[0]).status).toBe('refunded');
  });
  it('AI returns null output -> full refund', async () => {
    aiState.fn = async () => ({ output: null });
    const r = await call();
    expect(r.success).toBe(false); expect(bal()).toBe(30);
  });
  // Version-aware: 338f6e5a/47e4fcdb delivered and charged a schema-valid but empty report (documented gap); a later change adds isSubstantiveReport.
  it('empty (schema-valid) analysis: either refused AND refunded (isSubstantiveReport present) or, in older versions, delivered and charged (documented gap)', async () => {
    aiState.fn = async () => ({ output: { atRiskStudents: [], classTrends: '', teachingStrategy: '' } });
    const r = await call();
    if (/isSubstantiveReport/.test(flowSrc())) { expect(r.success).toBe(false); expect(bal()).toBe(30); expect(db.docs.get(ledgerKeys()[0]).status).toBe('refunded'); }
    else { expect(r.success).toBe(true); expect(bal()).toBe(20); }
  });
});

describe('retry, duplicate and concurrent submissions', () => {
  it('re-sending the same requestId after success is refused: no second AI call, no second charge', async () => {
    await call();
    const again = await call();
    expect(again.success).toBe(false); expect(aiState.calls).toBe(1); expect(bal()).toBe(20);
  });
  it('re-sending the same requestId after a refunded failure is refused (a fresh request id is required)', async () => {
    aiState.fn = async () => { throw new Error('x'); };
    await call();
    aiState.fn = async () => good;
    const again = await call();
    expect(again.success).toBe(false); expect(bal()).toBe(30); expect(aiState.calls).toBe(1);
  });
  it('10 concurrent submissions with ONE requestId: exactly one charge and one AI run', async () => {
    const rs = await Promise.all(Array.from({ length: 10 }, () => call()));
    expect(rs.filter(r => r.success)).toHaveLength(1);
    expect(bal()).toBe(20); expect(aiState.calls).toBe(1); expect(ledgerKeys()).toHaveLength(1);
  });
  it('legitimate separate requests (different ids) are separate charges', async () => {
    await call({ requestId: 'a' }); await call({ requestId: 'b' });
    expect(bal()).toBe(10);
  });
  it('no requestId: refused before any charge when the flow requires a stable id; older versions generated a fresh id per call so repeated calls were all charged (documented limitation)', async () => {
    const r1 = await call({ requestId: undefined }); await call({ requestId: undefined });
    if (/A valid requestId is required/.test(flowSrc())) { expect(r1.success).toBe(false); expect(bal()).toBe(30); expect(aiState.calls).toBe(0); }
    else { expect(bal()).toBe(10); expect(aiState.calls).toBe(2); }
  });
  it('insufficient balance: no AI call, no ledger entry, balance untouched', async () => {
    db.docs.set('schools/s1', { aiCredits: 9 });
    const r = await call();
    expect(r.success).toBe(false); expect(aiState.calls).toBe(0); expect(bal()).toBe(9); expect(ledgerKeys()).toHaveLength(0);
  });
  it('balance 10, five concurrent distinct requests -> exactly one succeeds, never negative', async () => {
    db.docs.set('schools/s1', { aiCredits: 10 });
    const rs = await Promise.all([1, 2, 3, 4, 5].map(i => call({ requestId: `c${i}` })));
    expect(rs.filter(r => r.success)).toHaveLength(1); expect(bal()).toBe(0); expect(aiState.calls).toBe(1);
  });
});

describe('authorisation', () => {
  it('a member of another school cannot spend this school\'s credits', async () => {
    auth.schools = new Set(['s2']);
    expect(await refused(call())).toBe(true);
    expect(bal('s1')).toBe(30); expect(aiState.calls).toBe(0); expect(ledgerKeys('s1')).toHaveLength(0);
  });
  it('a signed-out caller is refused before any charge or AI call', async () => {
    auth.signedIn = false;
    expect(await refused(call())).toBe(true);
    expect(bal()).toBe(30); expect(aiState.calls).toBe(0);
  });
  it('unsafe requestIds are refused before any charge', async () => {
    for (const bad of ['a/b', 'x'.repeat(300)]) expect(await refused(call({ requestId: bad }))).toBe(true);
    expect(bal()).toBe(30); expect(aiState.calls).toBe(0);
  });
});

describe('stale-charge reconciliation (library function used by the proposed job)', () => {
  const seed = (id: string, status: string, ageMin: number, amount = 10) =>
    db.docs.set(`schools/s1/credit_ledger/${id}`, { status, amount, chargedAt: Date.now() - ageMin * 60000, uid: 'u1' });
  it('refunds only charged entries older than the cut-off; active (young) and completed entries are untouched', async () => {
    db.docs.set('schools/s1', { aiCredits: 0 });
    seed('old-charged', 'charged', 60); seed('young-charged', 'charged', 1); seed('old-completed', 'completed', 60);
    const n = await refundStaleCharges('s1', 15 * 60000);
    expect(n).toBe(1); expect(bal()).toBe(10);
    expect(db.docs.get('schools/s1/credit_ledger/young-charged').status).toBe('charged');
    expect(db.docs.get('schools/s1/credit_ledger/old-completed').status).toBe('completed');
  });
  it('running the reconciliation twice, or twice concurrently, returns credits once', async () => {
    db.docs.set('schools/s1', { aiCredits: 0 }); seed('old', 'charged', 60);
    const rs = await Promise.all([refundStaleCharges('s1', 15 * 60000), refundStaleCharges('s1', 15 * 60000)]);
    expect(rs.reduce((a, b) => a + b, 0)).toBe(1); expect(bal()).toBe(10);
    expect(await refundStaleCharges('s1', 15 * 60000)).toBe(0); expect(bal()).toBe(10);
  });
  it('race: an operation completing while the sweep runs is never refunded after completion (exactly one outcome)', async () => {
    for (let i = 0; i < 40; i++) {
      db.docs.clear(); db.ver.clear(); db.docs.set('schools/s1', { aiCredits: 0 }); seed('k', 'charged', 60);
      const { markChargeCompleted } = await import('./credits-server');
      await Promise.all([markChargeCompleted('s1', 'k'), refundStaleCharges('s1', 15 * 60000)]);
      const st = db.docs.get('schools/s1/credit_ledger/k').status;
      expect(['completed', 'refunded']).toContain(st);
      expect(bal()).toBe(st === 'refunded' ? 10 : 0);   // credits returned iff refunded: never both completed AND refunded
    }
  });
  it('REGRESSION P2A-042 (was it.fails while the defect existed; verified fixed at 47e4fcdb): the ledger stores the charge time as `chargedAt`; the dry-run script reads createdAt/createdAtMs', () => {
    const lib = readFileSync(resolve(__dirname, './credits-server.ts'), 'utf8');
    const script = readFileSync(resolve(__dirname, '../../scripts/migrations/reconcile-stale-credits.mjs'), 'utf8');
    expect(lib).toMatch(/chargedAt: new Date\(\)/);
    expect(script).toMatch(/chargedAt/);          // FAILS until the script reads the field the ledger really writes
  });
});
