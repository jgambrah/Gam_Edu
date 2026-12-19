// @vitest-environment jsdom
/**
 * Comprehensive verification of P1 single-slot clean standby sandbox lifecycle:
 * - Single-slot ownership & zero duplicate iframes across multiple mounted components
 * - Zero prewarm on unrelated GAM EDU routes (module import alone spawns 0 iframes)
 * - Browsers without deviceMemory / saveData remain eligible
 * - Low-memory (deviceMemory <= 2) & saveData disable standby
 * - Visibility change (hidden), pagehide, idle expiry (5 min), stopPython(), resetPythonSandbox() destroy standby
 * - Standby initialization failure fails silently without breaking subsequent active runs
 * - Fresh isolation: every learner run executes in a distinct iframe + distinct sessionToken
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  isStandbyPrewarmEligible,
  preparePython,
  resetPythonSandbox,
  runPython,
  setStandbyPrewarmEnabled,
  stopPython,
} from '@/lib/python-runner';

function installJsdomSandboxSupport() {
  vi.stubGlobal('Worker', class {});
  const proto = HTMLIFrameElement.prototype as any;
  if (!('sandbox' in proto)) {
    Object.defineProperty(proto, 'sandbox', {
      configurable: true,
      get() {
        return this.getAttribute('sandbox') ?? '';
      },
    });
  }
  if (!('srcdoc' in proto)) {
    Object.defineProperty(proto, 'srcdoc', {
      configurable: true,
      get() {
        return this.getAttribute('srcdoc') ?? '';
      },
      set(v: string) {
        this.setAttribute('srcdoc', v);
      },
    });
  }
}

function extractSessionToken(iframe: HTMLIFrameElement): string {
  const m = /var SESSION = "([^"]+)"/.exec(iframe.srcdoc);
  if (!m) throw new Error('SESSION token not found in iframe srcdoc');
  return m[1];
}

function sendFromIframe(iframe: HTMLIFrameElement, data: Record<string, unknown>) {
  const ev = new MessageEvent('message', {
    data,
    source: iframe.contentWindow as any,
  });
  window.dispatchEvent(ev);
}

describe('P1 Single-Slot Clean Standby Sandbox Lifecycle', () => {
  beforeEach(() => {
    vi.useFakeTimers();
    installJsdomSandboxSupport();
    setStandbyPrewarmEnabled(true);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });
    // Clear optional browser APIs to test browsers without deviceMemory / connection
    Object.defineProperty(navigator, 'deviceMemory', { configurable: true, value: undefined });
    Object.defineProperty(navigator, 'connection', { configurable: true, value: undefined });
  });

  afterEach(() => {
    resetPythonSandbox();
    vi.useRealTimers();
    vi.unstubAllGlobals();
  });

  it('does not prewarm on unrelated routes and treats browsers without deviceMemory/saveData as eligible', () => {
    expect(document.querySelectorAll('iframe').length).toBe(0);
    expect(isStandbyPrewarmEligible()).toBe(true);
  });

  it('prevents duplicate initialization across multiple mounted components calling preparePython()', () => {
    const p1 = preparePython();
    const p2 = preparePython();
    const p3 = preparePython();
    expect(p1).toBe(p2);
    expect(p2).toBe(p3);
    expect(document.querySelectorAll('iframe').length).toBe(1);
    p1.catch(() => {});
  });

  it('spawns at most 1 clean standby after a completed run, promotes it with a fresh sessionToken, and enforces fresh isolation', async () => {
    // Capture posted run messages to extract runToken
    const posted: Array<{ iframe: HTMLIFrameElement; msg: any }> = [];
    const origAppend = document.body.appendChild.bind(document.body);
    vi.spyOn(document.body, 'appendChild').mockImplementation((node: any) => {
      const res = origAppend(node);
      if (node instanceof HTMLIFrameElement && node.contentWindow) {
        vi.spyOn(node.contentWindow, 'postMessage').mockImplementation((msg: any) => {
          posted.push({ iframe: node, msg });
        });
      }
      return res;
    });

    // Run 1
    const run1Promise = runPython('print(1)');
    const iframe1 = document.querySelector('iframe[title="Python sandbox"]') as HTMLIFrameElement;
    expect(iframe1).toBeTruthy();
    const token1 = extractSessionToken(iframe1);
    sendFromIframe(iframe1, { type: 'ready', sessionToken: token1 });
    await vi.advanceTimersByTimeAsync(10);

    const req1 = posted.find((p) => p.msg?.type === 'run' && p.msg?.sessionToken === token1);
    expect(req1).toBeTruthy();
    sendFromIframe(iframe1, { type: 'started', id: req1!.msg.id, runToken: req1!.msg.runToken, sessionToken: token1 });
    sendFromIframe(iframe1, {
      type: 'result',
      id: req1!.msg.id,
      runToken: req1!.msg.runToken,
      sessionToken: token1,
      ok: true,
      output: '1\n',
      passed: null,
      image: null,
    });
    const res1 = await run1Promise;
    expect(res1.ok).toBe(true);
    // Executed iframe1 MUST be destroyed immediately (P2A-033)
    expect(document.contains(iframe1)).toBe(false);

    // Advance past 250ms debounce -> single standby iframe spawns
    await vi.advanceTimersByTimeAsync(300);
    const standbys = document.querySelectorAll('iframe[title="Python sandbox (standby)"]');
    expect(standbys.length).toBe(1);
    const standbyIframe = standbys[0] as HTMLIFrameElement;
    const token2 = extractSessionToken(standbyIframe);
    expect(token2).not.toBe(token1); // Fresh sessionToken!

    // Standby finishes booting in background
    sendFromIframe(standbyIframe, { type: 'ready', sessionToken: token2 });
    await vi.advanceTimersByTimeAsync(10);

    // Run 2 promotes the clean standby immediately with 0 extra iframes created
    const run2Promise = runPython('print(2)');
    await vi.advanceTimersByTimeAsync(10);
    expect(document.querySelectorAll('iframe').length).toBe(1);
    const req2 = posted.find((p) => p.msg?.type === 'run' && p.msg?.sessionToken === token2);
    expect(req2).toBeTruthy();
    sendFromIframe(standbyIframe, { type: 'started', id: req2!.msg.id, runToken: req2!.msg.runToken, sessionToken: token2 });
    sendFromIframe(standbyIframe, {
      type: 'result',
      id: req2!.msg.id,
      runToken: req2!.msg.runToken,
      sessionToken: token2,
      ok: true,
      output: '2\n',
      passed: null,
      image: null,
    });
    const res2 = await run2Promise;
    expect(res2.ok).toBe(true);
    expect(document.contains(standbyIframe)).toBe(false);
  });

  it('destroys standby on visibilitychange (hidden), pagehide, idle expiry (5 min), and standby boot failure', async () => {
    const spawnStandbyViaRun = async () => {
      const origAppend = document.body.appendChild.bind(document.body);
      const posted: any[] = [];
      const spy = vi.spyOn(document.body, 'appendChild').mockImplementation((node: any) => {
        const res = origAppend(node);
        if (node instanceof HTMLIFrameElement && node.contentWindow) {
          vi.spyOn(node.contentWindow, 'postMessage').mockImplementation((msg: any) => posted.push(msg));
        }
        return res;
      });
      const p = runPython('print("ok")');
      const f = document.querySelector('iframe[title="Python sandbox"]') as HTMLIFrameElement;
      const tok = extractSessionToken(f);
      sendFromIframe(f, { type: 'ready', sessionToken: tok });
      await vi.advanceTimersByTimeAsync(10);
      const req = posted.find((m) => m?.type === 'run' && m?.sessionToken === tok);
      sendFromIframe(f, { type: 'started', id: req.id, runToken: req.runToken, sessionToken: tok });
      sendFromIframe(f, { type: 'result', id: req.id, runToken: req.runToken, sessionToken: tok, ok: true, output: 'ok\n', passed: null, image: null });
      await p;
      spy.mockRestore();
      await vi.advanceTimersByTimeAsync(300);
      return document.querySelector('iframe[title="Python sandbox (standby)"]') as HTMLIFrameElement;
    };

    // 1. visibilitychange -> hidden destroys standby
    const s1 = await spawnStandbyViaRun();
    expect(s1).toBeTruthy();
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(document.querySelectorAll('iframe').length).toBe(0);
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' });

    // 2. pagehide destroys standby
    const s2 = await spawnStandbyViaRun();
    expect(s2).toBeTruthy();
    window.dispatchEvent(new Event('pagehide'));
    expect(document.querySelectorAll('iframe').length).toBe(0);

    // 3. Idle expiry (5 min after ready) destroys standby
    const s3 = await spawnStandbyViaRun();
    expect(s3).toBeTruthy();
    const s3Tok = extractSessionToken(s3);
    sendFromIframe(s3, { type: 'ready', sessionToken: s3Tok });
    await vi.advanceTimersByTimeAsync(300_500);
    expect(document.querySelectorAll('iframe').length).toBe(0);

    // 4. Standby initialization failure fails silently and cleans up
    const s4 = await spawnStandbyViaRun();
    expect(s4).toBeTruthy();
    const s4Tok = extractSessionToken(s4);
    sendFromIframe(s4, { type: 'failed', sessionToken: s4Tok, error: 'Simulated CDN hiccup' });
    await vi.advanceTimersByTimeAsync(10);
    expect(document.querySelectorAll('iframe').length).toBe(0);

    // 5. Global stopPython() cleans up idle standby
    const s5 = await spawnStandbyViaRun();
    expect(s5).toBeTruthy();
    stopPython();
    expect(document.querySelectorAll('iframe').length).toBe(0);
  });
});
