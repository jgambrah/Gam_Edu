import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { TermBillPreview } from './TermBillDialog';
import { buildTermBill } from '@/lib/term-bill';
import { buildTermBillPdf } from '@/lib/term-bill-pdf';
import { makeTermStamp } from '@/lib/term';

const T1 = makeTermStamp('2026-2027', 'First Term')!;
const T2 = makeTermStamp('2026-2027', 'Second Term')!;
const records = [
  { id: 'a', ...T1, type: 'Tuition Fee', billedAmount: 500, amountPaid: 200, waiverAmount: 0 },
  { id: 'b', ...T2, type: 'Tuition Fee', billedAmount: 1200, amountPaid: 0, waiverAmount: 100 },
];

describe('Term Bill preview', () => {
  const bill = buildTermBill({ studentKey: 'stu1', term: T2, records, today: '2026-12-15', reopeningDate: '2027-01-12',
    dailyRates: [{ service: 'Canteen', rate: 10, basis: 'School rate' }] });

  it('shows the same sections and figures as the PDF', () => {
    render(<TermBillPreview bill={bill} studentName="Ama Mensah" studentCode="SS-1" className="Basic 4" schoolName="Test School" />);
    expect(screen.getByText('A. PREVIOUS ACCOUNT BALANCE')).toBeInTheDocument();
    expect(screen.getByText(/D\. DAILY LEVIES/)).toBeInTheDocument();
    expect(screen.getByText(/^Net amount payable as at /)).toBeInTheDocument();
    expect(screen.getByTestId('term-bill-payable').textContent).toContain('NET AMOUNT PAYABLE');
    expect(bill.summary.netPayable).toBe(1400); // 300 + 1200 − 100
    const text = screen.getByTestId('term-bill-preview').textContent || '';
    const pdfText = buildTermBillPdf({ bill, student: { name: 'Ama Mensah' }, school: { name: 'Test School' }, compress: false }).output();
    for (const figure of ['1,400.00', '300.00', '1,100.00', '10.00']) {
      expect(text).toContain(figure);
      expect(pdfText).toContain(figure);
    }
  });
});
