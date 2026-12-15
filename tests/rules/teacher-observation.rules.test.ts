/**
 * Firestore rules (independent acceptance audit, Claude): performanceReviews, lesson-plans, and the server-only
 * classroomObservations / schoolObservationRubrics collections. Synthetic data, demo- project. Run: npm run test:rules
 *
 * Intended policy:
 *  - performanceReviews: management of the SAME school reads/writes; the appraised staff member (teaching or
 *    non-teaching) reads only their own; nobody else (other staff, parents, pupils, other schools) reads; staff never
 *    write (acknowledgement goes through the server route).
 *  - lesson-plans: management of the same school reads all; a staff member reads/writes only their own; a teacher can
 *    never set or forge review-workflow fields (status, reviewer, feedback, timestamps, archived versions).
 *  - classroomObservations / schoolObservationRubrics: Admin SDK only; every client is denied.
 */
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import { assertFails, assertSucceeds, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { collection, deleteDoc, doc, getDoc, getDocs, query, setDoc, updateDoc, where } from 'firebase/firestore';
import { as, createEnv, readRules, seedProfiles, SCHOOL_A, SCHOOL_B, type ActorName } from './helpers';

let env: RulesTestEnvironment;

const reviewA = { schoolId: SCHOOL_A, staffId: 'teacherA', rating: 4, metrics: { teaching: 4, punctuality: 4, engagement: 4, professionalism: 4 }, strengths: 'Confidential', appraisalVersion: 1, acknowledged: false };
const reviewCook = { schoolId: SCHOOL_A, staffId: 'cookA', rating: 5, appraisalVersion: 1, acknowledged: false };
const planBase = { schoolId: SCHOOL_A, teacherId: 'teacherA', classId: 'c1', topic: 'Fractions', objectives: 'o', activities: 'a', materials: 'm' };

beforeAll(async () => {
  env = await createEnv('demo-gam-edu-teacher-observation', { firestore: readRules('firestore.rules') });
});
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seedProfiles(env, {
    [`schools/${SCHOOL_A}`]: { name: 'School A' },
    [`schools/${SCHOOL_B}`]: { name: 'School B' },
    'performanceReviews/revA': reviewA,
    'performanceReviews/revCook': reviewCook,
    'performanceReviews/revB': { ...reviewA, schoolId: SCHOOL_B, staffId: 'teacherB' },
    'lesson-plans/draftA': { ...planBase, reviewStatus: 'draft', planVersion: 1 },
    'lesson-plans/submittedA': { ...planBase, reviewStatus: 'submitted', planVersion: 1 },
    'lesson-plans/approvedA': { ...planBase, reviewStatus: 'approved', planVersion: 1, reviewerId: 'adminA', reviewerName: 'Director A', reviewedAt: '2026-10-01T00:00:00Z' },
    'lesson-plans/legacyA': { ...planBase },
    'lesson-plans/planA2': { ...planBase, teacherId: 'teacherA2', reviewStatus: 'draft', planVersion: 1 },
    'classroomObservations/obs1': { schoolId: SCHOOL_A, teacherId: 'teacherA', observerId: 'adminA', status: 'released' },
    'schoolObservationRubrics/schoolA_r1': { schoolId: SCHOOL_A, name: 'Rubric' },
    [`observationSupervisionAssignments/${SCHOOL_A}__teacherA`]: { schoolId: SCHOOL_A, uid: 'teacherA', department: 'Science' },
  });
});

const db = (who: ActorName) => as(env, who).firestore();

describe('performanceReviews — tenant isolation, own-record access, no staff writes', () => {
  it('management of the same school reads and lists; other schools cannot', async () => {
    await assertSucceeds(getDoc(doc(db('adminA'), 'performanceReviews/revA')));
    await assertSucceeds(getDocs(query(collection(db('adminA'), 'performanceReviews'), where('schoolId', '==', SCHOOL_A))));
    await assertFails(getDoc(doc(db('adminB'), 'performanceReviews/revA')));
    await assertFails(getDocs(query(collection(db('adminB'), 'performanceReviews'), where('schoolId', '==', SCHOOL_A))));
  });
  it('a teacher and a non-teaching staff member read only their own appraisal', async () => {
    await assertSucceeds(getDoc(doc(db('teacherA'), 'performanceReviews/revA')));
    await assertSucceeds(getDocs(query(collection(db('teacherA'), 'performanceReviews'), where('staffId', '==', 'teacherA'), where('schoolId', '==', SCHOOL_A))));
    await assertSucceeds(getDoc(doc(db('cookA'), 'performanceReviews/revCook')));
    await assertFails(getDoc(doc(db('teacherA2'), 'performanceReviews/revA')));
    await assertFails(getDoc(doc(db('cookA'), 'performanceReviews/revA')));
    await assertFails(getDocs(query(collection(db('teacherA'), 'performanceReviews'), where('schoolId', '==', SCHOOL_A))));
  });
  it('parents, pupils, anonymous users and a stale cross-school claim cannot read', async () => {
    for (const who of ['parentA', 'pupilA', 'anon', 'staleClaimUser', 'claimOnlyUser'] as ActorName[]) {
      await assertFails(getDoc(doc(db(who), 'performanceReviews/revA')));
    }
  });
  it('staff cannot change their ratings, acknowledge directly, create or delete appraisals', async () => {
    await assertFails(updateDoc(doc(db('teacherA'), 'performanceReviews/revA'), { rating: 5 }));
    await assertFails(updateDoc(doc(db('teacherA'), 'performanceReviews/revA'), { acknowledged: true }));
    await assertFails(setDoc(doc(db('teacherA'), 'performanceReviews/new'), { ...reviewA }));
    await assertFails(deleteDoc(doc(db('teacherA'), 'performanceReviews/revA')));
  });
  it('management writes stay inside their school and cannot move a record to another school or silently alter frozen ratings/evidence', async () => {
    await assertSucceeds(updateDoc(doc(db('adminA'), 'performanceReviews/revA'), { goals: 'Peer lesson' }));
    await assertFails(updateDoc(doc(db('adminA'), 'performanceReviews/revA'), { schoolId: SCHOOL_B }));
    await assertFails(updateDoc(doc(db('adminA'), 'performanceReviews/revA'), { rating: 1 }));
    await assertFails(updateDoc(doc(db('adminA'), 'performanceReviews/revA'), { observationEvidenceRefs: [] }));
    await assertFails(deleteDoc(doc(db('adminA'), 'performanceReviews/revA')));
    await assertFails(updateDoc(doc(db('adminB'), 'performanceReviews/revA'), { rating: 1 }));
    await assertFails(setDoc(doc(db('adminA'), 'performanceReviews/x'), { ...reviewA, schoolId: SCHOOL_B }));
  });
});

describe('lesson-plans — confidentiality and review-workflow integrity', () => {
  it('a teacher reads only their own plans (by id and by query); management reads the school; other schools cannot', async () => {
    await assertSucceeds(getDoc(doc(db('teacherA'), 'lesson-plans/draftA')));
    await assertSucceeds(getDocs(query(collection(db('teacherA'), 'lesson-plans'), where('schoolId', '==', SCHOOL_A), where('teacherId', '==', 'teacherA'))));
    await assertFails(getDoc(doc(db('teacherA2'), 'lesson-plans/draftA')));
    await assertFails(getDocs(query(collection(db('teacherA'), 'lesson-plans'), where('schoolId', '==', SCHOOL_A))));
    await assertSucceeds(getDocs(query(collection(db('adminA'), 'lesson-plans'), where('schoolId', '==', SCHOOL_A))));
    for (const who of ['adminB', 'teacherB', 'parentA', 'pupilA', 'anon'] as ActorName[]) {
      await assertFails(getDoc(doc(db(who), 'lesson-plans/draftA')));
    }
  });
  it('a teacher creates a clean draft (as the existing form does), but cannot create an approved or reviewed plan', async () => {
    await assertSucceeds(setDoc(doc(db('teacherA'), 'lesson-plans/new1'), { ...planBase, reviewStatus: 'draft', planVersion: 1 }));
    await assertSucceeds(setDoc(doc(db('teacherA'), 'lesson-plans/new2'), { ...planBase })); // pre-workflow app
    await assertFails(setDoc(doc(db('teacherA'), 'lesson-plans/new3'), { ...planBase, reviewStatus: 'approved', planVersion: 1 }));
    await assertFails(setDoc(doc(db('teacherA'), 'lesson-plans/new4'), { ...planBase, reviewStatus: 'draft', reviewerName: 'Director A' }));
    await assertFails(setDoc(doc(db('teacherA'), 'lesson-plans/new5'), { ...planBase, teacherId: 'teacherA2' }));
    await assertFails(setDoc(doc(db('teacherA'), 'lesson-plans/new6'), { ...planBase, schoolId: SCHOOL_B }));
  });
  it('a teacher cannot self-approve or forge review fields on an existing plan', async () => {
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/submittedA'), { reviewStatus: 'approved' }));
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/draftA'), { reviewStatus: 'submitted' })); // must use the server route
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/submittedA'), { reviewerFeedback: 'Excellent', reviewedAt: '2026-10-02' }));
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/approvedA'), { revisionHistory: [] }));
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/approvedA'), { planVersion: 1, reviewerName: 'Me' }));
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/legacyA'), { reviewStatus: 'approved' }));
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/draftA'), { teacherId: 'teacherA2' }));
  });
  it('existing teacher edits keep working: content edits, AI enhancement notes, and amending an approved plan back to draft', async () => {
    await assertSucceeds(updateDoc(doc(db('teacherA'), 'lesson-plans/draftA'), { topic: 'Fractions (revised)', updatedAt: new Date() }));
    await assertSucceeds(updateDoc(doc(db('teacherA'), 'lesson-plans/legacyA'), { topic: 'Legacy edit', subjectId: '', term: 'First Term' }));
    await assertSucceeds(updateDoc(doc(db('teacherA'), 'lesson-plans/submittedA'), { aiReview: 'Suggestions...' }));
    await assertSucceeds(updateDoc(doc(db('teacherA'), 'lesson-plans/approvedA'), {
      topic: 'Fractions v2', reviewStatus: 'draft', planVersion: 2,
      revisionHistory: [{ version: 1, reviewStatus: 'approved', topic: 'Fractions', objectives: 'o', activities: 'a', materials: 'm', savedAt: '2026-10-03' }],
      updatedAt: new Date(),
    }));
  });
  it('amending an approved plan must archive exactly one version and bump the version by one', async () => {
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/approvedA'), { reviewStatus: 'draft', planVersion: 2 }));
    await assertFails(updateDoc(doc(db('teacherA'), 'lesson-plans/approvedA'), { reviewStatus: 'draft', planVersion: 5, revisionHistory: [{ version: 1 }] }));
  });
  it('management writes stay inside the school', async () => {
    await assertSucceeds(updateDoc(doc(db('adminA'), 'lesson-plans/draftA'), { topic: 'Edited by director' }));
    await assertFails(updateDoc(doc(db('adminB'), 'lesson-plans/draftA'), { topic: 'x' }));
    await assertFails(updateDoc(doc(db('adminA'), 'lesson-plans/draftA'), { schoolId: SCHOOL_B }));
  });
});

describe('classroomObservations and schoolObservationRubrics are server-only', () => {
  const actors: ActorName[] = ['adminA', 'teacherA', 'teacherA2', 'cookA', 'pupilA', 'parentA', 'adminB', 'anon'];
  for (const who of actors) {
    it(`${who} cannot read, list or write observations or rubrics from the browser`, async () => {
      const d = db(who);
      await assertFails(getDoc(doc(d, 'classroomObservations/obs1')));
      await assertFails(getDocs(query(collection(d, 'classroomObservations'), where('schoolId', '==', SCHOOL_A))));
      await assertFails(setDoc(doc(d, 'classroomObservations/x'), { schoolId: SCHOOL_A, teacherId: 'teacherA' }));
      await assertFails(updateDoc(doc(d, 'classroomObservations/obs1'), { status: 'closed' }));
      await assertFails(getDoc(doc(d, 'schoolObservationRubrics/schoolA_r1')));
      await assertFails(setDoc(doc(d, 'schoolObservationRubrics/schoolA_r2'), { schoolId: SCHOOL_A }));
      // Supervision assignments (audit TOBS-22): written only by /api/observations/supervision.
      await assertFails(getDoc(doc(d, `observationSupervisionAssignments/${SCHOOL_A}__teacherA`)));
      await assertFails(getDocs(query(collection(d, 'observationSupervisionAssignments'), where('schoolId', '==', SCHOOL_A))));
      await assertFails(setDoc(doc(d, `observationSupervisionAssignments/${SCHOOL_A}__teacherA2`), { schoolId: SCHOOL_A, uid: 'teacherA2', academicSupervisionAuthorized: true }));
      await assertFails(updateDoc(doc(d, `observationSupervisionAssignments/${SCHOOL_A}__teacherA`), { department: 'Mathematics' }));
    });
  }
  it('why authorisation is not read from users documents: a teacher may write these fields on their own profile', async () => {
    // The users rule lets the owner change every field except role and schoolId, so any field kept there is self-grantable.
    await assertSucceeds(updateDoc(doc(db('teacherA'), 'users/teacherA'), { academicSupervisionAuthorized: true, supervisionScope: 'school', department: 'Mathematics' }));
  });
});
