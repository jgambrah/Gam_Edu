import { ACADEMIC_SNAPSHOT_CALC_VERSION } from '@/lib/academic-source-selection';

export interface PublishedReportCardRevisionEntry {
    revisionNumber: number;
    revisionId: string;
    previousStatus: string | null;
    previousPublishedAt: string | null;
    previousAcademicYear: string | null;
    previousTerm: string | null;
    previousReportSeries: string | null;
    previousOverallAverage: number | null;
    previousOverallTotal: number | null;
    previousTotalSubjects: number | null;
    previousClassPosition: string | number | null;
    previousCaWeight: number | null;
    previousExamWeight: number | null;
    previousGradingSystemHash: string | null;
    previousRankingPolicy: string | null;
    previousRows: Array<{
        subjectId?: string;
        subjectName?: string;
        ca?: number | null;
        exam?: number | null;
        total?: number | null;
        grade?: string | null;
        remark?: string | null;
    }>;
    previousClassTeacherComment: string | null;
    previousHeadmasterComment: string | null;
    previousHeadmasterName: string | null;
    previousHeadmasterSignedAt: string | null;
    previousHeadmasterSignatureUrl: string | null;
    previousDigitalFingerprint: string | null;
    correctionReason: string;
    revisedBy: string;
    revisedByName: string;
    revisedAt: string;
    configDocId: string | null;
    configRevisionId: string | null;
    configVersion: number | null;
    calcVersion: number;
}

export interface PublishedRevisionBuildResult {
    revisionNumber: number;
    revisionId: string;
    revisionEntry: PublishedReportCardRevisionEntry;
    revisionHistory: PublishedReportCardRevisionEntry[];
    lastRevisionReason: string;
    lastRevisedBy: string;
    lastRevisedAt: string;
    auditAction: 'AMEND_PUBLISHED_REPORT_CARD';
    auditDetails: string;
}

/**
 * Builds an immutable, traceable revision patch whenever an authorised officer amends or
 * re-signs an already `Published` Report Card (ACAD-09).
 *
 * Preserves full reproducible official report evidence (rows, grades, remarks, averages,
 * positions, signatures, approval/publication metadata, historical config & calc provenance).
 * Throws if `correctionReason` or `revisedBy` is blank so official published results can never
 * be silently overwritten.
 */
export function buildPublishedReportCardRevision(params: {
    existingCard: any;
    updatedCard: any;
    correctionReason: string;
    revisedBy: string;
    revisedByName: string;
    configDocId?: string | null;
    configRevisionId?: string | null;
    configVersion?: number | null;
    nowIso?: string;
}): PublishedRevisionBuildResult {
    const reason = String(params.correctionReason || '').trim();
    if (!reason) {
        throw new Error('A correction reason is required before amending a Published report card.');
    }
    const actor = String(params.revisedBy || '').trim();
    if (!actor) {
        throw new Error('An authorised officer identity is required to amend a Published report card.');
    }

    const existing = params.existingCard || {};
    const prevHistory: PublishedReportCardRevisionEntry[] = Array.isArray(existing.revisionHistory)
        ? existing.revisionHistory
        : [];
    const nextRevisionNumber = (typeof existing.revisionNumber === 'number' ? existing.revisionNumber : prevHistory.length) + 1;
    const revisionId = `rev_${String(nextRevisionNumber).padStart(4, '0')}`;
    const nowIso = params.nowIso || new Date().toISOString();

    const prevRows = Array.isArray(existing.rows)
        ? existing.rows.map((r: any) => ({
            ...(r?.subjectId ? { subjectId: r.subjectId } : {}),
            subjectName: r?.subjectName ?? undefined,
            ca: r?.ca ?? null,
            exam: r?.exam ?? null,
            total: r?.total ?? null,
            grade: r?.grade ?? null,
            ...(r?.remark !== undefined ? { remark: r.remark ?? null } : {}),
        }))
        : [];

    const entry: PublishedReportCardRevisionEntry = {
        revisionNumber: nextRevisionNumber,
        revisionId,
        previousStatus: existing.status ?? null,
        previousPublishedAt: existing.publishedAt ? String(existing.publishedAt) : (existing.headmasterSignedAt ? String(existing.headmasterSignedAt) : null),
        previousAcademicYear: existing.academicYear ?? null,
        previousTerm: existing.term ?? null,
        previousReportSeries: existing.reportSeries ?? 'end_of_term',
        previousOverallAverage: typeof existing.overallAverage === 'number' ? existing.overallAverage : null,
        previousOverallTotal: typeof existing.overallTotal === 'number' ? existing.overallTotal : null,
        previousTotalSubjects: typeof existing.totalSubjects === 'number' ? existing.totalSubjects : prevRows.length,
        previousClassPosition: existing.classPosition ?? null,
        previousCaWeight: typeof existing.caWeight === 'number' ? existing.caWeight : null,
        previousExamWeight: typeof existing.examWeight === 'number' ? existing.examWeight : null,
        previousGradingSystemHash: existing.gradingSystemHash ?? null,
        previousRankingPolicy: existing.rankingPolicy ?? null,
        previousRows: prevRows,
        previousClassTeacherComment: existing.classTeacherComment ?? null,
        previousHeadmasterComment: existing.headmasterComment ?? null,
        previousHeadmasterName: existing.headmasterName ?? null,
        previousHeadmasterSignedAt: existing.headmasterSignedAt ? String(existing.headmasterSignedAt) : null,
        previousHeadmasterSignatureUrl: existing.headmasterSignatureUrl ?? null,
        previousDigitalFingerprint: existing.digitalFingerprint ?? null,
        correctionReason: reason,
        revisedBy: actor,
        revisedByName: String(params.revisedByName || actor).trim(),
        revisedAt: nowIso,
        configDocId: params.configDocId ?? existing.configDocId ?? null,
        configRevisionId: params.configRevisionId ?? existing.configRevisionId ?? null,
        configVersion: params.configVersion ?? existing.configVersion ?? null,
        calcVersion: ACADEMIC_SNAPSHOT_CALC_VERSION,
    };

    const nextAvg = typeof params.updatedCard?.overallAverage === 'number' ? params.updatedCard.overallAverage : null;
    const nextPos = params.updatedCard?.classPosition ?? null;
    const stuName = `${params.updatedCard?.student?.firstName || existing.student?.firstName || ''} ${params.updatedCard?.student?.lastName || existing.student?.lastName || ''}`.trim() || existing.studentId || 'Student';

    return {
        revisionNumber: nextRevisionNumber,
        revisionId,
        revisionEntry: entry,
        revisionHistory: [...prevHistory, entry],
        lastRevisionReason: reason,
        lastRevisedBy: actor,
        lastRevisedAt: nowIso,
        auditAction: 'AMEND_PUBLISHED_REPORT_CARD',
        auditDetails: `Amended published report card (${revisionId}) for ${stuName}: prevAvg=${entry.previousOverallAverage ?? 'N/A'} -> newAvg=${nextAvg ?? 'N/A'}, prevPos=${entry.previousClassPosition ?? 'N/A'} -> newPos=${nextPos ?? 'N/A'}; reason="${reason}"`,
    };
}
