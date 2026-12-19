// Phase A audit: executes the Python emitted by emitPythonTurtleCode in the real Pyodide sandbox with an independent turtle shim, and compares segments with the engine.
// Also checks pseudocode structurally (call count and loop bounds) and the three Free Draw templates (validate, run, emitted code).
// Usage: AUD=<tree> PYODIDE_CACHE=1 node art-python-correspondence.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..');
const esb = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright')); const AUD = process.env.AUD || repo; const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'artpy-'));
const load = async (rel, n) => { const o = path.join(tmp, n + '.mjs'); esb.buildSync({ entryPoints: [path.join(AUD, rel)], bundle: true, format: 'esm', outfile: o, platform: 'node', logLevel: 'silent', alias: { '@': path.join(AUD, 'src') } }); return import(pathToFileURL(o).href); };
const E = await load('src/lib/art-studio/turtle-engine.ts', 'e'); const P = await load('src/lib/art-studio/pilot-projects.ts', 'p');
const bundle = esb.buildSync({ entryPoints: [path.join(AUD, 'src/lib/python-runner.ts')], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const browser = await pw.chromium.launch(); const context = await browser.newContext();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(context); }
const page = await context.newPage(); await context.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><html><body><script>${bundle}\nwindow.PR = PR;</script></body></html>` })); await page.goto('http://harness.test/');
const SHIM = `import sys, types, math, json
_segs = []
class Turtle:
    def __init__(s): s.x = 0.0; s.y = 0.0; s.h = 0.0; s.pen = True; s.c = None; s.w = None
    def _mv(s, nx, ny):
        if s.pen: _segs.append([s.x, s.y, nx, ny, s.c, s.w])
        s.x, s.y = nx, ny
    def forward(s, d): s._mv(s.x + d*math.cos(math.radians(s.h)), s.y + d*math.sin(math.radians(s.h)))
    def backward(s, d): s.forward(-d)
    def left(s, a): s.h += a
    def right(s, a): s.h -= a
    def setheading(s, a): s.h = a
    def penup(s): s.pen = False
    def pendown(s): s.pen = True
    def pencolor(s, c): s.c = c
    def pensize(s, w): s.w = w
    def goto(s, x, y): s._mv(x, y)
    def clear(s): _segs.clear()
m = types.ModuleType('turtle'); m.Turtle = Turtle; sys.modules['turtle'] = m
`;
let fails = 0, n = 0; const rec = (ok, id, d) => { n++; if (!ok) fails++; console.log(`${ok ? 'PASS' : 'FAIL'} ${id}${d ? ' :: ' + d : ''}`); };
let gate; for (let i = 0; i < 3; i++) { gate = await page.evaluate(() => window.PR.runPython('print(1)', { timeoutMs: 40000, preStartTimeoutMs: 60000 })); if (gate.ok) break; } if (!gate.ok) { console.log('BOOT GATE FAILED'); process.exit(2); }
const cases = []; for (const p of P.ART_STUDIO_PILOT_PROJECTS) { cases.push([p.id + ' starter', p.starterProgram]); cases.push([p.id + ' solution', p.solutionProgram]); } for (const t of P.ART_FREE_DRAW_TEMPLATES) cases.push(['template ' + t.id, t.program]);
const near = (a, b) => Math.abs(a - b) <= 0.02;
for (const [label, prog] of cases) {
  const v = E.validateArtProgram(prog); const r = E.executeArtProgram(prog); const py = E.emitPythonTurtleCode(prog); const ps = E.emitPseudocodeTurtle(prog);
  rec(v.ok && r.ok, `${label}: validates and executes`, v.ok && r.ok ? `${r.segments.length} segments` : JSON.stringify(v.errors || r.errors || r.error || '').slice(0, 120));
  const run = await page.evaluate(([code]) => window.PR.runPython(code, { timeoutMs: 30000 }).then(x => ({ ok: x.ok, out: x.output, err: x.error })), [SHIM + py + '\nprint(json.dumps(_segs))']);
  let segs = null; try { segs = JSON.parse((run.out || '').trim().split('\n').pop()); } catch { }
  if (!run.ok || !segs) { rec(false, `${label}: emitted Python runs in sandbox`, (run.err || run.out || '').slice(0, 160)); continue; }
  const es = r.segments; const geo = segs.length === es.length && segs.every((s, i) => { const g = es[i]; const f = g.from || { x: g.x1, y: g.y1 }, t = g.to || { x: g.x2, y: g.y2 }; return near(s[0], f.x) && near(s[1], f.y) && near(s[2], t.x) && near(s[3], t.y); });
  rec(geo, `${label}: emitted Python segments equal engine segments`, `py ${segs.length} vs engine ${es.length}`);
  const colOK = segs.every((s, i) => { const g = es[i]; return !g || g.color === undefined || String(g.color).toLowerCase() === String(s[4]).toLowerCase(); }); const widOK = segs.every((s, i) => { const g = es[i]; return !g || g.width === undefined || g.width === s[5]; });
  rec(colOK && widOK, `${label}: emitted Python colour and width equal engine`);
  // pseudocode structural: number of CALL Forward/Backward lines and FOR bounds equal the Python's counts
  const cnt = (s, re) => (s.match(re) || []).length; rec(cnt(ps, /CALL Forward\(/g) === cnt(py, /t\.forward\(/g) && cnt(ps, /CALL TurnLeft\(/g) === cnt(py, /t\.left\(/g) && cnt(ps, /CALL TurnRight\(/g) === cnt(py, /t\.right\(/g) && cnt(ps, /^\s*FOR /gm) === cnt(py, /^\s*for _ in range/gm), `${label}: pseudocode has the same command and loop counts as Python`);
  const bounds = [...ps.matchAll(/TO (\d+)/g)].map(m => +m[1]).join(','), pb = [...py.matchAll(/range\((\d+)\)/g)].map(m => +m[1]).join(','); rec(bounds === pb, `${label}: pseudocode loop bounds equal Python range bounds`, `${bounds} vs ${pb}`);
}
console.log(`tally: checks=${n} fails=${fails}`); await browser.close(); process.exit(fails ? 1 : 0);
