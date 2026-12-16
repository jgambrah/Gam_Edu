/**
 * Workstream L: Pure, Read-Only, Anonymised Historical Academic Impact Classifier.
 *
 * Strictly read-only — ZERO Firestore or write imports.
 * Distinguishes:
 *  - confirmed_discrepancy
 *  - potential_discrepancy
 *  - insufficient_historical_evidence
 *  - no_discrepancy
 * While strictly separating:
 *  - previously_issued_official
 *  - unpublished_provisional
 */

import { roundHalfUpScore } from './academic-series';

export type ImpactEvidenceStatus =
    | 'confirmed_discrepancy'
    | 'potential_discrepancy'
    | 'insufficient_historical_evidence'
    | 'no_discrepancy';

export type RecordOfficiality =
    | 'previously_issued_official'
    | 'unpublished_provisional';

export interface AnonymisedSubjectRecordInput {
    anonymisedRecordId: string;
    anonymisedSchoolKey: string;
    termId: string;
    isOfficialIssued: boolean;
    hasVerifiedHistoricalConfig: boolean;
    hasConfigConflict?: boolean;
    storedCa?: number | null;
    storedExam?: number | null;
    storedTotal?: number | null;
    /** Raw numerator/denominator when raw assessments are available for exact-rational verification */
    rawCaScore?: number | null;
    rawCaMax?: number | null;
    rawExamScore?: number | null;
    rawExamMax?: number | null;
    caWeight?: number | null;
    examWeight?: number | null;
    snapshotCalcVersion?: number | null;
}

export interface AnonymisedImpactFinding {
    anonymisedRecordId: string;
    anonymisedSchoolKey: string;
    termId: string;
    officiality: RecordOfficiality;
    evidenceStatus: ImpactEvidenceStatus;
    reasons: string[];
    storedTotal: number | null;
    expectedTotal: number | null;
    deltaMarks: number | null;
}

export interface AnonymisedImpactSummary {
    totalInspected: number;
    byOfficiality: Record<RecordOfficiality, number>;
    byEvidenceStatus: Record<ImpactEvidenceStatus, number>;
    confirmedOfficialCount: number;
    confirmedProvisionalCount: number;
    insufficientEvidenceOfficialCount: number;
    findings: AnonymisedImpactFinding[];
}

export function classifyHistoricalAcademicImpact(
    input: AnonymisedSubjectRecordInput
): AnonymisedImpactFinding {
    const officiality: RecordOfficiality = input.isOfficialIssued
        ? 'previously_issued_official'
        : 'unpublished_provisional';
    const storedTotal = typeof input.storedTotal === 'number' && Number.isFinite(input.storedTotal)
        ? input.storedTotal
        : null;

    // 1. Insufficient historical evidence: missing or conflicting period config -> NEVER silently recalculate!
    if (!input.hasVerifiedHistoricalConfig || input.hasConfigConflict) {
        return {
            anonymisedRecordId: input.anonymisedRecordId,
            anonymisedSchoolKey: input.anonymisedSchoolKey,
            termId: input.termId,
            officiality,
            evidenceStatus: 'insufficient_historical_evidence',
            reasons: [
                input.hasConfigConflict
                    ? 'Conflicting embedded historical configuration provenance.'
                    : 'Historical period weights/grading configuration missing.',
            ],
            storedTotal,
            expectedTotal: null,
            deltaMarks: null,
        };
    }

    const caW = typeof input.caWeight === 'number' && Number.isFinite(input.caWeight) ? input.caWeight : null;
    const examW = typeof input.examWeight === 'number' && Number.isFinite(input.examWeight) ? input.examWeight : null;

    // 2. If raw marks + verified weights are present, perform exact-rational verification (read-only)
    const hasRawCa = typeof input.rawCaScore === 'number' && typeof input.rawCaMax === 'number' && input.rawCaMax > 0;
    const hasRawExam = typeof input.rawExamScore === 'number' && typeof input.rawExamMax === 'number' && input.rawExamMax > 0;

    if (caW !== null && examW !== null && (hasRawCa || hasRawExam)) {
        const expectedCa = hasRawCa
            ? roundHalfUpScore((input.rawCaScore! / input.rawCaMax!) * caW)
            : 0;
        const expectedExam = hasRawExam
            ? roundHalfUpScore((input.rawExamScore! / input.rawExamMax!) * examW)
            : 0;
        const expectedTotal = expectedCa + expectedExam;
        const reasons: string[] = [];

        if (typeof input.storedCa === 'number' && input.storedCa !== expectedCa) {
            reasons.push(`CA mismatch: stored=${input.storedCa}, exactHalfUp=${expectedCa}`);
        }
        if (typeof input.storedExam === 'number' && input.storedExam !== expectedExam) {
            reasons.push(`Exam mismatch: stored=${input.storedExam}, exactHalfUp=${expectedExam}`);
        }
        if (storedTotal !== null && storedTotal !== expectedTotal) {
            reasons.push(`Total mismatch: stored=${storedTotal}, exactHalfUp=${expectedTotal}`);
        }

        if (reasons.length > 0) {
            return {
                anonymisedRecordId: input.anonymisedRecordId,
                anonymisedSchoolKey: input.anonymisedSchoolKey,
                termId: input.termId,
                officiality,
                evidenceStatus: 'confirmed_discrepancy',
                reasons,
                storedTotal,
                expectedTotal,
                deltaMarks: storedTotal !== null ? expectedTotal - storedTotal : null,
            };
        }

        return {
            anonymisedRecordId: input.anonymisedRecordId,
            anonymisedSchoolKey: input.anonymisedSchoolKey,
            termId: input.termId,
            officiality,
            evidenceStatus: 'no_discrepancy',
            reasons: [],
            storedTotal,
            expectedTotal,
            deltaMarks: 0,
        };
    }

    // 3. No raw marks available: check structural exposure indicators (e.g. legacy calcVersion < 4)
    if (typeof input.snapshotCalcVersion === 'number' && input.snapshotCalcVersion < 4) {
        return {
            anonymisedRecordId: input.anonymisedRecordId,
            anonymisedSchoolKey: input.anonymisedSchoolKey,
            termId: input.termId,
            officiality,
            evidenceStatus: 'potential_discrepancy',
            reasons: [`Legacy snapshot calcVersion=${input.snapshotCalcVersion} (< 4); raw assessment corroboration required.`],
            storedTotal,
            expectedTotal: null,
            deltaMarks: null,
        };
    }

    return {
        anonymisedRecordId: input.anonymisedRecordId,
        anonymisedSchoolKey: input.anonymisedSchoolKey,
        termId: input.termId,
        officiality,
        evidenceStatus: 'insufficient_historical_evidence',
        reasons: ['Raw assessment breakdown unavailable for independent verification.'],
        storedTotal,
        expectedTotal: null,
        deltaMarks: null,
    };
}

export function summarizeHistoricalAcademicImpact(
    inputs: AnonymisedSubjectRecordInput[]
): AnonymisedImpactSummary {
    const findings = inputs.map(classifyHistoricalAcademicImpact);
    const byOfficiality: Record<RecordOfficiality, number> = {
        previously_issued_official: 0,
        unpublished_provisional: 0,
    };
    const byEvidenceStatus: Record<ImpactEvidenceStatus, number> = {
        confirmed_discrepancy: 0,
        potential_discrepancy: 0,
        insufficient_historical_evidence: 0,
        no_discrepancy: 0,
    };
    let confirmedOfficialCount = 0;
    let confirmedProvisionalCount = 0;
    let insufficientEvidenceOfficialCount = 0;

    for (const f of findings) {
        byOfficiality[f.officiality]++;
        byEvidenceStatus[f.evidenceStatus]++;
        if (f.evidenceStatus === 'confirmed_discrepancy') {
            if (f.officiality === 'previously_issued_official') confirmedOfficialCount++;
            else confirmedProvisionalCount++;
        }
        if (f.evidenceStatus === 'insufficient_historical_evidence' && f.officiality === 'previously_issued_official') {
            insufficientEvidenceOfficialCount++;
        }
    }

    return {
        totalInspected: findings.length,
        byOfficiality,
        byEvidenceStatus,
        confirmedOfficialCount,
        confirmedProvisionalCount,
        insufficientEvidenceOfficialCount,
        findings,
    };
}
