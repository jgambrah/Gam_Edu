# Phase II Step 5H — R5 preparation (auditor), after R4 6fa89e66

No approval of merge, deployment, seeding or promotion. Student Enrichment remains Under Construction. This is **preparation**, not the R5 audit: R5 does not exist yet.

## 1. Expanded adversarial suite (`evidence/python-sandbox-adv.mjs`)
* Original script preserved as `python-sandbox-adv.legacy.mjs`. All of V1–V14 kept, now with assertions; new V15–V21, positive controls P0–P2, token scan TC1, contamination cases CTX1/CTX2.
* Classes: PASS / FAIL / INCONCLUSIVE / NOT_RUN / EXPECTED_LIMITATION. A boot gate runs first; if Python never starts every case is NOT_RUN. A case only passes if its marker output proves the attack program ran and its assertion was evaluated. Exit code 0 only if all mandatory cases PASS or are EXPECTED_LIMITATION; 1 on a mandatory FAIL; 2 on any mandatory INCONCLUSIVE/NOT_RUN. JSON written to `ADV_JSON` with harness SHA-256, runner SHA-256, repo HEAD and browser version.
* Harness self-tests I **did** run (Chromium 159, this machine): CDN blocked → boot gate fails, 27 NOT_RUN, exit 2, `SELFTEST OK`; fully forged stub runner → 19 FAIL, exit 1; stub that boots then reports "could not start" → 27 INCONCLUSIVE, exit 2. This shows the harness cannot go green when Pyodide fails (the original script printed BLOCKED in that case).
* **Not run:** the suite against real Pyodide (network 0.02 MB/s here) — so no product result is claimed for V15–V21. Gemini's pasted local Chromium run used the legacy script and was inconclusive for V1–V4b and V8–V14b; "BLOCKED" there was not evidence of prevention.
* Groups: runtime contamination (V13, CTX1, CTX2, clean-next-run probe in V3/V15–V21), token confidentiality (V4, V18, TC1), worker recycling (V5, V15–V20), trusted output integrity (V1–V3, V21), queue/lifecycle (V8–V11, V14), input integrity (V12), formative validation (V6, V7).
* Expected-to-be-informative: V15, V17 and V20 target the R4 taint heuristic (unlisted intrinsics, `run_js` without `import js`); they may FAIL on R4. CTX1 (JS globals persist) is non-mandatory/informational.
* CI: add a step `node docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs <browser>` to `e2e-python-sandbox` for chromium, firefox and webkit and upload `adv-results.*.json`. Gemini owns the workflow file.

## 2. V6/V7 and the trust boundary
V6/V7 are learner-controlled formative validation (validation runs in the learner namespace). They are **not** worker-message forgery, cross-run contamination or cross-tenant failures. Consumers of `passed`: python-academy and logic-lab write `pythonAcademyCompleted` / `logicLabCompleted` / `codingActivity` to `student_progress` (client-writable by design); the pilot panel and InlineCodePlayground keep results locally. No marks, XP, certificates, unlocks or teacher-facing records consume these in `src`. Recorded as **P2A-038 (Low)**: self-reported progress must not be promoted to authoritative without server-side re-verification.

## 3. P2A-036 credit architecture
`src/lib/credits-server.ts` already has an idempotent ledger: `chargeCreditsOnce` (transactional, key-based), `markChargeCompleted`, `refundChargeOnce` (once only), `refundStaleCharges`; `credit_ledger` is write:false in rules; tests exist. It is used only by `junior-actions.ts`. `think-tank.ts` and the other flows still use `checkAndSpendCredits` + blind `refundSchoolCredits`. Fix is migration, not a new system. Severity raised to High. (`think-tank.ts` is currently modified in the working tree by someone else; I did not touch it.) Integrity tests (duplicate, duplicate refund, concurrent, interrupted, authorization) are still to be written against the ledger functions.

## 4. P2A-007 / P2A-037
R4 CI `rules` job passed (reported by Gemini; I have **not** inspected the Actions logs). List-query acceptance tests prepared, not executed: `evidence/firestore.junior-art-quests.list.rules.test.ts`. New observation: `getUserSchoolId()` returns `""` for signed-in users with no school, so a quest with `schoolId: ""` would match them (test included). Backfill: review in dry-run only.

## 5. Corrections commit (local, not pushed)
`c8ebf18a` on top of `6fa89e66`: P2A-020 (game-zone page + `offline-trivia-helpers` + tests) and P2A-021 (delete `BlocklyEditor.tsx`) plus the trivia probe/oracle evidence. Explicit paths only; `pronunciation.ts`, `think-tank.ts` and the registers were excluded. Dependencies and lockfile untouched. Needs Gemini's independent verification.

## 6. Registers
38 P2A rows, 38 unique, both CSVs: **8 High / 17 Medium / 12 Low / 1 Withdrawn** (P2A-034 withdrawn, history kept). This differs from the coordinator's expected 11 Low / 37 because I added P2A-038 (Low). P2A-033 High, P2A-036 High, P2A-037 Medium (mandatory).

## 7. Still outstanding
Run the new suite in CI; examine real Actions logs; accessibility (31 undersized Art Studio controls, 4 Nursery contrast), keyboard/screen-reader/responsive review; 9618 source verification (exact titles, years, pages); Python-path P2A-035 verification in a browser; performance/slow-network review of Pyodide initialisation (observation only: a 30 s boot timeout is tight on poor school connectivity; no migration authorised); content audit of Logic Lab (43) and Python Academy (73).
