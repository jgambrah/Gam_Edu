import { buildTermId } from '@/lib/term';
import { DEFAULT_GRADING_SYSTEM, type GradeBracket } from '@/lib/utils';
import { resolveSeriesWeights, type AcademicSeriesId } from '@/lib/academic-series';

export type AcademicConfigState =
    | 'draft'
    | 'approved_active'
    | 'historical_locked'
    | 'insufficient_historical_evidence';

export type AcademicRankingPolicy =
    | 'average'
    | 'total_marks'
    | 'total_then_average'
    | 'bece_aggregate';

export type AcademicAggregationPolicy =
    | 'mean_tests_plus_slots'
    | 'combined_raw_marks'
    | 'equal_assessment_weights';

export type AcademicAbsencePolicy =
    | 'zero'
    | 'exclude_from_denominator'
    | 'deferred';

export interface AcademicWeightRule {
    caWeight: number;
    examWeight: number;
    midTermCaWeight?: number;
    midTermExamWeight?: number;
}

export interface AcademicPeriodConfigDoc {
    id: string;
    schoolId: string;
    academicYear: string;
    term: string;
    termId: string;
    configVersion: number;
    state: AcademicConfigState;
    roundingPolicy: 'half_up_component';
    rankingPolicy: AcademicRankingPolicy;
    aggregationPolicy: AcademicAggregationPolicy;
    absencePolicy?: AcademicAbsencePolicy;
    defaultWeights: AcademicWeightRule;
    classOverrides?: Record<string, AcademicWeightRule>;
    subjectOverrides?: Record<string, AcademicWeightRule>;
    gradingSystem: GradeBracket[];
    approvedBy?: string | null;
    approvedAt?: string | null;
    lockedAt?: string | null;
    updatedAt: string;
    updatedBy?: string | null;
}

export interface AcademicConfigProvenance {
    configDocId: string | null;
    configVersion: number | null;
    configState: AcademicConfigState;
    caWeight: number;
    examWeight: number;
    roundingPolicy: 'half_up_component';
    rankingPolicy: AcademicRankingPolicy;
    aggregationPolicy: AcademicAggregationPolicy;
    gradingSystem: GradeBracket[];
    gradingSystemHash: string;
    resolvedFrom:
        | 'period_config'
        | 'embedded_report_provenance'
        | 'live_current_settings'
        | 'unknown_historical';
    historicalWeightsMissing: boolean;
    historicalWarning: string | null;
}

/**
 * Uniquely identifies a school's academic period configuration across `(schoolId, academicYear, term)`.
 * Uses `buildTermId(academicYear, term)` (e.g. `2026-2027_first_term`) so academic year + term
 * combinations never collide across years or schools.
 */
export function buildAcademicPeriodConfigDocId(
    schoolId: string,
    academicYear: string,
    term: string
): string {
    const cleanSchool = String(schoolId || '').trim();
    const termId = buildTermId(academicYear, term);
    if (!cleanSchool || !termId) return '';
    return `${cleanSchool}__${termId}`;
}

/**
 * Deterministic lightweight hash of a grading scale so snapshots invalidate whenever a school
 * changes any grade threshold, letter, or remark.
 */
export function computeGradingSystemHash(gradingSystem?: GradeBracket[] | null): string {
    const scale = Array.isArray(gradingSystem) && gradingSystem.length > 0
        ? gradingSystem
        : DEFAULT_GRADING_SYSTEM;
    const canonical = scale
        .map(b => `${Number(b.minScore)}:${Number(b.maxScore)}:${String(b.grade).trim()}:${String(b.remark || '').trim()}`)
        .join('|');
    let h = 2166136261;
    for (let i = 0; i < canonical.length; i++) {
        h ^= canonical.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return `gs_${(h >>> 0).toString(16)}`;
}

/**
 * Deterministic lightweight signature of a class roster or subject set so snapshots invalidate
 * when students are added/withdrawn or subjects are reassigned.
 */
export function computeIdListSignature(ids: string[]): string {
    const sorted = Array.from(new Set((ids || []).map(x => String(x || '').trim()).filter(Boolean))).sort();
    const joined = sorted.join(',');
    let h = 2166136261;
    for (let i = 0; i < joined.length; i++) {
        h ^= joined.charCodeAt(i);
        h = Math.imul(h, 16777619);
    }
    return `sig_${sorted.length}_${(h >>> 0).toString(16)}`;
}

function resolveWeightsFromPeriodConfig(
    cfg: AcademicPeriodConfigDoc,
    series: AcademicSeriesId | string,
    classId?: string | null,
    subjectId?: string | null
): { caWeight: number; examWeight: number } {
    if (typeof series === 'string' && series.startsWith('mock_')) {
        return { caWeight: 0, examWeight: 100 };
    }
    const subKeyClass = classId && subjectId ? `${classId}__${subjectId}` : '';
    const subjectRule =
        (subKeyClass && cfg.subjectOverrides?.[subKeyClass]) ||
        (subjectId && cfg.subjectOverrides?.[subjectId]) ||
        null;
    const classRule = (classId && cfg.classOverrides?.[classId]) || null;

    return resolveSeriesWeights({
        series,
        classDoc: subjectRule || classRule || null,
        schoolSettings: cfg.defaultWeights,
    });
}

/**
 * Resolves the authoritative academic configuration for a period without ever fabricating
 * missing historical configuration or silently replacing a closed period's settings with today's.
 */
export function resolveAcademicPeriodConfig(params: {
    schoolId: string;
    academicYear: string;
    term: string;
    series: AcademicSeriesId | string;
    isCurrentSession: boolean;
    periodConfig?: AcademicPeriodConfigDoc | null;
    embeddedReportProvenance?: {
        caWeight?: number | null;
        examWeight?: number | null;
        gradingSystem?: GradeBracket[] | null;
        rankingPolicy?: AcademicRankingPolicy | null;
        configVersion?: number | null;
    } | null;
    classDoc?: any | null;
    schoolSettings?: any | null;
    subjectId?: string | null;
}): AcademicConfigProvenance {
    const series = params.series || 'end_of_term';
    const isMock = typeof series === 'string' && series.startsWith('mock_');
    const docId = buildAcademicPeriodConfigDocId(params.schoolId, params.academicYear, params.term) || null;

    // 1. Explicit versioned period configuration (authoritative for BOTH active and historical periods)
    if (params.periodConfig && params.periodConfig.schoolId === params.schoolId) {
        const cfg = params.periodConfig;
        const weights = resolveWeightsFromPeriodConfig(cfg, series, params.classDoc?.id, params.subjectId);
        const gradingSystem = Array.isArray(cfg.gradingSystem) && cfg.gradingSystem.length > 0
            ? cfg.gradingSystem
            : DEFAULT_GRADING_SYSTEM;
        return {
            configDocId: cfg.id || docId,
            configVersion: cfg.configVersion ?? 1,
            configState: cfg.state,
            caWeight: weights.caWeight,
            examWeight: weights.examWeight,
            roundingPolicy: 'half_up_component',
            rankingPolicy: cfg.rankingPolicy || 'average',
            aggregationPolicy: cfg.aggregationPolicy || 'mean_tests_plus_slots',
            gradingSystem,
            gradingSystemHash: computeGradingSystemHash(gradingSystem),
            resolvedFrom: 'period_config',
            historicalWeightsMissing: false,
            historicalWarning: null,
        };
    }

    // 2. Historical / non-current period without an explicit periodConfig doc
    if (!params.isCurrentSession && !isMock) {
        const emb = params.embeddedReportProvenance;
        if (
            emb &&
            typeof emb.caWeight === 'number' &&
            typeof emb.examWeight === 'number' &&
            Number.isFinite(emb.caWeight) &&
            Number.isFinite(emb.examWeight)
        ) {
            const gradingSystem = Array.isArray(emb.gradingSystem) && emb.gradingSystem.length > 0
                ? emb.gradingSystem
                : (params.schoolSettings?.gradingSystem || DEFAULT_GRADING_SYSTEM);
            return {
                configDocId: docId,
                configVersion: emb.configVersion ?? null,
                configState: 'historical_locked',
                caWeight: emb.caWeight,
                examWeight: emb.examWeight,
                roundingPolicy: 'half_up_component',
                rankingPolicy: emb.rankingPolicy || 'total_marks',
                aggregationPolicy: 'mean_tests_plus_slots',
                gradingSystem,
                gradingSystemHash: computeGradingSystemHash(gradingSystem),
                resolvedFrom: 'embedded_report_provenance',
                historicalWeightsMissing: false,
                historicalWarning: null,
            };
        }

        // Neither periodConfig nor embedded provenance exists: DO NOT fabricate historical settings!
        const fallbackWeights = resolveSeriesWeights({
            series,
            classDoc: params.classDoc,
            schoolSettings: params.schoolSettings,
        });
        const gradingSystem = params.schoolSettings?.gradingSystem || DEFAULT_GRADING_SYSTEM;
        return {
            configDocId: docId,
            configVersion: null,
            configState: 'insufficient_historical_evidence',
            caWeight: fallbackWeights.caWeight,
            examWeight: fallbackWeights.examWeight,
            roundingPolicy: 'half_up_component',
            rankingPolicy: params.schoolSettings?.rankingPolicy || 'total_marks',
            aggregationPolicy: 'mean_tests_plus_slots',
            gradingSystem,
            gradingSystemHash: computeGradingSystemHash(gradingSystem),
            resolvedFrom: 'unknown_historical',
            historicalWeightsMissing: true,
            historicalWarning: `Historical grading configuration was not recorded for ${params.term} ${params.academicYear}. Official saved Report Cards are preserved unchanged; live preview uses current settings only until an administrator confirms the historical configuration.`,
        };
    }

    // 3. Current active period (or Mock 0/100): seamlessly uses current class/school settings (100% backward compatible)
    const liveWeights = resolveSeriesWeights({
        series,
        classDoc: params.classDoc,
        schoolSettings: params.schoolSettings,
    });
    const gradingSystem = params.schoolSettings?.gradingSystem || DEFAULT_GRADING_SYSTEM;
    return {
        configDocId: docId,
        configVersion: params.schoolSettings?.academicConfigVersion ?? null,
        configState: 'approved_active',
        caWeight: liveWeights.caWeight,
        examWeight: liveWeights.examWeight,
        roundingPolicy: 'half_up_component',
        rankingPolicy: params.schoolSettings?.rankingPolicy || 'average',
        aggregationPolicy: 'mean_tests_plus_slots',
        gradingSystem,
        gradingSystemHash: computeGradingSystemHash(gradingSystem),
        resolvedFrom: 'live_current_settings',
        historicalWeightsMissing: false,
        historicalWarning: null,
    };
}

/**
 * Builds a locked `AcademicPeriodConfigDoc` snapshot from live schoolSettings + classes
 * when a term is approved or closed/rolled over, freezing historical weights and grading scale.
 */
export function buildLockedPeriodConfigSnapshot(params: {
    schoolId: string;
    academicYear: string;
    term: string;
    schoolSettings: any;
    classes?: Array<{ id: string; caWeight?: number | null; examWeight?: number | null; midTermCaWeight?: number | null; midTermExamWeight?: number | null }>;
    previousConfigVersion?: number;
    actorId?: string | null;
    nowIso?: string;
}): AcademicPeriodConfigDoc {
    const nowIso = params.nowIso || new Date().toISOString();
    const termId = buildTermId(params.academicYear, params.term);
    const id = buildAcademicPeriodConfigDocId(params.schoolId, params.academicYear, params.term);
    const baseWeights = resolveSeriesWeights({ series: 'end_of_term', schoolSettings: params.schoolSettings });
    const classOverrides: Record<string, AcademicWeightRule> = {};
    (params.classes || []).forEach(c => {
        if (c && c.id && (c.caWeight !== undefined && c.caWeight !== null || c.examWeight !== undefined && c.examWeight !== null)) {
            const cw = resolveSeriesWeights({ series: 'end_of_term', classDoc: c, schoolSettings: params.schoolSettings });
            classOverrides[c.id] = {
                caWeight: cw.caWeight,
                examWeight: cw.examWeight,
                ...(typeof c.midTermCaWeight === 'number' ? { midTermCaWeight: c.midTermCaWeight } : {}),
                ...(typeof c.midTermExamWeight === 'number' ? { midTermExamWeight: c.midTermExamWeight } : {}),
            };
        }
    });

    const gradingSystem =
        Array.isArray(params.schoolSettings?.gradingSystem) && params.schoolSettings.gradingSystem.length > 0
            ? params.schoolSettings.gradingSystem
            : DEFAULT_GRADING_SYSTEM;

    return {
        id,
        schoolId: params.schoolId,
        academicYear: params.academicYear,
        term: params.term,
        termId,
        configVersion: (params.previousConfigVersion ?? 0) + 1,
        state: 'historical_locked',
        roundingPolicy: 'half_up_component',
        rankingPolicy: params.schoolSettings?.rankingPolicy || 'average',
        aggregationPolicy: 'mean_tests_plus_slots',
        defaultWeights: {
            caWeight: baseWeights.caWeight,
            examWeight: baseWeights.examWeight,
            ...(typeof params.schoolSettings?.midTermCaWeight === 'number' ? { midTermCaWeight: params.schoolSettings.midTermCaWeight } : {}),
            ...(typeof params.schoolSettings?.midTermExamWeight === 'number' ? { midTermExamWeight: params.schoolSettings.midTermExamWeight } : {}),
        },
        ...(Object.keys(classOverrides).length > 0 ? { classOverrides } : {}),
        gradingSystem,
        approvedBy: params.actorId || null,
        approvedAt: nowIso,
        lockedAt: nowIso,
        updatedAt: nowIso,
        updatedBy: params.actorId || null,
    };
}
