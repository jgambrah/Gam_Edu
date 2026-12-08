# GAM EDU — Nine-Project Art Studio Curriculum Alignment Matrix (P2A-075 Reconciled)

**Authority Basis:** `docs/CURRICULUM_REFERENCE_REGISTER.md` (`v1.0.0`)  
**Frozen Candidate Inspected:** `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2` (`docs/art-studio-phase-a-package.json`, `src/lib/art-studio/pilot-projects.ts`)  
**Scope Honesty Statement:** Only verified indicator codes from supplied **Authoritative Curricula** (`NACCA-JHS-COMP-2020-09`, `NACCA-JHS-MATH-2020-09`, `NACCA-SHS-MATH-2023-09`) are cited. **Verified citation provenance** (proving a code and page exist in the authoritative PDF) is strictly distinguished from **verified pedagogical coverage**. Every single-project mapping below has been audited against full indicator wording (P2A-075): **zero** individual Art Studio projects claim `direct` coverage where an indicator includes unassessed sub-skills. Because **NaCCA Primary (B1–B6)**, **official NaCCA SHS 1–3 Computing**, and **Cambridge 0478/9618** syllabuses are not yet supplied, those bands remain `pending-source-verification` — zero indicator codes are invented.

---

## 1. Summary Coverage Overview (9 Guided Projects — Reconciled per P2A-075)

| # | Project ID | Tier | Verified Authoritative Coverage (Activity-Level) | Unsupplied / Pending Band | Beyond-Curriculum Enrichment Elements (Separate from `verifiedAlignments`) |
|---:|---|---|---|---|---|
| 1 | `art-primary-square-garden` | Primary (B4–6) | `foundational-readiness` → `B7.4.2.1.1`, `B7.3.1.1.1`, `B7.3.2.1.3` | `NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING` | Heading/rotational completion vs positional closure; live Python/Pseudocode emission |
| 2 | `art-primary-colourful-triangle` | Primary (B4–6) | `foundational-readiness` → `B7.3.1.1.2`, `B8.3.1.1.2`, `B7.4.2.1.1` | `NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING` | Interior (60°) vs exterior turning angle (120°) turtle navigation model |
| 3 | `art-primary-adinkra-cross` | Primary (B4–6) | `foundational-readiness` → `B7.3.3.1.1`, `B7.4.2.1.1` | `NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING` | Distinction between 4-way geometric symmetry and 2-colour symmetry |
| 4 | `art-jhs-hexagon-kente` | JHS (B7–9) | `partial` (`B7.4.2.1.1`, `B8.4.2.1.2`, `B9.3.1.1.1`, `B9.4.2.1.1`) | `CAMBRIDGE-0478-PENDING` | Exterior-angle formula $360^\circ / n$ generalisation & live block-to-Python `for _ in range(6):` |
| 5 | `art-jhs-coordinate-diamond` | JHS (B7–9) | `partial` (`B7.2.1.1.4`, `B7.3.3.1.2`, `B9.3.2.1.4`, `B7.4.2.1.1`) | `CAMBRIDGE-0478-PENDING` | Lift–Move–Draw pen-state machine (`penUp` / `goto` / `penDown`) |
| 6 | `art-jhs-kente-band` | JHS (B7–9) | `partial` (`B7.4.2.1.1`, `B8.4.2.1.2`, `B7.3.3.1.3`, `B7.3.3.1.4`, `B7.2.1.1.3`) | `CAMBRIDGE-0478-PENDING` | Modular stride arithmetic (`tileWidth + gap = +80`) across signed x-intervals `[-120, +110]` |
| 7 | `art-advanced-rosette-mandala` | Advanced (SHS) | `partial` (`2.3.1.CS.1 / 2.3.1.LI.3`, `B8.3.3.1.1`, `B8.3.3.1.2`, `B8.4.2.1.2`, `B9.4.2.1.1`) | `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING` | Nested-loop algorithmic complexity (`outer × inner = 48` segments) & decomposition |
| 8 | `art-advanced-star-polygon` | Advanced (SHS) | `partial` (`1.3.1.CS.1 / 1.3.1.LI.5`, `B9.3.1.1.1`, `B8.4.2.1.2`) | `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING` | Generalised star-polygon turning theorem $(k \times 360^\circ)/n$ & coprime vertex visitation $\gcd(n,k)=1$ |
| 9 | `art-advanced-adinkra-sunburst` | Advanced (SHS) | `partial` (`2.3.1.CS.1 / 2.3.1.LI.3`, `1.3.1.CS.1 / 1.3.1.LI.3`, `B8.3.3.1.2`, `B8.4.2.1.2`, `B9.4.2.1.1`) | `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING` | Nested 12-fold rotational composition (`12 × 3 = 36` segments) & quantitative trace prediction |

---

## 2. Detailed Nine-Project Curriculum Alignment Matrix (Activity-Level)

### Project 1 — `art-primary-square-garden` (*Square Garden Path*, Primary B4–6)
- **Primary Syllabus Status:** `pending-source-verification` (`NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING`). No Primary B4–6 codes claimed.
- **Verified Vertical-Progression Links (`foundational-readiness`):**
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — *Sequence, selection, iteration; meanings of algorithm, decomposition, abstraction.* (`foundational-readiness`: introduces sequence and counted iteration only; omits selection and formal terminology).
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.1.1.1`** (`doc p.47 / pdf p.77`) — *Measure and classify angles (right, acute, obtuse, reflex).* (`foundational-readiness`: operational $90^\circ$ right turns only; omits protractor measurement and acute/obtuse/reflex classification).
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.2.1.3`** (`doc p.63 / pdf p.93`) — *Draw in a square grid rectangles and triangles with given dimensions.* (`foundational-readiness`: draws a $100 \times 100$ square on grid; omits non-square rectangles and triangles).
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` verifies `minSegments: 4, maxSegments: 4, requireRepeat: true, requireClosedShape: true, expectedNetTurnDegrees: 360, requireEqualSides: true, requireEqualTurns: true, minBoundingWidth: 90, minBoundingHeight: 90`.

### Project 2 — `art-primary-colourful-triangle` (*Two-Colour Triangle Pennant*, Primary B4–6)
- **Primary Syllabus Status:** `pending-source-verification` (`NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING`).
- **Verified Vertical-Progression Links (`foundational-readiness`):**
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.1.1.2`** (`doc p.48 / pdf p.78`) — *Complementary ($90^\circ$) and supplementary ($180^\circ$) angles.* (`foundational-readiness`: illustrates $60^\circ + 120^\circ = 180^\circ$ straight-line turn; omits complementary angles and general algebraic problems).
  - `NACCA-JHS-MATH-2020-09` · **`B8.3.1.1.2`** (`doc p.124 / pdf p.154`) — *Angles in a triangle using interior-angle sum.* (`foundational-readiness`: equilateral $60^\circ$ case only).
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — *Sequence and iteration.* (`foundational-readiness`: sequence only; omits selection and iteration).
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` checks `minSegments: 3, maxSegments: 3, minDistinctColors: 2, requireClosedShape: true, requireEqualSides: true, requireEqualTurns: true, minBoundingWidth: 100`.

### Project 3 — `art-primary-adinkra-cross` (*Four-Way Cross Pattern*, Primary B4–6)
- **Primary Syllabus Status:** `pending-source-verification` (`NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING`).
- **Verified Vertical-Progression Links (`foundational-readiness`):**
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.3.1.1`** (`doc p.72 / pdf p.102`) — *Determine shapes in real life that have reflectional (or fold) symmetries (e.g., adinkra symbols).* (`foundational-readiness`: constructs a 4-arm symmetric geometric cross; omits identifying/drawing explicit fold lines).
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — *Sequence and iteration.* (`foundational-readiness`: sequence + counted iteration; omits selection).
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` verifies `minSegments: 8, maxSegments: 8, requireRepeat: true, minDistinctColors: 2, expectedNetTurnDegrees: 360, targetPoints: [(80,0),(0,80),(-80,0),(0,-80)]`.

### Project 4 — `art-jhs-hexagon-kente` (*Regular Hexagon Tile*, JHS B7–9)
- **Verified Authoritative Indicators (All `partial` at Activity Level):**
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — **`partial`**: exercises sequence and counted iteration (`Repeat 6`), but omits selection (`if/else`) and formal definitions of algorithm, decomposition, and abstraction.
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) — **`partial`**: exercises sequence and counted iteration statements, but omits selection statements and variable/constant distinction.
  - `NACCA-JHS-MATH-2020-09` · **`B9.3.1.1.1`** (`doc p.196 / pdf p.226`) — **`partial`**: applies regular hexagon exterior ($60^\circ$) and interior ($120^\circ$) angles, but omits deriving $(n-2)\times 180^\circ$ and solving missing angles in irregular polygons.
  - `NACCA-JHS-COMP-2020-09` · **`B9.4.2.1.1`** (`doc p.54 / pdf p.83`) — **`partial`**: displays live Pseudocode for the loop, but omits flowchart authoring and selection choices.
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` checks `minSegments: 6, maxSegments: 6, recommendedRepeat: true, requireClosedShape: true, expectedNetTurnDegrees: 360, requireEqualSides: true, requireEqualTurns: true, minBoundingWidth: 120`.

### Project 5 — `art-jhs-coordinate-diamond` (*Four-Quadrant Coordinate Diamond*, JHS B7–9)
- **Verified Authoritative Indicators (All `partial` at Activity Level):**
  - `NACCA-JHS-MATH-2020-09` · **`B7.2.1.1.4`** (`doc p.31 / pdf p.61`) — **`partial`**: locates 4 signed points on the coordinate axes `(0,100), (100,0), (0,-100), (-100,0)`, but omits constructing a table of values and graphing a linear relation.
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.3.1.2`** (`doc p.73 / pdf p.103`) — **`partial`**: plots a symmetric 4-quadrant figure, but omits reflecting an object across explicit mirror lines.
  - `NACCA-JHS-MATH-2020-09` · **`B9.3.2.1.4`** (`doc p.207 / pdf p.237`) — **`partial`**: uses Cartesian coordinate pairs without explicit column position-vector notation.
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — **`partial`**: exercises ordered sequence only; omits selection, iteration, and formal terminology.
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` checks `minSegments: 4, maxSegments: 4, requireClosedShape: true, requireEqualSides: true, requireEqualTurns: true, targetPoints: [(0,100),(100,0),(0,-100),(-100,0)]`.

### Project 6 — `art-jhs-kente-band` (*Woven Geometric Tile Band*, JHS B7–9)
- **Verified Authoritative Indicators (All `partial` at Activity Level):**
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — **`partial`**: exercises sequence and counted iteration; omits selection and formal definitions of algorithm, decomposition, and abstraction.
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) — **`partial`**: exercises sequence and counted iteration statements; omits selection statements and variable/constant distinction.
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.3.1.3`** (`doc p.75 / pdf p.105`) — **`partial`**: translates identical $70 \times 70$ tiles horizontally by `+80` across `[-120, +110]`, but omits formal column-vector notation $\binom{dx}{dy}$ and 2D oblique translations.
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.3.1.4`** (`doc p.76 / pdf p.106`) — **`partial`**: generates congruent translated fabric-band tiles, but omits explicit congruence vs similarity verification tests.
  - `NACCA-JHS-MATH-2020-09` · **`B7.2.1.1.3`** (`doc p.30 / pdf p.60`) — **`partial`**: uses constant linear x-stride `-120, -40, +40` (`+80`), but omits deriving general symbolic mapping rules.
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` verifies `minSegments: 12, maxSegments: 12, requireRepeat: true, minDistinctColors: 3, minBoundingWidth: 220, minBoundingHeight: 65, targetPoints: [(-120,-35),(-40,-35),(40,-35)]`.

### Project 7 — `art-advanced-rosette-mandala` (*Nested-Loop Geometric Rosette*, Advanced / SHS)
- **Pending Syllabus Bands:** `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING`.
- **Verified Authoritative Indicators (All `partial` at Activity Level):**
  - `NACCA-SHS-MATH-2023-09` · **`2.3.1.CS.1 / 2.3.1.LI.3`** (`doc p.221 / pdf p.223`) — **`partial`**: constructs a shape with 12-fold rotational symmetry about `(0, 0)`, but omits determining coordinate-plane image points of arbitrary objects under rotation about non-origin centres.
  - `NACCA-JHS-MATH-2020-09` · **`B8.3.3.1.1`** (`doc p.151 / pdf p.181`) & **`B8.3.3.1.2`** (`doc p.152 / pdf p.182`) — **`partial`**: rotates squares about origin; omits coordinate-plane vertex image readouts and real-life rotation classification.
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) & **`B9.4.2.1.1`** (`doc p.54 / pdf p.83`) — **`partial`**: exercises nested counted iteration; omits selection, variables/constants, and flowchart authoring.
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` checks `minSegments: 48, requireRepeat: true, requireRosettePattern: true, minDistinctVertices: 24, minBoundingWidth: 140, minBoundingHeight: 140`.

### Project 8 — `art-advanced-star-polygon` (*Five-Pointed Star Polygon*, Advanced / SHS)
- **Pending Syllabus Bands:** `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING`.
- **Verified Authoritative Indicators (All `partial` at Activity Level):**
  - `NACCA-SHS-MATH-2023-09` · **`1.3.1.CS.1 / 1.3.1.LI.5`** (`doc p.99 / pdf p.101`) — **`partial`**: applies exterior turning-angle arithmetic (extended to $720^\circ$ star winding), but omits quadrilateral properties and interior-angle sum calculations for general convex polygons.
  - `NACCA-JHS-MATH-2020-09` · **`B9.3.1.1.1`** (`doc p.196 / pdf p.226`) — **`partial`**: connects $72^\circ$ pentagon exterior turn to $144^\circ$ star turn; omits formal $(n-2)\times 180^\circ$ derivation.
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) — **`partial`**: exercises counted iteration; omits selection statements and variable/constant distinction.
- **Beyond-Curriculum Enrichment (Strictly Separate):** Generalised star-polygon turning theorem $(k \times 360^\circ)/n$ and coprime vertex visitation $\gcd(n,k) = 1$.
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` checks `minSegments: 5, maxSegments: 5, recommendedRepeat: true, requireClosedShape: true, expectedNetTurnDegrees: 720, requireEqualSides: true, requireEqualTurns: true, requireStarCrossing: true, minBoundingWidth: 140`.

### Project 9 — `art-advanced-adinkra-sunburst` (*Golden Sunburst Rosette*, Advanced / SHS)
- **Pending Syllabus Bands:** `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING`.
- **Verified Authoritative Indicators (All `partial` at Activity Level):**
  - `NACCA-SHS-MATH-2023-09` · **`2.3.1.CS.1 / 2.3.1.LI.3`** (`doc p.221 / pdf p.223`) — **`partial`**: constructs a 12-fold rotationally symmetric sunburst about `(0, 0)`, but omits coordinate-plane image point calculation under rotation about arbitrary points.
  - `NACCA-SHS-MATH-2023-09` · **`1.3.1.CS.1 / 1.3.1.LI.3`** (`doc p.93 / pdf p.95`) — **`partial`**: applies the $120^\circ$ exterior turn of an equilateral triangle ($180^\circ - 60^\circ = 120^\circ$), but omits stating/proving the general triangle exterior angle theorem ($\text{exterior} = \text{sum of two opposite interior angles}$) and solving problems on scalene/isosceles triangles.
  - `NACCA-JHS-MATH-2020-09` · **`B8.3.3.1.2`** (`doc p.152 / pdf p.182`) — **`partial`**: rotates equilateral triangles by $30^\circ$; omits coordinate-plane vertex image readouts.
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) & **`B9.4.2.1.1`** (`doc p.54 / pdf p.83`) — **`partial`**: exercises nested counted iteration; omits selection, variables/constants, and flowchart authoring.
- **Activities & Deterministic Assessment Evidence:** `gradeArtProgram` checks `minSegments: 36, requireRepeat: true, requireRosettePattern: true, minDistinctVertices: 13, minBoundingWidth: 150, minBoundingHeight: 150`.

---

## 3. Cumulative 3-Tier Curriculum Coverage Framework (Activity → Module → Platform)

Rather than artificially bloating individual Art Studio projects to satisfy multi-part syllabus indicators, GAM EDU tracks curriculum coverage cumulatively across three distinct tiers:

| Coverage Tier | Scope | Governance Rule | Example (`B7.4.2.1.1` & `B7.2.1.1.4` & `2.3.1.LI.3`) |
|---|---|---|---|
| **Tier 1 — Activity-Level** | One guided project or slide interactive | Honest narrow scope: typically `partial` or `foundational-readiness`; MUST state omitted sub-skills. | `art-jhs-hexagon-kente` covers sequence + counted iteration (`B7.4.2.1.1`: **`partial`**); `art-jhs-coordinate-diamond` covers 4-axis plotting (`B7.2.1.1.4`: **`partial`**). |
| **Tier 2 — Module-Level** | All projects/missions inside one module (e.g. Art Studio, Python Academy, Logic Lab) | Aggregates non-overlapping sub-skills across a module's sequence; still `partial` if a sub-skill belongs to another engine. | Art Studio (9 projects) collectively covers sequence, single & nested counted iteration, 4-quadrant plotting, horizontal translation, and origin-centred rotational symmetry, while selection (`if/else`) and arbitrary coordinate rotation belong to Python Academy & `geometry-constructor`. |
| **Tier 3 — Platform-Wide Cumulative** | Coordinated coverage across all GAM EDU modules & Narrated Lesson engines | Achieves **`direct` (cumulative)** coverage ONLY when every required sub-skill of an indicator is backed by verified deterministic/rubric assessment across complementary modules. | • **`B7.4.2.1.1` (Cumulative):** Art Studio (sequence & counted iteration) + Python Academy (sequence, `if/elif/else` selection, `for`/`while` iteration) + `process-stepper` (algorithm, decomposition, abstraction).<br>• **`B7.2.1.1.4` (Cumulative):** Art Studio Project 5 (4-quadrant plotting) + `graph-slider` (`1.0.0` LIVE: table of values + linear relation graphing).<br>• **`2.3.1.CS.1 / 2.3.1.LI.3` (Cumulative):** Art Studio Projects 7 & 9 (12-fold rotational symmetry) + `construction-lab: geometry-constructor` (`1.3.0` LIVE: arbitrary centre coordinate-plane rotation images). |

---

## 4. Preserving the Boundary: Curriculum-Required vs Beyond-Curriculum Enrichment

| Dimension | Curriculum-Required Learning (NaCCA Verified) | Beyond-Curriculum Enrichment (Strictly Outside `verifiedAlignments`) |
|---|---|---|
| **Geometry & Transformations** | Angle classification (`B7.3.1.1.1`), supplementary angles (`B7.3.1.1.2`), polygon angle sums (`B9.3.1.1.1`, `1.3.1.LI.5`), 4-quadrant plotting (`B7.2.1.1.4`), reflection/translation/rotation (`B7.3.3.*`, `B8.3.3.*`, `2.3.1.LI.1–3`), congruence (`B7.3.3.1.4`, `B8.3.3.1.3`) | Star-polygon coprime theorem $\gcd(n,k)=1$, winding-number net turn ($720^\circ$), turtle-heading vs positional closure distinction |
| **Computational Thinking** | Sequence, selection, iteration (`B7.4.2.1.1`, `B8.4.2.1.2`), variables & expressions (`B8.4.1.1.1`, `B8.4.2.1.1`), Pseudocode & flowcharts (`B9.4.2.1.1–2`) | Nested-loop segment complexity (`outer × inner`), deterministic visual-to-Python AST transpilation, Lift–Move–Draw pen-state machine |
| **Cultural Context** | Real-life Ghanaian design examples (e.g., reflectional symmetry in Adinkra symbols cited in `B7.3.3.1.1`, fabric patterns in `B7.3.3.1.4`) | Original geometric studio compositions inspired by rhythm/symmetry without claiming unverified historical authenticity (`P2A-066`, `P2A-068`) |

---

## 5. Opportunities to Strengthen Partial Coverage via Complementary Engines (No Project Bloat; Deferred Until Approval)

| # | Concept Area | Verified Target Indicators | Current Gap in Art Studio Phase A | Complementary Bounded Interactive Activity | Target Engine (No Duplication) |
|---:|---|---|---|---|---|
| 1 | **Coordinate reflection** | `B7.3.3.1.2` (`doc p.73 / pdf p.103`), `2.3.1.CS.1 / 2.3.1.LI.2` (`doc p.216 / pdf p.218`) | Plots symmetric diamond without reflecting an asymmetric polygon across $x$-axis, $y$-axis, $y=x$, or $x=k$. | Mirror-line reflection of an asymmetric polygon verifying $(x,y) \mapsto (-x,y)$ / $(y,x)$ correspondence. | **LIVE today:** `construction-lab: geometry-constructor` (`transformations`: `reflection`) |
| 2 | **Translation vectors** | `B7.3.3.1.3` (`doc p.75 / pdf p.105`), `B7.3.2.3.3–5` (`doc p.70–71 / pdf p.100–101`), `B8.3.2.2.1` (`doc p.149 / pdf p.179`), `1.3.2.CS.1 / 1.3.2.LI.2` (`doc p.111 / pdf p.113`) | Implicit `+80` horizontal tile shift without column-vector notation $\binom{dx}{dy}$ or 2D diagonal shifts. | Express tile/shape shifts as column vectors $\binom{dx}{dy}$ and verify resultant vector addition. | **LIVE today:** `construction-lab: geometry-constructor` (`translation`) + `math-evaluator` (`1.1.0`) |
| 3 | **Rotation** | `B8.3.3.1.1–2` (`doc p.151–152 / pdf p.181–182`), `2.3.1.CS.1 / 2.3.1.LI.3` (`doc p.221 / pdf p.223`) | Origin-centred visual rosettes without object-to-image coordinate mapping about arbitrary centres. | Rotate a labelled triangle by $90^\circ, 180^\circ, 270^\circ$ CW/ACW about $(0,0)$ and $(2,1)$, verifying exact $(x',y')$ coordinates. | **LIVE today:** `construction-lab: geometry-constructor` (`rotation`) |
| 4 | **Congruence** | `B7.3.3.1.4` (`doc p.76 / pdf p.106`), `B8.3.3.1.3` (`doc p.152 / pdf p.182`), `B9.3.1.1.2` (`doc p.198 / pdf p.228`), `B9.3.3.1.3` (`doc p.210 / pdf p.240`) | Congruent tiles by construction without contrasting rigid motions against similarity-only enlargements ($k \neq \pm 1$). | Compare side-length/angle invariants across rigid motions (congruent) vs enlargement $k=2$ (similar only). | **LIVE today:** `construction-lab: geometry-constructor` (`transformations` + `enlargement`) + `sort-classify` (pending promotion) |
| 5 | **Geometric symmetry** | `B7.3.3.1.1` (`doc p.72 / pdf p.102`), `2.3.1.CS.1 / 2.3.1.LI.2–3` (`doc p.216–221 / pdf p.218–223`) | Visual symmetry without counting reflection fold-lines ($m$) vs order of rotational symmetry ($n$). | Classify reflection axes vs rotational order on geometric tiles and rosettes. | **LIVE today:** `diagram-hotspots` + `rule-explorer` |
| 6 | **Sequence and iteration** | `B7.4.2.1.1` (`doc p.21 / pdf p.50`), `B8.4.2.1.2` (`doc p.37 / pdf p.66`), `B7.2.1.1.3` (`doc p.30 / pdf p.60`), `2.2.2.CS.1 / 2.2.2.LI.1–3` (`doc p.201–203 / pdf p.203–205`) | Fixed-length loops without bridging AP/GP formulas to tables of values and loop variables. | Connect growing-pattern tables to `graph-slider` and Python `for n in range(1, 6):` loops. | **LIVE today:** `code-playground` + `graph-slider` + `math-evaluator` |
| 7 | **Algorithmic thinking** | `B7.4.2.1.1–2` (`doc p.21 / pdf p.50`), `B8.4.1.1.1` (`doc p.36 / pdf p.65`), `B8.4.2.1.1` (`doc p.37 / pdf p.66`), `B9.4.2.1.1–2` (`doc p.54 / pdf p.83`) | Art Studio covers sequence & counted iteration; selection (`if/else`), variables, linear search, and flowchart↔pseudocode live in Python Academy / `process-stepper`. | Step through linear search & selection+iteration trace tables with side-by-side Pseudocode/Python execution. | **LIVE today:** `process-stepper` + `code-playground` + `sort-classify` (pending promotion) |
