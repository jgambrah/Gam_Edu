/**
 * Deterministically exports `docs/art-studio-phase-a-package.json` directly from
 * `src/lib/art-studio/pilot-projects.ts` and `src/lib/art-studio/turtle-engine.ts`
 * so the machine-readable educational package matches UI source 1:1 (P2A-083).
 */
import fs from 'node:fs';
import path from 'node:path';
import {
  ART_FREE_DRAW_TEMPLATES,
  ART_STUDIO_PILOT_PROJECTS,
  type ArtObjectiveAssessmentMap,
} from '../../src/lib/art-studio/pilot-projects';
import { ART_STUDIO_LIMITS } from '../../src/lib/art-studio/turtle-engine';

const projects = ART_STUDIO_PILOT_PROJECTS.map((p) => {
  const objectiveAssessmentMap: ArtObjectiveAssessmentMap[] = p.learningObjectives.map((obj, idx) => {
    const layers: ArtObjectiveAssessmentMap['evidenceLayers'] = [];
    // P2A-087: Only credit 'construction' for objectives that gradeArtProgram can genuinely fail/verify.
    // Purely reflective/correspondence objectives (e.g. P4 objective 2 Python-to-block comparison) are formative-reflection only.
    const isFormativeOnly = p.id === 'art-jhs-hexagon-kente' && idx === 2;
    if (!isFormativeOnly) layers.push('construction');
    if (p.conceptualCheck.assessesObjectives.includes(idx)) layers.push('conceptual');
    if (p.transferChallenge.assessesObjectives.includes(idx)) layers.push('transfer');
    layers.push('formative-reflection');
    return { objectiveIndex: idx, objectiveText: obj, evidenceLayers: layers };
  });

  return {
    ...p,
    formativeReflectionLabel: 'Explain & Reflect (Not Graded — Discuss with Your Teacher)',
    disclosurePolicy: {
      exactAnswerPaths: ['progressiveHints[2]'],
      nonDisclosingControls: ['experimentHint', 'debugTip', 'workedExample', 'conceptualCheck'],
      resetClearsDisclosureForSameProject: false,
      independentTransferPath: 'transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)',
    },
    objectiveAssessmentMap,
  };
});

const pkg = {
  schemaVersion: 'art-studio-phase-a/1.3',
  generatedAt: new Date().toISOString(),
  assessmentModel: {
    layerA: 'Construction Accuracy (deterministic gradeArtProgram; Independent Mastery vs Assisted Completion)',
    layerB: 'Conceptual Understanding (deterministic conceptualCheck MCQ; construction alone cannot award conceptual mastery)',
    layerC: 'Independent Transfer (fresh equivalent transferChallenge without Hint 3; construction on main project alone cannot award transfer mastery)',
    formativeReflection: 'explainPrompt explicitly labelled non-auto-scored formative reflection',
  },
  limits: ART_STUDIO_LIMITS,
  projects,
  freeDrawTemplates: ART_FREE_DRAW_TEMPLATES,
};

const outPath = path.resolve(process.cwd(), 'docs/art-studio-phase-a-package.json');
fs.writeFileSync(outPath, JSON.stringify(pkg, null, 2) + '\n', 'utf8');
console.log(`Exported ${projects.length} projects and ${ART_FREE_DRAW_TEMPLATES.length} Free Draw templates to ${outPath}`);
