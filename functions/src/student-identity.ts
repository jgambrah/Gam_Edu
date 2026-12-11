/**
 * Financial identity resolution (BILL-17): which ONE student a financial record belongs to.
 *
 * Shared by the dashboard (re-exported from src/lib/student-identity.ts), the parent server action and the
 * end-of-term rollover, so every view attributes a record the same way.
 *
 * Policy
 *  - School scope: only students of the school are indexed, and a record of another school is never attributed.
 *  - Canonical identifiers first: the student's sign-in uid and document id. A record carrying a canonical id
 *    (studentUid, studentId or uid) belongs to that student, even if a legacy number on it points elsewhere.
 *  - Legacy identifiers (the school's student number `studentId`, `admissionNo`, `admissionNumber`) are used only
 *    when they identify exactly one student of the school. A number shared by two students is AMBIGUOUS, and a
 *    number that is also another student's canonical id is never used as a legacy match.
 *  - Ambiguous and unmatched records are never attributed to anyone: they are listed separately (with their
 *    totals) so they are neither counted twice nor silently dropped.
 *  - Each record is attributed at most once (by record id).
 */

export interface IdentityStudent {
  uid?: string | null;
  id?: string | null;
  studentId?: string | null;
  admissionNo?: string | null;
  admissionNumber?: string | null;
  schoolId?: string | null;
}

export type ResolvedOwner =
  | { status: 'resolved'; owner: string; via: 'canonical' | 'legacy' }
  | { status: 'ambiguous'; key: string }
  | { status: 'unmatched' }
  | { status: 'other-school' };

export interface IdentityIndex {
  schoolId: string | null;
  /** canonical id (uid / doc id) -> owner key; null when two students claim the same canonical id */
  canonical: Map<string, string | null>;
  /** legacy number -> owner key; null when ambiguous */
  legacy: Map<string, string | null>;
  /** owner key -> every identifier of that student */
  keysByOwner: Map<string, string[]>;
}

const norm = (v: unknown): string => (typeof v === 'string' ? v.trim() : typeof v === 'number' ? String(v) : '');

/** The key a student's records are grouped under: the sign-in uid, else the document id. */
export function ownerKeyOf(s: IdentityStudent | null | undefined): string {
  return norm(s?.uid) || norm(s?.id);
}
export function canonicalIdsOf(s: IdentityStudent | null | undefined): string[] {
  return Array.from(new Set([norm(s?.uid), norm(s?.id)].filter(Boolean)));
}
export function legacyKeysOf(s: IdentityStudent | null | undefined): string[] {
  return Array.from(new Set([norm(s?.studentId), norm(s?.admissionNo), norm(s?.admissionNumber)].filter(Boolean)));
}

export function buildIdentityIndex(students: IdentityStudent[], schoolId?: string | null): IdentityIndex {
  const sid = norm(schoolId) || null;
  const canonical = new Map<string, string | null>();
  const legacy = new Map<string, string | null>();
  const keysByOwner = new Map<string, string[]>();
  const seen = new Set<string>();
  for (const s of students || []) {
    if (!s) continue;
    if (sid && norm(s.schoolId) && norm(s.schoolId) !== sid) continue; // another school's student
    const owner = ownerKeyOf(s);
    if (!owner || seen.has(owner)) continue; // the same student listed twice
    seen.add(owner);
    const canon = canonicalIdsOf(s);
    const leg = legacyKeysOf(s);
    keysByOwner.set(owner, Array.from(new Set([...canon, ...leg])));
    for (const k of canon) {
      const prev = canonical.get(k);
      canonical.set(k, prev === undefined || prev === owner ? owner : null);
    }
    for (const k of leg) {
      const prev = legacy.get(k);
      legacy.set(k, prev === undefined || prev === owner ? owner : null);
    }
  }
  return { schoolId: sid, canonical, legacy, keysByOwner };
}

/** Which student a record belongs to (see the policy above). */
export function resolveRecordOwner(record: any, index: IdentityIndex): ResolvedOwner {
  if (!record) return { status: 'unmatched' };
  if (index.schoolId && norm(record.schoolId) && norm(record.schoolId) !== index.schoolId) return { status: 'other-school' };

  // 1. Canonical identifiers. Two different canonical owners on one record = conflict.
  const canonKeys = [norm(record.studentUid), norm(record.studentId), norm(record.uid)].filter(Boolean);
  let canonOwner: string | null = null;
  for (const k of canonKeys) {
    if (!index.canonical.has(k)) continue;
    const o = index.canonical.get(k);
    if (o === null) return { status: 'ambiguous', key: k };
    if (canonOwner && o !== canonOwner) return { status: 'ambiguous', key: k };
    canonOwner = o as string;
  }
  if (canonOwner) return { status: 'resolved', owner: canonOwner, via: 'canonical' };

  // 2. Legacy numbers: only a unique match counts, and never a number that is someone's canonical id.
  const legKeys = [norm(record.studentId), norm(record.admissionNumber), norm(record.admissionNo)].filter(Boolean);
  let legOwner: string | null = null;
  let ambiguousKey: string | null = null;
  for (const k of legKeys) {
    if (!index.legacy.has(k)) continue;
    const o = index.legacy.get(k);
    if (o === null) { ambiguousKey = k; continue; }
    if (legOwner && o !== legOwner) return { status: 'ambiguous', key: k };
    legOwner = o as string;
  }
  if (ambiguousKey) return { status: 'ambiguous', key: ambiguousKey };
  if (legOwner) return { status: 'resolved', owner: legOwner, via: 'legacy' };
  return { status: 'unmatched' };
}

export interface Attribution<R> {
  byOwner: Map<string, R[]>;
  ambiguous: R[];
  unmatched: R[];
  /** records attributed through a legacy number (useful for reports) */
  legacyMatched: number;
}

/** Attributes every record to at most one student (records without an id are de-duplicated by reference). */
export function attributeRecords<R extends { id?: string }>(records: R[], index: IdentityIndex): Attribution<R> {
  const byOwner = new Map<string, R[]>();
  const ambiguous: R[] = [];
  const unmatched: R[] = [];
  const seenIds = new Set<string>();
  const seenRefs = new Set<R>();
  let legacyMatched = 0;
  for (const r of records || []) {
    if (!r) continue;
    if (r.id) { if (seenIds.has(r.id)) continue; seenIds.add(r.id); }
    else { if (seenRefs.has(r)) continue; seenRefs.add(r); }
    const res = resolveRecordOwner(r, index);
    if (res.status === 'resolved') {
      if (res.via === 'legacy') legacyMatched++;
      const list = byOwner.get(res.owner);
      if (list) list.push(r); else byOwner.set(res.owner, [r]);
    } else if (res.status === 'ambiguous') ambiguous.push(r);
    else if (res.status === 'unmatched') unmatched.push(r);
  }
  return { byOwner, ambiguous, unmatched, legacyMatched };
}

/** The records of one student (empty when the student is not in the index). */
export function recordsOfStudent<R extends { id?: string }>(student: IdentityStudent, records: R[], index: IdentityIndex): R[] {
  const owner = ownerKeyOf(student);
  if (!owner) return [];
  return (records || []).filter(r => {
    const res = resolveRecordOwner(r, index);
    return res.status === 'resolved' && res.owner === owner;
  }).filter((r, i, arr) => !r.id || arr.findIndex(x => x.id === r.id) === i);
}

/** Every identifier under which a student's bills may be filed (for queries; attribution still goes through the index). */
export function lookupKeysOf(student: IdentityStudent, index?: IdentityIndex): string[] {
  const owner = ownerKeyOf(student);
  const all = [...canonicalIdsOf(student), ...legacyKeysOf(student)];
  if (!index) return Array.from(new Set(all));
  // Only keys that resolve to this student (an ambiguous number is not queried for one student).
  return Array.from(new Set(all.filter(k => index.canonical.get(k) === owner || index.legacy.get(k) === owner)));
}

/**
 * Records that MAY belong to this student but cannot be attributed (an identifier on them is shared with
 * another student). They are not counted for anyone; the student's balance is shown as not fully established.
 */
export function unresolvedRecordsFor<R extends { id?: string }>(student: IdentityStudent, records: R[], index: IdentityIndex): R[] {
  const mine = new Set([...canonicalIdsOf(student), ...legacyKeysOf(student)]);
  if (mine.size === 0) return [];
  return (records || []).filter((r: any) => {
    const ids = [norm(r?.studentUid), norm(r?.studentId), norm(r?.uid), norm(r?.admissionNumber), norm(r?.admissionNo)];
    if (!ids.some(k => k && mine.has(k))) return false;
    return resolveRecordOwner(r, index).status === 'ambiguous';
  });
}

/** Looks up which students of the school carry `key` in `field` ('id' = document id). Returns their owner keys (at most 2 needed). */
export type StudentKeyFinder = (field: 'id' | 'uid' | 'studentId' | 'admissionNumber' | 'admissionNo', key: string) => Promise<string[]>;

/**
 * The identifiers under which money may be moved for this student (payment allocation, held credit): the
 * canonical ids, plus each legacy number that belongs to this student ALONE in the school — verified against
 * the student records, so credit can never move onto another student's bill through a shared number.
 */
export async function verifiedFinancialKeys(student: IdentityStudent, find: StudentKeyFinder): Promise<string[]> {
  const owner = ownerKeyOf(student);
  if (!owner) return [];
  const out = new Set(canonicalIdsOf(student));
  for (const k of legacyKeysOf(student)) {
    if (out.has(k)) continue;
    try {
      const hits = new Set<string>();
      for (const field of ['id', 'uid', 'studentId', 'admissionNumber', 'admissionNo'] as const) {
        (await find(field, k)).forEach(o => hits.add(o));
        if (hits.size > 1) break;
      }
      if (hits.size === 1 && hits.has(owner)) out.add(k);
    } catch { /* unverifiable: not used */ }
  }
  return Array.from(out);
}
