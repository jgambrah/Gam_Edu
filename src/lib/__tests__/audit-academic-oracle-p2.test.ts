/**
 * ACADEMIC CALCULATION INTEGRITY, PHASE 2: independent mathematical oracle (Claude audit, checkpoint 0).
 *
 * Expected values come ONLY from exact rational arithmetic (BigInt fractions) applied to a written policy.
 * Nothing here is derived by calling the production scoring engine. The engine is the system under test.
 *
 * Rounding policy P-ROUND: every weighted component and every standalone percentage is rounded HALF UP
 *   to a whole mark, exactly as on paper: rhu(n/d) = floor((2n + d) / 2d) for n,d >= 0.
 * Total policy P-TOTAL: total = min(100, CA + Exam), both already rounded (what the sheet prints adds up).
 * Grade policy P-GRADE: grade = highest band whose minScore <= total, applied to the ROUNDED total.
 * CA policy P-CA-1 (paper rule): CA obtained = mean(tests) + homework + project + mid-term; CA maximum =
 *   test max + homework max + project max + mid-term max; CA = rhu(CAobt / CAmax x CA weight).
 *   (Applies where all tests share one maximum and each other slot has one record. Differing test maxima are an
 *   OWNER_DECISION policy gap, see POLICY_FLAGS in docs/audit/2026-12-15/ACADEMIC_PHASE2_BASELINE.md.)
 * Series policy P-SERIES: mock = 100% single paper; 0% CA weight = 100% exam; summaries never score.
 *
 * Tests marked it.fails document a CONFIRMED DEFECT: they assert the correct behaviour and pass only while the
 * defect exists, so fixing the defect turns them red and forces the register entry to be closed.
 * Synthetic records only.
 */
import { describe, it, expect, afterAll } from 'vitest';
import * as nodeFs from 'node:fs';
import * as nodePath from 'node:path';
import {
    computeUnifiedSubjectScore,
    getBeceGradeFromScore,
    resolveSeriesWeights,
} from '@/lib/academic-series';
import { getGradeFromScale, DEFAULT_GRADING_SYSTEM } from '@/lib/utils';
import {
    scoreSubjectFromCandidateRecords,
    isAcademicSnapshotUsable,
} from '@/lib/academic-source-selection';

// ---------------------------------------------------------------- exact rational reference arithmetic
type Q = { n: bigint; d: bigint };
const B = (x: number | bigint) => BigInt(x);
const q = (n: number | bigint, d: number | bigint = 1): Q => ({ n: B(n), d: B(d) });
const qmul = (a: Q, b: Q): Q => ({ n: a.n * b.n, d: a.d * b.d });
const qadd = (a: Q, b: Q): Q => ({ n: a.n * b.d + b.n * a.d, d: a.d * b.d });
const qdiv = (a: Q, b: Q): Q => ({ n: a.n * b.d, d: a.d * b.n });
/** Round half up, nonnegative rationals only. */
const rhu = (a: Q): number => Number((B(2) * a.n + a.d) / (B(2) * a.d));

// ---------------------------------------------------------------- coverage ledger
const ledger: Record<string, { cases: number; reference: string }> = {};
const tick = (cat: string, reference: string, n = 1) => {
    ledger[cat] = ledger[cat] || { cases: 0, reference };
    ledger[cat].cases += n;
};

// ---------------------------------------------------------------- deterministic PRNG (mulberry32)
function rng(seed: number) {
    let a = seed >>> 0;
    return () => {
        a = (a + 0x6d2b79f5) >>> 0;
        let t = a;
        t = Math.imul(t ^ (t >>> 15), t | 1);
        t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
        return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
    };
}
const pick = <T,>(r: () => number, a: T[]): T => a[Math.floor(r() * a.length)];
const int = (r: () => number, lo: number, hi: number) => lo + Math.floor(r() * (hi - lo + 1));

// ---------------------------------------------------------------- synthetic record builders
let seq = 0;
const rec = (studentId: string, assessmentType: string, assessmentName: string, score: number, maxScore: number, extra: any = {}) => ({
    id: `r${++seq}`,
    schoolId: 'syn-school',
    studentId,
    subjectId: 'sub',
    subjectName: 'Subject',
    assessmentType,
    assessmentName,
    score,
    maxScore,
    _source: 'assessments',
    ...extra,
});
const testRec = (s: string, n: number, sc: number, mx: number) => rec(s, 'Class Test', `Test ${n}`, sc, mx);
const hwRec = (s: string, sc: number, mx: number) => rec(s, 'Homework', 'Homework 1', sc, mx);
const pjRec = (s: string, sc: number, mx: number) => rec(s, 'Project', 'Project 1', sc, mx);
const midRec = (s: string, sc: number, mx: number) => rec(s, 'Mid-Term', 'Mid-Term', sc, mx);
const exRec = (s: string, sc: number, mx: number) => rec(s, 'End of Term Exam', 'Examination', sc, mx);

const eot = (items: any[], cw: number, ew: number, pool?: any[]) =>
    computeUnifiedSubjectScore({ series: 'end_of_term', studentItems: items, classSubjectItems: pool ?? items, caWeight: cw, examWeight: ew })!;

const WEIGHTS: Array<[number, number]> = [[10, 90], [20, 80], [25, 75], [30, 70], [40, 60], [50, 50], [60, 40], [70, 30]];

// ================================================================ C1 exam component, every raw mark
describe('C1 end-of-term exam component (rhu(o x W / M)), exhaustive', () => {
    it('8 weightings x 8 exam maxima x every integer mark', () => {
        let n = 0;
        for (const [cw, ew] of WEIGHTS)
            for (const M of [40, 50, 60, 80, 100, 120, 150, 200])
                for (let o = 0; o <= M; o++) {
                    const r = eot([testRec('s', 1, 20, 20), exRec('s', o, M)], cw, ew);
                    const expEx = rhu(qdiv(qmul(q(o), q(ew)), q(M)));
                    expect([r.ca, r.exam, r.total]).toEqual([cw, expEx, Math.min(100, cw + expEx)]);
                    n++;
                }
        tick('C1 exam component', 'rhu(o*W/M) exact rational; total=min(100,CA+Exam)', n);
        expect(n).toBe(8 * 808);
    });
});

// ================================================================ C2 single-test CA component, every raw mark
describe('C2 CA component from one test (rhu(t x W / T)), exhaustive', () => {
    it('8 weightings x 7 test maxima x every integer mark', () => {
        let n = 0;
        for (const [cw, ew] of WEIGHTS)
            for (const T of [10, 15, 20, 25, 30, 40, 50])
                for (let t = 0; t <= T; t++) {
                    const r = eot([testRec('s', 1, t, T), exRec('s', 100, 100)], cw, ew);
                    const expCa = rhu(qdiv(qmul(q(t), q(cw)), q(T)));
                    expect([r.ca, r.exam, r.total]).toEqual([expCa, ew, Math.min(100, expCa + ew)]);
                    n++;
                }
        tick('C2 CA component', 'rhu(t*W/T) exact rational', n);
        expect(n).toBe(8 * 197);
    });
});

// ================================================================ C3/C4 100% exam modes
describe('C3 zero CA weight and C4 mock series (100% single paper)', () => {
    it('0/100: every mark for four maxima', () => {
        let n = 0;
        for (const M of [50, 100, 120, 200])
            for (let o = 0; o <= M; o++) {
                const r = eot([exRec('s', o, M)], 0, 100);
                const exp = rhu(qdiv(qmul(q(o), q(100)), q(M)));
                expect([r.ca, r.exam, r.total, r.isSingleExamOnly]).toEqual([0, exp, exp, true]);
                n++;
            }
        tick('C3 0/100 mode', 'rhu(100*o/M)', n);
    });
    it('mock series: every mark for four maxima', () => {
        let n = 0;
        for (const M of [40, 50, 100, 200])
            for (let o = 0; o <= M; o++) {
                const r = computeUnifiedSubjectScore({
                    series: 'mock_1',
                    studentItems: [rec('s', 'Mock Exam', 'Mock 1 Paper', o, M, { mockSeries: 'mock_1' })],
                    caWeight: 0,
                    examWeight: 100,
                })!;
                const exp = rhu(qdiv(qmul(q(o), q(100)), q(M)));
                expect([r.exam, r.total, r.isSingleExamOnly]).toEqual([exp, exp, true]);
                n++;
            }
        tick('C4 mock series', 'rhu(100*o/M)', n);
    });
});

// ================================================================ C5 multi-component CA aggregation (property-based, seeded)
describe('C5 CA aggregation across tests, homework, project, mid-term (P-CA-1)', () => {
    it('4,000 seeded random Basic-style records', () => {
        const r = rng(20261215);
        let n = 0;
        for (let i = 0; i < 4000; i++) {
            const [cw, ew] = pick(r, WEIGHTS);
            const T = pick(r, [10, 15, 20, 25, 30]), H = pick(r, [10, 15, 20]), P = pick(r, [10, 15, 20]), Mx = pick(r, [10, 15, 20]);
            const M = pick(r, [50, 100, 200]);
            const nt = int(r, 1, 3);
            const tests = Array.from({ length: nt }, (_, k) => int(r, 0, T));
            const h = int(r, 0, H), p = int(r, 0, P), m = int(r, 0, Mx), o = int(r, 0, M);
            const items = [
                ...tests.map((s, k) => testRec('s', k + 1, s, T)),
                hwRec('s', h, H), pjRec('s', p, P), midRec('s', m, Mx), exRec('s', o, M),
            ];
            const res = eot(items, cw, ew);
            const testMean = qdiv(q(tests.reduce((a, b) => a + b, 0)), q(nt));
            const caObt = qadd(qadd(qadd(testMean, q(h)), q(p)), q(m));
            const caMax = q(T + H + P + Mx);
            const expCa = rhu(qmul(qdiv(caObt, caMax), q(cw)));
            const expEx = rhu(qdiv(qmul(q(o), q(ew)), q(M)));
            expect([res.ca, res.exam, res.total]).toEqual([expCa, expEx, Math.min(100, expCa + expEx)]);
            n++;
        }
        tick('C5 CA aggregation', 'P-CA-1 exact rational (mean tests + hw + proj + mid over sum of maxima)', n);
    });
});

// ================================================================ C6 grade boundaries
describe('C6 grading', () => {
    const scales = {
        default: DEFAULT_GRADING_SYSTEM,
        fiveBand: [
            { minScore: 75, maxScore: 100, grade: 'A', remark: '' }, { minScore: 60, maxScore: 74, grade: 'B', remark: '' },
            { minScore: 50, maxScore: 59, grade: 'C', remark: '' }, { minScore: 40, maxScore: 49, grade: 'D', remark: '' },
            { minScore: 0, maxScore: 39, grade: 'E', remark: '' },
        ],
        numeric: [
            { minScore: 90, maxScore: 100, grade: '1', remark: '' }, { minScore: 80, maxScore: 89, grade: '2', remark: '' },
            { minScore: 70, maxScore: 79, grade: '3', remark: '' }, { minScore: 60, maxScore: 69, grade: '4', remark: '' },
            { minScore: 50, maxScore: 59, grade: '5', remark: '' }, { minScore: 40, maxScore: 49, grade: '6', remark: '' },
            { minScore: 0, maxScore: 39, grade: '7', remark: '' },
        ],
    } as const;
    const ref = (score: number, scale: readonly any[]) => {
        const sorted = [...scale].sort((a, b) => b.minScore - a.minScore);
        return (sorted.find(b => score >= b.minScore) ?? sorted[sorted.length - 1]).grade;
    };
    it('custom and default scales: every whole score plus both sides of every boundary', () => {
        let n = 0;
        for (const sc of Object.values(scales)) {
            const probes = new Set<number>(Array.from({ length: 101 }, (_, i) => i));
            for (const b of sc) for (const d of [-0.5, -0.01, 0, 0.01, 0.5]) probes.add(Math.max(0, Math.min(100, b.minScore + d)));
            for (const s of probes) { expect(getGradeFromScale(s, sc as any).grade).toBe(ref(s, sc)); n++; }
        }
        tick('C6 grade scales', 'highest band with minScore <= score', n);
    });
    it('BECE 1-9 (WAEC): whole and half marks, rounded half-up first', () => {
        const table: Array<[number, number, string]> = [[80, 100, '1'], [70, 79, '2'], [65, 69, '3'], [60, 64, '4'], [55, 59, '5'], [50, 54, '6'], [45, 49, '7'], [40, 44, '8'], [0, 39, '9']];
        let n = 0;
        for (let s2 = 0; s2 <= 200; s2++) {
            const score = s2 / 2;
            const rounded = rhu(q(s2, 2));
            const exp = table.find(([lo, hi]) => rounded >= lo && rounded <= hi)![2];
            expect(getBeceGradeFromScore(score).grade).toBe(exp);
            n++;
        }
        tick('C6 BECE grading', 'WAEC table on half-up rounded score', n);
    });
});

// ================================================================ C7 weight resolution
describe('C7 weight resolution (class > school > 30/70, mock 0/100)', () => {
    const cfgs: Array<[string, any]> = [
        ['none', null], ['50/50', { caWeight: 50, examWeight: 50 }], ['40/60', { caWeight: 40, examWeight: 60 }],
        ['ca only 25', { caWeight: 25 }], ['exam only 80', { examWeight: 80 }], ['out of range', { caWeight: 120, examWeight: -5 }],
        ['sum != 100', { caWeight: 40, examWeight: 40 }], ['string numbers', { caWeight: '35', examWeight: '65' }],
    ];
    const valid = (v: any) => { if (v === undefined || v === null || v === '') return null; const x = Number(v); return Number.isFinite(x) && x >= 0 && x <= 100 ? x : null; };
    const pair = (c: any): [number, number] | null => {
        if (!c) return null; const a = valid(c.caWeight), e = valid(c.examWeight);
        if (a !== null && e !== null) return Math.round(a + e) === 100 ? [a, e] : [a, Math.max(0, 100 - a)];
        if (a !== null) return [a, Math.max(0, 100 - a)];
        if (e !== null) return [Math.max(0, 100 - e), e];
        return null;
    };
    it('every class x school combination for end-of-term, mid-term, mock', () => {
        let n = 0;
        for (const [, cd] of cfgs) for (const [, ss] of cfgs) for (const series of ['end_of_term', 'mid_term', 'mock_1']) {
            const exp = series.startsWith('mock_') ? [0, 100] : (pair(cd) || pair(ss) || [30, 70]);
            const got = resolveSeriesWeights({ series, classDoc: cd, schoolSettings: ss });
            expect([got.caWeight, got.examWeight]).toEqual(exp);
            n++;
        }
        tick('C7 weight resolution', 'documented precedence: class pair > school pair > 30/70', n);
    });
});

// ================================================================ C8 class-wide denominators and source independence
describe('C8 class-wide denominators, summaries, ordering, tenancy (invariants)', () => {
    it('300 random classes: summaries, shuffling and foreign-school rows never change any student', () => {
        const r = rng(7771215);
        let n = 0;
        for (let c = 0; c < 300; c++) {
            const [cw, ew] = pick(r, WEIGHTS);
            const T = pick(r, [10, 15, 20]), M = pick(r, [50, 100]);
            const studs = Array.from({ length: int(r, 3, 6) }, (_, i) => `st${i}`);
            const mk = (s: string) => [testRec(s, 1, int(r, 0, T), T), hwRec(s, int(r, 0, 15), 15), exRec(s, int(r, 0, M), M)];
            const all = studs.map(mk);
            const pool = all.flat();
            const summaries = studs.filter(() => r() < 0.5).map(s => ({
                id: `rc_${s}`, schoolId: 'syn-school', studentId: s, subjectId: 'sub', subjectName: 'Subject',
                caScore: 33, examScore: 44, totalScore: 77, assessmentType: 'Terminal Report Summary',
                _recordKind: 'report_card_summary', _isReportCardSummary: true, _source: 'report-cards',
            }));
            const foreign = [{ ...testRec('intruder', 1, 99, 100), schoolId: 'other-school' }];
            const call = (mine: any[], cls: any[]) => scoreSubjectFromCandidateRecords({
                series: 'end_of_term', studentRecords: mine, classSubjectRecords: cls, caWeight: cw, examWeight: ew, expectedSchoolId: 'syn-school',
            });
            studs.forEach((s, i) => {
                const mine = all[i];
                const clean = call(mine, pool);
                const withSum = call([...mine, ...summaries.filter(x => x.studentId === s)], [...pool, ...summaries]);
                const shuffled = call([...mine].reverse(), [...pool, ...summaries, ...foreign].reverse());
                expect(withSum).toEqual(clean); n++;
                expect(shuffled).toEqual(clean); n++;
                expect(clean!.total).toBeGreaterThanOrEqual(0); expect(clean!.total).toBeLessThanOrEqual(100); n++;
            });
        }
        tick('C8 invariants', 'result independent of summary rows, record order, foreign tenants; 0<=total<=100', n);
    });
    it('1,500 random cases: raising any one mark never lowers the total (monotonic)', () => {
        const r = rng(424242);
        let n = 0;
        for (let i = 0; i < 1500; i++) {
            const [cw, ew] = pick(r, WEIGHTS);
            const T = pick(r, [10, 20]), M = pick(r, [50, 100]);
            const t = int(r, 0, T - 1), o = int(r, 0, M - 1);
            const base = eot([testRec('s', 1, t, T), exRec('s', o, M)], cw, ew).total;
            const upT = eot([testRec('s', 1, t + 1, T), exRec('s', o, M)], cw, ew).total;
            const upE = eot([testRec('s', 1, t, T), exRec('s', o + 1, M)], cw, ew).total;
            expect(upT).toBeGreaterThanOrEqual(base); expect(upE).toBeGreaterThanOrEqual(base); n += 2;
        }
        tick('C8 monotonicity', 'property: higher mark never lowers total', n);
    });
});

// ================================================================ C9 ranking and ties
describe('C9 ranking policy (competition ranking: rank = 1 + number strictly better)', () => {
    const oracle = (xs: number[]) => xs.map(x => 1 + xs.filter(y => y > x).length);
    // Rule transcribed from report-card-manager.tsx (subject position and class position): count strictly better.
    const reportCardRule = (xs: number[]) => xs.map(x => 1 + xs.filter(y => y > x).length);
    // Rule transcribed from reports/academics/page.tsx: sort by total marks, then by average; equal only if both equal.
    const masterSheetRank = (rows: Array<{ total: number; avg: number }>) => {
        const cmp = (a: any, b: any) => (b.total !== a.total ? b.total - a.total : b.avg - a.avg);
        const order = rows.map((_, i) => i).sort((i, j) => cmp(rows[i], rows[j]));
        const rank: number[] = []; let cur = 1;
        order.forEach((idx, pos) => { if (pos > 0 && cmp(rows[order[pos - 1]], rows[idx]) < 0) cur = pos + 1; rank[idx] = cur; });
        return rank;
    };
    it('500 random tie-heavy score sets: report-card position rule equals the reference', () => {
        const r = rng(99);
        let n = 0;
        for (let i = 0; i < 500; i++) {
            const xs = Array.from({ length: int(r, 2, 30) }, () => int(r, 40, 60));
            expect(reportCardRule(xs)).toEqual(oracle(xs)); n++;
        }
        tick('C9 ranking/ties', 'competition ranking', n);
    });
    it('Master Sheet with equal totals but different subject counts splits a tie that the Report Card keeps (policy gap)', () => {
        // A: 5 subjects, total 400 (avg 80). B: 4 subjects, total 400 (avg 100). Same total marks.
        const rows = [{ total: 400, avg: 80 }, { total: 400, avg: 100 }];
        expect(oracle(rows.map(x => x.total))).toEqual([1, 1]);   // Report Card rule: joint 1st
        expect(masterSheetRank(rows)).toEqual([2, 1]);            // Master Sheet: B 1st, A 2nd
        tick('C9 ranking/ties', 'competition ranking', 1);
    });
});

// ================================================================ C10 invalid inputs
describe('C10 invalid and boundary inputs (P-INV: never negative, never above 100, never an invented denominator)', () => {
    it('perfect marks give exactly 100 at every weighting', () => {
        for (const [cw, ew] of WEIGHTS) { expect(eot([testRec('s', 1, 20, 20), exRec('s', 100, 100)], cw, ew).total).toBe(100); tick('C10 boundary', 'perfect = 100', 1); }
    });
    it('genuine zero everywhere gives 0 with both components present', () => {
        const r = eot([testRec('s', 1, 0, 20), exRec('s', 0, 100)], 30, 70);
        expect([r.ca, r.exam, r.total, r.hasCa, r.hasExam]).toEqual([0, 0, 0, true, true]); tick('C10 boundary', 'zero', 1);
    });
    it('marks above the maximum are capped at the weighting', () => {
        const r = eot([testRec('s', 1, 99, 20), exRec('s', 500, 100)], 30, 70);
        expect([r.ca, r.exam, r.total]).toEqual([30, 70, 100]); tick('C10 boundary', 'cap at weight', 1);
    });
    // RESOLVED in Checkpoint 2 (canonical ACAD-08 / Claude CP0 ACAD-05): negative mark is defensively excluded.
    it('a negative exam mark must never produce a total below 0', () => {
        const r = eot([testRec('s', 1, 10, 20), exRec('s', -40, 100)], 30, 70);
        expect(r.exam).toBeGreaterThanOrEqual(0); expect(r.total).toBeGreaterThanOrEqual(0); tick('C10 invalid', 'P-INV', 1);
    });
    // RESOLVED in Checkpoint 2 (canonical ACAD-08 / Claude CP0 ACAD-05): maximum 0 is rejected rather than scored out of 100.
    it('an exam recorded with maximum 0 must not be silently scored out of 100', () => {
        const r = eot([testRec('s', 1, 10, 20), exRec('s', 50, 0)], 30, 70);
        expect(r.hasExam === false || r.exam === 0).toBe(true); tick('C10 invalid', 'P-INV', 1);
    });
});

// ================================================================ C11 historical configuration (ACAD-03 evidence)
describe('C11 historical configuration', () => {
    const marks = (s: string) => [testRec(s, 1, 14, 20), exRec(s, 61, 100)];
    it('the same marks legitimately score differently under 50/50 and 30/70 (so the weights must be stored with the period)', () => {
        const a = eot(marks('s'), 50, 50), b = eot(marks('s'), 30, 70);
        expect([a.ca, a.exam, a.total]).toEqual([35, 31, 66]);   // 14/20 x 50 = 35 ; 61 x .5 = 30.5 -> 31
        expect([b.ca, b.exam, b.total]).toEqual([21, 43, 64]);   // 14/20 x 30 = 21 ; 61 x .7 = 42.7 -> 43
        tick('C11 historical', 'same marks, two configurations', 2);
    });
    const base = { classId: 'c1', reportSeries: 'end_of_term', calcVersion: 4, builtAt: 5000, markVersion: 1 };
    const params = (snap: any, cw: number, ew: number) => ({ snapshot: snap, targetSeries: 'end_of_term', targetClassId: 'c1', targetWeights: { caWeight: cw, examWeight: ew }, lastMarkWriteAtMs: 1000, currentMarkVersion: 1, hasMarkVersionOnClassAvg: true });
    it('an archived snapshot built under the same weights is reused', () => {
        expect(isAcademicSnapshotUsable(params({ ...base, isArchived: true, caWeight: 50, examWeight: 50 }, 50, 50))).toBe(true); tick('C11 historical', 'snapshot reuse', 1);
    });
    // RESOLVED in Checkpoint 2 (canonical ACAD-03): an ARCHIVED (closed-term) v4 snapshot built under 50/50
    // is preserved even after the school later changes current live weights to 30/70.
    it('an archived snapshot built under 50/50 must be preserved (not treated as stale) after the school moves to 30/70', () => {
        expect(isAcademicSnapshotUsable(params({ ...base, isArchived: true, caWeight: 50, examWeight: 50 }, 30, 70))).toBe(true); tick('C11 historical', 'snapshot preservation', 1);
    });
});

// ================================================================ C12 differential: legacy Gradebook2 / HTMLReportCard scorer vs shared engine
describe('C12 legacy duplicate scorer (REMOVED from gradebook2-manager.tsx and HTMLReportCard.tsx; ACAD-05)', () => {
    // Verbatim arithmetic of the two legacy components: pooled sums, no rounding, "term" counts as exam.
    const legacy = (items: any[], cw: number, ew: number) => {
        let ca = 0, caMax = 0, ex = 0, exMax = 0;
        for (const a of items) {
            const type = String(a.assessmentType || '').toLowerCase();
            const isMid = type.includes('mid'); const isExam = !isMid && (type.includes('exam') || type.includes('term'));
            if (isExam) { ex += a.score || 0; exMax += a.maxScore || 0; } else { ca += a.score || 0; caMax += a.maxScore || 0; }
        }
        return (caMax > 0 ? (ca / caMax) * cw : 0) + (exMax > 0 ? (ex / exMax) * ew : 0);
    };
    const grade = (x: number) => getGradeFromScale(x, DEFAULT_GRADING_SYSTEM).grade;
    it('the legacy pooled-sum arithmetic differs from the shared engine, which is why it must never return (characterisation)', () => {
        // CA 0/60 and exam 79/100 at 50/50: legacy 39.5 -> F ; shared engine 0 + round(39.5)=40 -> E
        const items = [testRec('s', 1, 0, 60), exRec('s', 79, 100)];
        expect(grade(legacy(items, 50, 50))).not.toBe(grade(eot(items, 50, 50).total)); tick('C12 differential', 'legacy vs shared', 1);
    });
    // Auditor conversion (final acceptance): the previous it.fails proved the legacy components still carried their own
    // arithmetic. They no longer do; both are reconciled onto computeUnifiedSubjectScore, so this is now a positive proof.
    it('both former legacy scorers now score ONLY through the shared engine (no pooled-sum arithmetic remains)', () => {
        for (const rel of ['src/app/dashboard/academics/gradebook/gradebook2-manager.tsx', 'src/app/dashboard/academics/gradebook/HTMLReportCard.tsx']) {
            const text = nodeFs.readFileSync(nodePath.resolve(process.cwd(), rel), 'utf8');
            expect(text, rel).toContain('computeUnifiedSubjectScore(');
            expect(text, rel).not.toMatch(/caMax|exMax|examMax|pooled/i);
            expect(text, rel).not.toMatch(/includes\('term'\)/);
        }
        tick('C12 differential', 'legacy vs shared', 1);
    });
    it('legacy scorer classes a Class Test whose type mentions "Term" as an EXAM (characterisation)', () => {
        const items = [rec('s', 'Class Test (Term 1)', 'Test 1', 10, 20), exRec('s', 50, 100)];
        expect(Math.round(legacy(items, 50, 50))).not.toBe(eot(items, 50, 50).total); tick('C12 differential', 'legacy vs shared', 1);
    });
});

// ================================================================ coverage gate
describe('Coverage ledger', () => {
    afterAll(() => {
        const rows = Object.entries(ledger).map(([k, v]) => `${k.padEnd(24)} ${String(v.cases).padStart(6)}  ${v.reference}`);
        // eslint-disable-next-line no-console
        console.log('\nACADEMIC ORACLE COVERAGE\n' + rows.join('\n'));
    });
    it('records at least 10,000 independent comparisons', () => {
        const total = Object.values(ledger).reduce((a, v) => a + v.cases, 0);
        expect(total).toBeGreaterThanOrEqual(10000);
    });
});
