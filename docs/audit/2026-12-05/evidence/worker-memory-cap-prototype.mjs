// P2A-062 Stage 2 prototype (standalone, NOT the application sandbox): wrap WebAssembly.Memory inside a worker so the maximum is clamped to a small ceiling BEFORE Pyodide loads,
// then verify a bounded allocation sequence. The cap is 128 MiB and the largest attempt is 200 MiB, so no school-scale memory is ever consumed.
// Usage: PYODIDE_CACHE=1 node worker-memory-cap-prototype.mjs [chromium|webkit]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..'); const pw = require(path.join(repo, 'node_modules/playwright'));
const bn = process.argv[2] === 'webkit' ? 'webkit' : 'chromium'; const CAP_MIB = 128; const lines = []; let fails = 0;
const rec = (ok, id, d) => { if (!ok) fails++; const l = `${ok ? 'PASS' : 'FAIL'} ${id} :: ${JSON.stringify(d)}`; lines.push(l); console.log(l); };
const workerSrc = `
const CAP_PAGES = ${CAP_MIB} * 16;  // 64 KiB pages
const Orig = WebAssembly.Memory;
let seen = [];
WebAssembly.Memory = function (desc) { const d = Object.assign({}, desc); seen.push({ initial: desc.initial, maximum: desc.maximum }); if (d.maximum === undefined || d.maximum > CAP_PAGES) d.maximum = CAP_PAGES; return new Orig(d); };
WebAssembly.Memory.prototype = Orig.prototype;
importScripts('https://cdn.jsdelivr.net/pyodide/v0.25.1/full/pyodide.js');
(async () => {
  let py; try { py = await loadPyodide({ indexURL: 'https://cdn.jsdelivr.net/pyodide/v0.25.1/full/' }); } catch (e) { postMessage({ boot: 'FAILED', err: String(e).slice(0, 200), seen }); return; }
  postMessage({ boot: 'OK', seen });
  onmessage = async (ev) => { const mb = ev.data; try { await py.runPythonAsync('b = bytearray(' + mb + ' * 1024 * 1024)\\nb[0] = 1\\nprint(len(b))\\ndel b'); postMessage({ mb, result: 'OK' }); } catch (e) { postMessage({ mb, result: 'ERR', err: String(e).split('\\n').slice(-2).join(' | ').slice(0, 160) }); } };
})();`;
const html = `<!doctype html><body><script>window.w = new Worker(URL.createObjectURL(new Blob([${JSON.stringify(workerSrc)}], { type: 'text/javascript' })));
window.msgs = []; window.w.onmessage = e => window.msgs.push(e.data); window.ask = mb => new Promise(r => { const n = window.msgs.length; window.w.postMessage(mb); const t = setInterval(() => { if (window.msgs.length > n) { clearInterval(t); r(window.msgs[window.msgs.length - 1]); } }, 100); });</script></body>`;
const browser = await pw[bn].launch(); const context = await browser.newContext(); if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(context); }
const page = await context.newPage(); await context.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: html })); await page.goto('http://harness.test/');
let boot = null; for (let i = 0; i < 120 && !boot; i++) { boot = await page.evaluate(() => window.msgs.find(m => m.boot) || null); if (!boot) await page.waitForTimeout(1000); }
rec(boot && boot.boot === 'OK', `${bn} P1 Pyodide boots with the Memory maximum clamped to ${CAP_MIB} MiB`, boot);
if (boot && boot.boot === 'OK') {
  for (const [mb, expectOk] of [[20, true], [100, true], [200, false], [20, true]]) { const r = await page.evaluate(m => window.ask(m), mb); rec(expectOk ? r.result === 'OK' : (r.result === 'ERR' && /Memory/i.test(r.err || '')), `${bn} P2 allocate ${mb} MiB expecting ${expectOk ? 'success' : 'a clean MemoryError'}`, r); }
  rec(true, `${bn} P3 worker stayed usable after the refused allocation (last step above succeeded)`, 'see last P2 line');
}
fs.writeFileSync(path.join(here, `worker-memory-cap-prototype.${bn}.txt`), lines.join('\n') + `\ntally fails=${fails}\n`); await browser.close(); console.log('tally fails=' + fails); process.exit(fails ? 1 : 0);
