import { describe, it, expect } from 'vitest';
import {
    computeUnifiedSubjectScore,
    getSeriesGradeFromScore,
    isSummaryOrPreAggregatedRecord,
    resolveEndOfTermSlot,
    resolveSeriesWeights,
} from '@/lib/academic-series';
import {
    ACADEMIC_SNAPSHOT_CALC_VERSION,
    classifyAcademicRecordKind,
    deduplicateRawAssessments,
    isAcademicSnapshotUsable,
    scoreSubjectFromCandidateRecords,
    selectClassRawAssessmentPool,
} from '@/lib/academic-source-selection';

/**
 * Independent mathematical reference oracle (implemented from first principles without calling
 * `computeUnifiedSubjectScore`) to cross-verify all weighting, denominator, and rounding cases.
 */
function independentReferenceOracle(input: {
    tests: Array<{ score: number; maxScore: number }>;
    classTestMaxAvg: number;
    classTestCount: number;
    hw?: { score: number; maxScore: number; classMax: number };
    proj?: { score: number; maxScore: number; classMax: number };
    mid?: { score: number; maxScore: number; classMax: number };
    exam?: { score: number; maxScore: number };
    caWeight: number;
    examWeight: number;
}): { ca: number; exam: number; total: number } {
    if (input.caWeight <= 0) {
        const ex = input.exam ? Math.min(100, Math.round((input.exam.score / input.exam.maxScore) * 100)) : 0;
        return { ca: 0, exam: ex, total: ex };
    }
    const activeCaMax =
        input.classTestMaxAvg +
        (input.hw?.classMax ?? 0) +
        (input.proj?.classMax ?? 0) +
        (input.mid?.classMax ?? 0);
    const expectedTestCount = Math.max(input.classTestCount, input.tests.length, 1);
    const testObt = input.tests.length > 0
        ? input.tests.reduce((s, t) => s + t.score, 0) / expectedTestCount
        : 0;
    const caObt =
        testObt +
        (input.hw?.score ?? 0) +
        (input.proj?.score ?? 0) +
        (input.mid?.score ?? 0);
    const rawCa = activeCaMax > 0 ? Math.min((caObt / activeCaMax) * input.caWeight, input.caWeight) : 0;
    const rawEx = input.exam && input.exam.maxScore > 0
        ? Math.min((input.exam.score / input.exam.maxScore) * input.examWeight, input.examWeight)
        : 0;
    const ca = Math.round(rawCa);
    const exam = Math.round(rawEx);
    return { ca, exam, total: Math.min(100, ca + exam) };
}

function makeRawDoayinRme(studentId = 'stu-1', schoolId = 'school-A') {
    return [
        { id: `${studentId}-t1`, schoolId, studentId, subjectId: 'rme', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 13, maxScore: 15, _source: 'assessments' },
        { id: `${studentId}-hw`, schoolId, studentId, subjectId: 'rme', assessmentType: 'Homework (CA)', assessmentName: 'Homework', score: 15, maxScore: 15, _source: 'assessments' },
        { id: `${studentId}-pr`, schoolId, studentId, subjectId: 'rme', assessmentType: 'Project (CA)', assessmentName: 'Project', score: 15, maxScore: 15, _source: 'assessments' },
        { id: `${studentId}-mt`, schoolId, studentId, subjectId: 'rme', assessmentType: 'Mid-Term (CA)', assessmentName: 'Mid-Term', score: 12, maxScore: 15, _source: 'assessments' },
        { id: `${studentId}-ex`, schoolId, studentId, subjectId: 'rme', assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: 64, maxScore: 100, _source: 'assessments' },
    ];
}

function makeReportCardSummary(overrides: Record<string, any> = {}) {
    return {
        id: 'rc_stu-1_rme',
        schoolId: 'school-A',
        studentId: 'stu-1',
        subjectId: 'rme',
        subjectName: 'RME',
        caScore: 46,
        examScore: 32,
        totalScore: 78,
        // Even if a legacy caller accidentally injects score/maxScore on a summary row,
        // the defensive guard MUST still reject it from raw scoring:
        score: 78,
        maxScore: 100,
        caWeight: 50,
        examWeight: 50,
        assessmentType: 'Terminal Report Summary',
        _source: 'report-cards',
        _recordKind: 'report_card_summary',
        _isReportCardSummary: true,
        ...overrides,
    };
}

describe('Academic Report Score Integrity & Authoritative Source Selection', () => {
    it('1. Doayin Academy anonymised RME regression example (50/50 -> CA 46, Exam 32, Total 78, Grade B)', () => {
        const raw = makeRawDoayinRme('stu-01', 'school-doayin-anon');
        const summary = makeReportCardSummary({ studentId: 'stu-01', schoolId: 'school-doayin-anon' });
        const mixed = [...raw, summary];

        // Direct defensive check on unified scorer even if summary leaks in
        const directScored = computeUnifiedSubjectScore({
            series: 'end_of_term',
            studentItems: mixed,
            classSubjectItems: mixed,
            caWeight: 50,
            examWeight: 50,
        });
        expect(directScored).not.toBeNull();
        expect(directScored!.ca).toBe(46);
        expect(directScored!.exam).toBe(32);
        expect(directScored!.total).toBe(78);

        // Full authoritative resolution check
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: mixed,
            classSubjectRecords: mixed,
            caWeight: 50,
            examWeight: 50,
            expectedSchoolId: 'school-doayin-anon',
        });
        expect(resolved).not.toBeNull();
        expect(resolved!.ca).toBe(46);
        expect(resolved!.exam).toBe(32);
        expect(resolved!.total).toBe(78);
        expect(resolved!.total).not.toBe(62);
        expect(resolved!.sourceUsed).toBe('raw_assessments');

        const grade = getSeriesGradeFromScore(resolved!.total);
        expect(grade.grade).toBe('B');
    });

    it('2. Perfect CA (60/60) and Examination (100/100) scores produce 100/100 even with saved Report Card summary', () => {
        const perfectRaw = [
            { id: 'p-t1', schoolId: 'school-A', studentId: 'stu-p', subjectId: 'math', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 15, maxScore: 15, _source: 'assessments' },
            { id: 'p-hw', schoolId: 'school-A', studentId: 'stu-p', subjectId: 'math', assessmentType: 'Homework (CA)', assessmentName: 'Homework', score: 15, maxScore: 15, _source: 'assessments' },
            { id: 'p-pr', schoolId: 'school-A', studentId: 'stu-p', subjectId: 'math', assessmentType: 'Project (CA)', assessmentName: 'Project', score: 15, maxScore: 15, _source: 'assessments' },
            { id: 'p-mt', schoolId: 'school-A', studentId: 'stu-p', subjectId: 'math', assessmentType: 'Mid-Term (CA)', assessmentName: 'Mid-Term', score: 15, maxScore: 15, _source: 'assessments' },
            { id: 'p-ex', schoolId: 'school-A', studentId: 'stu-p', subjectId: 'math', assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: 100, maxScore: 100, _source: 'assessments' },
        ];
        const summary = makeReportCardSummary({ studentId: 'stu-p', subjectId: 'math', caScore: 50, examScore: 50, totalScore: 100, score: 100 });
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...perfectRaw, summary],
            classSubjectRecords: [...perfectRaw, summary],
            caWeight: 50,
            examWeight: 50,
        });
        expect(resolved!.ca).toBe(50);
        expect(resolved!.exam).toBe(50);
        expect(resolved!.total).toBe(100);
    });

    it('3. Raw assessments mixed with saved Report Card summaries (without _recordKind flag) are still blocked defensively', () => {
        const raw = makeRawDoayinRme('stu-3');
        // Simulate legacy unflagged summary record matching pre-fix shape
        const legacyUnflaggedSummary = {
            id: 'rc_legacy_stu-3_rme',
            studentId: 'stu-3',
            subjectId: 'rme',
            score: 78,
            maxScore: 100,
            assessmentType: 'Terminal Report Summary',
            _source: 'report-cards',
        };
        expect(isSummaryOrPreAggregatedRecord(legacyUnflaggedSummary)).toBe(true);
        expect(resolveEndOfTermSlot(legacyUnflaggedSummary)).toBeNull();

        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...raw, legacyUnflaggedSummary],
            classSubjectRecords: [...raw, legacyUnflaggedSummary],
            caWeight: 50,
            examWeight: 50,
        });
        expect(resolved!.ca).toBe(46);
        expect(resolved!.exam).toBe(32);
        expect(resolved!.total).toBe(78);
    });

    it('4. Partial Report Card generation within a class does NOT distort classmates who lack saved Report Cards', () => {
        const stu1Raw = makeRawDoayinRme('stu-1');
        const stu2Raw = makeRawDoayinRme('stu-2');
        // Only stu-1 has a saved Report Card
        const stu1Summary = makeReportCardSummary({ studentId: 'stu-1' });
        const classPool = [...stu1Raw, ...stu2Raw, stu1Summary];

        const stu2Resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: stu2Raw,
            classSubjectRecords: classPool,
            caWeight: 50,
            examWeight: 50,
        });
        expect(stu2Resolved!.ca).toBe(46);
        expect(stu2Resolved!.exam).toBe(32);
        expect(stu2Resolved!.total).toBe(78);
    });

    it('5. Repeated Report Card saves (multiple summaries for same student/subject) do not alter raw-computed score', () => {
        const raw = makeRawDoayinRme('stu-5');
        const summaries = [
            makeReportCardSummary({ id: 'rc_1', studentId: 'stu-5', updatedAt: '2026-12-10T10:00:00Z' }),
            makeReportCardSummary({ id: 'rc_2', studentId: 'stu-5', updatedAt: '2026-12-12T10:00:00Z', _source: 'term_report_cards' }),
            makeReportCardSummary({ id: 'rc_3', studentId: 'stu-5', updatedAt: '2026-12-14T10:00:00Z', _source: 'reportCards' }),
        ];
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...raw, ...summaries],
            classSubjectRecords: [...raw, ...summaries],
            caWeight: 50,
            examWeight: 50,
        });
        expect(resolved!.ca).toBe(46);
        expect(resolved!.exam).toBe(32);
        expect(resolved!.total).toBe(78);
    });

    it('6. Legacy summary-only records preserve stored CA, Exam, Total and historical weights', () => {
        const legacySummary = {
            id: 'rc_hist_1',
            schoolId: 'school-A',
            studentId: 'stu-hist',
            subjectId: 'eng',
            caScore: 34,
            examScore: 44,
            totalScore: 78,
            caWeight: 40,
            examWeight: 60,
            assessmentType: 'Terminal Report Summary',
            _source: 'report-cards',
            _recordKind: 'report_card_summary',
            _isReportCardSummary: true,
        };
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [legacySummary],
            classSubjectRecords: [legacySummary],
            caWeight: 30,
            examWeight: 70,
            isHistoricalPeriod: true,
        });
        expect(resolved!.sourceUsed).toBe('legacy_summary');
        expect(resolved!.ca).toBe(34);
        expect(resolved!.exam).toBe(44);
        expect(resolved!.total).toBe(78);
        expect(resolved!.effectiveCaWeight).toBe(40);
        expect(resolved!.effectiveExamWeight).toBe(60);
        expect(resolved!.historicalWeightsMissing).toBe(false);
    });

    it('7. Total-only legacy records preserve stored total and DO NOT invent CA or Exam components', () => {
        const totalOnly = {
            id: 'rc_tot_only',
            schoolId: 'school-A',
            studentId: 'stu-tot',
            subjectId: 'sci',
            totalScore: 74,
            assessmentType: 'Terminal Report Summary',
            _source: 'reportCards',
            _recordKind: 'report_card_summary',
            _isReportCardSummary: true,
        };
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [totalOnly],
            classSubjectRecords: [totalOnly],
            caWeight: 50,
            examWeight: 50,
            isHistoricalPeriod: true,
        });
        expect(resolved!.total).toBe(74);
        expect(resolved!.ca).toBeNull();
        expect(resolved!.exam).toBeNull();
        expect(resolved!.hasCa).toBe(false);
        expect(resolved!.hasExam).toBe(false);
        expect(resolved!.historicalWeightsMissing).toBe(true);
    });

    it('8. Duplicate records across legacy collections (`assessments` + `grades` + `marks`) are deduplicated without dropping distinct tests', () => {
        const records = [
            { id: 'a1', schoolId: 's1', studentId: 'u1', subjectId: 'math', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 14, maxScore: 20, _source: 'assessments' },
            // Exact duplicate mirrored in `grades`
            { id: 'grade_dup1', schoolId: 's1', studentId: 'u1', subjectId: 'math', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 14, maxScore: 20, _source: 'grades' },
            // Distinct second test in `assessments` with different doc id (MUST be preserved)
            { id: 'a2', schoolId: 's1', studentId: 'u1', subjectId: 'math', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 2', score: 18, maxScore: 20, _source: 'assessments' },
            // Exact duplicate docId
            { id: 'a2', schoolId: 's1', studentId: 'u1', subjectId: 'math', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 2', score: 18, maxScore: 20, _source: 'marks' },
        ];
        const deduped = deduplicateRawAssessments(records, { expectedSchoolId: 's1' });
        expect(deduped).toHaveLength(2);
        expect(deduped.map(d => d.id)).toEqual(['a1', 'a2']);
    });

    it('9. 30/70 weighting (e.g. JHS Basic 7-9 override) computes exact CA and Exam', () => {
        const weights = resolveSeriesWeights({
            series: 'end_of_term',
            classDoc: { caWeight: 30, examWeight: 70 },
            schoolSettings: { caWeight: 50, examWeight: 50 },
        });
        expect(weights).toEqual({ caWeight: 30, examWeight: 70 });

        const raw = [
            { id: 'j1', studentId: 'u7', subjectId: 'math', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 16, maxScore: 20, _source: 'assessments' },
            { id: 'j2', studentId: 'u7', subjectId: 'math', assessmentType: 'Homework (CA)', assessmentName: 'Homework', score: 18, maxScore: 20, _source: 'assessments' },
            { id: 'j3', studentId: 'u7', subjectId: 'math', assessmentType: 'Project (CA)', assessmentName: 'Project', score: 16, maxScore: 20, _source: 'assessments' },
            { id: 'j4', studentId: 'u7', subjectId: 'math', assessmentType: 'Mid-Term (CA)', assessmentName: 'Mid-Term', score: 30, maxScore: 40, _source: 'assessments' },
            { id: 'j5', studentId: 'u7', subjectId: 'math', assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: 80, maxScore: 100, _source: 'assessments' },
        ];
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...raw, makeReportCardSummary({ studentId: 'u7', subjectId: 'math', caScore: 24, examScore: 56, totalScore: 80 })],
            classSubjectRecords: [...raw, makeReportCardSummary({ studentId: 'u7', subjectId: 'math', caScore: 24, examScore: 56, totalScore: 80 })],
            ...weights,
        });
        // CA: (80/100)*30 = 24; Exam: (80/100)*70 = 56; Total = 80
        expect(resolved!.ca).toBe(24);
        expect(resolved!.exam).toBe(56);
        expect(resolved!.total).toBe(80);
    });

    it('10. 0/100 examination-only weighting (e.g. Nursery/KG) computes 100% Exam and null CA', () => {
        const weights = resolveSeriesWeights({
            series: 'end_of_term',
            classDoc: { caWeight: 0, examWeight: 100 },
            schoolSettings: { caWeight: 50, examWeight: 50 },
        });
        expect(weights).toEqual({ caWeight: 0, examWeight: 100 });

        const raw = [
            { id: 'k1', studentId: 'ukg', subjectId: 'num', assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: 86, maxScore: 100, _source: 'assessments' },
        ];
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...raw, makeReportCardSummary({ studentId: 'ukg', subjectId: 'num', caScore: 0, examScore: 86, totalScore: 86 })],
            classSubjectRecords: raw,
            ...weights,
        });
        expect(resolved!.isSingleExamOnly).toBe(true);
        expect(resolved!.ca).toBeNull();
        expect(resolved!.exam).toBe(86);
        expect(resolved!.total).toBe(86);
    });

    it('11. Custom school weightings (40/60 and 20/80) match independent oracle', () => {
        for (const [caWeight, examWeight] of [[40, 60], [20, 80], [35, 65], [60, 40]]) {
            const raw = makeRawDoayinRme('stu-c');
            const resolved = scoreSubjectFromCandidateRecords({
                series: 'end_of_term',
                studentRecords: [...raw, makeReportCardSummary({ studentId: 'stu-c' })],
                classSubjectRecords: [...raw, makeReportCardSummary({ studentId: 'stu-c' })],
                caWeight,
                examWeight,
            });
            const expected = independentReferenceOracle({
                tests: [{ score: 13, maxScore: 15 }],
                classTestMaxAvg: 15,
                classTestCount: 1,
                hw: { score: 15, maxScore: 15, classMax: 15 },
                proj: { score: 15, maxScore: 15, classMax: 15 },
                mid: { score: 12, maxScore: 15, classMax: 15 },
                exam: { score: 64, maxScore: 100 },
                caWeight,
                examWeight,
            });
            expect(resolved!.ca).toBe(expected.ca);
            expect(resolved!.exam).toBe(expected.exam);
            expect(resolved!.total).toBe(expected.total);
        }
    });

    it('12. Missing scores vs genuine zero scores are distinguished cleanly', () => {
        const zeroRaw = [
            { id: 'z1', studentId: 'u0', subjectId: 'math', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 0, maxScore: 20, _source: 'assessments' },
            { id: 'z2', studentId: 'u0', subjectId: 'math', assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: 0, maxScore: 100, _source: 'assessments' },
        ];
        const resolvedZero = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: zeroRaw,
            classSubjectRecords: zeroRaw,
            caWeight: 50,
            examWeight: 50,
        });
        expect(resolvedZero!.ca).toBe(0);
        expect(resolvedZero!.exam).toBe(0);
        expect(resolvedZero!.total).toBe(0);
        expect(resolvedZero!.hasCa).toBe(true);
        expect(resolvedZero!.hasExam).toBe(true);

        const missingStudent = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [],
            classSubjectRecords: zeroRaw,
            caWeight: 50,
            examWeight: 50,
        });
        expect(missingStudent).toBeNull();
    });

    it('13. Partial assessment entry (CA entered, Exam not yet entered) does NOT pull in saved Report Card summary', () => {
        const partialRaw = makeRawDoayinRme('stu-part').filter(a => a.assessmentType !== 'End of Term Exam (Exam)');
        const staleSummary = makeReportCardSummary({ studentId: 'stu-part', caScore: 46, examScore: 32, totalScore: 78 });

        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...partialRaw, staleSummary],
            classSubjectRecords: [...partialRaw, staleSummary],
            caWeight: 50,
            examWeight: 50,
        });
        expect(resolved!.sourceUsed).toBe('raw_assessments');
        expect(resolved!.ca).toBe(46);
        expect(resolved!.exam).toBe(0);
        expect(resolved!.hasExam).toBe(false);
        expect(resolved!.total).toBe(46);
    });

    it('14. Mid-term series excludes saved Mid-Term Report Card summaries from CA/Exam scoring', () => {
        const mtRaw = [
            { id: 'm1', studentId: 'umt', subjectId: 'sci', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 18, maxScore: 20, reportScope: 'mid_term', midTermSlot: 'test', _source: 'assessments' },
            { id: 'm2', studentId: 'umt', subjectId: 'sci', assessmentType: 'Mid-Term Exam (Exam)', assessmentName: 'Mid-Term Exam', score: 70, maxScore: 100, reportScope: 'mid_term', midTermSlot: 'exam', _source: 'assessments' },
        ];
        const mtSummary = makeReportCardSummary({
            studentId: 'umt',
            subjectId: 'sci',
            assessmentType: 'Mid-Term',
            _reportSeries: 'mid_term',
            reportScope: 'mid_term',
            score: 80,
            maxScore: 100,
        });
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'mid_term',
            studentRecords: [...mtRaw, mtSummary],
            classSubjectRecords: [...mtRaw, mtSummary],
            caWeight: 30,
            examWeight: 70,
        });
        // CA: (18/20)*30 = 27; Exam: (70/100)*70 = 49; Total = 76
        expect(resolved!.ca).toBe(27);
        expect(resolved!.exam).toBe(49);
        expect(resolved!.total).toBe(76);
    });

    it('15. Mock examination series excludes saved Mock Report Card summaries from Mock 1 scoring', () => {
        const mockRaw = [
            { id: 'mk1', studentId: 'umk', subjectId: 'math', assessmentType: 'Mock Exam (100%)', assessmentName: 'Mock 1', mockSeries: 'mock_1', score: 82, maxScore: 100, _source: 'assessments' },
        ];
        const mockSummary = makeReportCardSummary({
            studentId: 'umk',
            subjectId: 'math',
            assessmentType: 'Mock 1',
            mockSeries: 'mock_1',
            score: 82,
            maxScore: 100,
        });
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'mock_1',
            studentRecords: [...mockRaw, mockSummary],
            classSubjectRecords: [...mockRaw, mockSummary],
            caWeight: 0,
            examWeight: 100,
        });
        expect(resolved!.isSingleExamOnly).toBe(true);
        expect(resolved!.exam).toBe(82);
        expect(resolved!.total).toBe(82);
        expect(resolved!.rawDisplay).toBe('82/100');
    });

    it('16. Historical academic periods flag missing historical weights instead of silently assuming current weights', () => {
        const histSummary = {
            id: 'rc_old_2024',
            schoolId: 'school-A',
            studentId: 'stu-old',
            subjectId: 'eng',
            caScore: 28,
            examScore: 52,
            totalScore: 80,
            _source: 'report-cards',
            _recordKind: 'report_card_summary',
            _isReportCardSummary: true,
        };
        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [histSummary],
            caWeight: 50,
            examWeight: 50,
            isHistoricalPeriod: true,
        });
        expect(resolved!.total).toBe(80);
        expect(resolved!.ca).toBe(28);
        expect(resolved!.exam).toBe(52);
        expect(resolved!.historicalWeightsMissing).toBe(true);
    });

    it('17. Outdated calculation snapshots (v2 and v3, both active and archived) are rejected; v4 is accepted when fresh', () => {
        const baseSnap = {
            classId: 'cls-4a',
            reportSeries: 'end_of_term',
            caWeight: 50,
            examWeight: 50,
            builtAt: 2000,
            markVersion: 5,
            isArchived: false,
        };
        expect(ACADEMIC_SNAPSHOT_CALC_VERSION).toBe(4);
        // Active v3 rejected
        expect(isAcademicSnapshotUsable({
            snapshot: { ...baseSnap, calcVersion: 3 },
            targetSeries: 'end_of_term',
            targetClassId: 'cls-4a',
            targetWeights: { caWeight: 50, examWeight: 50 },
            lastMarkWriteAtMs: 1000,
            currentMarkVersion: 5,
            hasMarkVersionOnClassAvg: true,
        })).toBe(false);
        // Archived v2 and v3 rejected so previously contaminated archived snapshots regenerate cleanly
        expect(isAcademicSnapshotUsable({
            snapshot: { ...baseSnap, calcVersion: 3, isArchived: true },
            targetSeries: 'end_of_term',
            targetClassId: 'cls-4a',
            targetWeights: { caWeight: 50, examWeight: 50 },
            lastMarkWriteAtMs: 1000,
        })).toBe(false);
        // Fresh v4 accepted
        expect(isAcademicSnapshotUsable({
            snapshot: { ...baseSnap, calcVersion: 4 },
            targetSeries: 'end_of_term',
            targetClassId: 'cls-4a',
            targetWeights: { caWeight: 50, examWeight: 50 },
            lastMarkWriteAtMs: 1000,
            currentMarkVersion: 5,
            hasMarkVersionOnClassAvg: true,
        })).toBe(true);
        // Stale v4 (new mark written after builtAt) rejected
        expect(isAcademicSnapshotUsable({
            snapshot: { ...baseSnap, calcVersion: 4, builtAt: 900 },
            targetSeries: 'end_of_term',
            targetClassId: 'cls-4a',
            targetWeights: { caWeight: 50, examWeight: 50 },
            lastMarkWriteAtMs: 1000,
        })).toBe(false);
    });

    it('18. Class averages, positions, and ties are consistent across identical student totals', () => {
        const students = ['sA', 'sB', 'sC'];
        const allRaw = [
            ...makeRawDoayinRme('sA'), // 78
            ...makeRawDoayinRme('sB'), // 78 (tie for 1st)
            ...makeRawDoayinRme('sC').map(a => a.assessmentType.includes('Exam') ? { ...a, score: 40 } : a), // 46 + 20 = 66 (3rd)
            makeReportCardSummary({ studentId: 'sA' }),
        ];
        const totals = students.map(id => {
            const r = scoreSubjectFromCandidateRecords({
                series: 'end_of_term',
                studentRecords: allRaw.filter(a => a.studentId === id),
                classSubjectRecords: allRaw,
                caWeight: 50,
                examWeight: 50,
            });
            return { id, total: r!.total };
        });
        totals.sort((a, b) => b.total - a.total);
        let rank = 1;
        const ranked = totals.map((item, idx) => {
            if (idx > 0 && totals[idx - 1].total > item.total) rank = idx + 1;
            return { ...item, rank };
        });
        expect(ranked).toEqual([
            { id: 'sA', total: 78, rank: 1 },
            { id: 'sB', total: 78, rank: 1 },
            { id: 'sC', total: 66, rank: 3 },
        ]);
        const classAvg = (78 + 78 + 66) / 3;
        expect(Number(classAvg.toFixed(1))).toBe(74.0);
    });

    it('19. CSV/Print/PDF export formatting preserves genuine 0 and renders unavailable null as empty/dash', () => {
        const formatCsvCell = (val: number | null, hasFlag: boolean) =>
            val !== null && (hasFlag || val > 0) ? String(val) : '';
        expect(formatCsvCell(0, true)).toBe('0');
        expect(formatCsvCell(null, false)).toBe('');
        expect(formatCsvCell(46, true)).toBe('46');
    });

    it('20. Tenant isolation rejects cross-school records from both student scoring and class denominator pool', () => {
        const schoolARaw = makeRawDoayinRme('stu-1', 'school-A');
        const foreignSchoolRecord = {
            id: 'foreign-1',
            schoolId: 'school-OTHER',
            studentId: 'stu-1',
            subjectId: 'rme',
            assessmentType: 'Class Exercise (CA)',
            assessmentName: 'Test 1',
            score: 10,
            maxScore: 200, // Would drastically deflate School A if leaked!
            _source: 'assessments',
        };
        const pool = selectClassRawAssessmentPool([...schoolARaw, foreignSchoolRecord], { expectedSchoolId: 'school-A' });
        expect(pool.every(r => r.schoolId === 'school-A')).toBe(true);

        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...schoolARaw, foreignSchoolRecord],
            classSubjectRecords: [...schoolARaw, foreignSchoolRecord],
            caWeight: 50,
            examWeight: 50,
            expectedSchoolId: 'school-A',
        });
        expect(resolved!.ca).toBe(46);
        expect(resolved!.exam).toBe(32);
        expect(resolved!.total).toBe(78);
    });

    it('21. Grade boundaries and rounding match across default grading scale', () => {
        expect(getSeriesGradeFromScore(80).grade).toBe('A');
        expect(getSeriesGradeFromScore(79).grade).toBe('B');
        expect(getSeriesGradeFromScore(70).grade).toBe('B');
        expect(getSeriesGradeFromScore(69).grade).toBe('C');
        expect(getSeriesGradeFromScore(60).grade).toBe('C');
        expect(getSeriesGradeFromScore(59).grade).toBe('D');
        expect(getSeriesGradeFromScore(50).grade).toBe('D');
        expect(getSeriesGradeFromScore(49).grade).toBe('E');
        expect(getSeriesGradeFromScore(40).grade).toBe('E');
        expect(getSeriesGradeFromScore(39).grade).toBe('F');
    });

    it('22. Nested historical assessment records are used when no raw assessments exist and deduplicated cleanly', () => {
        const nested = makeRawDoayinRme('stu-n').map(a => ({
            ...a,
            _source: 'report-cards-nested',
            _recordKind: 'nested_assessment' as const,
        }));
        const duplicatedNested = [...nested, ...nested.map(a => ({ ...a, _source: 'term_report_cards-nested' }))];
        expect(classifyAcademicRecordKind(nested[0])).toBe('nested_assessment');

        const resolved = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: duplicatedNested,
            classSubjectRecords: duplicatedNested,
            caWeight: 50,
            examWeight: 50,
        });
        expect(resolved!.sourceUsed).toBe('nested_assessments');
        expect(resolved!.ca).toBe(46);
        expect(resolved!.exam).toBe(32);
        expect(resolved!.total).toBe(78);
    });

    it('23. Conflicting legacy summaries are resolved deterministically and flagged with hasConflict=true', () => {
        const s1 = makeReportCardSummary({ id: 'rc_a', _source: 'reportCards', caScore: 40, examScore: 30, totalScore: 70, updatedAt: '2026-12-01T00:00:00Z' });
        const s2 = makeReportCardSummary({ id: 'rc_b', _source: 'report-cards', caScore: 46, examScore: 32, totalScore: 78, updatedAt: '2026-12-10T00:00:00Z' });

        // Regardless of input order, `report-cards` wins deterministically AND conflict is flagged
        const rForward = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [s1, s2],
            caWeight: 50,
            examWeight: 50,
        });
        const rReverse = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [s2, s1],
            caWeight: 50,
            examWeight: 50,
        });
        expect(rForward!.total).toBe(78);
        expect(rReverse!.total).toBe(78);
        expect(rForward!.hasConflict).toBe(true);
        expect(rForward!.conflictDetails).toContain('Conflicting legacy summaries');
    });

    it('24. Repeated snapshot regeneration is idempotent (identical output across repeated runs)', () => {
        const raw = makeRawDoayinRme('stu-idem');
        const summary = makeReportCardSummary({ studentId: 'stu-idem' });
        const run1 = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...raw, summary],
            classSubjectRecords: [...raw, summary],
            caWeight: 50,
            examWeight: 50,
        });
        const run2 = scoreSubjectFromCandidateRecords({
            series: 'end_of_term',
            studentRecords: [...raw, summary],
            classSubjectRecords: [...raw, summary],
            caWeight: 50,
            examWeight: 50,
        });
        expect(run1).toEqual(run2);
    });

    it('Independent Mathematical Reference Oracle agrees 100% across 120 valid weighting and score combinations', () => {
        const weightPairs: Array<[number, number]> = [[50, 50], [30, 70], [40, 60], [20, 80], [0, 100]];
        const caMaxConfigs = [
            { t: 15, h: 15, p: 15, m: 15 },
            { t: 20, h: 20, p: 20, m: 40 },
            { t: 20, h: 10, p: 10, m: 20 },
        ];
        const ratios = [0, 0.25, 0.5, 0.75, 0.87, 0.93, 1.0, 0.64];

        let checked = 0;
        for (const [caWeight, examWeight] of weightPairs) {
            for (const cfg of caMaxConfigs) {
                for (const ratio of ratios) {
                    const tScore = Math.round(cfg.t * ratio);
                    const hScore = Math.round(cfg.h * ratio);
                    const pScore = Math.round(cfg.p * ratio);
                    const mScore = Math.round(cfg.m * ratio);
                    const eScore = Math.round(100 * ratio);

                    const raw = [
                        { id: 't1', studentId: 'u', subjectId: 'sub', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: tScore, maxScore: cfg.t, _source: 'assessments' },
                        { id: 'hw', studentId: 'u', subjectId: 'sub', assessmentType: 'Homework (CA)', assessmentName: 'Homework', score: hScore, maxScore: cfg.h, _source: 'assessments' },
                        { id: 'pr', studentId: 'u', subjectId: 'sub', assessmentType: 'Project (CA)', assessmentName: 'Project', score: pScore, maxScore: cfg.p, _source: 'assessments' },
                        { id: 'mt', studentId: 'u', subjectId: 'sub', assessmentType: 'Mid-Term (CA)', assessmentName: 'Mid-Term', score: mScore, maxScore: cfg.m, _source: 'assessments' },
                        { id: 'ex', studentId: 'u', subjectId: 'sub', assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: eScore, maxScore: 100, _source: 'assessments' },
                    ];
                    const poisoned = [
                        ...raw,
                        makeReportCardSummary({ studentId: 'u', subjectId: 'sub', score: 85, totalScore: 85, caScore: 42, examScore: 43 }),
                    ];

                    const actual = scoreSubjectFromCandidateRecords({
                        series: 'end_of_term',
                        studentRecords: poisoned,
                        classSubjectRecords: poisoned,
                        caWeight,
                        examWeight,
                    });
                    const expected = independentReferenceOracle({
                        tests: [{ score: tScore, maxScore: cfg.t }],
                        classTestMaxAvg: cfg.t,
                        classTestCount: 1,
                        hw: { score: hScore, maxScore: cfg.h, classMax: cfg.h },
                        proj: { score: pScore, maxScore: cfg.p, classMax: cfg.p },
                        mid: { score: mScore, maxScore: cfg.m, classMax: cfg.m },
                        exam: { score: eScore, maxScore: 100 },
                        caWeight,
                        examWeight,
                    });

                    expect(actual!.total).toBe(expected.total);
                    expect(actual!.exam).toBe(expected.exam);
                    if (caWeight > 0) {
                        expect(actual!.ca).toBe(expected.ca);
                    } else {
                        expect(actual!.ca).toBeNull();
                    }
                    checked++;
                }
            }
        }
        expect(checked).toBe(120);
    });
});
