#!/usr/bin/env node
/**
 * ACAD-12: Permanent Academic Calculation Integrity Gate
 *
 * Enforces:
 *  1. Manifest integrity (every mandatory academic test suite exists on disk).
 *  2. Test exclusion & focused-test safeguards (zero .skip / .only / .todo / xit / fit / skipIf).
 *  3. Exact-rational mathematical oracles, calculation invariants, historical config/provenance,
 *     official record preservation, snapshot freshness, ranking/completeness, and validation suites
 *     via Vitest JSON output with strict minimum test count floor & zero pending/failed tests.
 *  4. Meaningful negative controls proving weakened/pre-fix mutants fail while production passes.
 *  5. Dual firestore.rules byte-for-byte parity check.
 *  6. Optional Firestore emulator rules execution (--with-rules) when Java/emulators are available.
 *
 * Fails closed (non-zero exit code) on ANY violation or command failure.
 */
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawnSync } from 'node:child_process';

const ROOT = process.cwd();
const MANIFEST_PATH = path.resolve(ROOT, 'scripts/audit/academic-integrity-manifest.json');
const WITH_RULES = process.argv.includes('--with-rules');

// ---- Hard-coded floors: editing the manifest alone can NEVER weaken the gate (ACAD-12). ----
const REQUIRED_VITEST_SUITES = {
  'src/lib/__tests__/audit-academic-oracle-p2.test.ts': 23,
  'src/lib/__tests__/audit-academic-report-integrity.test.ts': 19,
  'src/lib/academic-source-selection.test.ts': 25,
  'src/lib/academic-phase2-integrity.test.ts': 29,
  'src/lib/__tests__/audit-academic-p2-acceptance.test.ts': 40,
  'src/lib/__tests__/audit-academic-p2-freshness.test.ts': 10,
  'src/lib/__tests__/audit-academic-p2-ranked-rows.test.ts': 4,
};
const REQUIRED_RULES_SUITES = [
  'tests/rules/academic-integrity.rules.test.ts',
  'tests/rules/academic-bonus-policy.rules.test.ts',
];
const HARD_MIN_EXECUTED_TESTS = 145;
const HARD_MIN_RULES_TESTS = 28;
// An expected-failure proof (it.fails) may never exist in a mandatory suite, whatever the manifest says.
const HARD_FORBIDDEN_TOKENS = ['\\.fails\\s*\\(', '\\.skip\\s*\\(', '\\.only\\s*\\(', '\\.todo\\s*\\('];
const LEDGER_PATH = 'docs/audit/2026-12-15/ACADEMIC_ACCEPTANCE_LEDGER.json';
const LEDGER_TEST_NAME = 'there are ZERO it.fails in this suite and the ledger records zero open items';

function fail(msg) {
  console.error(`\n[ACAD-12 GATE FAIL] ${msg}`);
  process.exit(1);
}

function stripComments(source) {
  // Strip block comments and single-line comments while preserving line structure
  return source
    .replace(/\/\*[\s\S]*?\*\//g, '')
    .replace(/(^|[^:\\])\/\/.*$/gm, '$1');
}

function runCmd(cmd, args, label) {
  console.log(`\n>>> ${label}: ${cmd} ${args.join(' ')}`);
  const isWin = process.platform === 'win32';
  const res = spawnSync(cmd, args, {
    cwd: ROOT,
    stdio: 'inherit',
    shell: isWin,
  });
  if (res.error) {
    fail(`${label} failed to spawn: ${res.error.message}`);
  }
  if (typeof res.status !== 'number' || res.status !== 0) {
    fail(`${label} exited with non-zero status ${res.status}`);
  }
}

console.log('======================================================================');
console.log(' GAM EDU — Permanent Academic Calculation Integrity Gate (ACAD-12)');
console.log('======================================================================');

// 1. Load manifest
if (!fs.existsSync(MANIFEST_PATH)) {
  fail(`Missing manifest: ${MANIFEST_PATH}`);
}
const manifest = JSON.parse(fs.readFileSync(MANIFEST_PATH, 'utf8'));
const allMandatoryFiles = [
  ...(manifest.mandatoryVitestSuites || []),
  ...(manifest.mandatoryRulesSuites || []),
];
if (allMandatoryFiles.length === 0) {
  fail('Manifest lists no mandatory test suites.');
}
for (const req of Object.keys(REQUIRED_VITEST_SUITES)) {
  if (!(manifest.mandatoryVitestSuites || []).includes(req)) fail(`Manifest dropped a required Vitest suite: ${req}`);
}
for (const req of REQUIRED_RULES_SUITES) {
  if (!(manifest.mandatoryRulesSuites || []).includes(req)) fail(`Manifest dropped a required rules suite: ${req}`);
}
if (Number(manifest.minExecutedTests || 0) < HARD_MIN_EXECUTED_TESTS) {
  fail(`Manifest floor minExecutedTests=${manifest.minExecutedTests} is below the hard-coded floor ${HARD_MIN_EXECUTED_TESTS}.`);
}
if ((manifest.expectedFailureLedger || []).length > 0 || (manifest.coordinatedAuditSuitesPendingReconciliation || []).length > 0) {
  fail('Unresolved expected-failure proofs or suites pending reconciliation remain in the manifest.');
}
// Expected-failure ledger must record ZERO open items.
const ledgerFile = path.resolve(ROOT, LEDGER_PATH);
if (!fs.existsSync(ledgerFile)) fail(`Expected-failure ledger missing: ${LEDGER_PATH}`);
const ledger = JSON.parse(fs.readFileSync(ledgerFile, 'utf8'));
if (!Array.isArray(ledger.open) || ledger.open.length !== 0 || Number(ledger.expectedItFailsInAcceptanceSuite) !== 0) {
  fail(`Expected-failure ledger lists unresolved items (open.length=${ledger.open?.length}).`);
}
console.log('[OK] Expected-failure ledger records zero open items.');

// 2. Verify existence + scan for test exclusion / focused-test tokens
const forbiddenRegexes = [...new Set([...HARD_FORBIDDEN_TOKENS, ...(manifest.forbiddenTestTokens || [])])].map((pat) => new RegExp(pat, 'g'));
const violations = [];

for (const relPath of allMandatoryFiles) {
  const fullPath = path.resolve(ROOT, relPath);
  if (!fs.existsSync(fullPath)) {
    fail(`Mandatory academic integrity test file missing: ${relPath}`);
  }
  const raw = fs.readFileSync(fullPath, 'utf8');
  const codeOnly = stripComments(raw);
  for (const re of forbiddenRegexes) {
    re.lastIndex = 0;
    const match = re.exec(codeOnly);
    if (match) {
      violations.push(`${relPath}: forbidden test modifier "${match[0]}" (pattern ${re})`);
    }
  }
}

if (violations.length > 0) {
  fail(`Test exclusion / focused-test safeguard triggered:\n  - ${violations.join('\n  - ')}`);
}
console.log(`[OK] Safeguard scan clean across ${allMandatoryFiles.length} mandatory suite(s) (0 skip/only/todo tokens).`);

// 3. Verify firestore.rules and src/firestore.rules parity
const rootRules = path.resolve(ROOT, 'firestore.rules');
const srcRules = path.resolve(ROOT, 'src/firestore.rules');
if (!fs.existsSync(rootRules) || !fs.existsSync(srcRules)) {
  fail('Missing firestore.rules or src/firestore.rules.');
}
if (!fs.readFileSync(rootRules).equals(fs.readFileSync(srcRules))) {
  fail('firestore.rules and src/firestore.rules differ! Both copies must be byte-for-byte identical.');
}
console.log('[OK] firestore.rules and src/firestore.rules are byte-for-byte identical.');

// 4. Execute mandatory Vitest suites with JSON report and verify counts & exit status
const reportFile = path.join(os.tmpdir(), `acad-integrity-gate-${Date.now()}.json`);
const vitestArgs = [
  'vitest',
  'run',
  ...manifest.mandatoryVitestSuites,
  '--reporter=verbose',
  '--reporter=json',
  `--outputFile=${reportFile}`,
];
runCmd('npx', vitestArgs, 'Mandatory Academic Integrity & Exact-Rational Oracle Suites');

if (!fs.existsSync(reportFile)) {
  fail(`Vitest JSON report not generated at ${reportFile}`);
}
const report = JSON.parse(fs.readFileSync(reportFile, 'utf8'));
try {
  fs.unlinkSync(reportFile);
} catch {
  // ignore cleanup warning
}

const numPassed = Number(report.numPassedTests || 0);
const numFailed = Number(report.numFailedTests || 0);
const numPending = Number(report.numPendingTests || 0);
const numTodo = Number(report.numTodoTests || 0);
const numFailedSuites = Number(report.numFailedTestSuites || 0);
const executedSuiteNames = (report.testResults || []).map((r) => path.resolve(r.name));

if (numFailedSuites > 0 || numFailed > 0) {
  fail(`Academic suites reported failures: failedSuites=${numFailedSuites}, failedTests=${numFailed}`);
}
if (numPending > 0 || numTodo > 0) {
  fail(`Skipped/pending/todo tests detected at runtime: pending=${numPending}, todo=${numTodo}`);
}
if (numPassed < Math.max(Number(manifest.minExecutedTests || 1), HARD_MIN_EXECUTED_TESTS)) {
  fail(`Executed passing tests (${numPassed}) fell below mandatory floor (${Math.max(Number(manifest.minExecutedTests || 1), HARD_MIN_EXECUTED_TESTS)}).`);
}
// The ledger test must have actually EXECUTED and passed (a deleted or skipped ledger test must not pass silently).
{
  const accAbs = path.resolve(ROOT, 'src/lib/__tests__/audit-academic-p2-acceptance.test.ts');
  const acc = (report.testResults || []).find((r) => path.resolve(r.name) === accAbs);
  const ran = (acc?.assertionResults || []).some((a) => a.status === 'passed' && String(a.title || a.fullName || '').includes(LEDGER_TEST_NAME));
  if (!ran) fail('Expected-failure ledger test did not execute and pass in the acceptance suite.');
  console.log('[OK] Expected-failure ledger test executed and passed.');
}

const perSuiteMinTests = manifest.perSuiteMinTests || {};
for (const relPath of manifest.mandatoryVitestSuites) {
  const expectedAbs = path.resolve(ROOT, relPath);
  const matched = (report.testResults || []).find((r) => path.resolve(r.name) === expectedAbs);
  if (!matched) {
    fail(`Mandatory suite did not execute in Vitest run: ${relPath}`);
  }
  const suitePassed = (matched.assertionResults || []).filter((a) => a.status === 'passed').length;
  const requiredFloor = Math.max(Number(perSuiteMinTests[relPath] || 1), REQUIRED_VITEST_SUITES[relPath] || 1);
  if (suitePassed < requiredFloor) {
    fail(`Mandatory suite ${relPath} passed ${suitePassed} assertions, below required per-suite floor ${requiredFloor}.`);
  }
}

console.log(
  `[OK] Vitest gate verified: ${executedSuiteNames.length}/${manifest.mandatoryVitestSuites.length} suites, ` +
  `${numPassed} passed (>= ${manifest.minExecutedTests} floor), 0 failed, 0 skipped/todo.`
);

// 5. Meaningful negative controls
runCmd(
  'npx',
  ['tsx', 'scripts/audit/academic-integrity-negative-controls.ts'],
  'ACAD-12 Meaningful Negative Controls'
);

// 6. Optional Firestore emulator rules suite (mandatory in CI via --with-rules)
// Uses pinned firebase-tools@15.35.0 and firebase.emulators.json matching package.json `test:rules`.
if (WITH_RULES) {
  const rulesReport = path.join(os.tmpdir(), `acad-rules-gate-${Date.now()}.json`);
  runCmd(
    'npx',
    [
      '--yes',
      'firebase-tools@15.35.0',
      'emulators:exec',
      '--only',
      'firestore',
      '--project',
      'demo-gam-edu',
      '--config',
      'firebase.emulators.json',
      `npx vitest run --config vitest.rules.config.ts ${manifest.mandatoryRulesSuites.join(' ')} --reporter=verbose --reporter=json --outputFile=${rulesReport}`,
    ],
    'ACAD-12 Firestore Emulator Security Rules Suites (all mandatory rules suites)'
  );
  if (!fs.existsSync(rulesReport)) fail('Rules emulator JSON report was not generated.');
  const rr = JSON.parse(fs.readFileSync(rulesReport, 'utf8'));
  try { fs.unlinkSync(rulesReport); } catch { /* ignore */ }
  if (Number(rr.numFailedTests || 0) > 0 || Number(rr.numFailedTestSuites || 0) > 0) fail('Rules emulator reported failures.');
  if (Number(rr.numPendingTests || 0) > 0 || Number(rr.numTodoTests || 0) > 0) fail('Rules emulator reported skipped/todo tests.');
  if (Number(rr.numPassedTests || 0) < Math.max(Number(manifest.minRulesTests || 1), HARD_MIN_RULES_TESTS)) {
    fail(`Rules emulator executed ${rr.numPassedTests} passing tests, below the floor ${Math.max(Number(manifest.minRulesTests || 1), HARD_MIN_RULES_TESTS)}.`);
  }
  for (const rel of REQUIRED_RULES_SUITES) {
    const abs = path.resolve(ROOT, rel);
    if (!(rr.testResults || []).some((r) => path.resolve(r.name) === abs && (r.assertionResults || []).length > 0)) fail(`Rules suite did not execute: ${rel}`);
  }
  console.log(`[OK] Rules emulator verified: ${rr.numPassedTests} passed across ${REQUIRED_RULES_SUITES.length} suites.`);
} else {
  console.log('[INFO] Firestore emulator rules check skipped locally (pass --with-rules or run in CI).');
}

console.log('\n[ACAD-12 GATE PASS] All Permanent Academic Calculation Integrity Gate checks succeeded.');
