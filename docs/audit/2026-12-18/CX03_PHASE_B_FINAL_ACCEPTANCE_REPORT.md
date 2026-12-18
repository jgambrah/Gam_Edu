# CX-03 · Independent Phase B final acceptance · 18 December 2026

**C — Further correction required. Do not advance to Phase C.** Gemini fixed the original call-line examples, loop accounting, ordinary Academy validation and the Python mastery boundary. Six reproducible errors remain. Most consequentially, a learner can receive independent credit for an answer that contradicts the value shown on the same screen. No verified summative award from a Python trace was observed.

[Acceptance matrix](CX03_ACCEPTANCE_MATRIX.csv) · [Corrective register with source locations, causes and regression criteria](CX03_DEFECT_REGISTER_ADDENDUM.csv) · [Reproduction](cx03/README.md) · [Measurements](cx03/results.json)

## Evidence boundary

| Remote branch or role | Verified commit |
|---|---|
| Previous rejected baseline | b1195e21ce3ee325c6d13fda27695f49226e1cf8 |
| audit/office-c02-continuity-2026-12-17 · [Claude C-12](https://github.com/jgambrah/Gam_Edu/blob/4401db6102f2f0940904de91d356cdcf617e8355/docs/audit/2026-12-17/C12_FINAL_PHASE_B_CORRECTIVE_ACCEPTANCE_REPORT.md) | 4401db6102f2f0940904de91d356cdcf617e8355 |
| audit/c13-resumption-2026-12-18 · [C-13 matrix](https://github.com/jgambrah/Gam_Edu/blob/b04db112bbb8ed980d9b1cf32665d7fb2692b090/docs/audit/2026-12-18/C13_RESUMPTION_REPORT_AND_ACCEPTANCE_MATRIX.md) | b04db112bbb8ed980d9b1cf32665d7fb2692b090 |
| feat/step5h-phase-b-corrective-2 · candidate | dd77f38d2fe3d0dd68a1b9c7d17ce1d99f9423bd |
| docs/h02-phase-b-corrective2-continuity · [Gemini handoff](https://github.com/jgambrah/Gam_Edu/blob/2d30247de4c91fd3e3263d09ce5da68d94a6e5f4/docs/GEMINI_DEVELOPMENT_CONTINUITY.md) | 2d30247de4c91fd3e3263d09ce5da68d94a6e5f4 |

The candidate descends from b1195e21 by four commits. The isolated audit branch audit/cx03-phase-b-final-acceptance starts directly at dd77f38d. Prior verdicts and developer reports supplied requirements and cases only. I reran the relevant C-12 Python, payload, player and unit probes and added independent controls. I relied on exact-commit CI for unrelated suites and broader adversarial coverage.

[Foundation Verification #162](https://github.com/jgambrah/Gam_Edu/actions/runs/50273608868) **7/7 successful** on dd77f38d. [Job IDs and steps](cx03/ci.json) cover verify, rules, academic integrity, authenticated academics, Python sandbox, adversarial sandbox and physics/visual execution. Python browser CI spans three engines. The visual inspector job uses a standalone Chromium harness. Academics coverage does not establish authenticated enrichment coverage. The CI reset case actually expects renewed independence. The oracle at tests/e2e/python-sandbox.spec.ts:518 does not exclude the counterexamples below.

## One corrective list for Gemini

1. **CX03-01 · Branch accuracy.** For x=1 followed by “if x==1: x=2”, output is 2 but the trace says false. The same false outcome appears for an inline function condition and a multiline true predicate. Inline printing suppresses the decision. Capture the executed edge once.
2. **CX03-02 · Prediction validity.** Changing Total from 0 to 10 correctly marks the old trace stale. After Run, 1 earns independent prediction while the inspector reveals 11. Bind the question to the intended program and input.
3. **CX03-03 · Attempt history.** Direct retry is guided. Wrong → Reset → correct is labelled independent on the identical trace. Preserve prior help and errors across navigation.
4. **CX03-04 · Answer precision.** All 26 historical cases passed. Four additional decimal boundaries failed, including rejecting 0.4 for 0.3 ± 0.1 and accepting unequal integers at zero tolerance. Correct both decimal comparison and exponent handling.
5. **CX03-05 · Exception scope.** The failing line is now correct and no fictitious return appears. In g → f the error displays f’s local a=0 under the module alone. Capture scope before stack unwind.
6. **CX03-06 · Console integrity.** A no-print frame-reference control produced 3,842 characters of trace metadata in each output field. Two historical integrity cases also emitted fragments. Isolate trace transport. This was synthetic same-process metadata. No cross-user disclosure was established.

Add all six register controls to permanent CI. Align the kit addendum and single-file reference with the verified branch, retry, decimal and console guarantees. Preserve the working paths below and resubmit one pinned successor.

## What the evidence supports

- **Execution.** Traced and plain Pyodide agreed on success and stdout for 30/30 ordinary Claude programs, including errors. That is parity only. Independent value checks included x=8, dbl(4)=8, factorial returns 1, 2, 6, 24, final r=24, alias mutation, caller restoration, class assignment and comprehension. The inner loop repeated 1–3 twice and the break control repeated 1–2 three times. Timeout and cancellation retained 201 frames each. All four large programs completed with bounded traces. A late ValueError remained visible. Deep recursion truncated honestly.
- **Trust.** All 40 Python trace instances, including six manipulation cases, failed the mastery eligibility check as required. Restoring the tracer can still produce an incomplete history labelled complete. C-13 B4 permits this only under the formative-only policy. Keep the language guard at visual-execution.ts:230–238. A fresh Python answer was formative, fresh Pseudocode independent prediction, hints guided in both. In a separate player run without executing code, the checkpoint accepted 6 and the mastery item accepted 3 for iteration two, scoring 1/1. This establishes a working separate assessment path, not durable server certification.
- **Actual browser integration.** The Next build succeeded. Chromium with a synthetic Director on isolated Auth and Firestore exercised Art Studio pilot preview and Python Academy via Run & Check with a local draft. Home, Right and End reached steps 0/1/7 and 0/1/1 respectively at 1366, 768 and 360 pixels with zero page overflow. External editor resources were blocked and a nonspecific Event appeared. Editor loading and typing in Academy remain unverified. No student entitlement, physical device, paid audio or persistence claim. [Browser evidence](cx03/browser-and-tests.txt).
- **Separate harness coverage.** The real NarratedLessonPlayer, InlineCodePlayground and inspector ran in the browser outside Next routing without fixture normalization. Both languages hid values, clamped End and correctly revealed 1 at Python step 2 line 3 and Pseudocode step 4 line 5. Standalone inspector checks passed four viewports including 667 landscape. Focused local Vitest runs passed 97 existing tests plus two collection probes. Passing collectors can record failures.
- **Kit v2.11r3.** SHA256 149a75b19ca971d9230d264aaae502e7b18603288f736429339babe7a3ae0c06 matches the sidecar. CRC clean, 183 unique entries, 182/182 internal digests, 26 JSON files parsed, no unsafe paths or case collisions. No r2 file removed, 178 unchanged and only five changed including manifest and checksums. The example passed interactive development and curriculum checks. Production correctly rejected the 1.1.0 requirement against 1.0.0. Registry regression and retained examples support backward compatibility within this sample. No full historical corpus or cross-OS installation certification. Documentation overstates the guarantees identified above.

## Educational decision

Fresh expert review of Phase B only. Each score counts successful named checks, with no weighting or averaging across dimensions. Small perfect samples do not certify population performance. Required accuracy is 100% and each applicable educational dimension must exceed 95%.

| Dimension | Met / checked | Basis |
|---|---|---|
| Mathematical and programming results | 12/12 Pseudocode, 7/7 Python call-state cases, 18/18 Art programs | Derived values and independent command expansion in matrix B1, B2 and Pseudocode. No general accuracy certificate |
| Trace and explanation accuracy | 8/12 branches (66.7%), 1/3 error contexts (33.3%), 510/510 Art steps | Three wrong decisions and one absent decision, two inconsistent stacks. Art includes 415 repeat steps |
| Answer accuracy | 30/34 (88.2%) plus 2/3 live keys | Original 26 and eight boundary pairs. Both starter keys correct, edited key wrong |
| Schema accuracy | 14/14 | Six baseline expectations and eight isolated negative mutations. Separate semantic key failure |
| Predict, execute and observe | 2/2 | Both unedited language pathways hide then reveal the intended value |
| Feedback and scaffolding | 4/4 | Wrong prediction rejected without answer in each language, then hint-assisted correction in each. First feedback generic. No evidence of transfer from hints |
| Honest independence classification | 5/6 (83.3%) | Two fresh labels, two hinted labels and immediate retry correct. Reset bypass fails |
| Mastery separation | 40/40 exclusions and 1/1 positive assessment | Python guard and independent mastery MCQ scored separately |
| Age-appropriate representation | 2/3 (66.7%) | Class and comprehension internals suppressed. Raw transport detail entered the console in the reference case |
| Responsive access and keyboard navigation | 6/6 route-width pairs, 4/4 standalone layouts | Scoped to stepping and page fit. No general accessibility certification |
| Independent application and transfer | 1/2 | Intermediate value assessed without trace. No novel transfer problem in this one example |
| Curriculum alignment | 2/2 | Both assessment items address the stated accumulator indicator with correct worked explanations |

There was no external teacher or learner validation. Transfer and age ratings describe this sample only and do not authorize additional content development. The demonstrated answer and trace failures alone bar acceptance. Student Enrichment remains Under Construction. No Phase C work, integration, deployment or production access.
