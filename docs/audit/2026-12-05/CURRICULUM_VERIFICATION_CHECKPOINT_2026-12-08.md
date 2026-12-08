# Curriculum verification checkpoint — Gemini commit f366f0db (2026-12-08, interim)

Scope: independent check of `ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md`, `CURRICULUM_METADATA_SCHEMA.md`
and `CURRICULUM_REFERENCE_REGISTER.md` at `f366f0db` (local-only Gemini branch
`docs/curriculum-alignment-foundation`) against the supplied PDFs. No PDF content is committed here.
Frozen Phase A candidate `5c9edb2a` untouched. This is NOT an educational verdict.

## 1. What was verified (accurate)
- The five PDF hashes match the register. Editions correct: JHS Computing 2020-09, JHS Maths 2020-09,
  SHS Maths 2023-09. The Feb-2020 draft and the SHS Teacher Manual are not used as authority.
- 19 of 19 cited code+wording+PDF-page entries exist on the cited PDF page (scripted check, wording
  hits 6/6 or 8/8). Printed pages confirmed: Maths pdf 77 -> 47, SHS pdf 223 -> 221; Computing pdf 50, 66, 83
  -> 21, 37, 54.
- SHS CS+LI pairing is correct and LI numbering restarts under each CS: 1.3.1.CS.1 at pdf 90 with LI.3 at
  pdf 95 and LI.5 at pdf 101; 2.3.1.CS.1 at pdf 213 with LI.3 at pdf 223.
- Primary projects 1-3 correctly carry no primary indicator codes (primary syllabus not supplied) and are
  mapped only as `foundational-readiness` to JHS B7/B8 codes.

Conclusion: citation provenance is sound. A valid code does not establish coverage.

## 2. Coverage-classification findings (over-claim)
The exemplars and wording were compared with what the learner actually does and what `gradeArtProgram`
checks (counted repeats, closure, net turn, targets, bounding box).

| Claim in matrix | Finding |
|---|---|
| `B8.4.2.1.2` `direct` (projects 4, 6, 8) | Indicator: describe and use **sequence, selection and iteration**; also variables vs constants and naming. Exemplars are flowchart symbols (start/stop, input/output, process, decision). Art Studio exercises counted iteration only. -> **partial**. |
| `B7.4.2.1.1` `direct` "iteration & sequence subset" (projects 4, 5, 6) | Indicator also covers selection and describing algorithm, decomposition, abstraction. Matrix itself concedes selection omitted. Honesty rule 3 requires `partial` when a sub-skill is omitted. -> **partial**. |
| `2.3.1.LI.3` `direct` (projects 7, 9) | LI.3 is identifying rotational symmetry and showing the **image of an object or point after a rotation about the origin**. The learner repeats a fixed 30 degree turn and counts copies; no image coordinates are produced or graded. The matrix's own B8.3.3.1.1/2 row says it "does not require reading off rotated vertex coordinates". Internally inconsistent. -> **partial** (rotational-symmetry recognition only). |
| `1.3.1.LI.3` `direct` (project 9) | LI.3 is the exterior angle theorem and properties of special triangles. The project uses the 120 degree turn of an equilateral triangle; the theorem (exterior = sum of remote interiors) is never stated or assessed. -> **foundational-readiness** or **partial**. |
| `B7.2.1.1.4` `direct` (project 5) | Plotting points on all four quadrants is covered; the indicator also includes tables of values and graphs of relations. -> **partial**. |
| Project 8 `1.3.1.LI.5` `partial` | Reasonable: turning sum, not interior-angle formula or quadrilateral properties. Retained. |
| Project 8 star turn 144 degrees, 720 net | Verified by my independent simulator in the earlier geometry check; correctly labelled beyond-curriculum enrichment. Retained. |

No project currently justifies "full" coverage of any indicator. Deterministic geometry grading proves
the construction happened, not that the indicator's skills were learned.

## 3. Metadata contract: docs vs schema vs runtime
- Runtime `ArtCurriculumAlignment` is `{status, framework, topicArea, note}` (`pilot-projects.ts`), and the UI
  shows "Alignment pending verification". `pilot-projects-educational.test.ts` lines 61-63 **assert**
  `status === 'pending-verification'` and that `note` contains no `B<n>.` code. The schema doc claims
  "zero breaking changes"; that holds for the type shape, but populating `verifiedAlignments` or
  setting `status: 'verified'` needs that test and the UI string changed. Not yet stated in the docs.
- The proposed schema lives only in Markdown. No runtime type, validator or CI check exists, so rules
  1-6 in Section 3 of the schema (no fabricated codes, partial must state the omission, dual pages) are
  unenforced. Recommend a data-only validator test against the register digests before any metadata
  is shown to learners.
- `coverage` allows `foundational-readiness` and `beyond-curriculum-enrichment` inside
  `verifiedAlignments`, which blurs "verified indicator" with "enrichment". Recommend enrichment stay in
  `beyondCurriculumEnrichment` only.
- The schema example for `art-jhs-kente-band` labels B8.4.2.1.2 `direct`; see finding above.
- Docs describe Phase B/narrated-lesson activities as proposals; confirmed not implemented.

## 4. Not verified here
Primary and Cambridge alignment (sources pending); SHS Computing (no curriculum supplied);
learner-facing text accuracy against indicators; 15-dimension educational scoring (continues).

## 5. Requested of Gemini (via coordinator)
Reclassify the rows above (or justify with activity evidence), keep `direct` only where the learner
performs the indicator's skill and it is assessed, state omitted sub-skills on every `partial`, and do not
surface verified codes in the UI until a validator test exists.
