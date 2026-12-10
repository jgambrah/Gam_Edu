# GAM EDU — Versioned Curriculum Verification Record (v1.1)

**Record Path:** `docs/curriculum/CURRICULUM_VERIFICATION_RECORD_V1.md`  
**Schema Version:** `curriculum-metadata/1.0`  
**Date:** 2026-12-10  
**Purpose:** Resolvable in-tree verification record for `REGISTERED_VERIFICATION_RECORDS` (`src/lib/narrated-lessons/curriculum-metadata.ts`, closing P2A-104 / P2A-109 / P2A-121).

> [!IMPORTANT]
> **Honest Verification Boundary:** Citations in this record establish **bibliographic source accuracy** (`citationVerificationStatus: "verified-against-source"`) against the owner-supplied official NaCCA PDFs below. **No alignment is teacher- or NaCCA-validated**, and educational coverage remains `provisional-pending-independent-review` unless explicitly signed off by an independent rater, a named teacher, and the owner.

---

## 1. Registered Authoritative Curriculum Sources (Owner-Supplied, Fingerprinted 2026-12-10)

| Ref ID | Exact Filename | Cover Title | Authority | Edition | Actual SHA-256 Digest | Actual Pages |
| :--- | :--- | :--- | :--- | :--- | :--- | :---: |
| `NACCA-JHS-COMP-2020-09` | `computing (1).pdf` | Computing Common Core Programme (CCP) Curriculum for JHS1 (B7) – JHS3 (B9) | NaCCA, Ministry of Education, Ghana | September 2020 (footer © 2021) | `4d157e4ed4acf74879a0b8f7378319221ee639f42ce0d3b5eb820029210253fe` | 95 |
| `NACCA-JHS-MATH-2020-09` | `mathematics-1.pdf` | Mathematics CCP Curriculum for JHS1 (B7) – JHS3 (B9) | NaCCA, Ministry of Education | September 2020 | `220a7c1d435ecb4d81bd90bd081c44038aeab3a28a5e9f888128a4b450ef4bd2` | 259 |
| `NACCA-SHS-MATH-2023-09` | `Mathematics-Curriculum.pdf` | Mathematics Curriculum for Secondary Education (SHS 1–3) | NaCCA / Ministry of Education / GES | September 2023 | `6c0b53dc3c8b58a0743e3c9883578291f2b01d6f6072e352014f30eb4c6c2cfa` | 385 |

*(Non-authoritative references — NEVER permitted inside `verifiedAlignments`: historical February 2020 B7–B10 draft `NACCA-JHS-COMP-DRAFT-2020-02` [`96332e14...`, 106 pp.] and supplementary manual `MOE-SHS-COMP-TM-Y1B1-2024` [`computing.pdf`, `223f140b...`, 128 pp. / 127 content pp.].)*

### Superseded registration — provenance unresolved (Historical Reconciliation Note)
The following digests and page counts were previously listed in v1.0 of this record and have been superseded by the owner-supplied authoritative fingerprints above:
- `NACCA-JHS-COMP-2020-09` (superseded): `39b036c6e3b306a8a35001d2761c009c00201f322f32f28e729842e90cf83e9f` / 127 pages
- `NACCA-JHS-MATH-2020-09` (superseded): `805419e66316e7e2824c668d218b50a7c733d38201247d678c4397023c69a2aa` / 145 pages
- `NACCA-SHS-MATH-2023-09` (superseded): `46f95f9f2e174926c4734d4d31f92a3b48272e6b920791c2544f08c23c2f4488` / 351 pages

*Provenance statement:* These superseded digests and page counts do not match any owner-supplied controlling file; their provenance is **unresolved** (origin not established). Specifically, the previous v1.0 registration listed **127 pages** for `NACCA-JHS-COMP-2020-09`; while 127 coincides with the number of text-bearing pages of the SHS Computing Teacher Manual (`computing.pdf`, SHA-256 `223f140b87ff2b53009eac39b305e051f24222efc44f4fdb4086f07f9a6da836`, which has **128 total PDF pages** with 127 text-bearing pages and page 128 blank), no assertion is made that the previous registration originated from that manual.

---

## 2. Verified Indicator Citations & Three-Tier Coverage Framework

All Art Studio projects preserve `status: "pending-verification"` on learner-facing cards (with no indicator codes shown) until independent acceptance and owner release. Coverage follows the three-tier model:
1. **Activity-level (`activity`):** Single project/lesson; multi-part indicators are classified `partial` or `prerequisite` (never overstated as `direct`).
2. **Module-level (`module`):** Combined evidence across a module's guided projects + conceptual checks + transfer challenges.
3. **Platform-level cumulative (`platform-cumulative`):** Cross-module progression across Art Studio, Python Academy, Logic Lab, Grid Navigator, and Coding Club (planning roadmap, not claimed as demonstrated competency without module evidence).

| Indicator Code | Source Ref | Doc Page | PDF Page | Activity Coverage & Band Classification | Citation Status | Coverage Status |
| :--- | :--- | :--- | :--- | :--- | :--- | :--- |
| `B7.4.2.1.1` | `NACCA-JHS-COMP-2020-09` | `p.21` | `pdf p.50` | **`partial` (JHS P4–P6)**; **`prerequisite` (Primary P1–P3)** (sequence & counted iteration; omits flowchart symbols & selection) | `verified-against-source` | `provisional-pending-independent-review` |
| `B8.4.2.1.2` | `NACCA-JHS-COMP-2020-09` | `p.37` | `pdf p.66` | **`partial` (JHS P4–P6)**; **`prerequisite` (SHS P7–P9)** (sequence & iteration; omits selection & variable/constant distinction) | `verified-against-source` | `provisional-pending-independent-review` |
| `B7.2.1.1.4` | `NACCA-JHS-MATH-2020-09` | `p.31` | `pdf p.61` | **`partial` (JHS P5)** (locating points only; no table of values or graphs) | `verified-against-source` | `provisional-pending-independent-review` |
| `B7.3.3.1.3` | `NACCA-JHS-MATH-2020-09` | `p.75` | `pdf p.105` | **`partial` (JHS P6)** (horizontal translation; no vector notation) | `verified-against-source` | `provisional-pending-independent-review` |
| `2.3.1.CS.1 / 2.3.1.LI.3` | `NACCA-SHS-MATH-2023-09` | `p.221` | `pdf p.223` | **`partial` (SHS P7 & P9)** (constructs rotational symmetry about the origin; image of a point not assessed) | `verified-against-source` | `provisional-pending-independent-review` |

*Removed unsupported Art Studio SHS alignment (C4/C5/P2A-124):* `1.3.1.CS.1 / 1.3.1.LI.3` (located at `doc p.93 / pdf p.95` in `Mathematics-Curriculum.pdf` — exterior angle theorem of a triangle) has been **removed** from all Art Studio alignment claims because the theorem is neither taught nor assessed by the Phase A projects. It remains registered in `REGISTERED_INDICATORS` (`src/lib/narrated-lessons/curriculum-metadata.ts`) as a verified official curriculum citation available for future lessons that genuinely teach and assess it.

*(Companion matrix: `docs/ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md`; reference register: `docs/CURRICULUM_REFERENCE_REGISTER.md`.)*
