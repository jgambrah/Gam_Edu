import { createRequire } from 'node:module'; import path from 'node:path';
const W = process.argv[2]; const R = process.argv[3]; const require = createRequire(path.join(W, 'package.json')); const esb = require('esbuild'); const pw = require('playwright');
const bundle = esb.buildSync({ entryPoints: [path.join(W, R)], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const b = await pw.chromium.launch(); const p = await (await b.newContext()).newPage();
await p.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><script>${bundle}\nwindow.PR=PR;</script>` })); await p.goto('http://harness.test/');
const U = process.env.NOUNBLOCK ? '' : "import sys as _s\nfor _c in (getattr(_s.meta_path[0].find_spec,'__closure__',None) or ()):\n    _v=_c.cell_contents\n    if isinstance(_v,list) and len(_v)==1 and _v[0] is True:\n        _v[0]=False\n";
const CL = "def cl(o):\n    return js.eval('(o)=>{try{structuredClone(o);return \"clone-ok\"}catch(e){return e.name}}')(o)\n";
const T = {
  js_literal: "import js\n" + CL + "print(cl(js.eval('({a:1})')))",
  fromEntries_jsarray: "import js\n" + CL + "print(cl(js.Object.fromEntries(js.eval('[[\"a\",1]]'))))",
  to_js_list: "import js\nfrom pyodide.ffi import to_js\n" + CL + "print(cl(to_js([['a',1]])))",
  to_js_dict_default: "import js\nfrom pyodide.ffi import to_js\n" + CL + "o=to_js({'a':1})\nprint(js.eval('(o)=>Object.prototype.toString.call(o)+\" \"+(o instanceof Map)')(o), cl(o))",
  fromEntries_of_to_js_list: "import js\nfrom pyodide.ffi import to_js\n" + CL + "print(cl(js.Object.fromEntries(to_js([['a',1]]))))",
  dict_converter_inspect: "import js\nfrom pyodide.ffi import to_js\n" + CL + "seen=[]\ndef conv(x):\n    seen.append(type(x).__name__)\n    return js.Object.fromEntries(x)\no=to_js({'a':1}, dict_converter=conv)\nprint(seen, cl(o), js.eval('(o)=>Object.prototype.toString.call(o)+\" keys=\"+Object.keys(o)')(o))",
  proto_chain: "import js\nprint(js.eval('(()=>{var o=Object.fromEntries([[\"a\",1]]);return JSON.stringify({isObjProto:Object.getPrototypeOf(o)===Object.prototype, ctorIsObject:o.constructor===Object, frozen:Object.isFrozen(o)})})()'))",
  guards_present: "import js\nprint(js.eval('JSON.stringify({u8writable:Object.getOwnPropertyDescriptor(self,\"Uint8Array\").writable, abProxy:String(ArrayBuffer).slice(0,40), objectFromEntriesNative:Function.prototype.toString.call(Object.fromEntries).slice(0,40)})'))",
};
for (const [k, c] of Object.entries(T)) { const r = await p.evaluate(async c => { const x = await PR.runPython(c, { timeoutMs: 20000, validation: 'False' }); return { ok: x.ok, out: (x.output || '').trim().slice(0, 220), err: (x.error || '').slice(0, 160) }; }, U + c); console.log(k, JSON.stringify(r)); }
await b.close();
