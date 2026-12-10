import { createRequire } from 'node:module';const require=createRequire(import.meta.url);
const esbuild=require(process.cwd()+'/node_modules/esbuild');const pw=require(process.cwd()+'/node_modules/playwright');
const bundle=esbuild.buildSync({entryPoints:['src/lib/python-runner.ts'],bundle:true,format:'iife',globalName:'PR',write:false,target:'es2020'}).outputFiles[0].text;
for(const BR of ['chromium','webkit']){const b=await pw[BR].launch();const p=await b.newPage();await p.route('http://a.test/**',r=>r.fulfill({status:200,contentType:'text/html',body:`<!doctype html><script>${bundle}\nwindow.PR=PR;</script>`}));await p.goto('http://a.test/');
for(const [n,c] of [['toplevel-await','import asyncio\nawait asyncio.sleep(0)'],['asyncio.run','import asyncio\nasync def main():\n    print("hi")\nasyncio.run(main())'],['sync-alternative','def main():\n    print("SYNC_OK")\nmain()'],['plain-error','print(1/0)']]){const r=await p.evaluate(c=>PR.runPython(c,{timeoutMs:30000}),c);console.log(BR,n,'ok='+r.ok,JSON.stringify((r.error||r.output||'').trim()).slice(0,420))}
await b.close()}
