/**
 * UI behaviour of the two owner-requested improvements (synthetic data, no live payment, no database):
 *  - Request MoMo Payment: one-time operational guidance panel
 *  - Prospective Parent Bill: automatic fee retrieval, source labels, Add Other Item, duplicate prevention, refresh notice
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

// Stable references: the dialogs list these in effect dependency arrays (as the real hooks return stable values).
const stable = vi.hoisted(() => ({
  user: { uid: 'u1', displayName: 'Mavis', email: 'm@x.test', getIdToken: async () => 'tok' },
  userValue: null as any,
  roleValue: { role: 'Accountant' },
  toastValue: { toast: () => {} },
}));
stable.userValue = { user: stable.user };
vi.mock('@/firebase', () => ({ useUser: () => stable.userValue }));
vi.mock('@/context/role-context', () => ({ useRole: () => stable.roleValue }));
vi.mock('@/hooks/use-toast', () => ({ useToast: () => stable.toastValue }));

import { ProspectiveParentQuoteDialog } from './ProspectiveParentQuoteDialog';
import { RequestMoMoPaymentDialog } from './RequestMoMoPaymentDialog';

const sched = (o: any) => ({ schoolId: 's1', academicYear: '2026-2027', term: 'First Term', termId: 't1', version: 1, status: 'Approved', ...o });
const quoteData = {
  school: { name: 'Test Academy' },
  academicYear: '2026-2027',
  term: 'First Term',
  classes: [
    { id: 'n1', name: 'Nursery 1', status: 'Active', section: 'Early Years' },
    { id: 'kg1', name: 'KG 1', status: 'Active', section: 'Early Years' },
  ],
  schedules: [
    sched({ id: 'tuition', feeType: 'Tuition Fee', label: 'Tuition', defaultAmount: 450, compulsory: true, classAmounts: { kg1: 500 } }),
    sched({ id: 'trip', feeType: 'Excursion', label: 'Excursion', defaultAmount: 50, compulsory: false }),
    sched({ id: 'pe', feeType: 'PE Kit', label: 'PE Kit', defaultAmount: 0, compulsory: false }),
  ],
  dailyRatesConfig: { canteenDailyDefault: 0, transportDailyDefault: 0, customClassCanteenRates: {} },
};
const calls: Array<{ url: string; method: string }> = [];
beforeEach(() => {
  calls.length = 0;
  (globalThis as any).fetch = vi.fn(async (url: string, init?: any) => {
    calls.push({ url: String(url), method: String(init?.method || 'GET') });
    if (String(url).includes('/proforma-quote')) return { ok: true, json: async () => quoteData };
    if (String(url).includes('/paystack/policy')) return { ok: true, json: async () => ({ policy: { enablePaystack: true, enableAccountantMoMo: true }, disclosure: null }) };
    return { ok: true, json: async () => ({}) };
  });
});

describe('Request MoMo Payment: operational guidance', () => {
  it('shows the guidance wording, keeps network choice, consent and the remote link, and sends nothing on open', async () => {
    render(<RequestMoMoPaymentDialog schoolId="s1" student={{ uid: 'st1', firstName: 'Ama', lastName: 'Mensah', parentPhone: '0241234567' }} outstandingBalance={500} />);
    fireEvent.click(await screen.findByTestId('request-momo-payment-trigger'));
    const g = await screen.findByTestId('momo-guidance');
    const text = g.textContent || '';
    expect(text).toContain('Mobile Money Payment Guidance');
    expect(text).toContain('For first-time payments, it is advisable to have the parent or payer present');
    expect(text).toContain('one-time verification code (OTP)');
    expect(text).toContain('enter the code privately in the Paystack verification window');
    expect(text).toContain('may proceed directly to handset approval, although Paystack may occasionally require verification again');
    expect(text).toContain("Never ask for the payer's Mobile Money PIN");
    expect(text).not.toMatch(/always|never require|will not (ask|require)/i);
    expect(screen.getByTestId('momo-provider-mtn')).toBeTruthy();
    expect(screen.getByTestId('momo-provider-vod')).toBeTruthy();
    expect(screen.getByTestId('momo-consent-checkbox')).toBeTruthy();
    expect(screen.getByRole('button', { name: /Remote Payment Link/ })).toBeTruthy();
    expect(screen.getByTestId('momo-submit-btn')).toBeTruthy();
    // opening the dialog only reads the policy: no payment endpoint was called
    expect(calls.filter((c) => c.method !== 'GET')).toEqual([]);
    expect(calls.some((c) => /momo\/initiate|payment-link/.test(c.url))).toBe(false);
  });
});

describe('Prospective Parent Bill dialog', () => {
  const open = async () => {
    render(<ProspectiveParentQuoteDialog schoolId="s1" />);
    fireEvent.click(screen.getByTestId('proforma-quote-trigger'));
    await waitFor(() => expect(screen.getByLabelText('Target Class')).toBeTruthy());
  };

  it('asks for a class first, then loads that class\'s configured rates automatically (class rate beats default)', async () => {
    await open();
    expect(screen.getByTestId('proforma-select-class-prompt')).toBeTruthy();
    expect(screen.queryByTestId('proforma-quote-preview')).toBeNull();
    fireEvent.change(screen.getByLabelText('Target Class'), { target: { value: 'kg1' } });
    const list = await screen.findByTestId('proforma-fee-list');
    expect(list.textContent).toContain('GH₵500.00');
    expect(list.textContent).toContain('From Fees Settings');
    expect(screen.getByTestId('proforma-quote-preview').textContent).toContain('GH₵500.00');
  });

  it('refreshes figures on a class change, clears optional ticks and flags manual items for review', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Target Class'), { target: { value: 'kg1' } });
    await screen.findByTestId('proforma-fee-list');
    fireEvent.click(screen.getByTestId('proforma-add-other'));
    fireEvent.change(screen.getByLabelText('Other item name'), { target: { value: 'Uniform Set' } });
    fireEvent.change(screen.getByLabelText('Unit amount'), { target: { value: '85.50' } });
    fireEvent.change(screen.getByLabelText('Quantity'), { target: { value: '2' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to quotation' }));
    await waitFor(() => expect(screen.getByTestId('proforma-quote-preview').textContent).toContain('Uniform Set'));
    expect(screen.getByTestId('proforma-quote-preview').textContent).toContain('GH₵171.00');
    expect(screen.getByTestId('proforma-quote-preview').textContent).toContain('Manually Added');
    fireEvent.change(screen.getByLabelText('Target Class'), { target: { value: 'n1' } });
    await waitFor(() => expect(screen.getByTestId('proforma-quote-preview').textContent).toContain('GH₵450.00'));
    expect(screen.getByTestId('proforma-quote-preview').textContent).not.toContain('GH₵500.00');
    expect(screen.getByTestId('proforma-review-notice').textContent).toMatch(/review the items you added manually/i);
    expect(screen.getByTestId('proforma-quote-preview').textContent).toContain('Uniform Set'); // kept, not silently dropped
  });

  it('marks an unconfigured fee "Rate Not Configured" (never GH₵0.00) and lets the accountant add it manually', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Target Class'), { target: { value: 'kg1' } });
    const list = await screen.findByTestId('proforma-fee-list');
    expect(list.textContent).toContain('Rate Not Configured');
    fireEvent.click(within(list).getByRole('button', { name: 'Add manually' }));
    expect((screen.getByLabelText('Other item name') as HTMLInputElement).value).toBe('PE Kit');
  });

  it('prevents a duplicate of an item already in the quotation', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Target Class'), { target: { value: 'kg1' } });
    await screen.findByTestId('proforma-fee-list');
    fireEvent.click(screen.getByTestId('proforma-add-other'));
    fireEvent.change(screen.getByLabelText('Other item name'), { target: { value: 'tuition' } });
    fireEvent.change(screen.getByLabelText('Unit amount'), { target: { value: '10' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to quotation' }));
    expect((await screen.findByRole('alert')).textContent).toMatch(/already in this quotation/i);
  });

  it('is read-only: only GET requests are made while building a quotation', async () => {
    await open();
    fireEvent.change(screen.getByLabelText('Target Class'), { target: { value: 'kg1' } });
    await screen.findByTestId('proforma-fee-list');
    expect(calls.every((c) => c.method === 'GET' && c.url.includes('/api/finance/proforma-quote'))).toBe(true);
  });

  it('shows a retrieval error (never "No Approved Fee Schedules") when the API fetch fails', async () => {
    (globalThis as any).fetch = vi.fn(async () => ({
      ok: false,
      json: async () => ({ error: 'Temporary database timeout' }),
    }));
    render(<ProspectiveParentQuoteDialog schoolId="s1" />);
    fireEvent.click(screen.getByTestId('proforma-quote-trigger'));
    const err = await screen.findByTestId('proforma-load-error');
    expect(err.textContent).toContain('Fee Data Could Not Be Retrieved');
    expect(err.textContent).toContain('Temporary database timeout');
    expect(screen.queryByText(/No Approved Fee Schedules/i)).toBeNull();
  });

  it('distinguishes schedules awaiting approval from empty configuration and flags manual-only quotations', async () => {
    (globalThis as any).fetch = vi.fn(async () => ({
      ok: true,
      json: async () => ({
        ...quoteData,
        schedules: [],
        periodStatusSummary: { '2026-2027__Second Term': { draft: 2, pending: 0, inactive: 0, superseded: 0 } },
      }),
    }));
    await open();
    fireEvent.change(screen.getByLabelText('Academic Term'), { target: { value: 'Second Term' } });
    fireEvent.change(screen.getByLabelText('Target Class'), { target: { value: 'kg1' } });
    const diag = await screen.findByTestId('proforma-diagnostic-alert');
    expect(diag.textContent).toContain('Schedules Awaiting Approval');
    expect(screen.queryByTestId('proforma-quote-preview')).toBeNull();

    // Adding a manual item clearly notes that configured term fees are not included
    fireEvent.click(screen.getByTestId('proforma-add-other'));
    fireEvent.change(screen.getByLabelText('Other item name'), { target: { value: 'Admission Form' } });
    fireEvent.change(screen.getByLabelText('Unit amount'), { target: { value: '50' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add to quotation' }));
    const notice = await screen.findByTestId('proforma-manual-only-notice');
    expect(notice.textContent).toMatch(/Configured term fees have not been included/i);
  });
});