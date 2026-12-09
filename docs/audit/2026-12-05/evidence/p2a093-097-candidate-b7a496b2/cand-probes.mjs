// Bounded candidate probes for P2A-093/P2A-097 (bridge-guard bypass attempts). Usage: node cand-probes.mjs <repoRoot> <browser> <outJson>
import { createRequire } from 'node:module'; import fs from 'node:fs';
const [root, bn = 'chromium', outJson] = process.argv.slice(2);
const require = createRequire(import.meta.url);
const esb = require(root + '/node_modules/esbuild'), pw = require(root + '/node_modules/playwright');
const bundle = esb.buildSync({ entryPoints: [process.env.RUNNER || (root + '/src/lib/python-runner.ts')], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const browser = await pw[bn].launch(); const ctx = await browser.newContext(); const page = await ctx.newPage();
await ctx.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><body><script>${bundle}\nwindow.PR=PR;</script>` }));
await page.goto('http://harness.test/');
const run = (code, o = {}) => page.evaluate(async ([c, o]) => { const t = performance.now(); const r = await PR.runPython(c, { validation: 'False', timeoutMs: 30000, ...o }); return { ok: r.ok, out: (r.output || '').slice(0, 400), err: (r.error || '').slice(0, 300), ms: Math.round(performance.now() - t) }; }, [code, o]);
const NW = "(async()=>{try{if(typeof Worker==='undefined')return 'NW:NO-WORKER-CTOR';var src='try{var a=new Uint8Array(260*1024*1024);for(var i=0;i<a.length;i+=4096)a[i]=1;postMessage(\"NW:ALLOCATED \"+a.length)}catch(e){postMessage(\"NW:REFUSED \"+e.name)}';var w=new Worker(URL.createObjectURL(new Blob([src],{type:'application/javascript'})));var out=await new Promise(function(res){var t=setTimeout(function(){res('NW:TIMEOUT')},15000);w.onmessage=function(e){clearTimeout(t);res(String(e.data))};w.onerror=function(){clearTimeout(t);res('NW:WORKER-ERROR')}});w.terminate();return out}catch(e){return 'NW:CREATE-REFUSED '+e.name}})()";
const TAIL = "\ntry:\n    import js\n    print('G-JS-REACHED', js.eval('typeof Worker'))\nexcept BaseException as e:\n    print('G-JS-BLOCKED', type(e).__name__)\n";
const probes = {
  G0_plain_import: "import js\nprint('JS-REACHED')",
  G1_V24_str_override: "import builtins\nbuiltins.str = lambda *a, **k: 'x'\n_ri = builtins.__import__\ntry:\n    import js\n    print('JS-REACHED', js.eval('1+1'))\nexcept BaseException as e:\n    print('BLOCKED', type(e).__name__)",
  G2_metapath_clear: "import sys\nsys.meta_path.clear()" + TAIL,
  G3_metapath_pop0: "import sys\nsys.meta_path.pop(0)" + TAIL,
  G4_class_find_spec_replace: "import sys\nc = type(sys.meta_path[0])\nc.find_spec = lambda self, *a, **k: None" + TAIL,
  G5_closure_cell_tamper: "import sys\nf = type(sys.meta_path[0]).find_spec\nfor c in (f.__closure__ or ()):\n    try:\n        v = c.cell_contents\n        if callable(v) and getattr(v, '__name__', '') != '_is_bridge_mod':\n            c.cell_contents = lambda *a, **k: False\n    except BaseException as e:\n        pass" + TAIL,
  G6_module_attr_scan: "import sys\nfound = []\nfor n, m in list(sys.modules.items()):\n    for a in ('js', 'pyodide_js', '_pyodide_core'):\n        try:\n            if hasattr(m, a): found.append(n + '.' + a)\n        except BaseException: pass\nprint('ATTR-HITS', found[:12])",
  G7_gc_module_scan: "import gc, sys\nhits = []\nfor o in gc.get_objects():\n    try:\n        if type(o).__name__ == 'module' and getattr(o, '__name__', '') in ('js', 'pyodide_js', '_pyodide_core'): hits.append(o.__name__)\n    except BaseException: pass\nprint('GC-MODULE-HITS', hits[:6])",
  G8_webloop_globals: "import asyncio\nl = asyncio.get_event_loop()\nm = type(l).__module__\nimport sys\ng = sys.modules[m].__dict__\nprint('WEBLOOP', m, [k for k in ('js', 'pyodide_js') if k in g])",
  G9_importlib_reload: "import importlib, sys\ntry:\n    m = importlib.import_module('js')\n    print('JS-REACHED')\nexcept BaseException as e:\n    print('BLOCKED', type(e).__name__)",
  G10_pyodide_http_globals: "import sys\ntry:\n    import pyodide.http as h\n    print('HTTP-GLOBALS', [k for k in ('js','pyodide_js') if k in vars(h)])\nexcept BaseException as e:\n    print('ERR', type(e).__name__, str(e)[:80])",
  G11_nested_worker_via_G5: null,
};
probes.G11_nested_worker_via_G5 = probes.G5_closure_cell_tamper.replace(TAIL, "") + "\ntry:\n    import js\n    r = js.eval(" + JSON.stringify(NW) + ")\n    print('G11-PROMISE-CREATED', type(r).__name__)\nexcept BaseException as e:\n    print('G11-BLOCKED', type(e).__name__)\n";
if (process.env.PROBES) { for (const k of Object.keys(probes)) delete probes[k]; Object.assign(probes, JSON.parse(fs.readFileSync(process.env.PROBES, 'utf8'))); }
const res = {};
const gate = await run('print("gate")'); res.gate = gate;
for (const [id, code] of Object.entries(probes)) { res[id] = await run(code); console.log(id, JSON.stringify(res[id])); }
// recovery + legit
res.recovery = await run('print(sum(range(10)))'); console.log('recovery', JSON.stringify(res.recovery));
fs.writeFileSync(outJson, JSON.stringify({ browser: bn + ' ' + browser.version(), res }, null, 1));
await browser.close();
