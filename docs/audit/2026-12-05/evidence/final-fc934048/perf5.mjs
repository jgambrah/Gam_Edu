// Independent bounded re-run of Gemini's perf-n20 workload (same programs, same python-runner bundle) with
// memory attributed ONLY to the browser process tree launched by this script (descendants of this node PID),
// fixed sampling schedule, readiness-checked standby. Usage: node out/perf5.mjs chromium|webkit
import { createRequire } from 'node:module'; import { execSync } from 'node:child_process'; import fs from 'node:fs';
const require=createRequire(import.meta.url); const esbuild=require(process.cwd()+'/node_modules/esbuild'); const pw=require(process.cwd()+'/node_modules/playwright');
const BR=process.argv[2]||'chromium';
const bundle=esbuild.buildSync({entryPoints:['src/lib/python-runner.ts'],bundle:true,format:'iife',globalName:'PR',write:false,target:'es2020'}).outputFiles[0].text;
const html=`<!doctype html><html><head><meta charset="utf-8"></head><body><script>${bundle}\nwindow.PR=PR;</script></body></html>`;
function treeMB(){ // working set + private bytes of all descendants of this node process
  const ps=`$all=Get-CimInstance Win32_Process|Select-Object ProcessId,ParentProcessId,WorkingSetSize,PrivatePageCount,Name;$set=@{${process.pid}=1};do{$n=$set.Count;foreach($p in $all){if($set.ContainsKey([int]$p.ParentProcessId)){$set[[int]$p.ProcessId]=1}}}while($set.Count -ne $n);$s=$all|Where-Object{$set.ContainsKey([int]$_.ProcessId) -and $_.ProcessId -ne ${process.pid}};'{0}|{1}|{2}' -f (($s|Measure-Object WorkingSetSize -Sum).Sum),(($s|Measure-Object PrivatePageCount -Sum).Sum),$s.Count`;
  try{const [ws,pv,c]=execSync(`powershell -NoProfile -Command "${ps.replace(/"/g,'\\"')}"`,{encoding:'utf8',timeout:20000}).trim().split('|');return {ws:+(ws/1048576).toFixed(1),priv:+(pv/1048576).toFixed(1),procs:+c}}catch(e){return {err:String(e).slice(0,80)}}
}
const stats=a=>{const s=[...a].sort((x,y)=>x-y),n=s.length;return {n,min:s[0],p50:s[Math.floor((n-1)*0.5)],p95:s[Math.min(n-1,Math.ceil(n*0.95)-1)],max:s[n-1]}};
const b=await pw[BR].launch(); const p=await b.newPage();
await p.route('http://perf5.test/**',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html})); await p.goto('http://perf5.test/');
const out={browser:BR+' '+b.version(),memNote:'sum over this script\'s browser process tree only; snapshots, no leak/recovery inference',mem:{}};
out.mem.baseline=treeMB();
await p.evaluate(()=>PR.setStandbyPrewarmEnabled(false)); await p.evaluate(()=>PR.runPython('print("prime")',{timeoutMs:60000})); await p.waitForTimeout(1000);
out.api=await p.evaluate(()=>Object.keys(PR)); out.api_has_prewarm=out.api.includes('prewarmPythonSandbox'); out.api_has_dispose=out.api.includes('disposePythonStandby');
// standby-ready n=20: enable, prewarm, wait until warm (fixed 4.2s like Gemini; also check isPythonStandbyReady if exported)
const sb=[];for(let i=1;i<=20;i++){await p.evaluate(()=>PR.setStandbyPrewarmEnabled(true));await p.waitForTimeout(4200);
 const r=await p.evaluate(async i=>{const t=performance.now();const r=await PR.runPython(`print(${i}*7)`,{timeoutMs:20000});return {ok:r.ok,ms:Math.round(performance.now()-t)}},i);if(!r.ok)throw new Error('standby '+i);sb.push(r.ms)}
out.standby={budget:500,...stats(sb),samples:sb}; out.mem.afterStandby=treeMB();
// standby cleanup: dispose then confirm no standby iframe remains
out.standbyCleanup={iframesBeforeDisable:await p.evaluate(()=>document.querySelectorAll('iframe').length)}; await p.evaluate(()=>PR.setStandbyPrewarmEnabled(false)); await p.waitForTimeout(500); out.standbyCleanup={...out.standbyCleanup,iframesAfterDisable:await p.evaluate(()=>document.querySelectorAll('iframe').length)};
// consecutive n=20 with per-run tree memory
const cs=[],ms=[];for(let i=1;i<=20;i++){const r=await p.evaluate(async i=>{const t=performance.now();const r=await PR.runPython(`print(sum(range(${i}*100)))`,{timeoutMs:20000});return {ok:r.ok,ms:Math.round(performance.now()-t)}},i);if(!r.ok)throw new Error('consec '+i);cs.push(r.ms);ms.push(treeMB())}
out.consecutive={budget:4500,...stats(cs),samples:cs}; out.mem.consecutiveSeries=ms; out.iframesAfterConsecutive=await p.evaluate(()=>document.querySelectorAll('iframe').length);
await p.evaluate(()=>PR.setStandbyPrewarmEnabled(true)); await p.evaluate(()=>PR.runPython('print(1)',{timeoutMs:20000})); out.mem.idle=[];for(const t of [0,10,20,40,60]){if(t)await p.waitForTimeout((t-(out.mem.idle.at(-1)?.t||0))*1000);out.mem.idle.push({t,iframes:await p.evaluate(()=>document.querySelectorAll('iframe').length),...treeMB()})}
// idle B: standby disabled (real cleanup)
await p.evaluate(()=>PR.setStandbyPrewarmEnabled(false)); out.mem.idleDisabled=[];for(const t of [0,10,20,40]){if(t)await p.waitForTimeout((t-(out.mem.idleDisabled.at(-1)?.t||0))*1000);out.mem.idleDisabled.push({t,iframes:await p.evaluate(()=>document.querySelectorAll('iframe').length),...treeMB()})}
// warm-cache fresh startup, standby disabled, n=20
await p.evaluate(()=>PR.setStandbyPrewarmEnabled?.(false)); const wf=[];for(let i=1;i<=20;i++){const r=await p.evaluate(async i=>{const t=performance.now();const r=await PR.runPython(`print("fresh",${i})`,{timeoutMs:20000});return {ok:r.ok,ms:Math.round(performance.now()-t)}},i);if(!r.ok)throw new Error('warm '+i);wf.push(r.ms)}
out.warmFresh={budget:5000,...stats(wf),samples:wf}; out.mem.afterWarm=treeMB();
// second repeated-run block (n=20) to see whether the series plateaus or keeps rising
const ms2=[];for(let i=1;i<=20;i++){await p.evaluate(async i=>PR.runPython(`print(${i})`,{timeoutMs:20000}),i);ms2.push(treeMB().ws)} out.mem.secondBlockWS=ms2;
await p.evaluate(()=>PR.setStandbyPrewarmEnabled(false)); await p.waitForTimeout(30000); out.mem.final30s=treeMB();
await b.close(); fs.writeFileSync(`out/perf5.${BR}.json`,JSON.stringify(out,null,1)); console.log(JSON.stringify({standby:out.standby,consecutive:out.consecutive,warm:out.warmFresh,cleanup:out.standbyCleanup,iframes:out.iframesAfterConsecutive,mem:{b:out.mem.baseline,s:out.mem.afterStandby,c1:ms[0],c20:ms[19],idle:out.mem.idle,idleDis:out.mem.idleDisabled,w:out.mem.afterWarm,b2:[ms2[0],ms2[19]],f:out.mem.final30s}}));
