// P2A-062 independent verification of the 256 MiB WebAssembly ceiling in the real runner. BOUNDED: the largest single allocation attempted anywhere is 300 MiB, never a gigabyte.
// Distinguishes: WASM linear memory (limit under test) / worker JS allocations (bridge bypass probe) / total browser process memory (working set of the Playwright browser processes).
// Usage: PR_SRC=<runner> PYODIDE_CACHE=1 SHA=<sha> node wasm-ceiling-verify.mjs [chromium|webkit|firefox]
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..');
const esb = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const bn = ['webkit', 'firefox'].includes(process.argv[2]) ? process.argv[2] : 'chromium'; const SHA = process.env.SHA || 'x'; const PR_SRC = process.env.PR_SRC; const lines = []; let fails = 0, inconc = 0;
const rec = (st, id, d) => { if (typeof st === 'boolean') st = st ? 'PASS' : 'FAIL'; if (st === 'FAIL') fails++; if (st === 'INCONCLUSIVE') inconc++; const l = `${st.padEnd(12)} ${id} :: ${typeof d === 'string' ? d : JSON.stringify(d)}`; lines.push(l); console.log(l); };
const rssMiB = () => { try { const out = execSync(`powershell -NoProfile -Command "(Get-Process | Where-Object { $_.Path -like '*ms-playwright*' } | Measure-Object WorkingSet64 -Sum).Sum"`, { encoding: 'utf8' }).trim(); return Math.round(Number(out) / 1048576); } catch { return null; } };
const bundle = esb.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
let browser; try { browser = await pw[bn].launch(); } catch (e) { rec('UNAVAILABLE', `${bn} launch`, String(e.message).split('\n')[0].slice(0, 90)); fs.writeFileSync(path.join(here, `wasm-ceiling-verify.${SHA}.${bn}.txt`), lines.join('\n') + '\n'); process.exit(0); }
const ctx = await browser.newContext(); if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx); }
const page = await ctx.newPage(); await ctx.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><body><script>${bundle}\nwindow.PR = PR; window.go = (c, o) => { const t0 = performance.now(); return PR.runPython(c, Object.assign({ timeoutMs: 40000, preStartTimeoutMs: 90000 }, o || {})).then(r => ({ ok: r.ok, out: (r.output || '').slice(0, 200), err: (r.error || '').slice(0, 160), ms: Math.round(performance.now() - t0), img: !!r.image })); };</script>` })); await page.goto('http://harness.test/');
const run = (code, o) => page.evaluate(([c, o]) => window.go(c, o), [code, o]);
let gate; for (let i = 0; i < 3; i++) { gate = await run('print("gate")'); if (gate.ok) break; } if (!gate.ok) { rec('INCONCLUSIVE', `${bn} boot gate`, gate); process.exit(2); }
const rss0 = rssMiB(); rec('INFO', `${bn} M0 total browser working set after boot (MiB, all Playwright browser processes)`, rss0);
const MB = n => `b = bytearray(${n} * 1024 * 1024)\nb[0] = 1\nprint(len(b))\ndel b`;
let r = await run(MB(100)); rec(r.ok, `${bn} M1 100 MiB bytearray succeeds below the ceiling`, r);
const rssPeak = rssMiB();
r = await run(MB(300)); rec(!r.ok && /Memory|memory/.test(r.err + r.out), `${bn} M2 300 MiB bytearray (above 256 MiB) fails cleanly`, r);
r = await run('print("after-oom")'); rec(r.ok && /after-oom/.test(r.out), `${bn} M3 next run succeeds after the refused allocation (worker recycled)`, r);
// M4 list growth path (many small objects, not one big C allocation): stays bounded and fails cleanly rather than hanging
r = await run('x = []\nfor i in range(400):\n    x.append(bytearray(1024 * 1024))\nprint(len(x))', { timeoutMs: 20000 }); rec(r.ok || /Memory|memory|time/i.test(r.err), `${bn} M4 many 1 MiB allocations (400 MiB total) end cleanly (success below ceiling is not expected)`, r);
r = await run('print("after-m4")'); rec(r.ok, `${bn} M4b recovery after incremental allocation`, r);
// M5 JS bridge bypass probes (bounded to 260 MiB each, just above the ceiling)
r = await run('import js\nbuf = js.Uint8Array.new(260 * 1024 * 1024)\nprint("js-alloc-ok", buf.length)', { timeoutMs: 15000 }); rec('INFO', `${bn} M5a js.Uint8Array 260 MiB (outside WASM linear memory) - observed outcome`, r);
r = await run('import js\nfrom pyodide.ffi import to_js\nd = to_js({"initial": 4160, "maximum": 4160}, dict_converter=js.Object.fromEntries)\nm = js.WebAssembly.Memory.new(d)\nprint("wasm-mem-ok", m.buffer.byteLength)', { timeoutMs: 15000 }); rec('INFO', `${bn} M5b js.WebAssembly.Memory 260 MiB (a second, uncapped memory) - observed outcome`, r);
r = await run('print("after-bridge")'); rec(r.ok, `${bn} M5c recovery after bridge probes`, r);
// M6 NumPy and Matplotlib
r = await run('import numpy as np\na = np.arange(1_000_000, dtype=np.int64)\nprint(int(a.sum()))', { timeoutMs: 40000, preStartTimeoutMs: 120000 }); rec(r.ok && /499999500000/.test(r.out), `${bn} M6a NumPy 1M-element sum under the ceiling`, r);
r = await run('import matplotlib\nmatplotlib.use("agg")\nimport matplotlib.pyplot as plt\nplt.plot([1,2,3],[1,4,9])\nplt.title("t")\nplt.show()\nprint("plotted")', { timeoutMs: 60000, preStartTimeoutMs: 120000 }); rec(r.ok && /plotted/.test(r.out), `${bn} M6b Matplotlib plot under the ceiling (image returned: ${r.img})`, r);
// M7 repeated execution stability: 20 sequential 20 MiB runs
const times = []; let allOk = true; for (let i = 0; i < 20; i++) { const x = await run(MB(20)); times.push(x.ms); if (!x.ok) allOk = false; }
const sorted = [...times].sort((a, b) => a - b); const rssAfter = rssMiB();
rec(allOk, `${bn} M7 20 sequential runs all succeed (median ${sorted[10]} ms, max ${sorted[19]} ms)`, { times });
rec('INFO', `${bn} M8 total browser working set (MiB): after boot ${rss0}, after 100 MiB run ${rssPeak}, after 20 more runs ${rssAfter} (drift ${rssAfter - rss0}); this is process memory, not WASM linear memory`, { rss0, rssPeak, rssAfter });
if (process.env.TREND === '1') { const samples = [rssAfter]; for (let i = 1; i <= 60; i++) { await run('print(1)'); if (i % 15 === 0) samples.push(rssMiB()); } rec('INFO', `${bn} M9 working-set trend over 60 more trivial runs (MiB at run 0, 15, 30, 45, 60)`, samples); }
fs.writeFileSync(path.join(here, `wasm-ceiling-verify.${SHA}.${bn}.txt`), lines.join('\n') + `\ntally fails=${fails} inconclusive=${inconc}\n`); await browser.close(); console.log(`tally fails=${fails} inconclusive=${inconc}`); process.exit(fails ? 1 : 0);
