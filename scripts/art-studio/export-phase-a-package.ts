/**
 * Version-aware, deterministic Art Studio Phase A package exporter (`art-studio-phase-a/1.10`).
 *
 * - Default target is the cumulative v1.10 package (`docs/art-studio-phase-a-package-v1.10.json`).
 * - NEVER overwrites the frozen historical v1.9 package (`docs/art-studio-phase-a-package.json`).
 * - Canonical byte convention: UTF-8 (no BOM) with LF (`\n`) line endings.
 *
 * Usage:
 *   node ./node_modules/tsx/dist/cli.mjs scripts/art-studio/export-phase-a-package.ts --verify-parity
 *   node ./node_modules/tsx/dist/cli.mjs scripts/art-studio/export-phase-a-package.ts --out=docs/art-studio-phase-a-package-v1.10.json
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

const FROZEN_V19_REL = 'docs/art-studio-phase-a-package.json';
const DEFAULT_V110_REL = 'docs/art-studio-phase-a-package-v1.10.json';
const DEFAULT_MD_REL = 'docs/ART_STUDIO_SECOND_RATER_PACKAGE_V1_10.md';

const args = process.argv.slice(2);
const verifyParity = args.includes('--verify-parity') || args.includes('--check');
const writeMd = args.includes('--write-md');
const outArg = args.find((a) => a.startsWith('--out='))?.slice('--out='.length);
const generatedAtArg = args.find((a) => a.startsWith('--generated-at='))?.slice('--generated-at='.length);

const targetRel = outArg ?? DEFAULT_V110_REL;
const targetAbs = path.resolve(process.cwd(), targetRel);
const frozenV19Abs = path.resolve(process.cwd(), FROZEN_V19_REL);

if (path.normalize(targetAbs) === path.normalize(frozenV19Abs)) {
  console.error(`Refusing to overwrite frozen historical v1.9 package: ${FROZEN_V19_REL}`);
  process.exit(1);
}

type ExportedObjectiveMap = ArtObjectiveAssessmentMap & {
  conceptualCheckId?: string;
};

const projects = ART_STUDIO_PILOT_PROJECTS.map((p) => {
  const additional = p.additionalConceptualChecks ?? [];
  const objectiveAssessmentMap: ExportedObjectiveMap[] = p.learningObjectives.map((obj, idx) => {
    const layers: ArtObjectiveAssessmentMap['evidenceLayers'] = [];
    const isNonConstructionObjective = p.id === 'art-jhs-hexagon-kente' && idx === 2;
    if (!isNonConstructionObjective) layers.push('construction');

    const assessedByPrimary =
      p.conceptualCheck.assessesObjectives.includes(idx) ||
      p.reassessmentCheck.assessesObjectives.includes(idx);
    const matchingAdditional = additional.find(
      (chk) =>
        chk.primary.assessesObjectives.includes(idx) ||
        chk.reassessment.assessesObjectives.includes(idx),
    );
    if (assessedByPrimary || matchingAdditional) {
      layers.push('conceptual');
    }
    if (p.transferChallenge.assessesObjectives.includes(idx)) layers.push('transfer');
    layers.push('formative-reflection');

    const entry: ExportedObjectiveMap = {
      objectiveIndex: idx,
      objectiveText: obj,
      evidenceLayers: layers,
    };
    if (p.id === 'art-jhs-hexagon-kente' && idx === 1) {
      entry.conceptualCheckId = 'primary-pen-up';
    } else if (matchingAdditional) {
      entry.conceptualCheckId = matchingAdditional.id;
    }
    return entry;
  });

  const { additionalConceptualChecks, ...baseProject } = p;
  return {
    ...baseProject,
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
    ...(additionalConceptualChecks ? { additionalConceptualChecks } : {}),
  };
});

const existingV110 = fs.existsSync(targetAbs)
  ? JSON.parse(fs.readFileSync(targetAbs, 'utf8'))
  : null;

const pkg = {
  schemaVersion: 'art-studio-phase-a/1.10',
  supersedesSchemaVersion: 'art-studio-phase-a/1.9',
  preservedHistoricalPackage: FROZEN_V19_REL,
  generatedAt: generatedAtArg ?? existingV110?.generatedAt ?? new Date().toISOString(),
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
    p2a087Resolution:
      'Option A: Project 4 separates Objective [1] (Pen Up placement) and Objective [2] (Repeat 6 to Python for _ in range(6): equivalence) into dedicated non-overlapping Layer B conceptual + reassessment checks, while preserving non-vacuous requirePenUpAtEnd grading (segments.length > 0 && finalState.penDown === false).',
  },
  limits: ART_STUDIO_LIMITS,
  projects,
  freeDrawTemplates: ART_FREE_DRAW_TEMPLATES,
};

const canonicalLfJson = (JSON.stringify(pkg, null, 2) + '\n').replace(/\r\n/g, '\n');
const generatedSha256 = crypto.createHash('sha256').update(canonicalLfJson, 'utf8').digest('hex');

if (verifyParity) {
  if (!existingV110) {
    console.error(`Parity check failed: ${targetRel} does not exist.`);
    process.exit(1);
  }
  const committedCanonical = (JSON.stringify(existingV110, null, 2) + '\n').replace(/\r\n/g, '\n');
  const committedSha256 = crypto.createHash('sha256').update(committedCanonical, 'utf8').digest('hex');
  if (canonicalLfJson !== committedCanonical) {
    console.error(`Parity mismatch against ${targetRel}!`);
    console.error(`  Generated LF SHA-256: ${generatedSha256}`);
    console.error(`  Committed LF SHA-256: ${committedSha256}`);
    process.exit(1);
  }
  console.log(`VERIFIED 100% PARITY: exporter reproduces ${targetRel} identically.`);
  console.log(`Canonical LF UTF-8 SHA-256: ${generatedSha256}`);
  process.exit(0);
}

fs.writeFileSync(targetAbs, canonicalLfJson, 'utf8');
console.log(`Exported ${projects.length} projects and ${ART_FREE_DRAW_TEMPLATES.length} Free Draw templates to ${targetRel}`);
console.log(`Canonical LF UTF-8 SHA-256: ${generatedSha256}`);

if (writeMd) {
  const mdLines: string[] = [
    '# GAM EDU — Art Studio Phase A Second-Rater Educational Package (`art-studio-phase-a/1.10`)',
    '',
    `- **Schema Version:** \`${pkg.schemaVersion}\` (supersedes \`${pkg.supersedesSchemaVersion}\`; frozen v1.9 preserved at \`${FROZEN_V19_REL}\`)`,
    `- **Raw JSON Export:** \`${targetRel}\``,
    `- **Canonical LF UTF-8 SHA-256:** \`${generatedSha256}\``,
    `- **Guided Projects:** ${projects.length} | **Free Draw Templates:** ${ART_FREE_DRAW_TEMPLATES.length}`,
    '',
  ];
  const mdAbs = path.resolve(process.cwd(), DEFAULT_MD_REL);
  fs.writeFileSync(mdAbs, mdLines.join('\n').replace(/\r\n/g, '\n'), 'utf8');
  console.log(`Generated Markdown summary at ${DEFAULT_MD_REL}`);
}
