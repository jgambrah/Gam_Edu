# GAM EDU — Cambridge Pseudocode Compatibility Matrix (Authoring Kit Reference)

**Applies to:** `src/lib/pseudocode-runner.ts`  
**Audit Reference:** `P2A-026`, `P2A-034`  
**Curriculum Baselines:**
- **Cambridge IGCSE Computer Science (0478)** — Syllabi for 2023–2025 & 2026–2028 (Pseudocode Guide for Teachers / Syllabus Section 7–8)
- **Cambridge International AS & A Level Computer Science (9618)** — Pseudocode Guide for Teachers (String library extensions)

---

## 1. Assignment & Indexing Conventions

| Feature | Prescribed Syllabus Syntax | Runner Support | Notes |
|---|---|---|---|
| **Assignment operator** | `←` (Unicode `U+2190`) | **Supported** (`\u2190`) | ASCII fallback `<-` also supported for standard keyboards. Both work in `CONSTANT`, `FOR` headers, scalar assignments, and array element assignments (`P2A-034`). |
| **String indexing** | 1-based (`1` = first character) | **Supported** | Matches both 0478 and 9618 specifications. |
| **Array indexing** | Explicit lower:upper bounds (e.g. `ARRAY[1:10] OF INTEGER`) | **Supported** | 1D and 2D arrays; bounded to `100,000` cells per array for browser safety. |

---

## 2. Syllabus-Specific Routine Compatibility (Official 0478 & 9618-2026 Verified)

- **0478 Sources:** Cambridge IGCSE Computer Science 0478 Syllabi (2023–25 & 2026–28).
- **9618 Source:** Cambridge International AS & A Level Computer Science 9618 *Pseudocode Guide for Teachers, exams in 2026, Version 1* (September 2023). *(Note: the 2027–2029 guide has not been audited yet and is `VERIFICATION_REQUIRED`.)*

| Routine / Construct | 0478 Status | 9618 (2026 Guide) Status | Runner Support |
|---|---|---|---|
| `LENGTH(s)` | **Prescribed** | **Prescribed (p.17)** | Supported |
| `LCASE(x)` / `UCASE(x)` | **Prescribed (STRING)** | **Prescribed (p.18, CHAR)** | Supported (string & char) |
| `SUBSTRING(s, start, len)` | **Prescribed (0478-only)** | Not in 9618 guide | Supported (0478) |
| `ROUND(x, places)` | **Prescribed (0478-only)** | Not in 9618 guide | Supported (0478) |
| `RANDOM()` | **Prescribed (0478-only)** | Not a function in 9618 (`RANDOM` is a file mode) | Supported (0478) |
| `RAND(x)` | Not in 0478 | **Prescribed (p.18, real in `[0, x)`)** | **Supported (`P2A-040`)** |
| `RIGHT(s, x)` | Extension | **Prescribed (p.17)** | Supported |
| `MID(s, x, y)` | Extension | **Prescribed (p.18)** | Supported |
| `INT(x)` | Extension | **Prescribed (p.18)** | Supported |
| `LEFT(s, x)` | Extension | `NOT CONFIRMED` (absent from 2026 index) | Supported (extension) |
| `DIV` / `MOD` | **Prescribed (infix & function)** | **Prescribed (operators)** | Supported |
| `EOF(filename)` | **Prescribed** | **Prescribed** | Supported |
| `DECLARE`, `CONSTANT`, `INPUT`, `OUTPUT`, `IF/CASE/FOR/WHILE/REPEAT`, `PROCEDURE/FUNCTION` | **Prescribed** | **Prescribed (p.9–19)** | Supported |

---

## 3. Documented Optional Extensions (`VERIFICATION_REQUIRED` against Official 9618 Guide)

> **Curriculum Classification Notice (`P2A-026`):** `LEFT`, `RIGHT`, and `MID` are **NOT** listed in the official Cambridge IGCSE **0478** (2023–25 / 2026–28) Pseudocode Guide (which prescribes `SUBSTRING(id, start, length)` instead). They are retained strictly as **optional GAM EDU extensions** pending formal page-level verification against the official Cambridge **9618** Pseudocode Guide. Authors writing IGCSE 0478 exam-prep lessons should use `SUBSTRING`, `LCASE`, `UCASE`, and `RANDOM()`.

| Extension Routine | Origin | Signature & Boundary Semantics |
|---|---|---|
| `LEFT(s, x)` | Cambridge 9618 | Leftmost `x` characters (`x <= 0` → `""`; `x > LENGTH(s)` → `s`) |
| `RIGHT(s, x)` | Cambridge 9618 | Rightmost `x` characters (`x <= 0` → `""`; `x > LENGTH(s)` → `s`) |
| `MID(s, start, len)` | Cambridge 9618 | Alias for 1-based `SUBSTRING(s, start, len)` (`start > LENGTH(s)` or `len <= 0` → `""`) |
| `<-` | Keyboard ASCII | ASCII alias for `←` (`U+2190`) |

---

## 4. Runtime Safety & Error Behaviour

- **Partial Output Preservation (`P2A-026`):** If a runtime error (e.g., division by zero) or the 10,000-step loop cap occurs after earlier `OUTPUT` statements, all valid earlier output lines are preserved in `result.output` alongside `result.ok = false` and `result.error`.
- **Resource Caps:** 10,000 execution steps, 100,000 array cells, bounded output length, zero `eval()`.
