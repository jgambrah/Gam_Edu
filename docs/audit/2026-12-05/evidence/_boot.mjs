import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url); const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const esbuild=require(path.join(repo,'node_modules/esbuild')); const pw=require(path.join(repo,'node_modules/playwright'));
const bundle=esbuild.buildSync({entryPoints:[process.env.PR_SRC],bundle:true,format:'iife',globalName:'PR',write:false,target:'es2020'}).outputFiles[0].text;
const html=`<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>`;
const b=await pw.chromium.launch(); const p=await (await b.newContext()).newPage(); p.on('console',m=>console.log('console:',m.text().slice(0,160)));
p.on('requestfailed',r=>console.log('reqfail',r.url().slice(0,90),r.failure()?.errorText));
await p.route('http://harness.test/**',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html})); await p.goto('http://harness.test/');
const t0=Date.now(); const r=await p.evaluate(()=>PR.runPython('print(6*7)',{timeoutMs:8000})); console.log(JSON.stringify(r),Date.now()-t0,'ms'); await b.close();
