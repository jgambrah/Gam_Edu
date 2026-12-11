/** BILL-26 / BILL-17: linked children and verified records for parents and students (synthetic data only). */
import { describe, it, expect } from 'vitest';
import { FakeFirestore } from './__tests__/fake-admin-firestore';
import { linkedChildrenFinance, ParentFinanceError } from '@/lib/parent-finance-server';

const S = 's1';
function world() {
  const db = new FakeFirestore();
  const st = (id: string, extra: Record<string, any> = {}) => db.seed(`students/${id}`, { uid: id, schoolId: S, firstName: id, lastName: 'T', classId: 'b4', ...extra });
  st('c1', { admissionNumber: 'ADM-1' });                       // linked via parents/{uid}.studentIds
  st('c2', { admissionNumber: 'ADM-2' });                       // linked via users/{uid}.studentIds
  st('c3', { parentUid: 'p1', admissionNumber: 'ADM-DUP' });    // linked via the student record
  st('c4', { admissionNumber: 'ADM-DUP' });                     // NOT linked; shares a number with c3
  st('x1', { schoolId: 's2', parentId: 'p1' });                 // another school: never returned
  db.seed('parents/p1', { schoolId: S, studentIds: ['c1', 'c3'] });   // c3 listed AND linked on the student: once
  db.seed('users/p1', { schoolId: S, role: 'Parent', studentIds: ['c2', 'ghost'] });
  db.seed('users/p9', { schoolId: S, role: 'Parent' });
  db.seed('users/cook', { schoolId: S, role: 'Cook' });
  db.seed('users/c1', { schoolId: S, role: 'Student' });
  const bill = (id: string, studentId: string, billedAmount: number, extra: Record<string, any> = {}) =>
    db.seed(`financialRecords/${id}`, { schoolId: S, studentId, billedAmount, amountPaid: 0, waiverAmount: 0, status: 'Unpaid', ...extra });
  bill('b1', 'c1', 1292);
  bill('b2', 'ADM-1', 12, { amountPaid: 2, status: 'Partially Paid' });   // legacy, unique -> c1
  db.seed('financialRecords/b2/payments/pay1', { amount: 2, method: 'Cash' });
  bill('b3', 'ADM-DUP', 80);                                               // shared number -> nobody
  bill('b4', 'c4', 500);                                                   // another child's bill
  bill('b5', 'ADM-1', 7, { studentUid: 'c4' });                            // names another student explicitly
  return db;
}

describe('linkedChildrenFinance', () => {
  it('discovers children from every linkage, once each, same school only', async () => {
    const r = await linkedChildrenFinance(world() as any, 'p1');
    expect(r.children.map(c => c.uid).sort()).toEqual(['c1', 'c2', 'c3']);
  });
  it('returns verified legacy records with their receipts; nothing of other students', async () => {
    const r = await linkedChildrenFinance(world() as any, 'p1');
    expect(r.records.c1.map(x => x.id).sort()).toEqual(['b1', 'b2']);
    expect(r.payments.b2).toHaveLength(1);
    expect(r.payments.b1).toBeUndefined(); // canonical bills: the client reads their receipts itself
    const all = Object.values(r.records).flat().map((x: any) => x.id);
    expect(all).not.toContain('b3');
    expect(all).not.toContain('b4');
    expect(all).not.toContain('b5');
  });
  it('a shared number marks the balance as not final, without disclosing the record', async () => {
    const r = await linkedChildrenFinance(world() as any, 'p1');
    expect(r.incomplete.c3).toEqual({ count: 1, amount: 0 });
    expect(r.records.c3).toEqual([]);
    expect(r.incomplete.c1).toEqual({ count: 1, amount: 0 }); // b5: filed under c1's number, names c4
  });
  it('a parent with no linkage gets no children; staff without a parent role are refused', async () => {
    expect((await linkedChildrenFinance(world() as any, 'p9')).children).toEqual([]);
    await expect(linkedChildrenFinance(world() as any, 'cook')).rejects.toBeInstanceOf(ParentFinanceError);
    await expect(linkedChildrenFinance(world() as any, 'nobody')).rejects.toBeInstanceOf(ParentFinanceError);
  });
  it('a student sees only their own records', async () => {
    const r = await linkedChildrenFinance(world() as any, 'c1');
    expect(r.children.map(c => c.uid)).toEqual(['c1']);
    expect(Object.keys(r.records)).toEqual(['c1']);
  });
});
