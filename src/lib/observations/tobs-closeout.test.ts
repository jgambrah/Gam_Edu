/**
 * GAM EDU — TOBS-28 & TOBS-29 Closeout Verification Suite.
 * Synthetic in-memory Firestore-strict store (rejects `undefined`, zero production data).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultFormalRubric } from './rubrics';
import { buildObservationReportHtml } from './report-html';

type Store = Record<string, Record<string, any>>;
const store: Store = {};
let autoId = 1;

function assertNoUndefined(v: any, path = ''): void {
  if (v === undefined) throw new Error(`Cannot use "undefined" as a Firestore value (field "${path}").`);
  if (Array.isArray(v)) v.forEach((x, i) => assertNoUndefined(x, `${path}.${i}`));
  else if (v && typeof v === 'object' && v.constructor === Object) {
    for (const [k, x] of Object.entries(v)) assertNoUndefined(x, path ? `${path}.${k}` : k);
  }
}

function docRef(col: string, id?: string): any {
  const docId = id || `doc_${autoId++}`;
  const ref: any = {
    id: docId,
    get: async () => ({ exists: Boolean(store[col]?.[docId]), id: docId, ref, data: () => store[col]?.[docId] }),
    set: async (data: any, opts?: any) => {
      assertNoUndefined(data);
      store[col] = store[col] || {};
      store[col][docId] = opts?.merge ? { ...(store[col][docId] || {}), ...data } : { ...data };
    },
  };
  return ref;
}

const mockDb = {
  collection: (col: string) => ({
    doc: (id?: string) => docRef(col, id),
    where: (f: string, _o: string, v: any) => {
      const filters: Array<[string, any]> = [[f, v]];
      const qy: any = {
        where: (f2: string, _o2: string, v2: any) => {
          filters.push([f2, v2]);
          return qy;
        },
        get: async () => {
          const rows = Object.entries(store[col] || {}).filter(([, d]) => filters.every(([k, x]) => d?.[k] === x));
          return { empty: rows.length === 0, docs: rows.map(([id, d]) => ({ id, data: () => d })) };
        },
      };
      return qy;
    },
  }),
  runTransaction: async (fn: (tx: any) => Promise<any>) => {
    const writes: Array<() => Promise<void>> = [];
    const tx = {
      get: async (ref: any) => ref.get(),
      set: (ref: any, data: any, opts?: any) => {
        assertNoUndefined(data);
        writes.push(() => ref.set(data, opts));
      },
    };
    const res = await fn(tx);
    for (const w of writes) await w();
    return res;
  },
  batch: () => {
    const ops: Array<() => Promise<void>> = [];
    return {
      set: (ref: any, data: any, opts?: any) => {
        assertNoUndefined(data);
        ops.push(() => ref.set(data, opts));
      },
      commit: async () => {
        for (const op of ops) await op();
      },
    };
  },
};

vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminDb: () => mockDb,
  getAdminAuth: () => ({
    verifyIdToken: async (tok: string) => {
      if (!store.users?.[tok]) throw Object.assign(new Error('Invalid token'), { code: 'auth/invalid-id-token' });
      return { uid: tok, name: store.users[tok].name, email: `${tok}@test.local` };
    },
  }),
}));

import { POST as amendAppraisal } from '@/app/api/staff/performance/amend/route';
import { POST as createObs } from '@/app/api/observations/route';
import { PATCH as patchObs } from '@/app/api/observations/[id]/route';

const reqJson = (url: string, who: string, body: any, method = 'POST') =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { Authorization: `Bearer ${who}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const patch = (who: string, id: string, body: any) =>
  patchObs(reqJson(`/api/observations/${id}`, who, body, 'PATCH'), { params: Promise.resolve({ id }) });

const rubric = createDefaultFormalRubric('school-a', 'general');
const fullRatings = (r = 4) => rubric.domains.map((d) => ({ domainId: d.id, rating: r, evidence: 'Observed' }));

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  autoId = 1;
  store.users = {
    'dir-a': { schoolId: 'school-a', role: 'Director', name: 'Director A' },
    'admin-a': { schoolId: 'school-a', role: 'Administrator', name: 'Admin A' },
    'principal-a': { schoolId: 'school-a', role: 'Principal', name: 'Principal A' },
    'registrar-a': { schoolId: 'school-a', role: 'Registrar', name: 'Registrar A' },
    'teacher-a': { schoolId: 'school-a', role: 'Teacher', name: 'Teacher A' },
    'dir-b': { schoolId: 'school-b', role: 'Director', name: 'Director B' },
  };
  store.staff = {
    'dir-a': { schoolId: 'school-a', role: 'Director', name: 'Director A' },
    'admin-a': { schoolId: 'school-a', role: 'Administrator', name: 'Admin A' },
    'principal-a': { schoolId: 'school-a', role: 'Principal', name: 'Principal A' },
    'registrar-a': { schoolId: 'school-a', role: 'Registrar', name: 'Registrar A' },
    'teacher-a': { schoolId: 'school-a', role: 'Teacher', name: 'Teacher A' },
    'dir-b': { schoolId: 'school-b', role: 'Director', name: 'Director B' },
  };
  store.performanceReviews = {
    'rev-1': {
      schoolId: 'school-a',
      staffId: 'teacher-a',
      rating: 4,
      metrics: { teaching: 4, punctuality: 4, engagement: 4, professionalism: 4 },
      strengths: 'Original strengths',
      improvementAreas: 'Original areas',
      goals: 'Original goals',
      appraisalVersion: 1,
      acknowledged: true,
      observationEvidenceRefs: [
        { observationId: 'obs-1', observationDate: '2026-10-15', version: 1, rubricVersion: 'nts-default-general/2.0', weightedScoreDisplay: 80 },
      ],
    },
    'rev-dir': {
      schoolId: 'school-a',
      staffId: 'dir-a',
      rating: 4,
      appraisalVersion: 1,
      acknowledged: false,
    },
  };
  store.auditLogs = {};
});

describe('TOBS-28 — Audited Staff Appraisal Amendments & Frozen Observation Evidence Protection', () => {
  it('denies Principal, Registrar, Teacher, self-amendment, and cross-school Directors; requires documented reason', async () => {
    for (const who of ['principal-a', 'registrar-a', 'teacher-a', 'dir-b']) {
      const res = await amendAppraisal(
        reqJson('/api/staff/performance/amend', who, { reviewId: 'rev-1', rating: 5, reason: 'Unauthorised' })
      );
      expect(res.status, `amend by ${who}`).toBe(403);
    }
    // Director cannot amend their own appraisal
    const selfRes = await amendAppraisal(
      reqJson('/api/staff/performance/amend', 'dir-a', { reviewId: 'rev-dir', rating: 5, reason: 'Self edit' })
    );
    expect(selfRes.status).toBe(403);

    // Missing reason rejected
    const noReason = await amendAppraisal(
      reqJson('/api/staff/performance/amend', 'dir-a', { reviewId: 'rev-1', rating: 5, reason: '' })
    );
    expect(noReason.status).toBe(400);
  });

  it('allows authorised Director/Administrator to log versioned amendment while preserving original snapshot and frozen observationEvidenceRefs', async () => {
    const res = await amendAppraisal(
      reqJson('/api/staff/performance/amend', 'dir-a', {
        reviewId: 'rev-1',
        rating: 5,
        strengths: 'Updated strengths after moderation',
        reason: 'Moderation panel upgraded teaching score.',
        observationEvidenceRefs: [], // attempt to clear frozen refs must be ignored!
      })
    );
    expect(res.status).toBe(200);
    const saved = store.performanceReviews['rev-1'];
    expect(saved.appraisalVersion).toBe(2);
    expect(saved.rating).toBe(5);
    expect(saved.amendments).toHaveLength(1);
    expect(saved.amendments[0].previousSnapshot).toMatchObject({
      appraisalVersion: 1,
      rating: 4,
      strengths: 'Original strengths',
    });
    // Frozen observation evidence references are untouched
    expect(saved.observationEvidenceRefs).toHaveLength(1);
    expect(saved.observationEvidenceRefs[0].observationId).toBe('obs-1');
    expect(Object.values(store.auditLogs).some((l: any) => l.action === 'AMEND_STAFF_APPRAISAL')).toBe(true);
  });
});

describe('TOBS-29 — Distinct Teacher vs Management Action Progress & Historical Acknowledgements in Reports', () => {
  it('preserves teacher-authored progress when management updates actions, tracks contributor identity & timestamps, and prints historical acknowledgements', async () => {
    const created = await createObs(
      reqJson('/api/observations', 'dir-a', {
        teacherId: 'teacher-a',
        classId: 'c1',
        className: 'BS 5',
        observationDate: '2026-12-15',
        observationType: 'formal',
        academicYear: '2026-2027',
        term: 'Second Term',
        actionItems: [
          {
            id: 'act-1',
            area: 'Questioning',
            action: 'Use think-pair-share',
            expectedOutcome: 'Broader participation',
            responsiblePerson: 'Teacher A',
            supportRequired: 'Mentoring',
            targetDate: '2026-12-22',
            status: 'open',
          },
        ],
      })
    );
    const id = (await created.json()).observation.id;
    await patch('dir-a', id, { action: 'release', domainRatings: fullRatings(4), strengths: 'Clear lesson' });

    // 1. Teacher acknowledges v1
    await patch('teacher-a', id, { action: 'teacher_response', teacherComments: 'Initial v1 acknowledgement comment.' });

    // 2. Teacher records action progress separately (TOBS-25 + TOBS-29)
    await patch('teacher-a', id, {
      action: 'teacher_action_progress',
      actionProgress: [{ id: 'act-1', status: 'in_progress', completionEvidence: 'Teacher trialled think-pair-share in 3 lessons.' }],
    });
    expect(store.classroomObservations[id].actionItems[0].teacherProgressNote).toBe('Teacher trialled think-pair-share in 3 lessons.');
    expect(store.classroomObservations[id].actionItems[0].teacherProgressUpdatedBy).toBe('Teacher A');
    expect(typeof store.classroomObservations[id].actionItems[0].teacherProgressUpdatedAt).toBe('string');

    // 3. Management updates action with follow-up note — MUST NOT overwrite teacherProgressNote!
    await patch('dir-a', id, {
      action: 'update_actions',
      actionItems: [
        {
          ...store.classroomObservations[id].actionItems[0],
          status: 'completed',
          completionEvidence: 'Director verified during spot-check.',
          followUpDate: '2026-12-20',
          followUpOutcome: 'Participation visibly improved across all rows.',
        },
      ],
    });
    const act = store.classroomObservations[id].actionItems[0];
    expect(act.teacherProgressNote).toBe('Teacher trialled think-pair-share in 3 lessons.');
    expect(act.teacherProgressUpdatedBy).toBe('Teacher A');
    expect(act.managementProgressNote).toBe('Director verified during spot-check.');
    expect(act.managementProgressUpdatedBy).toBe('Director A');
    expect(typeof act.managementProgressUpdatedAt).toBe('string');

    // 4. Director corrects rating -> v2, teacher re-acknowledges -> acknowledgementHistory has v1!
    await patch('dir-a', id, { action: 'correct_rating', domainId: rubric.domains[0].id, newRating: 5, reason: 'Moderation check' });
    await patch('teacher-a', id, { action: 'teacher_response', teacherComments: 'Re-acknowledged v2 <script>alert(1)</script>.' });

    const html = buildObservationReportHtml(store.classroomObservations[id], 'Synthetic Demo Academy');
    expect(html).toContain('Prior Acknowledgements (Historical Record)');
    expect(html).toContain('Initial v1 acknowledgement comment.');
    expect(html).toContain('Teacher trialled think-pair-share in 3 lessons.');
    expect(html).toContain('Director verified during spot-check.');
    expect(html).toContain('Teacher A');
    expect(html).toContain('Director A');
    expect(html).not.toContain('<script>');
  });
});
