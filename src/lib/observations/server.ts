import { getAdminAuth, getAdminDb } from '@/lib/firebaseAdmin';
import { TEACHING_ROLES } from '@/lib/staff-roles';
import { createDefaultFormalRubric, createDefaultWalkthroughRubric } from './rubrics';
import type { ClassroomObservation, ImprovementActionItem, LessonDeliveryEvidence, ObservationRubric } from './types';

export const OBSERVATIONS_COLLECTION = 'classroomObservations';
export const RUBRICS_COLLECTION = 'schoolObservationRubrics';

/**
 * Director-managed academic supervision assignments (TOBS-17, audit TOBS-22).
 *
 * SERVER-ONLY: no Firestore rule matches this collection, so every client read and write is denied by default and
 * it changes only through /api/observations/supervision (Director / Administrator, audit-logged). Authorisation is
 * never read from the `users` document: its owner may edit every field except role and schoolId, and any
 * isAdmin() role of the school (Principal, Deputy, Registrar, Admissions...) may edit it, so fields stored there
 * could be self-granted.
 */
export const SUPERVISION_ASSIGNMENTS_COLLECTION = 'observationSupervisionAssignments';

export function supervisionAssignmentDocId(schoolId: string, uid: string): string {
  return `${schoolId}__${uid}`;
}

export interface SupervisionAssignment {
  schoolId: string;
  uid: string;
  /** The staff member's academic department, set by the Director (used for Head of Department scope). */
  department?: string;
  /** Principal / Head / Deputy / Academic Coordinator: explicit school-wide academic supervision. */
  academicSupervisionAuthorized?: boolean;
  assignedTeacherIds?: string[];
  assignedDepartments?: string[];
  /** Director-designated independent Lesson Plan reviewer (any plan of the school except their own). */
  lessonPlanReviewer?: boolean;
  updatedAt?: string;
  updatedByUid?: string;
  updatedByName?: string;
}

export async function loadSupervisionAssignment(
  schoolId: string,
  uid: string
): Promise<SupervisionAssignment | null> {
  if (!schoolId || !uid) return null;
  const snap = await getAdminDb()
    .collection(SUPERVISION_ASSIGNMENTS_COLLECTION)
    .doc(supervisionAssignmentDocId(schoolId, uid))
    .get();
  const d = snap.exists ? (snap.data() as SupervisionAssignment) : null;
  // The document id already binds school and user; the stored fields must agree.
  if (!d || d.schoolId !== schoolId || d.uid !== uid) return null;
  return d;
}

/** Trusted (Director-set) departments of every configured staff member of a school. */
export async function loadSchoolDepartments(schoolId: string): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  if (!schoolId) return out;
  const snap = await getAdminDb()
    .collection(SUPERVISION_ASSIGNMENTS_COLLECTION)
    .where('schoolId', '==', schoolId)
    .get();
  for (const d of snap.docs) {
    const a = d.data() as SupervisionAssignment;
    if (a?.uid && typeof a.department === 'string' && a.department.trim()) out.set(a.uid, a.department.trim());
  }
  return out;
}

export async function loadTrustedDepartment(schoolId: string, uid: string): Promise<string> {
  const a = await loadSupervisionAssignment(schoolId, uid);
  return typeof a?.department === 'string' ? a.department.trim() : '';
}

/** Teacher ids a scoped supervisor may supervise (explicit assignments plus teachers of assigned departments). */
export function supervisedTeacherIdsOf(caller: ObservationCaller, departments: Map<string, string>): string[] {
  const ids = new Set(caller.assignedTeacherIds);
  const depts = new Set(caller.assignedDepartments.map((d) => d.toLowerCase()));
  for (const [uid, dept] of departments) {
    if (depts.has(dept.toLowerCase())) ids.add(uid);
  }
  ids.delete(caller.uid);
  return Array.from(ids);
}

export const RELEASED_OBSERVATION_STATUSES = new Set([
  'released',
  'acknowledged',
  'follow_up_open',
  'closed',
]);

/** Roles with unconditional school-wide academic supervision authority (TOBS-17). */
export const SCHOOL_WIDE_ADMIN_ROLES = new Set([
  'Director',
  'Administrator',
  'Admin',
]);

/**
 * School leadership titles that receive school-wide supervision ONLY when explicitly authorised
 * (`academicSupervisionAuthorized === true` or `supervisionScope === 'school'`). Never inferred
 * merely from a title string (TOBS-17).
 */
export const PRINCIPAL_HEAD_ROLES = new Set([
  'Principal',
  'Head of School',
  'Head Teacher',
  'Headmaster',
  'Headmistress',
]);

/** Supervisory roles scoped to assigned teachers/departments unless explicitly elevated. */
export const DEPUTY_COORDINATOR_ROLES = new Set([
  'Deputy Head',
  'Vice Principal',
  'Academic Coordinator',
]);

/** Departmental heads scoped strictly to their assigned department(s) and teachers. */
export const DEPARTMENT_HEAD_ROLES = new Set([
  'Head of Department',
]);

const MANAGEMENT_OBSERVER_ROLES = new Set([
  ...SCHOOL_WIDE_ADMIN_ROLES,
  ...PRINCIPAL_HEAD_ROLES,
  ...DEPUTY_COORDINATOR_ROLES,
  ...DEPARTMENT_HEAD_ROLES,
]);

const TEACHING_ROLE_SET = new Set<string>(TEACHING_ROLES);

export type SupervisionScope = 'school' | 'assigned' | 'department' | 'teacher';

export interface ObservationCaller {
  uid: string;
  schoolId: string;
  role: string;
  name: string;
  isManagementObserver: boolean;
  isTeacher: boolean;
  supervisionScope: SupervisionScope;
  canManageRubrics: boolean;
  assignedTeacherIds: string[];
  assignedDepartments: string[];
  /** Director-set academic department (trusted; never from the users document). */
  department: string;
  /** Director-designated independent Lesson Plan reviewer. */
  lessonPlanReviewer: boolean;
}

function normalizeStringArray(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .map((x) => (typeof x === 'string' ? x.trim() : ''))
    .filter((x) => x.length > 0)
    .slice(0, 200);
}

/**
 * `u` MUST be the server-only supervision assignment (see SUPERVISION_ASSIGNMENTS_COLLECTION), or null when the
 * Director has configured nothing for this person. Never pass the `users` document (audit TOBS-22).
 */
export function resolveSupervisionScope(u: Partial<SupervisionAssignment> | null, role: string): {
  supervisionScope: SupervisionScope;
  isManagementObserver: boolean;
  canManageRubrics: boolean;
  assignedTeacherIds: string[];
  assignedDepartments: string[];
} {
  u = u || {};
  const assignedTeacherIds = normalizeStringArray(u.assignedTeacherIds);
  const deptList = normalizeStringArray(u.assignedDepartments);
  const ownDept = typeof u.department === 'string' ? u.department.trim() : '';
  const assignedDepartments =
    ownDept && !deptList.some((d) => d.toLowerCase() === ownDept.toLowerCase())
      ? [...deptList, ownDept]
      : deptList;

  const explicitlySchoolWide = u.academicSupervisionAuthorized === true;

  if (SCHOOL_WIDE_ADMIN_ROLES.has(role)) {
    return {
      supervisionScope: 'school',
      isManagementObserver: true,
      canManageRubrics: true,
      assignedTeacherIds,
      assignedDepartments,
    };
  }

  if (PRINCIPAL_HEAD_ROLES.has(role) || DEPUTY_COORDINATOR_ROLES.has(role)) {
    return {
      supervisionScope: explicitlySchoolWide ? 'school' : 'assigned',
      isManagementObserver: true,
      canManageRubrics: explicitlySchoolWide,
      assignedTeacherIds,
      assignedDepartments: deptList,
    };
  }

  if (DEPARTMENT_HEAD_ROLES.has(role)) {
    return {
      supervisionScope: 'department',
      isManagementObserver: true,
      canManageRubrics: false,
      assignedTeacherIds,
      assignedDepartments,
    };
  }

  return {
    supervisionScope: 'teacher',
    isManagementObserver: false,
    canManageRubrics: false,
    assignedTeacherIds: [],
    assignedDepartments: [],
  };
}

export function canSuperviseTeacher(
  caller: ObservationCaller,
  teacherId: string,
  teacherDepartment?: string
): boolean {
  if (caller.supervisionScope === 'school') return true;
  if (caller.supervisionScope === 'assigned' || caller.supervisionScope === 'department') {
    if (caller.assignedTeacherIds.includes(teacherId)) return true;
    const dept = (teacherDepartment || '').trim().toLowerCase();
    if (dept && caller.assignedDepartments.some((d) => d.toLowerCase() === dept)) return true;
    return false;
  }
  return false;
}

/**
 * `teacherDepartment` must be the teacher's CURRENT trusted (Director-set) department. The department copied onto
 * the observation when it was created is informational only and is never used for authorisation (audit TOBS-22).
 */
export function canViewObservation(
  caller: ObservationCaller,
  obs: Pick<ClassroomObservation, 'schoolId' | 'teacherId' | 'observerId' | 'status' | 'observationType'>,
  teacherDepartment?: string
): boolean {
  if (obs.schoolId !== caller.schoolId) return false;
  if (caller.supervisionScope === 'school') return true;
  if (obs.observerId === caller.uid) return true;
  if (obs.teacherId === caller.uid) return RELEASED_OBSERVATION_STATUSES.has(obs.status);
  if (caller.supervisionScope === 'assigned' || caller.supervisionScope === 'department') {
    return canSuperviseTeacher(caller, obs.teacherId, teacherDepartment);
  }
  return false;
}

export function canManageObservation(
  caller: ObservationCaller,
  obs: Pick<ClassroomObservation, 'schoolId' | 'teacherId' | 'observerId'>,
  teacherDepartment?: string
): boolean {
  if (obs.schoolId !== caller.schoolId) return false;
  // Nobody manages (releases, corrects, closes) a record about themselves (audit TOBS-22).
  if (obs.teacherId === caller.uid) return false;
  if (caller.supervisionScope === 'school') return true;
  if (caller.supervisionScope === 'assigned' || caller.supervisionScope === 'department') {
    if (obs.observerId === caller.uid) return true;
    return canSuperviseTeacher(caller, obs.teacherId, teacherDepartment);
  }
  return false;
}

export async function authenticateObservationCaller(
  req: Request
): Promise<
  | { ok: true; caller: ObservationCaller }
  | { ok: false; status: number; error: string }
> {
  const authHeader = req.headers.get('authorization') || req.headers.get('Authorization') || '';
  const match = authHeader.match(/^Bearer\s+(.+)$/i);
  if (!match?.[1]) {
    return { ok: false, status: 401, error: 'Authentication required.' };
  }
  try {
    const decoded = await getAdminAuth().verifyIdToken(match[1].trim());
    const db = getAdminDb();
    const userSnap = await db.collection('users').doc(decoded.uid).get();
    if (!userSnap.exists) {
      return { ok: false, status: 403, error: 'User profile not found.' };
    }
    const u = userSnap.data() || {};
    const schoolId = String(u.schoolId || '').trim();
    const role = String(u.role || '').trim();
    if (!schoolId) {
      return { ok: false, status: 403, error: 'School context missing.' };
    }

    const assignment = await loadSupervisionAssignment(schoolId, decoded.uid);
    const scopeInfo = resolveSupervisionScope(assignment, role);
    const isTeacher = TEACHING_ROLE_SET.has(role);

    // Strictly deny parents, students, accountants, librarians, and other non-teaching staff
    // from accessing confidential classroom observations.
    if (!scopeInfo.isManagementObserver && !isTeacher) {
      return {
        ok: false,
        status: 403,
        error: 'Classroom observation records are restricted to authorised academic supervisors and teaching staff.',
      };
    }

    return {
      ok: true,
      caller: {
        uid: decoded.uid,
        schoolId,
        role,
        name: String(decoded.name || u.name || decoded.email || decoded.uid),
        isManagementObserver: scopeInfo.isManagementObserver,
        isTeacher,
        supervisionScope: scopeInfo.supervisionScope,
        canManageRubrics: scopeInfo.canManageRubrics,
        assignedTeacherIds: scopeInfo.assignedTeacherIds,
        assignedDepartments: scopeInfo.assignedDepartments,
        department: typeof assignment?.department === 'string' ? assignment.department.trim() : '',
        lessonPlanReviewer: assignment?.lessonPlanReviewer === true,
      },
    };
  } catch {
    return { ok: false, status: 401, error: 'Invalid or expired authentication token.' };
  }
}

/** Upper bound for observation API request bodies (audit OBS-AUD-12). */
export const MAX_OBSERVATION_BODY_BYTES = 64 * 1024;

/** Reads a JSON object body, refusing oversized or malformed payloads. */
export async function readBoundedJson(
  req: Request,
  maxBytes = MAX_OBSERVATION_BODY_BYTES
): Promise<{ ok: true; body: Record<string, any> } | { ok: false; status: number; error: string }> {
  const raw = await req.text().catch(() => '');
  if (raw.length > maxBytes) return { ok: false, status: 413, error: 'Request payload too large.' };
  try {
    const body = JSON.parse(raw);
    if (!body || typeof body !== 'object' || Array.isArray(body)) {
      return { ok: false, status: 400, error: 'Invalid JSON payload.' };
    }
    return { ok: true, body };
  } catch {
    return { ok: false, status: 400, error: 'Invalid JSON payload.' };
  }
}

const ACTION_STATUSES = new Set(['open', 'in_progress', 'completed']);
const str = (v: unknown, max: number) => (typeof v === 'string' ? v.trim().slice(0, max) : '');

/**
 * Normalises client-supplied improvement actions (audit OBS-AUD-05): only the documented fields, bounded strings,
 * a valid status, and a stable id. Arbitrary nested objects are never persisted.
 */
export function sanitizeActionItems(raw: unknown): ImprovementActionItem[] {
  if (!Array.isArray(raw)) return [];
  return raw
    .slice(0, 12)
    .filter((a) => a && typeof a === 'object')
    .map((a: any, i: number) => {
      const item: ImprovementActionItem = {
        id: str(a.id, 60) || `act_${i + 1}`,
        area: str(a.area, 200),
        action: str(a.action, 600),
        expectedOutcome: str(a.expectedOutcome, 400),
        responsiblePerson: str(a.responsiblePerson, 120),
        supportRequired: str(a.supportRequired, 200),
        targetDate: str(a.targetDate, 10),
        status: ACTION_STATUSES.has(a.status) ? a.status : 'open',
      };
      if (str(a.completionEvidence, 500)) item.completionEvidence = str(a.completionEvidence, 500);
      if (str(a.followUpDate, 10)) item.followUpDate = str(a.followUpDate, 10);
      if (str(a.followUpOutcome, 800)) item.followUpOutcome = str(a.followUpOutcome, 800);
      if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(str(a.teacherUpdatedAt, 40))) item.teacherUpdatedAt = str(a.teacherUpdatedAt, 40);
      if (str(a.teacherProgressNote, 500)) item.teacherProgressNote = str(a.teacherProgressNote, 500);
      if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(str(a.teacherProgressUpdatedAt, 40))) item.teacherProgressUpdatedAt = str(a.teacherProgressUpdatedAt, 40);
      if (str(a.teacherProgressUpdatedBy, 120)) item.teacherProgressUpdatedBy = str(a.teacherProgressUpdatedBy, 120);
      if (str(a.managementProgressNote, 500)) item.managementProgressNote = str(a.managementProgressNote, 500);
      if (/^\d{4}-\d{2}-\d{2}T[\d:.]+Z$/.test(str(a.managementProgressUpdatedAt, 40))) item.managementProgressUpdatedAt = str(a.managementProgressUpdatedAt, 40);
      if (str(a.managementProgressUpdatedBy, 120)) item.managementProgressUpdatedBy = str(a.managementProgressUpdatedBy, 120);
      return item;
    });
}

const OBJECTIVES_ACHIEVED = new Set(['fully', 'partially', 'not_yet', 'not_applicable']);

/** Normalises lesson delivery evidence to its documented bounded string fields (audit OBS-AUD-05). */
export function sanitizeDeliveryEvidence(raw: unknown): LessonDeliveryEvidence {
  const r: any = raw && typeof raw === 'object' ? raw : {};
  const out: LessonDeliveryEvidence = {};
  for (const k of [
    'plannedObjectivesNotes',
    'actualDeliveryNotes',
    'activitiesNotes',
    'learnerParticipationNotes',
    'resourcesUsedNotes',
    'assessmentOfUnderstandingNotes',
  ] as const) {
    if (str(r[k], 1500)) out[k] = str(r[k], 1500);
  }
  if (OBJECTIVES_ACHIEVED.has(r.objectivesAchieved)) out.objectivesAchieved = r.objectivesAchieved;
  return out;
}

/**
 * The observed teacher must be a teaching member of the caller's own school (audit OBS-AUD-08).
 * Returns the teacher's display name from the server-side profile, never trusting the client-supplied name.
 */
export async function resolveTeacherInSchool(
  teacherId: string,
  schoolId: string
): Promise<{ ok: true; name: string; department: string } | { ok: false }> {
  if (!teacherId) return { ok: false };
  const db = getAdminDb();
  const snap = await db.collection('users').doc(teacherId).get();
  const u = snap.exists ? snap.data() || {} : null;
  if (!u || String(u.schoolId || '') !== schoolId) return { ok: false };
  const role = String(u.role || '');
  if (!TEACHING_ROLE_SET.has(role) && !MANAGEMENT_OBSERVER_ROLES.has(role)) return { ok: false };
  return {
    ok: true,
    name: String(u.name || u.displayName || '').trim(),
    // Trusted Director-set department only; users.department is self-editable (audit TOBS-22).
    department: await loadTrustedDepartment(schoolId, teacherId),
  };
}

export async function loadSchoolRubrics(schoolId: string): Promise<ObservationRubric[]> {
  const db = getAdminDb();
  const snap = await db
    .collection(RUBRICS_COLLECTION)
    .where('schoolId', '==', schoolId)
    .get();

  const custom = snap.docs.map((d) => ({ id: d.id, ...(d.data() as any) }) as ObservationRubric);
  const defaults: ObservationRubric[] = [
    createDefaultFormalRubric(schoolId, 'general'),
    createDefaultWalkthroughRubric(schoolId),
    createDefaultFormalRubric(schoolId, 'early_years'),
    createDefaultFormalRubric(schoolId, 'primary'),
    createDefaultFormalRubric(schoolId, 'jhs'),
    createDefaultFormalRubric(schoolId, 'shs'),
  ];

  const customIds = new Set(custom.map((c) => c.id));
  return [...custom, ...defaults.filter((d) => !customIds.has(d.id))];
}
