/**
 * Server-side (Admin SDK) financial records for a parent's linked children, or for a student (BILL-17, BILL-26).
 *
 * Why on the server: bills filed under a legacy student number cannot be proven to belong to a parent's child
 * inside the security rules, so the rules (correctly) refuse them to parents. Here the link and the number are
 * verified against the school's student records, and only records that belong to the child alone are returned.
 *
 * Child discovery uses every approved linkage, the same three the rules accept:
 *   1. the parent's own record   parents/{uid}.studentIds (and the other list field names),
 *   2. the parent's user profile users/{uid}.studentIds (…),
 *   3. the student's record      students/{id}.parentId | parentUid | guardianId == the parent's uid.
 * Only students of the caller's own school are returned. Unknown ids are skipped (no access).
 *
 * Legacy numbers: used only when verified to identify this child alone (verifiedFinancialKeys). Records under a
 * number shared with another student are NOT returned (they may be the other student's); they are only counted,
 * so the portal can say the balance is not final. Their amounts are not disclosed.
 */
import { canonicalIdsOf, legacyKeysOf, ownerKeyOf, verifiedFinancialKeys, type StudentKeyFinder } from '@/lib/student-identity';

const LINK_FIELDS = ['studentIds', 'student_ids', 'studentIDs', 'childrenIds', 'linkedStudentIds', 'linked_students', 'students'];
const STUDENT_PARENT_FIELDS = ['parentId', 'parentUid', 'guardianId'];
const PARENT_ROLES = new Set(['parent', 'guardian']);
const STUDENT_ROLES = new Set(['student']);

export interface LinkedChild {
  id: string; uid: string; firstName: string; lastName: string; classId: string; className?: string;
  studentId?: string; admissionNumber?: string; admissionNo?: string; schoolId: string;
}
export interface LinkedFinance {
  schoolId: string;
  children: LinkedChild[];
  /** owner key -> the child's records (canonical and verified legacy), plain JSON */
  records: Record<string, any[]>;
  /** record id -> its receipts, for records the client cannot read itself (filed under a legacy number) */
  payments: Record<string, any[]>;
  /** owner key -> records that may be the child's but could not be attributed safely (count only) */
  incomplete: Record<string, { count: number; amount: number }>;
}

export class ParentFinanceError extends Error {
  constructor(message: string, public status = 403) { super(message); }
}

type Db = any; // firebase-admin Firestore (or the in-memory test double)

const str = (v: unknown) => (typeof v === 'string' ? v.trim() : '');
const lim = (q: any, n: number) => (typeof q.limit === 'function' ? q.limit(n) : q);

/** Timestamps -> { __ms } so the result is plain JSON; the client turns them back into Timestamps. */
export function toPlain(v: any): any {
  if (v == null) return v;
  if (typeof v?.toMillis === 'function') return { __ms: v.toMillis() };
  if (v instanceof Date) return { __ms: v.getTime() };
  if (Array.isArray(v)) return v.map(toPlain);
  if (typeof v === 'object') {
    const o: any = {};
    for (const [k, x] of Object.entries(v)) o[k] = toPlain(x);
    return o;
  }
  return v;
}

function finderFor(db: Db, schoolId: string): StudentKeyFinder {
  return async (field, key) => {
    if (field === 'id') {
      const s = await db.collection('students').doc(key).get();
      return s.exists && s.data()?.schoolId === schoolId ? [String(s.data()?.uid || s.id)] : [];
    }
    const snap = await lim(db.collection('students').where('schoolId', '==', schoolId).where(field, '==', key), 2).get();
    return snap.docs.map((d: any) => String(d.data()?.uid || d.id));
  };
}

async function studentById(db: Db, schoolId: string, id: string): Promise<any | null> {
  if (!id) return null;
  const s = await db.collection('students').doc(id).get();
  if (s.exists) return s.data()?.schoolId === schoolId ? { id: s.id, ...s.data() } : null;
  const q = await lim(db.collection('students').where('schoolId', '==', schoolId).where('uid', '==', id), 2).get();
  return q.docs.length === 1 ? { id: q.docs[0].id, ...q.docs[0].data() } : null; // two students with one uid: ambiguous, skipped
}

/** Who is asking: role and school from the token claims, else from users/{uid} and parents/{uid}. */
export async function resolveCaller(db: Db, uid: string, claims: { role?: string; schoolId?: string } = {}) {
  const [userSnap, parentSnap] = await Promise.all([db.collection('users').doc(uid).get(), db.collection('parents').doc(uid).get()]);
  const user = userSnap.exists ? userSnap.data() : null;
  const parent = parentSnap.exists ? parentSnap.data() : null;
  const role = String(claims.role || user?.role || (parent ? 'Parent' : '')).toLowerCase();
  const schoolId = str(claims.schoolId) || str(user?.schoolId) || str(parent?.schoolId);
  return { role, schoolId, user, parent };
}

export async function linkedChildrenFinance(db: Db, uid: string, claims: { role?: string; schoolId?: string } = {}): Promise<LinkedFinance> {
  if (!uid) throw new ParentFinanceError('Sign in again.', 401);
  const { role, schoolId, user, parent } = await resolveCaller(db, uid, claims);
  if (!schoolId) throw new ParentFinanceError('Your account is not linked to a school.');

  // ---- children ----
  const children = new Map<string, any>();
  const add = (s: any) => { if (s && s.schoolId === schoolId) { const k = ownerKeyOf(s); if (k && !children.has(k)) children.set(k, s); } };
  if (STUDENT_ROLES.has(role)) {
    add(await studentById(db, schoolId, uid));
  } else if (PARENT_ROLES.has(role)) {
    const ids = new Set<string>();
    for (const src of [parent, user]) for (const f of LINK_FIELDS) {
      const v = src?.[f];
      if (Array.isArray(v)) v.forEach((x: any) => str(x) && ids.add(str(x)));
    }
    for (const id of Array.from(ids).slice(0, 20)) add(await studentById(db, schoolId, id));
    for (const f of STUDENT_PARENT_FIELDS) {
      const q = await db.collection('students').where('schoolId', '==', schoolId).where(f, '==', uid).get();
      q.docs.forEach((d: any) => add({ id: d.id, ...d.data() }));
    }
  } else {
    throw new ParentFinanceError('This is available to parents and students only.');
  }

  // ---- records per child ----
  const finder = finderFor(db, schoolId);
  const out: LinkedFinance = { schoolId, children: [], records: {}, payments: {}, incomplete: {} };
  for (const [owner, s] of children) {
    out.children.push({
      id: s.id, uid: str(s.uid) || s.id, firstName: s.firstName || '', lastName: s.lastName || '', classId: s.classId || '',
      className: s.className, studentId: s.studentId, admissionNumber: s.admissionNumber, admissionNo: s.admissionNo, schoolId,
    });
    const canonical = new Set(canonicalIdsOf(s));
    const keys = await verifiedFinancialKeys(s, finder);
    const sharedNumbers = legacyKeysOf(s).filter(k => !keys.includes(k) && !canonical.has(k));
    const recs = new Map<string, any>();
    let incomplete = 0;
    for (const k of keys) {
      const snap = await db.collection('financialRecords').where('schoolId', '==', schoolId).where('studentId', '==', k).get();
      snap.docs.forEach((d: any) => {
        const r = d.data();
        // A record that explicitly names another student (studentUid) is not this child's.
        if (str(r.studentUid) && !canonical.has(str(r.studentUid))) { if (r.isArchived !== true) incomplete++; return; }
        recs.set(d.id, { id: d.id, ...r });
      });
    }
    for (const k of sharedNumbers) {
      const snap = await db.collection('financialRecords').where('schoolId', '==', schoolId).where('studentId', '==', k).get();
      incomplete += snap.docs.filter((d: any) => d.data()?.isArchived !== true).length;
    }
    const list = Array.from(recs.values());
    out.records[owner] = list.map(toPlain);
    if (incomplete) out.incomplete[owner] = { count: incomplete, amount: 0 };
    // Receipts of records the client cannot read itself (not filed under the child's canonical id).
    for (const r of list) {
      if (canonical.has(str(r.studentId))) continue;
      if (!((Number(r.amountPaid) || 0) > 0)) continue;
      const p = await db.collection('financialRecords').doc(r.id).collection('payments').get();
      out.payments[r.id] = p.docs.map((d: any) => toPlain({ id: d.id, ...d.data() }));
    }
  }
  return out;
}
