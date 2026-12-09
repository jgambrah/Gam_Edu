# Cost-control addendum — Claude interim independent review (read-only, repository evidence only)

Date 2026-12-09. Status: INTERIM. Gemini's deployment/cost proposal has not yet been supplied; this is a baseline against which it will be reviewed. No Vercel setting, billing or deployment was touched or inspected (Vercel dashboard access is not available to the auditor); nothing here is a measured cost.

## Repository facts (measured from the tree)
- No `vercel.json`, no `.vercelignore`, no `ignoreCommand` in `next.config.*` or `package.json`. Branch-deployment behaviour therefore comes entirely from the Vercel project's Git settings, which the auditor cannot see. If those are default, every pushed branch (including audit, corrective and documentation branches such as `audit/phaseA-final-reassessment`) can trigger a preview build. UNVERIFIED: the owner must confirm in the Vercel project settings.
- GitHub Actions: `foundation-verification.yml` runs on push to `fixed-version` and `student-enrichment-step5h-art-coding-foundation`, on PRs to `fixed-version`, and on manual dispatch; the adversarial job is limited to the foundation branch or dispatch. Actions minutes are separate from the Vercel credit.
- Art Studio (`ArtCodingStudio.tsx`, `turtle-engine.ts`, `pilot-projects.ts`): client-only. No `fetch`, `/api/`, Firestore read/write or `onSnapshot` calls found in the component; grading, conceptual checks and transfer run in the browser. Phase A therefore adds no server invocations or database operations. Mastery state is in memory/session only (no persistence cost, but also no cross-session progress: a product decision, not a cost defect).
- Python runner: Pyodide is loaded from `cdn.jsdelivr.net` (not Vercel bandwidth), in an opaque-origin iframe/worker; heavy libraries load lazily (NumPy, Matplotlib on demand; pygame/pygal/education shims compiled only when imported). This is already the "build big, load small" pattern. Cost trade-off: every run recycles the worker (Checkpoint C), costing client CPU/time, not cloud spend.
- The curriculum-package JSON (`docs/art-studio-phase-a-package.json`, ~100 KB) is documentation/authoring-kit data referenced by no runtime code, so it is not shipped to learners.

## Review criteria for Gemini's proposal (to apply when received)
1. Policy must keep production promotion manual and not alter the live production project, billing or spending thresholds.
2. Preview suppression must be narrow (for example an `ignoreCommand` that skips builds for `audit/*`, `phase-a/*`, docs-only and `maint/*` branches while still building `fixed-version` and branches the owner names), and must not skip builds for changes touching `src/`, `public/`, `next.config.*` or `package.json` on any branch the owner needs to preview.
3. It must not weaken CI (Foundation verification, rules tests, Python sandbox E2E, adversarial gate) or tenant isolation; suppressing Vercel previews must not remove the GitHub Actions evidence.
4. Any change must be testable without a deployment (dry-run the ignore script locally with `git diff --name-only`).
5. Cost drivers must be labelled measured vs potential; Vercel usage figures must come from the owner's dashboard, not inference.

## Safe reuse opportunities (potential, not measured)
- Keep Art Studio and Python grading client-side; avoid adding server grading.
- Generate the second-rater/export packages once in CI or locally (already script-generated) rather than at request time.
- Serve Pyodide from the pinned CDN version (already) and keep lazy library loading; consider a one-time warm standby only where the owner approves the memory trade-off (Checkpoint C).
- Run the heavy audit/browser workloads locally or in Actions, never as Vercel builds.

No security, tenant-isolation, production-availability or educational conflict found in the existing Phase A features with respect to cost. Verdict on Gemini's proposal: PENDING.
