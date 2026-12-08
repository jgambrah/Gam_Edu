// Performance reconciliation: split the measured ~65 ms "interaction latency" into (a) harness overhead, (b) event-processing time, (c) presentation delay.
// Why: perf-measure.mjs times  performance.now() set BEFORE Playwright's locator.click()  ->  the second requestAnimationFrame after the click.
// That window contains Playwright actionability checks and input dispatch, plus two display frames (~16.7 ms each at 60 Hz). It is therefore a FLOOR shared by every action
// (the measured medians are 63-72 ms for every action at 1x, which is the signature of overhead, not of Art Studio work). NOT YET RUN.
// Method: 1) a control click on an inert element gives the harness floor; 2) Event Timing API (PerformanceObserver type 'event') gives, per real interaction,
// processing time (processingEnd - processingStart) and total duration (to next paint, 8 ms granularity); 3) in-page handler timing via capture-phase listener + rAF.
// Budget under test: docs/PERFORMANCE_BUDGETS.md section 3 ("<= 50 ms per interaction"). Report p50 and p95 per action at 1x and 4x CPU throttle, labelled with the machine.
// Usage: BASE=http://localhost:3104 SHA=<sha> node interaction-latency-decompose.mjs   (production build via next start; route /audit-art-harness is the existing audit harness)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..'); const pw = require(path.join(repo, 'node_modules/playwright'));
const BASE = process.env.BASE || 'http://localhost:3104'; const SHA = process.env.SHA || 'x';
const pct = (a, p) => { const s = [...a].sort((x, y) => x - y); return s[Math.min(s.length - 1, Math.floor(p * s.length))]; };
const out = { sha: SHA, machine: { cpu: os.cpus()[0].model, cpus: os.cpus().length, ramGiB: Math.round(os.totalmem() / 2 ** 30) }, results: {} };
const browser = await pw.chromium.launch();
for (const rate of [1, 4]) {
  const ctx = await browser.newContext({ viewport: { width: 360, height: 640 }, hasTouch: true, isMobile: true }); const page = await ctx.newPage(); const cdp = await ctx.newCDPSession(page);
  await page.goto(BASE + (process.env.ROUTE || '/audit-art-harness'), { waitUntil: 'domcontentloaded', timeout: 120000 }); await page.getByText('Art & Turtle Coding Studio').first().waitFor({ timeout: 120000 }); await page.waitForTimeout(1000);
  if (rate > 1) await cdp.send('Emulation.setCPUThrottlingRate', { rate });
  await page.evaluate(() => { window.__ev = []; window.__h = []; new PerformanceObserver(l => { for (const e of l.getEntries()) window.__ev.push({ n: e.name, proc: +(e.processingEnd - e.processingStart).toFixed(1), delay: +(e.processingStart - e.startTime).toFixed(1), dur: e.duration }); }).observe({ type: 'event', durationThreshold: 16, buffered: true });
    document.addEventListener('click', () => { const t = performance.now(); requestAnimationFrame(() => requestAnimationFrame(() => window.__h.push(+(performance.now() - t).toFixed(1)))); }, true); });
  const actions = { control_inert_click: () => page.locator('body'), addForward: () => page.getByRole('button', { name: /^Forward$/ }).first(), undo: () => page.getByRole('button', { name: 'Undo block edit' }).first(), step: () => page.getByRole('button', { name: /^Step$/ }).first(), run: () => page.getByRole('button', { name: /^Run$/ }).first(), selectProject: () => page.getByRole('button', { name: /Golden/ }).first() };
  out.results['x' + rate] = {};
  for (const [name, loc] of Object.entries(actions)) {
    await page.evaluate(() => { window.__ev.length = 0; window.__h.length = 0; });
    const wall = []; for (let i = 0; i < 20; i++) { await page.evaluate(() => { window.__t0 = performance.now(); }); await loc().click({ timeout: 8000, position: name.startsWith('control') ? { x: 5, y: 5 } : undefined }); wall.push(Math.round(await page.evaluate(() => new Promise(res => requestAnimationFrame(() => requestAnimationFrame(() => res(performance.now() - window.__t0))))))); await page.waitForTimeout(120); }
    const snap = await page.evaluate(() => ({ ev: window.__ev.filter(e => /click|pointerup|pointerdown/.test(e.n)), h: window.__h }));
    const proc = snap.ev.filter(e => e.n === 'click').map(e => e.proc); const dur = snap.ev.filter(e => e.n === 'click').map(e => e.dur);
    out.results['x' + rate][name] = { n: wall.length, harnessWallMs: { p50: pct(wall, .5), p95: pct(wall, .95) }, inPageClickToSecondRafMs: snap.h.length ? { p50: pct(snap.h, .5), p95: pct(snap.h, .95) } : null, eventTimingProcessingMs: proc.length ? { n: proc.length, p50: pct(proc, .5), p95: pct(proc, .95) } : 'below 16 ms threshold (no entries)', eventTimingDurationToPaintMs: dur.length ? { n: dur.length, p50: pct(dur, .5), p95: pct(dur, .95) } : 'below 16 ms threshold (no entries)' };
    console.log('x' + rate, name, JSON.stringify(out.results['x' + rate][name]));
  }
  await ctx.close();
}
await browser.close(); fs.writeFileSync(path.join(here, `interaction-latency-decompose.${SHA}.json`), JSON.stringify(out, null, 1)); console.log('done');
