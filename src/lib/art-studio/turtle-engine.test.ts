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
import { ART_FREE_DRAW_TEMPLATES, ART_STUDIO_PILOT_PROJECTS } from './pilot-projects';

describe('Art Studio deterministic turtle engine (Step 5H-R1)', () => {
  it('P2A-001: stops Claude empty-nested-repeat 360^4 repro in < 100ms via loop-iteration budget', () => {
    const empty360x4: ArtCommandNode[] = [
      {
        id: 'a',
        type: 'repeat',
        times: 360,
        body: [
          {
            id: 'b',
            type: 'repeat',
            times: 360,
            body: [
              {
                id: 'c',
                type: 'repeat',
                times: 360,
                body: [{ id: 'd', type: 'repeat', times: 360, body: [] }],
              },
            ],
          },
        ],
      },
    ];
    const t0 = Date.now();
    const res = executeArtProgram(empty360x4);
    const elapsed = Date.now() - t0;

    expect(res.ok).toBe(false);
    expect(res.limitHit).toBe(true);
    expect(res.error).toMatch(/loop iterations/i);
    expect(res.loopIterations).toBeLessThanOrEqual(ART_STUDIO_LIMITS.maxLoopIterations + 1);
    expect(elapsed).toBeLessThan(100);
  });

  it('P2A-003: preserves exact logical coordinates (no silent clamping) and closes regular n-gons n=3..12 + heptagon', () => {
    // 1. Off-viewport move does NOT silently clamp to 300
    const offView = executeArtProgram([
      { id: 'f1', type: 'forward', steps: 400 },
      { id: 'f2', type: 'forward', steps: 400 },
    ]);
    expect(offView.ok).toBe(true);
    expect(offView.finalState.x).toBe(800);
    expect(offView.finalState.y).toBe(0);
    expect(offView.segments).toHaveLength(2);
    expect(offView.offViewportSegments).toBe(2);

    // 2. Independent trigonometric oracle for regular n-gons (n = 3..12, including side-100 heptagon!)
    for (let n = 3; n <= 12; n++) {
      const turn = 360 / n;
      const side = 100;
      const res = executeArtProgram([
        {
          id: `r-${n}`,
          type: 'repeat',
          times: n,
          body: [
            { id: `f-${n}`, type: 'forward', steps: side },
            { id: `t-${n}`, type: 'turnLeft', degrees: turn },
          ],
        },
      ]);
      expect(res.ok, `n=${n} should succeed`).toBe(true);
      expect(Math.hypot(res.finalState.x, res.finalState.y)).toBeLessThan(0.05);
      const grade = gradeArtProgram(res, {
        minSegments: n,
        maxSegments: n,
        requireClosedShape: true,
        expectedNetTurnDegrees: 360,
      });
      expect(grade.passed, `n=${n} closure failed: ${JSON.stringify(grade.checks)}`).toBe(true);
    }

    // 3. Star polygons {5/2} (720 deg) and {7/3} (1080 deg)
    const star52 = executeArtProgram([
      {
        id: 's5',
        type: 'repeat',
        times: 5,
        body: [
          { id: 'f', type: 'forward', steps: 150 },
          { id: 't', type: 'turnRight', degrees: 144 },
        ],
      },
    ]);
    expect(star52.ok).toBe(true);
    expect(Math.hypot(star52.finalState.x, star52.finalState.y)).toBeLessThan(0.05);
    expect(Math.abs(star52.netTurnDegrees)).toBe(720);

    // 4. Exceeding maxLogicalCoord terminates explicitly with ok=false
    const extreme = executeArtProgram([
      { id: 'r', type: 'repeat', times: 30, body: [{ id: 'f', type: 'forward', steps: 400 }] },
    ]);
    expect(extreme.ok).toBe(false);
    expect(extreme.limitHit).toBe(true);
    expect(extreme.error).toMatch(/logical boundary/i);
  });

  it('P2A-013: rejects out-and-back lines and pen-up disconnected gaps as closed shapes', () => {
    const outAndBack = executeArtProgram([
      { id: '1', type: 'forward', steps: 100 },
      { id: '2', type: 'backward', steps: 50 },
      { id: '3', type: 'backward', steps: 50 },
    ]);
    const g1 = gradeArtProgram(outAndBack, { requireClosedShape: true, minSegments: 3 });
    expect(g1.passed).toBe(false);

    const penUpGap = executeArtProgram([
      { id: '1', type: 'forward', steps: 100 },
      { id: '2', type: 'penUp' },
      { id: '3', type: 'goto', x: 100, y: 100 },
      { id: '4', type: 'penDown' },
      { id: '5', type: 'goto', x: 0, y: 100 },
      { id: '6', type: 'goto', x: 0, y: 0 },
    ]);
    const g2 = gradeArtProgram(penUpGap, { requireClosedShape: true, minSegments: 3 });
    expect(g2.passed).toBe(false);
  });

  it('P2A-002 + Phase A: every pilot starter FAILS, every solution PASSES (9/9), all Free Draw templates run cleanly, pentagon FAILS star, and valid alternatives PASS', () => {
    expect(ART_STUDIO_PILOT_PROJECTS).toHaveLength(9);

    for (const tpl of ART_FREE_DRAW_TEMPLATES) {
      const res = executeArtProgram(tpl.program);
      expect(res.ok, `Free Draw template ${tpl.id} must execute cleanly`).toBe(true);
      if (tpl.id === 'blank') {
        expect(res.segments.length, 'Blank Canvas template must start genuinely blank (P2A-083)').toBe(0);
      } else {
        expect(res.segments.length, `Free Draw template ${tpl.id} must draw segments`).toBeGreaterThan(0);
      }
    }

    for (const proj of ART_STUDIO_PILOT_PROJECTS) {
      expect(JSON.stringify(proj.starterProgram)).not.toBe(JSON.stringify(proj.solutionProgram));

      const starterRes = executeArtProgram(proj.starterProgram);
      const starterGrade = gradeArtProgram(starterRes, proj.goal);
      expect(starterGrade.passed, `Starter MUST FAIL for ${proj.id}`).toBe(false);

      const solRes = executeArtProgram(proj.solutionProgram);
      expect(solRes.ok).toBe(true);
      const solGrade = gradeArtProgram(solRes, proj.goal);
      expect(solGrade.passed, `Solution MUST PASS for ${proj.id}: ${JSON.stringify(solGrade.checks)}`).toBe(true);
    }

    // Pentagon (72 deg x 5 = 360 deg) explicitly fails the 5-pointed star challenge (720 deg)
    const starProj = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-advanced-star-polygon')!;
    const pentagonGrade = gradeArtProgram(executeArtProgram(starProj.starterProgram), starProj.goal);
    expect(pentagonGrade.passed).toBe(false);

    // Mathematically equivalent alternative: Square turning RIGHT 90 deg instead of LEFT 90 deg
    const sqProj = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-primary-square-garden')!;
    const rightSquare = executeArtProgram([
      {
        id: 'r',
        type: 'repeat',
        times: 4,
        body: [
          { id: 'f', type: 'forward', steps: 110 },
          { id: 't', type: 'turnRight', degrees: 90 },
        ],
      },
    ]);
    expect(gradeArtProgram(rightSquare, sqProj.goal).passed).toBe(true);
  });

  it('P2A-016: Python & Pseudocode previews emit matching initial colour/width preamble', () => {
    const py = emitPythonTurtleCode([{ id: '1', type: 'forward', steps: 50 }]);
    expect(py).toContain('t.pencolor("#4F46E5")');
    expect(py).toContain('t.pensize(3)');
    expect(py).toContain('t.forward(50)');

    const pseudo = emitPseudocodeTurtle([{ id: '1', type: 'forward', steps: 50 }]);
    expect(pseudo).toContain('helper procedures');
    expect(pseudo).toContain('CALL SetColour("#4F46E5")');
    expect(pseudo).toContain('CALL SetPenWidth(3)');
    expect(pseudo).toContain('CALL Forward(50)');
  });

  it('rejects malformed or unsafe AST nodes before execution', () => {
    expect(validateArtProgram('not-an-array').ok).toBe(false);
    expect(validateArtProgram([{ id: 'bad', type: 'eval' }]).ok).toBe(false);
    expect(validateArtProgram([{ id: 'c', type: 'setColor', color: 'javascript:alert(1)' }]).ok).toBe(false);
    expect(validateArtProgram([{ id: 'f', type: 'forward', steps: Number.NaN }]).ok).toBe(false);
  });

  it('Step 5H-R2: rejects rectangles, rhombuses, right triangles, and overlapping rosettes', () => {
    const sqGoal = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-primary-square-garden')!.goal;
    const rect: ArtCommandNode[] = [
      {
        id: 'r1',
        type: 'repeat',
        times: 2,
        body: [
          { id: 'f1', type: 'forward', steps: 150 },
          { id: 't1', type: 'turnLeft', degrees: 90 },
          { id: 'f2', type: 'forward', steps: 90 },
          { id: 't2', type: 'turnLeft', degrees: 90 },
        ],
      },
    ];
    expect(gradeArtProgram(executeArtProgram(rect), sqGoal).passed).toBe(false);

    const rhombus: ArtCommandNode[] = [
      {
        id: 'rh1',
        type: 'repeat',
        times: 2,
        body: [
          { id: 'rf1', type: 'forward', steps: 100 },
          { id: 'rt1', type: 'turnLeft', degrees: 60 },
          { id: 'rf2', type: 'forward', steps: 100 },
          { id: 'rt2', type: 'turnLeft', degrees: 120 },
        ],
      },
    ];
    expect(gradeArtProgram(executeArtProgram(rhombus), sqGoal).passed).toBe(false);

    const triGoal = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-primary-colourful-triangle')!.goal;
    const rightTri: ArtCommandNode[] = [
      { id: 'c1', type: 'setColor', color: '#DC2626' },
      { id: 'g1', type: 'goto', x: 120, y: 0 },
      { id: 'c2', type: 'setColor', color: '#D97706' },
      { id: 'g2', type: 'goto', x: 0, y: 120 },
      { id: 'g3', type: 'goto', x: 0, y: 0 },
    ];
    expect(gradeArtProgram(executeArtProgram(rightTri), triGoal).passed).toBe(false);

    const rosGoal = ART_STUDIO_PILOT_PROJECTS.find((p) => p.id === 'art-advanced-rosette-mandala')!.goal;
    const unrotated: ArtCommandNode[] = [
      {
        id: 'u1',
        type: 'repeat',
        times: 12,
        body: [
          {
            id: 'u2',
            type: 'repeat',
            times: 4,
            body: [
              { id: 'uf', type: 'forward', steps: 150 },
              { id: 'ut', type: 'turnLeft', degrees: 90 },
            ],
          },
        ],
      },
    ];
    expect(gradeArtProgram(executeArtProgram(unrotated), rosGoal).passed).toBe(false);
  });
});
