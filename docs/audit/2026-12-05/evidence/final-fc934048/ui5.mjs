import { createRequire } from 'node:module'; const require=createRequire(import.meta.url);
const pw=require(process.cwd()+'/node_modules/playwright');
const b=await pw.chromium.launch();
async function page(w,h,mob){const ctx=await b.newContext({viewport:{width:w,height:h},isMobile:mob,hasTouch:mob});const p=await ctx.newPage();await p.goto('http://localhost:3111/audit-art-harness',{waitUntil:'networkidle',timeout:180000});await p.getByText('Quick Concept Check').first().waitFor({timeout:180000});return p}
const box=p=>p.locator('[data-conceptual-status]').first();
const st=async(p,l)=>{const bx=box(p);const o={status:await bx.getAttribute('data-conceptual-status'),mode:await bx.getAttribute('data-concept-mode'),hist:await bx.getAttribute('data-concept-assisted-history'),text:(await bx.innerText()).replace(/\n+/g,' | ').slice(0,260)};console.log(l,JSON.stringify(o));return o};
const ans=async(p,n)=>{await box(p).locator('input[type=radio]').nth(n).check();await box(p).getByRole('button',{name:'Check Answer'}).click();await p.waitForTimeout(400)};
const proj=async(p,re)=>{await p.getByRole('button',{name:re}).first().click();await p.waitForTimeout(600)};
// A: two wrong, explanation shown, switch project and back, answer correctly
let p=await page(1280,1000,false);
await ans(p,0);await ans(p,1);await st(p,'A1 after 2 wrong');
await proj(p,/Two-Colour Triangle Pennant/);await proj(p,/Square Garden Path/);await st(p,'A2 after switch away and back');
await ans(p,2);const a3=await st(p,'A3 correct after seeing explanation');
await box(p).screenshot({path:'out/ui5_A_switch_bypass.png'});
// A': first-try guess: 2nd-try correct counted mastered?
await p.reload({waitUntil:'networkidle'});await p.getByText('Quick Concept Check').first().waitFor({timeout:180000});
await ans(p,0);await ans(p,2);await st(p,'A4 wrong then correct on 2nd try');
// B: wrong,wrong -> Try Fresh -> correct
await p.reload({waitUntil:'networkidle'});await p.getByText('Quick Concept Check').first().waitFor({timeout:180000});
await ans(p,0);await ans(p,1);await box(p).getByRole('button',{name:'Try Fresh Concept Check'}).click();await p.waitForTimeout(400);await st(p,'B1 fresh loaded');
await ans(p,0);await st(p,'B2 fresh correct');await box(p).screenshot({path:'out/ui5_B_fresh_mastered.png'});
await proj(p,/Two-Colour Triangle Pennant/);await proj(p,/Square Garden Path/);await st(p,'B3 after switch away and back');
// C: fresh wrong twice -> review -> correct
await p.reload({waitUntil:'networkidle'});await p.getByText('Quick Concept Check').first().waitFor({timeout:180000});
await ans(p,0);await ans(p,1);await box(p).getByRole('button',{name:'Try Fresh Concept Check'}).click();await p.waitForTimeout(400);
await ans(p,1);await ans(p,2);await st(p,'C1 fresh 2 wrong');
console.log('C buttons',await box(p).locator('button').allInnerTexts());
await box(p).getByRole('button',{name:'Review & Try Again'}).click();await p.waitForTimeout(400);await ans(p,0);await st(p,'C2 after review correct');
// mobile 375 fresh mastered
const m=await page(375,812,true);await ans(m,0);await ans(m,1);await box(m).getByRole('button',{name:'Try Fresh Concept Check'}).click();await m.waitForTimeout(400);await ans(m,0);await st(m,'M fresh correct');
console.log('mobile scrollWidth',await m.evaluate(()=>document.documentElement.scrollWidth));
await box(m).scrollIntoViewIfNeeded();await m.screenshot({path:'out/ui5_mobile_fresh_mastered.png'});
await b.close();
