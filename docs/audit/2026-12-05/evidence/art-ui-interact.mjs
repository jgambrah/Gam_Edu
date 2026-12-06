// Phase A audit: mobile overflow measurement + interaction checks (prediction, Run, Free Draw templates, Python/pseudocode text) on the Art Studio.
// Usage: ROUTE=/audit-art-harness BASE=http://localhost:3101 SHA=45653336 node art-ui-interact.mjs
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..');
const pw = require(path.join(repo, 'node_modules/playwright')); const BASE = process.env.BASE || 'http://localhost:3101'; const SHA = process.env.SHA || 'x'; const U = BASE + (process.env.ROUTE || '/narrated-lessons/art-studio-pilot-preview');
const shots = path.join(here, 'art-ui-shots'); const res = { sha: SHA, mobile: {}, interact: [] };
const browser = await pw.chromium.launch();
for (const [vn, w, h, mob] of [['m360', 360, 640, true], ['m360-desktopUA', 360, 640, false], ['t768', 768, 1024, false], ['d1280', 1280, 800, false]]) {
  const ctx = await browser.newContext({ viewport: { width: w, height: h }, hasTouch: mob, isMobile: mob }); const page = await ctx.newPage();
  await page.goto(U, { waitUntil: 'networkidle', timeout: 120000 }); await page.getByText('Guided Discovery Cycle').first().waitFor({ timeout: 90000 });
  res.mobile[vn] = await page.evaluate(() => { const vw = window.innerWidth; const bad = []; for (const e of document.querySelectorAll('body *')) { const r = e.getBoundingClientRect(); if (r.width > 0 && r.right > vw + 1) { let clip = false; for (let p = e.parentElement; p && p !== document.body; p = p.parentElement) { const o = getComputedStyle(p).overflowX; if (o === 'hidden' || o === 'auto' || o === 'scroll') { clip = true; break; } } bad.push({ tag: e.tagName, cls: (e.className || '').toString().slice(0, 50), text: (e.textContent || '').trim().slice(0, 30), right: Math.round(r.right), clippedByAncestor: clip }); } } return { innerWidth: vw, docScrollW: document.documentElement.scrollWidth, overflowCount: bad.length, sample: bad.slice(0, 8) }; });
  if (vn === 'm360') {
    const rec = (id, ok, d) => { res.interact.push({ id, ok, d }); console.log((ok ? 'PASS ' : 'FAIL ') + id + ' :: ' + JSON.stringify(d)); };
    const body = async () => (await page.evaluate(() => document.body.innerText));
    // prediction field exists; Run is not blocked by an empty prediction (informational); typed prediction persisted anywhere?
    const pred = page.getByPlaceholder(/expect to happen/i); rec('I1 prediction input present before Run', await pred.count() === 1, {});
    await pred.fill('4 sides, the fence will close'); await page.getByRole('button', { name: /^Run$/ }).click(); await page.waitForTimeout(2500);
    const t1 = await body(); rec('I2 Run draws and the challenge check reports results', /Passed|Not yet|Not met/i.test(t1) && /Pos: \(/.test(t1), { status: (t1.match(/Pos:[^\n]*/) || [''])[0] });
    const predAfter = await pred.inputValue(); rec('I3 prediction kept after Run (not discarded)', predAfter.includes('4 sides'), { predAfter });
    const comparisonShown = /your prediction|you predicted|compare/i.test(t1); res.interact.push({ id: 'I4 info: UI compares prediction with result', ok: comparisonShown, d: 'informational' }); console.log((comparisonShown ? 'INFO yes' : 'INFO no') + ' I4 UI compares prediction with result');
    await page.screenshot({ path: path.join(shots, `${SHA}-chromium-mobile-after-run.png`), fullPage: true });
    // Free Draw templates
    await page.getByRole('button', { name: /Free Draw/ }).click(); await page.waitForTimeout(800);
    const tpl = await page.evaluate(() => [...document.querySelectorAll('button')].map(b => (b.textContent || '').trim()).filter(t => /template|spiral|flower|house|star|burst|pattern/i.test(t)).slice(0, 12)); console.log('free draw buttons: ' + JSON.stringify(tpl)); res.freeDrawButtons = tpl;
    await page.screenshot({ path: path.join(shots, `${SHA}-chromium-mobile-freedraw.png`), fullPage: true });
    const py = await body(); res.freeDrawText = py.slice(0, 1500);
  }
  if (vn === 'd1280') { await page.screenshot({ path: path.join(shots, `${SHA}-chromium-desktop-initial-loaded.png`) }); await page.getByRole('button', { name: /^Run$/ }).click(); await page.waitForTimeout(2000); await page.screenshot({ path: path.join(shots, `${SHA}-chromium-desktop-after-run.png`), fullPage: true }); }
  await ctx.close();
}
await browser.close(); fs.writeFileSync(path.join(here, `art-ui-interact.${SHA}.json`), JSON.stringify(res, null, 1)); console.log(JSON.stringify(res.mobile, null, 1)); console.log('freeDrawButtons=' + JSON.stringify(res.freeDrawButtons));
