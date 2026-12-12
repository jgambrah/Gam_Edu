/**
 * Workstream A audit corrections (AUD-FIN-05, AUD-FIN-06): one billing-settings source for individual and bulk
 * Term Bills, and the class shown on a bill disclosed accurately (also in the PDF). Synthetic data only.
 */
import { describe, it, expect } from 'vitest';
import { makeTermStamp } from './term';
import { buildTermBill } from './term-bill';
import { buildTermBillPdf } from './term-bill-pdf';
import { BILLING_SETTINGS_FIELDS, resolveBillingContact, resolveStudentClassDetailForPeriod, termBillProfile } from './term-bill-presentation';

const T1 = makeTermStamp('2026-2027', 'First Term')!;
const T2 = makeTermStamp('2026-2027', 'Second Term')!;

describe('AUD-FIN-05: billing fields come only from schoolSettings', () => {
  const settings = { name: 'S', billPaymentInstructions: 'NEW: Bank B 222', billNotes: '', billingContactPhone: '', accountsContact: '' };
  const schools = { name: 'Synthetic School', phone: '030 GEN', billPaymentInstructions: 'OLD: Bank A 111', accountsContact: '011 OLD', billNotes: 'old note' };

  it('bulk (schools + settings) and individual (settings only) bills get identical billing fields', () => {
    const bulk = termBillProfile(settings, schools);
    const single = termBillProfile(settings);
    for (const f of BILLING_SETTINGS_FIELDS) expect(bulk[f]).toEqual(single[f]);
    expect(bulk.billPaymentInstructions).toBe('NEW: Bank B 222');
    expect(bulk.billNotes).toBe('');
    expect(resolveBillingContact(bulk).phone).toBe('030 GEN'); // cleared dedicated contact -> school office, never the stale 011 OLD
    expect(resolveBillingContact(bulk).isDedicated).toBe(false);
  });

  it('general details still merge as before (schools wins for non-billing fields)', () => {
    expect(termBillProfile(settings, schools).name).toBe('Synthetic School');
  });

  it('a billing field missing from schoolSettings is absent, never taken from schools', () => {
    const p = termBillProfile({ name: 'S' }, schools);
    expect(p.billPaymentInstructions).toBeUndefined();
    expect(p.accountsContact).toBeUndefined();
  });
});

describe('AUD-FIN-06: class on the bill', () => {
  const student = { classId: 'cls-B5', className: 'Basic 5' };
  const names = { 'cls-B5': 'Basic 5', 'cls-B4': 'Basic 4' };

  it('legacy records stamped only with academicYear/term count as that term\'s class evidence', () => {
    const r = resolveStudentClassDetailForPeriod({ student, classNames: names, termId: T1.termId, isHistoricalTerm: true,
      records: [{ classId: 'cls-B4', academicYear: '2026-2027', term: 'First Term' } as any] });
    expect(r).toMatchObject({ className: 'Basic 4', source: 'historical_period' });
  });

  it('fallback to the current class for an earlier term carries a note', () => {
    const r = resolveStudentClassDetailForPeriod({ student, classNames: names, termId: T1.termId, isHistoricalTerm: true, records: [] });
    expect(r.source).toBe('current_fallback');
    expect(r.note).toMatch(/historical class not recorded/i);
  });

  it('a mid-term transfer is disclosed', () => {
    const r = resolveStudentClassDetailForPeriod({ student, classNames: names, termId: T2.termId,
      records: [{ termId: T2.termId, classId: 'cls-B4' }, { termId: T2.termId, classId: 'cls-B5' }] });
    expect(r.source).toBe('ambiguous_transfer');
    expect(r.note).toBeTruthy();
  });

  it('the disclosure note is printed in the PDF; no note, no line', () => {
    const bill = buildTermBill({ studentKey: 's', term: T2, records: [], today: '2027-01-15' });
    const withNote = String(buildTermBillPdf({ bill, student: { name: 'S', className: 'Basic 5', classNote: 'Current class shown (historical class not recorded for this term)' }, school: { name: 'X' }, compress: false } as any).output());
    const without = String(buildTermBillPdf({ bill, student: { name: 'S', className: 'Basic 5' }, school: { name: 'X' }, compress: false } as any).output());
    expect(withNote).toContain('historical class not recorded');
    expect(without).not.toContain('historical class not recorded');
  });
});
