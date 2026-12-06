// Iteration 13: worker memory measurement attempt. Browser-level CDP session -> Target.setAutoAttach (flatten) / getTargets -> Runtime.getHeapUsage on the sandbox worker target.
// Chromium only. If no worker target is reachable the script reports UNAVAILABLE (not PASS, not FAIL).
// Usage: PR_SRC=<abs python-runner.ts> PYODIDE_CACHE=1 node worker-memory-probe.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts');
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const browser = await pw.chromium.launch(); const ctx = await browser.newContext(); const page = await ctx.newPage();
if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx); }
await page.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>` })); await page.goto('http://harness.test/');
const cdp = await browser.newBrowserCDPSession(); const sessions = new Map();
const MB = n => +(n / 1048576).toFixed(1);
let msgId = 0; const waiters = new Map();
cdp.on('Target.receivedMessageFromTarget', ev => { try { const m = JSON.parse(ev.message); if (m.id && waiters.has(m.id)) { waiters.get(m.id)(m); waiters.delete(m.id); } } catch { /* ignore */ } });
const viaTarget = (sessionId, method, params = {}) => new Promise((res, rej) => { const id = ++msgId; const to = setTimeout(() => { waiters.delete(id); rej(new Error('timeout')); }, 5000); waiters.set(id, m => { clearTimeout(to); m.error ? rej(new Error(JSON.stringify(m.error))) : res(m.result); }); cdp.send('Target.sendMessageToTarget', { sessionId, message: JSON.stringify({ id, method, params }) }).catch(rej); });
async function sample(label) {
  const { targetInfos } = await cdp.send('Target.getTargets'); const out = [];
  for (const t of targetInfos.filter(t => /worker/i.test(t.type))) {
    try { let sid = sessions.get(t.targetId); if (!sid) { sid = (await cdp.send('Target.attachToTarget', { targetId: t.targetId, flatten: false })).sessionId; sessions.set(t.targetId, sid); }
      const h = await viaTarget(sid, 'Runtime.getHeapUsage'); out.push({ type: t.type, url: (t.url || '').slice(0, 40), usedMB: MB(h.usedSize), totalMB: MB(h.totalSize) }); } catch (e) { out.push({ type: t.type, err: String(e).slice(0, 100) }); }
  }
  console.log(JSON.stringify({ label, workers: out })); return out;
}
const t0 = await page.evaluate(() => PR.runPython('print(1)', { timeoutMs: 20000, preStartTimeoutMs: 90000 }).then(r => r.ok));
console.log('boot ok: ' + t0);
// long-running program so the worker is alive while sampling
const run = (code, o) => page.evaluate(([c, o]) => PR.runPython(c, o).then(r => ({ ok: r.ok, err: (r.error || '').slice(0, 120), out: (r.output || '').slice(0, 40) })), [code, o]);
const mk = (mb) => `import time\nx = bytearray(${mb} * 1024 * 1024)\nfor i in range(0, len(x), 4096):\n    x[i] = 1\nprint("allocated ${mb}")\ntime.sleep(6)`;
for (const mb of [0, 50, 200, 600, 1800]) {
  const p = run(mb ? mk(mb) : 'import time\nprint("idle")\ntime.sleep(6)', { timeoutMs: 15000, preStartTimeoutMs: 90000 });
  await new Promise(r => setTimeout(r, 4500)); const s = await sample(`during run allocating ${mb} MB`); const r = await p; console.log(JSON.stringify({ alloc: mb, result: r, reachable: s.some(w => w.usedMB !== undefined) }));
}
await browser.close();
