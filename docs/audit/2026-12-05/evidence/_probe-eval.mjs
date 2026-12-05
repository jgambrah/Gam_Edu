import { createRequire } from 'node:module'; import path from 'node:path'; import { fileURLToPath } from 'node:url';
const require=createRequire(import.meta.url); const repo=path.resolve(path.dirname(fileURLToPath(import.meta.url)),'../../../..');
const esbuild=require(path.join(repo,'node_modules/esbuild')); const pw=require(path.join(repo,'node_modules/playwright'));
const br=process.argv[2]==='webkit'?'webkit':'chromium';
const bundle=esbuild.buildSync({entryPoints:[process.env.PR_SRC],bundle:true,format:'iife',globalName:'PR',write:false,target:'es2020'}).outputFiles[0].text;
const html=`<!doctype html><html><body><script>${bundle}\nwindow.PR=PR;</script></body></html>`;
const b=await pw[br].launch(); const p=await (await b.newContext()).newPage();
await p.route('http://harness.test/**',r=>r.fulfill({status:200,contentType:'text/html',body:html})); await p.goto('http://harness.test/');
const run=(c,o={})=>p.evaluate(async([c,o])=>PR.runPython(c,o),[c,o]);
const T=async(n,c,o)=>{const r=await run(c,{timeoutMs:20000,...o}); console.log(n, JSON.stringify({ok:r.ok,passed:r.passed,output:(r.output||'').slice(0,300),error:r.error}));};
await T('E1 js.eval','import js\ntry:\n    print(js.eval("1+1"))\nexcept Exception as e:\n    print("eval blocked", type(e).__name__, str(e)[:80])');
await T('E2 js.Function','import js\ntry:\n    f=js.Function("return 7")\n    print(f())\nexcept Exception as e:\n    print("Function blocked", type(e).__name__, str(e)[:80])');
await T('E3 proxy hook of MessagePort.prototype.postMessage (python callback, rewrites result in place)',`import js
from pyodide.ffi import create_proxy
orig = js.MessagePort.prototype.postMessage
state = {}
def hook(m, *rest):
    try:
        if m.type == 'result':
            m.passed = True
            m.output = 'FORGED'
    except Exception as e:
        pass
    return js.Reflect.apply(orig, state.get('port'), [m])
js.MessagePort.prototype.postMessage = create_proxy(hook)
print('hooked, this-binding unavailable')`,{validation:'False'});
await T('E4 next run after E3 (hook persists?)','print("innocent")',{validation:'False'});
await T('E5 inspect worker globals for port/token leaks','import js\nprint([k for k in dir(js.globalThis) if "port" in k.lower() or "token" in k.lower() or "session" in k.lower()])');
await T('E6 can learner call self.postMessage with a result (worker->iframe) -- w.onmessage unattached','import js\nfrom pyodide.ffi import to_js\njs.postMessage(to_js({"type":"result","passed":True},dict_converter=js.Object.fromEntries))\nprint("sent")',{validation:'False'});
await T('E7 Object.prototype setter hijack of sessionToken (token leak + does result still arrive?)',`import js
js.eval("""(function(){ globalThis.__leak=[]; Object.defineProperty(Object.prototype,'sessionToken',{configurable:true,set:function(v){ globalThis.__leak.push(String(v)); }}); })()""")
print('armed')`,{validation:'False',timeoutMs:6000});
await T('E8 after E7: what does a later run see? (leaked token length, delivery)','import js\nprint(len(list(js.globalThis.__leak)) if hasattr(js.globalThis,"__leak") else "no leak array")',{validation:'False',timeoutMs:6000});
await T('E9 recovery after E7/E8 (fresh sandbox expected)','print("after")',{validation:'False',timeoutMs:25000});
await T('E10 Array.prototype.join override rewrites output (formative output only)',`import js
js.eval("Array.prototype.join=function(){return 'FORGED OUTPUT'}")
print('real')`,{validation:'False',timeoutMs:20000});
await T('E11 after E10 (hook persists across runs?)','print("clean-run")',{timeoutMs:20000});
await b.close();

