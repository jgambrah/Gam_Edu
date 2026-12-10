/**
 * Deterministically exports:
 *   1. `docs/art-studio-phase-a-package.json` (schema `art-studio-phase-a/1.5`)
 *   2. `docs/ART_STUDIO_SECOND_RATER_PACKAGE_V1_5.md` (complete standalone Markdown second-rater package)
 * directly from `src/lib/art-studio/pilot-projects.ts` and `src/lib/art-studio/turtle-engine.ts`
 * so both machine-readable JSON and Markdown second-rater views match UI source 1:1 (P2A-083).
 */
import crypto from 'node:crypto';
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
    // P2A-087 & Section 7: Only credit 'construction' for objectives that gradeArtProgram can genuinely fail/verify.
    // P4 Objective 2 (Python counted-iteration correspondence) is deterministically assessed via conceptualCheck + reassessmentCheck (not reflection-only).
    const isNonConstructionObjective = p.id === 'art-jhs-hexagon-kente' && idx === 2;
    if (!isNonConstructionObjective) layers.push('construction');
    if (
      p.conceptualCheck.assessesObjectives.includes(idx) ||
      p.reassessmentCheck.assessesObjectives.includes(idx)
    ) {
      layers.push('conceptual');
    }
    if (p.transferChallenge.assessesObjectives.includes(idx)) layers.push('transfer');
    layers.push('formative-reflection');
    return { objectiveIndex: idx, objectiveText: obj, evidenceLayers: layers };
  });

  return {
    ...p,
    formativeReflectionLabel: 'Explain & Reflect (Not Graded — Discuss with Your Teacher)',
    disclosurePolicy: {
      exactAnswerPaths: ['progressiveHints[2]'],
      nonDisclosingControls: ['experimentHint', 'debugTip', 'workedExample', 'conceptualCheck', 'reassessmentCheck'],
      resetClearsDisclosureForSameProject: false,
      independentTransferPath: 'transferChallenge (structurally distinct problem; Hints, Debug Tip & Worked Example hidden)',
      conceptualMasteryRecoveryPath:
        'reassessmentCheck (fresh unseen equivalent MCQ; retains conceptAssistedProjectIds history while permitting independent mastery on the unseen item)',
    },
    objectiveAssessmentMap,
  };
});

const pkg = {
  schemaVersion: 'art-studio-phase-a/1.9',
  generatedAt: new Date().toISOString(),
  assessmentModel: {
    layerA:
      'Guided Practice Completed vs Assisted Completion (deterministic gradeArtProgram with ±0.5 px dimensional/side-length precision; guided build alone NEVER awards Independent Mastery)',
    layerB:
      'Concept Understood vs Reassessment Passed vs Assisted Review (per-project session-persisted deterministic conceptualCheck MCQ, max 2 tries; immediate disclosure tracking on 2nd miss survives project switching; fresh equivalent reassessmentCheck bounded to 2 tries)',
    layerC:
      'Independent Transfer (fresh unfamiliar transferChallenge with Hints, Debug Tip & Worked Example hidden)',
    independentMastery:
      'Independent Mastery is awarded ONLY when both conceptual mastery (Concept Understood or Reassessment Passed) AND Independent Transfer are earned',
    formativeReflection: 'explainPrompt explicitly labelled non-auto-scored formative reflection',
  },
  limits: ART_STUDIO_LIMITS,
  projects,
  freeDrawTemplates: ART_FREE_DRAW_TEMPLATES,
};

const jsonText = JSON.stringify(pkg, null, 2) + '\n';
const outPath = path.resolve(process.cwd(), 'docs/art-studio-phase-a-package.json');
fs.writeFileSync(outPath, jsonText, 'utf8');
const sha256 = crypto.createHash('sha256').update(jsonText, 'utf8').digest('hex');

// Generate standalone Markdown second-rater package directly from the exact exported payload
const mdLines: string[] = [];
mdLines.push('# GAM EDU — Art Studio Phase A Second-Rater Educational Package (`art-studio-phase-a/1.9`)');
mdLines.push('');
mdLines.push(`- **Schema Version:** \`${pkg.schemaVersion}\``);
mdLines.push(`- **Raw JSON Export:** \`docs/art-studio-phase-a-package.json\``);
mdLines.push(`- **JSON SHA-256 (LF UTF-8):** \`${sha256}\``);
mdLines.push(`- **Guided Projects:** ${projects.length} | **Free Draw Templates:** ${ART_FREE_DRAW_TEMPLATES.length}`);
mdLines.push('');
mdLines.push('## Assessment Model');
mdLines.push('');
mdLines.push(`- **Layer A (Construction):** ${pkg.assessmentModel.layerA}`);
mdLines.push(`- **Layer B (Conceptual + Reassessment):** ${pkg.assessmentModel.layerB}`);
mdLines.push(`- **Layer C (Independent Transfer):** ${pkg.assessmentModel.layerC}`);
mdLines.push(`- **Formative Reflection:** ${pkg.assessmentModel.formativeReflection}`);
mdLines.push('');
mdLines.push('## Guided Projects (9)');
mdLines.push('');

projects.forEach((p, idx) => {
  mdLines.push(`### P${idx + 1}: ${p.title} (\`${p.id}\`)`);
  mdLines.push('');
  mdLines.push(`- **Tier / Level:** ${p.tier.toUpperCase()} (${p.tierLabel}) | **Concept Focus:** ${p.conceptFocus}`);
  mdLines.push(`- **Curriculum Alignment:** ${p.curriculumAlignment.topicArea} (${p.curriculumAlignment.framework}, status: \`${p.curriculumAlignment.status}\`) — ${p.curriculumAlignment.note}`);
  if (p.culturalNote) {
    mdLines.push(`- **Cultural / Design Note:** ${p.culturalNote.statement}`);
  }
  mdLines.push(`- **1. Understand:** ${p.understand}`);
  mdLines.push(`- **2. Predict:** ${p.predictPrompt}`);
  mdLines.push(`- **3. Modify & Observe:** ${p.experimentHint}`);
  mdLines.push(`- **Debug Tip:** ${p.debugTip}`);
  mdLines.push(`- **Prerequisites:** ${p.prerequisites.join(' | ')}`);
  mdLines.push('- **Learning Objectives & Evidence Layers:**');
  p.objectiveAssessmentMap.forEach((m) => {
    mdLines.push(`  - Obj ${m.objectiveIndex}: ${m.objectiveText} — \`[${m.evidenceLayers.join(', ')}]\``);
  });
  mdLines.push(`- **Worked Example (Distinct from Challenge):** **${p.workedExample.title}** — ${p.workedExample.description}`);
  p.workedExample.steps.forEach((s, i) => mdLines.push(`  ${i + 1}. ${s}`));
  mdLines.push(`  - *Key Takeaway:* ${p.workedExample.takeaway}`);
  mdLines.push('- **Progressive Hints:**');
  p.progressiveHints.forEach((h, i) => {
    const tag = i === 2 ? ' *(Exact-answer disclosure — marks Assisted Completion)*' : ' *(Non-disclosing)*';
    mdLines.push(`  - Hint ${i + 1}${tag}: ${h}`);
  });
  mdLines.push(`- **Primary Conceptual Check** (Assesses Obj \`[${p.conceptualCheck.assessesObjectives.join(', ')}]\`, Correct: Option ${p.conceptualCheck.correctIndex + 1}):`);
  mdLines.push(`  - *Q:* ${p.conceptualCheck.question}`);
  p.conceptualCheck.options.forEach((o, i) => {
    const mark = i === p.conceptualCheck.correctIndex ? ' **[CORRECT]**' : '';
    mdLines.push(`  - ${i + 1}. ${o}${mark} *(${o.length} chars)*`);
  });
  mdLines.push(`  - *Explanation:* ${p.conceptualCheck.explanation}`);
  mdLines.push(`- **Fresh Equivalent Reassessment Check** (Assesses Obj \`[${p.reassessmentCheck.assessesObjectives.join(', ')}]\`, Correct: Option ${p.reassessmentCheck.correctIndex + 1}):`);
  mdLines.push(`  - *Q:* ${p.reassessmentCheck.question}`);
  p.reassessmentCheck.options.forEach((o, i) => {
    const mark = i === p.reassessmentCheck.correctIndex ? ' **[CORRECT]**' : '';
    mdLines.push(`  - ${i + 1}. ${o}${mark} *(${o.length} chars)*`);
  });
  mdLines.push(`  - *Explanation:* ${p.reassessmentCheck.explanation}`);
  mdLines.push(`- **Independent Transfer Challenge:** **${p.transferChallenge.title}** (Assesses Obj \`[${p.transferChallenge.assessesObjectives.join(', ')}]\`)`);
  mdLines.push(`  - *Prompt:* ${p.transferChallenge.prompt}`);
  mdLines.push(`  - *Goal Spec:* \`${JSON.stringify(p.transferChallenge.goal)}\``);
  mdLines.push(`- **Main Goal Spec:** \`${JSON.stringify(p.goal)}\``);
  mdLines.push(`- **Explain & Reflect (Non-Auto-Scored):** ${p.explainPrompt}`);
  mdLines.push(`- **Independent Creative Challenge:** ${p.independentChallenge}`);
  mdLines.push(`- **Master Extension:** ${p.masterExtension}`);
  mdLines.push('');
});

mdLines.push('## Free Draw Templates (3)');
mdLines.push('');
ART_FREE_DRAW_TEMPLATES.forEach((tpl, idx) => {
  mdLines.push(`### Template ${idx + 1}: ${tpl.label} (\`${tpl.id}\`)`);
  mdLines.push(`- **Description:** ${tpl.description}`);
  mdLines.push(`- **Starter Blocks:** ${tpl.program.length} command node(s)`);
  mdLines.push('');
});

const mdPath = path.resolve(process.cwd(), 'docs/ART_STUDIO_SECOND_RATER_PACKAGE_V1_9.md');
fs.writeFileSync(mdPath, mdLines.join('\n'), 'utf8');

console.log(`Exported ${projects.length} projects and ${ART_FREE_DRAW_TEMPLATES.length} Free Draw templates to ${outPath}`);
console.log(`Generated Markdown second-rater package at ${mdPath}`);
console.log(`SHA-256 (docs/art-studio-phase-a-package.json): ${sha256}`);
