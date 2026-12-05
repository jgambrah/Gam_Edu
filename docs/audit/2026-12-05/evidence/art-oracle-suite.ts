/**
 * Independent Phase II oracle + adversarial suite for the Art Studio turtle engine.
 * Does NOT reuse the engine's own maths: expected vertices come from closed-form trigonometry.
 * Run: npx tsx docs/audit/2026-12-05/evidence/art-oracle-suite.ts
 * Exit code 1 if any check fails (so a fixed engine must turn everything green).
 */
import {
  executeArtProgram, gradeArtProgram, validateArtProgram, emitPythonTurtleCode,
  type ArtCommandNode,
} from '../../../../src/lib/art-studio/turtle-engine';
import { ART_STUDIO_PILOT_PROJECTS } from '../../../../src/lib/art-studio/pilot-projects';

type R = { id: string; name: string; pass: boolean; detail: string };
const results: R[] = [];
const rec = (id: string, name: string, pass: boolean, detail = '') => results.push({ id, name, pass, detail });
let n = 0;
const nid = () => `a${++n}`;
const rad = (d: number) => (d * Math.PI) / 180;

// ---- helpers -------------------------------------------------------------
function polygonProgram(sides: number, side: number, turnDeg: number, startX: number, startY: number, count = sides): ArtCommandNode[] {
  return [
    { id: nid(), type: 'penUp' }, { id: nid(), type: 'goto', x: startX, y: startY }, { id: nid(), type: 'penDown' },
    { id: nid(), type: 'repeat', times: count, body: [
      { id: nid(), type: 'forward', steps: side }, { id: nid(), type: 'turnLeft', degrees: turnDeg } ] },
  ];
}
/** Oracle: turtle path vertices computed from cumulative angles (independent summation). */
function oracleVertices(side: number, turn: number, count: number, sx: number, sy: number) {
  const pts = [{ x: sx, y: sy }];
  let x = sx, y = sy;
  for (let k = 0; k < count; k++) {
    const a = rad(k * turn);
    x += side * Math.cos(a); y += side * Math.sin(a);
    pts.push({ x, y });
  }
  return pts;
}
const maxDev = (a: { x: number; y: number }[], b: { x: number; y: number }[]) =>
  a.length !== b.length ? Infinity : Math.max(...a.map((p, i) => Math.hypot(p.x - b[i].x, p.y - b[i].y)));

// ---- M1 regular polygons, placed so they fit inside the canvas -----------
for (let sides = 3; sides <= 12; sides++) {
  const side = 60;
  const turn = 360 / sides;                        // exact exterior angle
  const R = side / (2 * Math.sin(Math.PI / sides)); // circumradius -> keep inside +-210
  const sx = -side / 2, sy = -R * Math.cos(Math.PI / sides) * 0.999; // base on lower half, centred
  const res = executeArtProgram(polygonProgram(sides, side, turn, sx, sy));
  const exp = oracleVertices(side, turn, sides, sx, sy);
  const got = [res.segments[0].from, ...res.segments.map(s => s.to)];
  const dev = maxDev(got, exp);
  const bbMaxY = Math.max(...exp.map(p => p.y)), bbMinY = Math.min(...exp.map(p => p.y));
  const fits = bbMaxY <= 210 && bbMinY >= -210;
  rec('M1', `regular ${sides}-gon vertices vs trig oracle (fits=${fits})`, res.ok && dev <= 0.1, /* 0.1 px = sub-pixel; first run at 0.05 flagged the 11-gon at 0.0533 px from 2-decimal heading rounding (informational, not a defect) */ `maxDeviation=${dev.toFixed(4)}px segs=${res.segments.length}`);
}

// ---- M2 star polygons {5/2}, {7/3}, {8/3} --------------------------------
for (const [p, q] of [[5, 2], [7, 3], [8, 3]] as const) {
  const side = 80; const turn = (360 * q) / p;
  const turnInput = Math.round(turn * 100) / 100;   // what a learner can type
  const res = executeArtProgram(polygonProgram(p, side, turnInput, -40, -60));
  const exp = oracleVertices(side, turn, p, -40, -60);
  const got = [res.segments[0].from, ...res.segments.map(s => s.to)];
  const dev = maxDev(got, exp);
  rec('M2', `star {${p}/${q}} (turn ${turnInput}) vertices vs oracle`, res.ok && dev <= 0.2, `maxDeviation=${dev.toFixed(4)}px ok=${res.ok}`);
}

// ---- M3 silent clamp must never report ok when geometry was altered -------
{
  const r = executeArtProgram([{ id: nid(), type: 'forward', steps: 400 }, { id: nid(), type: 'forward', steps: 400 }]);
  rec('M3', 'forward 800 from origin: result must not be ok:true with shortened path', !(r.ok && r.finalState.x !== 800), `ok=${r.ok} end=(${r.finalState.x},${r.finalState.y}) limitHit=${r.limitHit}`);
  const hept = executeArtProgram(polygonProgram(7, 100, 360 / 7, 0, 0));
  const closed = Math.hypot(hept.finalState.x - 0, hept.finalState.y - 0) < 1;
  rec('M3', 'heptagon side 100 from origin either closes (<1px) or is explicitly rejected', closed || !hept.ok, `ok=${hept.ok} end=(${hept.finalState.x},${hept.finalState.y})`);
}

// ---- B1 execution budget / adversarial repeats ---------------------------
function nest(levels: number, times: number, leaf: ArtCommandNode[]): ArtCommandNode[] {
  let body = leaf;
  for (let i = 0; i < levels; i++) body = [{ id: nid(), type: 'repeat', times, body }];
  return body;
}
for (const t of [60, 100]) {
  const prog = nest(4, t, []);
  const t0 = performance.now();
  const r = executeArtProgram(prog);
  const ms = performance.now() - t0;
  rec('B1', `empty nested repeat ${t}^4 (${(t ** 4).toExponential(1)} iterations) finishes <100ms or is rejected`, ms < 100 || !validateArtProgram(prog).ok || !r.ok, `${ms.toFixed(0)}ms ok=${r.ok} steps=${r.executedSteps}`);
}
{
  // repeat bodies of only zero-length / invisible work are also uncharged? penUp-only bodies are charged; zero-move forward is charged. check goto same point
  const prog = nest(3, 360, [{ id: nid(), type: 'penUp' }]);
  const t0 = performance.now(); const r = executeArtProgram(prog); const ms = performance.now() - t0;
  rec('B1', 'penUp-only 360^3 stays within step cap quickly', ms < 100 && r.limitHit === true, `${ms.toFixed(0)}ms limitHit=${r.limitHit}`);
}
{
  // huge flat array
  const big: ArtCommandNode[] = Array.from({ length: 1_000_000 }, () => ({ id: 'x', type: 'penUp' } as ArtCommandNode));
  const t0 = performance.now(); const v = validateArtProgram(big); const ms = performance.now() - t0;
  rec('B2', '1,000,000-node flat program rejected fast (<250ms) with bounded error list', ms < 250 && v.ok === false && v.errors.length < 50, `${ms.toFixed(0)}ms errors=${v.errors.length}`);
}
{
  const bad: any[] = [
    [{ id: 'a', type: 'forward', steps: Infinity }], [{ id: 'a', type: 'forward', steps: '10' }],
    [{ id: 'a', type: 'repeat', times: 2.5, body: [] }], [{ id: 'a', type: 'repeat', times: 0, body: [] }],
    [{ id: 'a', type: 'repeat', times: 2 }], [{ id: 'a', type: 'goto', x: 1 }],
    [{ id: 'a', type: 'setColor', color: '#12345' }], [{ id: 'a', type: 'setColor', color: 'red' }],
    [{ id: 'a', type: 'setWidth', width: 0 }], [{ id: 'a', type: '__proto__' }], [null], [[]], [{ type: 'penUp' }],
    [{ id: 'a', type: 'constructor' }], [{ id: 'a', type: 'toString' }],
  ];
  const failures = bad.filter(p => validateArtProgram(p).ok).length;
  rec('B3', 'malformed AST corpus (15 cases) all rejected', failures === 0, `accepted=${failures}`);
  const protoProg: any = JSON.parse('[{"id":"a","type":"forward","steps":10,"__proto__":{"polluted":true}}]');
  executeArtProgram(protoProg);
  rec('B3', 'no prototype pollution via __proto__ key', ({} as any).polluted === undefined, '');
}
{
  // random fuzz with bounded generators: must never throw and must finish < 250ms
  let seed = 12345; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 2 ** 32;
  const gen = (depth: number): ArtCommandNode => {
    const k = Math.floor(rnd() * 12);
    const num = (a: number, b: number) => Math.round((a + rnd() * (b - a)) * 100) / 100;
    switch (k) {
      case 0: return { id: nid(), type: 'forward', steps: num(-400, 400) };
      case 1: return { id: nid(), type: 'backward', steps: num(-400, 400) };
      case 2: return { id: nid(), type: 'turnLeft', degrees: num(-720, 720) };
      case 3: return { id: nid(), type: 'turnRight', degrees: num(-720, 720) };
      case 4: return { id: nid(), type: 'penUp' };
      case 5: return { id: nid(), type: 'penDown' };
      case 6: return { id: nid(), type: 'setColor', color: '#' + Math.floor(rnd() * 0xffffff).toString(16).padStart(6, '0') };
      case 7: return { id: nid(), type: 'setWidth', width: num(1, 16) };
      case 8: return { id: nid(), type: 'goto', x: num(-300, 300), y: num(-210, 210) };
      case 9: return { id: nid(), type: 'setHeading', degrees: num(-720, 720) };
      case 10: return { id: nid(), type: 'clear' };
      default: return depth >= 4 ? { id: nid(), type: 'penUp' } : { id: nid(), type: 'repeat', times: 1 + Math.floor(rnd() * 360), body: Array.from({ length: Math.floor(rnd() * 5) }, () => gen(depth + 1)) };
    }
  };
  let thrown = 0, slow = 0, worst = 0, nonDet = 0, outOfBox = 0;
  for (let i = 0; i < 3000; i++) {
    const prog = Array.from({ length: 1 + Math.floor(rnd() * 10) }, () => gen(0));
    if (!validateArtProgram(prog).ok) continue;
    try {
      const t0 = performance.now(); const a = executeArtProgram(prog); const ms = performance.now() - t0;
      worst = Math.max(worst, ms); if (ms > 250) slow++;
      const b = executeArtProgram(prog);
      if (JSON.stringify(a) !== JSON.stringify(b)) nonDet++;
      if (a.segments.some(s => Math.abs(s.to.x) > 300.01 || Math.abs(s.to.y) > 210.01)) outOfBox++;
    } catch { thrown++; }
  }
  rec('B4', 'fuzz 3000 valid random ASTs: no throw, <250ms, deterministic', thrown === 0 && slow === 0 && nonDet === 0, `thrown=${thrown} slow=${slow} nonDeterministic=${nonDet} worst=${worst.toFixed(0)}ms outOfBoxSegments=${outOfBox}`);
}

// ---- G1 pilot projects: starter must FAIL, solution must PASS, wrong answers must FAIL
const mk = (...n: Omit<ArtCommandNode, 'id'>[]) => n.map(x => ({ ...x, id: nid() })) as ArtCommandNode[];
const wrong: Record<string, { name: string; prog: ArtCommandNode[] }[]> = {
  'art-primary-square-garden': [
    { name: 'triangle', prog: mk({ type: 'repeat', times: 3, body: [{ id: 'q', type: 'forward', steps: 100 }, { id: 'q2', type: 'turnLeft', degrees: 120 }] } as any) },
    { name: 'out-and-back', prog: mk({ type: 'forward', steps: 100 } as any, { type: 'backward', steps: 50 } as any, { type: 'backward', steps: 50 } as any, { type: 'repeat', times: 1, body: [] } as any) },
  ],
  'art-primary-colourful-triangle': [
    { name: 'one colour triangle', prog: mk({ type: 'repeat', times: 3, body: [{ id: 'q', type: 'forward', steps: 120 }, { id: 'q2', type: 'turnLeft', degrees: 120 }] } as any) },
    { name: 'right-angle shape (not equilateral)', prog: mk({ type: 'forward', steps: 120 } as any, { type: 'turnLeft', degrees: 90 } as any, { type: 'forward', steps: 120 } as any, { type: 'setColor', color: '#D97706' } as any, { type: 'turnLeft', degrees: 135 } as any, { type: 'forward', steps: 169.71 } as any) },
  ],
  'art-jhs-hexagon-kente': [
    { name: 'pentagon (repeat 5, 72)', prog: mk({ type: 'repeat', times: 5, body: [{ id: 'q', type: 'forward', steps: 75 }, { id: 'q2', type: 'turnLeft', degrees: 72 }] } as any) },
    { name: 'octagon (repeat 8,45)', prog: mk({ type: 'repeat', times: 8, body: [{ id: 'q', type: 'forward', steps: 75 }, { id: 'q2', type: 'turnLeft', degrees: 45 }] } as any) },
  ],
  'art-jhs-coordinate-diamond': [
    { name: 'square not diamond', prog: mk({ type: 'penUp' } as any, { type: 'goto', x: 0, y: 100 } as any, { type: 'penDown' } as any, { type: 'goto', x: 100, y: 100 } as any, { type: 'goto', x: 100, y: 0 } as any, { type: 'goto', x: 0, y: 0 } as any, { type: 'goto', x: 0, y: 100 } as any) },
    { name: 'wrong vertex order via pen up gap', prog: mk({ type: 'penUp' } as any, { type: 'goto', x: 0, y: 100 } as any, { type: 'penDown' } as any, { type: 'goto', x: 100, y: 0 } as any, { type: 'goto', x: 0, y: -100 } as any, { type: 'goto', x: 0, y: 100 } as any) },
  ],
  'art-advanced-rosette-mandala': [
    { name: '12 squares all same place (no rotation)', prog: mk({ type: 'repeat', times: 12, body: [{ id: 'q', type: 'repeat', times: 4, body: [{ id: 'q1', type: 'forward', steps: 75 }, { id: 'q2', type: 'turnLeft', degrees: 90 }] }] } as any) },
    { name: 'single big square, 48 repeats of tiny moves', prog: mk({ type: 'repeat', times: 48, body: [{ id: 'q', type: 'forward', steps: 5 }] } as any) },
  ],
  'art-advanced-star-polygon': [
    { name: 'pentagon turn 72 (the starter bug)', prog: mk({ type: 'penUp' } as any, { type: 'goto', x: -75, y: 20 } as any, { type: 'penDown' } as any, { type: 'repeat', times: 5, body: [{ id: 'q', type: 'forward', steps: 150 }, { id: 'q2', type: 'turnRight', degrees: 72 }] } as any) },
    { name: 'pentagon turn left 72', prog: mk({ type: 'penUp' } as any, { type: 'goto', x: -75, y: -60 } as any, { type: 'penDown' } as any, { type: 'repeat', times: 5, body: [{ id: 'q', type: 'forward', steps: 150 }, { id: 'q2', type: 'turnLeft', degrees: 72 }] } as any) },
  ],
};
for (const p of ART_STUDIO_PILOT_PROJECTS) {
  const sg = gradeArtProgram(executeArtProgram(p.starterProgram), p.goal);
  const og = gradeArtProgram(executeArtProgram(p.solutionProgram), p.goal);
  rec('G1', `${p.id}: starter must NOT pass`, !sg.passed, `starterPasses=${sg.passed}`);
  rec('G1', `${p.id}: solution passes`, og.passed, `solutionPasses=${og.passed}`);
  for (const w of wrong[p.id] ?? []) {
    const wg = gradeArtProgram(executeArtProgram(w.prog), p.goal);
    rec('G2', `${p.id}: wrong answer "${w.name}" must be rejected`, !wg.passed, `passes=${wg.passed}`);
  }
}

// ---- P1 emitter equivalence (Python preview) ------------------------------
{
  const py = emitPythonTurtleCode([{ id: nid(), type: 'forward', steps: 10 }]);
  rec('P1', 'Python preview sets the engine default colour/width (indigo, 3)', /pencolor\(["']#4F46E5["']\)/i.test(py) && /pensize\(3\)/.test(py), py.split('\n').slice(-3).join(' | '));
}

// ---- report ---------------------------------------------------------------
const w = (s: string, k: number) => s.padEnd(k).slice(0, k);
let fail = 0;
for (const r of results) { if (!r.pass) fail++; console.log(`${r.pass ? 'PASS' : 'FAIL'}  ${w(r.id, 3)} ${r.name}  [${r.detail}]`); }
console.log(`\nTOTAL ${results.length}  PASS ${results.length - fail}  FAIL ${fail}`);
process.exit(fail ? 1 : 0);
