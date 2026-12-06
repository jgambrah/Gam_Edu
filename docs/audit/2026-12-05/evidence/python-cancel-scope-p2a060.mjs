// Phase A audit: P2A-060 cancellation scope. Does the banner's Cancel (stopPython() with no run id) terminate unrelated queued runs?
// Usage: PR_SRC=<abs path to python-runner.ts> node python-cancel-scope-p2a060.mjs [chromium|webkit]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const browserName = process.argv[2] === 'webkit' ? 'webkit' : 'chromium'; const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts');
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const html = `<!doctype html><html><body><script>${bundle}\nwindow.PR = PR; window.ev = []; PR.onPythonStatus(e => window.ev.push(e.phase || JSON.stringify(e)));
window.start = (code, opts) => { const t0 = performance.now(); return PR.runPython(code, opts || {}).then(r => ({ ok: r.ok, out: r.output, err: (r.error || '').slice(0, 80), stopped: !!r.stoppedByUser, ms: Math.round(performance.now() - t0) })); };</script></body></html>`;
const browser = await pw[browserName].launch(); const context = await browser.newContext();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(context); }
const page = await context.newPage(); await context.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
await page.goto('http://harness.test/');
console.log('meta: ' + JSON.stringify({ runnerSha256: crypto.createHash('sha256').update(fs.readFileSync(PR_SRC)).digest('hex'), browser: `${browserName} ${browser.version()}` }));
let fails = 0; const rec = (st, id, d) => { if (st !== 'PASS') fails++; console.log(`${st.padEnd(5)} ${id} :: ${JSON.stringify(d)}`); };
const race = (p, ms) => Promise.race([p, new Promise(r => setTimeout(() => r({ HUNG: true }), ms))]);
// boot gate
let gate; for (let i = 0; i < 3; i++) { gate = await page.evaluate(() => window.start('print("gate")', { timeoutMs: 40000, preStartTimeoutMs: 60000 })); if (gate.ok) break; }
if (!gate.ok) { console.log('BOOT GATE FAILED ' + JSON.stringify(gate)); process.exit(2); }
const LONG = 'import time\nt=time.time()\nwhile time.time()-t<25:\n    pass\nprint("A-done")';
// Scenario 1: banner-style cancel (no id) with two queued unrelated runs
await page.evaluate(([L]) => { window.s1 = { a: window.start(L, { timeoutMs: 40000 }) }; window.s1.b = window.start('print("B-ran")', { timeoutMs: 40000 }); window.s1.c = window.start('print("C-ran")', { timeoutMs: 40000 }); }, [LONG]);
await page.waitForTimeout(2500);
await page.evaluate(() => window.PR.stopPython());
const s1 = await page.evaluate(async () => { const t = (p) => Promise.race([p, new Promise(r => setTimeout(() => r({ HUNG: true }), 45000))]); return { a: await t(window.s1.a), b: await t(window.s1.b), c: await t(window.s1.c) }; });
console.log('scenario1 raw: ' + JSON.stringify(s1));
const bSurvived = s1.b.ok && s1.b.out && s1.b.out.includes('B-ran'); const cSurvived = s1.c.ok && s1.c.out && s1.c.out.includes('C-ran');
rec(s1.a.stopped ? 'PASS' : 'FAIL', 'S1 active run A is stopped by the no-argument cancel', s1.a);
rec(bSurvived && cSurvived ? 'PASS' : 'FAIL', 'S1 queued runs B and C (other activities) still execute after the banner-style cancel', { b: s1.b, c: s1.c });
// Recovery after cancel
const rec1 = await page.evaluate(() => window.start('print("after-cancel")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }));
rec(rec1.ok && (rec1.out || '').includes('after-cancel') ? 'PASS' : 'FAIL', 'S2 runner recovers: a new run succeeds after cancel', rec1);
// Scenario 3: targeted cancel by id leaves the others intact
const ids = await page.evaluate(([L]) => { window.s3 = {}; const ids = {}; const r = window.PR.runPython(L, { timeoutMs: 40000, onRunId: (id) => { ids.a = id; } }); window.s3.a = r.then(x => ({ ok: x.ok, stopped: !!x.stoppedByUser })); window.s3.b = window.start('print("B3")', { timeoutMs: 40000 }); window.s3.ids = ids; return null; }, [LONG]).catch(() => null);
console.log('note: S3 uses runner API stopPython(runId); whether runPython exposes the id is checked by reading the source, not by this harness');
await browser.close(); console.log(`tally fails=${fails}`); process.exit(fails ? 1 : 0);
