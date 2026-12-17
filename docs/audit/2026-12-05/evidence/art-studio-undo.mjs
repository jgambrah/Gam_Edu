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
const lines = async page => (await page.locator('pre').first().innerText()).split('\n').filter(l => /t\.(forward|left|right|backward)/.test(l)).length;
{
  const { ctx, page } = await open();
  await projectButtons(page).filter({ hasText: 'Square Garden' }).click();
  await page.getByRole('button', { name: 'Clear blocks' }).click();
  await page.getByRole('button', { name: /Repeat Loop/ }).first().click();
  await page.getByRole('button', { name: 'Add Forward inside Repeat' }).first().click();
  await page.getByRole('button', { name: /Add Turn Right inside Repeat/ }).first().click();
  await page.getByRole('button', { name: 'Add Forward inside Repeat' }).first().click();
  await T('U0 drawing commands in preview after 3 nested adds', () => lines(page));
  await T('U1 Undo once -> commands', async () => { await page.getByRole('button', { name: /^Undo/ }).click(); return lines(page); });
  await T('U2 Undo again -> commands', async () => { await page.getByRole('button', { name: /^Undo/ }).click(); return lines(page); });
  await T('U3 Redo once -> commands', async () => { await page.getByRole('button', { name: /^Redo/ }).click(); return lines(page); });
  await T('U4 Redo again -> commands (expect 3)', async () => { await page.getByRole('button', { name: /^Redo/ }).click(); return lines(page); });
  await T('U5 new edit after undo clears redo stack (Redo disabled?)', async () => { await page.getByRole('button', { name: /^Undo/ }).click(); await page.getByRole('button', { name: /Add Turn Right inside Repeat/ }).first().click(); return { redoDisabled: await page.getByRole('button', { name: /^Redo/ }).isDisabled(), commands: await lines(page) }; });
  await T('U6 delete a nested child then Undo -> commands', async () => { const a = await lines(page); await page.getByRole('button', { name: /^Delete block/ }).last().click(); const b = await lines(page); await page.getByRole('button', { name: /^Undo/ }).click(); return { before: a, afterDelete: b, afterUndo: await lines(page) }; });
  await T('U7 Undo/Redo accessible names + min size', async () => { const u = page.getByRole('button', { name: /^Undo/ }); const bb = await u.boundingBox(); return { w: Math.round(bb.width), h: Math.round(bb.height) }; });
  await ctx.close();
}
await browser.close();
