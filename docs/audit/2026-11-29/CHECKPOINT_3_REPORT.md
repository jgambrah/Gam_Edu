# Checkpoint 3 — Independent Audit Report (resumed after usage-limit reset)

**Auditor:** Claude (Independent Auditor and Corrective Engineer) · **Supersedes:** `CHECKPOINT_3_INTERIM_REPORT.md` (kept) · **Branch:** `audit/cp3-resume`
**Baseline:** `3504c444` (PCV-1 Refinement 3 live, CDN v103), reconciled with Gemini's Step 5G push `9472230f` (clean merge, no conflicts).
**Evidence labels:** **EXECUTED** (run, result seen) · **READ** (inspected only) · **BLOCKED** (could not run) · **NOT EXAMINED**.
Student Enrichment remains **Under Construction**. No production promotion, release flag, Firestore rule deployment or live school data was touched. Preserved: the owner's `pronunciation.ts` change, manual Vercel promotion, all previous audit evidence.

---

## 1. Executive summary
The PCV-1 chemistry work is **scientifically sound**: an independent oracle (my own textbook tables and an exact-rational balancer, not the implementation's) found **no chemistry defects** across 129 checks, and the real-browser learner workflows on the actual enriched lessons behave correctly. The weak points were elsewhere: Gemini's accessibility fix (D-038…D-042) was only **partly effective** (contrast still failed on every slide), the Step 5F number manipulatives **graded impossible learner states as "Verified"**, and the core finance rules leave suppliers and purchase orders **readable and writable across schools**.

Corrected this checkpoint: D-056, D-057, D-047, D-052, D-054 (code, with tests). Found but **not** changed because they need the owner: D-053 (Firestore rules), D-049 (lesson JSON in git).
After the fixes, automated axe reports **zero WCAG A/AA violations on 184–194 interactive slides** in Chromium desktop, 360px portrait and WebKit. That is automated only; no screen reader and no physical device was used.

**Independent score: 80 / 100** (was 75). Justification in section 12.

## 2. Previous findings independently re-verified
| ID | Claim | Result | Evidence |
|---|---|---|---|
| D-025 | Next.js advisories | **Fixed**: 15.5.29, 35 → 0 `next` advisories | build exit 0, smoke 16/16, earlier isolated worktree |
| D-028 | Firestore/Storage emulator | **Verified in CI** (rules job, Java 21). Still **BLOCKED locally** | GitHub Actions |
| D-029 | Image optimiser open proxy | **Fixed and verified** on a real production server (unapproved + look-alike hosts → 400) | `next-smoke.mjs` |
| D-030 | Instruments never rendered in a browser | **Verified 20/20** Chromium and WebKit (vernier, micrometer with negative zero error, balance tare, ammeter, cylinder parallax, state-aware grading) | `measuring-instruments.spec.ts` |
| D-035 | Python sandbox only in Chromium | Chromium ✔, WebKit ✔ (Playwright), Firefox ✔ (CI). **Real Safari/iPhone NOT EXAMINED** | CP2 specs |
| D-038 | Contrast on every slide | **Gemini's fix partial** (588 → 271 nodes, still 184/184 slides). **Completed by me (D-047)** → 0 | `axe-detail.spec.ts` |
| D-039 | image-alt (13 slides) | **Fixed by Gemini, verified** → 0 | sweep |
| D-040 | 591/3,488 controls < 24px | Gemini cut it to 23; I patched the remainder (link-style buttons, hotspot chips, eye slider). Final sweeps: the stable residual is **Step 5G range inputs, 16 px tall (D-058, Gemini)**; the larger counts reported for process-stepper/diagram-hotspots on one desktop run were **transition noise** (0 when re-measured settled) | sweep |
| D-042 | Non-focusable scroll regions at 360px | **Fixed by Gemini, verified** → 0 | sweep |
| D-041 / D-044 | "Title not visible" (1 Chromium, 8 WebKit) | **Closed.** D-041: legacy boolean-circuit path is bound to its original lesson/slide IDs, so it correctly renders nothing in the preview fixture (`ConstructionLabRouter.tsx:73-76`). D-044 did not reproduce (0 in WebKit with settled timing) | probes + sweep |
| D-023 / D-024 | Supplier delete / practice quiz crashes | Fixes re-read and present; **new gate** makes any undeclared name in shipped code fail the TS ratchet (D-052) | `tsc-report.mjs` |
| D-011/D-031/D-032 | Gemini's 5E close-out | Gemini implemented; engine-level verified (5F money/clock/regroup oracle; 5E nets exhaustive in CP1). **Learner UI of 5E/5F not walked through in a browser beyond render + axe** | see section 11 |

## 3. New findings (all in `docs/CONSOLIDATED_DEFECT_REGISTER.csv`)
*ID note:* Gemini added D-045 (PCV-1) and D-046 (5G) while this checkpoint was in progress, so my 5F and ARIA findings were renumbered **D-056** and **D-057**. Commit messages `e27f5e0d` and `52512d66` still say D-045/D-046 for those two; the register is authoritative.

| ID | Sev | Owner class | Status | Finding |
|---|---|---|---|---|
| D-056 | Medium | CLAUDE_FIX | **Fixed** | Step 5F evaluators accepted negative, fractional and out-of-range learner state as **Verified** (ten frame −1+11, arrays −3×−4, division 0.5 rem 1, 230 hundredths, base-ten −10 ones); Ghana tasks accepted denominations not allowed in the task; minimum-coins **failed open** when minimality was uncomputable. 11 reproductions first |
| D-057 | Medium | CLAUDE_FIX | **Fixed** | `<g aria-label>` without a role (axe `aria-prohibited-attr`) on circle-theorem and loci SVGs (5 slides) |
| D-047 | High | CLAUDE_FIX | **Fixed** | White text on `bg-sky-600` (4.09:1), `bg-emerald-600` (3.76:1), `bg-teal-600` (3.74:1) and `text-slate-400` (2.45:1) fail 4.5:1 on every interactive slide |
| D-048 | Low | GEMINI_BUILD | Open | VSEPR table has no linear AX₂E₃ (XeF₂) shape; lookup returns `null` (fails closed, never mis-graded). Not needed by the two published pilots |
| D-049 | Medium | OWNER_DECISION | Open | `AGENTS.md` rule 3 forbids committing lesson JSON, yet 15 fixtures are served publicly from `public/preview-fixtures` and the two PCV-1 lessons sit under `src/.../__fixtures__` |
| D-052 | Medium | CLAUDE_FIX | **Fixed** | TS ratchet permitted new undeclared-name errors while the total stayed under baseline |
| D-053 | **High** | OWNER_DECISION | Open | `vendors` and `purchase_orders` rules: any signed-in user can read every school; any staff member of any school can write (`isFinanceStaff()` includes `isStaff()`). `accountsPayable` is correctly scoped, so the fix pattern exists. **Rules not changed** — see proposal |
| D-054 | Medium | CLAUDE_FIX | **Fixed** (new bills) | Deleting a supplier turned every historical bill into "Unknown Vendor". New bills store a name snapshot; older bills still degrade. Complete fix = soft delete (owner decision) |
| D-055 | Low | VERIFICATION_REQUIRED | Open | Items not examined — section 13 |

## 4. Corrective commits (branch `audit/cp3-resume`)
`e27f5e0d` oracle + content audit + gate audit + D-056 · `52512d66` a11y (D-057, D-047), browser specs, D-052 · `3b32b1ef` gate audit covers 5G · merge of `9472230f` · `94d18955` D-054/D-053 · `eb555392` report/register/progress · `b719b129` merge of Step 5G.1 (`cf1a4108`). After this merge: **4,071 tests passed (109 files; same 2 worker-RPC timeouts), TS ratchet 351 ≤ 351, lockfile OK, physics slides 10/10 in Chromium, 360px and WebKit with 0 axe violations, but 85/207 physics controls < 24 px (D-058 is larger than first measured, Gemini). Production deployment of any of these needs **manual Vercel promotion by the owner**.


### Verification gates on the merged tree (EXECUTED)
| Gate | Result |
|---|---|
| Full unit suite | **109 files / 4,070 tests passed, 0 failed.** The run exits 1 solely because vitest reports 2 *worker RPC timeouts* ("Timeout calling onTaskUpdate") under CPU load — not a test failure. The same warning appeared in a pre-merge run on this machine; Gemini reported a clean exit on theirs. Watch in CI; if it recurs, run with `--pool=forks` |
| TypeScript ratchet | **351 ≤ 351**, plus the new rule: 0 undeclared-name errors (TS2304/TS2552) in shipped code (15 remain, all in one-off `scripts/seed-dashboard-summaries.ts`) |
| Lockfile sync | OK |
| Production build | exit 0, 156 pages |
| Production-server smoke (`next-smoke.mjs`) | 16/16 (anonymous refusals, 413 oversize, image-host allow-list, preview route fails closed, 404) |
| Gate/boundary/sanitiser tests | architecture-boundaries, svg-sanitizer and capability-gate-bypass pass |

## 5. Scientific verification (independent, EXECUTED)
* **Atomic structure:** Madelung/Aufbau with the Cr and Cu exceptions for every Z = 1…30; every supported ion (electron count Z−q, no over-filled subshell, 4s emptied before 3d); named ions (Fe²⁺ 3d⁶, Fe³⁺ 3d⁵, Cu⁺ 3d¹⁰, Cr³⁺ 3d³, Ti⁴⁺ = [Ar] …); isotope mass numbers and radioactive flags (C-14, H-3); 19 Pauling electronegativities; unsupported charges refused; invalid particle input (0, −1, 1.5, NaN, ∞, 10¹², unsafe integers, over-capacity shells, excited states) rejected.
* **Ionic:** 11 compounds by criss-cross + reduction; **exhaustive property test** (every cation count 1–5 × anion count 1–5 × transfer 0–12) — passes **iff** the ratio is the simplest balanced one **and** transfer equals donor electrons; impossible, fractional, negative, NaN transfers never pass.
* **Covalent:** 13 Lewis structures including **coordinate bonds** (NH₄⁺, H₃O⁺, CO) with textbook formal charges (CO: C −1, O +1), BF₃ electron-deficient, SF₆ expanded octet; every structure rejected when a lone pair, a bond or the charge is wrong; HNC rejected as an isomer of HCN; period-2 octet cap holds under the expanded-octet policy.
* **VSEPR:** all 12 domain/lone-pair combinations; ligand vectors unit-length with ideal angles (109.5°, 120°, 90°/180°); polarity of 14 molecules (CO₂, CH₄, CCl₄, BF₃, SF₆, PCl₅ non-polar; H₂O, NH₃, SO₂, H₂S, CH₃Cl, CH₂Cl₂, SF₄, ClF₃ polar); C–H not a polar bond.
* **Equation balancing:** 12 equations (complete/incomplete combustion, cracking, thermite, bracketed formulae, a charge-balanced redox) against an **exact rational nullspace** solver; doubled and off-by-one coefficients rejected; charge conservation independent of atoms; coefficient bounds and unsolvable cases honest.
* **Published content:** the two PCV-1 lessons — 6 atomic targets, 5 ionic compounds, 8 covalent structures, 8 VSEPR molecules (authored polarity matches textbook), 13 equation sets (explanation-text coefficients equal the exact solution). **0 defects.**
* **Step 5F:** Ghana change-making equals brute force for every amount 0–1,200 pesewas on five denomination sets; clock hand angles; regrouping conserves value in all six operations. Defects only in input validation (D-056).
* **Scope note:** formal charge, coordinate bonds and expanded octets are verified at engine level; the two published lessons do not currently exercise them.

## 6. Learner-workflow verification (EXECUTED, real browsers, actual lesson JSON)
`chemistry-workflows.spec.ts` 6/6 in Chromium, WebKit and 360px emulation: incorrect feedback before any "Verified" text; MgCl₂ passes only with 2 Cl and 2 transferred electrons; the transfer control **disables at the physical limit**; Mg₂Cl₄ rejected as not simplest; **undo and reset leave no stale success**; **example switching clears the previous example's success** (propane → butane); **keyboard-only** operation with Enter; **Explore Further returns focus to its trigger on Escape** and leaves the exercise tab and feedback untouched. These are functional tests, not rendering tests.
Not done: guided-vs-independent mode comparison, premature-disclosure audit of every hint, the atomic, covalent and VSEPR playground workflows in a browser (covered only by Gemini's jsdom tests and my engine oracle).

## 7. Scoped capability activation (EXECUTED)
`capability-gate-bypass-audit.test.ts` (21 tests): each of measurement 1.4.0, data-stats 1.5.0, geometry 5E 1.6.0, number-manipulative 1.7.0 and **Step 5G physics-workbench 1.10.0** is valid under the dev gate and blocked in production; deleting, understating (1.0.0) or production-matching (1.3.0) `minEngineVersion` does **not** bypass the gate; the two activated chemistry capabilities still publish; legacy 1.x lessons validate. Chemistry activation does not activate unrelated capabilities. **READ:** the live registry shows `atom-bond-builder` and `equation-balancer` at 1.9.0 with `productionVersion` 1.3.0, matching the published lessons' requirements.

## 8. Browser and accessibility evidence
Final sweep on the merged HEAD (Step 5G included), **EXECUTED**, real NarratedLessonPlayer + engines through an esbuild harness (it does **not** exercise Next routing, middleware or the release gate):

| Browser / viewport | Slides | Runtime errors | Horizontal overflow | axe WCAG A/AA (automated) | Activity not rendered |
|---|---|---|---|---|---|
| Chromium desktop 1280×800 | 194 | 0 | 0 | **0 violations** | 1 (fixture artifact, D-041) |
| Chromium 360×740 touch emulation (Pixel 7 profile) | 194 | 0 | 0 | **0 violations** | 1 (same) |
| Playwright WebKit desktop | 194 | 0 | 0 | **0 violations** | 1 (same) |

Before the CP3 fixes (same method): contrast failed on 184/184 slides (271 nodes after Gemini's partial fix; 588 before it), `aria-prohibited-attr` on 5, `image-alt` on 13 (pre-Gemini), non-focusable scroll regions on 5 at 360px (pre-Gemini).
Tablet (iPad profile) and mobile landscape were swept earlier in CP3 on the previous HEAD (166 slides, 0 errors, 0 overflow) and were **not repeated** after the fixes. Light/dark theme: **NOT EXAMINED**. Functional (not render-only) browser tests: chemistry workflows 6/6 (Chromium, WebKit, 360px) and measuring instruments 20/20 (Chromium, WebKit).
**Automated only.** axe detects a fraction of WCAG issues. Not examined: real screen reader (NVDA/VoiceOver/TalkBack), reading order, 200% zoom, forced colours, dark theme, physical devices, **real Safari/iOS** (Playwright WebKit is an automation engine, not Safari). Firefox ran only in CI for the Python sandbox, not the engine sweep (blocked locally).
Measurement caveat: the harness loads Tailwind from a CDN at runtime; with a 1.2 s wait the sweep reported 102 phantom small controls at 360px that vanished when settled. The spec now waits for it. Treat sub-24px counts as **± small** until the harness uses a local CSS build.

## 9. Core school-management protection
* **EXECUTED:** architecture-boundary and sanitiser suites pass; the production smoke test (16/16) confirms anonymous refusals on Ask Teacher, credit deduction, term rollover, wallet statement, webhooks and the pronunciation writer.
* **READ:** supplier delete handler is correct (declares `deleteDoc`, `toast`, refetch); legacy practice-quiz fix present.
* **Finding D-053 (High):** vendors/purchase_orders not tenant-isolated — details, exact patch and five pre-deployment checks in `FIRESTORE_VENDORS_PO_TENANT_ISOLATION_PROPOSAL.md`. I did **not** edit production rules: no emulator is runnable locally and a rules change is live for every school on deploy.
* **Fixed D-054** (historical bills).
* **NOT EXAMINED:** payroll, attendance and billing end-to-end flows with synthetic data, other collections' tenant scoping beyond `vendors`/`purchase_orders`/`accountsPayable`/`students`/`staff`, a live data audit for missing `schoolId`.

## 10. Dependencies and exposure (triage, not remediation)
`npm audit`: 136 advisories (8 critical, 37 high) — production-only 122 (6 critical, 29 high). By real exposure: **jsPDF** is used client-side only, to render PDFs from the school's own data (statements, receipts, vouchers, report cards); its DoS/injection advisories need untrusted input (BMP/HTML/AcroForm) that these paths do not feed → low. **zod** is not imported by any API route; it validates forms client-side and genkit flow schemas behind authenticated server actions → low–medium. **genkit/firebase-admin transitive** (protobufjs, grpc, node-forge, handlebars, body-parser…) run server-side behind authentication. **sharp/postcss/next**: build- or image-optimiser-time; the optimiser is now host-allow-listed (D-029). **vitest/tinypool (critical)** are dev-only. jsPDF 4.x and vitest 5.x are major upgrades and were **not** attempted; no unrelated dependency was upgraded. Compatibility testing of jsPDF 4.x with synthetic PDFs is **NOT EXAMINED**.

## 11. Pending capabilities (Step 5E/5F/5G)
* **5F:** engine verified; D-056 fixed; browser learner flows beyond render/axe NOT EXAMINED. **Do not activate** (`productionCapabilities` correctly excludes it).
* **5E geometry extensions (RHS, protractor, circle theorems, loci, cube nets):** cube nets exhaustively verified in CP1; circle-theorem/loci SVG accessibility defect fixed (D-057); angle/locus mathematics and learner interaction NOT independently re-verified this checkpoint (D-031 stays open).
* **5G physics workbench:** only its **publication gate** was checked (blocked in production). Its science is **NOT EXAMINED** — Gemini's active work, outside this assignment.

## 12. Performance, cost and scoring
**Measured:** production build (exit 0, 156 pages), build-reported First Load JS (shared 104 kB; lesson routes 265–480 kB) — these are **build-reported, not transferred bytes**. **Measured (EXECUTED; harness bundle = minified, code-split esbuild output, gzip/brotli computed locally, no CDN or network throttling — not Next.js production transfer):** the player shell plus shared chunks is ≈ **677 kB raw / 201 kB gzip / 175 kB brotli** (the lightest engine, rule-explorer, fetches 21 chunks). Each engine lazy-loads only its increment above that shell: boolean-circuit +133 kB raw (≈ +35 kB gzip), electrical +127, equation-balancer +116, bio-sequence +115, code-playground +99, geometry +43, atom-bond +41, number-manipulative +28, **physics-workbench +27**, math multi-step +24, data-stats +22, measurement +20, process-stepper +16, graph-slider/diagram-hotspots +11, sort-classify +9. No slide fetched more than 26 chunks; all 43 distinct lazy chunks together are 1.11 MB raw / 317 kB gzip. This confirms Step 5G and the other gated engines load only on slides that declare them.
**Build-reported (not transferred bytes):** shared First Load JS 104 kB; `/narrated-lessons/[lessonId]` 265 kB; `/dashboard/narrated-lessons/[lessonId]` 480 kB.
**Estimated only (not measured):** CDN cold/warm behaviour, interaction latency on real devices, memory, Firestore reads/writes at 1,000 lessons × 10,000 learners, paid-AI cost beyond the verified per-user/per-school caps (verified with mocked AI in CP3 earlier; no credits spent). Cost model remains **NOT EXAMINED**.

**Score 80/100.** +5 for: independently verified chemistry and workflows; verified capability gate; cross-browser sweeps with zero runtime errors; accessibility defects found and fixed to automated-clean; Step 5F fail-open defects closed; gates tightened. **Why not higher:** no screen-reader or device testing; curriculum documents (D-034) unexamined; performance and cost unmeasured; publication/rollback lifecycle unexamined; D-053 (High, cross-tenant) open; Step 5G, 5H and Step 6 not yet built; a hard-delete supplier model. A score above 95 needs those closed and a final acceptance audit after 5G/5H/6.

## 13. Not examined (carried forward, do not treat as passed)
NaCCA/Cambridge source documents (D-034) · real screen reader · physical device / real Safari · performance, memory and cost measurement · publication, backward-compatibility and rollback lifecycle · jsPDF 4.x compatibility · deep zod/genkit exposure · per-school data audit and other collections' rules · payroll/attendance/billing end-to-end regression with synthetic data · guided-vs-independent mode audit · atomic/covalent/VSEPR browser workflows · 5E angle/locus learner interaction · 5G science · Firefox engine sweep.

## 14. Gemini: may it resume, and what stays isolated
**Yes — Gemini may continue Step 5G and its other development**, with these conditions:
1. Run `npx vitest run src/lib/narrated-lessons/__tests__/capability-gate-bypass-audit.test.ts src/lib/construction-lab/chemistry-independent-oracle.test.ts` (and the existing sanitiser/boundary tests) after any registry, schema or chemistry change; do not weaken them without a `JOINT_REVIEW`.
2. New learner-facing evaluators must reject negative/fractional/out-of-range input (D-056 pattern) and ship with an adversarial test.
3. Use the shared colour tokens that pass 4.5:1 (`*-700` on white text; `text-slate-600` on light backgrounds) and give SVG groups a role when they carry `aria-label`.
4. Keep isolated and untouched without audit sign-off: `src/lib/python-runner.ts`, `ask-teacher-guard.ts` and the Ask Teacher route, `next.config.ts` image rules, `firestore.rules`, the release gate, `productionCapabilities` semantics, core school-management modules (`finance`, `accounts`, `attendance`, `admin`, `students`, `staff`).
5. Step 5H and Step 6 remain unstarted per the owner; no activation of 5E/5F/5G capabilities in production before independent verification.

## 15. Owner actions
1. **Decide D-053** (Firestore rules for suppliers and purchase orders) — run the read-only data check first; deploy rules separately from the app.
2. **Decide D-049** (lesson JSON in git) and soft-delete for suppliers (D-054).
3. Manually promote (or not) the verified commit(s) listed in section 4.
4. Provide NaCCA/Cambridge syllabus documents (D-034) and a real iPhone/Safari for the sandbox and engine checks.
