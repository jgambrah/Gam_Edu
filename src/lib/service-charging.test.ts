/**
 * Flexible canteen / transport charging: rate hierarchy, arrangements, effective dates, exemptions, discounts,
 * fixed-term coverage and duplicate prevention. Expected amounts are worked out by hand in each test.
 */
import { describe, expect, it } from 'vitest';
import {
  arrangementOn,
  decideDailyServiceCharges,
  defaultServiceMethod,
  isFixedTermCovered,
  legacyTermlyServiceBillIds,
  planTermlyServiceBills,
  rateAuditFields,
  resolveServiceCharge,
  termlyServiceBillId,
  type ServiceArrangement,
} from './service-charging';

const FLAT = { canteen: { pricingModel: 'Flat', dailyRate: 10, termlyRate: 600 } };
const CLASS = { canteen: { pricingModel: 'Class-Based', dailyRate: 10, classRates: { b4: 12, b6: 15 }, classTermlyRates: { b4: 700 } } };
const ROUTE = { route: { id: 'r1', dailyRate: 8, termlyRate: 450 } };

const daily = { uid: 'u1', classId: 'b4', usesCanteen: true, canteenBillingMode: 'Daily', usesBusService: true, transportBillingModel: 'Daily' };
const termly = { uid: 'u2', classId: 'b4', usesCanteen: true, canteenBillingMode: 'Termly', usesBusService: true, transportBillingModel: 'Termly' };

const arr = (over: Partial<ServiceArrangement>): ServiceArrangement => ({
  id: 'a1', studentId: 'u1', service: 'canteen', method: 'Daily', effectiveFrom: '2027-01-11', status: 'Approved', ...over,
});
const charge = (student: any, service: 'canteen' | 'transport', period: 'Daily' | 'Term', dayKey: string, rates: any, arrangements: any[] = []) =>
  resolveServiceCharge({ service, period, student, dayKey, rates, arrangements });

describe('default methods (existing student settings, unchanged behaviour)', () => {
  it('maps the existing fields', () => {
    expect(defaultServiceMethod(daily, 'canteen')).toBe('Daily');
    expect(defaultServiceMethod({ uid: 'x' }, 'canteen')).toBe('Daily'); // legacy: no mode = daily
    expect(defaultServiceMethod({ uid: 'x', usesCanteen: false }, 'canteen')).toBe('None');
    expect(defaultServiceMethod({ uid: 'x', canteenBillingMode: 'None' }, 'canteen')).toBe('None');
    expect(defaultServiceMethod(termly, 'canteen')).toBe('Term');
    expect(defaultServiceMethod(daily, 'transport')).toBe('Daily');
    expect(defaultServiceMethod(termly, 'transport')).toBe('Term');
    expect(defaultServiceMethod({ uid: 'x', usesBusService: true }, 'transport')).toBe('None');
    expect(defaultServiceMethod({ uid: 'x', transportBillingModel: 'Daily' }, 'transport')).toBe('None');
  });
});

describe('rate hierarchy', () => {
  it('school default (Flat), class rate (Class-Based), route rate', () => {
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', FLAT)).toMatchObject({ amount: 10, source: 'school' });
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS)).toMatchObject({ amount: 12, source: 'class' });
    expect(charge({ ...daily, classId: 'b6' }, 'canteen', 'Daily', '2027-01-12', CLASS)).toMatchObject({ amount: 15 });
    expect(charge(daily, 'transport', 'Daily', '2027-01-12', ROUTE)).toMatchObject({ amount: 8, source: 'route' });
    expect(charge(termly, 'canteen', 'Term', '2027-01-12', CLASS)).toMatchObject({ amount: 700, source: 'class' });
    expect(charge(termly, 'transport', 'Term', '2027-01-12', ROUTE)).toMatchObject({ amount: 450, source: 'route' });
  });

  it('no valid rate → no charge, never a guess', () => {
    expect(charge({ ...daily, classId: 'b9' }, 'canteen', 'Daily', '2027-01-12', CLASS)).toMatchObject({ amount: null, reason: 'no-rate' });
    expect(charge(daily, 'transport', 'Daily', '2027-01-12', {})).toMatchObject({ amount: null, reason: 'no-rate' });
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', { canteen: { pricingModel: 'Flat', dailyRate: 'abc' } })).toMatchObject({ amount: null });
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', { canteen: { pricingModel: 'Flat', dailyRate: -5 } })).toMatchObject({ amount: null });
  });

  it('an approved individual rate beats the class and route rate', () => {
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ rate: 7 })])).toMatchObject({ amount: 7, source: 'student', arrangementId: 'a1' });
    expect(charge(daily, 'transport', 'Daily', '2027-01-12', ROUTE, [arr({ service: 'transport', rate: 5 })])).toMatchObject({ amount: 5, source: 'student' });
  });

  it('a discount applies to the class / route rate: 12 × (1 − 25%) = 9; 450 × (1 − 10%) = 405', () => {
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ discountPercent: 25 })])).toMatchObject({ amount: 9, baseAmount: 12, discountPercent: 25, source: 'student' });
    expect(charge(termly, 'transport', 'Term', '2027-01-12', ROUTE, [arr({ studentId: 'u2', service: 'transport', method: 'Term', discountPercent: 10 })])).toMatchObject({ amount: 405 });
    // 100 % discount = no charge
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ discountPercent: 100 })])).toMatchObject({ amount: null, reason: 'exempt' });
  });

  it('an approved exemption stops charging; a rate of 0 is an exemption', () => {
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ method: 'Exempt' })])).toMatchObject({ amount: null, reason: 'exempt' });
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ rate: 0 })])).toMatchObject({ amount: null, reason: 'exempt' });
  });

  it('an arrangement can switch method: termly student on a daily arrangement, and the reverse', () => {
    expect(charge(termly, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ studentId: 'u2' })])).toMatchObject({ amount: 12, method: 'Daily' });
    expect(charge(termly, 'canteen', 'Term', '2027-01-12', CLASS, [arr({ studentId: 'u2' })])).toMatchObject({ amount: null, reason: 'not-subscribed' });
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ method: 'Term' })])).toMatchObject({ amount: null, reason: 'billed-by-fixed-term' });
    // a non-subscriber with an approved daily arrangement is charged
    expect(charge({ uid: 'u1', usesCanteen: false }, 'canteen', 'Daily', '2027-01-12', FLAT, [arr({})])).toMatchObject({ amount: 10 });
  });

  it('only approved arrangements count; pending, rejected and revoked are ignored', () => {
    for (const status of ['Pending', 'Rejected', 'Revoked'] as const) {
      expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ rate: 1, status })])).toMatchObject({ amount: 12 });
    }
  });

  it('matches the arrangement by any of the student keys', () => {
    const r = resolveServiceCharge({ service: 'canteen', period: 'Daily', student: daily, studentKeys: ['u1', 'ADM-7'], dayKey: '2027-01-12', rates: CLASS, arrangements: [arr({ studentId: 'ADM-7', rate: 6 })] });
    expect(r.amount).toBe(6);
  });
});

describe('effective dates', () => {
  const history = [
    arr({ id: 'old', rate: 7, effectiveFrom: '2027-01-11', effectiveTo: '2027-02-12' }),
    arr({ id: 'new', rate: 9, effectiveFrom: '2027-02-15' }),
  ];
  it('each date uses the arrangement in force that day; gaps fall back to the class rate', () => {
    expect(charge(daily, 'canteen', 'Daily', '2027-01-10', CLASS, history)).toMatchObject({ amount: 12, arrangementId: null });
    expect(charge(daily, 'canteen', 'Daily', '2027-01-11', CLASS, history)).toMatchObject({ amount: 7, arrangementId: 'old' });
    expect(charge(daily, 'canteen', 'Daily', '2027-02-12', CLASS, history)).toMatchObject({ amount: 7 });
    expect(charge(daily, 'canteen', 'Daily', '2027-02-13', CLASS, history)).toMatchObject({ amount: 12 });
    expect(charge(daily, 'canteen', 'Daily', '2027-02-15', CLASS, history)).toMatchObject({ amount: 9, arrangementId: 'new' });
  });

  it('overlapping approved arrangements are a conflict: nothing is charged automatically', () => {
    const overlap = [arr({ id: 'x', rate: 7 }), arr({ id: 'y', rate: 9, effectiveFrom: '2027-01-20' })];
    expect(arrangementOn(overlap, 'u1', 'canteen', '2027-01-15')).toMatchObject({ conflict: false });
    expect(arrangementOn(overlap, 'u1', 'canteen', '2027-01-20')).toMatchObject({ conflict: true, arrangement: null });
    expect(charge(daily, 'canteen', 'Daily', '2027-01-20', CLASS, overlap)).toMatchObject({ amount: null, reason: 'conflicting-arrangements' });
  });

  it('malformed arrangements are ignored', () => {
    const bad = [arr({ effectiveFrom: '12/01/2027' }), arr({ effectiveTo: '2026-01-01' }), arr({ discountPercent: 150 }), arr({ rate: -1 })];
    expect(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, bad)).toMatchObject({ amount: 12, arrangementId: null });
  });

  it('a class or route change only affects future days (amounts are taken at the time of charging)', () => {
    const before = charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS);
    const after = charge({ ...daily, classId: 'b6' }, 'canteen', 'Daily', '2027-01-13', CLASS);
    expect([before.amount, after.amount]).toEqual([12, 15]);
    expect(rateAuditFields(before)).toEqual({ rateSource: 'class', rateApplied: 12 });
    expect(rateAuditFields(charge(daily, 'canteen', 'Daily', '2027-01-12', CLASS, [arr({ discountPercent: 25 })])))
      .toEqual({ rateSource: 'student', rateApplied: 9, baseRate: 12, discountPercent: 25, arrangementId: 'a1' });
  });
});

describe('daily decision: calendar, pauses and fixed-term coverage', () => {
  const ctx = { dayKey: '2027-01-12', rates: { ...CLASS, ...ROUTE }, dayServices: { canteen: true, transport: true } };
  it('charges both services on a normal day', () => {
    const d = decideDailyServiceCharges(daily, ctx);
    expect([d.canteen.amount, d.transport.amount]).toEqual([12, 8]);
  });
  it('nothing on a day the calendar closes, per service on an exceptional day', () => {
    expect(decideDailyServiceCharges(daily, { ...ctx, dayServices: { canteen: false, transport: false } }).canteen).toMatchObject({ amount: null, reason: 'not-a-service-day' });
    const ex = decideDailyServiceCharges(daily, { ...ctx, dayServices: { canteen: true, transport: false } });
    expect([ex.canteen.amount, ex.transport.reason]).toEqual([12, 'not-a-service-day']);
  });
  it('pauses still apply', () => {
    expect(decideDailyServiceCharges(daily, { ...ctx, paused: { transport: true } }).transport.reason).toBe('paused');
  });
  it('a fixed-term bill for the service suppresses the daily charge (no overlap)', () => {
    const d = decideDailyServiceCharges(daily, { ...ctx, fixedTermCovered: { canteen: true } });
    expect([d.canteen.reason, d.transport.amount]).toEqual(['covered-by-fixed-term', 8]);
  });
  it('termly students and exempt students get no daily charge', () => {
    const t = decideDailyServiceCharges(termly, ctx);
    expect([t.canteen.amount, t.transport.amount]).toEqual([null, null]);
    expect(decideDailyServiceCharges(daily, { ...ctx, arrangements: [arr({ method: 'Exempt' })] }).canteen.reason).toBe('exempt');
  });
});

describe('fixed-term bills: identity, coverage and re-runs', () => {
  it('canonical id and the legacy spellings', () => {
    expect(termlyServiceBillId('canteen', 'u2', '2026-2027_T2')).toBe('canteen-termly-u2-2026-2027_T2');
    const legacy = legacyTermlyServiceBillIds('transport', 'u2', '2026-2027', 2);
    expect(legacy).toContain('transport-termly-u2-2026-2027-Term-2');
    expect(legacy).toContain('transport-termly-u2-2026-2027-Second-Term');
  });

  it('coverage ignores voided and zero bills', () => {
    const m = new Map<string, any>([['a', { billedAmount: 600 }], ['b', { billedAmount: 600, voided: true }], ['c', { billedAmount: 0 }]]);
    expect(isFixedTermCovered(m, ['a'])).toBe(true);
    expect(isFixedTermCovered(m, ['b', 'c', 'zz'])).toBe(false);
  });

  const base = {
    service: 'canteen' as const, termId: '2026-2027_T2', academicYear: '2026-2027', termNumber: 2 as const,
    effectiveDay: '2027-01-12', ratesFor: () => CLASS,
  };
  const students = [termly, { ...termly, uid: 'u3' }, { ...termly, uid: 'u4', classId: 'b9' }, daily, { ...termly, uid: 'u5' }];

  it('plans one bill per eligible student, skipping already billed (legacy id), no-rate and daily students', () => {
    const plan = planTermlyServiceBills({
      ...base, students,
      existingIds: new Set(['canteen-termly-u3-2026-2027-Term-2']),
      arrangements: [arr({ id: 'ex', studentId: 'u5', method: 'Exempt' })],
    });
    expect(plan.create).toEqual([{ studentUid: 'u2', billId: 'canteen-termly-u2-2026-2027_T2', amount: 700, source: 'class', baseAmount: 700, discountPercent: null, arrangementId: null }]);
    expect(plan.skipped).toEqual([
      { studentUid: 'u3', reason: 'already-billed' },
      { studentUid: 'u4', reason: 'no-rate' },
      { studentUid: 'u1', reason: 'not-subscribed' },
      { studentUid: 'u5', reason: 'exempt' },
    ]);
  });

  it('a second run creates nothing (idempotent)', () => {
    const first = planTermlyServiceBills({ ...base, students, existingIds: new Set() });
    const second = planTermlyServiceBills({ ...base, students, existingIds: new Set(first.create.map(c => c.billId)) });
    expect(second.create).toEqual([]);
  });

  it('the flat override acts as the school default; individual arrangements still win', () => {
    const plan = planTermlyServiceBills({
      ...base, students: [termly, { ...termly, uid: 'u3' }], existingIds: new Set(), overrideAmount: 500,
      arrangements: [arr({ id: 'ind', studentId: 'u3', method: 'Term', rate: 300 })],
    });
    expect(plan.create.map(c => [c.studentUid, c.amount, c.source])).toEqual([['u2', 500, 'school'], ['u3', 300, 'student']]);
  });
});

import { arrangementDraftProblems, overlappingArrangements } from './service-charging';

describe('approval checks', () => {
  it('finds overlapping approved arrangements for the same student and service only', () => {
    const list = [
      arr({ id: 'a', effectiveFrom: '2027-01-11', effectiveTo: '2027-02-12' }),
      arr({ id: 'b', effectiveFrom: '2027-03-01' }),
      arr({ id: 'c', service: 'transport', effectiveFrom: '2027-01-01' }),
      arr({ id: 'd', status: 'Pending', effectiveFrom: '2027-01-01' }),
    ];
    const ids = (c: any) => overlappingArrangements(list, { id: 'new', studentId: 'u1', service: 'canteen', ...c }).map(a => a.id);
    expect(ids({ effectiveFrom: '2027-02-13', effectiveTo: '2027-02-28' })).toEqual([]);
    expect(ids({ effectiveFrom: '2027-02-12', effectiveTo: '2027-02-28' })).toEqual(['a']);
    expect(ids({ effectiveFrom: '2027-02-20' })).toEqual(['b']);
    expect(ids({ effectiveFrom: '2026-12-01' })).toEqual(['a', 'b']);
  });

  it('validates drafts', () => {
    expect(arrangementDraftProblems({ service: 'canteen', method: 'Daily', rate: 5, effectiveFrom: '2027-01-11', reason: 'Staff child' })).toEqual([]);
    expect(arrangementDraftProblems({ service: 'canteen', method: 'Exempt', effectiveFrom: '2027-01-11', reason: 'Scholarship' })).toEqual([]);
    expect(arrangementDraftProblems({ service: 'canteen', method: 'Daily', rate: 5, discountPercent: 10, effectiveFrom: '2027-01-11', effectiveTo: '2027-01-01', reason: 'x' }).length).toBe(3);
  });
});
