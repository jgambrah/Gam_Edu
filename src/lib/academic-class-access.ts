export interface ClassAccessRecord {
  id: string;
  name?: string;
  teacherId?: string;
  teacherIds?: string[];
}

export interface TimetableAccessRecord {
  classId?: string;
  teacherId?: string;
}

export interface SubjectAccessRecord {
  teacherIds?: string[];
  targetClasses?: string[];
}

/**
 * Resolves the classes a Teacher is explicitly authorised to view in Master Sheet.
 *
 * Uses existing authorised class assignments only:
 * 1. Assigned class teacher (`classes.teacherId` or `classes.teacherIds[]`)
 * 2. Timetable teaching assignment (`timetables.teacherId === uid`)
 * 3. Subject assignment (`subjects.teacherIds` includes `uid`) ONLY when the
 *    subject specifies explicit `targetClasses` (never widens to all classes
 *    when `targetClasses` is empty or omitted).
 */
export function getAuthorisedTeacherClasses<T extends ClassAccessRecord>(params: {
  allClasses: readonly T[];
  teacherUid: string;
  timetables?: readonly TimetableAccessRecord[] | null;
  subjects?: readonly SubjectAccessRecord[] | null;
}): T[] {
  const { allClasses, teacherUid, timetables, subjects } = params;
  if (!teacherUid) return [];

  const timetableClassIds = new Set<string>();
  for (const t of timetables || []) {
    if (t.classId && (!t.teacherId || t.teacherId === teacherUid)) {
      timetableClassIds.add(t.classId);
    }
  }

  const subjectClassTargets = new Set<string>();
  for (const s of subjects || []) {
    if (!Array.isArray(s.teacherIds) || !s.teacherIds.includes(teacherUid)) {
      continue;
    }
    if (Array.isArray(s.targetClasses) && s.targetClasses.length > 0) {
      for (const target of s.targetClasses) {
        const trimmed = String(target || '').trim();
        if (trimmed) {
          subjectClassTargets.add(trimmed.toLowerCase());
        }
      }
    }
  }

  return allClasses.filter((c) => {
    if (c.teacherId === teacherUid) return true;
    if (Array.isArray(c.teacherIds) && c.teacherIds.includes(teacherUid)) return true;
    if (timetableClassIds.has(c.id)) return true;
    if (subjectClassTargets.has(c.id.toLowerCase())) return true;
    if (c.name && subjectClassTargets.has(c.name.trim().toLowerCase())) return true;
    return false;
  });
}
