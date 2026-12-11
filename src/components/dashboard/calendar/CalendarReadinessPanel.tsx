'use client';

/**
 * Calendar readiness for administrators: shows what the attendance-date and daily-levy controls will use, and
 * anything that would refuse registers unexpectedly (expired term, dates the wrong way round, two different
 * sets of term dates, holidays not applied). Read-only; nothing is changed from here.
 */
import { useEffect, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { AlertTriangle, CheckCircle2, Info, ShieldAlert } from 'lucide-react';
import { useFirestore } from '@/firebase';
import { calendarReadiness, type CalendarReadiness } from '@/lib/calendar-readiness';
import { calendarDayDocId } from '@/lib/school-calendar';
import { schoolTodayDateStr } from '@/lib/attendance-date';
import { dayKeyOf } from '@/lib/term';

export function useCalendarReadiness(schoolId: string | null | undefined, refreshKey: unknown = 0): CalendarReadiness | null {
  const firestore = useFirestore();
  const [result, setResult] = useState<CalendarReadiness | null>(null);
  useEffect(() => {
    if (!firestore || !schoolId) return;
    let live = true;
    (async () => {
      const [school, settings, holidays, days] = await Promise.all([
        getDoc(doc(firestore, 'schools', schoolId)).catch(() => null),
        getDoc(doc(firestore, 'schoolSettings', schoolId)).catch(() => null),
        getDocs(query(collection(firestore, 'school_calendar'), where('schoolId', '==', schoolId), where('type', '==', 'Holiday'))).catch(() => null),
        getDocs(query(collection(firestore, 'schoolCalendarDays'), where('schoolId', '==', schoolId))).catch(() => null),
      ]);
      if (!live) return;
      const have = new Set((days?.docs || []).map(d => d.id));
      const unapplied = (holidays?.docs || []).filter(h => {
        const k = dayKeyOf((h.data() as any).date);
        return k && !have.has(calendarDayDocId(schoolId, k));
      }).length;
      setResult(calendarReadiness({
        school: school?.exists() ? (school.data() as any) : null,
        settings: settings?.exists() ? (settings.data() as any) : null,
        today: schoolTodayDateStr(),
        unappliedLegacyHolidays: unapplied,
      }));
    })();
    return () => { live = false; };
  }, [firestore, schoolId, refreshKey]);
  return result;
}

export function CalendarReadinessPanel({ readiness }: { readiness: CalendarReadiness | null }) {
  if (!readiness) return null;
  const tone = readiness.status === 'blocking' ? 'border-rose-300 bg-rose-50 text-rose-900'
    : readiness.status === 'attention' ? 'border-amber-300 bg-amber-50 text-amber-900' : 'border-emerald-200 bg-emerald-50 text-emerald-900';
  const Icon = readiness.status === 'blocking' ? ShieldAlert : readiness.status === 'attention' ? AlertTriangle : CheckCircle2;
  return (
    <div data-testid="calendar-readiness" data-status={readiness.status} className={`rounded-xl border p-3 text-sm ${tone}`}>
      <p className="flex items-center gap-2 font-bold">
        <Icon className="h-4 w-4" />
        {readiness.status === 'ready' ? 'Calendar ready for attendance and daily charges'
          : readiness.status === 'blocking' ? 'Calendar problem: registers and daily charges will be refused'
          : 'Calendar needs attention'}
      </p>
      <p className="mt-1 text-xs">Term used for attendance: {readiness.rulesTermStart || 'not set'} to {readiness.rulesTermEnd || 'not set'}.</p>
      {readiness.issues.length > 0 && (
        <ul className="mt-2 space-y-1 text-xs">
          {readiness.issues.map(i => (
            <li key={i.code} className="flex items-start gap-1.5">
              {i.severity === 'info' ? <Info className="mt-0.5 h-3 w-3 shrink-0" /> : <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />}
              <span>{i.message}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
