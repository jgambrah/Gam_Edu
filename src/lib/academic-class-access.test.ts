import { describe, expect, it } from 'vitest';
import { getAuthorisedTeacherClasses } from './academic-class-access';

describe('Master Sheet Teacher class access reconciliation (QG-02)', () => {
  const allClasses = [
    { id: 'c1', name: 'JHS 1A', teacherId: 'teacher-1' },
    { id: 'c2', name: 'JHS 1B', teacherIds: ['teacher-2', 'teacher-1'] },
    { id: 'c3', name: 'JHS 2A', teacherId: 'teacher-2' },
    { id: 'c4', name: 'JHS 2B', teacherId: 'teacher-3' },
    { id: 'c5', name: 'JHS 3A', teacherId: 'teacher-4' },
  ];

  it('grants access to class teacher, co-teacher, timetable, and explicitly scoped subject classes', () => {
    const result = getAuthorisedTeacherClasses({
      allClasses,
      teacherUid: 'teacher-1',
      timetables: [{ classId: 'c3', teacherId: 'teacher-1' }],
      subjects: [
        { teacherIds: ['teacher-1'], targetClasses: ['JHS 2B'] },
        { teacherIds: ['teacher-99'], targetClasses: ['JHS 3A'] },
      ],
    });

    expect(result.map((c) => c.id)).toEqual(['c1', 'c2', 'c3', 'c4']);
    expect(result.some((c) => c.id === 'c5')).toBe(false);
  });

  it('does NOT widen teacher access to all classes when a subject has empty or missing targetClasses', () => {
    const result = getAuthorisedTeacherClasses({
      allClasses,
      teacherUid: 'teacher-1',
      timetables: [],
      subjects: [
        { teacherIds: ['teacher-1'], targetClasses: [] },
        { teacherIds: ['teacher-1'] },
      ],
    });

    expect(result.map((c) => c.id)).toEqual(['c1', 'c2']);
    expect(result.some((c) => c.id === 'c3')).toBe(false);
    expect(result.some((c) => c.id === 'c4')).toBe(false);
    expect(result.some((c) => c.id === 'c5')).toBe(false);
  });

  it('returns empty array when teacherUid is empty', () => {
    expect(
      getAuthorisedTeacherClasses({
        allClasses,
        teacherUid: '',
      })
    ).toEqual([]);
  });
});
