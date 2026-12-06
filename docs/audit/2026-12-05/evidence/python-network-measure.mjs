// Iteration 10: transferred bytes, cold/warm boot, slow-network initialisation and repeated-execution behaviour (Chromium, CDP network emulation; no Pyodide cache).
// Usage: PR_SRC=<abs python-runner.ts> node python-network-measure.mjs [downKbps ...]   default profiles: unthrottled, 4000, 1600 (Fast 3G), 800
// NOTE: emulation (not a real Ghana network, not a physical device). Reports facts only: timing, bytes, and whether the runner's fixed 30 s boot limit was hit.
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts');
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const profiles = process.argv.slice(2).length ? process.argv.slice(2).map(Number) : [0, 4000, 1600, 800];
console.log('meta: ' + JSON.stringify({ runner: PR_SRC, browser: 'chromium' }));
for (const kbps of profiles) {
  const browser = await pw.chromium.launch(); const ctx = await browser.newContext(); const page = await ctx.newPage();
  await ctx.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>` }));
  const cdp = await ctx.newCDPSession(page); await cdp.send('Network.enable'); await cdp.send('Network.setCacheDisabled', { cacheDisabled: false });
  if (kbps > 0) await cdp.send('Network.emulateNetworkConditions', { offline: false, latency: 150, downloadThroughput: (kbps * 1000) / 8, uploadThroughput: (kbps * 1000) / 16 });
  let bytes = 0; const byUrl = {}; const urls = new Map();
  cdp.on('Network.requestWillBeSent', e => urls.set(e.requestId, e.request.url));
  cdp.on('Network.loadingFinished', e => { bytes += e.encodedDataLength; const u = (urls.get(e.requestId) || '').split('/').pop().slice(0, 40); byUrl[u] = (byUrl[u] || 0) + e.encodedDataLength; });
  await page.goto('http://harness.test/');
  const t0 = Date.now(); const cold = await page.evaluate(async () => { const r = await PR.runPython('print(1)', { timeoutMs: 20000, preStartTimeoutMs: 120000 }); return { ok: r.ok, out: r.output, err: (r.error || '').slice(0, 70) }; });
  const coldMs = Date.now() - t0; const coldBytes = bytes;
  const t1 = Date.now(); const warm = await page.evaluate(async () => { const r = await PR.runPython('print(2)', { timeoutMs: 20000, preStartTimeoutMs: 120000 }); return { ok: r.ok, out: r.output, err: (r.error || '').slice(0, 70) }; }); const warmMs = Date.now() - t1;
  const top = Object.entries(byUrl).sort((a, b) => b[1] - a[1]).slice(0, 5).map(([k, v]) => `${k}:${(v / 1e6).toFixed(2)}MB`);
  console.log(JSON.stringify({ profileKbps: kbps || 'unthrottled', cold: { ...cold, ms: coldMs, MB: +(coldBytes / 1e6).toFixed(2) }, warm: { ...warm, ms: warmMs, extraMB: +((bytes - coldBytes) / 1e6).toFixed(2) }, top }));
  if (kbps === 0 || kbps === 4000) {
    // repeated execution: 30 sequential runs (every run recycles the worker); heap before/after
    const rep = await page.evaluate(async () => { const t = []; let fail = 0; const m0 = performance.memory ? performance.memory.usedJSHeapSize : null; for (let i = 0; i < 30; i++) { const s = performance.now(); const r = await PR.runPython('print(' + i + ')', { timeoutMs: 20000, preStartTimeoutMs: 120000 }); if (!r.ok || r.output !== i + '\n') fail++; t.push(Math.round(performance.now() - s)); } const m1 = performance.memory ? performance.memory.usedJSHeapSize : null; return { runs: 30, failures: fail, msMin: Math.min(...t), msMax: Math.max(...t), msMedian: t.slice().sort((a, b) => a - b)[15], heapMB0: m0 && +(m0 / 1e6).toFixed(1), heapMB1: m1 && +(m1 / 1e6).toFixed(1) }; });
    console.log('  repeated: ' + JSON.stringify(rep) + ` extraMB=${((bytes - coldBytes) / 1e6).toFixed(2)}`);
  }
  await browser.close();
}
