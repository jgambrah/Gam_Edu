import {
    computeUnifiedSubjectScore,
    isSummaryOrPreAggregatedRecord,
    type AcademicSeriesId,
    type SubjectCaProfile,
    type SubjectScoreBreakdown,
} from '@/lib/academic-series';
import type { AssessmentEntryStatus } from '@/lib/assessment-validation';

/**
 * Current Master Score Sheet / Academic Report snapshot calculation version.
 * Version 4 invalidates pre-fix (v2/v3) snapshots that could have mixed saved Report Card
 * summary rows into raw `assessments` during CA calculation.
 */
export const ACADEMIC_SNAPSHOT_CALC_VERSION = 4;

export type AcademicRecordKind =
    | 'raw_assessment'
    | 'nested_assessment'
    | 'pre_aggregated_subject'
    | 'report_card_summary';

export type AuthoritativeSourceUsed =
    | 'raw_assessments'
    | 'nested_assessments'
    | 'legacy_summary';

export interface SubjectScoreResolution {
    ca: number | null;
    exam: number | null;
    total: number;
    hasCa: boolean;
    hasExam: boolean;
    isSingleExamOnly: boolean;
    rawObtained?: number;
    rawMax?: number;
    rawDisplay?: string;
    sourceUsed: AuthoritativeSourceUsed;
    hasConflict: boolean;
    conflictDetails?: string;
    historicalWeightsMissing?: boolean;
    invalidRecordCount?: number;
    hasInvalidRecords?: boolean;
    dataQualityFlags?: string[];
    missingComponents?: Array<'ca' | 'exam'>;
    isIncomplete?: boolean;
    isSubjectExempt?: boolean;
    isSubjectDeferred?: boolean;
    componentStatuses?: { ca?: AssessmentEntryStatus; exam?: AssessmentEntryStatus };
    breakdown?: SubjectScoreBreakdown;
    effectiveCaWeight: number;
    effectiveExamWeight: number;
}

const COLLECTION_PRECEDENCE: Record<string, number> = {
    'assessments': 1,
    'grades': 2,
    'marks': 3,
    'student-embedded': 4,
    'report-cards-nested': 5,
    'term_report_cards-nested': 6,
    'reportCards-nested': 7,
    'report-cards': 10,
    'term_report_cards': 11,
    'reportCards': 12,
};

function sourceRank(source?: string): number {
    if (!source) return 99;
    return COLLECTION_PRECEDENCE[source] ?? 50;
}

function toTimestampMs(v: any): number {
    if (!v) return 0;
    if (typeof v === 'number') return Number.isFinite(v) ? v : 0;
    if (typeof v.toMillis === 'function') return v.toMillis();
    if (typeof v.seconds === 'number') return v.seconds * 1000 + Math.floor((v.nanoseconds || 0) / 1e6);
    const parsed = Date.parse(String(v));
    return Number.isFinite(parsed) ? parsed : 0;
}

function parseFiniteNum(v: any): number | null {
    if (v === undefined || v === null || v === '') return null;
    const n = Number(v);
    return Number.isFinite(n) ? n : null;
}

/**
 * Classifies any candidate record into one of the four explicit academic record kinds.
 */
export function classifyAcademicRecordKind(record: any): AcademicRecordKind {
    if (!record || typeof record !== 'object') return 'raw_assessment';
    if (
        record._recordKind === 'raw_assessment' ||
        record._recordKind === 'nested_assessment' ||
        record._recordKind === 'pre_aggregated_subject' ||
        record._recordKind === 'report_card_summary'
    ) {
        return record._recordKind;
    }
    const src = String(record._source || '');
    if (src.endsWith('-nested')) {
        return 'nested_assessment';
    }
    if (
        record._isReportCardSummary === true ||
        src === 'report-cards' ||
        src === 'reportCards' ||
        src === 'term_report_cards' ||
        String(record.assessmentType || '').trim().toLowerCase() === 'terminal report summary'
    ) {
        return 'report_card_summary';
    }
    if (isSummaryOrPreAggregatedRecord(record)) {
        return 'pre_aggregated_subject';
    }
    return 'raw_assessment';
}

function isSyntheticDocId(id: string): boolean {
    return !id || id.startsWith('rc_') || id.startsWith('grade_');
}

function normalizeRawItem(a: any, isMidTermSeries: boolean) {
    const score =
        a.score ??
        a.marks ??
        a.mark ??
        a.gradeScore ??
        (isMidTermSeries ? (a.midSem ?? a.midTerm) : undefined) ??
        0;
    const maxScore = a.maxScore ?? a.totalMarks ?? a.maxMark ?? 100;
    return { ...a, score, maxScore };
}

/**
 * Deduplicates raw/nested assessment records deterministically without collapsing
 * distinct legitimate assessments from the same collection (which carry distinct Firestore doc IDs).
 *
 * - Exact duplicate Firestore document IDs (non-synthetic) are collapsed, preferring higher-precedence collections.
 * - Cross-collection duplicates (e.g. same assessment mirrored in `assessments` AND `grades` or `report-cards-nested`)
 *   with identical student, subject, type, name, score, maxScore, and scope are collapsed to the highest-precedence copy.
 */
export function deduplicateRawAssessments(
    records: any[],
    options?: {
        expectedSchoolId?: string | null;
        canonicalStudentId?: (a: any) => string;
        canonicalSubjectKey?: (a: any) => string;
    }
): any[] {
    if (!records || records.length === 0) return [];
    const expectedSchoolId = options?.expectedSchoolId ? String(options.expectedSchoolId).trim() : null;

    // Sort by collection precedence first so authoritative `assessments` always wins over `grades`/`marks`/`nested`
    const sorted = [...records]
        .filter(a => {
            if (!a || typeof a !== 'object') return false;
            if (expectedSchoolId && a.schoolId && String(a.schoolId).trim() !== expectedSchoolId) {
                return false;
            }
            return true;
        })
        .sort((a, b) => sourceRank(a._source) - sourceRank(b._source));

    const seenDocIds = new Set<string>();
    // Maps content fingerprint -> Set of sources that already emitted it (so identical entries in DIFFERENT
    // collections are deduplicated, while two genuinely distinct assessments with different doc IDs in the
    // SAME collection are preserved).
    const seenCrossSourceFingerprints = new Map<string, string>();
    const result: any[] = [];

    for (const item of sorted) {
        const docId = typeof item.id === 'string' ? item.id.trim() : '';
        if (docId && !isSyntheticDocId(docId)) {
            if (seenDocIds.has(docId)) continue;
        }

        const stuKey = options?.canonicalStudentId
            ? options.canonicalStudentId(item)
            : String(item.studentId || item.studentDocId || item.uid || '').trim();
        const subKey = options?.canonicalSubjectKey
            ? options.canonicalSubjectKey(item)
            : String(item.subjectId || item.subjectName || '').trim().toLowerCase();
        const typeKey = String(item.assessmentType || '').trim().toLowerCase();
        const nameKey = String(item.assessmentName || '').trim().toLowerCase();
        const scopeKey = String(item.reportScope || item.mockSeries || '').trim().toLowerCase();
        const scoreVal = item.score ?? item.marks ?? item.mark ?? item.gradeScore ?? '';
        const maxVal = item.maxScore ?? item.totalMarks ?? item.maxMark ?? '';
        const src = String(item._source || 'assessments');

        const fingerprint = `${stuKey}|${subKey}|${typeKey}|${nameKey}|${scopeKey}|${scoreVal}|${maxVal}`;
        const existingSrc = seenCrossSourceFingerprints.get(fingerprint);
        if (existingSrc && existingSrc !== src) {
            // Cross-collection duplicate: keep the higher-precedence collection already added
            continue;
        }

        if (docId && !isSyntheticDocId(docId)) {
            seenDocIds.add(docId);
        }
        if (!existingSrc) {
            seenCrossSourceFingerprints.set(fingerprint, src);
        }
        result.push(item);
    }

    return result;
}

/**
 * Selects the authoritative class-wide raw assessment pool for a subject's CA denominator calculation.
 *
 * CRITICAL INTEGRITY INVARIANT:
 * Saved Report Card summaries and pre-aggregated subject records are STRICTLY EXCLUDED from the
 * class-wide pool, so saving a Report Card for 1 student (or all students) can NEVER inflate
 * `activeCaMax` or distort CA scores for any student in the class.
 */
export function selectClassRawAssessmentPool(
    classSubjectRecords: any[],
    options?: {
        expectedSchoolId?: string | null;
        isMidTermSeries?: boolean;
        canonicalStudentId?: (a: any) => string;
        canonicalSubjectKey?: (a: any) => string;
    }
): any[] {
    if (!classSubjectRecords || classSubjectRecords.length === 0) return [];
    const expectedSchoolId = options?.expectedSchoolId ? String(options.expectedSchoolId).trim() : null;

    const rawOnly: any[] = [];
    const nestedOnly: any[] = [];

    for (const r of classSubjectRecords) {
        if (!r || typeof r !== 'object') continue;
        if (expectedSchoolId && r.schoolId && String(r.schoolId).trim() !== expectedSchoolId) continue;
        const kind = classifyAcademicRecordKind(r);
        if (kind === 'raw_assessment') {
            rawOnly.push(r);
        } else if (kind === 'nested_assessment') {
            nestedOnly.push(r);
        }
        // `report_card_summary` and `pre_aggregated_subject` are NEVER added to the raw denominator pool
    }

    const chosen = rawOnly.length > 0 ? rawOnly : nestedOnly;
    const deduped = deduplicateRawAssessments(chosen, options);
    return deduped.map(a => normalizeRawItem(a, Boolean(options?.isMidTermSeries)));
}

/**
 * Resolves a single student's score for a single subject from mixed candidate records using
 * strict authoritative source precedence:
 *   1. Genuine raw assessment records (`assessments`, `grades` with score, `marks`, `student-embedded`)
 *   2. Nested historical assessment records (`sub.assessments[]` inside legacy report cards)
 *   3. Legacy summary / pre-aggregated subject records (ONLY when zero raw/nested assessments exist)
 */
export function scoreSubjectFromCandidateRecords(params: {
    series: AcademicSeriesId | string;
    studentRecords: any[];
    classSubjectRecords?: any[];
    classCaProfile?: SubjectCaProfile | null;
    caWeight: number;
    examWeight: number;
    expectedSchoolId?: string | null;
    isHistoricalPeriod?: boolean;
    absencePolicy?: 'zero' | 'exclude_from_denominator' | 'deferred';
    allowBonusMarks?: boolean;
    canonicalStudentId?: (a: any) => string;
    canonicalSubjectKey?: (a: any) => string;
}): SubjectScoreResolution | null {
    const series = (params.series || 'end_of_term') as AcademicSeriesId;
    const isMockSeries = typeof series === 'string' && series.startsWith('mock_');
    const isMidTermSeries = series === 'mid_term';
    const expectedSchoolId = params.expectedSchoolId ? String(params.expectedSchoolId).trim() : null;

    const scopedStudentRecords = (params.studentRecords || []).filter(r => {
        if (!r || typeof r !== 'object') return false;
        if (expectedSchoolId && r.schoolId && String(r.schoolId).trim() !== expectedSchoolId) return false;
        return true;
    });

    if (scopedStudentRecords.length === 0) return null;

    const rawRecords: any[] = [];
    const nestedRecords: any[] = [];
    const summaryRecords: any[] = [];

    for (const r of scopedStudentRecords) {
        const kind = classifyAcademicRecordKind(r);
        if (kind === 'raw_assessment') rawRecords.push(r);
        else if (kind === 'nested_assessment') nestedRecords.push(r);
        else summaryRecords.push(r);
    }

    // 1. Authoritative raw assessments (NEVER mixed with saved Report Card summaries!)
    if (rawRecords.length > 0) {
        const dedupedStudent = deduplicateRawAssessments(rawRecords, {
            expectedSchoolId,
            canonicalStudentId: params.canonicalStudentId,
            canonicalSubjectKey: params.canonicalSubjectKey,
        }).map(a => normalizeRawItem(a, isMidTermSeries));

        const classPool = selectClassRawAssessmentPool(
            params.classSubjectRecords && params.classSubjectRecords.length > 0
                ? params.classSubjectRecords
                : rawRecords,
            {
                expectedSchoolId,
                isMidTermSeries,
                canonicalStudentId: params.canonicalStudentId,
                canonicalSubjectKey: params.canonicalSubjectKey,
            }
        );

        const scored = computeUnifiedSubjectScore({
            series,
            studentItems: dedupedStudent,
            classSubjectItems: classPool,
            classCaProfile: params.classCaProfile,
            caWeight: params.caWeight,
            examWeight: params.examWeight,
            absencePolicy: params.absencePolicy,
            allowBonusMarks: params.allowBonusMarks,
        });

        if (!scored) return null;

        return {
            ca: scored.isSingleExamOnly ? null : (scored.hasCa === false && params.caWeight <= 0 ? null : scored.ca),
            exam: scored.exam,
            total: scored.total,
            hasCa: Boolean(scored.hasCa),
            hasExam: Boolean(scored.hasExam),
            isSingleExamOnly: scored.isSingleExamOnly,
            rawObtained: scored.rawObtained,
            rawMax: scored.rawMax,
            rawDisplay: scored.rawDisplay,
            sourceUsed: 'raw_assessments',
            hasConflict: false,
            ...(scored.hasInvalidRecords ? { invalidRecordCount: scored.invalidRecordCount, hasInvalidRecords: true } : {}),
            ...(scored.dataQualityFlags ? { dataQualityFlags: scored.dataQualityFlags } : {}),
            ...(scored.missingComponents ? { missingComponents: scored.missingComponents } : {}),
            ...(scored.isIncomplete ? { isIncomplete: true } : {}),
            ...(scored.isSubjectExempt ? { isSubjectExempt: true } : {}),
            ...(scored.isSubjectDeferred ? { isSubjectDeferred: true } : {}),
            ...(scored.componentStatuses ? { componentStatuses: scored.componentStatuses } : {}),
            ...(scored.breakdown ? { breakdown: scored.breakdown } : {}),
            effectiveCaWeight: scored.isSingleExamOnly ? 0 : params.caWeight,
            effectiveExamWeight: scored.isSingleExamOnly ? 100 : params.examWeight,
        };
    }

    // 2. Nested historical assessments (only when no raw assessments exist)
    if (nestedRecords.length > 0) {
        const dedupedNested = deduplicateRawAssessments(nestedRecords, {
            expectedSchoolId,
            canonicalStudentId: params.canonicalStudentId,
            canonicalSubjectKey: params.canonicalSubjectKey,
        }).map(a => normalizeRawItem(a, isMidTermSeries));

        const classPool = selectClassRawAssessmentPool(
            params.classSubjectRecords && params.classSubjectRecords.length > 0
                ? params.classSubjectRecords
                : nestedRecords,
            {
                expectedSchoolId,
                isMidTermSeries,
                canonicalStudentId: params.canonicalStudentId,
                canonicalSubjectKey: params.canonicalSubjectKey,
            }
        );

        const scored = computeUnifiedSubjectScore({
            series,
            studentItems: dedupedNested,
            classSubjectItems: classPool,
            classCaProfile: params.classCaProfile,
            caWeight: params.caWeight,
            examWeight: params.examWeight,
            absencePolicy: params.absencePolicy,
            allowBonusMarks: params.allowBonusMarks,
        });

        if (!scored) return null;

        return {
            ca: scored.isSingleExamOnly ? null : (scored.hasCa === false && params.caWeight <= 0 ? null : scored.ca),
            exam: scored.exam,
            total: scored.total,
            hasCa: Boolean(scored.hasCa),
            hasExam: Boolean(scored.hasExam),
            isSingleExamOnly: scored.isSingleExamOnly,
            rawObtained: scored.rawObtained,
            rawMax: scored.rawMax,
            rawDisplay: scored.rawDisplay,
            sourceUsed: 'nested_assessments',
            hasConflict: false,
            ...(scored.hasInvalidRecords ? { invalidRecordCount: scored.invalidRecordCount, hasInvalidRecords: true } : {}),
            ...(scored.dataQualityFlags ? { dataQualityFlags: scored.dataQualityFlags } : {}),
            ...(scored.missingComponents ? { missingComponents: scored.missingComponents } : {}),
            ...(scored.isIncomplete ? { isIncomplete: true } : {}),
            ...(scored.isSubjectExempt ? { isSubjectExempt: true } : {}),
            ...(scored.isSubjectDeferred ? { isSubjectDeferred: true } : {}),
            ...(scored.componentStatuses ? { componentStatuses: scored.componentStatuses } : {}),
            ...(scored.breakdown ? { breakdown: scored.breakdown } : {}),
            effectiveCaWeight: scored.isSingleExamOnly ? 0 : params.caWeight,
            effectiveExamWeight: scored.isSingleExamOnly ? 100 : params.examWeight,
        };
    }

    // 3. Legacy summary / pre-aggregated fallback (ONLY when zero raw/nested assessments exist)
    if (summaryRecords.length === 0) return null;

    // Extract normalized values for each summary candidate
    const parsedSummaries = summaryRecords.map(rec => {
        const directCa = parseFiniteNum(rec.caScore ?? rec.ca ?? rec.classScore);
        const directEx = parseFiniteNum(rec.examScore ?? rec.exam ?? rec.terminalExam);
        const directTot = parseFiniteNum(rec.totalScore ?? rec.finalScore ?? rec.percentage ?? rec.total);
        const recCaW = parseFiniteNum(rec.caWeight);
        const recExW = parseFiniteNum(rec.examWeight);
        const completeness = (directCa !== null ? 1 : 0) + (directEx !== null ? 1 : 0) + (directTot !== null ? 1 : 0);
        return {
            rec,
            directCa,
            directEx,
            directTot,
            recCaW,
            recExW,
            completeness,
            rank: sourceRank(rec._source),
            updatedMs: Math.max(toTimestampMs(rec.updatedAt), toTimestampMs(rec.createdAt)),
            id: String(rec.id || ''),
        };
    }).filter(s => s.directTot !== null || s.directCa !== null || s.directEx !== null);

    if (parsedSummaries.length === 0) return null;

    // Deterministic ordering: collection precedence -> latest updatedAt -> completeness -> lexicographic id
    parsedSummaries.sort((a, b) => {
        if (a.rank !== b.rank) return a.rank - b.rank;
        if (b.updatedMs !== a.updatedMs) return b.updatedMs - a.updatedMs;
        if (b.completeness !== a.completeness) return b.completeness - a.completeness;
        return a.id.localeCompare(b.id);
    });

    // Detect conflicts across distinct legacy summary records (after collapsing exact duplicates)
    const distinctValueKeys = new Set(
        parsedSummaries.map(s => `${s.directCa ?? 'null'}|${s.directEx ?? 'null'}|${s.directTot ?? 'null'}`)
    );
    const hasConflict = distinctValueKeys.size > 1;
    const conflictDetails = hasConflict
        ? `Conflicting legacy summaries detected (${distinctValueKeys.size} distinct score variants across ${parsedSummaries.length} records); selected ${parsedSummaries[0].rec._source || 'summary'}`
        : undefined;

    const winner = parsedSummaries[0];
    const hasHistoricalWeights = winner.recCaW !== null && winner.recExW !== null;
    const effCaW = isMockSeries ? 0 : (winner.recCaW ?? params.caWeight);
    const effExW = isMockSeries ? 100 : (winner.recExW ?? params.examWeight);
    const historicalWeightsMissing = Boolean(params.isHistoricalPeriod && !isMockSeries && !hasHistoricalWeights);

    // Total-only legacy record: preserve stored total, DO NOT invent CA or Exam components!
    if (winner.directTot !== null && winner.directCa === null && winner.directEx === null) {
        const total = Math.min(100, Math.max(0, Math.round(winner.directTot)));
        return {
            ca: null,
            exam: isMockSeries ? total : null,
            total,
            hasCa: false,
            hasExam: isMockSeries,
            isSingleExamOnly: isMockSeries || Boolean(winner.rec.isSingleExamOnly),
            sourceUsed: 'legacy_summary',
            hasConflict,
            conflictDetails,
            historicalWeightsMissing,
            effectiveCaWeight: effCaW,
            effectiveExamWeight: effExW,
        };
    }

    // Component-bearing legacy record: preserve exact stored CA and Exam (including genuine 0).
    // Only clamp to `effCaW` / `effExW` when historical weights are explicitly recorded on the
    // summary; when historical weights are missing, preserve the stored values within [0, 100]
    // rather than silently truncating them to the school's current-term weights!
    const caCap = hasHistoricalWeights ? effCaW : 100;
    const examCap = isMockSeries ? 100 : (hasHistoricalWeights ? effExW : 100);
    const ca = winner.directCa !== null
        ? Math.min(caCap, Math.max(0, Math.round(winner.directCa)))
        : null;
    const exam = winner.directEx !== null
        ? Math.min(examCap, Math.max(0, Math.round(winner.directEx)))
        : null;
    const total = winner.directTot !== null
        ? Math.min(100, Math.max(0, Math.round(winner.directTot)))
        : Math.min(100, Math.max(0, (ca ?? 0) + (exam ?? 0)));

    return {
        ca,
        exam,
        total,
        hasCa: ca !== null,
        hasExam: exam !== null,
        isSingleExamOnly: isMockSeries || Boolean(winner.rec.isSingleExamOnly),
        sourceUsed: 'legacy_summary',
        hasConflict,
        conflictDetails,
        historicalWeightsMissing,
        effectiveCaWeight: effCaW,
        effectiveExamWeight: effExW,
    };
}

/**
 * Determines whether a cached `academic_report_snapshots` document is fresh and safe to display.
 *
 * - Rejects any snapshot whose `calcVersion` is below `ACADEMIC_SNAPSHOT_CALC_VERSION` (invalidating
 *   v2/v3 caches that could carry contaminated CA totals).
 * - ACAD-03 (Historical Integrity): An archived (closed-term) v4 snapshot built under its own historical
 *   weights is PRESERVED as valid even if the school later changes current live weights or grading scales,
 *   preventing silent historical recalculation and overwrite.
 * - ACAD-10 (Snapshot Freshness): For active (non-archived) snapshots, verifies `builtAt >= lastMarkWriteAt`,
 *   `markVersion`, weights, and optional `configVersion`, `gradingSystemHash`, `rosterSignature`, and
 *   `subjectSignature` dependencies.
 */
export function isAcademicSnapshotUsable(params: {
    snapshot: any | null | undefined;
    targetSeries: AcademicSeriesId | string;
    targetClassId: string;
    targetWeights: { caWeight: number; examWeight: number };
    lastMarkWriteAtMs: number;
    currentMarkVersion?: number;
    hasMarkVersionOnClassAvg?: boolean;
    targetConfigVersion?: number | null;
    targetConfigRevisionId?: string | null;
    targetGradingSystemHash?: string | null;
    targetRosterSignature?: string | null;
    targetSubjectSignature?: string | null;
    targetRankingPolicy?: string | null;
    targetAbsencePolicy?: string | null;
    targetAggregationPolicy?: string | null;
    targetRosterBasis?: string | null;
}): boolean {
    const data = params.snapshot;
    if (!data || typeof data !== 'object') return false;
    if (data.calcVersion !== ACADEMIC_SNAPSHOT_CALC_VERSION) return false;

    const snapSeries = (data.reportSeries || 'end_of_term') as AcademicSeriesId;
    if (snapSeries !== params.targetSeries) return false;
    if (data.classId !== params.targetClassId) return false;

    // ACAD-03: Preserve closed-term archived v4 snapshots under their historical configuration;
    // never mark an archived snapshot stale merely because current-term weights changed later.
    if (data.isArchived === true) {
        return true;
    }

    const weightsMatch =
        (data.caWeight === undefined || data.caWeight === params.targetWeights.caWeight) &&
        (data.examWeight === undefined || data.examWeight === params.targetWeights.examWeight);

    const configVersionMatch =
        params.targetConfigVersion === undefined ||
        params.targetConfigVersion === null ||
        data.configVersion === undefined ||
        data.configVersion === params.targetConfigVersion;

    const configRevisionMatch =
        !params.targetConfigRevisionId ||
        !data.configRevisionId ||
        data.configRevisionId === params.targetConfigRevisionId;

    const gradingHashMatch =
        !params.targetGradingSystemHash ||
        !data.gradingSystemHash ||
        data.gradingSystemHash === params.targetGradingSystemHash;

    const rosterMatch =
        !params.targetRosterSignature ||
        !data.rosterSignature ||
        data.rosterSignature === params.targetRosterSignature;

    const subjectMatch =
        !params.targetSubjectSignature ||
        !data.subjectSignature ||
        data.subjectSignature === params.targetSubjectSignature;

    const rankingPolicyMatch =
        !params.targetRankingPolicy ||
        !data.rankingPolicy ||
        data.rankingPolicy === params.targetRankingPolicy;

    const absencePolicyMatch =
        !params.targetAbsencePolicy ||
        !data.absencePolicy ||
        data.absencePolicy === params.targetAbsencePolicy;

    const aggregationPolicyMatch =
        !params.targetAggregationPolicy ||
        !data.aggregationPolicy ||
        data.aggregationPolicy === params.targetAggregationPolicy;

    const rosterBasisMatch =
        !params.targetRosterBasis ||
        !data.rosterBasis ||
        data.rosterBasis === params.targetRosterBasis;

    const snapBuiltAtMs = toTimestampMs(data.builtAt);
    const markVersionOk =
        !params.hasMarkVersionOnClassAvg ||
        Number(data.markVersion ?? 0) >= Number(params.currentMarkVersion ?? 0);

    return (
        snapBuiltAtMs > 0 &&
        snapBuiltAtMs >= params.lastMarkWriteAtMs &&
        markVersionOk &&
        weightsMatch &&
        configVersionMatch &&
        configRevisionMatch &&
        gradingHashMatch &&
        rosterMatch &&
        subjectMatch &&
        rankingPolicyMatch &&
        absencePolicyMatch &&
        aggregationPolicyMatch &&
        rosterBasisMatch
    );
}
