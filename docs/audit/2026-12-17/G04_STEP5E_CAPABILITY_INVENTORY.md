# Authoritative Step 5E Geometry Capability Inventory (D-031)

- **Engine:** `construction-lab` / `geometry-constructor` (`engineVersion: '1.6.0'`, `productionVersion: '1.3.0'` — Step 5E remains NOT production-activated)
- **Pilot Fixture:** `public/preview-fixtures/step5e-geometry-extensions-pilot.json` (12 slides) + `step4f-geometry-pilot.json`
- **Verified Commit:** `0b9070c806145e55939954126a59c10dab29e882` (`origin/fix/d031-geometry-learner-completeness`)

| # | Advertised Capability | Mode / Kind / Theorem Variants | Pilot Slide(s) | Answer Integrity & Mode Support | Verification Evidence |
|---|---|---|---|---|---|
| 1 | **RHS Triangle Construction** | `compass-straightedge` (`triangle-rhs`, arc provenance) | Compass pilot / `geometry-step5e.test.tsx` | Learner constructs hypotenuse arc + vertex + segments; no pre-fill | Unit + UI positive & negative |
| 2 | **Virtual-Protractor Interaction** | `compass-straightedge` (`protractor-angle`) | `g5e-s12` + `geometry-step5e.test.tsx` | Neutral non-target start angle (`45°` or `30°`); never pre-fills target | Unit + UI + Browser |
| 3 | **Reflected Triangle Solutions** | `compass-straightedge` (`triangle-sss`, `sas`, `asa`, `rhs`) | `geometry-step5e.test.tsx` | Accepts both mirrored orientations above/below baseline AB | Engine + UI positive & negative |
| 4 | **Similarity Investigations** | `transformations` (`enlargement`) | `step4f-geometry-pilot` + `geometry-step5e.test.tsx` | Live corresponding side ratios, area ratio (`k²`), and similarity status | Engine + UI positive & negative |
| 5 | **Complete Locus Construction** | `loci-regions` (`fixed-distance-point`, `fixed-distance-line`, `equidistant-two-points`, `equidistant-intersecting-lines`, `equidistant-parallel-lines`) | `g5e-s06`, `g5e-s08`, `g5e-s09` | Both perpendicular angle-bisector loci rendered for intersecting lines; positive & negative controls for intersecting + parallel midline | Engine + UI + Browser |
| 6 | **Feasible Regions** | `loci-regions` (combined inequality constraints: `lte`, `gte`, `closer-to-p1`, `closer-to-p2`) | `g5e-s10` | 22×22 deterministic shaded feasible region + interactive point test | Engine + UI + Browser |
| 7 | **Finite-Segment Loci** | `loci-regions` (`fixed-distance-segment`) | `g5e-s07` | Exact stadium path with semicircular endpoint arcs; rejects rectangular corner | Engine + UI + Browser |
| 8 | **Circle-Theorem Visualisation & Deduction** | `circle-theorems` (Step 4F: `angle-at-centre`, `semicircle-90`, `same-segment`, `cyclic-quadrilateral`, `tangent-radius`; Step 5E: `alternate-segment`, `equal-tangents`, `chord-perp-bisector`) | `g5e-s03`, `g5e-s04`, `g5e-s05` | Reusable `interactionMode: 'exploration' \| 'deduction'` (default `'deduction'`). Deduction hides target angle in readout & wrong-answer feedback; Reset hides verified angle; Exploration preserves live derived readout | Engine + UI + Browser (Desktop/Tablet/Mobile) |
| 9 | **Cube-Net Exploration & Cuboid Metrics** | `cube-nets` (all 11 valid cube nets under rotation/reflection + cuboid SA/volume) | `g5e-s01`, `g5e-s02`, `g5e-s11` | Interactive 6×6 grid, 3D rigid-rotation foldability check, folded face labels, invalid hexomino rejection | Exhaustive 11-net + UI + Browser |
