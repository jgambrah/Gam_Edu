/**
 * GAM EDU — TOBS-27 Core Role Security Defensive Verification Suite.
 * Synthetic in-memory records only (zero production data).
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  evaluateRoleAssignmentPermission,
  evaluateStaffDeactivationPermission,
  wouldLeaveSchoolWithoutOwner,
} from '@/lib/role-security';

type Store = Record<string, Record<string, any>>;
const store: Store = {};
let autoId = 1;

function docRef(col: string, id?: string): any {
  const docId = id || `doc_${autoId++}`;
  const ref: any = {
    _col: col,
    id: docId,
    get: async () => ({ exists: Boolean(store[col]?.[docId]), id: docId, ref, data: () => store[col]?.[docId] }),
    set: async (data: any, opts?: any) => {
      store[col] = store[col] || {};
      store[col][docId] = opts?.merge ? { ...(store[col][docId] || {}), ...data } : { ...data };
    },
    delete: async () => {
      if (store[col]) delete store[col][docId];
    },
  };
  return ref;
}

function queryObj(col: string, filters: Array<[string, any]>): any {
  return {
    _isQuery: true,
    where: (f2: string, _o2: string, v2: any) => queryObj(col, [...filters, [f2, v2]]),
    get: async () => {
      const rows = Object.entries(store[col] || {}).filter(([, d]) => filters.every(([k, x]) => d?.[k] === x));
      return { empty: rows.length === 0, docs: rows.map(([id, d]) => ({ id, data: () => d })) };
    },
  };
}

const mockDb = {
  collection: (col: string) => ({
    doc: (id?: string) => docRef(col, id),
    where: (f: string, _o: string, v: any) => queryObj(col, [[f, v]]),
  }),
  runTransaction: async (fn: (tx: any) => Promise<any>) => {
    const writes: Array<() => Promise<void>> = [];
    const tx = {
      get: async (refOrQuery: any) => refOrQuery.get(),
      set: (ref: any, data: any, opts?: any) => {
        writes.push(() => ref.set(data, opts));
      },
      delete: (ref: any) => {
        writes.push(() => ref.delete());
      },
    };
    const res = await fn(tx);
    for (const w of writes) await w();
    return res;
  },
  batch: () => {
    const ops: Array<() => Promise<void>> = [];
    return {
      set: (ref: any, data: any, opts?: any) => ops.push(() => ref.set(data, opts)),
      delete: (ref: any) => ops.push(() => ref.delete()),
      commit: async () => {
        for (const op of ops) await op();
      },
    };
  },
};

const revokedUids: string[] = [];
const disabledUids: string[] = [];

vi.mock('@/lib/firebaseAdmin', () => ({
  getAdminDb: () => mockDb,
  getAdminAuth: () => ({
    verifyIdToken: async (tok: string) => {
      if (!store.users?.[tok]) throw Object.assign(new Error('Invalid token'), { code: 'auth/invalid-id-token' });
      return {
        uid: tok,
        name: store.users[tok].name,
        email: `${tok}@test.local`,
        role: store.users[tok].claimRole,
      };
    },
    revokeRefreshTokens: async (uid: string) => {
      revokedUids.push(uid);
    },
    updateUser: async (uid: string, opts: any) => {
      if (opts?.disabled) disabledUids.push(uid);
    },
  }),
}));

import { POST as changeRole } from '@/app/api/staff/role/route';
import { deactivateStaffAccount } from '@/app/actions/staff-admin';

const postRole = (who: string, body: any) =>
  changeRole(
    new Request('http://localhost/api/staff/role', {
      method: 'POST',
      headers: { Authorization: `Bearer ${who}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  );

beforeEach(() => {
  for (const k of Object.keys(store)) delete store[k];
  revokedUids.length = 0;
  disabledUids.length = 0;
  autoId = 1;
  store.users = {
    'dir-a1': { schoolId: 'school-a', role: 'Director', name: 'Director A1' },
    'dir-a2': { schoolId: 'school-a', role: 'Director', name: 'Director A2' },
    'admin-a': { schoolId: 'school-a', role: 'Administrator', name: 'Admin A' },
    'principal-a': { schoolId: 'school-a', role: 'Principal', name: 'Principal A' },
    'deputy-a': { schoolId: 'school-a', role: 'Deputy Head', name: 'Deputy A' },
    'registrar-a': { schoolId: 'school-a', role: 'Registrar', name: 'Registrar A' },
    'admissions-a': { schoolId: 'school-a', role: 'Admissions', name: 'Admissions A' },
    'hod-a': { schoolId: 'school-a', role: 'Head of Department', name: 'HoD A' },
    'teacher-a': { schoolId: 'school-a', role: 'Teacher', name: 'Teacher A' },
    'acct-a': { schoolId: 'school-a', role: 'Accountant', name: 'Accountant A' },
    'parent-a': { schoolId: 'school-a', role: 'Parent', name: 'Parent A' },
    'dir-b': { schoolId: 'school-b', role: 'Director', name: 'Director B' },
  };
  store.staff = {
    'dir-a1': { schoolId: 'school-a', role: 'Director', name: 'Director A1', isActive: true },
    'dir-a2': { schoolId: 'school-a', role: 'Director', name: 'Director A2', isActive: true },
    'admin-a': { schoolId: 'school-a', role: 'Administrator', name: 'Admin A', isActive: true },
    'principal-a': { schoolId: 'school-a', role: 'Principal', name: 'Principal A', isActive: true },
    'deputy-a': { schoolId: 'school-a', role: 'Deputy Head', name: 'Deputy A', isActive: true },
    'registrar-a': { schoolId: 'school-a', role: 'Registrar', name: 'Registrar A', isActive: true },
    'admissions-a': { schoolId: 'school-a', role: 'Admissions', name: 'Admissions A', isActive: true },
    'hod-a': { schoolId: 'school-a', role: 'Head of Department', name: 'HoD A', isActive: true },
    'teacher-a': { schoolId: 'school-a', role: 'Teacher', name: 'Teacher A', isActive: true },
    'acct-a': { schoolId: 'school-a', role: 'Accountant', name: 'Accountant A', isActive: true },
    'dir-b': { schoolId: 'school-b', role: 'Director', name: 'Director B', isActive: true },
  };
  store.auditLogs = {};
});

describe('TOBS-27 — Least-Privilege Core Role Management Policy', () => {
  it('blocks self-escalation and self-modification for every school role', async () => {
    for (const who of ['registrar-a', 'admissions-a', 'principal-a', 'deputy-a', 'admin-a', 'teacher-a', 'dir-a1']) {
      const res = await postRole(who, { targetUid: who, newRole: 'Director', reason: 'Self promotion attempt' });
      expect(res.status, `self-change by ${who}`).toBe(403);
    }
  });

  it('denies non-role-manager operational titles (Registrar, Admissions, Principal, Deputy, HoD, Teacher, Accountant, Parent)', async () => {
    for (const who of ['registrar-a', 'admissions-a', 'principal-a', 'deputy-a', 'hod-a', 'teacher-a', 'acct-a', 'parent-a']) {
      const res = await postRole(who, { targetUid: 'teacher-a', newRole: 'Head of Department', reason: 'Unauthorised change' });
      expect(res.status, `role change by ${who}`).toBe(403);
    }
  });

  it('allows Delegated Operational Administrator to manage operational roles, but blocks Director/Owner/Admin grants or edits', async () => {
    // Legitimate operational role assignment: Teacher -> Head of Department
    const ok = await postRole('admin-a', { targetUid: 'teacher-a', newRole: 'Head of Department', reason: 'Appointed Science HoD' });
    expect(ok.status).toBe(200);
    expect(store.users['teacher-a'].role).toBe('Head of Department');
    expect(store.staff['teacher-a'].role).toBe('Head of Department');
    expect(revokedUids).toContain('teacher-a');

    // Audit log records officer, previous role, new role, reason
    const logs = Object.values(store.auditLogs);
    expect(logs.some((l: any) => l.action === 'CHANGE_STAFF_ROLE' && l.previousRole === 'Teacher' && l.newRole === 'Head of Department' && l.reason === 'Appointed Science HoD')).toBe(true);

    // Blocked: Administrator granting Director, Owner, Administrator, or super_admin
    for (const privRole of ['Director', 'Owner', 'Administrator', 'Admin', 'super_admin']) {
      const denied = await postRole('admin-a', { targetUid: 'teacher-a', newRole: privRole, reason: 'Escalation attempt' });
      expect(denied.status, `admin granting ${privRole}`).toBe(403);
    }

    // Blocked: Administrator demoting a Director
    const demoteDir = await postRole('admin-a', { targetUid: 'dir-a2', newRole: 'Teacher', reason: 'Demote director' });
    expect(demoteDir.status).toBe(403);
  });

  it('protects Director/Owner authority and enforces Last-Owner Safeguard across role changes and deactivation', async () => {
    // Director can delegate Administrator role to another staff member
    const delegate = await postRole('dir-a1', { targetUid: 'principal-a', newRole: 'Administrator', reason: 'Delegated operations admin' });
    expect(delegate.status).toBe(200);
    expect(store.staff['principal-a'].role).toBe('Administrator');

    // Director A1 can demote Director A2 when another active Director (dir-a1) remains
    const demoteSecond = await postRole('dir-a1', { targetUid: 'dir-a2', newRole: 'Teacher', reason: 'Stepped down' });
    expect(demoteSecond.status).toBe(200);

    // Now dir-a1 is the LAST active Director: even super-admin / another check blocks removing the last owner
    expect(
      wouldLeaveSchoolWithoutOwner(
        Object.entries(store.staff)
          .filter(([, s]) => s.schoolId === 'school-a')
          .map(([uid, s]) => ({ uid, role: s.role, isActive: s.isActive })),
        'dir-a1',
        'Director',
        'Teacher'
      )
    ).toBe(true);

    // Administrator cannot deactivate Director
    const adminDeact = await deactivateStaffAccount('dir-a1', 'admin-a', 'Attempted removal');
    expect(adminDeact.success).toBe(false);

    // Director B (other school) cannot change or deactivate School A staff
    expect((await postRole('dir-b', { targetUid: 'teacher-a', newRole: 'Principal', reason: 'Cross-school' })).status).toBe(403);
    expect((await deactivateStaffAccount('teacher-a', 'dir-b')).success).toBe(false);

    // Legitimate deactivation by same-school Director succeeds and logs audit event
    const okDeact = await deactivateStaffAccount('acct-a', 'dir-a1', 'Resigned');
    expect(okDeact.success).toBe(true);
    expect(store.users['acct-a'].role).toBe('Former Staff');
    expect(store.staff['acct-a']).toBeUndefined();
    expect(disabledUids).toContain('acct-a');
    expect(Object.values(store.auditLogs).some((l: any) => l.action === 'DEACTIVATE_STAFF_ACCOUNT' && l.previousRole === 'Accountant')).toBe(true);
  });

  it('requires a non-empty documented reason for every role change', async () => {
    const res = await postRole('dir-a1', { targetUid: 'teacher-a', newRole: 'Principal', reason: '   ' });
    expect(res.status).toBe(400);
  });

  it('unit policy matrix checks cover super_admin and deactivation rules cleanly', () => {
    expect(
      evaluateRoleAssignmentPermission({
        callerUid: 'dir-a1',
        callerRole: 'Director',
        callerSchoolId: 'school-a',
        isSuperAdmin: false,
        targetUid: 'teacher-a',
        targetCurrentRole: 'Teacher',
        targetNewRole: 'super_admin',
        targetSchoolId: 'school-a',
      }).allowed
    ).toBe(false);
    expect(
      evaluateStaffDeactivationPermission({
        callerUid: 'registrar-a',
        callerRole: 'Registrar',
        callerSchoolId: 'school-a',
        isSuperAdmin: false,
        targetUid: 'teacher-a',
        targetCurrentRole: 'Teacher',
        targetSchoolId: 'school-a',
      }).allowed
    ).toBe(false);
  });
});
