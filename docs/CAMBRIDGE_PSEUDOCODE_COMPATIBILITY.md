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

## 2. Prescribed Cambridge IGCSE 0478 Constructs & Library Routines (Verified Against 2023–25 & 2026–28 Syllabi)

| Routine / Construct | Verified Syllabus | Signature & Semantics | Runner Status |
|---|---|---|---|
| `LENGTH(s)` | **0478 (Verified)** | Returns integer character count of `s` | **Prescribed — Supported** |
| `LCASE(s)` | **0478 (Verified)** | Returns lowercase string *(9618 uses `TO_LOWER` — VERIFICATION_REQUIRED)* | **Prescribed — Supported** |
| `UCASE(s)` | **0478 (Verified)** | Returns uppercase string *(9618 uses `TO_UPPER` — VERIFICATION_REQUIRED)* | **Prescribed — Supported** |
| `SUBSTRING(s, start, length)` | **0478 (Verified)** | 1-based `start`, returns `length` chars | **Prescribed — Supported** |
| `ROUND(x, places)` | **0478 (Verified)** | Rounds `x` to `places` decimal places | **Prescribed — Supported** |
| `RANDOM()` | **0478 (Verified)** | Real number in `[0, 1)` *(9618 `RAND(x)` — VERIFICATION_REQUIRED)* | **Prescribed — Supported** |
| `DIV` / `MOD` | **0478 (Verified)** | Integer quotient & remainder (infix & function form) | **Prescribed — Supported** |
| `INT(x)` | Extension (`VERIFICATION_REQUIRED` for 9618) | Truncates real `x` toward zero | **Supported** |
| `DECLARE`, `CONSTANT`, `INPUT`, `OUTPUT` | **0478 (Verified)** | Variable/constant declaration & console I/O | **Prescribed — Supported** |
| `IF / THEN / ELSE / ENDIF`, `CASE OF / OTHERWISE / ENDCASE` | **0478 (Verified)** | Selection structures | **Prescribed — Supported** |
| `FOR / TO / STEP / NEXT`, `WHILE / DO / ENDWHILE`, `REPEAT / UNTIL` | **0478 (Verified)** | Iteration structures (10,000-step safety cap) | **Prescribed — Supported** |
| `PROCEDURE / CALL / ENDPROCEDURE`, `FUNCTION / RETURNS / ENDFUNCTION` | **0478 (Verified)** | Subroutines & return values | **Prescribed — Supported** |
| `EOF(filename)` | **0478 (Verified)** | End-of-file predicate for virtual file handles | **Prescribed — Supported** |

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
