# GAM EDU — Reusable Curriculum Metadata Contract (`curriculumMetadata` v1)

**Purpose:** Define a single, reusable, **100% backward-compatible** curriculum alignment metadata schema for the GAM EDU Cumulative Authoring Kit (Narrated Lessons, Art Studio, Python Academy, Logic Lab, Grid Navigator, Coding Club, and future Game Zone).  
**Authority Register:** Every `sourceRefId` MUST match an entry in `docs/CURRICULUM_REFERENCE_REGISTER.md`.

---

## 1. Backward Compatibility Guarantee

1. **Existing Narrated Lessons (`slide.interactive` v1):** `src/lib/narrated-lessons/interactive-schema.ts` enforces strict field allowlisting. Adding `curriculumMetadata` at the **lesson pack / manifest / authoring-matrix level** requires **zero breaking changes** to existing published CDN lesson JSONs (`v103` and earlier). When `interactive-schema.ts` is next versioned (only on explicit approval), `curriculumMetadata` will be strictly **optional** so all legacy lessons continue validating with zero migration required.
2. **Existing Art Studio Projects (`ArtPilotProject`):** The existing Phase A `curriculumAlignment` object (`{ status, framework, topicArea, note }`) remains valid. The v1 reusable extension adds optional `verifiedAlignments[]`, `pendingFrameworks[]`, and `enrichmentNotes[]` without breaking any existing consumer or test.

---

## 2. Reusable JSON / TypeScript Contract (`CurriculumAlignmentRecord` v1)

```ts
export type CurriculumCoverageClass =
  | 'direct'
  | 'partial'
  | 'foundational-readiness'
  | 'beyond-curriculum-enrichment'
  | 'pending-source-verification';

export interface VerifiedIndicatorCitation {
  /** Exact Ref ID from docs/CURRICULUM_REFERENCE_REGISTER.md (authoritative curricula only). */
  sourceRefId:
    | 'NACCA-JHS-COMP-2020-09'
    | 'NACCA-JHS-MATH-2020-09'
    | 'NACCA-SHS-MATH-2023-09';
  /** Exact indicator code verbatim from source (for SHS Math, pair CS + LI, e.g. "2.3.1.CS.1 / 2.3.1.LI.3"). */
  indicatorCode: string;
  /** Printed document page number (e.g. "p.75"). */
  docPage: string;
  /** 1-based PDF file page number (e.g. "pdf p.105"). */
  pdfPage: string;
  /** Coverage classification from Register Section 3. */
  coverage: Exclude<CurriculumCoverageClass, 'pending-source-verification'>;
  /** Concise summary of how the activity addresses the indicator (and any partial gap). */
  alignmentSummary: string;
  /** Deterministic or rubric assessment evidence proving learner mastery. */
  assessmentEvidence: string;
}

export interface PendingFrameworkReference {
  /** Pending Ref ID from docs/CURRICULUM_REFERENCE_REGISTER.md Section 2. */
  pendingRefId: string;
  /** Human-readable framework name (e.g. "NaCCA Primary Mathematics (B1–B6)"). */
  frameworkLabel: string;
  /** Always "pending-source-verification" — zero indicator codes allowed. */
  status: 'pending-source-verification';
  /** Brief topic scope awaiting syllabus verification. */
  topicArea: string;
}

export interface CurriculumMetadataV1 {
  metadataSchemaVersion: 'curriculum-metadata/1.0';
  /** Authoritative indicator alignments verified against supplied PDFs. */
  verifiedAlignments: VerifiedIndicatorCitation[];
  /** Target frameworks whose official syllabuses have not yet been supplied. */
  pendingFrameworks?: PendingFrameworkReference[];
  /** Explicit curriculum-required learning outcomes covered by this unit. */
  curriculumRequiredScope: string[];
  /** Explicit beyond-curriculum STEM/computational enrichment elements (never misrepresented as required). */
  beyondCurriculumEnrichment?: string[];
  /** Optional supplementary manual cross-references (NEVER cited as authoritative curriculum coverage). */
  supplementaryManualRefs?: Array<{
    sourceRefId: 'MOE-SHS-COMP-TM-Y1B1-2024';
    sectionRef: string;
    docPage: string;
    pdfPage: string;
    note: string;
  }>;
}
```

---

## 3. Mandatory Authoring & CI Validation Rules

1. **Zero Fabricated Codes:** Any `indicatorCode` MUST exist in an **Authoritative Curriculum** entry in `docs/CURRICULUM_REFERENCE_REGISTER.md`. Historical drafts (`NACCA-JHS-COMP-DRAFT-2020-02`) are **forbidden** in `verifiedAlignments`.
2. **Supplementary Manual Separation:** `MOE-SHS-COMP-TM-Y1B1-2024` may appear **only** in `supplementaryManualRefs`, never in `verifiedAlignments`.
3. **Partial Coverage Honesty:** Whenever `coverage === 'partial'`, `alignmentSummary` MUST explicitly state which sub-skill of the indicator is omitted.
4. **Enrichment Separation:** Concepts outside the supplied NaCCA indicators (e.g., $\gcd(n,k)=1$ star-polygon theory, nested-loop complexity, live visual-to-Python transpilation) MUST be listed in `beyondCurriculumEnrichment` rather than conflated with `curriculumRequiredScope`.
5. **Dual Page Provenance:** Both `docPage` and `pdfPage` are mandatory on every verified citation to support fast independent audit by Claude and the owner.
6. **Zero Copyrighted Content Leakage:** `alignmentSummary` must be a concise paraphrase/mapping note — never paste multi-paragraph extracts or tables from NaCCA PDFs.

---

## 4. Example Reusable Metadata Block (`art-jhs-kente-band`)

```json
{
  "metadataSchemaVersion": "curriculum-metadata/1.0",
  "verifiedAlignments": [
    {
      "sourceRefId": "NACCA-JHS-COMP-2020-09",
      "indicatorCode": "B8.4.2.1.2",
      "docPage": "p.37",
      "pdfPage": "pdf p.66",
      "coverage": "partial",
      "alignmentSummary": "Uses counted iteration and ordered sequence statements to draw 3 repeated geometric tiles; omits selection statements and variable/constant distinction.",
      "assessmentEvidence": "gradeArtProgram requires requireRepeat=true, 12 segments, and 3 distinct colours."
    },
    {
      "sourceRefId": "NACCA-JHS-MATH-2020-09",
      "indicatorCode": "B7.3.3.1.3",
      "docPage": "p.75",
      "pdfPage": "pdf p.105",
      "coverage": "partial",
      "alignmentSummary": "Translates identical 70x70 tiles horizontally by +80 across signed x-coordinates; omits formal column-vector notation (dx, dy).",
      "assessmentEvidence": "gradeArtProgram verifies targetPoints [(-120,-35), (-40,-35), (40,-35)] and bounding box."
    }
  ],
  "pendingFrameworks": [
    {
      "pendingRefId": "CAMBRIDGE-0478-PENDING",
      "frameworkLabel": "Cambridge IGCSE Computer Science (0478)",
      "status": "pending-source-verification",
      "topicArea": "Counted iteration and modular geometry"
    }
  ],
  "curriculumRequiredScope": [
    "Sequence and counted iteration in a programme (B7.4.2.1.1, B8.4.2.1.2)",
    "Horizontal coordinate translation of congruent plane figures (B7.3.3.1.3, B7.3.3.1.4)"
  ],
  "beyondCurriculumEnrichment": [
    "Modular stride decomposition (tileWidth + gap = +80) and live Python/Pseudocode AST emission"
  ]
}
```
