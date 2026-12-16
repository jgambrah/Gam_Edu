export type AssessmentEntryStatus =
    | 'recorded'
    | 'missing'
    | 'absent'
    | 'exempt'
    | 'deferred'
    | 'not_conducted';

export interface AssessmentWriteInput {
    schoolId?: string | null;
    studentId?: string | null;
    classId?: string | null;
    subjectId?: string | null;
    academicYear?: string | null;
    term?: string | null;
    assessmentType?: string | null;
    assessmentName?: string | null;
    score?: number | string | null;
    maxScore?: number | string | null;
    status?: AssessmentEntryStatus | null;
    statusReason?: string | null;
    exemptionApprovedBy?: string | null;
}

export interface AssessmentValidationOptions {
    expectedSchoolId?: string | null;
    allowBonusMarks?: boolean;
    requireExemptionAuthorisation?: boolean;
}

export interface AssessmentValidationResult {
    valid: boolean;
    errors: string[];
    normalizedStatus: AssessmentEntryStatus;
    normalizedScore: number | null;
    normalizedMaxScore: number | null;
}

/**
 * Shared authoritative validation contract for all assessment-writing paths
 * (Manual Gradebook Entry, Assessment Feedback Form, Admin Migration, Bulk Import, API/Sync).
 *
 * Enforces:
 * - Required tenant, student, class, subject, period, and assessment identity fields.
 * - Cross-school rejection when `expectedSchoolId` is provided.
 * - Positive finite `maxScore > 0`.
 * - Non-negative finite `score >= 0` and `score <= maxScore` (unless `allowBonusMarks` is explicitly enabled).
 * - Explicit distinction between genuine `0` (`recorded`), `missing`, `absent`, `exempt`, `deferred`, and `not_conducted`.
 */
export function validateAssessmentInput(
    input: AssessmentWriteInput,
    options?: AssessmentValidationOptions
): AssessmentValidationResult {
    const errors: string[] = [];

    const schoolId = String(input.schoolId || '').trim();
    const studentId = String(input.studentId || '').trim();
    const classId = String(input.classId || '').trim();
    const subjectId = String(input.subjectId || '').trim();
    const academicYear = String(input.academicYear || '').trim();
    const term = String(input.term || '').trim();
    const assessmentType = String(input.assessmentType || '').trim();

    if (!schoolId) errors.push('Missing schoolId.');
    if (options?.expectedSchoolId && schoolId && schoolId !== String(options.expectedSchoolId).trim()) {
        errors.push('Cross-school assessment write rejected: schoolId does not match authorised school.');
    }
    if (!studentId) errors.push('Missing studentId.');
    if (!classId) errors.push('Missing classId.');
    if (!subjectId) errors.push('Missing subjectId.');
    if (!academicYear) errors.push('Missing academicYear.');
    if (!term) errors.push('Missing term.');
    if (!assessmentType) errors.push('Missing assessmentType.');

    const rawStatus = input.status || null;
    const isScoreBlank = input.score === undefined || input.score === null || input.score === '';
    const normalizedStatus: AssessmentEntryStatus = rawStatus
        ? rawStatus
        : (isScoreBlank ? 'missing' : 'recorded');

    // Validate maxScore (must always be finite and strictly > 0)
    const rawMax = input.maxScore;
    const parsedMax = rawMax === undefined || rawMax === null || rawMax === '' ? NaN : Number(rawMax);
    if (!Number.isFinite(parsedMax) || parsedMax <= 0) {
        errors.push('Maximum score must be a finite number greater than 0.');
    }

    // Non-scored statuses (missing / absent / exempt / deferred / not_conducted)
    if (normalizedStatus !== 'recorded') {
        if (normalizedStatus === 'exempt' && options?.requireExemptionAuthorisation && !String(input.exemptionApprovedBy || '').trim()) {
            errors.push('Authorised officer (exemptionApprovedBy) is required for an exemption.');
        }
        return {
            valid: errors.length === 0,
            errors,
            normalizedStatus,
            normalizedScore: null,
            normalizedMaxScore: Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : null,
        };
    }

    // Recorded score validation (genuine 0 is valid; negative, NaN, Infinity, or > maxScore rejected)
    const parsedScore = isScoreBlank ? NaN : Number(input.score);
    if (!Number.isFinite(parsedScore)) {
        errors.push('Score must be a valid finite number.');
    } else {
        if (parsedScore < 0) {
            errors.push(`Score (${parsedScore}) cannot be negative.`);
        }
        if (Number.isFinite(parsedMax) && parsedMax > 0 && !options?.allowBonusMarks && parsedScore > parsedMax) {
            errors.push(`Score (${parsedScore}) cannot exceed maximum score (${parsedMax}).`);
        }
    }

    return {
        valid: errors.length === 0,
        errors,
        normalizedStatus,
        normalizedScore: Number.isFinite(parsedScore) ? parsedScore : null,
        normalizedMaxScore: Number.isFinite(parsedMax) && parsedMax > 0 ? parsedMax : null,
    };
}

/**
 * Defensive validator for existing/legacy assessment records entering the scoring engine.
 * Rejects negative scores, non-finite scores, and explicit non-positive denominators (`maxScore <= 0`)
 * so invalid legacy records are NEVER silently scored with negative totals or an invented denominator of 100.
 */
export function isRawAssessmentRecordValid(record: any): { valid: boolean; reason?: string } {
    if (!record || typeof record !== 'object') {
        return { valid: false, reason: 'Record is null or not an object' };
    }
    const status = String(record.status || '').trim().toLowerCase();
    if (status === 'exempt' || status === 'deferred' || status === 'not_conducted' || status === 'missing') {
        return { valid: false, reason: `Non-scored status: ${status}` };
    }

    const rawScore = record.score;
    if (rawScore !== undefined && rawScore !== null && rawScore !== '') {
        const s = Number(rawScore);
        if (!Number.isFinite(s)) {
            return { valid: false, reason: 'Non-finite score' };
        }
        if (s < 0) {
            return { valid: false, reason: `Negative score (${s})` };
        }
    }

    const rawMax = record.maxScore;
    if (rawMax !== undefined && rawMax !== null && rawMax !== '') {
        const m = Number(rawMax);
        if (!Number.isFinite(m) || m <= 0) {
            return { valid: false, reason: `Invalid non-positive maxScore (${rawMax})` };
        }
    }

    return { valid: true };
}
