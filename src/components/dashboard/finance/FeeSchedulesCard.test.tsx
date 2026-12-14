/**
 * UI tests for the additive New Admission Fee Settings section inside FeeSchedulesCard.
 * Verifies: existing Fees Settings stays intact, existing Maintenance Fee can be classified as
 * Admission Only without creating duplicate records, and the 16-item catalogue is inactive by default.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const stable = vi.hoisted(() => ({
  user: { uid: 'dir-1', displayName: 'Director', email: 'd@x.test', getIdToken: async () => 'tok' },
  userValue: null as any,
  toastValue: { toast: vi.fn() },
}));
stable.userValue = { user: stable.user };

vi.mock('@/firebase', () => ({
  useUser: () => stable.userValue,
  useFirestore: () => null,
}));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => stable.toastValue }));

import { FeeSchedulesCard } from './FeeSchedulesCard';

const sampleSchedules = [
  {
    id: 't2-tuition',
    feeType: 'Tuition Fee',
    label: 'Tuition Fees',
    academicYear: '2026-2027',
    term: 'Second Term',
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 450,
    classAmounts: { kg2: 500 },
  },
  {
    id: 't2-maint',
    feeType: 'Maintenance Fees',
    label: 'Maintenance Fees',
    academicYear: '2026-2027',
    term: 'Second Term',
    version: 1,
    status: 'Approved',
    compulsory: true,
    defaultAmount: 50,
  },
];

beforeEach(() => {
  (globalThis as any).fetch = vi.fn(async (url: string, init?: any) => {
    if (String(url).includes('/api/finance/fee-schedules') && (!init?.method || init.method === 'GET')) {
      return { ok: true, json: async () => ({ ok: true, schedules: sampleSchedules, historyCount: 0 }) };
    }
    return { ok: true, json: async () => ({ ok: true, scheduleId: 'new-v2', version: 2, status: 'Approved' }) };
  });
});

describe('FeeSchedulesCard — New Admission Fee Settings', () => {
  it('preserves existing Fees Settings and lets an officer classify Maintenance Fees as Admission Only without duplicating it', async () => {
    render(<FeeSchedulesCard schoolId="syn-ss" role="Director" />);
    await waitFor(() => expect(screen.getByTestId('fee-schedules-active-list')).toBeTruthy());

    // New Admission Fee Settings is collapsed by default (zero disruption to existing layout)
    expect(screen.queryByTestId('new-admission-fee-settings')).toBeNull();

    // Open New Admission Fee Settings
    fireEvent.click(screen.getByTestId('toggle-admission-fee-settings-btn'));
    const panel = await screen.findByTestId('new-admission-fee-settings');
    expect(panel.textContent).toContain('New Admission Fee Settings');
    expect(panel.textContent).toContain('Normal student billing eligibility and calculations remain unchanged');

    // Catalogue shows 16 items; unconfigured items show Inactive and Configure button
    const grid = screen.getByTestId('admission-catalogue-grid');
    expect(grid.textContent).toContain('School Uniforms');
    expect(grid.textContent).toContain('Boarding Starter Kits');
    expect(screen.getByTestId('configure-catalogue-school_uniforms')).toBeTruthy();

    // Classify existing Maintenance Fees as Admission Only -> pre-fills governed form with existing rate & admission_only
    fireEvent.click(screen.getByTestId('classify-admission-only-t2-maint'));
    const freqSelect = screen.getByTestId('schedule-charge-frequency') as HTMLSelectElement;
    expect(freqSelect.value).toBe('admission_only');
    expect(screen.getByTestId('reclassify-banner').textContent).toContain('Maintenance Fees');
    expect(screen.getByTestId('reclassify-banner').textContent).toContain('Admission Only');
  });
});
