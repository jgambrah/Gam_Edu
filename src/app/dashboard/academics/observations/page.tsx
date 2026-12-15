'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  BookOpen,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  FileText,
  Filter,
  Loader2,
  Plus,
  Printer,
  RefreshCw,
  Send,
  Settings2,
  ShieldAlert,
  Sparkles,
  Trash2,
} from 'lucide-react';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Switch } from '@/components/ui/switch';
import { useToast } from '@/hooks/use-toast';
import { useCollection, useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useCurrentSchool } from '@/hooks/use-current-school';
import { collection, doc, query, where } from 'firebase/firestore';
import { TEACHING_ROLES } from '@/lib/staff-roles';
import { RATING_ANCHORS, SUPPORT_TYPES } from '@/lib/observations/rubrics';
import { computeObservationScore } from '@/lib/observations/scoring';
import type {
  ClassroomObservation,
  DomainRatingEntry,
  DomainRatingValue,
  ImprovementActionItem,
  ObservationRubric,
  ObservationSchedulingMode,
  ObservationType,
} from '@/lib/observations/types';
import type { LessonPlan, Staff } from '@/lib/types';

const MANAGEMENT_ROLES = new Set([
  'Director',
  'Administrator',
  'Admin',
  'Head of School',
  'Head Teacher',
  'Headmaster',
  'Headmistress',
  'Academic Coordinator',
  'Head of Department',
]);

export default function ClassroomObservationsPage() {
  const { user } = useUser();
  const { role } = useRole();
  const firestore = useFirestore();
  const { schoolId } = useCurrentSchool();
  const { toast } = useToast();

  const isManagement = MANAGEMENT_ROLES.has(role || '');
  const isTeacher = TEACHING_ROLES.includes(role || '');
  const canAccess = isManagement || isTeacher;

  const [activeTab, setActiveTab] = useState<'dashboard' | 'conduct' | 'detail' | 'rubrics'>('dashboard');
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [observations, setObservations] = useState<ClassroomObservation[]>([]);
  const [rubrics, setRubrics] = useState<ObservationRubric[]>([]);
  const [selectedObsId, setSelectedObsId] = useState<string>('');

  // Filters
  const [filterTeacher, setFilterTeacher] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterTerm, setFilterTerm] = useState('all');

  // New / Active Observation Draft State
  const [editingObsId, setEditingObsId] = useState<string | null>(null);
  const [obsType, setObsType] = useState<ObservationType>('formal');
  const [schedulingMode, setSchedulingMode] = useState<ObservationSchedulingMode>('scheduled');
  const [teacherId, setTeacherId] = useState('');
  const [classId, setClassId] = useState('');
  const [subjectId, setSubjectId] = useState('');
  const [lessonPlanId, setLessonPlanId] = useState('none');
  const [lessonTopic, setLessonTopic] = useState('');
  const [obsDate, setObsDate] = useState(() => new Date().toISOString().slice(0, 10));
  const [obsTime, setObsTime] = useState('09:00');
  const [durationMins, setDurationMins] = useState(40);
  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [term, setTerm] = useState('Second Term');
  const [selectedRubricId, setSelectedRubricId] = useState('default-formal-general');
  const [domainRatings, setDomainRatings] = useState<DomainRatingEntry[]>([]);
  const [strengths, setStrengths] = useState('');
  const [improvementAreas, setImprovementAreas] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [supportRequired, setSupportRequired] = useState('');
  const [followUpRequired, setFollowUpRequired] = useState(false);
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpOfId, setFollowUpOfId] = useState('');
  const [actionItems, setActionItems] = useState<ImprovementActionItem[]>([]);
  const [showLessonPlanSidePanel, setShowLessonPlanSidePanel] = useState(true);

  // Teacher response state
  const [tComments, setTComments] = useState('');
  const [tReflection, setTReflection] = useState('');
  const [tSupportReq, setTSupportReq] = useState('');

  // Amendment state
  const [amendReason, setAmendReason] = useState('');
  const [amendSummary, setAmendSummary] = useState('');

  // Rubric editor state
  const [editRubric, setEditRubric] = useState<ObservationRubric | null>(null);

  // Reuse existing school collections (read-only)
  const schoolRef = useMemoFirebase(
    () => (firestore && schoolId ? doc(firestore, 'schools', schoolId) : null),
    [firestore, schoolId]
  );
  const { data: schoolData } = useDoc<any>(schoolRef);

  const staffQuery = useMemoFirebase(
    () => (firestore && schoolId && isManagement ? query(collection(firestore, 'staff'), where('schoolId', '==', schoolId)) : null),
    [firestore, schoolId, isManagement]
  );
  const { data: staffList } = useCollection<Staff>(staffQuery);
  const teachers = useMemo(
    () => (staffList || []).filter((s) => s.uid && TEACHING_ROLES.includes(s.role)),
    [staffList]
  );

  const classesQuery = useMemoFirebase(
    () => (firestore && schoolId ? query(collection(firestore, 'classes'), where('schoolId', '==', schoolId)) : null),
    [firestore, schoolId]
  );
  const { data: classes } = useCollection<{ id: string; name: string }>(classesQuery);

  const subjectsQuery = useMemoFirebase(
    () => (firestore && schoolId ? query(collection(firestore, 'subjects'), where('schoolId', '==', schoolId)) : null),
    [firestore, schoolId]
  );
  const { data: subjects } = useCollection<{ id: string; name: string }>(subjectsQuery);

  const plansQuery = useMemoFirebase(
    () =>
      firestore && schoolId && isManagement
        ? query(collection(firestore, 'lesson-plans'), where('schoolId', '==', schoolId))
        : null,
    [firestore, schoolId, isManagement]
  );
  const { data: lessonPlans } = useCollection<LessonPlan>(plansQuery);

  const teacherPlans = useMemo(
    () => (lessonPlans || []).filter((lp) => (!teacherId || lp.teacherId === teacherId) && (!classId || lp.classId === classId)),
    [lessonPlans, teacherId, classId]
  );

  const linkedPlan = useMemo(
    () => (lessonPlanId && lessonPlanId !== 'none' ? (lessonPlans || []).find((p) => p.id === lessonPlanId) || null : null),
    [lessonPlans, lessonPlanId]
  );

  const authFetch = useCallback(
    async (url: string, init?: RequestInit) => {
      if (!user) throw new Error('Not signed in.');
      const token = await user.getIdToken();
      const resp = await fetch(url, {
        ...init,
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${token}`,
          ...(init?.headers || {}),
        },
      });
      const data = await resp.json().catch(() => ({}));
      if (!resp.ok) throw new Error(data.error || `Request failed (${resp.status})`);
      return data;
    },
    [user]
  );

  const loadAll = useCallback(async () => {
    if (!user || !schoolId || !canAccess) return;
    setLoading(true);
    try {
      const [obsRes, rubRes] = await Promise.all([
        authFetch(`/api/observations?schoolId=${encodeURIComponent(schoolId)}`),
        authFetch('/api/observations/rubrics'),
      ]);
      setObservations(obsRes.observations || []);
      setRubrics(rubRes.rubrics || []);
      if (rubRes.rubrics?.length && !editRubric) {
        setEditRubric(rubRes.rubrics[0]);
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not load observations', description: err.message });
    } finally {
      setLoading(false);
    }
  }, [user, schoolId, canAccess, authFetch, toast, editRubric]);

  useEffect(() => {
    if (user && schoolId && canAccess) loadAll();
    else if (!canAccess) setLoading(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [user, schoolId, canAccess]);

  const activeRubric = useMemo(
    () => rubrics.find((r) => r.id === selectedRubricId) || rubrics[0] || null,
    [rubrics, selectedRubricId]
  );

  // Keep domainRatings aligned when rubric changes on a new draft
  useEffect(() => {
    if (!activeRubric || editingObsId) return;
    setDomainRatings(
      activeRubric.domains.map((d) => ({
        domainId: d.id,
        rating: null,
        evidence: '',
        exclusionReason: '',
      }))
    );
  }, [activeRubric, editingObsId]);

  const liveScoring = useMemo(
    () => (activeRubric ? computeObservationScore(activeRubric, domainRatings) : null),
    [activeRubric, domainRatings]
  );

  const selectedObs = useMemo(
    () => observations.find((o) => o.id === selectedObsId) || null,
    [observations, selectedObsId]
  );

  const filteredObservations = useMemo(() => {
    return observations.filter((o) => {
      if (filterTeacher !== 'all' && o.teacherId !== filterTeacher) return false;
      if (filterType !== 'all' && o.observationType !== filterType) return false;
      if (filterStatus !== 'all' && o.status !== filterStatus) return false;
      if (filterTerm !== 'all' && o.term !== filterTerm) return false;
      return true;
    });
  }, [observations, filterTeacher, filterType, filterStatus, filterTerm]);

  const kpis = useMemo(() => {
    const scheduled = observations.filter((o) => o.status === 'scheduled').length;
    const drafts = observations.filter((o) => o.status === 'draft').length;
    const released = observations.filter((o) => ['released', 'acknowledged', 'follow_up_open', 'closed'].includes(o.status)).length;
    const pendingAck = observations.filter((o) => o.status === 'released' && !o.acknowledged).length;
    const followUps = observations.filter((o) => o.followUpRequired && o.status !== 'closed').length;
    const activeActions = observations.reduce(
      (sum, o) => sum + (o.actionItems || []).filter((a) => a.status !== 'completed').length,
      0
    );
    const observedTeachers = new Set(
      observations.filter((o) => ['released', 'acknowledged', 'follow_up_open', 'closed'].includes(o.status)).map((o) => o.teacherId)
    ).size;
    return { scheduled, drafts, released, pendingAck, followUps, activeActions, observedTeachers };
  }, [observations]);

  const startNewObservation = (type: ObservationType, followUpParent?: ClassroomObservation) => {
    setEditingObsId(null);
    setObsType(type);
    setSchedulingMode(type === 'walkthrough' ? 'unannounced' : 'scheduled');
    setDurationMins(type === 'walkthrough' ? 10 : 40);
    const matchingRubric = rubrics.find((r) => (type === 'walkthrough' ? r.isWalkthrough : !r.isWalkthrough));
    if (matchingRubric) setSelectedRubricId(matchingRubric.id);
    if (followUpParent) {
      setTeacherId(followUpParent.teacherId);
      setClassId(followUpParent.classId);
      setSubjectId(followUpParent.subjectId || '');
      setFollowUpOfId(followUpParent.id);
      setLessonTopic(`Follow-up: ${followUpParent.lessonTopic}`);
    } else {
      setFollowUpOfId('');
      setLessonTopic('');
      if (!isManagement && user?.uid) setTeacherId(user.uid);
    }
    setLessonPlanId('none');
    setStrengths('');
    setImprovementAreas('');
    setRecommendations('');
    setSupportRequired('');
    setFollowUpRequired(false);
    setFollowUpDate('');
    setActionItems([]);
    setActiveTab('conduct');
  };

  const openDraftForEditing = (obs: ClassroomObservation) => {
    setEditingObsId(obs.id);
    setObsType(obs.observationType);
    setSchedulingMode(obs.schedulingMode);
    setTeacherId(obs.teacherId);
    setClassId(obs.classId);
    setSubjectId(obs.subjectId || '');
    setLessonPlanId(obs.lessonPlanId || 'none');
    setLessonTopic(obs.lessonTopic);
    setObsDate(obs.observationDate);
    setObsTime(obs.observationTime || '09:00');
    setDurationMins(obs.durationMinutes);
    setAcademicYear(obs.academicYear || '2026-2027');
    setTerm(obs.term || 'Second Term');
    setSelectedRubricId(obs.rubricId);
    setDomainRatings(obs.domainRatings || []);
    setStrengths(obs.strengths || '');
    setImprovementAreas(obs.improvementAreas || '');
    setRecommendations(obs.recommendations || '');
    setSupportRequired(obs.supportRequired || '');
    setFollowUpRequired(Boolean(obs.followUpRequired));
    setFollowUpDate(obs.followUpDate || '');
    setFollowUpOfId(obs.followUpOfObservationId || '');
    setActionItems(obs.actionItems || []);
    setActiveTab('conduct');
  };

  const setDomainRating = (domainId: string, rating: DomainRatingValue) => {
    setDomainRatings((prev) => {
      const exists = prev.some((r) => r.domainId === domainId);
      if (!exists) return [...prev, { domainId, rating, evidence: '' }];
      return prev.map((r) => (r.domainId === domainId ? { ...r, rating } : r));
    });
  };

  const setDomainField = (domainId: string, field: 'evidence' | 'exclusionReason', value: string) => {
    setDomainRatings((prev) =>
      prev.map((r) => (r.domainId === domainId ? { ...r, [field]: value } : r))
    );
  };

  const addActionItem = () => {
    setActionItems((prev) => [
      ...prev,
      {
        id: `act-${Date.now()}`,
        area: '',
        action: '',
        expectedOutcome: '',
        responsiblePerson: teachers.find((t) => t.uid === teacherId)?.firstName || 'Teacher',
        supportRequired: SUPPORT_TYPES[0],
        targetDate: obsDate,
        status: 'open',
      },
    ]);
  };

  const handleSaveOrRelease = async (mode: 'scheduled' | 'draft' | 'release') => {
    if (!teacherId || !classId || !obsDate) {
      toast({ variant: 'destructive', title: 'Missing fields', description: 'Select a teacher, class, and observation date.' });
      return;
    }
    setSaving(true);
    try {
      const teacherObj = teachers.find((t) => t.uid === teacherId);
      const classObj = (classes || []).find((c) => c.id === classId);
      const subjectObj = (subjects || []).find((s) => s.id === subjectId);

      let obsId = editingObsId;
      if (!obsId) {
        const created = await authFetch('/api/observations', {
          method: 'POST',
          body: JSON.stringify({
            schoolId,
            teacherId,
            teacherName: teacherObj ? `${teacherObj.firstName} ${teacherObj.lastName}` : user?.displayName || 'Teacher',
            classId,
            className: classObj?.name || 'Class',
            subjectId,
            subjectName: subjectObj?.name || '',
            lessonTopic: lessonTopic || linkedPlan?.topic || 'Classroom Lesson',
            observationDate: obsDate,
            observationTime: obsTime,
            durationMinutes: durationMins,
            academicYear,
            term,
            observationType: obsType,
            schedulingMode,
            status: mode === 'scheduled' ? 'scheduled' : 'draft',
            lessonPlanId: lessonPlanId === 'none' ? null : lessonPlanId,
            rubricId: selectedRubricId,
            domainRatings,
            strengths,
            improvementAreas,
            recommendations,
            supportRequired,
            actionItems,
            followUpRequired,
            followUpDate: followUpDate || null,
            followUpOfObservationId: followUpOfId || null,
          }),
        });
        obsId = created.observation.id;
        setEditingObsId(obsId);
      } else if (mode !== 'release') {
        await authFetch(`/api/observations/${obsId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            action: 'save_draft',
            lessonTopic,
            durationMinutes: durationMins,
            domainRatings,
            strengths,
            improvementAreas,
            recommendations,
            supportRequired,
            actionItems,
            followUpRequired,
            followUpDate: followUpDate || null,
          }),
        });
      }

      if (mode === 'release' && obsId) {
        await authFetch(`/api/observations/${obsId}`, {
          method: 'PATCH',
          body: JSON.stringify({
            action: 'release',
            domainRatings,
            strengths,
            improvementAreas,
            recommendations,
            supportRequired,
            actionItems,
            followUpRequired,
            followUpDate: followUpDate || null,
          }),
        });
        toast({ title: 'Observation Released', description: 'The teacher can now view feedback and submit their reflection.' });
        setSelectedObsId(obsId);
        setActiveTab('detail');
      } else {
        toast({ title: mode === 'scheduled' ? 'Observation Scheduled' : 'Draft Saved', description: 'Saved safely. Drafts remain confidential until released.' });
      }
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not save observation', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleTeacherAck = async (obs: ClassroomObservation) => {
    setSaving(true);
    try {
      await authFetch(`/api/observations/${obs.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'teacher_response',
          teacherComments: tComments,
          teacherReflection: tReflection,
          teacherSupportRequest: tSupportReq,
        }),
      });
      toast({ title: 'Response Saved', description: 'Your acknowledgement and reflection have been recorded permanently.' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleAddAmendment = async (obs: ClassroomObservation) => {
    if (!amendReason.trim() || !amendSummary.trim()) {
      toast({ variant: 'destructive', title: 'Missing fields', description: 'Enter both an amendment reason and summary.' });
      return;
    }
    setSaving(true);
    try {
      await authFetch(`/api/observations/${obs.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'add_amendment',
          reason: amendReason,
          summary: amendSummary,
          materialChange: true,
        }),
      });
      setAmendReason('');
      setAmendSummary('');
      toast({ title: 'Amendment Logged', description: 'Audit-logged addendum appended without silently overwriting history.' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleSaveRubric = async () => {
    if (!editRubric) return;
    setSaving(true);
    try {
      await authFetch('/api/observations/rubrics', {
        method: 'POST',
        body: JSON.stringify(editRubric),
      });
      toast({ title: 'Rubric Saved', description: 'Versioned rubric updated for future observations (historical observations keep their original snapshot).' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Validation Failed', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handlePrintObservation = (obs: ClassroomObservation) => {
    if (typeof window === 'undefined') return;
    const isDraft = obs.status === 'draft' || obs.status === 'scheduled';
    const schoolName = schoolData?.name || 'School';
    const w = window.open('', '_blank', 'width=900,height=1050');
    if (!w) return;
    const rows = (obs.rubricSnapshot?.domains || [])
      .map((d) => {
        const r = (obs.domainRatings || []).find((x) => x.domainId === d.id);
        const val =
          r?.rating === 'not_applicable'
            ? `N/A (${r.exclusionReason || ''})`
            : r?.rating === 'not_observed'
              ? 'Not Observed'
              : typeof r?.rating === 'number'
                ? `${r.rating} / 5`
                : 'Unanswered';
        return `<tr><td><strong>${d.name}</strong> (${d.weight}%)</td><td>${val}</td><td>${(r?.evidence || '—').replace(/</g, '&lt;')}</td></tr>`;
      })
      .join('');
    const actionRows = (obs.actionItems || [])
      .map(
        (a) =>
          `<tr><td>${a.area}</td><td>${a.action}</td><td>${a.supportRequired}</td><td>${a.targetDate}</td><td>${a.status}</td></tr>`
      )
      .join('');

    w.document.write(`<!DOCTYPE html><html><head><meta charset="utf-8"><title>Classroom Observation Report</title>
      <style>
        @page { size: A4 portrait; margin: 16mm; }
        body { font-family: 'Segoe UI', Arial, sans-serif; color: #1e293b; font-size: 11px; line-height: 1.4; }
        .wm { position: fixed; top: 40%; left: 18%; font-size: 72px; color: rgba(220,38,38,0.12); transform: rotate(-28deg); font-weight: 900; pointer-events: none; }
        .hdr { border-bottom: 2px solid #0f172a; padding-bottom: 8px; margin-bottom: 12px; display: flex; justify-content: space-between; align-items: center; }
        .hdr h1 { margin: 0; font-size: 16px; }
        .meta { display: grid; grid-template-columns: 1fr 1fr; gap: 4px 14px; margin-bottom: 12px; background: #f8fafc; padding: 10px; border: 1px solid #cbd5e1; border-radius: 6px; }
        table { width: 100%; border-collapse: collapse; margin-bottom: 12px; font-size: 10px; }
        th, td { border: 1px solid #cbd5e1; padding: 6px 7px; text-align: left; vertical-align: top; }
        th { background: #1e293b; color: #fff; }
        .box { border: 1px solid #cbd5e1; border-radius: 6px; padding: 8px 10px; margin-bottom: 8px; }
        .foot { border-top: 1px solid #cbd5e1; padding-top: 6px; margin-top: 14px; font-size: 9.5px; color: #64748b; }
      </style></head><body>
      ${isDraft ? '<div class="wm">DRAFT — UNRELEASED</div>' : ''}
      <div class="hdr">
        <div><h1>${schoolName.toUpperCase()} — CLASSROOM OBSERVATION REPORT</h1><div>${obs.observationType.toUpperCase()} (${obs.schedulingMode}) · Rubric: ${obs.rubricVersion} · Record v${obs.version}</div></div>
        <div><strong>${obs.scoring?.weightedScoreDisplay !== null ? `${obs.scoring.weightedScoreDisplay}%` : 'Insufficient Coverage'}</strong><br/>Coverage: ${obs.scoring?.assessedCoveragePercent ?? 0}%</div>
      </div>
      <div class="meta">
        <div><strong>Teacher:</strong> ${obs.teacherName}</div>
        <div><strong>Observer:</strong> ${obs.observerName}</div>
        <div><strong>Class &amp; Subject:</strong> ${obs.className}${obs.subjectName ? ` · ${obs.subjectName}` : ''}</div>
        <div><strong>Date &amp; Duration:</strong> ${obs.observationDate} (${obs.durationMinutes} mins)</div>
        <div><strong>Lesson Topic:</strong> ${obs.lessonTopic}</div>
        <div><strong>Lesson Plan Status:</strong> ${obs.lessonPlanAvailability.replace('_', ' ')}</div>
      </div>
      <table><thead><tr><th style="width:28%">Domain &amp; Weight</th><th style="width:18%">Rating</th><th>Observed Classroom Evidence</th></tr></thead><tbody>${rows}</tbody></table>
      <div class="box"><strong>Strengths:</strong> ${(obs.strengths || '—').replace(/</g, '&lt;')}</div>
      <div class="box"><strong>Areas for Improvement:</strong> ${(obs.improvementAreas || '—').replace(/</g, '&lt;')}</div>
      <div class="box"><strong>Recommendations &amp; Support:</strong> ${(obs.recommendations || '—').replace(/</g, '&lt;')} ${obs.supportRequired ? `(${obs.supportRequired})` : ''}</div>
      ${actionRows ? `<table><thead><tr><th>Area</th><th>Action</th><th>Support</th><th>Target Date</th><th>Status</th></tr></thead><tbody>${actionRows}</tbody></table>` : ''}
      <div class="box"><strong>Teacher Acknowledgement &amp; Reflection:</strong> ${obs.acknowledged ? `${obs.acknowledgementStatus} (${obs.acknowledgedAt ? new Date(obs.acknowledgedAt).toLocaleDateString() : ''})` : 'Pending'}<br/>${obs.teacherReflection ? `<em>Reflection:</em> ${obs.teacherReflection.replace(/</g, '&lt;')}` : ''}</div>
      <div class="foot">CONFIDENTIAL ACADEMIC SUPERVISION RECORD — Restricted to authorised school leadership and the observed teacher. Acknowledgement confirms receipt and review, not necessarily agreement with every finding.</div>
    </body></html>`);
    w.document.close();
    w.focus();
    w.print();
  };

  if (!canAccess) {
    return (
      <div className="p-6 max-w-2xl mx-auto">
        <Card className="border-red-200 bg-red-50/50">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-red-800">
              <ShieldAlert className="h-5 w-5" /> Restricted to Academic Supervision &amp; Teaching Staff
            </CardTitle>
            <CardDescription className="text-red-700">
              Classroom observation records are strictly confidential and unavailable to parents, students, or non-teaching personnel.
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  return (
    <div className="p-4 md:p-6 max-w-7xl mx-auto space-y-5">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-3 border-b pb-4">
        <div>
          <div className="flex items-center gap-2.5 flex-wrap">
            <div className="p-2 rounded-xl bg-indigo-600 text-white">
              <ClipboardCheck className="h-5 w-5" />
            </div>
            <h1 className="text-2xl font-bold tracking-tight">Classroom Observations</h1>
            <Badge variant="outline">NTS-Aligned · Integrated Supervision</Badge>
          </div>
          <p className="text-sm text-muted-foreground mt-1">
            Conduct quick walkthroughs or formal lesson observations alongside approved lesson plans and track teaching improvement actions.
          </p>
        </div>
        <div className="flex flex-wrap gap-2">
          {isManagement ? (
            <>
              <Button size="sm" variant="outline" onClick={() => startNewObservation('walkthrough')}>
                <Sparkles className="h-4 w-4 mr-1.5" /> Quick Walkthrough
              </Button>
              <Button size="sm" className="bg-indigo-600 hover:bg-indigo-700" onClick={() => startNewObservation('formal')}>
                <Plus className="h-4 w-4 mr-1.5" /> Formal Observation
              </Button>
            </>
          ) : (
            <Button size="sm" variant="outline" onClick={() => startNewObservation('self_reflection')}>
              <Plus className="h-4 w-4 mr-1.5" /> Log Self-Reflection
            </Button>
          )}
          <Button size="sm" variant="outline" onClick={loadAll}>
            <RefreshCw className="h-4 w-4" />
          </Button>
        </div>
      </div>

      {/* KPI Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-7 gap-3">
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Scheduled</div><div className="text-xl font-bold">{kpis.scheduled}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">In Progress</div><div className="text-xl font-bold">{kpis.drafts}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Released</div><div className="text-xl font-bold text-emerald-700">{kpis.released}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Pending Ack</div><div className="text-xl font-bold text-amber-600">{kpis.pendingAck}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Follow-Ups</div><div className="text-xl font-bold text-indigo-700">{kpis.followUps}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Open Actions</div><div className="text-xl font-bold">{kpis.activeActions}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Teachers Observed</div><div className="text-xl font-bold">{kpis.observedTeachers}{teachers.length ? `/${teachers.length}` : ''}</div></CardContent></Card>
      </div>

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="space-y-4">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full">
          <TabsTrigger value="dashboard">Observations ({filteredObservations.length})</TabsTrigger>
          <TabsTrigger value="conduct">{editingObsId ? 'Edit Draft' : 'Conduct Observation'}</TabsTrigger>
          <TabsTrigger value="detail" disabled={!selectedObs}>Report &amp; Feedback</TabsTrigger>
          {isManagement && <TabsTrigger value="rubrics">Rubric Settings</TabsTrigger>}
        </TabsList>

        {/* TAB 1: DASHBOARD & FILTERS */}
        <TabsContent value="dashboard" className="space-y-4">
          <Card>
            <CardHeader className="pb-3">
              <div className="flex flex-wrap items-center gap-2">
                <Filter className="h-4 w-4 text-muted-foreground" />
                {isManagement && (
                  <Select value={filterTeacher} onValueChange={setFilterTeacher}>
                    <SelectTrigger className="w-[180px] h-8 text-xs"><SelectValue placeholder="All Teachers" /></SelectTrigger>
                    <SelectContent>
                      <SelectItem value="all">All Teachers</SelectItem>
                      {teachers.map((t) => <SelectItem key={t.uid} value={t.uid}>{t.firstName} {t.lastName}</SelectItem>)}
                    </SelectContent>
                  </Select>
                )}
                <Select value={filterType} onValueChange={setFilterType}>
                  <SelectTrigger className="w-[155px] h-8 text-xs"><SelectValue placeholder="All Types" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Types</SelectItem>
                    <SelectItem value="formal">Formal</SelectItem>
                    <SelectItem value="walkthrough">Walkthrough</SelectItem>
                    <SelectItem value="follow_up">Follow-Up</SelectItem>
                    <SelectItem value="targeted">Targeted</SelectItem>
                    <SelectItem value="peer">Peer</SelectItem>
                    <SelectItem value="self_reflection">Self-Reflection</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={filterStatus} onValueChange={setFilterStatus}>
                  <SelectTrigger className="w-[145px] h-8 text-xs"><SelectValue placeholder="All Statuses" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Statuses</SelectItem>
                    <SelectItem value="scheduled">Scheduled</SelectItem>
                    <SelectItem value="draft">Draft</SelectItem>
                    <SelectItem value="released">Released</SelectItem>
                    <SelectItem value="acknowledged">Acknowledged</SelectItem>
                    <SelectItem value="follow_up_open">Follow-Up Open</SelectItem>
                    <SelectItem value="closed">Closed</SelectItem>
                  </SelectContent>
                </Select>
                <Select value={filterTerm} onValueChange={setFilterTerm}>
                  <SelectTrigger className="w-[140px] h-8 text-xs"><SelectValue placeholder="All Terms" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Terms</SelectItem>
                    <SelectItem value="First Term">First Term</SelectItem>
                    <SelectItem value="Second Term">Second Term</SelectItem>
                    <SelectItem value="Third Term">Third Term</SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </CardHeader>
            <CardContent>
              {loading ? (
                <div className="py-10 flex justify-center"><Loader2 className="h-5 w-5 animate-spin" /></div>
              ) : filteredObservations.length === 0 ? (
                <p className="text-sm text-muted-foreground text-center py-8">No classroom observations match the current filter.</p>
              ) : (
                <div className="space-y-2.5">
                  {filteredObservations.map((obs) => {
                    const isDraft = obs.status === 'draft' || obs.status === 'scheduled';
                    return (
                      <div key={obs.id} className="p-3.5 rounded-xl border bg-card flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                        <div className="space-y-1">
                          <div className="flex items-center gap-2 flex-wrap">
                            <span className="font-semibold text-sm">{obs.teacherName}</span>
                            <Badge variant="outline" className="text-[10px]">{obs.className}{obs.subjectName ? ` · ${obs.subjectName}` : ''}</Badge>
                            <Badge variant="secondary" className="text-[10px]">{obs.observationType}</Badge>
                            <Badge className={isDraft ? 'bg-amber-500 text-white text-[10px]' : 'bg-emerald-600 text-white text-[10px]'}>
                              {obs.status.replace('_', ' ')}
                            </Badge>
                            {obs.materialAmendmentSinceAck && <Badge variant="destructive" className="text-[10px]">Amended Since Ack</Badge>}
                          </div>
                          <div className="text-xs text-muted-foreground">
                            {obs.observationDate} · Topic: <strong>{obs.lessonTopic}</strong> · Observer: {obs.observerName} · Score:{' '}
                            <strong>{obs.scoring?.weightedScoreDisplay !== null ? `${obs.scoring.weightedScoreDisplay}%` : 'Insufficient Coverage'}</strong> ({obs.scoring?.assessedCoveragePercent ?? 0}% assessed)
                          </div>
                        </div>
                        <div className="flex items-center gap-2 shrink-0">
                          {isDraft && isManagement ? (
                            <Button size="sm" variant="outline" onClick={() => openDraftForEditing(obs)}>Continue Draft</Button>
                          ) : null}
                          <Button size="sm" onClick={() => { setSelectedObsId(obs.id); setActiveTab('detail'); }}>
                            View Report
                          </Button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </CardContent>
          </Card>
        </TabsContent>

        {/* TAB 2: CONDUCT OBSERVATION (MOBILE/TABLET TOUCH-FIRST + INLINE LESSON PLAN VIEWER) */}
        <TabsContent value="conduct" className="space-y-4">
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-4 items-start">
            <div className={showLessonPlanSidePanel ? 'lg:col-span-2 space-y-4' : 'lg:col-span-3 space-y-4'}>
              <Card>
                <CardHeader className="pb-3">
                  <div className="flex items-center justify-between flex-wrap gap-2">
                    <CardTitle className="text-base">Observation Context</CardTitle>
                    <Button size="sm" variant="outline" onClick={() => setShowLessonPlanSidePanel((v) => !v)}>
                      <BookOpen className="h-3.5 w-3.5 mr-1.5" /> {showLessonPlanSidePanel ? 'Hide' : 'Show'} Linked Lesson Plan
                    </Button>
                  </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                  <div>
                    <Label className="text-xs">Observation Type</Label>
                    <Select value={obsType} onValueChange={(v) => setObsType(v as ObservationType)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {isManagement && <SelectItem value="formal">Formal Observation</SelectItem>}
                        {isManagement && <SelectItem value="walkthrough">Quick Walkthrough</SelectItem>}
                        {isManagement && <SelectItem value="follow_up">Follow-Up Observation</SelectItem>}
                        {isManagement && <SelectItem value="targeted">Targeted Observation</SelectItem>}
                        {isManagement && <SelectItem value="peer">Peer Observation</SelectItem>}
                        <SelectItem value="self_reflection">Teacher Self-Reflection</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Visit Mode</Label>
                    <Select value={schedulingMode} onValueChange={(v) => setSchedulingMode(v as ObservationSchedulingMode)}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="scheduled">Scheduled Visit</SelectItem>
                        <SelectItem value="unannounced">Unannounced Visit</SelectItem>
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Rubric Template</Label>
                    <Select value={selectedRubricId} onValueChange={setSelectedRubricId}>
                      <SelectTrigger><SelectValue /></SelectTrigger>
                      <SelectContent>
                        {rubrics.map((r) => <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  {isManagement && (
                    <div>
                      <Label className="text-xs">Teacher</Label>
                      <Select value={teacherId} onValueChange={setTeacherId}>
                        <SelectTrigger><SelectValue placeholder="Select teacher" /></SelectTrigger>
                        <SelectContent>
                          {teachers.map((t) => <SelectItem key={t.uid} value={t.uid}>{t.firstName} {t.lastName}</SelectItem>)}
                        </SelectContent>
                      </Select>
                    </div>
                  )}
                  <div>
                    <Label className="text-xs">Class</Label>
                    <Select value={classId} onValueChange={setClassId}>
                      <SelectTrigger><SelectValue placeholder="Select class" /></SelectTrigger>
                      <SelectContent>
                        {(classes || []).map((c) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Subject (Optional)</Label>
                    <Select value={subjectId || 'none'} onValueChange={(v) => setSubjectId(v === 'none' ? '' : v)}>
                      <SelectTrigger><SelectValue placeholder="Select subject" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">Not specified</SelectItem>
                        {(subjects || []).map((s) => <SelectItem key={s.id} value={s.id}>{s.name}</SelectItem>)}
                      </SelectContent>
                    </Select>
                  </div>
                  <div>
                    <Label className="text-xs">Observation Date</Label>
                    <Input type="date" value={obsDate} onChange={(e) => setObsDate(e.target.value)} />
                  </div>
                  <div>
                    <Label className="text-xs">Duration (mins)</Label>
                    <Input type="number" min={5} max={180} value={durationMins} onChange={(e) => setDurationMins(Number(e.target.value) || 40)} />
                  </div>
                  <div>
                    <Label className="text-xs">Linked Lesson Plan (Optional)</Label>
                    <Select value={lessonPlanId} onValueChange={setLessonPlanId}>
                      <SelectTrigger><SelectValue placeholder="No lesson plan linked" /></SelectTrigger>
                      <SelectContent>
                        <SelectItem value="none">No digital lesson plan linked</SelectItem>
                        {teacherPlans.map((p) => (
                          <SelectItem key={p.id} value={p.id}>
                            {p.topic} ({p.reviewStatus || 'legacy'})
                          </SelectItem>
                        ))}
                      </SelectContent>
                    </Select>
                  </div>
                  <div className="sm:col-span-2">
                    <Label className="text-xs">Lesson Topic</Label>
                    <Input value={lessonTopic} onChange={(e) => setLessonTopic(e.target.value)} placeholder="e.g., Fractions and Equivalent Ratios" />
                  </div>
                  <div>
                    <Label className="text-xs">Term / Year</Label>
                    <Input value={`${academicYear} · ${term}`} onChange={(e) => setTerm(e.target.value)} />
                  </div>
                </CardContent>
              </Card>

              {/* Touch-Friendly Domain Rating Cards */}
              {activeRubric && (
                <Card>
                  <CardHeader className="pb-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div>
                        <CardTitle className="text-base">{activeRubric.name}</CardTitle>
                        <CardDescription className="text-xs">
                          Tap 1–5 to rate, or mark Not Observed / Not Applicable (excluded from denominator — never treated as zero).
                        </CardDescription>
                      </div>
                      {liveScoring && (
                        <div className="text-right">
                          <div className="text-lg font-bold font-mono">
                            {liveScoring.weightedScoreDisplay !== null ? `${liveScoring.weightedScoreDisplay}%` : 'Insufficient Coverage'}
                          </div>
                          <div className="text-[11px] text-muted-foreground">
                            Assessed coverage: {liveScoring.assessedCoveragePercent}% (min {activeRubric.minCoveragePercent}%)
                          </div>
                        </div>
                      )}
                    </div>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {activeRubric.domains.map((dom) => {
                      const entry = domainRatings.find((r) => r.domainId === dom.id);
                      const cur = entry?.rating ?? null;
                      return (
                        <div key={dom.id} className="p-3.5 rounded-xl border space-y-2.5">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="font-semibold text-sm">{dom.name} <Badge variant="outline" className="ml-1 text-[10px]">{dom.weight}%</Badge></div>
                              <p className="text-xs text-muted-foreground">{dom.description}</p>
                              <div className="text-[11px] text-slate-500 mt-1">
                                Look-fors: {dom.indicators.join(' · ')}
                              </div>
                              {dom.nonPenalisationNote && (
                                <p className="text-[11px] text-emerald-700 mt-1">{dom.nonPenalisationNote}</p>
                              )}
                            </div>
                          </div>

                          {/* Large touch controls */}
                          <div className="flex flex-wrap gap-1.5">
                            {([1, 2, 3, 4, 5] as const).map((n) => (
                              <Button
                                key={n}
                                type="button"
                                size="sm"
                                variant={cur === n ? 'default' : 'outline'}
                                className="min-w-[44px] h-10 font-bold"
                                title={RATING_ANCHORS[n].label}
                                onClick={() => setDomainRating(dom.id, n)}
                              >
                                {n}
                              </Button>
                            ))}
                            <Button
                              type="button"
                              size="sm"
                              variant={cur === 'not_observed' ? 'secondary' : 'outline'}
                              className="h-10 text-xs"
                              onClick={() => setDomainRating(dom.id, 'not_observed')}
                            >
                              Not Observed
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={cur === 'not_applicable' ? 'secondary' : 'outline'}
                              className="h-10 text-xs"
                              onClick={() => setDomainRating(dom.id, 'not_applicable')}
                            >
                              Not Applicable
                            </Button>
                          </div>

                          {cur === 'not_applicable' && (
                            <Input
                              placeholder="Required: Explain why this domain is Not Applicable (e.g., no ICT needed for this lesson)..."
                              value={entry?.exclusionReason || ''}
                              onChange={(e) => setDomainField(dom.id, 'exclusionReason', e.target.value)}
                              className="text-xs border-amber-300"
                            />
                          )}
                          <Textarea
                            placeholder={`Observed classroom evidence for ${dom.name}...`}
                            value={entry?.evidence || ''}
                            onChange={(e) => setDomainField(dom.id, 'evidence', e.target.value)}
                            className="text-xs min-h-[54px]"
                          />
                        </div>
                      );
                    })}
                  </CardContent>
                </Card>
              )}

              {/* Feedback & Action Items */}
              <Card>
                <CardHeader className="pb-2"><CardTitle className="text-base">Feedback, Recommendations &amp; Improvement Actions</CardTitle></CardHeader>
                <CardContent className="space-y-3">
                  <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                    <div><Label className="text-xs">Observed Strengths</Label><Textarea value={strengths} onChange={(e) => setStrengths(e.target.value)} className="text-xs min-h-[70px]" /></div>
                    <div><Label className="text-xs">Areas Requiring Improvement</Label><Textarea value={improvementAreas} onChange={(e) => setImprovementAreas(e.target.value)} className="text-xs min-h-[70px]" /></div>
                    <div><Label className="text-xs">Constructive Recommendations</Label><Textarea value={recommendations} onChange={(e) => setRecommendations(e.target.value)} className="text-xs min-h-[70px]" /></div>
                    <div>
                      <Label className="text-xs">Support Required</Label>
                      <Select value={supportRequired || 'none'} onValueChange={(v) => setSupportRequired(v === 'none' ? '' : v)}>
                        <SelectTrigger><SelectValue placeholder="Select support type" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None specified</SelectItem>
                          {SUPPORT_TYPES.map((st) => <SelectItem key={st} value={st}>{st}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <div className="flex items-center gap-2 mt-3">
                        <Switch checked={followUpRequired} onCheckedChange={setFollowUpRequired} />
                        <Label className="text-xs">Follow-up observation required</Label>
                        {followUpRequired && <Input type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className="h-8 text-xs w-36" />}
                      </div>
                    </div>
                  </div>

                  <div className="pt-2 border-t space-y-2">
                    <div className="flex items-center justify-between">
                      <Label className="text-xs font-bold">Structured Improvement Actions ({actionItems.length})</Label>
                      <Button type="button" size="sm" variant="outline" onClick={addActionItem}><Plus className="h-3.5 w-3.5 mr-1" /> Add Action</Button>
                    </div>
                    {actionItems.map((item, idx) => (
                      <div key={item.id} className="grid grid-cols-1 sm:grid-cols-4 gap-2 p-2.5 rounded-lg border bg-muted/20">
                        <Input placeholder="Area" value={item.area} onChange={(e) => { const next = [...actionItems]; next[idx] = { ...item, area: e.target.value }; setActionItems(next); }} className="h-8 text-xs" />
                        <Input placeholder="Specific action" value={item.action} onChange={(e) => { const next = [...actionItems]; next[idx] = { ...item, action: e.target.value }; setActionItems(next); }} className="h-8 text-xs" />
                        <Input type="date" value={item.targetDate} onChange={(e) => { const next = [...actionItems]; next[idx] = { ...item, targetDate: e.target.value }; setActionItems(next); }} className="h-8 text-xs" />
                        <div className="flex gap-1">
                          <Input placeholder="Support" value={item.supportRequired} onChange={(e) => { const next = [...actionItems]; next[idx] = { ...item, supportRequired: e.target.value }; setActionItems(next); }} className="h-8 text-xs" />
                          <Button type="button" size="icon" variant="ghost" className="h-8 w-8 text-red-600" onClick={() => setActionItems(actionItems.filter((x) => x.id !== item.id))}><Trash2 className="h-3.5 w-3.5" /></Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {liveScoring && liveScoring.releaseBlockers.length > 0 && (
                    <div className="p-2.5 rounded-lg border border-amber-200 bg-amber-50 text-xs text-amber-900">
                      <div className="font-semibold flex items-center gap-1"><AlertTriangle className="h-3.5 w-3.5" /> Before releasing formally:</div>
                      {liveScoring.releaseBlockers.map((b, i) => <div key={i}>• {b}</div>)}
                    </div>
                  )}

                  <div className="flex flex-wrap gap-2 pt-2 border-t justify-end">
                    <Button variant="outline" disabled={saving} onClick={() => handleSaveOrRelease('scheduled')}>
                      <Calendar className="h-4 w-4 mr-1.5" /> Save Scheduled
                    </Button>
                    <Button variant="outline" disabled={saving} onClick={() => handleSaveOrRelease('draft')}>
                      Save Confidential Draft
                    </Button>
                    {isManagement && (
                      <Button
                        className="bg-emerald-600 hover:bg-emerald-700"
                        disabled={saving || !liveScoring?.canReleaseFormally}
                        onClick={() => handleSaveOrRelease('release')}
                      >
                        <Send className="h-4 w-4 mr-1.5" /> Release Feedback to Teacher
                      </Button>
                    )}
                  </div>
                </CardContent>
              </Card>
            </div>

            {/* Side-by-side Read-Only Linked Lesson Plan Viewer */}
            {showLessonPlanSidePanel && (
              <Card className="lg:col-span-1 sticky top-4">
                <CardHeader className="pb-2">
                  <CardTitle className="text-sm flex items-center gap-1.5">
                    <BookOpen className="h-4 w-4 text-indigo-600" /> Linked Lesson Plan (Read-Only)
                  </CardTitle>
                  <CardDescription className="text-xs">
                    {linkedPlan
                      ? `Status: ${(linkedPlan.reviewStatus || 'legacy / not yet reviewed').replace('_', ' ')} (v${linkedPlan.planVersion || 1})`
                      : 'No digital lesson plan linked — observation may still proceed.'}
                  </CardDescription>
                </CardHeader>
                <CardContent className="space-y-2.5 text-xs">
                  {linkedPlan ? (
                    <>
                      <div><strong>Topic:</strong> {linkedPlan.topic}</div>
                      <div><strong>Objectives:</strong><p className="text-muted-foreground whitespace-pre-wrap mt-0.5">{linkedPlan.objectives}</p></div>
                      <div><strong>Activities:</strong><p className="text-muted-foreground whitespace-pre-wrap mt-0.5">{linkedPlan.activities}</p></div>
                      <div><strong>Materials:</strong><p className="text-muted-foreground whitespace-pre-wrap mt-0.5">{linkedPlan.materials}</p></div>
                      {linkedPlan.assessmentStrategy && <div><strong>Assessment:</strong> {linkedPlan.assessmentStrategy}</div>}
                    </>
                  ) : (
                    <p className="text-muted-foreground italic">
                      Select a teacher &amp; class to view available plans, or record the observation without a linked digital plan.
                    </p>
                  )}
                </CardContent>
              </Card>
            )}
          </div>
        </TabsContent>

        {/* TAB 3: OBSERVATION REPORT, TEACHER ACKNOWLEDGEMENT & AMENDMENTS */}
        <TabsContent value="detail" className="space-y-4">
          {selectedObs && (
            <Card>
              <CardHeader>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <CardTitle className="text-lg">{selectedObs.teacherName} — {selectedObs.lessonTopic}</CardTitle>
                    <CardDescription className="text-xs">
                      {selectedObs.observationDate} · {selectedObs.className} · {selectedObs.observationType} ({selectedObs.schedulingMode}) · Rubric {selectedObs.rubricVersion} · Record v{selectedObs.version}
                    </CardDescription>
                  </div>
                  <div className="flex gap-2">
                    <Button size="sm" variant="outline" onClick={() => handlePrintObservation(selectedObs)}>
                      <Printer className="h-4 w-4 mr-1.5" /> Print / PDF
                    </Button>
                    {isManagement && (
                      <Button size="sm" variant="outline" onClick={() => startNewObservation('follow_up', selectedObs)}>
                        Schedule Follow-Up
                      </Button>
                    )}
                  </div>
                </div>
              </CardHeader>
              <CardContent className="space-y-4 text-xs">
                <div className="grid grid-cols-1 sm:grid-cols-3 gap-3 p-3 rounded-lg bg-slate-50 border">
                  <div><strong>Weighted Score:</strong> {selectedObs.scoring?.weightedScoreDisplay !== null ? `${selectedObs.scoring.weightedScoreDisplay}%` : 'Insufficient Coverage'}</div>
                  <div><strong>Assessed Coverage:</strong> {selectedObs.scoring?.assessedCoveragePercent ?? 0}%</div>
                  <div><strong>Appraisal Eligible:</strong> {selectedObs.eligibleForAppraisal ? 'Yes (Released Formal Evidence)' : 'No (Walkthrough / Excluded)'}</div>
                </div>

                {selectedObs.materialAmendmentSinceAck && (
                  <div className="p-2.5 rounded-lg border border-red-200 bg-red-50 text-red-900">
                    <strong>Notice:</strong> A material amendment was logged after your previous acknowledgement. Please review the addendum below and re-acknowledge.
                  </div>
                )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg border"><strong>Strengths:</strong><p className="mt-1 text-muted-foreground">{selectedObs.strengths || '—'}</p></div>
                  <div className="p-3 rounded-lg border"><strong>Areas for Improvement:</strong><p className="mt-1 text-muted-foreground">{selectedObs.improvementAreas || '—'}</p></div>
                </div>

                {/* Teacher Response Panel */}
                {selectedObs.teacherId === user?.uid && ['released', 'acknowledged', 'follow_up_open'].includes(selectedObs.status) && (
                  <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/30 space-y-2.5">
                    <div className="font-bold text-sm text-indigo-900">Teacher Acknowledgement &amp; Reflection</div>
                    <p className="text-[11px] text-muted-foreground">
                      Acknowledging confirms receipt and review of this observation, not necessarily agreement with every rating. Observer ratings cannot be altered here.
                    </p>
                    <Textarea placeholder="Your comments or classroom context..." value={tComments || selectedObs.teacherComments || ''} onChange={(e) => setTComments(e.target.value)} className="text-xs bg-white" />
                    <Textarea placeholder="Your teaching reflection..." value={tReflection || selectedObs.teacherReflection || ''} onChange={(e) => setTReflection(e.target.value)} className="text-xs bg-white" />
                    <Input placeholder="Optional support request (e.g., peer demonstration, resources)..." value={tSupportReq || selectedObs.teacherSupportRequest || ''} onChange={(e) => setTSupportReq(e.target.value)} className="text-xs bg-white" />
                    <Button size="sm" disabled={saving} onClick={() => handleTeacherAck(selectedObs)}>
                      <CheckCircle2 className="h-4 w-4 mr-1.5" /> Save Acknowledgement &amp; Reflection
                    </Button>
                  </div>
                )}

                {/* Audit-Logged Post-Release Addendum (Management Only) */}
                {isManagement && ['released', 'acknowledged', 'follow_up_open', 'closed'].includes(selectedObs.status) && (
                  <div className="p-3.5 rounded-xl border space-y-2">
                    <div className="font-bold">Log Audit-Tracked Amendment / Addendum</div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input placeholder="Reason for addendum" value={amendReason} onChange={(e) => setAmendReason(e.target.value)} className="text-xs" />
                      <Input placeholder="Amendment summary" value={amendSummary} onChange={(e) => setAmendSummary(e.target.value)} className="text-xs" />
                    </div>
                    <Button size="sm" variant="outline" disabled={saving} onClick={() => handleAddAmendment(selectedObs)}>
                      Append Amendment (v{(selectedObs.version || 1) + 1})
                    </Button>
                    {(selectedObs.amendments || []).length > 0 && (
                      <div className="space-y-1 pt-2 border-t">
                        {selectedObs.amendments.map((a) => (
                          <div key={a.id} className="text-[11px] text-muted-foreground">
                            <strong>v{a.version}</strong> ({new Date(a.amendedAt).toLocaleDateString()} by {a.amendedByName}): {a.reason} — {a.summary}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}
              </CardContent>
            </Card>
          )}
        </TabsContent>

        {/* TAB 4: CONFIGURABLE RUBRICS */}
        {isManagement && (
          <TabsContent value="rubrics">
            <Card>
              <CardHeader>
                <CardTitle className="text-base flex items-center gap-2"><Settings2 className="h-4 w-4" /> School Observation Rubric Configuration</CardTitle>
                <CardDescription className="text-xs">
                  Customize domain weights (must total 100%). Saving creates a new rubric version while preserving historical observation snapshots untouched.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-3">
                {editRubric && (
                  <>
                    <div className="flex flex-wrap items-center gap-2">
                      <Select value={editRubric.id} onValueChange={(id) => setEditRubric(rubrics.find((r) => r.id === id) || editRubric)}>
                        <SelectTrigger className="w-[300px]"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          {rubrics.map((r) => <SelectItem key={r.id} value={r.id}>{r.name} ({r.version})</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <Badge variant="outline">
                        Total Weight: {editRubric.domains.reduce((s, d) => s + (Number(d.weight) || 0), 0)}%
                      </Badge>
                    </div>
                    <div className="space-y-2">
                      {editRubric.domains.map((dom, idx) => (
                        <div key={dom.id} className="grid grid-cols-1 sm:grid-cols-12 gap-2 items-center p-2 rounded border text-xs">
                          <Input
                            value={dom.name}
                            onChange={(e) => {
                              const domains = [...editRubric.domains];
                              domains[idx] = { ...dom, name: e.target.value };
                              setEditRubric({ ...editRubric, domains });
                            }}
                            className="sm:col-span-5 h-8 text-xs"
                          />
                          <Input
                            type="number"
                            min={1}
                            max={100}
                            value={dom.weight}
                            onChange={(e) => {
                              const domains = [...editRubric.domains];
                              domains[idx] = { ...dom, weight: Number(e.target.value) || 0 };
                              setEditRubric({ ...editRubric, domains });
                            }}
                            className="sm:col-span-2 h-8 text-xs font-mono"
                          />
                          <span className="sm:col-span-5 text-muted-foreground truncate">{dom.ntsReference || dom.description}</span>
                        </div>
                      ))}
                    </div>
                    <Button size="sm" disabled={saving} onClick={handleSaveRubric}>Save Versioned Rubric</Button>
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
