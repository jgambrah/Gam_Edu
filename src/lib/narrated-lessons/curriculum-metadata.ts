/**
 * Runtime & authoring-time validator for GAM EDU CurriculumMetadataV1 (`curriculum-metadata/1.0`, P2A-076).
 *
 * Parity & Integration Guarantees:
 * - Stays in 1:1 parity with `docs/schemas/curriculum-metadata-v1.schema.json` (verified by unit tests).
 * - Validates registered document reference IDs, editions, exact SHA-256 digests, indicator code grammar,
 *   dual page references, and PDF page bounds.
 * - Explicitly separates verified citation provenance (`citationVerificationStatus`) from educational
 *   coverage verification (`coverageVerificationStatus`) and requires `coverageJustification` evidence.
 * - Keeps beyond-curriculum enrichment strictly outside `verifiedAlignments`.
 * - Integrated into authoring-time CLI (`scripts/lessons/validate-curriculum-metadata.ts`) and optional
 *   publish-time gate (`scripts/lessons/publish-lesson.ts`) with ZERO runtime DB reads or AI calls,
 *   while preserving 100% backward compatibility with legacy lessons (no `curriculumMetadata` required).
 */

export interface RegisteredCurriculumDocument {
  refId: AuthoritativeCurriculumRefId;
  edition: 'September 2020' | 'September 2023';
  sha256: string;
  maxPdfPage: number;
}

export const REGISTERED_CURRICULUM_DOCUMENTS = {
  'NACCA-JHS-COMP-2020-09': {
    refId: 'NACCA-JHS-COMP-2020-09',
    edition: 'September 2020',
    sha256: '4d157e4ed4acf74879a0b8f7378319221ee639f42ce0d3b5eb820029210253fe',
    maxPdfPage: 95,
  },
  'NACCA-JHS-MATH-2020-09': {
    refId: 'NACCA-JHS-MATH-2020-09',
    edition: 'September 2020',
    sha256: '220a7c1d435ecb4d81bd90bd081c44038aeab3a28a5e9f888128a4b450ef4bd2',
    maxPdfPage: 259,
  },
  'NACCA-SHS-MATH-2023-09': {
    refId: 'NACCA-SHS-MATH-2023-09',
    edition: 'September 2023',
    sha256: '6c0b53dc3c8b58a0743e3c9883578291f2b01d6f6072e352014f30eb4c6c2cfa',
    maxPdfPage: 385,
  },
} as const;

export const REGISTERED_SUPPLEMENTARY_MANUALS = {
  'MOE-SHS-COMP-TM-Y1B1-2024': {
    refId: 'MOE-SHS-COMP-TM-Y1B1-2024',
    edition: '2024',
    sha256: '223f140b87ff2b53009eac39b305e051f24222efc44f4fdb4086f07f9a6da836',
    maxPdfPage: 128,
  },
} as const;

export const AUTHORITATIVE_CURRICULUM_REFS = [
  'NACCA-JHS-COMP-2020-09',
  'NACCA-JHS-MATH-2020-09',
  'NACCA-SHS-MATH-2023-09',
] as const;

export type AuthoritativeCurriculumRefId = (typeof AUTHORITATIVE_CURRICULUM_REFS)[number];

export const SUPPLEMENTARY_MANUAL_REFS = ['MOE-SHS-COMP-TM-Y1B1-2024'] as const;
export type SupplementaryManualRefId = (typeof SUPPLEMENTARY_MANUAL_REFS)[number];

export const HISTORICAL_DRAFT_REFS = ['NACCA-JHS-COMP-DRAFT-2020-02'] as const;

/** Enrichment is strictly forbidden in verifiedAlignments; it belongs only in beyondCurriculumEnrichment. */
export const VALID_VERIFIED_COVERAGES = ['direct', 'partial', 'foundational-readiness'] as const;
export type VerifiedCoverageClass = (typeof VALID_VERIFIED_COVERAGES)[number];

export const VALID_COVERAGE_SCOPES = ['activity', 'module', 'platform-cumulative'] as const;
export type CoverageScopeTier = (typeof VALID_COVERAGE_SCOPES)[number];

export const VALID_COVERAGE_VERIFICATION_STATUSES = [
  'verified-coverage',
  'provisional-pending-independent-review',
] as const;
export type CoverageVerificationStatus = (typeof VALID_COVERAGE_VERIFICATION_STATUSES)[number];

export interface RegisteredIndicatorEntry {
  sourceRefId: AuthoritativeCurriculumRefId;
  docPage: string;
  pdfPage: string;
  /** True when the indicator specifies multiple distinct sub-skills that a single narrow activity cannot satisfy alone. */
  multiPartSkills: boolean;
}

/**
 * Exact source-verified indicator membership & dual-page registry (P2A-076).
 * Every entry is verified directly against the authoritative NaCCA PDFs listed in REGISTERED_CURRICULUM_DOCUMENTS.
 */
export const REGISTERED_INDICATORS: Record<string, RegisteredIndicatorEntry> = {
  // NACCA-JHS-COMP-2020-09 (Sep 2020, 95 pp.)
  'B7.4.1.1.1': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.20', pdfPage: 'pdf p.49', multiPartSkills: false },
  'B7.4.1.1.2': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.20', pdfPage: 'pdf p.49', multiPartSkills: true },
  'B7.4.1.1.3': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.20', pdfPage: 'pdf p.49', multiPartSkills: true },
  'B7.4.2.1.1': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.21', pdfPage: 'pdf p.50', multiPartSkills: true },
  'B7.4.2.1.2': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.21', pdfPage: 'pdf p.50', multiPartSkills: false },
  'B8.4.1.1.1': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.36', pdfPage: 'pdf p.65', multiPartSkills: true },
  'B8.4.2.1.1': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.37', pdfPage: 'pdf p.66', multiPartSkills: true },
  'B8.4.2.1.2': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.37', pdfPage: 'pdf p.66', multiPartSkills: true },
  'B9.4.1.1.1': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.53', pdfPage: 'pdf p.82', multiPartSkills: false },
  'B9.4.1.1.2': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.53', pdfPage: 'pdf p.82', multiPartSkills: false },
  'B9.4.2.1.1': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.54', pdfPage: 'pdf p.83', multiPartSkills: true },
  'B9.4.2.1.2': { sourceRefId: 'NACCA-JHS-COMP-2020-09', docPage: 'p.54', pdfPage: 'pdf p.83', multiPartSkills: true },
  // NACCA-JHS-MATH-2020-09 (Sep 2020, 259 pp.)
  'B7.2.1.1.3': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.30', pdfPage: 'pdf p.60', multiPartSkills: true },
  'B7.2.1.1.4': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.31', pdfPage: 'pdf p.61', multiPartSkills: true },
  'B7.3.1.1.1': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.47', pdfPage: 'pdf p.77', multiPartSkills: true },
  'B7.3.1.1.2': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.48', pdfPage: 'pdf p.78', multiPartSkills: true },
  'B7.3.2.1.3': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.63', pdfPage: 'pdf p.93', multiPartSkills: true },
  'B7.3.2.3.1': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.67', pdfPage: 'pdf p.97', multiPartSkills: false },
  'B7.3.2.3.3': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.70', pdfPage: 'pdf p.100', multiPartSkills: true },
  'B7.3.2.3.5': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.71', pdfPage: 'pdf p.101', multiPartSkills: false },
  'B7.3.3.1.1': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.72', pdfPage: 'pdf p.102', multiPartSkills: false },
  'B7.3.3.1.2': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.73', pdfPage: 'pdf p.103', multiPartSkills: true },
  'B7.3.3.1.3': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.75', pdfPage: 'pdf p.105', multiPartSkills: true },
  'B7.3.3.1.4': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.76', pdfPage: 'pdf p.106', multiPartSkills: true },
  'B8.3.1.1.2': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.124', pdfPage: 'pdf p.154', multiPartSkills: false },
  'B8.3.2.2.1': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.149', pdfPage: 'pdf p.179', multiPartSkills: true },
  'B8.3.3.1.1': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.151', pdfPage: 'pdf p.181', multiPartSkills: true },
  'B8.3.3.1.2': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.152', pdfPage: 'pdf p.182', multiPartSkills: true },
  'B8.3.3.1.3': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.152', pdfPage: 'pdf p.182', multiPartSkills: false },
  'B9.3.1.1.1': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.196', pdfPage: 'pdf p.226', multiPartSkills: true },
  'B9.3.1.1.2': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.198', pdfPage: 'pdf p.228', multiPartSkills: true },
  'B9.3.2.1.4': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.207', pdfPage: 'pdf p.237', multiPartSkills: false },
  'B9.3.3.1.3': { sourceRefId: 'NACCA-JHS-MATH-2020-09', docPage: 'p.210', pdfPage: 'pdf p.240', multiPartSkills: true },
  // NACCA-SHS-MATH-2023-09 (Sep 2023, 385 pp.)
  '1.1.1.CS.2 / 1.1.1.LI.3': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.35', pdfPage: 'pdf p.37', multiPartSkills: true },
  // Legitimate official NaCCA SHS Math citation (exterior angle theorem of a triangle); available for future lessons that genuinely teach it, NOT claimed by Art Studio (P2A-124).
  '1.3.1.CS.1 / 1.3.1.LI.3': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.93', pdfPage: 'pdf p.95', multiPartSkills: true },
  '1.3.1.CS.1 / 1.3.1.LI.5': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.99', pdfPage: 'pdf p.101', multiPartSkills: true },
  '1.3.2.CS.1 / 1.3.2.LI.2': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.111', pdfPage: 'pdf p.113', multiPartSkills: true },
  '2.2.2.CS.1 / 2.2.2.LI.1': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.201', pdfPage: 'pdf p.203', multiPartSkills: true },
  '2.2.2.CS.1 / 2.2.2.LI.2': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.202', pdfPage: 'pdf p.204', multiPartSkills: true },
  '2.2.2.CS.1 / 2.2.2.LI.3': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.203', pdfPage: 'pdf p.205', multiPartSkills: true },
  '2.3.1.CS.1 / 2.3.1.LI.1': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.211', pdfPage: 'pdf p.213', multiPartSkills: true },
  '2.3.1.CS.1 / 2.3.1.LI.2': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.216', pdfPage: 'pdf p.218', multiPartSkills: true },
  '2.3.1.CS.1 / 2.3.1.LI.3': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.221', pdfPage: 'pdf p.223', multiPartSkills: true },
  '3.1.2.CS.1 / 3.1.2.LI.1': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.303', pdfPage: 'pdf p.305', multiPartSkills: true },
  '3.1.2.CS.1 / 3.1.2.LI.2': { sourceRefId: 'NACCA-SHS-MATH-2023-09', docPage: 'p.303', pdfPage: 'pdf p.305', multiPartSkills: true },
};

export interface VerifiedIndicatorCitation {
  sourceRefId: AuthoritativeCurriculumRefId;
  documentEdition: 'September 2020' | 'September 2023';
  documentSha256: string;
  indicatorCode: string;
  docPage: string;
  pdfPage: string;
  coverage: VerifiedCoverageClass;
  citationVerificationStatus: 'verified-against-source';
  coverageVerificationStatus: CoverageVerificationStatus;
  /** Mandatory when coverageVerificationStatus === 'verified-coverage' (independent audit/rater record ref). */
  independentVerificationRef?: string;
  coverageJustification: string;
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
  documentEdition: '2024';
  documentSha256: string;
  sectionRef: string;
  docPage: string;
  pdfPage: string;
  note: string;
}

export interface CurriculumMetadataV1 {
  metadataSchemaVersion: 'curriculum-metadata/1.0';
  coverageScope?: CoverageScopeTier;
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

const DOC_PAGE_RE = /^p\.(\d+)(?:[-–](\d+))?$/;
const PDF_PAGE_RE = /^pdf p\.(\d+)(?:[-–](\d+))?$/;
const JHS_CODE_RE = /^B[789]\.\d+\.\d+\.\d+\.\d+$/;
const SHS_PAIRED_CODE_RE = /^[123]\.\d+\.\d+\.CS\.\d+\s*\/\s*[123]\.\d+\.\d+\.LI\.\d+$/;
const ANY_INDICATOR_CODE_RE = /\b(?:B[789]\.\d+\.\d+\.\d+\.\d+|[123]\.\d+\.\d+\.(?:CS|LI)\.\d+)\b/;
const PENDING_REF_RE = /^[A-Z0-9-]+-PENDING$/;

/**
 * P2A-091 & P2A-104: Registered verification artefacts that actually exist in the candidate tree
 * and may back `coverageVerificationStatus: 'verified-coverage'`. Arbitrary strings (e.g. "xxxxxxxx")
 * and dangling unresolvable paths are rejected fail-closed.
 */
export const REGISTERED_VERIFICATION_RECORDS: ReadonlySet<string> = new Set([
  'docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md',
  'docs/CURRICULUM_REFERENCE_REGISTER.md',
  'docs/ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md',
]);

const TOP_KEYS = new Set([
  'metadataSchemaVersion',
  'coverageScope',
  'verifiedAlignments',
  'pendingFrameworks',
  'curriculumRequiredScope',
  'beyondCurriculumEnrichment',
  'supplementaryManualRefs',
]);
const ALIGNMENT_KEYS = new Set([
  'sourceRefId',
  'documentEdition',
  'documentSha256',
  'indicatorCode',
  'docPage',
  'pdfPage',
  'coverage',
  'citationVerificationStatus',
  'coverageVerificationStatus',
  'independentVerificationRef',
  'coverageJustification',
  'alignmentSummary',
  'assessmentEvidence',
]);
const PENDING_KEYS = new Set(['pendingRefId', 'frameworkLabel', 'status', 'topicArea']);
const SUPP_KEYS = new Set([
  'sourceRefId',
  'documentEdition',
  'documentSha256',
  'sectionRef',
  'docPage',
  'pdfPage',
  'note',
]);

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

function validatePdfPageBounds(
  pdfPageStr: unknown,
  maxPdfPage: number,
  fieldPath: string,
  errors: string[],
) {
  if (typeof pdfPageStr !== 'string') {
    errors.push(`${fieldPath}: must match "pdf p.<number>" (e.g. "pdf p.105").`);
    return;
  }
  const m = PDF_PAGE_RE.exec(pdfPageStr);
  if (!m) {
    errors.push(`${fieldPath}: must match "pdf p.<number>" (e.g. "pdf p.105").`);
    return;
  }
  const start = Number.parseInt(m[1], 10);
  const end = m[2] ? Number.parseInt(m[2], 10) : start;
  if (start < 1 || end < start || end > maxPdfPage) {
    errors.push(`${fieldPath}: page range "${pdfPageStr}" is out of bounds for registered document (1..${maxPdfPage}).`);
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

  if (
    input.coverageScope !== undefined &&
    (typeof input.coverageScope !== 'string' ||
      !(VALID_COVERAGE_SCOPES as readonly string[]).includes(input.coverageScope))
  ) {
    errors.push(`coverageScope must be one of ${VALID_COVERAGE_SCOPES.join(', ')}.`);
  }

  if (!Array.isArray(input.verifiedAlignments)) {
    errors.push('verifiedAlignments must be an array.');
  } else if (input.verifiedAlignments.length === 0) {
    errors.push('verifiedAlignments must be non-empty; do not declare verified curriculum metadata with an empty verifiedAlignments array.');
  } else {
    input.verifiedAlignments.forEach((item, idx) => {
      const p = `verifiedAlignments[${idx}]`;
      if (!isPlainObject(item)) {
        errors.push(`${p}: must be an object.`);
        return;
      }
      checkUnknownKeys(item, ALIGNMENT_KEYS, p, errors);

      const ref = item.sourceRefId;
      let registered: RegisteredCurriculumDocument | null = null;
      if (typeof ref !== 'string') {
        errors.push(`${p}.sourceRefId: must be a string.`);
      } else if ((HISTORICAL_DRAFT_REFS as readonly string[]).includes(ref)) {
        errors.push(`${p}.sourceRefId: historical draft "${ref}" is forbidden in verifiedAlignments.`);
      } else if ((SUPPLEMENTARY_MANUAL_REFS as readonly string[]).includes(ref)) {
        errors.push(`${p}.sourceRefId: supplementary manual "${ref}" must be placed in supplementaryManualRefs, not verifiedAlignments.`);
      } else if (ref in REGISTERED_CURRICULUM_DOCUMENTS) {
        registered = REGISTERED_CURRICULUM_DOCUMENTS[ref as AuthoritativeCurriculumRefId];
      } else {
        errors.push(`${p}.sourceRefId: "${ref}" is not an authoritative curriculum in the reference register.`);
      }

      if (registered) {
        if (item.documentEdition !== registered.edition) {
          errors.push(`${p}.documentEdition: expected "${registered.edition}" for ${registered.refId}.`);
        }
        if (item.documentSha256 !== registered.sha256) {
          errors.push(`${p}.documentSha256: digest does not match registered SHA-256 for ${registered.refId}.`);
        }
      } else {
        if (typeof item.documentEdition !== 'string' || item.documentEdition.trim().length < 4) {
          errors.push(`${p}.documentEdition: must be a registered curriculum edition string.`);
        }
        if (typeof item.documentSha256 !== 'string' || !/^[a-f0-9]{64}$/.test(item.documentSha256)) {
          errors.push(`${p}.documentSha256: must be a 64-character lowercase SHA-256 hex digest.`);
        }
      }

      const code = item.indicatorCode;
      const normalizedCode = typeof code === 'string' ? code.trim().replace(/\s*\/\s*/g, ' / ') : '';
      let regInd: RegisteredIndicatorEntry | null = null;
      if (typeof code !== 'string' || normalizedCode.length < 5) {
        errors.push(`${p}.indicatorCode: must be a non-empty indicator code.`);
      } else {
        if (ref === 'NACCA-JHS-COMP-2020-09' || ref === 'NACCA-JHS-MATH-2020-09') {
          if (!JHS_CODE_RE.test(normalizedCode)) {
            errors.push(`${p}.indicatorCode: JHS code "${code}" must match B7–B9 indicator format (B[7-9].x.y.z.w).`);
          }
        } else if (ref === 'NACCA-SHS-MATH-2023-09') {
          if (!SHS_PAIRED_CODE_RE.test(normalizedCode)) {
            errors.push(`${p}.indicatorCode: SHS Math code "${code}" must pair CS and LI (e.g. "2.3.1.CS.1 / 2.3.1.LI.3") to prevent sibling LI ambiguity.`);
          }
        }
        // P2A-076: Check actual membership in REGISTERED_INDICATORS (not merely syntax!)
        if (normalizedCode in REGISTERED_INDICATORS) {
          regInd = REGISTERED_INDICATORS[normalizedCode];
          if (registered && regInd.sourceRefId !== registered.refId) {
            errors.push(
              `${p}.indicatorCode: "${normalizedCode}" belongs to ${regInd.sourceRefId}, not ${registered.refId}.`,
            );
          }
        } else if (registered) {
          errors.push(
            `${p}.indicatorCode: "${normalizedCode}" is not a verified registered indicator in ${registered.refId}.`,
          );
        }
      }

      if (typeof item.docPage !== 'string' || !DOC_PAGE_RE.test(item.docPage)) {
        errors.push(`${p}.docPage: must match "p.<number>" (e.g. "p.75").`);
      } else if (regInd && item.docPage !== regInd.docPage) {
        errors.push(
          `${p}.docPage: "${item.docPage}" does not match registered document page "${regInd.docPage}" for ${normalizedCode}.`,
        );
      }
      validatePdfPageBounds(item.pdfPage, registered ? registered.maxPdfPage : 999, `${p}.pdfPage`, errors);
      if (regInd && typeof item.pdfPage === 'string' && item.pdfPage !== regInd.pdfPage) {
        errors.push(
          `${p}.pdfPage: "${item.pdfPage}" does not match registered PDF page "${regInd.pdfPage}" for ${normalizedCode}.`,
        );
      }

      if (item.coverage === 'beyond-curriculum-enrichment') {
        errors.push(`${p}.coverage: beyond-curriculum enrichment must be recorded in beyondCurriculumEnrichment, not verifiedAlignments.`);
      } else if (
        typeof item.coverage !== 'string' ||
        !(VALID_VERIFIED_COVERAGES as readonly string[]).includes(item.coverage)
      ) {
        errors.push(`${p}.coverage: must be one of ${VALID_VERIFIED_COVERAGES.join(', ')}.`);
      } else if (
        item.coverage === 'direct' &&
        regInd?.multiPartSkills &&
        input.coverageScope !== 'platform-cumulative'
      ) {
        errors.push(
          `${p}.coverage: "direct" full-coverage claim on multi-part indicator "${normalizedCode}" is unsupported at ${String(input.coverageScope ?? 'activity')} scope; use "partial" or "platform-cumulative" with independent verification.`,
        );
      }

      if (item.citationVerificationStatus !== 'verified-against-source') {
        errors.push(`${p}.citationVerificationStatus: must equal "verified-against-source".`);
      }
      if (
        typeof item.coverageVerificationStatus !== 'string' ||
        !(VALID_COVERAGE_VERIFICATION_STATUSES as readonly string[]).includes(item.coverageVerificationStatus)
      ) {
        errors.push(`${p}.coverageVerificationStatus: must be one of ${VALID_COVERAGE_VERIFICATION_STATUSES.join(', ')}.`);
      } else if (item.coverageVerificationStatus === 'verified-coverage') {
        if (
          typeof item.independentVerificationRef !== 'string' ||
          !REGISTERED_VERIFICATION_RECORDS.has(item.independentVerificationRef.trim())
        ) {
          errors.push(
            `${p}.independentVerificationRef: provisional coverage cannot be marked "verified-coverage" without a registered verification record reference (e.g. "docs/audit/2026-12-05/CURRICULUM_VERIFICATION_CHECKPOINT_2026-12-08.md").`,
          );
        }
      }
      if (typeof item.coverageJustification !== 'string' || item.coverageJustification.trim().length < 15) {
        errors.push(`${p}.coverageJustification: must provide at least 15 characters of evidence justifying the coverage classification.`);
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
        } else if (ANY_INDICATOR_CODE_RE.test(s)) {
          errors.push(`beyondCurriculumEnrichment[${idx}]: enrichment entries must not cite official curriculum indicator codes ("${s.match(ANY_INDICATOR_CODE_RE)?.[0]}").`);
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
        const manual = REGISTERED_SUPPLEMENTARY_MANUALS['MOE-SHS-COMP-TM-Y1B1-2024'];
        if (ref.sourceRefId !== manual.refId) {
          errors.push(`${p}.sourceRefId: must be a registered supplementary manual.`);
        }
        if (ref.documentEdition !== manual.edition) {
          errors.push(`${p}.documentEdition: expected "${manual.edition}" for ${manual.refId}.`);
        }
        if (ref.documentSha256 !== manual.sha256) {
          errors.push(`${p}.documentSha256: digest does not match registered SHA-256 for ${manual.refId}.`);
        }
        if (typeof ref.sectionRef !== 'string' || ref.sectionRef.trim().length < 3) {
          errors.push(`${p}.sectionRef: must be at least 3 characters.`);
        }
        if (typeof ref.docPage !== 'string' || !DOC_PAGE_RE.test(ref.docPage)) {
          errors.push(`${p}.docPage: must match "p.<number>".`);
        }
        validatePdfPageBounds(ref.pdfPage, manual.maxPdfPage, `${p}.pdfPage`, errors);
        if (typeof ref.note !== 'string' || ref.note.trim().length < 8) {
          errors.push(`${p}.note: must be at least 8 characters.`);
        }
      });
    }
  }

  return { valid: errors.length === 0, errors };
}

/**
 * Authoring-time / publish-time guard for Narrated Lesson JSONs.
 * Backward-compatible: lessons WITHOUT `curriculumMetadata` pass unchanged; lessons WITH
 * `curriculumMetadata` must satisfy `validateCurriculumMetadataV1` (fail-closed).
 */
export function assertValidLessonCurriculumMetadata(lesson: unknown): void {
  if (!isPlainObject(lesson) || lesson.curriculumMetadata === undefined) return;
  const result = validateCurriculumMetadataV1(lesson.curriculumMetadata);
  if (!result.valid) {
    throw new Error(
      `Invalid lesson.curriculumMetadata (${result.errors.length} error(s)):\n - ${result.errors.join('\n - ')}`,
    );
  }
}
