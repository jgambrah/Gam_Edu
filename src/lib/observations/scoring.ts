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

    if (typeof val === 'number' && val >= 1 && val <= 5) {
      ratedDomainCount++;
      eligibleRatedWeight += w;
      weightedFractionSum += w * (val / 5);
    } else {
      unansweredCount++;
    }
  }

  const assessedCoveragePercent =
    applicableWeight > 0 ? (eligibleRatedWeight / applicableWeight) * 100 : 0;
  const roundedCoverage = Math.round(assessedCoveragePercent * 10) / 10;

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
    weightedScoreRaw !== null ? Math.round(weightedScoreRaw * 10) / 10 : null;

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

  const rubricVersionsPresent = Array.from(new Set(eligible.map((o) => o.rubricVersion || 'unknown')));
  const mixedRubricWarning = rubricVersionsPresent.length > 1;

  const scored = eligible.filter((o) => typeof o.scoring?.weightedScoreRaw === 'number');
  const averageScorePercent =
    !mixedRubricWarning && scored.length > 0
      ? Math.round(
          (scored.reduce((acc, o) => acc + (o.scoring.weightedScoreRaw as number), 0) / scored.length) * 10
        ) / 10
      : null;

  const domainAccum = new Map<string, { name: string; sum: number; count: number }>();
  for (const obs of eligible) {
    const nameById = new Map((obs.rubricSnapshot?.domains || []).map((d) => [d.id, d.name]));
    for (const dr of obs.domainRatings || []) {
      if (typeof dr.rating === 'number' && dr.rating >= 1 && dr.rating <= 5) {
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

  const domainAverages = Array.from(domainAccum.entries()).map(([domainId, v]) => ({
    domainId,
    domainName: v.name,
    averageRating: Math.round((v.sum / v.count) * 10) / 10,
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
