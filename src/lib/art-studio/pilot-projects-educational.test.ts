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

  it('P2A-072: experimentHint withholds exact fix values (discovery, not direct instruction)', () => {
    const spoilerPattern =
      /(change .{0,35} from \d+ to \d+|fix .{0,35} from \d+ to \d+|change .{0,25} to (4|60|120|144|12|40)\b|add a final go to \(0,\s*100\))/i;
    for (const p of ART_STUDIO_PILOT_PROJECTS) {
      expect(p.experimentHint, `experimentHint in ${p.id} must not spoil exact answer`).not.toMatch(
        spoilerPattern,
      );
    }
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

    // Square & Rosette: positional closure vs heading/rotational completion
    const sq = byId.get('art-primary-square-garden')!;
    expect(sq.learningObjectives.join(' ').toLowerCase()).toContain('positional closure');
    expect(sq.learningObjectives.join(' ').toLowerCase()).toContain('heading');
    const rosette = byId.get('art-advanced-rosette-mandala')!;
    expect(rosette.learningObjectives.join(' ').toLowerCase()).toContain('positional closure');

    // Star Polygon: repeated vertices and gcd(n, k)
    const star = byId.get('art-advanced-star-polygon')!;
    expect(star.masterExtension.toLowerCase()).toContain('gcd(6, 2) = 2');
    expect(star.masterExtension.toLowerCase()).toContain('repeated vertices');

    // Exact Cambridge syllabus terminology on all Advanced projects
    for (const p of ART_STUDIO_PILOT_PROJECTS.filter((x) => x.tier === 'advanced')) {
      expect(p.curriculumAlignment.framework).toContain('Cambridge 0478 IGCSE');
      expect(p.curriculumAlignment.framework).toContain('Cambridge 9618 AS & A Level');
    }
  });
});
