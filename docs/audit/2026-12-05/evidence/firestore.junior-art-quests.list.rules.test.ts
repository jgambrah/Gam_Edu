/**
 * P2A-007 / P2A-037 — LIST-QUERY acceptance tests for `junior_art_quests` (auditor-authored, NOT yet executed: the auditor has no Java /
 * Firestore emulator; run in the CI `rules` job). Copy to tests/rules/ (imports below assume that location) when Gemini applies the correction.
 *
 * Why: the R4 rule reads `resource.data`, and the R4 tests only use getDoc(). Firestore authorises a *query* only if the query's own
 * constraints prove every possible result is readable, so an unfiltered `query(collection(db,'junior_art_quests'))`
 * (nursery-bloom/page.tsx:4936) is denied for everyone except super admins.
 *
 * Expected outcomes are those of the CORRECTED design: two filtered queries, `isCentralPublished == true` and `schoolId == <my school>`.
 * Cases marked [ENGINEERING CHECK] depend on how the rule is written (e.g. `.get()` vs direct field access is analysed differently by the
 * query planner) and must be confirmed by the emulator; they are the point of the exercise, not assumptions.
 */
import { describe, it, beforeAll, afterAll, beforeEach, expect } from 'vitest';
import { assertSucceeds, assertFails, type RulesTestEnvironment } from '@firebase/rules-unit-testing';
import { doc, getDoc, setDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { as, createEnv, readRules, seedProfiles, SCHOOL_A, SCHOOL_B, type ActorName } from './helpers';

let env: RulesTestEnvironment;
const db = (who: ActorName) => as(env, who).firestore();
const seed = (id: string, data: Record<string, any>) =>
  env.withSecurityRulesDisabled(async (ctx) => { await setDoc(doc(ctx.firestore(), `junior_art_quests/${id}`), data); });
const col = (who: ActorName) => collection(db(who), 'junior_art_quests');

beforeAll(async () => { env = await createEnv('demo-gam-edu-art-quests-list', { firestore: readRules('firestore.rules') }); });
afterAll(async () => { await env?.cleanup(); });
beforeEach(async () => {
  await env.clearFirestore();
  await seedProfiles(env);
  await seed('own-a', { title: 'A mural', schoolId: SCHOOL_A, createdBy: 'teacherA' });
  await seed('own-b', { title: 'B mural', schoolId: SCHOOL_B, createdBy: 'teacherB' });
  await seed('central', { title: 'Central Kente', isCentralPublished: true, schoolId: null, createdBy: 'superAdmin' });
  await seed('central-draft', { title: 'Central draft', isCentralPublished: false, schoolId: null });
  await seed('legacy-shared', { title: 'Legacy shared bank item' });                      // no schoolId, no flag
});

describe('junior_art_quests list queries (P2A-037)', () => {
  it('pins the defect: the unfiltered collection query is denied for ordinary users (and must stay denied)', async () => {
    for (const who of ['pupilA', 'teacherA', 'adminB', 'pupilB'] as const) await assertFails(getDocs(query(col(who))));
    await assertFails(getDocs(query(col('anon'))));
  });
  it('super admin may list everything', async () => {
    const snap = await assertSucceeds(getDocs(query(col('superAdmin'))));
    expect(snap.size).toBe(5);
  });
  it('[ENGINEERING CHECK] approved central content: signed-in users of any school can list it, anon cannot, drafts never appear', async () => {
    for (const who of ['pupilA', 'teacherB', 'pupilB'] as const) {
      const snap = await assertSucceeds(getDocs(query(col(who), where('isCentralPublished', '==', true))));
      expect(snap.docs.map(d => d.id)).toEqual(['central']);
    }
    await assertFails(getDocs(query(col('anon'), where('isCentralPublished', '==', true))));
  });
  it('[ENGINEERING CHECK] own-school content: members list their school only', async () => {
    for (const who of ['teacherA', 'pupilA', 'adminA'] as const) {
      const snap = await assertSucceeds(getDocs(query(col(who), where('schoolId', '==', SCHOOL_A))));
      expect(snap.docs.map(d => d.id)).toEqual(['own-a']);
    }
  });
  it('cross-school queries are denied (a school cannot ask for another school\'s documents)', async () => {
    for (const who of ['teacherB', 'pupilB', 'adminB', 'noDocsUser'] as const) await assertFails(getDocs(query(col(who), where('schoolId', '==', SCHOOL_A))));
    await assertFails(getDocs(query(col('pupilA'), where('schoolId', '==', SCHOOL_B))));
  });
  it('unpublished / unclassified content is not obtainable by queries for ordinary users', async () => {
    await assertFails(getDocs(query(col('pupilA'), where('isCentralPublished', '==', false))));
    await assertFails(getDocs(query(col('pupilA'), where('schoolId', '==', null))));
    await assertFails(getDocs(query(col('teacherA'), where('schoolId', '==', ''))));
  });
});

describe('junior_art_quests malformed ownership records (P2A-007)', () => {
  it('an empty-string schoolId is NOT treated as "the school" of a user who has no school (getUserSchoolId() returns "" for them)', async () => {
    await seed('empty-school', { title: 'Malformed', schoolId: '' });
    await assertFails(getDoc(doc(db('noDocsUser'), 'junior_art_quests/empty-school')));
    await assertFails(getDoc(doc(db('pupilA'), 'junior_art_quests/empty-school')));
    await assertSucceeds(getDoc(doc(db('superAdmin'), 'junior_art_quests/empty-school')));
  });
  it('a non-string schoolId or a non-boolean isCentralPublished grants nothing', async () => {
    await seed('numeric-school', { title: 'Malformed', schoolId: 123 });
    await seed('string-flag', { title: 'Malformed', isCentralPublished: 'true' });
    for (const who of ['pupilA', 'teacherB', 'noDocsUser'] as const) {
      await assertFails(getDoc(doc(db(who), 'junior_art_quests/numeric-school')));
      await assertFails(getDoc(doc(db(who), 'junior_art_quests/string-flag')));
    }
  });
  it('the creator may read their own document even if the school field is missing, but another user may not', async () => {
    await seed('mine', { title: 'Mine', createdBy: 'teacherA' });
    await assertSucceeds(getDoc(doc(db('teacherA'), 'junior_art_quests/mine')));
    await assertFails(getDoc(doc(db('teacherB'), 'junior_art_quests/mine')));
  });
  it('legacy shared-bank documents (no flag, no school) are readable only by super admin until backfilled', async () => {
    await assertFails(getDoc(doc(db('pupilA'), 'junior_art_quests/legacy-shared')));
    await assertSucceeds(getDoc(doc(db('superAdmin'), 'junior_art_quests/legacy-shared')));
  });
});
