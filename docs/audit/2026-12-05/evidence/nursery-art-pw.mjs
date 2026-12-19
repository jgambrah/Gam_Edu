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

// N1 artwork lost when switching tabs
{
  const { ctx, page } = await open();
  await scribble(page);
  const before = await nonWhite(page);
  await page.getByRole('button', { name: /Color Lab/ }).click();
  await page.getByRole('button', { name: /Freestyle/ }).click();
  const after = await nonWhite(page);
  log('N1 drawing then Color Lab -> Freestyle: non-white pixels before/after', { before, after, artworkLost: before > 0 && after === 0 });
  await ctx.close();
}

// N2 stamp/bucket click placement after the canvas is CSS-scaled (viewport narrowed after load)
{
  const { ctx, page } = await open({ width: 1280, height: 900 });
  await page.setViewportSize({ width: 820, height: 900 });       // canvas.width stays 1xxx, CSS width shrinks
  await page.waitForTimeout(200);
  const info = await page.evaluate(() => { const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); return { canvasW: c.width, cssW: Math.round(r.width), scale: +(c.width / r.width).toFixed(3) }; });
  log('N2 canvas internal width vs CSS width after resize', info);
  await page.getByTitle('Stamp').click();
  await page.locator('canvas').scrollIntoViewIfNeeded();
  const b = await canvasBox(page);
  const cx = b.x + b.width * 0.8, cy = b.y + 200;                 // click at 80% across (canvas scrolled into view first)
  await page.mouse.click(cx, cy);
  const probe = await page.evaluate(([fx, fy]) => {
    const c = document.querySelector('canvas'); const r = c.getBoundingClientRect(); const x = c.getContext('2d');
    const px = (X, Y) => { const d = x.getImageData(Math.max(0, Math.min(c.width - 1, Math.round(X))), Math.round(Y), 1, 1).data; return d[0] < 250 || d[1] < 250 || d[2] < 250; };
    const scaledX = (fx - r.left) * c.width / r.width, scaledY = (fy - r.top) * c.height / r.height;
    const rawX = fx - r.left, rawY = fy - r.top;
    return { stampAtIntendedPoint: px(scaledX, scaledY), stampAtUnscaledPoint: px(rawX, rawY), scaledX: Math.round(scaledX), rawX: Math.round(rawX) };
  }, [cx, cy]);
  log('N2 stamp lands at intended (scaled) point vs unscaled point', probe);
  // bucket fill: click at 80% across on empty white -> whole canvas should fill regardless of scale; time it
  await page.getByTitle('Paint Bucket').click();
  const t = await page.evaluate(() => new Promise(res => { const c = document.querySelector('canvas'); const t0 = performance.now(); c.dispatchEvent(new MouseEvent('click', { bubbles: true, clientX: c.getBoundingClientRect().left + 10, clientY: c.getBoundingClientRect().top + 10 })); res(Math.round(performance.now() - t0)); }));
  log('N2 bucket fill of (nearly) empty canvas: synchronous UI-thread ms', t);
  await ctx.close();
}

// N3 save/export truthfulness + clear safety
{
  const { ctx, page } = await open();
  await scribble(page);
  const saveBtn = page.getByRole('button', { name: /Save Masterpiece|Export PNG Artwork/ });
  const label = (await saveBtn.innerText()).trim();
  const [dl] = await Promise.all([page.waitForEvent('download', { timeout: 4000 }).catch(() => null), saveBtn.click()]);
  const toasts = await page.evaluate(() => window.__toasts || []);
  let png = null;
  if (dl) { const buf = fs.readFileSync(await dl.path()); png = { file: dl.suggestedFilename(), bytes: buf.length, w: buf.readUInt32BE(16), h: buf.readUInt32BE(20) }; }
  log('N3 button label / download happened / toast', { label, downloaded: !!dl, png, toasts: toasts.map(t => t.title) });
  if (dl) {
    const b64 = fs.readFileSync(await dl.path()).toString('base64');
    const n = await page.evaluate(async b => { const i = new Image(); i.src = 'data:image/png;base64,' + b; await i.decode(); const c = document.createElement('canvas'); c.width = i.width; c.height = i.height; const x = c.getContext('2d'); x.drawImage(i, 0, 0); const d = x.getImageData(0, 0, c.width, c.height).data; let k = 0; for (let j = 0; j < d.length; j += 4) if (d[j] < 250) k++; return k; }, b64);
    log('N3 exported PNG contains the drawing (non-white px)', n);
  }
  let dialog = false; page.on('dialog', d => { dialog = true; d.dismiss(); });
  await page.getByRole('button', { name: /Clear All/ }).click();
  log('N3 Clear All: confirm dialog? / canvas emptied immediately?', { dialog, nonWhiteAfter: await nonWhite(page) });
  log('N3 undo/redo control present', await page.getByRole('button', { name: /undo|redo/i }).count());
  await ctx.close();
}

// N4 accessibility
for (const [name, vp, extra] of [['desktop', { width: 1280, height: 900 }, {}], ['mobile-360', { width: 360, height: 740 }, { isMobile: true, hasTouch: true }]]) {
  const { ctx, page } = await open(vp, extra);
  await page.evaluate(axeSrc);
  const res = await page.evaluate(async () => await axe.run(document, { runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21aa', 'wcag22aa'] } }));
  log(`N4 axe ${name}`, res.violations.map(v => ({ id: v.id, impact: v.impact, nodes: v.nodes.length })));
  const kb = await page.evaluate(() => { const c = document.querySelector('canvas'); return { canvasFocusable: c.tabIndex >= 0, canvasName: c.getAttribute('aria-label') || c.getAttribute('role') || null, overflow: document.documentElement.scrollWidth > innerWidth + 1 }; });
  log(`N4 canvas keyboard/name/overflow ${name}`, kb);
  await ctx.close();
}
await browser.close();


