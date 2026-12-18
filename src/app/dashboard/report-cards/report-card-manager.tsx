'use client';

import { useState, useMemo, useRef, useEffect, useCallback } from 'react';
import { QuickGuideButton, QuickGuideInfoButton } from '@/components/quick-guides';
import { useFirestore, useMemoFirebase, useDoc, useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useCurrentSchool } from '@/hooks/use-current-school';
import { logAuditEvent } from '@/lib/audit';
import { stripUndefinedDeep } from '@/lib/firestore-sanitize';
import { collection, query, where, getDocs, getDoc, doc, setDoc, serverTimestamp, updateDoc, Timestamp, writeBatch, documentId, runTransaction } from 'firebase/firestore';
import { useOnceQuery, readOnceCached, peekOnceCache } from '@/lib/firestore-once';
import { attendanceReportFields, schoolDayChecker, summariseAttendance } from '@/lib/attendance-summary';
import { schoolTodayDateStr } from '@/lib/attendance-date';
import { dayKeyOf } from '@/lib/term';
import { format, parseISO, startOfDay, endOfDay } from 'date-fns';
import { buildTermId, currentTermFromProfile } from '@/lib/term';
import { Card, CardHeader, CardTitle, CardContent, CardDescription, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { useToast } from '@/hooks/use-toast';
import { Loader2, Printer, Download, Search, CheckCircle, FileCheck, GraduationCap, Eye, Save, ShieldCheck, AlertCircle, PenTool, Sparkles, BookOpen, User, ChevronRight, FileText, History } from 'lucide-react';
import jsPDF from 'jspdf';
import { createCaptureHost, captureCard, addCanvasToPdf, type CaptureHost, type CapturedCard } from './report-card-pdf';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { MOCK_ACADEMIC_YEARS, MOCK_TERMS } from '@/lib/data';
import { getGradeFromScale, cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { Input } from '@/components/ui/input';
import { ScrollArea } from '@/components/ui/scroll-area';
import {
    AlertDialog,
    AlertDialogAction,
    AlertDialogCancel,
    AlertDialogContent,
    AlertDialogDescription,
    AlertDialogFooter,
    AlertDialogHeader,
    AlertDialogTitle,
    AlertDialogTrigger,
} from "@/components/ui/alert-dialog";
import { Tooltip, TooltipContent, TooltipProvider, TooltipTrigger } from '@/components/ui/tooltip';
import ReportCardTemplate from './components/ReportCardTemplate';
import { HistoricalReportCardView } from './components/HistoricalReportCardView';
import { resolveHeadmasterSignatureUrl } from '@/lib/report-card-signature';
import { ACADEMIC_SNAPSHOT_CALC_VERSION } from '@/lib/academic-source-selection';
import { buildPublishedReportCardRevision } from '@/lib/report-card-revision';
import { rankAcademicStandings, resolveEffectiveRankingPolicy } from '@/lib/academic-ranking';
import {
    buildAcademicPeriodConfigDocId,
    resolveAcademicPeriodConfig,
    canViewArchiveVersionHistory,
    type AcademicPeriodConfigDoc,
    type AcademicRankingPolicy,
} from '@/lib/academic-period-config';
import { notifyParents } from '@/app/actions/notifications';
import { generateReportCommentAction } from '@/app/actions/report-ai';
import { isTermMatch, isYearMatch, academicYearVariants, termVariants } from '@/lib/academic-match';
import { SectionHeroBanner } from '@/components/common/SectionHeroBanner';
import {
    buildAllAcademicSeriesOptions,
    buildReportCardDocId,
    computeBeceAggregate,
    computeUnifiedSubjectScore,
    getReportCardSeriesKey,
    getSeriesGradeFromScore,
    isJhsOrBeceClass,
    matchesReportSeries,
    resolveSeriesWeights,
    sanitizeReportFilenamePart,
    type AcademicSeriesId,
} from '@/lib/academic-series';

async function getBase64ImageFromUrl(imageUrl: string): Promise<string> {
    try {
        const fetchUrl = imageUrl.startsWith('https://firebasestorage.googleapis.com')
            ? `/api/proxy-image?url=${encodeURIComponent(imageUrl)}`
            : imageUrl;

        const res = await fetch(fetchUrl);
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        
        const blob = await res.blob();
        return new Promise((resolve, reject) => {
            const reader = new FileReader();
            reader.onloadend = () => resolve(reader.result as string);
            reader.onerror = reject;
            reader.readAsDataURL(blob);
        });
    } catch (error: any) {
        console.error("❌ getBase64ImageFromUrl failed:", error.message);
        return "";
    }
}

/** Remarks that say the pupil should repeat / is not promoted ("not promoted", "will repeat", "cannot be promoted"). */
function commentsSayRepeat(text: string): boolean {
    return /\brepeat|\b(not|never|cannot|can't|won't|will not)\s+(be\s+)?promot/i.test(text || '');
}
/** Remarks that actually say the pupil is promoted (a "not promoted" remark does NOT count). */
function commentsSayPromoted(text: string): boolean {
    return /promot/i.test(text || '') && !commentsSayRepeat(text);
}

/**
 * Compact student snapshot embedded on report card documents so sensitive/large raw student fields are never duplicated.
 */
function compactStudentForCard(stu: any, fallbackClassId?: string) {
    if (!stu) return null;
    return {
        uid: stu.uid || stu.id || null,
        id: stu.id || stu.uid || null,
        studentId: stu.studentId || stu.admissionNumber || null,
        admissionNumber: stu.admissionNumber || stu.studentId || null,
        firstName: stu.firstName || '',
        lastName: stu.lastName || '',
        middleName: stu.middleName || '',
        gender: stu.gender || stu.sex || null,
        classId: stu.classId || fallbackClassId || null,
        photoURL: stu.photoURL || stu.avatarUrl || null,
    };
}

/**
 * Computes one subject's score for one student for the selected report series using the shared unified scorer
 * (`academic-series.ts`), guaranteeing 100% score parity across Gradebook, Report Cards, Master List, and Ward Grades.
 */
function computeSubjectScore(
    items: any[],
    caWeight: number,
    examWeight: number,
    reportSeries: AcademicSeriesId = 'end_of_term',
    classSubjectItems?: any[]
): { ca: number; exam: number; total: number; rawDisplay?: string; isSingleExamOnly?: boolean } | null {
    return computeUnifiedSubjectScore({
        series: reportSeries,
        studentItems: items,
        classSubjectItems,
        caWeight,
        examWeight,
    });
}

function formatOrdinal(n: number): string {
    const s = ["th", "st", "nd", "rd"];
    const v = n % 100;
    return n + (s[(v - 20) % 10] || s[v] || s[0]);
}

/** All ids a student record may be known by. */
function studentKeysOf(s: any): string[] {
    return [s?.uid, s?.id, s?.studentId].filter(Boolean);
}

/**
 * The students who really belonged to a class in a given year/term: those with a report card for it, or with at
 * least one mark recorded for that class in that period. Pupils who joined the class later (e.g. after promotion)
 * have neither, so they are never counted in a past term's class size or ranking.
 */
function filterToPeriodCohort(list: any[], cardStudentIds: Set<string>, marks: any[] | null | undefined): any[] {
    const markIds = new Set<string>();
    (marks || []).forEach((a: any) => { if (a?.studentId) markIds.add(a.studentId); });
    return list.filter(s => studentKeysOf(s).some(k => cardStudentIds.has(k) || markIds.has(k)));
}

function getPromotedTargetClass(
    currentClassId: string,
    classesList: any[],
    commentsText: string = '',
    student?: any,
    cohortStudents: any[] = []
): any | null {
    if (!classesList || classesList.length === 0) return null;
    const currentClass = classesList.find((c: any) => c.id === currentClassId);

    // 1. Check if comments specifically mention a class name
    const commentsLower = (commentsText || '').toLowerCase();
    if (commentsLower.includes('promot')) {
        for (const c of classesList) {
            if (c.id === currentClassId) continue;
            const cNameLower = (c.name || '').toLowerCase();
            if (commentsLower.includes(cNameLower)) return c;
            
            // Subparts e.g. "BS 3" or "Class 3"
            const parts = cNameLower.split(/[\(\)]/).map((p: string) => p.trim()).filter(Boolean);
            for (const part of parts) {
                if (part.length >= 3 && commentsLower.includes(part)) {
                    return c;
                }
            }
            // Normalized e.g. "bs3", "class3"
            const normCName = cNameLower.replace(/[^a-z0-9]/g, '');
            const normComments = commentsLower.replace(/[^a-z0-9]/g, '');
            if (normCName.length >= 3 && normComments.includes(normCName)) {
                return c;
            }
        }
    }

    // 2. Check if student's current enrollment is in a higher class
    if (student?.classId && student.classId !== currentClassId) {
        const studentClass = classesList.find((c: any) => c.id === student.classId);
        if (studentClass) {
            const sOrder = studentClass.order ?? studentClass.level ?? 0;
            const cOrder = currentClass?.order ?? currentClass?.level ?? 0;
            if (sOrder > cOrder || !currentClass) {
                return studentClass;
            }
        }
    }

    // 3. Check if the cohort has a predominant promoted destination
    if (cohortStudents && cohortStudents.length > 0) {
        const destCounts: Record<string, number> = {};
        cohortStudents.forEach((s: any) => {
            if (s.classId && s.classId !== currentClassId) {
                destCounts[s.classId] = (destCounts[s.classId] || 0) + 1;
            }
        });
        let topDestId = '';
        let topCount = 0;
        Object.entries(destCounts).forEach(([destId, count]) => {
            if (count > topCount) {
                topCount = count;
                topDestId = destId;
            }
        });
        if (topDestId) {
            const topClass = classesList.find((c: any) => c.id === topDestId);
            if (topClass) return topClass;
        }
    }

    // 4. Sequential next class in classes hierarchy
    if (currentClass) {
        if (typeof currentClass.order === 'number' || typeof currentClass.level === 'number') {
            const currentOrder = currentClass.order ?? currentClass.level;
            const nextClass = classesList
                .filter((c: any) => (c.order ?? c.level) > currentOrder)
                .sort((a: any, b: any) => (a.order ?? a.level) - (b.order ?? b.level))[0];
            if (nextClass) return nextClass;
        }

        const numMatch = currentClass.name?.match(/(\d+)/);
        if (numMatch) {
            const nextNum = parseInt(numMatch[1], 10) + 1;
            const nextClass = classesList.find((c: any) => {
                if (c.id === currentClassId) return false;
                const cNumMatch = c.name?.match(/(\d+)/);
                return cNumMatch && parseInt(cNumMatch[1], 10) === nextNum;
            });
            if (nextClass) return nextClass;
        }
    }

    return null;
}


export default function ReportCardManager() {
    const { user } = useUser();
    const { role, profile } = useRole();
    const firestore = useFirestore();
    const { schoolId, loading: schoolLoading } = useCurrentSchool();
    const { toast } = useToast();

    // Selection State
    const [classId, setClassId] = useState('');
    const [term, setTerm] = useState('First Term');
    const [academicYear, setAcademicYear] = useState('2024-2025');
    const [reportSeries, setReportSeries] = useState<AcademicSeriesId>('end_of_term');
    const [selectedStudentId, setSelectedStudentId] = useState<string | null>(null);

    // Pre-select reportSeries and classId when arriving via Gradebook deep-links (?series=mid_term&classId=...)
    useEffect(() => {
        if (typeof window === 'undefined') return;
        const params = new URLSearchParams(window.location.search);
        const sParam = params.get('series');
        const cParam = params.get('classId');
        if (sParam && (sParam === 'end_of_term' || sParam === 'mid_term' || sParam.startsWith('mock_'))) {
            setReportSeries(sParam as AcademicSeriesId);
        }
        if (cParam) {
            setClassId(cParam);
        }
    }, []);

    // Comments State
    const [classTeacherComment, setClassTeacherComment] = useState('');
    const [headmasterComment, setHeadmasterComment] = useState('');
    const [classTeacherNameInput, setClassTeacherNameInput] = useState('');
    const [headmasterNameInput, setHeadmasterNameInput] = useState('');

    // Promotion State
    const [promotionDecision, setPromotionDecision] = useState<'Promoted' | 'Repeated' | 'Graduated' | ''>('');
    const [promotedToClassId, setPromotedToClassId] = useState<string>('');

    const [isGenerating, setIsGenerating] = useState(false);
    const [isCompilingAll, setIsCompilingAll] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [isPublishing, setIsPublishing] = useState(false);

    // ACAD-13: Lightweight Authorised Version History & Preserved Archive Retrieval modal state
    const [isVersionHistoryOpen, setIsVersionHistoryOpen] = useState(false);
    const [versionHistoryStatus, setVersionHistoryStatus] = useState<'idle' | 'loading' | 'success' | 'permission_denied' | 'error'>('idle');
    const [versionHistoryError, setVersionHistoryError] = useState<string | null>(null);
    const [cardRevisions, setCardRevisions] = useState<any[]>([]);
    const [preservedArchives, setPreservedArchives] = useState<any[]>([]);
    const [selectedHistoricalVersion, setSelectedHistoricalVersion] = useState<any | null>(null);

    const loadVersionHistory = async () => {
        if (!firestore || !schoolId || !selectedStudentId) return;
        setVersionHistoryStatus('loading');
        setVersionHistoryError(null);
        try {
            const cardId = processedReport?.id;
            const [revSnap, archSnap] = await Promise.all([
                cardId
                    // The rules authorise this list by revision.schoolId, so the query MUST carry that constraint (an unconstrained
                    // list is rejected even for a Director and Version History would always report Access Denied).
                    ? getDocs(query(collection(firestore, 'report-cards', cardId, 'revisions'), where('schoolId', '==', schoolId)))
                    : Promise.resolve(null),
                getDocs(
                    query(
                        collection(firestore, 'term_report_cards_archive'),
                        where('schoolId', '==', schoolId),
                        where('studentId', '==', selectedStudentId)
                    )
                ),
            ]);
            setCardRevisions(
                (revSnap?.docs || [])
                    .map(d => ({ id: d.id, ...d.data() }))
                    .sort((a: any, b: any) => Number(b.revisionNumber || 0) - Number(a.revisionNumber || 0))
            );
            setPreservedArchives(
                (archSnap?.docs || []).map(d => ({ id: d.id, ...d.data() }))
            );
            setVersionHistoryStatus('success');
        } catch (err: any) {
            const code = String(err?.code || '').toLowerCase();
            if (code.includes('permission-denied') || code.includes('unauthenticated')) {
                setVersionHistoryStatus('permission_denied');
                setVersionHistoryError('Permission denied: your account does not have authorised school-manager access to retrieve preserved official archives.');
            } else {
                setVersionHistoryStatus('error');
                setVersionHistoryError(err?.message || 'Temporary retrieval failure while loading preserved official archives. Please retry.');
            }
        }
    };
    const [isBulkPublishing, setIsBulkPublishing] = useState(false);
    const [isExporting, setIsExporting] = useState(false);
    const [isPrintingAll, setIsPrintingAll] = useState(false);
    const [exportProgress, setExportProgress] = useState(0);
    const [batchLogoBase64, setBatchLogoBase64] = useState('');
    const [batchHeadmasterSigBase64, setBatchHeadmasterSigBase64] = useState('');
    const [batchTeacherSigBase64, setBatchTeacherSigBase64] = useState('');
    const [isGeneratingTeacherComment, setIsGeneratingTeacherComment] = useState(false);
    const [isGeneratingHeadmasterComment, setIsGeneratingHeadmasterComment] = useState(false);
    const [processedReport, setProcessedReport] = useState<any>(null);
    
    const printRef = useRef<HTMLDivElement>(null);

    const isAdminOrDirector = [
        'administrator',
        'director',
        'admin',
        'principal',
        'headmaster',
        'headmistress',
        'head teacher',
        'registrar',
        'admissions',
        'owner',
    ].includes(role?.toLowerCase() || '');
    const isTeacher = role?.toLowerCase() === 'teacher';
    // ACAD-13: the Version History / preserved archive UI is offered ONLY to the roles the Firestore rules allow to read them.
    const canViewVersionHistory = canViewArchiveVersionHistory(role);

    // Data Fetching
    // READ COST: everything below is read ONCE per browser session (no live listeners). Switching students,
    // classes and terms back and forth, or re-opening the page, costs no further reads.
    const readAll = useCallback(async (q: any) => {
        const snap = await getDocs(q);
        return snap.docs.map((d: any) => ({ ...(d.data() as any), id: d.id }));
    }, []);
    const { data: classes, isLoading: isLoadingClasses } = useOnceQuery<any>(
        (firestore && user && schoolId) ? `rc:classes:${schoolId}` : null,
        () => readAll(query(collection(firestore!, 'classes'), where('schoolId', '==', schoolId)))
    );
    // Only a teacher needs timetable slots, and only their own.
    const { data: timetable } = useOnceQuery<any>(
        (firestore && schoolId && user?.uid && role?.toLowerCase() === 'teacher') ? `rc:timetable:${schoolId}:${user.uid}` : null,
        () => readAll(query(collection(firestore!, 'timetables'), where('schoolId', '==', schoolId), where('teacherId', '==', user!.uid)))
    );
    const { data: subjects } = useOnceQuery<any>(
        (firestore && schoolId) ? `rc:subjects:${schoolId}` : null,
        () => readAll(query(collection(firestore!, 'subjects'), where('schoolId', '==', schoolId)))
    );

    const visibleClasses = useMemo(() => {
        if (!classes) return [];
        if (role?.toLowerCase() !== 'teacher') return classes;

        const isClassTeacher = (c: any) => 
            c.teacherId === user?.uid || 
            (Array.isArray(c.teacherIds) && c.teacherIds.includes(user?.uid));

        const timetableClassIds = timetable
            ?.filter((t: any) => t.teacherId === user?.uid)
            .map((t: any) => t.classId) || [];

        const teacherSubjects = subjects?.filter((s: any) => 
            Array.isArray(s.teacherIds) && s.teacherIds.includes(user?.uid)
        ) || [];

        let teachesAllCohorts = false;
        const subjectClassIds: string[] = [];

        teacherSubjects.forEach((s: any) => {
            if (Array.isArray(s.targetClasses) && s.targetClasses.length > 0) {
                s.targetClasses.forEach((cid: string) => {
                    if (cid && !subjectClassIds.includes(cid)) {
                        subjectClassIds.push(cid);
                    }
                });
            } else {
                teachesAllCohorts = true;
            }
        });

        return classes.filter((c: any) => 
            isClassTeacher(c) || 
            timetableClassIds.includes(c.id) || 
            teachesAllCohorts || 
            subjectClassIds.includes(c.id) ||
            subjectClassIds.some((cid: string) => cid.toLowerCase() === (c.name || '').toLowerCase())
        );
    }, [classes, subjects, timetable, role, user?.uid]);

    // Class access guard
    useEffect(() => {
        if (classId && !isLoadingClasses) {
            if (role?.toLowerCase() === 'teacher') {
                const isAuthorized = visibleClasses.some((c: any) => c.id === classId);
                if (!isAuthorized) {
                    toast({
                        variant: 'destructive',
                        title: 'Access Restricted',
                        description: 'You do not have access to this class report cards.'
                    });
                    setClassId(visibleClasses[0]?.id || '');
                    setSelectedStudentId(null);
                    setProcessedReport(null);
                }
            }
        }
    }, [classId, role, visibleClasses, isLoadingClasses, toast]);

    const { data: students } = useOnceQuery<any>(
        (firestore && schoolId && classId) ? `rc:students:${schoolId}:${classId}` : null,
        () => readAll(query(collection(firestore!, 'students'), where('schoolId', '==', schoolId), where('classId', '==', classId)))
    );
    // (The whole school's student list is no longer read here — it cost one read per student in the school every
    // time this page opened. Students who have since left this class are fetched individually further down.)

// subjects fetched above
    
    const { data: schoolProfile, isLoading: profileLoading } = useDoc<any>(useMemoFirebase(() =>  
        (firestore && schoolId) ? doc(firestore, 'schoolSettings', schoolId) : null, 
    [firestore, schoolId]));

    const CA_WEIGHT = schoolProfile?.caWeight ?? 30;
    const EXAM_WEIGHT = schoolProfile?.examWeight ?? 70;

    const areDatesMissing = !schoolProfile?.termStartDate || !schoolProfile?.termEndDate;

    // Attendance must be counted between the dates of the term being reported, not the school's current term.
    // Past terms' dates are kept by the term rollover in schoolSettings/{schoolId}/terms/{termId}.
    const selectedTermId = useMemo(() => buildTermId(academicYear, term), [academicYear, term]);
    const isSelectedCurrentTerm = useMemo(() => {
        const currentId = currentTermFromProfile(schoolProfile)?.termId;
        return !selectedTermId || !currentId || currentId === selectedTermId;
    }, [schoolProfile, selectedTermId]);
    /**
     * Attendance measures under the school's reporting policy (src/lib/attendance-summary.ts): only school days
     * of the term up to today count, unrecorded days are not absences, and an incomplete record is provisional.
     */
    const loadAttendanceCalendar = async () => readOnceCached<any>(`rc:attcal:${schoolId}`, async () => {
            const [holidays, days] = await Promise.all([
                getDocs(query(collection(firestore!, 'school_calendar'), where('schoolId', '==', schoolId), where('type', '==', 'Holiday'))).catch(() => null),
                getDocs(query(collection(firestore!, 'schoolCalendarDays'), where('schoolId', '==', schoolId))).catch(() => null),
            ]);
            const dayRecords: Record<string, any> = {};
            (days?.docs || []).forEach(d => { const r: any = d.data(); if (r?.dateStr) dayRecords[r.dateStr] = r; });
            return [{ legacyHolidays: (holidays?.docs || []).map(d => dayKeyOf((d.data() as any).date)).filter(Boolean), dayRecords }];
        }, { ttlMs: 10 * 60 * 1000 }).then(r => r[0]);
    const attendanceFieldsWith = (facts: any, records: any[], studentKeys: string[], termDates: { start: Date; end: Date }, classId: string) => {
        const fromDate = format(termDates.start, 'yyyy-MM-dd');
        const toDate = format(termDates.end, 'yyyy-MM-dd');
        const isSchoolDay = schoolDayChecker({ termStartDate: fromDate, termEndDate: toDate, schoolWeekDays: schoolProfile?.schoolWeekDays, ...facts }, classId);
        return attendanceReportFields(summariseAttendance({ records, studentKeys, fromDate, toDate, today: schoolTodayDateStr(), isSchoolDay }));
    };
    const attendanceMeasuresFor = async (records: any[], studentKeys: string[], termDates: { start: Date; end: Date }, classId: string) =>
        attendanceFieldsWith(await loadAttendanceCalendar(), records, studentKeys, termDates, classId);

    const resolveTermDates = async (): Promise<{ start: Date; end: Date } | null> => {
        const toDate = (v: any): Date | null => {
            if (!v) return null;
            const d = typeof v === 'string' ? parseISO(v) : (typeof v.toDate === 'function' ? v.toDate() : new Date(v));
            return isNaN(d.getTime()) ? null : d;
        };
        let rawStart: any = null;
        let rawEnd: any = null;
        if (isSelectedCurrentTerm) {
            rawStart = schoolProfile?.termStartDate;
            rawEnd = schoolProfile?.termEndDate;
        } else if (firestore && schoolId) {
            const [hist] = await readOnceCached(`rc:termdates:${schoolId}:${selectedTermId}`, async () => {
                try {
                    const d = await getDoc(doc(firestore, 'schoolSettings', schoolId, 'terms', selectedTermId));
                    return [d.exists() ? (d.data() as any) : {}];
                } catch (err) {
                    console.warn('Report cards: could not read the saved dates of the selected term', err);
                    return [{}];
                }
            }, { ttlMs: 10 * 60 * 1000 });
            rawStart = hist?.startDate;
            rawEnd = hist?.endDate;
        }
        const start = toDate(rawStart);
        const end = toDate(rawEnd);
        return start && end ? { start, end } : null;
    };
    const warnPastTermDatesUnknown = () => toast({
        title: 'Attendance dates not saved for this term',
        description: `The start and end dates of ${term} ${academicYear} were not recorded, so attendance is kept from earlier report cards where available and otherwise shown as "Not recorded".`,
    });

    useEffect(() => {
        if (schoolProfile) {
            const savedYear = schoolProfile.academicYear || schoolProfile.activeAcademicYear;
            const savedTerm = schoolProfile.term || schoolProfile.activeTerm || schoolProfile.currentTerm;
            if (savedYear) setAcademicYear(savedYear);
            if (savedTerm) setTerm(savedTerm);
        }
    }, [schoolProfile]);

    // Report cards of this class for the selected ACADEMIC YEAR only (was: every report card the class ever had,
    // read live and growing every term). Each record remembers which collection it came from.
    const rcYearVariants = useMemo(() => academicYearVariants(academicYear), [academicYear]);
    const readReportCards = useCallback(async (col: string) => {
        const base = [where('schoolId', '==', schoolId), where('classId', '==', classId)];
        let rows: any[];
        try {
            rows = rcYearVariants.length > 0
                ? await readAll(query(collection(firestore!, col), ...base, where('academicYear', 'in', rcYearVariants)))
                : await readAll(query(collection(firestore!, col), ...base));
        } catch (err: any) {
            if (err?.code === 'permission-denied') throw err;
            console.warn(`Report cards: year-filtered read of ${col} failed, reading all of this class instead.`, err);
            rows = await readAll(query(collection(firestore!, col), ...base));
        }
        return rows.map(r => ({ ...r, _col: col }));
    }, [firestore, schoolId, classId, rcYearVariants, readAll]);
    const rcKeyBase = (firestore && schoolId && classId && !profileLoading) ? `${schoolId}:${classId}:${rcYearVariants.join('|')}` : null;
    const { data: rawReportCards, setData: setReportCardsCache } = useOnceQuery<any>(
        rcKeyBase ? `rc:cards:${rcKeyBase}` : null,
        () => readReportCards('report-cards')
    );
    const { data: rawTermReportCards } = useOnceQuery<any>(
        rcKeyBase ? `rc:termcards:${rcKeyBase}` : null,
        () => readReportCards('term_report_cards')
    );

    /** Keep the loaded report cards in step with what this page just saved (no re-read). */
    const upsertLocalReportCards = useCallback((updates: Array<{ id: string; data: any }>) => {
        setReportCardsCache((prev: any[]) => {
            const map = new Map<string, any>((prev || []).map((r: any) => [r.id, r]));
            updates.forEach(({ id, data }) => map.set(id, { ...(map.get(id) || {}), ...data, id, _col: 'report-cards' }));
            return Array.from(map.values());
        });
    }, [setReportCardsCache]);

    const selectedClassObj = useMemo(() => classes?.find((c: any) => c.id === classId), [classes, classId]);

    // Fetch class marks once for the selected class/year/term (shared with generateReport & handleCompileAllClassDrafts via same cache key)
    // so custom Mock series saved directly on assessments are discovered immediately in the series selector!
    const fetchClassTermAssessments = useCallback(async () => {
        if (!firestore || !schoolId || !classId || !academicYear || !term) return [];
        const tv = termVariants(term);
        const maxYv = Math.max(1, Math.floor(30 / Math.max(1, tv.length)));
        const allYv = academicYearVariants(academicYear);
        const base = [where('schoolId', '==', schoolId), where('classId', '==', classId)];
        try {
            if (allYv.length > 0 && tv.length > 0) {
                const chunks: string[][] = [];
                for (let i = 0; i < allYv.length; i += maxYv) {
                    chunks.push(allYv.slice(i, i + maxYv));
                }
                const results = await Promise.all(
                    chunks.map(yvChunk => readAll(query(collection(firestore, 'assessments'), ...base, where('academicYear', 'in', yvChunk), where('term', 'in', tv))))
                );
                const byId = new Map<string, any>();
                results.flat().forEach((r: any) => byId.set(r.id, r));
                return Array.from(byId.values());
            }
        } catch (err: any) {
            if (err?.code === 'permission-denied') throw err;
            console.warn('Report cards: flexible marks query failed, using exact year/term.', err);
        }
        return readAll(query(collection(firestore, 'assessments'), ...base, where('academicYear', '==', academicYear), where('term', '==', term)));
    }, [firestore, schoolId, classId, academicYear, term, readAll]);

    // Task 4: Do NOT eagerly load class marks on class selection just to discover custom mock series!
    // Custom mocks are discovered from `classDoc.customMockSeries`, `schoolSettings.customMockSeries`, and existing
    // report cards (zero assessment reads until Generate / Compile All is pressed).
    const marksCacheKey = (firestore && schoolId && classId && academicYear && term && !profileLoading)
        ? `rc:marks:${schoolId}:${classId}:${academicYear}:${term}`
        : null;
    const [compiledClassMarks, setCompiledClassMarks] = useState<any[] | null>(null);
    useEffect(() => {
        setCompiledClassMarks(marksCacheKey ? peekOnceCache(marksCacheKey) : null);
    }, [marksCacheKey]);

    const availableSeriesOptions = useMemo(() => {
        return buildAllAcademicSeriesOptions({
            assessments: compiledClassMarks,
            classDoc: selectedClassObj,
            schoolSettings: schoolProfile,
            reportCards: [...(rawReportCards || []), ...(rawTermReportCards || [])],
        });
    }, [compiledClassMarks, selectedClassObj, schoolProfile, rawReportCards, rawTermReportCards]);

    const activeSeriesOption = useMemo(() => {
        return availableSeriesOptions.find(opt => opt.id === reportSeries) || availableSeriesOptions[0];
    }, [availableSeriesOptions, reportSeries]);

    const isMockSeries = reportSeries.startsWith('mock_');
    const isMidTermSeries = reportSeries === 'mid_term';
    const isSingleExamSeries = isMockSeries || isMidTermSeries;

    const classReportCards = useMemo(() => {
        const combined = [...(rawReportCards || []), ...(rawTermReportCards || [])];
        const filtered = combined.filter(r => {
            const rYear = r.academicYear || r.academicYearId || r.year;
            const rTerm = r.term || r.termId || r.semester;
            const yearMatches = !academicYear || !rYear || isYearMatch(rYear, academicYear);
            const termMatches = !term || !rTerm || isTermMatch(rTerm, term);
            const seriesMatches = matchesReportSeries(r, reportSeries);
            return yearMatches && termMatches && seriesMatches;
        });

        // Deduplicate so each student only has ONE report card per series (preferring 'Published' or latest updatedAt)
        const reportMap = new Map<string, any>();
        filtered.forEach(r => {
            const studentKey = r.studentId || r.student?.uid || r.student?.id || r.id;
            if (!reportMap.has(studentKey)) {
                reportMap.set(studentKey, r);
            } else {
                const existing = reportMap.get(studentKey);
                if (r.status === 'Published' && existing.status !== 'Published') {
                    reportMap.set(studentKey, r);
                } else if (r.updatedAt && existing.updatedAt && r.updatedAt > existing.updatedAt) {
                    reportMap.set(studentKey, r);
                }
            }
        });

        return Array.from(reportMap.values());
    }, [rawReportCards, rawTermReportCards, academicYear, term, reportSeries]);

    // Students who have a report card for this class/term but are no longer in it (e.g. promoted): fetch just
    // those few by id (one read each, once) so their CURRENT class is known.
    const missingReportStudentIds = useMemo(() => {
        const inClass = new Set<string>();
        (students || []).forEach((s: any) => { [s.uid, s.id, s.studentId].forEach(k => k && inClass.add(k)); });
        const ids = new Set<string>();
        classReportCards.forEach((rc: any) => {
            const stuId = rc.studentId || rc.student?.uid || rc.student?.id;
            if (stuId && !inClass.has(stuId)) ids.add(stuId);
        });
        return Array.from(ids).sort();
    }, [students, classReportCards]);
    const { data: formerStudents } = useOnceQuery<any>(
        (firestore && schoolId && students && missingReportStudentIds.length > 0) ? `rc:former:${schoolId}:${missingReportStudentIds.join(',')}` : null,
        async () => {
            const out: any[] = [];
            for (let i = 0; i < missingReportStudentIds.length; i += 30) {
                const chunk = missingReportStudentIds.slice(i, i + 30);
                try {
                    out.push(...await readAll(query(collection(firestore!, 'students'), where('schoolId', '==', schoolId), where(documentId(), 'in', chunk))));
                } catch (err) {
                    console.warn('Report cards: could not look up former class members', err);
                }
            }
            return out;
        }
    );

    const activeStudents = useMemo(() => {
        const sourceStudents = [...(students || []), ...(formerStudents || [])];
        if (sourceStudents.length === 0) return [];

        // 1. Students currently assigned to this class
        const currentInClass = sourceStudents.filter((s: any) => {
            const matchesClass = s.classId === classId;
            const status = s.enrollmentStatus || s.status;
            const isInactive = status === 'Inactive' || status === 'Withdrawn' || status === 'Graduated' || s.isInactive === true || s.active === false;
            return matchesClass && !isInactive;
        });

        const studentMap = new Map<string, any>();
        currentInClass.forEach(s => {
            const key = s.uid || s.id || s.studentId;
            if (key) studentMap.set(key, s);
        });

        // 2. Add students who have recorded report cards for this class & period (e.g. promoted students)
        if (classReportCards && classReportCards.length > 0) {
            classReportCards.forEach((rc: any) => {
                const stuId = rc.studentId || rc.student?.uid || rc.student?.id;
                if (stuId && !studentMap.has(stuId)) {
                    const found = sourceStudents.find((s: any) => 
                        s.uid === stuId || s.id === stuId || s.studentId === stuId
                    );
                    if (found) {
                        studentMap.set(stuId, found);
                    } else if (rc.student) {
                        studentMap.set(stuId, {
                            ...rc.student,
                            uid: rc.student.uid || stuId,
                            id: rc.student.id || stuId
                        });
                    }
                }
            });
        }

        const list = Array.from(studentMap.values());
        list.sort((a, b) => (a.firstName || '').localeCompare(b.firstName || ''));
        return list;
    }, [formerStudents, students, classId, classReportCards]);

    const targetStudent = useMemo(() => {
        if (!selectedStudentId || !activeStudents) return null;
        return activeStudents.find((s: any) => s.uid === selectedStudentId || s.id === selectedStudentId || s.studentId === selectedStudentId) || null;
    }, [selectedStudentId, activeStudents]);

    const isHistoricalCohort = useMemo(() => {
        if (!schoolProfile) return false;
        const currentActiveYear = schoolProfile.academicYear || schoolProfile.activeAcademicYear;
        const currentActiveTerm = schoolProfile.term || schoolProfile.activeTerm || schoolProfile.currentTerm;
        const yearDiff = academicYear && currentActiveYear && !isYearMatch(academicYear, currentActiveYear);
        const termDiff = term && currentActiveTerm && !isTermMatch(term, currentActiveTerm);
        const hasPromoted = activeStudents.some((s: any) => s.classId && s.classId !== classId);
        return Boolean(yearDiff || termDiff || hasPromoted);
    }, [schoolProfile, academicYear, term, activeStudents, classId]);

    const historicalCohortInfo = useMemo(() => {
        if (!isHistoricalCohort) return null;
        const currentClassName = classes?.find((c: any) => c.id === classId)?.name || 'Class';
        const promotedStudents = activeStudents.filter((s: any) => s.classId && s.classId !== classId);
        const promotedClassNames = Array.from(new Set(promotedStudents.map((s: any) => classes?.find((c: any) => c.id === s.classId)?.name).filter(Boolean)));
        const targetPromotedClassText = promotedClassNames.length > 0 ? promotedClassNames.join(', ') : '';
        
        return {
            currentClassName,
            promotedClassText: targetPromotedClassText,
            label: `Historical Cohort: Showing ${academicYear || ''} ${currentClassName} records${targetPromotedClassText ? ` for currently promoted ${targetPromotedClassText} students` : ''}`
        };
    }, [isHistoricalCohort, classes, classId, activeStudents, academicYear]);

    const reportCardStudentIds = useMemo(() => {
        const ids = new Set<string>();
        classReportCards.forEach((rc: any) => {
            const id = rc.studentId || rc.student?.uid || rc.student?.id;
            if (id) ids.add(id);
        });
        return ids;
    }, [classReportCards]);

    // Students of this class FOR THE SELECTED PERIOD. For a past term (or once pupils have been promoted out),
    // pupils who are in the class today but were not in it then must not appear, be compiled or be counted.
    const periodStudents = useMemo(() => {
        if (!isHistoricalCohort) return activeStudents;
        return filterToPeriodCohort(activeStudents, reportCardStudentIds, compiledClassMarks);
    }, [isHistoricalCohort, activeStudents, reportCardStudentIds, compiledClassMarks]);

    // For a past period the marks decide who was in the class, so load them (one cached query) instead of
    // waiting for Generate / Compile. Until they arrive only pupils with a report card for the period are shown.
    useEffect(() => {
        if (!isHistoricalCohort || compiledClassMarks || !marksCacheKey) return;
        let cancelled = false;
        readOnceCached(marksCacheKey, fetchClassTermAssessments, { ttlMs: 5 * 60 * 1000 })
            .then((marks: any[]) => { if (!cancelled) setCompiledClassMarks(marks); })
            .catch((err: any) => console.warn('Report cards: could not load marks for the selected period', err));
        return () => { cancelled = true; };
    }, [isHistoricalCohort, compiledClassMarks, marksCacheKey, fetchClassTermAssessments]);

    // Class size used for "Class position: Nth of <size>": only pupils who were ranked for this period.
    const classRollCount = useMemo(() => {
        if (compiledClassMarks) return filterToPeriodCohort(activeStudents, reportCardStudentIds, compiledClassMarks).length;
        return periodStudents.length;
    }, [compiledClassMarks, activeStudents, reportCardStudentIds, periodStudents]);

    const classSummary = useMemo(() => {
        if (!periodStudents || !classReportCards) return null;
        
        const drafts: any[] = [];
        const published: any[] = [];
        const missing: any[] = [];
        
        periodStudents.forEach((student: any) => {
            const stuId = student.uid || student.id || student.studentId;
            const report = classReportCards.find((r: any) => 
                (student.uid && r.studentId === student.uid) ||
                (student.id && r.studentId === student.id) ||
                (student.studentId && r.studentId === student.studentId) ||
                (stuId && r.studentId === stuId)
            );
            if (!report) {
                missing.push(student);
            } else if (report.status === 'Published') {
                published.push({ student, report });
            } else {
                drafts.push({ student, report });
            }
        });
        
        return { drafts, published, missing };
    }, [periodStudents, classReportCards]);

    // Track which (student, year, term, series) selection has already been initialized so background
    // loads (e.g. formerStudents) never wipe an unsaved compiled preview or typed remarks.
    const loadedSelectionKeyRef = useRef<string>('');

    useEffect(() => {
        if (!selectedStudentId || !academicYear || !term || !firestore || !schoolId) {
            loadedSelectionKeyRef.current = '';
            setClassTeacherComment('');
            setHeadmasterComment('');
            setClassTeacherNameInput('');
            setHeadmasterNameInput(schoolProfile?.headmasterName || '');
            setPromotionDecision('');
            setPromotedToClassId('');
            return;
        }
        // The class's report cards for this year are already loaded — look the student's up there (no reads).
        if (rawReportCards === null || rawTermReportCards === null) return;

        const selectionKey = `${classId}|${selectedStudentId}|${academicYear}|${term}|${reportSeries}`;
        const selectionChanged = loadedSelectionKeyRef.current !== selectionKey;
        const reportId = buildReportCardDocId(selectedStudentId, academicYear, term, reportSeries);

        const fetchExisting = async () => {
            const found = [...(rawReportCards || []), ...(rawTermReportCards || [])].find((r: any) => r.id === reportId)
                || classReportCards.find((r: any) => r.studentId === selectedStudentId);
            const snap = { exists: () => !!found, data: () => (found || {}) as any };

            const currentClassName = classes?.find((c: any) => c.id === classId)?.name || '';
            const cohortRoll = classRollCount || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0);
            const stu = activeStudents.find((s: any) => s.uid === selectedStudentId || s.id === selectedStudentId || s.studentId === selectedStudentId);

            const targetPromotedClass = getPromotedTargetClass(
                classId,
                classes || [],
                snap.exists() ? `${snap.data().headmasterComment || ''} ${snap.data().classTeacherComment || ''}` : '',
                stu,
                activeStudents
            );

            if (snap.exists()) {
                const data = snap.data();
                // Only hydrate text inputs when switching selection (never clobber active typing!)
                if (selectionChanged) {
                    setClassTeacherComment(data.classTeacherComment || '');
                    setHeadmasterComment(data.headmasterComment || '');
                    const savedTeacherName = String(data.classTeacherName || '').trim();
                    setClassTeacherNameInput(/^class\s+teacher$/i.test(savedTeacherName) ? '' : savedTeacherName);
                    const savedHeadName = String(data.headmasterName || schoolProfile?.headmasterName || '').trim();
                    setHeadmasterNameInput(/^(head\s+of\s+school|headmaster|headmistress|headmaster\s*\/\s*headmistress)$/i.test(savedHeadName) ? '' : savedHeadName);
                }

                let decision = data.promotionDecision || '';
                let targetPromotedId = data.promotedToClassId || '';

                const isPromoTerm = isTermMatch(term, 'Third Term') || isTermMatch(term, '3') || isHistoricalCohort;
                const allComments = `${data.headmasterComment || ''} ${data.classTeacherComment || ''}`;
                const commentsIndicatePromo = commentsSayPromoted(allComments);
                if (!decision || decision === '') {
                    if ((isPromoTerm && !commentsSayRepeat(allComments)) || commentsIndicatePromo) {
                        decision = 'Promoted';
                        targetPromotedId = targetPromotedClass?.id || stu?.classId || '';
                    } else if (stu?.enrollmentStatus === 'Graduated') {
                        decision = 'Graduated';
                    }
                } else if (decision === 'Promoted' && (!targetPromotedId || targetPromotedId === classId)) {
                    targetPromotedId = targetPromotedClass?.id || stu?.classId || '';
                }

                if (selectionChanged) {
                    setPromotionDecision(decision);
                    setPromotedToClassId(targetPromotedId);
                }

                setProcessedReport((prev: any) => {
                    // If user already freshly re-compiled an unsaved preview for this exact selection, keep its rows!
                    if (!selectionChanged && prev && prev.studentId === selectedStudentId && getReportCardSeriesKey(prev) === reportSeries && prev._unsavedCompile) {
                        return prev;
                    }
                    return {
                        ...data,
                        className: currentClassName || data.className,
                        totalStudents: cohortRoll > 0 ? cohortRoll : (data.totalStudents || 0),
                        totalClassStudents: cohortRoll > 0 ? cohortRoll : (data.totalStudents || 0),
                        cohortTotal: cohortRoll > 0 ? cohortRoll : (data.totalStudents || 0),
                        promotionDecision: decision,
                        promotedToClassId: targetPromotedId,
                        promotedToClassName: decision === 'Promoted'
                            ? (classes?.find((c: any) => c.id === targetPromotedId)?.name || targetPromotedClass?.name || 'Next Class')
                            : (decision === 'Repeated' ? (currentClassName || data.className) : (decision === 'Graduated' ? 'Graduated' : ''))
                    };
                });
                loadedSelectionKeyRef.current = selectionKey;
            } else if (selectionChanged) {
                setProcessedReport(null);
                setClassTeacherComment('');
                setHeadmasterComment('');
                setClassTeacherNameInput('');
                setHeadmasterNameInput(String(schoolProfile?.headmasterName || '').trim());

                const isPromoTerm = !isSingleExamSeries && (isTermMatch(term, 'Third Term') || isTermMatch(term, '3') || isHistoricalCohort);
                let decision: any = '';
                let targetPromotedId = '';
                if (isPromoTerm) {
                    decision = 'Promoted';
                    targetPromotedId = targetPromotedClass?.id || (stu?.classId !== classId ? stu?.classId : '') || '';
                } else if (!isSingleExamSeries && stu?.enrollmentStatus === 'Graduated') {
                    decision = 'Graduated';
                }
                setPromotionDecision(decision);
                setPromotedToClassId(targetPromotedId);
                loadedSelectionKeyRef.current = selectionKey;
            }
        };
        fetchExisting();
    }, [selectedStudentId, academicYear, term, reportSeries, isSingleExamSeries, firestore, schoolId, classId, classes, activeStudents, classSummary, classRollCount, isHistoricalCohort, rawReportCards, rawTermReportCards, classReportCards]);

    // Auto-populate promotion decision for historical or third-term reports reactively
    useEffect(() => {
        if (!classId || !classes || classes.length === 0) return;
        const isPromoTerm = isTermMatch(term, 'Third Term') || isTermMatch(term, '3') || isHistoricalCohort;
        const allComments = `${headmasterComment || ''} ${classTeacherComment || ''}`;
        const commentsIndicatePromo = commentsSayPromoted(allComments);
        if (!promotionDecision) {
            if ((isPromoTerm && !commentsSayRepeat(allComments)) || commentsIndicatePromo) {
                const targetPromoted = getPromotedTargetClass(classId, classes, allComments, targetStudent, activeStudents);
                if (targetPromoted) {
                    setPromotionDecision('Promoted');
                    setPromotedToClassId(targetPromoted.id);
                }
            }
        } else if (promotionDecision === 'Promoted' && (!promotedToClassId || promotedToClassId === classId)) {
            const targetPromoted = getPromotedTargetClass(classId, classes, allComments, targetStudent, activeStudents);
            if (targetPromoted) {
                setPromotedToClassId(targetPromoted.id);
            }
        }
    }, [classId, classes, term, isHistoricalCohort, headmasterComment, classTeacherComment, promotionDecision, promotedToClassId, targetStudent, activeStudents]);

    const generateReport = async () => {
        if (!firestore || !schoolId || !classId || !selectedStudentId || !schoolProfile) return;
        
        if (isSelectedCurrentTerm && areDatesMissing && !isSingleExamSeries) {
            toast({ variant: 'destructive', title: "Dates Not Configured", description: "Term start and end dates must be set under Settings to calculate attendance." });
            return;
        }

        setIsGenerating(true);
        setProcessedReport(null);

        try {
            const targetClass = classes?.find((c: any) => c.id === classId);
            // ACAD-03: Load period configuration when compiling so historical terms honour locked weights/policies.
            let periodConfigDoc: AcademicPeriodConfigDoc | null = null;
            const periodConfigId = buildAcademicPeriodConfigDocId(schoolId, academicYear, term);
            if (periodConfigId) {
                try {
                    const pSnap = await getDoc(doc(firestore, 'academicPeriodConfigs', periodConfigId));
                    if (pSnap.exists()) {
                        periodConfigDoc = pSnap.data() as AcademicPeriodConfigDoc;
                    }
                } catch {
                    // fall back cleanly to embedded/live resolution
                }
            }
            const resolvedPeriodCfg = resolveAcademicPeriodConfig({
                schoolId,
                academicYear,
                term,
                series: reportSeries,
                periodConfig: periodConfigDoc,
                schoolSettings: schoolProfile,
                classDoc: targetClass,
                isCurrentSession: isSelectedCurrentTerm,
            });
            const seriesWeights = resolveSeriesWeights({
                series: reportSeries,
                classDoc: targetClass,
                schoolSettings: schoolProfile,
            });
            const currentCaWeight = (!isSelectedCurrentTerm && (resolvedPeriodCfg.resolvedFrom === 'period_config' || isMockSeries))
                ? resolvedPeriodCfg.caWeight
                : seriesWeights.caWeight;
            const currentExamWeight = (!isSelectedCurrentTerm && (resolvedPeriodCfg.resolvedFrom === 'period_config' || isMockSeries))
                ? resolvedPeriodCfg.examWeight
                : seriesWeights.examWeight;
            const currentClassName = targetClass?.name || '';
            const usesBeceGrading = isMockSeries && isJhsOrBeceClass(currentClassName);

            // 1. This class's marks for the term — read ONCE per class/term per session when Compile/Generate is pressed
            const allAssessments: any[] = await readOnceCached(
                `rc:marks:${schoolId}:${classId}:${academicYear}:${term}`,
                fetchClassTermAssessments,
                { ttlMs: 5 * 60 * 1000 }
            );
            setCompiledClassMarks(allAssessments);
            const rankPool = filterToPeriodCohort(activeStudents, reportCardStudentIds, allAssessments);

            // 2. Attendance Date Calculation (optional on Mock / Mid-Term if dates aren't configured yet)
            let totalClassDays = 0;
            let studentPresentDays = 0;
            let attendanceFields: Record<string, any> = {};
            const termDates = await resolveTermDates();
            if (termDates) {
                const tStartDate = termDates.start;
                const tEndDate = termDates.end;

                const allAttRecords: any[] = await readOnceCached(
                    `rc:att:${schoolId}:${classId}:${tStartDate.toISOString().slice(0, 10)}:${tEndDate.toISOString().slice(0, 10)}`,
                    () => readAll(query(
                        collection(firestore, 'attendance'),
                        where('schoolId', '==', schoolId),
                        where('classId', '==', classId),
                        where('date', '>=', Timestamp.fromDate(startOfDay(tStartDate))),
                        where('date', '<=', Timestamp.fromDate(endOfDay(tEndDate)))
                    )),
                    { ttlMs: 5 * 60 * 1000 }
                );

                const selStu: any = (activeStudents || []).find((st: any) => (st.uid || st.id) === selectedStudentId) || {};
                attendanceFields = await attendanceMeasuresFor(allAttRecords,
                    [selectedStudentId, selStu.uid, selStu.id, selStu.studentId, selStu.admissionNo, selStu.admissionNumber].filter(Boolean),
                    termDates, classId);
                totalClassDays = attendanceFields.totalClassDays;
                studentPresentDays = attendanceFields.studentPresentDays;
            } else if (!isSelectedCurrentTerm) {
                const prevCard = classReportCards.find((r: any) => r.studentId === selectedStudentId);
                totalClassDays = Number(prevCard?.totalClassDays) || 0;
                studentPresentDays = totalClassDays ? (Number(prevCard?.studentPresentDays) || 0) : 0;
                if (!isSingleExamSeries) warnPastTermDatesUnknown();
            }

            // 4. Grades Weighting & Position computation (strictly scoped to reportSeries!)
            const studentTotals: Record<string, number> = {};
            const studentBeceMap: Record<string, { aggregate: number | null; isCompleteSix: boolean }> = {};
            const subjectStats: Record<string, { totalScores: number[], sum: number }> = {};
            const subjectAllMap: Record<string, any[]> = {};
            subjects?.forEach((sub: any) => {
                subjectStats[sub.id] = { totalScores: [], sum: 0 };
                subjectAllMap[sub.id] = allAssessments.filter(a => a.subjectId === sub.id);
            });
            
            rankPool.forEach((stu: any) => {
                const stuKey = stu.uid || stu.id;
                let grandTotal = 0;
                const stuBeceEntries: Array<{ subjectName: string; score: number }> = [];
                subjects?.forEach((sub: any) => {
                    const scored = computeSubjectScore(
                        subjectAllMap[sub.id].filter(a => a.studentId === stuKey),
                        currentCaWeight, currentExamWeight, reportSeries, subjectAllMap[sub.id]
                    );
                    if (!scored) return;
                    grandTotal += scored.total;
                    stuBeceEntries.push({ subjectName: sub.name, score: scored.total });
                    if (subjectStats[sub.id]) {
                        subjectStats[sub.id].totalScores.push(scored.total);
                        subjectStats[sub.id].sum += scored.total;
                    }
                });
                studentTotals[stuKey] = grandTotal;
                if (usesBeceGrading) {
                    const agg = computeBeceAggregate(stuBeceEntries, schoolProfile?.gradingSystem);
                    studentBeceMap[stuKey] = { aggregate: agg.aggregate, isCompleteSix: agg.isCompleteSix };
                }
            });

            // ACAD-11, ACAD-15 & ACAD-21: Use shared resolveEffectiveRankingPolicy() + rankAcademicStandings()
            // so Report Card Manager and Master Score Sheet always resolve identical ranking policies and defaults.
            const effectiveRankingPolicy: AcademicRankingPolicy = resolveEffectiveRankingPolicy({
                isBece: usesBeceGrading,
                periodConfigRankingPolicy: resolvedPeriodCfg.rankingPolicy,
                schoolRankingPolicy: schoolProfile?.rankingPolicy,
            });
            const activeClassSubjectCount = Object.values(subjectStats).filter((st: any) => st.totalScores.length > 0).length;
            const standingInputs = Object.keys(studentTotals).map(k => {
                const tested = subjects?.filter((sub: any) => {
                    const s = computeSubjectScore(subjectAllMap[sub.id].filter(a => a.studentId === k), currentCaWeight, currentExamWeight, reportSeries, subjectAllMap[sub.id]);
                    return Boolean(s);
                }).length || 0;
                const tot = studentTotals[k] || 0;
                return {
                    studentId: k,
                    totalMarks: tot,
                    average: tested > 0 ? tot / tested : 0,
                    totalTestedSubjects: tested,
                    expectedClassSubjectsCount: activeClassSubjectCount,
                    beceAggregate: studentBeceMap[k]?.aggregate ?? null,
                    beceIsCompleteSix: studentBeceMap[k]?.isCompleteSix ?? false,
                };
            });
            const rankedCohort = rankAcademicStandings(standingInputs, effectiveRankingPolicy, {
                completenessThresholdRatio: typeof schoolProfile?.completenessThresholdRatio === 'number' ? schoolProfile.completenessThresholdRatio : 1,
            });
            const myRanked = rankedCohort.find(r => r.item.studentId === selectedStudentId);
            const classPosition = myRanked
                ? (myRanked.isProvisionalRank
                    ? myRanked.rankLabel
                    : (typeof myRanked.rank === 'number' ? formatOrdinal(myRanked.rank) : '-'))
                : '-';
            const targetStudent = activeStudents.find((s: any) => s.uid === selectedStudentId || s.id === selectedStudentId || s.studentId === selectedStudentId);

            const reportRows: any[] = [];
            const beceInputs: Array<{ subjectName: string; score: number }> = [];
            let myGrandTotal = 0;
            let subjectsTaken = 0;
            subjects?.forEach((sub: any) => {
                const scored = computeSubjectScore(
                    subjectAllMap[sub.id].filter(a => a.studentId === selectedStudentId),
                    currentCaWeight, currentExamWeight, reportSeries, subjectAllMap[sub.id]
                );
                if (!scored) return;
                const finalCA = scored.ca;
                const finalExam = scored.exam;
                const total100 = scored.total;

                myGrandTotal += total100;
                subjectsTaken++;
                beceInputs.push({ subjectName: sub.name, score: total100 });
                const { grade, autoRemark } = getSeriesGradeFromScore(total100, {
                    isMock: isMockSeries,
                    className: currentClassName,
                    schoolGradingSystem: schoolProfile?.gradingSystem || null,
                });
                reportRows.push({
                    subjectName: sub.name,
                    ca: finalCA,
                    exam: finalExam,
                    rawDisplay: scored.rawDisplay,
                    isSingleExamOnly: scored.isSingleExamOnly === true,
                    total: total100, grade, autoRemark,
                    classAverage: subjectStats[sub.id].totalScores.length > 0
                        ? Math.round(subjectStats[sub.id].sum / subjectStats[sub.id].totalScores.length) : 0,
                    position: formatOrdinal(subjectStats[sub.id].totalScores.filter(s => s > total100).length + 1)
                });
            });

            if (reportRows.length === 0) {
                toast({
                    variant: 'destructive',
                    title: `No ${activeSeriesOption.shortLabel} Marks Found`,
                    description: `No subject marks have been entered yet for this student under ${activeSeriesOption.shortLabel} (${term}, ${academicYear}).`,
                });
                setIsGenerating(false);
                return;
            }

            const beceAgg = usesBeceGrading
                ? computeBeceAggregate(beceInputs, schoolProfile?.gradingSystem)
                : { aggregate: null, subjectsUsed: 0, isCompleteSix: false };

            // 5. Signatures Base64 Conversion
            const selectedClass = classes?.find((c: any) => c.id === classId);
            const classTeacherId = selectedClass?.teacherId;

            let classTeacherSignatureUrl = null;
            let classTeacherName = 'Class Teacher';

            if (classTeacherId) {
                const [tData] = await readOnceCached(`rc:staff:${classTeacherId}`, async () => {
                    const d = await getDoc(doc(firestore, 'staff', classTeacherId));
                    return d.exists() ? [d.data()] : [];
                });
                if (tData) {
                    classTeacherSignatureUrl = tData.signatureBase64 || tData.signatureUrl || null;
                    classTeacherName = `${tData.firstName || ''} ${tData.lastName || ''}`.trim();
                }
            }
            const [schoolData] = await readOnceCached<any>(`rc:school:${schoolId}`, async () => {
                const d = await getDoc(doc(firestore, 'schools', schoolId));
                return d.exists() ? [d.data()] : [];
            });

            const [logoB64, headmasterSigB64, teacherSigB64] = await Promise.all([
                schoolProfile?.logoUrl ? getBase64ImageFromUrl(schoolProfile.logoUrl) : Promise.resolve(''),
                schoolData?.headmasterSignatureUrl ? getBase64ImageFromUrl(schoolData.headmasterSignatureUrl) : Promise.resolve(''),
                classTeacherSignatureUrl ? getBase64ImageFromUrl(classTeacherSignatureUrl) : Promise.resolve(''),
            ]);
            const cohortRoll = classRollCount || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0);

            const targetPromotedClass = getPromotedTargetClass(
                classId,
                classes || [],
                `${headmasterComment || ''} ${classTeacherComment || ''}`,
                targetStudent,
                activeStudents
            );

            let autoDecision = isSingleExamSeries ? '' : promotionDecision;
            let autoPromotedClassId = isSingleExamSeries ? '' : promotedToClassId;
            const isPromoTerm = !isSingleExamSeries && (isTermMatch(term, 'Third Term') || isTermMatch(term, '3') || isHistoricalCohort);
            const remarksText = `${headmasterComment || ''} ${classTeacherComment || ''}`;
            const commentsIndicatePromo = !isSingleExamSeries && commentsSayPromoted(remarksText);
            if (!isSingleExamSeries) {
                if (!autoDecision) {
                    if ((isPromoTerm && !commentsSayRepeat(remarksText)) || commentsIndicatePromo) {
                        autoDecision = 'Promoted';
                        autoPromotedClassId = targetPromotedClass?.id || (targetStudent?.classId !== classId ? targetStudent?.classId : '') || '';
                        setPromotionDecision('Promoted');
                        setPromotedToClassId(autoPromotedClassId);
                    } else if (targetStudent?.enrollmentStatus === 'Graduated') {
                        autoDecision = 'Graduated';
                        setPromotionDecision('Graduated');
                    }
                } else if (autoDecision === 'Promoted' && (!autoPromotedClassId || autoPromotedClassId === classId)) {
                    autoPromotedClassId = targetPromotedClass?.id || (targetStudent?.classId !== classId ? targetStudent?.classId : '') || '';
                    setPromotedToClassId(autoPromotedClassId);
                }
            }

            const resolvedTeacherName = classTeacherNameInput.trim() || classTeacherName || 'Class Teacher';
            const resolvedHeadmasterName = headmasterNameInput.trim()
                || String(schoolData?.headmasterName || schoolProfile?.headmasterName || '').trim()
                || 'Headmaster / Headmistress';
            if (!classTeacherNameInput.trim() && classTeacherName && !/^class\s+teacher$/i.test(classTeacherName)) {
                setClassTeacherNameInput(classTeacherName);
            }
            if (!headmasterNameInput.trim() && (schoolData?.headmasterName || schoolProfile?.headmasterName)) {
                setHeadmasterNameInput(String(schoolData?.headmasterName || schoolProfile?.headmasterName || '').trim());
            }

            const existingForStudent = classReportCards.find((r: any) => r.studentId === selectedStudentId);
            setProcessedReport({
                _unsavedCompile: true,
                status: existingForStudent?.status || 'Draft',
                student: compactStudentForCard(targetStudent, classId),
                studentId: selectedStudentId,
                schoolId,
                classId,
                reportSeries,
                reportSeriesLabel: activeSeriesOption.shortLabel,
                usesBeceGrading,
                beceAggregate: beceAgg.aggregate,
                beceSubjectsUsed: beceAgg.subjectsUsed,
                beceIsCompleteSix: beceAgg.isCompleteSix,
                rows: reportRows,
                overallAverage: subjectsTaken > 0 ? Math.round(myGrandTotal / subjectsTaken) : 0,
                classPosition,
                totalStudents: rankPool.length,
                totalClassStudents: rankPool.length,
                cohortTotal: rankPool.length,
                promotionDecision: autoDecision,
                promotedToClassId: autoPromotedClassId,
                promotedToClassName: autoDecision === 'Promoted'
                    ? (classes?.find((c: any) => c.id === autoPromotedClassId)?.name || 'Next Class')
                    : (autoDecision === 'Repeated' ? currentClassName : (autoDecision === 'Graduated' ? 'Graduated' : '')),
                studentPresentDays,
                totalClassDays,
                ...attendanceFields,
                id: buildReportCardDocId(selectedStudentId, academicYear, term, reportSeries),
                schoolName: (schoolProfile?.name || '')
                    .replace(/\bACADMY\b/gi, 'ACADEMY')
                    .replace(/SUNNY\s+SIDE\s+ACADMY/gi, 'SUNNY SIDE ACADEMY'),
                schoolMotto: schoolProfile?.motto,
                schoolAddress: schoolProfile?.address,
                schoolPhone: schoolProfile?.phone,
                schoolEmail: schoolProfile?.email,
                schoolWebsite: schoolProfile?.website || schoolProfile?.schoolWebsite || null,
                website: schoolProfile?.website || schoolProfile?.schoolWebsite || null,
                brandColor: schoolProfile?.brandColor || '#1e293b',
                logoUrl: schoolProfile?.logoUrl || null,
                nextTermDate: schoolProfile?.nextTermDate || null,
                logoBase64: logoB64,
                headmasterSigBase64: headmasterSigB64,
                teacherSigBase64: teacherSigB64,
                classTeacherName: resolvedTeacherName,
                classTeacherSignatureUrl: classTeacherSignatureUrl,
                headmasterName: resolvedHeadmasterName,
                headmasterSignatureUrl: schoolData?.headmasterSignatureUrl || null,
                term,
                academicYear,
                className: currentClassName,
                isSingleExamOnly: isMockSeries || (isMidTermSeries && reportRows.every((r: any) => r.isSingleExamOnly === true)),
                caWeight: (isMockSeries || (isMidTermSeries && reportRows.every((r: any) => r.isSingleExamOnly === true))) ? 0 : currentCaWeight,
                examWeight: (isMockSeries || (isMidTermSeries && reportRows.every((r: any) => r.isSingleExamOnly === true))) ? 100 : currentExamWeight,
                reportCardPositionMode: schoolProfile?.reportCardPositionMode || 'both',
                gradingSystem: schoolProfile?.gradingSystem || null,
            });

        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: "Compilation Error", description: "Failed to pull marks or dates ledger logs." });
        } finally {
            setIsGenerating(false);
        }
    };

    const handleCompileAllClassDrafts = async () => {
        if (!firestore || !schoolId || !classId || !schoolProfile || isCompilingAll || activeStudents.length === 0) return;
        if (isSelectedCurrentTerm && areDatesMissing && !isSingleExamSeries) {
            toast({ variant: 'destructive', title: "Dates Not Configured", description: "Term start and end dates must be set under Settings to calculate attendance." });
            return;
        }

        setIsCompilingAll(true);
        try {
            const targetClass = classes?.find((c: any) => c.id === classId);
            let batchPeriodConfigDoc: AcademicPeriodConfigDoc | null = null;
            const batchPeriodConfigId = buildAcademicPeriodConfigDocId(schoolId, academicYear, term);
            if (batchPeriodConfigId) {
                try {
                    const pSnap = await getDoc(doc(firestore, 'academicPeriodConfigs', batchPeriodConfigId));
                    if (pSnap.exists()) {
                        batchPeriodConfigDoc = pSnap.data() as AcademicPeriodConfigDoc;
                    }
                } catch {
                    // fall back cleanly
                }
            }
            const batchResolvedPeriodCfg = resolveAcademicPeriodConfig({
                schoolId,
                academicYear,
                term,
                series: reportSeries,
                periodConfig: batchPeriodConfigDoc,
                schoolSettings: schoolProfile,
                classDoc: targetClass,
                isCurrentSession: isSelectedCurrentTerm,
            });
            const batchSeriesWeights = resolveSeriesWeights({
                series: reportSeries,
                classDoc: targetClass,
                schoolSettings: schoolProfile,
            });
            const currentCaWeight = (!isSelectedCurrentTerm && (batchResolvedPeriodCfg.resolvedFrom === 'period_config' || isMockSeries))
                ? batchResolvedPeriodCfg.caWeight
                : batchSeriesWeights.caWeight;
            const currentExamWeight = (!isSelectedCurrentTerm && (batchResolvedPeriodCfg.resolvedFrom === 'period_config' || isMockSeries))
                ? batchResolvedPeriodCfg.examWeight
                : batchSeriesWeights.examWeight;
            const currentClassName = targetClass?.name || '';
            const usesBeceGrading = isMockSeries && isJhsOrBeceClass(currentClassName);

            const allAssessments: any[] = await readOnceCached(
                `rc:marks:${schoolId}:${classId}:${academicYear}:${term}`,
                fetchClassTermAssessments,
                { ttlMs: 5 * 60 * 1000 }
            );
            setCompiledClassMarks(allAssessments);
            const rankPool = filterToPeriodCohort(activeStudents, reportCardStudentIds, allAssessments);

            let allAttRecords: any[] = [];
            let totalClassDays = 0;
            let attendanceCalendar: any = null;
            const termDates = await resolveTermDates();
            if (!termDates && !isSelectedCurrentTerm && !isSingleExamSeries) warnPastTermDatesUnknown();
            if (termDates) {
                const tStartDate = termDates.start;
                const tEndDate = termDates.end;

                allAttRecords = await readOnceCached(
                    `rc:att:${schoolId}:${classId}:${tStartDate.toISOString().slice(0, 10)}:${tEndDate.toISOString().slice(0, 10)}`,
                    () => readAll(query(
                        collection(firestore, 'attendance'),
                        where('schoolId', '==', schoolId),
                        where('classId', '==', classId),
                        where('date', '>=', Timestamp.fromDate(startOfDay(tStartDate))),
                        where('date', '<=', Timestamp.fromDate(endOfDay(tEndDate)))
                    )),
                    { ttlMs: 5 * 60 * 1000 }
                );
                const uniqueDates = new Set(allAttRecords.map(r => r.date?.toDate ? r.date.toDate().toDateString() : new Date(r.date).toDateString()));
                totalClassDays = uniqueDates.size;
                attendanceCalendar = await loadAttendanceCalendar();
            }

            const classTeacherId = targetClass?.teacherId;
            let classTeacherSignatureUrl = null;
            let classTeacherName = 'Class Teacher';
            if (classTeacherId) {
                const [tData] = await readOnceCached(`rc:staff:${classTeacherId}`, async () => {
                    const d = await getDoc(doc(firestore, 'staff', classTeacherId));
                    return d.exists() ? [d.data()] : [];
                });
                if (tData) {
                    classTeacherSignatureUrl = tData.signatureBase64 || tData.signatureUrl || null;
                    classTeacherName = `${tData.firstName || ''} ${tData.lastName || ''}`.trim();
                }
            }
            const [schoolData] = await readOnceCached<any>(`rc:school:${schoolId}`, async () => {
                const d = await getDoc(doc(firestore, 'schools', schoolId));
                return d.exists() ? [d.data()] : [];
            });

            const studentTotals: Record<string, number> = {};
            const studentBeceMap: Record<string, { aggregate: number | null; isCompleteSix: boolean }> = {};
            const subjectStats: Record<string, { totalScores: number[], sum: number }> = {};
            const subjectAllMap: Record<string, any[]> = {};
            subjects?.forEach((sub: any) => {
                subjectStats[sub.id] = { totalScores: [], sum: 0 };
                subjectAllMap[sub.id] = allAssessments.filter(a => a.subjectId === sub.id);
            });

            rankPool.forEach((stu: any) => {
                const stuKey = stu.uid || stu.id;
                let grandTotal = 0;
                const stuBeceEntries: Array<{ subjectName: string; score: number }> = [];
                subjects?.forEach((sub: any) => {
                    const scored = computeSubjectScore(
                        subjectAllMap[sub.id].filter(a => a.studentId === stuKey),
                        currentCaWeight, currentExamWeight, reportSeries, subjectAllMap[sub.id]
                    );
                    if (!scored) return;
                    grandTotal += scored.total;
                    stuBeceEntries.push({ subjectName: sub.name, score: scored.total });
                    if (subjectStats[sub.id]) {
                        subjectStats[sub.id].totalScores.push(scored.total);
                        subjectStats[sub.id].sum += scored.total;
                    }
                });
                studentTotals[stuKey] = grandTotal;
                if (usesBeceGrading) {
                    const agg = computeBeceAggregate(stuBeceEntries, schoolProfile?.gradingSystem);
                    studentBeceMap[stuKey] = { aggregate: agg.aggregate, isCompleteSix: agg.isCompleteSix };
                }
            });

            // ACAD-11, ACAD-15 & ACAD-21: Shared policy resolver + ranking engine for batch compilation.
            const batchRankingPolicy: AcademicRankingPolicy = resolveEffectiveRankingPolicy({
                isBece: usesBeceGrading,
                periodConfigRankingPolicy: batchResolvedPeriodCfg.rankingPolicy,
                schoolRankingPolicy: schoolProfile?.rankingPolicy,
            });
            const batchActiveSubjectCount = Object.values(subjectStats).filter((st: any) => st.totalScores.length > 0).length;
            const batchStandingInputs = Object.keys(studentTotals).map(k => {
                const tested = subjects?.filter((sub: any) => {
                    const s = computeSubjectScore(subjectAllMap[sub.id].filter(a => a.studentId === k), currentCaWeight, currentExamWeight, reportSeries, subjectAllMap[sub.id]);
                    return Boolean(s);
                }).length || 0;
                const tot = studentTotals[k] || 0;
                return {
                    studentId: k,
                    totalMarks: tot,
                    average: tested > 0 ? tot / tested : 0,
                    totalTestedSubjects: tested,
                    expectedClassSubjectsCount: batchActiveSubjectCount,
                    beceAggregate: studentBeceMap[k]?.aggregate ?? null,
                    beceIsCompleteSix: studentBeceMap[k]?.isCompleteSix ?? false,
                };
            });
            const batchRankedMap = new Map(
                rankAcademicStandings(batchStandingInputs, batchRankingPolicy, {
                    completenessThresholdRatio: typeof schoolProfile?.completenessThresholdRatio === 'number' ? schoolProfile.completenessThresholdRatio : 1,
                }).map(r => [r.item.studentId, r])
            );

            const cohortRoll = rankPool.length;
            const localUpdates: Array<{ id: string; data: any }> = [];
            const docsToWrite: Array<{ id: string; payload: any }> = [];

            rankPool.forEach((stu: any) => {
                const stuId = stu.uid || stu.id;
                const existingCard = classReportCards.find((r: any) => r.studentId === stuId);
                if (existingCard?.status === 'Published') return; // Never overwrite already-published report cards

                const reportRows: any[] = [];
                const beceInputs: Array<{ subjectName: string; score: number }> = [];
                let myGrandTotal = 0;
                let subjectsTaken = 0;

                subjects?.forEach((sub: any) => {
                    const scored = computeSubjectScore(
                        subjectAllMap[sub.id].filter(a => a.studentId === stuId),
                        currentCaWeight, currentExamWeight, reportSeries, subjectAllMap[sub.id]
                    );
                    if (!scored) return;
                    myGrandTotal += scored.total;
                    subjectsTaken++;
                    beceInputs.push({ subjectName: sub.name, score: scored.total });
                    const { grade, autoRemark } = getSeriesGradeFromScore(scored.total, {
                        isMock: isMockSeries,
                        className: currentClassName,
                        schoolGradingSystem: schoolProfile?.gradingSystem || null,
                    });
                    reportRows.push({
                        subjectName: sub.name,
                        ca: scored.ca,
                        exam: scored.exam,
                        rawDisplay: scored.rawDisplay,
                        isSingleExamOnly: scored.isSingleExamOnly === true,
                        total: scored.total,
                        grade,
                        autoRemark,
                        classAverage: subjectStats[sub.id].totalScores.length > 0
                            ? Math.round(subjectStats[sub.id].sum / subjectStats[sub.id].totalScores.length) : 0,
                        position: formatOrdinal(subjectStats[sub.id].totalScores.filter(s => s > scored.total).length + 1)
                    });
                });

                if (reportRows.length === 0) return;

                const batchRanked = batchRankedMap.get(stuId);
                const classPosition = batchRanked
                    ? (batchRanked.isProvisionalRank
                        ? batchRanked.rankLabel
                        : (typeof batchRanked.rank === 'number' ? formatOrdinal(batchRanked.rank) : '-'))
                    : '-';
                const overallAverage = Math.round(myGrandTotal / subjectsTaken);
                const beceAgg = usesBeceGrading
                ? computeBeceAggregate(beceInputs, schoolProfile?.gradingSystem)
                : { aggregate: null, subjectsUsed: 0, isCompleteSix: false };
                const attendanceFields: Record<string, any> = termDates
                    ? attendanceFieldsWith(attendanceCalendar || {}, allAttRecords, [stuId, stu.uid, stu.id, stu.studentId, stu.admissionNo, stu.admissionNumber].filter(Boolean), termDates, classId)
                    : {};
                const presentDays = attendanceFields.studentPresentDays || 0;
                const docId = buildReportCardDocId(stuId, academicYear, term, reportSeries);
                const isCardSingleExamOnly = isMockSeries || (isMidTermSeries && reportRows.every((r: any) => r.isSingleExamOnly === true));

                const autoTeacherComment = existingCard?.classTeacherComment
                    || (overallAverage >= 80 ? 'Outstanding performance. Keep up the excellence!'
                        : overallAverage >= 65 ? 'Very good performance. Keep striving higher.'
                        : overallAverage >= 50 ? 'Satisfactory effort. More room for improvement.'
                        : 'Needs extra attention and consistent revision.');

                const payload: any = {
                    id: docId,
                    student: compactStudentForCard(stu, classId),
                    studentId: stuId,
                    schoolId,
                    classId,
                    className: currentClassName,
                    reportSeries,
                    reportSeriesLabel: activeSeriesOption.shortLabel,
                    isSingleExamOnly: isCardSingleExamOnly,
                    usesBeceGrading,
                    beceAggregate: beceAgg.aggregate,
                    beceSubjectsUsed: beceAgg.subjectsUsed,
                    beceIsCompleteSix: beceAgg.isCompleteSix,
                    rows: reportRows,
                    overallAverage,
                    classPosition,
                    totalStudents: cohortRoll,
                    totalClassStudents: cohortRoll,
                    cohortTotal: cohortRoll,
                    // Without the term's dates, keep what an earlier report card recorded rather than invent numbers.
                    studentPresentDays: termDates ? presentDays : (Number(existingCard?.totalClassDays) ? (Number(existingCard?.studentPresentDays) || 0) : 0),
                    totalClassDays: termDates ? attendanceFields.totalClassDays : (Number(existingCard?.totalClassDays) || 0),
                    ...(termDates ? attendanceFields : {}),
                    schoolName: (schoolProfile?.name || '')
                        .replace(/\bACADMY\b/gi, 'ACADEMY')
                        .replace(/SUNNY\s+SIDE\s+ACADMY/gi, 'SUNNY SIDE ACADEMY'),
                    schoolMotto: schoolProfile?.motto || null,
                    schoolAddress: schoolProfile?.address || null,
                    schoolPhone: schoolProfile?.phone || null,
                    schoolEmail: schoolProfile?.email || null,
                    schoolWebsite: schoolProfile?.website || schoolProfile?.schoolWebsite || null,
                    website: schoolProfile?.website || schoolProfile?.schoolWebsite || null,
                    brandColor: schoolProfile?.brandColor || '#1e293b',
                    logoUrl: schoolProfile?.logoUrl || null,
                    nextTermDate: schoolProfile?.nextTermDate || null,
                    classTeacherName: classTeacherNameInput.trim() || classTeacherName,
                    classTeacherSignatureUrl,
                    classTeacherComment: autoTeacherComment,
                    ...(isAdminOrDirector ? {
                        headmasterName: headmasterNameInput.trim() || schoolData?.headmasterName || schoolProfile?.headmasterName || 'Headmaster / Headmistress',
                        headmasterSignatureUrl: schoolData?.headmasterSignatureUrl || null,
                        headmasterComment: existingCard?.headmasterComment || '',
                    } : {}),
                    term,
                    academicYear,
                    caWeight: isCardSingleExamOnly ? 0 : currentCaWeight,
                    examWeight: isCardSingleExamOnly ? 100 : currentExamWeight,
                    reportCardPositionMode: schoolProfile?.reportCardPositionMode || 'both',
                    gradingSystem: schoolProfile?.gradingSystem || null,
                    status: 'Draft',
                    lastUpdatedBy: user?.uid || null,
                    updatedAt: serverTimestamp(),
                };

                docsToWrite.push({ id: docId, payload });
                localUpdates.push({ id: docId, data: { ...payload, updatedAt: new Date() } });
            });

            if (docsToWrite.length === 0) {
                toast({
                    variant: 'destructive',
                    title: 'Nothing Compiled',
                    description: `Either no ${activeSeriesOption.shortLabel} marks have been entered yet, or all students are already published.`,
                });
                return;
            }

            for (let i = 0; i < docsToWrite.length; i += 400) {
                const batch = writeBatch(firestore);
                docsToWrite.slice(i, i + 400).forEach(item => {
                    batch.set(doc(firestore, 'report-cards', item.id), stripUndefinedDeep(item.payload), { merge: true });
                });
                await batch.commit();
            }

            upsertLocalReportCards(localUpdates);
            if (selectedStudentId) {
                const updatedForSelected = localUpdates.find(u => u.data?.studentId === selectedStudentId);
                if (updatedForSelected) {
                    setProcessedReport((prev: any) => prev ? { ...prev, ...updatedForSelected.data, _unsavedCompile: false } : updatedForSelected.data);
                }
            }
            toast({
                title: `Compiled ${docsToWrite.length} ${activeSeriesOption.shortLabel} Drafts! 🎉`,
                description: `All ${docsToWrite.length} report cards are now ready to Bulk Publish or Download as Combined PDF.`,
            });
        } catch (err: any) {
            console.error('Batch compile error:', err);
            toast({ variant: 'destructive', title: 'Batch Compile Failed', description: err.message || 'Could not compile class drafts.' });
        } finally {
            setIsCompilingAll(false);
        }
    };

    const handleSaveProgress = async () => {
        if (!processedReport || !schoolId || isSaving) return;
        const alreadyPublished = processedReport.status === 'Published';
        if (alreadyPublished && !isAdminOrDirector) {
            toast({
                variant: 'destructive',
                title: "Report Already Published",
                description: "Published report cards are locked for teachers. Ask an administrator if an official revision is required.",
            });
            return;
        }
        let revisionReason = '';
        if (alreadyPublished) {
            const prompted = typeof window !== 'undefined'
                ? window.prompt('Enter the official reason for amending this Published report card (required for audit history):', '')
                : '';
            revisionReason = String(prompted || '').trim();
            if (!revisionReason) {
                toast({
                    variant: 'destructive',
                    title: "Correction Reason Required",
                    description: "A reason is required before modifying an already Published report card.",
                });
                return;
            }
        }
        setIsSaving(true);
        try {
            const cohortRoll = classRollCount || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0);
            const currentClassName = classes?.find((c: any) => c.id === classId)?.name || '';
            const cardId = processedReport.id || buildReportCardDocId(selectedStudentId!, academicYear, term, reportSeries);
            const actorName = profile ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() : (user?.displayName || user?.email || 'Administrator');

            let revisionMeta: Record<string, any> = {};
            let auditAction = 'SAVE_REPORT_CARD_DRAFT';
            let auditDetails = `Saved draft report card for student ${processedReport.student?.firstName || ''} ${processedReport.student?.lastName || ''}`;

            const finalDataBase = {
                ...processedReport,
                _unsavedCompile: false,
                id: cardId,
                student: compactStudentForCard(processedReport.student || targetStudent, classId),
                schoolId, 
                classId,
                reportSeries,
                reportSeriesLabel: activeSeriesOption.shortLabel,
                className: currentClassName || processedReport.className,
                totalStudents: cohortRoll > 0 ? cohortRoll : (processedReport.totalStudents || 0),
                totalClassStudents: cohortRoll > 0 ? cohortRoll : (processedReport.totalStudents || 0),
                cohortTotal: cohortRoll > 0 ? cohortRoll : (processedReport.totalStudents || 0),
                // Never silently downgrade a Published card back to Draft!
                status: alreadyPublished ? 'Published' : 'Draft', 
                calcVersion: ACADEMIC_SNAPSHOT_CALC_VERSION,
                classTeacherName: classTeacherNameInput.trim() || processedReport.classTeacherName || 'Class Teacher',
                classTeacherComment, 
                ...(isAdminOrDirector ? {
                    headmasterName: headmasterNameInput.trim() || processedReport.headmasterName || schoolProfile?.headmasterName || 'Headmaster / Headmistress',
                } : {}),
                headmasterComment,
                ...(!isSingleExamSeries && (isTermMatch(term, 'Third Term') || isTermMatch(term, '3') || promotionDecision) ? {
                    promotionDecision: promotionDecision || null,
                    promotedToClassId: promotionDecision === 'Promoted' ? promotedToClassId || null : null,
                    promotedToClassName: promotionDecision === 'Promoted' 
                        ? (classes?.find((c: any) => c.id === promotedToClassId)?.name || null)
                        : (promotionDecision === 'Repeated' ? (currentClassName || processedReport.className) : (promotionDecision === 'Graduated' ? 'Graduated' : null))
                } : {}),
                lastUpdatedBy: user?.uid, 
                updatedAt: serverTimestamp()
            };
            
            const {
                logoBase64,
                teacherSigBase64,
                headmasterSigBase64,
                _unsavedCompile,
                _col,
                ...rawDbDataBase
            } = finalDataBase as any;
            // Non-admin teachers must never write or mutate headmaster* / digitalFingerprint fields (locked in firestore.rules)
            if (!isAdminOrDirector) {
                delete rawDbDataBase.headmasterSignatureUrl;
                delete rawDbDataBase.headmasterName;
                delete rawDbDataBase.headmasterComment;
                delete rawDbDataBase.headmasterSignedAt;
                delete rawDbDataBase.digitalFingerprint;
            }

            let rawDbData: any = rawDbDataBase;
            if (alreadyPublished) {
                // ACAD-09: Transactional read-modify-write + immutable subcollection revision record
                // prevents lost updates under concurrent amendments.
                const cardRef = doc(firestore!, 'report-cards', cardId);
                await runTransaction(firestore!, async (tx) => {
                    const liveSnap = await tx.get(cardRef);
                    const existingCard = liveSnap.exists() ? liveSnap.data() : processedReport;
                    const rev = buildPublishedReportCardRevision({
                        existingCard,
                        updatedCard: finalDataBase,
                        correctionReason: revisionReason,
                        revisedBy: user?.uid || 'unknown',
                        revisedByName: actorName,
                        configVersion: schoolProfile?.academicConfigVersion ?? null,
                    });
                    revisionMeta = {
                        revisionNumber: rev.revisionNumber,
                        revisionHistory: rev.revisionHistory,
                        lastRevisionReason: rev.lastRevisionReason,
                        lastRevisedBy: rev.lastRevisedBy,
                        lastRevisedAt: rev.lastRevisedAt,
                    };
                    auditAction = rev.auditAction;
                    auditDetails = rev.auditDetails;
                    rawDbData = { ...rawDbDataBase, ...revisionMeta };
                    const revDocRef = doc(firestore!, 'report-cards', cardId, 'revisions', rev.revisionId);
                    tx.set(revDocRef, stripUndefinedDeep({
                        ...rev.revisionEntry,
                        schoolId,
                        reportCardId: cardId,
                        studentId: selectedStudentId,
                        immutable: true,
                    }));
                    tx.set(cardRef, stripUndefinedDeep(rawDbData), { merge: true });
                });
            } else {
                // Firestore rejects undefined anywhere in the document (nested student/subject fields can be undefined).
                await setDoc(doc(firestore!, 'report-cards', cardId), stripUndefinedDeep(rawDbData), { merge: true });
            }
            const finalData = { ...finalDataBase, ...revisionMeta };
            upsertLocalReportCards([{ id: cardId, data: { ...rawDbData, updatedAt: new Date() } }]);
            setProcessedReport(finalData);
            toast({ title: alreadyPublished ? "Published Report Amended" : "Draft Report Saved" });

            await logAuditEvent({
                firestore: firestore!,
                schoolId,
                userName: actorName,
                action: auditAction,
                details: auditDetails
            });
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: "Database Error", description: "Could not write draft to Firestore." });
        } finally {
            setIsSaving(false);
        }
    };

    const handlePublish = async () => {
        if (!processedReport || !schoolId || isPublishing) return;
        const alreadyPublished = processedReport.status === 'Published';
        let revisionReason = '';
        if (alreadyPublished) {
            const prompted = typeof window !== 'undefined'
                ? window.prompt('Enter the official reason for updating and re-signing this Published report card (required for audit history):', '')
                : '';
            revisionReason = String(prompted || '').trim();
            if (!revisionReason) {
                toast({
                    variant: 'destructive',
                    title: "Correction Reason Required",
                    description: "A reason is required before re-signing an already Published report card.",
                });
                return;
            }
        }
        setIsPublishing(true);
        try {
            const schoolDoc = await getDoc(doc(firestore!, 'schools', schoolId));
            const schoolData = schoolDoc.data();
            const cohortRoll = classRollCount || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0);
            const currentClassName = classes?.find((c: any) => c.id === classId)?.name || '';
            const cardId = processedReport.id || buildReportCardDocId(selectedStudentId!, academicYear, term, reportSeries);
            const actorName = profile ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() : (user?.displayName || user?.email || 'Administrator');

            let revisionMeta: Record<string, any> = {};
            let auditAction = 'PUBLISH_REPORT_CARD';
            let auditDetails = `Published ${activeSeriesOption.shortLabel} report card for student ${processedReport.student?.firstName || ''} ${processedReport.student?.lastName || ''} (${term}, ${academicYear})`;

            const finalDataBase = {
                ...processedReport,
                _unsavedCompile: false,
                id: cardId,
                student: compactStudentForCard(processedReport.student || targetStudent, classId),
                schoolId, 
                classId,
                reportSeries,
                reportSeriesLabel: activeSeriesOption.shortLabel,
                className: currentClassName || processedReport.className,
                totalStudents: cohortRoll > 0 ? cohortRoll : (processedReport.totalStudents || 0),
                totalClassStudents: cohortRoll > 0 ? cohortRoll : (processedReport.totalStudents || 0),
                cohortTotal: cohortRoll > 0 ? cohortRoll : (processedReport.totalStudents || 0),
                status: 'Published', 
                calcVersion: ACADEMIC_SNAPSHOT_CALC_VERSION,
                publishedAt: serverTimestamp(),
                classTeacherName: classTeacherNameInput.trim() || processedReport.classTeacherName || 'Class Teacher',
                classTeacherComment, 
                headmasterComment,
                ...(!isSingleExamSeries && (isTermMatch(term, 'Third Term') || isTermMatch(term, '3') || promotionDecision) ? {
                    promotionDecision: promotionDecision || null,
                    promotedToClassId: promotionDecision === 'Promoted' ? promotedToClassId || null : null,
                    promotedToClassName: promotionDecision === 'Promoted' 
                        ? (classes?.find((c: any) => c.id === promotedToClassId)?.name || null)
                        : (promotionDecision === 'Repeated' ? (currentClassName || processedReport.className) : (promotionDecision === 'Graduated' ? 'Graduated' : null))
                } : {}),
                headmasterName: headmasterNameInput.trim() || schoolData?.headmasterName || schoolProfile?.headmasterName || 'Headmaster / Headmistress',
                headmasterSignatureUrl: resolveHeadmasterSignatureUrl({
                    schoolData,
                    schoolSettings: schoolProfile,
                    existingReport: processedReport,
                    profile,
                }),
                headmasterSignedAt: serverTimestamp(),
                digitalFingerprint: `AUTH-${Math.random().toString(36).substring(2, 10).toUpperCase()}`
            };

            const { logoBase64, teacherSigBase64, headmasterSigBase64, _unsavedCompile, _col, ...dbFriendlyBase } = finalDataBase as any;
            let dbFriendlyData: any = dbFriendlyBase;
            if (alreadyPublished) {
                // ACAD-09: Transactional Update & Re-Sign + immutable revision subdocument
                const cardRef = doc(firestore!, 'report-cards', cardId);
                await runTransaction(firestore!, async (tx) => {
                    const liveSnap = await tx.get(cardRef);
                    const existingCard = liveSnap.exists() ? liveSnap.data() : processedReport;
                    const rev = buildPublishedReportCardRevision({
                        existingCard,
                        updatedCard: finalDataBase,
                        correctionReason: revisionReason,
                        revisedBy: user?.uid || 'unknown',
                        revisedByName: actorName,
                        configVersion: schoolProfile?.academicConfigVersion ?? null,
                    });
                    revisionMeta = {
                        revisionNumber: rev.revisionNumber,
                        revisionHistory: rev.revisionHistory,
                        lastRevisionReason: rev.lastRevisionReason,
                        lastRevisedBy: rev.lastRevisedBy,
                        lastRevisedAt: rev.lastRevisedAt,
                    };
                    auditAction = rev.auditAction;
                    auditDetails = rev.auditDetails;
                    dbFriendlyData = { ...dbFriendlyBase, ...revisionMeta };
                    const revDocRef = doc(firestore!, 'report-cards', cardId, 'revisions', rev.revisionId);
                    tx.set(revDocRef, stripUndefinedDeep({
                        ...rev.revisionEntry,
                        schoolId,
                        reportCardId: cardId,
                        studentId: selectedStudentId,
                        immutable: true,
                    }));
                    tx.set(cardRef, stripUndefinedDeep(dbFriendlyData), { merge: true });
                });
            } else {
                await setDoc(doc(firestore!, 'report-cards', finalDataBase.id), stripUndefinedDeep(dbFriendlyData), { merge: true });
            }
            const finalData = { ...finalDataBase, ...revisionMeta };
            upsertLocalReportCards([{ id: finalData.id, data: { ...dbFriendlyData, status: 'Published', publishedAt: new Date(), updatedAt: new Date() } }]);
            setProcessedReport(finalData);
            toast({ title: alreadyPublished ? `${activeSeriesOption.shortLabel} Report Amended & Re-Signed!` : `${activeSeriesOption.shortLabel} Report Published! 🎓`, description: "Parents and students can now view the official transcript." });
            
            await logAuditEvent({
                firestore: firestore!,
                schoolId,
                userName: actorName,
                action: auditAction,
                details: auditDetails
            });

            await notifyParents([selectedStudentId!], `${activeSeriesOption.shortLabel} Report Ready 🎓`, `${activeSeriesOption.shortLabel} report card for ${processedReport.student?.firstName} has been released.`, "/dashboard/my-reports");
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: "Publish Error", description: "Database publish transaction failed." });
        } finally {
            setIsPublishing(false);
        }
    };

    const handleBulkPublish = async () => {
        if (!firestore || !schoolId || !classSummary || classSummary.drafts.length === 0 || isBulkPublishing) return;
        setIsBulkPublishing(true);
        try {
            const schoolDoc = await getDoc(doc(firestore, 'schools', schoolId));
            const schoolData = schoolDoc.data();
            const headmasterName = headmasterNameInput.trim() || schoolData?.headmasterName || schoolProfile?.headmasterName || 'Headmaster / Headmistress';
            const headmasterSignatureUrl = resolveHeadmasterSignatureUrl({
                schoolData,
                schoolSettings: schoolProfile,
                profile,
            });

            const studentIdsToNotify: string[] = [];
            const localUpdates: Array<{ id: string; data: any }> = [];
            const liveCardIds = new Set((rawReportCards || []).map((r: any) => r.id));
            // Never write directly to frozen `term_report_cards` (server-only) or create empty stubs for missing live cards!
            const publishableDrafts = classSummary.drafts.filter(({ report }: any) => {
                const targetId = report._col === 'term_report_cards' ? report.sourceReportCardId : report.id;
                return Boolean(targetId && liveCardIds.has(targetId));
            });
            if (publishableDrafts.length === 0) {
                toast({
                    variant: 'destructive',
                    title: 'No Editable Drafts',
                    description: 'Frozen archived transcripts cannot be modified directly. Unlock the term or recompile live drafts first.',
                });
                return;
            }
            for (let i = 0; i < publishableDrafts.length; i += 450) {
                const batch = writeBatch(firestore);
                publishableDrafts.slice(i, i + 450).forEach(({ student, report }: any) => {
                    const targetCardId = report._col === 'term_report_cards' ? report.sourceReportCardId : report.id;
                    const stuKey = student.uid || student.id || report.studentId;
                    const reportRef = doc(firestore, 'report-cards', targetCardId);
                    const fingerprint = `AUTH-${Math.random().toString(36).substring(2, 10).toUpperCase()}`;
                    batch.update(reportRef, stripUndefinedDeep({
                        status: 'Published',
                        publishedAt: serverTimestamp(),
                        headmasterName,
                        headmasterSignatureUrl,
                        headmasterSignedAt: serverTimestamp(),
                        digitalFingerprint: fingerprint
                    }));
                    localUpdates.push({
                        id: targetCardId,
                        data: {
                            studentId: stuKey,
                            status: 'Published',
                            publishedAt: new Date(),
                            headmasterName,
                            headmasterSignatureUrl,
                            digitalFingerprint: fingerprint,
                        },
                    });
                    studentIdsToNotify.push(stuKey);
                });
                await batch.commit();
            }
            upsertLocalReportCards(localUpdates);
            if (selectedStudentId) {
                const updatedForSelected = localUpdates.find(u => u.data?.studentId === selectedStudentId);
                if (updatedForSelected) {
                    setProcessedReport((prev: any) => prev ? { ...prev, ...updatedForSelected.data, _unsavedCompile: false } : updatedForSelected.data);
                }
            }
            toast({ title: `Bulk Publish Successful! 🎉`, description: `Released ${studentIdsToNotify.length} ${activeSeriesOption.shortLabel} report cards.` });
            
            await logAuditEvent({
                firestore,
                schoolId,
                userName: profile ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() : (user?.displayName || user?.email || 'Anonymous'),
                action: 'BULK_PUBLISH_REPORT_CARDS',
                details: `Bulk published ${studentIdsToNotify.length} ${activeSeriesOption.shortLabel} report cards for class ${classes?.find(c => c.id === classId)?.name || classId} (${term}, ${academicYear})`
            });

            notifyParents(
                studentIdsToNotify,
                `${activeSeriesOption.shortLabel} Report Ready 🎓`,
                `${activeSeriesOption.shortLabel} report cards (${term}, ${academicYear}) are now available.`,
                "/dashboard/my-reports"
            )
                .catch(err => console.error("Bulk notification failed:", err));
        } catch (e: any) {
            console.error("Bulk publish error:", e);
            toast({ variant: 'destructive', title: "Bulk Publish Failed" });
        } finally {
            setIsBulkPublishing(false);
        }
    };

    const handleDownloadPDF = async () => {
        const source = printRef.current?.querySelector<HTMLElement>('.print-page-break');
        if (!source || !processedReport) return;

        setIsExporting(true);
        let host: CaptureHost | null = null;
        try {
            host = await createCaptureHost();
            const { canvas, breakPoints } = await captureCard(host, source, 2);
            const pdf = new jsPDF('p', 'mm', 'a4');
            addCanvasToPdf(pdf, canvas, breakPoints, 1.0);
            const safeStudent = sanitizeReportFilenamePart(`${processedReport.student?.firstName || ''}_${processedReport.student?.lastName || ''}`);
            const safeSeries = sanitizeReportFilenamePart(activeSeriesOption.shortLabel);
            const safeYear = sanitizeReportFilenamePart(academicYear);
            const safeTerm = sanitizeReportFilenamePart(term);
            pdf.save(`${safeStudent}_${safeSeries}_Report_${safeYear}_${safeTerm}.pdf`);
            toast({ title: "PDF Export Complete 📥" });
        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: "PDF Generation Failed", description: error?.message || undefined });
        } finally {
            host?.dispose();
            setIsExporting(false);
        }
    };

    const handleDownloadAllPDF = async () => {
        if (!classReportCards || classReportCards.length === 0 || !schoolId || !schoolProfile) {
            toast({ variant: 'destructive', title: "No Reports", description: "There are no compiled report cards to print for this class." });
            return;
        }
        setIsExporting(true);
        setExportProgress(1);
        let host: CaptureHost | null = null;

        try {
            // 1. Pre-fetch school logo and signatures in base64 format once
            const schoolDoc = await getDoc(doc(firestore!, 'schools', schoolId));
            const schoolData = schoolDoc?.data();

            const [logoB64, headmasterSigB64] = await Promise.all([
                schoolProfile.logoUrl ? getBase64ImageFromUrl(schoolProfile.logoUrl) : Promise.resolve(''),
                schoolData?.headmasterSignatureUrl ? getBase64ImageFromUrl(schoolData.headmasterSignatureUrl) : Promise.resolve(''),
            ]);

            let classTeacherSignatureUrl = null;
            const selectedClass = classes?.find((c: any) => c.id === classId);
            const classTeacherId = selectedClass?.teacherId;

            if (classTeacherId) {
                const teacherDoc = await getDoc(doc(firestore!, 'staff', classTeacherId));
                if (teacherDoc.exists()) {
                    const tData = teacherDoc.data();
                    classTeacherSignatureUrl = tData.signatureBase64 || tData.signatureUrl || null;
                }
            }

            const teacherSigB64 = classTeacherSignatureUrl
                ? await getBase64ImageFromUrl(classTeacherSignatureUrl)
                : '';

            setBatchLogoBase64(logoB64);
            setBatchHeadmasterSigBase64(headmasterSigB64);
            setBatchTeacherSigBase64(teacherSigB64);

            setIsPrintingAll(true);

            // Give DOM time to render all report cards with base64 images
            await new Promise(resolve => setTimeout(resolve, 2000));

            const printArea = printRef.current;
            if (!printArea) throw new Error("Print area not found");

            // The print area stays hidden (display:none). Each card is copied into a private
            // off-screen renderer, so nothing is ever shown over the user's page.
            const cardElements = Array.from(printArea.getElementsByClassName('print-page-break')) as HTMLElement[];
            if (cardElements.length === 0) throw new Error("No reports found to compile");

            host = await createCaptureHost();
            const pdf = new jsPDF('p', 'mm', 'a4');
            let added = 0;
            const failed: string[] = [];

            for (let i = 0; i < cardElements.length; i++) {
                setExportProgress(i + 1);
                const element = cardElements[i];
                const student = classReportCards[i]?.student;
                const label = student?.firstName ? `${student.firstName} ${student.lastName || ''}`.trim() : `report ${i + 1}`;
                try {
                    let captured: CapturedCard;
                    try {
                        captured = await captureCard(host, element, 1.5);
                    } catch (firstError) {
                        console.warn(`Retrying ${label} at lower resolution`, firstError);
                        captured = await captureCard(host, element, 1);
                    }
                    if (added > 0) pdf.addPage();
                    addCanvasToPdf(pdf, captured.canvas, captured.breakPoints, 0.9);
                    added++;
                } catch (cardError) {
                    console.error(`Could not render ${label}`, cardError);
                    failed.push(label);
                }
            }

            if (added === 0) throw new Error("None of the report cards could be rendered.");

            const className = classes?.find((c: any) => c.id === classId)?.name || 'Class';
            const safeSeries = sanitizeReportFilenamePart(activeSeriesOption.shortLabel);
            const safeClass = sanitizeReportFilenamePart(className);
            const safeYear = sanitizeReportFilenamePart(academicYear);
            const safeTerm = sanitizeReportFilenamePart(term);
            pdf.save(`All_${safeSeries}_Reports_${safeClass}_${safeYear}_${safeTerm}.pdf`);
            if (failed.length > 0) {
                toast({
                    variant: 'destructive',
                    title: `PDF saved with ${failed.length} missing report${failed.length > 1 ? 's' : ''}`,
                    description: `Could not render: ${failed.slice(0, 5).join(', ')}${failed.length > 5 ? '…' : ''}. Try downloading those individually.`,
                });
            } else {
                toast({ title: "Class PDF Compilation Complete 📥", description: `Successfully generated a ${added}-page report card document.` });
            }
        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: "PDF Generation Failed", description: error.message || "An error occurred during combined PDF rendering." });
        } finally {
            host?.dispose();
            setIsExporting(false);
            setIsPrintingAll(false);
            setExportProgress(0);
            setBatchLogoBase64('');
            setBatchHeadmasterSigBase64('');
            setBatchTeacherSigBase64('');
        }
    };

    const handleGenerateComment = async (type: 'Teacher' | 'Headmaster') => {
        if (!processedReport || !schoolId) return;
        
        const setLoader = type === 'Teacher' ? setIsGeneratingTeacherComment : setIsGeneratingHeadmasterComment;
        const setComment = type === 'Teacher' ? setClassTeacherComment : setHeadmasterComment;
        
        setLoader(true);
        try {
            const res = await generateReportCommentAction(
                schoolId, 
                `${processedReport.student.firstName} ${processedReport.student.lastName}`, 
                processedReport.overallAverage, 
                type,
                term
            );
            
            if (res.success && res.text) {
                setComment(res.text); 
                const combinedComments = type === 'Teacher' 
                    ? `${headmasterComment} ${res.text}` 
                    : `${res.text} ${classTeacherComment}`;
                if (!promotionDecision) {
                    const targetPromotedClass = getPromotedTargetClass(
                        classId,
                        classes || [],
                        combinedComments,
                        targetStudent,
                        activeStudents
                    );
                    if (commentsSayPromoted(combinedComments)) {
                        setPromotionDecision('Promoted');
                        if (targetPromotedClass) setPromotedToClassId(targetPromotedClass.id);
                    }
                }
                toast({ title: "AI Draft Remark Generated ✨", description: "Review and edit text comments before saving." });
            } else {
                toast({ variant: 'destructive', title: "AI Remark Failed", description: res.error });
            }
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: "AI Connection Error", description: e.message || "Failed to generate AI comments." });
        } finally {
            setLoader(false);
        }
    };

    return (
        <div className="space-y-6 p-6">
            {/* Standardized Hero Banner */}
            <SectionHeroBanner
              title="Report Card Manager"
              subtitle="Draft remarks, sign with electronic stamps, and batch publish certified academic terminal reports."
              eyebrow="ACADEMIC CERTIFICATION"
              icon={FileText}
              className="bg-gradient-to-r from-slate-900 via-slate-900 to-indigo-950/80 border border-slate-800/80 rounded-2xl"
              actions={
                <div className="flex flex-wrap sm:flex-nowrap items-center gap-2.5">
                  <div className="bg-slate-950/60 border border-slate-800/80 text-slate-300 text-xs font-medium px-3 py-1.5 rounded-xl flex items-center gap-1.5 shrink-0 uppercase">
                    <span className="h-1.5 w-1.5 rounded-full bg-slate-400" />
                    <span>{role || 'DIRECTOR'}</span>
                  </div>
                  <div className={cn(
                    "border text-xs font-medium px-3 py-1.5 rounded-xl flex items-center gap-1.5 shrink-0",
                    isAdminOrDirector 
                      ? "bg-emerald-500/10 border-emerald-500/30 text-emerald-400"
                      : "bg-amber-500/10 border-amber-500/30 text-amber-400"
                  )}>
                    <span className={cn("h-1.5 w-1.5 rounded-full", isAdminOrDirector ? "bg-emerald-400" : "bg-amber-400")} />
                    <span>{isAdminOrDirector ? 'SIGN & PUBLISH ACTIVE' : 'DRAFT ONLY'}</span>
                  </div>
                  <QuickGuideButton
                    moduleId="report-card-manager"
                    className="rounded-xl border-slate-700/80 bg-slate-800/60 hover:bg-slate-800 text-slate-200 hover:text-white"
                  />
                </div>
              }
            />

            {/* Filter Roster Selection Card */}
            <Card className="border border-slate-100 shadow-md rounded-[2rem] overflow-hidden bg-white">
                <CardHeader className="border-b border-slate-50 bg-slate-50/20 p-6">
                    <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
                        <div>
                            <CardTitle className="text-lg font-black text-slate-800">Filter Student Records</CardTitle>
                            <CardDescription className="text-slate-400">Select academic term settings and target student to compile report card.</CardDescription>
                        </div>
                        {historicalCohortInfo && (
                            <div className="inline-flex items-center gap-2 px-3.5 py-1.5 rounded-xl bg-amber-50 border border-amber-200 text-amber-900 text-xs font-semibold shadow-sm">
                                <History className="h-4 w-4 text-amber-600 flex-shrink-0" />
                                <span>{historicalCohortInfo.label}</span>
                            </div>
                        )}
                    </div>
                </CardHeader>
                <CardContent className="grid grid-cols-1 md:grid-cols-3 lg:grid-cols-6 gap-4 items-end p-6 bg-white">
                    <div className="space-y-2">
                        <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Academic Year</Label>
                        <Select value={academicYear} onValueChange={setAcademicYear} disabled={role?.toLowerCase() === 'teacher'}>
                            <SelectTrigger className="bg-white border border-slate-200 rounded-xl h-11 focus:ring-indigo-500 shadow-sm">
                                <SelectValue/>
                            </SelectTrigger>
                            <SelectContent>{MOCK_ACADEMIC_YEARS.map(y => <SelectItem key={y} value={y}>{y}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Term</Label>
                        <Select value={term} onValueChange={setTerm} disabled={role?.toLowerCase() === 'teacher'}>
                            <SelectTrigger className="bg-white border border-slate-200 rounded-xl h-11 focus:ring-indigo-500 shadow-sm">
                                <SelectValue/>
                            </SelectTrigger>
                            <SelectContent>{MOCK_TERMS.map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label className="text-xs font-black text-amber-700 uppercase tracking-wider">Report Type / Series</Label>
                        <Select value={reportSeries} onValueChange={(val) => { setReportSeries(val as AcademicSeriesId); setProcessedReport(null); }}>
                            <SelectTrigger className="bg-amber-50/50 border-2 border-amber-200 rounded-xl h-11 focus:ring-amber-500 shadow-sm font-bold text-slate-900">
                                <SelectValue/>
                            </SelectTrigger>
                            <SelectContent>
                                {availableSeriesOptions.map(opt => (
                                    <SelectItem key={opt.id} value={opt.id} className="font-semibold">
                                        {opt.kind === 'mock' ? `🎯 ${opt.label}` : opt.kind === 'mid_term' ? `📝 ${opt.shortLabel}` : `🎓 ${opt.shortLabel}`}
                                    </SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Class</Label>
                        <Select value={classId} onValueChange={(val) => { setClassId(val); setSelectedStudentId(null); setProcessedReport(null); }}>
                            <SelectTrigger className="bg-white border border-slate-200 rounded-xl h-11 focus:ring-indigo-500 shadow-sm">
                                <SelectValue placeholder="Select Class"/>
                            </SelectTrigger>
                            <SelectContent>{visibleClasses?.map((c:any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Student</Label>
                        <Select value={selectedStudentId || ''} onValueChange={setSelectedStudentId} disabled={!classId}>
                            <SelectTrigger className="bg-white border border-slate-200 rounded-xl h-11 focus:ring-indigo-500 shadow-sm">
                                <SelectValue placeholder="Choose Student"/>
                            </SelectTrigger>
                            <SelectContent>
                                {periodStudents.map((s:any) => {
                                    const isPromotedAway = s.classId && s.classId !== classId;
                                    const promotedClassName = isPromotedAway ? classes?.find((c: any) => c.id === s.classId)?.name : null;
                                    return (
                                        <SelectItem key={s.uid} value={s.uid}>
                                            {s.firstName} {s.lastName}
                                            {promotedClassName ? ` (Now in ${promotedClassName})` : ''}
                                        </SelectItem>
                                    );
                                })}
                            </SelectContent>
                        </Select>
                    </div>
                    <div className="space-y-2">
                        <Button 
                          onClick={generateReport} 
                          disabled={isGenerating || !selectedStudentId} 
                          className="w-full bg-indigo-600 hover:bg-indigo-700 h-11 rounded-xl font-bold text-white shadow-sm transition-all flex items-center justify-center"
                        >
                            {isGenerating ? <Loader2 className="animate-spin mr-2 h-4 w-4"/> : <Search className="mr-2 h-4 w-4"/>} Compile {activeSeriesOption.shortLabel}
                        </Button>
                    </div>
                </CardContent>
            </Card>

            {/* Class Summary widgets */}
            {classId && classSummary && (
                <Card className="border border-emerald-100 shadow-md rounded-[2rem] overflow-hidden bg-white">
                    <CardHeader className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 p-6 border-b border-slate-50">
                        <div>
                            <CardTitle className="text-lg flex flex-wrap items-center gap-2 font-black text-slate-800">
                                <GraduationCap className="text-emerald-600 h-5 w-5" /> 
                                Class Status Summary: {classes?.find((c: any) => c.id === classId)?.name || ''}
                                <Badge className="bg-amber-100 text-amber-900 border-amber-300 font-black text-[11px]">
                                    {activeSeriesOption.shortLabel}
                                </Badge>
                                {historicalCohortInfo && (
                                    <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-amber-100 text-amber-800 border border-amber-200 flex items-center gap-1">
                                        <History className="h-3 w-3 text-amber-600" />
                                        {historicalCohortInfo.promotedClassText ? `Promoted to ${historicalCohortInfo.promotedClassText}` : 'Historical Cohort'}
                                    </span>
                                )}
                            </CardTitle>
                            <CardDescription className="text-slate-400">
                                Overview of <strong>{activeSeriesOption.shortLabel}</strong> report cards status for this class ({term}, {academicYear}).
                            </CardDescription>
                        </div>
                        <div className="flex flex-wrap gap-2 items-center">
                            <Button
                                onClick={handleCompileAllClassDrafts}
                                disabled={isCompilingAll || activeStudents.length === 0}
                                variant="outline"
                                className="border-amber-300 bg-amber-50 hover:bg-amber-100 text-amber-950 font-black rounded-xl h-10 px-4 text-xs shadow-xs"
                            >
                                {isCompilingAll ? <Loader2 className="animate-spin mr-2 h-4 w-4" /> : <Sparkles className="mr-2 h-4 w-4 text-amber-600" />}
                                {isCompilingAll ? 'Compiling Class…' : `Compile All ${activeSeriesOption.shortLabel} Drafts`}
                            </Button>
                            {(() => {
                                const compiledCount = classReportCards?.length || 0;
                                const hasNoCards = compiledCount === 0;
                                return (
                                    <TooltipProvider>
                                        <Tooltip>
                                            <TooltipTrigger asChild>
                                                <span tabIndex={0} className={hasNoCards ? "cursor-not-allowed inline-block" : "inline-block"}>
                                                    <Button 
                                                        onClick={handleDownloadAllPDF} 
                                                        disabled={hasNoCards || isExporting} 
                                                        className={cn(
                                                            "bg-indigo-600 hover:bg-indigo-700 font-bold rounded-xl text-white shadow h-10 px-6 text-xs flex items-center transition-all",
                                                            hasNoCards && "opacity-60 cursor-not-allowed pointer-events-none"
                                                        )}
                                                    >
                                                        {isExporting ? <Loader2 className="animate-spin mr-2 h-4 w-4"/> : <Download className="mr-2 h-4 w-4"/>}
                                                        {isExporting && exportProgress > 0 
                                                            ? `Compiling ${exportProgress} / ${compiledCount}...` 
                                                            : `Download Combined PDF (${compiledCount})`}
                                                    </Button>
                                                </span>
                                            </TooltipTrigger>
                                            {hasNoCards && (
                                                <TooltipContent className="bg-slate-900 text-white font-medium text-xs px-3 py-1.5 rounded-lg shadow-xl">
                                                    <p>Compile report cards first</p>
                                                </TooltipContent>
                                            )}
                                        </Tooltip>
                                    </TooltipProvider>
                                );
                            })()}
                            {isAdminOrDirector && (() => {
                                const draftCount = classSummary.drafts.length;
                                const isDraftDisabled = draftCount === 0 || isBulkPublishing;

                                const publishButton = (
                                    <Button 
                                        disabled={isDraftDisabled} 
                                        className={`bg-emerald-600 hover:bg-emerald-700 font-bold rounded-xl text-white shadow h-10 px-6 text-xs transition-all ${draftCount === 0 ? 'opacity-50 cursor-not-allowed' : ''}`}
                                    >
                                        {isBulkPublishing ? (
                                            <Loader2 className="animate-spin mr-2 h-4 w-4" />
                                        ) : (
                                            <ShieldCheck className="mr-2 h-4 w-4" />
                                        )}
                                        {`Bulk Publish Drafts (${draftCount})`}
                                    </Button>
                                );

                                if (draftCount === 0) {
                                    return publishButton;
                                }

                                return (
                                    <AlertDialog>
                                        <AlertDialogTrigger asChild>
                                            {publishButton}
                                        </AlertDialogTrigger>
                                        <AlertDialogContent className="rounded-3xl border-0 shadow-2xl p-6">
                                            <AlertDialogHeader>
                                                <AlertDialogTitle className="font-black text-slate-800">Bulk Publish Report Cards?</AlertDialogTitle>
                                                <AlertDialogDescription className="text-slate-400 text-sm leading-relaxed">
                                                    This will officially sign and publish all **{draftCount}** draft report cards. Parents and students will be notified in-app and can download the files immediately.
                                                </AlertDialogDescription>
                                            </AlertDialogHeader>
                                            <AlertDialogFooter className="gap-2 mt-4">
                                                <AlertDialogCancel className="rounded-xl border border-slate-200 text-slate-600 font-bold">Cancel</AlertDialogCancel>
                                                <AlertDialogAction 
                                                    onClick={handleBulkPublish} 
                                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold rounded-xl"
                                                >
                                                    Publish All Drafts
                                                </AlertDialogAction>
                                            </AlertDialogFooter>
                                        </AlertDialogContent>
                                    </AlertDialog>
                                );
                            })()}
                        </div>
                    </CardHeader>
                    <CardContent className="space-y-6 p-6">
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                            <div className="p-4 rounded-2xl bg-emerald-50/50 border border-emerald-100 flex items-center gap-3">
                                <div className="bg-emerald-100 p-2.5 rounded-full text-emerald-700">
                                    <CheckCircle className="h-5 w-5" />
                                </div>
                                <div>
                                    <p className="text-xs font-black text-emerald-655 uppercase tracking-wider">Published</p>
                                    <p className="text-2xl font-black text-slate-800 mt-0.5">{classSummary.published.length}</p>
                                </div>
                            </div>
                            <div className="p-4 rounded-2xl bg-amber-50/50 border border-amber-100 flex items-center gap-3">
                                <div className="bg-amber-100 p-2.5 rounded-full text-amber-700">
                                    <PenTool className="h-5 w-5" />
                                </div>
                                <div>
                                    <p className="text-xs font-black text-amber-655 uppercase tracking-wider">Drafts Ready</p>
                                    <p className="text-2xl font-black text-slate-800 mt-0.5">{classSummary.drafts.length}</p>
                                </div>
                            </div>
                            <div className="p-4 rounded-2xl bg-slate-50/60 border border-slate-100 flex items-center gap-3">
                                <div className="bg-slate-100 p-2.5 rounded-full text-slate-500">
                                    <AlertCircle className="h-5 w-5" />
                                </div>
                                <div>
                                    <p className="text-xs font-black text-slate-500 uppercase tracking-wider">Not Compiled</p>
                                    <p className="text-2xl font-black text-slate-800 mt-0.5">{classSummary.missing.length}</p>
                                </div>
                            </div>
                        </div>

                        {/* List breakdown scrollables */}
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6 pt-4 border-t border-slate-100">
                            <div>
                                <h4 className="text-xs font-black text-emerald-700 mb-2 uppercase tracking-widest">Published ({classSummary.published.length})</h4>
                                <ScrollArea className="h-36 border border-slate-100 rounded-xl p-3 bg-white shadow-inner">
                                    {classSummary.published.length > 0 ? (
                                        classSummary.published.map(({ student }: any) => (
                                            <div key={student.uid} className="text-xs py-2 border-b border-slate-50 last:border-0 font-semibold text-slate-700 flex items-center gap-2">
                                                <span className="h-1.5 w-1.5 rounded-full bg-emerald-500"></span>
                                                {student.firstName} {student.lastName}
                                            </div>
                                        ))
                                    ) : (
                                        <p className="text-xs text-slate-400 italic p-2">No published report cards.</p>
                                    )}
                                </ScrollArea>
                            </div>
                            <div>
                                <h4 className="text-xs font-black text-amber-700 mb-2 uppercase tracking-widest">Drafts Ready ({classSummary.drafts.length})</h4>
                                <ScrollArea className="h-36 border border-slate-100 rounded-xl p-3 bg-white shadow-inner">
                                    {classSummary.drafts.length > 0 ? (
                                        classSummary.drafts.map(({ student }: any) => (
                                            <div key={student.uid} className="text-xs py-1.5 border-b border-slate-50 last:border-0 font-semibold text-slate-700 flex justify-between items-center">
                                                <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-amber-450 animate-pulse"></span> {student.firstName} {student.lastName}</span>
                                                <Button 
                                                    variant="ghost" 
                                                    size="sm" 
                                                    className="h-6 text-[10px] text-indigo-600 font-bold hover:text-indigo-800 hover:bg-indigo-50 px-2 rounded-lg"
                                                    onClick={() => setSelectedStudentId(student.uid)}
                                                >
                                                    View
                                                </Button>
                                            </div>
                                        ))
                                    ) : (
                                        <p className="text-xs text-slate-400 italic p-2">No drafts compiled.</p>
                                    )}
                                </ScrollArea>
                            </div>
                            <div>
                                <h4 className="text-xs font-black text-slate-500 mb-2 uppercase tracking-widest">Not Compiled ({classSummary.missing.length})</h4>
                                <ScrollArea className="h-36 border border-slate-100 rounded-xl p-3 bg-white shadow-inner">
                                    {classSummary.missing.length > 0 ? (
                                        classSummary.missing.map((student: any) => (
                                            <div key={student.uid} className="text-xs py-1.5 border-b border-slate-50 last:border-0 font-semibold text-slate-700 flex justify-between items-center">
                                                <span className="flex items-center gap-2"><span className="h-1.5 w-1.5 rounded-full bg-slate-300"></span> {student.firstName} {student.lastName}</span>
                                                <Button 
                                                    variant="ghost" 
                                                    size="sm" 
                                                    className="h-6 text-[10px] text-indigo-650 font-bold hover:text-indigo-800 hover:bg-indigo-50 px-2 rounded-lg"
                                                    onClick={() => setSelectedStudentId(student.uid)}
                                                >
                                                    Compile
                                                </Button>
                                            </div>
                                        ))
                                    ) : (
                                        <p className="text-xs text-slate-450 italic p-2">All report cards compiled!</p>
                                    )}
                                </ScrollArea>
                            </div>
                        </div>
                    </CardContent>
                </Card>
            )}

            {processedReport && (
                <div className="space-y-6 animate-in slide-in-from-top-4 duration-500">
                    {/* Final Remarks card */}
                    <Card className="border border-orange-100 shadow-md rounded-[2rem] overflow-hidden bg-white">
                        <CardHeader className="border-b border-slate-50 bg-slate-50/10 p-6">
                            <CardTitle className="text-base font-black text-slate-800">Review Comments & Actions</CardTitle>
                            <CardDescription className="text-slate-400">Add final remarks, generate AI drafts, and publish terminal reports.</CardDescription>
                        </CardHeader>
                        <CardContent className="grid grid-cols-1 md:grid-cols-2 gap-6 p-6">
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Class Teacher's Name (Shown below signature)</Label>
                                    <Input
                                        placeholder="e.g. Mr. Kwame Mensah"
                                        value={classTeacherNameInput}
                                        onChange={(e) => setClassTeacherNameInput(e.target.value)}
                                        disabled={(!isTeacher && !isAdminOrDirector) || (processedReport?.status === 'Published' && !isAdminOrDirector)}
                                        className="rounded-xl border border-slate-200 focus-visible:ring-indigo-500 shadow-sm text-sm h-10"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <div className="flex justify-between items-center">
                                        <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Class Teacher's Remark</Label>
                                        <Button 
                                            variant="ghost" size="sm" 
                                            className="text-purple-650 hover:text-purple-800 hover:bg-purple-50 h-7 px-2.5 rounded-lg text-[10px] font-bold gap-1 transition-all" 
                                            onClick={() => handleGenerateComment('Teacher')}
                                            disabled={isGeneratingTeacherComment || (!isTeacher && !isAdminOrDirector)}
                                        >
                                            {isGeneratingTeacherComment ? <Loader2 className="h-3 w-3 animate-spin"/> : <Sparkles className="h-3 w-3 text-purple-600 animate-pulse"/>}
                                            AI Draft (1 credit)
                                        </Button>
                                    </div>
                                    <Textarea 
                                      placeholder="Type class teacher remarks..." 
                                      value={classTeacherComment} 
                                      onChange={(e) => setClassTeacherComment(e.target.value)} 
                                      rows={4} 
                                      disabled={(!isTeacher && !isAdminOrDirector) || (processedReport?.status === 'Published' && !isAdminOrDirector)}
                                      className="rounded-xl border border-slate-200 focus-visible:ring-indigo-500 shadow-sm text-sm"
                                    />
                                </div>
                            </div>
                            <div className="space-y-3">
                                <div className="space-y-1.5">
                                    <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Headmaster / Headmistress Name (Shown below signature)</Label>
                                    <Input
                                        placeholder="e.g. Mrs. Abena Osei (default set in School Profile)"
                                        value={headmasterNameInput}
                                        onChange={(e) => setHeadmasterNameInput(e.target.value)}
                                        disabled={!isAdminOrDirector}
                                        className="rounded-xl border border-slate-200 focus-visible:ring-indigo-500 shadow-sm text-sm h-10"
                                    />
                                </div>
                                <div className="space-y-2">
                                    <div className="flex justify-between items-center">
                                        <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Headmaster's Remark</Label>
                                        <Button 
                                            variant="ghost" size="sm" 
                                            className="text-purple-650 hover:text-purple-800 hover:bg-purple-50 h-7 px-2.5 rounded-lg text-[10px] font-bold gap-1 transition-all" 
                                            onClick={() => handleGenerateComment('Headmaster')}
                                            disabled={isGeneratingHeadmasterComment || !isAdminOrDirector}
                                        >
                                            {isGeneratingHeadmasterComment ? <Loader2 className="h-3 w-3 animate-spin"/> : <Sparkles className="h-3 w-3 text-purple-600 animate-pulse"/>}
                                            AI Draft (1 credit)
                                        </Button>
                                    </div>
                                    <Textarea 
                                      placeholder="Type headmaster comments..." 
                                      value={headmasterComment} 
                                      onChange={(e) => setHeadmasterComment(e.target.value)} 
                                      rows={4} 
                                      disabled={!isAdminOrDirector}
                                      className="rounded-xl border border-slate-200 focus-visible:ring-indigo-500 shadow-sm text-sm"
                                    />
                                </div>
                            </div>
                            {!isSingleExamSeries && (isTermMatch(term, 'Third Term') || isTermMatch(term, '3') || promotionDecision) && (
                                <div className="col-span-1 md:col-span-2 border-t border-slate-100 pt-6 grid grid-cols-1 md:grid-cols-2 gap-6">
                                    <div className="space-y-2">
                                        <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Promotion Decision</Label>
                                        <Select 
                                            value={promotionDecision} 
                                            onValueChange={(val: any) => {
                                                setPromotionDecision(val);
                                                if (val !== 'Promoted') {
                                                    setPromotedToClassId('');
                                                } else if (!promotedToClassId) {
                                                    const targetPromoted = getPromotedTargetClass(classId, classes || [], `${headmasterComment || ''} ${classTeacherComment || ''}`, targetStudent, activeStudents);
                                                    if (targetPromoted) setPromotedToClassId(targetPromoted.id);
                                                }
                                            }}
                                            disabled={!isTeacher && !isAdminOrDirector}
                                        >
                                            <SelectTrigger className="bg-white border border-slate-200 rounded-xl h-11 focus:ring-indigo-500 shadow-sm">
                                                <SelectValue placeholder="Select Decision" />
                                            </SelectTrigger>
                                            <SelectContent>
                                                <SelectItem value="Promoted">
                                                    Promoted{(() => {
                                                        const targetClassObj = classes?.find((c: any) => c.id === promotedToClassId)
                                                            || getPromotedTargetClass(classId, classes || [], `${headmasterComment || ''} ${classTeacherComment || ''}`, targetStudent, activeStudents);
                                                        return targetClassObj ? ` to ${targetClassObj.name}` : '';
                                                    })()}
                                                </SelectItem>
                                                <SelectItem value="Repeated">Repeated (Repeat Class)</SelectItem>
                                                <SelectItem value="Graduated">Graduated</SelectItem>
                                            </SelectContent>
                                        </Select>
                                    </div>
                                    
                                    {promotionDecision === 'Promoted' && (
                                        <div className="space-y-2 animate-in slide-in-from-top-2">
                                            <Label className="text-xs font-black text-slate-500 uppercase tracking-wider">Promote To Class</Label>
                                            <Select 
                                                value={promotedToClassId || (getPromotedTargetClass(classId, classes || [], `${headmasterComment || ''} ${classTeacherComment || ''}`, targetStudent, activeStudents)?.id || '')} 
                                                onValueChange={setPromotedToClassId}
                                                disabled={!isTeacher && !isAdminOrDirector}
                                            >
                                                <SelectTrigger className="bg-white border border-slate-200 rounded-xl h-11 focus:ring-indigo-500 shadow-sm">
                                                    <SelectValue placeholder="Select Target Class" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {classes?.filter((c: any) => c.id !== classId).sort((a: any, b: any) => a.name.localeCompare(b.name)).map((c: any) => (
                                                        <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                        </div>
                                    )}
                                </div>
                            )}
                        </CardContent>
                        <CardFooter className="justify-end gap-2 bg-slate-50/50 border-t border-slate-100 p-4 flex-wrap">
                            {canViewVersionHistory && selectedStudentId && (
                                <Button
                                    type="button"
                                    variant="outline"
                                    className="rounded-xl font-bold h-10"
                                    onClick={() => {
                                        setIsVersionHistoryOpen(true);
                                        setSelectedHistoricalVersion(null);
                                        void loadVersionHistory();
                                    }}
                                >
                                    <History className="mr-2 h-4 w-4" /> Version History
                                </Button>
                            )}
                            <Button onClick={handleDownloadPDF} disabled={isExporting} variant="secondary" className="rounded-xl font-bold h-10">{isExporting ? <Loader2 className="animate-spin mr-2 h-4 w-4"/> : <Download className="mr-2 h-4 w-4"/>} Download PDF</Button>
                            <Button
                                onClick={handleSaveProgress}
                                disabled={isSaving || processedReport?.status === 'Published'}
                                title={processedReport?.status === 'Published' ? 'Published report cards cannot be downgraded back to Draft' : undefined}
                                className="bg-slate-800 hover:bg-slate-900 rounded-xl font-bold h-10 text-white disabled:opacity-50"
                            >
                                <Save className="mr-2 h-4 w-4"/>
                                {processedReport?.status === 'Published' ? 'Published (Locked)' : 'Save Draft'}
                            </Button>
                            {isAdminOrDirector && (
                                <div className="inline-flex items-center gap-1">
                                    <Button onClick={handlePublish} disabled={isPublishing} className="bg-emerald-600 hover:bg-emerald-700 font-bold rounded-xl h-10 text-white">
                                        {isPublishing ? <Loader2 className="animate-spin h-4 w-4"/> : <ShieldCheck className="mr-2 h-4 w-4"/>}
                                        {processedReport?.status === 'Published' ? 'Update & Re-Sign' : 'Sign & Publish'}
                                    </Button>
                                    <QuickGuideInfoButton
                                        moduleId="report-card-manager"
                                        topicId="update-and-resign"
                                        label="Update and Re-Sign"
                                    />
                                </div>
                            )}
                        </CardFooter>
                    </Card>

                    {/* Styled Mockup Viewport container */}
                    <div className="flex flex-col items-center justify-center bg-slate-800 py-12 px-6 rounded-[2.5rem] border border-slate-700 shadow-inner relative group">
                        <div className="absolute top-4 left-6 flex items-center gap-2 text-slate-400 font-mono text-[10px]">
                            <Eye className="h-3.5 w-3.5 text-slate-500" /> A4 PAGE LIVE VIEWPORT MOCKUP
                        </div>
                        <div className="print:hidden shadow-2xl ring-4 ring-black/40 bg-white scale-[0.7] sm:scale-[0.8] origin-top md:scale-100 transition-all rounded-sm overflow-hidden" style={{ width: '794px' }}>
                            <ReportCardTemplate
                                data={{
                                    ...processedReport,
                                    className: classes?.find((c: any) => c.id === classId)?.name || processedReport?.className || '',
                                    totalStudents: (classRollCount > 0 ? classRollCount : null) || processedReport?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    totalClassStudents: (classRollCount > 0 ? classRollCount : null) || processedReport?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    cohortTotal: (classRollCount > 0 ? classRollCount : null) || processedReport?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    promotionDecision,
                                    promotedToClassId,
                                    promotedToClassName: promotionDecision === 'Promoted'
                                        ? (classes?.find((c: any) => c.id === promotedToClassId)?.name 
                                            || getPromotedTargetClass(classId, classes || [], `${headmasterComment || ''} ${classTeacherComment || ''}`, targetStudent, activeStudents)?.name
                                            || 'Next Class')
                                        : (promotionDecision === 'Repeated' ? (classes?.find((c: any) => c.id === classId)?.name || processedReport?.className) : (promotionDecision === 'Graduated' ? 'Graduated' : ''))
                                }}
                                classTeacherComment={classTeacherComment}
                                headmasterComment={headmasterComment}
                                classTeacherName={classTeacherNameInput.trim() || processedReport?.classTeacherName}
                                headmasterName={headmasterNameInput.trim() || processedReport?.headmasterName || schoolProfile?.headmasterName}
                                caWeight={processedReport?.caWeight ?? CA_WEIGHT}
                                examWeight={processedReport?.examWeight ?? EXAM_WEIGHT}
                            />
                        </div>
                    </div>
                </div>
            )}

            <div
                ref={printRef}
                id="print-area"
                aria-hidden="true"
                className={selectedHistoricalVersion ? 'print:hidden' : undefined}
                style={{ visibility: 'hidden', position: 'absolute', top: 0, left: 0, zIndex: -1, width: '794px', display: 'none', pointerEvents: 'none' }}
            >
                {isPrintingAll && classReportCards && classReportCards.length > 0 ? (
                    classReportCards.map((report: any) => (
                        <div key={report.id} className="print-page-break">
                            <ReportCardTemplate
                                data={{
                                    ...report,
                                    className: classes?.find((c: any) => c.id === classId)?.name || report?.className || '',
                                    totalStudents: (classRollCount > 0 ? classRollCount : null) || report?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    totalClassStudents: (classRollCount > 0 ? classRollCount : null) || report?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    cohortTotal: (classRollCount > 0 ? classRollCount : null) || report?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    schoolWebsite: report.schoolWebsite || report.website || schoolProfile?.website || schoolProfile?.schoolWebsite || '',
                                    website: report.website || report.schoolWebsite || schoolProfile?.website || schoolProfile?.schoolWebsite || '',
                                    gradingSystem: (report.gradingSystem && Array.isArray(report.gradingSystem) && report.gradingSystem.length > 0)
                                        ? report.gradingSystem
                                        : ((schoolProfile?.gradingSystem && Array.isArray(schoolProfile.gradingSystem) && schoolProfile.gradingSystem.length > 0) ? schoolProfile.gradingSystem : null),
                                    logoBase64: batchLogoBase64 || report.logoBase64 || '',
                                    headmasterSigBase64: batchHeadmasterSigBase64 || report.headmasterSigBase64 || '',
                                    teacherSigBase64: batchTeacherSigBase64 || report.teacherSigBase64 || ''
                                }}
                                classTeacherComment={report.classTeacherComment}
                                headmasterComment={report.headmasterComment}
                                classTeacherName={report.classTeacherName}
                                headmasterName={report.headmasterName || schoolProfile?.headmasterName}
                                caWeight={report.caWeight ?? CA_WEIGHT}
                                examWeight={report.examWeight ?? EXAM_WEIGHT}
                            />
                        </div>
                    ))
                ) : (
                    processedReport && (
                        <div className="print-page-break">
                            <ReportCardTemplate
                                data={{
                                    ...processedReport,
                                    className: classes?.find((c: any) => c.id === classId)?.name || processedReport?.className || '',
                                    totalStudents: (classRollCount > 0 ? classRollCount : null) || processedReport?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    totalClassStudents: (classRollCount > 0 ? classRollCount : null) || processedReport?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    cohortTotal: (classRollCount > 0 ? classRollCount : null) || processedReport?.totalStudents || (classSummary ? (classSummary.published.length + classSummary.drafts.length + classSummary.missing.length) : 0),
                                    promotionDecision,
                                    promotedToClassId,
                                    promotedToClassName: promotionDecision === 'Promoted'
                                        ? (classes?.find((c: any) => c.id === promotedToClassId)?.name 
                                            || getPromotedTargetClass(classId, classes || [], `${headmasterComment || ''} ${classTeacherComment || ''}`, targetStudent, activeStudents)?.name
                                            || 'Next Class')
                                        : (promotionDecision === 'Repeated' ? (classes?.find((c: any) => c.id === classId)?.name || processedReport?.className) : (promotionDecision === 'Graduated' ? 'Graduated' : ''))
                                }}
                                classTeacherComment={classTeacherComment}
                                headmasterComment={headmasterComment}
                                classTeacherName={classTeacherNameInput.trim() || processedReport?.classTeacherName}
                                headmasterName={headmasterNameInput.trim() || processedReport?.headmasterName || schoolProfile?.headmasterName}
                                caWeight={processedReport?.caWeight ?? CA_WEIGHT}
                                examWeight={processedReport?.examWeight ?? EXAM_WEIGHT}
                            />
                        </div>
                    )
                )}
            </div>

            {/* ACAD-13: Lightweight Authorised Version History & Preserved Official Archives Modal */}
            {isVersionHistoryOpen && canViewVersionHistory && (
                <div
                    className={cn(
                        "fixed inset-0 z-50 bg-black/60 flex items-center justify-center p-4",
                        selectedHistoricalVersion ? "print:static print:inset-auto print:bg-white print:p-0 print:block" : "print:hidden"
                    )}
                    role="dialog"
                    aria-modal="true"
                    aria-label="Report Card Version History and Preserved Archives"
                >
                    <div className="bg-white rounded-2xl shadow-2xl max-w-4xl w-full max-h-[88vh] overflow-y-auto p-6 space-y-5 print:shadow-none print:max-w-none print:max-h-none print:overflow-visible print:p-0">
                        <div className="flex items-center justify-between border-b pb-3 print:hidden">
                            <div>
                                <h3 className="text-lg font-bold text-slate-900 flex items-center gap-2">
                                    <History className="h-5 w-5 text-indigo-600" />
                                    Official Version History &amp; Preserved Archives
                                </h3>
                                <p className="text-xs text-slate-500">
                                    Authorised tenant-scoped retrieval of current official figures, published amendments, and pre-unlock frozen archives.
                                </p>
                            </div>
                            <Button variant="ghost" size="sm" onClick={() => setIsVersionHistoryOpen(false)}>Close</Button>
                        </div>

                        {processedReport && (
                            <div className="rounded-xl border-2 border-emerald-200 bg-emerald-50/60 p-4 print:hidden">
                                <div className="flex items-center justify-between gap-2 flex-wrap">
                                    <Badge className="bg-emerald-700 text-white">CURRENT OFFICIAL VERSION</Badge>
                                    <span className="text-xs font-mono text-slate-600">
                                        Rev #{processedReport.revisionNumber || 1} · {processedReport.caWeight ?? CA_WEIGHT}/{processedReport.examWeight ?? EXAM_WEIGHT} · {processedReport.digitalFingerprint || 'Unsigned'}
                                    </span>
                                </div>
                                <div className="mt-2 text-sm text-slate-800">
                                    Status: <strong>{processedReport.status || 'Draft'}</strong> · Overall Average: <strong>{processedReport.overallAverage ?? '—'}%</strong> · Position: <strong>{processedReport.classPosition ?? '—'}</strong>
                                </div>
                            </div>
                        )}

                        {versionHistoryStatus === 'loading' ? (
                            <div className="flex items-center justify-center py-8 text-slate-500">
                                <Loader2 className="h-5 w-5 animate-spin mr-2" /> Loading immutable history...
                            </div>
                        ) : versionHistoryStatus === 'permission_denied' ? (
                            <div className="rounded-xl border border-red-200 bg-red-50 p-4 text-sm text-red-900 space-y-2" role="alert">
                                <div className="font-bold">Access Denied</div>
                                <p>{versionHistoryError}</p>
                            </div>
                        ) : versionHistoryStatus === 'error' ? (
                            <div className="rounded-xl border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950 space-y-3" role="alert">
                                <div className="font-bold">Temporary Retrieval Failure</div>
                                <p>{versionHistoryError}</p>
                                <Button size="sm" variant="outline" onClick={() => void loadVersionHistory()}>
                                    Retry Archive Retrieval
                                </Button>
                            </div>
                        ) : (
                            <div className="space-y-4">
                                <div className="print:hidden">
                                    <h4 className="text-sm font-bold text-slate-800 mb-2">Published Report Amendments ({cardRevisions.length})</h4>
                                    {cardRevisions.length === 0 ? (
                                        <p className="text-xs text-slate-500">No published amendments recorded for this report card.</p>
                                    ) : (
                                        <div className="space-y-2">
                                            {cardRevisions.map((rev: any) => (
                                                <div key={rev.id} className="rounded-xl border border-slate-200 p-3 bg-slate-50 text-xs space-y-1">
                                                    <div className="flex items-center justify-between flex-wrap gap-2">
                                                        <span className="font-bold text-slate-900">Superseded Revision #{rev.revisionNumber || rev.id}</span>
                                                        <span className="font-mono text-slate-500">{rev.revisedAt || ''} · Config {rev.previousCaWeight ?? '?'}/{rev.previousExamWeight ?? '?'} ({rev.configRevisionId || 'live'})</span>
                                                    </div>
                                                    <div>Prior Average: <strong>{rev.previousOverallAverage ?? '—'}%</strong> · Prior Total: <strong>{rev.previousOverallTotal ?? '—'}</strong> · Prior Position: <strong>{rev.previousClassPosition ?? '—'}</strong></div>
                                                    <div className="text-amber-800">Correction Reason: <strong>{rev.correctionReason || '—'}</strong> (by {rev.revisedByName || rev.revisedBy || 'Officer'})</div>
                                                    <div className="text-slate-500 font-mono">Prior Signature: {rev.previousHeadmasterName || '—'} · Fingerprint: {rev.previousDigitalFingerprint || '—'}</div>
                                                    <div className="pt-1">
                                                        <Button size="sm" variant="outline" onClick={() => setSelectedHistoricalVersion({ kind: 'amendment', record: rev })}>
                                                            Inspect / Print Preserved Version
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                <div className="print:hidden">
                                    <h4 className="text-sm font-bold text-slate-800 mb-2">Pre-Unlock Preserved Frozen Archives ({preservedArchives.length})</h4>
                                    {preservedArchives.length === 0 ? (
                                        <p className="text-xs text-slate-500">No pre-unlock frozen archives exist for this student.</p>
                                    ) : (
                                        <div className="space-y-2">
                                            {preservedArchives.map((arch: any) => (
                                                <div key={arch.id} className="rounded-xl border border-amber-200 p-3 bg-amber-50/50 text-xs space-y-1">
                                                    <div className="flex items-center justify-between flex-wrap gap-2">
                                                        <span className="font-bold text-slate-900">Original Issued Archive ({arch.termId || arch.term || arch.id})</span>
                                                        <span className="font-mono text-slate-500">Config {arch.caWeight ?? '?'}/{arch.examWeight ?? '?'} ({arch.configRevisionId || 'legacy'})</span>
                                                    </div>
                                                    <div>Issued Average: <strong>{arch.overallAverage ?? '—'}%</strong> · Issued Total: <strong>{arch.overallTotal ?? '—'}</strong> · Position: <strong>{arch.classPosition ?? '—'}</strong></div>
                                                    <div className="text-amber-900">Unlock Reason: <strong>{arch.archivedReason || '—'}</strong> (by {arch.archivedBy || 'Director'})</div>
                                                    <div className="text-slate-500 font-mono">Fingerprint: {arch.digitalFingerprint || '—'}</div>
                                                    <div className="pt-1">
                                                        <Button size="sm" variant="outline" onClick={() => setSelectedHistoricalVersion({ kind: 'archive', record: arch })}>
                                                            Inspect / Print Preserved Archive
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}
                                        </div>
                                    )}
                                </div>

                                {selectedHistoricalVersion && (
                                    <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/40 p-4 space-y-3 print:border-0 print:bg-white print:p-0">
                                        <div className="flex items-center justify-between gap-2 flex-wrap print:hidden">
                                            <strong className="text-sm text-indigo-950">
                                                Preserved Historical Record Preview ({selectedHistoricalVersion.kind === 'archive' ? 'Original Issued Archive' : 'Superseded Published Revision'})
                                            </strong>
                                            <div className="flex items-center gap-2">
                                                <Button size="sm" variant="secondary" onClick={() => window.print()}>
                                                    <Printer className="h-3.5 w-3.5 mr-1" /> Print Preserved View
                                                </Button>
                                                <Button size="sm" variant="ghost" onClick={() => setSelectedHistoricalVersion(null)}>
                                                    Close Preview
                                                </Button>
                                            </div>
                                        </div>
                                        <HistoricalReportCardView
                                            kind={selectedHistoricalVersion.kind}
                                            record={selectedHistoricalVersion.record}
                                        />
                                    </div>
                                )}
                            </div>
                        )}
                    </div>
                </div>
            )}

            <style jsx global>{`
                @media print {
                    /* Layout, A4 sizing and page breaks live in ReportCardTemplate's print CSS. */
                    #print-area {
                        position: static !important;
                        display: block !important;
                        visibility: visible !important;
                        z-index: auto !important;
                        width: auto !important;
                    }
                }
            `}</style>
        </div>
    );
}
