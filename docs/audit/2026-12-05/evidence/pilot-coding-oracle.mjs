import { createRequire } from 'node:module'; import path from 'node:path'; import fs from 'node:fs'; import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url); const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const esbuild=require(path.join(repo,'node_modules/esbuild')); const pw=require(path.join(repo,'node_modules/playwright'));
const X=process.env.SRC_ROOT; const br=process.argv[2]==='webkit'?'webkit':'chromium';
const entry=path.join(process.env.TMPDIR_ENTRY,'pilot-entry.ts');
fs.writeFileSync(entry,`export * from ${JSON.stringify(X.replace(/\\/g,'/')+'/lib/python-runner.ts')};\nexport { CODING_PLATFORM_PILOT_CHALLENGES } from ${JSON.stringify(X.replace(/\\/g,'/')+'/lib/coding-platform/pilot-challenges.ts')};\nexport { runPseudocode } from ${JSON.stringify(X.replace(/\\/g,'/')+'/lib/pseudocode-runner.ts')};`);
const bundle=esbuild.buildSync({entryPoints:[entry],bundle:true,format:'iife',globalName:'PR',write:false,target:'es2020',absWorkingDir:repo,nodePaths:[path.join(repo,'node_modules')]}).outputFiles[0].text;
const html=`<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>`;
const b=await pw[br].launch(); const p=await (await b.newContext()).newPage();
await p.route('http://harness.test/**',r=>r.fulfill({status:200,contentType:'text/html; charset=utf-8',body:html})); await p.goto('http://harness.test/');
console.log('browser',br,b.version());
const mut={
 'code-primary-canteen-receipt':[['starter(+)',null],['price*qty+1','price = int(input())\nqty = int(input())\nprint("Total:", price*qty+1)\n'],['hard-coded 24','print("Total: 24")\n'],['price*price','price = int(input())\nqty = int(input())\nprint("Total:", price*price)\n'],['qty*qty','price = int(input())\nqty = int(input())\nprint("Total:", qty*qty)\n']],
 'code-jhs-grade-classifier':[['starter(>80)',null],['score>50 (boundary 50 bug)','score = int(input())\nif score >= 80:\n    print("Distinction")\nelif score > 50:\n    print("Pass")\nelse:\n    print("Retry")\n'],['score>=79','score = int(input())\nif score >= 79:\n    print("Distinction")\nelif score >= 50:\n    print("Pass")\nelse:\n    print("Retry")\n'],['hard-coded Pass','print("Pass")\n'],['pass threshold 40','score = int(input())\nif score >= 80:\n    print("Distinction")\nelif score >= 40:\n    print("Pass")\nelse:\n    print("Retry")\n']],
 'code-advanced-bounded-accumulator':[['starter(range n)',null],['odd numbers','n = int(input())\nt=0\nfor i in range(1,n+1):\n    if i%2==1:\n        t+=i\nprint(t)\n'],['sum all','n = int(input())\nprint(sum(range(1,n+1)))\n'],['hard-coded 12','print(12)\n'],['range(2,n+1) with %2','n = int(input())\nt=0\nfor i in range(2,n+1):\n    if i%2==0:\n        t+=i\nprint(t)\n']]};
const chs=await p.evaluate(()=>PR.CODING_PLATFORM_PILOT_CHALLENGES);
const norm=s=>s.replace(/\r/g,'').trim();
for(const ch of chs){
  const runAll=async(code,lang)=>{ let pass=0,res=[]; for(const t of ch.publicTests){ const r= lang==='py' ? await p.evaluate(async([c,t])=>PR.runPython(c,{stdin:t.stdin,strictInput:true,timeoutMs:15000}),[code,t]) : await p.evaluate(([c,t])=>{const r=PR.runPseudocode(c,t.stdin); return {ok:!r.error,output:Array.isArray(r.output)?r.output.join('\n'):String(r.output),error:r.error}},[code,t]); const ok=r.ok&&norm(r.output)===t.expectedStdout; if(ok)pass++; res.push(ok?'P':('F:'+JSON.stringify((r.output||'').slice(0,40))+(r.error?' err='+String(r.error).slice(0,50):''))); } return {pass,total:ch.publicTests.length,res}; };
  const sol=await runAll(ch.pythonSolution,'py'); const st=await runAll(ch.pythonStarter,'py');
  console.log(`[${ch.id}] python solution ${sol.pass}/${sol.total} ${sol.res.join(' ')} | starter ${st.pass}/${st.total}`);
  const psol=await runAll(ch.pseudocodeSolution,'ps'); const pst=await runAll(ch.pseudocodeStarter,'ps');
  console.log(`[${ch.id}] pseudocode solution ${psol.pass}/${psol.total} ${psol.res.join(' ')} | starter ${pst.pass}/${pst.total}`);
  for(const [name,code] of mut[ch.id]){ if(!code)continue; const m=await runAll(code,'py'); console.log(`   mutant "${name}": ${m.pass}/${m.total} ${m.pass===m.total?'<<< ACCEPTED BY PUBLIC TESTS (false accept)':''}`); }
}
await b.close();

