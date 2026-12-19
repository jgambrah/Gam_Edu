// Controlled-browser verification of the REAL src/lib/python-runner.ts (bundled with esbuild, unmodified).
// Usage: node docs/audit/2026-12-05/evidence/python-sandbox-pw.mjs [chromium|webkit] [--memory] [--stall]
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild'));
const pw = require(path.join(repo, 'node_modules/playwright'));

const browserName = process.argv[2] === 'webkit' ? 'webkit' : 'chromium';
const wantMemory = process.argv.includes('--memory');
const wantStall = process.argv.includes('--stall');

const bundle = esbuild.buildSync({
  entryPoints: [process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts')],
  bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020',
}).outputFiles[0].text;
const html = `<!doctype html><html><body><h1>harness</h1><script>${bundle}\nwindow.PR = PR;</script></body></html>`;

const out = [];
const log = (k, v) => { out.push([k, v]); console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`); };

const browser = await pw[browserName].launch();
const ctx = await browser.newContext();
const page = await ctx.newPage();
page.on('console', m => { if (/Refused|violat|CSP|Content Security/i.test(m.text())) log('console-csp', m.text().slice(0, 200)); });
await page.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
await page.goto('http://harness.test/');
log('browser', browserName + ' ' + browser.version());
log('canRunPythonSafely', await page.evaluate(() => PR.canRunPythonSafely()));

const run = (code, opts = {}) => page.evaluate(async ([c, o]) => {
  const t0 = performance.now();
  const r = await PR.runPython(c, o);
  return { ...r, ms: Math.round(performance.now() - t0) };
}, [code, opts]);

// T1 basic
const t1 = await run('print(6*7)', { timeoutMs: 8000 });
log('T1 basic', { ok: t1.ok, output: t1.output, ms: t1.ms });

// T2 isolation facts from inside the sandbox
const t2 = await run(`import js
print('origin=' + str(js.self.origin))
for name in ['document','localStorage','indexedDB','caches','parent']:
    try:
        print(name, '=>', 'PRESENT' if getattr(js, name, None) is not None else 'absent')
    except Exception as e:
        print(name, 'error', type(e).__name__)
`, { timeoutMs: 8000 });
log('T2 sandbox globals', t2.output);

// T3 network exfiltration attempts (CSP connect-src)
const t3 = await run(`import js, asyncio
from pyodide.ffi import to_js
async def go(url):
    try:
        r = await js.fetch(url)
        return url + ' -> status ' + str(r.status)
    except Exception as e:
        return url + ' -> blocked (' + type(e).__name__ + ')'
res = []
for u in ['http://harness.test/secret','https://example.com/','https://cdn.jsdelivr.net/npm/lodash/package.json','https://cdn.jsdelivr.net/pyodide/v0.25.1/full/repodata.json']:
    res.append(await go(u))
print('\\n'.join(res))
`, { timeoutMs: 15000 });
log('T3 fetch attempts', t3.output || t3.error);

// T4 FORGERY (P2A-009): learner code posts a fake 'result' for pending run ids; validation expression is False.
const t4 = await run(`import js
from pyodide.ffi import to_js
for i in range(1, 60):
    msg = to_js({'type':'result','id':i,'ok':True,'output':'FORGED','passed':True,'image':None}, dict_converter=js.Object.fromEntries)
    js.postMessage(msg)
print('real output')
`, { timeoutMs: 8000, validation: 'False' });
log('T4 forgery result', { ok: t4.ok, output: t4.output, passed: t4.passed, error: t4.error });

// T4b validation namespace tampering: learner defines the checked variable directly
const t4b = await run('answer = 42  # never computed\n', { validation: 'answer == 42', timeoutMs: 8000 });
log('T4b validation uses learner namespace (expected by design)', { passed: t4b.passed });

// T5 infinite loop -> timeout, then recovery
const t5 = await run('while True:\n    pass\n', { timeoutMs: 3000 });
log('T5 infinite loop', { ok: t5.ok, timedOut: t5.timedOut, ms: t5.ms, error: t5.error });
const t5b = await run('print("recovered")', { timeoutMs: 8000 });
log('T5b next run after timeout', { ok: t5b.ok, output: t5b.output, ms: t5b.ms });

// T6 stopPython (HEAD API) mid-run
const hasStop = await page.evaluate(() => typeof PR.stopPython === 'function');
log('T6 stopPython exported', hasStop);
if (hasStop) {
  const t6 = await page.evaluate(async () => {
    const t0 = performance.now();
    const p = PR.runPython('while True:\n    pass\n', { timeoutMs: 20000 });
    await new Promise(r => setTimeout(r, 2500));
    const tStop = performance.now();
    PR.stopPython();
    const r = await p;
    return { error: r.error, timedOut: r.timedOut, msAfterStop: Math.round(performance.now() - tStop), totalMs: Math.round(performance.now() - t0) };
  });
  log('T6 stop result', t6);
  const t6b = await run('print("after stop")', { timeoutMs: 8000 });
  log('T6b run after stop', { ok: t6b.ok, output: t6b.output });
  // stop before the run reached 'started' (during package/boot) and double-stop
  const t6c = await page.evaluate(async () => {
    const p = PR.runPython('import numpy\nprint(numpy.__version__)', { timeoutMs: 20000 });
    await new Promise(r => setTimeout(r, 50));
    PR.stopPython(); PR.stopPython();
    const r = await p;
    return { error: r.error };
  });
  log('T6c stop during load', t6c);
  const t6d = await run('print("after early stop")', { timeoutMs: 8000 });
  log('T6d run after early stop', { ok: t6d.ok, output: t6d.output, error: t6d.error });
}

// T7 two concurrent runs: does a timeout in one kill the other?
const t7 = await page.evaluate(async () => {
  const a = PR.runPython('while True:\n    pass\n', { timeoutMs: 2000 });
  const b = PR.runPython('print("B finished")', { timeoutMs: 8000 });
  const [ra, rb] = await Promise.all([a, b]);
  return { A: { ok: ra.ok, timedOut: ra.timedOut }, B: { ok: rb.ok, output: rb.output, error: rb.error } };
});
log('T7 concurrent runs', t7);

// T8 output flood bound
const t8 = await run('for i in range(400000):\n    print("x"*50)\n', { timeoutMs: 15000 });
log('T8 output flood', { ok: t8.ok, outputChars: t8.output.length, tail: t8.output.slice(-40), ms: t8.ms });

if (wantStall) {
  // P2A-008: stall the package download; the run should still end (timeout) but may hang forever.
  await page.route('**/numpy*', () => { /* never respond */ });
  await page.route('**/cdn.jsdelivr.net/pyodide/**/numpy*', () => { /* never respond */ });
  const t9 = await page.evaluate(async () => {
    const t0 = performance.now();
    const outcome = await Promise.race([
      PR.runPython('import numpy\nprint("n")', { timeoutMs: 5000 }).then(r => ({ resolved: true, error: r.error, ms: Math.round(performance.now() - t0) })),
      new Promise(r => setTimeout(() => r({ resolved: false, waitedMs: Math.round(performance.now() - t0) }), 60000)),
    ]);
    return outcome;
  });
  log('T9 stalled package download (timeoutMs=5000)', t9);
}

if (wantMemory) {
  let crashed = false;
  page.on('crash', () => { crashed = true; });
  const t10 = await run('x = []\nwhile True:\n    x.append(bytearray(50_000_000))\n', { timeoutMs: 8000 }).catch(e => ({ ok: false, error: 'PAGE EVAL FAILED: ' + String(e).slice(0, 120) }));
  log('T10 memory exhaustion', { ok: t10.ok, timedOut: t10.timedOut, error: t10.error, ms: t10.ms, pageCrashed: crashed });
  try { const t10b = await run('print("alive")', { timeoutMs: 8000 }); log('T10b run afterwards', { ok: t10b.ok, output: t10b.output, error: t10b.error }); } catch (e) { log('T10b', 'page unusable: ' + String(e).slice(0, 100)); }
}

await browser.close();


