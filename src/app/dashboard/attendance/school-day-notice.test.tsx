import { describe, expect, it, vi } from 'vitest';
import { render, screen, waitFor } from '@testing-library/react';

vi.mock('@/firebase', () => ({ useFirestore: () => ({}) }));
vi.mock('firebase/firestore', () => ({
  collection: () => ({}),
  doc: () => ({}),
  where: () => ({}),
  query: () => ({}),
  getDoc: async () => ({ exists: () => true, data: () => ({ termStartDate: '2027-01-11', termEndDate: '2027-04-09' }) }),
  getDocs: async () => ({ docs: [{ data: () => ({ date: { seconds: Date.UTC(2027, 2, 8) / 1000 } }) }] }),
}));

import { SchoolDayNotice } from './school-day-notice';

describe('SchoolDayNotice', () => {
  it('warns on a calendar holiday', async () => {
    render(<SchoolDayNotice schoolId="s1" dayKey="2027-03-08" />);
    await waitFor(() => expect(screen.getByTestId('school-day-notice').textContent).toContain('holiday'));
  });

  it('warns after the term has ended', async () => {
    render(<SchoolDayNotice schoolId="s1" dayKey="2027-04-14" />);
    await waitFor(() => expect(screen.getByTestId('school-day-notice').textContent).toContain('after the term ended'));
  });

  it('stays silent on a normal school day', async () => {
    const { container } = render(<SchoolDayNotice schoolId="s1" dayKey="2027-03-09" />);
    await new Promise(r => setTimeout(r, 20));
    expect(container.querySelector('[data-testid="school-day-notice"]')).toBeNull();
  });
});
