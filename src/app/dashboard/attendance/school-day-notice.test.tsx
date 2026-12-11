import { describe, expect, it, vi } from 'vitest';
import { render, renderHook, screen, waitFor } from '@testing-library/react';

const days: Record<string, any> = {
  's1_2027-01-16': { kind: 'Exceptional School Day', attendance: 'open', services: { canteen: true } },
  's1_2027-02-17': { kind: 'Mid-term Break', attendance: 'closed' },
};
vi.mock('@/firebase', () => ({ useFirestore: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  where: () => ({}),
  query: () => ({}),
  doc: (_db: unknown, coll: string, id: string) => ({ coll, id }),
  getDoc: async (ref: { coll: string; id: string }) => {
    if (ref.coll === 'schools') return { exists: () => true, data: () => ({ termStartDate: '2027-01-11', termEndDate: '2027-04-09' }) };
    if (ref.coll === 'schoolCalendarDays') return { exists: () => !!days[ref.id], data: () => days[ref.id] };
    return { exists: () => false, data: () => ({}) };
  },
  getDocs: async () => ({ docs: [{ data: () => ({ date: { seconds: Date.UTC(2027, 2, 8) / 1000 } }) }] }),
}));

import { SchoolDayNotice, useAcademicDay } from './school-day-notice';

async function statusOf(day: string, classId = 'b4') {
  const { result } = renderHook(() => useAcademicDay('s1', day, classId));
  await waitFor(() => expect(result.current.loaded).toBe(true));
  return result.current;
}

describe('useAcademicDay + SchoolDayNotice', () => {
  it('normal day: allowed, no banner', async () => {
    const s = await statusOf('2027-03-09');
    expect(s.result).toMatchObject({ attendanceAllowed: true, status: 'school-day' });
    const { container } = render(<SchoolDayNotice dayKey="2027-03-09" state={s} />);
    expect(container.querySelector('[data-testid="school-day-notice"]')).toBeNull();
  });

  it('legacy calendar holiday blocks a new register', async () => {
    const s = await statusOf('2027-03-08');
    expect(s.result).toMatchObject({ attendanceAllowed: false, status: 'public-holiday' });
    render(<SchoolDayNotice dayKey="2027-03-08" state={s} />);
    expect(screen.getByTestId('school-day-notice').textContent).toContain('cannot be saved');
  });

  it('mid-term break record and after-closing are blocked; existing registers stay correctable', async () => {
    expect((await statusOf('2027-02-17')).result?.status).toBe('mid-term-break');
    const after = await statusOf('2027-04-14');
    render(<SchoolDayNotice dayKey="2027-04-14" state={after} hasExistingRecords />);
    expect(screen.getByTestId('school-day-notice').textContent).toContain('term ended 2027-04-09');
    expect(screen.getByTestId('school-day-notice').textContent).toContain('corrections to it can still be saved');
  });

  it('exceptional Saturday: allowed, with only the enabled services', async () => {
    const s = await statusOf('2027-01-16');
    expect(s.result).toMatchObject({ attendanceAllowed: true, status: 'exceptional-day', services: { canteen: true, transport: false } });
    render(<SchoolDayNotice dayKey="2027-01-16" state={s} />);
    expect(screen.getByTestId('school-day-notice').textContent).toContain('Daily canteen charges apply');
  });

  it('administrators see the authorised-correction reason field; teachers do not', async () => {
    const s = await statusOf('2027-01-17');
    const { rerender } = render(<SchoolDayNotice dayKey="2027-01-17" state={s} canAuthorise={false} onOverrideReasonChange={() => {}} />);
    expect(screen.queryByTestId('attendance-override-reason')).toBeNull();
    rerender(<SchoolDayNotice dayKey="2027-01-17" state={s} canAuthorise onOverrideReasonChange={() => {}} />);
    expect(screen.getByTestId('attendance-override-reason')).toBeTruthy();
  });
});
