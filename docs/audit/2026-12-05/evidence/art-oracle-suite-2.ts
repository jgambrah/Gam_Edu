/**
 * Iteration-3 extended independent probes for the Art Studio engine + graders.
 * Questions: do closure / net-turn / bbox checks still accept INCORRECT shapes (false accepts), reject VALID alternative
 * solutions (false rejects), and is arithmetic precise at the extremes?
 * Run (from a tree that contains src/): npx tsx docs/audit/2026-12-05/evidence/art-oracle-suite-2.ts
 * Each row is labelled EXPECT-REJECT or EXPECT-ACCEPT. A row is "ok" when the grader's verdict equals the expectation.
 */
import { executeArtProgram, gradeArtProgram, type ArtCommandNode } from '../../../../src/lib/art-studio/turtle-engine';
import { ART_STUDIO_PILOT_PROJECTS } from '../../../../src/lib/art-studio/pilot-projects';

let n = 0; const id = () => `z${++n}`;
type Raw = any;
const N = (nodes: Raw[]): ArtCommandNode[] => nodes.map(function fix(x: Raw): Raw { return { id: id(), ...x, ...(x.body ? { body: x.body.map(fix) } : {}) }; });
const F = (steps: number) => ({ type: 'forward', steps });
const L = (degrees: number) => ({ type: 'turnLeft', degrees });
const R = (degrees: number) => ({ type: 'turnRight', degrees });
const REP = (times: number, body: Raw[]) => ({ type: 'repeat', times, body });
const GO = (x: number, y: number) => ({ type: 'goto', x, y });
const PU = { type: 'penUp' }, PD = { type: 'penDown' };
const proj = (pid: string) => ART_STUDIO_PILOT_PROJECTS.find(p => p.id === pid)!;

type Row = { project: string; name: string; expect: 'ACCEPT' | 'REJECT'; got: 'ACCEPT' | 'REJECT'; ok: boolean; why: string };
const rows: Row[] = [];
function check(pid: string, name: string, expect: 'ACCEPT' | 'REJECT', prog: Raw[]) {
  const p = proj(pid); const res = executeArtProgram(N(prog)); const g = gradeArtProgram(res, p.goal);
  const got = g.passed ? 'ACCEPT' : 'REJECT';
  rows.push({ project: pid.replace('art-', ''), name, expect, got, ok: got === expect, why: g.checks.filter(c => !c.passed).map(c => c.label).join('; ') || (res.error ?? '') });
}
const pre = [{ type: 'setColor', color: '#4F46E5' }, { type: 'setWidth', width: 4 }];

// ---------------- Square Garden ----------------
const SQ = 'art-primary-square-garden';
check(SQ, 'reference solution (100, left)', 'ACCEPT', [...pre, REP(4, [F(100), L(90)])]);
check(SQ, 'clockwise square 120 (right turns)', 'ACCEPT', [...pre, REP(4, [F(120), R(90)])]);
check(SQ, 'square drawn from an offset start (goto)', 'ACCEPT', [{ type: 'penUp' }, GO(-50, -50), PD, REP(4, [F(100), L(90)])]);
check(SQ, 'square tilted 30 deg (setHeading)', 'ACCEPT', [{ type: 'setHeading', degrees: 30 }, REP(4, [F(100), L(90)])]);
check(SQ, 'RECTANGLE 120 x 95 (not a square)', 'REJECT', [REP(2, [F(120), L(90), F(95), L(90)])]);
check(SQ, 'RECTANGLE 200 x 100', 'REJECT', [REP(2, [F(200), L(90), F(100), L(90)])]);
check(SQ, 'rhombus-like closed 4 sides, turns 60/120', 'REJECT', [REP(2, [F(100), L(60), F(100), L(120)])]);
// ---------------- Triangle ----------------
const TR = 'art-primary-colourful-triangle';
const tri = (a: number) => [{ type: 'setColor', color: '#DC2626' }, F(120), L(120), F(120), L(120), { type: 'setColor', color: '#D97706' }, F(120)];
check(TR, 'reference solution (equilateral, 2 colours)', 'ACCEPT', tri(120));
check(TR, 'equilateral drawn clockwise', 'ACCEPT', [{ type: 'setColor', color: '#DC2626' }, F(120), R(120), F(120), R(120), { type: 'setColor', color: '#D97706' }, F(120)]);
check(TR, 'ISOSCELES RIGHT triangle', 'REJECT', [{ type: 'setColor', color: '#DC2626' }, F(120), L(90), F(120), { type: 'setColor', color: '#D97706' }, L(135), F(169.71)]);
check(TR, '3-4-5 scalene triangle', 'REJECT', [{ type: 'setColor', color: '#DC2626' }, F(120), L(90), F(160), { type: 'setColor', color: '#D97706' }, L(126.87), F(200)]);
// ---------------- Hexagon ----------------
const HX = 'art-jhs-hexagon-kente';
check(HX, 'reference solution (repeat 6, 60)', 'ACCEPT', [REP(6, [F(75), L(60)])]);
check(HX, 'regular hexagon clockwise', 'ACCEPT', [REP(6, [F(80), R(60)])]);
check(HX, 'EQUILATERAL BUT IRREGULAR hexagon (turns 40/80 alternating)', 'REJECT', [REP(3, [F(75), L(40), F(75), L(80)])]);
check(HX, 'regular hexagon built from 6 explicit blocks (no Repeat)', 'ACCEPT', [F(75), L(60), F(75), L(60), F(75), L(60), F(75), L(60), F(75), L(60), F(75), L(60)]);
// ---------------- Diamond ----------------
const DM = 'art-jhs-coordinate-diamond';
check(DM, 'reference solution', 'ACCEPT', [{ type: 'setColor', color: '#0284C7' }, { type: 'penUp' }, GO(0, 100), PD, GO(100, 0), GO(0, -100), GO(-100, 0), GO(0, 100)]);
check(DM, 'diamond clockwise from another vertex', 'ACCEPT', [PU, GO(100, 0), PD, GO(0, -100), GO(-100, 0), GO(0, 100), GO(100, 0)]);
check(DM, 'BOW-TIE visiting same four vertices in the wrong order', 'REJECT', [PU, GO(0, 100), PD, GO(0, -100), GO(100, 0), GO(-100, 0), GO(0, 100)]);
check(DM, 'two triangles sharing a vertex (pen lifted once)', 'REJECT', [PU, GO(0, 100), PD, GO(100, 0), GO(0, -100), PU, GO(-100, 0), PD, GO(0, 100), GO(0, -100)]);
// ---------------- Rosette ----------------
const RS = 'art-advanced-rosette-mandala';
check(RS, 'reference solution', 'ACCEPT', [REP(12, [REP(4, [F(75), L(90)]), L(30)])]);
check(RS, 'rosette of hexagons (12 x hexagon 72 segs)', 'ACCEPT', [REP(12, [REP(6, [F(50), L(60)]), L(30)])]);
check(RS, '48-GON "circle" (not a rosette)', 'REJECT', [REP(48, [F(75), L(7.5)])]);
check(RS, '48 segments of one straight zig-zag', 'REJECT', [REP(24, [F(100), L(170), F(100), R(170)])]);
// ---------------- Star ----------------
const ST = 'art-advanced-star-polygon';
const stp = [{ type: 'penUp' }, GO(-75, 20), PD];
check(ST, 'reference solution (turnRight 144)', 'ACCEPT', [...stp, REP(5, [F(150), R(144)])]);
check(ST, 'mirror star (turnLeft 144)', 'ACCEPT', [...stp, REP(5, [F(150), L(144)])]);
check(ST, 'same star using turnLeft 216 (= right 144)', 'ACCEPT', [...stp, REP(5, [F(150), L(216)])]);
check(ST, 'same star using turnRight -216', 'ACCEPT', [...stp, REP(5, [F(150), R(-216)])]);
check(ST, 'star starting elsewhere/larger (side 160)', 'ACCEPT', [PU, GO(-80, 60), PD, REP(5, [F(160), R(144)])]);
check(ST, 'star drawn with 5 explicit goto vertices', 'ACCEPT', [PU, GO(0, 100), PD, GO(59, -81), GO(-95, 31), GO(95, 31), GO(-59, -81), GO(0, 100)]);
check(ST, 'PENTAGRAM-LOOKING but {7/3} heptagram (turn 154.29 x 7)', 'REJECT', [...stp, REP(7, [F(100), R(154.29)])]);
check(ST, 'pentagon turn 72 x5', 'REJECT', [...stp, REP(5, [F(150), R(72)])]);
check(ST, 'five-segment zig-zag turns summing to 720 but not closed', 'REJECT', [...stp, REP(1, [F(150), R(144)]), REP(1, [F(150), R(144)]), REP(1, [F(150), R(144)]), REP(1, [F(120), R(144)]), REP(1, [F(150), R(144)])]);
check(ST, 'double-wound pentagon (10 edges, turn 72 x10 = 720)', 'REJECT', [...stp, REP(10, [F(150), R(72)])]);

// ---------------- engine arithmetic / budgets ----------------
type Row2 = { name: string; ok: boolean; detail: string };
const eng: Row2[] = [];
const e = (name: string, ok: boolean, detail: string) => eng.push({ name, ok, detail });
{
  const r = executeArtProgram(N([REP(360, [F(0.004)])]));
  e('360 x forward 0.004 should travel 1.44 px (sub-0.005 steps must not vanish)', Math.abs(r.finalState.x - 1.44) < 0.01, `x=${r.finalState.x} segs=${r.segments.length}`);
  const r2 = executeArtProgram(N([REP(360, [L(0.004)])]));
  e('360 x turnLeft 0.004 should give heading 1.44 deg', Math.abs(r2.finalState.heading - 1.44) < 0.01, `heading=${r2.finalState.heading}`);
  const r3 = executeArtProgram(N([REP(100, [F(1), L(3.6)])]));
  e('100 x (forward 1, left 3.6) closes a 100-gon: end within 0.05 px of start', Math.hypot(r3.finalState.x, r3.finalState.y) < 0.05, `end=(${r3.finalState.x},${r3.finalState.y})`);
}
{
  // NOTE: maxRepeatCount is 360, so budgets are exercised through nesting (probe corrected after first run; first run used invalid single-level counts).
  const ok2000 = executeArtProgram(N([REP(20, [REP(100, [F(1)])])]));
  const over = executeArtProgram(N([REP(10, [REP(201, [F(1)])])]));
  e('exactly 2000 executed steps (20x100) is allowed', ok2000.ok === true && ok2000.executedSteps === 2000, `ok=${ok2000.ok} steps=${ok2000.executedSteps} err=${ok2000.error ?? ''}`);
  e('2001+ executed steps (10x201 = 2010) is rejected clearly', over.ok === false && !!over.error, `ok=${over.ok} err=${over.error ?? ''}`);
  // Loop budget counts every iteration at every level: 20 + 20*10 + 20*10*10 = 2,220 -> below 20,000.
  const lo = executeArtProgram(N([REP(20, [REP(10, [REP(10, [])])])]));
  e('empty 20x10x10 (2,220 iterations incl. outer levels) allowed', lo.ok === true, `ok=${lo.ok} err=${lo.error ?? ''}`);
  const hi = executeArtProgram(N([REP(20, [REP(20, [REP(20, [REP(20, [])])])])]));
  e('empty 20^4 (160,000 iterations) rejected by 20,000 cap', hi.ok === false && /loop iterations/.test(hi.error ?? ''), `ok=${hi.ok} err=${hi.error ?? ''}`);
  const hi2 = executeArtProgram(N([REP(360, [REP(360, [REP(360, [REP(360, [])])])])]));
  e('empty 360^4 rejected quickly', hi2.ok === false, `ok=${hi2.ok} err=${hi2.error ?? ''}`);
}
{
  const far = executeArtProgram(N([F(400), F(400), F(400)]));
  e('forward 1200 reaches x=1200 (no clamp) and is flagged as off-canvas or fully reported', far.finalState.x === 1200, `x=${far.finalState.x} ok=${far.ok} err=${far.error ?? ''}`);
  const bigGoto = executeArtProgram(N([GO(10001, 0)]));
  e('goto beyond logical limit (10,001) is rejected', bigGoto.ok === false, `ok=${bigGoto.ok} err=${bigGoto.error ?? ''}`);
}

let bad = 0;
for (const r of rows) { if (!r.ok) bad++; console.log(`${r.ok ? 'ok  ' : 'BAD '} ${r.project.padEnd(24)} EXPECT-${r.expect} got ${r.got}  ${r.name}${r.why ? '  [failed checks: ' + r.why + ']' : ''}`); }
for (const r of eng) { if (!r.ok) bad++; console.log(`${r.ok ? 'ok  ' : 'BAD '} engine ${r.name}  [${r.detail}]`); }
console.log(`\nGRADER ROWS ${rows.length} (false-accept ${rows.filter(r => !r.ok && r.expect === 'REJECT').length}, false-reject ${rows.filter(r => !r.ok && r.expect === 'ACCEPT').length}); ENGINE ROWS ${eng.length}; TOTAL BAD ${bad}`);
process.exit(bad ? 1 : 0);


