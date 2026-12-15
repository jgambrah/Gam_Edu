import { describe, it, expect } from 'vitest';
import {
    buildAcademicPeriodConfigDocId,
    buildLockedPeriodConfigSnapshot,
    computeGradingSystemHash,
    computeIdListSignature,
    resolveAcademicPeriodConfig,
    type AcademicPeriodConfigDoc,
} from '@/lib/academic-period-config';
import {
    compareAcademicStanding,
    isStudentResultMateriallyIncomplete,
    rankAcademicStandings,
} from '@/lib/academic-ranking';
import {
    isRawAssessmentRecordValid,
    validateAssessmentInput,
} from '@/lib/assessment-validation';
import {
    computeUnifiedSubjectScore,
    roundHalfUpScore,
} from '@/lib/academic-series';
import {
    ACADEMIC_SNAPSHOT_CALC_VERSION,
    isAcademicSnapshotUsable,
    scoreSubjectFromCandidateRecords,
} from '@/lib/academic-source-selection';
import { buildPublishedReportCardRevision } from '@/lib/report-card-revision';

describe('Phase 2 Checkpoint 2 — Core Academic Integrity', () => {
    describe('ACAD-03: Historical Academic Configuration Integrity', () => {
        it('uniquely identifies academic year and term across schools and years', () => {
            const id1 = buildAcademicPeriodConfigDocId('school-A', '2025-2026', 'First Term');
            const id2 = buildAcademicPeriodConfigDocId('school-A', '2026-2027', 'First Term');
            const id3 = buildAcademicPeriodConfigDocId('school-B', '2026-2027', 'First Term');
            expect(id1).toBe('school-A__2025-2026_T1');
            expect(id2).toBe('school-A__2026-2027_T1');
            expect(id1).not.toBe(id2);
            expect(id2).not.toBe(id3);
        });

        it('uses locked historical period config (with class & subject overrides) instead of current settings', () => {
            const historicalCfg: AcademicPeriodConfigDoc = {
                id: 'school-A__2025-2026_third_term',
                schoolId: 'school-A',
                academicYear: '2025-2026',
                term: 'Third Term',
                termId: '2025-2026_third_term',
                configVersion: 2,
                state: 'historical_locked',
                roundingPolicy: 'half_up_component',
                rankingPolicy: 'average',
                aggregationPolicy: 'mean_tests_plus_slots',
                defaultWeights: { caWeight: 50, examWeight: 50 },
                classOverrides: { 'jhs-1': { caWeight: 30, examWeight: 70 } },
                subjectOverrides: { 'jhs-1__art': { caWeight: 60, examWeight: 40 } },
                gradingSystem: [{ minScore: 80, maxScore: 100, grade: 'A', remark: 'Excellent' }],
                updatedAt: '2026-08-01T00:00:00Z',
            };

            const primaryRes = resolveAcademicPeriodConfig({
                schoolId: 'school-A',
                academicYear: '2025-2026',
                term: 'Third Term',
                series: 'end_of_term',
                isCurrentSession: false,
                periodConfig: historicalCfg,
                classDoc: { id: 'bs-4', caWeight: 30, examWeight: 70 }, // Current live settings changed!
                schoolSettings: { caWeight: 30, examWeight: 70 },
            });
            expect(primaryRes.configState).toBe('historical_locked');
            expect(primaryRes.caWeight).toBe(50);
            expect(primaryRes.examWeight).toBe(50);
            expect(primaryRes.resolvedFrom).toBe('period_config');
            expect(primaryRes.historicalWarning).toBeNull();

            const subjectOverrideRes = resolveAcademicPeriodConfig({
                schoolId: 'school-A',
                academicYear: '2025-2026',
                term: 'Third Term',
                series: 'end_of_term',
                isCurrentSession: false,
                periodConfig: historicalCfg,
                classDoc: { id: 'jhs-1' },
                subjectId: 'art',
                schoolSettings: { caWeight: 30, examWeight: 70 },
            });
            expect(subjectOverrideRes.caWeight).toBe(60);
            expect(subjectOverrideRes.examWeight).toBe(40);
        });

        it('flags insufficient_historical_evidence with clear warning rather than fabricating historical config', () => {
            const res = resolveAcademicPeriodConfig({
                schoolId: 'school-A',
                academicYear: '2024-2025',
                term: 'First Term',
                series: 'end_of_term',
                isCurrentSession: false,
                periodConfig: null,
                embeddedReportProvenance: null,
                schoolSettings: { caWeight: 30, examWeight: 70 },
            });
            expect(res.configState).toBe('insufficient_historical_evidence');
            expect(res.historicalWeightsMissing).toBe(true);
            expect(res.historicalWarning).toContain('Historical grading configuration was not recorded');
        });

        it('uses embedded provenance from saved official Report Cards when periodConfig doc is absent', () => {
            const res = resolveAcademicPeriodConfig({
                schoolId: 'school-A',
                academicYear: '2024-2025',
                term: 'Second Term',
                series: 'end_of_term',
                isCurrentSession: false,
                periodConfig: null,
                embeddedReportProvenance: { caWeight: 50, examWeight: 50 },
                schoolSettings: { caWeight: 30, examWeight: 70 },
            });
            expect(res.configState).toBe('historical_locked');
            expect(res.caWeight).toBe(50);
            expect(res.examWeight).toBe(50);
            expect(res.resolvedFrom).toBe('embedded_report_provenance');
            expect(res.historicalWeightsMissing).toBe(false);
        });

        it('buildLockedPeriodConfigSnapshot freezes current school + class overrides cleanly', () => {
            const snap = buildLockedPeriodConfigSnapshot({
                schoolId: 'school-A',
                academicYear: '2026-2027',
                term: 'First Term',
                schoolSettings: { caWeight: 50, examWeight: 50, rankingPolicy: 'average' },
                classes: [
                    { id: 'bs-7', caWeight: 30, examWeight: 70 },
                    { id: 'bs-4', caWeight: null, examWeight: null },
                ],
                actorId: 'director-1',
            });
            expect(snap.state).toBe('historical_locked');
            expect(snap.defaultWeights).toEqual({ caWeight: 50, examWeight: 50 });
            expect(snap.classOverrides?.['bs-7']).toEqual({ caWeight: 30, examWeight: 70 });
            expect(snap.classOverrides?.['bs-4']).toBeUndefined();
            expect(snap.configVersion).toBe(1);
        });
    });

    describe('ACAD-04: Exact Half-Up Rounding Parity', () => {
        it('rounds exact .5 weighted scores half-up consistently', () => {
            expect(roundHalfUpScore((57 / 100) * 50)).toBe(29);
            expect(roundHalfUpScore((29 / 100) * 50)).toBe(15);
            expect(roundHalfUpScore((55 / 60) * 50)).toBe(46);
        });
    });

    describe('ACAD-08: Shared Assessment Validation & Defensive Invalid-Mark Handling', () => {
        const validBase = {
            schoolId: 'school-A',
            studentId: 'stu-1',
            classId: 'cls-4a',
            subjectId: 'rme',
            academicYear: '2026-2027',
            term: 'First Term',
            assessmentType: 'End of Term Exam (Exam)',
            score: 64,
            maxScore: 100,
        };

        it('rejects negative scores, scores above maxScore, non-positive maxScore, NaN, and cross-school writes', () => {
            expect(validateAssessmentInput({ ...validBase, score: -5 }, { expectedSchoolId: 'school-A' }).valid).toBe(false);
            expect(validateAssessmentInput({ ...validBase, score: 105 }, { expectedSchoolId: 'school-A' }).valid).toBe(false);
            expect(validateAssessmentInput({ ...validBase, maxScore: 0 }, { expectedSchoolId: 'school-A' }).valid).toBe(false);
            expect(validateAssessmentInput({ ...validBase, maxScore: -10 }, { expectedSchoolId: 'school-A' }).valid).toBe(false);
            expect(validateAssessmentInput({ ...validBase, score: Number.NaN }, { expectedSchoolId: 'school-A' }).valid).toBe(false);
            expect(validateAssessmentInput({ ...validBase, schoolId: 'school-OTHER' }, { expectedSchoolId: 'school-A' }).valid).toBe(false);
        });

        it('accepts genuine zero, configured bonus marks, and explicit non-scored statuses (missing/absent/exempt/deferred)', () => {
            const zeroRes = validateAssessmentInput({ ...validBase, score: 0 }, { expectedSchoolId: 'school-A' });
            expect(zeroRes.valid).toBe(true);
            expect(zeroRes.normalizedStatus).toBe('recorded');
            expect(zeroRes.normalizedScore).toBe(0);

            const missingRes = validateAssessmentInput({ ...validBase, score: '' }, { expectedSchoolId: 'school-A' });
            expect(missingRes.valid).toBe(true);
            expect(missingRes.normalizedStatus).toBe('missing');
            expect(missingRes.normalizedScore).toBeNull();

            const exemptNoAuth = validateAssessmentInput(
                { ...validBase, score: null, status: 'exempt' },
                { expectedSchoolId: 'school-A', requireExemptionAuthorisation: true }
            );
            expect(exemptNoAuth.valid).toBe(false);

            const exemptWithAuth = validateAssessmentInput(
                { ...validBase, score: null, status: 'exempt', exemptionApprovedBy: 'principal-1' },
                { expectedSchoolId: 'school-A', requireExemptionAuthorisation: true }
            );
            expect(exemptWithAuth.valid).toBe(true);
            expect(exemptWithAuth.normalizedStatus).toBe('exempt');

            const bonusRes = validateAssessmentInput(
                { ...validBase, score: 105 },
                { expectedSchoolId: 'school-A', allowBonusMarks: true }
            );
            expect(bonusRes.valid).toBe(true);
        });

        it('defensively neutralises negative legacy marks and maxScore=0 without negative totals or invented denominators', () => {
            expect(isRawAssessmentRecordValid({ score: -40, maxScore: 100 }).valid).toBe(false);
            expect(isRawAssessmentRecordValid({ score: 50, maxScore: 0 }).valid).toBe(false);

            const withNegExam = computeUnifiedSubjectScore({
                series: 'end_of_term',
                studentItems: [
                    { assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 10, maxScore: 20 },
                    { assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: -40, maxScore: 100 },
                ],
                caWeight: 30,
                examWeight: 70,
            });
            expect(withNegExam).not.toBeNull();
            expect(withNegExam!.exam).toBe(0);
            expect(withNegExam!.hasExam).toBe(false);
            expect(withNegExam!.total).toBeGreaterThanOrEqual(0);
            expect(withNegExam!.hasInvalidRecords).toBe(true);
            expect(withNegExam!.invalidRecordCount).toBe(1);

            const withZeroMax = scoreSubjectFromCandidateRecords({
                series: 'end_of_term',
                studentRecords: [
                    { id: 't1', studentId: 's', subjectId: 'm', assessmentType: 'Class Exercise (CA)', assessmentName: 'Test 1', score: 10, maxScore: 20, _source: 'assessments' },
                    { id: 'e1', studentId: 's', subjectId: 'm', assessmentType: 'End of Term Exam (Exam)', assessmentName: 'End of Term Exam', score: 50, maxScore: 0, _source: 'assessments' },
                ],
                caWeight: 30,
                examWeight: 70,
            });
            expect(withZeroMax).not.toBeNull();
            expect(withZeroMax!.hasExam).toBe(false);
            expect(withZeroMax!.exam).toBe(0);
            expect(withZeroMax!.hasInvalidRecords).toBe(true);
        });
    });

    describe('ACAD-09: Published Report Card Revision & Audit Protection', () => {
        const existingPublished = {
            id: 'stu-1_2026-2027_FirstTerm',
            status: 'Published',
            overallAverage: 78,
            classPosition: '3rd',
            caWeight: 50,
            examWeight: 50,
            student: { firstName: 'Ama', lastName: 'Mensah' },
            rows: [{ subjectName: 'RME', ca: 46, exam: 32, total: 78, grade: 'B' }],
        };

        it('rejects amending a Published card without a non-empty correction reason', () => {
            expect(() => buildPublishedReportCardRevision({
                existingCard: existingPublished,
                updatedCard: { ...existingPublished, overallAverage: 80 },
                correctionReason: '   ',
                revisedBy: 'admin-1',
                revisedByName: 'Headmaster',
            })).toThrow(/correction reason is required/i);
        });

        it('preserves prior official figures, increments revisionNumber, and emits AMEND_PUBLISHED_REPORT_CARD audit action', () => {
            const rev = buildPublishedReportCardRevision({
                existingCard: existingPublished,
                updatedCard: { ...existingPublished, overallAverage: 81 },
                correctionReason: 'Corrected exam script tally for RME',
                revisedBy: 'admin-1',
                revisedByName: 'Headmaster',
                configVersion: 3,
                nowIso: '2026-12-15T16:00:00.000Z',
            });
            expect(rev.revisionNumber).toBe(1);
            expect(rev.revisionHistory).toHaveLength(1);
            expect(rev.revisionHistory[0].previousOverallAverage).toBe(78);
            expect(rev.revisionHistory[0].previousRows[0].total).toBe(78);
            expect(rev.revisionHistory[0].correctionReason).toBe('Corrected exam script tally for RME');
            expect(rev.revisionHistory[0].configVersion).toBe(3);
            expect(rev.revisionHistory[0].calcVersion).toBe(ACADEMIC_SNAPSHOT_CALC_VERSION);
            expect(rev.auditAction).toBe('AMEND_PUBLISHED_REPORT_CARD');
            expect(rev.auditDetails).toContain('prevAvg=78 -> newAvg=81');
        });
    });

    describe('ACAD-10: Snapshot Freshness Dependencies & Archived Preservation', () => {
        const gsHashV1 = computeGradingSystemHash([{ minScore: 80, maxScore: 100, grade: 'A', remark: 'Excellent' }]);
        const gsHashV2 = computeGradingSystemHash([{ minScore: 85, maxScore: 100, grade: 'A', remark: 'Distinction' }]);
        const rosterV1 = computeIdListSignature(['s1', 's2', 's3']);
        const rosterV2 = computeIdListSignature(['s1', 's2', 's3', 's4']);

        const activeSnap = {
            classId: 'cls-1',
            reportSeries: 'end_of_term',
            calcVersion: ACADEMIC_SNAPSHOT_CALC_VERSION,
            builtAt: 5000,
            markVersion: 2,
            caWeight: 50,
            examWeight: 50,
            configVersion: 1,
            gradingSystemHash: gsHashV1,
            rosterSignature: rosterV1,
            isArchived: false,
        };

        it('invalidates active snapshot when grading scale, configVersion, or roster changes', () => {
            expect(isAcademicSnapshotUsable({
                snapshot: activeSnap,
                targetSeries: 'end_of_term',
                targetClassId: 'cls-1',
                targetWeights: { caWeight: 50, examWeight: 50 },
                lastMarkWriteAtMs: 1000,
                targetConfigVersion: 1,
                targetGradingSystemHash: gsHashV1,
                targetRosterSignature: rosterV1,
            })).toBe(true);

            // Grading scale changed
            expect(isAcademicSnapshotUsable({
                snapshot: activeSnap,
                targetSeries: 'end_of_term',
                targetClassId: 'cls-1',
                targetWeights: { caWeight: 50, examWeight: 50 },
                lastMarkWriteAtMs: 1000,
                targetGradingSystemHash: gsHashV2,
            })).toBe(false);

            // Roster changed
            expect(isAcademicSnapshotUsable({
                snapshot: activeSnap,
                targetSeries: 'end_of_term',
                targetClassId: 'cls-1',
                targetWeights: { caWeight: 50, examWeight: 50 },
                lastMarkWriteAtMs: 1000,
                targetRosterSignature: rosterV2,
            })).toBe(false);
        });

        it('preserves archived closed-term v4 snapshot even after school changes current weights', () => {
            expect(isAcademicSnapshotUsable({
                snapshot: { ...activeSnap, isArchived: true, caWeight: 50, examWeight: 50 },
                targetSeries: 'end_of_term',
                targetClassId: 'cls-1',
                targetWeights: { caWeight: 30, examWeight: 70 },
                lastMarkWriteAtMs: 1000,
                targetGradingSystemHash: gsHashV2,
            })).toBe(true);
        });
    });

    describe('ACAD-11: Shared Ranking Policies, Ties, Exemptions & Provisional Incomplete Ranks', () => {
        it('ranks by average percentage by default, uses 1,2,2,4 competition ranking, and labels incomplete vs exempt cleanly', () => {
            const standings = [
                { studentId: 's1', totalMarks: 400, average: 80, totalTestedSubjects: 5, expectedClassSubjectsCount: 5 },
                { studentId: 's2', totalMarks: 400, average: 80, totalTestedSubjects: 5, expectedClassSubjectsCount: 5 },
                // Legitimately exempt from 1 subject (4/4 required) -> NOT incomplete!
                { studentId: 's3', totalMarks: 340, average: 85, totalTestedSubjects: 4, exemptSubjectsCount: 1, expectedClassSubjectsCount: 5 },
                // Materially incomplete (only 2 of 5 required) -> provisional rank!
                { studentId: 's4', totalMarks: 150, average: 75, totalTestedSubjects: 2, expectedClassSubjectsCount: 5 },
            ];

            expect(isStudentResultMateriallyIncomplete(standings[2])).toBe(false);
            expect(isStudentResultMateriallyIncomplete(standings[3])).toBe(true);

            const ranked = rankAcademicStandings(standings, 'average');
            expect(ranked.map(r => [r.item.studentId, r.rank, r.isProvisionalRank, r.rankLabel])).toEqual([
                ['s3', 1, false, '1'],
                ['s1', 2, false, '2'],
                ['s2', 2, false, '2'],
                ['s4', 4, true, '4 (Provisional)'],
            ]);
        });

        it('supports total_marks policy cleanly for schools preserving legacy total-marks ranking', () => {
            const a = { studentId: 'a', totalMarks: 400, average: 80, totalTestedSubjects: 5 };
            const b = { studentId: 'b', totalMarks: 400, average: 100, totalTestedSubjects: 4 };
            expect(compareAcademicStanding(a, b, 'total_marks')).toBe(0);
            expect(compareAcademicStanding(a, b, 'average')).toBeGreaterThan(0); // b (100%) ahead of a (80%)
        });
    });
});
