import { describe, expect, it } from 'vitest';
import {
  ART_STUDIO_LIMITS,
  emitPseudocodeTurtle,
  emitPythonTurtleCode,
  executeArtProgram,
  gradeArtProgram,
  validateArtProgram,
  type ArtCommandNode,
} from './turtle-engine';
import { ART_STUDIO_PILOT_PROJECTS } from './pilot-projects';

describe('Art Studio deterministic turtle engine (Step 5H)', () => {
  it('draws a closed 100px square and returns to origin (0, 0)', () => {
    const program: ArtCommandNode[] = [
      {
        id: 'r1',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'f1', type: 'forward', steps: 100 },
          { id: 't1', type: 'turnLeft', degrees: 90 },
        ],
      },
    ];
    const res = executeArtProgram(program);
    expect(res.ok).toBe(true);
    expect(res.segments).toHaveLength(4);
    expect(res.usedRepeat).toBe(true);
    expect(res.finalState.x).toBe(0);
    expect(res.finalState.y).toBe(0);
    expect(res.finalState.heading).toBe(0);
    expect(res.trace).toHaveLength(8);
  });

  it('respects penUp / penDown and goto coordinates', () => {
    const program: ArtCommandNode[] = [
      { id: 'p1', type: 'penUp' },
      { id: 'g1', type: 'goto', x: 50, y: 50 },
      { id: 'p2', type: 'penDown' },
      { id: 'g2', type: 'goto', x: 100, y: 50 },
    ];
    const res = executeArtProgram(program);
    expect(res.ok).toBe(true);
    expect(res.segments).toHaveLength(1);
    expect(res.segments[0].from).toEqual({ x: 50, y: 50 });
    expect(res.segments[0].to).toEqual({ x: 100, y: 50 });
  });

  it('rejects malformed or out-of-bounds AST commands before execution', () => {
    expect(validateArtProgram('not-an-array').ok).toBe(false);
    expect(
      validateArtProgram([{ id: 'bad', type: 'eval', code: 'alert(1)' }]).ok,
    ).toBe(false);
    expect(
      validateArtProgram([{ id: 'c1', type: 'setColor', color: 'javascript:alert(1)' }]).ok,
    ).toBe(false);
    expect(
      validateArtProgram([{ id: 'f1', type: 'forward', steps: Number.NaN }]).ok,
    ).toBe(false);
    expect(
      validateArtProgram([{ id: 'g1', type: 'goto', x: 9999, y: 0 }]).ok,
    ).toBe(false);
  });

  it('enforces repeat nesting depth and executed step caps safely', () => {
    // 5 levels of nesting exceeds maxRepeatNesting (4)
    const tooDeep: ArtCommandNode[] = [
      {
        id: 'n1',
        type: 'repeat',
        times: 2,
        body: [
          {
            id: 'n2',
            type: 'repeat',
            times: 2,
            body: [
              {
                id: 'n3',
                type: 'repeat',
                times: 2,
                body: [
                  {
                    id: 'n4',
                    type: 'repeat',
                    times: 2,
                    body: [
                      {
                        id: 'n5',
                        type: 'repeat',
                        times: 2,
                        body: [{ id: 'f', type: 'forward', steps: 10 }],
                      },
                    ],
                  },
                ],
              },
            ],
          },
        ],
      },
    ];
    expect(validateArtProgram(tooDeep).ok).toBe(false);

    // Valid nesting that exceeds maxExecutedSteps (2000) stops cleanly
    const huge: ArtCommandNode[] = [
      {
        id: 'o1',
        type: 'repeat',
        times: 100,
        body: [
          {
            id: 'i1',
            type: 'repeat',
            times: 50,
            body: [{ id: 'f', type: 'forward', steps: 1 }],
          },
        ],
      },
    ];
    const res = executeArtProgram(huge);
    expect(res.ok).toBe(false);
    expect(res.limitHit).toBe(true);
    expect(res.executedSteps).toBeLessThanOrEqual(ART_STUDIO_LIMITS.maxExecutedSteps + 1);
  });

  it('emits semantically accurate read-only Python and Cambridge 0478 pseudocode', () => {
    const program: ArtCommandNode[] = [
      { id: 'c1', type: 'setColor', color: '#DC2626' },
      {
        id: 'r1',
        type: 'repeat',
        times: 3,
        body: [
          { id: 'f1', type: 'forward', steps: 80 },
          { id: 't1', type: 'turnLeft', degrees: 120 },
        ],
      },
    ];
    const py = emitPythonTurtleCode(program);
    expect(py).toContain('t.pencolor("#DC2626")');
    expect(py).toContain('for _ in range(3):');
    expect(py).toContain('    t.forward(80)');
    expect(py).toContain('    t.left(120)');

    const pseudo = emitPseudocodeTurtle(program);
    expect(pseudo).toContain('CALL SetColour("#DC2626")');
    expect(pseudo).toContain('FOR Count ← 1 TO 3');
    expect(pseudo).toContain('  CALL Forward(80)');
    expect(pseudo).toContain('NEXT Count');
  });

  it('verifies all 6 original pilot projects pass deterministic grading on their solution programs', () => {
    expect(ART_STUDIO_PILOT_PROJECTS.length).toBeGreaterThanOrEqual(6);
    const tiers = new Set(ART_STUDIO_PILOT_PROJECTS.map((p) => p.tier));
    expect(tiers.has('primary')).toBe(true);
    expect(tiers.has('jhs')).toBe(true);
    expect(tiers.has('advanced')).toBe(true);

    for (const proj of ART_STUDIO_PILOT_PROJECTS) {
      const solRes = executeArtProgram(proj.solutionProgram);
      expect(solRes.ok).toBe(true);
      const grade = gradeArtProgram(solRes, proj.goal);
      expect(grade.passed, `Solution failed for ${proj.id}: ${JSON.stringify(grade.checks)}`).toBe(true);
    }
  });
});
