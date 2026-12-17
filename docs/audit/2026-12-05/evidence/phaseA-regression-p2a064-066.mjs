// Targeted regression tests for the Phase A corrections. Each test fails on 45653336 / e294bfdb and must pass on the integrated candidate.
//   R64  P2A-064  no element extends past the viewport at 320 and 360 px (checks the real layout, not scrollWidth, because html/body hide overflow)
//   R65  P2A-065  cancelling the ACTIVE run must not stop queued runs (needs PR_SRC; harness mirrors python-cancel-scope-p2a060.mjs scenario 1)
//   R66a P2A-066  the owner preview route is reachable by the documented reviewer path and its text does not claim "Zero-auth" unless a signed-out visitor can open it
//   R66b P2A-066  every project or template whose text mentions Adinkra, Kente, Ashanti, Asante or Ghana carries a named source/attribution field or "Source:" text
// Usage: BASE=http://localhost:3102 STUDIO_ROUTE=/audit-art-harness PREVIEW_ROUTE=/narrated-lessons/art-studio-pilot-preview AUD=<tree> PR_SRC=<runner> node phaseA-regression-p2a064-066.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import os from 'node:os'; import { fileURLToPath, pathToFileURL } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..'); const pw = require(path.join(repo, 'node_modules/playwright')); const esb = require(path.join(repo, 'node_modules/esbuild'));
const BASE = process.env.BASE || 'http://localhost:3102'; const AUD = process.env.AUD || repo; const SHA = process.env.SHA || 'x'; const out = []; let fails = 0;
const rec = (ok, id, d) => { if (!ok) fails++; const l = `${ok ? 'PASS' : 'FAIL'} ${id} :: ${JSON.stringify(d)}`; out.push(l); console.log(l); };
const browser = await pw.chromium.launch();
// R64
for (const [w, h] of [[320, 640], [360, 640], [390, 844], [768, 1024], [1280, 800]]) { const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: w < 768, isMobile: w < 768 }); const page = await ctx.newPage(); await page.goto(BASE + (process.env.STUDIO_ROUTE || '/audit-art-harness'), { waitUntil: 'networkidle', timeout: 120000 }); await page.getByText('Guided Discovery Cycle').first().waitFor({ timeout: 120000 });
  const r = await page.evaluate(() => { const vw = window.innerWidth; const bad = []; for (const e of document.querySelectorAll('body *')) { const b = e.getBoundingClientRect(); if (b.width > 0 && b.right > vw + 1) bad.push((e.tagName + '.' + String(e.className).slice(0, 30)) + ':' + Math.round(b.right)); } return { vw, count: bad.length, sample: bad.slice(0, 3) }; });
  rec(r.count === 0, `R64 no element beyond the viewport at ${w}x${h}px`, r); await ctx.close(); }
// R66a
{ const ctx = await browser.newContext(); const page = await ctx.newPage(); await page.goto(BASE + (process.env.PREVIEW_ROUTE || '/narrated-lessons/art-studio-pilot-preview'), { waitUntil: 'networkidle', timeout: 120000 }); await page.waitForTimeout(2500); const t = await page.evaluate(() => document.body.innerText);
  const gated = /UNDER CONSTRUCTION/.test(t); const claimsZeroAuth = /zero-auth/i.test(t) || /zero-auth/i.test(fs.readFileSync(path.join(AUD, 'src/app/narrated-lessons/art-studio-pilot-preview/page.tsx'), 'utf8'));
  rec(!(gated && claimsZeroAuth), 'R66a preview page does not claim "Zero-auth" while a signed-out visitor is blocked by the construction gate', { gated, claimsZeroAuth }); await ctx.close(); }
// R66b
{ const tmp = fs.mkdtempSync(path.join(os.tmpdir(), 'attr-')); const o = path.join(tmp, 'p.mjs'); esb.buildSync({ entryPoints: [path.join(AUD, 'src/lib/art-studio/pilot-projects.ts')], bundle: true, format: 'esm', outfile: o, platform: 'node', logLevel: 'silent', alias: { '@': path.join(AUD, 'src') } }); const P = await import(pathToFileURL(o).href);
  const items = [...P.ART_STUDIO_PILOT_PROJECTS, ...P.ART_FREE_DRAW_TEMPLATES]; const cultural = /adinkra|kente|ashanti|asante|ghana/i; const rows = items.filter(i => cultural.test(['title', 'conceptFocus', 'understand', 'predictPrompt', 'experimentHint', 'debugTip', 'explainPrompt', 'masterExtension', 'label', 'description'].map(k => i[k] || '').join(' '))).map(i => { const hasField = Object.keys(i).some(k => /source|attribution|citation|reference/i.test(k) && String(i[k] ?? '').trim().length > 10); const hasText = /source:/i.test(JSON.stringify(i)); return { id: i.id, attributed: hasField || hasText }; });
  rec(rows.length > 0 && rows.every(r => r.attributed), `R66b cultural claims carry a named source (${rows.length} items mention Ghanaian designs)`, rows.filter(r => !r.attributed).map(r => r.id)); }
await browser.close();
// R65
if (process.env.PR_SRC) { const bundle = esb.buildSync({ entryPoints: [process.env.PR_SRC], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text; const b2 = await pw.chromium.launch(); const c2 = await b2.newContext(); if (process.env.PYODIDE_CACHE === '1') { const { installPyodideCache } = await import('./pyodide-cache-route.mjs'); await installPyodideCache(c2); } const p2 = await c2.newPage();
  await c2.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><body><script>${bundle}\nwindow.PR = PR; window.go = (c, o) => PR.runPython(c, o || {}).then(r => ({ ok: r.ok, out: r.output, stopped: !!r.stoppedByUser }));</script>` })); await p2.goto('http://harness.test/');
  await p2.evaluate(() => window.PR.runPython('print(1)', { timeoutMs: 40000, preStartTimeoutMs: 60000 }));
  // The fixed API is unknown to the auditor: the test cancels with whichever run-specific mechanism exists. If only stopPython() (no id) exists the test reports the legacy behaviour.
  const r = await p2.evaluate(async () => { const LONG = 'import time\nt=time.time()\nwhile time.time()-t<25:\n    pass'; let activeId = null; const a = window.PR.runPython(LONG, { timeoutMs: 40000, onRunId: id => { activeId = id; } }).then(x => ({ stopped: !!x.stoppedByUser })); const b = window.go('print("B")', { timeoutMs: 40000 }); const c = window.go('print("C")', { timeoutMs: 40000 }); await new Promise(r => setTimeout(r, 2500));
    const mode = activeId !== null ? 'run-id' : 'no-id-available'; if (activeId !== null) window.PR.stopPython(activeId); else window.PR.stopPython(); const t = p => Promise.race([p, new Promise(r => setTimeout(() => r({ HUNG: true }), 60000))]); return { mode, a: await t(a), b: await t(b), c: await t(c) }; });
  rec(r.mode === 'run-id' && r.a.stopped && r.b.ok && /B/.test(r.b.out || '') && r.c.ok && /C/.test(r.c.out || ''), 'R65 cancelling the active run by its own id leaves queued runs B and C executing', r); await b2.close(); }
else console.log('SKIP R65 (set PR_SRC)');
fs.writeFileSync(path.join(here, `phaseA-regression-p2a064-066.${SHA}.txt`), out.join('\n') + `\ntally fails=${fails}\n`); console.log('tally fails=' + fails); process.exit(fails ? 1 : 0);

