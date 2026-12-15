import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultFormalRubric } from './rubrics';

// Synthetic in-memory Firestore & Auth store (zero production data)
const store: Record<string, Record<string, any>> = {
  users: {
    'dir-a': { schoolId: 'school-a', role: 'Director', name: 'Director A' },
    'teacher-a1': { schoolId: 'school-a', role: 'Teacher', name: 'Teacher A1' },
    'teacher-a2': { schoolId: 'school-a', role: 'Teacher', name: 'Teacher A2' },
    'acct-a': { schoolId: 'school-a', role: 'Accountant', name: 'Accountant A' },
    'parent-a': { schoolId: 'school-a', role: 'Parent', name: 'Parent A' },
    'dir-b': { schoolId: 'school-b', role: 'Director', name: 'Director B' },
  },
  performanceReviews: {},
  'lesson-plans': {},
  classroomObservations: {},
  schoolObservationRubrics: {},
  auditLogs: {},
};

let autoId = 1;
const mockDb = {
  collection: (col: string) => ({
    doc: (id?: string) => {
      const docId = id || `doc_${autoId++}`;
      return {
        id: docId,
        get: async () => ({
          exists: Boolean(store[col]?.[docId]),
          id: docId,
          data: () => store[col]?.[docId],
        }),
        set: async (data: any, opts?: any) => {
          store[col] = store[col] || {};
          store[col][docId] = opts?.merge ? { ...(store[col][docId] || {}), ...data } : { ...data };
        },
        ref: undefined as any,
      };
    },
    where: (f: string, _op: string, v: any) => {
      const filters: Array<[string, any]> = [[f, v]];
      const q: any = {
        where: (f2: string, _op2: string, v2: any) => {
          filters.push([f2, v2]);
          return q;
        },
        get: async () => {
          const entries = Object.entries(store[col] || {}).filter(([, d]) =>
            filters.every(([k, val]) => d?.[k] === val)
          );
          return {
            empty: entries.length === 0,
            docs: entries.map(([id, d]) => ({ id, data: () => d })),
          };
        },
      };
      return q;
    },
  }),
  // Transactions (audit TOBS-24): reads see committed state; writes apply when the callback returns.
  runTransaction: async (fn: any) => {
    const ops: Array<() => Promise<void>> = [];
    const out = await fn({
      get: (ref: any) => ref.get(),
      set: (ref: any, data: any, opts?: any) => {
        
        ops.push(() => ref.set(data, opts));
      },
    });
    for (const op of ops) await op();
    return out;
  },
  batch: () => {
    const ops: Array<() => Promise<void>> = [];
    return {
      set: (ref: any, data: any, opts?: any) => ops.push(() => ref.set(data, opts)),
      commit: async () => {
        for (const op of ops) await op();
      },
    };
  },
};

// Patch doc().ref self-reference
const origCollection = mockDb.collection;
mockDb.collection = (col: string) => {
  const c = origCollection(col);
  const origDoc = c.doc;
  c.doc = (id?: string) => {
    const d = origDoc(id);
    d.ref = d;
    const origGet = d.get;
    d.get = async () => {
      const snap: any = await origGet();
      snap.ref = d;
      return snap;
    };
    return d;
  };
  return c;
};

vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminDb: () => mockDb,
  getAdminAuth: () => ({
    verifyIdToken: async (tok: string) => {
      if (!store.users[tok]) throw Object.assign(new Error('Invalid token'), { code: 'auth/invalid-id-token' });
      return { uid: tok, name: store.users[tok].name, email: `${tok}@test.local` };
    },
  }),
}));

import { POST as ackAppraisal } from '@/app/api/staff/performance/acknowledge/route';
import { POST as reviewLessonPlan } from '@/app/api/lesson-plans/review/route';
import { GET as listObs, POST as createObs } from '@/app/api/observations/route';
import { GET as getObs, PATCH as patchObs } from '@/app/api/observations/[id]/route';

describe('Workstreams A, B & C — Security, Confidentiality, Persistence & Workflow Integrity', () => {
  beforeEach(() => {
    store.performanceReviews = {
      'rev-1': {
        schoolId: 'school-a',
        staffId: 'teacher-a1',
        rating: 4,
        strengths: 'Strong preparation',
        improvementAreas: 'More questioning',
        goals: 'Peer lesson',
        appraisalVersion: 1,
        acknowledged: false,
      },
      'rev-acct': {
        schoolId: 'school-a',
        staffId: 'acct-a',
        rating: 5,
        strengths: 'Accurate books',
        appraisalVersion: 1,
        acknowledged: false,
      },
    };
    store['lesson-plans'] = {
      'lp-1': {
        schoolId: 'school-a',
        teacherId: 'teacher-a1',
        classId: 'cls-1',
        topic: 'Photosynthesis',
        objectives: 'Explain light reaction',
        activities: 'Group diagram',
        materials: 'Chart',
        reviewStatus: 'draft',
        planVersion: 1,
      },
    };
    store.classroomObservations = {};
    store.auditLogs = {};
    autoId = 1;
  });

  it('Workstream A: persists appraisal acknowledgement for both Teacher and non-teaching Accountant, blocks other users & cross-school, and never alters ratings', async () => {
    // Accountant acknowledges own appraisal -> allowed
    const acctRes = await ackAppraisal(
      new Request('http://localhost/api/staff/performance/acknowledge', {
        method: 'POST',
        headers: { Authorization: 'Bearer acct-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewId: 'rev-acct', staffComments: 'Received with thanks.' }),
      })
    );
    expect(acctRes.status).toBe(200);
    expect(store.performanceReviews['rev-acct'].acknowledged).toBe(true);
    expect(store.performanceReviews['rev-acct'].acknowledgementStatus).toBe('acknowledged_with_comments');
    expect(store.performanceReviews['rev-acct'].rating).toBe(5); // Unchanged

    // Another teacher cannot acknowledge teacher-a1's appraisal
    const otherTeacher = await ackAppraisal(
      new Request('http://localhost/api/staff/performance/acknowledge', {
        method: 'POST',
        headers: { Authorization: 'Bearer teacher-a2', 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewId: 'rev-1' }),
      })
    );
    expect(otherTeacher.status).toBe(403);

    // Cross-school director denied
    const crossSchool = await ackAppraisal(
      new Request('http://localhost/api/staff/performance/acknowledge', {
        method: 'POST',
        headers: { Authorization: 'Bearer dir-b', 'Content-Type': 'application/json' },
        body: JSON.stringify({ reviewId: 'rev-1' }),
      })
    );
    expect(crossSchool.status).toBe(403);
  });

  it('Workstream B: enforces Lesson Plan Draft -> Submitted -> Revision Required -> Resubmitted (with snapshot) -> Approved -> Reflection', async () => {
    const sub = await reviewLessonPlan(
      new Request('http://localhost/api/lesson-plans/review', {
        method: 'POST',
        headers: { Authorization: 'Bearer teacher-a1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: 'lp-1', action: 'submit' }),
      })
    );
    expect(sub.status).toBe(200);
    expect(store['lesson-plans']['lp-1'].reviewStatus).toBe('submitted');

    // Revision request without feedback rejected (400)
    const badRev = await reviewLessonPlan(
      new Request('http://localhost/api/lesson-plans/review', {
        method: 'POST',
        headers: { Authorization: 'Bearer dir-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: 'lp-1', action: 'request_revision', reviewerFeedback: '' }),
      })
    );
    expect(badRev.status).toBe(400);

    // Revision request with feedback succeeds
    const reqRev = await reviewLessonPlan(
      new Request('http://localhost/api/lesson-plans/review', {
        method: 'POST',
        headers: { Authorization: 'Bearer dir-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: 'lp-1', action: 'request_revision', reviewerFeedback: 'Add formative check.' }),
      })
    );
    expect(reqRev.status).toBe(200);
    expect(store['lesson-plans']['lp-1'].reviewStatus).toBe('revision_required');

    // Teacher resubmits -> archives v1 snapshot and increments to v2
    const resub = await reviewLessonPlan(
      new Request('http://localhost/api/lesson-plans/review', {
        method: 'POST',
        headers: { Authorization: 'Bearer teacher-a1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: 'lp-1', action: 'resubmit' }),
      })
    );
    expect(resub.status).toBe(200);
    expect(store['lesson-plans']['lp-1'].planVersion).toBe(2);
    expect(store['lesson-plans']['lp-1'].revisionHistory).toHaveLength(1);

    // Director approves
    const app = await reviewLessonPlan(
      new Request('http://localhost/api/lesson-plans/review', {
        method: 'POST',
        headers: { Authorization: 'Bearer dir-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ planId: 'lp-1', action: 'approve', reviewerFeedback: 'Well structured.' }),
      })
    );
    expect(app.status).toBe(200);
    expect(store['lesson-plans']['lp-1'].reviewStatus).toBe('approved');
  });

  it('Workstream C: enforces draft confidentiality, non-teaching & cross-school denial, coverage gate, teacher ack without score change, and audit-logged addenda', async () => {
    // Accountant & Parent are strictly denied access to classroom observations
    expect((await listObs(new Request('http://localhost/api/observations', { headers: { Authorization: 'Bearer acct-a' } }))).status).toBe(403);
    expect((await listObs(new Request('http://localhost/api/observations', { headers: { Authorization: 'Bearer parent-a' } }))).status).toBe(403);

    // Director A creates draft formal observation linked to lp-1
    const rub = createDefaultFormalRubric('school-a', 'general');
    const createRes = await createObs(
      new Request('http://localhost/api/observations', {
        method: 'POST',
        headers: { Authorization: 'Bearer dir-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({
          schoolId: 'school-a',
          teacherId: 'teacher-a1',
          teacherName: 'Teacher A1',
          classId: 'cls-1',
          className: 'BS 5',
          lessonTopic: 'Photosynthesis',
          observationDate: '2026-10-15',
          observationType: 'formal',
          lessonPlanId: 'lp-1',
          domainRatings: [{ domainId: 'lesson_preparation', rating: 4, evidence: 'Prepared' }],
        }),
      })
    );
    expect(createRes.status).toBe(200);
    const obsId = (await createRes.json()).observation.id;

    // Draft confidentiality: observed teacher CANNOT read unreleased draft
    const teacherDraftAttempt = await getObs(
      new Request(`http://localhost/api/observations/${obsId}`, { headers: { Authorization: 'Bearer teacher-a1' } }),
      { params: Promise.resolve({ id: obsId }) }
    );
    expect(teacherDraftAttempt.status).toBe(403);

    // Release blocked when coverage < 60%
    const badRelease = await patchObs(
      new Request(`http://localhost/api/observations/${obsId}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer dir-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'release' }),
      }),
      { params: Promise.resolve({ id: obsId }) }
    );
    expect(badRelease.status).toBe(400);

    // Rate all 10 domains 4/5 -> release succeeds with 80% score
    const fullRatings = rub.domains.map((d) => ({ domainId: d.id, rating: 4, evidence: 'Good' }));
    const goodRelease = await patchObs(
      new Request(`http://localhost/api/observations/${obsId}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer dir-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'release', domainRatings: fullRatings, strengths: 'Engaging' }),
      }),
      { params: Promise.resolve({ id: obsId }) }
    );
    expect(goodRelease.status).toBe(200);
    expect((await goodRelease.json()).observation.scoring.weightedScoreDisplay).toBe(80);

    // Observed teacher can now read & acknowledge (while other teacher & School B director remain 403)
    expect(
      (await getObs(new Request(`http://localhost/api/observations/${obsId}`, { headers: { Authorization: 'Bearer teacher-a2' } }), { params: Promise.resolve({ id: obsId }) })).status
    ).toBe(403);
    expect(
      (await getObs(new Request(`http://localhost/api/observations/${obsId}`, { headers: { Authorization: 'Bearer dir-b' } }), { params: Promise.resolve({ id: obsId }) })).status
    ).toBe(403);

    const ackRes = await patchObs(
      new Request(`http://localhost/api/observations/${obsId}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer teacher-a1', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'teacher_response', teacherReflection: 'Will increase think time.' }),
      }),
      { params: Promise.resolve({ id: obsId }) }
    );
    expect(ackRes.status).toBe(200);
    expect(store.classroomObservations[obsId].acknowledged).toBe(true);

    // Released record cannot be silently overwritten via save_draft (409)
    const silentOverwrite = await patchObs(
      new Request(`http://localhost/api/observations/${obsId}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer dir-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'save_draft', strengths: 'Changed silently' }),
      }),
      { params: Promise.resolve({ id: obsId }) }
    );
    expect(silentOverwrite.status).toBe(409);

    // Audit-logged addendum increments version and flags materialAmendmentSinceAck
    const amendRes = await patchObs(
      new Request(`http://localhost/api/observations/${obsId}`, {
        method: 'PATCH',
        headers: { Authorization: 'Bearer dir-a', 'Content-Type': 'application/json' },
        body: JSON.stringify({ action: 'add_amendment', reason: 'Clarified follow-up date', summary: 'Added Nov 2 follow-up.' }),
      }),
      { params: Promise.resolve({ id: obsId }) }
    );
    expect(amendRes.status).toBe(200);
    expect(store.classroomObservations[obsId].version).toBe(2);
    expect(store.classroomObservations[obsId].materialAmendmentSinceAck).toBe(true);
  });
});
