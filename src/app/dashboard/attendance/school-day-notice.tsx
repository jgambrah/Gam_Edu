'use client';

import { useEffect, useState } from 'react';
import { AlertCircle } from 'lucide-react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { dayKeyOf } from '@/lib/term';
import { describeSchoolDayReasons, schoolDayEligibility, type SchoolDayResult } from '@/lib/school-day-eligibility';

interface SchoolCalendarFacts {
  termStartDate: string | null;
  termEndDate: string | null;
  holidays: string[];
}

/**
 * Advisory banner: warns when the attendance date is outside the term, a weekend or a calendar holiday.
 * It never blocks saving and does not change billing; directors still use billing pauses for closures.
 */
export function SchoolDayNotice({ schoolId, dayKey }: { schoolId: string | null | undefined; dayKey: string }) {
  const firestore = useFirestore();
  const [facts, setFacts] = useState<SchoolCalendarFacts | null>(null);

  useEffect(() => {
    if (!firestore || !schoolId) return;
    let cancelled = false;
    (async () => {
      try {
        const [profileSnap, holidaySnap] = await Promise.all([
          getDoc(doc(firestore, 'schoolSettings', schoolId)),
          getDocs(query(collection(firestore, 'school_calendar'), where('schoolId', '==', schoolId), where('type', '==', 'Holiday'))),
        ]);
        if (cancelled) return;
        const p: any = profileSnap.exists() ? profileSnap.data() : {};
        setFacts({
          termStartDate: dayKeyOf(p.termStartDate) || null,
          termEndDate: dayKeyOf(p.termEndDate) || null,
          holidays: holidaySnap.docs.map(d => dayKeyOf((d.data() as any).date)).filter(Boolean),
        });
      } catch (e) {
        // Advisory only: if the calendar cannot be read, show nothing rather than a false warning.
        console.warn('Could not read the school calendar for the attendance date check:', e);
      }
    })();
    return () => { cancelled = true; };
  }, [firestore, schoolId]);

  if (!facts) return null;
  let result: SchoolDayResult;
  try {
    result = schoolDayEligibility(dayKey, facts);
  } catch {
    return null;
  }
  if (result.isSchoolDay) return null;

  return (
    <div
      data-testid="school-day-notice"
      className="mb-4 flex items-start gap-2.5 rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-sm text-amber-900"
    >
      <AlertCircle className="mt-0.5 h-4 w-4 shrink-0 text-amber-600" />
      <p>
        <span className="font-bold">{dayKey} may not be a school day</span>: {describeSchoolDayReasons(result.reasons)}.
        {' '}Attendance can still be saved, and canteen and transport charges are still created for students marked present.
        If the school was closed, ask a director to set a billing pause for this date before saving.
      </p>
    </div>
  );
}
