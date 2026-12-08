// Independent standby / warm / cold Python latency measurement for the final Phase A candidate (local Pyodide disk cache: network excluded; machine-specific).
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { execSync } from 'node:child_process'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..');
const esb = require(path.join(repo, 'node_modules/esbuild')); const pw = require(path.join(repo, 'node_modules/playwright'));
const bn = ['webkit', 'firefox'].includes(process.argv[2]) ? process.argv[2] : 'chromium'; const SHA = process.env.SHA || 'x'; const PR_SRC = process.env.PR_SRC; const lines = []; let fails = 0;
const rec = (st, id, d) => { if (typeof st === 'boolean') st = st ? 'PASS' : 'FAIL'; if (st === 'FAIL') fails++; const l = `${st.padEnd(12)} ${id} :: ${typeof d === 'string' ? d : JSON.stringify(d)}`; lines.push(l); console.log(l); };
const rssMiB = () => { try { const out = execSync(`powershell -NoProfile -Command "(Get-Process | Where-Object { $_.Path -like '*ms-playwright*' } | Measure-Object WorkingSet64 -Sum).Sum"`, { encoding: 'utf8' }).trim(); return Math.round(Number(out) / 1048576); } catch { return null; } };
const bundle = esb.buildSync({ entryPoints: [PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
let browser; try { browser = await pw[bn].launch(); } catch (e) { rec('UNAVAILABLE', `${bn} launch`, String(e.message).split('\n')[0].slice(0, 90)); fs.writeFileSync(path.join(here, `standby-perf.${SHA}.${bn}.txt`), lines.join('\n') + '\n'); process.exit(0); }
const ctx = await browser.newContext(); if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(ctx); }
const page = await ctx.newPage();
await ctx.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><body><script>${bundle}\nwindow.PR = PR; window.forged = 0; window.addEventListener('message', () => { window.forged++; }); window.go = (c, o) => { const t0 = performance.now(); return PR.runPython(c, Object.assign({ timeoutMs: 20000, preStartTimeoutMs: 90000 }, o || {})).then(r => ({ ok: r.ok, out: (r.output || '').slice(0, 160), err: (r.error || '').slice(0, 200), ms: Math.round(performance.now() - t0) })); };</script>` }));
await page.goto('http://harness.test/');
const run = (code, o) => page.evaluate(([c, o]) => window.go(c, o), [code, o]);
let gate; for (let i = 0; i < 3; i++) { gate = await run('print("gate")'); if (gate.ok) break; } if (!gate.ok) { rec('INCONCLUSIVE', `${bn} boot gate`, gate); process.exit(2); }
const rss0 = rssMiB(); rec('INFO', `${bn} baseline browser working set (MiB)`, rss0);

const med=a=>{const t=[...a].sort((x,y)=>x-y);return t[Math.floor(t.length/2)]};
const out={sha:SHA,browser:bn,note:'local Pyodide disk cache; ms are wall times from window.go (runPython round trip)'};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
// cold (gate already booted once above): measure a fresh page boot separately
const t0=Date.now(); const cold=await run('print(1)'); out.firstRunAfterGate_ms=cold.ms;
// standby-ready runs: wait for standby to be prepared after each run, then click-run
const ready=[]; for(let i=0;i<8;i++){ await sleep(9000); const r=await run('print("x")'); ready.push(r.ms); if(!r.ok) out.err=r; }
out.standbyReadyRun_ms=ready; out.standbyReadyMedian=med(ready); out.standbyReadyMax=Math.max(...ready);
// no-wait runs (standby likely not ready): back-to-back
const back=[]; for(let i=0;i<6;i++){ const r=await run('print("y")'); back.push(r.ms);} out.backToBackRun_ms=back; out.backToBackMedian=med(back); out.backToBackMax=Math.max(...back);
// 250ms-debounce window runs: 1.5 s idle
const mid=[]; for(let i=0;i<4;i++){ await sleep(1500); const r=await run('print("z")'); mid.push(r.ms);} out.after1500msIdle_ms=mid;
// standby disabled baseline
await page.evaluate(()=>window.PR.setStandbyPrewarmEnabled&&window.PR.setStandbyPrewarmEnabled(false)); const off=[]; for(let i=0;i<5;i++){ await sleep(500); const r=await run('print("w")'); off.push(r.ms);} out.standbyDisabled_ms=off; out.standbyDisabledMedian=med(off);
await page.evaluate(()=>window.PR.setStandbyPrewarmEnabled&&window.PR.setStandbyPrewarmEnabled(true));
// no reuse after learner execution: a run that sets a global must not leak into the next run
const a=await run(['LEAK=123', 'print(1)'].join(String.fromCharCode(10))); await sleep(9000); const b=await run(['try:', '    print(LEAK)', 'except NameError:', "    print('clean')"].join(String.fromCharCode(10))); out.noReuseAfterLearnerExecution={first:a.out,second:b.out,clean:/clean/.test(b.out)};
// concurrent requests + scoped cancel
const conc=await page.evaluate(async()=>{const rs=await Promise.all([window.go('print("c1")'),window.go('print("c2")'),window.go('print("c3")')]);return rs.map(r=>({ok:r.ok,out:r.out,ms:r.ms}));}); out.concurrent=conc;
// repeated-run stability
const rep=[]; for(let i=0;i<10;i++){ await sleep(300); const r=await run('print(sum(range(1000)))'); rep.push(r.ms);} out.repeated10_ms=rep; out.repeatedMedian=med(rep);
out.rssMiBEnd=rssMiB();
console.log(JSON.stringify(out,null,1)); fs.writeFileSync(path.join(here,`standby-perf.${SHA}.${bn}.json`),JSON.stringify(out,null,1)); await browser.close(); process.exit(0);
