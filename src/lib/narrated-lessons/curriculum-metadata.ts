/**
 * Runtime validator for GAM EDU CurriculumMetadataV1 (`curriculum-metadata/1.0`).
 *
 * Integration boundary (explicit honesty):
 * - This module provides deterministic runtime validation for `CurriculumMetadataV1` records
 *   conforming to `docs/schemas/curriculum-metadata-v1.schema.json`.
 * - It is strictly additive and does NOT alter `slide.interactive` strict field allowlisting in
 *   `src/lib/narrated-lessons/interactive-schema.ts`, guaranteeing 100% backward compatibility
 *   with all existing published CDN lessons and legacy Art Studio pilot projects.
 */

export const AUTHORITATIVE_CURRICULUM_REFS = [
  'NACCA-JHS-COMP-2020-09',
  'NACCA-JHS-MATH-2020-09',
  'NACCA-SHS-MATH-2023-09',
] as const;

export type AuthoritativeCurriculumRefId = (typeof AUTHORITATIVE_CURRICULUM_REFS)[number];

export const SUPPLEMENTARY_MANUAL_REFS = ['MOE-SHS-COMP-TM-Y1B1-2024'] as const;
export type SupplementaryManualRefId = (typeof SUPPLEMENTARY_MANUAL_REFS)[number];

export const HISTORICAL_DRAFT_REFS = ['NACCA-JHS-COMP-DRAFT-2020-02'] as const;

export const VALID_VERIFIED_COVERAGES = [
  'direct',
  'partial',
  'foundational-readiness',
  'beyond-curriculum-enrichment',
] as const;

export type VerifiedCoverageClass = (typeof VALID_VERIFIED_COVERAGES)[number];

export interface VerifiedIndicatorCitation {
  sourceRefId: AuthoritativeCurriculumRefId;
  indicatorCode: string;
  docPage: string;
  pdfPage: string;
  coverage: VerifiedCoverageClass;
  alignmentSummary: string;
  assessmentEvidence: string;
}

export interface PendingFrameworkReference {
  pendingRefId: string;
  frameworkLabel: string;
  status: 'pending-source-verification';
  topicArea: string;
}

export interface SupplementaryManualReference {
  sourceRefId: SupplementaryManualRefId;
  sectionRef: string;
  docPage: string;
  pdfPage: string;
  note: string;
}

export interface CurriculumMetadataV1 {
  metadataSchemaVersion: 'curriculum-metadata/1.0';
  verifiedAlignments: VerifiedIndicatorCitation[];
  pendingFrameworks?: PendingFrameworkReference[];
  curriculumRequiredScope: string[];
  beyondCurriculumEnrichment?: string[];
  supplementaryManualRefs?: SupplementaryManualReference[];
}

export interface CurriculumMetadataValidationResult {
  valid: boolean;
  errors: string[];
}

const DOC_PAGE_RE = /^p\.\d+(?:[-–]\d+)?$/;
const PDF_PAGE_RE = /^pdf p\.\d+(?:[-–]\d+)?$/;
const JHS_CODE_RE = /^B[789]\.\d+\.\d+\.\d+\.\d+$/;
const SHS_PAIRED_CODE_RE = /^[123]\.\d+\.\d+\.CS\.\d+\s*\/\s*[123]\.\d+\.\d+\.LI\.\d+$/;
const PENDING_REF_RE = /^[A-Z0-9-]+-PENDING$/;

const TOP_KEYS = new Set([
  'metadataSchemaVersion',
  'verifiedAlignments',
  'pendingFrameworks',
  'curriculumRequiredScope',
  'beyondCurriculumEnrichment',
  'supplementaryManualRefs',
]);
const ALIGNMENT_KEYS = new Set([
  'sourceRefId',
  'indicatorCode',
  'docPage',
  'pdfPage',
  'coverage',
  'alignmentSummary',
  'assessmentEvidence',
]);
const PENDING_KEYS = new Set(['pendingRefId', 'frameworkLabel', 'status', 'topicArea']);
const SUPP_KEYS = new Set(['sourceRefId', 'sectionRef', 'docPage', 'pdfPage', 'note']);

function isPlainObject(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

function checkUnknownKeys(
  obj: Record<string, unknown>,
  allowed: Set<string>,
  prefix: string,
  errors: string[],
) {
  for (const key of Object.keys(obj)) {
    if (!allowed.has(key)) {
      errors.push(`${prefix}: unknown property "${key}" is not allowed.`);
    }
  }
}

export function validateCurriculumMetadataV1(input: unknown): CurriculumMetadataValidationResult {
  const errors: string[] = [];
  if (!isPlainObject(input)) {
    return { valid: false, errors: ['CurriculumMetadataV1 must be a JSON object.'] };
  }

  checkUnknownKeys(input, TOP_KEYS, 'root', errors);

  if (input.metadataSchemaVersion !== 'curriculum-metadata/1.0') {
    errors.push('metadataSchemaVersion must equal "curriculum-metadata/1.0".');
  }

  if (!Array.isArray(input.verifiedAlignments)) {
    errors.push('verifiedAlignments must be an array.');
  } else {
    input.verifiedAlignments.forEach((item, idx) => {
      const p = `verifiedAlignments[${idx}]`;
      if (!isPlainObject(item)) {
        errors.push(`${p}: must be an object.`);
        return;
      }
      checkUnknownKeys(item, ALIGNMENT_KEYS, p, errors);

      const ref = item.sourceRefId;
      if (typeof ref !== 'string') {
        errors.push(`${p}.sourceRefId: must be a string.`);
      } else if ((HISTORICAL_DRAFT_REFS as readonly string[]).includes(ref)) {
        errors.push(`${p}.sourceRefId: historical draft "${ref}" is forbidden in verifiedAlignments.`);
      } else if ((SUPPLEMENTARY_MANUAL_REFS as readonly string[]).includes(ref)) {
        errors.push(`${p}.sourceRefId: supplementary manual "${ref}" must be placed in supplementaryManualRefs, not verifiedAlignments.`);
      } else if (!(AUTHORITATIVE_CURRICULUM_REFS as readonly string[]).includes(ref)) {
        errors.push(`${p}.sourceRefId: "${ref}" is not an authoritative curriculum in the reference register.`);
      }

      const code = item.indicatorCode;
      if (typeof code !== 'string' || code.trim().length < 5) {
        errors.push(`${p}.indicatorCode: must be a non-empty indicator code.`);
      } else if (ref === 'NACCA-JHS-COMP-2020-09' || ref === 'NACCA-JHS-MATH-2020-09') {
        if (!JHS_CODE_RE.test(code.trim())) {
          errors.push(`${p}.indicatorCode: JHS code "${code}" must match B7–B9 indicator format (B[7-9].x.y.z.w).`);
        }
      } else if (ref === 'NACCA-SHS-MATH-2023-09') {
        if (!SHS_PAIRED_CODE_RE.test(code.trim())) {
          errors.push(`${p}.indicatorCode: SHS Math code "${code}" must pair CS and LI (e.g. "2.3.1.CS.1 / 2.3.1.LI.3") to prevent sibling LI ambiguity.`);
        }
      }

      if (typeof item.docPage !== 'string' || !DOC_PAGE_RE.test(item.docPage)) {
        errors.push(`${p}.docPage: must match "p.<number>" (e.g. "p.75").`);
      }
      if (typeof item.pdfPage !== 'string' || !PDF_PAGE_RE.test(item.pdfPage)) {
        errors.push(`${p}.pdfPage: must match "pdf p.<number>" (e.g. "pdf p.105").`);
      }
      if (
        typeof item.coverage !== 'string' ||
        !(VALID_VERIFIED_COVERAGES as readonly string[]).includes(item.coverage)
      ) {
        errors.push(`${p}.coverage: must be one of ${VALID_VERIFIED_COVERAGES.join(', ')}.`);
      }
      if (typeof item.alignmentSummary !== 'string' || item.alignmentSummary.trim().length < 10) {
        errors.push(`${p}.alignmentSummary: must be at least 10 characters.`);
      }
      if (typeof item.assessmentEvidence !== 'string' || item.assessmentEvidence.trim().length < 10) {
        errors.push(`${p}.assessmentEvidence: must be at least 10 characters.`);
      }
    });
  }

  if (input.pendingFrameworks !== undefined) {
    if (!Array.isArray(input.pendingFrameworks)) {
      errors.push('pendingFrameworks must be an array when provided.');
    } else {
      input.pendingFrameworks.forEach((pf, idx) => {
        const p = `pendingFrameworks[${idx}]`;
        if (!isPlainObject(pf)) {
          errors.push(`${p}: must be an object.`);
          return;
        }
        checkUnknownKeys(pf, PENDING_KEYS, p, errors);
        if (typeof pf.pendingRefId !== 'string' || !PENDING_REF_RE.test(pf.pendingRefId)) {
          errors.push(`${p}.pendingRefId: must end with "-PENDING".`);
        }
        if (typeof pf.frameworkLabel !== 'string' || pf.frameworkLabel.trim().length < 4) {
          errors.push(`${p}.frameworkLabel: must be at least 4 characters.`);
        }
        if (pf.status !== 'pending-source-verification') {
          errors.push(`${p}.status: must equal "pending-source-verification".`);
        }
        if (typeof pf.topicArea !== 'string' || pf.topicArea.trim().length < 4) {
          errors.push(`${p}.topicArea: must be at least 4 characters.`);
        }
      });
    }
  }

  if (!Array.isArray(input.curriculumRequiredScope) || input.curriculumRequiredScope.length === 0) {
    errors.push('curriculumRequiredScope must be a non-empty array of strings.');
  } else {
    input.curriculumRequiredScope.forEach((s, idx) => {
      if (typeof s !== 'string' || s.trim().length < 4) {
        errors.push(`curriculumRequiredScope[${idx}]: must be a string of at least 4 characters.`);
      }
    });
  }

  if (input.beyondCurriculumEnrichment !== undefined) {
    if (!Array.isArray(input.beyondCurriculumEnrichment)) {
      errors.push('beyondCurriculumEnrichment must be an array when provided.');
    } else {
      input.beyondCurriculumEnrichment.forEach((s, idx) => {
        if (typeof s !== 'string' || s.trim().length < 4) {
          errors.push(`beyondCurriculumEnrichment[${idx}]: must be a string of at least 4 characters.`);
        }
      });
    }
  }

  if (input.supplementaryManualRefs !== undefined) {
    if (!Array.isArray(input.supplementaryManualRefs)) {
      errors.push('supplementaryManualRefs must be an array when provided.');
    } else {
      input.supplementaryManualRefs.forEach((ref, idx) => {
        const p = `supplementaryManualRefs[${idx}]`;
        if (!isPlainObject(ref)) {
          errors.push(`${p}: must be an object.`);
          return;
        }
        checkUnknownKeys(ref, SUPP_KEYS, p, errors);
        if (ref.sourceRefId !== 'MOE-SHS-COMP-TM-Y1B1-2024') {
          errors.push(`${p}.sourceRefId: must be a registered supplementary manual.`);
        }
        if (typeof ref.sectionRef !== 'string' || ref.sectionRef.trim().length < 3) {
          errors.push(`${p}.sectionRef: must be at least 3 characters.`);
        }
        if (typeof ref.docPage !== 'string' || !DOC_PAGE_RE.test(ref.docPage)) {
          errors.push(`${p}.docPage: must match "p.<number>".`);
        }
        if (typeof ref.pdfPage !== 'string' || !PDF_PAGE_RE.test(ref.pdfPage)) {
          errors.push(`${p}.pdfPage: must match "pdf p.<number>".`);
        }
        if (typeof ref.note !== 'string' || ref.note.trim().length < 8) {
          errors.push(`${p}.note: must be at least 8 characters.`);
        }
      });
    }
  }

  return { valid: errors.length === 0, errors };
}
