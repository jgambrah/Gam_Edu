# Cambridge 9618 verification (official source) — auditor, R5

**Document read (official):** `https://www.cambridgeinternational.org/Images/697401-2026-pseudocode-guide-for-teachers.pdf`. Cover as printed: "Pseudocode Guide for Teachers — Cambridge International AS & A Level Computer Science 9618 — Use this guide for exams in 2026. Version 1"; footer "Cambridge University Press & Assessment September 2023". Text extracted with a Node zlib script from the bytes saved by the fetch tool (the extractor drops symbol-font glyphs, so the assignment arrow, the `x`/`y` parameter names and the LEFT entry are not legible in my extraction; a few lines lost the same way).
**Not read:** the separate "2027-2029 Pseudocode Guide" (`721401-2027-2029-pseudocode-guide.pdf`) and the 9618 syllabus documents (`697372-2026-syllabus.pdf`). A runner claiming 9618 compatibility for 2027-2029 needs that guide checked too.
**0478:** verified earlier from the official 0478 syllabus documents (see iteration 4); not re-read here.

## Findings against the compatibility matrix (docs/CAMBRIDGE_PSEUDOCODE_COMPATIBILITY.md at 8e9cc670)
| Item | Official 9618 guide (2026) | Matrix / runner | Result |
|---|---|---|---|
| LENGTH(ThisString : STRING) RETURNS INTEGER | prescribed, index p.17 | supported | agrees |
| RIGHT(ThisString, x) | prescribed, p.17 | supported | agrees |
| MID(ThisString, x, y) | prescribed, p.18 (example MID("ABCDEFGH",2,3) = "BCD") | supported | agrees |
| LEFT | defined in the same section (RIGHT's counterpart) but **not legible in my extraction and absent from the guide's index** | supported | NOT CONFIRMED |
| LCASE / UCASE (ThisChar : CHAR) RETURNS CHAR | prescribed, p.18 (CHAR argument) | matrix says "9618 uses TO_LOWER/TO_UPPER" | **matrix wrong**: no TO_UPPER/TO_LOWER anywhere in the guide |
| INT(x) | prescribed, p.18 (integer part, example INT(27.5415) = 27) | supported | agrees |
| RAND(x) | prescribed, p.18 (real number from 0 up to, not including, x; example RAND(87)) | runner has `RANDOM()` only; no `RAND` | **gap** |
| RANDOM() | not a function in 9618: RANDOM is a *file mode* (random files) | matrix lists it for 9618 as unverified | do not claim for 9618 |
| ROUND, SUBSTRING | not present in the 9618 guide (0 hits) | listed as supported | 0478-only; label accordingly |
| DIV, MOD | prescribed (operators section; "MOD or Modulus") | supported | agrees (function form is not shown in 9618) |
| EOF, file modes | file section present (READ/WRITE/APPEND/RANDOM) | EOF supported | agrees; file I/O breadth not tested |
| `&` string concatenation | prescribed, p.18 | not checked by me | VERIFICATION_REQUIRED |
| Array declaration, `//` comment | ARRAY index p.11, `//` p.7 | supported | page refs only; exact declaration syntax not read |
| Assignment arrow | not legible in extraction | `←` plus ASCII `<-` | NOT CONFIRMED here |
| Index of pages | LENGTH/RIGHT/AND/OR/NOT p.17; MID/LCASE/UCASE/INT/RAND/& p.18; IF/ELSE/ENDIF p.19; DECLARE p.9; CONSTANT p.9; TYPE p.13 | — | page refs from the guide's own index |

Recorded as **P2A-040 (Low)** and reflected in P2A-026. Required: add `RAND(x)`, correct the matrix, and mark `ROUND`, `SUBSTRING`, `RANDOM()` as 0478-only.

## Addendum (iteration 8): 2027-2029 guide
**Read:** `https://www.cambridgeinternational.org/Images/721401-2027-2029-pseudocode-guide.pdf` - "Cambridge International AS & A Level Computer Science 9618 Pseudocode Guide for Teachers", "Use this guide for exams in 2027, 2028 and 2029", Version 1. Text layer extracted with my own Node zlib script (the fetch agent could not read the PDF). Page numbers were not recoverable from the extraction.
* Present: `RIGHT(ThisString, x)`, `LENGTH(ThisString : STRING) RETURNS INTEGER`, `MID(ThisString, x, y)` (example `MID("ABCDEFGH", 2, 3)`), `LCASE/UCASE(ThisChar : CHAR) RETURNS CHAR`, `INT(27.5415)`, `RAND(87)` (random real in a range), `MOD or Modulus`, random files section.
* Absent from the text layer: `TO_UPPER`, `TO_LOWER`, `ROUND`, `SUBSTRING`, a `RANDOM()` function, and `LEFT` as a routine (the word "left" appears only in prose). Same conclusion as the 2026 guide.
* **Still not confirmed by me:** assignment arrow glyph and the `&` details (symbol-font glyphs are dropped by my extractor); exact array declaration syntax; page numbers. Nothing in this addendum is a claim about the syllabus document itself.
* Runner check (338f6e5a): `RAND(x)` returns `Math.random()*x`, [0, x); negative or non-finite is an error; `pseudocode-oracle.test.ts` includes the case and passes (6 tests).