# Iteration 13 — Educational transformation: roadmap review, Art Studio acceptance framework, release evidence

Auditor: Claude. Baseline: audited tree `edcb211e` / audit commit `0a74a190` (engineering scope conditionally accepted; release evidence not waived). No merge, deployment, seeding, publication or promotion. Student Enrichment remains Under Construction. No educational quality percentages. Financial workstream untouched and separate.

**Coordination note.** Gemini is editing the shared working tree right now (uncommitted: `GEMINI_DEVELOPMENT_ROADMAP.md`, `INTERACTIVE_LESSON_AUTHORING_GUIDE.md`, `ArtCodingStudio.tsx`, `pilot-projects.ts`, both coding-club pages, `CodingPilotChallengesPanel.tsx`, a new preview route and `PythonRuntimeStatusBanner.tsx`). I read them read-only, edited none of them, and staged none. The roadmap proposal I reviewed is Gemini's uncommitted "Step 5H Educational Transformation Roadmap (Reconciled)" section (phases A–E) plus the five phases in your message; if Gemini changes it before committing, this review should be re-read against the committed text.

## 1. Roadmap review (A–E against approved sources)

Sources compared: `GEMINI_DEVELOPMENT_ROADMAP.md` (approved programme 5A→5H→6), `STEP_5H_CREATIVE_COMPUTATIONAL_AUDIT.md` (accepted planning reference), the owner's `PROGRAMMING-VISUAL-LEARNING-STRATEGY.md` (branch `docs/programming-visual-learning-strategy`, 2026-12-01, "permanent strategic reference; not authorization to expand current implementation"), `AGENTS.md` and the existing code.

### 1.1 Conflicts and omissions

| # | Finding | Detail | Needed |
|---|---------|--------|--------|
| C1 | **Grid Navigator is missing.** | The accepted 5H reference ranks **A. Grid Navigator** (movement, walls, collectibles, sensors, maze/algorithm challenges) as priority 1 *mandatory* and **B. Turtle Graphics** as priority 2 mandatory. Gemini's five phases contain turtle art (Phase A) but no Grid Navigator anywhere. | Add it, or record an owner decision to drop/defer it. |
| C2 | **Phase E exceeds the approved boundary.** | The approved Stage C is "Bounded Single-Character Animation — feasibility assessment, **no** unrestricted concurrency, complex physics, or full Scratch clone"; Game Zone integration is "selected JSON-driven visual programming challenges reusing existing XP/achievements, no multiplayer". A "Scratch-style sprite/event block-to-Python creative game studio" is a larger product. | OWNER_DECISION and a feasibility gate (section 1.4) before any build. |
| C3 | **Extensions need separate approval.** | The strategy document says its extensions (trace, structures, algorithms, SQL) follow foundation acceptance in dependency order and each needs separate approval. Phases B–E are those extensions. | Owner approval per phase; "conditional acceptance" of the foundation is not that approval. |
| C4 | **Sequencing: the trace foundation comes after its first consumer.** | Strategy order starts with the *shared execution trace*. Gemini puts "synchronised command-block and canvas trace highlighting" in Phase A and the shared tracer in Phase B; C and D then depend on B. | Phase A must consume the existing `ExecutionTraceEvent` contract (`execution-contract.ts`, already used by `turtle-engine.ts`) unchanged; Phase B owns any contract change, versioned and backward compatible, so A is not rebuilt. |
| C5 | **Engine-family placement.** | The accepted reference says prefer extending `code-playground` and justify any new engine family; Phase B proposes registry-consumable tracer, Phase E a new "Sprite & Event Studio sharing execution-contract and registry". | Written justification per new family. |
| C6 | **Phase A bundles unrelated work.** | P2A-060 (Python loading/retry/cancel UI) touches the Logic Lab and Academy pages that Phases C and D will rewrite. | Ship it as a small shared component first (the WIP `PythonRuntimeStatusBanner.tsx` is the right shape) and keep it out of the Art acceptance. |
| C7 | **Roadmap table is stale.** | The base table still lists 5F, 5G and 5H as planned (last updated 2026-11-28); `FOUNDATION_MASTER_STATUS.md` records a 5G closure. The 5H rule is "do not start 5H before 5A–5G are complete". | Gemini/ChatGPT to confirm 5F and 5G status in the table; I did not re-verify 5F. |
| C8 | **Two "Art Studios".** | The accepted reference describes the Nursery Bloom Art Studio (inside the 522 KB monolith, paint/draw) and the new turtle `ArtCodingStudio`. Phase A's "Free Draw" duplicates drawing that the Nursery Bloom studio already has. | Name them differently; decide whether Free Draw is turtle freestyle (my reading) or a pixel brush, and reuse rather than rebuild. |
| C9 | **Phase C scale.** | Rewriting all 72 lessons is a content programme, not a feature, and the Academy lessons live as TypeScript in git. | Pilot phases 1–3 first with measured learner-facing gain; for new rich content prefer CDN-first JSON (AGENTS rule 3) or per-phase lazy chunks, with measured bundle bytes. |
| C10 | **Unused dependencies.** | `blockly`, `react-blockly` and `p5` have **no imports in `src`** at this commit (P2A-021 evidence); the roadmap carries the decision as pending. | Remove or justify before Phase D/E; they add install and supply-chain weight. |

### 1.2 Duplication to avoid
Trace highlighting (A) versus the shared tracer (B); Python status UI (A) versus Logic Lab/Academy pages (C/D); Free Draw (A) versus Nursery Bloom drawing; a new sprite engine (E) versus the existing AST interpreter family and Game Zone's existing challenges (BinaryCodeBreaker, BooleanGates, XP/achievements).

### 1.3 Dependencies (recommended order)
Owner approval → Phase A on the existing trace contract → shared status component → Phase B (contract versioned) → Phase C pilot (phases 1–3, NaCCA documents needed) and Phase D in parallel on separate files → Grid Navigator (if kept) → Phase E feasibility gate → build only if approved. Cross-cutting: performance, security, accessibility, scalability and cost budgets set before each phase, measured at the frozen candidate.

### 1.4 Scratch/TurboWarp: what exists and what can be reused
Existing: `coding-club/page.tsx` embeds `https://turbowarp.org/<id>/embed` in an iframe with `allow="microphone; camera; midi"`, **no `sandbox` attribute**, and accepts any numeric Scratch/TurboWarp project id the user enters. Zero local bundle, zero AI/Firestore cost, playable immediately (Gemini's own measured strengths). I also checked the repository for response security headers: `next.config.ts`, `middleware.ts` and `firebase.json` contain **no Content-Security-Policy, frame-src, Permissions-Policy or X-Frame-Options** (Vercel dashboard headers are not visible to me). That is P2A-061.

| Option | Cost/benefit | Risk |
|--------|--------------|------|
| 1. Keep external embed as is | free, instant | third-party camera/microphone delegation to a page that students use; unmoderated public projects shown to minors; school firewalls; no saves, no grading |
| 2. **Harden the embed (recommended now)** | same cost | remove `microphone; camera; midi`, add a `sandbox` allow-list, restrict ids to a curated list or teacher-approved ids, add a CSP `frame-src` allow-list; verify the embed still runs |
| 3. Self-host the TurboWarp/Scratch VM and GUI | offline, controllable, can integrate saves | multi-MB bundle (to be measured, not estimated); licence terms must be read and cleared before any code is taken (I have not verified them); unsandboxed custom extensions must be disabled; we then own persistence, moderation and tenant isolation; block-to-Python correspondence is not generally available |
| 4. Bounded sprite/event studio on our own AST interpreter (Phase E) | fits security and cost rules, can grade and map to Python | a product build; scope must stay within the owner's boundary; needs the feasibility gate and owner approval |

Recommendation: do option 2 now, and decide between 3 and 4 only after a time-boxed feasibility spike that measures compressed bytes, startup and memory on a school-class device, with owner sign-off. Do not claim Scratch compatibility or block-to-Python conversion without a tested mapping.

## 2. Art Studio acceptance framework
`PHASE3_ART_STUDIO_ACCEPTANCE_FRAMEWORK.md` — 15 criteria (mathematical accuracy, grader soundness, educational accuracy, progression, guided discovery, creative independence, visual↔code correspondence, assessment validity and feedback, mobile, accessibility, performance, security, tenant isolation/cost, authoring-kit compatibility, truthful UI), each with a binary check or counted rubric, the evidence method, and what is prepared now. The 95% standard is defined as rubric items met with a stated sample and two raters; math/programming/schema accuracy require 100% by oracle.
Prepared and run: `evidence/art-acceptance-oracle.mjs` — independent turtle simulator, 400 random programs (0 mismatches against the engine), pilot starter/solution/mutation/alternative tests. 66 checks, 64 pass; the 2 failures are Gemini's uncommitted 9th pilot (`art-advanced-adinkra-sunburst`: its own solution fails its own goal), reported to Gemini as an early heads-up and **not** counted as a finding on any frozen candidate.

## 3. Outstanding release evidence — unavailable versus failed
Nothing below failed. "Unavailable" means I cannot run it here; none of it is waived.

| Evidence | State | Detail |
|----------|-------|--------|
| Firestore rules and list-query emulator | **Unavailable locally** | No Java runtime on this machine; installing one means downloading a file, which I have not done without your approval. CI `rules` job is green on `edcb211e` (status-level only). Needs Java 21+ here, or a CI log/artifact I am allowed to read. |
| Authenticated application workflows | **Unavailable** | Needs Auth/Firestore emulators or seeded test tenants and test accounts; not available without the emulator and not to be run against production. |
| Schema verification | **Partly run** | Narrated-lessons, coding-platform and enrichment unit suites: 22 files, 214 tests pass (`vitest-schema-narrated.0a74a190.txt`), but the working tree contained Gemini's uncommitted edits, so this is not a clean-candidate result; repeat on the frozen SHA. Authored (Firestore) content not inspected. |
| Manual screen reader, physical devices | **Unavailable** | Requires a person with the assistive technology and real phones/tablets; I can run axe and keyboard checks only. |
| Real Safari | **Unavailable** | Windows machine; Playwright WebKit 27.2 is a proxy, not Safari. |
| Worker memory | **Partly measured** | `worker-memory-probe.mjs` reaches the sandbox worker through the browser CDP session: worker JS heap about 7–9 MB idle and unchanged while Python allocated 50, 200, 600 and 1,800 MB, because Python's memory is WebAssembly linear memory, which the JS heap counter does not include. WASM/process memory remains unmeasured. See finding P2A-062. |
| Performance and scalability | **Partly measured** | Boot/network measured earlier (Iteration 11–12); read-budget acceptance tests pass; Art/Phase-A bundle bytes, interaction timing and real school-network measurements not yet possible (no frozen candidate; the Ghana network profile is an owner/coordinator input). |
| Financial integrity workstream | **Separate, unchanged** | No privileged production query or adjustment was made; P2A-036 and the read-only P2A-039 assessment await owner approval. |

## 4. New findings (this iteration)
* **P2A-061 (Medium):** TurboWarp embed delegates `microphone; camera; midi`, has no sandbox, accepts any numeric project id, and the repository sets no CSP/frame-src/Permissions-Policy/X-Frame-Options.
* **P2A-062 (Medium):** the Python worker has no memory limit; a program allocated 1.8 GB in Chromium without being stopped. The only bounds are time and the browser; on a low-RAM school device this can freeze the tab or the machine. A fix needs a design (a bounded WebAssembly memory, or host-side process monitoring), so it is JOINT_REVIEW.
* **P2A-063 (Medium, OWNER_DECISION):** roadmap conflicts C1–C10 above (Grid Navigator omitted, Phase E beyond the approved boundary, extension approvals, trace sequencing, stale base table).
* P2A-021 evidence extended (still no imports of `blockly`, `react-blockly`, `p5`).

Registers: `PHASE2_DEFECT_REGISTER.csv` 63 findings, `CONSOLIDATED_DEFECT_REGISTER.csv` 121 rows.

## 5. Next
When Gemini freezes Phase A: run the framework (section 3 of the framework document) on that SHA, then ask for the second rater and a school-device bundle/timing run. Meanwhile I will not touch Gemini's files. Needs from you: approval to install Java for the emulator (or a CI artifact route), the NaCCA documents, and the owner's decision on C1/C2.
