// Iteration 11 (P2A-052): controlled network measurement that REACHES the sandbox iframe and worker.
// Method: Playwright context.route intercepts every https://cdn.jsdelivr.net/pyodide/** request made by the page, the opaque-origin iframe and its worker (verified: the
// earlier invalid CDP measurement could not see them, route interception can). Delivery uses the byte-identical Pyodide 0.25.1 assets from the read-through disk cache
// (pyodide-cache-route.mjs) and a SERIAL-LINK MODEL: each response occupies the link for size*8/kbps, requests queue behind each other, then the bytes are delivered.
// This is delayed delivery of verified identical assets, not packet-level throttling: it ignores TCP slow start and compression (decoded sizes are counted) and is NOT a
// physical-device or real-network measurement. Cached-correctness runs (pyodide-cache-route with no delay) must never be quoted as network performance.
// Usage: PR_SRC=<abs python-runner.ts> node network-controlled.mjs [scenario ...]   scenarios: wire cold repeat slow interrupted stalled retry (default: all)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import https from 'node:https'; import crypto from 'node:crypto'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts'); const want = process.argv.slice(2); const on = s => !want.length || want.includes(s);
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const cacheDir = process.env.PYODIDE_CACHE_DIR || path.join(os.tmpdir(), 'gam-pyodide-cache');
const getBody = async url => { const f = path.join(cacheDir, crypto.createHash('sha1').update(url).digest('hex') + '.bin'); if (fs.existsSync(f)) return { body: fs.readFileSync(f), headers: JSON.parse(fs.readFileSync(f + '.json', 'utf8')).headers }; return null; };
console.log('meta: ' + JSON.stringify({ runner: PR_SRC, model: 'serial-link delayed delivery of cached identical assets', cacheDir }));
// ---- wire sizes (compressed bytes actually sent by the CDN), measured with a raw request that does not decode
if (on('wire')) {
  const core = ['pyodide.js', 'pyodide.asm.js', 'pyodide.asm.wasm', 'python_stdlib.zip', 'pyodide-lock.json'];
  const raw = u => new Promise(res => { https.get(u, { headers: { 'accept-encoding': 'br, gzip' } }, r => { let n = 0; r.on('data', d => n += d.length); r.on('end', () => res({ status: r.statusCode, enc: r.headers['content-encoding'] || 'identity', wire: n })); }).on('error', e => res({ err: String(e) })); });
  let tot = 0; for (const f of core) { const u = `https://cdn.jsdelivr.net/pyodide/v0.25.1/full/${f}`; const r = await raw(u); const c = await getBody(u); tot += r.wire || 0; console.log(JSON.stringify({ asset: f, wireBytes: r.wire, encoding: r.enc, decodedBytes: c ? c.body.length : null })); }
  console.log(JSON.stringify({ coreWireBytesTotal: tot, note: 'numpy/matplotlib etc. are loaded on demand and are not included' }));
}
async function scenario(name, opts, fn) {
  const browser = await pw.chromium.launch(); const ctx = await browser.newContext(); const page = await ctx.newPage();
  const st = { reqs: [], linkFree: 0, mode: opts }; const t0 = Date.now();
  await ctx.route(/^https:\/\/cdn\.jsdelivr\.net\/pyodide\//, async route => {
    const url = route.request().url(); const short = url.split('/').pop(); const hit = await getBody(url); if (!hit) return route.abort();
    const rec = { t: Date.now() - t0, asset: short, bytes: hit.body.length }; st.reqs.push(rec);
    if (st.stall && st.stall.test(short)) { rec.outcome = 'stalled'; return; }                     // never answered
    if (st.failOnce && st.failOnce.test(short) && !st.failedOnce) { st.failedOnce = true; rec.outcome = 'aborted'; return route.abort('connectionreset'); }
    if (st.kbps) { const need = (hit.body.length * 8) / (st.kbps * 1000) * 1000; const start = Math.max(Date.now(), st.linkFree); st.linkFree = start + need; await new Promise(r => setTimeout(r, st.linkFree - Date.now())); }
    rec.outcome = 'delivered'; return route.fulfill({ status: 200, headers: hit.headers, body: hit.body });
  });
  await page.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: `<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>` })); await page.goto('http://harness.test/');
  const run = (code, o = {}) => page.evaluate(async ([c, o]) => { const s = performance.now(); const r = await PR.runPython(c, o); return { ok: r.ok, out: (r.output || '').slice(0, 30), err: (r.error || '').slice(0, 90), stopped: !!r.stoppedByUser, ms: Math.round(performance.now() - s) }; }, [code, o]);
  const snap = () => ({ routed: st.reqs.length, MB: +(st.reqs.filter(r => r.outcome === 'delivered').reduce((a, r) => a + r.bytes, 0) / 1e6).toFixed(2) });
  try { await fn({ st, page, run, snap }); } catch (e) { console.log(name + ' ERROR ' + String(e).slice(0, 200)); }
  await browser.close();
}
const P = 'print(1)';
if (on('cold')) await scenario('cold', {}, async ({ run, snap, st }) => { const a = await run(P, { timeoutMs: 20000, preStartTimeoutMs: 120000 }); const s1 = snap(); const b = await run('print(2)', { timeoutMs: 20000, preStartTimeoutMs: 120000 }); const s2 = snap();
  console.log(JSON.stringify({ scenario: 'N1 cold then warm, unthrottled (cached delivery, NOT network performance)', cold: { ...a, ...s1 }, warm: { ...b, extraRoutedRequests: s2.routed - s1.routed, extraMB: +(s2.MB - s1.MB).toFixed(2) } })); });
if (on('repeat')) await scenario('repeat', {}, async ({ run, snap }) => { const rows = []; let prev = 0, fail = 0; for (let i = 0; i < 20; i++) { const r = await run('print(' + i + ')', { timeoutMs: 20000, preStartTimeoutMs: 120000 }); if (!r.ok || r.out !== i + '\n') fail++; const s = snap(); rows.push({ ms: r.ms, routedThisRun: s.routed - prev }); prev = s.routed; }
  console.log(JSON.stringify({ scenario: 'N2 repeated runs (each run recycles the worker): cache reuse', runs: 20, failures: fail, routedRequestsPerRun: rows.map(r => r.routedThisRun), msMedian: rows.map(r => r.ms).sort((a, b) => a - b)[10], msMax: Math.max(...rows.map(r => r.ms)), workerMemory: 'NOT MEASURED (worker heap is not reachable through the Playwright API; main-page heap is not a proxy)' })); });
if (on('slow')) for (const kbps of [8000, 4000, 3000, 1600, 800]) await scenario('slow' + kbps, {}, async ({ run, snap, st }) => { st.kbps = kbps; const a = await run(P, { timeoutMs: 20000, preStartTimeoutMs: 180000 }); const s = snap();
  console.log(JSON.stringify({ scenario: 'N3 slow link', kbps, firstRun: a, ...s, idealDownloadSecondsForDeliveredBytes: +(s.MB * 8000 / kbps).toFixed(1), fixedBootLimitS: 30 })); });
if (on('interrupted')) await scenario('interrupted', {}, async ({ run, st }) => { st.failOnce = /asm\.wasm/; const a = await run(P, { timeoutMs: 20000, preStartTimeoutMs: 120000 }); const b = await run('print(2)', { timeoutMs: 20000, preStartTimeoutMs: 120000 });
  console.log(JSON.stringify({ scenario: 'N4 interrupted download (wasm connection reset once)', attempt1: a, attempt2: b })); });
if (on('stalled')) await scenario('stalled', {}, async ({ run, st, page }) => { st.stall = /asm\.wasm/; const a = await run(P, { timeoutMs: 20000, preStartTimeoutMs: 120000 });
  console.log(JSON.stringify({ scenario: 'N5a stalled initialisation (wasm never answers), no user action', result: a }));
  const sp = page.evaluate(async () => { const s = performance.now(); const p = PR.runPython('print(3)', { timeoutMs: 20000, preStartTimeoutMs: 120000 }); await new Promise(r => setTimeout(r, 5000)); const t = performance.now(); PR.stopPython(); const r = await p; return { ok: r.ok, err: (r.error || '').slice(0, 90), stopped: !!r.stoppedByUser, msFromStopToResolution: Math.round(performance.now() - t), msTotal: Math.round(performance.now() - s) }; });
  console.log(JSON.stringify({ scenario: 'N5b user cancels after 5 s of a stalled boot', result: await sp }));
  st.stall = null; const c = await run('print(4)', { timeoutMs: 20000, preStartTimeoutMs: 120000 }); console.log(JSON.stringify({ scenario: 'N5c network restored: next run', result: c })); });
if (on('retry')) await scenario('retry', {}, async ({ run, st, snap }) => { st.kbps = 800; const a = await run(P, { timeoutMs: 20000, preStartTimeoutMs: 180000 }); const s1 = snap(); st.kbps = 0; const b = await run('print(2)', { timeoutMs: 20000, preStartTimeoutMs: 180000 }); const s2 = snap();
  console.log(JSON.stringify({ scenario: 'N6 controlled retry: fail at 800 kbps then full speed', attempt1: a, attempt1Delivered: s1, retry: b, retryExtraMB: +(s2.MB - s1.MB).toFixed(2), note: 'retry downloads again whatever the failed attempt did not cache' })); });
