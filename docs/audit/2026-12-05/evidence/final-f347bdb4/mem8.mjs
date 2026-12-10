// Corrected, reproducible bounded memory benchmark (f347bdb4 python-runner.ts). Supported lifecycle API only:
// setStandbyPrewarmEnabled(bool), runPython. Memory boundary: working set + private bytes of the browser process tree
// launched by this script (descendants of this node PID). Usage: node out/mem8.mjs chromium|webkit
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import fs from 'node:fs';
const require=createRequire(import.meta.url); const esbuild=require(process.cwd()+'/node_modules/esbuild'); const pw=require(process.cwd()+'/node_modules/playwright');
const BR=process.argv[2]||'chromium', N=+(process.argv[3]||100);
const bundle=esbuild.buildSync({entryPoints:['src/lib/python-runner.ts'],bundle:true,format:'iife',globalName:'PR',write:false,target:'es2020'}).outputFiles[0].text;
function treeMB(){const ps=`$all=Get-CimInstance Win32_Process|Select-Object ProcessId,ParentProcessId,WorkingSetSize,PrivatePageCount;$set=@{${process.pid}=1};do{$n=$set.Count;foreach($p in $all){if($set.ContainsKey([int]$p.ParentProcessId)){$set[[int]$p.ProcessId]=1}}}while($set.Count -ne $n);$s=$all|Where-Object{$set.ContainsKey([int]$_.ProcessId) -and $_.ProcessId -ne ${process.pid}};'{0}|{1}|{2}' -f (($s|Measure-Object WorkingSetSize -Sum).Sum),(($s|Measure-Object PrivatePageCount -Sum).Sum),$s.Count`;
 try{const [ws,pv,c]=execSync(`powershell -NoProfile -Command "${ps.replace(/"/g,'\\"')}"`,{encoding:'utf8',timeout:30000}).trim().split('|');return {ws:+(ws/1048576).toFixed(1),priv:+(pv/1048576).toFixed(1),procs:+c}}catch(e){return {err:String(e).slice(0,60)}}}
const b=await pw[BR].launch();const p=await b.newPage();
await p.route('http://mem8.test/**',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:`<!doctype html><meta charset="utf-8"><script>${bundle}\nwindow.PR=PR;</script>`}));await p.goto('http://mem8.test/');
const out={browser:BR+' '+b.version(),sha:'f347bdb4',n:N,boundary:'browser process tree of this script',snap:[],runMs:[]};
const ifr=()=>p.evaluate(()=>document.querySelectorAll('iframe').length);
out.baselineNoPyodide=treeMB();
await p.evaluate(()=>PR.setStandbyPrewarmEnabled(false));
for(let i=1;i<=N;i++){const r=await p.evaluate(async i=>{const t=performance.now();const r=await PR.runPython(`s=0\nfor k in range(${i}*100):\n    s+=k\nprint(s)`,{timeoutMs:30000});return {ok:r.ok,ms:Math.round(performance.now()-t)}},i);
 if(!r.ok){out.abort='run '+i+' failed';break} out.runMs.push(r.ms);
 if(i===1||i%10===0){out.snap.push({run:i,iframes:await ifr(),...treeMB()})}}
out.idleStandbyOff=[];let t0=Date.now();for(const t of [0,15,30,60]){await p.waitForTimeout(Math.max(0,t*1000-(Date.now()-t0)));out.idleStandbyOff.push({t,iframes:await ifr(),...treeMB()})}
// standby lifecycle: enable, one run -> standby prepared, observe through TTL (300 s) expiry
await p.evaluate(()=>PR.setStandbyPrewarmEnabled(true));await p.evaluate(()=>PR.runPython('print(1)',{timeoutMs:30000}));
out.standbyLifecycle=[];t0=Date.now();for(const t of [0,10,60,180,290,320,345]){await p.waitForTimeout(Math.max(0,t*1000-(Date.now()-t0)));out.standbyLifecycle.push({t,iframes:await ifr(),...treeMB()})}
await b.close();fs.writeFileSync(`out/mem8.${BR}.json`,JSON.stringify(out,null,1));
const s=[...out.runMs].sort((a,b)=>a-b);console.log(BR,'runs',out.runMs.length,'p50',s[Math.floor(s.length/2)],'p95',s[Math.ceil(s.length*0.95)-1],'| ws',out.snap.map(x=>x.run+':'+x.ws).join(' '),'| idleOff',out.idleStandbyOff.map(x=>x.t+':'+x.ws+'/'+x.iframes).join(' '),'| standby',out.standbyLifecycle.map(x=>x.t+':'+x.ws+'/'+x.iframes).join(' '));
