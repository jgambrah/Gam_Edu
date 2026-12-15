import type {
  ClassroomObservation,
  DomainRatingEntry,
  ObservationRubric,
  ObservationScoringSummary,
} from './types';

export function validateObservationRubric(rubric: ObservationRubric): { valid: boolean; errors: string[] } {
  const errors: string[] = [];
  if (!rubric.name?.trim()) errors.push('Rubric name is required.');
  if (!Array.isArray(rubric.domains) || rubric.domains.length === 0) {
    errors.push('Rubric must contain at least one domain.');
  } else {
    const seen = new Set<string>();
    let totalWeight = 0;
    for (const d of rubric.domains) {
      if (!d.id?.trim() || !d.name?.trim()) {
        errors.push('Every rubric domain must have an id and name.');
      }
      if (seen.has(d.id)) {
        errors.push(`Duplicate domain id "${d.id}".`);
      }
      seen.add(d.id);
      if (typeof d.weight !== 'number' || !Number.isFinite(d.weight) || d.weight <= 0 || d.weight > 100) {
        errors.push(`Domain "${d.name || d.id}" weight must be between 1 and 100.`);
      } else {
        totalWeight += d.weight;
      }
    }
    if (Math.abs(totalWeight - 100) > 0.001) {
      errors.push(`Rubric domain weights must total 100% (currently ${totalWeight}%).`);
    }
  }
  if (
    typeof rubric.minCoveragePercent !== 'number' ||
    rubric.minCoveragePercent < 20 ||
    rubric.minCoveragePercent > 100
  ) {
    errors.push('Minimum assessment coverage must be between 20% and 100%.');
  }
  return { valid: errors.length === 0, errors };
}

const PERMITTED_NUMERIC_RATINGS = new Set([1, 2, 3, 4, 5]);

/**
 * Consistent half-up rounding to one decimal place (audit OBS-AUD-06). Plain Math.round(x * 10) / 10 rounds an exact
 * value such as 63.75 (coverage 51/80) down to 63.7, because binary floating point holds it as 63.74999…; the
 * 12-significant-digit normalisation removes that representation noise before rounding.
 */
export function roundHalfUp1(x: number): number {
  return Math.round(Number((x * 10).toPrecision(12))) / 10;
}

/**
 * Server-side normalisation of client-supplied domain ratings (audit OBS-AUD-05).
 *  - Keeps only domains that exist in the rubric snapshot (unknown domain ids are dropped).
 *  - One entry per domain (the first submitted entry wins; duplicates cannot double-count in appraisal averages).
 *  - A rating must be exactly one of the permitted values: integer 1..5, 'not_observed', 'not_applicable', or null
 *    (unanswered). Anything else (3.5, "4", 0, 6, NaN, objects) is stored as unanswered, never coerced to a score.
 *  - Evidence and exclusion reasons are bounded strings.
 */
export function sanitizeDomainRatings(rubric: ObservationRubric, raw: unknown): DomainRatingEntry[] {
  const allowed = new Set((rubric?.domains || []).map((d) => d.id));
  const out: DomainRatingEntry[] = [];
  const seen = new Set<string>();
  if (!Array.isArray(raw)) return out;
  for (const item of raw.slice(0, 100)) {
    if (!item || typeof item !== 'object') continue;
    const domainId = typeof (item as any).domainId === 'string' ? (item as any).domainId : '';
    if (!allowed.has(domainId) || seen.has(domainId)) continue;
    seen.add(domainId);
    const r = (item as any).rating;
    const rating: DomainRatingEntry['rating'] =
      (typeof r === 'number' && PERMITTED_NUMERIC_RATINGS.has(r)) || r === 'not_observed' || r === 'not_applicable'
        ? r
        : null;
    const entry: DomainRatingEntry = {
      domainId,
      rating,
      evidence: typeof (item as any).evidence === 'string' ? (item as any).evidence.trim().slice(0, 1500) : '',
    };
    if (typeof (item as any).exclusionReason === 'string' && (item as any).exclusionReason.trim()) {
      entry.exclusionReason = (item as any).exclusionReason.trim().slice(0, 400);
    }
    out.push(entry);
  }
  return out;
}

/**
 * Pure, server-validated weighted observation scoring engine.
 *
 * Mathematical guarantees:
 *  - Distinguishes unanswered (null), 'not_observed', and 'not_applicable'.
 *  - NEVER converts missing evidence or 'not_observed' into a 0 score.
 *  - Weighted percentage = sum(weight_i * (rating_i / 5)) / eligibleRatedWeight * 100.
 *    (Example: 4/5 across all eligible domains = exact 80.0%.)
 *  - Assessed coverage = (eligibleRatedWeight / applicableWeight) * 100.
 *  - If eligibleRatedWeight === 0 or assessedCoveragePercent < rubric.minCoveragePercent,
 *    classifies as 'insufficiently_assessed' and blocks formal release.
 */
export function computeObservationScore(
  rubric: ObservationRubric,
  domainRatings: DomainRatingEntry[]
): ObservationScoringSummary {
  const byDomain = new Map<string, DomainRatingEntry>();
  for (const r of domainRatings || []) {
    byDomain.set(r.domainId, r);
  }

  let totalRubricWeight = 0;
  let applicableWeight = 0;
  let eligibleRatedWeight = 0;
  let weightedFractionSum = 0;

  let ratedDomainCount = 0;
  let notObservedCount = 0;
  let notApplicableCount = 0;
  let unansweredCount = 0;
  const releaseBlockers: string[] = [];

  for (const dom of rubric.domains || []) {
    const w = Number(dom.weight) || 0;
    totalRubricWeight += w;
    const entry = byDomain.get(dom.id);
    const val = entry?.rating ?? null;

    if (val === 'not_applicable') {
      notApplicableCount++;
      if (!entry?.exclusionReason?.trim()) {
        releaseBlockers.push(`Provide an explanation for marking "${dom.name}" as Not Applicable.`);
      }
      continue;
    }

    applicableWeight += w;

    if (val === 'not_observed') {
      notObservedCount++;
      continue;
    }

    if (typeof val === 'number' && PERMITTED_NUMERIC_RATINGS.has(val)) {
      ratedDomainCount++;
      eligibleRatedWeight += w;
      weightedFractionSum += w * (val / 5);
    } else {
      unansweredCount++;
    }
  }

  const assessedCoveragePercent =
    applicableWeight > 0 ? (eligibleRatedWeight / applicableWeight) * 100 : 0;
  const roundedCoverage = roundHalfUp1(assessedCoveragePercent);

  const minCoverage = typeof rubric.minCoveragePercent === 'number' ? rubric.minCoveragePercent : 60;

  let completeness: ObservationScoringSummary['completeness'];
  if (eligibleRatedWeight <= 0 || assessedCoveragePercent < minCoverage) {
    completeness = 'insufficiently_assessed';
    if (eligibleRatedWeight <= 0) {
      releaseBlockers.push('At least one domain must be rated before releasing this observation.');
    } else {
      releaseBlockers.push(
        `Assessed coverage (${roundedCoverage}%) is below the required minimum (${minCoverage}%). Rate additional domains before formal release.`
      );
    }
  } else if (unansweredCount === 0 && notObservedCount === 0) {
    completeness = 'complete';
  } else {
    completeness = 'sufficient';
  }

  const weightedScoreRaw =
    completeness !== 'insufficiently_assessed' && eligibleRatedWeight > 0
      ? (weightedFractionSum / eligibleRatedWeight) * 100
      : null;

  const weightedScoreDisplay =
    weightedScoreRaw !== null ? roundHalfUp1(weightedScoreRaw) : null;

  return {
    eligibleRatedWeight,
    applicableWeight,
    totalRubricWeight,
    assessedCoveragePercent: roundedCoverage,
    weightedScoreRaw,
    weightedScoreDisplay,
    ratedDomainCount,
    notObservedCount,
    notApplicableCount,
    unansweredCount,
    completeness,
    canReleaseFormally: releaseBlockers.length === 0 && completeness !== 'insufficiently_assessed',
    releaseBlockers,
  };
}

export interface AppraisalObservationEvidenceSummary {
  eligibleCount: number;
  walkthroughExcludedCount: number;
  rubricVersionsPresent: string[];
  mixedRubricWarning: boolean;
  averageScorePercent: number | null; // Null when mixed rubrics or 0 eligible
  domainAverages: Array<{ domainId: string; domainName: string; averageRating: number; count: number }>;
  observations: Array<{
    observationId: string;
    version: number;
    date: string;
    observationType: string;
    rubricVersion: string;
    className: string;
    subjectName?: string;
    lessonTopic: string;
    weightedScoreDisplay: number | null;
    assessedCoveragePercent: number;
    strengths: string;
    improvementAreas: string;
    openActionCount: number;
    completedActionCount: number;
  }>;
}

/**
 * Aggregates released classroom observations into read-only Teacher Appraisal evidence:
 *  - Deduplicates by observationId (never counts the same observation twice).
 *  - Excludes drafts/scheduled observations and quick walkthroughs unless explicitly eligible.
 *  - Avoids misleading direct averages when rubric versions are materially different.
 */
export function summarizeObservationEvidenceForAppraisal(
  rawObservations: ClassroomObservation[]
): AppraisalObservationEvidenceSummary {
  const seen = new Set<string>();
  const unique: ClassroomObservation[] = [];
  for (const obs of rawObservations || []) {
    if (!obs?.id || seen.has(obs.id)) continue;
    seen.add(obs.id);
    unique.push(obs);
  }

  const releasedStatuses = new Set(['released', 'acknowledged', 'follow_up_open', 'closed']);
  let walkthroughExcludedCount = 0;
  const eligible: ClassroomObservation[] = [];

  for (const obs of unique) {
    if (!releasedStatuses.has(obs.status)) continue;
    if (obs.observationType === 'walkthrough' || !obs.eligibleForAppraisal) {
      walkthroughExcludedCount++;
      continue;
    }
    eligible.push(obs);
  }

  // Rubric identity is the rubric id AND its version: two different custom rubrics can both be "school-custom/1"
  // (audit OBS-AUD-07), and averaging them would compare materially different instruments.
  const rubricKeyOf = (o: ClassroomObservation) => `${o.rubricId || 'unknown'}@${o.rubricVersion || 'unknown'}`;
  const rubricVersionsPresent = Array.from(new Set(eligible.map(rubricKeyOf)));
  const mixedRubricWarning = rubricVersionsPresent.length > 1;

  const scored = eligible.filter((o) => typeof o.scoring?.weightedScoreRaw === 'number');
  const averageScorePercent =
    !mixedRubricWarning && scored.length > 0
      ? roundHalfUp1(scored.reduce((acc, o) => acc + (o.scoring.weightedScoreRaw as number), 0) / scored.length)
      : null;

  const domainAccum = new Map<string, { name: string; sum: number; count: number }>();
  for (const obs of eligible) {
    const nameById = new Map((obs.rubricSnapshot?.domains || []).map((d) => [d.id, d.name]));
    for (const dr of sanitizeDomainRatings(obs.rubricSnapshot, obs.domainRatings)) {
      if (typeof dr.rating === 'number' && PERMITTED_NUMERIC_RATINGS.has(dr.rating)) {
        const cur = domainAccum.get(dr.domainId) || {
          name: nameById.get(dr.domainId) || dr.domainId,
          sum: 0,
          count: 0,
        };
        cur.sum += dr.rating;
        cur.count++;
        domainAccum.set(dr.domainId, cur);
      }
    }
  }

  // Per-domain averages are only meaningful within one rubric instrument; suppressed when rubrics are mixed.
  const domainAverages = mixedRubricWarning ? [] : Array.from(domainAccum.entries()).map(([domainId, v]) => ({
    domainId,
    domainName: v.name,
    averageRating: roundHalfUp1(v.sum / v.count),
    count: v.count,
  }));

  return {
    eligibleCount: eligible.length,
    walkthroughExcludedCount,
    rubricVersionsPresent,
    mixedRubricWarning,
    averageScorePercent,
    domainAverages,
    observations: eligible.map((o) => ({
      observationId: o.id,
      version: Number(o.version || 1),
      date: o.observationDate,
      observationType: o.observationType,
      rubricVersion: o.rubricVersion,
      className: o.className,
      subjectName: o.subjectName,
      lessonTopic: o.lessonTopic,
      weightedScoreDisplay: o.scoring?.weightedScoreDisplay ?? null,
      assessedCoveragePercent: o.scoring?.assessedCoveragePercent ?? 0,
      strengths: o.strengths,
      improvementAreas: o.improvementAreas,
      openActionCount: (o.actionItems || []).filter((a) => a.status !== 'completed').length,
      completedActionCount: (o.actionItems || []).filter((a) => a.status === 'completed').length,
    })),
  };
}
