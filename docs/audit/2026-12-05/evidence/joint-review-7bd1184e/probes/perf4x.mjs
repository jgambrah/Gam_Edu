// Python run latency at 1x and 4x CPU throttle on the integrated preview (local Pyodide cache is NOT used: real CDN; Chromium). Standby-ready vs back-to-back.
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs';
const W = process.argv[2]; const require = createRequire(path.join(W, 'package.json')); const esb = require('esbuild'); const pw = require('playwright');
const bundle = esb.buildSync({ entryPoints: [path.join(W, 'src/lib/python-runner.ts')], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const b = await pw.chromium.launch(); const ctx = await b.newContext(); const p = await ctx.newPage();
await ctx.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><script>${bundle}\nwindow.PR=PR; window.go=(c,o)=>{const t=performance.now();return PR.runPython(c,Object.assign({timeoutMs:60000,preStartTimeoutMs:120000},o||{})).then(r=>({ok:r.ok,ms:Math.round(performance.now()-t)}))}</script>` })); await p.goto('http://harness.test/');
const cdp = await ctx.newCDPSession(p); const med = a => [...a].sort((x, y) => x - y)[Math.floor(a.length / 2)]; const out = {};
const t0 = Date.now(); const cold = await p.evaluate(() => window.go('print(1)')); out.coldBootFirstRunMs = cold.ms;
for (const rate of [1, 4]) {
  await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  const ready = []; for (let i = 0; i < 6; i++) { await p.waitForTimeout(rate === 4 ? 14000 : 9000); const r = await p.evaluate(() => window.go('x = sum(range(200000))\nprint(x)')); ready.push(r.ms); }
  const b2b = []; for (let i = 0; i < 5; i++) { const r = await p.evaluate(() => window.go('x = sum(range(200000))\nprint(x)')); b2b.push(r.ms); }
  out['x' + rate] = { standbyReady: { medianMs: med(ready), maxMs: Math.max(...ready), runs: ready }, backToBack: { medianMs: med(b2b), maxMs: Math.max(...b2b), runs: b2b } }; console.log('x' + rate, JSON.stringify(out['x' + rate]));
}
await cdp.send('Emulation.setCPUThrottlingRate', { rate: 1 }); console.log('cold', out.coldBootFirstRunMs); fs.writeFileSync(process.argv[3], JSON.stringify(out, null, 1)); await b.close();
