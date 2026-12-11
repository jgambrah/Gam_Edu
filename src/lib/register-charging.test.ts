/** BILL-29: charging a register saved without the register page (offline replay, finance reconciliation). */
import { describe, it, expect, vi } from 'vitest';
import { chargeSavedRegister } from '@/lib/register-charging';

const st = (uid: string, extra: any = {}) => ({ uid, id: `doc-${uid}`, firstName: uid, lastName: 'T', classId: 'b4', ...extra } as any);
const deps = () => ({
  bill: vi.fn(async (_f: any, students: any[]) => ({ successful: students.length, failed: 0, totalBilled: students.length * 6, errors: [] })),
  reverse: vi.fn(async () => {}),
});

describe('chargeSavedRegister', () => {
  it('charges Present/Late through the shared decision and corrects Absent/Excused; one status per student', async () => {
    const d = deps();
    const r = await chargeSavedRegister({} as any, 's1', '2027-01-13', [
      { studentId: 'a', status: 'Present' }, { studentId: 'b', status: 'Late' }, { studentId: 'c', status: 'Absent' },
      { studentId: 'e', status: 'Excused' }, { studentId: 'a', status: 'Present' }, { studentId: 'f', status: 'Present' },
      { studentId: 'g', status: 'Absent' }, { studentId: 'g', status: 'Present' },
    ], [st('a'), st('b'), st('c'), st('e'), st('g')], d);
    expect(d.bill).toHaveBeenCalledTimes(1);
    const [, billed, day, school] = d.bill.mock.calls[0] as any[];
    expect(billed.map((s: any) => s.uid).sort()).toEqual(['a', 'b', 'g']);   // last status wins for g; a once
    expect(school).toBe('s1');
    expect((day as Date).toISOString().slice(0, 10)).toBe('2027-01-13');
    expect(d.reverse.mock.calls.map((c: any[]) => c[2].uid).sort()).toEqual(['c', 'e']);
    expect(r).toEqual({ billed: { successful: 3, failed: 0, totalBilled: 18 }, corrected: 2, unknownStudents: 1, error: null });
  });
  it('a charging failure is reported (never thrown) so the save is kept and finance reconciles', async () => {
    const d = deps();
    d.bill.mockRejectedValueOnce(new Error('permission-denied'));
    const r = await chargeSavedRegister({} as any, 's1', '2027-01-13', [{ studentId: 'a', status: 'Present' }, { studentId: 'c', status: 'Absent' }], [st('a')], d);
    expect(r.error).toBe('permission-denied');
    expect(r.corrected).toBe(1); // the absence correction still runs
    const partial = deps();
    partial.bill.mockResolvedValueOnce({ successful: 1, failed: 2, totalBilled: 6, errors: [] });
    expect((await chargeSavedRegister({} as any, 's1', '2027-01-13', [{ studentId: 'a', status: 'Present' }], [st('a')], partial)).error)
      .toBe('2 charge(s) could not be recorded.');
  });
  it('an invalid date charges nothing', async () => {
    const d = deps();
    expect((await chargeSavedRegister({} as any, 's1', '13/01/2027', [{ studentId: 'a', status: 'Present' }], [st('a')], d)).error).toBeTruthy();
    expect(d.bill).not.toHaveBeenCalled();
  });
});
