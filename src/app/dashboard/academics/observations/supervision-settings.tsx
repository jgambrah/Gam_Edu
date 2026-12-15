'use client';

/**
 * Director / Administrator configuration of academic supervision (TOBS-17, audit TOBS-22).
 * Reads and writes ONLY through /api/observations/supervision (server-only records, audit-logged).
 */
import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { TEACHING_ROLES } from '@/lib/staff-roles';
import type { Staff } from '@/lib/types';

interface Assignment {
  uid: string;
  department?: string;
  academicSupervisionAuthorized?: boolean;
  assignedTeacherIds?: string[];
  assignedDepartments?: string[];
  lessonPlanReviewer?: boolean;
  updatedAt?: string;
  updatedByName?: string;
}

const SCHOOL_WIDE = new Set(['Director', 'Administrator', 'Admin']);
const ELEVATABLE = new Set([
  'Principal',
  'Head of School',
  'Head Teacher',
  'Headmaster',
  'Headmistress',
  'Deputy Head',
  'Vice Principal',
  'Academic Coordinator',
]);
const SUPERVISORS = new Set([...SCHOOL_WIDE, ...ELEVATABLE, 'Head of Department']);

export function SupervisionSettings({
  staffList,
  authFetch,
}: {
  staffList: Staff[];
  authFetch: (url: string, init?: RequestInit) => Promise<any>;
}) {
  const { toast } = useToast();
  const [assignments, setAssignments] = useState<Record<string, Assignment>>({});
  const [editingUid, setEditingUid] = useState<string | null>(null);
  const [draft, setDraft] = useState<Assignment | null>(null);
  const [deptText, setDeptText] = useState('');
  const [saving, setSaving] = useState(false);

  const academicStaff = useMemo(
    () =>
      (staffList || [])
        .filter((s) => s.uid && (TEACHING_ROLES.includes(s.role) || SUPERVISORS.has(s.role)))
        .sort((a, b) => `${a.lastName} ${a.firstName}`.localeCompare(`${b.lastName} ${b.firstName}`)),
    [staffList]
  );
  const teachers = useMemo(() => academicStaff.filter((s) => TEACHING_ROLES.includes(s.role)), [academicStaff]);
  const nameOf = useCallback(
    (uid: string) => {
      const s = academicStaff.find((x) => x.uid === uid);
      return s ? `${s.firstName} ${s.lastName}` : uid;
    },
    [academicStaff]
  );

  const load = useCallback(async () => {
    try {
      const res = await authFetch('/api/observations/supervision');
      const map: Record<string, Assignment> = {};
      for (const a of res.assignments || []) map[a.uid] = a;
      setAssignments(map);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not load supervision settings', description: err.message });
    }
  }, [authFetch, toast]);

  useEffect(() => {
    load();
  }, [load]);

  const startEdit = (uid: string) => {
    const a = assignments[uid] || { uid };
    setEditingUid(uid);
    setDraft({ ...a, assignedTeacherIds: [...(a.assignedTeacherIds || [])] });
    setDeptText((a.assignedDepartments || []).join(', '));
  };

  const save = async () => {
    if (!draft || !editingUid) return;
    setSaving(true);
    try {
      await authFetch('/api/observations/supervision', {
        method: 'POST',
        body: JSON.stringify({
          uid: editingUid,
          department: draft.department || '',
          academicSupervisionAuthorized: draft.academicSupervisionAuthorized === true,
          assignedTeacherIds: draft.assignedTeacherIds || [],
          assignedDepartments: deptText
            .split(',')
            .map((d) => d.trim())
            .filter(Boolean),
          lessonPlanReviewer: draft.lessonPlanReviewer === true,
        }),
      });
      toast({ title: 'Supervision updated', description: `Saved for ${nameOf(editingUid)}. The change is audit-logged.` });
      setEditingUid(null);
      setDraft(null);
      await load();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not save', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const editingStaff = academicStaff.find((s) => s.uid === editingUid);

  return (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">Academic Supervision Settings</CardTitle>
        <CardDescription className="text-xs">
          Directors and Administrators supervise the whole school. Principals, Heads, Deputies and Academic Coordinators
          supervise only the teachers and departments assigned here, unless school-wide supervision is switched on. Heads of
          Department supervise their own department and any teachers assigned here. Independent Lesson Plan reviewers may
          review any teacher&apos;s plan except their own. Departments set here are the only departments used for access.
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-3 text-xs">
        {editingUid && draft && editingStaff && (
          <div className="p-3 rounded-xl border border-indigo-200 bg-indigo-50/40 space-y-3">
            <div className="font-semibold text-sm">
              {nameOf(editingUid)} <Badge variant="outline">{editingStaff.role}</Badge>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div>
                <Label htmlFor="sup-dept" className="text-xs">Academic department</Label>
                <Input
                  id="sup-dept"
                  value={draft.department || ''}
                  onChange={(e) => setDraft({ ...draft, department: e.target.value })}
                  placeholder="e.g., Science"
                  className="h-9 text-xs"
                />
              </div>
              {SUPERVISORS.has(editingStaff.role) && !SCHOOL_WIDE.has(editingStaff.role) && (
                <div>
                  <Label htmlFor="sup-depts" className="text-xs">Departments supervised (comma-separated)</Label>
                  <Input
                    id="sup-depts"
                    value={deptText}
                    onChange={(e) => setDeptText(e.target.value)}
                    placeholder="e.g., Science, Mathematics"
                    className="h-9 text-xs"
                  />
                </div>
              )}
            </div>
            {ELEVATABLE.has(editingStaff.role) && (
              <div className="flex items-center gap-2">
                <Switch
                  id="sup-schoolwide"
                  checked={draft.academicSupervisionAuthorized === true}
                  onCheckedChange={(v) => setDraft({ ...draft, academicSupervisionAuthorized: v })}
                />
                <Label htmlFor="sup-schoolwide" className="text-xs">
                  School-wide academic supervision (all teachers, rubric settings)
                </Label>
              </div>
            )}
            <div className="flex items-center gap-2">
              <Switch
                id="sup-reviewer"
                checked={draft.lessonPlanReviewer === true}
                onCheckedChange={(v) => setDraft({ ...draft, lessonPlanReviewer: v })}
              />
              <Label htmlFor="sup-reviewer" className="text-xs">Independent Lesson Plan reviewer</Label>
            </div>
            {SUPERVISORS.has(editingStaff.role) && !SCHOOL_WIDE.has(editingStaff.role) && (
              <fieldset className="space-y-1">
                <legend className="text-xs font-semibold">Assigned teachers</legend>
                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-1 max-h-56 overflow-y-auto p-1 border rounded bg-white">
                  {teachers
                    .filter((t) => t.uid !== editingUid)
                    .map((t) => {
                      const checked = (draft.assignedTeacherIds || []).includes(t.uid);
                      return (
                        <label key={t.uid} className="flex items-center gap-2 min-h-[36px] px-1 cursor-pointer">
                          <input
                            type="checkbox"
                            className="h-4 w-4"
                            checked={checked}
                            onChange={(e) =>
                              setDraft({
                                ...draft,
                                assignedTeacherIds: e.target.checked
                                  ? [...(draft.assignedTeacherIds || []), t.uid]
                                  : (draft.assignedTeacherIds || []).filter((x) => x !== t.uid),
                              })
                            }
                          />
                          <span>
                            {t.firstName} {t.lastName}
                            {assignments[t.uid]?.department ? (
                              <span className="text-muted-foreground"> · {assignments[t.uid]?.department}</span>
                            ) : null}
                          </span>
                        </label>
                      );
                    })}
                </div>
              </fieldset>
            )}
            <div className="flex gap-2">
              <Button size="sm" disabled={saving} onClick={save}>Save</Button>
              <Button size="sm" variant="outline" disabled={saving} onClick={() => { setEditingUid(null); setDraft(null); }}>
                Cancel
              </Button>
            </div>
          </div>
        )}
        <div className="overflow-x-auto">
          <table className="w-full text-xs">
            <thead>
              <tr className="text-left border-b">
                <th className="py-2 pr-2">Staff member</th>
                <th className="py-2 pr-2">Role</th>
                <th className="py-2 pr-2">Department</th>
                <th className="py-2 pr-2">Supervision</th>
                <th className="py-2 pr-2">Lesson Plan reviewer</th>
                <th className="py-2" />
              </tr>
            </thead>
            <tbody>
              {academicStaff.map((s) => {
                const a = assignments[s.uid];
                const scope = SCHOOL_WIDE.has(s.role)
                  ? 'School-wide (role)'
                  : a?.academicSupervisionAuthorized
                    ? 'School-wide (authorised)'
                    : SUPERVISORS.has(s.role)
                      ? `${(a?.assignedTeacherIds || []).length} teacher(s); ${[
                          ...(String(s.role) === 'Head of Department' && a?.department ? [a.department] : []),
                          ...(a?.assignedDepartments || []),
                        ].join(', ') || 'no departments'}`
                      : '—';
                return (
                  <tr key={s.uid} className="border-b">
                    <td className="py-2 pr-2 font-medium">{s.firstName} {s.lastName}</td>
                    <td className="py-2 pr-2">{s.role}</td>
                    <td className="py-2 pr-2">{a?.department || <span className="text-muted-foreground">Not set</span>}</td>
                    <td className="py-2 pr-2">{scope}</td>
                    <td className="py-2 pr-2">{a?.lessonPlanReviewer ? 'Yes' : 'No'}</td>
                    <td className="py-2">
                      <Button size="sm" variant="outline" className="h-9" onClick={() => startEdit(s.uid)} aria-label={`Edit supervision for ${s.firstName} ${s.lastName}`}>
                        Edit
                      </Button>
                    </td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        </div>
      </CardContent>
    </Card>
  );
}
