import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import {
  ART_FREE_DRAW_TEMPLATES,
  ART_STUDIO_PILOT_PROJECTS,
  type LearnerTier,
} from './pilot-projects';
import { executeArtProgram, gradeArtProgram, type ArtCommandNode } from './turtle-engine';

function countSyllables(rawWord: string): number {
  let w = rawWord.toLowerCase().replace(/[^a-z]/g, '');
  if (!w) return 0;
  if (w.length <= 3) return 1;
  w = w.replace(/(?:[^laeiouy]es|ed|[^laeiouy]e)$/, '').replace(/^y/, '');
  const m = w.match(/[aeiouy]{1,2}/g);
  return Math.max(1, m ? m.length : 1);
}

function fleschKincaidGrade(text: string): number {
  const sents = text.split(/[.!?]+(?:\s|$)/).filter((s) => s.trim().length > 0);
  const words = text
    .replace(/[^A-Za-z' -]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);
  const sy = words.reduce((acc, w) => acc + countSyllables(w), 0);
  const W = words.length;
  const S = Math.max(1, sents.length);
  return Number(((0.39 * W) / S + (11.8 * sy) / W - 15.59).toFixed(1));
}

function collectCommands(nodes: ArtCommandNode[], out = new Set<string>()): Set<string> {
  for (const n of nodes) {
    out.add(n.type);
    if (n.type === 'repeat') {
      collectCommands(n.body, out);
    }
  }
  return out;
}

describe('Art Studio Phase A Educational Quality & Regression Suite (P2A-066..073)', () => {
  it('provides complete Predict->Execute->Observe->Modify->Explain metadata for all 9 projects', () => {
    expect(ART_STUDIO_PILOT_PROJECTS).toHaveLength(9);

    for (const p of ART_STUDIO_PILOT_PROJECTS) {
      expect(p.learningObjectives.length).toBeGreaterThanOrEqual(2);
      expect(p.prerequisites.length).toBeGreaterThanOrEqual(2);
      expect(p.understand.trim().length).toBeGreaterThan(20);
      expect(p.predictPrompt.trim().length).toBeGreaterThan(20);
      expect(p.experimentHint.trim().length).toBeGreaterThan(20);
      expect(p.progressiveHints).toHaveLength(3);
      for (const h of p.progressiveHints) {
        expect(h.trim().length).toBeGreaterThan(15);
      }
      expect(p.debugTip.trim().length).toBeGreaterThan(15);
      expect(p.workedExample.title.trim().length).toBeGreaterThan(5);
      expect(p.workedExample.steps.length).toBeGreaterThanOrEqual(3);
      expect(p.workedExample.takeaway.trim().length).toBeGreaterThan(15);
      expect(p.independentChallenge.trim().length).toBeGreaterThan(20);
      expect(p.explainPrompt.trim().length).toBeGreaterThan(20);
      expect(p.masterExtension.trim().length).toBeGreaterThan(20);
      expect(p.curriculumAlignment.status).toBe('pending-verification');
      // P2A-070: must never invent NaCCA indicator codes (e.g., B4.1.2.3)
      expect(p.curriculumAlignment.note).not.toMatch(/\bB[1-9]\.\d+\.\d+/);
    }
  });

  it('P2A-002 & P2A-067: starters fail on open, solutions pass 100%, and tile-band span arithmetic equals +110', () => {
    for (const p of ART_STUDIO_PILOT_PROJECTS) {
      const starterGrade = gradeArtProgram(executeArtProgram(p.starterProgram), p.goal);
      expect(starterGrade.passed, `Starter for ${p.id} must fail on open`).toBe(false);

      const solExec = executeArtProgram(p.solutionProgram);
      const solGrade = gradeArtProgram(solExec, p.goal);
      expect(solExec.ok, `Solution for ${p.id} must execute cleanly`).toBe(true);
      expect(solGrade.passed, `Solution for ${p.id} must pass 100%`).toBe(true);
    }

    const tileBand = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-jhs-kente-band')!;
    const solExec = executeArtProgram(tileBand.solutionProgram);
    const minX = Math.min(...solExec.segments.flatMap((s) => [s.from.x, s.to.x]));
    const maxX = Math.max(...solExec.segments.flatMap((s) => [s.from.x, s.to.x]));
    expect(Math.round(minX)).toBe(-120);
    expect(Math.round(maxX)).toBe(110);
    expect(tileBand.predictPrompt).toContain('+110');
    expect(tileBand.predictPrompt).not.toContain('+120');
  });

  it('P2A-069: hexagon extension accurately distinguishes overlapping flower rotation from translation honeycomb', () => {
    const hex = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-jhs-hexagon-kente')!;
    expect(hex.masterExtension.toLowerCase()).toContain('flower');
    expect(hex.masterExtension.toLowerCase()).toContain('translate');
    expect(hex.masterExtension.toLowerCase()).not.toContain('weaves a kente honeycomb');
  });

  it('P2A-066 & P2A-068: zero unsupported historical cultural claims and transparent original-design attribution', () => {
    const forbidden = /(gye nyame|nkyinkyim|ashanti|kente diamond motif|adinkra starburst)/i;

    for (const p of ART_STUDIO_PILOT_PROJECTS) {
      const allText = [
        p.title,
        p.conceptFocus,
        p.understand,
        p.predictPrompt,
        p.experimentHint,
        ...p.progressiveHints,
        p.debugTip,
        p.explainPrompt,
        p.masterExtension,
        p.independentChallenge,
      ].join(' ');
      expect(allText, `Forbidden cultural claim in ${p.id}`).not.toMatch(forbidden);

      if (['art-primary-adinkra-cross', 'art-jhs-kente-band', 'art-advanced-adinkra-sunburst'].includes(p.id)) {
        expect(p.culturalNote?.kind).toBe('original-geometric-inspired');
        expect(p.culturalNote?.statement.toLowerCase()).toContain('original');
      }
    }

    for (const tpl of ART_FREE_DRAW_TEMPLATES) {
      const tplText = `${tpl.label} ${tpl.description}`;
      expect(tplText).not.toMatch(forbidden);
      if (tpl.id !== 'blank') {
        expect(tpl.culturalNote?.kind).toBe('original-geometric-inspired');
      }
    }
  });

  it('P2A-072 & P2A-078: experimentHint, debugTip, and workedExample withhold exact fix values across all 9 projects', () => {
    const spoilerPattern =
      /(change .{0,35} from \d+ to \d+|fix .{0,35} from \d+ to \d+|change .{0,25} to (4|60|120|144|12|40)\b|add a final go to \(0,\s*100\)|then back to \(0,\s*100\)|starting points \(-120,\s*-35\)|try 180° minus 60°)/i;
    for (const p of ART_STUDIO_PILOT_PROJECTS) {
      expect(p.experimentHint, `experimentHint in ${p.id} must not spoil exact answer`).not.toMatch(
        spoilerPattern,
      );
      expect(p.debugTip, `debugTip in ${p.id} must not spoil exact answer`).not.toMatch(
        spoilerPattern,
      );
      const workedText = [p.workedExample.title, p.workedExample.description, ...p.workedExample.steps, p.workedExample.takeaway].join(' ');
      expect(workedText, `workedExample in ${p.id} must not spoil exact answer`).not.toMatch(spoilerPattern);
    }
    // P2A-077: P2 Triangle workedExample uses a different shape and never reveals 120°
    const tri = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-primary-colourful-triangle')!;
    expect(tri.debugTip.toLowerCase()).not.toContain('stop sign');
    expect(tri.debugTip.toLowerCase()).toContain('hexagon');
    expect([tri.workedExample.description, ...tri.workedExample.steps].join(' ')).not.toContain('120°');
  });

  it('P2A-073: command progression introduces at most 1 new command type per non-baseline project', () => {
    const order: LearnerTier[] = ['primary', 'jhs', 'advanced'];
    const ordered = order.flatMap((t) => ART_STUDIO_PILOT_PROJECTS.filter((p) => p.tier === t));
    const seen = new Set<string>();

    ordered.forEach((proj, idx) => {
      const cmds = collectCommands(proj.solutionProgram);
      const fresh = [...cmds].filter((c) => !seen.has(c));
      cmds.forEach((c) => seen.add(c));
      if (idx > 0) {
        expect(
          fresh.length,
          `${proj.id} introduced ${fresh.length} new commands (${fresh.join(', ')}); max allowed is 1`,
        ).toBeLessThanOrEqual(1);
      }
    });
  });

  it('P2A-073: Flesch-Kincaid reading level stays strictly below tier ceiling (Primary < 6.0, JHS < 8.0, Advanced < 10.0)', () => {
    const ceilings: Record<LearnerTier, number> = {
      primary: 6.0,
      jhs: 8.0,
      advanced: 10.0,
    };

    for (const p of ART_STUDIO_PILOT_PROJECTS) {
      const learnerText = [
        p.conceptFocus,
        p.understand,
        p.predictPrompt,
        p.experimentHint,
        p.debugTip,
        p.explainPrompt,
        p.masterExtension,
      ].join(' ');
      const grade = fleschKincaidGrade(learnerText);
      expect(
        grade,
        `${p.id} (${p.tier}) FK grade ${grade} exceeds tier ceiling ${ceilings[p.tier]}`,
      ).toBeLessThan(ceilings[p.tier]);
    }
  });

  it('enforces coordinator mathematical and Cambridge terminology refinements across all 9 projects', () => {
    const byId = new Map(ART_STUDIO_PILOT_PROJECTS.map((p) => [p.id, p]));

    // Coordinate Diamond: vertices ON axes vs regions/edges inside quadrants
    const diamond = byId.get('art-jhs-coordinate-diamond')!;
    expect(diamond.understand.toLowerCase()).toContain('on the x- and y-axes');
    expect(diamond.understand.toLowerCase()).toContain('quadrants');

    // Four-Way Cross: geometric symmetry vs colour symmetry
    const cross = byId.get('art-primary-adinkra-cross')!;
    expect(cross.explainPrompt.toLowerCase()).toContain('shape symmetry');
    expect(cross.explainPrompt.toLowerCase()).toContain('colour symmetry');

    // Hexagon Tile: exact honeycomb lattice offsets, not arbitrary translation
    const hex = byId.get('art-jhs-hexagon-kente')!;
    expect(hex.masterExtension).toContain('1.5');
    expect(hex.masterExtension.toLowerCase()).toContain('honeycomb');

    // Square & Rosette: P2A-082 protects meaning in Primary wording (back to start spot / face same way again)
    const sq = byId.get('art-primary-square-garden')!;
    expect(sq.learningObjectives.join(' ').toLowerCase()).toContain('back to the start spot');
    expect(sq.learningObjectives.join(' ').toLowerCase()).toContain('face the same way again');
    const rosette = byId.get('art-advanced-rosette-mandala')!;
    expect(rosette.learningObjectives.join(' ').toLowerCase()).toContain('positional closure');

    // P2A-079: Diamond states each slanted side's interior lies in one quadrant and uses project names in prereqs
    expect(diamond.understand.toLowerCase()).not.toContain('sides and inside area cross all four');
    expect(diamond.understand.toLowerCase()).toContain('interior lies inside one quadrant');
    expect(diamond.prerequisites.join(' ')).not.toMatch(/Primary 2|JHS 1/);

    // P2A-080: Star Polygon Debug Tip states signed -720° and magnitude 720°
    const star = byId.get('art-advanced-star-polygon')!;
    expect(star.debugTip).toMatch(/−720°|-720°/);
    expect(star.debugTip).toContain('720°');
    expect(star.masterExtension.toLowerCase()).toContain('gcd(6, 2) = 2');
    expect(star.masterExtension.toLowerCase()).toContain('repeated vertices');

    // P2A-083: P7 prereq does not require nested loops, P9 drops unassessed scaling, P4 enforces Pen Up, Blank Canvas is blank
    expect(rosette.prerequisites.join(' ').toLowerCase()).not.toContain('nested');
    const sunburst = byId.get('art-advanced-adinkra-sunburst')!;
    expect(sunburst.conceptFocus.toLowerCase()).not.toContain('scaling');
    expect(hex.goal.requirePenUpAtEnd).toBe(true);
    const blank = ART_FREE_DRAW_TEMPLATES.find((t) => t.id === 'blank')!;
    expect(blank.program).toHaveLength(0);
    expect(executeArtProgram(blank.program).segments).toHaveLength(0);

    // Exact Cambridge syllabus terminology on all Advanced projects
    for (const p of ART_STUDIO_PILOT_PROJECTS.filter((x) => x.tier === 'advanced')) {
      expect(p.curriculumAlignment.framework).toContain('Cambridge 0478 IGCSE');
      expect(p.curriculumAlignment.framework).toContain('Cambridge 9618 AS & A Level');
    }
  });

  it('P2A-081 & P2A-083: all 9 projects have valid conceptual checks, transfer challenges (starter fails, solution passes), and exact package JSON export parity', () => {
    const pkgPath = path.resolve(process.cwd(), 'docs/art-studio-phase-a-package.json');
    const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
    expect(pkg.schemaVersion).toBe('art-studio-phase-a/1.9');
    expect(pkg.projects).toHaveLength(9);
    expect(pkg.freeDrawTemplates).toHaveLength(3);

    for (let i = 0; i < ART_STUDIO_PILOT_PROJECTS.length; i++) {
      const p = ART_STUDIO_PILOT_PROJECTS[i];
      // Layer B conceptual check & fresh equivalent reassessment check validity
      for (const chk of [p.conceptualCheck, p.reassessmentCheck]) {
        expect(chk.options).toHaveLength(4);
        expect(chk.correctIndex).toBeGreaterThanOrEqual(0);
        expect(chk.correctIndex).toBeLessThanOrEqual(3);
        expect(chk.assessesObjectives.length).toBeGreaterThanOrEqual(1);
      }
      expect(p.reassessmentCheck.question).not.toBe(p.conceptualCheck.question);

      // Layer C transfer challenge validity: starter MUST fail, solution MUST pass 100%
      const tStarter = gradeArtProgram(executeArtProgram(p.transferChallenge.starterProgram), p.transferChallenge.goal);
      expect(tStarter.passed, `Transfer starter for ${p.id} must fail on open`).toBe(false);
      const tSolExec = executeArtProgram(p.transferChallenge.solutionProgram);
      const tSolGrade = gradeArtProgram(tSolExec, p.transferChallenge.goal);
      expect(tSolExec.ok, `Transfer solution for ${p.id} must execute cleanly`).toBe(true);
      expect(tSolGrade.passed, `Transfer solution for ${p.id} must pass 100%`).toBe(true);

      // Package export parity (including culturalNote for P3, P6, P9!)
      const exported = pkg.projects[i];
      expect(exported.id).toBe(p.id);
      expect(exported.understand).toBe(p.understand);
      expect(exported.debugTip).toBe(p.debugTip);
      expect(exported.explainPrompt).toBe(p.explainPrompt);
      if (p.culturalNote) {
        expect(exported.culturalNote).toEqual(p.culturalNote);
      }
      expect(exported.objectiveAssessmentMap).toHaveLength(p.learningObjectives.length);
      expect(exported.disclosurePolicy.resetClearsDisclosureForSameProject).toBe(false);
      expect(exported.disclosurePolicy.nonDisclosingControls).toContain('conceptualCheck');
    }
  });

  it('P2A-084, P2A-086, P2A-087 & P2A-089: Layer B never discloses project answers, MCQs are balanced & short for Primary, and P4 Pen Up is non-vacuous', () => {
    const byId = new Map(ART_STUDIO_PILOT_PROJECTS.map((p) => [p.id, p]));
    const conceptText = (id: string) => {
      const c = byId.get(id)!.conceptualCheck;
      return [c.question, ...c.options, c.explanation].join(' ');
    };
    // P2A-084: No Layer B text leaks exact construction answer of the same project
    expect(conceptText('art-primary-colourful-triangle')).not.toMatch(/\b120\b/);
    expect(conceptText('art-jhs-kente-band')).not.toMatch(/\+40|\+80|\+110/);
    expect(conceptText('art-advanced-rosette-mandala')).not.toMatch(/12\s*[×x]\s*30/);
    expect(conceptText('art-advanced-star-polygon')).not.toMatch(/\b144\b/);
    expect(conceptText('art-advanced-adinkra-sunburst')).not.toMatch(/12\s+triangles|12\s*[×x]\s*30/);

    // P2A-086 & P2A-110: Balanced key distribution, Primary options concise, and NO length-rank bias (ranks 1..4 all <= 4/9)
    for (const which of ['conceptualCheck', 'reassessmentCheck'] as const) {
      const keyCounts = [0, 0, 0, 0];
      const rankCounts = [0, 0, 0, 0]; // 0=longest(rank1), 1=2nd, 2=3rd, 3=shortest(rank4)
      for (const p of ART_STUDIO_PILOT_PROJECTS) {
        const chk = p[which];
        keyCounts[chk.correctIndex] += 1;
        const ranked = chk.options
          .map((o, idx) => ({ idx, len: o.length }))
          .sort((a, b) => b.len - a.len);
        const rankIdx = ranked.findIndex((x) => x.idx === chk.correctIndex);
        rankCounts[rankIdx] += 1;
        if (p.tier === 'primary') {
          for (const opt of chk.options) {
            expect(opt.length, `Primary option too long in ${p.id}.${which}: "${opt}"`).toBeLessThan(105);
          }
        }
      }
      expect(Math.max(...keyCounts), `Key distribution skewed in ${which}`).toBeLessThanOrEqual(3);
      expect(Math.max(...rankCounts), `Length-rank bias in ${which}: ${JSON.stringify(rankCounts)}`).toBeLessThanOrEqual(4);
    }

    // Section 7: P4 Objective 2 (Python counted-iteration correspondence) is deterministically assessed via conceptualCheck + reassessmentCheck
    const pkgV15 = JSON.parse(
      fs.readFileSync(path.resolve(process.cwd(), 'docs/art-studio-phase-a-package.json'), 'utf8'),
    );
    const p4Export = pkgV15.projects.find((x: any) => x.id === 'art-jhs-hexagon-kente');
    expect(p4Export.objectiveAssessmentMap[2].evidenceLayers).toContain('conceptual');

    // P2A-087: P4 main & transfer starters must leave penDown === true so requirePenUpAtEnd is non-vacuous
    const hex = byId.get('art-jhs-hexagon-kente')!;
    expect(executeArtProgram(hex.starterProgram).finalState.penDown).toBe(true);
    expect(executeArtProgram(hex.transferChallenge.starterProgram).finalState.penDown).toBe(true);
    expect(executeArtProgram(hex.solutionProgram).finalState.penDown).toBe(false);
    expect(executeArtProgram(hex.transferChallenge.solutionProgram).finalState.penDown).toBe(false);
  });

  it('P2A-085: tightened P6, P7, and P9 graders reject geometry-changing fault mutants (outer Repeat+1, distorted inner turn, uneven tile side)', () => {
    const byId = new Map(ART_STUDIO_PILOT_PROJECTS.map((p) => [p.id, p]));
    const clone = <T,>(v: T): T => JSON.parse(JSON.stringify(v));

    // P6 Kente Band: forward+10 inside one tile loop must be rejected
    const p6 = byId.get('art-jhs-kente-band')!;
    const p6MutForward = clone(p6.solutionProgram);
    (p6MutForward[5] as any).body[0].steps = 80;
    expect(gradeArtProgram(executeArtProgram(p6MutForward), p6.goal).passed).toBe(false);

    // P6 Kente Band: inner turn altered (+5°) must be rejected
    const p6MutTurn = clone(p6.solutionProgram);
    (p6MutTurn[5] as any).body[1].degrees = 95;
    expect(gradeArtProgram(executeArtProgram(p6MutTurn), p6.goal).passed).toBe(false);

    // P7 Rosette Mandala: outer Repeat+1 (13 petals / 390°) must be rejected
    const p7 = byId.get('art-advanced-rosette-mandala')!;
    const p7MutRepeat = clone(p7.solutionProgram);
    (p7MutRepeat[2] as any).times = 13;
    expect(gradeArtProgram(executeArtProgram(p7MutRepeat), p7.goal).passed).toBe(false);

    // P7 Rosette Mandala: inner turn +5° (non-square inner polygon) must be rejected
    const p7MutInner = clone(p7.solutionProgram);
    (p7MutInner[2] as any).body[0].body[1].degrees = 95;
    expect(gradeArtProgram(executeArtProgram(p7MutInner), p7.goal).passed).toBe(false);

    // P9 Sunburst: outer Repeat+1 (13 triangles / 390°) must be rejected
    const p9 = byId.get('art-advanced-adinkra-sunburst')!;
    const p9MutRepeat = clone(p9.solutionProgram);
    (p9MutRepeat[2] as any).times = 13;
    expect(gradeArtProgram(executeArtProgram(p9MutRepeat), p9.goal).passed).toBe(false);

    // P9 Sunburst: inner turn altered (115° instead of 120°) must be rejected
    const p9MutInner = clone(p9.solutionProgram);
    (p9MutInner[2] as any).body[0].body[1].degrees = 115;
    expect(gradeArtProgram(executeArtProgram(p9MutInner), p9.goal).passed).toBe(false);

    // P2A-085 (tightened ±0.5 px): P1 transfer rejects 121x60 and 120x61 while accepting rotated 60x120
    const p1 = byId.get('art-primary-square-garden')!;
    const p1tMutLong = clone(p1.transferChallenge.solutionProgram);
    (p1tMutLong[2] as any).body[0].steps = 121;
    expect(gradeArtProgram(executeArtProgram(p1tMutLong), p1.transferChallenge.goal).passed).toBe(false);
    const p1tMutShort = clone(p1.transferChallenge.solutionProgram);
    (p1tMutShort[2] as any).body[2].steps = 61;
    expect(gradeArtProgram(executeArtProgram(p1tMutShort), p1.transferChallenge.goal).passed).toBe(false);
    const p1tRotated = clone(p1.transferChallenge.solutionProgram);
    (p1tRotated[2] as any).body[0].steps = 60;
    (p1tRotated[2] as any).body[2].steps = 120;
    expect(gradeArtProgram(executeArtProgram(p1tRotated), p1.transferChallenge.goal).passed).toBe(true);

    // P2A-085 (tightened ±0.5 px): P6 transfer misaligned tile (turnRight instead of turnLeft) & 21.5px gap must be rejected
    const p6tMutFlip = clone(p6.transferChallenge.solutionProgram);
    (p6tMutFlip[10] as any).body[1].type = 'turnRight';
    expect(gradeArtProgram(executeArtProgram(p6tMutFlip), p6.transferChallenge.goal).passed).toBe(false);
    const p6tMutGap = clone(p6.transferChallenge.solutionProgram);
    (p6tMutGap[7] as any).x = 2; // gap becomes 22px instead of 20px
    expect(gradeArtProgram(executeArtProgram(p6tMutGap), p6.transferChallenge.goal).passed).toBe(false);

    // P2A-107: Orientation-independent direct side-length verification for P2 transfer (side 75) & P4 transfer (side 55)
    const p2t = byId.get('art-primary-colourful-triangle')!;
    const p2tSmall = clone(p2t.transferChallenge.solutionProgram);
    p2tSmall.forEach((n: any) => { if (n.type === 'forward') n.steps = 65; });
    expect(gradeArtProgram(executeArtProgram(p2tSmall), p2t.transferChallenge.goal).passed).toBe(false);
    const p2tLarge = clone(p2t.transferChallenge.solutionProgram);
    p2tLarge.forEach((n: any) => { if (n.type === 'forward') n.steps = 85; });
    expect(gradeArtProgram(executeArtProgram(p2tLarge), p2t.transferChallenge.goal).passed).toBe(false);
    const p2tRotated = [{ id: 'rot-p2', type: 'turnLeft' as const, degrees: 27 }, ...clone(p2t.transferChallenge.solutionProgram)];
    expect(gradeArtProgram(executeArtProgram(p2tRotated), p2t.transferChallenge.goal).passed).toBe(true);

    const p4 = byId.get('art-jhs-hexagon-kente')!;
    const p4tSmall = clone(p4.transferChallenge.solutionProgram);
    (p4tSmall[2] as any).body[0].steps = 45;
    expect(gradeArtProgram(executeArtProgram(p4tSmall), p4.transferChallenge.goal).passed).toBe(false);
    const p4tLarge = clone(p4.transferChallenge.solutionProgram);
    (p4tLarge[2] as any).body[0].steps = 65;
    expect(gradeArtProgram(executeArtProgram(p4tLarge), p4.transferChallenge.goal).passed).toBe(false);
    // Valid rotated regular octagon (turned 22.5° before drawing) MUST pass!
    const p4tRotated = [{ id: 'rot-p4', type: 'turnLeft' as const, degrees: 22.5 }, ...clone(p4.transferChallenge.solutionProgram)];
    expect(gradeArtProgram(executeArtProgram(p4tRotated), p4.transferChallenge.goal).passed).toBe(true);

    // SR-01 & SR-02: P2 worked example does not duplicate pentagon transfer; P6 Hint 2 withholds exact x = 40
    const p2 = byId.get('art-primary-colourful-triangle')!;
    expect([p2.workedExample.title, p2.workedExample.description, ...p2.workedExample.steps].join(' ').toLowerCase()).not.toContain('pentagon');
    expect(p6.progressiveHints[1]).not.toMatch(/x\s*=\s*40/);
  });

  it('P2A-102 & P2A-103: P5 transfer strictly spans Quadrants II-IV (zero Quadrant I interior points) and P7/P8 transfers are distinct from worked examples and explain prompts', () => {
    const byId = new Map(ART_STUDIO_PILOT_PROJECTS.map((p) => [p.id, p]));

    // P2A-102: Grid-sample interior of P5 transfer triangle (-80,40), (-80,-60), (40,-60)
    const p5 = byId.get('art-jhs-coordinate-diamond')!;
    const exec5 = executeArtProgram(p5.transferChallenge.solutionProgram);
    expect(exec5.segments).toHaveLength(3);
    const [a, b, c] = [
      { x: -80, y: 40 },
      { x: -80, y: -60 },
      { x: 40, y: -60 },
    ];
    const sign = (p1: { x: number; y: number }, p2: { x: number; y: number }, p3: { x: number; y: number }) =>
      (p1.x - p3.x) * (p2.y - p3.y) - (p2.x - p3.x) * (p1.y - p3.y);
    let q1 = 0, q2 = 0, q3 = 0, q4 = 0;
    for (let x = -90; x <= 50; x += 2) {
      for (let y = -70; y <= 50; y += 2) {
        const pt = { x, y };
        const d1 = sign(pt, a, b), d2 = sign(pt, b, c), d3 = sign(pt, c, a);
        const inside = !((d1 < 0 || d2 < 0 || d3 < 0) && (d1 > 0 || d2 > 0 || d3 > 0));
        if (!inside) continue;
        if (x > 0 && y > 0) q1++;
        else if (x < 0 && y > 0) q2++;
        else if (x < 0 && y < 0) q3++;
        else if (x > 0 && y < 0) q4++;
      }
    }
    expect(q1).toBe(0);
    expect(q2).toBeGreaterThan(0);
    expect(q3).toBeGreaterThan(0);
    expect(q4).toBeGreaterThan(0);

    // P2A-103: P7 transfer (10-fold / 36°) must NOT be disclosed in P7 explainPrompt or workedExample
    const p7 = byId.get('art-advanced-rosette-mandala')!;
    expect(p7.explainPrompt).not.toMatch(/\b10\b|\b36°/);
    expect(p7.workedExample.steps.join(' ')).not.toMatch(/\b10\b|\b36°/);

    // P2A-103: P8 transfer ({9/2} / 80°) must NOT duplicate P8 workedExample ({8/3}), explainPrompt ({7/2}), or independentChallenge
    const p8 = byId.get('art-advanced-star-polygon')!;
    const p8NonTransferText = [
      p8.understand,
      p8.workedExample.title,
      p8.workedExample.steps.join(' '),
      p8.explainPrompt,
      p8.independentChallenge,
    ].join(' ');
    expect(p8NonTransferText).not.toMatch(/9-pointed|\{9\/2\}|\b80°/);
  });

  it('P2A-087 Option A: Art Studio v1.10 separates P4 Pen Up (obj 1) and Python loop correspondence (obj 2) with exact source-to-export parity while preserving v1.9 unchanged', () => {
    const v19Path = path.resolve(process.cwd(), 'docs/art-studio-phase-a-package.json');
    const v110Path = path.resolve(process.cwd(), 'docs/art-studio-phase-a-package-v1.10.json');
    const v19 = JSON.parse(fs.readFileSync(v19Path, 'utf8'));
    const v110 = JSON.parse(fs.readFileSync(v110Path, 'utf8'));

    // Historical v1.9 preserved unchanged; v1.10 is cumulative successor
    expect(v19.schemaVersion).toBe('art-studio-phase-a/1.9');
    expect(v110.schemaVersion).toBe('art-studio-phase-a/1.10');
    expect(v110.supersedesSchemaVersion).toBe('art-studio-phase-a/1.9');
    expect(v110.projects).toHaveLength(9);
    expect(v110.freeDrawTemplates).toEqual(v19.freeDrawTemplates);

    // Unrelated projects (all 8 except P4) must remain byte-for-byte identical between v1.9 and v1.10
    for (let i = 0; i < v19.projects.length; i++) {
      if (v19.projects[i].id === 'art-jhs-hexagon-kente') continue;
      expect(v110.projects[i]).toEqual(v19.projects[i]);
    }

    // P4 source-to-export parity & objective separation (positive + negative controls)
    const p4Src = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-jhs-hexagon-kente')!;
    const p4V110 = v110.projects.find((p: any) => p.id === 'art-jhs-hexagon-kente');
    expect(p4V110.conceptualCheck).toEqual(p4Src.conceptualCheck);
    expect(p4V110.reassessmentCheck).toEqual(p4Src.reassessmentCheck);
    expect(p4V110.additionalConceptualChecks).toEqual(p4Src.additionalConceptualChecks);

    // Negative control: Pen Up checks must NOT double-credit Objective [2]
    expect(p4Src.conceptualCheck.assessesObjectives).toEqual([1]);
    expect(p4Src.reassessmentCheck.assessesObjectives).toEqual([1]);
    expect(p4Src.conceptualCheck.assessesObjectives).not.toContain(2);
    expect(p4Src.reassessmentCheck.assessesObjectives).not.toContain(2);

    // Positive control: Dedicated Objective [2] check + fresh reassessment directly test Repeat 6 <-> for _ in range(6):
    expect(p4Src.additionalConceptualChecks).toHaveLength(1);
    const loopCheck = p4Src.additionalConceptualChecks![0];
    expect(loopCheck.id).toBe('python-loop-correspondence');
    expect(loopCheck.primary.assessesObjectives).toEqual([2]);
    expect(loopCheck.reassessment.assessesObjectives).toEqual([2]);
    expect(loopCheck.primary.assessesObjectives).not.toContain(1);
    expect(loopCheck.primary.options).toHaveLength(4);
    expect(loopCheck.reassessment.options).toHaveLength(4);
    expect(loopCheck.primary.question).not.toBe(loopCheck.reassessment.question);
    expect(loopCheck.primary.question).toContain('Repeat 6');
    expect(loopCheck.primary.options[loopCheck.primary.correctIndex]).toContain('for _ in range(6):');

    // Negative control: No P4 Layer B check leaks P4's target hexagon exterior angle (60°)
    const allP4ConceptText = [
      p4Src.conceptualCheck.question,
      ...p4Src.conceptualCheck.options,
      p4Src.conceptualCheck.explanation,
      p4Src.reassessmentCheck.question,
      ...p4Src.reassessmentCheck.options,
      p4Src.reassessmentCheck.explanation,
      loopCheck.primary.question,
      ...loopCheck.primary.options,
      loopCheck.primary.explanation,
      loopCheck.reassessment.question,
      ...loopCheck.reassessment.options,
      loopCheck.reassessment.explanation,
    ].join(' ');
    expect(allP4ConceptText).not.toMatch(/\b60°|\b60\b/);

    // Exported objective map covers all 3 objectives without double-crediting
    expect(p4V110.objectiveAssessmentMap).toHaveLength(3);
    expect(p4V110.objectiveAssessmentMap[1].conceptualCheckId).toBe('primary-pen-up');
    expect(p4V110.objectiveAssessmentMap[2].conceptualCheckId).toBe('python-loop-correspondence');
    expect(p4V110.objectiveAssessmentMap[2].evidenceLayers).toContain('conceptual');

    // Non-vacuous Pen Up grading negative control preserved
    const emptyPenUp = gradeArtProgram(
      executeArtProgram([{ id: 'empty-pu', type: 'penUp' }]),
      p4Src.goal,
    );
    expect(emptyPenUp.passed).toBe(false);
    expect(emptyPenUp.checks.find((c) => /pen up/i.test(c.label))?.passed).toBe(false);
  });
});
