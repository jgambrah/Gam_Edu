/**
 * Unit tests for the strictly read-only stale credit-ledger diagnostic script (P2A-036 / P2A-042).
 * Verifies chargedAt handling, invalid timestamps, recent entries, completed/refunded entries,
 * malformed records, and CLI rejection of --apply.
 */
import { execFileSync } from 'node:child_process';
import { resolve } from 'node:path';
import { describe, expect, it } from 'vitest';
import { scanStaleLedgerEntries } from '../../scripts/migrations/reconcile-stale-credits.mjs';

const SCRIPT = resolve(__dirname, '../../scripts/migrations/reconcile-stale-credits.mjs');

describe('P2A-036 / P2A-042: reconcile-stale-credits.mjs strictly read-only diagnostics', () => {
  const now = 1_800_000_000_000;
  const min = 60_000;

  it('selects stale charged entries via chargedAt (Date, numeric ms, or Firestore Timestamp) and ignores recent/completed/malformed records', () => {
    const entries = [
      // Valid stale entries (should be selected)
      { id: 'stale-num', data: { status: 'charged', amount: 10, chargedAt: now - 30 * min, reason: 'analytics' } },
      { id: 'stale-date', data: { status: 'charged', amount: 2, chargedAt: new Date(now - 20 * min), reason: 'trivia' } },
      {
        id: 'stale-ts',
        data: { status: 'charged', amount: 5, chargedAt: { toMillis: () => now - 45 * min }, reason: 'detective' },
      },
      // Recent (< 15 min) — must NOT be selected
      { id: 'recent', data: { status: 'charged', amount: 10, chargedAt: now - 5 * min } },
      // Completed / refunded — must NOT be selected
      { id: 'completed', data: { status: 'completed', amount: 10, chargedAt: now - 60 * min } },
      { id: 'refunded', data: { status: 'refunded', amount: 10, chargedAt: now - 60 * min } },
      // Invalid / missing timestamps — must NOT be selected
      { id: 'no-ts', data: { status: 'charged', amount: 10 } },
      { id: 'nan-ts', data: { status: 'charged', amount: 10, chargedAt: Number.NaN } },
      { id: 'bad-str-ts', data: { status: 'charged', amount: 10, chargedAt: 'not-a-timestamp' } },
      { id: 'neg-ts', data: { status: 'charged', amount: 10, chargedAt: -1000 } },
      // Malformed amounts — must NOT be selected
      { id: 'zero-amt', data: { status: 'charged', amount: 0, chargedAt: now - 60 * min } },
      { id: 'neg-amt', data: { status: 'charged', amount: -5, chargedAt: now - 60 * min } },
      { id: 'nan-amt', data: { status: 'charged', amount: 'abc', chargedAt: now - 60 * min } },
      null,
    ];

    const report = scanStaleLedgerEntries(entries, { nowMs: now, olderThanMinutes: 15 });
    expect(report.mode).toBe('DRY_RUN_ONLY');
    expect(report.refundedCount).toBe(0);
    expect(report.staleCount).toBe(3);
    expect(report.totalCredits).toBe(17);
    expect(report.candidates.map((c: any) => c.id)).toEqual(['stale-num', 'stale-date', 'stale-ts']);
  });

  it('enforces a minimum 15-minute threshold even if caller passes a smaller value', () => {
    const entries = [
      { id: 'ten-min-old', data: { status: 'charged', amount: 10, chargedAt: now - 10 * min } },
    ];
    const report = scanStaleLedgerEntries(entries, { nowMs: now, olderThanMinutes: 1 });
    expect(report.olderThanMinutes).toBe(15);
    expect(report.staleCount).toBe(0);
  });

  it('rejects --apply at the CLI with exit code 1 and performs zero writes', () => {
    let exitCode = 0;
    let stderr = '';
    try {
      execFileSync(process.execPath, [SCRIPT, '--schoolId=demo-school', '--apply'], {
        encoding: 'utf8',
        stdio: ['ignore', 'pipe', 'pipe'],
      });
    } catch (err: any) {
      exitCode = err.status ?? 1;
      stderr = String(err.stderr || '');
    }
    expect(exitCode).toBe(1);
    expect(stderr).toMatch(/--apply is disabled by policy/i);
  });
});
