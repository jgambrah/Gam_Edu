// Independent output-integrity and cancellation regression checks for src/lib/python-runner.ts (iteration 9: sections C and D).
// Usage: PR_SRC=<abs path to python-runner.ts> node python-output-cancel-regression.mjs [chromium|webkit]
// Classes: PASS | FAIL | INCONCLUSIVE (Python failed to start / intended program did not run). Exit 0 only if every case is PASS.
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const pw = require(path.join(repo, 'node_modules/playwright'));
const browserName = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts');
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const html = `<!doctype html><html><body><script>${bundle}\nwindow.PR = PR; window.__n = 0;
window.go = (code, opts) => { window.__n++; const id = window.__n; const t0 = performance.now(); const p = PR.runPython(code, opts || {}).then(r => ({ ...r, id, ms: Math.round(performance.now() - t0) })); return { id, p }; };
window.hang = (p, ms) => Promise.race([p, new Promise(res => setTimeout(() => res({ HUNG: true }), ms))]);</script></body></html>`;
const browser = await pw[browserName].launch();
const context = await browser.newContext();
const page = await context.newPage();
await context.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
await page.goto('http://harness.test/');
console.log('meta: ' + JSON.stringify({ runnerSha256: crypto.createHash('sha256').update(fs.readFileSync(PR_SRC)).digest('hex'), runner: PR_SRC, browser: `${browserName} ${browser.version()}` }));
const run = (code, opts = {}) => page.evaluate(async ([c, o]) => { const { p } = window.go(c, o); return await window.hang(p, 60000); }, [code, opts]);
const isInit = r => !!r && /could not start/i.test(r.error || '');
const results = [];
const rec = (id, title, status, detail) => { results.push({ id, status }); console.log(`${status.padEnd(12)} ${id.padEnd(6)} ${title} :: ${JSON.stringify(detail)}`); };
const slim = r => ({ ok: r.ok, out: r.output, err: (r.error || '').slice(0, 90), timedOut: r.timedOut, stopped: r.stoppedByUser, passed: r.passed });
async function out(id, title, code, expect, opts = {}) {
  const r = await run(code, { timeoutMs: 20000, ...opts });
  if (r.HUNG) return rec(id, title, 'FAIL', 'promise never resolved');
  if (isInit(r)) return rec(id, title, 'INCONCLUSIVE', slim(r));
  const ok = expect(r);
  rec(id, title, ok ? 'PASS' : 'FAIL', slim(r));
}
// Boot gate (never a security/regression pass if Python cannot start)
let gate = null; for (let i = 0; i < 3; i++) { gate = await run('print("gate")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }); if (gate.ok) break; }
if (!gate.ok) { console.log('BOOT GATE FAILED: ' + JSON.stringify(slim(gate))); console.log('VERDICT: INCONCLUSIVE'); await browser.close(); process.exit(2); }

// ---------------- D: output integrity
await out('D1', 'print with trailing newline', 'print("a")', r => r.ok && r.output === 'a');
await out('D2', 'print without trailing newline (end="")', 'print("tail", end="")', r => r.ok && r.output === 'tail');
await out('D3', 'multiple partial writes, no newline at end', 'import sys\nsys.stdout.write("ab")\nsys.stdout.write("cd")\nsys.stdout.write("ef")', r => r.ok && r.output === 'abcdef');
await out('D3b', 'partial writes then a newline then partial', 'import sys\nsys.stdout.write("ab")\nsys.stdout.write("cd\\nx")', r => r.ok && r.output === 'abcd\nx');
await out('D4', 'Unicode output, no trailing newline', 'print("h\\u00e9llo \\u2713 \\U0001F600", end="")', r => r.ok && r.output === 'h\u00e9llo \u2713 \u{1F600}');
await out('D5', 'standard error write does not break stdout (stderr is not surfaced to the learner by design: informational)', 'import sys\nsys.stderr.write("oops")\nprint("after")', r => r.ok && r.output === 'after');
await out('D6', 'output immediately before an exception, no newline', 'print("before", end="")\nraise ValueError("boom")', r => r.ok === false && /before/.test(r.output) && /boom|ValueError/.test(r.error || ''));
await out('D6b', 'output with newline before an exception', 'print("L1")\nprint("L2", end="")\n1/0', r => r.ok === false && r.output === 'L1\nL2' && /ZeroDivision/.test(r.error || ''));
await out('D7', 'bounded large output (single 6,000,000-char write): bounded, run still completes', 'print("x" * 6000000)', r => r.ok !== undefined && (r.output || '').length <= 200100 && (r.output || '').length > 0);
await out('D7b', 'bounded large output (200,000 lines)', 'for i in range(200000):\n    print(i)', r => (r.output || '').length <= 200100 && (r.output || '').length > 0);
await out('D8', 'validation output separation: output holds only program output; passed computed', 'x = 1\nprint("hi", end="")', r => r.ok && r.output === 'hi' && r.passed === true, { validation: 'x == 1' });
await out('D8b', 'validation False: passed=false, output unchanged', 'print("hi", end="")', r => r.ok && r.output === 'hi' && r.passed === false, { validation: 'False' });
await out('D8c', 'validation that prints does not add to output', 'print("p", end="")', r => r.ok && r.output === 'p', { validation: '(print("LEAK"), True)[1]' });
await out('D9', 'timeout: partial output is not reported as success; run flagged timedOut', 'print("partial", end="")\nwhile True:\n    pass', r => r.ok === false && r.timedOut === true, { timeoutMs: 4000 });
await out('D10', 'run after the timeout is clean (no leak of "partial")', 'print("next", end="")', r => r.ok && r.output === 'next');
await out('D11', 'builtins.len replaced by the learner: run returns or times out, never hangs the host; next run pristine', 'import builtins\nbuiltins.len = lambda *a: 999\nprint("t", end="")', r => r.ok !== undefined, { timeoutMs: 8000 });
await out('D11b', 'after D11 len is pristine', 'print(len([1,2]), end="")', r => r.ok && r.output === '2');
await out('D12', 'sys.stdout replaced with a hanging flush: contained by timeout, next run clean', 'import sys\nclass B:\n    def write(self, s): return len(s)\n    def flush(self):\n        while True: pass\nsys.stdout = B()\nprint("x")', r => r.ok !== undefined, { timeoutMs: 8000 });
await out('D12b', 'after D12 output works', 'print("clean", end="")', r => r.ok && r.output === 'clean');

if (process.env.ONLY_D === '1') { await browser.close(); const t = results.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {}); console.log('tally: ' + JSON.stringify(t)); process.exit(results.every(r => r.status === 'PASS') ? 0 : 1); }
// ---------------- C: cancellation
async function cancel(id, title, fn) {
  try { const v = await page.evaluate(fn); const { checks, detail } = v; const bad = Object.entries(checks).filter(([, ok]) => !ok).map(([k]) => k);
    if (detail.some?.(x => x && x.init)) return rec(id, title, 'FAIL', { why: 'cancellation reported as init failure', checks, detail });
    rec(id, title, bad.length ? 'FAIL' : 'PASS', bad.length ? { failed: bad, detail } : detail); }
  catch (e) { rec(id, title, 'FAIL', String(e).slice(0, 200)); }
}
const common = `const sl = r => r.HUNG ? {hung:true} : ({ ok:r.ok, err:(r.error||'').slice(0,60), stopped:r.stoppedByUser===true, timedOut:r.timedOut===true, out:(r.output||'').slice(0,20), init:/could not start/i.test(r.error||'') });`;
const mk = body => new Function('return (async()=>{' + common + body + '})()');
await cancel('C1', 'Stop before initialisation completes (300 ms): active + queued both read as user stop; later run works', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('while True:\n    pass', { timeoutMs: 30000 }), b = window.go('print("B")', { timeoutMs: 25000 });
  await new Promise(r => setTimeout(r, 300)); PR.stopPython();
  const [ra, rb] = await Promise.all([window.hang(a.p, 20000), window.hang(b.p, 20000)]);
  const after = await window.hang(window.go('print("after")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  const d = [sl(ra), sl(rb), sl(after)];
  return { detail: d, checks: { aStopped: ra.ok === false && ra.stoppedByUser === true && !d[0].init, bStopped: rb.ok === false && rb.stoppedByUser === true && !d[1].init, afterOk: after.ok === true && after.output.trim() === 'after' } };
});
await cancel('C2', 'Stop by run id while that run is booting: resolves once as user stop; queued run still executes', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('while True:\n    pass', { timeoutMs: 30000 }), b = window.go('print("B ok")', { timeoutMs: 40000, preStartTimeoutMs: 60000 });
  await new Promise(r => setTimeout(r, 300)); PR.stopPython(a.id);
  const [ra, rb] = await Promise.all([window.hang(a.p, 20000), window.hang(b.p, 90000)]);
  const d = [sl(ra), sl(rb)];
  return { detail: d, checks: { aStopped: ra.ok === false && ra.stoppedByUser === true && !d[0].init, bRan: rb.ok === true && rb.output.trim() === 'B ok' } };
});
await cancel('C3', 'Stop during package loading (numpy import): reads as user stop (or completes); never an internet-failure message; next run works', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('import numpy\nprint("np")', { timeoutMs: 60000, preStartTimeoutMs: 60000 });
  await new Promise(r => setTimeout(r, 4500)); PR.stopPython();
  const ra = await window.hang(a.p, 30000);
  const after = await window.hang(window.go('print("after-np")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  const d = [sl(ra), sl(after)];
  return { detail: d, checks: { resolved: !ra.HUNG, notInit: !d[0].init, stoppedOrDone: ra.stoppedByUser === true || ra.ok === true, afterOk: after.ok === true && /after-np/.test(after.output) } };
});
await cancel('C4', 'Stop during active execution (after a warm-up wait): active + queued read as user stop; later run works', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('print("started", flush=True)\nwhile True:\n    pass', { timeoutMs: 40000, preStartTimeoutMs: 60000 }), b = window.go('print("B")', { timeoutMs: 25000 });
  await new Promise(r => setTimeout(r, 9000)); PR.stopPython();
  const [ra, rb] = await Promise.all([window.hang(a.p, 20000), window.hang(b.p, 20000)]);
  const after = await window.hang(window.go('print("after")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  const d = [sl(ra), sl(rb), sl(after)];
  return { detail: d, checks: { aStopped: ra.ok === false && ra.stoppedByUser === true && !d[0].init, bStopped: rb.ok === false && rb.stoppedByUser === true, afterOk: after.ok === true && after.output.trim() === 'after' } };
});
await cancel('C5', 'Stop of a QUEUED run by id: that run reads as user stop; the active run is unaffected and finishes', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = window.go('import time\ntime.sleep(3)\nprint("A done")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }), b = window.go('print("B")', { timeoutMs: 25000 });
  await new Promise(r => setTimeout(r, 200)); PR.stopPython(b.id);
  const [ra, rb] = await Promise.all([window.hang(a.p, 60000), window.hang(b.p, 20000)]);
  const d = [sl(ra), sl(rb)];
  return { detail: d, checks: { bStopped: rb.ok === false && rb.stoppedByUser === true, aFinished: ra.ok === true && /A done/.test(ra.output) } };
});
await cancel('C6', 'Stop immediately AFTER completion is a no-op: result stays the completed result; next run works', async () => {
  const sl = r => r.HUNG ? { hung: true } : ({ ok: r.ok, err: (r.error || '').slice(0, 60), stopped: r.stoppedByUser === true, init: /could not start/i.test(r.error || ''), out: (r.output || '').slice(0, 20) });
  const a = await window.hang(window.go('print("done")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  PR.stopPython(); PR.stopPython(a.id);
  const after = await window.hang(window.go('print("again")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  return { detail: [sl(a), sl(after)], checks: { aOk: a.ok === true && a.output.trim() === 'done', afterOk: after.ok === true && after.output.trim() === 'again' } };
});
await cancel('C7', 'Stop immediately BEFORE the result arrives (race, 12 trials): every promise resolves exactly once, never as an init failure, never hangs', async () => {
  const rows = []; let bad = 0;
  for (let i = 0; i < 12; i++) {
    const a = window.go('print("r' + i + '")', { timeoutMs: 40000, preStartTimeoutMs: 60000 });
    await new Promise(r => setTimeout(r, 1200 + i * 150)); PR.stopPython();
    const r = await window.hang(a.p, 60000);
    const row = r.HUNG ? 'HUNG' : (r.ok ? 'ok' : (r.stoppedByUser ? 'stopped' : /could not start/i.test(r.error || '') ? 'INIT' : 'other:' + (r.error || '').slice(0, 30)));
    rows.push(row); if (row === 'HUNG' || row === 'INIT' || row.startsWith('other')) bad++;
  }
  const after = await window.hang(window.go('print("final")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  return { detail: [{ rows }], checks: { noBadOutcome: bad === 0, afterOk: after.ok === true && after.output.trim() === 'final' } };
});
await cancel('C8', 'Repeated Stop/Run cycling (10 cycles): no hang, no init-failure message, final run correct, no stale output from earlier runs', async () => {
  const rows = [];
  for (let i = 0; i < 10; i++) {
    const a = window.go('print("cycle' + i + '")\nwhile True:\n    pass', { timeoutMs: 40000, preStartTimeoutMs: 60000 });
    await new Promise(r => setTimeout(r, 150 + (i % 4) * 400)); PR.stopPython();
    const r = await window.hang(a.p, 40000);
    rows.push(r.HUNG ? 'HUNG' : (r.stoppedByUser ? 'stopped' : /could not start/i.test(r.error || '') ? 'INIT' : 'other'));
  }
  const fin = await window.hang(window.go('print("final-cycle")', { timeoutMs: 40000, preStartTimeoutMs: 60000 }).p, 90000);
  return { detail: [{ rows }], checks: { allStopped: rows.every(x => x === 'stopped'), finalClean: fin.ok === true && fin.output.trim() === 'final-cycle' } };
});
await browser.close();
const tally = results.reduce((a, r) => (a[r.status] = (a[r.status] || 0) + 1, a), {});
console.log('tally: ' + JSON.stringify(tally));
console.log('VERDICT: ' + (results.every(r => r.status === 'PASS') ? 'PASS' : results.some(r => r.status === 'FAIL') ? 'FAIL' : 'INCONCLUSIVE'));
process.exit(results.every(r => r.status === 'PASS') ? 0 : results.some(r => r.status === 'FAIL') ? 1 : 2);
