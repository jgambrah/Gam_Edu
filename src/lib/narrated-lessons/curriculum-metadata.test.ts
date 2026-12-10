import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUTHORITATIVE_CURRICULUM_REFS,
  REGISTERED_CURRICULUM_DOCUMENTS,
  REGISTERED_SUPPLEMENTARY_MANUALS,
  REGISTERED_VERIFICATION_RECORDS,
  VALID_VERIFIED_COVERAGES,
  assertValidLessonCurriculumMetadata,
  validateCurriculumMetadataV1,
  type CurriculumMetadataV1,
} from './curriculum-metadata';
import { validateSlideInteractiveConfig } from './interactive-schema';
import { ART_STUDIO_PILOT_PROJECTS } from '@/lib/art-studio/pilot-projects';

const VALID_JHS_METADATA: CurriculumMetadataV1 = {
  metadataSchemaVersion: 'curriculum-metadata/1.0',
  coverageScope: 'activity',
  verifiedAlignments: [
    {
      sourceRefId: 'NACCA-JHS-COMP-2020-09',
      documentEdition: 'September 2020',
      documentSha256: REGISTERED_CURRICULUM_DOCUMENTS['NACCA-JHS-COMP-2020-09'].sha256,
      indicatorCode: 'B8.4.2.1.2',
      docPage: 'p.37',
      pdfPage: 'pdf p.66',
      coverage: 'partial',
      citationVerificationStatus: 'verified-against-source',
      coverageVerificationStatus: 'provisional-pending-independent-review',
      coverageJustification:
        'Exercises sequence and counted iteration statements; omits selection statements and variable/constant distinction.',
      alignmentSummary: 'Uses counted iteration and ordered sequence statements to draw 3 repeated geometric tiles.',
      assessmentEvidence: 'gradeArtProgram requires requireRepeat=true, 12 segments, and 3 distinct colours.',
    },
    {
      sourceRefId: 'NACCA-JHS-MATH-2020-09',
      documentEdition: 'September 2020',
      documentSha256: REGISTERED_CURRICULUM_DOCUMENTS['NACCA-JHS-MATH-2020-09'].sha256,
      indicatorCode: 'B7.3.3.1.3',
      docPage: 'p.75',
      pdfPage: 'pdf p.105',
      coverage: 'partial',
      citationVerificationStatus: 'verified-against-source',
      coverageVerificationStatus: 'provisional-pending-independent-review',
      coverageJustification:
        'Translates identical 70x70 tiles horizontally by +80; omits formal column-vector notation (dx, dy).',
      alignmentSummary: 'Translates 70x70 tiles horizontally across signed x-coordinates.',
      assessmentEvidence: 'gradeArtProgram verifies targetPoints [(-120,-35), (-40,-35), (40,-35)].',
    },
  ],
  pendingFrameworks: [
    {
      pendingRefId: 'CAMBRIDGE-0478-PENDING',
      frameworkLabel: 'Cambridge IGCSE Computer Science (0478)',
      status: 'pending-source-verification',
      topicArea: 'Counted iteration and modular geometry',
    },
  ],
  curriculumRequiredScope: [
    'Sequence and counted iteration in a programme (B7.4.2.1.1, B8.4.2.1.2)',
    'Horizontal coordinate translation of congruent plane figures (B7.3.3.1.3)',
  ],
  beyondCurriculumEnrichment: [
    'Modular stride decomposition (tileWidth + gap = +80) and live Python AST emission',
  ],
};

const VALID_SHS_METADATA: CurriculumMetadataV1 = {
  metadataSchemaVersion: 'curriculum-metadata/1.0',
  coverageScope: 'activity',
  verifiedAlignments: [
    {
      sourceRefId: 'NACCA-SHS-MATH-2023-09',
      documentEdition: 'September 2023',
      documentSha256: REGISTERED_CURRICULUM_DOCUMENTS['NACCA-SHS-MATH-2023-09'].sha256,
      indicatorCode: '2.3.1.CS.1 / 2.3.1.LI.3',
      docPage: 'p.221',
      pdfPage: 'pdf p.223',
      coverage: 'partial',
      citationVerificationStatus: 'verified-against-source',
      coverageVerificationStatus: 'provisional-pending-independent-review',
      coverageJustification:
        'Constructs 12-fold rotational symmetry about the origin; omits arbitrary-centre coordinate image mapping.',
      alignmentSummary: 'Demonstrates 12-fold rotational symmetry about the origin via repeated 30-degree rotations.',
      assessmentEvidence: 'gradeArtProgram verifies 48 segments, requireRosettePattern=true, and >= 24 distinct vertices.',
    },
  ],
  curriculumRequiredScope: ['Rotational symmetry about the origin (2.3.1.CS.1 / 2.3.1.LI.3)'],
  supplementaryManualRefs: [
    {
      sourceRefId: 'MOE-SHS-COMP-TM-Y1B1-2024',
      documentEdition: '2024',
      documentSha256: REGISTERED_SUPPLEMENTARY_MANUALS['MOE-SHS-COMP-TM-Y1B1-2024'].sha256,
      sectionRef: 'Section 1 — 1.1.1.LI.1',
      docPage: 'p.13',
      pdfPage: 'pdf p.18',
      note: 'Supplementary teacher manual context only; not claimed as full SHS Computing syllabus coverage.',
    },
  ],
};

describe('CurriculumMetadataV1 validator, JSON Schema parity & authoring-time integration (P2A-076)', () => {
  it('accepts valid JHS and SHS curriculum metadata records with registered digests and separated citation/coverage status', () => {
    expect(validateCurriculumMetadataV1(VALID_JHS_METADATA)).toEqual({ valid: true, errors: [] });
    expect(validateCurriculumMetadataV1(VALID_SHS_METADATA)).toEqual({ valid: true, errors: [] });
  });

  it('rejects historical draft references (NACCA-JHS-COMP-DRAFT-2020-02) and supplementary manuals in verifiedAlignments', () => {
    const draftRes = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        { ...VALID_JHS_METADATA.verifiedAlignments[0], sourceRefId: 'NACCA-JHS-COMP-DRAFT-2020-02' },
      ],
    });
    expect(draftRes.valid).toBe(false);
    expect(draftRes.errors.some((e) => /historical draft/i.test(e))).toBe(true);

    const suppRes = validateCurriculumMetadataV1({
      ...VALID_SHS_METADATA,
      verifiedAlignments: [
        { ...VALID_SHS_METADATA.verifiedAlignments[0], sourceRefId: 'MOE-SHS-COMP-TM-Y1B1-2024' },
      ],
    });
    expect(suppRes.valid).toBe(false);
    expect(suppRes.errors.some((e) => /supplementary manual/i.test(e))).toBe(true);
  });

  it('rejects mismatched document edition, mismatched SHA-256 digest, and out-of-bounds pdfPage', () => {
    const bad = {
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        {
          ...VALID_JHS_METADATA.verifiedAlignments[0],
          documentEdition: 'September 2023',
          documentSha256: '0'.repeat(64),
          pdfPage: 'pdf p.999',
        },
      ],
    };
    const res = validateCurriculumMetadataV1(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => /documentEdition/i.test(e))).toBe(true);
    expect(res.errors.some((e) => /documentSha256/i.test(e))).toBe(true);
    expect(res.errors.some((e) => /out of bounds/i.test(e))).toBe(true);
  });

  it('rejects beyond-curriculum enrichment inside verifiedAlignments and requires coverageJustification & verification statuses', () => {
    const bad = {
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        {
          ...VALID_JHS_METADATA.verifiedAlignments[0],
          coverage: 'beyond-curriculum-enrichment',
          citationVerificationStatus: 'unverified',
          coverageVerificationStatus: 'claimed',
          coverageJustification: 'short',
        },
      ],
    };
    const res = validateCurriculumMetadataV1(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => /beyondCurriculumEnrichment/i.test(e))).toBe(true);
    expect(res.errors.some((e) => /citationVerificationStatus/i.test(e))).toBe(true);
    expect(res.errors.some((e) => /coverageVerificationStatus/i.test(e))).toBe(true);
    expect(res.errors.some((e) => /coverageJustification/i.test(e))).toBe(true);
  });

  it('rejects ambiguous SHS Math LI codes that omit their parent CS code and smuggled indicatorCode on pendingFrameworks', () => {
    const bad = {
      ...VALID_SHS_METADATA,
      verifiedAlignments: [
        { ...VALID_SHS_METADATA.verifiedAlignments[0], indicatorCode: '1.1.1.LI.3' },
      ],
      pendingFrameworks: [
        {
          pendingRefId: 'NACCA-PRI-MATH-PENDING',
          frameworkLabel: 'NaCCA Primary Mathematics',
          status: 'pending-source-verification',
          topicArea: 'Squares and right angles',
          indicatorCode: 'B4.3.1.1.1',
        },
      ],
    };
    const res = validateCurriculumMetadataV1(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => /pair CS and LI/i.test(e))).toBe(true);
    expect(res.errors.some((e) => /unknown property "indicatorCode"/.test(e))).toBe(true);
  });

  it('P2A-076 negative cases: rejects nonexistent indicator, wrong curriculum, wrong source page, unsupported direct full-coverage, unverified verified-coverage, and enrichment in verifiedAlignments', () => {
    // 1. Syntactically valid but nonexistent indicator
    const nonexistent = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      verifiedAlignments: [{ ...VALID_JHS_METADATA.verifiedAlignments[0], indicatorCode: 'B8.4.2.1.9' }],
    });
    expect(nonexistent.valid).toBe(false);
    expect(nonexistent.errors.some((e) => /not a verified registered indicator/i.test(e))).toBe(true);

    // 2. Valid indicator assigned to the wrong curriculum
    const wrongCurr = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        {
          ...VALID_JHS_METADATA.verifiedAlignments[0],
          sourceRefId: 'NACCA-JHS-MATH-2020-09',
          documentSha256: REGISTERED_CURRICULUM_DOCUMENTS['NACCA-JHS-MATH-2020-09'].sha256,
          indicatorCode: 'B8.4.2.1.2',
        },
      ],
    });
    expect(wrongCurr.valid).toBe(false);
    expect(wrongCurr.errors.some((e) => /belongs to NACCA-JHS-COMP-2020-09/i.test(e))).toBe(true);

    // 3. Valid indicator assigned to an incorrect source page (within PDF page count, but wrong page!)
    const wrongPage = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        {
          ...VALID_JHS_METADATA.verifiedAlignments[0],
          docPage: 'p.10',
          pdfPage: 'pdf p.20',
        },
      ],
    });
    expect(wrongPage.valid).toBe(false);
    expect(wrongPage.errors.some((e) => /does not match registered document page "p\.37"/i.test(e))).toBe(true);
    expect(wrongPage.errors.some((e) => /does not match registered PDF page "pdf p\.66"/i.test(e))).toBe(true);

    // 4. Unsupported full-coverage claim on multi-part indicator at activity scope (even with non-empty justification!)
    const overclaim = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      coverageScope: 'activity',
      verifiedAlignments: [{ ...VALID_JHS_METADATA.verifiedAlignments[0], coverage: 'direct' }],
    });
    expect(overclaim.valid).toBe(false);
    expect(overclaim.errors.some((e) => /full-coverage claim on multi-part indicator/i.test(e))).toBe(true);

    // 5. Provisional coverage falsely marked verified-coverage without independentVerificationRef
    const fakeVerified = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        { ...VALID_JHS_METADATA.verifiedAlignments[0], coverageVerificationStatus: 'verified-coverage' },
      ],
    });
    expect(fakeVerified.valid).toBe(false);
    expect(fakeVerified.errors.some((e) => /independentVerificationRef/i.test(e))).toBe(true);
  });

  it('maintains exact 1:1 parity with docs/schemas/curriculum-metadata-v1.schema.json', () => {
    const schemaPath = path.resolve(process.cwd(), 'docs/schemas/curriculum-metadata-v1.schema.json');
    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
    const alignProps = schema.properties.verifiedAlignments.items.properties;

    expect(schema.additionalProperties).toBe(false);
    expect(schema.properties.metadataSchemaVersion.const).toBe('curriculum-metadata/1.0');
    expect(alignProps.sourceRefId.enum).toEqual([...AUTHORITATIVE_CURRICULUM_REFS]);
    expect(alignProps.coverage.enum).toEqual([...VALID_VERIFIED_COVERAGES]);
    expect(alignProps.coverage.enum).not.toContain('beyond-curriculum-enrichment');
    expect(alignProps.documentSha256.enum).toEqual(
      AUTHORITATIVE_CURRICULUM_REFS.map((id) => REGISTERED_CURRICULUM_DOCUMENTS[id].sha256),
    );
    expect(alignProps.citationVerificationStatus.const).toBe('verified-against-source');
    expect(alignProps.coverageVerificationStatus.enum).toEqual([
      'verified-coverage',
      'provisional-pending-independent-review',
    ]);
  });

  it('integrates cleanly with publish-time guard while preserving legacy lesson & pending-verification compatibility', () => {
    // Legacy lessons without curriculumMetadata pass assertValidLessonCurriculumMetadata unchanged
    expect(() => assertValidLessonCurriculumMetadata({ lessonId: 'legacy-1', slides: [] })).not.toThrow();
    // Lesson with valid curriculumMetadata passes
    expect(() =>
      assertValidLessonCurriculumMetadata({
        lessonId: 'aligned-1',
        slides: [],
        curriculumMetadata: VALID_JHS_METADATA,
      }),
    ).not.toThrow();
    // Lesson with invalid curriculumMetadata fails closed at publish time
    expect(() =>
      assertValidLessonCurriculumMetadata({
        lessonId: 'bad-1',
        slides: [],
        curriculumMetadata: { metadataSchemaVersion: 'curriculum-metadata/1.0' },
      }),
    ).toThrow(/Invalid lesson\.curriculumMetadata/);

    // Existing Art Studio projects preserve learner-facing pending-verification until independent acceptance
    expect(ART_STUDIO_PILOT_PROJECTS.length).toBe(9);
    for (const proj of ART_STUDIO_PILOT_PROJECTS) {
      expect(proj.curriculumAlignment.status).toBe('pending-verification');
    }

    // Legacy interactive lesson examples continue passing validateSlideInteractiveConfig unchanged
    const examplesPath = path.resolve(process.cwd(), 'docs/examples/interactive-lesson-examples.json');
    const examples = JSON.parse(fs.readFileSync(examplesPath, 'utf8'));
    let validatedCount = 0;
    for (const [key, value] of Object.entries(examples?.examples ?? {})) {
      if (!value || typeof value !== 'object') continue;
      const items = Array.isArray(value) ? value : [value];
      for (const item of items) {
        if (!item || typeof item !== 'object' || !('engine' in item)) continue;
        const result = validateSlideInteractiveConfig(item);
        expect(result.ok, `Legacy example ${key} failed: ${result.errors.join('; ')}`).toBe(true);
        validatedCount += 1;
      }
    }
    expect(validatedCount).toBeGreaterThanOrEqual(6);
  });

  it('P2A-091: rejects arbitrary independentVerificationRef, empty verifiedAlignments, and indicator codes in beyondCurriculumEnrichment', () => {
    // 1. Arbitrary 8+ char string ("xxxxxxxx") must NOT satisfy verified-coverage
    const bogusRef = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        {
          ...VALID_JHS_METADATA.verifiedAlignments[0],
          coverageVerificationStatus: 'verified-coverage',
          independentVerificationRef: 'xxxxxxxx',
        },
      ],
    });
    expect(bogusRef.valid).toBe(false);
    expect(bogusRef.errors.some((e) => /registered verification record/i.test(e))).toBe(true);

    // 2. Registered verification artefact passes cleanly AND every registered path resolves to a real file in-tree (P2A-104)
    for (const refPath of REGISTERED_VERIFICATION_RECORDS) {
      const abs = path.resolve(process.cwd(), refPath);
      expect(fs.existsSync(abs), `P2A-104: registered verification record missing from candidate tree: ${refPath}`).toBe(true);
    }
    const validRef = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        {
          ...VALID_JHS_METADATA.verifiedAlignments[0],
          coverageVerificationStatus: 'verified-coverage',
          independentVerificationRef: 'docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md',
        },
      ],
    });
    expect(validRef.valid).toBe(true);

    // 3. Empty verifiedAlignments must be rejected
    const emptyAlign = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      verifiedAlignments: [],
    });
    expect(emptyAlign.valid).toBe(false);
    expect(emptyAlign.errors.some((e) => /non-empty/i.test(e))).toBe(true);

    // 4. Enrichment citing an official indicator code must be rejected
    const enrichCode = validateCurriculumMetadataV1({
      ...VALID_JHS_METADATA,
      beyondCurriculumEnrichment: ['Advanced turtle recursion aligned to B8.4.2.1.2'],
    });
    expect(enrichCode.valid).toBe(false);
    expect(enrichCode.errors.some((e) => /must not cite official curriculum indicator codes/i.test(e))).toBe(true);

    // 5. P2A-124: Legitimate official indicator 1.3.1.CS.1 / 1.3.1.LI.3 remains registered for future lessons
    // that genuinely teach it, while existing validation rules stay enforced and Art Studio makes no claim to it.
    const futureExteriorAngleLesson = validateCurriculumMetadataV1({
      ...VALID_SHS_METADATA,
      verifiedAlignments: [
        {
          ...VALID_SHS_METADATA.verifiedAlignments[0],
          indicatorCode: '1.3.1.CS.1 / 1.3.1.LI.3',
          docPage: 'p.93',
          pdfPage: 'pdf p.95',
          coverage: 'partial',
          coverageJustification:
            'Proves and applies the exterior angle theorem of a triangle via interactive angle exploration; omits multi-step formal proof.',
          alignmentSummary: 'Demonstrates that an exterior angle of a triangle equals the sum of the two opposite interior angles.',
          assessmentEvidence: 'Interactive geometry check verifies numerical and algebraic exterior-angle solutions.',
        },
      ],
    });
    expect(futureExteriorAngleLesson.valid).toBe(true);

    // Wrong source page for 1.3.1.CS.1 / 1.3.1.LI.3 is still rejected
    const wrongPageExteriorAngle = validateCurriculumMetadataV1({
      ...VALID_SHS_METADATA,
      verifiedAlignments: [
        {
          ...VALID_SHS_METADATA.verifiedAlignments[0],
          indicatorCode: '1.3.1.CS.1 / 1.3.1.LI.3',
          docPage: 'p.94',
          pdfPage: 'pdf p.96',
        },
      ],
    });
    expect(wrongPageExteriorAngle.valid).toBe(false);

    // Art Studio projects remain pending-verification and never claim 1.3.1.CS.1 / 1.3.1.LI.3
    for (const proj of ART_STUDIO_PILOT_PROJECTS) {
      expect(JSON.stringify(proj.curriculumAlignment)).not.toContain('1.3.1.LI.3');
    }
  });
});
