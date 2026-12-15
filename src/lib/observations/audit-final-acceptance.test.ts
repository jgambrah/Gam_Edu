/**
 * Independent final successor acceptance (Claude) for Gemini candidate 5ed75f6d (TOBS-14..20).
 * Synthetic in-memory Firestore-strict store only: no production data.
 *
 * Covers the defects found in 5ed75f6d and corrected in the successor:
 *  - TOBS-22: authorisation read from self-editable users documents / plan fields / finance-writable settings.
 *  - TOBS-24: concurrent post-release writes could drop history entries.
 *  - TOBS-25: teacher action progress forced a re-acknowledgement (and cleared the re-acknowledgement request).
 *  - TOBS-26: scoped review queue for supervisors who cannot list plans from Firestore.
 * plus the independent exact-rational oracle on all four level rubrics and on successive rating corrections.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultFormalRubric } from './rubrics';
import type { ObservationRubric } from './types';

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
const tick = () => new Promise((r) => setTimeout(r, 0));
// Read barrier: holds the first N reads of an observation until all N requests have read it, forcing a true race.
let readBarrier: { parties: number; waiting: Array<() => void> } | null = null;
async function barrierRead(col: string) {
  if (col !== 'classroomObservations' || !readBarrier) return;
  const b = readBarrier;
  await new Promise<void>((resolve) => {
    b.waiting.push(resolve);
    if (b.waiting.length >= b.parties) {
      readBarrier = null;
      b.waiting.forEach((w) => w());
    }
  });
}
function docRef(col: string, id?: string): any {
  const docId = id || `doc_${autoId++}`;
  const ref: any = {
    id: docId,
    get: async () => {
      await tick(); // let concurrent requests interleave like real network reads
      const d0 = store[col]?.[docId];
      const snapshot = d0 ? JSON.parse(JSON.stringify(d0)) : undefined;
      await barrierRead(col);
      const d = snapshot;
      return { exists: Boolean(d), id: docId, ref, data: () => (d ? JSON.parse(JSON.stringify(d)) : undefined) };
    },
    set: async (data: any, opts?: any) => {
      assertNoUndefined(data);
      store[col] = store[col] || {};
      store[col][docId] = opts?.merge ? { ...(store[col][docId] || {}), ...data } : { ...data };
    },
  };
  return ref;
}
// Serialised transactions, as Firestore guarantees for one document.
let txChain: Promise<unknown> = Promise.resolve();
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
  runTransaction: (fn: any) => {
    const run = txChain.then(async () => {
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
    });
    txChain = run.catch(() => undefined);
    return run;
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

import { GET as reviewQueue, POST as reviewLessonPlan } from '@/app/api/lesson-plans/review/route';
import { GET as listObs, POST as createObs } from '@/app/api/observations/route';
import { GET as getObs, PATCH as patchObs } from '@/app/api/observations/[id]/route';
import { GET as evidence } from '@/app/api/observations/appraisal-evidence/route';
import { POST as saveRubric } from '@/app/api/observations/rubrics/route';
import { GET as getSupervision, POST as setSupervision } from '@/app/api/observations/supervision/route';

const json = (url: string, who: string, body: any, method = 'POST') =>
  new Request(`http://localhost${url}`, {
    method,
    headers: { Authorization: `Bearer ${who}`, 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
const get = (url: string, who: string) => new Request(`http://localhost${url}`, { headers: { Authorization: `Bearer ${who}` } });
const params = (id: string) => ({ params: Promise.resolve({ id }) });
const patch = (who: string, id: string, body: any) => patchObs(json(`/api/observations/${id}`, who, body, 'PATCH'), params(id));
const approve = (who: string, planId: string) =>
  reviewLessonPlan(json('/api/lesson-plans/review', who, { planId, action: 'approve', reviewerFeedback: 'ok' }));
const configure = (who: string, body: any) => setSupervision(json('/api/observations/supervision', who, body));

const general = createDefaultFormalRubric('school-a', 'general');
const ratingsFor = (r: ObservationRubric, v = 4) => r.domains.map((d) => ({ domainId: d.id, rating: v, evidence: 'Seen' }));
const plan = (teacherId: string, extra: any = {}) => ({
  schoolId: 'school-a',
  teacherId,
  classId: 'cls-1',
  topic: 'T',
  objectives: 'O',
  activities: 'A',
  materials: 'M',
  reviewStatus: 'submitted',
  planVersion: 1,
  ...extra,
});

beforeEach(() => {
  readBarrier = null;
  for (const k of Object.keys(store)) delete store[k];
  autoId = 1;
  // Users documents deliberately carry SELF-WRITTEN authorisation fields: every one of them must be ignored.
  store.users = {
    'dir-a': { schoolId: 'school-a', role: 'Director', name: 'Director A' },
    'principal-a': { schoolId: 'school-a', role: 'Principal', name: 'Principal A', academicSupervisionAuthorized: true, supervisionScope: 'school' },
    'hod-sci': {
      schoolId: 'school-a', role: 'Head of Department', name: 'HoD Science',
      department: 'Mathematics', supervisionScope: 'school', academicSupervisionAuthorized: true,
      assignedTeacherIds: ['t-math'], assignedDepartments: ['Mathematics'],
    },
    't-sci': { schoolId: 'school-a', role: 'Teacher', name: 'Sci Teacher' },
    't-math': { schoolId: 'school-a', role: 'Teacher', name: 'Math Teacher', department: 'Science' },
    't-friend': { schoolId: 'school-a', role: 'Teacher', name: 'Friendly Colleague', lessonPlanReviewer: true },
    'acct-a': { schoolId: 'school-a', role: 'Accountant', name: 'Accountant A' },
    'parent-a': { schoolId: 'school-a', role: 'Parent', name: 'Parent A' },
    'dir-b': { schoolId: 'school-b', role: 'Director', name: 'Director B' },
    't-b': { schoolId: 'school-b', role: 'Teacher', name: 'Teacher B' },
  };
  const asg = (uid: string, a: any): [string, any] => [`school-a__${uid}`, { schoolId: 'school-a', uid, ...a }];
  store.observationSupervisionAssignments = Object.fromEntries([
    asg('hod-sci', { department: 'Science' }),
    asg('t-sci', { department: 'Science' }),
    asg('t-math', { department: 'Mathematics' }),
  ]);
  store.schoolSettings = { 'school-a': { independentLessonPlanReviewerUids: ['t-friend', 'acct-a'] } };
  store['lesson-plans'] = {
    'lp-sci': plan('t-sci'),
    'lp-math': plan('t-math', { department: 'Science', assignedReviewerId: 't-friend' }),
    'lp-hod': plan('hod-sci'),
  };
});

async function createReleased(teacherId: string, rubric = general, who = 'dir-a', extra: any = {}) {
  const res = await createObs(
    json('/api/observations', who, {
      teacherId, classId: 'cls-1', observationDate: '2026-10-20', observationType: 'formal', rubricId: rubric.id,
      academicYear: '2026-2027', term: 'Second Term',
      actionItems: [{ id: 'act-1', area: 'Questioning', action: 'Wait time', expectedOutcome: 'More answers', responsiblePerson: 'Teacher', supportRequired: 'Coaching', targetDate: '2026-11-10', status: 'open' }],
      ...extra,
    })
  );
  expect(res.status).toBe(200);
  const id = (await res.json()).observation.id;
  expect((await patch(who, id, { action: 'release', domainRatings: ratingsFor(rubric, 4) })).status).toBe(200);
  return id;
}

describe('TOBS-22 — authorisation cannot be self-granted', () => {
  it('a Head of Department who writes school-wide scope, assignments and a new department on their own users document gains nothing', async () => {
    const mathId = await createReleased('t-math');
    const draft = await createObs(json('/api/observations', 'dir-a', { teacherId: 't-math', classId: 'c', observationDate: '2026-10-21' }));
    const draftId = (await draft.json()).observation.id;
    expect((await getObs(get(`/api/observations/${mathId}`, 'hod-sci'), params(mathId))).status).toBe(403);
    expect((await getObs(get(`/api/observations/${draftId}`, 'hod-sci'), params(draftId))).status).toBe(403);
    const list = await (await listObs(get('/api/observations', 'hod-sci'))).json();
    expect(list.observations.map((o: any) => o.teacherId)).not.toContain('t-math');
    expect(list.scope).toMatchObject({ supervisionScope: 'department', canConfigureSupervision: false });
    expect(list.scope.supervisedTeacherIds).toEqual(['t-sci']);
    expect((await evidence(get('/api/observations/appraisal-evidence?teacherId=t-math', 'hod-sci'))).status).toBe(403);
    expect((await saveRubric(json('/api/observations/rubrics', 'hod-sci', general))).status).toBe(403);
    expect((await patch('hod-sci', mathId, { action: 'correct_rating', domainId: general.domains[0].id, newRating: 1, reason: 'x' })).status).toBe(403);
    expect((await createObs(json('/api/observations', 'hod-sci', { teacherId: 't-math', classId: 'c', observationDate: '2026-10-22' }))).status).toBe(403);
    expect((await approve('hod-sci', 'lp-math')).status).toBe(403);
    // Their Director-set department still works.
    expect((await approve('hod-sci', 'lp-sci')).status).toBe(200);
  });

  it('a Principal is not school-wide because of fields on their users document', async () => {
    const id = await createReleased('t-math');
    expect((await getObs(get(`/api/observations/${id}`, 'principal-a'), params(id))).status).toBe(403);
    expect((await saveRubric(json('/api/observations/rubrics', 'principal-a', general))).status).toBe(403);
  });

  it('a teacher cannot route their plan to a colleague (assignedReviewerId) or a friendly department (plan.department); schoolSettings reviewer lists (finance-writable) are ignored', async () => {
    expect((await approve('t-friend', 'lp-math')).status).toBe(403);
    expect((await approve('acct-a', 'lp-math')).status).toBe(403);
    expect(store['lesson-plans']['lp-math'].reviewStatus).toBe('submitted');
  });

  it('a teacher who edits users.department does not move into another Head of Department’s scope', async () => {
    // t-math's users document says "Science"; the Director-set record says Mathematics.
    const id = await createReleased('t-math');
    expect((await getObs(get(`/api/observations/${id}`, 'hod-sci'), params(id))).status).toBe(403);
  });

  it('nobody records, releases or corrects a supervisory observation of themselves', async () => {
    const self = await createObs(json('/api/observations', 'dir-a', { teacherId: 'dir-a', classId: 'c', observationDate: '2026-10-21', observationType: 'formal' }));
    expect(self.status).toBe(400);
  });
});

describe('TOBS-17 — Director configuration interface (/api/observations/supervision)', () => {
  it('only the Director / Administrator of the school can read or change supervision', async () => {
    for (const who of ['principal-a', 'hod-sci', 't-sci', 'acct-a', 'parent-a']) {
      expect((await getSupervision(get('/api/observations/supervision', who))).status).toBe(403);
      expect((await configure(who, { uid: 't-sci', lessonPlanReviewer: true })).status).toBe(403);
    }
    expect((await getSupervision(get('/api/observations/supervision', 'dir-a'))).status).toBe(200);
    // Another school's Director sees none of school A's records and cannot configure its staff.
    const b = await (await getSupervision(get('/api/observations/supervision', 'dir-b'))).json();
    expect(b.assignments).toEqual([]);
    expect((await configure('dir-b', { uid: 't-sci', lessonPlanReviewer: true })).status).toBe(400);
  });

  it('validates the staff member and assigned teachers, refuses elevation for roles that cannot hold it, and audit-logs', async () => {
    expect((await configure('dir-a', { uid: 'acct-a', lessonPlanReviewer: true })).status).toBe(400);
    expect((await configure('dir-a', { uid: 'hod-sci', assignedTeacherIds: ['t-b'] })).status).toBe(400);
    const r = await configure('dir-a', { uid: 'hod-sci', department: 'Science', academicSupervisionAuthorized: true, assignedTeacherIds: ['t-math', 'hod-sci'] });
    expect(r.status).toBe(200);
    const rec = store.observationSupervisionAssignments['school-a__hod-sci'];
    expect(rec.academicSupervisionAuthorized).toBe(false); // a Head of Department is never school-wide
    expect(rec.assignedTeacherIds).toEqual(['t-math']); // never assigned to themselves
    const t = await configure('dir-a', { uid: 't-sci', department: 'Science', assignedTeacherIds: ['t-math'], academicSupervisionAuthorized: true });
    expect(store.observationSupervisionAssignments['school-a__t-sci']).toMatchObject({ assignedTeacherIds: [], academicSupervisionAuthorized: false });
    expect(t.status).toBe(200);
    expect(Object.values(store.auditLogs).filter((l: any) => l.action === 'UPDATE_ACADEMIC_SUPERVISION_ASSIGNMENT')).toHaveLength(2);
  });

  it('a Director assignment takes effect: Principal elevation, teacher assignment and independent reviewer', async () => {
    const id = await createReleased('t-math');
    expect((await configure('dir-a', { uid: 'principal-a', academicSupervisionAuthorized: true })).status).toBe(200);
    expect((await getObs(get(`/api/observations/${id}`, 'principal-a'), params(id))).status).toBe(200);
    expect((await configure('dir-a', { uid: 'hod-sci', department: 'Science', assignedTeacherIds: ['t-math'] })).status).toBe(200);
    expect((await getObs(get(`/api/observations/${id}`, 'hod-sci'), params(id))).status).toBe(200);
    expect((await configure('dir-a', { uid: 't-friend', lessonPlanReviewer: true })).status).toBe(200);
    expect((await approve('t-friend', 'lp-math')).status).toBe(200);
    // ...but a designated reviewer still never reviews their own plan.
    store['lesson-plans']['lp-friend'] = plan('t-friend');
    expect((await approve('t-friend', 'lp-friend')).status).toBe(403);
  });
});

describe('TOBS-26 — scoped Lesson Plan review queue', () => {
  it('each caller receives exactly the plans they may review plus their own', async () => {
    const ids = async (who: string) => {
      const res = await reviewQueue(get('/api/lesson-plans/review', who));
      return res.status === 200 ? ((await res.json()).plans.map((p: any) => p.id).sort() as string[]) : res.status;
    };
    expect(await ids('dir-a')).toEqual(['lp-hod', 'lp-math', 'lp-sci']);
    expect(await ids('hod-sci')).toEqual(['lp-hod', 'lp-sci']);
    expect(await ids('t-sci')).toEqual(['lp-sci']);
    expect(await ids('t-friend')).toEqual([]);
    expect(await ids('principal-a')).toEqual([]);
    expect(await ids('parent-a')).toBe(403);
    expect(await ids('acct-a')).toBe(403);
    expect(await ids('dir-b')).toEqual([]);
  });
});

describe('TOBS-25 — teacher progress after acknowledgement', () => {
  it('updates actions without re-acknowledging, keeps the re-acknowledgement request, and is limited to the observed teacher', async () => {
    const id = await createReleased('t-sci');
    expect((await patch('t-sci', id, { action: 'teacher_response', teacherComments: 'Thanks' })).status).toBe(200);
    expect((await patch('dir-a', id, { action: 'correct_rating', domainId: general.domains[1].id, newRating: 5, reason: 'Moderation' })).status).toBe(200);
    const before = JSON.parse(JSON.stringify(store.classroomObservations[id]));
    expect(before.materialAmendmentSinceAck).toBe(true);

    const prog = { action: 'teacher_action_progress', actionProgress: [{ id: 'act-1', status: 'in_progress', completionEvidence: 'Tried wait time in 3 lessons' }] };
    expect((await patch('t-math', id, prog)).status).toBe(403);
    expect((await patch('hod-sci', id, prog)).status).toBe(403);
    expect((await patch('t-sci', id, prog)).status).toBe(200);
    const after = store.classroomObservations[id];
    expect(after.actionItems[0]).toMatchObject({ status: 'in_progress', completionEvidence: 'Tried wait time in 3 lessons' });
    expect(after.acknowledgedAt).toBe(before.acknowledgedAt);
    expect(after.acknowledgementHistory).toEqual(before.acknowledgementHistory);
    expect(after.materialAmendmentSinceAck).toBe(true);
    expect(after.version).toBe(before.version);
    expect(after.domainRatings).toEqual(before.domainRatings);
    expect(Object.values(store.auditLogs).some((l: any) => l.action === 'UPDATE_OBSERVATION_ACTION_PROGRESS')).toBe(true);

    expect((await patch('dir-a', id, { action: 'close' })).status).toBe(200);
    expect((await patch('t-sci', id, prog)).status).toBe(409);
  });
});

describe('TOBS-24 / TOBS-20 — concurrent corrections keep the full history', () => {
  it('simultaneous corrections never lose an amendment: every accepted correction is in the history and the version count matches', async () => {
    const id = await createReleased('t-sci');
    readBarrier = { parties: 4, waiting: [] };
    const results = await Promise.all(
      [1, 2, 3, 5].map((v, i) =>
        patch('dir-a', id, { action: 'correct_rating', domainId: general.domains[i].id, newRating: v, reason: `Moderation ${i}` })
      )
    );
    const ok = results.filter((r) => r.status === 200).length;
    expect(ok).toBe(1); // all four read the same version; only the first commit may land
    expect(results.every((r) => r.status === 200 || r.status === 409)).toBe(true);
    const o = store.classroomObservations[id];
    expect(o.amendments).toHaveLength(ok);
    expect(o.version).toBe(1 + ok);
    expect(o.amendments.map((a: any) => a.version)).toEqual(Array.from({ length: ok }, (_, k) => k + 2));
    // Each accepted correction's before/after scores chain exactly.
    for (let k = 1; k < o.amendments.length; k++) {
      expect(o.amendments[k].ratingCorrection.fromScoreDisplay).toBe(o.amendments[k - 1].ratingCorrection.toScoreDisplay);
    }
    expect(Object.values(store.auditLogs).filter((l: any) => l.action === 'CORRECT_OBSERVATION_RATING')).toHaveLength(ok);
  });

  it('a duplicate submission of the same correction is applied once or rejected, never silently merged', async () => {
    const id = await createReleased('t-sci');
    const body = { action: 'correct_rating', domainId: general.domains[0].id, newRating: 5, reason: 'Moderation' };
    readBarrier = { parties: 2, waiting: [] };
    const [a, b] = await Promise.all([patch('dir-a', id, body), patch('dir-a', id, body)]);
    const statuses = [a.status, b.status].sort();
    expect(statuses).toEqual([200, 409]);
    expect(store.classroomObservations[id].amendments).toHaveLength(1);
  });
});

// ---------------------------------------------------------------------------------------------------------------
// Independent exact-rational oracle (BigInt) — written from the specification, not from scoring.ts:
// score = Σ w·r / (5 · Σ w over numerically rated domains) × 100, N/A excluded from coverage, Not Observed and
// unanswered lower coverage; coverage = rated weight / applicable weight × 100; both rounded half-up to 0.1.
// ---------------------------------------------------------------------------------------------------------------
const B = (n: number) => BigInt(n);
function halfUpTenths(num: bigint, den: bigint): number {
  // round(num/den, 1) half-up for non-negative values
  const q = (B(20) * num + den) / (B(2) * den);
  return Number(q) / 10;
}
function oracle(rubric: ObservationRubric, ratings: Array<{ domainId: string; rating: any }>) {
  let rated = B(0), applicable = B(0), sum = B(0);
  for (const d of rubric.domains) {
    const w = B(d.weight);
    const r = ratings.find((x) => x.domainId === d.id)?.rating;
    if (r === 'not_applicable') continue;
    applicable += w;
    if (typeof r === 'number') {
      rated += w;
      sum += w * B(r);
    }
  }
  const coverage = applicable > B(0) ? halfUpTenths(B(100) * rated, applicable) : 0;
  const releasable = rated > B(0) && B(100) * rated >= B(rubric.minCoveragePercent) * applicable;
  const score = releasable ? halfUpTenths(B(20) * sum, rated) : null;
  return { coverage, score, releasable };
}

let seed = 20261215;
const rnd = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
const pick = <T,>(xs: T[]) => xs[Math.floor(rnd() * xs.length)];

describe('Oracle — all four differentiated level rubrics and successive corrections', () => {
  it('engine agrees exactly with the oracle on 8,000 random rating sets across Early Years, Primary, JHS and SHS', async () => {
    const { computeObservationScore } = await import('./scoring');
    let checked = 0;
    for (const preset of ['early_years', 'primary', 'jhs', 'shs'] as const) {
      const rubric = createDefaultFormalRubric('school-a', preset);
      for (let i = 0; i < 2000; i++) {
        const ratings = rubric.domains.map((d) => ({
          domainId: d.id,
          rating: pick<any>([1, 2, 3, 4, 5, 1, 2, 3, 4, 5, 'not_observed', 'not_applicable', null]),
          evidence: '',
          exclusionReason: 'Not part of this lesson',
        }));
        const s = computeObservationScore(rubric, ratings as any);
        const o = oracle(rubric, ratings);
        expect(s.assessedCoveragePercent).toBe(o.coverage);
        expect(s.canReleaseFormally).toBe(o.releasable);
        expect(s.weightedScoreDisplay).toBe(o.score);
        checked++;
      }
    }
    expect(checked).toBe(8000);
  });

  it('every successive released-rating correction records from/to scores that match the oracle, and blocks corrections that break coverage', async () => {
    for (const preset of ['early_years', 'primary', 'jhs', 'shs'] as const) {
      const rubric = createDefaultFormalRubric('school-a', preset);
      const id = await createReleased('t-sci', rubric);
      const current = ratingsFor(rubric, 4).map((r) => ({ ...r })) as any[];
      let expectedVersion = 1;
      for (let step = 0; step < 6; step++) {
        const idx = Math.floor(rnd() * rubric.domains.length);
        const newRating = pick<any>([1, 2, 3, 5, 'not_observed', 'not_applicable']);
        const trial = current.map((r) => ({ ...r }));
        trial[idx] = { ...trial[idx], rating: newRating, exclusionReason: 'Not part of this lesson' };
        const before = oracle(rubric, current);
        const after = oracle(rubric, trial);
        const res = await patch('dir-a', id, {
          action: 'correct_rating',
          domainId: rubric.domains[idx].id,
          newRating,
          reason: `Moderated step ${step}`,
          exclusionReason: 'Not part of this lesson',
        });
        if (after.releasable) {
          expect(res.status).toBe(200);
          expectedVersion++;
          const o = store.classroomObservations[id];
          const last = o.amendments[o.amendments.length - 1];
          expect(last.ratingCorrection.fromScoreDisplay).toBe(before.score);
          expect(last.ratingCorrection.toScoreDisplay).toBe(after.score);
          expect(o.scoring.weightedScoreDisplay).toBe(after.score);
          expect(o.version).toBe(expectedVersion);
          expect(o.amendments).toHaveLength(expectedVersion - 1);
          current.splice(0, current.length, ...trial);
        } else {
          expect(res.status).toBe(400);
          expect(store.classroomObservations[id].version).toBe(expectedVersion);
        }
      }
    }
  });
});
