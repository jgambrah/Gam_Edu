import { buildTermId, normalizeYear, termNumber, termLabel } from '@/lib/term';
import { DEFAULT_GRADING_SYSTEM, type GradeBracket } from '@/lib/utils';
import { resolveSeriesWeights, type AcademicSeriesId } from '@/lib/academic-series';

/**
 * H3: Stored document lifecycle states ONLY.
 * `insufficient_historical_evidence` is strictly a resolution outcome — NEVER a stored document state.
 */
export type AcademicConfigStoredState =
    | 'draft'
    | 'approved_active'
    | 'historical_locked';

/**
 * Resolution state surfaced on `AcademicConfigProvenance` (includes the non-stored resolution outcome
 * `'insufficient_historical_evidence'` for backward-compatible callers).
 */
export type AcademicConfigState =
    | AcademicConfigStoredState
    | 'insufficient_historical_evidence';

export type AcademicConfigResolutionOutcome =
    | 'resolved_period_revision'
    | 'resolved_embedded_provenance'
    | 'resolved_live_active'
    | 'insufficient_historical_evidence'
    | 'conflicting_embedded_provenance';

export type AcademicRankingPolicy =
    | 'average'
    | 'total_marks'
    | 'total_then_average'
    | 'bece_aggregate'
    | 'unspecified';

export type AcademicTieMethod = 'standard_competition';

export type AcademicAggregationPolicy =
    | 'legacy_hybrid'
    | 'mean_tests_plus_slots'
    | 'combined_raw_marks'
    | 'equal_assessment_weights'
    | 'explicit_weighting';

export type AcademicAbsencePolicy =
    | 'zero'
    | 'exclude_from_denominator'
    | 'deferred';

export type AcademicRosterBasis =
    | 'period_snapshot'
    | 'current_class_membership';

export interface AcademicWeightRule {
    caWeight: number;
    examWeight: number;
    midTermCaWeight?: number;
    midTermExamWeight?: number;
}

/**
 * H6: Structured calculation & ranking policy persisted per period revision.
 */
export interface AcademicPolicyConfig {
    rankingBasis: AcademicRankingPolicy;
    tieMethod: AcademicTieMethod;
    /** Minimum ratio of required non-exempt subjects (0..1] to receive an official final position. Default 1.0 (all required subjects) or school-configured >= 0.5. */
    completenessThresholdRatio: number;
    absencePolicy: AcademicAbsencePolicy;
    aggregationPolicy: AcademicAggregationPolicy;
    roundingPolicy: 'half_up_component';
    allowBonusMarks: boolean;
    rosterBasis: AcademicRosterBasis;
}

export interface AcademicPeriodConfigDoc {
    id: string;
    schoolId: string;
    academicYear: string;
    term: string;
    termId: string;
    configVersion: number;
    /** H2: Pointer to the immutable revision document under `academicPeriodConfigs/{id}/revisions/{revisionId}`. */
    latestRevisionId?: string;
    state: AcademicConfigStoredState;
    roundingPolicy: 'half_up_component';
    rankingPolicy: AcademicRankingPolicy;
    tieMethod?: AcademicTieMethod;
    aggregationPolicy: AcademicAggregationPolicy;
    absencePolicy?: AcademicAbsencePolicy;
    completenessThresholdRatio?: number;
    allowBonusMarks?: boolean;
    rosterBasis?: AcademicRosterBasis;
    defaultWeights: AcademicWeightRule;
    classOverrides?: Record<string, AcademicWeightRule>;
    /** H5: Keys may be `${classId}__${subjectId}` (class-scoped, higher precedence) or `${subjectId}` (school-wide). */
    subjectOverrides?: Record<string, AcademicWeightRule>;
    gradingSystem: GradeBracket[];
    changeReason?: string | null;
    approvedBy?: string | null;
    approvedAt?: string | null;
    lockedAt?: string | null;
    lockedBy?: string | null;
    updatedAt: string;
    updatedBy?: string | null;
}

/**
 * H2: Immutable revision record stored at
 * `academicPeriodConfigs/{schoolId}__{termId}/revisions/rev_{configVersion}`.
 * Never overwritten or deleted once created; reports and snapshots pin `(configDocId, configRevisionId, configVersion)`.
 */
export interface AcademicPeriodConfigRevisionDoc extends AcademicPeriodConfigDoc {
    revisionId: string;
    parentConfigId: string;
    immutable: true;
    changeReason: string;
    createdAt: string;
    createdBy: string | null;
}

export interface AcademicConfigProvenance {
    configDocId: string | null;
    configRevisionId: string | null;
    configVersion: number | null;
    configState: AcademicConfigState;
    resolutionOutcome: AcademicConfigResolutionOutcome;
    caWeight: number;
    examWeight: number;
    roundingPolicy: 'half_up_component';
    rankingPolicy: AcademicRankingPolicy;
    tieMethod: AcademicTieMethod;
    aggregationPolicy: AcademicAggregationPolicy;
    absencePolicy: AcademicAbsencePolicy;
    completenessThresholdRatio: number;
    allowBonusMarks: boolean;
    rosterBasis: AcademicRosterBasis;
    gradingSystem: GradeBracket[];
    gradingSystemHash: string;
    gradingSystemVerified: boolean;
    resolvedFrom:
        | 'period_config'
        | 'embedded_report_provenance'
        | 'live_current_settings'
        | 'unknown_historical';
    historicalWeightsMissing: boolean;
    hasConflict?: boolean;
    historicalWarning: string | null;
}

const AUTHORISED_CONFIG_ROLES = new Set([
    'director',
    'owner',
    'administrator',
    'admin',
    'super_admin',
    'superadmin',
]);

/**
 * H3: Enforces allowed lifecycle transitions for stored configuration documents.
 * - Only Director / Owner / Administrator / SuperAdmin may approve or lock a period configuration.
 * - A `historical_locked` document/revision can NEVER be edited in-place; corrections must create a new immutable revision with a reason.
 */
export function canTransitionConfigState(params: {
    from: AcademicConfigStoredState | null;
    to: AcademicConfigStoredState;
    actorRole?: string | null;
}): { allowed: boolean; reason?: string } {
    const role = String(params.actorRole || '').trim().toLowerCase();
    if (!AUTHORISED_CONFIG_ROLES.has(role)) {
        return { allowed: false, reason: 'Only Director, Owner, or Administrator may change academic period configuration state.' };
    }
    if (params.from === 'historical_locked') {
        return { allowed: false, reason: 'A historical_locked configuration cannot be modified in place; create a new immutable revision with an explicit reason.' };
    }
    if (params.from === null) {
        return { allowed: true };
    }
    if (params.from === 'draft' && (params.to === 'draft' || params.to === 'approved_active' || params.to === 'historical_locked')) {
        return { allowed: true };
    }
    if (params.from === 'approved_active' && (params.to === 'approved_active' || params.to === 'historical_locked')) {
        return { allowed: true };
    }
    return { allowed: false, reason: `Invalid configuration state transition: ${params.from} -> ${params.to}.` };
}

/**
 * H1: Canonical period identity builder with full alias normalization across academic years and terms.
 * Examples that ALL normalize to `2026-2027_T1`:
 * - ("2026-2027", "First Term")
 * - ("2026/2027", "Term 1")
 * - ("2026 - 2027", "1st Term")
 * - ("2026/27", "T1")
 * - ("2026-2027", "2026-2027_first_term")
 */
export function buildCanonicalAcademicPeriodId(
    academicYear: string,
    term: string
): string {
    const rawYear = String(academicYear || '').trim();
    const rawTerm = String(term || '').trim();
    // Handle short year formats like "2026/27" or "2026-27"
    const shortMatch = rawYear.match(/^(\d{4})\s*[\/-]\s*(\d{2})$/);
    const expandedYear = shortMatch
        ? `${shortMatch[1]}-${shortMatch[1].slice(0, 2)}${shortMatch[2]}`
        : rawYear;
    const direct = buildTermId(expandedYear, rawTerm);
    if (direct) return direct;
    // Handle legacy slugged term strings such as "2026-2027_first_term"
    const slugTerm = rawTerm.replace(/_/g, ' ');
    const year = normalizeYear(expandedYear) || normalizeYear(slugTerm);
    const num = termNumber(slugTerm);
    if (!year || !num) return '';
    return `${year}_T${num}`;
}

/**
 * Uniquely identifies a school's academic period configuration across `(schoolId, academicYear, term)`.
 * Uses `buildCanonicalAcademicPeriodId` (e.g. `schoolA__2026-2027_T1`) so spelling variants
 * never create duplicate configs or miss an existing period config.
 */
export function buildAcademicPeriodConfigDocId(
    schoolId: string,
    academicYear: string,
    term: string
): string {
    const cleanSchool = String(schoolId || '').trim();
    const termId = buildCanonicalAcademicPeriodId(academicYear, term);
    if (!cleanSchool || !termId) return '';
    return `${cleanSchool}__${termId}`;
}

/**
 * H2: Deterministic immutable revision ID for `academicPeriodConfigs/{configId}/revisions/{revId}`.
 */
export function buildAcademicPeriodConfigRevisionId(configVersion: number): string {
    const v = Math.max(1, Math.floor(Number(configVersion) || 1));
    return `rev_${String(v).padStart(4, '0')}`;
}

/**
 * H7: Inspects an array of legacy saved Report Cards for a historical period/class to determine
 * whether they share a single consistent embedded weight pair, or whether cards disagree (`hasConflict: true`).
 * Never silently picks one weight when cards disagree, and never claims gradingSystem is verified unless embedded.
 */
export function extractConsensusEmbeddedProvenance(cards: Array<{
    caWeight?: number | null;
    examWeight?: number | null;
    gradingSystem?: GradeBracket[] | null;
    rankingPolicy?: AcademicRankingPolicy | null;
    configVersion?: number | null;
}>): {
    caWeight?: number | null;
    examWeight?: number | null;
    gradingSystem?: GradeBracket[] | null;
    rankingPolicy?: AcademicRankingPolicy | null;
    configVersion?: number | null;
    hasConflict: boolean;
    distinctPairs: string[];
} {
    const withWeights = (cards || []).filter(
        c =>
            c &&
            typeof c.caWeight === 'number' &&
            typeof c.examWeight === 'number' &&
            Number.isFinite(c.caWeight) &&
            Number.isFinite(c.examWeight)
    );
    if (withWeights.length === 0) {
        return { hasConflict: false, distinctPairs: [] };
    }
    const pairKeys = Array.from(new Set(withWeights.map(c => `${c.caWeight}/${c.examWeight}`)));
    if (pairKeys.length > 1) {
        return {
            hasConflict: true,
            distinctPairs: pairKeys,
        };
    }
    const first = withWeights[0];
    const embeddedScale = withWeights.find(c => Array.isArray(c.gradingSystem) && c.gradingSystem.length > 0)?.gradingSystem ?? null;
    return {
        caWeight: first.caWeight,
        examWeight: first.examWeight,
        gradingSystem: embeddedScale,
        rankingPolicy: first.rankingPolicy ?? null,
        configVersion: first.configVersion ?? null,
        hasConflict: false,
        distinctPairs: pairKeys,
    };
}

/**
 * H8: Distinguishes verified historical snapshots (explicit weights + verified period_config or
 * embedded_report_provenance) from unverified legacy v4 snapshots that lack provenance metadata.
 */
export function isVerifiedHistoricalSnapshot(snapshot: any | null | undefined): boolean {
    if (!snapshot || typeof snapshot !== 'object') return false;
    const hasWeights =
        typeof snapshot.caWeight === 'number' &&
        typeof snapshot.examWeight === 'number' &&
        Number.isFinite(snapshot.caWeight) &&
        Number.isFinite(snapshot.examWeight);
    if (!hasWeights) return false;
    return (
        snapshot.configResolvedFrom === 'period_config' ||
        snapshot.configResolvedFrom === 'embedded_report_provenance' ||
        (typeof snapshot.configRevisionId === 'string' && snapshot.configRevisionId.length > 0)
    );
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
    /** Explicit immutable revision pinned by a report or snapshot (H2). Takes highest precedence over latest periodConfig. */
    pinnedRevision?: AcademicPeriodConfigRevisionDoc | null;
    periodConfig?: AcademicPeriodConfigDoc | null;
    embeddedReportProvenance?: {
        caWeight?: number | null;
        examWeight?: number | null;
        gradingSystem?: GradeBracket[] | null;
        rankingPolicy?: AcademicRankingPolicy | null;
        configVersion?: number | null;
        hasConflict?: boolean;
        distinctPairs?: string[];
    } | null;
    classDoc?: any | null;
    schoolSettings?: any | null;
    subjectId?: string | null;
}): AcademicConfigProvenance {
    const series = params.series || 'end_of_term';
    const isMock = typeof series === 'string' && series.startsWith('mock_');
    const docId = buildAcademicPeriodConfigDocId(params.schoolId, params.academicYear, params.term) || null;

    // 1. Explicit pinned immutable revision OR versioned period configuration (H2 & H5 total precedence)
    const authoritativeCfg =
        (params.pinnedRevision && params.pinnedRevision.schoolId === params.schoolId ? params.pinnedRevision : null) ||
        (params.periodConfig && params.periodConfig.schoolId === params.schoolId ? params.periodConfig : null);

    if (authoritativeCfg) {
        const weights = resolveWeightsFromPeriodConfig(authoritativeCfg, series, params.classDoc?.id, params.subjectId);
        const gradingSystem = Array.isArray(authoritativeCfg.gradingSystem) && authoritativeCfg.gradingSystem.length > 0
            ? authoritativeCfg.gradingSystem
            : DEFAULT_GRADING_SYSTEM;
        const revId: string =
            ('revisionId' in authoritativeCfg && typeof authoritativeCfg.revisionId === 'string' && authoritativeCfg.revisionId)
                ? authoritativeCfg.revisionId
                : (authoritativeCfg.latestRevisionId || buildAcademicPeriodConfigRevisionId(authoritativeCfg.configVersion ?? 1));
        return {
            configDocId: authoritativeCfg.id || docId,
            configRevisionId: revId,
            configVersion: authoritativeCfg.configVersion ?? 1,
            configState: authoritativeCfg.state,
            resolutionOutcome: 'resolved_period_revision',
            caWeight: weights.caWeight,
            examWeight: weights.examWeight,
            roundingPolicy: 'half_up_component',
            rankingPolicy: authoritativeCfg.rankingPolicy || 'average',
            tieMethod: authoritativeCfg.tieMethod || 'standard_competition',
            aggregationPolicy: authoritativeCfg.aggregationPolicy || 'legacy_hybrid',
            absencePolicy: authoritativeCfg.absencePolicy || 'zero',
            completenessThresholdRatio: typeof authoritativeCfg.completenessThresholdRatio === 'number'
                ? authoritativeCfg.completenessThresholdRatio
                : 1,
            allowBonusMarks: Boolean(authoritativeCfg.allowBonusMarks),
            rosterBasis: authoritativeCfg.rosterBasis || (params.isCurrentSession ? 'current_class_membership' : 'period_snapshot'),
            gradingSystem,
            gradingSystemHash: computeGradingSystemHash(gradingSystem),
            gradingSystemVerified: true,
            resolvedFrom: 'period_config',
            historicalWeightsMissing: false,
            hasConflict: false,
            historicalWarning: null,
        };
    }

    // 2. Historical / non-current period without an explicit periodConfig doc
    if (!params.isCurrentSession && !isMock) {
        const emb = params.embeddedReportProvenance;
        // H7: If saved cards for this period disagree on embedded weights, NEVER silently pick one!
        if (emb?.hasConflict) {
            const fallbackWeights = resolveSeriesWeights({
                series,
                classDoc: params.classDoc,
                schoolSettings: params.schoolSettings,
            });
            const gradingSystem = params.schoolSettings?.gradingSystem || DEFAULT_GRADING_SYSTEM;
            return {
                configDocId: docId,
                configRevisionId: null,
                configVersion: null,
                configState: 'insufficient_historical_evidence',
                resolutionOutcome: 'conflicting_embedded_provenance',
                caWeight: fallbackWeights.caWeight,
                examWeight: fallbackWeights.examWeight,
                roundingPolicy: 'half_up_component',
                rankingPolicy: params.schoolSettings?.rankingPolicy || 'total_marks',
                tieMethod: 'standard_competition',
                aggregationPolicy: 'legacy_hybrid',
                absencePolicy: params.schoolSettings?.absencePolicy || 'zero',
                completenessThresholdRatio: 1,
                allowBonusMarks: Boolean(params.schoolSettings?.allowBonusMarks),
                rosterBasis: 'period_snapshot',
                gradingSystem,
                gradingSystemHash: computeGradingSystemHash(gradingSystem),
                gradingSystemVerified: false,
                resolvedFrom: 'unknown_historical',
                historicalWeightsMissing: true,
                hasConflict: true,
                historicalWarning: `Conflicting historical weights were found on saved Report Cards for ${params.term} ${params.academicYear} (${(emb.distinctPairs || []).join(' vs ')}). Saved official Report Cards are preserved as issued; administrator resolution is required before recalculation.`,
            };
        }

        if (
            emb &&
            typeof emb.caWeight === 'number' &&
            typeof emb.examWeight === 'number' &&
            Number.isFinite(emb.caWeight) &&
            Number.isFinite(emb.examWeight)
        ) {
            // H7: Do NOT backfill gradingSystem as verified if not embedded on the legacy cards.
            const hasEmbeddedScale = Array.isArray(emb.gradingSystem) && emb.gradingSystem.length > 0;
            const gradingSystem = hasEmbeddedScale
                ? emb.gradingSystem!
                : (params.schoolSettings?.gradingSystem || DEFAULT_GRADING_SYSTEM);
            return {
                configDocId: docId,
                configRevisionId: null,
                configVersion: emb.configVersion ?? null,
                configState: 'historical_locked',
                resolutionOutcome: 'resolved_embedded_provenance',
                caWeight: emb.caWeight,
                examWeight: emb.examWeight,
                roundingPolicy: 'half_up_component',
                rankingPolicy: emb.rankingPolicy || 'total_marks',
                tieMethod: 'standard_competition',
                aggregationPolicy: 'legacy_hybrid',
                absencePolicy: params.schoolSettings?.absencePolicy || 'zero',
                completenessThresholdRatio: 1,
                allowBonusMarks: false,
                rosterBasis: 'period_snapshot',
                gradingSystem,
                gradingSystemHash: computeGradingSystemHash(gradingSystem),
                gradingSystemVerified: hasEmbeddedScale,
                resolvedFrom: 'embedded_report_provenance',
                historicalWeightsMissing: false,
                hasConflict: false,
                historicalWarning: hasEmbeddedScale
                    ? null
                    : `Historical weights (${emb.caWeight}/${emb.examWeight}) were recovered from saved Report Cards for ${params.term} ${params.academicYear}, but the historical grading scale was not recorded. Saved Report Cards remain authoritative.`,
            };
        }

        // H3: Neither periodConfig nor embedded provenance exists: DO NOT fabricate historical settings!
        // `insufficient_historical_evidence` is strictly a resolution outcome, never a stored document.
        const fallbackWeights = resolveSeriesWeights({
            series,
            classDoc: params.classDoc,
            schoolSettings: params.schoolSettings,
        });
        const gradingSystem = params.schoolSettings?.gradingSystem || DEFAULT_GRADING_SYSTEM;
        return {
            configDocId: docId,
            configRevisionId: null,
            configVersion: null,
            configState: 'insufficient_historical_evidence',
            resolutionOutcome: 'insufficient_historical_evidence',
            caWeight: fallbackWeights.caWeight,
            examWeight: fallbackWeights.examWeight,
            roundingPolicy: 'half_up_component',
            rankingPolicy: params.schoolSettings?.rankingPolicy || 'total_marks',
            tieMethod: 'standard_competition',
            aggregationPolicy: 'legacy_hybrid',
            absencePolicy: params.schoolSettings?.absencePolicy || 'zero',
            completenessThresholdRatio: 1,
            allowBonusMarks: Boolean(params.schoolSettings?.allowBonusMarks),
            rosterBasis: 'period_snapshot',
            gradingSystem,
            gradingSystemHash: computeGradingSystemHash(gradingSystem),
            gradingSystemVerified: false,
            resolvedFrom: 'unknown_historical',
            historicalWeightsMissing: true,
            hasConflict: false,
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
        configRevisionId: null,
        configVersion: params.schoolSettings?.academicConfigVersion ?? null,
        configState: 'approved_active',
        resolutionOutcome: 'resolved_live_active',
        caWeight: liveWeights.caWeight,
        examWeight: liveWeights.examWeight,
        roundingPolicy: 'half_up_component',
        rankingPolicy: params.schoolSettings?.rankingPolicy || 'average',
        tieMethod: 'standard_competition',
        aggregationPolicy: params.schoolSettings?.aggregationPolicy || 'legacy_hybrid',
        absencePolicy: params.schoolSettings?.absencePolicy || 'zero',
        completenessThresholdRatio: typeof params.schoolSettings?.completenessThresholdRatio === 'number'
            ? params.schoolSettings.completenessThresholdRatio
            : 1,
        allowBonusMarks: Boolean(params.schoolSettings?.allowBonusMarks),
        rosterBasis: 'current_class_membership',
        gradingSystem,
        gradingSystemHash: computeGradingSystemHash(gradingSystem),
        gradingSystemVerified: true,
        resolvedFrom: 'live_current_settings',
        historicalWeightsMissing: false,
        hasConflict: false,
        historicalWarning: null,
    };
}

/**
 * Builds a locked `AcademicPeriodConfigDoc` snapshot AND its paired immutable
 * `AcademicPeriodConfigRevisionDoc` (H2) from live schoolSettings + classes
 * when a term is approved or closed/rolled over.
 */
export function buildLockedPeriodConfigSnapshot(params: {
    schoolId: string;
    academicYear: string;
    term: string;
    schoolSettings: any;
    classes?: Array<{ id: string; caWeight?: number | null; examWeight?: number | null; midTermCaWeight?: number | null; midTermExamWeight?: number | null }>;
    previousConfigVersion?: number;
    actorId?: string | null;
    changeReason?: string;
    nowIso?: string;
}): AcademicPeriodConfigDoc {
    const nowIso = params.nowIso || new Date().toISOString();
    const termId = buildCanonicalAcademicPeriodId(params.academicYear, params.term);
    const id = buildAcademicPeriodConfigDocId(params.schoolId, params.academicYear, params.term);
    const nextVersion = (params.previousConfigVersion ?? 0) + 1;
    const latestRevisionId = buildAcademicPeriodConfigRevisionId(nextVersion);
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

    const canonicalYear = normalizeYear(params.academicYear) || params.academicYear;
    const tn = termNumber(params.term);
    const canonicalTerm = tn ? termLabel(tn) : params.term;

    return {
        id,
        schoolId: params.schoolId,
        academicYear: canonicalYear,
        term: canonicalTerm,
        termId,
        configVersion: nextVersion,
        latestRevisionId,
        state: 'historical_locked',
        roundingPolicy: 'half_up_component',
        rankingPolicy: params.schoolSettings?.rankingPolicy || 'average',
        tieMethod: 'standard_competition',
        aggregationPolicy: params.schoolSettings?.aggregationPolicy || 'legacy_hybrid',
        absencePolicy: params.schoolSettings?.absencePolicy || 'zero',
        completenessThresholdRatio: typeof params.schoolSettings?.completenessThresholdRatio === 'number'
            ? params.schoolSettings.completenessThresholdRatio
            : 1,
        allowBonusMarks: Boolean(params.schoolSettings?.allowBonusMarks),
        rosterBasis: 'period_snapshot',
        defaultWeights: {
            caWeight: baseWeights.caWeight,
            examWeight: baseWeights.examWeight,
            ...(typeof params.schoolSettings?.midTermCaWeight === 'number' ? { midTermCaWeight: params.schoolSettings.midTermCaWeight } : {}),
            ...(typeof params.schoolSettings?.midTermExamWeight === 'number' ? { midTermExamWeight: params.schoolSettings.midTermExamWeight } : {}),
        },
        ...(Object.keys(classOverrides).length > 0 ? { classOverrides } : {}),
        gradingSystem,
        changeReason: params.changeReason || 'Term closed and academic configuration locked.',
        approvedBy: params.actorId || null,
        approvedAt: nowIso,
        lockedAt: nowIso,
        lockedBy: params.actorId || null,
        updatedAt: nowIso,
        updatedBy: params.actorId || null,
    };
}

/**
 * H2: Builds an immutable revision document for `academicPeriodConfigs/{id}/revisions/{revisionId}`.
 */
export function buildLockedPeriodConfigRevision(params: {
    schoolId: string;
    academicYear: string;
    term: string;
    schoolSettings: any;
    classes?: Array<{ id: string; caWeight?: number | null; examWeight?: number | null; midTermCaWeight?: number | null; midTermExamWeight?: number | null }>;
    previousConfigVersion?: number;
    actorId?: string | null;
    changeReason?: string;
    nowIso?: string;
}): AcademicPeriodConfigRevisionDoc {
    const nowIso = params.nowIso || new Date().toISOString();
    const doc = buildLockedPeriodConfigSnapshot({ ...params, nowIso });
    const revisionId = doc.latestRevisionId || buildAcademicPeriodConfigRevisionId(doc.configVersion);
    return {
        ...doc,
        revisionId,
        parentConfigId: doc.id,
        immutable: true,
        changeReason: params.changeReason || 'Term closed and academic configuration locked.',
        createdAt: nowIso,
        createdBy: params.actorId || null,
    };
}

/**
 * ACAD-13: roles allowed to read preserved official archives and report-card revisions. MUST equal the Firestore rule
 * `isSchoolRoleManager()` (director, owner, administrator, admin); a permanent parity test compares both.
 */
export const ARCHIVE_VERSION_HISTORY_ROLES = ['director', 'owner', 'administrator', 'admin'] as const;
export function canViewArchiveVersionHistory(role: string | null | undefined): boolean {
    return (ARCHIVE_VERSION_HISTORY_ROLES as readonly string[]).includes(String(role || '').trim().toLowerCase());
}

/**
 * ACAD-18: ONE definition of the roster and subject signatures, used by BOTH the snapshot writer and the snapshot
 * freshness check, so write-side and read-side can never describe different sets.
 *  - roster: the ids of the class roster rows (all rows of the class, or the whole list for 'all').
 *  - subject: the ids of the school's registered subjects.
 */
export function computeClassRosterSignature(students: any[] | null | undefined, classId: string, getId: (s: any) => string): string | null {
    if (!students || students.length === 0) return null;
    return computeIdListSignature(students.filter((s: any) => classId === 'all' || s.classId === classId).map(getId));
}
export function computeRegisteredSubjectSignature(subjects: Array<{ id: string }> | null | undefined): string | null {
    if (!subjects || subjects.length === 0) return null;
    return computeIdListSignature(subjects.map(s => s.id));
}
