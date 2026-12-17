# Art Studio — first-rater educational assessment of the nine projects

Rater: Claude (first rater, expert rubric). Candidate content: `pilot-projects.ts` as frozen at `45653336` and unchanged at `e294bfdb` (the parallel branch changes none of the Art Studio files). **This is an expert rubric assessment of the text, the grader and the interface. It is not learner testing: no learner used these projects, so no claim about learning outcomes is made.** The coordinator performs the separate review. No percentage here is a score of quality; each is "items met out of items scored", with the item list given.

Threshold applied: strictly above 95% per applicable dimension, and 100% for mathematical, programming, answer and schema accuracy. With nine projects, only 9 of 9 clears "above 95%", so one failed project fails a dimension.

## 1. Result in one table

| # | Dimension | Items met / scored | Result | Required | Status |
|---|---|---|---|---|---|
| 1 | Engine, grader, solution and schema accuracy (oracle) | 171 / 171 checks (9 projects, 3 templates, 400 random programs) | 100% | 100% | **Met** |
| 2 | Python and pseudocode correspondence | 105 / 105 | 100% | 100% | **Met** |
| 3 | **Learner-facing mathematical statements are true** | 7 / 9 projects | 77.8% | 100% | **Not met** (P2A-067, P2A-069) |
| 4 | Guided-discovery elements present (Understand, Predict, Experiment, Debug, Explain, Extension) | 54 / 54 | 100% | >95% | Met (structure only) |
| 5 | Prediction question answerable from the text given | 8 / 9 | 88.9% | >95% | **Not met** (Kente band) |
| 6 | Experiment achievable in 3 edits or fewer | 8 / 9 | 88.9% | >95% | **Not met** (Kente band needs 5 blocks) |
| 7 | **Experiment hint withholds the answer** (discovery, not instruction) | 0 / 9 | 0% | >95% | **Not met** (P2A-072) |
| 8 | Progression: at most one new command type against earlier projects | 7 / 8 (baseline project excluded) | 87.5% | >95% | **Not met** (diamond adds Pen Up, Go To and Pen Down together) |
| 9 | Reading level within tier (proxy, see 3) | 7 / 9 | 77.8% | >95% | **Not met** (Triangle 6.7 and Adinkra Cross 7.7 against a Primary proxy ceiling of 6.0) |
| 10 | Diagnostic feedback names the failing property | 9 / 9 projects; 50 seeded faults, 0 generic messages | 100% | >95% | Met on this sample |
| 11 | Curriculum alignment evidenced (NaCCA, Cambridge) | 0 / 9 | 0% | >95% | **Not met** (no alignment field or document; NaCCA documents not supplied) |
| 12 | Cultural claim has a named source | 0 / 6 items that mention Ghanaian designs | 0% | >95% | **Not met** (P2A-066) |
| 13 | Cultural claim is accurate and not misleading | 3 / 6 clear; 3 not demonstrated or doubtful | 50% | >95% | **Not met** (P2A-068) |
| 14 | Mobile usability at 360 px | fails reflow; 68 of 69 controls at least 44 px | n/a | 0 overflow | **Not met** (P2A-064) |
| 15 | Accessibility, automated | axe 0 violations in 4 runs; focus ring visible on 40 / 40 tab stops | pass | pass | Met (automated only) |
| 16 | Learner testing | none | not assessed | evidence needed | **Not assessed** |

**First-rater educational verdict: not accepted.** The mathematics engine is right; the learning material is not yet at the standard. Ten of the 15 assessed dimensions fail (3, 5 to 9 and 11 to 14). Items 3, 5 to 9 and 11 to 13 are fixable content edits, except 11 which needs the NaCCA documents.

## 2. Content and mathematical audit, project by project

Complete text is in `evidence/art-project-content.e294bfdb.json` (concept, understand, predict, experiment, debug, explain, extension, goal flags, starter and solution programs, emitted Python and pseudocode). Screenshots (desktop 1280 and mobile 360, starter and after Run) are in `evidence/art-ui-shots/projects/` (36 images).

| Project (tier) | Concept | Statements true? | Notes |
|---|---|---|---|
| Square Garden Path (Primary) | 4 equal sides, 4 × 90° = 360° | Yes | clean; experiment states "change 3 to 4" |
| Two-Colour Triangle Pennant (Primary) | exterior angle 120° | Yes | "half a hexagon" debug tip is correct (three 60° turns draw half a hexagon); experiment is three edits; reading proxy 6.7 |
| Hexagon Kente Tile (JHS) | 360° ÷ n | **No, in the extension** | "Repeat inside an outer Repeat 6 with a 60° turn weaves a Kente honeycomb": six hexagons rotated 60° about one vertex overlap; a honeycomb tiles by translation (P2A-069, Low) |
| Four-Quadrant Coordinate Diamond (JHS) | coordinates | Yes | introduces three commands at once |
| Nested-Loop Rosette (Advanced) | 360° ÷ k | Yes | 12 × 4 = 48 segments correct; the Explain question gives the answer in its own code |
| Five-Pointed Star (Advanced) | 144° × 5 = 720° | Yes | "non-convex" is loose (a pentagram is a self-intersecting star polygon); the 7-point question is fair but has two star polygons {7/2} and {7/3} |
| Adinkra Four-Way Symmetry Cross (Primary) | 4-fold symmetry | Maths yes | Cultural claim doubtful (see 4); reading proxy 7.7 |
| Ashanti Kente Tile Band (JHS) | translation, pen control | **No** | Predict asks where the third tile starts "so the band spans -120 to +120". Tiles are 70 wide at x = -120, -40, 40, so the band spans -120 to +110. The grader's own target (40, -35) and width test (220) agree with 110, not 120 (P2A-067, Medium) |
| Golden Sunburst (Advanced) | 12 × 30° with triangles | Yes | the "central 12-sided star" is consistent with two interleaved hexagons ({12/2}); I did not prove it formally |

## 3. Reading level (proxy, not a human judgement)

Flesch-Kincaid grade on all learner-facing text per project (`evidence/art-readability.e294bfdb.json`; crude on text with numerals and symbols). Primary: 4.4, 6.7, 7.7; JHS: 5.9, 5.2, 7.3; Advanced: 8.7, 4.9, 9.8. I used 6.0 / 8.0 / 10.0 as proxy ceilings for Basic 4-6, 7-9 and SHS. Words such as "exterior angles", "rotational symmetry" and "decomposition" appear in Primary text; the Primary Triangle card states "exterior angles (120°)" before the term is explained. No teacher or learner has judged readability; no author-supplied evidence exists.

## 4. Cultural attribution evidence

Six items mention Ghanaian designs (Hexagon Kente Tile, Adinkra Cross, Kente Band, Golden Sunburst Adinkra, and the Kente Diamond and Adinkra Starburst Free Draw templates). **None carries a named source** (no source or attribution field, no "Source:" text; test R66b). Specific concerns, which I could not check against a named source in this session and which need a person with Adinkra and Kente expertise:
* The Adinkra Cross says "Many Ghanaian Adinkra symbols (like Gye Nyame & Nkyinkyim motifs) use 4-way rotational symmetry". To my knowledge neither is described as four-fold symmetric, so this should be sourced or reworded (P2A-068).
* The "Kente Diamond Motif" template draws eight rotated squares, not a diamond weave; the "Adinkra Starburst" is an {8/3} star polygon with no link to a named symbol.
* Calling a plain geometric figure "Adinkra" or "Kente" risks teaching that the design is the cultural object.
The Kente band's general statement (strips woven and sewn side by side) is accurate at a general level but unsourced.

## 5. Guided discovery and experimentation

All nine have the six elements and the interface has a "My Prediction" box, a Debug Tip and Restore Starter. The prediction is typed before Run and kept after it, but the studio does not compare it with the result (informational). The weakness is design: in all nine projects the Experiment hint states the exact fix ("Change the Repeat count from 3 to 4", "Fix the turning angle ... to 144°"), directly after a Predict question, so the learner is told the answer rather than discovering it (P2A-072). The challenge-check messages are specific and name the failing property; the net-turning message states the target total ("expected 360°"), which is the goal, not the program.

## 6. Diagnostic feedback

Fifty seeded faults (wrong repeat count, wrong turn, wrong side length, missing last command, pen left up, empty program) across the nine projects: 45 rejected with specific messages ("Drew 8 lines.", "Turned 0° total (expected 360°)", "Turtle did not pass near (40, -35)"), 0 generic. Five faults were not rejected; I judged them valid equivalents (a trailing turn, a later pen-down, no size flag in the Kente band goal). One judgement, no second rater.

## 7. What was not assessed

Learner testing; teacher review of age-appropriateness and readability; NaCCA and Cambridge alignment (no documents); Ghanaian cultural expert review; screen reader; physical phones and tablets; real Safari; Firefox (would not launch on this machine).

## 8. Materials for the coordinator

`art-project-content.e294bfdb.json`, `art-readability.e294bfdb.json`, `art-feedback-audit.45653336.txt`, `art-python-correspondence.45653336.txt`, `art-acceptance-oracle.45653336.txt`, screenshots `art-ui-shots/projects/*.jpg`, `art-project-ui-checks.e294bfdb.json` (challenge-check text after Run), and the regression script `phaseA-regression-p2a064-066.mjs` (R66b lists the items lacking sources).
