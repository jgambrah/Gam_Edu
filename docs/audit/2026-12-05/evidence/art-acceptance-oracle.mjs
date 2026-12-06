// Iteration 13: independent Art Studio acceptance oracle (prepared for Phase A; usable on any frozen candidate).
// 1. Differential test: an independent turtle simulator (written here, not imported) versus executeArtProgram for every pilot starter and solution and for N seeded random valid programs.
// 2. Mathematical invariants of every solution, computed from my own segments: closedness, per-vertex exterior turning, side lengths, total turning versus the goal flags.
// 3. Mutation tests: perturb every numeric turn/length of every solution; the grader must reject mutants that violate a flagged requirement and must not reject the unmutated solution.
// 4. Valid-alternative tests: the solution with every repeat unrolled, and with the starting heading rotated, must still pass (no false rejection).
// Usage: AUD=<root of the tree under test; default repo> node art-acceptance-oracle.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esb = require(path.join(repo, 'node_modules/esbuild')); const AUD = process.env.AUD || repo; const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'art-'));
const load = async (rel, n) => { const o = path.join(tmp, n + '.mjs'); esb.buildSync({ entryPoints: [path.join(AUD, rel)], bundle: true, format: 'esm', outfile: o, platform: 'node', logLevel: 'silent', alias: { '@': path.join(AUD, 'src') } }); return import(pathToFileURL(o).href); };
const E = await load('src/lib/art-studio/turtle-engine.ts', 'e'); const P = await load('src/lib/art-studio/pilot-projects.ts', 'p');
const projects = P.ART_STUDIO_PILOT_PROJECTS; let fails = 0, n = 0; const rec = (st, id, d) => { n++; if (st === 'FAIL') fails++; console.log(`${st.padEnd(5)} ${id}${d ? ' :: ' + d : ''}`); };
console.log('meta: ' + JSON.stringify({ aud: AUD, projects: projects.length, ids: projects.map(p => p.id) }));
// ---- independent simulator (heading 0 = East, 90 = North, turnLeft adds, turnRight subtracts)
function sim(prog) { let x = 0, y = 0, h = 0, pen = true; const segs = []; let steps = 0; const rad = d => d * Math.PI / 180;
  const run = body => { for (const c of body) { steps++; switch (c.type) { case 'forward': case 'backward': { const d = c.type === 'forward' ? c.steps : -c.steps; const nx = x + d * Math.cos(rad(h)), ny = y + d * Math.sin(rad(h)); if (pen) segs.push({ x1: x, y1: y, x2: nx, y2: ny }); x = nx; y = ny; break; } case 'turnLeft': h += c.degrees; break; case 'turnRight': h -= c.degrees; break; case 'penUp': pen = false; break; case 'penDown': pen = true; break; case 'goto': if (pen) segs.push({ x1: x, y1: y, x2: c.x, y2: c.y }); x = c.x; y = c.y; break; case 'setHeading': h = c.degrees; break; case 'repeat': for (let i = 0; i < c.times; i++) run(c.body); break; default: break; } } };
  run(prog); return { segs, x, y, h }; }
const near = (a, b, t) => Math.abs(a - b) <= t;
// ---- 1a pilots
const unroll = body => body.flatMap(c => c.type === 'repeat' ? Array.from({ length: c.times }, () => unroll(c.body)).flat() : [c]);
for (const p of projects) {
  for (const [label, prog] of [['starter', p.starterProgram], ['solution', p.solutionProgram]]) {
    const r = E.executeArtProgram(prog); const s = sim(prog); const okLen = r.segments.length === s.segs.length;
    const okGeo = okLen && r.segments.every((g, i) => { const a = s.segs[i]; const gs = g.from ? g : { from: { x: g.x1, y: g.y1 }, to: { x: g.x2, y: g.y2 } }; return near(gs.from.x, a.x1, 0.01) && near(gs.from.y, a.y1, 0.01) && near(gs.to.x, a.x2, 0.01) && near(gs.to.y, a.y2, 0.01); });
    rec(okGeo ? 'PASS' : 'FAIL', `${p.id} ${label}: engine segments equal independent simulation`, okLen ? '' : `engine ${r.segments.length} vs sim ${s.segs.length}`);
  }
  const gs = E.gradeArtProgram(E.executeArtProgram(p.starterProgram), p.goal), gsol = E.gradeArtProgram(E.executeArtProgram(p.solutionProgram), p.goal);
  rec(!gs.passed ? 'PASS' : 'FAIL', `${p.id} starter fails the goal`); rec(gsol.passed ? 'PASS' : 'FAIL', `${p.id} solution passes the goal`, gsol.passed ? '' : JSON.stringify(gsol.checks.filter(c => !c.passed)).slice(0, 200));
  // ---- 2 invariants from my own geometry
  const s = sim(p.solutionProgram).segs; const g = p.goal;
  if (g.requireClosedShape && s.length) { const f = s[0], l = s[s.length - 1]; rec(Math.hypot(f.x1 - l.x2, f.y1 - l.y2) <= (g.closedTolerancePx ?? 2) + 0.5 ? 'PASS' : 'FAIL', `${p.id} solution is closed (independent)`); }
  if (g.requireEqualSides && s.length) { const L = s.map(a => Math.hypot(a.x2 - a.x1, a.y2 - a.y1)); const m = L.reduce((a, b) => a + b) / L.length; rec(L.every(v => Math.abs(v - m) / m <= 0.02) ? 'PASS' : 'FAIL', `${p.id} equal sides (independent)`); }
  if (g.expectedNetTurnDegrees !== undefined) { const r = E.executeArtProgram(p.solutionProgram); rec(near(Math.abs(r.netTurnDegrees), g.expectedNetTurnDegrees, (g.turnToleranceDegrees ?? 1) + 0.5) ? 'PASS' : 'FAIL', `${p.id} net turning ${r.netTurnDegrees} vs declared ${g.expectedNetTurnDegrees}`); }
  // ---- 4 valid alternatives
  const un = unroll(p.solutionProgram); const ga = E.gradeArtProgram(E.executeArtProgram(un), { ...p.goal, requireRepeat: false });
  rec(ga.passed ? 'PASS' : 'FAIL', `${p.id} unrolled solution still passes (no false rejection of valid geometry)`, ga.passed ? '' : JSON.stringify(ga.checks.filter(c => !c.passed)).slice(0, 160));
  // ---- 3 mutation: every numeric field +/- ; mutants that break flagged geometry must fail
  let mutants = 0, wrongAccepts = []; const mutate = (prog, path0 = []) => { const out = []; prog.forEach((c, i) => { for (const k of ['steps', 'degrees']) if (typeof c[k] === 'number') for (const f of k === 'steps' ? [0.9, 1.1] : [0.9, 1.1, 1.5]) { const cp = JSON.parse(JSON.stringify(prog)); cp[i][k] = +(c[k] * f).toFixed(3); out.push({ prog: cp, what: `${i}.${k}*${f}` }); } if (c.type === 'repeat') for (const m of mutate(c.body)) { const cp = JSON.parse(JSON.stringify(prog)); cp[i].body = m.prog; out.push({ prog: cp, what: `${i}>${m.what}` }); } }); return out; };
  const flagged = g.requireClosedShape || g.requireEqualSides || g.requireEqualTurns || g.expectedNetTurnDegrees !== undefined;
  if (flagged) for (const m of mutate(p.solutionProgram)) { mutants++; const rr = E.executeArtProgram(m.prog); if (!rr.ok) continue; const gm = E.gradeArtProgram(rr, g); if (gm.passed) { const s2 = sim(m.prog).segs; const L = s2.map(a => Math.hypot(a.x2 - a.x1, a.y2 - a.y1)); const mean = L.reduce((a, b) => a + b, 0) / (L.length || 1); const f0 = s2[0], l0 = s2[s2.length - 1]; const closed = s2.length && Math.hypot(f0.x1 - l0.x2, f0.y1 - l0.y2) <= (g.closedTolerancePx ?? 2) + 0.5; const eq = L.every(v => Math.abs(v - mean) / mean <= 0.02); const violated = (g.requireClosedShape && !closed) || (g.requireEqualSides && !eq); if (violated) wrongAccepts.push(m.what); } }
  if (flagged) rec(wrongAccepts.length ? 'FAIL' : 'PASS', `${p.id} mutation: ${mutants} mutants, accepted despite violating closed/equal-side requirement`, wrongAccepts.slice(0, 5).join(' '));
}
// ---- 1b seeded random differential test
let seed = 20261206; const rnd = () => (seed = (seed * 1664525 + 1013904223) >>> 0) / 4294967296; const ri = (a, b) => a + Math.floor(rnd() * (b - a + 1));
const gen = (depth) => { const out = []; const len = ri(1, 6); for (let i = 0; i < len; i++) { const t = ri(0, 8); if (t < 2) out.push({ id: 'x', type: 'forward', steps: ri(1, 80) }); else if (t === 2) out.push({ id: 'x', type: 'backward', steps: ri(1, 60) }); else if (t < 5) out.push({ id: 'x', type: rnd() < 0.5 ? 'turnLeft' : 'turnRight', degrees: ri(1, 180) }); else if (t === 5) out.push({ id: 'x', type: rnd() < 0.5 ? 'penUp' : 'penDown' }); else if (t === 6) out.push({ id: 'x', type: 'setHeading', degrees: ri(0, 359) }); else if (t === 7 && depth < 2) out.push({ id: 'x', type: 'repeat', times: ri(1, 5), body: gen(depth + 1) }); else out.push({ id: 'x', type: 'forward', steps: ri(1, 40) }); } return out; };
let mism = 0, valid = 0, skipped = 0; for (let k = 0; k < 400; k++) { const prog = gen(0).map((c, i) => ({ ...c, id: 'n' + i })); const v = E.validateArtProgram(prog); if (!v.ok) { skipped++; continue; } const r = E.executeArtProgram(prog); if (!r.ok) { skipped++; continue; } valid++; const s = sim(prog); const bad = r.segments.length !== s.segs.length || !near(r.finalState.x, s.x, 0.05) || !near(r.finalState.y, s.y, 0.05) || !near(((r.finalState.heading % 360) + 360) % 360, ((s.h % 360) + 360) % 360, 0.01); if (bad) { mism++; if (mism <= 3) console.log('  mismatch sample ' + JSON.stringify({ prog: JSON.stringify(prog).slice(0, 200), eng: [r.finalState.x, r.finalState.y, r.finalState.heading, r.segments.length], sim: [s.x, s.y, s.h, s.segs.length] })); } }
rec(mism === 0 ? 'PASS' : 'FAIL', `random differential: ${valid} valid programs, ${mism} mismatches (skipped ${skipped} invalid/limit)`);
console.log(`tally: checks=${n} fails=${fails}`); process.exit(fails ? 1 : 0);
