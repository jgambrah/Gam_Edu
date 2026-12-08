# GAM EDU — Nine-Project Art Studio Curriculum Alignment Matrix

**Authority Basis:** `docs/CURRICULUM_REFERENCE_REGISTER.md` (`v1.0.0`)  
**Frozen Candidate Inspected:** `5c9edb2a7b421a69fda7a707aaef0c2fc9dc09c2` (`docs/art-studio-phase-a-package.json`, `src/lib/art-studio/pilot-projects.ts`)  
**Scope Honesty Statement:** Only verified indicator codes from supplied **Authoritative Curricula** (`NACCA-JHS-COMP-2020-09`, `NACCA-JHS-MATH-2020-09`, `NACCA-SHS-MATH-2023-09`) are cited. Because **NaCCA Primary (B1–B6)**, **official NaCCA SHS 1–3 Computing**, and **Cambridge 0478/9618** syllabuses are not yet supplied, those bands remain explicitly marked `pending-source-verification` — zero indicator codes are invented.

---

## 1. Summary Coverage Overview (9 Guided Projects)

| # | Project ID | Tier | Verified Authoritative Coverage | Unsupplied / Pending Band | Beyond-Curriculum Enrichment Elements |
|---:|---|---|---|---|---|
| 1 | `art-primary-square-garden` | Primary (B4–6) | `foundational-readiness` → `B7.4.2.1.1`, `B7.3.1.1.1`, `B7.3.2.1.3` | `NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING` | Heading/rotational completion vs positional closure; live Python/Pseudocode emission |
| 2 | `art-primary-colourful-triangle` | Primary (B4–6) | `foundational-readiness` → `B7.3.1.1.2`, `B8.3.1.1.2`, `B7.4.2.1.1` | `NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING` | Interior (60°) vs exterior turning angle (120°) turtle navigation model |
| 3 | `art-primary-adinkra-cross` | Primary (B4–6) | `foundational-readiness` → `B7.3.3.1.1`, `B7.4.2.1.1` | `NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING` | Distinction between 4-way geometric symmetry and 2-colour symmetry |
| 4 | `art-jhs-hexagon-kente` | JHS (B7–9) | `direct` (`B7.4.2.1.1`, `B8.4.2.1.2`); `partial` (`B9.3.1.1.1`, `B9.4.2.1.1`) | `CAMBRIDGE-0478-PENDING` | Exterior-angle formula $360^\circ / n$ generalisation & live block-to-Python `for _ in range(6):` |
| 5 | `art-jhs-coordinate-diamond` | JHS (B7–9) | `direct` (`B7.2.1.1.4`); `partial` (`B7.3.3.1.2`, `B9.3.2.1.4`, `B7.4.2.1.1`) | `CAMBRIDGE-0478-PENDING` | Lift–Move–Draw pen-state machine (`penUp` / `goto` / `penDown`) |
| 6 | `art-jhs-kente-band` | JHS (B7–9) | `direct` (`B7.4.2.1.1`, `B8.4.2.1.2`); `partial` (`B7.3.3.1.3`, `B7.3.3.1.4`, `B7.2.1.1.3`) | `CAMBRIDGE-0478-PENDING` | Modular stride arithmetic (`tileWidth + gap = +80`) across signed x-intervals `[-120, +110]` |
| 7 | `art-advanced-rosette-mandala` | Advanced (SHS) | `direct` (`2.3.1.CS.1 / 2.3.1.LI.3`); `partial` (`B8.3.3.1.1`, `B8.3.3.1.2`, `B8.4.2.1.2`, `B9.4.2.1.1`) | `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING` | Nested-loop algorithmic complexity (`outer × inner = 48` segments) & decomposition |
| 8 | `art-advanced-star-polygon` | Advanced (SHS) | `partial` (`1.3.1.CS.1 / 1.3.1.LI.5`, `B9.3.1.1.1`, `B8.4.2.1.2`) | `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING` | **Beyond-curriculum enrichment:** Generalised star-polygon turning theorem $(k \times 360^\circ)/n$ & coprime vertex visitation $\gcd(n,k)=1$ |
| 9 | `art-advanced-adinkra-sunburst` | Advanced (SHS) | `direct` (`2.3.1.CS.1 / 2.3.1.LI.3`, `1.3.1.CS.1 / 1.3.1.LI.3`); `partial` (`B8.3.3.1.2`, `B8.4.2.1.2`, `B9.4.2.1.1`) | `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING` | Nested 12-fold rotational composition (`12 × 3 = 36` segments) & quantitative trace prediction |

---

## 2. Detailed Nine-Project Curriculum Alignment Matrix

### Project 1 — `art-primary-square-garden` (*Square Garden Path*, Primary B4–6)
- **Primary Syllabus Status:** `pending-source-verification` (`NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING`). No Primary B4–6 codes claimed.
- **Verified Vertical-Progression Links (`foundational-readiness`):**
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — *Understand the use of sequence, selection and iteration in writing a programme.* (`foundational-readiness`: exercises sequence and counted iteration; omits selection).
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.1.1.1`** (`doc p.47 / pdf p.77`) — *Measure and classify angles according to their measured sizes – right, acute, obtuse and reflex.* (`foundational-readiness`: builds right-angle $90^\circ$ operational fluency).
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.2.1.3`** (`doc p.63 / pdf p.93`) — *Draw in a square grid rectangles and triangles with given dimensions.* (`foundational-readiness`: draws a $100 \times 100$ square on the coordinate grid).
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Equal-side square geometry, $90^\circ$ right turns, counted repetition loop.
  - *Beyond-curriculum enrichment:* Explicit distinction between positional closure (4th side returning to origin) and heading/rotational completion ($4 \times 90^\circ = 360^\circ$); live Python/Pseudocode side-by-side emission.
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Predict starter gap (3 sides), run, modify Repeat `3 → 4`, explain 4th turn, Free Draw nested square garden.
  - *Assessment Evidence:* `gradeArtProgram` verifies `minSegments: 4, maxSegments: 4, requireRepeat: true, requireClosedShape: true, expectedNetTurnDegrees: 360, requireEqualSides: true, requireEqualTurns: true, minBoundingWidth: 90, minBoundingHeight: 90` + Independent vs Assisted Mastery badge (`data-completion-tier`) + `explainPrompt` written/oral check.

### Project 2 — `art-primary-colourful-triangle` (*Two-Colour Triangle Pennant*, Primary B4–6)
- **Primary Syllabus Status:** `pending-source-verification` (`NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING`).
- **Verified Vertical-Progression Links (`foundational-readiness`):**
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.1.1.2`** (`doc p.48 / pdf p.78`) — *Apply the fact that supplementary angles are two angles that have a sum of $180^\circ$.* (`foundational-readiness`: links $60^\circ$ interior corner and $120^\circ$ exterior turn to $180^\circ$ straight line).
  - `NACCA-JHS-MATH-2020-09` · **`B8.3.1.1.2`** (`doc p.124 / pdf p.154`) — *Determine the values of angles in a triangle using knowledge of the sum of interior angles in a triangle.* (`foundational-readiness`).
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — *Sequence and iteration in writing a programme.* (`foundational-readiness`).
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Equilateral triangle properties, supplementary angle pairing ($60^\circ + 120^\circ = 180^\circ$), ordered command sequencing.
  - *Beyond-curriculum enrichment:* Turtle heading exterior-turn convention (`turnLeft 120°`) and explicit `penDown` state control.
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Predict why `60°` turns fail to close a triangle, test `120°` turns, apply two pen colours.
  - *Assessment Evidence:* `gradeArtProgram` checks `minSegments: 3, maxSegments: 3, minDistinctColors: 2, requireClosedShape: true, requireEqualSides: true, requireEqualTurns: true, minBoundingWidth: 100`.

### Project 3 — `art-primary-adinkra-cross` (*Four-Way Cross Pattern*, Primary B4–6)
- **Primary Syllabus Status:** `pending-source-verification` (`NACCA-PRI-MATH-PENDING`, `NACCA-PRI-COMP-PENDING`).
- **Verified Vertical-Progression Links (`foundational-readiness`):**
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.3.1.1`** (`doc p.72 / pdf p.102`) — *Determine shapes in real life that have reflectional (or fold) symmetries (e.g., adinkra symbols).* (`foundational-readiness`: constructs a 4-arm symmetric geometric cross; does not yet draw explicit mirror lines).
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — *Sequence and iteration.* (`foundational-readiness`).
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Quarter-turn ($90^\circ$) symmetry, equal-length opposite arms, repeated pattern generation.
  - *Beyond-curriculum enrichment:* Distinguishing 4-way geometric symmetry from 2-colour alternating symmetry; reversible inverse steps (`forward 80` / `backward 80`).
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Observe incomplete cross, restore symmetric arm return via `backward`, complete 4-arm loop in 2 colours.
  - *Assessment Evidence:* `gradeArtProgram` verifies `minSegments: 8, maxSegments: 8, requireRepeat: true, minDistinctColors: 2, expectedNetTurnDegrees: 360, targetPoints: [(80,0),(0,80),(-80,0),(0,-80)]`.

### Project 4 — `art-jhs-hexagon-kente` (*Regular Hexagon Tile*, JHS B7–9)
- **Verified Authoritative Indicators:**
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — *Understand the use of sequence, selection and iteration in writing a programme.* — **`direct` (iteration & sequence subset; selection covered in Python Academy/Logic Lab)**.
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) — *Describe and use sequence, selection and iteration statements in a programme.* — **`direct` (counted iteration statement)**.
  - `NACCA-JHS-MATH-2020-09` · **`B9.3.1.1.1`** (`doc p.196 / pdf p.226`) — *Derive the formula for calculating the sum of angles in any polygon and use this to calculate the value of missing angles in polygons.* — **`partial`** (exercises exterior angle $360^\circ / 6 = 60^\circ$ and interior $120^\circ$ for regular hexagons, but does not require formal algebraic derivation of $(n-2)\times 180^\circ$ for irregular polygons).
  - `NACCA-JHS-COMP-2020-09` · **`B9.4.2.1.1`** (`doc p.54 / pdf p.83`) — *Write a programme using flowchart and Pseudocode algorithm that includes sequence, selection and iteration choices.* — **`partial`** (emits live Pseudocode for the loop; learner edits visual blocks rather than authoring flowchart+selection).
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Regular polygon angle calculation ($6 \times 60^\circ = 360^\circ$), counted iteration (`Repeat 6`), pseudocode correspondence.
  - *Beyond-curriculum enrichment:* Live deterministic Python transpilation (`for _ in range(6):`) and `penUp` post-shape trail hygiene.
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Compute exterior turn for $n=6$, close hexagon, lift pen, compare visual loop against emitted Python & Pseudocode.
  - *Assessment Evidence:* `gradeArtProgram` checks `minSegments: 6, maxSegments: 6, recommendedRepeat: true, requireClosedShape: true, expectedNetTurnDegrees: 360, requireEqualSides: true, requireEqualTurns: true, minBoundingWidth: 120`.

### Project 5 — `art-jhs-coordinate-diamond` (*Four-Quadrant Coordinate Diamond*, JHS B7–9)
- **Verified Authoritative Indicators:**
  - `NACCA-JHS-MATH-2020-09` · **`B7.2.1.1.4`** (`doc p.31 / pdf p.61`) — *Locate points on the number plane, draw a table of values of a given relation, draw graphs for given relations and use them to solve problems.* — **`direct` (Cartesian point plotting across positive and negative axes)** / **`partial` (table of values & graphing linear relations not required here)**.
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.3.1.2`** (`doc p.73 / pdf p.103`) — *Plot points and shapes (plane figures) on a coordinate plane and draw their images under reflection in given lines.* — **`partial`** (plots symmetric plane figure across all four quadrants; reflection in explicit mirror lines is an extension opportunity — see Section 4.1).
  - `NACCA-JHS-MATH-2020-09` · **`B9.3.2.1.4`** (`doc p.207 / pdf p.237`) — *Express points in the Cartesian plane as position vectors.* — **`partial`** (uses absolute Cartesian coordinates $(0,100), (100,0), (0,-100), (-100,0)$ without explicit column-vector notation).
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) — *Sequence in writing a programme.* — **`direct` (ordered sequencing)**.
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Four-quadrant signed Cartesian coordinates, axis intercepts vs quadrant interiors, ordered coordinate plotting.
  - *Beyond-curriculum enrichment:* Lift–Move–Draw pen-state protocol (`penUp` → `goto` → `penDown`).
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Fix missing axis vertex / pen-lift artifact so diamond connects `(0,100) → (100,0) → (0,-100) → (-100,0)` cleanly without stray line from origin.
  - *Assessment Evidence:* `gradeArtProgram` checks `minSegments: 4, maxSegments: 4, requireClosedShape: true, requireEqualSides: true, requireEqualTurns: true, targetPoints: [(0,100),(100,0),(0,-100),(-100,0)]`.

### Project 6 — `art-jhs-kente-band` (*Woven Geometric Tile Band*, JHS B7–9)
- **Verified Authoritative Indicators:**
  - `NACCA-JHS-COMP-2020-09` · **`B7.4.2.1.1`** (`doc p.21 / pdf p.50`) & **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) — *Sequence and iteration statements in a programme.* — **`direct`**.
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.3.1.3`** (`doc p.75 / pdf p.105`) — *Plot points and shapes (plane figures) on a coordinate plane and draw their images under translation by a given vector.* — **`partial`** (translates identical $70 \times 70$ square tiles horizontally by $+80$ from `x = -120` to `-40` to `+40`, but does not yet label column vector $\binom{80}{0}$ explicitly — see Section 4.2).
  - `NACCA-JHS-MATH-2020-09` · **`B7.3.3.1.4`** (`doc p.76 / pdf p.106`) — *Verify the concept of congruent and similar shapes in coordinate plane using properties of both the object(s) and image(s); and in real life situations (carpet designs, fabric pattern).* — **`partial`** (generates congruent translated tiles inspired by woven band geometry; does not yet include an explicit congruence verification prompt comparing side lengths and angles — see Section 4.4).
  - `NACCA-JHS-MATH-2020-09` · **`B7.2.1.1.3`** (`doc p.30 / pdf p.60`) — *Identify the relation or rule in a pattern/mapping presented numerically or symbolically and predict subsequent elements.* — **`partial`** (linear x-origin sequence `-120, -40, +40` with common difference `+80`).
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Horizontal coordinate translation, congruent repeated fabric-band motifs, signed integer arithmetic (`-120 + 80 = -40`), counted repetition.
  - *Beyond-curriculum enrichment:* Modular stride decomposition (`width + gap`) and multi-colour coordinate-indexed tiling.
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Repair misaligned tile start coordinate/stride so 3 distinct-colour tiles span `[-120, +110]` with uniform 10-unit gaps.
  - *Assessment Evidence:* `gradeArtProgram` verifies `minSegments: 12, maxSegments: 12, requireRepeat: true, minDistinctColors: 3, minBoundingWidth: 220, minBoundingHeight: 65, targetPoints: [(-120,-35),(-40,-35),(40,-35)]`.

### Project 7 — `art-advanced-rosette-mandala` (*Nested-Loop Geometric Rosette*, Advanced / SHS)
- **Pending Syllabus Bands:** `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING`.
- **Verified Authoritative Indicators:**
  - `NACCA-SHS-MATH-2023-09` · **`2.3.1.CS.1 / 2.3.1.LI.3`** (`doc p.221 / pdf p.223`) — *Identify shapes with rotational symmetry and show the image of an object (or point) after a rotation about the origin (or point).* — **`direct` (rotational symmetry about the origin via repeated $30^\circ$ rotations; coordinate-rule proof of arbitrary point rotation is partial)**.
  - `NACCA-JHS-MATH-2020-09` · **`B8.3.3.1.1`** (`doc p.151 / pdf p.181`) & **`B8.3.3.1.2`** (`doc p.152 / pdf p.182`) — *Understand rotation; draw rotation image in a coordinate plane and determine the angle of rotation.* — **`partial`** (rotates squares about origin; does not require reading off rotated vertex coordinates).
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) & **`B9.4.2.1.1`** (`doc p.54 / pdf p.83`) — *Iteration statements & Pseudocode algorithms.* — **`partial`** (nested iteration exceeds JHS single-loop baseline).
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Rotational symmetry about the origin, angle of rotation ($360^\circ / 12 = 30^\circ$), algorithmic decomposition and iteration.
  - *Beyond-curriculum enrichment:* Nested-loop iteration count / complexity (`outer × inner = 12 × 4 = 48` segments) and distinguishing inner positional closure from outer rotational completion.
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Fix outer loop count/angle so 12 rotated squares form a complete $360^\circ$ rosette; inspect nested Python/Pseudocode trace.
  - *Assessment Evidence:* `gradeArtProgram` checks `minSegments: 48, requireRepeat: true, requireRosettePattern: true, minDistinctVertices: 24, minBoundingWidth: 140, minBoundingHeight: 140`.

### Project 8 — `art-advanced-star-polygon` (*Five-Pointed Star Polygon*, Advanced / SHS)
- **Pending Syllabus Bands:** `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING`.
- **Verified Authoritative Indicators:**
  - `NACCA-SHS-MATH-2023-09` · **`1.3.1.CS.1 / 1.3.1.LI.5`** (`doc p.99 / pdf p.101`) — *State and use the properties of quadrilaterals and calculate the sums of interior angles and exterior angles of a polygon.* — **`partial`** (applies exterior turning sum, extended to $2 \times 360^\circ = 720^\circ$ for self-intersecting $\{5/2\}$ star).
  - `NACCA-JHS-MATH-2020-09` · **`B9.3.1.1.1`** (`doc p.196 / pdf p.226`) — *Sum of angles in polygons.* — **`partial`** (connects $72^\circ$ pentagon exterior turn vs $144^\circ$ star turn).
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) — *Iteration in a programme.* — **`direct` (counted loop)**.
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Polygon turning-angle arithmetic, counted iteration, clockwise vs anticlockwise turn (`turnRight`).
  - *Beyond-curriculum enrichment (Explicitly Labelled):* Generalised star-polygon turning theorem $\text{turn} = (k \times 360^\circ)/n$ and number-theoretic coprime visitation criterion $\gcd(n,k) = 1$ vs early closure when $\gcd(n,k) = d > 1$. **Not required by NaCCA JHS/SHS Math; preserved as high-ceiling STEM enrichment.**
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Diagnose why `72°` draws a pentagon instead of a star; apply `144°` ($720^\circ / 5$) to produce a self-intersecting 5-point star; test $\gcd(6,2)=2$ counterexample in extension.
  - *Assessment Evidence:* `gradeArtProgram` checks `minSegments: 5, maxSegments: 5, recommendedRepeat: true, requireClosedShape: true, expectedNetTurnDegrees: 720, requireEqualSides: true, requireEqualTurns: true, requireStarCrossing: true, minBoundingWidth: 140`.

### Project 9 — `art-advanced-adinkra-sunburst` (*Golden Sunburst Rosette*, Advanced / SHS)
- **Pending Syllabus Bands:** `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-0478-PENDING`, `CAMBRIDGE-9618-PENDING`.
- **Verified Authoritative Indicators:**
  - `NACCA-SHS-MATH-2023-09` · **`2.3.1.CS.1 / 2.3.1.LI.3`** (`doc p.221 / pdf p.223`) — *Identify shapes with rotational symmetry and show the image of an object after a rotation about the origin.* — **`direct` (12-fold rotational symmetry about origin)**.
  - `NACCA-SHS-MATH-2023-09` · **`1.3.1.CS.1 / 1.3.1.LI.3`** (`doc p.93 / pdf p.95`) — *State and apply the exterior angle theorem of a triangle and identify properties of special triangles.* — **`direct` (equilateral triangle $120^\circ$ exterior turn)**.
  - `NACCA-JHS-MATH-2020-09` · **`B8.3.3.1.2`** (`doc p.152 / pdf p.182`) — *Draw rotation image in a coordinate plane and determine the angle of rotation.* — **`partial`**.
  - `NACCA-JHS-COMP-2020-09` · **`B8.4.2.1.2`** (`doc p.37 / pdf p.66`) & **`B9.4.2.1.1`** (`doc p.54 / pdf p.83`) — *Iteration and Pseudocode algorithms.* — **`partial`**.
- **Curriculum-Required vs Beyond-Curriculum Enrichment:**
  - *Curriculum-aligned core:* Equilateral triangle exterior angles, 12-fold rotational symmetry ($12 \times 30^\circ = 360^\circ$), structured loop repetition.
  - *Beyond-curriculum enrichment:* Nested rotational composition (`12 × 3 = 36` segments) and quantitative execution-trace prediction.
- **Activities & Deterministic Assessment Evidence:**
  - *Activities:* Compose inner triangle loop (`Repeat 3, Forward, Turn 120°`) inside outer `Repeat 12, Turn 30°`; predict total segment count (`36`) before execution.
  - *Assessment Evidence:* `gradeArtProgram` checks `minSegments: 36, requireRepeat: true, requireRosettePattern: true, minDistinctVertices: 13, minBoundingWidth: 150, minBoundingHeight: 150`.

---

## 3. Preserving the Boundary: Curriculum-Required vs Beyond-Curriculum Enrichment

| Dimension | Curriculum-Required Learning (NaCCA Verified) | Beyond-Curriculum Enrichment (Value-Add, Never Required for Pass) |
|---|---|---|
| **Geometry & Transformations** | Angle classification (`B7.3.1.1.1`), supplementary angles (`B7.3.1.1.2`), polygon angle sums (`B9.3.1.1.1`, `1.3.1.LI.5`), 4-quadrant plotting (`B7.2.1.1.4`), reflection/translation/rotation (`B7.3.3.*`, `B8.3.3.*`, `2.3.1.LI.1–3`), congruence (`B7.3.3.1.4`, `B8.3.3.1.3`) | Star-polygon coprime theorem $\gcd(n,k)=1$, winding-number net turn ($720^\circ$), turtle-heading vs positional closure distinction |
| **Computational Thinking** | Sequence, selection, iteration (`B7.4.2.1.1`, `B8.4.2.1.2`), variables & expressions (`B8.4.1.1.1`, `B8.4.2.1.1`), Pseudocode & flowcharts (`B9.4.2.1.1–2`) | Nested-loop segment complexity (`outer × inner`), deterministic visual-to-Python AST transpilation, Lift–Move–Draw pen-state machine |
| **Cultural Context** | Real-life Ghanaian design examples (e.g., reflectional symmetry in Adinkra symbols cited in `B7.3.3.1.1`, fabric patterns in `B7.3.3.1.4`) | Original geometric studio compositions inspired by rhythm/symmetry without claiming unverified historical authenticity (`P2A-066`, `P2A-068`) |

---

## 4. Opportunities to Strengthen Partial Coverage via Interactive Activities (Future Phase B / Narrated Lessons — NOT Yet Implemented)

The following seven bounded interactive opportunities close every `partial` gap identified in Section 2 by combining **already-LIVE `construction-lab: geometry-constructor` (`1.3.0`)** with **proposed future Phase B Art Studio / Narrated Lesson activities** (deferred until explicit owner approval):

| # | Concept Area | Verified Target Indicators | Current Gap in Phase A | Proposed Bounded Interactive Activity | Target Engine (No Duplication) |
|---:|---|---|---|---|---|
| 1 | **Coordinate reflection** | `B7.3.3.1.2` (`doc p.73 / pdf p.103`), `2.3.1.CS.1 / 2.3.1.LI.2` (`doc p.216 / pdf p.218`) | `art-jhs-coordinate-diamond` plots a symmetric shape but does not ask learners to reflect an asymmetric polygon across $x$-axis, $y$-axis, $y=x$, or $x=k$. | **Mirror-Line Coordinate Reflection Challenge:** Plot an asymmetric triangle/quadrilateral in Quadrant I, reflect across $y$-axis or $y=x$, and verify $(x,y) \mapsto (-x,y)$ / $(y,x)$ vertex correspondence. | **LIVE today:** `construction-lab: geometry-constructor` (`mode: "transformations"`, `reflection`) + future Art Studio guided mirror-tile project |
| 2 | **Translation vectors** | `B7.3.3.1.3` (`doc p.75 / pdf p.105`), `B7.3.2.3.3` (`doc p.70 / pdf p.100`), `B7.3.2.3.5` (`doc p.71 / pdf p.101`), `B8.3.2.2.1` (`doc p.149 / pdf p.179`), `1.3.2.CS.1 / 1.3.2.LI.2` (`doc p.111 / pdf p.113`) | `art-jhs-kente-band` translates horizontally by `+80` implicitly without column-vector notation $\binom{dx}{dy}$ or 2D diagonal shifts. | **Vector-Shift Tile Lab:** Express each tile jump as a column vector $\binom{80}{0}$ or diagonal shift $\binom{60}{-40}$, compute image vertices $(x+dx, y+dy)$, and verify vector addition of two consecutive shifts. | **LIVE today:** `construction-lab: geometry-constructor` (`mode: "transformations"`, `translation`) + `math-evaluator` (`1.1.0`) + future Art Studio vector-stride readout |
| 3 | **Rotation** | `B8.3.3.1.1` (`doc p.151 / pdf p.181`), `B8.3.3.1.2` (`doc p.152 / pdf p.182`), `2.3.1.CS.1 / 2.3.1.LI.3` (`doc p.221 / pdf p.223`) | Rosettes rotate around `(0,0)` visually without explicit object-to-image coordinate mapping under $90^\circ, 180^\circ, 270^\circ$ CW/ACW or non-origin centres. | **Coordinate Rotation Inspector:** Rotate a labelled flag/triangle by $90^\circ$ ACW, $180^\circ$, and $270^\circ$ about $(0,0)$ and about $(2,1)$, recording exact $(x',y')$ coordinates. | **LIVE today:** `construction-lab: geometry-constructor` (`mode: "transformations"`, `rotation`) |
| 4 | **Congruence** | `B7.3.3.1.4` (`doc p.76 / pdf p.106`), `B8.3.3.1.3` (`doc p.152 / pdf p.182`), `B9.3.1.1.2` (`doc p.198 / pdf p.228`), `B9.3.3.1.3` (`doc p.210 / pdf p.240`) | Tiles and rosettes are congruent by construction, but learners are never tested on *why* rigid motions preserve congruence while enlargements ($k \neq \pm 1$) produce similarity only. | **Rigid vs Scaling Congruence Verifier:** Compare side-length and angle invariants across translation, reflection, rotation (congruent) vs enlargement $k=2$ (similar, non-congruent), paired with a `sort-classify` / `Explain` check. | **LIVE today:** `construction-lab: geometry-constructor` (`transformations` + `enlargement`) + `sort-classify` (`category-bins`, pending promotion) |
| 5 | **Geometric symmetry** | `B7.3.3.1.1` (`doc p.72 / pdf p.102`), `2.3.1.CS.1 / 2.3.1.LI.2` (`doc p.216 / pdf p.218`), `2.3.1.CS.1 / 2.3.1.LI.3` (`doc p.221 / pdf p.223`) | `art-primary-adinkra-cross` and rosettes show symmetry visually without counting lines of reflectional symmetry vs order of rotational symmetry. | **Symmetry Order & Fold-Line Explorer:** Overlay candidate fold lines on geometric tiles and rosettes; classify number of reflection axes ($m$) vs rotational order ($n$) (e.g., rectangle $m=2, n=2$; regular hexagon $m=6, n=6$; pinwheel $m=0, n=4$). | **LIVE today:** `diagram-hotspots` + `rule-explorer` + future Art Studio optional symmetry-axis overlay |
| 6 | **Sequence and iteration** | `B7.4.2.1.1` (`doc p.21 / pdf p.50`), `B8.4.2.1.2` (`doc p.37 / pdf p.66`), `B7.2.1.1.3` (`doc p.30 / pdf p.60`), `2.2.2.CS.1 / 2.2.2.LI.1–3` (`doc p.201–203 / pdf p.203–205`) | Phase A loops use fixed step lengths; mathematical arithmetic/geometric sequences ($a_n = a_1 + (n-1)d$, $a_n = a_1 r^{n-1}$) are not yet bridged to loop variables. | **Growing-Pattern Loop & Sequence Lab:** Connect a visual growing-tile or spiral pattern to a table of values and Python `for n in range(1, 6):` loop, predicting term $n$ and cumulative sum. | **LIVE today:** `code-playground` (Python/Pseudocode) + `graph-slider` + `math-evaluator` |
| 7 | **Algorithmic thinking** | `B7.4.2.1.1–2` (`doc p.21 / pdf p.50`), `B8.4.1.1.1` (`doc p.36 / pdf p.65`), `B8.4.2.1.1` (`doc p.37 / pdf p.66`), `B9.4.2.1.1–2` (`doc p.54 / pdf p.83`) | Phase A Art Studio covers sequence & counted iteration but does not include selection (`if/else`), variables, linear search, or flowchart-to-pseudocode translation. | **Algorithm Decomposition & Flowchart-to-Pseudocode Bridge:** Step through a linear search (`B7.4.2.1.2`) and selection+iteration decision tree (`B8.4.2.1.2`, `B9.4.2.1.1–2`) using trace tables and side-by-side Pseudocode/Python execution. | **LIVE today:** `process-stepper` (trace table) + `code-playground` (Pseudocode & Python) + `sort-classify` (`order-sequence`, pending promotion) |
