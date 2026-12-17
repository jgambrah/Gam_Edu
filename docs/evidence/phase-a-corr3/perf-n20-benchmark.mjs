import { createRequire } from 'node:module';
import { execSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';

const wt = 'C:\\Users\\LENOVO\\.gemini\\antigravity\\brain\\138509fa-eb87-4a83-9381-77382ca3a203\\scratch\\wt-phaseA-corr3';
const pwDir = 'C:\\Users\\LENOVO\\.gemini\\antigravity\\brain\\138509fa-eb87-4a83-9381-77382ca3a203\\scratch\\pw-runner';
const require = createRequire(import.meta.url);
const esbuild = require(path.join(wt, 'node_modules/esbuild'));
const pw = require(path.join(pwDir, 'node_modules/playwright'));

const pyBundle = esbuild.buildSync({
  entryPoints: [path.join(wt, 'src/lib/python-runner.ts')],
  bundle: true,
  format: 'iife',
  globalName: 'PR',
  write: false,
  target: 'es2020',
}).outputFiles[0].text;
const html = `<!doctype html><html><head><meta charset="utf-8"></head><body><script>${pyBundle}\nwindow.PR = PR;</script></body></html>`;

function getHeadlessChromeWS() {
  try {
    const out = execSync(
      `powershell -NoProfile -Command "(Get-Process -Name 'chrome-headless-shell','headless_shell' -ErrorAction SilentlyContinue | Measure-Object -Property WorkingSet64 -Sum).Sum"`,
      { encoding: 'utf8', timeout: 5000 },
    ).trim();
    return Number(((Number(out) || 0) / (1024 * 1024)).toFixed(1));
  } catch {
    return -1;
  }
}

function stats(arr) {
  const s = [...arr].sort((a, b) => a - b);
  const n = s.length;
  const p50 = s[Math.floor((n - 1) * 0.5)];
  const p95 = s[Math.min(n - 1, Math.ceil(n * 0.95) - 1)];
  const max = s[n - 1];
  const min = s[0];
  return { n, min, p50, p95, max };
}

const browser = await pw.chromium.launch();
const context = await browser.newContext();
const page = await context.newPage();
await page.route('http://perf-n20.test/**', (r) =>
  r.fulfill({ status: 200, contentType: 'text/html; charset=utf-8', body: html }),
);
await page.goto('http://perf-n20.test/');

const wsBaseline = getHeadlessChromeWS();

// Prime browser HTTP cache once
await page.evaluate(() => PR.runPython('print("cache_prime")', { timeoutMs: 30000 }));
await page.evaluate(() => PR.disposePythonStandby?.());
await page.waitForTimeout(1000);

// 1. P2A-101 real-browser verification: top-level await error guidance vs async def + asyncio.run
const topAwaitRes = await page.evaluate(() =>
  PR.runPython('import asyncio\nawait asyncio.sleep(0)', { timeoutMs: 20000 }),
);
const asyncDefRes = await page.evaluate(() =>
  PR.runPython('import asyncio\nasync def main():\n    await asyncio.sleep(0)\n    print("ASYNC_OK")\nasyncio.run(main())', { timeoutMs: 20000 }),
);

// 2. Standby-ready plain Python (N = 20)
const standbyReadyMs = [];
for (let i = 1; i <= 20; i++) {
  await page.evaluate(async () => {
    PR.setStandbyPrewarmEnabled?.(true);
    PR.prewarmPythonSandbox?.();
  });
  // Wait for standby to finish warming (max 5s, poll via iframe readiness or fixed 4.5s on first, 3.8s subsequent)
  await page.waitForTimeout(4200);
  const res = await page.evaluate(async (idx) => {
    const t0 = performance.now();
    const r = await PR.runPython(`print(${idx} * 7)`, { timeoutMs: 20000 });
    return { ok: r.ok, ms: Math.round(performance.now() - t0) };
  }, i);
  if (!res.ok) throw new Error(`Standby run ${i} failed`);
  standbyReadyMs.push(res.ms);
}

// 3. Consecutive back-to-back plain Python (N = 20) + OS WorkingSet64 series
await page.evaluate(() => PR.disposePythonStandby?.());
await page.waitForTimeout(1000);
const consecutiveMs = [];
const consecutiveWsMB = [];
for (let i = 1; i <= 20; i++) {
  const res = await page.evaluate(async (idx) => {
    const t0 = performance.now();
    const r = await PR.runPython(`print(sum(range(${idx} * 100)))`, { timeoutMs: 20000 });
    return { ok: r.ok, ms: Math.round(performance.now() - t0) };
  }, i);
  if (!res.ok) throw new Error(`Consecutive run ${i} failed`);
  consecutiveMs.push(res.ms);
  consecutiveWsMB.push(getHeadlessChromeWS());
}

// 4. Post-disposal idle memory settling (0s, 10s, 20s)
await page.evaluate(() => PR.disposePythonStandby?.());
const wsDispose0s = getHeadlessChromeWS();
await page.waitForTimeout(10000);
const wsDispose10s = getHeadlessChromeWS();
await page.waitForTimeout(10000);
const wsDispose20s = getHeadlessChromeWS();

// 5. Warm-cache fresh startup (standby disabled, N = 5)
await page.evaluate(() => PR.setStandbyPrewarmEnabled?.(false));
const warmFreshMs = [];
for (let i = 1; i <= 5; i++) {
  const res = await page.evaluate(async (idx) => {
    const t0 = performance.now();
    const r = await PR.runPython(`print("fresh", ${idx})`, { timeoutMs: 20000 });
    return { ok: r.ok, ms: Math.round(performance.now() - t0) };
  }, i);
  if (!res.ok) throw new Error(`Warm fresh run ${i} failed`);
  warmFreshMs.push(res.ms);
}

// 6. Separate NumPy & Matplotlib baselines (N = 3 each)
const numpyMs = [];
for (let i = 1; i <= 3; i++) {
  const res = await page.evaluate(async () => {
    const t0 = performance.now();
    const r = await PR.runPython('import numpy as np\nprint(int(np.arange(1, 11).sum()))', { timeoutMs: 30000 });
    return { ok: r.ok, out: r.output, ms: Math.round(performance.now() - t0) };
  });
  if (!res.ok) throw new Error(`NumPy run ${i} failed`);
  numpyMs.push(res.ms);
}

const mplMs = [];
for (let i = 1; i <= 3; i++) {
  const res = await page.evaluate(async () => {
    const t0 = performance.now();
    const r = await PR.runPython('import matplotlib.pyplot as plt\nplt.plot([1,2,3],[1,4,9])\nprint("MPL_OK")', { timeoutMs: 40000 });
    return { ok: r.ok, out: r.output, hasImg: Boolean(r.image), ms: Math.round(performance.now() - t0) };
  });
  if (!res.ok) throw new Error(`Matplotlib run ${i} failed`);
  mplMs.push(res.ms);
}

await browser.close();

const result = {
  environment: {
    browser: `Chromium ${browser.version()}`,
    platform: process.platform,
    arch: process.arch,
    note: 'Windows office machine; Chromium only (WebKit & Firefox deferred to clean Linux CI)',
  },
  p2a101TopLevelAwait: {
    topLevelAwaitOk: topAwaitRes.ok,
    topLevelAwaitError: topAwaitRes.error,
    asyncDefRunOk: asyncDefRes.ok,
    asyncDefRunOutput: (asyncDefRes.output || '').trim(),
  },
  standbyReadyPlainPython: {
    budgetMs: 500,
    ...stats(standbyReadyMs),
    samplesMs: standbyReadyMs,
  },
  consecutivePlainPython: {
    budgetMs: 4500,
    ...stats(consecutiveMs),
    samplesMs: consecutiveMs,
  },
  warmFreshPlainPython: {
    budgetMs: 5000,
    ...stats(warmFreshMs),
    samplesMs: warmFreshMs,
  },
  numpyBaseline: {
    ...stats(numpyMs),
    samplesMs: numpyMs,
  },
  matplotlibBaseline: {
    ...stats(mplMs),
    samplesMs: mplMs,
  },
  memoryStabilityOSWorkingSetMB: {
    baselineMB: wsBaseline,
    run1MB: consecutiveWsMB[0],
    run10MB: consecutiveWsMB[9],
    run20MB: consecutiveWsMB[19],
    minDuring20RunsMB: Math.min(...consecutiveWsMB),
    maxDuring20RunsMB: Math.max(...consecutiveWsMB),
    driftRun1ToRun20MB: Number((consecutiveWsMB[19] - consecutiveWsMB[0]).toFixed(1)),
    seriesMB: consecutiveWsMB,
    afterDispose0sMB: wsDispose0s,
    afterDispose10sMB: wsDispose10s,
    afterDispose20sMB: wsDispose20s,
  },
};

const outJson = path.join('C:\\Users\\LENOVO\\.gemini\\antigravity\\brain\\138509fa-eb87-4a83-9381-77382ca3a203\\scratch', 'perf-n20-results.json');
fs.writeFileSync(outJson, JSON.stringify(result, null, 2), 'utf8');
console.log(JSON.stringify(result, null, 2));
