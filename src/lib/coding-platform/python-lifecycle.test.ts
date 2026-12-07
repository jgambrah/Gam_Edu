// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  PYTHON_WORKER_SOURCE_FOR_TESTS,
  resetPythonSandbox,
  runPython,
  stopPython,
} from '@/lib/python-runner';

function ensureJsdomSandboxSupport() {
  vi.stubGlobal('Worker', class {});
  const proto = HTMLIFrameElement.prototype as unknown as Record<string, unknown>;
  if (!('sandbox' in proto)) {
    Object.defineProperty(proto, 'sandbox', {
      configurable: true,
      get(this: HTMLIFrameElement) {
        return this.getAttribute('sandbox') ?? '';
      },
    });
  }
  if (!('srcdoc' in proto)) {
    Object.defineProperty(proto, 'srcdoc', {
      configurable: true,
      get(this: HTMLIFrameElement) {
        return this.getAttribute('srcdoc') ?? '';
      },
      set(this: HTMLIFrameElement, v: string) {
        this.setAttribute('srcdoc', v);
      },
    });
  }
}

function extractSessionToken(srcdoc: string): string {
  const m = /var SESSION = "([^"]+)"/.exec(srcdoc);
  if (!m) throw new Error('SESSION token not found in sandbox srcdoc');
  return m[1];
}

describe('Python runner security, lifecycle & concurrency (P2A-008, P2A-009, P2A-010)', () => {
  afterEach(() => {
    resetPythonSandbox();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('stopPython() is a safe no-op when no run is active', () => {
    expect(() => stopPython()).not.toThrow();
  });

  it('P2A-009: worker uses a private MessageChannel port closure and never attaches w.onmessage', () => {
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('MessagePort.prototype.postMessage');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('self.onmessage = null');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('_port.onmessage');
  });

  it('P2A-009: host rejects forged result messages missing or mismatched sessionToken / runToken', async () => {
    ensureJsdomSandboxSupport();

    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number; runToken?: string; sessionToken?: string };
          if (m?.type === 'run') {
            setTimeout(() => {
              // 1. Forged result with no tokens (classic js.postMessage attack) -> must be ignored
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'result', id: m.id, ok: true, output: 'FORGED', passed: true, image: null },
                  source: win,
                }),
              );
              // 2. Forged result with right sessionToken but wrong runToken -> must be ignored
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: {
                    type: 'result',
                    sessionToken,
                    id: m.id,
                    runToken: 'wrong-token',
                    ok: true,
                    output: 'FORGED2',
                    passed: true,
                    image: null,
                  },
                  source: win,
                }),
              );
              // 3. Legitimate started + result with valid tokens -> accepted
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'started', sessionToken, id: m.id, runToken: m.runToken },
                  source: win,
                }),
              );
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: {
                    type: 'result',
                    sessionToken,
                    id: m.id,
                    runToken: m.runToken,
                    ok: true,
                    output: 'REAL',
                    passed: false,
                    image: null,
                  },
                  source: win,
                }),
              );
            }, 5);
          }
        });
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
          );
        }, 5);
      }
      return res;
    });

    const res = await runPython('print("REAL")', { validation: 'False', timeoutMs: 3000 });
    expect(res.ok).toBe(true);
    expect(res.output).toBe('REAL');
    expect(res.passed).toBe(false);
  });

  it('P2A-008: aborts cleanly with timedOut=true if sandbox never posts started during package loading', async () => {
    ensureJsdomSandboxSupport();

    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        vi.spyOn(win, 'postMessage').mockImplementation(() => {
          // Deliberately never post 'started' to simulate stalled package loading
        });
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
          );
        }, 5);
      }
      return res;
    });

    const res = await runPython('import numpy\nprint(1)', { preStartTimeoutMs: 40, timeoutMs: 5000 });
    expect(res.ok).toBe(false);
    expect(res.timedOut).toBe(true);
    expect(res.error).toMatch(/load packages/i);
  });

  it('P2A-010: stopPython() resolves an active run with stoppedByUser=true and cleans up', async () => {
    ensureJsdomSandboxSupport();

    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number; runToken?: string };
          if (m?.type === 'run') {
            setTimeout(() => {
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'started', sessionToken, id: m.id, runToken: m.runToken },
                  source: win,
                }),
              );
            }, 5);
          }
        });
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
          );
        }, 5);
      }
      return res;
    });

    const promise = runPython('while True: pass', { preStartTimeoutMs: 2000, timeoutMs: 8000 });
    await new Promise((r) => setTimeout(r, 30));
    stopPython();
    const res = await promise;
    expect(res.ok).toBe(false);
    expect(res.stoppedByUser).toBe(true);
    expect(res.error).toMatch(/stopped by user/i);
  });

  it('P2A-010: concurrent run isolation — timeout in Run A destroys Run A only and Run B still succeeds', async () => {
    ensureJsdomSandboxSupport();

    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number; runToken?: string; code?: string };
          if (m?.type === 'run') {
            setTimeout(() => {
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'started', sessionToken, id: m.id, runToken: m.runToken },
                  source: win,
                }),
              );
              if (m.code && m.code.includes('B finished')) {
                setTimeout(() => {
                  window.dispatchEvent(
                    new MessageEvent('message', {
                      data: {
                        type: 'result',
                        sessionToken,
                        id: m.id,
                        runToken: m.runToken,
                        ok: true,
                        output: 'B finished',
                        passed: null,
                        image: null,
                      },
                      source: win,
                    }),
                  );
                }, 10);
              }
            }, 5);
          }
        });
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
          );
        }, 5);
      }
      return res;
    });

    const runA = runPython('while True: pass', { timeoutMs: 40, preStartTimeoutMs: 1000 });
    const runB = runPython('print("B finished")', { timeoutMs: 3000, preStartTimeoutMs: 1000 });
    const [resA, resB] = await Promise.all([runA, runB]);
    expect(resA.ok).toBe(false);
    expect(resA.timedOut).toBe(true);
    expect(resB.ok).toBe(true);
    expect(resB.output).toBe('B finished');
  });

  it('P2A-033: worker uses null-prototype sendPriv & captured Array.prototype.join, and host unconditionally recycles sandbox after every run', async () => {
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('const _objCreate = Object.create');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('const _defProp = Object.defineProperty');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('const _arrJoin = Array.prototype.join');

    ensureJsdomSandboxSupport();
    const seenTokens: string[] = [];
    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        seenTokens.push(sessionToken);
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number; runToken?: string; code?: string };
          if (m?.type === 'run') {
            setTimeout(() => {
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'started', sessionToken, id: m.id, runToken: m.runToken },
                  source: win,
                }),
              );
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: {
                    type: 'result',
                    sessionToken,
                    id: m.id,
                    runToken: m.runToken,
                    ok: true,
                    output: m.code?.includes('js') ? 'tainted_run' : 'clean_next_run',
                    passed: null,
                    image: null,
                  },
                  source: win,
                }),
              );
            }, 5);
          }
        });
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
          );
        }, 5);
      }
      return res;
    });

    const r1 = await runPython('import js\nprint("tainted_run")', { timeoutMs: 2000 });
    expect(r1.ok).toBe(true);
    expect(r1.output).toBe('tainted_run');
    const r2 = await runPython('print("clean_next_run")', { timeoutMs: 2000 });
    expect(r2.ok).toBe(true);
    expect(r2.output).toBe('clean_next_run');
    // Host MUST have spun up a fresh sandbox iframe with a brand-new sessionToken for r2!
    expect(seenTokens.length).toBe(2);
    expect(seenTokens[0]).not.toBe(seenTokens[1]);
  });

  it('V10: stopPython() during worker boot resolves booting and queued runs with stoppedByUser=true (never "Python could not start")', async () => {
    ensureJsdomSandboxSupport();
    let bootCount = 0;
    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        bootCount++;
        const thisBoot = bootCount;
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number; runToken?: string; code?: string };
          if (m?.type === 'run') {
            setTimeout(() => {
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'started', sessionToken, id: m.id, runToken: m.runToken },
                  source: win,
                }),
              );
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: {
                    type: 'result',
                    sessionToken,
                    id: m.id,
                    runToken: m.runToken,
                    ok: true,
                    output: 'recovered_after_boot_stop',
                    passed: null,
                    image: null,
                  },
                  source: win,
                }),
              );
            }, 5);
          }
        });
        // First boot deliberately stalls (never posts 'ready') so stopPython() hits the boot window.
        // Second boot posts 'ready' normally to verify clean recovery.
        if (thisBoot >= 2) {
          setTimeout(() => {
            window.dispatchEvent(
              new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
            );
          }, 5);
        }
      }
      return res;
    });

    const runA = runPython('while True: pass', { timeoutMs: 5000, preStartTimeoutMs: 5000 });
    const runB = runPython('print("queued")', { timeoutMs: 5000, preStartTimeoutMs: 5000 });
    await new Promise((r) => setTimeout(r, 20));
    stopPython();
    const [resA, resB] = await Promise.all([runA, runB]);
    expect(resA.ok).toBe(false);
    expect(resA.stoppedByUser).toBe(true);
    expect(resA.error).toMatch(/stopped by user/i);
    expect(resA.error).not.toMatch(/could not start/i);

    expect(resB.ok).toBe(false);
    expect(resB.stoppedByUser).toBe(true);
    expect(resB.error).toMatch(/stopped by user/i);

    const resC = await runPython('print("recovered_after_boot_stop")', { timeoutMs: 3000 });
    expect(resC.ok).toBe(true);
    expect(resC.output).toBe('recovered_after_boot_stop');
  });

  it('Section 5 / P2A-045 output accuracy: worker uses byte-stream setStdout/setStderr with streaming TextDecoder, flushes safely, separates validation output, and preserves Unicode/partial/bounded output', async () => {
    // Structural contract inside worker source: byte-stream write(), separated stdout/stderr/console, SystemExit wrapper, validation capture stop
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('py.setStdout({ write: makeByteWriter(stdoutDec, stdoutBuf) })');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('py.setStderr({ write: makeByteWriter(stderrDec, stderrBuf) })');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('_gam_run_user_code');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('new _TextDecoder(\'utf-8\')');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('_pyBuiltins = py.pyimport(\'builtins\')');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('_origLen = _pyBuiltins.len');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('_pySys.stdout.flush()');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('_pySys.stderr.flush()');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('captureEnabled = false');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('[output truncated: too much text]');

    ensureJsdomSandboxSupport();
    const cases: Array<{ code: string; ok: boolean; output: string; error?: string }> = [
      { code: 'print("no-newline", end="")', ok: true, output: 'no-newline' },
      { code: 'print("Akwaaba 🌍 — ɛ, ɔ")', ok: true, output: 'Akwaaba 🌍 — ɛ, ɔ' },
      { code: 'print("partial", end="")\n1/0', ok: false, output: 'partial', error: 'ZeroDivisionError: division by zero' },
      { code: 'print("x" * 250000)', ok: true, output: 'x'.repeat(200_500) },
    ];
    let idx = 0;
    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number; runToken?: string };
          if (m?.type === 'run') {
            const c = cases[idx++];
            setTimeout(() => {
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'started', sessionToken, id: m.id, runToken: m.runToken },
                  source: win,
                }),
              );
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: {
                    type: 'result',
                    sessionToken,
                    id: m.id,
                    runToken: m.runToken,
                    ok: c.ok,
                    output: c.output,
                    error: c.error,
                    passed: null,
                    image: null,
                  },
                  source: win,
                }),
              );
            }, 5);
          }
        });
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
          );
        }, 5);
      }
      return res;
    });

    const rNoNl = await runPython(cases[0].code, { timeoutMs: 2000 });
    expect(rNoNl.ok).toBe(true);
    expect(rNoNl.output).toBe('no-newline');

    const rUni = await runPython(cases[1].code, { timeoutMs: 2000 });
    expect(rUni.ok).toBe(true);
    expect(rUni.output).toBe('Akwaaba 🌍 — ɛ, ɔ');

    const rErr = await runPython(cases[2].code, { timeoutMs: 2000 });
    expect(rErr.ok).toBe(false);
    expect(rErr.output).toBe('partial');
    expect(rErr.error).toMatch(/ZeroDivisionError/);

    const rBig = await runPython(cases[3].code, { timeoutMs: 2000 });
    expect(rBig.ok).toBe(true);
    expect(rBig.output.length).toBeLessThanOrEqual(200_100);
  });

  it('P2A-052: performs exactly one controlled automatic retry on transient boot failure and emits progress status', async () => {
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('stage: \'downloading\'');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('if (_origFetch) self.fetch = _origFetch');

    ensureJsdomSandboxSupport();
    let bootAttempts = 0;
    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        bootAttempts++;
        const attempt = bootAttempts;
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number; runToken?: string };
          if (m?.type === 'run') {
            setTimeout(() => {
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'started', sessionToken, id: m.id, runToken: m.runToken },
                  source: win,
                }),
              );
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: {
                    type: 'result',
                    sessionToken,
                    id: m.id,
                    runToken: m.runToken,
                    ok: true,
                    output: 'retry_succeeded\n',
                    passed: null,
                    image: null,
                  },
                  source: win,
                }),
              );
            }, 5);
          }
        });
        setTimeout(() => {
          if (attempt === 1) {
            window.dispatchEvent(
              new MessageEvent('message', {
                data: { type: 'failed', sessionToken, error: 'transient network error' },
                source: win,
              }),
            );
          } else {
            window.dispatchEvent(
              new MessageEvent('message', {
                data: { type: 'boot_progress', sessionToken, stage: 'downloading', bytesLoaded: 1048576 },
                source: win,
              }),
            );
            window.dispatchEvent(
              new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
            );
          }
        }, 5);
      }
      return res;
    });

    const res = await runPython('print("retry_succeeded")', { timeoutMs: 3000 });
    expect(bootAttempts).toBe(2);
    expect(res.ok).toBe(true);
    expect(res.output).toBe('retry_succeeded\n');
  });

  it('P2A-065: three-run scoped cancellation — stopPython(runAId) cancels ONLY Run A while queued Run B and Run C complete cleanly', async () => {
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('WebAssembly.Memory');
    expect(PYTHON_WORKER_SOURCE_FOR_TESTS).toContain('_MAX_WASM_PAGES');

    ensureJsdomSandboxSupport();
    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        const win = node.contentWindow;
        const sessionToken = extractSessionToken(node.srcdoc);
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number; runToken?: string; code?: string };
          if (m?.type === 'run') {
            setTimeout(() => {
              window.dispatchEvent(
                new MessageEvent('message', {
                  data: { type: 'started', sessionToken, id: m.id, runToken: m.runToken },
                  source: win,
                }),
              );
              if (m.code && !m.code.includes('while True')) {
                setTimeout(() => {
                  window.dispatchEvent(
                    new MessageEvent('message', {
                      data: {
                        type: 'result',
                        sessionToken,
                        id: m.id,
                        runToken: m.runToken,
                        ok: true,
                        output: m.code?.includes('RUN_B') ? 'RUN_B\n' : 'RUN_C\n',
                        passed: null,
                        image: null,
                      },
                      source: win,
                    }),
                  );
                }, 10);
              }
            }, 5);
          }
        });
        setTimeout(() => {
          window.dispatchEvent(
            new MessageEvent('message', { data: { type: 'ready', sessionToken }, source: win }),
          );
        }, 5);
      }
      return res;
    });

    let runAId: number | undefined;
    let runBId: number | undefined;
    let runCId: number | undefined;
    const pA = runPython('while True: pass', { timeoutMs: 8000, onRunId: (id) => { runAId = id; } });
    const pB = runPython('print("RUN_B")', { timeoutMs: 5000, onRunId: (id) => { runBId = id; } });
    const pC = runPython('print("RUN_C")', { timeoutMs: 5000, onRunId: (id) => { runCId = id; } });

    expect(typeof runAId).toBe('number');
    expect(runBId).toBeGreaterThan(runAId!);
    expect(runCId).toBeGreaterThan(runBId!);

    await new Promise((r) => setTimeout(r, 25));
    // Cancel ONLY Run A — Run B and Run C MUST NOT be cancelled!
    stopPython(runAId);

    const [rA, rB, rC] = await Promise.all([pA, pB, pC]);
    expect(rA.ok).toBe(false);
    expect(rA.stoppedByUser).toBe(true);
    expect(rB.ok).toBe(true);
    expect(rB.output).toBe('RUN_B\n');
    expect(rC.ok).toBe(true);
    expect(rC.output).toBe('RUN_C\n');
  });
});
