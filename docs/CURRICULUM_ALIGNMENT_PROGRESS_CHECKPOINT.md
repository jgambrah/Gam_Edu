# GAM EDU — Curriculum Alignment Foundation Progress Checkpoint

**Branch:** `docs/curriculum-alignment-foundation`  
**Base Frozen Candidate SHA:** `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2`  
**Worktree Path:** Isolated Git worktree outside the main checkout (main working tree, `src/lib/narrated-lessons/pronunciation.ts`, and `UniERP/` remain untouched).  
**Policy State:** Student Enrichment remains **Under Construction** (`NEXT_PUBLIC_STUDENT_ENRICHMENT_RELEASED` not set). No Phase B implementation commenced. No merge into `fixed-version`, deployment, seeding, publication, or promotion. Claude's independent evidence and scoring sheets remain untouched.

---

## 1. Programmatic PDF Extraction Inventory (Local Scratch Only — Not Committed)

All five supplied PDFs were processed incrementally via `pdfjs-dist` into local scratch JSON caches (`scratch/pdf-extracted/*.json`). Original copyrighted PDFs are **never** committed to Git.

| Ref ID | Original Filename | Pages | SHA-256 (prefix) | Extraction Status | Authority Tier |
|---|---|---:|---|---|---|
| `NACCA-JHS-COMP-2020-09` | `computing_(1).pdf` | 95 | `4d157e4ed4ac` | Extracted & verified (172 unique B7–B9 codes) | **Authoritative Curriculum (Primary)** |
| `NACCA-JHS-MATH-2020-09` | `mathematics-1.pdf` | 259 | `220a7c1d435e` | Extracted & verified (216 unique B7–B9 codes) | **Authoritative Curriculum (Primary)** |
| `NACCA-SHS-MATH-2023-09` | `Mathematics-Curriculum.pdf` | 385 | `6c0b53dc3c8b` | Extracted & verified (186 coded CS/LI/LO items) | **Authoritative Curriculum (Secondary)** |
| `NACCA-JHS-COMP-DRAFT-2020-02` | `computing-curriculumb7-b10_draft.pdf` | 106 | `96332e146876` | Extracted & diffed (201 codes; 49 B10 codes removed in Sep 2020) | **Historical Draft Reference Only** |
| `MOE-SHS-COMP-TM-Y1B1-2024` | `Computing.pdf` | 128 | `223f140b87ff` | Extracted & verified (Strand 1 Sections 1–3 only) | **Supplementary Teaching Manual** |

---

## 2. Deliverable Checklist

- [x] Isolated Git worktree created from `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2` on `docs/curriculum-alignment-foundation`
- [x] Incremental PDF extraction and page-level indicator verification completed
- [x] `docs/CURRICULUM_ALIGNMENT_PROGRESS_CHECKPOINT.md` created
- [x] `docs/CURRICULUM_REFERENCE_REGISTER.md` (Versioned Curriculum Reference Register)
- [x] `docs/ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md` (9-project matrix + 7 partial-coverage interactive opportunities)
- [x] `docs/CURRICULUM_METADATA_SCHEMA.md` (Reusable backward-compatible curriculum metadata contract)
- [x] `docs/ART_STUDIO_AUTHORING_GUIDE.md` & `docs/INTERACTIVE_LESSON_AUTHORING_GUIDE.md` (Additive metadata guidance)
- [x] `docs/CURRICULUM_ALIGNMENT_ROADMAP.md` (Python Academy, Logic Lab, Grid Navigator, Coding Club, Game Zone)
- [x] `docs/PERFORMANCE_INVESTIGATION_PYTHON_AND_SWITCHING.md` (Warm Python & project-switch latency analysis)
- [x] Explicit-path `git add`, commit, and push to `origin/docs/curriculum-alignment-foundation`
