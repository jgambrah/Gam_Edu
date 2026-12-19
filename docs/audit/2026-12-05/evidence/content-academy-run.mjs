// Iteration 10: executes every built-in Python Academy lesson's startingCode in the real sandbox and applies the page's own check logic
// (python-academy/page.tsx lines ~339-380): mustUse (comments stripped except for '#'), validation (result.passed), expectOutput (outputMatches), needsPlot.
// Also runs two negative controls per lesson: an empty program and (when expectOutput exists) a program that only prints the expected text.
// Usage: PR_SRC=<abs python-runner.ts> node content-academy-run.mjs [chromium|webkit] [from] [to]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts'); const br = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const inv = JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), 'content-inventory.json'), 'utf8'));
const from = Number(process.argv[3] || 1), to = Number(process.argv[4] || 9999);
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const b = await pw[br].launch(); const ctx0 = await b.newContext(); const page = await ctx0.newPage();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx0); console.log('note: Pyodide CDN responses served through the read-through disk cache (same bytes)'); }
await page.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>` })); await page.goto('http://harness.test/');
console.log('meta: ' + JSON.stringify({ runner: PR_SRC, browser: `${br} ${b.version()}`, lessons: inv.pythonAcademy.length }));
const run = (code, o) => page.evaluate(async ([c, o]) => { const r = await PR.runPython(c, { timeoutMs: 20000, preStartTimeoutMs: 60000, ...o }); return { ok: r.ok, output: r.output || '', error: r.error || '', passed: r.passed, image: !!r.image, timedOut: !!r.timedOut }; }, [code, o]);
const match = (a, e) => page.evaluate(([a, e]) => PR.outputMatches(a, e), [a, e]);
const check = async (l, code, r) => { const codeOnly = code.split('\n').map(x => x.replace(/#.*$/, '')).join('\n'); const problems = [];
  const missing = (l.mustUse || []).filter(t => !(t === '#' ? code : codeOnly).includes(t)); if (missing.length) problems.push('mustUse:' + missing.join('|'));
  if (l.validation && r.passed !== true) problems.push('validation');
  if (l.expectOutput !== undefined && !(await match(r.output, l.expectOutput))) problems.push('expectOutput');
  if (l.needsPlot && !r.image) problems.push('plot');
  const hasAny = !!(l.validation || l.expectOutput !== undefined || l.needsPlot); if (!hasAny && !r.output.trim()) problems.push('no-output'); return problems; };
let gate; for (let i = 0; i < 3; i++) { gate = await run('print(1)', {}); if (gate.ok) break; }
if (!gate.ok) { console.log('BOOT GATE FAILED'); await b.close(); process.exit(2); }
const rows = [];
for (const l of inv.pythonAcademy) { if (l.order < from || l.order > to) continue;
  const o = { validation: l.validation, stdin: l.defaultStdin ?? '', strictInput: Boolean(l.strictInput) };
  let r = await run(l.startingCode, o); let r2 = await run(l.startingCode, o);
  const init = /could not start/i.test(r.error) || /could not start/i.test(r2.error);
  const probs = r.ok ? await check(l, l.startingCode, r) : ['runtime:' + r.error.slice(0, 80)];
  const deterministic = r.ok && r2.ok && r.output === r2.output;
  const empty = await run('', { validation: l.validation, stdin: '' }); const emptyProbs = empty.ok ? await check(l, '', empty) : ['runtime'];
  let literal = null; if (l.expectOutput !== undefined) { const lit = 'print(' + JSON.stringify(l.expectOutput) + ')'; const lr = await run(lit, { validation: l.validation, stdin: '' }); const lp = lr.ok ? await check(l, lit, lr) : ['runtime']; literal = lp.length === 0; }
  const row = { order: l.order, id: l.id, title: l.title, class: init ? 'INCONCLUSIVE' : probs.length ? 'STARTER-FAILS-OWN-CHECK' : 'starter-passes', problems: probs, deterministic, emptyProgramAccepted: emptyProbs.length === 0, literalPrintAccepted: literal, ms: 0, outputHead: r.output.slice(0, 60) };
  rows.push(row); console.log(JSON.stringify(row));
}
const t = rows.reduce((a, r) => (a[r.class] = (a[r.class] || 0) + 1, a), {});
console.log('tally: ' + JSON.stringify(t) + ' emptyAccepted=' + rows.filter(r => r.emptyProgramAccepted).length + ' literalAccepted=' + rows.filter(r => r.literalPrintAccepted === true).length + ' nondeterministic=' + rows.filter(r => !r.deterministic).length);
fs.writeFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), `content-academy-run.${br}.json`), JSON.stringify(rows, null, 1));
await b.close();
