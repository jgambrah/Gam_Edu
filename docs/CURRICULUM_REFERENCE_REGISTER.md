# GAM EDU — Versioned Curriculum Reference Register (`v1.0.0`)

**Purpose:** Authoritative source-of-truth registry for all curriculum documents, drafts, supplementary teaching manuals, and pending syllabuses referenced by GAM EDU Student Enrichment modules and Narrated Lessons.  
**Governance Rule:** No lesson, project, or authoring document may cite a curriculum indicator code unless that code is verified verbatim against an **Authoritative Curriculum** entry in this register (with dual page citations: printed document page `doc p.X` and PDF page `pdf p.Y`). Original copyrighted curriculum PDFs are **never** committed to the public repository.

---

## 1. Supplied Documents — Versioned Reference Register

| Ref ID | Document Title (Verbatim) | Issuing Body | Edition / Date | Scope | Authority Classification | Pages | SHA-256 Digest | Usage Policy in GAM EDU |
|---|---|---|---|---|---|---:|---|---|
| **`NACCA-JHS-COMP-2020-09`** | *Computing — Common Core Programme (CCP) Curriculum for JHS1 (B7) – JHS3 (B9)* | NaCCA, Ministry of Education, Republic of Ghana | **September, 2020** (© 2020/2021) | Basic 7–9 (JHS 1–3) Computing | **Authoritative Curriculum (Primary)** | 95 | `4d157e4ed4acf74879a0b8f7378319221ee639f42ce0d3b5eb820029210253fe` | **Primary authoritative source** for all JHS Computing alignments (172 unique B7–B9 codes verified). |
| **`NACCA-JHS-MATH-2020-09`** | *Mathematics — Common Core Programme (CCP) Curriculum for JHS1 (B7) – JHS3 (B9)* | NaCCA, Ministry of Education, Republic of Ghana | **September, 2020** | Basic 7–9 (JHS 1–3) Mathematics | **Authoritative Curriculum (Primary)** | 259 | `220a7c1d435ecb4d81bd90bd081c44038aeab3a28a5e9f888128a4b450ef4bd2` | **Primary authoritative source** for all JHS Mathematics alignments (216 unique B7–B9 codes verified). |
| **`NACCA-SHS-MATH-2023-09`** | *Mathematics — Curriculum for Secondary Education (SHS 1 – 3)* | NaCCA, Ministry of Education, Republic of Ghana | **September, 2023** (© 2023; PDF produced Sep 2024) | SHS 1–3 Mathematics | **Authoritative Curriculum (Secondary)** | 385 | `6c0b53dc3c8b58a0743e3c9883578291f2b01d6f6072e352014f30eb4c6c2cfa` | **Authoritative source** for SHS Mathematics alignments (186 coded CS/LI/LO items verified). *Note: Always cite `CS` + `LI` together because `LI.n` numbering restarts under sibling `CS` blocks (e.g., `1.1.1.CS.1` vs `1.1.1.CS.2`).* |
| **`NACCA-JHS-COMP-DRAFT-2020-02`** | *Computing — Common Core Programme Curriculum (Basic 7 – 10)* | Ghana Education Service / NaCCA, Ministry of Education | **February, 2020** (Draft) | Basic 7–10 (Superseded CCP Draft) | **Historical Draft Reference Only** | 106 | `96332e1468768dc986df9bce0abba98e9a826b93c74c8d255f7c16c2cf56e95d` | **Superseded — DO NOT cite for live alignment.** Retained solely to audit historical code drift (49 `B10.*` codes were removed when the final Sep 2020 edition scoped CCP to B7–B9). |
| **`MOE-SHS-COMP-TM-Y1B1-2024`** | *Computing — Teacher Manual, Year One – Book One* | Ministry of Education / NaCCA, Republic of Ghana | **© 2024** | SHS Year 1, Book 1 ONLY | **Supplementary Teaching Manual** | 128 | `223f140b87ff2b53009eac39b305e051f24222efc44f4fdb4086f07f9a6da836` | **Supplementary reference ONLY — NOT a complete SHS Computing curriculum.** Covers only **Strand 1: Computer Architecture & Organisation** (Sections 1–3: Data Storage & Manipulation `1.1.1.LI.1`–`LI.4`, Hardware & Software `1.1.2.LI.1`–`LI.2`, Data Communication & Network Systems `1.1.3.LI.1`–`LI.3`). Does **not** contain Computational Thinking / Programming / Algorithms (deferred to Book 2 / Years 2–3). *(Document erratum noted on PDF p.3 header: prints "ART & DESIGN FOUNDATION TEACHERS MANUAL" in copyright masthead while body is Computing Year One Book One.)* |

---

## 2. Pending / Unsupplied Syllabuses (Explicitly Untracked for Live Code Claims)

Until the owner supplies these official documents, GAM EDU **must not** invent or claim indicator codes from them. Projects targeting these tiers must use `status: "pending-source-verification"` for those frameworks (while optionally recording verified vertical-progression links to supplied JHS/SHS indicators clearly labeled `Foundational-Readiness`).

| Pending Ref ID | Framework / Level | Status | Impact on GAM EDU Modules |
|---|---|---|---|
| `NACCA-PRI-MATH-PENDING` | NaCCA Primary Mathematics (Basic 1–6) | **Not Yet Supplied** | Primary-tier Art Studio projects (`art-primary-*`) cannot claim Primary `B4–B6` indicator codes yet; linked only as `Foundational-Readiness` toward verified `B7` indicators. |
| `NACCA-PRI-COMP-PENDING` | NaCCA Primary Computing (Basic 4–6) | **Not Yet Supplied** | Primary-tier Art Studio / Coding Club projects cannot claim Primary Computing `B4–B6` codes yet. |
| `NACCA-SHS-COMP-CURR-PENDING` | Official NaCCA SHS 1–3 Computing Curriculum (and Teacher Manuals Y1B2, Y2, Y3) | **Not Yet Supplied** | Advanced Art Studio, Python Academy, and Logic Lab cannot claim SHS Computing programming/algorithm codes yet (only `MOE-SHS-COMP-TM-Y1B1-2024` hardware/data-representation supplementary notes apply). |
| `CAMBRIDGE-0478-PENDING` | Cambridge IGCSE Computer Science (0478) Syllabus | **Not Yet Supplied** | Coding Club / Python Academy / Art Studio Cambridge alignment remains `pending-source-verification` (distinct from syntax compatibility in `docs/CAMBRIDGE_PSEUDOCODE_COMPATIBILITY.md`). |
| `CAMBRIDGE-9618-PENDING` | Cambridge International AS & A Level Computer Science (9618) Syllabus | **Not Yet Supplied** | Advanced tier Cambridge 9618 alignment remains `pending-source-verification`. |
| `CAMBRIDGE-0580-PENDING` | Cambridge IGCSE Mathematics (0580) & Primary/Lower Secondary (0096 / 0862) | **Not Yet Supplied** | Cambridge Mathematics indicator citations remain `pending-source-verification`. |

---

## 3. Authoritative Coverage Classification Taxonomy

Every alignment row across GAM EDU matrices, authoring kits, and lesson metadata MUST use one of these five exact classifications:

| Classification | Code Key | Definition & Governance Standard |
|---|---|---|
| **Direct Coverage** | `direct` | The activity directly teaches, exercises, and deterministically (or explicitly via rubric) assesses the core skill stated in the verified indicator. |
| **Partial Coverage** | `partial` | The activity exercises a meaningful subset or visual/computational facet of the indicator, but omits required sub-skills (e.g., plots vertices on axes without generalising to reflection lines or translation vector notation). Must state the exact gap. |
| **Foundational Readiness** | `foundational-readiness` | The activity targets an earlier grade band (e.g., Primary B4–B6) and builds concrete prerequisite intuition for a verified higher-band indicator (e.g., `B7.*`), without claiming to satisfy that higher-band indicator on its own. |
| **Beyond-Curriculum Enrichment** | `beyond-curriculum-enrichment` | The concept or extension goes beyond the supplied NaCCA required indicators (e.g., coprime star-polygon theorem $\gcd(n,k)=1$, nested-loop algorithmic complexity `outer × inner`, turtle-to-Python live transpilation). **Valuable and encouraged**, provided it is explicitly labelled as enrichment rather than required syllabus content. |
| **Pending Source Verification** | `pending-source-verification` | Targets a syllabus not yet supplied in Section 1 (e.g., Primary B4–B6, SHS Computing Programming, Cambridge 0478/9618). Zero indicator codes may be listed under this status. |

---

## 4. Citation & Verification Standards

1. **Dual Page Citation:** Every verified indicator citation MUST include both the printed document page (`doc p.X`) and the 1-based PDF file page (`pdf p.Y`) so reviewers can verify in either printed or digital readers.
2. **SHS Code Disambiguation:** Because `NACCA-SHS-MATH-2023-09` restarts `LI.1, LI.2, ...` under each `CS` within the same sub-strand (for example, `1.1.1.LI.3` appears under `1.1.1.CS.1` on `doc p.31 / pdf p.33` for real-number properties AND under `1.1.1.CS.2` on `doc p.35 / pdf p.37` for three-set De Morgan's Law), SHS citations MUST pair `CS` + `LI` (e.g., `1.1.1.CS.2 / 1.1.1.LI.3`).
3. **Draft Isolation:** `NACCA-JHS-COMP-DRAFT-2020-02` is **never** cited as an alignment target. Where historical code drift is relevant (e.g., `B10` removal), note it only in audit footnotes.
4. **Copyright Protection:** Never copy full curriculum pages, tables, or binary PDFs into the public repository. Store only concise indicator codes, short descriptive summaries, and page references.
