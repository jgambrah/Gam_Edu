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
const projectButtons = page => page.locator('button:has(p.mt-1)');   // project selector cards
const badge = page => page.locator('span.rounded-full', { hasText: /Challenge Mastered!|In Progress|Reset — click Run/ }).first();

// ---------------------------------------------------------------- D1 pre-solved projects via the UI
{
  const { ctx, page, errors } = await open();
  const n = await projectButtons(page).count();
  const rows = [];
  for (let i = 0; i < n; i++) {
    await projectButtons(page).nth(i).click();
    const title = (await projectButtons(page).nth(i).locator('p').first().innerText()).trim();
    rows.push({ title, badgeOnLoad: (await badge(page).innerText()).trim() });
  }
  log('D1 projects', n);
  rows.forEach(r => log('D1 badge-on-load', r));
  log('D1 console errors', errors);
  await ctx.close();
}

// ---------------------------------------------------------------- D2 numeric input behaviour (negative numbers, out-of-range)
{
  const { ctx, page } = await open();
  await projectButtons(page).filter({ hasText: 'Coordinate Diamond' }).click();
  const x = page.getByLabel(/X coordinate for block 4/);
  await x.click();
  await page.keyboard.press('Control+A');
  await page.keyboard.type('-50');
  log('D2 typed "-50" into goto X -> value shown', await x.inputValue());
  await x.click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Backspace');
  log('D2 after clearing field (Backspace) -> value', await x.inputValue());
  // out of range value: forward 500 in square project
  await projectButtons(page).filter({ hasText: 'Square Garden' }).click();
  const fwd = page.getByLabel(/Forward steps for block 1/).first();
  const fwdInput = page.locator('input[aria-label^="Forward steps"]').first();
  await fwdInput.click(); await page.keyboard.press('Control+A'); await page.keyboard.type('500'); log('D2 forward input value after typing 500', await fwdInput.inputValue());
  const segs = await page.locator('svg[role="img"] line[stroke-linecap="round"]').count();
  const status = (await page.locator('[role="status"] span').first().innerText()).trim();
  const checks = (await page.locator('ul.mt-2 li').allInnerTexts()).join(' | ');
  log('D2 forward=500 -> drawn segments / status / checks', { segs, status, checks });
  await ctx.close();
}

// ---------------------------------------------------------------- D3 Reset vs grade, Export PNG (blank after reset), destructive Clear blocks
{
  const { ctx, page } = await open();
  await projectButtons(page).filter({ hasText: 'Two-Colour Triangle' }).click();
  await page.getByRole('button', { name: 'Reset' }).click();
  const segsAfterReset = await page.locator('svg[role="img"] line[stroke-linecap="round"]').count();
  log('D3 after Reset: segments on canvas / badge', { segsAfterReset, badge: (await badge(page).innerText()).trim() });
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 5000 }).catch(() => null), page.getByRole('button', { name: /Export PNG/ }).click()]);
  const msg = await page.locator('p.rounded-xl.border-emerald-200').innerText().catch(() => '(no message)');
  let png = null;
  if (dl) { const p = await dl.path(); const buf = fs.readFileSync(p); png = { file: dl.suggestedFilename(), bytes: buf.length, sig: buf.slice(1, 4).toString(), width: buf.readUInt32BE(16), height: buf.readUInt32BE(20) }; }
  log('D3 export after Reset', { downloaded: !!dl, png, uiMessage: msg });
  // is the exported PNG blank? decode in-page
  if (dl) {
    const b64 = fs.readFileSync(await dl.path()).toString('base64');
    const nonWhite = await page.evaluate(async b => { const img = new Image(); img.src = 'data:image/png;base64,' + b; await img.decode(); const c = document.createElement('canvas'); c.width = img.width; c.height = img.height; const x = c.getContext('2d'); x.drawImage(img, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) n++; return n; }, b64);
    log('D3 exported PNG non-white pixels after Reset (0 => blank image reported as success)', nonWhite);
  }
  // Clear blocks is immediate (no confirm, no undo)
  let dialog = false; page.on('dialog', d => { dialog = true; d.dismiss(); });
  await page.getByRole('button', { name: 'Clear blocks' }).click();
  log('D3 Clear blocks: confirm dialog shown?', dialog);
  log('D3 Clear blocks: blocks left', (await page.locator('text=/Program Blocks \\(\\d+\\)/').innerText()));
  log('D3 undo control present?', await page.getByRole('button', { name: /undo/i }).count());
  await ctx.close();
}

// ---------------------------------------------------------------- D4 palette / nesting capability
{
  const { ctx, page } = await open();
  const palette = await page.locator('div.flex.flex-wrap.gap-1\\.5 > button').allInnerTexts();
  log('D4 palette buttons', palette.map(s => s.trim()));
  log('D4 any "add inside repeat" control? (strict: buttons whose name starts with Add/+ and mentions inside/into)', await page.getByRole('button', { name: /^(add|\+).*(inside|into)/i }).count());
  await ctx.close();
}

// ---------------------------------------------------------------- D5 reduced motion vs animated run
for (const rm of ['no-preference', 'reduce']) {
  const { ctx, page } = await open({ reducedMotion: rm });
  await projectButtons(page).filter({ hasText: 'Square Garden' }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.waitForTimeout(150);
  const status = (await page.locator('[role="status"] span').first().innerText()).trim();
  log(`D5 reducedMotion=${rm} status 150ms after Run`, status);
  await ctx.close();
}

// ---------------------------------------------------------------- D6 edit during playback (race)
{
  const { ctx, page, errors } = await open();
  await projectButtons(page).filter({ hasText: 'Rosette' }).click();
  await page.getByRole('button', { name: 'Run', exact: true }).click();
  await page.waitForTimeout(200);
  await page.locator('input[aria-label^="Forward steps"]').first().fill('10');
  await page.waitForTimeout(7000);
  const status = (await page.locator('[role="status"] span').first().innerText()).trim();
  const segs = await page.locator('svg[role="img"] line[stroke-linecap="round"]').count();
  log('D6 edit during animation -> final status / drawn segments (rosette solution=48)', { status, segs, errors });
  await ctx.close();
}

// ---------------------------------------------------------------- A1 axe at three viewports
for (const [name, vp, extra] of [['desktop-1280', { width: 1280, height: 900 }, {}], ['mobile-360', { width: 360, height: 740 }, { mobile: true, touch: true }], ['tablet-768', { width: 768, height: 1024 }, { touch: true }]]) {
  const { ctx, page } = await open({ viewport: vp, ...extra });
  await page.evaluate(axeSrc);
  const res = await page.evaluate(async () => await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa'] } }));
  log(`A1 axe ${name}`, { violations: res.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.map(n => n.html.slice(0, 110) + ' :: ' + (n.any[0]?.message || '').slice(0, 110)) })), incomplete: res.incomplete.map(v => v.id) });
  // target sizes + overflow
  const m = await page.evaluate(() => {
    const els = [...document.querySelectorAll('button, input, select, a, [role=button]')].filter(e => e.getBoundingClientRect().width > 0);
    const small = els.filter(e => { const r = e.getBoundingClientRect(); return r.width < 24 || r.height < 24; });
    const small44 = els.filter(e => { const r = e.getBoundingClientRect(); return r.width < 44 || r.height < 44; });
    const tinyText = [...document.querySelectorAll('section *')].filter(e => e.children.length === 0 && e.textContent.trim() && parseFloat(getComputedStyle(e).fontSize) < 12).length;
    return { controls: els.length, under24: small.length, under44: small44.length, textUnder12px: tinyText, horizontalOverflow: document.documentElement.scrollWidth > window.innerWidth + 1, scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
  });
  log(`A2 target size/overflow ${name}`, m);
  await ctx.close();
}

// ---------------------------------------------------------------- K1 keyboard: complete a task with keyboard only + focus visibility
{
  const { ctx, page } = await open();
  await page.keyboard.press('Tab');
  let steps = 0, reachedRun = false, focusless = 0;
  for (; steps < 120; steps++) {
    const info = await page.evaluate(() => { const e = document.activeElement; if (!e || e === document.body) return null; const cs = getComputedStyle(e); const vis = (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) > 0) || cs.boxShadow !== 'none'; return { name: (e.getAttribute('aria-label') || e.textContent || e.tagName).trim().slice(0, 30), vis }; });
    if (info && !info.vis) focusless++;
    if (info && info.name === 'Run') { reachedRun = true; break; }
    await page.keyboard.press('Tab');
  }
  await page.keyboard.press('Enter');
  await page.waitForTimeout(300);
  log('K1 Tab presses to reach Run / controls without visible focus indicator', { tabs: steps + 1, reachedRun, focusless });
  log('K1 status after keyboard Run', (await page.locator('[role="status"] span').first().innerText()).trim());
  await ctx.close();
}

// ---------------------------------------------------------------- P1 performance
{
  const { ctx, page } = await open();
  await projectButtons(page).filter({ hasText: 'Rosette' }).click();
  const t = await page.evaluate(async () => { const t0 = performance.now(); document.querySelectorAll('button').forEach(b => { if (b.textContent.trim() === 'Run') b.click(); }); await new Promise(r => setTimeout(r, 0)); return Math.round(performance.now() - t0); });
  log('P1 rosette Run click -> first paint task ms', t);
  await ctx.close();
}
await browser.close();



