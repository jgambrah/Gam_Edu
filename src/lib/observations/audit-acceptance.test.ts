/**
 * Independent acceptance audit (Claude) — API-level acceptance scenarios for Classroom Observation, Lesson Planning
 * and Appraisal Acknowledgement. Synthetic in-memory store only (no production data).
 *
 * Unlike the candidate's own mock, this store REJECTS `undefined` field values exactly as real Firestore does when
 * ignoreUndefinedProperties is not configured (it is not, in src/lib/firebaseAdmin.ts). On candidate 8e751f58 that
 * made Resubmit and plan-linked observation creation fail with HTTP 500 (audit LP-AUD-04).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultFormalRubric } from './rubrics';
import { buildAppraisalReportHtml, buildObservationReportHtml, escapeHtml } from './report-html';

type Store = Record<string, Record<string, any>>;
const store: Store = {};
let autoId = 1;

function assertNoUndefined(v: any, path = ''): void {
  if (v === undefined) throw new Error(`Cannot use "undefined" as a Firestore value (found in field "${path}").`);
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
        where: (f2: string, _o2: string, v2: any) => { filters.push([f2, v2]); return qy; },
        get: async () => {
          const rows = Object.entries(store[col] || {}).filter(([, d]) => filters.every(([k, x]) => d?.[k] === x));
          return { empty: rows.length === 0, docs: rows.map(([id, d]) => ({ id, data: () => d })) };
        },
      };
      return qy;
    },
  }),
  // Transactions (audit TOBS-24): reads see committed state; writes apply when the callback returns.
  runTransaction: async (fn: any) => {
    const ops: Array<() => Promise<void>> = [];
    const out = await fn({
      get: (ref: any) => ref.get(),
      set: (ref: any, data: any, opts?: any) => {
        assertNoUndefined(data);
        ops.push(() => ref.set(data, opts));
      },
    });
    for (const op of ops) await op();
    return out;
  },
  batch: () => {
    const ops: Array<() => Promise<void>> = [];
    return {
      set: (ref: any, data: any, opts?: any) => { assertNoUndefined(data); ops.push(() => ref.set(data, opts)); },
      commit: async () => { for (const op of ops) await op(); },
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

import { POST as ackAppraisal } from '@/app/api/staff/performance/acknowledge/route';
import { POST as reviewLessonPlan } from '@/app/api/lesson-plans/review/route';
import { GET as listObs, POST as createObs } from '@/app/api/observations/route';
import { GET as getObs, PATCH as patchObs } from '@/app/api/observations/[id]/route';
import { GET as evidence } from '@/app/api/observations/appraisal-evidence/route';
import { POST as saveRubric } from '@/app/api/observations/rubrics/route';

const json = (url: string, who: string, body: any, method = 'POST') =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { Authorization: `Bearer ${who}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const get = (url: string, who: string) => new Request(`http://localhost${url}`, { headers: { Authorization: `Bearer ${who}` } });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const plan = (who: string, planId: string, action: string, extra: any = {}) =>
  reviewLessonPlan(json('/api/lesson-plans/review', who, { planId, action, ...extra }));
const patch = (who: string, id: string, body: any) => patchObs(json(`/api/observations/${id}`, who, body, 'PATCH'), params(id));

const rubric = createDefaultFormalRubric('school-a', 'general');
const fullRatings = (r = 4) => rubric.domains.map((d) => ({ domainId: d.id, rating: r, evidence: 'Seen in lesson' }));

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  autoId = 1;
  store.users = {
    'dir-a': { schoolId: 'school-a', role: 'Director', name: 'Director A' },
    'hod-a': { schoolId: 'school-a', role: 'Head of Department', name: 'HoD A' },
    'teacher-a1': { schoolId: 'school-a', role: 'Teacher', name: 'Teacher A1' },
    'teacher-a2': { schoolId: 'school-a', role: 'Teacher', name: 'Teacher A2' },
    'acct-a': { schoolId: 'school-a', role: 'Accountant', name: 'Accountant A' },
    'parent-a': { schoolId: 'school-a', role: 'Parent', name: 'Parent A' },
    'student-a': { schoolId: 'school-a', role: 'Student', name: 'Student A' },
    'dir-b': { schoolId: 'school-b', role: 'Director', name: 'Director B' },
    'teacher-b1': { schoolId: 'school-b', role: 'Teacher', name: 'Teacher B1' },
  };
  // A plan written from the form: optional fields absent/empty (the realistic case).
  store['lesson-plans'] = {
    'lp-1': { schoolId: 'school-a', teacherId: 'teacher-a1', classId: 'cls-1', topic: 'Fractions', objectives: 'Add fractions', activities: 'Pairs', materials: 'Strips', reviewStatus: 'draft', planVersion: 1, assessmentStrategy: '', curriculumStandard: '' },
    'lp-legacy': { schoolId: 'school-a', teacherId: 'teacher-a1', classId: 'cls-1', topic: 'Legacy', objectives: 'o', activities: 'a', materials: 'm' },
    'lp-dir': { schoolId: 'school-a', teacherId: 'dir-a', classId: 'cls-1', topic: 'Own', objectives: 'o', activities: 'a', materials: 'm', reviewStatus: 'submitted', planVersion: 1 },
    'lp-a2': { schoolId: 'school-a', teacherId: 'teacher-a2', classId: 'cls-2', topic: 'Other teacher', objectives: 'o', activities: 'a', materials: 'm', reviewStatus: 'approved', planVersion: 1 },
  };
  store.performanceReviews = {
    'rev-1': { schoolId: 'school-a', staffId: 'teacher-a1', rating: 4, metrics: { teaching: 4, punctuality: 4, engagement: 4, professionalism: 4 }, appraisalVersion: 1, acknowledged: false },
  };
});

async function createReleased(over: any = {}) {
  const res = await createObs(json('/api/observations', 'dir-a', {
    teacherId: 'teacher-a1', classId: 'cls-1', className: 'BS 5', observationDate: '2026-10-15', observationType: 'formal',
    academicYear: '2026/2027', term: 'First Term', ...over,
  }));
  expect(res.status).toBe(200);
  const id = (await res.json()).observation.id;
  const rel = await patch('dir-a', id, { action: 'release', domainRatings: fullRatings(), strengths: 'Clear modelling' });
  expect(rel.status).toBe(200);
  return id;
}

describe('Checkpoint C — Lesson Planning workflow integrity', () => {
  it('full workflow Draft → Submitted → Revision Required → Resubmitted → Approved works against a Firestore-strict store and keeps every reviewed version', async () => {
    expect((await plan('teacher-a1', 'lp-1', 'submit')).status).toBe(200);
    expect((await plan('dir-a', 'lp-1', 'request_revision', { reviewerFeedback: 'Add an exit ticket.' })).status).toBe(200);
    const lp = store['lesson-plans']['lp-1'];
    expect(lp.revisionHistory).toHaveLength(1);
    expect(lp.revisionHistory[0]).toMatchObject({ version: 1, reviewStatus: 'revision_required', reviewerFeedback: 'Add an exit ticket.', reviewerName: 'Director A' });
    // teacher revises content
    store['lesson-plans']['lp-1'].activities = 'Pairs + exit ticket';
    const resub = await plan('teacher-a1', 'lp-1', 'resubmit');
    expect(resub.status).toBe(200); // was HTTP 500 on the candidate (undefined in snapshot)
    expect(store['lesson-plans']['lp-1']).toMatchObject({ reviewStatus: 'resubmitted', planVersion: 2 });
    expect((await plan('dir-a', 'lp-1', 'approve', { reviewerFeedback: '' })).status).toBe(200);
    const done = store['lesson-plans']['lp-1'];
    expect(done.reviewStatus).toBe('approved');
    expect(done.revisionHistory.map((h: any) => [h.version, h.reviewStatus])).toEqual([[1, 'revision_required'], [2, 'approved']]);
    expect(done.revisionHistory[0].activities).toBe('Pairs'); // the version that was reviewed, not the later edit
    expect(typeof done.reviewedAt).toBe('string');
  });

  it('enforces the state machine: no skipping review, no re-opening an approved plan by submit, no self-review', async () => {
    expect((await plan('dir-a', 'lp-1', 'approve')).status).toBe(409); // still a draft
    expect((await plan('teacher-a1', 'lp-1', 'resubmit')).status).toBe(409); // not returned for revision
    expect((await plan('teacher-a2', 'lp-a2', 'submit')).status).toBe(409); // already approved
    expect((await plan('dir-a', 'lp-dir', 'approve')).status).toBe(403); // own plan
    expect((await plan('dir-a', 'lp-1', 'submit')).status).toBe(403); // only the author submits
    expect((await plan('teacher-a2', 'lp-1', 'approve')).status).toBe(403); // teachers never review
    expect((await plan('dir-b', 'lp-1', 'approve')).status).toBe(403); // cross-school
    expect(store['lesson-plans']['lp-a2'].reviewStatus).toBe('approved');
  });

  it('legacy plans are never presented as approved; a supervisor may review one explicitly', async () => {
    expect(store['lesson-plans']['lp-legacy'].reviewStatus).toBeUndefined();
    expect((await plan('dir-a', 'lp-legacy', 'approve', { reviewerFeedback: 'Reviewed after migration.' })).status).toBe(200);
    expect(store['lesson-plans']['lp-legacy'].revisionHistory[0]).toMatchObject({ version: 1, reviewStatus: 'approved' });
  });

  it('oversized request bodies are refused', async () => {
    const res = await reviewLessonPlan(json('/api/lesson-plans/review', 'teacher-a1', { planId: 'lp-1', action: 'reflect', postLessonReflection: 'x'.repeat(40_000) }));
    expect(res.status).toBe(413);
  });
});

describe('Checkpoint B — appraisal acknowledgement', () => {
  it('persists once; a duplicate does not overwrite the original timestamp or comments; ratings untouched', async () => {
    const first = await ackAppraisal(json('/api/staff/performance/acknowledge', 'teacher-a1', { reviewId: 'rev-1', staffComments: 'I disagree with punctuality.' }));
    expect(first.status).toBe(200);
    const saved = { ...store.performanceReviews['rev-1'] };
    expect(saved).toMatchObject({ acknowledged: true, acknowledgementStatus: 'acknowledged_with_comments', acknowledgedVersion: 1, staffComments: 'I disagree with punctuality.', rating: 4 });
    const dup = await ackAppraisal(json('/api/staff/performance/acknowledge', 'teacher-a1', { reviewId: 'rev-1', staffComments: '' }));
    expect(dup.status).toBe(409);
    expect(store.performanceReviews['rev-1'].staffComments).toBe('I disagree with punctuality.');
    expect(store.performanceReviews['rev-1'].acknowledgedAtIso).toBe(saved.acknowledgedAtIso);
  });

  it('an amended appraisal (new version) can be re-acknowledged and the earlier acknowledgement is kept', async () => {
    await ackAppraisal(json('/api/staff/performance/acknowledge', 'teacher-a1', { reviewId: 'rev-1', staffComments: 'v1 comment' }));
    store.performanceReviews['rev-1'].appraisalVersion = 2;
    const again = await ackAppraisal(json('/api/staff/performance/acknowledge', 'teacher-a1', { reviewId: 'rev-1' }));
    expect(again.status).toBe(200);
    const r = store.performanceReviews['rev-1'];
    expect(r.acknowledgedVersion).toBe(2);
    expect(r.acknowledgementHistory).toHaveLength(1);
    expect(r.acknowledgementHistory[0]).toMatchObject({ acknowledgedVersion: 1, staffComments: 'v1 comment' });
  });

  it('unrelated staff, parents, students and other schools cannot acknowledge', async () => {
    for (const who of ['teacher-a2', 'parent-a', 'student-a', 'dir-a', 'dir-b']) {
      const res = await ackAppraisal(json('/api/staff/performance/acknowledge', who, { reviewId: 'rev-1' }));
      expect(res.status).toBe(403);
    }
    expect(store.performanceReviews['rev-1'].acknowledged).toBe(false);
  });
});

describe('Checkpoints A & D — observation confidentiality and workflow', () => {
  it('a draft cannot be closed (closing would bypass the release gate and expose it to the teacher and appraisal)', async () => {
    const res = await createObs(json('/api/observations', 'dir-a', { teacherId: 'teacher-a1', classId: 'cls-1', observationDate: '2026-10-15' }));
    const id = (await res.json()).observation.id;
    expect((await patch('dir-a', id, { action: 'close' })).status).toBe(409);
    expect(store.classroomObservations[id].status).toBe('draft');
    expect((await getObs(get(`/api/observations/${id}`, 'teacher-a1'), params(id))).status).toBe(403);
    const ev = await (await evidence(get('/api/observations/appraisal-evidence?teacherId=teacher-a1', 'teacher-a1'))).json();
    expect(ev.summary.eligibleCount).toBe(0);
  });

  it('a released record can be closed (audit-logged) and a later teacher response does not re-open it', async () => {
    const id = await createReleased();
    expect((await patch('dir-a', id, { action: 'close' })).status).toBe(200);
    expect(Object.values(store.auditLogs).some((l: any) => l.action === 'CLOSE_CLASSROOM_OBSERVATION')).toBe(true);
    expect((await patch('teacher-a1', id, { action: 'teacher_response', teacherComments: 'Thanks' })).status).toBe(200);
    expect(store.classroomObservations[id].status).toBe('closed');
  });

  it('observations can only be created for a teaching member of the same school; a linked plan must be that teacher’s', async () => {
    const other = await createObs(json('/api/observations', 'dir-a', { teacherId: 'teacher-b1', classId: 'c', observationDate: '2026-10-15' }));
    expect(other.status).toBe(400);
    const nonTeaching = await createObs(json('/api/observations', 'dir-a', { teacherId: 'acct-a', classId: 'c', observationDate: '2026-10-15' }));
    expect(nonTeaching.status).toBe(400);
    const wrongPlan = await createObs(json('/api/observations', 'dir-a', { teacherId: 'teacher-a1', classId: 'c', observationDate: '2026-10-15', lessonPlanId: 'lp-a2', teacherName: 'Spoofed Name' }));
    const o = (await wrongPlan.json()).observation;
    expect(o.lessonPlanSnapshot).toBeNull();
    expect(o.lessonPlanId).toBeNull();
    expect(o.teacherName).toBe('Teacher A1'); // from the server profile, not the request
  });

  it('with and without a linked lesson plan: the snapshot preserves the plan version as it was at observation time', async () => {
    const withPlan = await createObs(json('/api/observations', 'dir-a', { teacherId: 'teacher-a1', classId: 'c', observationDate: '2026-10-15', lessonPlanId: 'lp-1' }));
    expect(withPlan.status).toBe(200); // was HTTP 500 on the candidate (assessmentStrategy: undefined)
    const o = (await withPlan.json()).observation;
    expect(o.lessonPlanSnapshot).toMatchObject({ planId: 'lp-1', planVersion: 1, activities: 'Pairs' });
    store['lesson-plans']['lp-1'].activities = 'Changed later';
    expect(store.classroomObservations[o.id].lessonPlanSnapshot.activities).toBe('Pairs');
    const without = await createObs(json('/api/observations', 'dir-a', { teacherId: 'teacher-a1', classId: 'c', observationDate: '2026-10-16' }));
    expect((await without.json()).observation.lessonPlanAvailability).toBe('unavailable');
  });

  it('client-supplied ratings are sanitised: unknown domains, duplicates and fractional ratings cannot inflate a score', async () => {
    const res = await createObs(json('/api/observations', 'dir-a', { teacherId: 'teacher-a1', classId: 'c', observationDate: '2026-10-15' }));
    const id = (await res.json()).observation.id;
    const ratings = [...fullRatings(2), { domainId: 'lesson_preparation', rating: 5, evidence: '' }, { domainId: 'ghost', rating: 5, evidence: '' }];
    ratings[1] = { domainId: rubric.domains[1].id, rating: 4.9 as any, evidence: '' };
    const rel = await patch('dir-a', id, { action: 'release', domainRatings: ratings });
    expect(rel.status).toBe(200);
    const saved = store.classroomObservations[id];
    expect(saved.domainRatings).toHaveLength(rubric.domains.length);
    expect(saved.scoring.ratedDomainCount).toBe(rubric.domains.length - 1);
    expect(saved.scoring.weightedScoreDisplay).toBe(40);
  });

  it('re-acknowledgement after a material amendment keeps the first acknowledgement and does not erase comments', async () => {
    const id = await createReleased();
    await patch('teacher-a1', id, { action: 'teacher_response', teacherComments: 'First response' });
    const firstAt = store.classroomObservations[id].acknowledgedAt;
    await patch('dir-a', id, { action: 'add_amendment', reason: 'Date typo', summary: 'Corrected date' });
    expect(store.classroomObservations[id].materialAmendmentSinceAck).toBe(true);
    await patch('teacher-a1', id, { action: 'teacher_response', teacherReflection: 'Noted' });
    const o = store.classroomObservations[id];
    expect(o.teacherComments).toBe('First response');
    expect(o.acknowledgedVersion).toBe(2);
    expect(o.acknowledgementHistory).toEqual([expect.objectContaining({ acknowledgedAt: firstAt, acknowledgedVersion: 1, teacherComments: 'First response' })]);
    expect(o.scoring.weightedScoreDisplay).toBe(80); // amendment and responses never change ratings
  });

  it('teachers cannot alter ratings, release, amend, close or configure rubrics; other roles are denied entirely', async () => {
    const id = await createReleased();
    await patch('teacher-a1', id, { action: 'teacher_response', domainRatings: fullRatings(5), scoring: { weightedScoreDisplay: 100 } });
    expect(store.classroomObservations[id].scoring.weightedScoreDisplay).toBe(80);
    for (const action of ['release', 'add_amendment', 'close']) {
      expect((await patch('teacher-a1', id, { action, reason: 'r', summary: 's' })).status).toBe(403);
    }
    expect((await saveRubric(json('/api/observations/rubrics', 'teacher-a1', { name: 'x', domains: [] }))).status).toBe(403);
    for (const who of ['acct-a', 'parent-a', 'student-a']) {
      expect((await listObs(get('/api/observations', who))).status).toBe(403);
      expect((await getObs(get(`/api/observations/${id}`, who), params(id))).status).toBe(403);
    }
    expect((await getObs(get(`/api/observations/${id}`, 'dir-b'), params(id))).status).toBe(403);
    const otherTeacherList = await (await listObs(get('/api/observations', 'teacher-a2'))).json();
    expect(otherTeacherList.observations).toHaveLength(0);
    expect((await evidence(get('/api/observations/appraisal-evidence?teacherId=teacher-a1', 'teacher-a2'))).status).toBe(403);
  });

  it('walkthroughs never become appraisal evidence even if the client asks', async () => {
    const res = await createObs(json('/api/observations', 'dir-a', { teacherId: 'teacher-a1', classId: 'c', observationDate: '2026-10-15', observationType: 'walkthrough', eligibleForAppraisal: true }));
    expect((await res.json()).observation.eligibleForAppraisal).toBe(false);
  });
});

describe('Checkpoint I — printable reports escape all stored text (audit OBS-AUD-01)', () => {
  const payload = '<img src=x onerror="alert(document.cookie)">';
  it('observation report: teacher-controlled lesson topic, names and action items are inert', async () => {
    const id = await createReleased({ lessonTopic: payload, className: payload, actionItems: [{ area: payload, action: payload, supportRequired: payload, targetDate: '2026-11-01', status: 'open' }] });
    const html = buildObservationReportHtml(store.classroomObservations[id], `${payload} School`);
    expect(html).not.toContain('<img');
    expect(html).toContain('&lt;img src=x onerror=&quot;alert(document.cookie)&quot;&gt;');
  });
  it('appraisal report: names and comments are inert; escapeHtml covers & < > " \'', () => {
    const html = buildAppraisalReportHtml({ rating: 4, reviewerName: payload, staffComments: payload, strengths: payload }, { staffFullName: payload, reviewDateLabel: 'today' });
    expect(html).not.toContain('<img');
    expect(escapeHtml(`&<>"'`)).toBe('&amp;&lt;&gt;&quot;&#39;');
  });
});
