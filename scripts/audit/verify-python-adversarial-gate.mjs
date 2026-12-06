/**
 * Manifest-driven Python adversarial CI gate verifier (P2A-044).
 *
 * Verifies per-browser JSON evidence produced by docs/audit/2026-12-05/evidence/python-sandbox-adv.mjs
 * against the versioned mandatory manifest (scripts/audit/python-adversarial-manifest.json).
 *
 * Checks enforced for every required browser:
 *  1. Exact mandatory case set (fails on missing, extra, or substituted mandatory IDs).
 *  2. Unique case IDs across all result records.
 *  3. Correct mandatory classifications (manifest IDs must be marked mandatory=true).
 *  4. Explicit allowlist of EXPECTED_LIMITATION (only allowlisted IDs may report EXPECTED_LIMITATION).
 *  5. Exact implementation SHA (repoHead === expectedRepoHead).
 *  6. Exact executed harness SHA-256 (matches both expectedHarnessSha256 and manifest).
 *  7. Correct browser identity, selftest === false, and bootGate === true.
 *  8. Complete result records (id, group, title, mandatory, status, detail).
 *  9. Zero mandatory FAIL, INCONCLUSIVE, or NOT_RUN.
 *
 * Usage:
 *   node scripts/audit/verify-python-adversarial-gate.mjs \
 *     --dir=test-results/python-adv \
 *     --manifest=scripts/audit/python-adversarial-manifest.json \
 *     --head=<git-sha> \
 *     --harness-sha256=<sha256>
 */
import fs from 'node:fs';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const VALID_STATUSES = new Set(['PASS', 'FAIL', 'INCONCLUSIVE', 'NOT_RUN', 'EXPECTED_LIMITATION']);

/**
 * Pure validator function (exported for deterministic unit and negative testing).
 * @param {{ reportsByBrowser: any; manifest: any; expectedRepoHead?: string; expectedHarnessSha256?: string; selftestReport?: any; requireSelftest?: boolean }} opts
 */
export function validateAdversarialEvidence({
  reportsByBrowser,
  manifest,
  expectedRepoHead,
  expectedHarnessSha256,
  selftestReport = null,
  requireSelftest = false,
}) {
  const errors = [];

  if (!manifest || !Array.isArray(manifest.mandatoryCaseIds) || manifest.mandatoryCaseIds.length === 0) {
    return { ok: false, errors: ['Manifest is missing or has an empty mandatoryCaseIds list.'] };
  }

  const requiredBrowsers = Array.isArray(manifest.requiredBrowsers) && manifest.requiredBrowsers.length > 0
    ? manifest.requiredBrowsers
    : ['chromium', 'webkit'];
  const mandatorySet = new Set(manifest.mandatoryCaseIds);
  const allowlistSet = new Set(manifest.expectedLimitationAllowlist || []);

  if (mandatorySet.size !== manifest.mandatoryCaseIds.length) {
    errors.push('Manifest itself contains duplicate mandatoryCaseIds.');
  }

  if (
    expectedHarnessSha256 &&
    manifest.expectedHarnessSha256 &&
    expectedHarnessSha256 !== manifest.expectedHarnessSha256
  ) {
    errors.push(
      `Harness SHA-256 mismatch against manifest: executed=${expectedHarnessSha256} manifest=${manifest.expectedHarnessSha256}`,
    );
  }

  for (const browser of requiredBrowsers) {
    const report = reportsByBrowser?.[browser];
    if (!report || typeof report !== 'object') {
      errors.push(`[${browser}] Missing or unreadable adversarial JSON report.`);
      continue;
    }

    if (report.selftest === true) {
      errors.push(`[${browser}] Report was produced in selftest mode (selftest=true); cannot certify real browser run.`);
    }
    if (report.bootGate !== true) {
      errors.push(`[${browser}] bootGate is not true (Pyodide did not initialize cleanly).`);
    }

    const reportedBrowser = typeof report.browser === 'string' ? report.browser.toLowerCase() : '';
    if (!reportedBrowser.startsWith(`${browser.toLowerCase()} `)) {
      errors.push(`[${browser}] Browser identity mismatch: expected prefix "${browser} ", got "${report.browser || ''}".`);
    }

    if (expectedRepoHead && report.repoHead !== expectedRepoHead) {
      errors.push(`[${browser}] Implementation SHA mismatch: expected ${expectedRepoHead}, got ${report.repoHead || 'missing'}.`);
    }

    const targetHarnessHash = expectedHarnessSha256 || manifest.expectedHarnessSha256;
    if (targetHarnessHash && report.harnessSha256 !== targetHarnessHash) {
      errors.push(`[${browser}] Harness SHA-256 mismatch: expected ${targetHarnessHash}, got ${report.harnessSha256 || 'missing'}.`);
    }

    if (!Array.isArray(report.results) || report.results.length === 0) {
      errors.push(`[${browser}] Report contains no results array.`);
      continue;
    }

    const seenIds = new Set();
    const reportedMandatoryIds = new Set();

    for (let i = 0; i < report.results.length; i++) {
      const r = report.results[i];
      if (!r || typeof r !== 'object') {
        errors.push(`[${browser}] Result at index ${i} is not an object.`);
        continue;
      }

      // Completeness check
      if (
        typeof r.id !== 'string' ||
        r.id.trim().length === 0 ||
        typeof r.group !== 'string' ||
        r.group.trim().length === 0 ||
        typeof r.title !== 'string' ||
        r.title.trim().length === 0 ||
        typeof r.mandatory !== 'boolean' ||
        !VALID_STATUSES.has(r.status) ||
        r.detail === undefined ||
        r.detail === null
      ) {
        errors.push(`[${browser}] Incomplete or malformed result record at index ${i} (id=${String(r.id)}).`);
        continue;
      }

      // Uniqueness check
      if (seenIds.has(r.id)) {
        errors.push(`[${browser}] Duplicate case ID detected: "${r.id}".`);
        continue;
      }
      seenIds.add(r.id);

      // Classification check: manifest mandatory cases must be marked mandatory=true
      if (mandatorySet.has(r.id) && r.mandatory !== true) {
        errors.push(`[${browser}] Manifest mandatory case "${r.id}" was downgraded to mandatory=false.`);
      }

      if (r.mandatory === true) {
        reportedMandatoryIds.add(r.id);
        if (!mandatorySet.has(r.id)) {
          errors.push(`[${browser}] Unexpected/substituted mandatory case ID not in manifest: "${r.id}".`);
        }

        if (r.status === 'EXPECTED_LIMITATION') {
          if (!allowlistSet.has(r.id)) {
            errors.push(`[${browser}] Case "${r.id}" reported EXPECTED_LIMITATION but is NOT in expectedLimitationAllowlist.`);
          }
        } else if (r.status !== 'PASS') {
          errors.push(`[${browser}] Mandatory case "${r.id}" did not pass: status=${r.status}.`);
        }
      } else if (r.status === 'EXPECTED_LIMITATION' && !allowlistSet.has(r.id)) {
        errors.push(`[${browser}] Non-mandatory case "${r.id}" reported EXPECTED_LIMITATION outside allowlist.`);
      }
    }

    // Exact mandatory case set check (missing IDs)
    for (const reqId of manifest.mandatoryCaseIds) {
      if (!seenIds.has(reqId)) {
        errors.push(`[${browser}] Missing mandatory case ID: "${reqId}".`);
      } else if (!reportedMandatoryIds.has(reqId)) {
        errors.push(`[${browser}] Mandatory case ID "${reqId}" was not classified as mandatory=true.`);
      }
    }
  }

  if (requireSelftest && !selftestReport) {
    errors.push('[selftest] Missing required self-test report (selftest.json).');
  } else if (selftestReport) {
    if (selftestReport.selftest !== true || selftestReport.selftestOk !== true || selftestReport.bootGate === true) {
      errors.push(
        `[selftest] Self-test report did not prove boot-failure rejection (selftest=${selftestReport.selftest}, selftestOk=${selftestReport.selftestOk}, bootGate=${selftestReport.bootGate}).`,
      );
    }
  }

  return { ok: errors.length === 0, errors };
}

function runCli() {
  const args = Object.fromEntries(
    process.argv.slice(2).map((arg) => {
      const idx = arg.indexOf('=');
      return idx >= 0 ? [arg.slice(0, idx), arg.slice(idx + 1)] : [arg, 'true'];
    }),
  );

  const dir = path.resolve(args['--dir'] || 'test-results/python-adv');
  const manifestPath = path.resolve(args['--manifest'] || 'scripts/audit/python-adversarial-manifest.json');
  const expectedRepoHead = (args['--head'] || '').trim() || undefined;
  const expectedHarnessSha256 = (args['--harness-sha256'] || '').trim() || undefined;
  const requireSelftest = args['--require-selftest'] === 'true';

  if (!fs.existsSync(manifestPath)) {
    console.error(`Manifest file not found: ${manifestPath}`);
    process.exit(1);
  }
  const manifest = JSON.parse(fs.readFileSync(manifestPath, 'utf8'));
  const reportsByBrowser = {};

  for (const browser of manifest.requiredBrowsers || ['chromium', 'webkit']) {
    const filePath = path.join(dir, `adv-results.${browser}.json`);
    if (fs.existsSync(filePath)) {
      try {
        reportsByBrowser[browser] = JSON.parse(fs.readFileSync(filePath, 'utf8'));
      } catch (err) {
        console.error(`Failed to parse ${filePath}:`, err);
        reportsByBrowser[browser] = null;
      }
    }
  }

  let selftestReport = null;
  const selftestPath = path.join(dir, 'selftest.json');
  if (fs.existsSync(selftestPath)) {
    try {
      selftestReport = JSON.parse(fs.readFileSync(selftestPath, 'utf8'));
    } catch {
      selftestReport = { selftest: false, selftestOk: false };
    }
  }

  const verdict = validateAdversarialEvidence({
    reportsByBrowser,
    manifest,
    expectedRepoHead,
    expectedHarnessSha256,
    selftestReport,
    requireSelftest,
  });

  for (const browser of manifest.requiredBrowsers || ['chromium', 'webkit']) {
    const r = reportsByBrowser[browser];
    if (r) {
      const mandCount = Array.isArray(r.results) ? r.results.filter((x) => x && x.mandatory).length : 0;
      console.log(
        `${browser}: browser="${r.browser}" bootGate=${r.bootGate} mandatory=${mandCount}/${manifest.mandatoryCaseIds.length} tally=${JSON.stringify(r.tally)} repoHead=${r.repoHead} harness=${String(r.harnessSha256 || '').slice(0, 12)}`,
      );
    }
  }

  if (!verdict.ok) {
    console.error('ADVERSARIAL CI GATE REJECTED:');
    for (const e of verdict.errors) console.error('  -', e);
    process.exit(1);
  }

  console.log('ADVERSARIAL CI GATE ACCEPTED (all manifest checks passed for all required browsers).');
  process.exit(0);
}

if (process.argv[1] && import.meta.url === pathToFileURL(path.resolve(process.argv[1])).href) {
  runCli();
}
