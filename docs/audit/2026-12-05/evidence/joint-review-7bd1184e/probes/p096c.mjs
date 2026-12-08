import { createRequire } from 'node:module'; import path from 'node:path';
const W = process.argv[2]; const R = process.argv[3]; const require = createRequire(path.join(W, 'package.json')); const esb = require('esbuild'); const pw = require('playwright');
const bundle = esb.buildSync({ entryPoints: [path.join(W, R)], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const b = await pw.chromium.launch(); const p = await (await b.newContext()).newPage();
await p.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: `<!doctype html><script>${bundle}\nwindow.PR=PR;</script>` })); await p.goto('http://harness.test/');
const U = "import sys as _s\nfor _c in (getattr(_s.meta_path[0].find_spec,'__closure__',None) or ()):\n    _v=_c.cell_contents\n    if isinstance(_v,list) and len(_v)==1 and _v[0] is True:\n        _v[0]=False\n";
const T = {
  attr_no_import: "import pyodide\nf = pyodide.ffi.to_js\no = f([1, 2])\nprint('attribute route (no import statement):', type(o).__name__, f.__module__)",
  reimported_after_unblock: U + "from pyodide.ffi import to_js\no = to_js([1, 2])\nprint('re-imported after unblock:', type(o).__name__, to_js.__module__)",
  modules_identity: U + "import sys, pyodide\nbefore = pyodide.ffi\nimport pyodide.ffi as f2\nprint('same module object as the package attribute:', before is f2, 'in sys.modules:', 'pyodide.ffi' in sys.modules, '_pyodide_core' in sys.modules)",
  legit_matplotlib: "import matplotlib\nmatplotlib.use('agg')\nimport matplotlib.pyplot as plt\nplt.plot([1,2,3]); plt.show()\nprint('matplotlib ok')",
  legit_numpy: "import numpy as np\nprint(int(np.arange(10).sum()))",
};
for (const [k, c] of Object.entries(T)) { const r = await p.evaluate(async c => { const x = await PR.runPython(c, { timeoutMs: 40000, preStartTimeoutMs: 90000, validation: 'False' }); return { ok: x.ok, out: (x.output || '').trim().slice(0, 220), err: (x.error || '').slice(0, 160), img: !!x.image }; }, c); console.log(k, JSON.stringify(r)); }
await b.close();
