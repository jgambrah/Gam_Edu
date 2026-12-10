// Rendered D14b verification for f347bdb4 (Chromium). Usage: node out/ui8.mjs
import { createRequire } from 'node:module'; const require=createRequire(import.meta.url);
const pw=require(process.cwd()+'/node_modules/playwright');
const b=await pw.chromium.launch(); const URL='http://localhost:3112/audit-art-harness';
const log=[];const L=(...a)=>{const s=a.join(' ');log.push(s);console.log(s)};
async function page(w=1280,h=1000,mob=false){const ctx=await b.newContext({viewport:{width:w,height:h},isMobile:mob,hasTouch:mob});const p=await ctx.newPage();p.on('pageerror',e=>L('PAGEERR',e.message.slice(0,120)));await p.goto(URL,{waitUntil:'networkidle',timeout:180000});await p.getByText('Quick Concept Check').first().waitFor({timeout:180000});return p}
const box=p=>p.locator('[data-conceptual-status]').first();
const st=async(p,l)=>{const bx=box(p);const tier=p.locator('[data-completion-tier]').first();const tr=p.locator('[data-transfer-status]').first();
 const o={status:await bx.getAttribute('data-conceptual-status'),mode:await bx.getAttribute('data-concept-mode'),primaryAssisted:await bx.getAttribute('data-concept-assisted-history'),indep:await bx.getAttribute('data-independent-mastery'),
 badge:(await bx.locator('span').first().innerText()),radiosDisabled:await bx.locator('input[type=radio]').first().isDisabled(),explanationShown:(await bx.innerText()).length,
 tier:await tier.getAttribute('data-completion-tier'),tierText:await tier.innerText(),transfer:await tr.getAttribute('data-transfer-status'),
 indepBadge:await p.locator('span[data-independent-mastery="true"]').count(),anyIndepText:(await p.locator('main').innerText()).match(/Independent Mastery!?/g)?.length||0,
 buttons:(await bx.locator('button').allInnerTexts()).join('/')};L(l,JSON.stringify(o));return o};
const ans=async(p,n)=>{await box(p).locator('input[type=radio]').nth(n).check();await box(p).getByRole('button',{name:'Check Answer'}).click();await p.waitForTimeout(300)};
const proj=async(p,re)=>{await p.getByRole('button',{name:re}).first().click();await p.waitForTimeout(500)};
const setRepeat=async(p,v)=>{const i=p.locator('[aria-label="Repeat count for block 3"]').first();await i.fill(String(v));await i.press('Tab');await p.waitForTimeout(200)};
const run=async p=>{await p.getByRole('button',{name:'Run',exact:true}).click();await p.waitForTimeout(2500)};
const btn=async(p,name)=>{await p.getByRole('button',{name}).first().click();await p.waitForTimeout(400)};
const P1=/Square Garden Path/, P2=/Two-Colour Triangle Pennant/;
// S1 two wrong then immediate switch and back
let p=await page();
await ans(p,0);await ans(p,1);await st(p,'S1a P1 after 2 wrong');
await proj(p,P2);await st(p,'S1b on P2 (fresh project state)');await proj(p,P1);const s1=await st(p,'S1c back on P1');
await p.screenshot({path:'out/ui8_S1_switch_preserved.png',fullPage:false});
// S2 review & try again -> correct = assisted review
await btn(p,'Review & Try Again');await ans(p,2);await st(p,'S2 after Review & Try Again + correct');
// S3 guided construction
await setRepeat(p,4);await run(p);await st(p,'S3 main construction passed (no hint)');
// S4 Restore Starter preserves concept state
await btn(p,'Restore Starter');await st(p,'S4 after Restore Starter');
// S5 fresh reassessment, exhaust
await btn(p,'Try Fresh Concept Check');await st(p,'S5a fresh loaded');await ans(p,1);await ans(p,2);await st(p,'S5b reassessment exhausted');
await proj(p,P2);await proj(p,P1);await st(p,'S5c after switch (reassessment exhausted)');
await btn(p,'Review & Try Again');await ans(p,0);await st(p,'S5d reassessment after review correct');
// S6 transfer
await btn(p,/Try Bonus Challenge/);await setRepeat(p,2);await run(p);await st(p,'S6a transfer completed (concept not independent)');
await btn(p,'Back to Guided Project');await st(p,'S6b back to guided');
await proj(p,P2);await proj(p,P1);await st(p,'S6c after switch');
// S7 legit full path: primary correct first try + transfer
p=await page();await ans(p,2);await st(p,'S7a primary correct first try');
await setRepeat(p,4);await run(p);await st(p,'S7b main construction');
await btn(p,/Try Bonus Challenge/);await setRepeat(p,2);await run(p);const s7=await st(p,'S7c transfer done');
await p.screenshot({path:'out/ui8_S7_independent_mastery.png'});
await btn(p,'Back to Guided Project');await proj(p,P2);await proj(p,P1);await st(p,'S7d after switch away/back');
// S8 recovery path: wrong x2 -> fresh correct -> transfer
p=await page();await ans(p,0);await ans(p,1);await btn(p,'Try Fresh Concept Check');await ans(p,0);await st(p,'S8a fresh correct first try');
await btn(p,/Try Bonus Challenge/);await setRepeat(p,2);await run(p);await st(p,'S8b transfer done after reassessment');
// S9 second-try correct on primary
p=await page();await ans(p,0);await ans(p,2);await st(p,'S9 wrong then correct (2nd try)');
// S10 hint 3 on main
p=await page();await btn(p,/Show Hint/);await btn(p,/Next Hint/);await btn(p,/Next Hint/);await setRepeat(p,4);await run(p);await st(p,'S10a main after Hint 3');
await ans(p,2);await btn(p,/Try Bonus Challenge/);await setRepeat(p,2);await run(p);await st(p,'S10b Hint3 main + concept + transfer');
// S11 mobile 360
const m=await page(360,640,true);await ans(m,0);await ans(m,1);await btn(m,'Try Fresh Concept Check');await ans(m,0);await st(m,'S11 mobile reassessment passed');
L('mobile scrollWidth',await m.evaluate(()=>document.documentElement.scrollWidth));await box(m).scrollIntoViewIfNeeded();await m.screenshot({path:'out/ui8_S11_mobile360.png'});
require('fs').writeFileSync('out/ui8.log.txt',log.join('\n'));await b.close();
