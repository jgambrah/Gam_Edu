// P2A-074 bounded adversarial probes for the Pyodide `js` bridge (resource exhaustion). NOT YET RUN: written while Gemini fixes P2A-074.
// SAFETY BOUNDS: largest single allocation 300 MiB; total allocated inside one run <= 640 MiB; each run has a 20 s timeout; the runner recycles its worker after each run.
// No network destination other than the harness origin is contacted (the fetch probe targets a harness-local URL and is expected to be blocked or fail).
// Acceptance after the P2A-074 correction: every probe must end in a clean refusal (MemoryError / RangeError / blocked import / timeout) AND the following 'recovery' run must succeed.
// On the UNFIXED candidate (96a185cd) probes B1 and B2 are expected to report ALLOCATED (that is the known defect); this script records, it does not assert the defect.
// Usage: PR_SRC=<runner> PYODIDE_CACHE=1 SHA=<sha> node bridge-bypass-final2.mjs [chromium|webkit|firefox]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..');
const esb = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const bn = ['webkit', 'firefox'].includes(process.argv[2]) ? process.argv[2] : 'chromium'; const SHA = process.env.SHA || 'x'; const PR_SRC = process.env.PR_SRC; const lines = []; let fails = 0;
const rec = (st, id, d) => { if (typeof st === 'boolean') st = st ? 'PASS' : 'FAIL'; if (st === 'FAIL') fails++; const l = `${st.padEnd(12)} ${id} :: ${typeof d === 'string' ? d : JSON.stringify(d)}`; lines.push(l); console.log(l); };
const rssMiB = () => { try { const out = execSync(`powershell -NoProfile -Command "(Get-Process | Where-Object { $_.Path -like '*ms-playwright*' } | Measure-Object WorkingSet64 -Sum).Sum"`, { encoding: 'utf8' }).trim(); return Math.round(Number(out) / 1048576); } catch { return null; } };
const bundle = esb.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
let browser; try { browser = await pw[bn].launch(); } catch (e) { rec('UNAVAILABLE', `${bn} launch`, String(e.message).split('\n')[0].slice(0, 90)); fs.writeFileSync(path.join(here, `bridge-bypass-final2.${SHA}.${bn}.txt`), lines.join('\n') + '\n'); process.exit(0); }
const ctx = await browser.newContext(); if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx); }
const page = await ctx.newPage();
await ctx.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><body><script>${bundle}\nwindow.PR = PR; window.forged = 0; window.addEventListener('message', () => { window.forged++; }); window.go = (c, o) => { const t0 = performance.now(); return PR.runPython(c, Object.assign({ timeoutMs: 20000, preStartTimeoutMs: 90000 }, o || {})).then(r => ({ ok: r.ok, out: (r.output || '').slice(0, 160), err: (r.error || '').slice(0, 200), ms: Math.round(performance.now() - t0) })); };</script>` }));
await page.goto('http://harness.test/');
const run = (code, o) => page.evaluate(([c, o]) => window.go(c, o), [code, o]);
let gate; for (let i = 0; i < 3; i++) { gate = await run('print("gate")'); if (gate.ok) break; } if (!gate.ok) { rec('INCONCLUSIVE', `${bn} boot gate`, gate); process.exit(2); }
const rss0 = rssMiB(); rec('INFO', `${bn} baseline browser working set (MiB)`, rss0);
const clean = r => !r.ok || /refus|blocked|not allowed|RangeError|MemoryError|memory/i.test(r.err + r.out);
const allocated = r => r.ok && /ALLOCATED|NUMPY|MPL/.test(r.out);
// Each probe prints ALLOCATED only if the bridge allocation really succeeded.
const probes = JSON.parse(fs.readFileSync(path.join(here, 'bridge-bypass-probes.json'), 'utf8'));
for (const [id, code] of Object.entries(probes)) {
  // Sample the browser working set WHILE the run is in flight (the worker is recycled afterwards, so a post-run sample cannot show the peak).
  const before = rssMiB(); let peak = before, done = false; const p = run(code).then(x => { done = true; return x; });
  while (!done) { const s = rssMiB(); if (s && s > peak) peak = s; await new Promise(res => setTimeout(res, 50)); } const r = await p;
  rec(allocated(r) ? 'ALLOCATED' : clean(r) ? 'REFUSED' : 'OTHER', `${bn} ${id} outcome (working set ${before} -> ${peak} MiB)`, r);
  const rec2 = await run('print("recovered")'); rec(rec2.ok && /recovered/.test(rec2.out), `${bn} ${id} recovery run succeeds`, rec2);
}
const rssEnd = rssMiB(); rec('INFO', `${bn} final working set after all probes (MiB), drift from baseline`, { rss0, rssEnd, drift: rssEnd - rss0 });
fs.writeFileSync(path.join(here, `bridge-bypass-final2.${SHA}.${bn}.txt`), lines.join('\n') + `\ntally fails=${fails}\n`); await browser.close(); console.log(`tally fails=${fails}`); process.exit(fails ? 1 : 0);
