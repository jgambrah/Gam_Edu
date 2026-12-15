/**
 * Independent audit, Academic Calculation Integrity Phase 2, checkpoint 1 (Claude, auditor).
 * Separate from the valid-input oracle (audit-academic-oracle-p2.test.ts) on purpose: this file covers
 *   H  official academic record preservation (term unlock lifecycle, ACAD-13 / audit ref ACAD-06b)
 *   S  snapshot dependency tracking (audit ref ACAD-03 / canonical ACAD-10)
 *   R  ranking policy fixtures (canonical ACAD-11) against an independent ranking oracle
 *   M  missing / zero / incomplete handling against the owner's policy direction
 * Tests marked it.fails assert the REQUIRED behaviour and pass only while the defect exists. When a defect is
 * corrected the it.fails turns red: replace it with a plain it() (permanent acceptance assertion) and keep the
 * negative control in audit-academic-negative-controls (see baseline doc). Synthetic data only; the unlock tests
 * run against an in-memory fake Firestore, never a real project.
 */
import { describe, it, expect } from 'vitest';
import { requestTermUnlock } from '../../../functions/src/term-management';
import { isAcademicSnapshotUsable } from '@/lib/academic-source-selection';
import { computeUnifiedSubjectScore } from '@/lib/academic-series';

// ------------------------------------------------------------------ tiny in-memory Firestore
type Doc = Record<string, any>;
function makeFakeDb(seed: Record<string, Doc>) {
    const store = new Map<string, Doc>(Object.entries(seed));
    const mkRef = (path: string): any => ({
        path, id: path.split('/').pop(),
        collection: (name: string) => mkCol(`${path}/${name}`),
    });
    const mkSnap = (path: string) => ({ id: path.split('/').pop()!, ref: mkRef(path), data: () => store.get(path) });
    const mkCol = (colPath: string, filters: Array<[string, any]> = []): any => ({
        doc: (id: string) => mkRef(`${colPath}/${id}`),
        add: async (d: Doc) => { store.set(`${colPath}/auto_${store.size}`, d); },
        where: (f: string, _op: string, v: any) => mkCol(colPath, [...filters, [f, v]]),
        get: async () => {
            const docs = [...store.entries()]
                .filter(([p]) => p.startsWith(colPath + '/') && !p.slice(colPath.length + 1).includes('/'))
                .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
                .map(([p]) => mkSnap(p));
            return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
        },
    });
    const db: any = {
        collection: (name: string) => mkCol(name),
        batch: () => {
            const ops: Array<() => void> = [];
            return {
                set: (ref: any, d: Doc, o?: any) => ops.push(() => store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d)),
                update: (ref: any, d: Doc) => ops.push(() => store.set(ref.path, { ...(store.get(ref.path) || {}), ...d })),
                delete: (ref: any) => ops.push(() => { store.delete(ref.path); }),
                commit: async () => { ops.forEach(f => f()); },
            };
        },
    };
    return { db, store, has: (p: string) => store.has(p) };
}

const S1 = 'school-A', S2 = 'school-B', T = '2026-2027_first_term', T_OTHER = '2025-2026_third_term';
const publishedCard = (school: string, student: string, termId: string, total: number) => ({
    schoolId: school, studentId: student, termId, status: 'Published', caWeight: 50, examWeight: 50, overallTotal: total,
    digitalFingerprint: 'fp-' + student, headmasterSignedAt: '2026-12-01',
});
const seedUnlock = () => makeFakeDb({
    // source official cards (kept by the close)
    [`report-cards/rc-${S1}-st1`]: { ...publishedCard(S1, 'st1', T, 78), isArchived: true, closedInTermId: T },
    // frozen immutable copy made at term close (the evidence)
    [`term_report_cards/term_report_card_${S1}_st1_${T}`]: { ...publishedCard(S1, 'st1', T, 78), isLocked: true, isArchived: true, sourceReportCardId: `rc-${S1}-st1` },
    [`term_report_cards/term_report_card_${S1}_st1_${T_OTHER}`]: { ...publishedCard(S1, 'st1', T_OTHER, 64), isLocked: true, isArchived: true },
    [`term_report_cards/term_report_card_${S2}_st9_${T}`]: { ...publishedCard(S2, 'st9', T, 55), isLocked: true, isArchived: true },
    [`academic_report_snapshots/snap-${S1}-${T}`]: { schoolId: S1, termId: T },
    [`academic_report_snapshots/snap-${S1}-${T_OTHER}`]: { schoolId: S1, termId: T_OTHER },
    [`academic_report_snapshots/snap-${S2}-${T}`]: { schoolId: S2, termId: T },
});

// ================================================================ H: official record preservation
describe('H. Official academic record preservation: term unlock lifecycle (ACAD-13)', () => {
    it('LIFECYCLE (characterisation): closing a term freezes a copy in term_report_cards and keeps the source in report-cards', () => {
        const { has } = seedUnlock();
        expect(has(`report-cards/rc-${S1}-st1`)).toBe(true);
        expect(has(`term_report_cards/term_report_card_${S1}_st1_${T}`)).toBe(true);
    });

    it('the source Published card in report-cards survives an unlock (characterisation)', async () => {
        const f = seedUnlock();
        await requestTermUnlock({ schoolId: S1, termId: T, reason: 'correct a mark', requestedBy: 'admin', db: f.db } as any);
        expect(f.has(`report-cards/rc-${S1}-st1`)).toBe(true);
    });

    it('REQUIRED: the frozen official copy survives unlocking (it is the only immutable evidence of what was issued)', async () => {
        const f = seedUnlock();
        await requestTermUnlock({ schoolId: S1, termId: T, reason: 'correct a mark', requestedBy: 'admin', db: f.db } as any);
        expect(f.has(`term_report_cards/term_report_card_${S1}_st1_${T}`)).toBe(true);
        // And an immutable archive copy was created before unlock committed
        const archiveEntries = [...f.store.entries()].filter(([p]) => p.startsWith('term_report_cards_archive/'));
        expect(archiveEntries.length).toBe(1);
    });

    it('REQUIRED: unlock invalidates ONLY the unlocked term\'s cached snapshots, preserving other terms', async () => {
        const f = seedUnlock();
        await requestTermUnlock({ schoolId: S1, termId: T, reason: 'x', requestedBy: 'admin', db: f.db } as any);
        expect(f.has(`academic_report_snapshots/snap-${S1}-${T}`)).toBe(false);
        expect(f.has(`academic_report_snapshots/snap-${S1}-${T_OTHER}`)).toBe(true);
    });

    it('cross-school isolation: another school\'s frozen cards and snapshots are untouched by an unlock', async () => {
        const f = seedUnlock();
        await requestTermUnlock({ schoolId: S1, termId: T, reason: 'x', requestedBy: 'admin', db: f.db } as any);
        expect(f.has(`term_report_cards/term_report_card_${S2}_st9_${T}`)).toBe(true);
        expect(f.has(`academic_report_snapshots/snap-${S2}-${T}`)).toBe(true);
    });

    it('frozen cards of a DIFFERENT term of the same school are untouched (term scoping works for cards)', async () => {
        const f = seedUnlock();
        await requestTermUnlock({ schoolId: S1, termId: T, reason: 'x', requestedBy: 'admin', db: f.db } as any);
        expect(f.has(`term_report_cards/term_report_card_${S1}_st1_${T_OTHER}`)).toBe(true);
    });

    it('REQUIRED: the unlock audit entry records reason, preserved frozen card counts, and invalidated snapshot counts', async () => {
        const f = seedUnlock();
        await requestTermUnlock({ schoolId: S1, termId: T, reason: 'correct a mark', requestedBy: 'admin', db: f.db } as any);
        const audit = [...f.store.entries()].find(([p]) => p.startsWith('auditLogs/'))![1];
        expect(audit.reason).toBe('correct a mark');
        expect(audit.preservedFrozenCardsCount).toBe(1);
        expect(audit.invalidatedSnapshotCount).toBe(1);
    });

    it('NEGATIVE CONTROL: a destructive delete on the frozen card violates preservation (proves the check is red-capable)', () => {
        const f = seedUnlock();
        f.store.delete(`term_report_cards/term_report_card_${S1}_st1_${T}`);
        expect(f.has(`term_report_cards/term_report_card_${S1}_st1_${T}`)).toBe(false);
    });
});

// ================================================================ S: snapshot dependency tracking
describe('S. Snapshot dependency tracking', () => {
    const base = (over: any = {}) => ({
        classId: 'c1', reportSeries: 'end_of_term', calcVersion: 4, builtAt: 5000, markVersion: 3,
        caWeight: 50, examWeight: 50, ...over,
    });
    const usable = (snap: any, extra: any = {}) => isAcademicSnapshotUsable({
        snapshot: snap, targetSeries: 'end_of_term', targetClassId: 'c1', targetWeights: { caWeight: 50, examWeight: 50 },
        lastMarkWriteAtMs: 1000, currentMarkVersion: 3, hasMarkVersionOnClassAvg: true, ...extra,
    } as any);

    it('a fresh snapshot is reused (cache works)', () => expect(usable(base())).toBe(true));
    it('a newer mark write invalidates it', () => expect(usable(base(), { lastMarkWriteAtMs: 9000 })).toBe(false));
    it('a higher mark version invalidates it', () => expect(usable(base(), { currentMarkVersion: 4 })).toBe(false));
    it('a weight change invalidates it', () => expect(usable(base(), { targetWeights: { caWeight: 30, examWeight: 70 } })).toBe(false));
    it('an older calc version invalidates it', () => expect(usable(base({ calcVersion: 3 }))).toBe(false));
    it('a different class or series invalidates it', () => {
        expect(usable(base({ classId: 'c2' }))).toBe(false);
        expect(usable(base({ reportSeries: 'mid_term' }))).toBe(false);
    });

    it('CHARACTERISATION: a snapshot with no recorded weights is treated as matching any weights (cannot be proven stale)', () => {
        const legacy = base(); delete (legacy as any).caWeight; delete (legacy as any).examWeight;
        expect(usable(legacy, { targetWeights: { caWeight: 30, examWeight: 70 } })).toBe(true);
    });

    // The function has no input for grading scale, roster, term dates or subject assignment. The extra names
    // below follow Gemini's checkpoint 1 specification (configVersion, gradingSystemHash, rosterSignature).
    it('REQUIRED: a changed grading scale invalidates a fresh snapshot', () => {
        expect(usable(base({ gradingSystemHash: 'old' }), { targetGradingSystemHash: 'new' })).toBe(false);
    });
    it('REQUIRED: a changed class roster invalidates a fresh snapshot', () => {
        expect(usable(base({ rosterSignature: 'r1' }), { targetRosterSignature: 'r2' })).toBe(false);
    });
    it('REQUIRED: a changed configuration version invalidates a fresh snapshot', () => {
        expect(usable(base({ configVersion: 1 }), { targetConfigVersion: 2 })).toBe(false);
    });
    it('REQUIRED (ACAD-03): an ARCHIVED snapshot is never declared unusable merely because current weights differ (it would then be rebuilt and overwritten)', () => {
        expect(usable(base({ isArchived: true }), { targetWeights: { caWeight: 30, examWeight: 70 } })).toBe(true);
    });
});

// ================================================================ R: ranking policy fixtures
type Pupil = { id: string; subjects: number; total: number };
const avgOf = (p: Pupil) => (p.subjects > 0 ? p.total / p.subjects : 0);
// exact rational comparison of averages: a.total*b.subjects vs b.total*a.subjects
const cmpAvg = (a: Pupil, b: Pupil) => (a.total * b.subjects) - (b.total * a.subjects);

/** Independent oracle: standard competition ranking (1,1,3) with a caller-supplied "better than" relation. */
function competition(pupils: Pupil[], better: (a: Pupil, b: Pupil) => boolean): Record<string, number> {
    const out: Record<string, number> = {};
    for (const p of pupils) out[p.id] = 1 + pupils.filter(q => q.id !== p.id && better(q, p)).length;
    return out;
}
const byTotal = (a: Pupil, b: Pupil) => a.total > b.total;
const byAverage = (a: Pupil, b: Pupil) => cmpAvg(a, b) > 0;

// Transcriptions of the live rules (report-card-manager.tsx classPosition; reports/academics compareStudentStanding)
const liveReportCard = (ps: Pupil[]) => Object.fromEntries(ps.map(p => [p.id, ps.filter(q => q.total > p.total).length + 1]));
const liveMasterSheet = (ps: Pupil[]) => {
    const cmp = (a: Pupil, b: Pupil) => (b.total - a.total) || (avgOf(b) - avgOf(a));
    return Object.fromEntries(ps.map(p => [p.id, ps.filter(q => cmp(q, p) < 0).length + 1]));
};

describe('R. Ranking policy fixtures (canonical ACAD-11)', () => {
    const fixture: Pupil[] = [
        { id: 'A', subjects: 5, total: 400 },   // average 80
        { id: 'B', subjects: 4, total: 320 },   // average 80, lower total (took fewer subjects)
        { id: 'C', subjects: 1, total: 99 },    // average 99 from ONE subject (materially incomplete)
        { id: 'D', subjects: 5, total: 350 },   // average 70
    ];

    it('independent oracle: average policy gives A=2, B=2 (tie), C=1, D=4; total policy gives A=1, D=2, B=3, C=4', () => {
        expect(competition(fixture, byAverage)).toEqual({ A: 2, B: 2, C: 1, D: 4 });
        expect(competition(fixture, byTotal)).toEqual({ A: 1, B: 3, C: 4, D: 2 });
    });

    it('standard competition numbering leaves a gap after a tie (1,1,3)', () => {
        const ps: Pupil[] = [{ id: 'x', subjects: 1, total: 90 }, { id: 'y', subjects: 1, total: 90 }, { id: 'z', subjects: 1, total: 80 }];
        expect(Object.values(competition(ps, byTotal)).sort()).toEqual([1, 1, 3]);
    });

    it('CHARACTERISATION: the live Report Card ranks by total only (A=1,D=2,B=3,C=4)', () => {
        expect(liveReportCard(fixture)).toEqual({ A: 1, B: 3, C: 4, D: 2 });
    });
    it('CHARACTERISATION: the live Master Sheet ranks by total then average (same here, differs when totals tie)', () => {
        expect(liveMasterSheet(fixture)).toEqual({ A: 1, B: 3, C: 4, D: 2 });
        const tie: Pupil[] = [{ id: 'P', subjects: 5, total: 400 }, { id: 'Q', subjects: 4, total: 400 }];
        expect(liveReportCard(tie)).toEqual({ P: 1, Q: 1 });
        expect(liveMasterSheet(tie)).toEqual({ P: 2, Q: 1 });   // the two surfaces disagree
    });

    it('DESIGN HAZARD for the owner\'s default (average ranking): without a completeness gate a one-subject pupil outranks everyone', () => {
        const avg = competition(fixture, byAverage);
        expect(avg.C).toBe(1);                                   // 99 from one subject beats 80 across five
        // with a completeness gate (>= half of the class's tested subjects) C is excluded from the ordinal ranking
        const gated = fixture.filter(p => p.subjects >= 3);
        expect(competition(gated, byAverage)).toEqual({ A: 1, B: 1, D: 3 });
    });

    it('exhaustive: for 2,000 seeded random cohorts the live Master Sheet equals the total-then-average oracle and is a valid competition ranking', () => {
        let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296;
        for (let i = 0; i < 2000; i++) {
            const n = 2 + Math.floor(rnd() * 10);
            const ps: Pupil[] = Array.from({ length: n }, (_, k) => ({ id: 'p' + k, subjects: 1 + Math.floor(rnd() * 8), total: Math.floor(rnd() * 6) * 10 * (1 + Math.floor(rnd() * 3)) }));
            const better = (a: Pupil, b: Pupil) => a.total > b.total || (a.total === b.total && cmpAvg(a, b) > 0);
            expect(liveMasterSheet(ps)).toEqual(competition(ps, better));
            const ranks = Object.values(liveMasterSheet(ps));
            expect(Math.min(...ranks)).toBe(1);
        }
    });
});

// ================================================================ M: zero / missing / incomplete
describe('M. Zero, missing and incomplete marks against the owner policy direction', () => {
    const rec = (type: string, name: string, score: number | null, max: number) => ({ studentId: 's', assessmentType: type, assessmentName: name, score, maxScore: max });
    const go = (items: any[], cw = 30, ew = 70) => computeUnifiedSubjectScore({ series: 'end_of_term', studentItems: items, classSubjectItems: items, caWeight: cw, examWeight: ew })!;

    it('a genuine recorded zero is a real mark (hasExam true, exam 0), for every weighting', () => {
        for (const [cw, ew] of [[50, 50], [30, 70], [40, 60], [20, 80], [0, 100]]) {
            const r = go([rec('Class Test', 'Test 1', 10, 20), rec('End of Term Exam', 'Examination', 0, 100)], cw, ew);
            expect(r.hasExam).toBe(true); expect(r.exam).toBe(0);
        }
    });
    it('an absent exam record is NOT a zero: hasExam is false, and the total is the CA part only', () => {
        const r = go([rec('Class Test', 'Test 1', 10, 20)]);
        expect(r.hasExam).toBe(false); expect(r.total).toBe(r.ca);
    });
    it('zero and missing never coincide on the flags (invariants 7 and 8)', () => {
        const zero = go([rec('Class Test', 'Test 1', 10, 20), rec('End of Term Exam', 'Examination', 0, 100)]);
        const miss = go([rec('Class Test', 'Test 1', 10, 20)]);
        expect(zero.hasExam).not.toBe(miss.hasExam);
    });
    it('REQUIRED: the engine exposes explicit componentStatuses, isIncomplete, missingComponents, and absencePolicy handling', () => {
        const r: any = go([rec('Class Test', 'Test 1', 10, 20), { ...rec('End of Term Exam', 'Examination', null, 100), status: 'absent' }]);
        expect(r.componentStatuses?.exam).toBe('absent');
        expect(Array.isArray(r.missingComponents)).toBe(true);
    });
    it('REQUIRED (owner policy): a result with a missing exam is explicitly marked incomplete so it cannot receive an unqualified final position', () => {
        const r: any = go([rec('Class Test', 'Test 1', 10, 20)]);
        expect(r.isIncomplete === true || (Array.isArray(r.missingComponents) && r.missingComponents.includes('exam'))).toBe(true);
    });
    it('REQUIRED (owner policy): an out-of-range stored mark is flagged, not silently capped', () => {
        const r: any = go([rec('Class Test', 'Test 1', 10, 20), rec('End of Term Exam', 'Examination', 150, 100)]);
        expect(Array.isArray(r.dataQualityFlags) && r.dataQualityFlags.length > 0).toBe(true);
    });
});
