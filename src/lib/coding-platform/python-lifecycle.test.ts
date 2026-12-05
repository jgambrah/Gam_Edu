// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from 'vitest';
import { resetPythonSandbox, runPython, stopPython } from '@/lib/python-runner';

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

describe('Python runner lifecycle: pre-start timeout & user cancellation (P2A-008 & P2A-010)', () => {
  afterEach(() => {
    resetPythonSandbox();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  });

  it('stopPython() is a safe no-op when no run is active', () => {
    expect(() => stopPython()).not.toThrow();
  });

  it('P2A-008: aborts cleanly with timedOut=true if sandbox never posts started during package loading', async () => {
    ensureJsdomSandboxSupport();

    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: Node) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        const win = node.contentWindow;
        vi.spyOn(win, 'postMessage').mockImplementation(() => {
          // Deliberately never post 'started' to simulate stalled package loading
        });
        setTimeout(() => {
          window.dispatchEvent(new MessageEvent('message', { data: { type: 'ready' }, source: win }));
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
        vi.spyOn(win, 'postMessage').mockImplementation((msg: unknown) => {
          const m = msg as { type?: string; id?: number };
          if (m?.type === 'run') {
            setTimeout(() => {
              window.dispatchEvent(
                new MessageEvent('message', { data: { type: 'started', id: m.id }, source: win }),
              );
            }, 5);
          }
        });
        setTimeout(() => {
          window.dispatchEvent(new MessageEvent('message', { data: { type: 'ready' }, source: win }));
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
});
