import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url); const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const esbuild=require(path.join(repo,'node_modules/esbuild')); const pw=require(path.join(repo,'node_modules/playwright'));
const br=process.argv[2]==='webkit'?'webkit':'chromium';
const bundle=esbuild.buildSync({entryPoints:[process.env.PR_SRC],bundle:true,format:'iife',globalName:'PR',write:false,target:'es2020'}).outputFiles[0].text;
const html=`<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>`;
const b=await pw[br].launch(); const p=await (await b.newContext()).newPage();
await p.route('http://harness.test/**',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html})); await p.goto('http://harness.test/');
const res=await p.evaluate(async()=>{ const settled=[]; const ps=[]; for(let i=0;i<25;i++){ ps.push(PR.runPython('print('+i+')',{timeoutMs:3000}).then(r=>{settled.push({i,err:r.error||null})})); }
 await new Promise(r=>setTimeout(r,300)); const rejectedNow=settled.filter(s=>/Too many/.test(s.err||'')).map(s=>s.i); PR.stopPython(); await Promise.all(ps);
 return {rejectedImmediately:rejectedNow, countRejected:rejectedNow.length, totalSettled:settled.length, stopMsgs:[...new Set(settled.filter(s=>!/Too many/.test(s.err||'')).map(s=>s.err))]}; });
console.log(br, JSON.stringify(res)); await b.close();
