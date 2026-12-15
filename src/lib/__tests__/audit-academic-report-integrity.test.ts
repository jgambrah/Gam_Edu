/**
 * Independent acceptance (Claude audit) of Gemini d9a6b6b5 "academic report score integrity".
 * Synthetic records only, shaped exactly as the Academic Reports page builds them
 * (src/app/dashboard/reports/academics/page.tsx, candidateRecords).
 *
 * Oracle: exact rational arithmetic (BigInt-free integers), round half up, independent of the engine.
 */
import { describe, it, expect } from 'vitest';
import {
    computeUnifiedSubjectScore,
    getSeriesGradeFromScore,
    roundHalfUpScore,
} from '@/lib/academic-series';
import {
    scoreSubjectFromCandidateRecords,
    selectClassRawAssessmentPool,
    isAcademicSnapshotUsable,
    ACADEMIC_SNAPSHOT_CALC_VERSION,
} from '@/lib/academic-source-selection';

const SCHOOL = 'synthetic-doayin';
const SUBJECT = 'rme';

let seq = 0;
function raw(studentId: string, assessmentType: string, assessmentName: string, score: number, maxScore: number, extra: any = {}) {
    seq += 1;
    return {
        id: `a${seq}`,
        schoolId: SCHOOL,
        studentId,
        classId: 'basic-4a',
        subjectId: SUBJECT,
        subjectName: 'Religious and Moral Education',
        academicYear: '2026/2027',
        term: 'Term 1',
        assessmentType,
        assessmentName,
        score,
        maxScore,
        _source: 'assessments',
        ...extra,
    };
}

/** A saved Report Card row exactly as the page now maps it (report-cards `rows[]`, no nested assessments). */
function savedReportCardRow(studentId: string, ca: number, exam: number, total: number) {
    return {
        id: `rc_${studentId}_term1_${SUBJECT}`,
        schoolId: SCHOOL,
        studentId,
        classId: 'basic-4a',
        subjectId: undefined,
        subjectName: 'Religious and Moral Education',
        caScore: ca,
        examScore: exam,
        totalScore: total,
        caWeight: 50,
        examWeight: 50,
        assessmentType: 'Terminal Report Summary',
        _reportSeries: 'end_of_term',
        _recordKind: 'report_card_summary',
        _isReportCardSummary: true,
        _source: 'report-cards',
    };
}

/** The same row as the DEFECTIVE baseline page mapped it (score = total, maxScore = 100, no kind markers). */
function baselineShapedReportCardRow(studentId: string, ca: number, exam: number, total: number) {
    return {
        id: `rc_${studentId}_term1_${SUBJECT}`,
        studentId,
        subjectName: 'Religious and Moral Education',
        caScore: ca,
        examScore: exam,
        totalScore: total,
        score: total,
        maxScore: 100,
        assessmentType: 'Terminal Report Summary',
        _source: 'report-cards',
    };
}

function basic4aStudent(id: string, t: number, hw: number, pj: number, mid: number, ex: number) {
    return [
        raw(id, 'Class Test', 'Test 1', t, 15),
        raw(id, 'Homework', 'Homework 1', hw, 15),
        raw(id, 'Project', 'Project 1', pj, 15),
        raw(id, 'Mid-Term', 'Mid-Term', mid, 15),
        raw(id, 'End of Term Exam', 'Examination', ex, 100),
    ];
}

/** Exact oracle: round half up of (num/den) using integers only. */
const roundFrac = (num: number, den: number) => Math.floor((2 * num + den) / (2 * den));

function score(studentRecords: any[], classRecords: any[], caWeight = 50, examWeight = 50, series = 'end_of_term') {
    return scoreSubjectFromCandidateRecords({
        series,
        studentRecords,
        classSubjectRecords: classRecords,
        caWeight,
        examWeight,
        expectedSchoolId: SCHOOL,
    });
}

describe('Doayin Academy Basic 4A RME (mandatory example)', () => {
    const kofi = basic4aStudent('kofi', 13, 15, 15, 12, 64);
    const ama = basic4aStudent('ama', 10, 12, 14, 9, 51);

    it('clean Gradebook marks give CA 46, Exam 32, Total 78, Grade B', () => {
        const r = score(kofi, [...kofi, ...ama])!;
        expect(r.ca).toBe(46);
        expect(r.exam).toBe(32);
        expect(r.total).toBe(78);
        expect(r.sourceUsed).toBe('raw_assessments');
        expect(getSeriesGradeFromScore(r.total).grade).toBe('B');
    });

    it('saving Kofi\'s Report Card does not change his result', () => {
        const card = savedReportCardRow('kofi', 46, 32, 78);
        const r = score([...kofi, card], [...kofi, ...ama, card])!;
        expect([r.ca, r.exam, r.total]).toEqual([46, 32, 78]);
    });

    it('saving Kofi\'s Report Card does not distort his classmate', () => {
        const before = score(ama, [...kofi, ...ama])!;
        const card = savedReportCardRow('kofi', 46, 32, 78);
        const after = score(ama, [...kofi, ...ama, card])!;
        expect(after).toEqual(before);
        // Oracle for Ama: CA (10+12+14+9)/60 x 50 = 37.5 -> 38; Exam 51/100 x 50 = 25.5 -> 26
        expect([after.ca, after.exam, after.total]).toEqual([38, 26, 64]);
    });

    it('saving every Report Card in the class changes no one', () => {
        const cards = [savedReportCardRow('kofi', 46, 32, 78), savedReportCardRow('ama', 38, 26, 64)];
        const pool = [...kofi, ...ama, ...cards];
        expect(score([...kofi, cards[0]], pool)).toEqual(score(kofi, [...kofi, ...ama]));
        expect(score([...ama, cards[1]], pool)).toEqual(score(ama, [...kofi, ...ama]));
    });

    it('a baseline-shaped summary row (score=total/100) is still rejected by the engine guard', () => {
        const bad = baselineShapedReportCardRow('kofi', 46, 32, 78);
        const direct = computeUnifiedSubjectScore({
            series: 'end_of_term',
            studentItems: [...kofi, bad],
            classSubjectItems: [...kofi, ...ama, bad],
            caWeight: 50,
            examWeight: 50,
        })!;
        expect([direct.ca, direct.exam, direct.total]).toEqual([46, 32, 78]);
    });

    it('perfect CA and Examination give exactly 100', () => {
        const perfect = basic4aStudent('esi', 15, 15, 15, 15, 100);
        const r = score(perfect, [...perfect, ...kofi])!;
        expect([r.ca, r.exam, r.total]).toEqual([50, 50, 100]);
        expect(getSeriesGradeFromScore(r.total).grade).toBe('A');
    });

    it('30/70 and 0/100 configurations', () => {
        const r30 = score(kofi, kofi, 30, 70)!;
        // CA 55/60 x 30 = 27.5 -> 28 ; Exam 64 x 0.7 = 44.8 -> 45
        expect([r30.ca, r30.exam, r30.total]).toEqual([28, 45, 73]);
        const r0 = score(kofi, kofi, 0, 100)!;
        expect(r0.isSingleExamOnly).toBe(true);
        expect([r0.exam, r0.total]).toEqual([64, 64]);
        expect(r0.ca).toBeNull();
    });

    it('repeated and reordered evaluation is identical (deterministic)', () => {
        const card = savedReportCardRow('kofi', 46, 32, 78);
        const pool = [...kofi, ...ama, card];
        const a = score([...kofi, card], pool);
        const b = score([card, ...kofi].reverse(), [...pool].reverse());
        const c = score([...kofi, card], pool);
        expect(b).toEqual(a);
        expect(c).toEqual(a);
    });
});

describe('Rounding is exact half-up (floating-point defect corrected by audit)', () => {
    it('57/100 and 29/100 exams at 50% round up to 29 and 15', () => {
        expect(roundHalfUpScore((57 / 100) * 50)).toBe(29);
        expect(roundHalfUpScore((29 / 100) * 50)).toBe(15);
        const s = [raw('yaw', 'Class Test', 'Test 1', 15, 15), raw('yaw', 'End of Term Exam', 'Examination', 57, 100)];
        const r = score(s, s)!;
        expect(r.exam).toBe(29);
        expect(r.total).toBe(50 + 29);
    });

    it('exact rational oracle across 50/50, 30/70, 40/60, 0/100 and Basic 4A mark combinations', () => {
        let checked = 0;
        const weights: Array<[number, number]> = [[50, 50], [30, 70], [40, 60], [0, 100]];
        for (const [cw, ew] of weights)
            for (const t of [0, 7, 13, 15])
                for (const hw of [0, 15])
                    for (const pj of [0, 8, 15])
                        for (const mid of [0, 12, 15])
                            for (const ex of [0, 1, 29, 49, 50, 57, 64, 99, 100]) {
                                const s = basic4aStudent('x', t, hw, pj, mid, ex);
                                const r = score(s, s, cw, ew)!;
                                const caObt = t + hw + pj + mid; // all four columns out of 15 -> /60
                                const expCa = cw === 0 ? null : roundFrac(caObt * cw, 60);
                                const expEx = cw === 0 ? ex : roundFrac(ex * ew, 100);
                                const expTotal = cw === 0 ? ex : Math.min(100, (expCa as number) + expEx);
                                expect(r.ca).toBe(expCa);
                                expect(r.exam).toBe(expEx);
                                expect(r.total).toBe(expTotal);
                                checked++;
                            }
        expect(checked).toBe(4 * 4 * 2 * 3 * 3 * 9);
    });

    it('grade boundaries on the default scale', () => {
        const g = (n: number) => getSeriesGradeFromScore(n).grade;
        expect([g(100), g(80), g(79), g(70), g(69), g(60), g(59), g(50), g(49), g(40), g(39), g(0)])
            .toEqual(['A', 'A', 'B', 'B', 'C', 'C', 'D', 'D', 'E', 'E', 'F', 'F']);
    });
});

describe('Genuine zero versus unavailable marks', () => {
    it('a recorded 0/100 exam is a real 0 (hasExam true)', () => {
        const s = [raw('kwesi', 'Class Test', 'Test 1', 12, 15), raw('kwesi', 'End of Term Exam', 'Examination', 0, 100)];
        const r = score(s, s)!;
        expect(r.exam).toBe(0);
        expect(r.hasExam).toBe(true);
    });

    it('a missing exam is flagged unavailable (hasExam false) rather than a real 0', () => {
        const s = [raw('kwesi', 'Class Test', 'Test 1', 12, 15)];
        const r = score(s, s)!;
        expect(r.hasExam).toBe(false);
        expect(r.hasCa).toBe(true);
    });

    it('a total-only historical summary keeps its total and invents no CA or Exam', () => {
        const legacy = { id: 'rc_old', schoolId: SCHOOL, studentId: 'old', subjectName: 'RME', totalScore: 71, _isReportCardSummary: true, _source: 'term_report_cards' };
        const r = score([legacy], [legacy])!;
        expect(r.sourceUsed).toBe('legacy_summary');
        expect([r.ca, r.exam, r.total]).toEqual([null, null, 71]);
    });
});

describe('Mid-term and mock series ignore saved summaries', () => {
    it('dedicated mid-term: summary rows never enter CA', () => {
        const mt = [
            raw('abena', 'Mid-Term Test', 'Test 1', 8, 10, { reportScope: 'mid_term', midTermSlot: 'test' }),
            raw('abena', 'Mid-Term Exam', 'Mid-Term Exam', 45, 50, { reportScope: 'mid_term', midTermSlot: 'exam' }),
        ];
        const summary = { ...savedReportCardRow('abena', 10, 60, 70), _reportSeries: 'mid_term', assessmentType: 'Mid-Term', reportScope: 'mid_term' };
        const clean = score(mt, mt, 30, 70, 'mid_term')!;
        const withCard = score([...mt, summary], [...mt, summary], 30, 70, 'mid_term')!;
        // CA 8/10 x 30 = 24 ; Exam 45/50 x 70 = 63
        expect([clean.ca, clean.exam, clean.total]).toEqual([24, 63, 87]);
        expect(withCard).toEqual(clean);
    });

    it('mock: single paper percentage, summary ignored', () => {
        const mk = [raw('kojo', 'Mock Exam', 'Mock 1 Paper', 57, 100, { mockSeries: 'mock_1' })];
        const summary = { ...savedReportCardRow('kojo', 0, 90, 90), mockSeries: 'mock_1', assessmentType: 'Mock 1', _reportSeries: 'mock_1' };
        const r = score([...mk, summary], [...mk, summary], 0, 100, 'mock_1')!;
        expect([r.exam, r.total, r.isSingleExamOnly]).toEqual([57, 57, true]);
    });
});

describe('Boundaries and deduplication', () => {
    it('another school\'s record never enters the class pool', () => {
        const mine = basic4aStudent('kofi', 13, 15, 15, 12, 64);
        const foreign = { ...raw('intruder', 'Class Test', 'Test 1', 99, 100), schoolId: 'other-school' };
        expect(score(mine, [...mine, foreign])).toEqual(score(mine, mine));
    });

    it('two genuine same-named tests with distinct ids are both kept; a mirror in grades is collapsed', () => {
        const a1 = raw('kofi', 'Class Test', 'Test 1', 10, 15);
        const a2 = raw('kofi', 'Class Test', 'Test 1', 10, 15);
        const mirror = { ...a1, id: 'grade_mirror', _source: 'grades' };
        const pool = selectClassRawAssessmentPool([a1, a2, mirror], { expectedSchoolId: SCHOOL });
        expect(pool.map(p => p.id)).toEqual([a1.id, a2.id]);
    });
});

describe('Snapshot cache invalidation', () => {
    const base = { classId: 'basic-4a', reportSeries: 'end_of_term', caWeight: 50, examWeight: 50, builtAt: 2000, markVersion: 3 };
    const params = (snapshot: any) => ({
        snapshot,
        targetSeries: 'end_of_term',
        targetClassId: 'basic-4a',
        targetWeights: { caWeight: 50, examWeight: 50 },
        lastMarkWriteAtMs: 1000,
        currentMarkVersion: 3,
        hasMarkVersionOnClassAvg: true,
    });
    it('rejects every pre-fix snapshot (v2/v3, active or archived) and accepts a fresh v4', () => {
        expect(ACADEMIC_SNAPSHOT_CALC_VERSION).toBe(4);
        for (const v of [1, 2, 3]) {
            expect(isAcademicSnapshotUsable(params({ ...base, calcVersion: v }))).toBe(false);
            expect(isAcademicSnapshotUsable(params({ ...base, calcVersion: v, isArchived: true }))).toBe(false);
        }
        expect(isAcademicSnapshotUsable(params({ ...base, calcVersion: 4 }))).toBe(true);
        expect(isAcademicSnapshotUsable(params({ ...base, calcVersion: 4, builtAt: 900 }))).toBe(false);
    });
});
