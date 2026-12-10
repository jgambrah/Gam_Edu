import { createRequire } from 'node:module'; import fs from 'node:fs';const require=createRequire(import.meta.url);
const esbuild=require(process.cwd()+'/node_modules/esbuild');const pw=require(process.cwd()+'/node_modules/playwright');const BR=process.argv[2];
const bundle=esbuild.buildSync({entryPoints:['src/lib/python-runner.ts'],bundle:true,format:'iife',globalName:'PR',write:false,target:'es2020'}).outputFiles[0].text;
const b=await pw[BR].launch();const p=await b.newPage();await p.route('http://sb.test/**',r=>r.fulfill({status:200,contentType:'text/html',body:`<!doctype html><script>${bundle}\nwindow.PR=PR;</script>`}));await p.goto('http://sb.test/');
await p.evaluate(()=>PR.runPython('print(0)',{timeoutMs:60000}));const s=[],ready=[];
for(let i=1;i<=20;i++){// wait until standby iframe exists AND a further fixed 4.2 s (Gemini's window), record whether an iframe existed
 await p.waitForTimeout(4200);ready.push(await p.evaluate(()=>document.querySelectorAll('iframe').length));
 s.push(await p.evaluate(async i=>{const t=performance.now();await PR.runPython(`print(${i}*7)`,{timeoutMs:20000});return Math.round(performance.now()-t)},i))}
const so=[...s].sort((a,b)=>a-b);const r={browser:BR+' '+b.version(),samples:s,iframePresentBeforeRun:ready,p50:so[9],p95:so[18],max:so[19]};await b.close();fs.writeFileSync(`out/sb5.${BR}.json`,JSON.stringify(r));console.log(JSON.stringify(r));
