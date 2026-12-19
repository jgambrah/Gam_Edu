/**
 * Unit & negative tests for the manifest-driven Python adversarial CI gate (P2A-044).
 * Verifies exact mandatory case set, uniqueness, classification, EXPECTED_LIMITATION allowlist,
 * implementation SHA, harness SHA-256, browser identity, selftest isolation, and record completeness.
 */
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { validateAdversarialEvidence } from '../../../scripts/audit/verify-python-adversarial-gate.mjs';

const manifest = JSON.parse(
  readFileSync(resolve(__dirname, '../../../scripts/audit/python-adversarial-manifest.json'), 'utf8'),
);

const HEAD_SHA = '47e4fcdbe735613f226747d7a5a1cfbbc8a8f484';
const HARNESS_SHA = manifest.expectedHarnessSha256;

function makeReport(browser: 'chromium' | 'webkit' | 'firefox', overrides: Record<string, any> = {}) {
  const results = manifest.mandatoryCaseIds.map((id: string) => ({
    id,
    group: 'security',
    title: `Case ${id}`,
    mandatory: true,
    status: manifest.expectedLimitationAllowlist.includes(id) ? 'EXPECTED_LIMITATION' : 'PASS',
    detail: { ok: true },
  }));
  // Include an informational case alongside mandatory ones
  results.push({
    id: 'REC3',
    group: 'worker-recycling',
    title: 'Informational timing',
    mandatory: false,
    status: 'PASS',
    detail: { wallMs: [1800, 1750] },
  });
  return {
    harnessSha256: HARNESS_SHA,
    runnerSha256: 'abc123',
    repoHead: HEAD_SHA,
    browser:
      browser === 'chromium'
        ? 'chromium 159.0.0'
        : browser === 'webkit'
          ? 'webkit 27.2'
          : 'firefox 135.0',
    selftest: false,
    bootGate: true,
    tally: { PASS: 28, EXPECTED_LIMITATION: 2 },
    results,
    ...overrides,
  };
}

function makeValidBundle() {
  return {
    reportsByBrowser: {
      chromium: makeReport('chromium'),
      webkit: makeReport('webkit'),
      firefox: makeReport('firefox'),
    },
    manifest,
    expectedRepoHead: HEAD_SHA,
    expectedHarnessSha256: HARNESS_SHA,
    selftestReport: { selftest: true, selftestOk: true, bootGate: false },
  };
}

describe('P2A-044: manifest-driven Python adversarial CI gate', () => {
  it('accepts valid Chromium + WebKit + Firefox reports matching the exact versioned manifest', () => {
    const res = validateAdversarialEvidence(makeValidBundle());
    expect(res.ok).toBe(true);
    expect(res.errors).toEqual([]);
  });

  it('rejects a bundle missing a required browser (e.g. Firefox)', () => {
    const bundle = makeValidBundle();
    delete (bundle.reportsByBrowser as Record<string, unknown>).firefox;
    const res = validateAdversarialEvidence(bundle);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => /firefox/i.test(e))).toBe(true);
  });

  it('rejects a missing mandatory case ID', () => {
    const bundle = makeValidBundle();
    bundle.reportsByBrowser.chromium.results = bundle.reportsByBrowser.chromium.results.filter(
      (r: any) => r.id !== 'V24',
    );
    const res = validateAdversarialEvidence(bundle);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => /Missing mandatory case ID: "V24"/.test(e))).toBe(true);
  });

  it('rejects duplicate case IDs even when mandatory count is met', () => {
    const bundle = makeValidBundle();
    const v1 = bundle.reportsByBrowser.webkit.results.find((r: any) => r.id === 'V1');
    bundle.reportsByBrowser.webkit.results.push({ ...v1 });
    const res = validateAdversarialEvidence(bundle);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => /Duplicate case ID.*"V1"/.test(e))).toBe(true);
  });

  it('rejects a substituted mandatory case ID (same total count 29, wrong ID)', () => {
    const bundle = makeValidBundle();
    const idx = bundle.reportsByBrowser.chromium.results.findIndex((r: any) => r.id === 'V22');
    bundle.reportsByBrowser.chromium.results[idx] = {
      ...bundle.reportsByBrowser.chromium.results[idx],
      id: 'V999_FAKE',
    };
    const res = validateAdversarialEvidence(bundle);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => /Unexpected\/substituted mandatory case ID.*"V999_FAKE"/.test(e))).toBe(true);
    expect(res.errors.some((e: string) => /Missing mandatory case ID: "V22"/.test(e))).toBe(true);
  });

  it('rejects EXPECTED_LIMITATION on any case outside the explicit allowlist (V6, V7)', () => {
    const bundle = makeValidBundle();
    const v3 = bundle.reportsByBrowser.chromium.results.find((r: any) => r.id === 'V3');
    v3.status = 'EXPECTED_LIMITATION';
    const res = validateAdversarialEvidence(bundle);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => /"V3".*NOT in expectedLimitationAllowlist/.test(e))).toBe(true);
  });

  it('rejects a mandatory case downgraded to mandatory=false', () => {
    const bundle = makeValidBundle();
    const ctx2 = bundle.reportsByBrowser.webkit.results.find((r: any) => r.id === 'CTX2');
    ctx2.mandatory = false;
    const res = validateAdversarialEvidence(bundle);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => /"CTX2".*downgraded to mandatory=false/.test(e))).toBe(true);
  });

  it('rejects any mandatory FAIL, INCONCLUSIVE, or NOT_RUN status', () => {
    for (const badStatus of ['FAIL', 'INCONCLUSIVE', 'NOT_RUN']) {
      const bundle = makeValidBundle();
      const v10 = bundle.reportsByBrowser.chromium.results.find((r: any) => r.id === 'V10');
      v10.status = badStatus;
      const res = validateAdversarialEvidence(bundle);
      expect(res.ok).toBe(false);
      expect(res.errors.some((e: string) => e.includes(`status=${badStatus}`))).toBe(true);
    }
  });

  it('rejects mismatched repoHead, harnessSha256, browser identity, or selftest overwrite', () => {
    const b1 = makeValidBundle();
    b1.reportsByBrowser.chromium.repoHead = '0000000000000000000000000000000000000000';
    expect(validateAdversarialEvidence(b1).ok).toBe(false);

    const b2 = makeValidBundle();
    b2.reportsByBrowser.webkit.harnessSha256 = 'deadbeef';
    expect(validateAdversarialEvidence(b2).ok).toBe(false);

    const b3 = makeValidBundle();
    b3.reportsByBrowser.webkit.browser = 'chromium 159.0.0';
    expect(validateAdversarialEvidence(b3).ok).toBe(false);

    const b4 = makeValidBundle();
    b4.reportsByBrowser.chromium.selftest = true;
    expect(validateAdversarialEvidence(b4).ok).toBe(false);
  });

  it('rejects incomplete result records missing required fields', () => {
    const bundle = makeValidBundle();
    const p0 = bundle.reportsByBrowser.chromium.results.find((r: any) => r.id === 'P0');
    delete p0.detail;
    const res = validateAdversarialEvidence(bundle);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => /Incomplete or malformed result record/.test(e))).toBe(true);
  });

  it('rejects missing selftest.json when requireSelftest=true (CI self-test integrity)', () => {
    const bundle = { ...makeValidBundle(), selftestReport: null, requireSelftest: true };
    const res = validateAdversarialEvidence(bundle);
    expect(res.ok).toBe(false);
    expect(res.errors.some((e: string) => /Missing required self-test report/i.test(e))).toBe(true);
  });
});
