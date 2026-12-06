// Phase A audit: P2A-060 status lifecycle with a blocked CDN (loading -> retrying -> failed) and recovery once the network returns.
// Usage: PR_SRC=<abs path to python-runner.ts> node python-status-lifecycle-p2a060.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const esbuild = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const PR_SRC = process.env.PR_SRC || path.join(repo, 'src/lib/python-runner.ts');
const bundle = esbuild.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const html = `<!doctype html><html><body><script>${bundle}\nwindow.PR = PR; window.ev = []; const t0 = performance.now(); PR.onPythonStatus(e => window.ev.push({ t: Math.round(performance.now() - t0), phase: e.phase, attempt: e.attempt, msg: (e.message || '').slice(0, 80) }));</script></body></html>`;
const browser = await pw.chromium.launch(); const context = await browser.newContext(); const page = await context.newPage();
await context.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }));
let blocked = true; await context.route(/cdn\.jsdelivr\.net|pyodide/, r => blocked ? r.abort('failed') : r.continue());
await page.goto('http://harness.test/');
const t0 = Date.now(); const r1 = await page.evaluate(() => window.PR.runPython('print(1)', { timeoutMs: 20000, preStartTimeoutMs: 40000 }).then(r => ({ ok: r.ok, err: (r.error || '').slice(0, 160) })));
const ev1 = await page.evaluate(() => window.ev.slice());
console.log('blocked run (' + (Date.now() - t0) + ' ms): ' + JSON.stringify(r1)); console.log('events: ' + JSON.stringify(ev1));
const phases = ev1.map(e => e.phase); let fails = 0; const rec = (c, id, d) => { if (!c) fails++; console.log(`${c ? 'PASS' : 'FAIL'} ${id} :: ${d}`); };
rec(!r1.ok && /\S/.test(r1.err), 'L1 blocked network gives a clear, non-empty failure to the caller', r1.err);
rec(phases.includes('failed'), 'L2 a failed status event is emitted', phases.join('>'));
rec(phases.includes('retrying') || phases.filter(p => p === 'downloading' || p === 'initializing').length >= 2, 'L3 an automatic retry is visible as a status event', phases.join('>'));
blocked = false; await page.evaluate(() => { window.ev.length = 0; });
const r2 = await page.evaluate(() => window.PR.runPython('print("recovered")', { timeoutMs: 40000, preStartTimeoutMs: 90000 }).then(r => ({ ok: r.ok, out: r.output, err: (r.error || '').slice(0, 100) })));
const ev2 = await page.evaluate(() => window.ev.map(e => e.phase));
console.log('recovery run: ' + JSON.stringify(r2) + ' events: ' + ev2.join('>'));
rec(r2.ok && (r2.out || '').includes('recovered'), 'L4 after the network returns the next run succeeds without a page reload', JSON.stringify(r2));
rec(ev2[ev2.length - 1] === 'ready', 'L5 final status is ready (banner hides)', ev2.join('>'));
await browser.close(); console.log('tally fails=' + fails); process.exit(fails ? 1 : 0);
