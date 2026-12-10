// P2A-120 rendered check (f347bdb4): after ONE wrong attempt, does the concept panel disclose the key or explanation?
import { createRequire } from 'node:module'; const require=createRequire(import.meta.url);
const pw=require(process.cwd()+'/node_modules/playwright'); const P=require('../docs/art-studio-phase-a-package.json').projects;
const b=await pw.chromium.launch();const p=await b.newPage({viewport:{width:1280,height:1000}});
await p.goto('http://localhost:3113/audit-art-harness',{waitUntil:'networkidle',timeout:180000});await p.getByText('Quick Concept Check').first().waitFor({timeout:180000});
const box=()=>p.locator('[data-conceptual-status]').first();const out=[];
const esc=s=>s.replace(/[.*+?^${}()|[\]\\]/g,'\\$&');
for(const [i,pr] of P.entries()){
 if(i>0){await p.getByRole('button',{name:new RegExp(esc(pr.title))}).first().click();await p.waitForTimeout(500)}
 for(const mode of ['primary','reassessment']){
  const c=mode==='primary'?pr.conceptualCheck:pr.reassessmentCheck;
  if(mode==='reassessment'){ // reach reassessment: second wrong on primary then Try Fresh
   const w2=[0,1,2,3].find(k=>k!==c.correctIndex&&k!==pr.conceptualCheck.__w1);}
  const wrong=[0,1,2,3].find(k=>k!==c.correctIndex);
  const before=await box().innerText();
  await box().locator('input[type=radio]').nth(wrong).check();await box().getByRole('button',{name:'Check Answer'}).click();await p.waitForTimeout(300);
  const txt=await box().innerText();const status=await box().getAttribute('data-conceptual-status');
  const extra=txt.replace(before,'').trim();
  const fb=txt.split('\n').filter(l=>!before.includes(l)).join(' | ');
  const explShown=txt.includes(c.explanation.slice(0,40));const enabled=await box().locator('input[type=radio]').nth(c.correctIndex).isEnabled();
  out.push({project:'P'+(i+1),mode,status,newText:fb,explanationShown:explShown,correctOptionStillSelectable:enabled,wrongOptionMarked:/✗|incorrect|wrong/i.test(fb)});
  if(mode==='primary'){ // second wrong to move to reassessment
   const wrong2=[0,1,2,3].find(k=>k!==c.correctIndex&&k!==wrong);await box().locator('input[type=radio]').nth(wrong2).check();await box().getByRole('button',{name:'Check Answer'}).click();await p.waitForTimeout(300);
   await box().getByRole('button',{name:'Try Fresh Concept Check'}).click();await p.waitForTimeout(300);}
 }}
for(const o of out)console.log(JSON.stringify(o));require('fs').writeFileSync('out/ui9.json',JSON.stringify(out,null,1));await b.close();
