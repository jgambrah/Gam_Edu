/**
 * Independent acceptance tests: TOBS-28/29 closeout (Claude audit of Gemini 21202af0).
 * Mock setup reused from tobs-closeout.test.ts (Firestore-strict, synthetic records only).
 *
 *  - TOBS-32: management update_actions could forge teacher-authored progress (identity and time were
 *    accepted from the client), and teacher saves relabelled management text as the teacher's own.
 *  - TOBS-33: appraisal amendment history and acknowledgement history were truncated at 20 entries,
 *    and the printed appraisal did not show corrections or the re-acknowledgement request.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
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
import { POST as ackAppraisal } from '@/app/api/staff/performance/acknowledge/route';
import { buildAppraisalReportHtml } from './report-html';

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

async function releasedObservation() {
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
        { id: 'act-1', area: 'Questioning', action: 'Use think-pair-share', expectedOutcome: 'Participation', responsiblePerson: 'Teacher A', supportRequired: 'Mentoring', targetDate: '2026-12-22', status: 'open' },
      ],
    })
  );
  const id = (await created.json()).observation.id;
  const rel = await patch('dir-a', id, { action: 'release', domainRatings: fullRatings(4), strengths: 'Clear lesson' });
  expect(rel.status).toBe(200);
  return id;
}
const item = (id: string) => store.classroomObservations[id].actionItems[0];

describe('TOBS-32 — teacher and management progress keep their own authors', () => {
  it('management cannot forge a teacher statement, author or time through update_actions', async () => {
    const id = await releasedObservation();
    const res = await patch('dir-a', id, {
      action: 'update_actions',
      actionItems: [{
        ...item(id),
        teacherProgressNote: 'Forged: I have completed everything.',
        teacherProgressUpdatedBy: 'Teacher A',
        teacherProgressUpdatedAt: '2026-12-01T08:00:00.000Z',
        teacherUpdatedAt: '2026-12-01T08:00:00.000Z',
        managementProgressUpdatedBy: 'Someone Else',
      }],
    });
    expect(res.status).toBe(200);
    const a = item(id);
    expect(a.teacherProgressNote).toBeUndefined();
    expect(a.teacherProgressUpdatedBy).toBeUndefined();
    expect(a.teacherUpdatedAt).toBeUndefined();
    expect(a.managementProgressUpdatedBy).toBeUndefined();
  });

  it('a management note is stored separately; the teacher statement and its author stay unchanged', async () => {
    const id = await releasedObservation();
    await patch('teacher-a', id, { action: 'teacher_action_progress', actionProgress: [{ id: 'act-1', status: 'in_progress', completionEvidence: 'Tried it in 3 lessons.' }] });
    const res = await patch('dir-a', id, {
      action: 'update_actions',
      actionItems: [{ ...item(id), completionEvidence: 'Overwritten by management', managementProgressNote: 'Verified at spot-check.' }],
    });
    expect(res.status).toBe(200);
    const a = item(id);
    expect(a.completionEvidence).toBe('Tried it in 3 lessons.');
    expect(a.teacherProgressNote).toBe('Tried it in 3 lessons.');
    expect(a.teacherProgressUpdatedBy).toBe('Teacher A');
    expect(a.managementProgressNote).toBe('Verified at spot-check.');
    expect(a.managementProgressUpdatedBy).toBe('Director A');
  });

  it('a teacher status-only save or acknowledgement never relabels the management note as the teacher\'s', async () => {
    const id = await releasedObservation();
    await patch('dir-a', id, { action: 'update_actions', actionItems: [{ ...item(id), completionEvidence: 'Management observed progress.' }] }); // what the existing management screen sends
    await patch('teacher-a', id, { action: 'teacher_action_progress', actionProgress: [{ id: 'act-1', status: 'in_progress' }] });
    let a = item(id);
    expect(a.status).toBe('in_progress');
    expect(a.teacherProgressNote).toBeUndefined();
    expect(a.completionEvidence).toBeUndefined();
    expect(a.managementProgressNote).toBe('Management observed progress.');
    await patch('teacher-a', id, { action: 'teacher_response', teacherComments: 'Noted', actionProgress: [{ id: 'act-1', status: 'completed' }] });
    a = item(id);
    expect(a.status).toBe('completed');
    expect(a.teacherProgressNote).toBeUndefined();
    expect(a.managementProgressUpdatedBy).toBe('Director A');
  });

  it('progress text without a recorded author (older records) stays in the printed report next to a management note', () => {
    const html = buildObservationReportHtml(
      { id: 'x', teacherName: 'Teacher A', schoolId: 'school-a', actionItems: [{ id: 'a', area: 'Q', action: 'A', status: 'open', completionEvidence: 'Legacy progress text', managementProgressNote: 'Later management note' }] } as any,
      { schoolName: 'Synthetic School' } as any
    );
    expect(html).toContain('Legacy progress text');
    expect(html).toContain('Later management note');
  });
});

describe('TOBS-33 — appraisal history is complete and corrections are visible', () => {
  const amend = (n: number) =>
    amendAppraisal(reqJson('/api/staff/performance/amend', 'dir-a', { reviewId: 'rev-1', rating: (n % 5) + 1, reason: `Correction ${n}` }));

  it('keeps every amendment snapshot beyond 20 and the observation evidence stays frozen', async () => {
    for (let n = 1; n <= 25; n++) expect((await amend(n)).status).toBe(200);
    const r = store.performanceReviews['rev-1'];
    expect(r.appraisalVersion).toBe(26);
    expect(r.amendments).toHaveLength(25);
    expect(r.amendments[0].reason).toBe('Correction 1');
    expect(r.amendments[0].previousSnapshot.rating).toBe(4);
    expect(r.observationEvidenceRefs).toHaveLength(1);
  });

  it('after an amendment the employee can acknowledge the new version and every earlier acknowledgement is kept', async () => {
    store.performanceReviews['rev-1'] = { ...store.performanceReviews['rev-1'], acknowledged: false };
    for (let n = 1; n <= 22; n++) {
      const ack = await ackAppraisal(reqJson('/api/staff/performance/acknowledge', 'teacher-a', { reviewId: 'rev-1', staffComments: `v${n}` }));
      expect(ack.status, `ack ${n}`).toBe(200);
      expect((await amend(n)).status).toBe(200);
    }
    const r = store.performanceReviews['rev-1'];
    expect(r.acknowledgedVersion).toBe(22);
    expect(r.acknowledgementHistory).toHaveLength(21);
    const html = buildAppraisalReportHtml(r, { staffFullName: 'Teacher A', reviewDateLabel: '15 Dec 2026' });
    expect(html).toContain('re-acknowledgement requested');
    expect(html).toContain('Audit-Logged Appraisal Amendments');
    expect(html).toContain('Correction 22');
    expect(html).toContain('Prior Acknowledgements');
  });
});
