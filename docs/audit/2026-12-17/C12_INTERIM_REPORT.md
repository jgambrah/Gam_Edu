# C-12 Interim Report: acceptance matrix prepared, corrective delivery not yet available

Auditor: Claude. Date: 2026-12-17. This is **not** the final C-12 acceptance report; a final verdict is impossible before a corrective SHA exists. C-11 (`82ffe19f`) is preserved unchanged.

## 1. Delivery state [API/R]
`git fetch` shows the feature branch still at `8320530a`; no corrective commits and no run after #156. Gemini's latest ref `901d6532` is documentation. No component is available to review yet.

## 2. Prepared
- `C12_ACCEPTANCE_MATRIX.md`: 19 rows mapping every C-11 defect to required evidence (real Pyodide vs unit vs mock), with my independent expectations.
- `evidence/harness/c11-python-trace.spec.ts.txt`: the real-Pyodide harness used in C-11, saved so I can re-run it on the corrected SHA.
- Review will proceed per component as commits appear; nothing is accepted by assertion.

## 3. D-053 continuation (synthetic emulator only; branch `audit/d053-r3-unrestricted-exposure`, `04467372`, based on R1 `d6d6bb68`)
- **R2: not started.** It needs the real Next.js pages running against Auth and Firestore emulators with seeded schools, per role. Not feasible without a larger harness; G2 stays open.
- **R3 (G5) first result [R], 9/9 tests pass:** characterised the `allow ...: if true` rules (10 sites in `firestore.rules`, checked by grep then by emulator). Findings, expectations derived from rule text beforehand and confirmed:
  - **High:** `schools/{schoolId}/campus_tours/{tourId}` allows **unauthenticated create, update and delete** (`allow read, write: if true`). Any anonymous client can write or delete another school's tour documents; cost/abuse exposure. CLAUDE_FIX candidate, owner decision on rule change; no rules deployed.
  - **Medium:** unauthenticated read of `schools/{id}/classes`, `school_academic_bundles`, `students/{id}/timeline` (list), and `students/{id}` **get by id returns the whole pupil document** (the rule comment says this serves the public portfolio page; the full document including name is exposed to anyone who knows or guesses an id). Needs an owner decision on which fields the public page truly needs.
  - Controls pass: anonymous list of top-level `students`, the school-scoped students subcollection, anonymous pupil/timeline writes, and cross-school teacher writes to classes are denied.
  - The tests characterise current behaviour: the EXPOSED cases must be inverted when a fix lands. Other collections (non-`if true` over-privilege such as `allow write: if isSignedIn()`) are not yet inventoried; G5 stays open.
- **R4 (G6): script prepared and dry-run in emulator, 2/2 tests pass:** `scripts/audit/d053-schoolid-census.mjs` outputs per-collection counts (total, missing/empty `schoolId`, number of distinct ids), reads only `schoolId` through a field mask, prints no ids or content, assigns nothing, and **refuses to run unless `FIRESTORE_EMULATOR_HOST` is set** (exit 2, tested). Production execution is blocked pending the owner's confirmation of exact project, collection scope, read cost (one read per document) and output safeguards. G6 stays open.
- R1 evidence and offboarding requirement preserved. No production access or deployment.

## 4. Verdict
C-12 final acceptance: **PENDING**, no corrective SHA. Candidate `8320530a` remains NOT ACCEPTED. All seven C-11 blockers remain open. No Phase C work, merge, promotion, seeding or spend.
