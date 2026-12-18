import { describe, expect, it } from 'vitest';
import {
  resolveSupervisionScope,
  sanitizeDeliveryEvidence,
} from './server';

describe('Teacher Observation QG-02 usability & rubric permission invariants', () => {
  it('grants canManageRubrics only to school-wide admins or explicitly elevated supervisors, never HoD or Teacher', () => {
    const director = resolveSupervisionScope(null, 'Director');
    const admin = resolveSupervisionScope(null, 'Administrator');
    const elevatedPrincipal = resolveSupervisionScope(
      { academicSupervisionAuthorized: true },
      'Principal'
    );
    const hod = resolveSupervisionScope(
      { department: 'Mathematics', assignedDepartments: ['Mathematics'] },
      'Head of Department'
    );
    const unelevatedDeputy = resolveSupervisionScope(
      { assignedTeacherIds: ['t1'] },
      'Deputy Head'
    );
    const teacher = resolveSupervisionScope(null, 'Teacher');

    expect(director.canManageRubrics).toBe(true);
    expect(admin.canManageRubrics).toBe(true);
    expect(elevatedPrincipal.canManageRubrics).toBe(true);
    expect(hod.canManageRubrics).toBe(false);
    expect(unelevatedDeputy.canManageRubrics).toBe(false);
    expect(teacher.canManageRubrics).toBe(false);
  });

  it('sanitizes LessonDeliveryEvidence cleanly according to the server contract', () => {
    const clean = sanitizeDeliveryEvidence({
      plannedObjectivesNotes: '  Introduce linear equations  ',
      actualDeliveryNotes: 'Completed guided practice',
      objectivesAchieved: 'fully',
      learnerParticipationNotes: '',
    });

    expect(clean).toEqual({
      plannedObjectivesNotes: 'Introduce linear equations',
      actualDeliveryNotes: 'Completed guided practice',
      objectivesAchieved: 'fully',
    });

    const invalidEnum = sanitizeDeliveryEvidence({
      objectivesAchieved: 'invalid_value',
      resourcesUsedNotes: 'Whiteboard and graph paper',
    });
    expect(invalidEnum).toEqual({
      resourcesUsedNotes: 'Whiteboard and graph paper',
    });
  });
});
