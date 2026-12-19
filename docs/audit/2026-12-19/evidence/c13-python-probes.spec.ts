// C-13 independent Python probes (Claude). Real Pyodide 0.25.1 through the real src/lib/python-runner.ts bundle,
// served by scripts/audit/python-sandbox-harness. Expectations are derived by hand or from CPython itself
// (plain, untraced execution of the same source is the oracle for output and for the traceback line), NOT from H-03 code.
// Copy to tests/e2e/ in an isolated worktree and run:  npx playwright test tests/e2e/c13-python-probes.spec.ts --project=chromium
import { test } from '@playwright/test';
import fs from 'node:fs';

const OUT = process.env.C13_OUT || 'c13-python-results.json';

type Br = [number, boolean];
const BRANCH_CASES: { id: string; src: string; branches: Br[]; out: string }[] = [
  { id: 'b01_inline_mutation', src: 'x = 1\nif x == 1: x = 2\nprint(x)\n', branches: [[2, true]], out: '2\n' },
  { id: 'b02_walrus_mutation', src: "x = 5\nif (x := x - 5) == 0:\n    print('zero')\nprint(x)\n", branches: [[2, true]], out: 'zero\n0\n' },
  { id: 'b03_call_false', src: 'def p(n):\n    return n > 0\nif p(-1):\n    a = 1\nelse:\n    a = 2\nprint(a)\n', branches: [[3, false]], out: '2\n' },
  { id: 'b04_multiline_false', src: 'x = 5\nif (x > 1 and\n    x < 3):\n    y = 1\nelse:\n    y = 0\nprint(y)\n', branches: [[2, false]], out: '0\n' },
  { id: 'b05_multiline_true', src: 'x = 2\nif (x > 1 and\n    x < 3):\n    y = 4\nprint(y)\n', branches: [[2, true]], out: '4\n' },
  { id: 'b06_nested', src: "a = 3\nb = 0\nif a > 1:\n    if b > 1:\n        r = 'x'\n    else:\n        r = 'y'\nprint(r)\n", branches: [[3, true], [4, false]], out: 'y\n' },
  { id: 'b07_short_circuit_and', src: 'calls = []\ndef t(n):\n    calls.append(n)\n    return n\nif t(0) and t(1):\n    z = 1\nelse:\n    z = 2\nprint(calls, z)\n', branches: [[5, false]], out: '[0] 2\n' },
  { id: 'b08_short_circuit_or_side_effect', src: 'c = 0\ndef f():\n    global c\n    c += 1\n    return True\nif f() or f():\n    pass\nprint(c)\n', branches: [[6, true]], out: '1\n' },
  { id: 'b09_elif_chain', src: "n = 5\nif n < 3:\n    s = 'a'\nelif n < 10:\n    s = 'b'\nelse:\n    s = 'c'\nprint(s)\n", branches: [[2, false], [4, true]], out: 'b\n' },
  { id: 'b10_loop_with_if', src: 't = 0\nfor i in range(4):\n    if i % 2 == 0:\n        t += i\nprint(t)\n', branches: [[3, true], [3, false], [3, true], [3, false]], out: '2\n' },
  { id: 'b11_bool_dunder_once', src: 'class K:\n    n = 0\n    def __bool__(self):\n        K.n += 1\n        return True\nif K():\n    pass\nprint(K.n)\n', branches: [[6, true]], out: '1\n' },
  { id: 'b12_chained_not', src: 'x = 2\nif not (1 < x < 3):\n    r = 0\nelse:\n    r = 1\nprint(r)\n', branches: [[2, false]], out: '1\n' },
  { id: 'b13_lambda_oneliner_else', src: 'f = lambda q: q > 1\nif f(2): r = 1\nelse: r = 0\nprint(r)\n', branches: [[2, true]], out: '1\n' },
  { id: 'b14_falsy_list', src: 'if []:\n    a = 1\nelse:\n    a = 2\nprint(a)\n', branches: [[1, false]], out: '2\n' },
  { id: 'b15_print_in_predicate', src: "def v():\n    print('eval')\n    return True\nif v():\n    print('body')\n", branches: [[4, true]], out: 'eval\nbody\n' },
];

const BEHAVIOUR_CASES: { id: string; src: string }[] = [
  { id: 'p01_globals_visible', src: "print(sorted(k for k in globals() if not k.startswith('__')))\n" },
  { id: 'p02_globals_len_after_assign', src: 'x = 1\nprint(sorted(k for k in dir() if not k.startswith("__")))\n' },
  { id: 'p03_future_import', src: 'from __future__ import annotations\ndef f(a: int) -> int:\n    return a\nprint(f(3))\n' },
  { id: 'p04_name_main', src: "if __name__ == '__main__':\n    print('main')\n" },
  { id: 'p05_docstring', src: '"""doc"""\nprint(__doc__)\n' },
  { id: 'p06_while_else', src: 'i = 0\nwhile i < 3:\n    i += 1\nelse:\n    print("done", i)\n' },
  { id: 'p07_match', src: 'v = 3\nmatch v:\n    case 3:\n        print("three")\n    case _:\n        print("other")\n' },
  { id: 'p08_comprehension_if', src: 'print([i for i in range(6) if i > 2])\n' },
  { id: 'p09_unicode', src: "print('héllo ✓ 日本 😀')\n" },
  { id: 'p10_forged_marker_text', src: "print('__GAM_VEX__ {\"frames\":[]} valuePreview __GAM_VEX_END__')\n" },
  { id: 'p11_noprint_frame_ref', src: "import sys\nw = sys._getframe(0).f_back.f_back.f_locals\nfr = w['_frames']\nx = 1\n" },
  { id: 'p12_noprint_plain', src: 'x = 1\ny = [x, 2]\n' },
  { id: 'p13_input_echo', src: "n = input('name? ')\nprint('hi', n)\n" },
  { id: 'p14_if_in_function_pred_raises', src: "def b():\n    raise ValueError('boom')\nif b():\n    pass\n" },
  { id: 'p15_large_output', src: "for i in range(3000):\n    print('line', i)\n" },
];

const ERROR_CASES: { id: string; src: string; stack: string[]; line: number; local?: [string, string] }[] = [
  { id: 'e01_module_g_f', src: 'def f(a):\n    return 10 / a\ndef g(b):\n    return f(b)\nr = g(0)\n', stack: ['<module>', 'g', 'f'], line: 2, local: ['a', '0'] },
  { id: 'e02_recursion', src: 'def r(n):\n    if n == 0:\n        return 1 // n\n    return r(n - 1)\nr(3)\n', stack: ['<module>', 'r', 'r', 'r', 'r'], line: 3, local: ['n', '0'] },
  { id: 'e03_method', src: 'class K:\n    def m(self, d):\n        return 1 / d\nk = K()\nk.m(0)\n', stack: ['<module>', 'm'], line: 3, local: ['d', '0'] },
  { id: 'e04_reraise', src: 'def f():\n    try:\n        1 / 0\n    except ZeroDivisionError:\n        raise\nf()\n', stack: ['<module>', 'f'], line: -1 },
  { id: 'e05_caught_then_second_unhandled', src: 'def f(x):\n    try:\n        return 1 // x\n    except ZeroDivisionError:\n        return 7\nprint(f(0))\ndef g(y):\n    return [1][y]\ng(5)\n', stack: ['<module>', 'g'], line: 8, local: ['y', '5'] },
  { id: 'e06_loop_in_fn', src: 'def h(items):\n    t = 0\n    for i in items:\n        t += 10 // i\n    return t\nh([5, 2, 0, 1])\n', stack: ['<module>', 'h'], line: 4, local: ['i', '0'] },
  { id: 'e07_module_level', src: 'a = 0\nb = 5 / a\n', stack: ['<module>'], line: 2, local: ['a', '0'] },
];

test('c13 python probes', async ({ page }) => {
  test.setTimeout(900_000);
  await page.goto('/e2e.html');
  const results: any = { branch: [], behaviour: [], error: [], tamper: [] };

  const run = (src: string, trace: boolean, stdin?: string) =>
    page.evaluate(async ({ src, trace, stdin }) => {
      const PR = (window as any).PR;
      const r = await PR.runPython(src, { captureTrace: trace, timeoutMs: 60_000, stdin });
      const t = r.visualTrace;
      return {
        ok: r.ok, output: r.output, consoleOutput: r.consoleOutput ?? null, error: r.error ?? r.errorMessage ?? null,
        keys: Object.keys(r),
        status: t?.status ?? null,
        frames: t ? t.frames.map((f: any) => ({
          line: f.line, kind: f.eventKind, taken: f.controlFlow?.branchTaken ?? null,
          locals: (f.locals || []).map((v: any) => [v.name, v.valuePreview]),
          stack: (f.callStack || []).map((s: any) => s.fnName), stdoutDelta: f.stdoutDelta ?? null,
        })) : null,
      };
    }, { src, trace, stdin });

  for (const c of BRANCH_CASES) {
    const plain = await run(c.src, false);
    const traced = await run(c.src, true);
    const br = (traced.frames || []).filter((f: any) => f.kind === 'branch').map((f: any) => [f.line, f.taken]);
    results.branch.push({
      id: c.id, expectedBranches: c.branches, observedBranches: br, expectedOut: c.out,
      plainOut: plain.output, tracedOut: traced.output,
      pass: JSON.stringify(br) === JSON.stringify(c.branches) && traced.output === c.out && plain.output === c.out,
    });
  }

  for (const c of BEHAVIOUR_CASES) {
    const stdin = c.id === 'p13_input_echo' ? 'Ama\n' : undefined;
    const plain = await run(c.src, false, stdin);
    const traced = await run(c.src, true, stdin);
    results.behaviour.push({
      id: c.id,
      plain: { ok: plain.ok, out: plain.output.length > 400 ? plain.output.length : plain.output, con: plain.consoleOutput, err: plain.error },
      traced: { ok: traced.ok, out: traced.output.length > 400 ? traced.output.length : traced.output, con: traced.consoleOutput, err: traced.error, status: traced.status },
      sameOutput: plain.output === traced.output, sameOk: plain.ok === traced.ok,
      consoleEqual: (plain.consoleOutput ?? '') === (traced.consoleOutput ?? ''),
    });
  }

  for (const c of ERROR_CASES) {
    const plain = await run(c.src, false);
    const traced = await run(c.src, true);
    const frames = traced.frames || [];
    const ef = frames.find((f: any) => f.kind === 'error');
    // oracle for line: CPython's own traceback text from the plain run (last "line N")
    const txt = String(plain.error ?? plain.output ?? '');
    const lines = [...txt.matchAll(/line (\d+)/g)].map((m) => Number(m[1]));
    const cpythonLine = lines.length ? lines[lines.length - 1] : null;
    results.error.push({
      id: c.id, expectedStack: c.stack, expectedLine: c.line, cpythonTracebackLastLine: cpythonLine,
      observedErrorFrame: ef ? { line: ef.line, stack: ef.stack, locals: ef.locals } : null,
      returnFrames: frames.filter((f: any) => f.kind === 'return').length,
      okTraced: traced.ok, status: traced.status, plainErrTail: txt.slice(-200),
      pass: !!ef && JSON.stringify(ef.stack) === JSON.stringify(c.stack) &&
        (c.line === -1 ? ef.line === cpythonLine : ef.line === c.line) &&
        (!c.local || ef.locals.some((v: any) => v[0] === c.local![0] && v[1] === c.local![1])),
    });
  }

  // caught exception: recovery with no error frame
  const caught = await run('def f(x):\n    try:\n        return 1 // x\n    except ZeroDivisionError:\n        return 7\nr = f(0)\nprint(r)\n', true);
  results.error.push({ id: 'e08_caught_recovery', ok: caught.ok, out: caught.output, status: caught.status,
    errorFrames: (caught.frames || []).filter((f: any) => f.kind === 'error').length,
    pass: caught.ok && caught.output === '7\n' && caught.status === 'complete' && !(caught.frames || []).some((f: any) => f.kind === 'error') });

  // tamper / integrity: settrace, gettrace visible, forged builtin
  for (const [id, src] of [
    ['t01_gettrace_visible', 'import sys\nprint(sys.gettrace() is None)\n'],
    ['t02_call_internal_br', "r = _gam_vex_br(1, 0)\nprint(r)\n"],
    ['t03_settrace_off', 'import sys\nsys.settrace(None)\nx = 1\nprint(x)\n'],
  ] as const) {
    const plain = await run(src, false);
    const traced = await run(src, true);
    results.tamper.push({ id, plain: { ok: plain.ok, out: plain.output, err: plain.error }, traced: { ok: traced.ok, out: traced.output, err: traced.error, status: traced.status } });
  }

  fs.writeFileSync(OUT, JSON.stringify(results, null, 1));
});
