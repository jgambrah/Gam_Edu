# C-08 Final Phase A Exit Certificate (Claude, Independent Auditor)

Date 2026-12-17. Labels: [R] reproduced by me, [API] read from the GitHub API, [A] earlier audit report, [U] unverified.
No production access or change, no `fixed-version` merge, no deployment, seeding, paid narration, Phase B work or Student Enrichment activation.

## 1. VERDICT
**Phase A is CERTIFIED EXIT-COMPLETE for the application foundation, content accuracy and authoring documentation.** Blocker B1 is resolved. This certificate does not certify percentage educational-quality scores, because none were ever measured (section 6): that requirement is carried as an owner-recorded pilot-stage requirement and is stated, not waived.
**Phase B:** I recommend that Phase B commencement may be authorised, subject to the coordinator's review of this certificate and the owner's explicit authorisation. Nothing of Phase B has been implemented.

## 2. Identities
| Role | SHA | Notes |
|---|---|---|
| Accepted application foundation | `b3c4d515ae193d6b471daeff18cf06d930c36a23` | Branch integration/foundation-successor-on-088b724c; accepted in C-07 and unchanged |
| Corrected documentation and tooling successor | `ef065a27` (branch `docs/authoring-kit-v210r2-and-exporter`) | Child of `b3c4d515`; changes only the new `.zip` and `.sha256`, `docs/PACKAGE_HASHING_AND_EXPORTER_CONVENTIONS.md` and `scripts/art-studio/export-phase-a-package.ts` [R]; zero changes to `src`, `public`, `tests`, rules or `.github` [R] |
| School-management baseline | `088b724c` (= `origin/fixed-version`) | |
| D-053 (separate) | `c6f6bd43` | child of `fdfa6fa9` |
CI: run #155 (id 50066643092) on `b3c4d515`: 7/7 jobs success, academic browser job executed. Actual coverage: Chromium only (desktop 1280, tablet 768, mobile viewports by emulation); Firefox, WebKit and Safari/iOS not covered; artifact contents unread [API]. `ef065a27` has no CI run (its branch is not in the workflow's push list); because it contains no application change, I rely on run #155 for the application and on my own checks for the documentation and exporter. If you want a run on `ef065a27`, someone must dispatch `foundation-verification.yml` on that branch.

## 3. B1 verification (all five corrections plus packaging) [R]
Kit `v2.10r2`, archive hash `b1f46a254b13d2bc7a5c618ffb69b789bf9b537a6884becd9e1ecb2f11a5596b`; the committed `.sha256` sidecar equals the raw archive hash; the standard `sha256sum` format is correct.
1. K1 engine names: no `geometry-workbench` or `GeometryWorkbench` remains; the text uses `construction-lab` / `labKind: 'geometry-constructor'` / `GeometryConstructorLab` (8 occurrences).
2. K2 paths: both Playwright commands now use `tests/e2e/engines/...` (real files).
3. K3: `node scripts/audit/tsc-report.mjs --ratchet`, the exact command CI runs.
4. K4 example: it is now a full lesson with `lessonId`-compatible `id`, a real Step 4F slide set to exploration and the real `g5e-s03` alternate-segment slide in default deduction. I ran it through the authoritative `assertValidLessonInteractives`: accepted in preview mode (`allowDevOnlyEngines`); the previous object-valued `fixedAnglesDeg` is rejected by the same validator (negative control). By design the production publish gate rejects it because Step 5E (minEngineVersion 1.6.0) is not production-activated (productionVersion 1.3.0); that is correct production gating, not a defect.
5. K5 terminology: `[Independent Deduction]` is now "labelled independent evidence; no mastery state is recorded by the geometry engine".
Archive structure: 180 entries, same set as v2.10; changed files are only the single-file reference, checksums, manifest, addendum, checklist, the example and the embedded v1.10 package; `CHECKSUMS.sha256` lists 179 files and all verify; manifest says 2.10r2, supersedes 2.9, 178 files, correct `preservedV29ZipSha256`. v2.9 zip unchanged (`14cbb7ae...`) and the earlier v2.10 zip unchanged (`f5b4b17b...`), both preserved [R].
Hashing convention [R]: text packages are hashed as UTF-8 LF; zips as raw bytes. Reproduced: v1.10 canonical LF hash `5858acbd7fbc57ff87db944e669a9f105d67409a4fd0522ad7c8da9f0f687a77` from the git blob, from the kit-embedded copy (now LF) and from the exporter, on a Windows CRLF checkout. The earlier CRLF hash `0532f326...` is therefore a platform artefact and is superseded by the canonical hash.
Exporter [R]: `--verify-parity` reports 100% parity and prints the canonical hash; `--out=docs/art-studio-phase-a-package.json` is refused (v1.9 preserved, blob hash `baf1d195f069b084445c93835d7e7069444b1d144cbc722c7ab507ca82781c85`, identical to the frozen candidate); a tampered v1.10 copy makes `--verify-parity` fail (negative control, restored afterwards).
Minor, non-blocking notes: (a) the example does not say it needs preview mode to validate, a one-line caveat would help; (b) the runtime validator accepts an unknown `interactionMode` value such as "bogus" and treats it as deduction, which fails safe (no answer disclosure) but should reject it in a later schema pass.

## 4. Accepted Art Studio package and kit
- Art Studio v1.10, canonical LF SHA-256 `5858acbd7fbc57ff87db944e669a9f105d67409a4fd0522ad7c8da9f0f687a77`; v1.9 retained unchanged.
- Authoring Kit **v2.10r2** is accepted; its hash is `b1f46a25...596b` (section 3). The original v2.10 and the v2.9 archives are preserved but v2.10 is superseded by v2.10r2.

## 5. D-053 (separate workstream, not part of this certificate)
`c6f6bd43` [R]: root and mirror rules identical; full emulator suite with Java 21: **25 files, 1393 passed, 1 skipped, exit 0**, which reproduces the reported total. The branch adds one test file with six tests and no rules change (it also merges baseline `088b724c`, the accounts page performance change).
- Profile-document fallback: tests use accounts with no custom claims. `staff/{uid}` profiles (accountant, director, storekeeper, procurement officer, cook, mess manager, teachers) and `users/{uid}` profiles (accountant, storekeeper, parent) are exercised: same-school finance and shop access allowed, cross-school, unstamped legacy and non-finance roles denied.
- Four synthetic multi-step workflows: budget creation with the schoolId + budgetId query, inventory item with stock-movement subcollection, payroll run with own-staff payslip read, and shop storefront with parent order, own-order isolation and finance fulfilment.
- Scope: this is rules-level verification of the client request shapes. It does not run the Next.js finance, shop or payroll pages as an authenticated user, so it does not establish full authenticated page workflow compatibility. Fallback precedence when `staff` and `users` profiles conflict, and fallback from `parents/{uid}` or `students/{uid}`, are not tested.
- G2 narrowed but kept OPEN (page-level verification outstanding). G5 and G6 remain OPEN. No production access, ownership assessment or deployment. D-053 has no CI run and does not block Phase B unless a finance-data dependency or security blocker appears.

## 6. Consolidated accuracy and educational evidence
Sources: `docs/audit/2026-12-05/PHASE3_PHASE_A_ACCEPTANCE_REPORT.md` (candidate `45653336`, 15-criterion framework and oracle), my later reports C-02 to C-07 in `docs/audit/2026-12-17/`, and this pass.
Accuracy (100% required) [R]:
| Dimension | Result | Denominator and evidence |
|---|---|---|
| Mathematical accuracy of Art Studio solutions | 100% | Independent oracle re-run on `ef065a27`: 66 of 66 checks, 0 failures; 400 random programs with 0 engine-versus-oracle mismatches (`evidence/art-acceptance-oracle.ef065a27.txt`); at `45653336` it was 66 checks plus 105 Python-correspondence checks and 0 failures [A] |
| Grader soundness | 100% | every starter fails and every solution and unrolled alternative passes (in that oracle); Pen Up non-vacuity controls in unit tests |
| Programming accuracy (P4 Python items) | 100% | 2 of 2 loop equivalences correct; Pyodide correspondence suite not re-run in this pass [U-partial, CI python jobs 7/7] |
| Answer accuracy | 100% | P4 concept items 4 of 4; geometry theorems 8 slides x 4 positions x 2 modes with no wrong accept or leak [R, C-05] |
| Schema accuracy | 100% | v1.10 9 of 9 projects and 3 of 3 templates parity; geometry example validated by the runtime validator |
| Locus mathematics | 100% | 4000 random points plus axis and non-axis controls [R, C-05] |
Educational quality dimensions (more than 95% required): **not scored, and I will not invent a figure.** The Phase A framework records no percentage because no second rater and no learner sample exist [A]; that is still true. What exists is rubric evidence: criteria met for accuracy, grader soundness, creative independence, diagnostic feedback (45 of 50 seeded faults rejected with specific messages at `45653336`), plus the later closures of P2A-064/065/066/087 and the later gaps fixed through the Phase A corrective iterations. Why later corrections preserve the earlier findings: eight of nine Art Studio projects are deep-equal between v1.9 and v1.10 and v1.9 is byte-identical to the frozen candidate; the only educational content change since is the four P4 concept items, which I reviewed item by item; the application code is identical between `b3c4d515` and `ef065a27`. The percentage requirement therefore stays a pilot-stage requirement (second rater, teacher and learner sample, cultural-expert review), recorded under P2A-116.

## 7. Owner-approved dispositions (unchanged, not re-requested)
P2A-087 CLOSED (Option A). P2A-092 CLOSED within the approved scope (runs #153 and #155; browser coverage beyond Chromium and artifact contents not established). P2A-123 and P2A-094 conditional desktop pilot acceptance (Safari/iOS device verification mandatory before iOS). P2A-116 teacher validation is a pilot requirement. D058b deferred. D-031 accepted. D-058 accepted in verified scope.

## 8. Pilot-stage requirements
Teacher, learner and cultural-expert validation; second rater and learner sample for the above-95% educational dimensions; Firefox, WebKit and physical Safari/iOS; longer-duration Chromium memory run and execution guidance (P2A-123); real-device touch use; classroom use of guided versus independent labels.

## 9. Deferred enhancements
D058b; AAA 44px controls outside the shared shell; strict `interactionMode` enum validation; example preview-mode caveat; absent-versus-non-string split in the D-053 aggregate script; persistent cross-session mastery ledger.

## 10. Production restrictions
Student Enrichment stays Under Construction (release flag untouched). No `fixed-version` merge, no production promotion (manual Vercel only), no production rules or index deployment, no content seeding, no paid narration, no production data access or ownership assessment.
