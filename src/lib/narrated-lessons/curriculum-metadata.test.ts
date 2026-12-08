import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  AUTHORITATIVE_CURRICULUM_REFS,
  validateCurriculumMetadataV1,
  type CurriculumMetadataV1,
} from './curriculum-metadata';
import { validateSlideInteractiveConfig } from './interactive-schema';
import { ART_STUDIO_PILOT_PROJECTS } from '@/lib/art-studio/pilot-projects';

const VALID_JHS_METADATA: CurriculumMetadataV1 = {
  metadataSchemaVersion: 'curriculum-metadata/1.0',
  verifiedAlignments: [
    {
      sourceRefId: 'NACCA-JHS-COMP-2020-09',
      indicatorCode: 'B8.4.2.1.2',
      docPage: 'p.37',
      pdfPage: 'pdf p.66',
      coverage: 'direct',
      alignmentSummary: 'Uses counted iteration and ordered sequence statements to draw 3 repeated geometric tiles.',
      assessmentEvidence: 'gradeArtProgram requires requireRepeat=true, 12 segments, and 3 distinct colours.',
    },
    {
      sourceRefId: 'NACCA-JHS-MATH-2020-09',
      indicatorCode: 'B7.3.3.1.3',
      docPage: 'p.75',
      pdfPage: 'pdf p.105',
      coverage: 'partial',
      alignmentSummary: 'Translates 70x70 tiles horizontally by +80; omits formal column-vector notation (dx, dy).',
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
  verifiedAlignments: [
    {
      sourceRefId: 'NACCA-SHS-MATH-2023-09',
      indicatorCode: '2.3.1.CS.1 / 2.3.1.LI.3',
      docPage: 'p.221',
      pdfPage: 'pdf p.223',
      coverage: 'direct',
      alignmentSummary: 'Demonstrates 12-fold rotational symmetry about the origin via repeated 30-degree rotations.',
      assessmentEvidence: 'gradeArtProgram verifies 48 segments, requireRosettePattern=true, and >= 24 distinct vertices.',
    },
  ],
  curriculumRequiredScope: ['Rotational symmetry about the origin (2.3.1.CS.1 / 2.3.1.LI.3)'],
  supplementaryManualRefs: [
    {
      sourceRefId: 'MOE-SHS-COMP-TM-Y1B1-2024',
      sectionRef: 'Section 1 — 1.1.1.LI.1',
      docPage: 'p.13',
      pdfPage: 'pdf p.18',
      note: 'Supplementary teacher manual context only; not claimed as full SHS Computing syllabus coverage.',
    },
  ],
};

describe('CurriculumMetadataV1 validator & machine-readable schema parity', () => {
  it('accepts valid JHS and SHS curriculum metadata records', () => {
    expect(validateCurriculumMetadataV1(VALID_JHS_METADATA)).toEqual({ valid: true, errors: [] });
    expect(validateCurriculumMetadataV1(VALID_SHS_METADATA)).toEqual({ valid: true, errors: [] });
  });

  it('rejects historical draft references (NACCA-JHS-COMP-DRAFT-2020-02) in verifiedAlignments', () => {
    const bad = {
      ...VALID_JHS_METADATA,
      verifiedAlignments: [
        { ...VALID_JHS_METADATA.verifiedAlignments[0], sourceRefId: 'NACCA-JHS-COMP-DRAFT-2020-02' },
      ],
    };
    const res = validateCurriculumMetadataV1(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => /historical draft/i.test(e))).toBe(true);
  });

  it('rejects supplementary teaching manuals (MOE-SHS-COMP-TM-Y1B1-2024) in verifiedAlignments', () => {
    const bad = {
      ...VALID_SHS_METADATA,
      verifiedAlignments: [
        { ...VALID_SHS_METADATA.verifiedAlignments[0], sourceRefId: 'MOE-SHS-COMP-TM-Y1B1-2024' },
      ],
    };
    const res = validateCurriculumMetadataV1(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => /supplementary manual/i.test(e))).toBe(true);
  });

  it('rejects ambiguous SHS Math LI codes that omit their parent CS code', () => {
    const bad = {
      ...VALID_SHS_METADATA,
      verifiedAlignments: [
        { ...VALID_SHS_METADATA.verifiedAlignments[0], indicatorCode: '1.1.1.LI.3' },
      ],
    };
    const res = validateCurriculumMetadataV1(bad);
    expect(res.valid).toBe(false);
    expect(res.errors.some((e) => /pair CS and LI/i.test(e))).toBe(true);
  });

  it('rejects fabricated B10 codes, missing pdfPage, unknown keys, and smuggled indicatorCode on pendingFrameworks', () => {
    const bad = {
      ...VALID_JHS_METADATA,
      unexpectedExtraField: true,
      verifiedAlignments: [
        {
          ...VALID_JHS_METADATA.verifiedAlignments[0],
          indicatorCode: 'B10.4.1.1.1',
          pdfPage: '105',
        },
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
    expect(res.errors.length).toBeGreaterThanOrEqual(4);
    expect(res.errors.some((e) => /unknown property "unexpectedExtraField"/.test(e))).toBe(true);
    expect(res.errors.some((e) => /unknown property "indicatorCode"/.test(e))).toBe(true);
    expect(res.errors.some((e) => /B7–B9/.test(e))).toBe(true);
    expect(res.errors.some((e) => /pdf p\./.test(e))).toBe(true);
  });

  it('stays synchronized with the machine-readable JSON schema in docs/schemas/curriculum-metadata-v1.schema.json', () => {
    const schemaPath = path.resolve(process.cwd(), 'docs/schemas/curriculum-metadata-v1.schema.json');
    const schema = JSON.parse(fs.readFileSync(schemaPath, 'utf8'));
    expect(schema.properties.metadataSchemaVersion.const).toBe('curriculum-metadata/1.0');
    expect(schema.properties.verifiedAlignments.items.properties.sourceRefId.enum).toEqual([
      ...AUTHORITATIVE_CURRICULUM_REFS,
    ]);
    expect(schema.additionalProperties).toBe(false);
  });

  it('preserves 100% backward compatibility with legacy slide.interactive examples and existing Art Studio projects', () => {
    // 1. Existing Art Studio pilot projects retain valid Phase A curriculumAlignment without migration
    expect(ART_STUDIO_PILOT_PROJECTS.length).toBe(9);
    for (const proj of ART_STUDIO_PILOT_PROJECTS) {
      expect(proj.curriculumAlignment.status).toBe('pending-verification');
      expect(proj.curriculumAlignment.framework.length).toBeGreaterThan(3);
    }

    // 2. Legacy interactive lesson examples continue passing validateInteractiveConfig unchanged
    const examplesPath = path.resolve(process.cwd(), 'docs/examples/interactive-lesson-examples.json');
    const examples = JSON.parse(fs.readFileSync(examplesPath, 'utf8'));
    const entries = Object.entries(examples?.examples ?? {});
    expect(entries.length).toBeGreaterThan(0);
    let validatedCount = 0;
    for (const [key, value] of entries) {
      if (!value || typeof value !== 'object') continue;
      const items = Array.isArray(value) ? value : [value];
      for (const item of items) {
        if (!item || typeof item !== 'object' || !('engine' in item)) continue;
        const result = validateSlideInteractiveConfig(item, { mode: 'runtime' });
        expect(result.ok, `Legacy example ${key} failed: ${result.errors.join('; ')}`).toBe(true);
        validatedCount += 1;
      }
    }
    expect(validatedCount).toBeGreaterThanOrEqual(6);
  });
});
