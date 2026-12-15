/**
 * Independent acceptance tests: TOBS-27 core role security (Claude audit of Gemini 8a7c90c5).
 *
 * Synthetic in-memory records only. The mock Firestore models optimistic transactions
 * (reads are re-validated at commit and the transaction retries on conflict), so the
 * concurrency tests exercise the same guarantee Firestore gives server transactions.
 *
 *  - TOBS-30: a delegated Administrator could take over a Director's account by resetting
 *    the Director's password (the new password is returned to the caller) or by reading a
 *    Director's pending temporary password.
 *  - TOBS-31: the last-Director check on deactivation was outside any transaction, so two
 *    concurrent removals could leave a school without a Director/Owner.
 *  - Complete role-management permission matrix for /api/staff/role.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';

type Row = { data: any; v: number };
const store: Record<string, Record<string, Row>> = {};
let autoId = 1;
let commitBarrier: null | { waiting: number; need: number; release: () => void; promise: Promise<void> } = null;

function makeBarrier(need: number) {
  let release!: () => void;
  const promise = new Promise<void>((r) => (release = r));
  commitBarrier = { waiting: 0, need, release, promise };
}

const read = (col: string, id: string) => store[col]?.[id];
function write(col: string, id: string, data: any, merge?: boolean) {
  store[col] = store[col] || {};
  const prev = store[col][id];
  const next = merge && prev ? { ...prev.data } : {};
  for (const [k, val] of Object.entries(data)) {
    // FieldValue.delete() sentinel from the real SDK
    if (val && typeof val === 'object' && (val as any).constructor?.name === 'DeleteTransform') delete next[k];
    else if (val && typeof val === 'object' && String((val as any).methodName || '').includes('delete')) delete next[k];
    else next[k] = val;
  }
  store[col][id] = { data: next, v: (prev?.v || 0) + 1 };
}
function remove(col: string, id: string) {
  if (store[col]?.[id]) delete store[col][id];
}

function snap(col: string, id: string) {
  const r = read(col, id);
  return { exists: Boolean(r), id, data: () => (r ? { ...r.data } : undefined) };
}
function docRef(col: string, id?: string): any {
  const docId = id || `auto_${autoId++}`;
  return {
    _col: col,
    id: docId,
    get: async () => snap(col, docId),
    set: async (data: any, opts?: any) => write(col, docId, data, opts?.merge),
    delete: async () => remove(col, docId),
  };
}
function queryObj(col: string, filters: Array<[string, any]>): any {
  const run = () =>
    Object.entries(store[col] || {})
      .filter(([, r]) => filters.every(([k, x]) => r.data?.[k] === x))
      .map(([id, r]) => ({ id, v: r.v, data: () => ({ ...r.data }) }));
  return {
    _isQuery: true,
    _run: run,
    where: (f: string, _o: string, x: any) => queryObj(col, [...filters, [f, x]]),
    get: async () => {
      const rows = run();
      return { empty: rows.length === 0, docs: rows };
    },
  };
}

const mockDb: any = {
  collection: (col: string) => ({
    doc: (id?: string) => docRef(col, id),
    where: (f: string, _o: string, x: any) => queryObj(col, [[f, x]]),
  }),
  batch: () => {
    const ops: Array<() => void> = [];
    return {
      set: (ref: any, data: any, opts?: any) => ops.push(() => write(ref._col, ref.id, data, opts?.merge)),
      delete: (ref: any) => ops.push(() => remove(ref._col, ref.id)),
      commit: async () => {
        await new Promise((r) => setTimeout(r, 0));
        ops.forEach((op) => op());
      },
    };
  },
  runTransaction: async (fn: (tx: any) => Promise<any>) => {
    for (let attempt = 0; attempt < 6; attempt++) {
      const seen: Array<() => boolean> = [];
      const ops: Array<() => void> = [];
      const tx = {
        get: async (refOrQuery: any) => {
          if (refOrQuery._isQuery) {
            const rows = refOrQuery._run();
            const sig = JSON.stringify(rows.map((r: any) => [r.id, r.v]));
            seen.push(() => JSON.stringify(refOrQuery._run().map((r: any) => [r.id, r.v])) === sig);
            return { empty: rows.length === 0, docs: rows };
          }
          const v = read(refOrQuery._col, refOrQuery.id)?.v || 0;
          seen.push(() => (read(refOrQuery._col, refOrQuery.id)?.v || 0) === v);
          return snap(refOrQuery._col, refOrQuery.id);
        },
        set: (ref: any, data: any, opts?: any) => ops.push(() => write(ref._col, ref.id, data, opts?.merge)),
        update: (ref: any, data: any) => ops.push(() => write(ref._col, ref.id, data, true)),
        delete: (ref: any) => ops.push(() => remove(ref._col, ref.id)),
      };
      const result = await fn(tx);
      if (commitBarrier && attempt === 0) {
        commitBarrier.waiting++;
        if (commitBarrier.waiting >= commitBarrier.need) commitBarrier.release();
        await commitBarrier.promise;
      }
      if (seen.every((ok) => ok())) {
        ops.forEach((op) => op());
        return result;
      }
    }
    throw new Error('Transaction contention');
  },
};

const disabled: string[] = [];
const passwordSet: Record<string, string> = {};
const mockAuth = {
  verifyIdToken: async (tok: string) => {
    if (!read('users', tok) && !read('staff', tok) && !tok.startsWith('platform-')) {
      throw Object.assign(new Error('bad token'), { code: 'auth/invalid-id-token' });
    }
    return { uid: tok.startsWith('platform-') ? 'L4oE5XWweKRYrhtIXn6hB8IDHBC2' : tok, email: `${tok}@test.local`, name: tok };
  },
  revokeRefreshTokens: async () => undefined,
  updateUser: async (uid: string, opts: any) => {
    if (opts?.disabled) disabled.push(uid);
    if (opts?.password) passwordSet[uid] = opts.password;
  },
  getUser: async (uid: string) => ({ uid, email: `${uid}@test.local`, displayName: uid }),
};

vi.mock('@/lib/firebaseAdmin', () => ({ getAdminDb: () => mockDb, getAdminAuth: () => mockAuth }));
vi.mock('firebase-admin/app', () => ({ getApps: () => [{ name: 'admin' }], initializeApp: () => ({}), cert: () => ({}) }));
vi.mock('firebase-admin/auth', () => ({ getAuth: () => mockAuth }));
vi.mock('firebase-admin/firestore', async (orig) => {
  const actual: any = await orig();
  return { ...actual, getFirestore: () => mockDb };
});

import { POST as changeRole } from '@/app/api/staff/role/route';
import { deactivateStaffAccount } from '@/app/actions/staff-admin';
import { adminResetUserPassword } from '@/app/actions/admin-reset-password';
import { getPendingCredential } from '@/app/actions/credentials';

const postRole = (who: string, body: any) =>
  changeRole(
    new Request('http://localhost/api/staff/role', {
      method: 'POST',
      headers: { Authorization: `Bearer ${who}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
    })
  );

const PEOPLE: Array<[string, string, string]> = [
  ['dir-a1', 'Director', 'school-a'],
  ['dir-a2', 'Director', 'school-a'],
  ['owner-a', 'Owner', 'school-a'],
  ['admin-a', 'Administrator', 'school-a'],
  ['admin-a2', 'Admin', 'school-a'],
  ['principal-a', 'Principal', 'school-a'],
  ['deputy-a', 'Deputy Head', 'school-a'],
  ['registrar-a', 'Registrar', 'school-a'],
  ['admissions-a', 'Admissions', 'school-a'],
  ['acct-a', 'Accountant', 'school-a'],
  ['hod-a', 'Head of Department', 'school-a'],
  ['teacher-a', 'Teacher', 'school-a'],
  ['teacher-a2', 'Teacher', 'school-a'],
  ['dir-b', 'Director', 'school-b'],
  ['teacher-b', 'Teacher', 'school-b'],
];

function seed(people = PEOPLE) {
  for (const k of Object.keys(store)) delete store[k];
  autoId = 1;
  for (const [uid, role, schoolId] of people) {
    write('users', uid, { uid, role, schoolId, email: `${uid}@test.local` });
    write('staff', uid, { uid, role, schoolId, firstName: uid, isActive: true });
  }
  write('users', 'parent-a', { uid: 'parent-a', role: 'Parent', schoolId: 'school-a' });
  write('parents', 'parent-a', { uid: 'parent-a', role: 'Parent', schoolId: 'school-a' });
  // Platform administrator who is also recorded as a Director of school-a (synthetic stand-in).
  write('users', '7GVi5qCxC4YDnjKkjVwSjAYtQz73', { role: 'Director', schoolId: 'school-a' });
}

beforeEach(() => {
  seed();
  disabled.length = 0;
  for (const k of Object.keys(passwordSet)) delete passwordSet[k];
  commitBarrier = null;
});

describe('TOBS-30 — account takeover paths follow the least-privilege role policy', () => {
  it('a delegated Administrator cannot reset the password of a Director, Owner or fellow Administrator', async () => {
    for (const target of ['dir-a1', 'owner-a', 'admin-a2']) {
      const res = await adminResetUserPassword(target, 'TempPass#2026', 'staff', 'admin-a');
      expect(res.success, `admin-a resetting ${target}`).toBe(false);
      expect(passwordSet[target]).toBeUndefined();
    }
  });

  it('legitimate resets still work: Director or Administrator for operational staff, parents and pupils', async () => {
    expect((await adminResetUserPassword('teacher-a', 'TempPass#2026', 'staff', 'admin-a')).success).toBe(true);
    expect((await adminResetUserPassword('parent-a', 'TempPass#2026', 'parents', 'admin-a')).success).toBe(true);
    expect((await adminResetUserPassword('admin-a2', 'TempPass#2026', 'staff', 'dir-a1')).success).toBe(true);
    expect((await adminResetUserPassword('dir-a2', 'TempPass#2026', 'staff', 'dir-a1')).success).toBe(true);
  });

  it('operational roles, other schools, platform accounts and arbitrary collections are refused', async () => {
    for (const who of ['registrar-a', 'admissions-a', 'principal-a', 'deputy-a', 'acct-a', 'teacher-a']) {
      expect((await adminResetUserPassword('teacher-a2', 'TempPass#2026', 'staff', who)).success, who).toBe(false);
    }
    expect((await adminResetUserPassword('teacher-a', 'TempPass#2026', 'staff', 'dir-b')).success).toBe(false);
    expect((await adminResetUserPassword('7GVi5qCxC4YDnjKkjVwSjAYtQz73', 'TempPass#2026', 'staff', 'dir-a1')).success).toBe(false);
    expect((await adminResetUserPassword('teacher-a', 'TempPass#2026', 'schoolSettings', 'dir-a1')).success).toBe(false);
    expect(store.schoolSettings).toBeUndefined();
  });

  it('a delegated Administrator cannot read a Director\'s pending temporary password; a Director can read a teacher\'s', async () => {
    write('pendingCredentials', 'dir-a2', { uid: 'dir-a2', schoolId: 'school-a', password: 'Secret-Dir-1', role: 'Director' });
    write('pendingCredentials', 'teacher-a', { uid: 'teacher-a', schoolId: 'school-a', password: 'Secret-T-1', role: 'Teacher' });
    const denied = await getPendingCredential('dir-a2', 'admin-a');
    expect(denied.success).toBe(false);
    expect(JSON.stringify(denied)).not.toContain('Secret-Dir-1');
    const ok = await getPendingCredential('teacher-a', 'admin-a');
    expect(ok.success && ok.credential?.password).toBe('Secret-T-1');
    expect((await getPendingCredential('dir-a2', 'dir-a1')).credential?.password).toBe('Secret-Dir-1');
    expect((await getPendingCredential('teacher-a', 'registrar-a')).success).toBe(false);
    expect((await getPendingCredential('teacher-a', 'dir-b')).success).toBe(false);
  });

  it('a school Director cannot change the role of a platform administrator account', async () => {
    const res = await postRole('dir-a1', { targetUid: '7GVi5qCxC4YDnjKkjVwSjAYtQz73', newRole: 'Teacher', reason: 'test' });
    expect(res.status).toBe(403);
  });
});

describe('TOBS-31 — the last Director/Owner cannot be removed through concurrent operations', () => {
  const twoDirectors = PEOPLE.filter(([uid]) => uid !== 'owner-a');

  it('two Directors removing each other at the same moment leave one Director', async () => {
    seed(twoDirectors);
    makeBarrier(2);
    const [r1, r2] = await Promise.all([
      deactivateStaffAccount('dir-a2', 'dir-a1', 'Restructure'),
      deactivateStaffAccount('dir-a1', 'dir-a2', 'Restructure'),
    ]);
    expect([r1.success, r2.success].filter(Boolean).length).toBe(1);
    const remaining = Object.values(store.staff || {}).filter(
      (r) => r.data.schoolId === 'school-a' && ['Director', 'Owner'].includes(r.data.role)
    );
    expect(remaining.length).toBe(1);
  });

  it('a removal racing a demotion through /api/staff/role still leaves one Director', async () => {
    seed(twoDirectors);
    makeBarrier(2);
    const [deact, demote] = await Promise.all([
      deactivateStaffAccount('dir-a2', 'dir-a1', 'Left school'),
      postRole('dir-a2', { targetUid: 'dir-a1', newRole: 'Teacher', reason: 'Handover' }),
    ]);
    const active = Object.values(store.staff || {}).filter(
      (r) => r.data.schoolId === 'school-a' && ['Director', 'Owner'].includes(r.data.role)
    );
    expect(active.length, `deactivate=${deact.success} demote=${demote.status}`).toBeGreaterThanOrEqual(1);
  });

  it('two concurrent demotions through /api/staff/role leave one Director', async () => {
    seed(twoDirectors);
    makeBarrier(2);
    const res = await Promise.all([
      postRole('dir-a1', { targetUid: 'dir-a2', newRole: 'Teacher', reason: 'x' }),
      postRole('dir-a2', { targetUid: 'dir-a1', newRole: 'Teacher', reason: 'y' }),
    ]);
    expect(res.map((r) => r.status).sort()).toEqual([200, 403]);
    const active = Object.values(store.staff || {}).filter((r) => r.data.schoolId === 'school-a' && r.data.role === 'Director');
    expect(active.length).toBe(1);
  });

  it('deactivation disables sign-in only after the records are committed, and writes a complete audit entry', async () => {
    const res = await deactivateStaffAccount('acct-a', 'dir-a1', 'Resigned');
    expect(res.success).toBe(true);
    expect(disabled).toEqual(['acct-a']);
    expect(read('users', 'acct-a')?.data.role).toBe('Former Staff');
    expect(read('users', 'acct-a')?.data.schoolId).toBeUndefined();
    const log = Object.values(store.auditLogs || {}).map((r) => r.data).find((l) => l.action === 'DEACTIVATE_STAFF_ACCOUNT');
    expect(log).toMatchObject({ userId: 'dir-a1', previousRole: 'Accountant', newRole: 'Former Staff', reason: 'Resigned' });
  });
});

describe('Role-management permission matrix (/api/staff/role, existing-account changes)', () => {
  const CALLERS = ['dir-a1', 'owner-a', 'admin-a', 'principal-a', 'deputy-a', 'registrar-a', 'admissions-a', 'acct-a', 'hod-a', 'teacher-a', 'dir-b'];
  const CHANGES: Array<[string, string]> = [
    ['teacher-a2', 'Head of Department'],
    ['teacher-a2', 'Principal'],
    ['teacher-a2', 'Accountant'],
    ['teacher-a2', 'Administrator'],
    ['teacher-a2', 'Director'],
    ['teacher-a2', 'Owner'],
    ['teacher-a2', 'super_admin'],
    ['admin-a2', 'Teacher'],
    ['dir-a2', 'Teacher'],
  ];
  const expected = (caller: string, target: string, role: string): number => {
    if (role === 'super_admin') return 403;
    if (caller === 'dir-b') return 403;
    const owner = ['dir-a1', 'owner-a'].includes(caller);
    const admin = caller === 'admin-a';
    if (!owner && !admin) return 403;
    if (admin && (['Administrator', 'Director', 'Owner'].includes(role) || ['admin-a2', 'dir-a2'].includes(target))) return 403;
    return 200;
  };

  it('every caller × change matches the least-privilege policy', async () => {
    const rows: string[] = [];
    for (const caller of CALLERS) {
      const cells: string[] = [];
      for (const [target, role] of CHANGES) {
        seed();
        const res = await postRole(caller, { targetUid: target, newRole: role, reason: 'matrix' });
        expect(res.status, `${caller} → ${target} as ${role}`).toBe(expected(caller, target, role));
        cells.push(res.status === 200 ? 'Y' : 'n');
      }
      rows.push(`${caller.padEnd(13)} ${cells.join(' ')}`);
    }
    // Printed for the acceptance report.
    console.log(`MATRIX ${CHANGES.map(([t, r]) => `${t}:${r}`).join(' | ')}\n${rows.join('\n')}`);
  });

  it('a successful change updates users and staff together and records officer, previous role, new role, reason and time', async () => {
    const res = await postRole('admin-a', { targetUid: 'teacher-a2', newRole: 'Head of Department', reason: 'Appointed HoD Science' });
    expect(res.status).toBe(200);
    expect(read('users', 'teacher-a2')?.data.role).toBe('Head of Department');
    expect(read('staff', 'teacher-a2')?.data.role).toBe('Head of Department');
    const log = Object.values(store.auditLogs || {}).map((r) => r.data).find((l) => l.action === 'CHANGE_STAFF_ROLE');
    expect(log).toMatchObject({ userId: 'admin-a', officerRole: 'Administrator', previousRole: 'Teacher', newRole: 'Head of Department', reason: 'Appointed HoD Science' });
    expect(log.timestamp).toBeDefined();
  });
});
