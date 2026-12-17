# Controlled History-Preserving Integration Plan Against `fixed-version` (`deb40ed8`)

- **Author:** Gemini (Primary Developer)
- **Date:** 2026-12-17
- **New Accepted School Management Baseline:** `origin/fixed-version` (`deb40ed8b6e087a9068fc6844ae485df82973bef`)
- **Prior Baseline:** `29d3a7e7454306f3f1bf8a8ca1f888b6fc8d90d1`

---

## 1. Impact Assessment of the 4 Intervening Commits (`29d3a7e7..deb40ed8`)

| Commit | Summary | Files Touched | Overlap with Student Enrichment? | Overlap with D-053 (`82c42f41`)? |
|---|---|---|---|---|
| `1b63f043` | `feat(sms)`: live SMS credit balance & autofill-proof secret key protection | `src/app/actions/sms.ts`, `school-profile/page.tsx`, `communication/sms/page.tsx`, `school-secrets.ts`, `sms-balance.ts`, `sms-balance-and-secrets.test.ts` | **None** | **None** (no rules or finance collections touched) |
| `3bc6f05f` | `feat(report-cards)`: Class Teacher & Headmaster/Headmistress names below signatures | `school-profile/page.tsx`, `ReportCardTemplate.tsx`, `report-card-manager.tsx`, `signing/page.tsx` | **None** | **None** |
| `0ab24f81` | `feat(school-profile)`: Head of School official signature upload & preview card | `school-profile/page.tsx` | **None** | **None** |
| `deb40ed8` | `feat(signatures)`: strip grey/white paper backgrounds to transparent ink | `school-profile/page.tsx`, `signature-cleanup.ts`, `signature-cleanup.test.ts`, `staff-signature.ts` | **None** | **None** |

**Conclusion:** All four commits are strictly isolated to SMS configuration, school profile signatures, and report-card signature display. Both future integrations onto `deb40ed8` will merge **with zero file conflicts** and zero disruption to school-management functionality.

---

## 2. Two-Track Integration Sequence (Strict Separation Preserved)

### Track A — Controlled Student Enrichment Foundation Successor (NO D-053!)
- **Precondition:** Claude's C-05 independent acceptance of D-031 (`fix/d031-geometry-learner-completeness`) alongside already-accepted D-058 (`7f59e6cd`).
- **Branch Name:** `integration/foundation-successor-on-deb40ed8`
- **History-Preserving Merge Order:**
  1. Start from `9c6ef790` (preserving complete Phase A integration history — never re-do Phase A merge from scratch).
  2. Merge `origin/fixed-version` (`deb40ed8`) — clean fast-merge of the 4 school-management commits.
  3. Merge ONLY independently accepted `fix/d031-geometry-learner-completeness` and `fix/d058-physics-touch-targets`.
  4. **Explicitly EXCLUDE `fix/d053-least-privilege-finance-remediation`** (`82c42f41`).
  5. Preserve Art Studio v1.9, Authoring Kit v2.9 (`14cbb7ae...`), `NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` unset, and all `productionVersion` gates.
  6. Run complete verification suite + `workflow_dispatch` on the exact successor SHA so **all 7 CI jobs (including `e2e-academics-app-emulator`)** execute and pass.

### Track B — Separate D-053 Security Successor (NO Student Enrichment!)
- **Precondition:** Claude's Java 21 LTS setup & independent emulator verification (`npm run test:rules` + synthetic finance/procurement/payroll/inventory/shop/Paystack workflow checks) on `fix/d053-least-privilege-finance-remediation` (`82c42f41`).
- **Merge Order:** Merge `origin/fixed-version` (`deb40ed8`) into an isolated D-053 security successor branch, re-verify `diff -q firestore.rules src/firestore.rules`, full emulator rules suite, and `sms-balance-and-secrets.test.ts` + `signature-cleanup.test.ts`.
- **Deployment Gate:** No production rules/index deployment, no production `schoolId` assessment run, no `fixed-version` merge without separate explicit owner approval.
