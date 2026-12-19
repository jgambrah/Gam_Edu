# Application-wide credit transaction integrity — separate workstream (opened R5, baseline 8e9cc670)

Scope: every place that spends a school's AI credits. Not part of R5 remediation except where an immediate demonstrated risk exists. No duplicate credit system: the ledger in `src/lib/credits-server.ts` (`chargeCreditsOnce` / `markChargeCompleted` / `refundChargeOnce` / `refundStaleCharges`, `credit_ledger` write:false in rules) is the target.

## 1. Existing mechanisms (verified by reading and by `src/lib/credits-integrity.independent.test.ts`, 24 tests passing)
| Mechanism | Properties verified |
|---|---|
| `spendSchoolCredits` (atomic transaction, legacy) | Atomic debit; no ledger entry, no operation id, no replay protection. |
| `refundSchoolCredits` (legacy) | **Blind increment**: refunds without any charge and repeatedly (tested: two calls return 10 credits for nothing). |
| `checkAndSpendCredits` | Authenticates (`requireSchoolMember`), bounds amount (0 < x ≤ 500); otherwise legacy semantics. |
| Ledger: `chargeCreditsOnce` + `chargeCreditsIdempotent` | Key = `uid_requestId_step`; one debit per key even with 10 concurrent callers; replay after success/refund is refused (AI is not re-run); other-school members refused; never overspends under contention (balance 5, ten 2-credit requests → exactly two succeed); refund amount comes from the ledger entry; concurrent refunds return credits once; completion vs refund races resolve to exactly one winner (100 trials). |
| Game Zone `generateTriviaQuiz` / `generateDetectiveCase` / `generateDebateTopic` (R5 migration) | Ledger charge → AI → structural validation → `markChargeCompleted`, any failure → `refundChargeOnce`; trivia now requires 5 valid questions else full refund (tested for 4/1, 3/2, 0/5, 0/0, null, throw, malformed). |

The test mock implements optimistic concurrency with call-time read snapshots; a sanity test asserts conflicts actually occur, so the concurrency tests cannot pass vacuously. (The developer's `credits-server.test.ts` uses a sequential mock that cannot expose lost updates; its "concurrent-style double refund" awaits sequentially.)

## 2. Residual risks in the migrated flow (P2A-036 not yet closable)
1. **Stale-charge recovery has no caller.** `refundStaleCharges` is referenced only by tests and docs. A server crash or timeout between charge and completion leaves the charge permanently held, and the same `requestId` cannot be retried ("already processed"). Needs a scheduled server job (owner decision: infrastructure).
2. **Duplicate logical requests with different ids.** Game Zone creates a new `crypto.randomUUID()` per click; the UI disables the button with `isGenerating`, which is the only protection against a double click producing two charges and two quizzes (tested and documented as a limitation). A per-click UUID is a retry token, not a logical-request lock.
3. **Lost result.** If the server completes the AI job but the response is lost, the retry is refused and credits are not returned automatically (`includeCompleted` manual refund exists; no operator path was found).
4. `markChargeCompleted` failures are swallowed; the entry stays `charged` and would later be refunded by the sweep although the user received a result (loss to the platform, not the school). Low.
5. The client-supplied `requestId` is optional on the server: `chargeCreditsIdempotent` falls back to the legacy charge when it is absent (other callers). Think-tank always generates one server-side if missing.

## 3. Caller inventory (grep at 8e9cc670; 63 legacy charge call sites in 28 files, 3 ledger sites in 2 files, 2 blind refunds)
| Group | Files (call sites) | Mechanism | Failure refund | Exposure / notes | Priority |
|---|---|---|---|---|---|
| Senior/Junior AI flows | `ai/flows/junior-actions.ts` (12 legacy + 2 ledger), `app/dashboard/junior-actions.ts` (14 legacy, appears to be an older duplicate of the flows file: confirm which is imported) | `checkAndSpendCredits` | none | 1–5 credits per call; failures lose credits; duplicate file doubles the surface | 1 |
| Insights | `app/actions/insights-ai.ts` (7 sites, 1–5 credits), `report-ai.ts`, `science-ai.ts`, `chat-ai.ts` | legacy | none | per-call loss on AI failure | 2 |
| Lesson/Assessment generators | `generate-ela-lesson`, `generate-math-lesson`, `generate-science-lesson` (3 each), `generate-reading-passage-flow`, `generate-writing-challenge-flow`, `evaluate-reading-submission`, `evaluate-writing-submission` (5 each) | legacy | none | 3–5 credits | 2 |
| Quiz / timetable | `generate-quiz-flow.ts:84`, `generate-timetable-flow.ts:140` | legacy + **blind refund** | blind increment | refund not tied to a charge; repeatable if called twice | 1 |
| High-cost | `learning-analytics.ts` (10), `reconciliation-flow.ts` (25) | legacy | none | highest per-call cost | 1 |
| Tutor/debate/logic lab | `ai-tutor-flow`, `debate-flow` (2), `logic-lab-actions` (3), `senior-actions` (spend + 1) | legacy / `spendSchoolCredits` | none | 1–2 credits | 3 |
| **Client-orchestrated charging** | `academics/analytics/page.tsx:366`, `academics/learning-materials/page.tsx:208`, `admissions/page.tsx:505`, `lesson-planning/lesson-plan-form.tsx:91`, `ai-problem-generator.tsx:59`, `components/ai-chat.tsx:50`, `live-classroom/services/saas.ts:40` | client calls the charge server action, then a separate AI action | none | charge is separate from the work: either a double charge (see below) or an uncharged AI endpoint if the flow does not charge itself | **1** |
| API | `app/api/v1/ai/deduct/route.ts` (spends a caller-chosen `credits` amount up to 500; authenticated: internal key or school member) | `spendSchoolCredits` | none | an authenticated school member can spend any amount up to 500 per call from their own school's balance; no feature/price binding | 2 |

### Verified double charge — new finding P2A-039 (Medium, financial)
`academics/analytics/page.tsx:366` charges 10 credits (`checkAndSpendCredits`) and then calls `generateLearningInsights`, which charges 10 again at `learning-analytics.ts:36` (the in-code comment says the client check was meant to precede a server "double-check", but the server check also spends). One analysis therefore costs 20 credits, with no refund on failure. Found by reading both call sites; not executed. The other six client-orchestrated sites need the same per-site check (one extra charge vs an uncharged AI endpoint).

## 4. Proposed migration order (no migration in R5)
1. Fix P2A-039 and audit the six other client-orchestrated sites (move the charge into the server flow, one charge).
2. Replace blind refunds (`generate-quiz-flow`, `generate-timetable-flow`) and migrate the high-cost flows (`reconciliation-flow` 25, `learning-analytics` 10) to ledger + refund-on-failure.
3. Migrate the Junior flows (and delete or reconcile the duplicate `app/dashboard/junior-actions.ts`).
4. Insights / generators / tutor flows via a shared wrapper (the `withLedgerCredits` pattern from think-tank, exported from a server-only module rather than copied).
5. Add the scheduled `refundStaleCharges` job; add an operator path for manual `includeCompleted` refunds with audit logging.
6. Tighten `/api/v1/ai/deduct` (bind amount to `feature`, require an operation key).
Each step needs: duplicate/concurrent/refund/authorisation tests like `credits-integrity.independent.test.ts`, run on the exact merged SHA.
