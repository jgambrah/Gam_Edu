const fs = require('fs'); const rows = JSON.parse(fs.readFileSync(process.env.TEMP + '\\edu_rows.json', 'utf8')); rows.forEach(r => { for (const k of Object.keys(r)) if (k.endsWith('id') && k !== 'id' && k.length === 3) { r.id = r[k]; } }); const by = Object.fromEntries(rows.map(r => [r.id, r]));
// responsible agent and acceptance criteria per educational finding; "ea7fd2f1 check" records what the auditor re-inspected in THIS window (static read of pilot-projects.ts at the exact SHA unless stated)
const M = {
  'P2A-084': { agent: 'Gemini (fix); Claude (re-verify); ChatGPT (second rater)', ac: 'No Layer B (conceptual check) question, option, key or explanation reveals the construction answer (turn angle, repeat count, coordinates, tile start) of the same project; a reviewer who answers Layer B correctly without reading Hint 3 still cannot copy a solution. Verified for 9/9 projects by two raters.', chk: 'Not re-inspected in this window (status from the final audit at ea7fd2f1).' },
  'P2A-085': { agent: 'Gemini', ac: 'For P6, P7, P9 the goal criteria reject every wrong program in the replayed fault set (41 genuine wrong programs accepted at ea7fd2f1 must be 0); the 16 judged-equivalent cases are documented. Independent simulator reproduces 0 false accepts.', chk: 'Not re-run in this window.' },
  'P2A-086': { agent: 'Gemini', ac: 'Every conceptual MCQ has exactly one defensible key, distractors are plausible and not eliminable by form alone, and the explanation is true; 9/9 projects, two raters.', chk: 'Not re-inspected in this window.' },
  'P2A-087': { agent: 'Gemini + Claude (JOINT_REVIEW)', ac: 'Each declared objective maps to evidence that can fail (not vacuous, e.g. P4 Pen Up); no map over-claims; P1, P2, P3, P4, P5, P6, P8 maps corrected. 9/9.', chk: 'Not re-inspected in this window.' },
  'P2A-088': { agent: 'Gemini + Claude (JOINT_REVIEW)', ac: 'Each transfer challenge differs structurally from the main project (not a mirror or pure scale change), has a goal that can be failed, and its prompt does not disclose the answer. 9/9.', chk: 'Not re-inspected in this window.' },
  'P2A-089': { agent: 'Gemini + Claude (JOINT_REVIEW); teacher review needed', ac: 'No internal layer labels or unexplained jargon in Primary-facing text (P1, P2, P3); no option over 100 characters for Primary; confirmed by a teacher of Basic 4-6.', chk: 'Not re-inspected in this window.' },
  'P2A-090': { agent: 'Gemini', ac: 'In transfer mode Debug Tip, Worked Example, Understand, Predict and Modify text refer to the transfer task, not the main project (example: P8).', chk: 'Not re-inspected in this window.' },
  'P2A-078': { agent: 'Gemini', ac: 'No route to Independent Mastery other than Hint 3 disclosure ends without the disclosure being recorded: Debug Tip, Worked Example, Layer B text, reset and project switching all behave correctly (the first four verified at ea7fd2f1; Layer B open under P2A-084).', chk: 'Behaviour verified at ea7fd2f1 in the final audit; Layer B disclosure still open (P2A-084).' },
  'P2A-081': { agent: 'Gemini + Claude', ac: 'Three assessment layers (construction, conceptual, transfer) each valid: closes when P2A-085, 086, 087, 088 are closed.', chk: 'Layers exist; validity gaps open.' },
  'P2A-082': { agent: 'Gemini + Claude', ac: 'Same as P2A-089.', chk: 'See P2A-089.' },
  'P2A-077': { agent: 'Gemini', ac: 'P2 Debug Tip says half a hexagon; worked example uses an analogous case that does not state the project answer.', chk: 'Verified closed at ea7fd2f1 in the final audit.' },
  'P2A-079': { agent: 'Gemini', ac: 'P5 text states that the four sides together cover all four quadrants and each side lies in one.', chk: 'Verified closed at ea7fd2f1.' },
  'P2A-080': { agent: 'Gemini', ac: 'P8 text distinguishes signed net turn, magnitude and total turn; right-turn star shows -720.', chk: 'Verified closed at ea7fd2f1.' },
  'P2A-083': { agent: 'Gemini', ac: 'Blank Canvas 0 segments; culturalNote exported for P3, P6, P9; P7, P9 prerequisite and objective fixes; P3 Explain not self-answering.', chk: 'Verified closed at ea7fd2f1.' },
  'P2A-066': { agent: 'Gemini + cultural expert', ac: 'Every project or template naming Adinkra, Kente, Ashanti, Asante or Ghana carries a named source or an explicit statement that it is original geometric work; preview access wording true.', chk: 'Static inspection at ea7fd2f1: culturalNote with the statement "original-geometric-inspired ... not a historical ..." present on P3, P6, P9 and the kente-motif and adinkra-star templates; art-jhs-hexagon-kente has no culturalNote (title "Regular Hexagon Tile", id still contains "kente"). No expert has reviewed any note.' },
  'P2A-067': { agent: 'Gemini', ac: 'Kente band prediction arithmetic agrees with the grader (span -120 to +110).', chk: 'Verified closed at ea7fd2f1 by content inspection: the prompt now asks for "x = -120 to x = +110"; independent simulator already confirms the solution.' },
  'P2A-068': { agent: 'Gemini + cultural expert', ac: 'No unsourced claim that a named Adinkra symbol has a stated symmetry; template cultural names disclaimed.', chk: 'Verified by content inspection at ea7fd2f1: no Gye Nyame or Nkyinkyim wording remains; all named items carry the disclaimer. Expert verification of the remaining cultural framing is still absent.' },
  'P2A-069': { agent: 'Gemini', ac: 'The hexagon extension makes no false honeycomb claim.', chk: 'Verified by content inspection at ea7fd2f1: the text now says the 60 degree repeat makes an overlapping 6-petal flower and gives translation offsets (1.5 x side, (sqrt 3 / 2) x side) for a true honeycomb. Offsets agree with a flat-topped hexagon of side 75; not drawn and checked in this window.' },
  'P2A-070': { agent: 'OWNER_DECISION (NaCCA documents) + Gemini', ac: 'Each project carries curriculum alignment metadata with registered, verified citations and honest coverage classification.', chk: 'Addressed through P2A-075/076: curriculumAlignment field present on every project, citations 19/19 verified, coverage foundational-readiness/partial. Competency not demonstrated.' },
  'P2A-072': { agent: 'Gemini + Claude', ac: 'Experiment hints withhold the value (what to vary, not the value) in 9/9 projects.', chk: 'Inspected at ea7fd2f1: all nine experiment hints are now graded. Several still name the governing rule or the target total (for example "outer repeats x outer turn = 360", "2 full rotations (720)", "add one Go To block"); whether that is acceptable guidance or disclosure needs the second rater. Judged: improved, borderline for P5, P7, P8.' },
  'P2A-073': { agent: 'Gemini + teacher', ac: 'Reading level at or below the tier ceiling for Primary (Flesch-Kincaid proxy 6.0) and one new command type per project; teacher confirmed.', chk: 'Not re-measured in this window.' },
  'P2A-075': { agent: 'Gemini', ac: 'No project claims direct coverage of a multi-part indicator; omitted sub-skills stated.', chk: 'Verified at ea7fd2f1 in the final audit; cumulative Tier-3 coverage is a plan, not demonstrated.' },
  'P2A-076': { agent: 'Gemini', ac: 'Metadata validator rejects wrong, unregistered or over-claimed alignments.', chk: 'Verified with residual P2A-091.' },
  'P2A-091': { agent: 'Gemini + Claude', ac: 'independentVerificationRef must reference a real, registered verification artefact; empty verifiedAlignments rejected; enrichment text citing an indicator code is not accepted as alignment.', chk: 'Open.' }
};
const order = ['P2A-084', 'P2A-085', 'P2A-086', 'P2A-087', 'P2A-088', 'P2A-089', 'P2A-090', 'P2A-078', 'P2A-081', 'P2A-082', 'P2A-072', 'P2A-073', 'P2A-066', 'P2A-068', 'P2A-070', 'P2A-091', 'P2A-067', 'P2A-069', 'P2A-075', 'P2A-076', 'P2A-077', 'P2A-079', 'P2A-080', 'P2A-083'];
let md = `# Phase A educational findings: consolidated report for the independent second rater (ChatGPT)

**Candidate:** \`ea7fd2f1d708da1ee845c697adaf35f2b958f1b7\` (educational content is unchanged in \`2e904664\`, which touches only the developer isolation harness). **Author:** Claude (first rater). **Date:** 2026-12-08.
**What this is not:** learner testing, teacher or cultural-expert review. The evidence base is one expert rater. No quality percentage is claimed. A dimension passes only at 9/9 projects (strictly above 95% with nine units); mathematical, programming, factual, answer and schema accuracy need 100%.
**Attached package:** \`ART_STUDIO_EDUCATIONAL_PACKAGE_ea7fd2f1_SECOND_RATER.md\` (complete learner-facing text for all nine projects and three templates: objectives, prerequisites, objective map, conceptual questions with keys and explanations, transfer challenges with goals, disclosure policy, debug tips, worked examples, prompts, hints, cultural notes). Rate against it, not against this summary.
**Responsible-agent key:** Gemini = primary developer (fixes); Claude = independent audit (re-verification); ChatGPT = second rating; owner decisions flagged.

## 1. Current educational verdict (per dimension, 9 projects, single rater)

| Dimension | Result at ea7fd2f1 | Failing units | Basis |
|---|---|---|---|
| D1 Engine, grader, solution, starter, template and schema accuracy | **9/9 (100%)** | none | independent simulator and oracle; 9 main and 9 transfer solutions simulate; starters fail their goals |
| D2 Every learner-facing statement true | 9/9 | none | every prediction, tip, example and extension re-simulated |
| D3 Age-appropriate language | **6/9 FAIL** | P1, P2, P3 | Primary-facing jargon labels (P2A-089); P3 also a 163-character option |
| D4 Objectives and prerequisites | 9/9 | none | |
| D6 Worked example correct and non-leaking | 9/9 | none | |
| D10 Diagnostic feedback names the failing property | **6/9 FAIL** | P6, P7, P9 | 338 faults replayed across 18 solutions; 41 genuine wrong programs accepted with no feedback (P2A-085); 16 judged equivalent |
| D12 Reflection sound, not self-answering | 9/9 | none | |
| D14a Grader soundness | **6/9 FAIL** | P6, P7, P9 | wrong programs accepted. The earlier 9/9 tested only solution and starter and was optimistic |
| D14b Disclosure paths (mastery integrity) | **5/9 FAIL** | P2, P6, P7, P9 | Layer B discloses answers (P2A-084), a path introduced by the correction |
| D14c Objective evidence | **2/9 FAIL** | all but P7, P9 | mirror-only or scale-only transfers, disclosing prompts, over-claiming maps (P2A-087, 088) |
| **D14 overall** | **0/9 FAIL** | all | no project passes a, b and c |
| D5, D7, D8, D9, D11, D13, D15 | carried forward from 5c9edb2a (9/9; D15 3/3 + 2/2 templates) | not re-assessed by me | content unchanged per the checklist; **second rater to rate** |

Accuracy dimensions meet 100%; **educational quality is NOT ACCEPTED** (D3, D10, D14 below threshold; one High finding open: P2A-084).

## 2. Per-project failure map (units that fail, from the sheets above)

| Project | D3 | D10 | D14a | D14b | D14c |
|---|---|---|---|---|---|
| P1 Square Garden | F | | | | F |
| P2 Colourful Triangle | F | | | F | F |
| P3 Adinkra Cross | F | | | | F |
| P4 Hexagon Tile | | | | | F (Pen Up evidence vacuous, map over-claims) |
| P5 Coordinate Diamond | | | | | F (map over-claims, scale-only transfer) |
| P6 Kente Band | | F | F | F | F (prompt discloses) |
| P7 Rosette Mandala | | F | F | F | pass |
| P8 Star Polygon | | | | | F (mirror-only transfer, prompt discloses) |
| P9 Adinkra Sunburst | | F | F | F | pass |

## 3. Findings (exact register text, responsible agent, acceptance criteria, status checked at ea7fd2f1)

`;
for (const id of order) {
  const r = by[id]; const m = M[id]; if (!r || !m) { console.error('missing', id); continue; }
  md += `### ${id}: ${r.component} (${r.severity}, class ${r.class})

- **Status in register:** ${r.status}
- **Affected:** ${r.component}
- **Exact source evidence (register):** ${r.title} Evidence: ${r.evidence}
- **Required correction:** ${r.resolution_or_next}
- **Responsible agent:** ${m.agent}
- **Acceptance criteria:** ${m.ac}
- **Status check this window:** ${m.chk}

`;
}
md += `## 4. What the second rater should do

1. Rate the attached package for D2, D3, D4, D5, D6, D7, D8, D9, D10 (using the diagnostic messages in section 6 of the package), D11, D12, D13, D15 independently, then compare with section 1 above. Record disagreements per project.
2. Rate Layer B (P2A-084) and the transfer prompts (P2A-088) with the specific question: can the construction answer be derived from this text without Hint 3?
3. Judge the borderline experiment hints named under P2A-072.
4. Do not rely on any figure here that is marked "not re-assessed".
`;
fs.writeFileSync(process.argv[2], md); console.log('written', md.length);

