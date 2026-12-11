import { describe, it, expect } from 'vitest';
import { render, screen, fireEvent } from '@testing-library/react';
import { useForm } from 'react-hook-form';
import { makeTermStamp } from '@/lib/term';
import { BillForTermPicker, billingTermChoice, billingFormDefaults } from './BillForTermPicker';

const profile = {
  academicYear: '2026-2027',
  term: 'First Term',
  termStartDate: '2026-09-08',
  termEndDate: '2026-12-11',
  nextTermDate: '2027-01-12',
};

let lastValues: any = null;

function Harness({ today }: { today: string }) {
  const choice = billingTermChoice(profile, today);
  const form = useForm<any>({ defaultValues: billingFormDefaults(choice, '2026-2027', 'First Term') });
  lastValues = form.watch();
  return <BillForTermPicker choice={choice} form={form} />;
}

const stampOf = (v: any) => makeTermStamp(v.academicYear, v.term)?.termId;

describe('BillForTermPicker', () => {
  it('during the vacation, preselects Next term and explains the bill is not arrears', () => {
    render(<Harness today="2026-12-14" />);
    expect(screen.getByRole('button', { name: /Next term/ })).toHaveAttribute('aria-pressed', 'true');
    expect(screen.getByText(/not as arrears of First Term/)).toBeInTheDocument();
    expect(stampOf(lastValues)).toBe('2026-2027_T2');
  });

  it('switching to This term stamps the current term and warns it will be carried forward', () => {
    render(<Harness today="2026-12-14" />);
    fireEvent.click(screen.getByRole('button', { name: /This term/ }));
    expect(stampOf(lastValues)).toBe('2026-2027_T1');
    expect(screen.getByText(/carried forward as arrears/)).toBeInTheDocument();
  });

  it('during the term, preselects This term; choosing Next term sets the re-opening due date', () => {
    render(<Harness today="2026-11-02" />);
    expect(screen.getByRole('button', { name: /This term/ })).toHaveAttribute('aria-pressed', 'true');
    fireEvent.click(screen.getByRole('button', { name: /Next term/ }));
    expect(stampOf(lastValues)).toBe('2026-2027_T2');
    const due: Date = lastValues.dueDate;
    expect([due.getFullYear(), due.getMonth(), due.getDate()]).toEqual([2027, 0, 12]);
  });
});
