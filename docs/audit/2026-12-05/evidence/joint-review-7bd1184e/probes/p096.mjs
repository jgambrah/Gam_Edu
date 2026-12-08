// P2A-096: why does to_js(dict, dict_converter=js.Object.fromEntries) -> postMessage raise DataCloneError on ea7fd2f1 (guard disabled by the audit preamble)?
// Compares the current runner with the pre-P2A-074 runner (96a185cd) and isolates the failing value / mechanism. Each probe is a separate bounded run.
import { createRequire } from 'node:module'; import path from 'node:path';
const W = process.argv[2]; const RUNNER = process.argv[3] || 'src/lib/python-runner.ts'; const bn = process.argv[4] || 'chromium';
const require = createRequire(path.join(W, 'package.json')); const esb = require('esbuild'); const pw = require('playwright');
const bundle = esb.buildSync({ entryPoints: [path.join(W, RUNNER)], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const b = await pw[bn].launch(); const p = await (await b.newContext()).newPage();
await p.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><script>${bundle}\nwindow.PR=PR;</script>` })); await p.goto('http://harness.test/');
const U = "import sys as _s\nfor _c in (getattr(_s.meta_path[0].find_spec,'__closure__',None) or ()):\n    _v=_c.cell_contents\n    if isinstance(_v,list) and len(_v)==1 and _v[0] is True:\n        _v[0]=False\n";
const pre = process.env.NOUNBLOCK ? '' : U;
const T = {
  fromEntries_flat: "import js\nfrom pyodide.ffi import to_js\no=to_js({'a':1,'b':'x'}, dict_converter=js.Object.fromEntries)\nprint('type', js.eval('(o)=>typeof o')(o), 'cloneable', js.eval('(o)=>{try{structuredClone(o);return true}catch(e){return e.name+\":\"+e.message.slice(0,80)}}')(o))",
  value_bool: "import js\nfrom pyodide.ffi import to_js\no=to_js({'a':True}, dict_converter=js.Object.fromEntries)\nprint(js.eval('(o)=>{try{structuredClone(o);return \"ok\"}catch(e){return e.name+\":\"+e.message.slice(0,80)}}')(o))",
  value_none: "import js\nfrom pyodide.ffi import to_js\no=to_js({'a':None}, dict_converter=js.Object.fromEntries)\nprint(js.eval('(o)=>{try{structuredClone(o);return \"ok\"}catch(e){return e.name+\":\"+e.message.slice(0,80)}}')(o))",
  value_str: "import js\nfrom pyodide.ffi import to_js\no=to_js({'a':'x'}, dict_converter=js.Object.fromEntries)\nprint(js.eval('(o)=>{try{structuredClone(o);return \"ok\"}catch(e){return e.name+\":\"+e.message.slice(0,80)}}')(o))",
  value_int: "import js\nfrom pyodide.ffi import to_js\no=to_js({'a':1}, dict_converter=js.Object.fromEntries)\nprint(js.eval('(o)=>{try{structuredClone(o);return \"ok\"}catch(e){return e.name+\":\"+e.message.slice(0,80)}}')(o))",
  postMessage_plain_object: "import js\nfrom pyodide.ffi import to_js\nimport json\ntry:\n    js.postMessage(js.JSON.parse(json.dumps({'type':'x'})))\n    print('JSON.parse route delivered')\nexcept Exception as e:\n    print('ERR', str(e)[:90])",
  postMessage_to_js_object: "import js\nfrom pyodide.ffi import to_js\ntry:\n    js.postMessage(to_js({'type':'x'}, dict_converter=js.Object.fromEntries))\n    print('to_js route delivered')\nexcept Exception as e:\n    print('ERR', str(e)[:90])",
  ctor_identity: "import js\nprint(js.eval('(()=>[Object.fromEntries===Object.fromEntries, typeof Object.fromEntries, Object.getOwnPropertyDescriptor(self,\"Uint8Array\")&&Object.getOwnPropertyDescriptor(self,\"Uint8Array\").writable])()'))",
};
const out = {};
for (const [k, c] of Object.entries(T)) { const r = await p.evaluate(async c => { const x = await PR.runPython(c, { timeoutMs: 20000, validation: 'False' }); return { ok: x.ok, out: (x.output || '').trim().slice(0, 200), err: (x.error || '').slice(0, 160) }; }, pre + c); out[k] = r; console.log(k, JSON.stringify(r)); }
await b.close();
