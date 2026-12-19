// Drives the real ArtCodingStudio (built by art-harness-build.mjs) in Chromium/WebKit.
// Usage: node art-studio-pw.mjs <buildDir> [chromium|webkit]
import { createRequire } from 'node:module';
import path from 'node:path';
import fs from 'node:fs';
import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url);
const repo = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../../../..');
const pw = require(path.join(repo, 'node_modules/playwright'));
const axeSrc = fs.readFileSync(path.join(repo, 'node_modules/axe-core/axe.min.js'), 'utf8');
const buildDir = path.resolve(process.argv[2]);
const browserName = process.argv[3] === 'webkit' ? 'webkit' : 'chromium';
const log = (k, v) => console.log(`${k}: ${typeof v === 'string' ? v : JSON.stringify(v)}`);
const MIME = { '.html': 'text/html; charset=utf-8', '.js': 'text/javascript; charset=utf-8', '.css': 'text/css' };

const browser = await pw[browserName].launch();
log('browser', `${browserName} ${browser.version()}`);

async function open(opts = {}) {
  const ctx = await browser.newContext({ viewport: opts.viewport || { width: 1280, height: 900 }, reducedMotion: opts.reducedMotion || 'no-preference', acceptDownloads: true, hasTouch: !!opts.touch, isMobile: !!opts.mobile });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push('pageerror: ' + e.message));
  page.on('console', m => { if (m.type() === 'error') errors.push('console.error: ' + m.text().slice(0, 150)); });
  await page.route('http://harness.test/**', r => {
    const f = path.join(buildDir, new URL(r.request().url()).pathname.replace(/^\//, '') || 'studio.html');
    if (!fs.existsSync(f)) return r.fulfill({ status: 404, body: '' });
    r.fulfill({ status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) });
  });
  await page.goto('http://harness.test/studio.html');
  await page.waitForSelector('section[aria-label]');
  return { ctx, page, errors };
}
const projectButtons = page => page.locator('button:has(p.mt-1)');
const blocks = async page => { const t = await page.locator('text=/Program Blocks \\(\\d+\\)/').first().innerText(); return Number(t.match(/\((\d+)\)/)[1]); };
const preview = async page => (await page.locator('pre[aria-label="Generated code preview"], pre').first().innerText()).replace(/\s+$/,'');
const T = async (name, fn) => { try { log(name, await fn()); } catch (e) { log(name + ' [ERROR]', String(e.message).split('\n')[0].slice(0, 200)); } };
{
  const { ctx, page, errors } = await open();
  await projectButtons(page).filter({ hasText: 'Square Garden' }).click();
  await page.getByRole('button', { name: 'Clear blocks' }).click();
  await T('R0 after Clear blocks: block count', () => blocks(page));
  await T('R0b Undo restores cleared blocks (count after Undo)', async () => { await page.getByRole('button', { name: /^Undo/ }).click(); return blocks(page); });
  await page.getByRole('button', { name: 'Clear blocks' }).click();
  await T('R1 add Repeat from palette', async () => { await page.getByRole('button', { name: /Repeat Loop/ }).first().click(); return blocks(page); });
  const addBtns = page.getByRole('button', { name: /Add .* inside Repeat/ });
  await T('R1b "Add ... inside Repeat" buttons present', async () => addBtns.count());
  await T('R1c add Forward + Turn Right inside repeat', async () => { await page.getByRole('button', { name: 'Add Forward inside Repeat' }).first().click(); await page.getByRole('button', { name: /Add Turn Right inside Repeat/ }).first().click(); return { blocksTotal: await blocks(page), nestedInputs: await page.locator('input[aria-label^="Forward steps"], input[aria-label^="Turn"]').count() }; });
  await T('R1d generated Python shows nested loop', async () => { const t = await preview(page); return t.slice(0, 260); });
  await T('R1e set repeat 4 / forward 100 / turn 90 then Run: segments + status', async () => {
    const rep = page.locator('input[aria-label^="Repeat"]').first(); if (await rep.count()) { await rep.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('4'); }
    const f = page.locator('input[aria-label^="Forward steps"]').first(); await f.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('100');
    const tr = page.locator('input[aria-label^="Turn right"], input[aria-label^="Turn Right"]').first(); if (await tr.count()) { await tr.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('90'); }
    await page.getByRole('button', { name: 'Run', exact: true }).click(); await page.waitForTimeout(2500);
    return { segs: await page.locator('svg[role="img"] line[stroke-linecap="round"]').count(), status: (await page.locator('[role="status"] span').first().innerText()).trim().slice(0, 80) };
  });
  await T('R2 Undo twice then Redo once (block counts)', async () => { const a = await blocks(page); await page.getByRole('button', { name: /^Undo/ }).click(); const b = await blocks(page); await page.getByRole('button', { name: /^Undo/ }).click(); const c = await blocks(page); await page.getByRole('button', { name: /^Redo/ }).click(); const d = await blocks(page); return { start: a, afterUndo1: b, afterUndo2: c, afterRedo: d }; });
  await T('R3 delete nested child via aria-label then Undo', async () => { const before = await blocks(page); const del = page.getByRole('button', { name: /^Delete block/ }).last(); await del.click(); const mid = await blocks(page); await page.getByRole('button', { name: /^Undo/ }).click(); return { before, afterDelete: mid, afterUndo: await blocks(page) }; });
  await T('R4 Step button advances playback one block', async () => { await page.getByRole('button', { name: 'Reset' }).click(); await page.getByRole('button', { name: 'Step' }).click(); await page.waitForTimeout(300); return (await page.locator('[role="status"] span').first().innerText()).trim().slice(0, 100); });
  log('R console/page errors', errors.slice(0, 4));
  await ctx.close();
}
{ // off-canvas
  const { ctx, page } = await open();
  await projectButtons(page).filter({ hasText: 'Square Garden' }).click();
  await T('R5 forward 1200 (off canvas): drawn segs, status, any off-canvas message', async () => {
    const f = page.locator('input[aria-label^="Forward steps"]').first(); await f.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('1200');
    await page.getByRole('button', { name: 'Run', exact: true }).click(); await page.waitForTimeout(3000);
    const status = (await page.locator('[role="status"]').first().innerText()).replace(/\s+/g, ' ').slice(0, 200);
    const body = await page.locator('section[aria-label]').innerText();
    return { segs: await page.locator('svg[role="img"] line[stroke-linecap="round"]').count(), status, mentionsOffCanvas: /off.?canvas|outside|beyond|clipped|out of view/i.test(body), hint: (body.match(/[^.\n]*(off.?canvas|outside the|beyond the|clipped)[^.\n]*/i) || [''])[0].trim().slice(0, 140) };
  });
  await T('R5b svg viewBox / overflow handling', async () => page.evaluate(() => { const s = document.querySelector('svg[role="img"]'); return { viewBox: s.getAttribute('viewBox'), overflow: getComputedStyle(s).overflow }; }));
  await ctx.close();
}
await browser.close();
