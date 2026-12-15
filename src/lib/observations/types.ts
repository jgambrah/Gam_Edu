/**
 * GAM EDU — Integrated Classroom Observation Data Contracts
 *
 * Designed as Option C: a lightweight, school-scoped Classroom Observation layer that
 * integrates cleanly with existing Lesson Planning (`lesson-plans`) and Teacher Appraisal
 * (`performanceReviews`) without duplicating staff, class, or subject records.
 */

export type ObservationType =
  | 'walkthrough'
  | 'formal'
  | 'follow_up'
  | 'targeted'
  | 'peer'
  | 'self_reflection';

export type ObservationSchedulingMode = 'scheduled' | 'unannounced';

export type ObservationStatus =
  | 'scheduled'
  | 'draft'
  | 'released'
  | 'acknowledged'
  | 'follow_up_open'
  | 'closed';

export type DomainRatingValue = 1 | 2 | 3 | 4 | 5 | 'not_observed' | 'not_applicable';

export type RubricLevelPreset = 'general' | 'early_years' | 'primary' | 'jhs' | 'shs' | 'walkthrough';

export interface ObservationRubricDomain {
  id: string;
  name: string;
  weight: number; // Percentage weight; all domains in a rubric must total 100
  description: string;
  indicators: string[];
  ntsReference?: string; // Ghana National Teachers' Standards alignment reference
  nonPenalisationNote?: string;
}

export interface ObservationRubric {
  id: string;
  schoolId: string;
  name: string;
  version: string; // e.g. "nts-default/1.0" or "school-custom/2"
  levelPreset: RubricLevelPreset;
  isWalkthrough: boolean;
  minCoveragePercent: number; // Minimum % of applicable weight required for formal release (default 60)
  domains: ObservationRubricDomain[];
  active: boolean;
  updatedAt?: string;
  updatedBy?: string;
}

export interface DomainRatingEntry {
  domainId: string;
  rating: DomainRatingValue | null; // null = unanswered
  evidence: string;
  exclusionReason?: string; // Required when rating === 'not_applicable' or 'not_observed'
}

export interface ObservationScoringSummary {
  eligibleRatedWeight: number;
  applicableWeight: number;
  totalRubricWeight: number;
  assessedCoveragePercent: number; // 0..100
  weightedScoreRaw: number | null; // Full precision 0..100; null if insufficiently assessed or 0 eligible weight
  weightedScoreDisplay: number | null; // Consistent 1-decimal display rounding
  ratedDomainCount: number;
  notObservedCount: number;
  notApplicableCount: number;
  unansweredCount: number;
  completeness: 'complete' | 'sufficient' | 'insufficiently_assessed';
  canReleaseFormally: boolean;
  releaseBlockers: string[];
}

export interface LessonPlanObservationSnapshot {
  planId: string;
  planVersion: number;
  reviewStatus: string;
  topic: string;
  objectives: string;
  activities: string;
  materials: string;
  assessmentStrategy?: string;
  curriculumStandard?: string;
  capturedAt: string;
}

export interface LessonDeliveryEvidence {
  plannedObjectivesNotes?: string;
  actualDeliveryNotes?: string;
  activitiesNotes?: string;
  learnerParticipationNotes?: string;
  resourcesUsedNotes?: string;
  assessmentOfUnderstandingNotes?: string;
  objectivesAchieved?: 'fully' | 'partially' | 'not_yet' | 'not_applicable';
}

export interface ImprovementActionItem {
  id: string;
  area: string;
  action: string;
  expectedOutcome: string;
  responsiblePerson: string;
  supportRequired: string; // e.g., Mentoring, Demonstration lesson, Resources, Workshop, Peer learning
  targetDate: string; // yyyy-MM-dd
  status: 'open' | 'in_progress' | 'completed';
  completionEvidence?: string;
  /** When the observed teacher last recorded progress on this action (teacher_action_progress). */
  teacherUpdatedAt?: string;
  /** TOBS-29: Teacher-authored progress note preserved separately from management updates. */
  teacherProgressNote?: string;
  teacherProgressUpdatedAt?: string;
  teacherProgressUpdatedBy?: string;
  /** TOBS-29: Management-authored progress note preserved separately with contributor identity & timestamp. */
  managementProgressNote?: string;
  managementProgressUpdatedAt?: string;
  managementProgressUpdatedBy?: string;
  followUpDate?: string;
  followUpOutcome?: string;
}

export interface ObservationRatingCorrection {
  domainId: string;
  domainName: string;
  fromRating: DomainRatingValue | null;
  toRating: DomainRatingValue;
  fromScoreDisplay: number | null;
  toScoreDisplay: number | null;
}

export interface ObservationAmendment {
  id: string;
  version: number;
  amendedAt: string;
  amendedByUid: string;
  amendedByName: string;
  reason: string;
  summary: string;
  materialChange: boolean;
  ratingCorrection?: ObservationRatingCorrection;
}

export interface ClassroomObservation {
  id: string;
  schoolId: string;
  teacherId: string;
  teacherName: string;
  department?: string;
  observerId: string;
  observerName: string;
  classId: string;
  className: string;
  subjectId?: string;
  subjectName?: string;
  lessonTopic: string;
  observationDate: string; // yyyy-MM-dd
  observationTime?: string; // HH:mm
  durationMinutes: number;
  academicYear: string;
  term: string;
  observationType: ObservationType;
  schedulingMode: ObservationSchedulingMode;
  status: ObservationStatus;
  lessonPlanId?: string | null;
  lessonPlanAvailability: 'approved' | 'not_yet_reviewed' | 'unavailable';
  lessonPlanSnapshot?: LessonPlanObservationSnapshot | null;
  lessonDeliveryEvidence?: LessonDeliveryEvidence;
  rubricId: string;
  rubricVersion: string;
  rubricSnapshot: ObservationRubric;
  domainRatings: DomainRatingEntry[];
  scoring: ObservationScoringSummary;
  strengths: string;
  improvementAreas: string;
  recommendations: string;
  supportRequired: string;
  actionItems: ImprovementActionItem[];
  followUpRequired: boolean;
  followUpDate?: string | null;
  followUpOfObservationId?: string | null;
  eligibleForAppraisal: boolean;
  releasedAt?: string | null;
  releasedByUid?: string | null;
  releasedByName?: string | null;
  acknowledged: boolean;
  acknowledgementStatus?: 'acknowledged_without_comments' | 'acknowledged_with_comments' | null;
  acknowledgedAt?: string | null;
  acknowledgedVersion?: number | null;
  teacherComments?: string;
  teacherReflection?: string;
  teacherSupportRequest?: string;
  materialAmendmentSinceAck?: boolean;
  /** Earlier acknowledgements, kept when the teacher re-acknowledges (e.g. after a material amendment). */
  acknowledgementHistory?: Array<{
    acknowledgedAt: string | null;
    acknowledgedVersion: number | null;
    acknowledgementStatus: string | null;
    teacherComments: string;
    teacherReflection: string;
    teacherSupportRequest: string;
  }>;
  amendments: ObservationAmendment[];
  version: number;
  createdAt: string;
  updatedAt: string;
}
