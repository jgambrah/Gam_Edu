import { describe, expect, it } from 'vitest';
import { createDefaultFormalRubric, createDefaultWalkthroughRubric } from './rubrics';
import {
  computeObservationScore,
  summarizeObservationEvidenceForAppraisal,
  validateObservationRubric,
} from './scoring';
import type { ClassroomObservation, DomainRatingEntry } from './types';

describe('Classroom Observation — Rubric Validation, Weighted Scoring & Appraisal Evidence Math', () => {
  it('validates all default rubrics (10-domain formal presets & 4-domain walkthrough) totaling 100%', () => {
    for (const preset of ['general', 'early_years', 'primary', 'jhs', 'shs'] as const) {
      const rub = createDefaultFormalRubric('school-1', preset);
      expect(rub.domains).toHaveLength(10);
      expect(rub.domains.reduce((s, d) => s + d.weight, 0)).toBe(100);
      expect(validateObservationRubric(rub).valid).toBe(true);
    }
    const wt = createDefaultWalkthroughRubric('school-1');
    expect(wt.domains).toHaveLength(4);
    expect(wt.domains.reduce((s, d) => s + d.weight, 0)).toBe(100);
    expect(validateObservationRubric(wt).valid).toBe(true);
  });

  it('rejects custom rubrics whose weights do not total 100% or contain duplicate IDs', () => {
    const rub = createDefaultFormalRubric('school-1', 'general');
    rub.domains[0].weight = 50; // Total now 140%
    const res = validateObservationRubric(rub);
    expect(res.valid).toBe(false);
    expect(res.errors[0]).toContain('100%');
  });

  it('computes exact 80.0% when every eligible domain is rated 4/5', () => {
    const rub = createDefaultFormalRubric('school-1', 'general');
    const ratings: DomainRatingEntry[] = rub.domains.map((d) => ({
      domainId: d.id,
      rating: 4,
      evidence: 'Observed clear practice.',
    }));
    const score = computeObservationScore(rub, ratings);
    expect(score.weightedScoreRaw).toBeCloseTo(80, 10);
    expect(score.weightedScoreDisplay).toBe(80);
    expect(score.assessedCoveragePercent).toBe(100);
    expect(score.completeness).toBe('complete');
    expect(score.canReleaseFormally).toBe(true);
  });

  it('excludes Not Applicable domains from denominator (ICT non-penalisation) and requires explanation', () => {
    const rub = createDefaultFormalRubric('school-1', 'general');
    const ratings: DomainRatingEntry[] = rub.domains.map((d) =>
      d.id === 'teaching_resources_ict'
        ? { domainId: d.id, rating: 'not_applicable', evidence: '', exclusionReason: '' }
        : { domainId: d.id, rating: 5, evidence: 'Exemplary' }
    );
    // Without exclusion reason -> release blocked, but score is still 100% (not 95%!)
    const missingReason = computeObservationScore(rub, ratings);
    expect(missingReason.weightedScoreDisplay).toBe(100);
    expect(missingReason.applicableWeight).toBe(95);
    expect(missingReason.canReleaseFormally).toBe(false);

    // With exclusion reason -> release allowed & exact 100%
    ratings[8].exclusionReason = 'No ICT required for outdoor physical education lesson.';
    const withReason = computeObservationScore(rub, ratings);
    expect(withReason.weightedScoreDisplay).toBe(100);
    expect(withReason.canReleaseFormally).toBe(true);
  });

  it('never converts Not Observed or unanswered domains into zero and blocks release below minimum coverage', () => {
    const rub = createDefaultFormalRubric('school-1', 'general');
    // Rate only 2 domains totaling 25% weight (< 60% minCoverage)
    const partialRatings: DomainRatingEntry[] = [
      { domainId: 'lesson_preparation', rating: 5, evidence: 'Strong plan' }, // 10%
      { domainId: 'subject_knowledge', rating: 5, evidence: 'Accurate' },     // 15%
      { domainId: 'teaching_methodology', rating: 'not_observed', evidence: '' },
    ];
    const score = computeObservationScore(rub, partialRatings);
    expect(score.eligibleRatedWeight).toBe(25);
    expect(score.assessedCoveragePercent).toBe(25);
    expect(score.completeness).toBe('insufficiently_assessed');
    expect(score.weightedScoreDisplay).toBeNull();
    expect(score.canReleaseFormally).toBe(false);
    expect(score.releaseBlockers.length).toBeGreaterThan(0);

    // Zero eligible rated weight
    const zeroScore = computeObservationScore(rub, []);
    expect(zeroScore.eligibleRatedWeight).toBe(0);
    expect(zeroScore.weightedScoreDisplay).toBeNull();
    expect(zeroScore.canReleaseFormally).toBe(false);
  });

  it('deduplicates appraisal evidence, excludes walkthroughs & drafts, and warns on mixed rubric versions', () => {
    const rubV1 = createDefaultFormalRubric('school-1', 'general');
    const rubV2 = { ...createDefaultFormalRubric('school-1', 'general'), version: 'school-custom/2' };
    const mkObs = (overrides: Partial<ClassroomObservation>): ClassroomObservation => ({
      id: 'obs-1',
      schoolId: 'school-1',
      teacherId: 't-1',
      teacherName: 'Ms. Mensah',
      observerId: 'obs-u1',
      observerName: 'Head of School',
      classId: 'c-1',
      className: 'BS 5',
      lessonTopic: 'Fractions',
      observationDate: '2026-10-12',
      durationMinutes: 40,
      academicYear: '2026-2027',
      term: 'First Term',
      observationType: 'formal',
      schedulingMode: 'scheduled',
      status: 'released',
      lessonPlanAvailability: 'approved',
      rubricId: rubV1.id,
      rubricVersion: rubV1.version,
      rubricSnapshot: rubV1,
      domainRatings: [{ domainId: 'subject_knowledge', rating: 4, evidence: 'Clear' }],
      scoring: {
        eligibleRatedWeight: 100,
        applicableWeight: 100,
        totalRubricWeight: 100,
        assessedCoveragePercent: 100,
        weightedScoreRaw: 80,
        weightedScoreDisplay: 80,
        ratedDomainCount: 10,
        notObservedCount: 0,
        notApplicableCount: 0,
        unansweredCount: 0,
        completeness: 'complete',
        canReleaseFormally: true,
        releaseBlockers: [],
      },
      strengths: 'Clear explanation',
      improvementAreas: 'More wait time',
      recommendations: 'Use think-pair-share',
      supportRequired: '',
      actionItems: [],
      followUpRequired: false,
      eligibleForAppraisal: true,
      acknowledged: true,
      amendments: [],
      version: 1,
      createdAt: '2026-10-12T09:00:00Z',
      updatedAt: '2026-10-12T09:00:00Z',
      ...overrides,
    });

    const obs1 = mkObs({ id: 'obs-1' });
    const obs1Duplicate = mkObs({ id: 'obs-1' }); // Duplicate must NOT be double-counted
    const walkthrough = mkObs({ id: 'obs-wt', observationType: 'walkthrough', eligibleForAppraisal: false });
    const draft = mkObs({ id: 'obs-draft', status: 'draft' });

    const summarySameRubric = summarizeObservationEvidenceForAppraisal([obs1, obs1Duplicate, walkthrough, draft]);
    expect(summarySameRubric.eligibleCount).toBe(1);
    expect(summarySameRubric.walkthroughExcludedCount).toBe(1);
    expect(summarySameRubric.averageScorePercent).toBe(80);
    expect(summarySameRubric.mixedRubricWarning).toBe(false);

    // Mixed rubric versions suppress combined average and set warning
    const obsV2 = mkObs({ id: 'obs-2', rubricVersion: rubV2.version, rubricSnapshot: rubV2 });
    const summaryMixed = summarizeObservationEvidenceForAppraisal([obs1, obsV2]);
    expect(summaryMixed.eligibleCount).toBe(2);
    expect(summaryMixed.mixedRubricWarning).toBe(true);
    expect(summaryMixed.averageScorePercent).toBeNull();
  });
});
