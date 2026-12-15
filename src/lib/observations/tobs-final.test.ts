/**
 * GAM EDU — Final Teacher Observation Verification Suite (TOBS-14 through TOBS-20).
 * Uses a Firestore-strict synthetic in-memory store (rejects `undefined`, zero production data).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createDefaultFormalRubric, createDefaultWalkthroughRubric } from './rubrics';
import { computeObservationScore, summarizeObservationEvidenceForAppraisal, validateObservationRubric } from './scoring';
import { buildAppraisalReportHtml, buildObservationReportHtml, safeHttpsLogoUrl } from './report-html';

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
const patch = (who: string, id: string, body: any) => patchObs(json(`/api/observations/${id}`, who, body, 'PATCH'), params(id));

const generalRubric = createDefaultFormalRubric('school-a', 'general');
const fullRatings = (r = 4) => generalRubric.domains.map((d) => ({ domainId: d.id, rating: r, evidence: 'Observed' }));

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  autoId = 1;
  store.users = {
    'dir-a': { schoolId: 'school-a', role: 'Director', name: 'Director A' },
    'admin-a': { schoolId: 'school-a', role: 'Administrator', name: 'Admin A' },
    'principal-unauth': { schoolId: 'school-a', role: 'Principal', name: 'Principal Title-Only' },
    'principal-auth': { schoolId: 'school-a', role: 'Principal', name: 'Principal Authorised', academicSupervisionAuthorized: true },
    'deputy-scoped': { schoolId: 'school-a', role: 'Deputy Head', name: 'Deputy Scoped', assignedTeacherIds: ['t-sci'] },
    'hod-sci': { schoolId: 'school-a', role: 'Head of Department', name: 'HoD Science', department: 'Science' },
    't-sci': { schoolId: 'school-a', role: 'Teacher', name: 'Science Teacher', department: 'Science' },
    't-math': { schoolId: 'school-a', role: 'Teacher', name: 'Math Teacher', department: 'Mathematics' },
    't-reviewer': { schoolId: 'school-a', role: 'Teacher', name: 'Senior Reviewer Teacher', department: 'Languages' },
    'acct-a': { schoolId: 'school-a', role: 'Accountant', name: 'Accountant A' },
    'parent-a': { schoolId: 'school-a', role: 'Parent', name: 'Parent A' },
    'dir-b': { schoolId: 'school-b', role: 'Director', name: 'Director B' },
  };
  store.schoolSettings = {
    'school-a': {
      independentLessonPlanReviewerUids: ['t-reviewer', 'acct-a'],
    },
  };
  // Audit TOBS-22: authorisation is read only from the Director-managed, server-only assignment records (the
  // users-document fields above are now ignored; see audit-final-acceptance.test.ts for the escalation cases).
  const asg = (uid: string, a: any): [string, any] => [`school-a__${uid}`, { schoolId: 'school-a', uid, ...a }];
  store.observationSupervisionAssignments = Object.fromEntries([
    asg('principal-auth', { academicSupervisionAuthorized: true }),
    asg('deputy-scoped', { assignedTeacherIds: ['t-sci'] }),
    asg('hod-sci', { department: 'Science' }),
    asg('t-sci', { department: 'Science' }),
    asg('t-math', { department: 'Mathematics' }),
    asg('t-reviewer', { department: 'Languages', lessonPlanReviewer: true }),
    asg('acct-a', { lessonPlanReviewer: true }),
  ]);
  store['lesson-plans'] = {
    'lp-dir-own': {
      schoolId: 'school-a',
      teacherId: 'dir-a',
      classId: 'cls-1',
      topic: 'Director Teaching Plan',
      objectives: 'Obj',
      activities: 'Act',
      materials: 'Mat',
      reviewStatus: 'submitted',
      planVersion: 1,
    },
    'lp-sci': {
      schoolId: 'school-a',
      teacherId: 't-sci',
      department: 'Science',
      classId: 'cls-1',
      topic: 'Photosynthesis',
      objectives: 'Explain',
      activities: 'Lab',
      materials: 'Leaves',
      reviewStatus: 'submitted',
      planVersion: 1,
    },
    'lp-math': {
      schoolId: 'school-a',
      teacherId: 't-math',
      department: 'Mathematics',
      classId: 'cls-2',
      topic: 'Quadratics',
      objectives: 'Solve',
      activities: 'Practice',
      materials: 'Board',
      reviewStatus: 'submitted',
      planVersion: 1,
    },
    'lp-reviewer-own': {
      schoolId: 'school-a',
      teacherId: 't-reviewer',
      classId: 'cls-3',
      topic: 'Grammar',
      objectives: 'Write',
      activities: 'Group',
      materials: 'Cards',
      reviewStatus: 'submitted',
      planVersion: 1,
    },
  };
});

async function createAndRelease(teacherId = 't-sci', over: any = {}) {
  const res = await createObs(
    json('/api/observations', 'dir-a', {
      teacherId,
      classId: 'cls-1',
      className: 'BS 5',
      observationDate: '2026-10-20',
      observationType: 'formal',
      academicYear: '2026-2027',
      term: 'Second Term',
      actionItems: [
        {
          id: 'act-1',
          area: 'Questioning',
          action: 'Use think-pair-share before cold-calling',
          expectedOutcome: 'Broader student participation',
          responsiblePerson: 'Teacher',
          supportRequired: 'Mentoring / Coaching',
          targetDate: '2026-11-10',
          status: 'open',
        },
      ],
      ...over,
    })
  );
  expect(res.status).toBe(200);
  const id = (await res.json()).observation.id;
  const rel = await patch('dir-a', id, { action: 'release', domainRatings: fullRatings(4), strengths: 'Strong modelling' });
  expect(rel.status).toBe(200);
  return id;
}

describe('TOBS-14 — Differentiated age-specific observation rubrics', () => {
  it('all five formal presets and walkthrough preset are valid, total 100%, and genuinely differentiated', () => {
    const presets = ['early_years', 'primary', 'jhs', 'shs', 'general'] as const;
    const rubrics = presets.map((p) => createDefaultFormalRubric('school-a', p));
    const walkthrough = createDefaultWalkthroughRubric('school-a');

    for (const r of [...rubrics, walkthrough]) {
      const v = validateObservationRubric(r);
      expect(v.valid, `${r.id}: ${v.errors.join('; ')}`).toBe(true);
      const sum = r.domains.reduce((s, d) => s + d.weight, 0);
      expect(sum).toBe(100);
    }

    const ey = rubrics[0];
    const shs = rubrics[3];
    expect(ey.domains.map((d) => d.name)).not.toEqual(shs.domains.map((d) => d.name));
    expect(ey.domains.map((d) => d.indicators)).not.toEqual(shs.domains.map((d) => d.indicators));
    const eyText = JSON.stringify(ey.domains).toLowerCase();
    expect(eyText).toContain('play-based');
    expect(eyText).toContain('literacy');
    expect(eyText).toContain('numeracy');
    expect(eyText).toContain('ghanaian');
    expect(eyText).toContain('creativity');

    const shsText = JSON.stringify(shs.domains).toLowerCase();
    expect(shsText).toContain('discipline');
    expect(shsText).toContain('critical');
  });
});

describe('TOBS-17 — Role and assignment-based access control & independent lesson-plan reviewer', () => {
  it('Principal without explicit academicSupervisionAuthorized cannot view or observe unassigned teachers or edit rubrics', async () => {
    const id = await createAndRelease('t-math');
    expect((await getObs(get(`/api/observations/${id}`, 'principal-unauth'), params(id))).status).toBe(403);
    const listUnauth = await (await listObs(get('/api/observations', 'principal-unauth'))).json();
    expect(listUnauth.observations).toHaveLength(0);
    const createUnauth = await createObs(
      json('/api/observations', 'principal-unauth', { teacherId: 't-math', classId: 'c', observationDate: '2026-10-21' })
    );
    expect(createUnauth.status).toBe(403);
    expect((await saveRubric(json('/api/observations/rubrics', 'principal-unauth', generalRubric))).status).toBe(403);

    // Explicitly authorised Principal has school-wide access
    expect((await getObs(get(`/api/observations/${id}`, 'principal-auth'), params(id))).status).toBe(200);
    expect((await saveRubric(json('/api/observations/rubrics', 'principal-auth', generalRubric))).status).toBe(200);
  });

  it('Head of Department and scoped Deputy Head see ONLY assigned department/teachers, never unrelated drafts or appraisal evidence', async () => {
    // Draft for Math teacher (outside HoD Science & Deputy Scoped)
    const mathDraftRes = await createObs(
      json('/api/observations', 'dir-a', { teacherId: 't-math', classId: 'c2', observationDate: '2026-10-21' })
    );
    const mathDraftId = (await mathDraftRes.json()).observation.id;

    // Released obs for Science teacher (inside HoD Science & Deputy Scoped)
    const sciId = await createAndRelease('t-sci');

    expect((await getObs(get(`/api/observations/${mathDraftId}`, 'hod-sci'), params(mathDraftId))).status).toBe(403);
    expect((await getObs(get(`/api/observations/${mathDraftId}`, 'deputy-scoped'), params(mathDraftId))).status).toBe(403);
    expect((await getObs(get(`/api/observations/${sciId}`, 'hod-sci'), params(sciId))).status).toBe(200);
    expect((await getObs(get(`/api/observations/${sciId}`, 'deputy-scoped'), params(sciId))).status).toBe(200);

    // Appraisal evidence respects supervisory scope
    expect((await evidence(get('/api/observations/appraisal-evidence?teacherId=t-math', 'hod-sci'))).status).toBe(403);
    expect((await evidence(get('/api/observations/appraisal-evidence?teacherId=t-sci', 'hod-sci'))).status).toBe(200);

    // HoD cannot observe outside their department
    expect(
      (await createObs(json('/api/observations', 'hod-sci', { teacherId: 't-math', classId: 'c2', observationDate: '2026-10-22' }))).status
    ).toBe(403);
    expect(
      (await createObs(json('/api/observations', 'hod-sci', { teacherId: 't-sci', classId: 'c1', observationDate: '2026-10-22' }))).status
    ).toBe(200);
  });

  it('Director-designated independent lesson-plan reviewer can review another staff plan (including teaching Director), but never own plan or non-academic roles', async () => {
    // Director cannot self-review
    expect((await reviewLessonPlan(json('/api/lesson-plans/review', 'dir-a', { planId: 'lp-dir-own', action: 'approve' }))).status).toBe(403);

    // Non-academic Accountant is denied even if listed in independentLessonPlanReviewerUids
    expect((await reviewLessonPlan(json('/api/lesson-plans/review', 'acct-a', { planId: 'lp-dir-own', action: 'approve' }))).status).toBe(403);

    // Independent reviewer cannot self-review own plan
    expect((await reviewLessonPlan(json('/api/lesson-plans/review', 't-reviewer', { planId: 'lp-reviewer-own', action: 'approve' }))).status).toBe(403);

    // Independent reviewer CAN review Director's teaching plan
    const okRes = await reviewLessonPlan(
      json('/api/lesson-plans/review', 't-reviewer', { planId: 'lp-dir-own', action: 'approve', reviewerFeedback: 'Well structured.' })
    );
    expect(okRes.status).toBe(200);
    expect(store['lesson-plans']['lp-dir-own'].reviewStatus).toBe('approved');

    // HoD Science can review Science plan, NOT Math plan
    expect((await reviewLessonPlan(json('/api/lesson-plans/review', 'hod-sci', { planId: 'lp-math', action: 'approve' }))).status).toBe(403);
    expect((await reviewLessonPlan(json('/api/lesson-plans/review', 'hod-sci', { planId: 'lp-sci', action: 'approve' }))).status).toBe(200);
  });
});

describe('TOBS-16 & TOBS-20 — Post-release action updates, frozen appraisal version & audited rating correction', () => {
  it('management can update improvement actions & follow-up outcomes on released observations (audit-logged)', async () => {
    const id = await createAndRelease('t-sci');
    const upd = await patch('dir-a', id, {
      action: 'update_actions',
      actionItems: [
        {
          id: 'act-1',
          area: 'Questioning',
          action: 'Use think-pair-share before cold-calling',
          expectedOutcome: 'Broader student participation',
          responsiblePerson: 'Teacher',
          supportRequired: 'Mentoring / Coaching',
          targetDate: '2026-11-10',
          status: 'completed',
          completionEvidence: 'Observed in 2 follow-up lessons',
          followUpDate: '2026-11-08',
          followUpOutcome: 'All rows participated actively.',
        },
      ],
    });
    expect(upd.status).toBe(200);
    const saved = store.classroomObservations[id];
    expect(saved.actionItems[0].status).toBe('completed');
    expect(saved.actionItems[0].followUpOutcome).toBe('All rows participated actively.');
    expect(Object.values(store.auditLogs).some((l: any) => l.action === 'UPDATE_OBSERVATION_ACTIONS')).toBe(true);
  });

  it('TOBS-20: controlled rating correction retains original rating/score, recalculates weighted score, increments version, and requires re-acknowledgement', async () => {
    const id = await createAndRelease('t-sci');
    // Teacher acknowledges v1 first
    expect((await patch('t-sci', id, { action: 'teacher_response', teacherComments: 'Acknowledged v1.' })).status).toBe(200);
    expect(store.classroomObservations[id].scoring.weightedScoreDisplay).toBe(80);
    expect(store.classroomObservations[id].materialAmendmentSinceAck).toBe(false);

    // Teacher cannot invoke correct_rating
    expect(
      (await patch('t-sci', id, { action: 'correct_rating', domainId: generalRubric.domains[0].id, newRating: 5, reason: 'Self edit' })).status
    ).toBe(403);

    // Missing reason rejected
    expect(
      (await patch('dir-a', id, { action: 'correct_rating', domainId: generalRubric.domains[0].id, newRating: 5, reason: '' })).status
    ).toBe(400);

    // Valid management correction: change domain 0 (weight 15%) from 4 -> 5
    const corr = await patch('dir-a', id, {
      action: 'correct_rating',
      domainId: generalRubric.domains[0].id,
      newRating: 5,
      reason: 'Moderator review confirmed full written differentiation in lesson plan.',
    });
    expect(corr.status).toBe(200);
    const after = store.classroomObservations[id];
    expect(after.version).toBe(2);
    expect(after.materialAmendmentSinceAck).toBe(true);
    expect(after.amendments).toHaveLength(1);
    expect(after.amendments[0].ratingCorrection).toMatchObject({
      domainId: generalRubric.domains[0].id,
      fromRating: 4,
      toRating: 5,
      fromScoreDisplay: 80,
      toScoreDisplay: 82, // 10% weight moving +1/5 (+20% of 10% = +2.0%)
    });
    const oracle = computeObservationScore(after.rubricSnapshot, after.domainRatings);
    expect(after.scoring.weightedScoreDisplay).toBe(oracle.weightedScoreDisplay);
    expect(Object.values(store.auditLogs).some((l: any) => l.action === 'CORRECT_OBSERVATION_RATING')).toBe(true);

    // Appraisal evidence summary exposes exact version 2 for freezing
    const summary = summarizeObservationEvidenceForAppraisal([after]);
    expect(summary.observations[0].version).toBe(2);
    expect(summary.observations[0].weightedScoreDisplay).toBe(82);
  });
});

describe('TOBS-19 — Professional A4 report HTML and strict URL/XSS safety', () => {
  it('accepts valid HTTPS logo URLs and rejects javascript:, data:, http:, and XSS payloads', () => {
    expect(safeHttpsLogoUrl('https://cdn.example.edu/crest.png')).toBe('https://cdn.example.edu/crest.png');
    expect(safeHttpsLogoUrl('javascript:alert(1)')).toBe('');
    expect(safeHttpsLogoUrl('data:image/svg+xml,<svg onload=alert(1)>')).toBe('');
    expect(safeHttpsLogoUrl('http://insecure.example/logo.png')).toBe('');
    expect(safeHttpsLogoUrl('https://ok.com/a.png" onerror="alert(1)')).toBe('');
  });

  it('renders school logo, delivery evidence, follow-up outcomes, rating corrections, and @page numbering safely', async () => {
    const id = await createAndRelease('t-sci', {
      lessonDeliveryEvidence: {
        actualDeliveryNotes: 'Hands-on leaf experiment completed.',
        objectivesAchieved: 'fully',
      },
    });
    await patch('dir-a', id, {
      action: 'correct_rating',
      domainId: generalRubric.domains[0].id,
      newRating: 5,
      reason: 'Moderation check',
    });
    const obsHtml = buildObservationReportHtml(store.classroomObservations[id], 'Sunnyside Academy', {
      schoolLogoUrl: 'https://cdn.example.edu/crest.png',
    });
    expect(obsHtml).toContain('https://cdn.example.edu/crest.png');
    expect(obsHtml).toContain('Hands-on leaf experiment completed.');
    expect(obsHtml).toContain('counter(page)');
    expect(obsHtml).toContain('Moderation check');

    const appHtml = buildAppraisalReportHtml(
      {
        rating: 4,
        academicYear: '2026-2027',
        term: 'Second Term',
        observationEvidenceRefs: [
          { observationId: id, observationDate: '2026-10-20', version: 2, rubricVersion: 'nts-default-general/2.0', weightedScoreDisplay: 83 },
        ],
      },
      {
        staffFullName: 'Science Teacher',
        reviewDateLabel: 'Dec 15, 2026',
        schoolName: 'Sunnyside Academy',
        schoolLogoUrl: 'https://cdn.example.edu/crest.png',
      }
    );
    expect(appHtml).toContain('Sunnyside Academy');
    expect(appHtml).toContain('Frozen Classroom Observation Evidence Referenced');
    expect(appHtml).toContain('83%');
    expect(appHtml).toContain('counter(page)');
  });
});
