/**
 * Learning Analytics credit-integrity integration tests (P2A-039).
 *
 * Uses an optimistic-concurrency in-memory Firestore mock (matching credits-integrity.independent.test.ts)
 * to verify `generateLearningInsights` end-to-end:
 *   1. One authorized logical request charges exactly 10 credits (never 20).
 *   2. Duplicate retry with the same `requestId` does not incur another charge or re-run AI.
 *   3. Two legitimate separate requests charge 10 credits each (20 total).
 *   4. AI failure or null output refunds 10 credits atomically.
 *   5. Unauthorized user (signed-out or wrong school) cannot charge another school's account.
 *   6. Concurrent completion vs refund race settles cleanly without double-refunding.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

const db = vi.hoisted(() => ({ docs: new Map<string, any>(), ver: new Map<string, number>(), conflicts: 0 }));
const auth = vi.hoisted(() => ({ signedIn: true, uid: 'teacher-1', schools: new Set<string>(['school-1']) }));
const aiState = vi.hoisted(() => ({ calls: 0, fn: async (): Promise<any> => ({ output: null }) }));

vi.mock('@/lib/firebaseAdmin', () => {
  const ref = (path: string): any => ({
    path,
    collection: (c: string) => ({
      doc: (id: string) => ref(`${path}/${c}/${id}`),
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
              const d = db.docs.get(r.path);
              const snap = d ? structuredClone(d) : undefined;
              const exists = db.docs.has(r.path);
              await new Promise((res) => setTimeout(res, 0));
              return { exists, data: () => snap };
            },
            update: (r: any, d: any) => {
              writes.push([r.path, d, 'u']);
            },
            set: (r: any, d: any) => {
              writes.push([r.path, d, 's']);
            },
          };
          const out = await fn(t);
          for (const [p, v] of reads) {
            if ((db.ver.get(p) ?? 0) !== v) {
              db.conflicts++;
              continue outer;
            }
          }
          for (const [p, d, kind] of writes) {
            db.docs.set(p, kind === 's' ? d : { ...db.docs.get(p), ...d });
            db.ver.set(p, (db.ver.get(p) ?? 0) + 1);
          }
          return out;
        }
        throw new Error('too much contention');
      },
    }),
  };
});

vi.mock('@/lib/session-guard', () => {
  class SessionError extends Error {
    status: number;
    constructor(m: string, s: number) {
      super(m);
      this.status = s;
    }
  }
  return {
    SessionError,
    requireSignedInAction: async () => {
      if (!auth.signedIn) throw new SessionError('Please sign in.', 401);
    },
    requireSchoolMember: async (sid: string) => {
      if (!auth.signedIn) throw new SessionError('Please sign in.', 401);
      if (!auth.schools.has(sid)) throw new SessionError('You are not a member of this school.', 403);
      return { uid: auth.uid };
    },
  };
});

vi.mock('@/ai/genkit', () => ({
  ai: {
    generate: (...a: any[]) => {
      aiState.calls++;
      return (aiState.fn as any)(...a);
    },
  },
}));

import { generateLearningInsights } from '@/ai/flows/learning-analytics';
import { markChargeCompleted, refundChargeOnce } from '@/lib/credits-server';

const bal = (s = 'school-1') => db.docs.get(`schools/${s}`)?.aiCredits as number;
const entry = (k: string, s = 'school-1') => db.docs.get(`schools/${s}/credit_ledger/${k}`);
const ledgerCount = (s = 'school-1') =>
  [...db.docs.keys()].filter((k) => k.startsWith(`schools/${s}/credit_ledger/`)).length;

const sampleReport = {
  atRiskStudents: [
    {
      studentName: 'Ama Mensah',
      riskLevel: 'High' as const,
      reason: 'Low grade (42%) despite 95% attendance.',
      intervention: 'Schedule 1-on-1 phonics and numeracy diagnostic.',
    },
  ],
  classTrends: 'Strong positive correlation between attendance and continuous assessment.',
  teachingStrategy: 'Form small remedial groups for silent strugglers.',
};

const sampleClassData = [{ name: 'Ama Mensah', avgScore: 42, attendanceRate: 95 }];

beforeEach(() => {
  db.docs.clear();
  db.ver.clear();
  db.conflicts = 0;
  db.docs.set('schools/school-1', { aiCredits: 30 });
  db.docs.set('schools/school-2', { aiCredits: 30 });
  auth.signedIn = true;
  auth.uid = 'teacher-1';
  auth.schools = new Set(['school-1']);
  aiState.calls = 0;
  aiState.fn = async () => ({ output: sampleReport });
});

describe('P2A-039: Learning Analytics authoritative 10-credit ledger integration', () => {
  it('charges exactly 10 credits (never 20) for one authorized logical request and marks ledger completed', async () => {
    const res = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-1',
      requestId: 'analytics-req-1',
    });

    expect(res.success).toBe(true);
    expect(res.data).toEqual(sampleReport);
    expect(aiState.calls).toBe(1);
    expect(bal('school-1')).toBe(20);
    expect(ledgerCount('school-1')).toBe(1);
    expect(entry('teacher-1_analytics-req-1_learning-analytics-insights')?.status).toBe('completed');
  });

  it('duplicate retry with the same requestId does not incur another charge or re-run AI', async () => {
    const first = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-1',
      requestId: 'analytics-req-dup',
    });
    expect(first.success).toBe(true);
    expect(bal('school-1')).toBe(20);

    const retry = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-1',
      requestId: 'analytics-req-dup',
    });
    expect(retry.success).toBe(false);
    expect(retry.error).toMatch(/already processed/i);
    expect(aiState.calls).toBe(1);
    expect(bal('school-1')).toBe(20);
    expect(ledgerCount('school-1')).toBe(1);
  });

  it('two legitimate separate requests charge 10 credits each (20 total)', async () => {
    const [r1, r2] = await Promise.all([
      generateLearningInsights({ classData: sampleClassData, schoolId: 'school-1', requestId: 'analytics-a' }),
      generateLearningInsights({ classData: sampleClassData, schoolId: 'school-1', requestId: 'analytics-b' }),
    ]);

    expect(r1.success).toBe(true);
    expect(r2.success).toBe(true);
    expect(aiState.calls).toBe(2);
    expect(bal('school-1')).toBe(10);
    expect(ledgerCount('school-1')).toBe(2);
  });

  it('AI failure or null output refunds 10 credits atomically and records refunded status', async () => {
    aiState.fn = async () => {
      throw new Error('upstream model timeout');
    };
    const rErr = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-1',
      requestId: 'analytics-fail-1',
    });
    expect(rErr.success).toBe(false);
    expect(bal('school-1')).toBe(30);
    expect(entry('teacher-1_analytics-fail-1_learning-analytics-insights')?.status).toBe('refunded');

    aiState.fn = async () => ({ output: null });
    const rNull = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-1',
      requestId: 'analytics-fail-2',
    });
    expect(rNull.success).toBe(false);
    expect(bal('school-1')).toBe(30);
    expect(entry('teacher-1_analytics-fail-2_learning-analytics-insights')?.status).toBe('refunded');
  });

  it('unauthorized user (wrong school or signed-out) cannot charge another school account', async () => {
    const wrongSchool = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-2',
      requestId: 'analytics-unauth-1',
    });
    expect(wrongSchool.success).toBe(false);
    expect(bal('school-2')).toBe(30);
    expect(ledgerCount('school-2')).toBe(0);
    expect(aiState.calls).toBe(0);

    auth.signedIn = false;
    await expect(
      generateLearningInsights({
        classData: sampleClassData,
        schoolId: 'school-1',
        requestId: 'analytics-unauth-2',
      }),
    ).rejects.toThrow(/sign in/i);
    expect(bal('school-1')).toBe(30);
    expect(ledgerCount('school-1')).toBe(0);
    expect(aiState.calls).toBe(0);
  });

  it('concurrent completion vs refund race settles to one final state without corrupting balance', async () => {
    const key = 'teacher-1_analytics-race_learning-analytics-insights';
    db.docs.set(`schools/school-1/credit_ledger/${key}`, {
      amount: 10,
      status: 'charged',
      createdAtMs: Date.now(),
    });
    db.docs.set('schools/school-1', { aiCredits: 20 });

    await Promise.all([
      markChargeCompleted('school-1', key),
      refundChargeOnce('school-1', key),
    ]);

    const finalEntry = entry(key);
    expect(['completed', 'refunded']).toContain(finalEntry.status);
    if (finalEntry.status === 'completed') {
      expect(bal('school-1')).toBe(20);
    } else {
      expect(bal('school-1')).toBe(30);
    }
  });

  it('rejects missing or blank requestId before charging or calling AI (no silent duplicate charges)', async () => {
    const rMissing = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-1',
    });
    const rBlank = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-1',
      requestId: '   ',
    });
    expect(rMissing.success).toBe(false);
    expect(rBlank.success).toBe(false);
    expect(rMissing.error).toMatch(/requestId/i);
    expect(bal('school-1')).toBe(30);
    expect(ledgerCount('school-1')).toBe(0);
    expect(aiState.calls).toBe(0);
  });

  it('refunds 10 credits when AI returns a schema-valid but empty/unusable report', async () => {
    aiState.fn = async () => ({
      output: { atRiskStudents: [], classTrends: '   ', teachingStrategy: '' },
    });
    const r = await generateLearningInsights({
      classData: sampleClassData,
      schoolId: 'school-1',
      requestId: 'analytics-empty-out',
    });
    expect(r.success).toBe(false);
    expect(bal('school-1')).toBe(30);
    expect(entry('teacher-1_analytics-empty-out_learning-analytics-insights')?.status).toBe('refunded');
  });

  it('rejects empty or oversized classData before charging or calling AI', async () => {
    const rEmpty = await generateLearningInsights({
      classData: [],
      schoolId: 'school-1',
      requestId: 'analytics-empty-data',
    });
    const rOversized = await generateLearningInsights({
      classData: Array.from({ length: 501 }, (_, i) => ({ name: `Student ${i}` })),
      schoolId: 'school-1',
      requestId: 'analytics-oversized-data',
    });
    expect(rEmpty.success).toBe(false);
    expect(rOversized.success).toBe(false);
    expect(bal('school-1')).toBe(30);
    expect(ledgerCount('school-1')).toBe(0);
    expect(aiState.calls).toBe(0);
  });
});
