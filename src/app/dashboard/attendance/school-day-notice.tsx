'use client';

import { useEffect, useState } from 'react';
import { AlertCircle, Ban, CalendarCheck } from 'lucide-react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { dayKeyOf } from '@/lib/term';
import {
  academicDayStatus,
  calendarDayDocId,
  describeAcademicDayStatus,
  type AcademicDayResult,
  type CalendarDayRecord,
} from '@/lib/school-calendar';

interface ProfileFacts {
  termStartDate: string | null;
  termEndDate: string | null;
  schoolWeekDays: unknown;
  legacyHolidays: string[];
}

export interface AcademicDayState {
  /** False until the calendar has been read (or could not be read). */
  loaded: boolean;
  result: AcademicDayResult | null;
  termStartDate: string | null;
  termEndDate: string | null;
}

/**
 * The academic-calendar status of a date for a class: the same decision the Firestore rules apply when the
 * register is saved (functions/src/school-calendar.ts). Legacy single-date Holiday events are included here
 * as well (the rules only see calendar-day records).
 */
export function useAcademicDay(schoolId: string | null | undefined, dayKey: string, classId?: string | null): AcademicDayState {
  const firestore = useFirestore();
  const [facts, setFacts] = useState<ProfileFacts | null>(null);
  const [day, setDay] = useState<{ key: string; record: CalendarDayRecord | null } | null>(null);

  useEffect(() => {
    if (!firestore || !schoolId) return;
    let cancelled = false;
    (async () => {
      try {
        const [schoolSnap, settingsSnap, holidaySnap] = await Promise.all([
          getDoc(doc(firestore, 'schools', schoolId)).catch(() => null),
          getDoc(doc(firestore, 'schoolSettings', schoolId)).catch(() => null),
          getDocs(query(collection(firestore, 'school_calendar'), where('schoolId', '==', schoolId), where('type', '==', 'Holiday'))).catch(() => null),
        ]);
        if (cancelled) return;
        const p: any = { ...(settingsSnap?.exists() ? settingsSnap.data() : {}), ...(schoolSnap?.exists() ? schoolSnap.data() : {}) };
        setFacts({
          termStartDate: dayKeyOf(p.termStartDate) || null,
          termEndDate: dayKeyOf(p.termEndDate) || null,
          schoolWeekDays: p.schoolWeekDays,
          legacyHolidays: (holidaySnap?.docs || []).map(d => dayKeyOf((d.data() as any).date)).filter(Boolean),
        });
      } catch (e) {
        console.warn('Could not read the school calendar for the attendance date check:', e);
      }
    })();
    return () => { cancelled = true; };
  }, [firestore, schoolId]);

  useEffect(() => {
    if (!firestore || !schoolId || !/^\d{4}-\d{2}-\d{2}$/.test(dayKey)) return;
    let cancelled = false;
    getDoc(doc(firestore, 'schoolCalendarDays', calendarDayDocId(schoolId, dayKey)))
      .then(s => { if (!cancelled) setDay({ key: dayKey, record: s.exists() ? (s.data() as CalendarDayRecord) : null }); })
      .catch(() => { if (!cancelled) setDay({ key: dayKey, record: null }); });
    return () => { cancelled = true; };
  }, [firestore, schoolId, dayKey]);

  if (!facts || !day || day.key !== dayKey) return { loaded: false, result: null, termStartDate: null, termEndDate: null };
  let result: AcademicDayResult | null = null;
  try {
    result = academicDayStatus(dayKey, { ...facts, day: day.record, legacyHolidays: facts.legacyHolidays, classId });
  } catch { result = null; }
  return { loaded: true, result, termStartDate: facts.termStartDate, termEndDate: facts.termEndDate };
}

/**
 * Banner for the attendance date. A non-school day blocks a NEW register (the rules refuse it too); an
 * exceptional session is shown with the services the school allowed; missing term dates are flagged.
 */
export function SchoolDayNotice({ dayKey, state, hasExistingRecords = false, canAuthorise = false, overrideReason = '', onOverrideReasonChange }: {
  dayKey: string;
  state: AcademicDayState;
  hasExistingRecords?: boolean;
  canAuthorise?: boolean;
  overrideReason?: string;
  onOverrideReasonChange?: (v: string) => void;
}) {
  const r = state.result;
  if (!state.loaded || !r) return null;

  if (r.attendanceAllowed && (r.status === 'exceptional-day' || r.status === 'vacation-session')) {
    const services = [r.services.canteen && 'canteen', r.services.transport && 'transport'].filter(Boolean).join(' and ');
    return (
      <div data-testid="school-day-notice" data-status={r.status} className="mb-4 flex items-start gap-2.5 rounded-xl border border-sky-300 bg-sky-50 px-4 py-3 text-sm text-sky-900">
        <CalendarCheck className="mt-0.5 h-4 w-4 shrink-0 text-sky-600" />
        <p><span className="font-bold">{dayKey} is {describeAcademicDayStatus(r.status)}.</span> Attendance may be recorded.
          {' '}{services ? `Daily ${services} charges apply for students who use them.` : 'No daily canteen or transport charges are made for this session.'}</p>
      </div>
    );
  }

  if (r.attendanceAllowed) {
    if (!r.termDatesMissing) return null;
    return (
      <div data-testid="school-day-notice" data-status="term-dates-missing" className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900">
        <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
        <p>The term start and end dates are not set in the School Profile, so dates outside the term cannot be checked. Ask an administrator to set them.</p>
      </div>
    );
  }

  return (
    <div data-testid="school-day-notice" data-status={r.status} className="mb-4 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-sm text-rose-900">
      <div className="flex items-start gap-2.5">
        <Ban className="mt-0.5 h-4 w-4 shrink-0 text-rose-600" />
        <div>
          <p><span className="font-bold">{dayKey} is {describeAcademicDayStatus(r.status)}</span>
            {r.status === 'after-closing' && state.termEndDate ? ` (term ended ${state.termEndDate})` : ''}
            {r.status === 'before-reopening' && state.termStartDate ? ` (term starts ${state.termStartDate})` : ''}.
            {' '}{hasExistingRecords
              ? 'A register already exists for this day; corrections to it can still be saved.'
              : 'A routine register cannot be saved and no daily charges are made.'}</p>
          {!hasExistingRecords && (
            <p className="mt-1">If the school held an authorised session, an administrator can add it to the school calendar as an
              exceptional school day or vacation session{canAuthorise ? ', or record this register as an authorised correction below' : ''}.</p>
          )}
          {!hasExistingRecords && canAuthorise && onOverrideReasonChange && (
            <div className="mt-2">
              <label className="text-xs font-bold uppercase tracking-wide text-rose-700" htmlFor="att-override-reason">Reason for authorised correction</label>
              <input id="att-override-reason" data-testid="attendance-override-reason" value={overrideReason} onChange={e => onOverrideReasonChange(e.target.value)}
                className="mt-1 w-full rounded-lg border border-rose-200 bg-white px-3 py-2 text-sm text-slate-800" placeholder="e.g. Register for the inter-school sports day, entered from the paper sheet" />
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
