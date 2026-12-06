// Iteration 11: P2A-049 verification. (1) compiles every preloaded .py module in the sandbox filesystem, (2) imports each top-level module/package,
// (3) functional spot checks of the preloaded helper modules with exact expected output, (4) runs the real p4-2-3 starter and a reference solution,
// (5) runs every cheat-sheet snippet (32) and reports runtime errors (EOF on input() is classified separately).
// Usage: PR_SRC=<abs python-runner.ts> node module-integrity.mjs [chromium|webkit]   (PYODIDE_CACHE=1 for the disk cache)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts'); const br = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'mi-')); const o = path.join(tmp, 'pa.mjs');
esbuild.buildSync({ entryPoints: [path.join(repo, 'src/lib/python-academy-data.ts')], bundle: true, format: 'esm', outfile: o, platform: 'node', logLevel: 'silent' });
const PA = await import(pathToFileURL(o).href);
const lessons = PA.PYTHON_ACADEMY_CURRICULUM.flatMap(p => p.mainTopics.flatMap(t => t.lessons)); const p423 = lessons.find(l => l.id === 'p4-2-3');
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const b = await pw[br].launch(); const ctx = await b.newContext(); const page = await ctx.newPage();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx); console.log('note: Pyodide CDN responses served through the read-through disk cache (same bytes)'); }
await page.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>` })); await page.goto('http://harness.test/');
console.log('meta: ' + JSON.stringify({ runner: PR_SRC, browser: `${br} ${b.version()}` }));
const run = (code, o = {}) => page.evaluate(async ([c, o]) => { const r = await PR.runPython(c, { timeoutMs: 30000, preStartTimeoutMs: 90000, ...o }); return { ok: r.ok, output: r.output || '', error: r.error || '' }; }, [code, o]);
const results = []; const rec = (id, status, d) => { results.push({ id, status }); console.log(`${status.padEnd(7)} ${id} :: ${typeof d === 'string' ? d : JSON.stringify(d).slice(0, 400)}`); };
let g; for (let i = 0; i < 3; i++) { g = await run('print(1)'); if (g.ok) break; } if (!g.ok) { console.log('BOOT GATE FAILED'); await b.close(); process.exit(2); }
// 1 + 2: compile and import
const scan = await run(`import os, sys, json
res = []
for root, _, files in os.walk('/home/pyodide'):
    for f in sorted(files):
        if f.endswith('.py'):
            p = os.path.join(root, f)
            try:
                compile(open(p).read(), p, 'exec'); res.append(['ok', p, ''])
            except Exception as e:
                res.append(['SYNTAX', p, type(e).__name__ + ': ' + str(e)])
print(json.dumps(res))`);
let files = []; try { files = JSON.parse(scan.output.trim()); } catch { rec('scan', 'FAIL', scan); }
for (const [st, p, e] of files) rec('compile ' + p.replace('/home/pyodide/', ''), st === 'ok' ? 'PASS' : 'FAIL', e || 'compiles');
const mods = [...new Set(files.map(([, p]) => p.replace('/home/pyodide/', '').replace(/\/__init__\.py$/, '').replace(/\.py$/, '').replace(/\//g, '.')))];
for (const m of mods) { const r = await run(`import importlib\nimportlib.import_module(${JSON.stringify(m)})\nprint("imported")`); rec('import ' + m, r.ok && r.output.trim() === 'imported' ? 'PASS' : 'FAIL', r.ok ? 'ok' : r.error.slice(0, 160)); }
// 3 functional spot checks (exact outputs from the module source semantics)
const fx = [
  ['pizza.make_pizza prints header, "Toppings:" and one line per topping', 'from pizza import make_pizza\nmake_pizza("medium", "pepperoni", "bacon")', '\nMaking a medium pizza.\nToppings:\n- pepperoni\n- bacon\n'],
  ['pizza.make_pizza with no toppings', 'import pizza\npizza.make_pizza("small")', '\nMaking a small pizza.\nToppings:\n'],
  ['full_names.get_full_name two names', 'from full_names import get_full_name\nprint(get_full_name("albert", "einstein"))', 'Albert Einstein\n'],
  ['full_names.get_full_name with middle', 'from full_names import get_full_name\nprint(get_full_name("john", "hooker", "lee"))', 'John Lee Hooker\n'],
];
for (const [n, code, exp] of fx) { const r = await run(code); rec('functional ' + n, r.ok && r.output === exp ? 'PASS' : 'FAIL', { ok: r.ok, out: r.output, exp, err: r.error.slice(0, 120) }); }
{ const r = await run('from accountant import Accountant\na = Accountant()\nprint(type(a).__name__)'); rec('functional accountant.Accountant instantiates', r.ok ? 'PASS' : 'FAIL', r.ok ? r.output : r.error.slice(0, 120)); }
{ const r = await run('from car import Car\nc = Car("audi", "a4", 2024)\nc.fill_tank()\nc.add_fuel(1)\nc.update_fuel_level(99)\nprint(c.fuel_level)'); rec('functional car.Car fuel methods', r.ok && r.output === "Fuel tank is full.\nThe tank won't hold that much.\nThe tank can't hold that much!\n15\n" ? 'PASS' : 'FAIL', r.ok ? r.output : r.error.slice(0, 120)); }
// 4 p4-2-3
if (p423) {
  const s = await run(p423.startingCode); rec('p4-2-3 learner starter runs and prints the three pizzas', s.ok && /Making a medium pizza\./.test(s.output) && /- pepperoni/.test(s.output) && /Making a small pizza\./.test(s.output) ? 'PASS' : 'FAIL', { ok: s.ok, out: s.output.slice(0, 120), err: s.error.slice(0, 120) });
  const ref = "from pizza import make_pizza\nmake_pizza('medium', 'pepperoni')"; const rr = await run(ref);
  rec('p4-2-3 reference solution (task text: medium + pepperoni) satisfies mustUse and prints exactly', rr.ok && rr.output === '\nMaking a medium pizza.\nToppings:\n- pepperoni\n' && (p423.mustUse || []).every(t => ref.includes(t)) ? 'PASS' : 'FAIL', { ok: rr.ok, out: rr.output, err: rr.error.slice(0, 120), mustUse: p423.mustUse });
}
// 5 cheat sheets
const sheets = PA.PYTHON_CHEAT_SHEETS || []; let n = 0;
for (const sh of sheets) for (const sn of sh.snippets) { n++; const r = await run(sn.code, { stdin: '5\n5\n5\n5', timeoutMs: 20000 }); const eof = /EOF/.test(r.error);
  rec(`cheat ${sh.id} / ${sn.label}`.slice(0, 90), r.ok ? 'PASS' : (eof ? 'INFO' : 'FAIL'), r.ok ? 'runs' : r.error.slice(0, 160)); }
const t = results.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {}); console.log('snippets run: ' + n + ' tally: ' + JSON.stringify(t));
await b.close(); process.exit(results.some(r => r.status === 'FAIL') ? 1 : 0);
