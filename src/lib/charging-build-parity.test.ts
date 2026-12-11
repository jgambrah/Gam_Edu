/**
 * Cloud Functions deploy the committed functions/lib build (no predeploy compile). The scheduled and
 * trigger billing paths therefore run lib/service-charging.js and lib/school-calendar.js, while the
 * dashboard runs the TypeScript sources. Same inputs → identical decisions, or this fails.
 */
import { createRequire } from 'module';
import { describe, expect, it } from 'vitest';
import * as src from '@/lib/service-charging';
import * as cal from '@/lib/school-calendar';

const require = createRequire(import.meta.url);
const lib = require('../../functions/lib/service-charging.js');
const libCal = require('../../functions/lib/school-calendar.js');
const libDaily = require('../../functions/lib/daily-billing.js');

const rates = { canteen: { pricingModel: 'Class-Based', classRates: { b4: 9 }, classTermlyRates: { b4: 500 } }, route: { id: 'r1', dailyRate: 7, termlyRate: 400 } };
const arrangements = [
  { id: 'a1', schoolId: 's1', studentId: 'u2', service: 'canteen', method: 'Daily', rate: 5, effectiveFrom: '2027-01-01', status: 'Approved' },
  { id: 'a2', schoolId: 's1', studentId: 'u3', service: 'transport', method: 'Exempt', effectiveFrom: '2027-01-01', status: 'Approved' },
  { id: 'a3', schoolId: 's1', studentId: 'u4', service: 'canteen', method: 'Daily', discountPercent: 50, effectiveFrom: '2027-01-01', effectiveTo: '2027-02-01', status: 'Approved' },
];
const students = [
  { uid: 'u1', classId: 'b4', usesBusService: true, transportBillingModel: 'Daily' },
  { uid: 'u2', classId: 'b4' },
  { uid: 'u3', classId: 'b4', usesBusService: true, transportBillingModel: 'Daily' },
  { uid: 'u4', classId: 'b4', canteenBillingMode: 'Termly' },
  { uid: 'u5', classId: 'b9', usesBusService: true, transportBillingModel: 'Termly' },
];
const days = ['2027-01-15', '2027-02-15'];

describe('functions/lib build parity — service charging and calendar', () => {
  it('resolveServiceCharge and decideDailyServiceCharges agree', () => {
    for (const st of students) for (const dayKey of days) {
      for (const service of ['canteen', 'transport'] as const) for (const period of ['Daily', 'Term'] as const) {
        const p = { service, period, student: st, dayKey, arrangements, rates };
        expect(lib.resolveServiceCharge(p)).toEqual(src.resolveServiceCharge(p as any));
      }
      const d = { dayKey, arrangements, rates, dayServices: { canteen: true, transport: dayKey === days[0] }, paused: false, fixedTermCovered: { canteen: false, transport: st.uid === 'u1' } };
      expect(lib.decideDailyServiceCharges(st, d)).toEqual(src.decideDailyServiceCharges(st as any, d as any));
    }
  });

  it('academicDayStatus agrees', () => {
    const facts = { termStartDate: '2027-01-11', termEndDate: '2027-04-09', legacyHolidays: ['2027-03-06'] };
    const records = [null, { kind: 'Mid-term Break', attendance: 'closed' }, { kind: 'Exceptional School Day', attendance: 'open', classIds: ['b4'], services: { canteen: true } }];
    for (const day of ['2027-01-08', '2027-01-15', '2027-01-16', '2027-03-06', '2027-04-14']) for (const rec of records) for (const classId of ['b4', 'b5']) {
      const o = { ...facts, day: rec, classId };
      expect(libCal.academicDayStatus(day, o)).toEqual(cal.academicDayStatus(day, o as any));
    }
  });

  it('the daily-billing build uses the shared decision (not a stale copy)', () => {
    expect(typeof libDaily.planDailyBillsForStudents).toBe('function');
    expect(require('fs').readFileSync(require.resolve('../../functions/lib/daily-billing.js'), 'utf8')).toContain('decideDailyServiceCharges');
  });
});
