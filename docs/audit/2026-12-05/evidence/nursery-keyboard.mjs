// Drives the real Nursery Bloom <ArtStudio/> (sliced verbatim, firebase hooks stubbed) in Chromium/WebKit.
// Usage: node nursery-art-pw.mjs <buildDir> [chromium|webkit]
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

async function open(vp = { width: 1280, height: 900 }, extra = {}) {
  const ctx = await browser.newContext({ viewport: vp, acceptDownloads: true, ...extra });
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', e => errors.push(e.message));
  await page.route('http://harness.test/**', r => {
    const f = path.join(buildDir, new URL(r.request().url()).pathname.replace(/^\//, '') || 'nursery.html');
    r.fulfill(fs.existsSync(f) ? { status: 200, contentType: MIME[path.extname(f)] || 'application/octet-stream', body: fs.readFileSync(f) } : { status: 404, body: '' });
  });
  await page.goto('http://harness.test/nursery.html');
  await page.waitForSelector('canvas');
  return { ctx, page, errors };
}
const nonWhite = page => page.evaluate(() => { const c = document.querySelector('canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 250 || d[i + 1] < 250 || d[i + 2] < 250) n++; return n; });
const canvasBox = page => page.locator('canvas').boundingBox();
async function drag(page, pts) { await page.mouse.move(pts[0][0], pts[0][1]); await page.mouse.down(); for (const p of pts.slice(1)) await page.mouse.move(p[0], p[1], { steps: 4 }); await page.mouse.up(); }
async function scribble(page) { const b = await canvasBox(page); await drag(page, [[b.x + 100, b.y + 100], [b.x + 300, b.y + 150], [b.x + 200, b.y + 300]]); }

const T = async (name, fn) => { try { log(name, await fn()); } catch (e) { log(name + ' [ERROR]', String(e.message).split('\n')[0].slice(0, 200)); } };
{
  const { ctx, page } = await open();
  await T('K0 non-white before', () => nonWhite(page));
  await T('K1 focus canvas + 3x ArrowRight + 2x ArrowDown draws', async () => { await page.locator('canvas').focus(); for (let i=0;i<3;i++) await page.keyboard.press('ArrowRight'); for (let i=0;i<2;i++) await page.keyboard.press('ArrowDown'); return nonWhite(page); });
  await T('K2 Space places a dot (more pixels)', async () => { const a = await nonWhite(page); await page.keyboard.press('Space'); return { before: a, after: await nonWhite(page) }; });
  await T('K3 page scroll not triggered by Space/Arrows (scrollY)', async () => page.evaluate(() => window.scrollY));
  await T('K4 Undo reverts the last keyboard action', async () => { const a = await nonWhite(page); await page.getByRole('button', { name: /undo/i }).first().click(); return { before: a, after: await nonWhite(page) }; });
  await T('K5 keyboard strokes stay inside canvas after 60 ArrowRight', async () => { await page.locator('canvas').focus(); for (let i=0;i<60;i++) await page.keyboard.press('ArrowRight'); return page.evaluate(() => { const c = document.querySelector('canvas'); return { pos: c.__kbPos, width: c.width }; }); });
  await T('K6 Tab leaves the canvas (no keyboard trap)', async () => { await page.locator('canvas').focus(); await page.keyboard.press('Tab'); return page.evaluate(() => document.activeElement && document.activeElement.tagName); });
  await T('K7 canvas keyboard works when color/brush changed? role=img with handlers', async () => page.evaluate(() => { const c = document.querySelector('canvas'); return { role: c.getAttribute('role'), tabindex: c.tabIndex }; }));
  await ctx.close();
}
await browser.close();
