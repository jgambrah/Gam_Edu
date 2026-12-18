'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { QuickGuideButton, QuickGuideInfoButton } from '@/components/quick-guides';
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
  LessonDeliveryEvidence,
  ObservationRubric,
  ObservationSchedulingMode,
  ObservationType,
} from '@/lib/observations/types';
import type { LessonPlan, Staff } from '@/lib/types';
import { buildObservationReportHtml } from '@/lib/observations/report-html';
import { SupervisionSettings } from './supervision-settings';

const MANAGEMENT_ROLES = new Set([
  'Director',
  'Administrator',
  'Admin',
  'Principal',
  'Head of School',
  'Head Teacher',
  'Headmaster',
  'Headmistress',
  'Deputy Head',
  'Vice Principal',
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

  // Filters (TOBS-15: academicYear & term apply consistently to both KPIs and list)
  const [filterTeacher, setFilterTeacher] = useState('all');
  const [filterType, setFilterType] = useState('all');
  const [filterStatus, setFilterStatus] = useState('all');
  const [filterAcademicYear, setFilterAcademicYear] = useState('all');
  const [filterTerm, setFilterTerm] = useState('all');
  // Caller's supervisory population from the server (audit TOBS-23): null teacher list = school-wide.
  const [obsScope, setObsScope] = useState<{
    supervisionScope: string;
    supervisedTeacherIds: string[] | null;
    canConfigureSupervision: boolean;
    canManageRubrics?: boolean;
  } | null>(null);

  const canManageRubrics = obsScope?.canManageRubrics === true;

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
  const [lessonDeliveryEvidence, setLessonDeliveryEvidence] = useState<LessonDeliveryEvidence>({});
  const [showDeliveryEvidence, setShowDeliveryEvidence] = useState(false);
  const [strengths, setStrengths] = useState('');
  const [improvementAreas, setImprovementAreas] = useState('');
  const [recommendations, setRecommendations] = useState('');
  const [supportRequired, setSupportRequired] = useState('');
  const [followUpRequired, setFollowUpRequired] = useState(false);
  const [followUpDate, setFollowUpDate] = useState('');
  const [followUpOfId, setFollowUpOfId] = useState('');
  const [actionItems, setActionItems] = useState<ImprovementActionItem[]>([]);
  const [showLessonPlanSidePanel, setShowLessonPlanSidePanel] = useState(true);

  // Teacher response state (TOBS-16: includes action progress)
  const [tComments, setTComments] = useState('');
  const [tReflection, setTReflection] = useState('');
  const [tSupportReq, setTSupportReq] = useState('');
  const [tActionProgress, setTActionProgress] = useState<Record<string, { status: 'open' | 'in_progress' | 'completed'; completionEvidence: string }>>({});

  // Management post-release action/follow-up state (TOBS-16)
  const [mgmtActionDrafts, setMgmtActionDrafts] = useState<ImprovementActionItem[]>([]);

  // Amendment state
  const [amendReason, setAmendReason] = useState('');
  const [amendSummary, setAmendSummary] = useState('');

  // Controlled rating correction state (TOBS-20)
  const [corrDomainId, setCorrDomainId] = useState('');
  const [corrNewRating, setCorrNewRating] = useState<string>('4');
  const [corrReason, setCorrReason] = useState('');
  const [corrExclusionReason, setCorrExclusionReason] = useState('');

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

  // Lesson plans come from the scoped review API (audit TOBS-26): Heads of Department and Academic Coordinators
  // cannot list other teachers' plans from Firestore, and scoped supervisors must see only their own population.
  const [lessonPlans, setLessonPlans] = useState<LessonPlan[] | null>(null);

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
      setObsScope(obsRes.scope || null);
      if (isManagement) {
        const lpRes = await authFetch('/api/lesson-plans/review').catch(() => ({ plans: [] }));
        setLessonPlans(Array.isArray(lpRes.plans) ? lpRes.plans : []);
      }
      setRubrics(rubRes.rubrics || []);
      if (rubRes.rubrics?.length && !editRubric) {
        setEditRubric(rubRes.rubrics[0]);
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not load observations', description: err.message });
    } finally {
      setLoading(false);
    }
  }, [user, schoolId, canAccess, authFetch, toast, editRubric, isManagement]);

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

  // Keep detail-panel action & rating-correction drafts synced with the selected observation
  useEffect(() => {
    if (!selectedObs) return;
    setMgmtActionDrafts(selectedObs.actionItems || []);
    const prog: Record<string, { status: 'open' | 'in_progress' | 'completed'; completionEvidence: string }> = {};
    for (const a of selectedObs.actionItems || []) {
      prog[a.id] = { status: a.status, completionEvidence: a.completionEvidence || '' };
    }
    setTActionProgress(prog);
    if (selectedObs.rubricSnapshot?.domains?.length) {
      setCorrDomainId(selectedObs.rubricSnapshot.domains[0].id);
    }
  }, [selectedObs]);

  const availableAcademicYears = useMemo(() => {
    const yrs = new Set<string>(['2026-2027']);
    for (const o of observations) {
      if (o.academicYear) yrs.add(o.academicYear);
    }
    return Array.from(yrs).sort().reverse();
  }, [observations]);

  // Period-filtered base set used consistently for BOTH KPIs and list (TOBS-15)
  const periodObservations = useMemo(() => {
    return observations.filter((o) => {
      if (filterAcademicYear !== 'all' && o.academicYear !== filterAcademicYear) return false;
      if (filterTerm !== 'all' && o.term !== filterTerm) return false;
      return true;
    });
  }, [observations, filterAcademicYear, filterTerm]);

  const filteredObservations = useMemo(() => {
    return periodObservations.filter((o) => {
      if (filterTeacher !== 'all' && o.teacherId !== filterTeacher) return false;
      if (filterType !== 'all' && o.observationType !== filterType) return false;
      if (filterStatus !== 'all' && o.status !== filterStatus) return false;
      return true;
    });
  }, [periodObservations, filterTeacher, filterType, filterStatus]);

  const kpis = useMemo(() => {
    const todayIso = new Date().toISOString().slice(0, 10);
    const releasedStatuses = new Set(['released', 'acknowledged', 'follow_up_open', 'closed']);
    const scheduled = periodObservations.filter((o) => o.status === 'scheduled').length;
    const drafts = periodObservations.filter((o) => o.status === 'draft').length;
    const releasedList = periodObservations.filter((o) => releasedStatuses.has(o.status));
    const released = releasedList.length;
    const pendingAck = periodObservations.filter(
      (o) => releasedStatuses.has(o.status) && o.status !== 'closed' && (!o.acknowledged || o.materialAmendmentSinceAck)
    ).length;
    const overdueFollowUps = periodObservations.filter(
      (o) => o.followUpRequired && o.status !== 'closed' && Boolean(o.followUpDate) && String(o.followUpDate) < todayIso
    ).length;
    const activeActions = periodObservations.reduce(
      (sum, o) => sum + (o.actionItems || []).filter((a) => a.status !== 'completed').length,
      0
    );
    // Coverage (audit TOBS-23): denominator = the caller's eligible teachers (whole school, or only the teachers
    // they supervise); numerator = those of them with at least one released SUPERVISORY observation in the period.
    // Self-reflections and peer observations are not supervision coverage, and teachers outside the denominator
    // (former staff, other departments) are never counted, so coverage cannot exceed 100%.
    const scopeIds = obsScope?.supervisedTeacherIds ? new Set(obsScope.supervisedTeacherIds) : null;
    const eligibleList = scopeIds ? teachers.filter((t) => scopeIds.has(t.uid)) : teachers;
    const eligibleIds = new Set(eligibleList.map((t) => t.uid));
    const supervisoryReleased = releasedList.filter(
      (o) => o.observationType !== 'self_reflection' && o.observationType !== 'peer'
    );
    const observedTeachers = new Set(
      supervisoryReleased.map((o) => o.teacherId).filter((tid) => eligibleIds.has(tid))
    ).size;
    const eligibleTeachers = eligibleList.length;
    const coveragePercent =
      eligibleTeachers > 0 ? Math.round((observedTeachers / eligibleTeachers) * 100) : null;

    // Lesson plan indicators (TOBS-15): same period filter and same teacher population as the observation KPIs.
    // A plan with no academic year/term (legacy) is counted only under "All".
    const periodPlans = (lessonPlans || []).filter(
      (p) =>
        eligibleIds.has(p.teacherId) &&
        (filterAcademicYear === 'all' || p.academicYear === filterAcademicYear) &&
        (filterTerm === 'all' || p.term === filterTerm)
    );
    const lpSubmitted = periodPlans.filter((p) => p.reviewStatus === 'submitted' || p.reviewStatus === 'resubmitted').length;
    const lpApproved = periodPlans.filter((p) => p.reviewStatus === 'approved').length;
    const lpRevision = periodPlans.filter((p) => p.reviewStatus === 'revision_required').length;

    // Common observed strengths (>= 4.0 avg) & PD priorities (< 3.5 avg) across released observations
    const domStats = new Map<string, { name: string; sum: number; count: number }>();
    for (const o of supervisoryReleased) {
      const domNameMap = new Map((o.rubricSnapshot?.domains || []).map((d) => [d.id, d.name]));
      for (const r of o.domainRatings || []) {
        if (typeof r.rating !== 'number') continue;
        const name = domNameMap.get(r.domainId) || r.domainId;
        const cur = domStats.get(name) || { name, sum: 0, count: 0 };
        cur.sum += r.rating;
        cur.count += 1;
        domStats.set(name, cur);
      }
    }
    const rankedDomains = Array.from(domStats.values()).map((d) => ({
      name: d.name,
      avg: Math.round((d.sum / d.count) * 10) / 10,
      count: d.count,
    }));
    const commonStrengths = rankedDomains
      .filter((d) => d.avg >= 4)
      .sort((a, b) => b.avg - a.avg)
      .slice(0, 3);
    const commonPdPriorities = rankedDomains
      .filter((d) => d.avg < 3.5)
      .sort((a, b) => a.avg - b.avg)
      .slice(0, 3);

    return {
      eligibleTeachers,
      observedTeachers,
      coveragePercent,
      scheduled,
      drafts,
      released,
      pendingAck,
      overdueFollowUps,
      activeActions,
      lpSubmitted,
      lpApproved,
      lpRevision,
      commonStrengths,
      commonPdPriorities,
    };
  }, [periodObservations, teachers, lessonPlans, obsScope, filterAcademicYear, filterTerm]);

  // Ensure non-management teachers always default to self-reflection with their own teacherId
  useEffect(() => {
    if (!isManagement && user?.uid && !editingObsId) {
      setObsType('self_reflection');
      setTeacherId(user.uid);
    }
  }, [isManagement, user?.uid, editingObsId]);

  const selectableTeachers = useMemo(() => {
    if (!obsScope || obsScope.supervisedTeacherIds === null) return teachers;
    const allowed = new Set(obsScope.supervisedTeacherIds);
    return teachers.filter((t) => allowed.has(t.uid));
  }, [teachers, obsScope]);

  const startNewObservation = (type: ObservationType, followUpParent?: ClassroomObservation) => {
    const effectiveType: ObservationType = !isManagement ? 'self_reflection' : type;
    setEditingObsId(null);
    setObsType(effectiveType);
    setSchedulingMode(effectiveType === 'walkthrough' ? 'unannounced' : 'scheduled');
    setDurationMins(effectiveType === 'walkthrough' ? 10 : 40);
    const matchingRubric = rubrics.find((r) => (effectiveType === 'walkthrough' ? r.isWalkthrough : !r.isWalkthrough));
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
      setTeacherId(!isManagement && user?.uid ? user.uid : '');
    }
    setLessonPlanId('none');
    setLessonDeliveryEvidence({});
    setShowDeliveryEvidence(false);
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
    const existingEvidence = obs.lessonDeliveryEvidence || {};
    setLessonDeliveryEvidence(existingEvidence);
    setShowDeliveryEvidence(Object.values(existingEvidence).some((v) => Boolean(v)));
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
    const effectiveTeacherId = !isManagement ? (teacherId || user?.uid || '') : teacherId;
    const effectiveObsType: ObservationType = !isManagement ? 'self_reflection' : obsType;
    if (!effectiveTeacherId || !classId || !obsDate) {
      toast({
        variant: 'destructive',
        title: 'Missing fields',
        description: isManagement
          ? 'Select a teacher, class, and observation date.'
          : 'Select a class and observation date.',
      });
      return;
    }
    setSaving(true);
    try {
      const teacherObj = teachers.find((t) => t.uid === effectiveTeacherId);
      const classObj = (classes || []).find((c) => c.id === classId);
      const subjectObj = (subjects || []).find((s) => s.id === subjectId);

      let obsId = editingObsId;
      if (!obsId) {
        const created = await authFetch('/api/observations', {
          method: 'POST',
          body: JSON.stringify({
            schoolId,
            teacherId: effectiveTeacherId,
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
            observationType: effectiveObsType,
            schedulingMode,
            status: mode === 'scheduled' ? 'scheduled' : 'draft',
            lessonPlanId: lessonPlanId === 'none' ? null : lessonPlanId,
            rubricId: selectedRubricId,
            domainRatings,
            lessonDeliveryEvidence,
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
            lessonDeliveryEvidence,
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
            lessonDeliveryEvidence,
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
      const actionProgress = (obs.actionItems || []).map((a) => ({
        id: a.id,
        status: tActionProgress[a.id]?.status || a.status,
        completionEvidence: tActionProgress[a.id]?.completionEvidence ?? a.completionEvidence ?? '',
      }));
      await authFetch(`/api/observations/${obs.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'teacher_response',
          // The text boxes show the saved response when untouched; send it back rather than '' so a
          // re-acknowledgement does not erase earlier comments (audit OBS-AUD-09).
          teacherComments: tComments || obs.teacherComments || '',
          teacherReflection: tReflection || obs.teacherReflection || '',
          teacherSupportRequest: tSupportReq || obs.teacherSupportRequest || '',
          actionProgress,
        }),
      });
      toast({ title: 'Response Saved', description: 'Your acknowledgement, reflection, and action progress have been recorded permanently.' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  // Progress only: does not re-acknowledge the record (audit TOBS-25).
  const handleTeacherProgress = async (obs: ClassroomObservation) => {
    setSaving(true);
    try {
      const actionProgress = (obs.actionItems || []).map((a) => ({
        id: a.id,
        status: tActionProgress[a.id]?.status || a.status,
        completionEvidence: tActionProgress[a.id]?.completionEvidence ?? a.completionEvidence ?? '',
      }));
      await authFetch(`/api/observations/${obs.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'teacher_action_progress', actionProgress }),
      });
      toast({ title: 'Progress Saved', description: 'Your improvement-action progress has been recorded.' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleUpdateActions = async (obs: ClassroomObservation) => {
    setSaving(true);
    try {
      await authFetch(`/api/observations/${obs.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'update_actions',
          actionItems: mgmtActionDrafts,
          followUpRequired: obs.followUpRequired,
          followUpDate: obs.followUpDate || null,
        }),
      });
      toast({ title: 'Follow-Up Progress Saved', description: 'Improvement action statuses and follow-up outcomes have been updated and audit-logged.' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Error', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleCloseObservation = async (obs: ClassroomObservation) => {
    setSaving(true);
    try {
      await authFetch(`/api/observations/${obs.id}`, {
        method: 'PATCH',
        body: JSON.stringify({ action: 'close' }),
      });
      toast({ title: 'Observation Closed', description: 'The released observation cycle has been formally closed and audit-logged.' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Cannot Close Observation', description: err.message });
    } finally {
      setSaving(false);
    }
  };

  const handleCorrectRating = async (obs: ClassroomObservation) => {
    if (!corrDomainId || !corrReason.trim()) {
      toast({ variant: 'destructive', title: 'Missing fields', description: 'Select a domain and provide a documented correction reason.' });
      return;
    }
    const parsedRating: DomainRatingValue =
      corrNewRating === 'not_observed' || corrNewRating === 'not_applicable'
        ? corrNewRating
        : (Number(corrNewRating) as DomainRatingValue);
    setSaving(true);
    try {
      await authFetch(`/api/observations/${obs.id}`, {
        method: 'PATCH',
        body: JSON.stringify({
          action: 'correct_rating',
          domainId: corrDomainId,
          newRating: parsedRating,
          reason: corrReason.trim(),
          ...(parsedRating === 'not_applicable' ? { exclusionReason: corrExclusionReason.trim() } : {}),
        }),
      });
      setCorrReason('');
      setCorrExclusionReason('');
      toast({ title: 'Rating Correction Logged', description: 'Original rating preserved in audit history, weighted score recalculated, and teacher notified for re-acknowledgement.' });
      await loadAll();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Correction Failed', description: err.message });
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
    const schoolName = schoolData?.name || 'School';
    const w = window.open('', '_blank', 'width=900,height=1050');
    if (!w) return;
    // Every value is HTML-escaped inside the builder (audit OBS-AUD-01 / TOBS-19).
    w.document.write(
      buildObservationReportHtml(obs, schoolName, {
        schoolLogoUrl: schoolData?.logoUrl || schoolData?.crestUrl || '',
      })
    );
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
          <QuickGuideButton moduleId="teacher-appraisal" />
        </div>
      </div>

      {/* KPI Strip (TOBS-15: period-filtered oversight indicators) */}
      <div className="grid grid-cols-2 sm:grid-cols-4 lg:grid-cols-8 gap-3">
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Eligible Teachers</div><div className="text-xl font-bold">{kpis.eligibleTeachers}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Teachers Observed</div><div className="text-xl font-bold text-indigo-700">{kpis.observedTeachers}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Coverage %</div><div className="text-xl font-bold text-emerald-700">{kpis.coveragePercent !== null ? `${kpis.coveragePercent}%` : 'Not Configured'}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Scheduled</div><div className="text-xl font-bold">{kpis.scheduled}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Completed / Released</div><div className="text-xl font-bold text-emerald-700">{kpis.released}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Outstanding Ack</div><div className="text-xl font-bold text-amber-600">{kpis.pendingAck}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Overdue Follow-Ups</div><div className="text-xl font-bold text-red-600">{kpis.overdueFollowUps}</div></CardContent></Card>
        <Card><CardContent className="p-3"><div className="text-[11px] text-muted-foreground">Active Actions</div><div className="text-xl font-bold">{kpis.activeActions}</div></CardContent></Card>
      </div>

      {isManagement && (
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3 text-xs">
          <Card>
            <CardContent className="p-3 space-y-1">
              <div className="font-semibold text-slate-700">Lesson Plan Compliance</div>
              <div className="flex flex-wrap gap-2">
                <Badge variant="outline">Submitted: {kpis.lpSubmitted}</Badge>
                <Badge className="bg-emerald-600 text-white">Approved: {kpis.lpApproved}</Badge>
                <Badge variant="destructive">Revision Required: {kpis.lpRevision}</Badge>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 space-y-1">
              <div className="font-semibold text-emerald-800">Common Observed Strengths (≥ 4.0/5)</div>
              {kpis.commonStrengths.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {kpis.commonStrengths.map((s) => (
                    <Badge key={s.name} variant="secondary" className="text-[10px]">{s.name} ({s.avg}/5)</Badge>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">Release formal observations to view recurring strengths.</p>
              )}
            </CardContent>
          </Card>
          <Card>
            <CardContent className="p-3 space-y-1">
              <div className="font-semibold text-amber-800">Common PD Priorities (&lt; 3.5/5)</div>
              {kpis.commonPdPriorities.length > 0 ? (
                <div className="flex flex-wrap gap-1.5">
                  {kpis.commonPdPriorities.map((p) => (
                    <Badge key={p.name} variant="outline" className="border-amber-300 text-amber-900 text-[10px]">{p.name} ({p.avg}/5)</Badge>
                  ))}
                </div>
              ) : (
                <p className="text-muted-foreground">No domains currently below 3.5/5 in this period.</p>
              )}
            </CardContent>
          </Card>
        </div>
      )}

      <Tabs value={activeTab} onValueChange={(v) => setActiveTab(v as any)} className="space-y-4">
        <TabsList className="grid grid-cols-2 sm:grid-cols-4 w-full">
          <TabsTrigger value="dashboard">Observations ({filteredObservations.length})</TabsTrigger>
          <TabsTrigger value="conduct">
            {editingObsId
              ? 'Edit Draft'
              : isManagement
                ? 'Conduct Observation'
                : 'Self-Reflection'}
          </TabsTrigger>
          <TabsTrigger value="detail" disabled={!selectedObs}>Report &amp; Feedback</TabsTrigger>
          {isManagement && <TabsTrigger value="rubrics">Rubric Settings</TabsTrigger>}
          {obsScope?.canConfigureSupervision && <TabsTrigger value="supervision">Supervision Settings</TabsTrigger>}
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
                <Select value={filterAcademicYear} onValueChange={setFilterAcademicYear}>
                  <SelectTrigger aria-label="Filter by academic year" className="w-[135px] h-9 text-xs"><SelectValue placeholder="All Years" /></SelectTrigger>
                  <SelectContent>
                    <SelectItem value="all">All Years</SelectItem>
                    {availableAcademicYears.map((yr) => <SelectItem key={yr} value={yr}>{yr}</SelectItem>)}
                  </SelectContent>
                </Select>
                <Select value={filterTerm} onValueChange={setFilterTerm}>
                  <SelectTrigger aria-label="Filter by term" className="w-[140px] h-9 text-xs"><SelectValue placeholder="All Terms" /></SelectTrigger>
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
                          {isDraft && (isManagement || obs.observerId === user?.uid) ? (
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
                          {selectableTeachers.length === 0 ? (
                            <SelectItem value="__none" disabled>No supervised teachers assigned</SelectItem>
                          ) : (
                            selectableTeachers.map((t) => (
                              <SelectItem key={t.uid} value={t.uid}>{t.firstName} {t.lastName}</SelectItem>
                            ))
                          )}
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
                    <Label htmlFor="obs-date" className="text-xs">Observation Date</Label>
                    <Input id="obs-date" type="date" value={obsDate} onChange={(e) => setObsDate(e.target.value)} />
                  </div>
                  <div>
                    <Label htmlFor="obs-duration" className="text-xs">Duration (mins)</Label>
                    <Input id="obs-duration" type="number" min={5} max={180} value={durationMins} onChange={(e) => setDurationMins(Number(e.target.value) || 40)} />
                  </div>
                  <div>
                    <Label htmlFor="obs-lesson-plan" className="text-xs">Linked Lesson Plan (Optional)</Label>
                    <Select value={lessonPlanId} onValueChange={setLessonPlanId}>
                      <SelectTrigger id="obs-lesson-plan"><SelectValue placeholder="No lesson plan linked" /></SelectTrigger>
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
                    <Label htmlFor="obs-topic" className="text-xs">Lesson Topic</Label>
                    <Input id="obs-topic" value={lessonTopic} onChange={(e) => setLessonTopic(e.target.value)} placeholder="e.g., Fractions and Equivalent Ratios" />
                  </div>
                  <div>
                    <Label htmlFor="obs-academic-year" className="text-xs">Academic Year &amp; Term</Label>
                    <div className="flex gap-1.5">
                      <Input id="obs-academic-year" aria-label="Academic Year" value={academicYear} onChange={(e) => setAcademicYear(e.target.value)} className="w-1/2 text-xs" placeholder="2026-2027" />
                      <Select value={term} onValueChange={setTerm}>
                        <SelectTrigger aria-label="Academic Term" className="w-1/2 text-xs"><SelectValue /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="First Term">First Term</SelectItem>
                          <SelectItem value="Second Term">Second Term</SelectItem>
                          <SelectItem value="Third Term">Third Term</SelectItem>
                        </SelectContent>
                      </Select>
                    </div>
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
                          <div className="text-[11px] text-muted-foreground inline-flex items-center gap-1 justify-end">
                            <span>Assessed coverage: {liveScoring.assessedCoveragePercent}% (min {activeRubric.minCoveragePercent}%)</span>
                            <QuickGuideInfoButton
                              moduleId="teacher-appraisal"
                              topicId="understanding-scoring-and-coverage"
                              label="Assessed coverage and scoring"
                            />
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

                          {/* Large touch controls (TOBS-18: >= 44px touch targets + aria-pressed + keyboard focus) */}
                          <div className="flex flex-wrap gap-1.5" role="group" aria-label={`Rating for ${dom.name}`}>
                            {([1, 2, 3, 4, 5] as const).map((n) => (
                              <Button
                                key={n}
                                type="button"
                                size="sm"
                                variant={cur === n ? 'default' : 'outline'}
                                aria-pressed={cur === n}
                                aria-label={`Rate ${dom.name} ${n} out of 5 (${RATING_ANCHORS[n].label})`}
                                className="min-w-[44px] min-h-[44px] h-11 font-bold focus-visible:ring-2 focus-visible:ring-indigo-600"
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
                              aria-pressed={cur === 'not_observed'}
                              className="min-h-[44px] h-11 text-xs focus-visible:ring-2 focus-visible:ring-indigo-600"
                              onClick={() => setDomainRating(dom.id, 'not_observed')}
                            >
                              Not Observed
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant={cur === 'not_applicable' ? 'secondary' : 'outline'}
                              aria-pressed={cur === 'not_applicable'}
                              className="min-h-[44px] h-11 text-xs focus-visible:ring-2 focus-visible:ring-indigo-600"
                              onClick={() => setDomainRating(dom.id, 'not_applicable')}
                            >
                              Not Applicable
                            </Button>
                          </div>

                          {cur === 'not_applicable' && (
                            <Input
                              aria-label={`Not Applicable justification for ${dom.name}`}
                              placeholder="Required: Explain why this domain is Not Applicable (e.g., no ICT needed for this lesson)..."
                              value={entry?.exclusionReason || ''}
                              onChange={(e) => setDomainField(dom.id, 'exclusionReason', e.target.value)}
                              className="text-xs border-amber-300"
                            />
                          )}
                          <Textarea
                            aria-label={`Observed classroom evidence for ${dom.name}`}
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
                    <div><Label htmlFor="obs-strengths" className="text-xs">Observed Strengths</Label><Textarea id="obs-strengths" value={strengths} onChange={(e) => setStrengths(e.target.value)} className="text-xs min-h-[70px]" /></div>
                    <div><Label htmlFor="obs-improvements" className="text-xs">Areas Requiring Improvement</Label><Textarea id="obs-improvements" value={improvementAreas} onChange={(e) => setImprovementAreas(e.target.value)} className="text-xs min-h-[70px]" /></div>
                    <div><Label htmlFor="obs-recommendations" className="text-xs">Constructive Recommendations</Label><Textarea id="obs-recommendations" value={recommendations} onChange={(e) => setRecommendations(e.target.value)} className="text-xs min-h-[70px]" /></div>
                    <div>
                      <Label htmlFor="obs-support-required" className="text-xs">Support Required</Label>
                      <Select value={supportRequired || 'none'} onValueChange={(v) => setSupportRequired(v === 'none' ? '' : v)}>
                        <SelectTrigger id="obs-support-required"><SelectValue placeholder="Select support type" /></SelectTrigger>
                        <SelectContent>
                          <SelectItem value="none">None specified</SelectItem>
                          {SUPPORT_TYPES.map((st) => <SelectItem key={st} value={st}>{st}</SelectItem>)}
                        </SelectContent>
                      </Select>
                      <div className="flex items-center gap-2 mt-3">
                        <Switch id="obs-followup-switch" checked={followUpRequired} onCheckedChange={setFollowUpRequired} />
                        <Label htmlFor="obs-followup-switch" className="text-xs">Follow-up observation required</Label>
                        {followUpRequired && <Input aria-label="Follow-up due date" type="date" value={followUpDate} onChange={(e) => setFollowUpDate(e.target.value)} className="h-8 text-xs w-36" />}
                      </div>
                    </div>
                  </div>

                  {/* Optional Lesson Delivery Evidence (matches LessonDeliveryEvidence data contract) */}
                  <div className="pt-2 border-t space-y-3" data-testid="lesson-delivery-evidence-section">
                    <div className="flex items-center justify-between gap-2">
                      <div>
                        <Label className="text-xs font-bold">Lesson Delivery Evidence (Optional)</Label>
                        <p className="text-[11px] text-muted-foreground">
                          Record planned vs. actual lesson delivery, learner participation, resources, and objective achievement.
                        </p>
                      </div>
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        data-testid="toggle-lesson-delivery-evidence"
                        onClick={() => setShowDeliveryEvidence((v) => !v)}
                      >
                        {showDeliveryEvidence ? 'Hide Evidence Fields' : 'Add Evidence Fields'}
                      </Button>
                    </div>
                    {showDeliveryEvidence && (
                      <div className="grid grid-cols-1 md:grid-cols-2 gap-3 p-3 rounded-lg border bg-muted/20">
                        <div className="md:col-span-2">
                          <Label htmlFor="lde-objectives-achieved" className="text-xs">Lesson Objectives Achieved</Label>
                          <Select
                            value={lessonDeliveryEvidence.objectivesAchieved || 'unspecified'}
                            onValueChange={(v) =>
                              setLessonDeliveryEvidence((prev) => ({
                                ...prev,
                                objectivesAchieved:
                                  v === 'unspecified'
                                    ? undefined
                                    : (v as LessonDeliveryEvidence['objectivesAchieved']),
                              }))
                            }
                          >
                            <SelectTrigger id="lde-objectives-achieved" className="h-9 text-xs">
                              <SelectValue placeholder="Select achievement level" />
                            </SelectTrigger>
                            <SelectContent>
                              <SelectItem value="unspecified">Not specified</SelectItem>
                              <SelectItem value="fully">Fully achieved</SelectItem>
                              <SelectItem value="partially">Partially achieved</SelectItem>
                              <SelectItem value="not_yet">Not yet achieved</SelectItem>
                              <SelectItem value="not_applicable">Not applicable</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        <div>
                          <Label htmlFor="lde-planned" className="text-xs">Planned Objectives Notes</Label>
                          <Textarea
                            id="lde-planned"
                            value={lessonDeliveryEvidence.plannedObjectivesNotes || ''}
                            onChange={(e) => setLessonDeliveryEvidence((prev) => ({ ...prev, plannedObjectivesNotes: e.target.value }))}
                            rows={2}
                            maxLength={1500}
                            className="text-xs"
                            placeholder="Key objectives planned for this lesson..."
                          />
                        </div>
                        <div>
                          <Label htmlFor="lde-actual" className="text-xs">Actual Delivery Notes</Label>
                          <Textarea
                            id="lde-actual"
                            value={lessonDeliveryEvidence.actualDeliveryNotes || ''}
                            onChange={(e) => setLessonDeliveryEvidence((prev) => ({ ...prev, actualDeliveryNotes: e.target.value }))}
                            rows={2}
                            maxLength={1500}
                            className="text-xs"
                            placeholder="How the lesson was actually delivered..."
                          />
                        </div>
                        <div>
                          <Label htmlFor="lde-activities" className="text-xs">Learning Activities Notes</Label>
                          <Textarea
                            id="lde-activities"
                            value={lessonDeliveryEvidence.activitiesNotes || ''}
                            onChange={(e) => setLessonDeliveryEvidence((prev) => ({ ...prev, activitiesNotes: e.target.value }))}
                            rows={2}
                            maxLength={1500}
                            className="text-xs"
                            placeholder="Classroom activities and pacing observed..."
                          />
                        </div>
                        <div>
                          <Label htmlFor="lde-participation" className="text-xs">Learner Participation Notes</Label>
                          <Textarea
                            id="lde-participation"
                            value={lessonDeliveryEvidence.learnerParticipationNotes || ''}
                            onChange={(e) => setLessonDeliveryEvidence((prev) => ({ ...prev, learnerParticipationNotes: e.target.value }))}
                            rows={2}
                            maxLength={1500}
                            className="text-xs"
                            placeholder="Student engagement, questioning, and inclusion..."
                          />
                        </div>
                        <div>
                          <Label htmlFor="lde-resources" className="text-xs">Resources Used Notes</Label>
                          <Textarea
                            id="lde-resources"
                            value={lessonDeliveryEvidence.resourcesUsedNotes || ''}
                            onChange={(e) => setLessonDeliveryEvidence((prev) => ({ ...prev, resourcesUsedNotes: e.target.value }))}
                            rows={2}
                            maxLength={1500}
                            className="text-xs"
                            placeholder="TLMs, board work, textbooks, or digital tools used..."
                          />
                        </div>
                        <div>
                          <Label htmlFor="lde-assessment" className="text-xs">Assessment of Understanding Notes</Label>
                          <Textarea
                            id="lde-assessment"
                            value={lessonDeliveryEvidence.assessmentOfUnderstandingNotes || ''}
                            onChange={(e) => setLessonDeliveryEvidence((prev) => ({ ...prev, assessmentOfUnderstandingNotes: e.target.value }))}
                            rows={2}
                            maxLength={1500}
                            className="text-xs"
                            placeholder="Checks for understanding, exit tickets, or oral questions..."
                          />
                        </div>
                      </div>
                    )}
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
                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" variant="outline" onClick={() => handlePrintObservation(selectedObs)}>
                      <Printer className="h-4 w-4 mr-1.5" /> Print / PDF
                    </Button>
                    {isManagement && (
                      <Button size="sm" variant="outline" onClick={() => startNewObservation('follow_up', selectedObs)}>
                        Schedule Follow-Up
                      </Button>
                    )}
                    {isManagement && ['released', 'acknowledged', 'follow_up_open'].includes(selectedObs.status) && (
                      <Button size="sm" variant="secondary" disabled={saving} onClick={() => handleCloseObservation(selectedObs)}>
                        <CheckCircle2 className="h-4 w-4 mr-1.5" /> Close Observation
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
                    <strong>Notice:</strong> A material amendment or rating correction was logged after your previous acknowledgement. Please review the details below and re-acknowledge.
                  </div>
                )}

                {/* TOBS-16: Read-Only Linked Lesson Plan Snapshot Viewer */}
                {selectedObs.lessonPlanSnapshot && (
                  <div className="p-3.5 rounded-xl border bg-slate-50/70 space-y-1.5">
                    <div className="font-bold flex items-center gap-1.5 text-slate-800">
                      <BookOpen className="h-4 w-4 text-indigo-600" /> Frozen Lesson Plan Snapshot (Plan v{selectedObs.lessonPlanSnapshot.planVersion} · {selectedObs.lessonPlanSnapshot.reviewStatus})
                    </div>
                    <div><strong>Topic:</strong> {selectedObs.lessonPlanSnapshot.topic}</div>
                    <div><strong>Objectives:</strong> <span className="text-muted-foreground">{selectedObs.lessonPlanSnapshot.objectives}</span></div>
                    <div><strong>Activities:</strong> <span className="text-muted-foreground">{selectedObs.lessonPlanSnapshot.activities}</span></div>
                    <div><strong>Materials:</strong> <span className="text-muted-foreground">{selectedObs.lessonPlanSnapshot.materials}</span></div>
                    {selectedObs.lessonPlanSnapshot.assessmentStrategy && (
                      <div><strong>Assessment Strategy:</strong> <span className="text-muted-foreground">{selectedObs.lessonPlanSnapshot.assessmentStrategy}</span></div>
                    )}
                  </div>
                )}

                {/* TOBS-16: Per-Domain Ratings & Recorded Classroom Evidence (visible to BOTH management and observed teacher) */}
                <div className="space-y-2">
                  <div className="font-bold text-slate-800">Per-Domain Ratings &amp; Recorded Classroom Evidence</div>
                  <div className="overflow-x-auto rounded-lg border">
                    <table className="w-full text-left border-collapse">
                      <thead>
                        <tr className="bg-slate-100 border-b">
                          <th className="p-2 font-semibold">Domain &amp; Weight</th>
                          <th className="p-2 font-semibold w-32">Rating</th>
                          <th className="p-2 font-semibold">Observed Evidence</th>
                        </tr>
                      </thead>
                      <tbody>
                        {(selectedObs.rubricSnapshot?.domains || []).map((dom) => {
                          const r = (selectedObs.domainRatings || []).find((x) => x.domainId === dom.id);
                          const ratingLabel =
                            r?.rating === 'not_applicable'
                              ? `N/A (${r.exclusionReason || 'Excluded'})`
                              : r?.rating === 'not_observed'
                                ? 'Not Observed'
                                : typeof r?.rating === 'number'
                                  ? `${r.rating} / 5`
                                  : 'Unanswered';
                          return (
                            <tr key={dom.id} className="border-b last:border-b-0">
                              <td className="p-2 align-top">
                                <div className="font-medium">{dom.name} ({dom.weight}%)</div>
                                {dom.ntsReference && <div className="text-[10px] text-muted-foreground">{dom.ntsReference}</div>}
                              </td>
                              <td className="p-2 align-top font-semibold">{ratingLabel}</td>
                              <td className="p-2 align-top text-muted-foreground">{r?.evidence || '—'}</td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </div>

                {selectedObs.lessonDeliveryEvidence &&
                  Object.values(selectedObs.lessonDeliveryEvidence).some((v) => Boolean(v)) && (
                    <div className="p-3.5 rounded-xl border bg-indigo-50/40 dark:bg-indigo-950/20 space-y-1.5" data-testid="detail-lesson-delivery-evidence">
                      <div className="font-bold text-slate-800 dark:text-slate-100">Lesson Delivery Evidence</div>
                      {selectedObs.lessonDeliveryEvidence.objectivesAchieved && (
                        <div>
                          <strong>Objectives Achieved:</strong>{' '}
                          <span className="capitalize text-muted-foreground">
                            {selectedObs.lessonDeliveryEvidence.objectivesAchieved.replace(/_/g, ' ')}
                          </span>
                        </div>
                      )}
                      {selectedObs.lessonDeliveryEvidence.plannedObjectivesNotes && (
                        <div><strong>Planned Objectives:</strong> <span className="text-muted-foreground">{selectedObs.lessonDeliveryEvidence.plannedObjectivesNotes}</span></div>
                      )}
                      {selectedObs.lessonDeliveryEvidence.actualDeliveryNotes && (
                        <div><strong>Actual Delivery:</strong> <span className="text-muted-foreground">{selectedObs.lessonDeliveryEvidence.actualDeliveryNotes}</span></div>
                      )}
                      {selectedObs.lessonDeliveryEvidence.activitiesNotes && (
                        <div><strong>Activities:</strong> <span className="text-muted-foreground">{selectedObs.lessonDeliveryEvidence.activitiesNotes}</span></div>
                      )}
                      {selectedObs.lessonDeliveryEvidence.learnerParticipationNotes && (
                        <div><strong>Learner Participation:</strong> <span className="text-muted-foreground">{selectedObs.lessonDeliveryEvidence.learnerParticipationNotes}</span></div>
                      )}
                      {selectedObs.lessonDeliveryEvidence.resourcesUsedNotes && (
                        <div><strong>Resources Used:</strong> <span className="text-muted-foreground">{selectedObs.lessonDeliveryEvidence.resourcesUsedNotes}</span></div>
                      )}
                      {selectedObs.lessonDeliveryEvidence.assessmentOfUnderstandingNotes && (
                        <div><strong>Assessment of Understanding:</strong> <span className="text-muted-foreground">{selectedObs.lessonDeliveryEvidence.assessmentOfUnderstandingNotes}</span></div>
                      )}
                    </div>
                  )}

                <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
                  <div className="p-3 rounded-lg border"><strong>Strengths:</strong><p className="mt-1 text-muted-foreground">{selectedObs.strengths || '—'}</p></div>
                  <div className="p-3 rounded-lg border"><strong>Areas for Improvement:</strong><p className="mt-1 text-muted-foreground">{selectedObs.improvementAreas || '—'}</p></div>
                </div>

                {/* TOBS-16: Management Follow-Up & Improvement Action Progress Panel */}
                {isManagement && ['released', 'acknowledged', 'follow_up_open', 'closed'].includes(selectedObs.status) && mgmtActionDrafts.length > 0 && (
                  <div className="p-3.5 rounded-xl border space-y-2.5">
                    <div className="font-bold">Improvement Action Progress &amp; Follow-Up Outcomes (Management)</div>
                    {mgmtActionDrafts.map((item, idx) => (
                      <div key={item.id} className="p-2.5 rounded-lg border bg-muted/20 space-y-2">
                        <div className="flex flex-wrap items-center justify-between gap-2">
                          <div><strong>{item.area || 'Action'}:</strong> {item.action} <span className="text-muted-foreground">(Target: {item.targetDate || '—'})</span></div>
                          <Select
                            value={item.status}
                            onValueChange={(v) => {
                              const next = [...mgmtActionDrafts];
                              next[idx] = { ...item, status: v as ImprovementActionItem['status'] };
                              setMgmtActionDrafts(next);
                            }}
                          >
                            <SelectTrigger aria-label={`Status for ${item.area}`} className="w-[140px] h-8 text-xs bg-white"><SelectValue /></SelectTrigger>
                            <SelectContent>
                              <SelectItem value="open">Open</SelectItem>
                              <SelectItem value="in_progress">In Progress</SelectItem>
                              <SelectItem value="completed">Completed</SelectItem>
                            </SelectContent>
                          </Select>
                        </div>
                        {/* TOBS-29 (audit TOBS-32): the teacher's own statement is shown read-only; management writes its own note. */}
                        <div className="text-[11px] rounded-md border bg-white px-2 py-1.5">
                          <span className="font-semibold">Teacher&apos;s progress:</span>{' '}
                          {item.teacherProgressNote || item.completionEvidence || <span className="text-muted-foreground">None recorded yet</span>}
                          <span className="text-muted-foreground">{item.teacherProgressUpdatedBy ? ` — ${item.teacherProgressUpdatedBy}` : ''}{(item.teacherProgressUpdatedAt || item.teacherUpdatedAt) ? ` · ${new Date(String(item.teacherProgressUpdatedAt || item.teacherUpdatedAt)).toLocaleDateString()}` : ''}</span>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                          <Input
                            aria-label={`Management progress note for ${item.area}`}
                            placeholder="Management progress note..."
                            value={item.managementProgressNote || ''}
                            onChange={(e) => {
                              const next = [...mgmtActionDrafts];
                              next[idx] = { ...item, managementProgressNote: e.target.value };
                              setMgmtActionDrafts(next);
                            }}
                            className="h-8 text-xs bg-white"
                          />
                          <Input
                            aria-label={`Follow-up date for ${item.area}`}
                            type="date"
                            value={item.followUpDate || ''}
                            onChange={(e) => {
                              const next = [...mgmtActionDrafts];
                              next[idx] = { ...item, followUpDate: e.target.value };
                              setMgmtActionDrafts(next);
                            }}
                            className="h-8 text-xs bg-white"
                          />
                          <Input
                            aria-label={`Follow-up outcome for ${item.area}`}
                            placeholder="Follow-up outcome..."
                            value={item.followUpOutcome || ''}
                            onChange={(e) => {
                              const next = [...mgmtActionDrafts];
                              next[idx] = { ...item, followUpOutcome: e.target.value };
                              setMgmtActionDrafts(next);
                            }}
                            className="h-8 text-xs bg-white"
                          />
                        </div>
                      </div>
                    ))}
                    <Button size="sm" variant="outline" disabled={saving} onClick={() => handleUpdateActions(selectedObs)}>
                      Save Action Progress &amp; Follow-Up Outcomes
                    </Button>
                  </div>
                )}

                {/* Teacher Response Panel (TOBS-16: includes actionProgress) */}
                {selectedObs.teacherId === user?.uid && ['released', 'acknowledged', 'follow_up_open'].includes(selectedObs.status) && (
                  <div className="p-4 rounded-xl border border-indigo-200 bg-indigo-50/30 space-y-2.5">
                    <div className="font-bold text-sm text-indigo-900">Teacher Acknowledgement, Reflection &amp; Action Progress</div>
                    <p className="text-[11px] text-muted-foreground">
                      Acknowledging confirms receipt and review of this observation, not necessarily agreement with every rating. Observer ratings cannot be altered here.
                    </p>
                    {(selectedObs.amendments || []).length > 0 && (
                      <div className="p-2.5 rounded-lg border bg-white space-y-1">
                        <div className="font-semibold">Amendments / rating corrections to this record</div>
                        {selectedObs.amendments.map((a) => (
                          <div key={a.id} className="text-[11px] text-muted-foreground">
                            <strong>v{a.version}</strong> ({new Date(a.amendedAt).toLocaleDateString()} by {a.amendedByName}): {a.reason} — {a.summary}
                          </div>
                        ))}
                      </div>
                    )}
                    {(selectedObs.actionItems || []).length > 0 && (
                      <div className="space-y-2 pt-1">
                        <div className="font-semibold text-indigo-900">Your Improvement Action Progress</div>
                        {(selectedObs.actionItems || []).map((a) => {
                          const prog = tActionProgress[a.id] || { status: a.status, completionEvidence: a.completionEvidence || '' };
                          return (
                            <div key={a.id} className="p-2.5 rounded-lg border bg-white grid grid-cols-1 sm:grid-cols-3 gap-2 items-center">
                              <div className="text-[11px]"><strong>{a.area}:</strong> {a.action}</div>
                              <Select
                                value={prog.status}
                                onValueChange={(v) =>
                                  setTActionProgress((prev) => ({
                                    ...prev,
                                    [a.id]: { ...prog, status: v as 'open' | 'in_progress' | 'completed' },
                                  }))
                                }
                              >
                                <SelectTrigger aria-label={`Teacher status for ${a.area}`} className="h-8 text-xs"><SelectValue /></SelectTrigger>
                                <SelectContent>
                                  <SelectItem value="open">Open</SelectItem>
                                  <SelectItem value="in_progress">In Progress</SelectItem>
                                  <SelectItem value="completed">Completed</SelectItem>
                                </SelectContent>
                              </Select>
                              <Input
                                aria-label={`Teacher evidence for ${a.area}`}
                                placeholder="Progress evidence..."
                                value={prog.completionEvidence}
                                onChange={(e) =>
                                  setTActionProgress((prev) => ({
                                    ...prev,
                                    [a.id]: { ...prog, completionEvidence: e.target.value },
                                  }))
                                }
                                className="h-8 text-xs"
                              />
                              {a.managementProgressNote && (
                                <div className="sm:col-span-3 text-[11px] text-muted-foreground">
                                  <span className="font-semibold">Management note:</span> {a.managementProgressNote}
                                  {a.managementProgressUpdatedBy ? ` — ${a.managementProgressUpdatedBy}` : ''}{a.managementProgressUpdatedAt ? ` · ${new Date(a.managementProgressUpdatedAt).toLocaleDateString()}` : ''}
                                </div>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                    <Textarea aria-label="Teacher comments" placeholder="Your comments or classroom context..." value={tComments || selectedObs.teacherComments || ''} onChange={(e) => setTComments(e.target.value)} className="text-xs bg-white" />
                    <Textarea aria-label="Teacher reflection" placeholder="Your teaching reflection..." value={tReflection || selectedObs.teacherReflection || ''} onChange={(e) => setTReflection(e.target.value)} className="text-xs bg-white" />
                    <Input aria-label="Teacher support request" placeholder="Optional support request (e.g., peer demonstration, resources)..." value={tSupportReq || selectedObs.teacherSupportRequest || ''} onChange={(e) => setTSupportReq(e.target.value)} className="text-xs bg-white" />
                    <div className="flex flex-wrap gap-2">
                      <Button size="sm" className="min-h-[44px]" disabled={saving} onClick={() => handleTeacherAck(selectedObs)}>
                        <CheckCircle2 className="h-4 w-4 mr-1.5" />
                        {selectedObs.acknowledged && !selectedObs.materialAmendmentSinceAck
                          ? 'Update Acknowledgement & Reflection'
                          : 'Acknowledge & Save Reflection'}
                      </Button>
                      {(selectedObs.actionItems || []).length > 0 && (
                        <Button size="sm" variant="outline" className="min-h-[44px]" disabled={saving} onClick={() => handleTeacherProgress(selectedObs)}>
                          Save Action Progress Only
                        </Button>
                      )}
                    </div>
                    {selectedObs.materialAmendmentSinceAck && (
                      <p role="status" className="text-[11px] font-semibold text-amber-800">
                        This record was corrected after you acknowledged it. Please review the amendment above and acknowledge again.
                      </p>
                    )}
                  </div>
                )}

                {/* Audit-Logged Post-Release Addendum & Controlled Rating Correction (TOBS-20, Management Only) */}
                {isManagement && ['released', 'acknowledged', 'follow_up_open', 'closed'].includes(selectedObs.status) && (
                  <div className="space-y-3">
                    <div className="p-3.5 rounded-xl border border-amber-200 bg-amber-50/30 space-y-2">
                      <div className="font-bold text-amber-950">Controlled Audit-Logged Rating Correction (TOBS-20)</div>
                      <p className="text-[11px] text-muted-foreground">
                        Corrects a released domain rating while preserving the original rating and score in the immutable amendment trail, recalculating the weighted score, incrementing the version, and flagging teacher re-acknowledgement.
                      </p>
                      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2">
                        <Select value={corrDomainId} onValueChange={setCorrDomainId}>
                          <SelectTrigger aria-label="Domain to correct" className="h-9 text-xs bg-white"><SelectValue placeholder="Select domain" /></SelectTrigger>
                          <SelectContent>
                            {(selectedObs.rubricSnapshot?.domains || []).map((d) => (
                              <SelectItem key={d.id} value={d.id}>{d.name}</SelectItem>
                            ))}
                          </SelectContent>
                        </Select>
                        <Select value={corrNewRating} onValueChange={setCorrNewRating}>
                          <SelectTrigger aria-label="Corrected rating value" className="h-9 text-xs bg-white"><SelectValue /></SelectTrigger>
                          <SelectContent>
                            <SelectItem value="1">1 / 5</SelectItem>
                            <SelectItem value="2">2 / 5</SelectItem>
                            <SelectItem value="3">3 / 5</SelectItem>
                            <SelectItem value="4">4 / 5</SelectItem>
                            <SelectItem value="5">5 / 5</SelectItem>
                            <SelectItem value="not_observed">Not Observed</SelectItem>
                            <SelectItem value="not_applicable">Not Applicable</SelectItem>
                          </SelectContent>
                        </Select>
                        <Input
                          aria-label="Reason for rating correction"
                          placeholder="Mandatory reason for rating correction..."
                          value={corrReason}
                          onChange={(e) => setCorrReason(e.target.value)}
                          className="h-9 text-xs bg-white"
                        />
                      </div>
                      {corrNewRating === 'not_applicable' && (
                        <Input
                          aria-label="Exclusion reason for Not Applicable rating"
                          placeholder="Mandatory justification for Not Applicable..."
                          value={corrExclusionReason}
                          onChange={(e) => setCorrExclusionReason(e.target.value)}
                          className="h-9 text-xs bg-white border-amber-300"
                        />
                      )}
                      <Button size="sm" variant="outline" disabled={saving} onClick={() => handleCorrectRating(selectedObs)}>
                        Apply Audit-Logged Rating Correction (v{(selectedObs.version || 1) + 1})
                      </Button>
                    </div>

                    <div className="p-3.5 rounded-xl border space-y-2">
                      <div className="font-bold">Log Audit-Tracked Amendment / Addendum</div>
                      <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                        <Input aria-label="Amendment reason" placeholder="Reason for addendum" value={amendReason} onChange={(e) => setAmendReason(e.target.value)} className="text-xs" />
                        <Input aria-label="Amendment summary" placeholder="Amendment summary" value={amendSummary} onChange={(e) => setAmendSummary(e.target.value)} className="text-xs" />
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
                <CardTitle className="text-base flex items-center gap-2">
                  <Settings2 className="h-4 w-4" /> School Observation Rubric Configuration
                  {!canManageRubrics && (
                    <Badge variant="secondary" className="text-[10px]" data-testid="rubric-readonly-badge">
                      Read-Only
                    </Badge>
                  )}
                </CardTitle>
                <CardDescription className="text-xs">
                  {canManageRubrics
                    ? 'Customize domain weights (must total 100%). Saving creates a new rubric version while preserving historical observation snapshots untouched.'
                    : 'Read-only view of your school’s active observation rubrics. Only Directors, Administrators, or school-wide authorised academic supervisors may edit or save rubric changes.'}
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
                            disabled={!canManageRubrics}
                            readOnly={!canManageRubrics}
                            onChange={(e) => {
                              if (!canManageRubrics) return;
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
                            disabled={!canManageRubrics}
                            readOnly={!canManageRubrics}
                            onChange={(e) => {
                              if (!canManageRubrics) return;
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
                    {canManageRubrics && (
                      <Button size="sm" disabled={saving} onClick={handleSaveRubric}>Save Versioned Rubric</Button>
                    )}
                  </>
                )}
              </CardContent>
            </Card>
          </TabsContent>
        )}
        {obsScope?.canConfigureSupervision && (
          <TabsContent value="supervision">
            <SupervisionSettings staffList={staffList || []} authFetch={authFetch} />
          </TabsContent>
        )}
      </Tabs>
    </div>
  );
}
