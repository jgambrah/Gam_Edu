# GAM EDU — Proposed Curriculum Alignment Roadmap (Student Enrichment Modules)

**Authority Basis:** `docs/CURRICULUM_REFERENCE_REGISTER.md` (`v1.0.0`) & `docs/CURRICULUM_METADATA_SCHEMA.md`  
**Status:** Proposed Planning Roadmap (**No Phase B implementation commenced**; Student Enrichment remains **Under Construction**).  
**Scope Honesty:** Only verified codes from `NACCA-JHS-COMP-2020-09`, `NACCA-JHS-MATH-2020-09`, and `NACCA-SHS-MATH-2023-09` are claimed. Supplementary notes from `MOE-SHS-COMP-TM-Y1B1-2024` are clearly separated. Unsupplied syllabuses (`NACCA-PRI-*`, `NACCA-SHS-COMP-CURR-PENDING`, `CAMBRIDGE-*`) remain `pending-source-verification`.

---

## 1. Python Academy

**Primary Curriculum Anchor:** `NACCA-JHS-COMP-2020-09` Strand 4 (Computational Thinking) + cross-curricular JHS/SHS Mathematics algorithmic computation.

| Tier / Track | Verified Authoritative Indicators (Source & Pages) | Coverage Target | Curriculum-Required Activities | Beyond-Curriculum Enrichment |
|---|---|---|---|---|
| **JHS 1 (B7) — Programming Foundations** | `B7.4.1.1.1` (`doc p.20 / pdf p.49`, programming terminologies); `B7.4.1.1.2` (`doc p.20 / pdf p.49`, data types: `int`, `float`, `str`, `char`); `B7.4.1.1.3` (`doc p.20 / pdf p.49`, constants & variables); `B7.4.2.1.1` (`doc p.21 / pdf p.50`, sequence, selection, iteration, algorithm, decomposition, abstraction); `B7.4.2.1.2` (`doc p.21 / pdf p.50`, linear search) | **`direct`** | Guided Python 3 exercises on variables, data types, `if/elif/else`, `for`/`while` loops, and step-by-step linear search over Ghanaian market/class lists with deterministic `publicTests`. | Function definitions (`def`), list comprehensions, edge-case adversarial test suites. |
| **JHS 2 (B8) — Expressions, Precedence & Control Flow** | `B8.4.1.1.1` (`doc p.36 / pdf p.65`, constants, variables, expressions, logical & arithmetic operators, operator precedence); `B8.4.2.1.1` (`doc p.37 / pdf p.66`, BODMAS & assignment statements); `B8.4.2.1.2` (`doc p.37 / pdf p.66`, sequence, selection, iteration statements) | **`direct`** | Interactive BODMAS/operator-precedence debugging labs, compound Boolean conditions (`and`/`or`/`not`), and loop-driven arithmetic accumulators. | Multi-function modular decomposition and exception handling (`try/except`). |
| **JHS 3 (B9) — Binary, IDE Tools & Pseudocode Bridge** | `B9.4.1.1.1` (`doc p.53 / pdf p.82`, decimal-to-binary conversion); `B9.4.1.1.2` (`doc p.53 / pdf p.82`, IDE tools); `B9.4.2.1.1` (`doc p.54 / pdf p.83`, flowchart & Pseudocode with sequence/selection/iteration); `B9.4.2.1.2` (`doc p.54 / pdf p.83`, translate Flowchart ↔ Pseudocode) | **`direct`** (Pseudocode/binary) / **`partial`** (flowchart authoring via `process-stepper` or future visual flowchart view) | Dual-tab Python + Cambridge-compatible Pseudocode challenges (`code-playground`), decimal-to-binary algorithm builder, IDE debugger/console literacy. | NumPy/Matplotlib data-visualisation labs (`256 MiB` bounded WASM sandbox), asymptotic efficiency comparisons (linear vs binary search). |
| **SHS / Advanced Track** | `NACCA-SHS-MATH-2023-09`: `2.2.2.CS.1 / 2.2.2.LI.2–3` (`doc p.202–203 / pdf p.204–205`, AP & GP sequences/sums); `NACCA-SHS-COMP-CURR-PENDING` & `CAMBRIDGE-0478/9618-PENDING` (`pending-source-verification`) | **`partial`** (Math computation) / **`pending-source-verification`** (SHS Computing) | Sequence/series calculators (AP/GP `n`th term and partial sums) verified against exact rational formulas. | Recursive algorithms, simulation modelling, Cambridge 0478/9618 exam-style trace tables (pending official syllabus verification). |

---

## 2. Logic Lab

**Primary Curriculum Anchor:** JHS Computing logical operators & binary data (`NACCA-JHS-COMP-2020-09`), SHS Mathematics sets/De Morgan's Law & logical reasoning (`NACCA-SHS-MATH-2023-09`), and supplementary SHS Year 1 hardware/bit-pattern context (`MOE-SHS-COMP-TM-Y1B1-2024`).

| Module Track | Verified Authoritative Indicators (Source & Pages) | Coverage Target | Curriculum-Required Activities | Beyond-Curriculum Enrichment |
|---|---|---|---|---|
| **Boolean Operators & Expressions (JHS B8–B9)** | `B8.4.1.1.1` (`doc p.36 / pdf p.65`, logical & arithmetic operators, operator precedence); `B9.4.1.1.1` (`doc p.53 / pdf p.82`, decimal-to-binary data representation) | **`direct`** | Interactive truth-table verification and `rule-explorer` / `boolean-circuit` (`construction-lab` `1.1.0` LIVE) gates (`AND`, `OR`, `NOT`, `XOR`) with binary `1`/`0` badges. | Multi-gate combinational simplification (NAND/NOR universality, half-adder/full-adder circuits). |
| **Set Laws & De Morgan's Law (SHS Year 1)** | `NACCA-SHS-MATH-2023-09` · `1.1.1.CS.2 / 1.1.1.LI.3` (`doc p.35 / pdf p.37`, three-set equations and De Morgan's Law) | **`direct`** | Equivalence lab proving $\neg(A \lor B) \equiv \neg A \land \neg B$ and $\neg(A \land B) \equiv \neg A \lor \neg B$ via identical truth tables in `boolean-circuit` (`functional-equivalence` grading mode). | Karnaugh map (K-map) minimisation (beyond NaCCA Math; pending Cambridge 9618 verification). |
| **Logical Reasoning & Valid Arguments (SHS Year 3)** | `NACCA-SHS-MATH-2023-09` · `3.1.2.CS.1 / 3.1.2.LI.1–2` (`doc p.303 / pdf p.305`, logical reasoning, establishing valid arguments & drawing logical conclusions) | **`partial`** (formal propositional validity via truth tables; prose argument evaluation via rubric) | Premise-to-conclusion truth-table checker in `rule-explorer` and `boolean-circuit`, testing tautologies and counterexamples. | Predicate logic notation and formal proof trees. |
| **Supplementary SHS Computing Context** | *Supplementary only (not authoritative curriculum):* `MOE-SHS-COMP-TM-Y1B1-2024` · `1.1.1.LI.1` (`doc p.13 / pdf p.18`, data as bit patterns) & `1.1.1.LI.3` (`doc p.35 / pdf p.40`, CPU Arithmetic Logic Unit) | *Supplementary* | Connect Logic Lab ALU/bit-pattern visualisations to Year 1 Computer Architecture lessons without claiming full SHS Computing syllabus coverage. | 8-bit two's-complement arithmetic visualiser. |

---

## 3. Grid Navigator

**Primary Curriculum Anchor:** `NACCA-JHS-MATH-2020-09` Coordinate Geometry, Bearings, Vectors, and 2D Transformations + `NACCA-JHS-COMP-2020-09` Algorithmic Sequencing.

| Track | Verified Authoritative Indicators (Source & Pages) | Coverage Target | Curriculum-Required Activities | Beyond-Curriculum Enrichment |
|---|---|---|---|---|
| **Number Plane & Coordinates (JHS B7)** | `B7.2.1.1.4` (`doc p.31 / pdf p.61`, locate points on the number plane); `B7.3.2.1.3` (`doc p.63 / pdf p.93`, draw rectangles/triangles on a square grid) | **`direct`** | Interactive waypoint navigation across all 4 quadrants; plotting ordered pairs `(x, y)` to trace geometric boundaries. | Shortest-path step-count optimisation on weighted grids. |
| **Bearings & Vectors (JHS B7–B9 & SHS 1)** | `B7.3.2.3.1` (`doc p.67 / pdf p.97`, three-digit bearings); `B7.3.2.3.2` (`doc p.69 / pdf p.99`, back bearings); `B7.3.2.3.3` & `B7.3.2.3.5` (`doc p.70–71 / pdf p.100–101`, vector as movement along bearing, column ↔ magnitude-bearing conversion); `B8.3.2.2.1` (`doc p.149 / pdf p.179`, vector addition/subtraction/scalar multiplication); `B9.3.2.1.4` (`doc p.207 / pdf p.237`, position vectors); `1.3.2.CS.1 / 1.3.2.LI.2` (`doc p.111 / pdf p.113`, directed line segments & bearings) | **`direct`** | Dual-mode navigation missions: navigate by 3-digit clockwise bearing from North `(dist, 045°)` OR by component vector $\binom{dx}{dy}$, computing resultant displacement and back bearing. | Autonomous obstacle-avoidance pathfinding algorithms (BFS/DFS heuristic previews). |
| **2D Transformations on Coordinate Grid (JHS B7–B9 & SHS 2)** | `B7.3.3.1.2` (`doc p.73 / pdf p.103`, reflection); `B7.3.3.1.3` (`doc p.75 / pdf p.105`, translation by vector); `B8.3.3.1.2` (`doc p.152 / pdf p.182`, rotation); `B9.3.3.1.2` (`doc p.210 / pdf p.240`, enlargement); `2.3.1.CS.1 / 2.3.1.LI.1–3` (`doc p.211–221 / pdf p.213–223`, successive transformations) | **`direct`** (via LIVE `geometry-constructor` + Grid Navigator integration) | Step-by-step coordinate transformation challenges verifying exact pre-image to image vertex mappings and congruence/similarity invariants. | Matrix representations of 2D linear transformations (SHS Elective / enrichment). |

---

## 4. Coding Club (Integrated Hub)

**Primary Curriculum Anchor:** `NACCA-JHS-COMP-2020-09` Strands 2, 3, and 4 (Productivity/Data, Networks/Web Literacy, Computational Thinking & Robotics Simulation).

| Hub Pillar | Verified Authoritative Indicators (Source & Pages) | Coverage Target | Curriculum-Required Activities | Beyond-Curriculum Enrichment |
|---|---|---|---|---|
| **Visual-to-Text Bridge (Art Studio + Scratch/TurboWarp)** | `B7.4.2.1.1` (`doc p.21 / pdf p.50`); `B8.4.2.1.2` (`doc p.37 / pdf p.66`); `B9.4.2.1.1–2` (`doc p.54 / pdf p.83`) | **`direct`** | Structured progression from Art Studio deterministic blocks (with live Python/Pseudocode view) → hardened TurboWarp project exploration (`P2A-061`, teacher-curated IDs) → Python Academy. | Open-ended Free Draw creative coding showcases and multi-sprite event-driven storytelling. |
| **Data, Tables & SQL Practice** | `B7.2.3.3.1` (`doc p.15 / pdf p.44`, formulas); `B8.2.4.1.1–2` (`doc p.32 / pdf p.61`, functions & complex formulas); `B9.2.4.1.1` (`doc p.48 / pdf p.77`, fields/records/tables, filtering, sorting, validation) | **`direct`** (tabular filtering/sorting concepts in SQL Lab) / **`partial`** (spreadsheet GUI operations separate from SQL) | Read-only SQL `SELECT ... WHERE ... ORDER BY` labs explicitly mapped to JHS B9 table/field/record filtering and sorting terminology. | Multi-table `JOIN` and `GROUP BY` aggregate queries (enrichment beyond JHS B9; pending Cambridge 0478 verification). |
| **Robotics & Simulation Artefacts (JHS B7–B9)** | `B7.4.3.1.1` (`doc p.22 / pdf p.51`, robotic applications); `B8.4.3.1.1` (`doc p.38 / pdf p.67`, controller/mechanical/sensors); `B9.4.3.1.1` (`doc p.55 / pdf p.84`, construct a robot artefact using simulator/emulator software pack) | **`partial`** (software simulator/turtle/grid navigation fulfils the software-emulator half of `B9.4.3.1.1`; physical hardware kits remain classroom-based) | Simulated sensor-response and path-navigation challenges in Art Studio / Grid Navigator demonstrating controller–sensor–actuator loops. | Autonomous state-machine robotics challenges. |
| **Supplementary SHS Year 1 Hardware/Networks Context** | *Supplementary only:* `MOE-SHS-COMP-TM-Y1B1-2024` Sections 1–3 (`1.1.1`–`1.1.3`, `doc p.11–120 / pdf p.16–125`) + `NACCA-JHS-COMP-2020-09` `B7.3.1.1.1–2`, `B8.3.1.1.1–2`, `B8.3.3.1.1–2` | **`partial`** (conceptual lessons via `diagram-hotspots` / `process-stepper`) | Interactive network topology (`Bus, Star, Ring, Mesh`) and threat-to-protection mapping activities inside Coding Club / Narrated Lessons. | Packet-routing visual simulations. |

---

## 5. Game Zone (Deferred Step 5H — Bounded Curriculum-Anchored Planning Only)

> **Governance Reminder:** Game Zone implementation is **deferred** and has **NOT commenced**. Per `docs/STEP_5H_CREATIVE_COMPUTATIONAL_AUDIT.md`, every Game Zone mini-game must be bounded, zero-AI-cost, zero-Firestore-spam, mobile-accessible (`360×640`), and explicitly separate curriculum-required mechanics from enrichment.

| Proposed Bounded Mini-Game Concept | Verified Authoritative Indicators (Source & Pages) | Coverage Classification | Curriculum-Required Mechanic | Beyond-Curriculum Enrichment Mechanic |
|---|---|---|---|---|
| **1. Angle & Bearing Navigator** | `B7.3.1.1.1–2` (`doc p.47–48 / pdf p.77–78`), `B7.3.2.3.1–2` (`doc p.67–69 / pdf p.97–99`), `1.3.2.CS.1 / 1.3.2.LI.2` (`doc p.111 / pdf p.113`) | **`direct`** | Steer a vessel/drone across checkpoints using exact 3-digit bearings, back bearings, and supplementary/complementary turn angles. | Wind-drift vector resultant challenge (`B8.3.2.2.1` component vector addition). |
| **2. Symmetry & Transformation Mirror Puzzle** | `B7.3.3.1.1–4` (`doc p.72–76 / pdf p.102–106`), `B8.3.3.1.2–3` (`doc p.152 / pdf p.182`), `2.3.1.CS.1 / 2.3.1.LI.1–3` (`doc p.211–221 / pdf p.213–223`) | **`direct`** | Move a tile onto a target silhouette using the minimum legal sequence of reflections, translation vectors $\binom{dx}{dy}$, and rotations ($90^\circ, 180^\circ, 270^\circ$), verifying congruence. | Par-move optimisation and composite transformation shortcuts. |
| **3. Sequence & Pattern Vault** | `B7.2.1.1.3` (`doc p.30 / pdf p.60`), `2.2.2.CS.1 / 2.2.2.LI.1–3` (`doc p.201–203 / pdf p.203–205`) | **`direct`** | Unlock stages by predicting missing terms and deriving linear/AP/GP rules from visual geometric tile sequences. | Closed-form vs iterative loop efficiency scoring. |
| **4. Algorithm & Linear Search Sprint** | `B7.4.2.1.1–2` (`doc p.21 / pdf p.50`), `B8.4.2.1.2` (`doc p.37 / pdf p.66`), `B9.4.2.1.1` (`doc p.54 / pdf p.83`) | **`direct`** | Order pseudocode/flowchart blocks (`sequence`, `selection`, `iteration`) and trace linear search step counts on unsorted datasets. | Binary search comparison mode on sorted arrays (explicitly labelled enrichment). |
| **5. Truth-Gate Circuit Breaker** | `B8.4.1.1.1` (`doc p.36 / pdf p.65`), `1.1.1.CS.2 / 1.1.1.LI.3` (`doc p.35 / pdf p.37`), `3.1.2.CS.1 / 3.1.2.LI.1–2` (`doc p.303 / pdf p.305`) | **`direct`** | Route binary signals through `AND`/`OR`/`NOT`/`XOR` gates to satisfy target truth tables and De Morgan equivalences. | Minimum-gate par challenges. |

---

## 6. Phased Sequencing & Prerequisites

1. **Immediate (This Branch — Documentation Foundation Only):** Freeze `CURRICULUM_REFERENCE_REGISTER.md`, `ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md`, `CURRICULUM_METADATA_SCHEMA.md`, authoring guide extensions, and this roadmap for coordinator/owner review.
2. **When Additional Syllabuses Are Supplied (Owner Input):** Add `NACCA-PRI-MATH`, `NACCA-PRI-COMP`, `NACCA-SHS-COMP`, and `CAMBRIDGE-0478/9618/0580` to the Reference Register and replace `pending-source-verification` entries with verified dual-page citations.
3. **Only Upon Explicit Phase B Approval (Not Commenced):** Populate `verifiedAlignments` inside `pilot-projects.ts`, add optional schema-validated `curriculumMetadata` support to the cumulative authoring kit validator, and schedule bounded partial-coverage strengthening activities (Section 4 of `ART_STUDIO_CURRICULUM_ALIGNMENT_MATRIX.md`).
