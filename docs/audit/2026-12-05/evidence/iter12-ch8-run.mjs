// Iteration 12: executes the 9 IGCSE Chapter 8 Python Academy lessons (python-ch8-missions.ts) that the Iteration 11 inventory (63 core lessons) did not cover.
// Each starter is run with the lesson's own stdin/validation/strictInput and judged with the page rules (checkRequiredTechniques + outputMatches + validation);
// then an empty program and a literal-print of the expected output are tried (assessment-validity probes).
// Usage: AUD=<abs audited worktree> node iter12-ch8-run.mjs [chromium|webkit]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esb = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const AUD = process.env.AUD; const br = process.argv[2] === 'webkit' ? 'webkit' : 'chromium'; const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'c8-'));
const load = async (rel, n) => { const o = path.join(tmp, n + '.mjs'); esb.buildSync({ entryPoints: [path.join(AUD, rel)], bundle: true, format: 'esm', outfile: o, platform: 'node', logLevel: 'silent' }); return import(pathToFileURL(o).href); };
const C8 = await load('src/lib/python-ch8-missions.ts', 'c8'); const T = await load('src/lib/coding-platform/technique-validator.ts', 't'); const R = await load('src/lib/python-runner.ts', 'r');
const bundle = esb.buildSync({ entryPoints: [path.join(AUD, 'src/lib/python-runner.ts')], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const lessons = C8.IGCSE_CH8_PYTHON_PHASE.mainTopics.flatMap(t => t.lessons);
const b = await pw[br].launch(); const ctx = await b.newContext(); const page = await ctx.newPage();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx); }
await page.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>` })); await page.goto('http://harness.test/');
const run = (code, l) => page.evaluate(async ([c, l]) => { const r = await PR.runPython(c, { stdin: l.defaultStdin, validation: l.validation, strictInput: Boolean(l.strictInput), timeoutMs: 10000, preStartTimeoutMs: 90000 }); return { ok: r.ok, output: r.output || '', error: r.error || '', passed: r.passed }; }, [code, l]);
let fails = 0; const rec = (st, id, d) => { if (st === 'FAIL') fails++; console.log(`${st.padEnd(5)} ${id}${d ? ' :: ' + d : ''}`); };
console.log('meta: ' + JSON.stringify({ browser: `${br} ${b.version()}`, aud: AUD, lessons: lessons.length }));
const judge = (l, code, r) => { const missing = T.checkRequiredTechniques(code, l.mustUse); const outOk = l.expectOutput === undefined || R.outputMatches(r.output, l.expectOutput); const valOk = !l.validation || r.passed === true; return r.ok && !missing.length && outOk && valOk; };
for (const l of lessons) {
  const r = await run(l.startingCode, l); rec(judge(l, l.startingCode, r) ? 'PASS' : 'FAIL', `${l.id} starter passes its own check (demonstration)`, JSON.stringify({ ok: r.ok, out: r.output.slice(0, 60), err: r.error.slice(0, 80), passed: r.passed }));
  const e = await run('', l); rec(judge(l, '', e) ? 'FAIL' : 'PASS', `${l.id} empty program rejected`);
  if (l.expectOutput !== undefined) { const lit = `print(${JSON.stringify(l.expectOutput)})`; const x = await run(lit, l); rec('INFO', `${l.id} literal print of expected output ${judge(l, lit, x) ? 'ACCEPTED' : 'rejected'}`); }
}
await b.close(); console.log('tally fails=' + fails); process.exit(fails ? 1 : 0);
