/**
 * Targeted verification of Paystack charge-policy math (school_borne vs parent_borne + double-charge protection),
 * accurate failed/expired/pending/unposted reporting, and transaction-outcome filtering + CSV parity.
 */
import { describe, it, expect } from 'vitest';
import { computePaystackChargeBreakdown, toPesewas } from '@/lib/paystack-posting-service';
import {
  buildCollectionReportRows,
  exportPaystackReportCsv,
  type PaystackCollectionRecord,
} from '@/lib/paystack-settlement-service';

describe('Paystack charge-policy breakdown (school_borne vs parent_borne)', () => {
  it('School Bears Charges: parent pays principal, student credited principal, school bears processing fee', () => {
    const b = computePaystackChargeBreakdown({
      principalPesewas: toPesewas(100),
      feePolicy: 'school_borne',
      configuredFeeRatePercent: 1.95,
      paystackAlreadyChargesCustomer: false,
    });
    expect(b.grossChargePesewas).toBe(10000);
    expect(b.studentCreditPesewas).toBe(10000);
    expect(b.disclosedParentFeePesewas).toBe(0);
    expect(b.estimatedProviderFeePesewas).toBe(195);
    expect(b.expectedSchoolNetPesewas).toBe(9805);
  });

  it('Parent Bears Charges (GAM EDU gross-up, paystackAlreadyChargesCustomer=false): parent pays gross-up, student receives exact principal, school net >= principal', () => {
    for (const principalGhs of [7, 100, 500]) {
      const p = toPesewas(principalGhs);
      const b = computePaystackChargeBreakdown({
        principalPesewas: p,
        feePolicy: 'parent_borne',
        configuredFeeRatePercent: 1.95,
        paystackAlreadyChargesCustomer: false,
      });
      expect(b.studentCreditPesewas).toBe(p);
      expect(b.grossChargePesewas).toBeGreaterThan(p);
      expect(b.disclosedParentFeePesewas).toBe(b.grossChargePesewas - p);
      expect(b.expectedSchoolNetPesewas).toBeGreaterThanOrEqual(p);
    }
  });

  it('Parent Bears Charges with paystackAlreadyChargesCustomer=true prevents double charging (no GAM EDU gross-up)', () => {
    const b = computePaystackChargeBreakdown({
      principalPesewas: 700,
      feePolicy: 'parent_borne',
      configuredFeeRatePercent: 1.95,
      paystackAlreadyChargesCustomer: true,
    });
    expect(b.grossChargePesewas).toBe(700);
    expect(b.disclosedParentFeePesewas).toBe(0);
    expect(b.studentCreditPesewas).toBe(700);
  });
});

describe('Failed, expired, pending, unposted, and posted Paystack collection reporting & filtering', () => {
  const sampleRecords: PaystackCollectionRecord[] = [
    // Actual Sunnyside GHS 7.00 live transaction (preserved faithfully, never altered)
    {
      reference: 'GAMMOMO_SUCCESS_POSTED',
      schoolId: 'syn-ss',
      studentId: 's1',
      studentName: 'Ama Mensah',
      feePolicy: 'parent_borne',
      principalPesewas: 700,
      grossChargePesewas: 700,
      paystackFeePesewas: 14,
      studentCreditPesewas: 700,
      expectedNetSettlementPesewas: 686,
      providerStatus: 'success',
      postingStatus: 'posted',
      settlementStatus: 'pending_settlement',
      paidAt: '2026-12-14T10:10:11.000Z',
    },
    // Successful at Paystack but not yet posted internally
    {
      reference: 'GAMMOMO_SUCCESS_UNPOSTED',
      schoolId: 'syn-ss',
      studentId: 's2',
      studentName: 'Kojo Boateng',
      feePolicy: 'school_borne',
      principalPesewas: 10000,
      grossChargePesewas: 10000,
      paystackFeePesewas: 195,
      studentCreditPesewas: 10000,
      expectedNetSettlementPesewas: 9805,
      providerStatus: 'success',
      postingStatus: 'unposted',
      settlementStatus: 'pending_settlement',
      paidAt: '2026-12-14T10:15:00.000Z',
    },
    // Failed attempt (requested 7.00, paid 0.00, credited 0.00, settlement Not Applicable)
    {
      reference: 'GAMMOMO_FAILED',
      schoolId: 'syn-ss',
      studentId: 's1',
      studentName: 'Ama Mensah',
      feePolicy: 'parent_borne',
      principalPesewas: 700,
      grossChargePesewas: 700,
      studentCreditPesewas: 700,
      providerStatus: 'failed',
      postingStatus: 'not_applicable',
      settlementStatus: 'not_applicable',
      createdAt: '2026-12-13T21:54:37.000Z',
    },
    // Expired link attempt
    {
      reference: 'GAMLINK_EXPIRED',
      schoolId: 'syn-ss',
      studentId: 's1',
      studentName: 'Ama Mensah',
      feePolicy: 'parent_borne',
      principalPesewas: 700,
      grossChargePesewas: 700,
      studentCreditPesewas: 700,
      providerStatus: 'expired',
      postingStatus: 'not_applicable',
      settlementStatus: 'not_applicable',
      createdAt: '2026-12-13T20:50:36.000Z',
    },
    // Pending / awaiting checkout
    {
      reference: 'GAMMOMO_PENDING',
      schoolId: 'syn-ss',
      studentId: 's1',
      studentName: 'Ama Mensah',
      feePolicy: 'parent_borne',
      principalPesewas: 700,
      grossChargePesewas: 714,
      studentCreditPesewas: 700,
      providerStatus: 'unsupported_auth_requires_checkout',
      postingStatus: 'unposted',
      settlementStatus: 'not_applicable',
      createdAt: '2026-12-13T20:49:44.000Z',
    },
  ];

  it('never displays requested amounts as Gross Paid, Student Credit, or Expected Net for failed, expired, pending, or unposted rows', () => {
    const allRows = buildCollectionReportRows(sampleRecords, { transactionStatus: 'all' });
    const byRef = new Map(allRows.map((r) => [r.reference, r]));

    const ok = byRef.get('GAMMOMO_SUCCESS_POSTED')!;
    expect(ok.requestedPrincipalGhs).toBe(7);
    expect(ok.grossPaidGhs).toBe(7);
    expect(ok.actualProcessingChargeGhs).toBe(0.14);
    expect(ok.studentCreditGhs).toBe(7);
    expect(ok.expectedNetSettlementGhs).toBe(6.86);

    const unposted = byRef.get('GAMMOMO_SUCCESS_UNPOSTED')!;
    expect(unposted.grossPaidGhs).toBe(100);
    expect(unposted.studentCreditGhs).toBe(0);
    expect(unposted.studentCreditDisplay).toBe('0.00 (Unposted)');
    expect(unposted.expectedNetSettlementGhs).toBe(98.05);

    const failed = byRef.get('GAMMOMO_FAILED')!;
    expect(failed.requestedPrincipalGhs).toBe(7);
    expect(failed.grossPaidGhs).toBe(0);
    expect(failed.studentCreditGhs).toBe(0);
    expect(failed.actualProcessingChargeDisplay).toBe('Not Applicable');
    expect(failed.expectedNetSettlementDisplay).toBe('Not Applicable');

    const expired = byRef.get('GAMLINK_EXPIRED')!;
    expect(expired.requestedPrincipalGhs).toBe(7);
    expect(expired.grossPaidGhs).toBe(0);
    expect(expired.studentCreditGhs).toBe(0);
    expect(expired.actualProcessingChargeDisplay).toBe('Not Applicable');
    expect(expired.expectedNetSettlementDisplay).toBe('Not Applicable');

    const pending = byRef.get('GAMMOMO_PENDING')!;
    expect(pending.requestedPrincipalGhs).toBe(7);
    expect(pending.requestedGrossGhs).toBe(7.14);
    expect(pending.grossPaidDisplay).toBe('Pending');
    expect(pending.studentCreditDisplay).toBe('Pending');
    expect(pending.expectedNetSettlementDisplay).toBe('Not Applicable');
  });

  it('filters consistently across all 7 transaction-outcome views and exports matching CSV rows', () => {
    const succ = buildCollectionReportRows(sampleRecords, { transactionStatus: 'successful' });
    expect(succ.map((r) => r.reference).sort()).toEqual(['GAMMOMO_SUCCESS_POSTED', 'GAMMOMO_SUCCESS_UNPOSTED']);

    expect(buildCollectionReportRows(sampleRecords, { transactionStatus: 'successful_posted' }).map((r) => r.reference)).toEqual(['GAMMOMO_SUCCESS_POSTED']);
    expect(buildCollectionReportRows(sampleRecords, { transactionStatus: 'successful_unposted' }).map((r) => r.reference)).toEqual(['GAMMOMO_SUCCESS_UNPOSTED']);
    expect(buildCollectionReportRows(sampleRecords, { transactionStatus: 'pending' }).map((r) => r.reference)).toEqual(['GAMMOMO_PENDING']);
    expect(buildCollectionReportRows(sampleRecords, { transactionStatus: 'failed' }).map((r) => r.reference)).toEqual(['GAMMOMO_FAILED']);
    expect(buildCollectionReportRows(sampleRecords, { transactionStatus: 'expired' }).map((r) => r.reference)).toEqual(['GAMLINK_EXPIRED']);

    const csvFailed = exportPaystackReportCsv(buildCollectionReportRows(sampleRecords, { transactionStatus: 'failed' }));
    expect(csvFailed).toContain('Requested Principal (GHS)');
    expect(csvFailed).toContain('Not Applicable');
    expect(csvFailed).toContain('GAMMOMO_FAILED');
    expect(csvFailed).not.toContain('GAMMOMO_SUCCESS_POSTED');
  });
});
