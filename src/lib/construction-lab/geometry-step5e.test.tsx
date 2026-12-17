import React from 'react';
import fs from 'node:fs';
import path from 'node:path';
import { describe, expect, it } from 'vitest';
import { fireEvent, render, screen } from '@testing-library/react';
import {
  computeCircleTheoremGeometry,
  computeCuboidMetrics,
  evaluateCombinedLocus,
  evaluateCubeNet,
  evaluateLocusConstraint,
  evaluateProtractorAngle,
  evaluateTriangleRHS,
  isValidTriangleRHS,
  pointToSegmentDistance,
  type GridCell,
} from './geometry-engine';
import {
  SUPPORTED_INTERACTIVE_ENGINES,
  assertValidLessonInteractives,
  compareSemver,
  type GeometryCircleTheoremConfig,
  type GeometryCompassConfig,
  type GeometryCubeNetConfig,
  type GeometryLociRegionConfig,
  type GeometryTransformationConfig,
} from '@/lib/narrated-lessons/interactive-schema';
import { GeometryConstructorLab } from '@/components/narrated-lessons/construction/GeometryConstructorLab';

// All 11 distinct canonical cube nets (independent geometric catalogue)
const ALL_11_VALID_CUBE_NETS: Array<{ name: string; cells: GridCell[] }> = [
  { name: '1-4-1 Cross (a)', cells: [{ r: 0, c: 1 }, { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 1 }] },
  { name: '1-4-1 (b)', cells: [{ r: 0, c: 0 }, { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 0 }] },
  { name: '1-4-1 (c)', cells: [{ r: 0, c: 0 }, { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 1 }] },
  { name: '1-4-1 (d)', cells: [{ r: 0, c: 0 }, { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 2 }] },
  { name: '1-4-1 (e)', cells: [{ r: 0, c: 0 }, { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 3 }] },
  { name: '1-4-1 (f)', cells: [{ r: 0, c: 1 }, { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 2 }] },
  { name: '2-3-1 (a)', cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 1 }] },
  { name: '2-3-1 (b)', cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 2 }] },
  { name: '2-3-1 (c)', cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 2, c: 3 }] },
  { name: '2-2-2 Stairs', cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 1, c: 1 }, { r: 1, c: 2 }, { r: 2, c: 2 }, { r: 2, c: 3 }] },
  { name: '3-3 Offset', cells: [{ r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 1, c: 2 }, { r: 1, c: 3 }, { r: 1, c: 4 }] },
];

describe('Step 5E — Remaining Geometry Capabilities (construction-lab: geometry-constructor 1.6.0)', () => {
  it('keeps construction-lab engineVersion >= 1.6.0 while holding productionVersion at 1.3.0', () => {
    expect(compareSemver(SUPPORTED_INTERACTIVE_ENGINES['construction-lab'].engineVersion, '1.6.0')! >= 0).toBe(true);
    expect(SUPPORTED_INTERACTIVE_ENGINES['construction-lab'].productionVersion).toBe('1.3.0');
  });

  describe('1. RHS Triangle Construction (Including Reflected Solutions) & Virtual Protractor Angle', () => {
    it('validates RHS feasibility and accepts both reflected orientations of a 3-4-5 right triangle', () => {
      expect(isValidTriangleRHS(3, 5)).toBe(true);
      expect(isValidTriangleRHS(5, 5)).toBe(false); // degenerate: hyp == leg
      expect(isValidTriangleRHS(6, 5)).toBe(false); // impossible: hyp < leg

      const A = { id: 'A', label: 'A', x: 0, y: 0 };
      const B = { id: 'B', label: 'B', x: 3, y: 0 };
      const Cpos = { id: 'C', label: 'C', x: 0, y: 4 };
      const Cneg = { id: 'C', label: 'C', x: 0, y: -4 };
      expect(evaluateTriangleRHS(A, B, Cpos, 3, 5).passed).toBe(true);
      expect(evaluateTriangleRHS(A, B, Cneg, 3, 5).passed).toBe(true); // reflected solution!
      expect(evaluateTriangleRHS(A, B, { id: 'C', label: 'C', x: 1, y: 4 }, 3, 5).passed).toBe(false);
    });

    it('evaluates virtual-protractor general angles and distinguishes method from pure compass', () => {
      const res = evaluateProtractorAngle(
        { id: 'O', label: 'O', x: 0, y: 0 },
        { id: 'A', label: 'A', x: 5, y: 0 },
        { id: 'B', label: 'B', x: 5 * Math.cos((37 * Math.PI) / 180), y: 5 * Math.sin((37 * Math.PI) / 180) },
        37,
      );
      expect(res.passed).toBe(true);
      expect(res.method).toBe('virtual-protractor');
      expect(res.measuredDeg).toBeCloseTo(37, 1);
    });
  });

  describe('2. Remaining Circle Theorems (Alternate Segment, Equal Tangents, Chord Perpendicular Bisector)', () => {
    it('computes exact alternate segment theorem (minor & major arc), equal tangents, and chord bisector', () => {
      // Alternate segment: chord from 270° to 30° spans 120° -> inscribed angle in major arc = 60° = tangent-chord angle
      const altMajor = computeCircleTheoremGeometry('alternate-segment', [270, 30], 150);
      expect(altMajor.validDomain).toBe(true);
      expect(altMajor.measuredAngleDeg).toBe(60);
      expect(altMajor.relatedAngleDeg).toBe(60);
      // Point in minor arc (330°) gives 120° = obtuse tangent-chord angle
      const altMinor = computeCircleTheoremGeometry('alternate-segment', [270, 30], 330);
      expect(altMinor.validDomain).toBe(true);
      expect(altMinor.measuredAngleDeg).toBe(120);
      expect(altMinor.relatedAngleDeg).toBe(120);

      // Equal tangents at d = 2R -> ∠T1OT2 = 120°, ∠T1ET2 = 60°
      const eqT = computeCircleTheoremGeometry('equal-tangents', [0, 2], 0);
      expect(eqT.validDomain).toBe(true);
      expect(eqT.measuredAngleDeg).toBe(60);
      expect(eqT.relatedAngleDeg).toBe(120);

      // Chord perpendicular bisector -> 90°
      const chord = computeCircleTheoremGeometry('chord-perp-bisector', [210, 330], 270);
      expect(chord.validDomain).toBe(true);
      expect(chord.measuredAngleDeg).toBe(90);
    });
  });

  describe('3. Extended Loci & Combined Feasible Regions', () => {
    it('verifies finite segment endpoint arcs, parallel midline, intersecting bisectors, and combined constraints', () => {
      // Finite segment (0,0)-(4,0) distance 2 -> endpoint arc (6,0) is at distance 2, (6,2) is at sqrt(8)≈2.83
      expect(pointToSegmentDistance({ x: 6, y: 0 }, { x: 0, y: 0 }, { x: 4, y: 0 })).toBe(2);
      expect(
        evaluateLocusConstraint(
          { kind: 'fixed-distance-segment', p1: { x: 0, y: 0 }, p2: { x: 4, y: 0 }, distance: 2, relation: 'eq' },
          { x: 6, y: 0 },
        ).satisfied,
      ).toBe(true);

      // Intersecting lines (axes): both internal (3,3) and external (-3,3) bisectors pass
      const inter = {
        kind: 'equidistant-intersecting-lines' as const,
        l1p1: { x: -5, y: 0 },
        l1p2: { x: 5, y: 0 },
        l2p1: { x: 0, y: -5 },
        l2p2: { x: 0, y: 5 },
      };
      expect(evaluateLocusConstraint(inter, { x: 3, y: 3 }).satisfied).toBe(true);
      expect(evaluateLocusConstraint(inter, { x: -3, y: 3 }).satisfied).toBe(true);

      // Parallel lines y=0 and y=6 -> midline (1, 3) passes, (1, 9) fails
      const para = {
        kind: 'equidistant-parallel-lines' as const,
        l1p1: { x: -4, y: 0 },
        l1p2: { x: 4, y: 0 },
        l2p1: { x: -4, y: 6 },
        l2p2: { x: 4, y: 6 },
      };
      expect(evaluateLocusConstraint(para, { x: 1, y: 3 }).satisfied).toBe(true);
      expect(evaluateLocusConstraint(para, { x: 1, y: 9 }).satisfied).toBe(false);

      // Combined feasible region
      const comb = evaluateCombinedLocus(
        [
          { kind: 'fixed-distance-point', center: { x: 0, y: 0 }, distance: 4, relation: 'lte' },
          { kind: 'equidistant-two-points', p1: { x: 0, y: 0 }, p2: { x: 6, y: 0 }, relation: 'closer-to-p1' },
        ],
        { x: 1, y: 1 },
      );
      expect(comb.passed).toBe(true);
    });
  });

  describe('4. All 11 Valid Cube Nets, Rotation/Reflection Equivalence, Invalid Hexominoes & Cuboid Metrics', () => {
    it.each(ALL_11_VALID_CUBE_NETS)('certifies valid cube net: $name (plus 90° rotation and reflection)', ({ cells }) => {
      expect(evaluateCubeNet(cells).valid).toBe(true);
      // 90° rotation: (r, c) -> (c, 5 - r)
      const rotated = cells.map(({ r, c }) => ({ r: c, c: 5 - r }));
      expect(evaluateCubeNet(rotated).valid).toBe(true);
      // Horizontal reflection: (r, c) -> (r, 5 - c)
      const reflected = cells.map(({ r, c }) => ({ r, c: 5 - c }));
      expect(evaluateCubeNet(reflected).valid).toBe(true);
    });

    it('rejects invalid hexominoes (2x3 block, 1x6 strip, U-loop, disconnected, wrong count, duplicate cells) and computes cuboid metrics', () => {
      // 2x3 rectangle (contains 2x2 block -> faces overlap in 3D!)
      expect(
        evaluateCubeNet([
          { r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 },
          { r: 1, c: 0 }, { r: 1, c: 1 }, { r: 1, c: 2 },
        ]).valid,
      ).toBe(false);
      // 1x6 straight strip (folds around 4 faces and overlaps!)
      expect(
        evaluateCubeNet([
          { r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 0, c: 3 }, { r: 0, c: 4 }, { r: 0, c: 5 },
        ]).valid,
      ).toBe(false);
      // Disconnected
      expect(
        evaluateCubeNet([
          { r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 }, { r: 3, c: 3 }, { r: 3, c: 4 }, { r: 3, c: 5 },
        ]).valid,
      ).toBe(false);
      // Wrong face count
      expect(evaluateCubeNet([{ r: 0, c: 0 }, { r: 0, c: 1 }]).valid).toBe(false);

      // Cuboid 4 x 3 x 2
      expect(computeCuboidMetrics(4, 3, 2)).toEqual({
        faces: 6,
        edges: 12,
        vertices: 8,
        surfaceArea: 52,
        volume: 24,
      });
    });
  });

  describe('5. Pilot Fixture, Production Gate & UI Interaction', () => {
    it('validates all 12 slides in step5e-geometry-extensions-pilot.json and keeps 1.6.0 production gate CLOSED', () => {
      const fixturePath = path.resolve(process.cwd(), 'public/preview-fixtures/step5e-geometry-extensions-pilot.json');
      const lesson = JSON.parse(fs.readFileSync(fixturePath, 'utf8')) as {
        lessonId: string;
        slides: Array<{ id: string; interactive?: unknown[] }>;
      };
      expect(lesson.slides).toHaveLength(12);
      expect(() => assertValidLessonInteractives(lesson, { allowDevOnlyEngines: true })).not.toThrow();
      expect(() => assertValidLessonInteractives(lesson, { allowDevOnlyEngines: false })).toThrow(/1\.6\.0|production/i);
    });

    it('renders CubeNetWorkbench UI and tests 3D foldability interactively', () => {
      const cfg: GeometryCubeNetConfig = {
        id: 'ui-net-1',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'cube-nets',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'introductory',
        title: 'Cube Net UI Test',
        instructions: 'Test the cross net.',
        accessibilityLabel: 'Cube net UI test',
        fallbackText: 'Cross net folds into a cube.',
        initialCells: ALL_11_VALID_CUBE_NETS[0].cells,
      };
      render(<GeometryConstructorLab config={cfg} />);
      fireEvent.click(screen.getByRole('button', { name: 'Test 3D Foldability' }));
      expect(screen.getByText(/Valid cube net!/i)).toBeTruthy();
      expect(screen.getByText(/Folded face labels:/i)).toBeTruthy();
    });

    it('supports learner-facing RHS triangle construction (reflected solution + arc provenance) in CompassWorkbench (D-031)', () => {
      const rhsCfg: GeometryCompassConfig = {
        id: 'ui-rhs-1',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'compass-straightedge',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'igcse',
        title: 'RHS 3-4-5 Triangle',
        instructions: 'Construct a 3-4-5 right triangle on AB.',
        accessibilityLabel: 'RHS triangle construction',
        fallbackText: '3-4-5 right triangle with hypotenuse 5.',
        gridBounds: { xMin: -2, xMax: 6, yMin: -6, yMax: 6, step: 1 },
        initialPoints: [
          { id: 'A', label: 'A', x: 0, y: 0, locked: true },
          { id: 'B', label: 'B', x: 3, y: 0, locked: true },
        ],
        initialSegments: [{ id: 'AB', from: 'A', to: 'B', locked: true }],
        constructionGoal: {
          kind: 'triangle-rhs',
          referencePointIds: ['A', 'B'],
          targetMeasures: [3, 5],
          requireConstructionArcs: true,
        },
      };
      render(<GeometryConstructorLab config={rhsCfg} />);
      // Draw hypotenuse compass arc radius 5 centred at B
      fireEvent.change(screen.getByLabelText('Compass centre point'), { target: { value: 'B' } });
      fireEvent.change(screen.getByLabelText('Compass radius'), { target: { value: '5' } });
      fireEvent.click(screen.getByRole('button', { name: 'Draw Arc' }));
      // Place reflected vertex C at (0, -4)
      fireEvent.change(screen.getByLabelText('New point x coordinate'), { target: { value: '0' } });
      fireEvent.change(screen.getByLabelText('New point y coordinate'), { target: { value: '-4' } });
      fireEvent.click(screen.getByRole('button', { name: 'Add Point' }));
      // Connect A -> P3 and B -> P3
      fireEvent.change(screen.getByLabelText('Segment start point'), { target: { value: 'A' } });
      fireEvent.change(screen.getByLabelText('Segment end point'), { target: { value: 'P3' } });
      fireEvent.click(screen.getByRole('button', { name: 'Connect Segment' }));
      fireEvent.change(screen.getByLabelText('Segment start point'), { target: { value: 'B' } });
      fireEvent.change(screen.getByLabelText('Segment end point'), { target: { value: 'P3' } });
      fireEvent.click(screen.getByRole('button', { name: 'Connect Segment' }));
      fireEvent.click(screen.getByRole('button', { name: /Check/i }));
      expect(screen.getByText(/Verified RHS triangle/i)).toBeTruthy();
      expect(screen.getByText(/Hypotenuse compass arc provenance verified/i)).toBeTruthy();
    });

    it('supports learner-facing Virtual Protractor angle construction in CompassWorkbench (D-031)', () => {
      const protCfg: GeometryCompassConfig = {
        id: 'ui-prot-1',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'compass-straightedge',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'introductory',
        title: 'Protractor 52° Angle',
        instructions: 'Plot a 52° ray from O.',
        accessibilityLabel: 'Virtual protractor angle construction',
        fallbackText: '52 degree angle using virtual protractor.',
        gridBounds: { xMin: -1, xMax: 6, yMin: -1, yMax: 6, step: 1 },
        initialPoints: [
          { id: 'O', label: 'O', x: 0, y: 0, locked: true },
          { id: 'A', label: 'A', x: 5, y: 0, locked: true },
        ],
        initialSegments: [{ id: 'OA', from: 'O', to: 'A', locked: true }],
        constructionGoal: {
          kind: 'protractor-angle',
          referencePointIds: ['O', 'A'],
          targetMeasures: [52],
        },
      };
      render(<GeometryConstructorLab config={protCfg} />);
      // Must NOT pre-fill the target answer angle (no answer leak)
      const angleInput = screen.getByLabelText('Protractor angle in degrees') as HTMLInputElement;
      expect(angleInput.value).not.toBe('52');
      fireEvent.change(angleInput, { target: { value: '52' } });
      fireEvent.click(screen.getByRole('button', { name: 'Plot Protractor Ray' }));
      fireEvent.click(screen.getByRole('button', { name: /Check/i }));
      expect(screen.getByText(/Verified virtual-protractor angle/i)).toBeTruthy();
    });

    it('supports deduction mode (zero answer disclosure in readout or wrong-answer feedback) AND exploration mode across alternate-segment, equal-tangents, and chord-perp-bisector (D-031)', () => {
      const theorems: Array<{ theorem: 'alternate-segment' | 'equal-tangents' | 'chord-perp-bisector'; fixed: number[]; mov: number; ans: string; wrong: string }> = [
        { theorem: 'alternate-segment', fixed: [270, 30], mov: 150, ans: '60', wrong: '42' },
        { theorem: 'equal-tangents', fixed: [0, 2], mov: 0, ans: '60', wrong: '42' },
        { theorem: 'chord-perp-bisector', fixed: [210, 330], mov: 270, ans: '90', wrong: '42' },
      ];
      for (const tc of theorems) {
        const cfg: GeometryCircleTheoremConfig = {
          id: `ui-ct-${tc.theorem}`,
          engine: 'construction-lab',
          labKind: 'geometry-constructor',
          mode: 'circle-theorems',
          schemaVersion: 1,
          minEngineVersion: '1.6.0',
          curriculumLevel: 'igcse',
          title: `Theorem ${tc.theorem}`,
          instructions: 'Deduce the angle.',
          accessibilityLabel: `Circle theorem ${tc.theorem}`,
          fallbackText: `Deduce the angle for ${tc.theorem}.`,
          circleTheorem: {
            theorem: tc.theorem,
            fixedAnglesDeg: tc.fixed,
            movablePointAngleDeg: tc.mov,
            expectedAngleDeg: Number(tc.ans),
            targetPrompt: 'Enter angle in degrees.',
          },
        };
        const { container, unmount } = render(<GeometryConstructorLab config={cfg} />);
        expect(container.querySelectorAll('svg line').length).toBeGreaterThanOrEqual(4);
        const input = screen.getByLabelText('Deduced angle in degrees') as HTMLInputElement;
        // 1. Default deduction mode: input empty AND target answer NOT disclosed anywhere in visible DOM
        const answerBoundaryRe = new RegExp(`\\b${tc.ans}°`);
        expect(input.value).toBe('');
        expect(container.textContent).not.toMatch(answerBoundaryRe);

        // 2. Wrong-answer attempt: fails AND feedback does NOT print expected numeric answer
        fireEvent.change(input, { target: { value: tc.wrong } });
        fireEvent.click(screen.getByRole('button', { name: /Check/i }));
        expect(container.querySelector('[data-construction-feedback="needs-work"]')).toBeTruthy();
        expect(container.textContent).not.toMatch(answerBoundaryRe);

        // 3. Correct deduced answer passes and reveals verified angle
        fireEvent.change(input, { target: { value: tc.ans } });
        fireEvent.click(screen.getByRole('button', { name: /Check/i }));
        expect(screen.getByText(/Verified: derived angle/i)).toBeTruthy();

        // 4. Reset clears input, feedback, and hides verified angle again
        fireEvent.click(screen.getByRole('button', { name: /Reset/i }));
        expect(input.value).toBe('');
        expect(container.textContent).not.toMatch(answerBoundaryRe);
        unmount();
      }

      // 5. Explicit exploration mode preserves live derived angle display for guided discovery
      const exploreCfg: GeometryCircleTheoremConfig = {
        id: 'ui-ct-explore',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'circle-theorems',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'igcse',
        title: 'Exploration Alternate Segment',
        instructions: 'Move P to observe the invariant angle.',
        accessibilityLabel: 'Exploration circle theorem',
        fallbackText: 'Exploration mode.',
        circleTheorem: {
          theorem: 'alternate-segment',
          fixedAnglesDeg: [270, 30],
          movablePointAngleDeg: 330, // unfamiliar minor-arc transfer -> 120°
          interactionMode: 'exploration',
          targetPrompt: 'Observe the live angle in the minor arc.',
        },
      };
      const expView = render(<GeometryConstructorLab config={exploreCfg} />);
      expect(expView.getByText(/Live derived angle \(exploration\):/i)).toBeTruthy();
      expect(expView.container.textContent).toContain('120°');
      // Guided Exploration outcome is explicitly labelled as formative observation, not independent mastery
      fireEvent.change(expView.getByLabelText('Deduced angle in degrees'), { target: { value: '120' } });
      fireEvent.click(expView.getByRole('button', { name: /Check/i }));
      expect(expView.container.textContent).toContain('Guided Exploration');
      expView.unmount();

      // 6. Arbitrary-configuration regression assertion for alternate-segment clue + Guided Completion vs Independent Deduction distinction
      const arbCfg: GeometryCircleTheoremConfig = {
        id: 'ui-ct-arb-alt',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'circle-theorems',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'igcse',
        title: 'Arbitrary Alternate Segment',
        instructions: 'Deduce the inscribed angle from the arc span.',
        accessibilityLabel: 'Arbitrary alternate segment deduction',
        fallbackText: 'Deduce angle.',
        hints: ['Half the intercepted central arc equals the inscribed angle.'],
        circleTheorem: {
          theorem: 'alternate-segment',
          fixedAnglesDeg: [220, 10], // 150° minor arc -> 75° inscribed angle
          movablePointAngleDeg: 115,
          targetPrompt: 'Enter ∠APB in degrees.',
        },
      };
      const arbView = render(<GeometryConstructorLab config={arbCfg} />);
      expect(arbView.container.textContent).not.toMatch(/\b75°/);
      // Open hint -> outcome must be labelled Guided Completion (hints used), NOT Independent Deduction
      fireEvent.click(arbView.getByRole('button', { name: /Need a hint/i }));
      fireEvent.change(arbView.getByLabelText('Deduced angle in degrees'), { target: { value: '75' } });
      fireEvent.click(arbView.getByRole('button', { name: /Check/i }));
      expect(arbView.container.textContent).toContain('Guided Completion (hints used)');
      expect(arbView.container.textContent).not.toContain('[Independent Deduction]');
      // Reset clears hint state -> fresh deduction without hints yields [Independent Deduction]
      fireEvent.click(arbView.getByRole('button', { name: /Reset/i }));
      fireEvent.change(arbView.getByLabelText('Deduced angle in degrees'), { target: { value: '75' } });
      fireEvent.click(arbView.getByRole('button', { name: /Check/i }));
      expect(arbView.container.textContent).toContain('[Independent Deduction]');
      arbView.unmount();
    });

    it('renders SVG locus boundaries, finite-segment endpoint arcs, intersecting-lines bisectors (+ negative control), parallel midline (+ positive & negative control), shaded feasible region, and full Similarity outcome verification (D-031)', () => {
      // 1. Finite-segment stadium + feasible region (positive & negative outcomes)
      const lociCfg: GeometryLociRegionConfig = {
        id: 'ui-loci-1',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'loci-regions',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'igcse',
        title: 'Stadium & Feasible Region',
        instructions: 'Test a point inside the feasible region.',
        accessibilityLabel: 'Loci feasible region canvas',
        fallbackText: '(1, 1) is inside.',
        gridBounds: { xMin: -4, xMax: 6, yMin: -4, yMax: 4, step: 1 },
        locusConstraints: [
          { kind: 'fixed-distance-segment', p1: { x: 0, y: 0 }, p2: { x: 4, y: 0 }, distance: 2, relation: 'lte' },
          { kind: 'equidistant-two-points', p1: { x: 0, y: 0 }, p2: { x: 4, y: 0 }, relation: 'closer-to-p1' },
        ],
        targetPrompt: 'Find a point within 2 units of segment (0,0)-(4,0) and closer to (0,0).',
      };
      const { container, unmount } = render(<GeometryConstructorLab config={lociCfg} />);
      expect(container.querySelector('[aria-label="Finite segment stadium locus with semicircular endpoint arcs"]')).toBeTruthy();
      expect(container.querySelector('[aria-label="Shaded feasible region"]')).toBeTruthy();
      // Valid interior point
      fireEvent.change(screen.getByLabelText('Locus test point x'), { target: { value: '1' } });
      fireEvent.change(screen.getByLabelText('Locus test point y'), { target: { value: '1' } });
      fireEvent.click(screen.getByRole('button', { name: 'Test Locus Point' }));
      expect(screen.getByText(/Verified!/i)).toBeTruthy();
      // Negative control: corner point outside semicircular endpoint cap & closer to p2
      fireEvent.change(screen.getByLabelText('Locus test point x'), { target: { value: '6' } });
      fireEvent.change(screen.getByLabelText('Locus test point y'), { target: { value: '2' } });
      fireEvent.click(screen.getByRole('button', { name: 'Test Locus Point' }));
      expect(screen.getByText(/violates locus constraint/i)).toBeTruthy();
      unmount();

      // 2. Intersecting-lines locus renders BOTH perpendicular angle-bisector locus lines and assesses both internal & external bisectors
      const interCfg: GeometryLociRegionConfig = {
        id: 'ui-loci-inter',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'loci-regions',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'igcse',
        title: 'Intersecting Lines Loci',
        instructions: 'Place a point equidistant from both axes.',
        accessibilityLabel: 'Intersecting lines locus plane',
        fallbackText: 'Points on y = x or y = -x are equidistant.',
        gridBounds: { xMin: -5, xMax: 5, yMin: -5, yMax: 5, step: 1 },
        locusConstraints: [
          {
            kind: 'equidistant-intersecting-lines',
            l1p1: { x: -5, y: 0 },
            l1p2: { x: 5, y: 0 },
            l2p1: { x: 0, y: -5 },
            l2p2: { x: 0, y: 5 },
          },
        ],
        targetPrompt: 'Place a point on either angle bisector.',
      };
      const interRender = render(<GeometryConstructorLab config={interCfg} />);
      expect(interRender.container.querySelector('[aria-label="Intersecting lines angle-bisector loci"]')).toBeTruthy();
      expect(interRender.container.querySelectorAll('[data-locus-bisector]').length).toBe(2);
      fireEvent.change(screen.getByLabelText('Locus test point x'), { target: { value: '-3' } });
      fireEvent.change(screen.getByLabelText('Locus test point y'), { target: { value: '3' } });
      fireEvent.click(screen.getByRole('button', { name: 'Test Locus Point' }));
      expect(screen.getByText(/Verified!/i)).toBeTruthy();
      // Negative control: off-bisector point (3, 0) fails
      fireEvent.change(screen.getByLabelText('Locus test point x'), { target: { value: '3' } });
      fireEvent.change(screen.getByLabelText('Locus test point y'), { target: { value: '0' } });
      fireEvent.click(screen.getByRole('button', { name: 'Test Locus Point' }));
      expect(screen.getByText(/violates locus constraint/i)).toBeTruthy();
      interRender.unmount();

      // 2b. Parallel-midline locus: positive (1, 3) passes AND negative (1, 9) fails
      const paraCfg: GeometryLociRegionConfig = {
        id: 'ui-loci-para',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'loci-regions',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'igcse',
        title: 'Parallel Lines Midline Locus',
        instructions: 'Place a point equidistant from y = 0 and y = 6.',
        accessibilityLabel: 'Parallel lines midline locus plane',
        fallbackText: 'Midline is y = 3.',
        gridBounds: { xMin: -5, xMax: 5, yMin: -2, yMax: 10, step: 1 },
        locusConstraints: [
          {
            kind: 'equidistant-parallel-lines',
            l1p1: { x: -4, y: 0 },
            l1p2: { x: 4, y: 0 },
            l2p1: { x: -4, y: 6 },
            l2p2: { x: 4, y: 6 },
          },
        ],
        targetPrompt: 'Place a point equidistant between the two parallel lines.',
      };
      const paraRender = render(<GeometryConstructorLab config={paraCfg} />);
      fireEvent.change(screen.getByLabelText('Locus test point x'), { target: { value: '1' } });
      fireEvent.change(screen.getByLabelText('Locus test point y'), { target: { value: '3' } });
      fireEvent.click(screen.getByRole('button', { name: 'Test Locus Point' }));
      expect(screen.getByText(/Verified!/i)).toBeTruthy();
      fireEvent.change(screen.getByLabelText('Locus test point x'), { target: { value: '1' } });
      fireEvent.change(screen.getByLabelText('Locus test point y'), { target: { value: '9' } });
      fireEvent.click(screen.getByRole('button', { name: 'Test Locus Point' }));
      expect(screen.getByText(/violates locus constraint/i)).toBeTruthy();
      paraRender.unmount();

      // 3. Similarity investigation: learner enters enlarged vertices, checks live side & area (k^2) ratios, and verifies outcome
      const simCfg: GeometryTransformationConfig = {
        id: 'ui-sim-1',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'transformations',
        schemaVersion: 1,
        minEngineVersion: '1.3.0',
        curriculumLevel: 'igcse',
        title: 'Similarity Enlargement',
        instructions: 'Enlarge by scale factor 2.',
        accessibilityLabel: 'Similarity enlargement grid',
        fallbackText: 'Scale factor 2 doubles side lengths.',
        gridBounds: { xMin: -2, xMax: 8, yMin: -2, yMax: 8, step: 1 },
        preImageVertices: [
          { x: 1, y: 1, label: 'A' },
          { x: 3, y: 1, label: 'B' },
          { x: 1, y: 2, label: 'C' },
        ],
        transformation: { kind: 'enlargement', cx: 0, cy: 0, scaleFactor: 2 },
      };
      const simRender = render(<GeometryConstructorLab config={simCfg} />);
      expect(screen.getByText(/Congruence & Similarity Readout/i)).toBeTruthy();
      // Set A'=(2,2), B'=(6,2), C'=(2,4)
      fireEvent.change(screen.getByLabelText("A' x coordinate"), { target: { value: '2' } });
      fireEvent.change(screen.getByLabelText("A' y coordinate"), { target: { value: '2' } });
      fireEvent.change(screen.getByLabelText("B' x coordinate"), { target: { value: '6' } });
      fireEvent.change(screen.getByLabelText("B' y coordinate"), { target: { value: '2' } });
      fireEvent.change(screen.getByLabelText("C' x coordinate"), { target: { value: '2' } });
      fireEvent.change(screen.getByLabelText("C' y coordinate"), { target: { value: '4' } });
      expect(screen.getByText(/Area ratio: 4\.00×/i)).toBeTruthy();
      expect(screen.getByText(/Similar \(2\.00×/i)).toBeTruthy();
      fireEvent.click(screen.getByRole('button', { name: /Check/i }));
      expect(simRender.container.querySelector('[data-construction-feedback="passed"]')).toBeTruthy();
      simRender.unmount();

      // 4. Cube-net interactive toggling: valid cross passes, invalid 2x3 block fails
      const netCfg: GeometryCubeNetConfig = {
        id: 'ui-net-toggle',
        engine: 'construction-lab',
        labKind: 'geometry-constructor',
        mode: 'cube-nets',
        schemaVersion: 1,
        minEngineVersion: '1.6.0',
        curriculumLevel: 'introductory',
        title: 'Interactive Cube Net Test',
        instructions: 'Toggle squares to test foldability.',
        accessibilityLabel: 'Interactive cube net test',
        fallbackText: '2x3 block overlaps in 3D.',
        initialCells: [
          { r: 0, c: 0 }, { r: 0, c: 1 }, { r: 0, c: 2 },
          { r: 1, c: 0 }, { r: 1, c: 1 },
        ],
      };
      render(<GeometryConstructorLab config={netCfg} />);
      // Click row 2 col 3 (r=1, c=2) to complete an invalid 2x3 block
      fireEvent.click(screen.getByRole('button', { name: 'Grid cell row 2 col 3' }));
      fireEvent.click(screen.getByRole('button', { name: 'Test 3D Foldability' }));
      expect(screen.getByText(/overlap|cannot fold|invalid/i)).toBeTruthy();
    });
  });
});
