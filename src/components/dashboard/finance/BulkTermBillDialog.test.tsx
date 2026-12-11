import { describe, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

const queries: any[] = [];
const writes: string[] = [];
const fin = [
  { id: 't1', schoolId: 's1', studentId: 'u1', billedAmount: 900, amountPaid: 0, type: 'Tuition Fee', academicYear: '2026/2027', term: 'Second Term', termId: '2026-2027_T2' },
  { id: 't2', schoolId: 's1', studentId: 'u2', billedAmount: 600, amountPaid: 100, type: 'Tuition Fee', academicYear: '2026/2027', term: 'Second Term', termId: '2026-2027_T2' },
];
const db = {};
vi.mock('@/firebase', () => ({ useFirestore: () => db }));
vi.mock('firebase/firestore', () => ({
  collection: (_d: unknown, name: string) => ({ name }),
  doc: (_d: unknown, ...path: string[]) => ({ path: path.join('/') }),
  where: (f: string, op: string, v: unknown) => ({ f, op, v }),
  query: (c: any, ...w: any[]) => ({ c: c.name, w }),
  getDoc: async (ref: any) => ref.path === 'schools/s1'
    ? { exists: () => true, data: () => ({ name: 'Test School', academicYear: '2026/2027', currentTerm: 'Second Term', termStartDate: '2027-01-11', termEndDate: '2027-04-09' }) }
    : { exists: () => false, data: () => ({}) },
  getDocs: async (q: any) => {
    queries.push(q);
    if (q.c === 'financialRecords') {
      const ids = q.w.find((w: any) => w.f === 'studentId').v as string[];
      return { docs: fin.filter(r => ids.includes(r.studentId)).map(r => ({ id: r.id, data: () => r })) };
    }
    return { docs: [] };
  },
  setDoc: () => { writes.push('setDoc'); }, addDoc: () => { writes.push('addDoc'); }, updateDoc: () => { writes.push('updateDoc'); },
  writeBatch: () => { writes.push('writeBatch'); }, deleteDoc: () => { writes.push('deleteDoc'); },
}));

import { BulkTermBillDialog, loadRecordsForStudents } from './BulkTermBillDialog';

const students = [
  { uid: 'u1', id: 'u1', firstName: 'Ama', lastName: 'A', classId: 'b4' },
  { uid: 'u2', id: 'u2', firstName: 'Kofi', lastName: 'B', classId: 'b4' },
  { uid: 'u3', id: 'u3', firstName: 'Esi', lastName: 'C', classId: 'b5' },
];

describe('BulkTermBillDialog', () => {
  it('reads bills only for the chosen students, in this school, in groups of at most 30 ids', async () => {
    queries.length = 0;
    const many = Array.from({ length: 40 }, (_, i) => ({ uid: `s${i}`, id: `s${i}` }));
    await loadRecordsForStudents({}, 's1', many);
    const fq = queries.filter(q => q.c === 'financialRecords');
    expect(fq.length).toBe(2);
    fq.forEach(q => {
      expect(q.w).toContainEqual({ f: 'schoolId', op: '==', v: 's1' });
      expect(q.w.find((w: any) => w.f === 'studentId').v.length).toBeLessThanOrEqual(30);
    });
  });

  it('previews a class without writing anything', async () => {
    writes.length = 0;
    render(<BulkTermBillDialog schoolId="s1" students={students} classes={[{ id: 'b4', name: 'Basic 4' }, { id: 'b5', name: 'Basic 5' }]} />);
    fireEvent.click(screen.getByTestId('bulk-term-bills-trigger'));
    await waitFor(() => expect(screen.getByRole('group', { name: 'Term' })).toBeTruthy());
    fireEvent.click(screen.getByRole('button', { name: /Second Term 2026-2027/ }));
    fireEvent.change(screen.getByTestId('bulk-term-bills-class'), { target: { value: 'b4' } });
    fireEvent.click(screen.getByTestId('bulk-term-bills-preview'));
    await waitFor(() => expect(screen.getByTestId('bulk-term-bills-totals')).toBeTruthy());
    const totals = screen.getByTestId('bulk-term-bills-totals').textContent || '';
    expect(totals).toContain('2');           // two students in Basic 4
    expect(totals).toContain('1,400.00');    // 900 + (600 − 100)
    expect(screen.queryByText('Esi C')).toBeNull();
    expect(writes).toEqual([]);
  });
});
