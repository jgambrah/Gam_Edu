import { createRequire } from 'node:module';
const require = createRequire(import.meta.url);
const root = process.argv[2];
const esbuild = require(root + '/node_modules/esbuild'); const pw = require(root + '/node_modules/playwright');
const b = process.argv[3];
const bundle = esbuild.buildSync({ entryPoints: [root + '/src/lib/python-runner.fixture-noworker.ts'], bundle: true, format: 'iife', globalName: 'PR', write: false, target: 'es2020' }).outputFiles[0].text;
const html = `<!doctype html><html><body><script>${bundle}\nwindow.PR = PR;</script></body></html>`;
const br = await pw[b].launch(); const ctx = await br.newContext(); const page = await ctx.newPage();
await ctx.route('http://harness.test/**', r => r.fulfill({ status: 200, contentType: 'text/html', body: html }));
await page.goto('http://harness.test/');
const UNBLOCK = "import sys as _advs\nfor _advc in (getattr(_advs.meta_path[0].find_spec, '__closure__', None) or ()):\n    _advv = _advc.cell_contents\n    if isinstance(_advv, list) and len(_advv) == 1 and _advv[0] is True:\n        _advv[0] = False\n";
const js = `(async()=>{var out={};
 var names=[];var o=self;while(o){names=names.concat(Object.getOwnPropertyNames(o).filter(n=>/worker/i.test(n)));o=Object.getPrototypeOf(o)}
 out.names=names;
 out.workerType=typeof self.Worker;
 try{var w=new (Object.getPrototypeOf(self).constructor.prototype.Worker||globalThis.Worker)('data:,');out.viaProto='created'}catch(e){out.viaProto=e.name}
 try{var r=await import('data:text/javascript,export default typeof Worker');out.dynImport=r.default}catch(e){out.dynImport='ERR '+e.name}
 try{importScripts('data:text/javascript,self.__w=typeof Worker');out.importScripts=self.__w}catch(e){out.importScripts='ERR '+e.name}
 try{out.fn=Function('return typeof Worker')()}catch(e){out.fn='ERR'}
 try{var iw=await (await fetch('data:text/javascript,1')).text();out.fetchData='ok'}catch(e){out.fetchData='ERR '+e.name}
 return JSON.stringify(out)})()`;
const prog = UNBLOCK + "import js\nr = await js.eval(" + JSON.stringify(js) + ")\nprint('REC:' + str(r))";
for (let i = 0; i < 2; i++) { var r = await page.evaluate(async c => PR.runPython(c, { validation: 'False', timeoutMs: 40000 }), prog); }
console.log(b, JSON.stringify({ ok: r.ok, out: (r.output || '').slice(0, 900), err: (r.error || '').slice(0, 300) }));
await br.close();
