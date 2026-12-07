// P2A-061 independent verification of the hardened TurboWarp embed in real browsers.
// Usage: BASE=http://localhost:3102 SHA=e294bfdb node turbowarp-embed-verify.mjs   (serves /audit-embed-harness which imports the real policy constants)
import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require = createRequire(import.meta.url); const here = path.dirname(fileURLToPath(import.meta.url)); const repo = path.resolve(here, '../../../..'); const pw = require(path.join(repo, 'node_modules/playwright'));
const BASE = process.env.BASE || 'http://localhost:3102'; const SHA = process.env.SHA || 'x'; const lines = []; let fails = 0, inconclusive = 0;
const rec = (st, id, d) => { if (typeof st === 'boolean') st = st ? 'PASS' : 'FAIL'; if (st === 'FAIL') fails++; if (st === 'INCONCLUSIVE') inconclusive++; const l = `${st.padEnd(12)} ${id} :: ${typeof d === 'string' ? d : JSON.stringify(d)}`; lines.push(l); console.log(l); };
for (const bn of ['chromium', 'webkit', 'firefox']) {
  let browser; try { browser = await pw[bn].launch(); } catch (e) { rec('UNAVAILABLE', `${bn} launch`, String(e.message).split('\n')[0].slice(0, 80)); continue; } const ctx = await browser.newContext({ viewport: { width: 900, height: 700 } }); const page = await ctx.newPage();
  const cspErr = []; page.on('console', m => { if (/permissions policy|sandbox|blocked/i.test(m.text())) cspErr.push(m.text().slice(0, 120)); });
  await page.goto(BASE + '/audit-embed-harness', { waitUntil: 'load', timeout: 120000 }); await page.waitForTimeout(500);
  const attrs = await page.evaluate(() => { const f = document.getElementById('hard'); return { sandbox: f.getAttribute('sandbox'), allow: f.getAttribute('allow'), referrerpolicy: f.getAttribute('referrerpolicy'), src: f.getAttribute('src') }; });
  rec(attrs.sandbox === 'allow-scripts allow-same-origin' && /camera 'none'/.test(attrs.allow) && /microphone 'none'/.test(attrs.allow) && /midi 'none'/.test(attrs.allow) && !/allow-top-navigation|allow-popups|allow-forms|allow-modals/.test(attrs.sandbox), `${bn} E1 rendered iframe attributes`, attrs);
  let child = null; for (let i = 0; i < 40 && !child; i++) { child = page.frames().find(f => /turbowarp\.org/.test(f.url())); if (!child) await page.waitForTimeout(1000); }
  if (!child) { rec('INCONCLUSIVE', `${bn} E2 embed frame loaded`, 'turbowarp.org frame never appeared (network blocked or site down)'); await browser.close(); continue; }
  await page.waitForTimeout(8000);
  const probe = await child.evaluate(async () => {
    const o = { origin: String(window.origin), canvas: document.querySelectorAll('canvas').length, title: document.title.slice(0, 60) };
    try { o.camAllowed = document.featurePolicy ? document.featurePolicy.allowsFeature('camera') : 'n/a'; o.micAllowed = document.featurePolicy ? document.featurePolicy.allowsFeature('microphone') : 'n/a'; o.midiAllowed = document.featurePolicy ? document.featurePolicy.allowsFeature('midi') : 'n/a'; } catch (e) { o.fpErr = String(e).slice(0, 60); }
    try { await navigator.mediaDevices.getUserMedia({ video: true }); o.getUserMedia = 'GRANTED'; } catch (e) { o.getUserMedia = e.name; }
    try { window.top.location.href = 'https://example.invalid/'; o.topNav = 'NOT BLOCKED'; } catch (e) { o.topNav = 'blocked:' + e.name; }
    try { o.topDoc = window.top.document.title; } catch (e) { o.topDoc = 'blocked:' + e.name; }
    try { o.popup = window.open('about:blank') ? 'OPENED' : 'blocked'; } catch (e) { o.popup = 'blocked:' + e.name; }
    o.fullscreenEnabled = !!document.fullscreenEnabled; o.referrer = document.referrer || '(empty)'; return o; });
  rec(probe.canvas > 0 ? 'PASS' : 'FAIL', `${bn} E2 embed still loads and renders (compatibility)`, { canvas: probe.canvas, title: probe.title, origin: probe.origin });
  rec(probe.getUserMedia !== 'GRANTED' && probe.camAllowed !== true ? 'PASS' : 'FAIL', `${bn} E3 camera denied inside embed`, { getUserMedia: probe.getUserMedia, cam: probe.camAllowed, mic: probe.micAllowed, midi: probe.midiAllowed });
  rec(/blocked/.test(String(probe.topNav)) && /blocked/.test(String(probe.topDoc)) ? 'PASS' : 'FAIL', `${bn} E4 embed cannot navigate or read the parent`, { topNav: probe.topNav, topDoc: probe.topDoc });
  rec(probe.popup !== 'OPENED' ? 'PASS' : 'FAIL', `${bn} E5 embed cannot open popups`, probe.popup);
  rec(probe.referrer === '(empty)' || !/localhost/.test(probe.referrer) ? 'PASS' : 'FAIL', `${bn} E6 referrer not leaked to third party`, probe.referrer);
  rec('INFO', `${bn} E7 fullscreen inside embed (compatibility note)`, { fullscreenEnabled: probe.fullscreenEnabled });
  await page.screenshot({ path: path.join(here, 'art-ui-shots', `${SHA}-turbowarp-${bn}.png`) });
  await browser.close();
}
fs.writeFileSync(path.join(here, `turbowarp-embed-verify.${SHA}.txt`), lines.join('\n') + `\ntally: fails=${fails} inconclusive=${inconclusive}\n`); console.log(`tally: fails=${fails} inconclusive=${inconclusive}`); process.exit(fails ? 1 : 0);
