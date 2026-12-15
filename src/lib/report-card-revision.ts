import { ACADEMIC_SNAPSHOT_CALC_VERSION } from '@/lib/academic-source-selection';

export interface PublishedReportCardRevisionEntry {
    revisionNumber: number;
    previousOverallAverage: number | null;
    previousClassPosition: string | number | null;
    previousCaWeight: number | null;
    previousExamWeight: number | null;
    previousRows: Array<{
        subjectName?: string;
        ca?: number | null;
        exam?: number | null;
        total?: number | null;
        grade?: string | null;
    }>;
    previousClassTeacherComment: string | null;
    previousHeadmasterComment: string | null;
    correctionReason: string;
    revisedBy: string;
    revisedByName: string;
    revisedAt: string;
    configVersion: number | null;
    calcVersion: number;
}

export interface PublishedRevisionBuildResult {
    revisionNumber: number;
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
 * Throws if `correctionReason` is blank so official published results can never be silently
 * overwritten without a recorded reason, prior figures, officer identity, and timestamp.
 */
export function buildPublishedReportCardRevision(params: {
    existingCard: any;
    updatedCard: any;
    correctionReason: string;
    revisedBy: string;
    revisedByName: string;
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
    const nowIso = params.nowIso || new Date().toISOString();

    const prevRows = Array.isArray(existing.rows)
        ? existing.rows.map((r: any) => ({
            subjectName: r?.subjectName ?? undefined,
            ca: r?.ca ?? null,
            exam: r?.exam ?? null,
            total: r?.total ?? null,
            grade: r?.grade ?? null,
        }))
        : [];

    const entry: PublishedReportCardRevisionEntry = {
        revisionNumber: nextRevisionNumber,
        previousOverallAverage: typeof existing.overallAverage === 'number' ? existing.overallAverage : null,
        previousClassPosition: existing.classPosition ?? null,
        previousCaWeight: typeof existing.caWeight === 'number' ? existing.caWeight : null,
        previousExamWeight: typeof existing.examWeight === 'number' ? existing.examWeight : null,
        previousRows: prevRows,
        previousClassTeacherComment: existing.classTeacherComment ?? null,
        previousHeadmasterComment: existing.headmasterComment ?? null,
        correctionReason: reason,
        revisedBy: actor,
        revisedByName: String(params.revisedByName || actor).trim(),
        revisedAt: nowIso,
        configVersion: params.configVersion ?? existing.configVersion ?? null,
        calcVersion: ACADEMIC_SNAPSHOT_CALC_VERSION,
    };

    const nextAvg = typeof params.updatedCard?.overallAverage === 'number' ? params.updatedCard.overallAverage : null;
    const stuName = `${params.updatedCard?.student?.firstName || existing.student?.firstName || ''} ${params.updatedCard?.student?.lastName || existing.student?.lastName || ''}`.trim() || existing.studentId || 'Student';

    return {
        revisionNumber: nextRevisionNumber,
        revisionHistory: [...prevHistory, entry],
        lastRevisionReason: reason,
        lastRevisedBy: actor,
        lastRevisedAt: nowIso,
        auditAction: 'AMEND_PUBLISHED_REPORT_CARD',
        auditDetails: `Amended published report card (rev #${nextRevisionNumber}) for ${stuName}: prevAvg=${entry.previousOverallAverage ?? 'N/A'} -> newAvg=${nextAvg ?? 'N/A'}; reason="${reason}"`,
    };
}
