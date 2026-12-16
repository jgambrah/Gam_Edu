/**
 * ACAD-08 behavioural acceptance (independent auditor): END-TO-END mark freshness.
 * Runs the real `processAssessmentWriteEvent` (the body of the `onAssessmentWriteForSummary` trigger) against an
 * in-memory Firestore that interprets the real FieldValue increment / serverTimestamp sentinels, then feeds the stamps it
 * produced into the real `isAcademicSnapshotUsable` selection. Server-graded marks are used so the unrelated
 * (leased, scheduled) CA-profile recompute path is not exercised.
 */
import { describe, it, expect, beforeEach } from 'vitest';
import { processAssessmentWriteEvent, resetAcademicSummaryMemoryCacheForTests } from '../../../functions/src/academic-summary';
import { isAcademicSnapshotUsable, ACADEMIC_SNAPSHOT_CALC_VERSION } from '@/lib/academic-source-selection';
import fs from 'node:fs';
import path from 'node:path';

type Doc = Record<string, any>;
let clock = 1_000;
function applyValue(prev: any, v: any): any {
    const n = v?.constructor?.name;
    if (n === 'NumericIncrementTransform') return Number(prev || 0) + Number((v as any).operand);
    if (n === 'ServerTimestampTransform') return { __ts: ++clock };
    if (v && typeof v === 'object' && !Array.isArray(v) && Object.getPrototypeOf(v) === Object.prototype) {
        const out: Doc = { ...(prev && typeof prev === 'object' ? prev : {}) };
        for (const k of Object.keys(v)) out[k] = applyValue(out[k], v[k]);
        return out;
    }
    return v;
}
function makeStore(opts: { failPrefix?: string } = {}) {
    const docs = new Map<string, Doc>();
    const state = { failPrefix: opts.failPrefix as string | undefined };
    const col = (name: string) => ({
        doc: (id: string) => ({
            set: async (d: Doc) => {
                const p = `${name}/${id}`;
                if (state.failPrefix && p.startsWith(state.failPrefix)) throw new Error('injected write failure ' + p);
                docs.set(p, applyValue(docs.get(p) || {}, d));
            },
        }),
    });
    const store: any = { collection: col, runTransaction: async () => { throw new Error('profile path must not run for server-graded marks'); } };
    return { store, docs, state };
}

const mark = (over: Doc = {}) => ({
    schoolId: 'S', studentId: 'st1', classId: 'c1', subjectId: 'math', subjectName: 'Math', teacherId: 't1',
    academicYear: '2026/2027', term: 'First Term', termId: '2026-2027_T1',
    assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: 50, maxScore: 100,
    gradedOnServer: true, status: 'recorded', ...over,
});
const CA = (docs: Map<string, Doc>, cls = 'c1') => docs.get(`classAverages/S__2026-2027_T1__${cls}`);
const root = path.resolve(__dirname, '../../..');
const src = (p: string) => fs.readFileSync(path.join(root, p), 'utf8');

describe('ACAD-08 mark freshness is produced by the server for every legitimate change', () => {
    beforeEach(() => { resetAcademicSummaryMemoryCacheForTests(); clock = 1_000; });

    it('a new mark stamps lastMarkWriteAt and markVersion on the class document', async () => {
        const { store, docs } = makeStore();
        await processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark() });
        expect(CA(docs)!.markVersion).toBe(1);
        expect(CA(docs)!.lastMarkWriteAt.__ts).toBeGreaterThan(0);
        expect(CA(docs)!.totals.c).toBe(1);
    });

    it('editing a score advances markVersion once and corrects the aggregate', async () => {
        const { store, docs } = makeStore();
        await processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark() });
        await processAssessmentWriteEvent(store, { rawBefore: mark(), rawAfter: mark({ score: 80 }) });
        expect(CA(docs)!.markVersion).toBe(2);
        expect(CA(docs)!.totals.c).toBe(1);
        expect(CA(docs)!.totals.s).toBeCloseTo(80, 9);
    });

    it('deleting a mark advances markVersion', async () => {
        const { store, docs } = makeStore();
        await processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark() });
        await processAssessmentWriteEvent(store, { rawBefore: mark(), rawAfter: null });
        expect(CA(docs)!.markVersion).toBe(2);
        expect(CA(docs)!.totals.c).toBe(0);
    });

    it('moving a mark between classes stamps BOTH classes', async () => {
        const { store, docs } = makeStore();
        await processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark() });
        await processAssessmentWriteEvent(store, { rawBefore: mark(), rawAfter: mark({ classId: 'c2' }) });
        expect(CA(docs, 'c1')!.markVersion).toBe(2);
        expect(CA(docs, 'c2')!.markVersion).toBe(1);
    });

    it('a dedicated mid-term mark (not part of the end-of-term aggregate) still invalidates the class', async () => {
        const { store, docs } = makeStore();
        await processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark({ reportScope: 'mid_term', standaloneMidTerm: true, assessmentName: 'Mid Term' }) });
        expect(CA(docs)!.markVersion).toBe(1);
    });

    it('an archival-only rewrite (term close / unlock) does not invalidate snapshots', async () => {
        const { store, docs } = makeStore();
        await processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark() });
        await processAssessmentWriteEvent(store, { rawBefore: mark(), rawAfter: mark({ isArchived: true }) });
        expect(CA(docs)!.markVersion).toBe(1);
    });

    it('a FAILED freshness stamp fails the invocation (so it is retried) and applies NO aggregate; the retry applies everything exactly once', async () => {
        const { store, docs, state } = makeStore({ failPrefix: 'classAverages/' });
        await expect(processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark() })).rejects.toThrow(/injected write failure/);
        expect(docs.has('academicSummary/S__2026-2027_T1')).toBe(false);   // nothing counted yet: retry cannot double count
        state.failPrefix = undefined;
        await processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark() });
        expect(CA(docs)!.markVersion).toBe(1);
        expect(CA(docs)!.totals.c).toBe(1);
        expect(docs.get('academicSummary/S__2026-2027_T1')!.totals.c).toBe(1);
    });

    it('the trigger is configured to retry on failure (compiled artefact and source)', () => {
        expect(src('functions/src/academic-summary.ts')).toMatch(/document: 'assessments\/\{assessmentId\}', retry: true/);
        expect(src('functions/lib/academic-summary.js')).toMatch(/retry: true/);
    });

    it('stamps produced by the server drive snapshot selection: a snapshot built before a change is rejected, one built after is accepted, stale markVersion is rejected', async () => {
        const { store, docs } = makeStore();
        await processAssessmentWriteEvent(store, { rawBefore: null, rawAfter: mark() });
        const before = CA(docs)!;
        const snap = (builtAt: number, markVersion: number) => ({ classId: 'c1', reportSeries: 'end_of_term', caWeight: 30, examWeight: 70, calcVersion: ACADEMIC_SNAPSHOT_CALC_VERSION, builtAt, markVersion, isArchived: false });
        const usable = (s: any, ca: Doc) => isAcademicSnapshotUsable({
            snapshot: s, targetSeries: 'end_of_term', targetClassId: 'c1', targetWeights: { caWeight: 30, examWeight: 70 },
            lastMarkWriteAtMs: ca.lastMarkWriteAt.__ts, currentMarkVersion: ca.markVersion, hasMarkVersionOnClassAvg: true,
        });
        expect(usable(snap(before.lastMarkWriteAt.__ts, before.markVersion), before)).toBe(true);
        await processAssessmentWriteEvent(store, { rawBefore: mark(), rawAfter: mark({ score: 90 }) });
        const after = CA(docs)!;
        expect(usable(snap(before.lastMarkWriteAt.__ts, before.markVersion), after)).toBe(false);
        expect(usable(snap(after.lastMarkWriteAt.__ts + 1, before.markVersion), after)).toBe(false);
        expect(usable(snap(after.lastMarkWriteAt.__ts + 1, after.markVersion), after)).toBe(true);
    });

    it('the rules forbid clients from writing the freshness fields on assessments and from writing classAverages at all', () => {
        const rules = src('firestore.rules');
        expect(rules).toMatch(/freshnessNotSpoofed = !\('markVersion' in data\) && !\('lastMarkWriteAt' in data\)/);
        expect(rules).toMatch(/match \/classAverages\/\{docId\}[\s\S]{0,400}allow write: if false/);
    });
});
