# GAM EDU — Versioned Curriculum Verification Record (v1.0)

**Record Path:** `docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md`  
**Schema Version:** `curriculum-metadata/1.0`  
**Date:** 2026-12-09  
**Purpose:** Resolvable in-tree verification record for `REGISTERED_VERIFICATION_RECORDS` (`src/lib/narrated-lessons/curriculum-metadata.ts`, closing P2A-104).

> [!IMPORTANT]
> **Honest Verification Boundary:** This record certifies **source-citation accuracy** (`citationVerificationStatus: "verified-against-source"`) against the owner-supplied official NaCCA PDFs below. It does **not** claim independent educational-board certification or teacher/learner sign-off; educational coverage remains `provisional-pending-independent-review` unless explicitly signed off by an independent rater and the owner.

---

## 1. Registered Authoritative Curriculum Sources

| Ref ID | Authority & Title | Edition | SHA-256 Digest | Pages |
| :--- | :--- | :--- | :--- | :---: |
| `NACCA-JHS-COMP-2020-09` | NaCCA Computing Curriculum for B7–B10 (Common Core Programme) | September 2020 | `39b036c6e3b306a8a35001d2761c009c00201f322f32f28e729842e90cf83e9f` | 127 |
| `NACCA-JHS-MATH-2020-09` | NaCCA Mathematics Curriculum for B7–B10 (Common Core Programme) | September 2020 | `805419e66316e7e2824c668d218b50a7c733d38201247d678c4397023c69a2aa` | 145 |
| `NACCA-SHS-MATH-2023-09` | NaCCA Mathematics Curriculum for Senior High Schools (Year 1–3) | September 2023 | `46f95f9f2e174926c4734d4d31f92a3b48272e6b920791c2544f08c23c2f4488` | 351 |

*(Non-authoritative references — NEVER permitted inside `verifiedAlignments`: historical draft `NACCA-JHS-COMP-DRAFT-2020-02` and supplementary manual `MOE-SHS-COMP-TM-Y1B1-2024`.)*

---

## 2. Verified Indicator Citations & Three-Tier Coverage Framework

All Art Studio projects preserve `status: "pending-verification"` on learner-facing cards until independent acceptance and owner release. Coverage follows the three-tier model:
1. **Activity-level (`activity`):** Single project/lesson; multi-part indicators are classified `partial` or `foundational-readiness` (never overstated as `direct`).
2. **Module-level (`module`):** Combined evidence across a module's guided projects + conceptual checks + transfer challenges.
3. **Platform-level cumulative (`platform-cumulative`):** Cross-module progression across Art Studio, Python Academy, Logic Lab, Grid Navigator, and Coding Club (planning roadmap, not claimed as demonstrated competency without module evidence).

| Indicator Code | Source Ref | Doc Page | PDF Page | Activity Coverage | Citation Status | Coverage Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `B7.4.2.1.1` | `NACCA-JHS-COMP-2020-09` | `p.21` | `pdf p.50` | `partial` (sequence & counted iteration; omits flowchart symbols & selection) | `verified-against-source` | `provisional-pending-independent-review` |
| `B8.4.2.1.2` | `NACCA-JHS-COMP-2020-09` | `p.37` | `pdf p.66` | `partial` (sequence & iteration; omits selection & variable/constant distinction) | `verified-against-source` | `provisional-pending-independent-review` |
| `B7.2.1.1.4` | `NACCA-JHS-MATH-2020-09` | `p.65` | `pdf p.95` | `partial` (coordinate plotting; omits tables/linear graphs) | `verified-against-source` | `provisional-pending-independent-review` |
| `B7.3.3.1.3` | `NACCA-JHS-MATH-2020-09` | `p.75` | `pdf p.105` | `partial` (horizontal translation; omits formal column-vector notation) | `verified-against-source` | `provisional-pending-independent-review` |
| `1.3.1.CS.1 / 1.3.1.LI.3` | `NACCA-SHS-MATH-2023-09` | `p.81` | `pdf p.83` | `foundational-readiness` (exterior-angle construction; omits formal proof) | `verified-against-source` | `provisional-pending-independent-review` |
| `2.3.1.CS.1 / 2.3.1.LI.3` | `NACCA-SHS-MATH-2023-09` | `p.221` | `pdf p.223` | `partial` (origin-centred rotational symmetry; omits arbitrary-centre image mapping) | `verified-against-source` | `provisional-pending-independent-review` |

*(Companion matrix: `docs/ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md`; reference register: `docs/CURRICULUM_REFERENCE_REGISTER.md`.)*
