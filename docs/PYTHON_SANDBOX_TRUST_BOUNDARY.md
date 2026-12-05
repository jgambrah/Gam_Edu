# Python Sandbox Security & Trust Boundary Architecture

**Applies to:** `src/lib/python-runner.ts`, `src/components/coding-platform/CodingPilotChallengesPanel.tsx`, `src/components/narrated-lessons/InlineCodePlayground.tsx`, `src/app/dashboard/coding-club/*`  
**Audit References:** `P2A-008`, `P2A-009`, `P2A-010`, `P2A-023`, `P2A-029`, `P2A-033`, `V6/V7`

## 1. Isolation & Channel Integrity Guarantees

1. **Opaque Origin & Restrictive CSP:** Pyodide executes inside a `<iframe sandbox="allow-scripts">` (never `allow-same-origin`) with `default-src 'none'` and `connect-src https://cdn.jsdelivr.net/pyodide/`. Learner code cannot read cookies, Firebase Auth IndexedDB, localStorage, or call same-origin APIs.
2. **Private `MessageChannel` Separation (`P2A-009`):** The iframe and worker communicate exclusively over a transferred `MessageChannel` port stored inside a private IIFE closure. `w.onmessage` is never attached, so `js.postMessage(...)` is ignored. Every session carries a 128-bit `sessionToken` and every run carries a 128-bit `runToken`.
3. **Cross-Run JS-Realm Isolation (`P2A-033`):**
   - All worker intrinsics (`MessagePort.prototype.postMessage`, `Object.create`, `Object.keys`, `Object.defineProperty`, `Array.prototype.join`, `Array.prototype.push`, `String.prototype.split`, `String.prototype.trimEnd`, `String.prototype.match`, `RegExp.prototype.test`, `JSON.stringify`) are captured inside the worker closure before Pyodide loads.
   - `sendPriv()` constructs null-prototype objects via `Object.create(null)` + `Object.defineProperty`, preventing `Object.prototype.sessionToken` setter leaks.
   - An irremovable CPython `sys.addaudithook` sets a private closure flag `_jsAccessed = true` whenever any Python code imports `js` or `pyodide` (even if the learner deletes `sys.modules['js']` or restores modified JS prototypes). On any tainted run, the host immediately destroys and recycles the sandbox iframe so the next run always starts in a 100% fresh worker.
4. **Bounded Serialized Queue (`P2A-029`):** Runs execute single-flight through a FIFO queue (`MAX_QUEUED_RUNS = 20`). Timeouts and cancellations destroy only the active run's sandbox and automatically boot a fresh sandbox for queued runs.

## 2. Explicit Trust Boundary for `passed` (`V6` / `V7`)

- **Why `V6` & `V7` are inherent to client-side in-namespace validation:** When an exercise passes a Python `validation` expression executed inside the learner's namespace, learner code can define objects with custom `__eq__` or override `builtins` (`V6`, `V7`).
- **Mandatory Product Policy:**
  - All browser-executed Python `passed` and stdout-comparison results are **formative practice feedback ONLY**.
  - **Zero** consumers in `src/` award official grades, certificates, academic progression, financial rewards, or verified XP from `runPython().passed`.
  - **`P2A-038` Disclosure:** `python-academy` and `logic-lab` record self-paced completion markers in `student_progress` strictly as **formative practice progress** for learner convenience; these browser-written markers must never be treated as authoritative academic grades, official mastery, certificates, or financial/XP rewards.
  - Consequential Python assessment in future phases must execute on a dedicated server-side isolated grader (out of scope for Step 5H foundation).
- **Initialization vs Learner Error Distinction:** Network/CDN boot failures (`Python could not start...`) and package-load timeouts (`Python took too long to load packages...`) are surfaced as runtime infrastructure errors with `passed: null`, never as learner programming mistakes.
- **Application-Wide Credit Ledger Follow-Up (`P2A-036` Roadmap):** `src/ai/flows/think-tank.ts` now uses the atomic, idempotent ledger (`chargeCreditsIdempotent` + `markChargeCompleted` + `refundChargeOnce`). Migrating the ~30 remaining legacy `checkAndSpendCredits` callers outside Step 5H is tracked as a separate application-wide credit-integrity workstream.
