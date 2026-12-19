/**
 * Independent credit-transaction integrity tests (auditor-authored, P2A-036 / R5).
 * Unlike credits-server.test.ts, the in-memory Firestore here implements OPTIMISTIC CONCURRENCY (versioned reads, commit-time validation,
 * automatic retry) and yields between reads, so Promise.all() really interleaves transactions the way Firestore does. The sequential
 * mock used by the developer tests cannot expose lost updates or double refunds.
 *
 * Covers: duplicate logical requests, retry-id reuse, concurrent requests, duplicate refunds, refund amounts, unauthorised school/user,
 * interrupted operations, stale-charge recovery, successful completion, invalid/incomplete AI output, concurrent completion vs refund,
 * and the real think-tank flows end to end (session guard + AI mocked).
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';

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
              // Snapshot at CALL time (as Firestore does), THEN yield so other transactions can commit before this one finishes:
              // that is what makes a stale read detectable at commit time.
              reads.set(r.path, db.ver.get(r.path) ?? 0);
              const d = db.docs.get(r.path); const snap = d ? structuredClone(d) : undefined; const exists = db.docs.has(r.path);
              await new Promise(res => setTimeout(res, 0));
              return { exists, data: () => snap };
            },
            update: (r: any, d: any) => { writes.push([r.path, d, 'u']); },
            set: (r: any, d: any) => { writes.push([r.path, d, 's']); },
          };
          const out = await fn(t);
          for (const [p, v] of reads) if ((db.ver.get(p) ?? 0) !== v) { db.conflicts++; continue outer; }   // optimistic validation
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

import { chargeCreditsOnce, refundChargeOnce, markChargeCompleted, refundSchoolCredits, refundStaleCharges } from './credits-server';
import { chargeCreditsIdempotent } from '@/app/actions/credits';
import { generateTriviaQuiz, generateDetectiveCase } from '@/ai/flows/think-tank';

const bal = (s = 's1') => db.docs.get(`schools/${s}`).aiCredits as number;
const entry = (k: string, s = 's1') => db.docs.get(`schools/${s}/credit_ledger/${k}`);
const ledgerCount = (s = 's1') => [...db.docs.keys()].filter(k => k.startsWith(`schools/${s}/credit_ledger/`)).length;
const goodQ = (n: number) => ({ question: `Q${n}?`, options: ['a', 'b', 'c', 'd'], correctAnswer: 'a', explanation: 'because' });
const quiz = (valid: number, invalid = 0) => ({ output: { questions: [...Array.from({ length: valid }, (_, i) => goodQ(i)), ...Array.from({ length: invalid }, () => ({ question: 'bad', options: ['x', 'x', 'y', 'z'], correctAnswer: 'w', explanation: '' }))] } });
const input = (over: Record<string, any> = {}) => ({ targetGroup: 'Junior (JHS)', category: 'Science', schoolId: 's1', requestId: 'req-1', ...over });

beforeEach(() => {
  db.docs.clear(); db.ver.clear(); db.conflicts = 0;
  db.docs.set('schools/s1', { aiCredits: 20 }); db.docs.set('schools/s2', { aiCredits: 20 });
  auth.signedIn = true; auth.uid = 'u1'; auth.schools = new Set(['s1']);
  aiState.calls = 0; aiState.fn = async () => quiz(5);
});

describe('harness sanity: the mock really interleaves and detects conflicts', () => {
  it('concurrent transactions conflict and retry rather than losing updates', async () => {
    await Promise.all([1, 2, 3, 4, 5].map(i => chargeCreditsOnce('s1', 1, `k${i}`)));
    expect(bal()).toBe(15);
    expect(db.conflicts).toBeGreaterThan(0);          // if this were 0 the concurrency tests below would prove nothing
  });
});

describe('duplicate logical requests and retry-id reuse', () => {
  it('10 concurrent charges with ONE key debit once; exactly one caller gets the charge, the rest are told "already processed"', async () => {
    const rs = await Promise.all(Array.from({ length: 10 }, () => chargeCreditsIdempotent('s1', 2, 'req-1', 'think-tank-trivia')));
    expect(rs.filter(r => r.success)).toHaveLength(1);
    expect(rs.filter(r => r.alreadyCharged)).toHaveLength(9);
    expect(bal()).toBe(18); expect(ledgerCount()).toBe(1);
  });
  it('re-using a requestId after a SUCCESSFUL generation does not run the AI again and is not charged again', async () => {
    await generateTriviaQuiz(input());
    expect(aiState.calls).toBe(1); expect(bal()).toBe(18);
    await expect(generateTriviaQuiz(input())).rejects.toThrow(/already processed/i);
    expect(aiState.calls).toBe(1); expect(bal()).toBe(18);
  });
  it('re-using a requestId after a FAILED (refunded) generation does not run the AI or charge', async () => {
    aiState.fn = async () => { throw new Error('model down'); };
    await expect(generateTriviaQuiz(input())).rejects.toThrow();
    expect(bal()).toBe(20); expect(entry('u1_req-1_think-tank-trivia').status).toBe('refunded');
    aiState.fn = async () => quiz(5);
    await expect(generateTriviaQuiz(input())).rejects.toThrow(/refunded|start a new one/i);
    expect(aiState.calls).toBe(1); expect(bal()).toBe(20);
  });
  it('the same requestId used for a DIFFERENT step is a different ledger key (no cross-step replay)', async () => {
    await generateTriviaQuiz(input());
    aiState.fn = async () => ({ output: { scenario: 's', question: 'q', options: ['a', 'b', 'c', 'd'], correctAnswer: 'a', explanation: 'e' } });
    await generateDetectiveCase({ targetGroup: 'Junior (JHS)', schoolId: 's1', requestId: 'req-1' });
    expect(bal()).toBe(16); expect(ledgerCount()).toBe(2);
  });
  it('KNOWN LIMITATION (documented, not a defect of the ledger): two clicks that carry DIFFERENT requestIds are two logical requests and are both charged; only a UI in-flight guard prevents it', async () => {
    await Promise.all([generateTriviaQuiz(input({ requestId: 'click-1' })), generateTriviaQuiz(input({ requestId: 'click-2' }))]);
    expect(bal()).toBe(16); expect(aiState.calls).toBe(2);
  });
  it('requestId cannot be crafted to collide with another user (uid is part of the key)', async () => {
    await generateTriviaQuiz(input());
    auth.uid = 'u2';
    await generateTriviaQuiz(input());                         // same requestId, other user -> its own charge
    expect(bal()).toBe(16); expect(ledgerCount()).toBe(2);
  });
  it('unsafe or oversized request ids are rejected before any charge', async () => {
    for (const bad of ['a/b', 'x'.repeat(300), '../..']) {
      const r = await chargeCreditsIdempotent('s1', 2, bad, 'step');
      expect(r.success).toBe(false);
    }
    expect(bal()).toBe(20); expect(ledgerCount()).toBe(0);
  });
});

describe('concurrent requests against a limited balance', () => {
  it('never overspends: balance 5, ten concurrent distinct 2-credit charges -> exactly two succeed, balance 1', async () => {
    db.docs.set('schools/s1', { aiCredits: 5 });
    const rs = await Promise.all(Array.from({ length: 10 }, (_, i) => chargeCreditsOnce('s1', 2, `k${i}`)));
    expect(rs.filter(r => r.success)).toHaveLength(2);
    expect(bal()).toBe(1); expect(ledgerCount()).toBe(2);
  });
});

describe('refunds', () => {
  it('ten concurrent refunds of one charge return the credits exactly once', async () => {
    await chargeCreditsOnce('s1', 5, 'k');
    const rs = await Promise.all(Array.from({ length: 10 }, () => refundChargeOnce('s1', 'k')));
    expect(rs.filter(Boolean)).toHaveLength(1); expect(bal()).toBe(20);
  });
  it('the refund amount is the LEDGER amount (cannot be inflated by the caller); refund of an unknown or other-school key refunds nothing', async () => {
    await chargeCreditsOnce('s1', 5, 'k');
    expect(await refundChargeOnce('s2', 'k')).toBe(false);     // key belongs to s1's ledger, not s2's
    expect(await refundChargeOnce('s1', 'nope')).toBe(false);
    expect(bal('s2')).toBe(20); expect(bal()).toBe(15);
    expect(await refundChargeOnce('s1', 'k')).toBe(true);
    expect(bal()).toBe(20);                                    // exactly the 5 charged, no more
  });
  it('concurrent completion vs refund: exactly one wins and the balance matches the winner (100 trials)', async () => {
    for (let i = 0; i < 100; i++) {
      db.docs.set('schools/s1', { aiCredits: 20 }); db.docs.delete(`schools/s1/credit_ledger/c${i}`);
      await chargeCreditsOnce('s1', 5, `c${i}`);
      const [, refunded] = await Promise.all([markChargeCompleted('s1', `c${i}`), refundChargeOnce('s1', `c${i}`)]);
      const st = entry(`c${i}`).status;
      expect(['completed', 'refunded']).toContain(st);
      expect(bal()).toBe(st === 'completed' ? 15 : 20);
      expect(refunded).toBe(st === 'refunded');
    }
  }, 60_000);
  it('LEGACY RISK (evidence for the caller inventory): refundSchoolCredits is a BLIND increment — it refunds with no charge and can be applied repeatedly', async () => {
    await refundSchoolCredits('s1', 5); await refundSchoolCredits('s1', 5);
    expect(bal()).toBe(30);
  });
});

describe('authorisation', () => {
  it('a member of another school cannot charge s1 (no debit, no ledger entry), and cannot refund it either', async () => {
    auth.schools = new Set(['s2']);
    const r = await chargeCreditsIdempotent('s1', 2, 'req-x', 'step');
    expect(r.success).toBe(false); expect(bal()).toBe(20); expect(ledgerCount()).toBe(0);
    await expect(generateTriviaQuiz(input())).rejects.toThrow();
    expect(aiState.calls).toBe(0); expect(bal()).toBe(20);
  });
  it('a signed-out caller is refused before any AI call or debit', async () => {
    auth.signedIn = false;
    await expect(generateTriviaQuiz(input())).rejects.toThrow();
    expect(aiState.calls).toBe(0); expect(bal()).toBe(20); expect(ledgerCount()).toBe(0);
  });
  it('invalid amounts are refused (0, negative, NaN, above cap)', async () => {
    for (const c of [0, -2, NaN, 501]) expect((await chargeCreditsIdempotent('s1', c, 'r', 's')).success).toBe(false);
    expect(bal()).toBe(20);
  });
});

describe('real flows: success, invalid AI output, interruption', () => {
  it('success: 5 valid questions -> ledger "completed", debited once, not refundable automatically', async () => {
    const r = await generateTriviaQuiz(input());
    expect(r.questions).toHaveLength(5);
    expect(entry('u1_req-1_think-tank-trivia').status).toBe('completed'); expect(bal()).toBe(18);
    expect(await refundChargeOnce('s1', 'u1_req-1_think-tank-trivia')).toBe(false);
  });
  it.each([[4, 1], [3, 2], [0, 5], [0, 0]])('incomplete or invalid AI output (%i valid, %i invalid) -> fully refunded, error thrown, nothing "completed"', async (valid, invalid) => {
    aiState.fn = async () => quiz(valid, invalid);
    await expect(generateTriviaQuiz(input())).rejects.toThrow();
    expect(bal()).toBe(20); expect(entry('u1_req-1_think-tank-trivia').status).toBe('refunded');
  });
  it('AI returns nothing / throws / returns malformed shape -> refunded', async () => {
    for (const [i, fn] of [[1, async () => ({ output: null })], [2, async () => { throw new Error('boom'); }], [3, async () => ({ output: { questions: 'nope' } })]] as const) {
      aiState.fn = fn as any;
      await expect(generateTriviaQuiz(input({ requestId: `r${i}` }))).rejects.toThrow();
      expect(entry(`u1_r${i}_think-tank-trivia`).status).toBe('refunded');
    }
    expect(bal()).toBe(20);
  });
  it('interrupted operation: a charge whose server died before completing stays "charged", is refunded by the stale sweep exactly once, and not before it is old', async () => {
    await chargeCreditsOnce('s1', 5, 'crashed');             // server dies here: neither completed nor refunded
    expect(entry('crashed').status).toBe('charged'); expect(bal()).toBe(15);
    expect(await refundStaleCharges('s1')).toBe(0);          // too recent
    entry('crashed').chargedAt = new Date(Date.now() - 3600_000);
    const [a, b] = await Promise.all([refundStaleCharges('s1'), refundStaleCharges('s1')]);
    expect(a + b).toBe(1); expect(bal()).toBe(20);
  });
  it('interrupted operation + replay: after a crash the user cannot simply retry the same requestId (must start a new request); the charge is held until the sweep', async () => {
    await chargeCreditsOnce('s1', 2, 'u1_req-1_think-tank-trivia');   // crash after charge, before AI
    await expect(generateTriviaQuiz(input())).rejects.toThrow(/already processed/i);
    expect(aiState.calls).toBe(0); expect(bal()).toBe(18);
  });
});
