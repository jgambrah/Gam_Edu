// C-13 follow-up: scope of the exception-attribution defect (bare re-raise, finally, with, raise-from, handler-raised)
import { test } from '@playwright/test';
import fs from 'node:fs';
const CASES: [string, string][] = [
  ['x01_bare_reraise', 'def f():\n    try:\n        1 / 0\n    except ZeroDivisionError:\n        raise\nf()\n'],
  ['x02_finally_propagate', 'def f():\n    try:\n        1 / 0\n    finally:\n        z = 5\nf()\n'],
  ['x03_nested_reraise_via_g', 'def f():\n    try:\n        1 / 0\n    except ZeroDivisionError:\n        raise\ndef g():\n    f()\ng()\n'],
  ['x04_raise_from', 'def f():\n    try:\n        1 / 0\n    except ZeroDivisionError as e:\n        raise ValueError("bad") from e\nf()\n'],
  ['x05_raise_in_handler_new', 'def f():\n    try:\n        1 / 0\n    except ZeroDivisionError:\n        y = 2\n        raise KeyError("k")\nf()\n'],
  ['x06_with_stmt', 'class C:\n    def __enter__(self):\n        return self\n    def __exit__(self, a, b, c):\n        return False\ndef f():\n    with C():\n        1 / 0\nf()\n'],
  ['x07_caught_in_caller', 'def f():\n    1 / 0\ntry:\n    f()\nexcept ZeroDivisionError:\n    print("ok")\nprint("after")\n'],
  ['x08_plain_nested', 'def f(a):\n    return 10 / a\ndef g(b):\n    return f(b)\ng(0)\n'],
];
test('c13 exception variants', async ({ page }) => {
  test.setTimeout(600_000);
  await page.goto('/e2e.html');
  const out: any[] = [];
  for (const [id, src] of CASES) {
    const r = await page.evaluate(async (src) => {
      const x = await (window as any).PR.runPython(src, { captureTrace: true, timeoutMs: 60_000 });
      return { ok: x.ok, err: x.error ?? x.errorMessage ?? null, out: x.output, status: x.visualTrace?.status, frames: (x.visualTrace?.frames ?? []).map((f: any) => [f.line, f.eventKind, (f.callStack || []).map((s: any) => s.fnName).join('>')]) };
    }, src);
    out.push({ id, ...r });
  }
  fs.writeFileSync(process.env.C13_OUT2!, JSON.stringify(out, null, 1));
});
