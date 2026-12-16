import { describe, it, expect } from 'vitest';
import {
    buildAcademicPeriodConfigDocId,
    buildAcademicPeriodConfigRevisionId,
    buildCanonicalAcademicPeriodId,
    buildLockedPeriodConfigRevision,
    buildLockedPeriodConfigSnapshot,
    canTransitionConfigState,
    computeGradingSystemHash,
    computeIdListSignature,
    extractConsensusEmbeddedProvenance,
    isVerifiedHistoricalSnapshot,
    resolveAcademicPeriodConfig,
    type AcademicPeriodConfigDoc,
} from '@/lib/academic-period-config';
import { buildMasterSheetCsv } from '@/lib/academic-csv-export';
import { requestTermUnlock, listPreservedTermReportCardArchives } from '../../functions/src/term-management';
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
                ['s4', '-', true, 'Provisional #1 (Incomplete)'],
            ]);
        });

        it('ACAD-15: materially incomplete student with 99% in 1 subject NEVER displaces complete students', () => {
            const standings = [
                { studentId: 'complete-A', totalMarks: 400, average: 80, totalTestedSubjects: 5, expectedClassSubjectsCount: 5 },
                { studentId: 'complete-B', totalMarks: 350, average: 70, totalTestedSubjects: 5, expectedClassSubjectsCount: 5 },
                { studentId: 'incomplete-C', totalMarks: 99, average: 99, totalTestedSubjects: 1, expectedClassSubjectsCount: 5 },
            ];
            const ranked = rankAcademicStandings(standings, 'average');
            expect(ranked.map(r => [r.item.studentId, r.officialRank, r.isProvisionalRank, r.rankLabel])).toEqual([
                ['complete-A', 1, false, '1'],
                ['complete-B', 2, false, '2'],
                ['incomplete-C', null, true, 'Provisional #1 (Incomplete)'],
            ]);
        });

        it('supports total_marks policy cleanly for schools preserving legacy total-marks ranking', () => {
            const a = { studentId: 'a', totalMarks: 400, average: 80, totalTestedSubjects: 5 };
            const b = { studentId: 'b', totalMarks: 400, average: 100, totalTestedSubjects: 4 };
            expect(compareAcademicStanding(a, b, 'total_marks')).toBe(0);
            expect(compareAcademicStanding(a, b, 'average')).toBeGreaterThan(0); // b (100%) ahead of a (80%)
        });
    });

    describe('Checkpoint 3 — H1-H10, ACAD-08 Statuses, ACAD-10 R3, ACAD-13 Lifecycle, ACAD-14 CSV', () => {
        it('H1/H2/H3/H7/H8: canonical period IDs, immutable revisions, state transitions, conflict detection, and verified snapshots', () => {
            expect(buildCanonicalAcademicPeriodId('2026/27', 'Term 1')).toBe('2026-2027_T1');
            expect(buildCanonicalAcademicPeriodId('2026/2027', '1st Term')).toBe('2026-2027_T1');
            expect(buildCanonicalAcademicPeriodId('2026-2027', 'First Term')).toBe('2026-2027_T1');
            expect(buildAcademicPeriodConfigRevisionId(3)).toBe('rev_0003');

            expect(canTransitionConfigState({ from: 'draft', to: 'approved_active', actorRole: 'Director' }).allowed).toBe(true);
            expect(canTransitionConfigState({ from: 'approved_active', to: 'historical_locked', actorRole: 'Director' }).allowed).toBe(true);
            expect(canTransitionConfigState({ from: 'draft', to: 'approved_active', actorRole: 'Teacher' }).allowed).toBe(false);
            expect(canTransitionConfigState({ from: 'historical_locked', to: 'draft', actorRole: 'Director' }).allowed).toBe(false);
            expect(canTransitionConfigState({ from: 'historical_locked', to: 'approved_active', actorRole: 'Administrator' }).allowed).toBe(false);

            const rev = buildLockedPeriodConfigRevision({
                schoolId: 'sch-1',
                academicYear: '2026-2027',
                term: 'First Term',
                previousConfigVersion: 1,
                schoolSettings: {
                    caWeight: 40,
                    examWeight: 60,
                    gradingSystem: [{ minScore: 80, maxScore: 100, grade: 'A', remark: 'Excellent' }],
                },
                actorId: 'dir-1',
            });
            expect(rev.revisionId).toBe('rev_0002');
            expect(rev.state).toBe('historical_locked');

            // H7: conflicting embedded provenance across cards
            const conflict = extractConsensusEmbeddedProvenance([
                { caWeight: 50, examWeight: 50 },
                { caWeight: 30, examWeight: 70 },
            ]);
            expect(conflict?.hasConflict).toBe(true);
            const resolvedConflict = resolveAcademicPeriodConfig({
                schoolId: 'sch-1',
                academicYear: '2025-2026',
                term: 'First Term',
                series: 'end_of_term',
                embeddedReportProvenance: conflict,
                isCurrentSession: false,
            });
            expect(resolvedConflict.resolutionOutcome).toBe('conflicting_embedded_provenance');
            expect(resolvedConflict.historicalWarning).toBeTruthy();

            // H8: distinguish verified historical snapshot from unverified legacy v4 snapshot
            expect(isVerifiedHistoricalSnapshot({ isArchived: true, calcVersion: 4 })).toBe(false);
            expect(isVerifiedHistoricalSnapshot({ isArchived: true, calcVersion: 4, caWeight: 50, examWeight: 50 })).toBe(false);
            expect(isVerifiedHistoricalSnapshot({ isArchived: true, calcVersion: 4, caWeight: 50, examWeight: 50, configRevisionId: 'rev_0002' })).toBe(true);
            expect(isVerifiedHistoricalSnapshot({ isArchived: true, calcVersion: 4, caWeight: 50, examWeight: 50, configResolvedFrom: 'period_config' })).toBe(true);
        });

        it('ACAD-08: handles absent (3 policies), exempt, deferred, not_conducted, bonus marks, and breakdown', () => {
            const baseTest = { studentId: 's1', assessmentType: 'Class Test', assessmentName: 'Test 1', score: 15, maxScore: 20, status: 'recorded' as const };
            const absentExam = { studentId: 's1', assessmentType: 'End of Term Exam', assessmentName: 'Exam', score: null, maxScore: 100, status: 'absent' as const };

            const rZero = computeUnifiedSubjectScore({
                series: 'end_of_term',
                studentItems: [baseTest, absentExam],
                classSubjectItems: [baseTest, absentExam],
                caWeight: 30,
                examWeight: 70,
                absencePolicy: 'zero',
            });
            expect(rZero!.exam).toBe(0);
            expect(rZero!.componentStatuses?.exam).toBe('absent');

            const rDeferred = computeUnifiedSubjectScore({
                series: 'end_of_term',
                studentItems: [baseTest, absentExam],
                classSubjectItems: [baseTest, absentExam],
                caWeight: 30,
                examWeight: 70,
                absencePolicy: 'deferred',
            });
            expect(rDeferred!.isSubjectDeferred).toBe(true);
            expect(rDeferred!.isIncomplete).toBe(true);

            const rExempt = computeUnifiedSubjectScore({
                series: 'end_of_term',
                studentItems: [{ ...baseTest, score: null, status: 'exempt' }, { ...absentExam, status: 'exempt' }],
                classSubjectItems: [baseTest],
                caWeight: 30,
                examWeight: 70,
            });
            expect(rExempt!.isSubjectExempt).toBe(true);

            const rBonus = computeUnifiedSubjectScore({
                series: 'end_of_term',
                studentItems: [{ ...baseTest, score: 22, maxScore: 20 }],
                classSubjectItems: [baseTest],
                caWeight: 30,
                examWeight: 70,
                allowBonusMarks: true,
            });
            expect(rBonus!.ca).toBe(30);
            expect(rBonus!.dataQualityFlags).toContain('score_exceeds_max');
            expect(rBonus!.breakdown?.caWeight).toBe(30);
        });

        it('ACAD-10 / R3: invalidates active snapshot on configRevisionId, rankingPolicy, absencePolicy, aggregationPolicy, and rosterBasis changes', () => {
            const snap = {
                classId: 'c1',
                reportSeries: 'end_of_term',
                calcVersion: ACADEMIC_SNAPSHOT_CALC_VERSION,
                builtAt: 5000,
                markVersion: 1,
                caWeight: 30,
                examWeight: 70,
                configRevisionId: 'rev_1',
                rankingPolicy: 'average' as const,
                absencePolicy: 'zero',
                aggregationPolicy: 'legacy_hybrid',
                rosterBasis: 'active_and_assessed',
                isArchived: false,
            };
            const check = (extra: any) => isAcademicSnapshotUsable({
                snapshot: snap,
                targetSeries: 'end_of_term',
                targetClassId: 'c1',
                targetWeights: { caWeight: 30, examWeight: 70 },
                lastMarkWriteAtMs: 1000,
                ...extra,
            });
            expect(check({ targetConfigRevisionId: 'rev_1', targetRankingPolicy: 'average', targetAbsencePolicy: 'zero', targetAggregationPolicy: 'legacy_hybrid', targetRosterBasis: 'active_and_assessed' })).toBe(true);
            expect(check({ targetConfigRevisionId: 'rev_2' })).toBe(false);
            expect(check({ targetRankingPolicy: 'total_marks' })).toBe(false);
            expect(check({ targetAbsencePolicy: 'deferred' })).toBe(false);
            expect(check({ targetAggregationPolicy: 'sum_all' })).toBe(false);
            expect(check({ targetRosterBasis: 'enrolled_snapshot' })).toBe(false);
        });

        it('ACAD-13: term unlock preserves frozen cards, aborts cleanly on archive failure, supports idempotency, and allows authorised retrieval', async () => {
            const makeDb = (failArchiveWrite = false) => {
                const store = new Map<string, Record<string, any>>([
                    ['term_report_cards/trc_1', { schoolId: 'sch-1', studentId: 'st1', termId: '2026-2027_T1', isLocked: true, overallTotal: 420 }],
                    ['academic_report_snapshots/snap_1', { schoolId: 'sch-1', termId: '2026-2027_T1' }],
                    ['academic_report_snapshots/snap_other', { schoolId: 'sch-1', termId: '2025-2026_T3' }],
                ]);
                const mkRef = (path: string): any => ({
                    path,
                    id: path.split('/').pop(),
                    collection: (name: string) => mkCol(`${path}/${name}`),
                });
                const mkCol = (colPath: string, filters: Array<[string, any]> = []): any => ({
                    doc: (id: string) => mkRef(`${colPath}/${id}`),
                    add: async (d: any) => { store.set(`${colPath}/auto_${store.size}`, d); },
                    where: (f: string, _op: string, v: any) => mkCol(colPath, [...filters, [f, v]]),
                    get: async () => {
                        const docs = [...store.entries()]
                            .filter(([p]) => p.startsWith(colPath + '/') && !p.slice(colPath.length + 1).includes('/'))
                            .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
                            .map(([p, d]) => ({ id: p.split('/').pop()!, ref: mkRef(p), data: () => d }));
                        return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
                    },
                });
                const db: any = {
                    collection: (name: string) => mkCol(name),
                    batch: () => {
                        const ops: Array<{ path: string; fn: () => void }> = [];
                        return {
                            set: (ref: any, d: any, o?: any) => ops.push({ path: ref.path, fn: () => store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d) }),
                            update: (ref: any, d: any) => ops.push({ path: ref.path, fn: () => store.set(ref.path, { ...(store.get(ref.path) || {}), ...d }) }),
                            delete: (ref: any) => ops.push({ path: ref.path, fn: () => { store.delete(ref.path); } }),
                            commit: async () => {
                                if (failArchiveWrite && ops.some(op => op.path.startsWith('term_report_cards_archive/'))) {
                                    throw new Error('Simulated archive write failure');
                                }
                                ops.forEach(op => op.fn());
                            },
                        };
                    },
                };
                return { db, store };
            };

            // 1. Failed archive write aborts unlock cleanly without mutating schoolSettings
            const failing = makeDb(true);
            await expect(requestTermUnlock({
                schoolId: 'sch-1',
                termId: '2026-2027_T1',
                reason: 'Fix math mark',
                requestedBy: 'dir-1',
                idempotencyKey: 'unlock-req-1',
                db: failing.db,
            })).rejects.toThrow('Simulated archive write failure');
            expect(failing.store.has('schoolSettings/sch-1')).toBe(false);

            // 2. Successful unlock + idempotent retry produces exactly 1 archive copy
            const ok = makeDb(false);
            await requestTermUnlock({
                schoolId: 'sch-1',
                termId: '2026-2027_T1',
                reason: 'Fix math mark',
                requestedBy: 'dir-1',
                idempotencyKey: 'unlock-req-1',
                db: ok.db,
            });
            await requestTermUnlock({
                schoolId: 'sch-1',
                termId: '2026-2027_T1',
                reason: 'Fix math mark',
                requestedBy: 'dir-1',
                idempotencyKey: 'unlock-req-1',
                db: ok.db,
            });
            const archives = await listPreservedTermReportCardArchives({ schoolId: 'sch-1', termId: '2026-2027_T1', db: ok.db });
            expect(archives.length).toBe(1);
            expect(ok.store.has('academic_report_snapshots/snap_1')).toBe(false);
            expect(ok.store.has('academic_report_snapshots/snap_other')).toBe(true);
        });

        it('ACAD-14: CSV export preserves genuine recorded 0 as "0", missing as "", and emits historical/unverified headers', () => {
            const csvVerified = buildMasterSheetCsv({
                isSingleExamSeries: false,
                isMockSeries: false,
                isBeceClass: false,
                caWeight: 50,
                examWeight: 50,
                isCurrentSession: false,
                historicalWeightsMissing: false,
                activeSubjects: [{ id: 'math', name: 'Mathematics' }],
                rankedStudents: [{
                    rank: 1,
                    studentName: 'Ama Mensah',
                    totalMarks: 50,
                    average: 50,
                    subjectSubScores: {
                        math: { classEx: 0, hasClassEx: true, hw: null, hasHw: false, midSem: 0, hasMidSem: true, proj: null, hasProj: false, ca: 0, hasCa: true, exam: 50, hasExam: true, total: 50 },
                    },
                }],
            });
            expect(csvVerified).toContain('"C.A. (50%)"');
            expect(csvVerified).toContain('"Exams (50%)"');
            expect(csvVerified).toContain('1,Ama Mensah,0,,0,,0,50,50,50,50%');

            const csvUnverified = buildMasterSheetCsv({
                isSingleExamSeries: false,
                isMockSeries: false,
                isBeceClass: false,
                caWeight: 30,
                examWeight: 70,
                isCurrentSession: false,
                historicalWeightsMissing: true,
                activeSubjects: [{ id: 'math', name: 'Mathematics' }],
                rankedStudents: [],
            });
            expect(csvUnverified).toContain('"C.A. (Unverified)"');
            expect(csvUnverified).toContain('"Exams (Unverified)"');
        });

        it('ACAD-17: term unlock does NOT match snapshots by loose ID substring (e.g. Term 1 vs Term 10)', async () => {
            const store = new Map<string, Record<string, any>>([
                ['academic_report_snapshots/snap_sch1_2025_2026_term_1_c1', { schoolId: 'sch-1', termId: '2025-2026_term_1', academicYear: '2025-2026', term: 'Term 1' }],
                ['academic_report_snapshots/snap_sch1_2025_2026_term_10_c1', { schoolId: 'sch-1', termId: '2025-2026_term_10', academicYear: '2025-2026', term: 'Term 10', isArchived: true }],
                ['academic_report_snapshots/snap_sch1_2025_2026_term_1_archived_other', { schoolId: 'sch-1', termId: '2024-2025_term_1', academicYear: '2024-2025', term: 'Term 1', isArchived: true }],
            ]);
            const mkRef = (path: string): any => ({
                path,
                id: path.split('/').pop(),
                collection: (name: string) => mkCol(`${path}/${name}`),
            });
            const mkCol = (colPath: string, filters: Array<[string, any]> = []): any => ({
                doc: (id: string) => mkRef(`${colPath}/${id}`),
                where: (f: string, _op: string, v: any) => mkCol(colPath, [...filters, [f, v]]),
                get: async () => {
                    const docs = [...store.entries()]
                        .filter(([p]) => p.startsWith(colPath + '/') && !p.slice(colPath.length + 1).includes('/'))
                        .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
                        .map(([p, d]) => ({ id: p.split('/').pop()!, ref: mkRef(p), data: () => d }));
                    return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
                },
            });
            const db: any = {
                collection: (name: string) => mkCol(name),
                batch: () => {
                    const ops: Array<() => void> = [];
                    return {
                        set: (ref: any, d: any, o?: any) => ops.push(() => store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d)),
                        delete: (ref: any) => ops.push(() => { store.delete(ref.path); }),
                        commit: async () => { ops.forEach(fn => fn()); },
                    };
                },
            };

            await requestTermUnlock({
                schoolId: 'sch-1',
                termId: '2025-2026_term_1',
                reason: 'Targeted correction',
                requestedBy: 'dir-1',
                idempotencyKey: 'acad17-test',
                db,
            });

            expect(store.has('academic_report_snapshots/snap_sch1_2025_2026_term_1_c1')).toBe(false);
            expect(store.has('academic_report_snapshots/snap_sch1_2025_2026_term_10_c1')).toBe(true);
            expect(store.has('academic_report_snapshots/snap_sch1_2025_2026_term_1_archived_other')).toBe(true);
        });

        it('ACAD-16 & ACAD-17: executeAcademicClose preserves unarchived frozen cards and never deletes other-term archived snapshots', async () => {
            const { executeAcademicClose } = await import('../../functions/src/academic-rollover');
            const store = new Map<string, Record<string, any>>([
                ['schoolSettings/sch-1', { currentAcademicYear: '2026-2027', currentTerm: 'First Term', caWeight: 30, examWeight: 70 }],
                ['schoolSettings/sch-1/terms/2025-2026_T1', { termId: '2025-2026_T1', academicYear: '2025-2026', term: 'First Term' }],
                ['report-cards/rc_st1', { schoolId: 'sch-1', studentId: 'st1', academicYear: '2025-2026', term: 'First Term', overallTotal: 90 }],
                ['term_report_cards/term_report_card_sch-1_st1_2025-2026_T1', { schoolId: 'sch-1', studentId: 'st1', termId: '2025-2026_T1', overallTotal: 78, isLocked: true }],
                ['academic_report_snapshots/snap_closing', { schoolId: 'sch-1', termId: '2025-2026_T1' }],
                ['academic_report_snapshots/snap_other_term2', { schoolId: 'sch-1', termId: '2025-2026_T2', isArchived: true }],
            ]);
            const mkRef = (path: string): any => ({
                path,
                id: path.split('/').pop(),
                collection: (name: string) => mkCol(`${path}/${name}`),
                get: async () => {
                    const data = store.get(path);
                    return { exists: data !== undefined, id: path.split('/').pop(), data: () => data };
                },
                set: async (d: any, o?: any) => { store.set(path, o?.merge ? { ...(store.get(path) || {}), ...d } : d); },
            });
            const mkCol = (colPath: string, filters: Array<[string, any]> = []): any => ({
                doc: (id: string) => mkRef(`${colPath}/${id}`),
                add: async (d: any) => { store.set(`${colPath}/auto_${store.size}`, d); },
                where: (f: string, _op: string, v: any) => mkCol(colPath, [...filters, [f, v]]),
                get: async () => {
                    const docs = [...store.entries()]
                        .filter(([p]) => p.startsWith(colPath + '/') && !p.slice(colPath.length + 1).includes('/'))
                        .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
                        .map(([p, d]) => ({ id: p.split('/').pop()!, ref: mkRef(p), data: () => d }));
                    return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
                },
            });
            const db: any = {
                collection: (name: string) => mkCol(name),
                runTransaction: async (fn: any) => fn({
                    get: async (ref: any) => ref.get(),
                    set: (ref: any, d: any, o?: any) => { store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d); },
                }),
                batch: () => {
                    const ops: Array<() => void> = [];
                    return {
                        set: (ref: any, d: any, o?: any) => ops.push(() => store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d)),
                        update: (ref: any, d: any) => ops.push(() => store.set(ref.path, { ...(store.get(ref.path) || {}), ...d })),
                        delete: (ref: any) => ops.push(() => { store.delete(ref.path); }),
                        commit: async () => { ops.forEach(fn => fn()); },
                    };
                },
            };

            await executeAcademicClose('sch-1', '2025-2026_T1', 'dir-1', { db });

            const archiveEntries = [...store.entries()].filter(([k]) => k.startsWith('term_report_cards_archive/'));
            expect(archiveEntries.length).toBe(1);
            expect(archiveEntries[0][1].overallTotal).toBe(78);
            expect(store.get('term_report_cards/term_report_card_sch-1_st1_2025-2026_T1')?.overallTotal).toBe(90);

            expect(store.has('academic_report_snapshots/snap_closing')).toBe(false);
            expect(store.has('academic_report_snapshots/snap_other_term2')).toBe(true);
        });

        it('ACAD-18: Master Sheet snapshot read path wires roster/subject signatures and School Profile writes academicConfigVersion', async () => {
            const fs = await import('node:fs');
            const path = await import('node:path');
            const academicsPage = fs.readFileSync(path.resolve(process.cwd(), 'src/app/dashboard/reports/academics/page.tsx'), 'utf8');
            const schoolProfilePage = fs.readFileSync(path.resolve(process.cwd(), 'src/app/dashboard/admin/school-profile/page.tsx'), 'utf8');
            expect(academicsPage).toContain('targetRosterSignature');
            expect(academicsPage).toContain('targetSubjectSignature');
            expect(schoolProfilePage).toContain('academicConfigVersion: increment(1)');
        });

        it('Workstream L: read-only anonymised impact classifier cleanly distinguishes all 5 required categories', async () => {
            const { summarizeHistoricalAcademicImpact } = await import('./academic-impact-assessment');
            const summary = summarizeHistoricalAcademicImpact([
                // 1. Confirmed discrepancy on previously issued official record (ACAD-02 57/100 @ 50% stored as 28 vs 29)
                {
                    anonymisedRecordId: 'rec_1',
                    anonymisedSchoolKey: 'sch_hash_a',
                    termId: '2025-2026_term_1',
                    isOfficialIssued: true,
                    hasVerifiedHistoricalConfig: true,
                    caWeight: 50,
                    examWeight: 50,
                    rawCaScore: 15,
                    rawCaMax: 15,
                    rawExamScore: 57,
                    rawExamMax: 100,
                    storedCa: 50,
                    storedExam: 28,
                    storedTotal: 78,
                },
                // 2. Potential discrepancy on unpublished/provisional snapshot (calcVersion < 4, no raw marks)
                {
                    anonymisedRecordId: 'rec_2',
                    anonymisedSchoolKey: 'sch_hash_a',
                    termId: '2025-2026_term_2',
                    isOfficialIssued: false,
                    hasVerifiedHistoricalConfig: true,
                    snapshotCalcVersion: 3,
                    storedTotal: 62,
                },
                // 3. Insufficient historical evidence on previously issued official record (missing weights -> never recalculated)
                {
                    anonymisedRecordId: 'rec_3',
                    anonymisedSchoolKey: 'sch_hash_b',
                    termId: '2024-2025_term_3',
                    isOfficialIssued: true,
                    hasVerifiedHistoricalConfig: false,
                    storedTotal: 74,
                },
                // 4. Clean match on unpublished provisional record
                {
                    anonymisedRecordId: 'rec_4',
                    anonymisedSchoolKey: 'sch_hash_b',
                    termId: '2026-2027_term_1',
                    isOfficialIssued: false,
                    hasVerifiedHistoricalConfig: true,
                    caWeight: 30,
                    examWeight: 70,
                    rawCaScore: 30,
                    rawCaMax: 30,
                    rawExamScore: 80,
                    rawExamMax: 100,
                    storedCa: 30,
                    storedExam: 56,
                    storedTotal: 86,
                },
            ]);
            expect(summary.totalInspected).toBe(4);
            expect(summary.byOfficiality.previously_issued_official).toBe(2);
            expect(summary.byOfficiality.unpublished_provisional).toBe(2);
            expect(summary.byEvidenceStatus.confirmed_discrepancy).toBe(1);
            expect(summary.byEvidenceStatus.potential_discrepancy).toBe(1);
            expect(summary.byEvidenceStatus.insufficient_historical_evidence).toBe(1);
            expect(summary.byEvidenceStatus.no_discrepancy).toBe(1);
            expect(summary.confirmedOfficialCount).toBe(1);
            expect(summary.insufficientEvidenceOfficialCount).toBe(1);
            expect(summary.findings[0].expectedTotal).toBe(79);
            expect(summary.findings[0].deltaMarks).toBe(1);
            expect(summary.findings[2].expectedTotal).toBeNull();
        });

        it('ACAD-19: unlock & close invalidate REAL buildAcademicSnapshotDocId() snapshots WITHOUT termId while preserving other terms & schools', async () => {
            const { buildAcademicSnapshotDocId } = await import('./academic-series');
            const { executeAcademicClose } = await import('../../functions/src/academic-rollover');

            // Production-generated IDs WITHOUT termId field, using "2025/2026" slash year & "First Term" label
            const prodSnapTarget = buildAcademicSnapshotDocId('sch-1', '2025/2026', 'First Term', 'cls-4a', 'end_of_term');
            const prodSnapOtherTerm = buildAcademicSnapshotDocId('sch-1', '2025/2026', 'Second Term', 'cls-4a', 'end_of_term');
            const prodSnapOtherSchool = buildAcademicSnapshotDocId('sch-2', '2025/2026', 'First Term', 'cls-4a', 'end_of_term');

            const store = new Map<string, Record<string, any>>([
                ['schoolSettings/sch-1', { currentAcademicYear: '2026-2027', currentTerm: 'First Term', caWeight: 30, examWeight: 70 }],
                ['schoolSettings/sch-1/terms/2025-2026_T1', { termId: '2025-2026_T1', academicYear: '2025-2026', term: 'First Term' }],
                [`academic_report_snapshots/${prodSnapTarget}`, { schoolId: 'sch-1', academicYear: '2025/2026', term: 'First Term', classId: 'cls-4a', isArchived: true, caWeight: 50, examWeight: 50 }],
                [`academic_report_snapshots/${prodSnapOtherTerm}`, { schoolId: 'sch-1', academicYear: '2025/2026', term: 'Second Term', classId: 'cls-4a', isArchived: true, caWeight: 50, examWeight: 50 }],
                [`academic_report_snapshots/${prodSnapOtherSchool}`, { schoolId: 'sch-2', academicYear: '2025/2026', term: 'First Term', classId: 'cls-4a', isArchived: true, caWeight: 50, examWeight: 50 }],
            ]);

            const mkRef = (path: string): any => ({
                path,
                id: path.split('/').pop(),
                collection: (name: string) => mkCol(`${path}/${name}`),
                get: async () => {
                    const data = store.get(path);
                    return { exists: data !== undefined, id: path.split('/').pop(), data: () => data };
                },
                set: async (d: any, o?: any) => { store.set(path, o?.merge ? { ...(store.get(path) || {}), ...d } : d); },
            });
            const mkCol = (colPath: string, filters: Array<[string, any]> = []): any => ({
                doc: (id: string) => mkRef(`${colPath}/${id}`),
                add: async (d: any) => { store.set(`${colPath}/auto_${store.size}`, d); },
                where: (f: string, _op: string, v: any) => mkCol(colPath, [...filters, [f, v]]),
                get: async () => {
                    const docs = [...store.entries()]
                        .filter(([p]) => p.startsWith(colPath + '/') && !p.slice(colPath.length + 1).includes('/'))
                        .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
                        .map(([p, d]) => ({ id: p.split('/').pop()!, ref: mkRef(p), data: () => d }));
                    return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
                },
            });
            const db: any = {
                collection: (name: string) => mkCol(name),
                runTransaction: async (fn: any) => fn({
                    get: async (ref: any) => ref.get(),
                    set: (ref: any, d: any, o?: any) => { store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d); },
                }),
                batch: () => {
                    const ops: Array<() => void> = [];
                    return {
                        set: (ref: any, d: any, o?: any) => ops.push(() => store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d)),
                        update: (ref: any, d: any) => ops.push(() => store.set(ref.path, { ...(store.get(ref.path) || {}), ...d })),
                        delete: (ref: any) => ops.push(() => { store.delete(ref.path); }),
                        commit: async () => { ops.forEach(fn => fn()); },
                    };
                },
            };

            // Unlock MUST invalidate the real production snapshot (no termId, slash year, archived=true) for 2025-2026_T1
            await requestTermUnlock({
                schoolId: 'sch-1',
                termId: '2025-2026_T1',
                reason: 'Fix score after close',
                requestedBy: 'dir-1',
                idempotencyKey: 'acad19-unlock',
                db,
            });
            expect(store.has(`academic_report_snapshots/${prodSnapTarget}`)).toBe(false);
            expect(store.has(`academic_report_snapshots/${prodSnapOtherTerm}`)).toBe(true);
            expect(store.has(`academic_report_snapshots/${prodSnapOtherSchool}`)).toBe(true);

            // Re-seed a stale archived snapshot for the re-closing term and verify executeAcademicClose clears ONLY that term
            store.set(`academic_report_snapshots/${prodSnapTarget}`, { schoolId: 'sch-1', academicYear: '2025/2026', term: 'First Term', classId: 'cls-4a', isArchived: true });
            await executeAcademicClose('sch-1', '2025-2026_T1', 'dir-1', { db });
            expect(store.has(`academic_report_snapshots/${prodSnapTarget}`)).toBe(false);
            expect(store.has(`academic_report_snapshots/${prodSnapOtherTerm}`)).toBe(true);
            expect(store.has(`academic_report_snapshots/${prodSnapOtherSchool}`)).toBe(true);
        });

        it('ACAD-20 & ACAD-21: executeAcademicClose derives 50/50 from issued cards (not live 30/70), preserves locked root on re-close, and records unspecified rankingPolicy when unconfigured', async () => {
            const { executeAcademicClose } = await import('../../functions/src/academic-rollover');
            const store = new Map<string, Record<string, any>>([
                // Live school settings already moved to 30/70 and have NO rankingPolicy configured
                ['schoolSettings/sch-1', { currentAcademicYear: '2026-2027', currentTerm: 'First Term', caWeight: 30, examWeight: 70 }],
                ['schoolSettings/sch-1/terms/2025-2026_T1', { termId: '2025-2026_T1', academicYear: '2025-2026', term: 'First Term' }],
                // Issued report cards carry unanimous 50/50 provenance
                ['report-cards/rc_st1', { schoolId: 'sch-1', studentId: 'st1', academicYear: '2025-2026', term: 'First Term', caWeight: 50, examWeight: 50, overallTotal: 78 }],
            ]);
            const mkRef = (path: string): any => ({
                path,
                id: path.split('/').pop(),
                collection: (name: string) => mkCol(`${path}/${name}`),
                get: async () => {
                    const data = store.get(path);
                    return { exists: data !== undefined, id: path.split('/').pop(), data: () => data };
                },
                set: async (d: any, o?: any) => { store.set(path, o?.merge ? { ...(store.get(path) || {}), ...d } : d); },
            });
            const mkCol = (colPath: string, filters: Array<[string, any]> = []): any => ({
                doc: (id: string) => mkRef(`${colPath}/${id}`),
                add: async (d: any) => { store.set(`${colPath}/auto_${store.size}`, d); },
                where: (f: string, _op: string, v: any) => mkCol(colPath, [...filters, [f, v]]),
                get: async () => {
                    const docs = [...store.entries()]
                        .filter(([p]) => p.startsWith(colPath + '/') && !p.slice(colPath.length + 1).includes('/'))
                        .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
                        .map(([p, d]) => ({ id: p.split('/').pop()!, ref: mkRef(p), data: () => d }));
                    return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
                },
            });
            const db: any = {
                collection: (name: string) => mkCol(name),
                runTransaction: async (fn: any) => fn({
                    get: async (ref: any) => ref.get(),
                    set: (ref: any, d: any, o?: any) => { store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d); },
                }),
                batch: () => {
                    const ops: Array<() => void> = [];
                    return {
                        set: (ref: any, d: any, o?: any) => ops.push(() => store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d)),
                        update: (ref: any, d: any) => ops.push(() => store.set(ref.path, { ...(store.get(ref.path) || {}), ...d })),
                        delete: (ref: any) => ops.push(() => { store.delete(ref.path); }),
                        commit: async () => { ops.forEach(fn => fn()); },
                    };
                },
            };

            await executeAcademicClose('sch-1', '2025-2026_T1', 'dir-1', { db });
            const rootCfg = store.get('academicPeriodConfigs/sch-1__2025-2026_T1');
            expect(rootCfg?.defaultWeights).toEqual({ caWeight: 50, examWeight: 50 });
            expect(rootCfg?.provenanceSource).toBe('frozen_cards');
            expect(rootCfg?.rankingPolicy).toBe('unspecified');

            // School moves to 40/60 and re-closes term: root historical_locked weights MUST remain 50/50 while rev_0002 is appended
            store.set('schoolSettings/sch-1', { currentAcademicYear: '2026-2027', currentTerm: 'First Term', caWeight: 40, examWeight: 60 });
            await executeAcademicClose('sch-1', '2025-2026_T1', 'dir-1', { db });
            const rootAfter = store.get('academicPeriodConfigs/sch-1__2025-2026_T1');
            expect(rootAfter?.defaultWeights).toEqual({ caWeight: 50, examWeight: 50 });
            expect(rootAfter?.latestRevisionId).toBe('rev_0002');
            expect(store.has('academicPeriodConfigs/sch-1__2025-2026_T1/revisions/rev_0001')).toBe(true);
            expect(store.has('academicPeriodConfigs/sch-1__2025-2026_T1/revisions/rev_0002')).toBe(true);
        });

        it('ACAD-21 & ACAD-03 & ACAD-13: unified ranking resolver and production integration in Report Card Manager and My Grades', async () => {
            const { resolveEffectiveRankingPolicy } = await import('./academic-ranking');
            const fs = await import('node:fs');
            const path = await import('node:path');

            // Unconfigured school -> consistent total_then_average (not divergent average vs total_then_average)
            expect(resolveEffectiveRankingPolicy({ isBece: false, periodConfigRankingPolicy: 'unspecified', schoolRankingPolicy: null })).toBe('total_then_average');
            expect(resolveEffectiveRankingPolicy({ isBece: false, periodConfigRankingPolicy: 'average', schoolRankingPolicy: 'total_marks' })).toBe('average');
            expect(resolveEffectiveRankingPolicy({ isBece: true, periodConfigRankingPolicy: 'average', schoolRankingPolicy: 'total_marks' })).toBe('bece_aggregate');

            const rcManager = fs.readFileSync(path.resolve(process.cwd(), 'src/app/dashboard/report-cards/report-card-manager.tsx'), 'utf8');
            const myGrades = fs.readFileSync(path.resolve(process.cwd(), 'src/app/dashboard/my-grades/page.tsx'), 'utf8');
            const masterSheet = fs.readFileSync(path.resolve(process.cwd(), 'src/app/dashboard/reports/academics/page.tsx'), 'utf8');

            expect(rcManager).toContain('resolveAcademicPeriodConfig');
            expect(rcManager).toContain('resolveEffectiveRankingPolicy');
            expect(rcManager).toContain('term_report_cards_archive');
            expect(myGrades).toContain('resolveAcademicPeriodConfig');
            expect(masterSheet).toContain('resolveEffectiveRankingPolicy');
            expect(masterSheet).toContain('termId: buildTermId(selectedYear, selectedTerm)');
        });

        it('ACAD-20 deliberate 50/50 -> 40/60 re-issue updates current official root while preserving immutable rev_0001, plus ACAD-18 atomic batch & ACAD-13 error states', async () => {
            const { executeAcademicClose } = await import('../../functions/src/academic-rollover');
            const fs = await import('node:fs');
            const path = await import('node:path');

            const store = new Map<string, Record<string, any>>([
                ['schoolSettings/sch-1', { currentAcademicYear: '2026-2027', currentTerm: 'First Term', caWeight: 30, examWeight: 70 }],
                ['schoolSettings/sch-1/terms/2025-2026_T1', { termId: '2025-2026_T1', academicYear: '2025-2026', term: 'First Term' }],
                ['report-cards/rc_st1', { schoolId: 'sch-1', studentId: 'st1', academicYear: '2025-2026', term: 'First Term', caWeight: 50, examWeight: 50, overallTotal: 78 }],
            ]);
            const mkRef = (p: string): any => ({
                path: p,
                id: p.split('/').pop(),
                collection: (name: string) => mkCol(`${p}/${name}`),
                get: async () => {
                    const data = store.get(p);
                    return { exists: data !== undefined, id: p.split('/').pop(), data: () => data };
                },
                set: async (d: any, o?: any) => { store.set(p, o?.merge ? { ...(store.get(p) || {}), ...d } : d); },
            });
            const mkCol = (colPath: string, filters: Array<[string, any]> = []): any => ({
                doc: (id: string) => mkRef(`${colPath}/${id}`),
                add: async (d: any) => { store.set(`${colPath}/auto_${store.size}`, d); },
                where: (f: string, _op: string, v: any) => mkCol(colPath, [...filters, [f, v]]),
                get: async () => {
                    const docs = [...store.entries()]
                        .filter(([p]) => p.startsWith(colPath + '/') && !p.slice(colPath.length + 1).includes('/'))
                        .filter(([, d]) => filters.every(([f, v]) => d[f] === v))
                        .map(([p, d]) => ({ id: p.split('/').pop()!, ref: mkRef(p), data: () => d }));
                    return { docs, forEach: (cb: any) => docs.forEach(cb), empty: docs.length === 0, size: docs.length };
                },
            });
            const db: any = {
                collection: (name: string) => mkCol(name),
                runTransaction: async (fn: any) => fn({
                    get: async (ref: any) => ref.get(),
                    set: (ref: any, d: any, o?: any) => { store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d); },
                }),
                batch: () => {
                    const ops: Array<() => void> = [];
                    return {
                        set: (ref: any, d: any, o?: any) => ops.push(() => store.set(ref.path, o?.merge ? { ...(store.get(ref.path) || {}), ...d } : d)),
                        update: (ref: any, d: any) => ops.push(() => store.set(ref.path, { ...(store.get(ref.path) || {}), ...d })),
                        delete: (ref: any) => ops.push(() => { store.delete(ref.path); }),
                        commit: async () => { ops.forEach(fn => fn()); },
                    };
                },
            };

            // Initial close at 50/50
            await executeAcademicClose('sch-1', '2025-2026_T1', 'dir-1', { db });
            expect(store.get('academicPeriodConfigs/sch-1__2025-2026_T1')?.defaultWeights).toEqual({ caWeight: 50, examWeight: 50 });

            // Deliberate correction: re-issue card at 40/60 and re-close
            store.set('report-cards/rc_st1', { schoolId: 'sch-1', studentId: 'st1', academicYear: '2025-2026', term: 'First Term', caWeight: 40, examWeight: 60, overallTotal: 80 });
            await executeAcademicClose('sch-1', '2025-2026_T1', 'dir-1', { db });

            // Original immutable rev_0001 and initialLockedWeights stay 50/50; current official root and rev_0002 advance to 40/60
            expect(store.get('academicPeriodConfigs/sch-1__2025-2026_T1/revisions/rev_0001')?.defaultWeights).toEqual({ caWeight: 50, examWeight: 50 });
            expect(store.get('academicPeriodConfigs/sch-1__2025-2026_T1/revisions/rev_0002')?.defaultWeights).toEqual({ caWeight: 40, examWeight: 60 });
            expect(store.get('academicPeriodConfigs/sch-1__2025-2026_T1')?.initialLockedWeights).toEqual({ caWeight: 50, examWeight: 50 });
            expect(store.get('academicPeriodConfigs/sch-1__2025-2026_T1')?.defaultWeights).toEqual({ caWeight: 40, examWeight: 60 });
            expect(store.get('academicPeriodConfigs/sch-1__2025-2026_T1')?.latestRevisionId).toBe('rev_0002');

            // ACAD-18 atomic writeBatch & ACAD-13 Version History error states
            const academicsClient = fs.readFileSync(path.resolve(process.cwd(), 'src/app/dashboard/academics/academics-client.tsx'), 'utf8');
            const rcManager = fs.readFileSync(path.resolve(process.cwd(), 'src/app/dashboard/report-cards/report-card-manager.tsx'), 'utf8');
            expect(academicsClient).toContain('const batch = writeBatch(firestore)');
            expect(academicsClient).toContain('await batch.commit()');
            expect(rcManager).toContain('permission_denied');
            expect(rcManager).toContain('Retry Archive Retrieval');
        });

        it('Master Sheet pre-release check: queries only authoritative ruled collections and surfaces retrieval failures explicitly', async () => {
            const fs = await import('node:fs');
            const path = await import('node:path');
            const masterSheet = fs.readFileSync(path.resolve(process.cwd(), 'src/app/dashboard/reports/academics/page.tsx'), 'utf8');
            // Redundant unruled legacy collection queries must NOT be issued by Master Sheet
            expect(masterSheet).not.toContain("readScopedByClassAndYear<any>('grades')");
            expect(masterSheet).not.toContain("readScopedByClassAndYear<any>('reportCards')");
            expect(masterSheet).not.toContain("readScopedByClassAndYear<any>('marks')");
            // Authoritative ruled collections remain queried
            expect(masterSheet).toContain("readScopedByClassAndYear<Assessment>('assessments')");
            expect(masterSheet).toContain("readScopedByClassAndYear<any>('report-cards')");
            expect(masterSheet).toContain("readScopedByClassAndYear<any>('term_report_cards')");
            // Failed authoritative retrievals must never silently degrade to zero/empty data or poison snapshots
            expect(masterSheet).toContain('error: assessmentsError');
            expect(masterSheet).toContain('error: studentsError');
            expect(masterSheet).toContain('error: reportCardsError');
            expect(masterSheet).toContain('error: termReportCardsError');
            expect(masterSheet).toContain('!hasRetrievalError');
            expect(masterSheet).toContain('Academic Data Retrieval Failed');
            expect(masterSheet).toContain('Retry Retrieval');
        });

        it('Pre-release residual check (B.1 & B.2): status-only transitions and studentId reassignment invalidate freshness while pure archival toggles remain no-ops', async () => {
            const { isNoOpForProfileAndVersion } = await import('../../functions/src/academic-summary');
            const base = {
                schoolId: 'sch-1',
                classId: 'cls-4a',
                subjectId: 'math',
                studentId: 'stu-1',
                academicYear: '2026-2027',
                term: 'First Term',
                termId: '2026-2027_T1',
                assessmentType: 'Class Exercise (CA)',
                assessmentName: 'Test 1',
                score: 0,
                maxScore: 20,
                status: 'recorded',
                isArchived: false,
            };

            // B.1: status-only transitions MUST invalidate freshness (not no-op)
            expect(isNoOpForProfileAndVersion(base, { ...base, status: 'absent' })).toBe(false);
            expect(isNoOpForProfileAndVersion(base, { ...base, status: 'exempt' })).toBe(false);
            expect(isNoOpForProfileAndVersion(base, { ...base, status: 'missing' })).toBe(false);
            expect(isNoOpForProfileAndVersion({ ...base, status: 'absent' }, { ...base, status: 'recorded' })).toBe(false);

            // B.2: student reassignment MUST invalidate freshness (not no-op)
            expect(isNoOpForProfileAndVersion(base, { ...base, studentId: 'stu-2' })).toBe(false);

            // Pure archival toggle during term close/unlock remains a 0-scan no-op
            expect(isNoOpForProfileAndVersion(base, { ...base, isArchived: true })).toBe(true);
        });
    });
});
