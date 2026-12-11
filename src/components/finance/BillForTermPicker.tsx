'use client';

import { useEffect } from 'react';
import type { UseFormReturn } from 'react-hook-form';
import { CalendarClock } from 'lucide-react';
import { cn } from '@/lib/utils';
import { makeTermStamp, termNumber, defaultBillingTerm, nextTermStamp, currentTermFromProfile, type TermStamp } from '@/lib/term';

/**
 * Which term a NEW bill is for. Schools send next term's bills during the vacation, while the School
 * Profile still points at the term that is closing; such a bill must be stamped with the coming term,
 * or the end-of-term rollover folds it into the arrears brought forward.
 */
export interface BillingTermChoice {
  current: TermStamp;
  next: TermStamp;
  /** The current term has ended (its end date has passed): new bills default to the coming term. */
  defaultIsNext: boolean;
  /** Re-opening date ("yyyy-MM-dd"), used as the due date of next-term bills. */
  reopenDate: string | null;
}

/** Builds the choice from the school profile. `today` is "yyyy-MM-dd". Null when no current term is set. */
export function billingTermChoice(profile: any, today: string): BillingTermChoice | null {
  const current = currentTermFromProfile(profile);
  const def = defaultBillingTerm(profile, today);
  if (!current || !def) return null;
  return {
    current,
    next: nextTermStamp(current),
    defaultIsNext: def.isNextTerm,
    reopenDate: typeof profile?.nextTermDate === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(profile.nextTermDate) ? profile.nextTermDate : null,
  };
}

/** The value the billing forms' Term select uses ("Term 1" / "Term 2" / "Term 3"). */
export const termFormValue = (st: TermStamp) => `Term ${termNumber(st.term) || 1}`;

/** Form defaults (academicYear, term, dueDate) for a new bill. */
export function billingFormDefaults(choice: BillingTermChoice | null | undefined, fallbackYear: string, fallbackTerm: string) {
  if (choice?.defaultIsNext) {
    return {
      academicYear: choice.next.academicYear,
      term: termFormValue(choice.next),
      dueDate: choice.reopenDate ? new Date(`${choice.reopenDate}T00:00:00`) : new Date(),
    };
  }
  return { academicYear: fallbackYear, term: fallbackTerm, dueDate: new Date() };
}

/**
 * "Bill for: This term / Next term" switch for the billing forms. Sets the form's academicYear, term and
 * (for next term) due date = re-opening date. Renders nothing when the school's current term is not set.
 * adjustDueDate=false (editing an existing bill): only the term changes; the due date and an unset term are
 * left exactly as they are.
 */
export function BillForTermPicker({ choice, form, adjustDueDate = true }: { choice?: BillingTermChoice | null; form: UseFormReturn<any>; adjustDueDate?: boolean }) {
  const year = form.watch('academicYear');
  const term = form.watch('term');
  const selectedId = makeTermStamp(year, term)?.termId || '';

  // Keep the forms' academicYear/term filled even when the user never touches the switch.
  useEffect(() => {
    if (!choice || !adjustDueDate) return;
    if (!form.getValues('academicYear') || !form.getValues('term')) {
      const st = choice.defaultIsNext ? choice.next : choice.current;
      form.setValue('academicYear', st.academicYear);
      form.setValue('term', termFormValue(st));
    }
  }, [choice, form, adjustDueDate]);

  if (!choice) return null;

  const pick = (st: TermStamp, isNext: boolean) => {
    form.setValue('academicYear', st.academicYear, { shouldDirty: true });
    form.setValue('term', termFormValue(st), { shouldDirty: true });
    if (!adjustDueDate) return;
    if (isNext && choice.reopenDate) form.setValue('dueDate', new Date(`${choice.reopenDate}T00:00:00`), { shouldDirty: true });
    if (!isNext) form.setValue('dueDate', new Date(), { shouldDirty: true });
  };

  const options: Array<{ st: TermStamp; isNext: boolean; label: string }> = [
    { st: choice.current, isNext: false, label: 'This term' },
    { st: choice.next, isNext: true, label: 'Next term' },
  ];
  const isNextSelected = selectedId === choice.next.termId;
  const recordedElsewhere = selectedId && selectedId !== choice.current.termId && !isNextSelected ? `${term} ${year}` : '';

  return (
    <div className="space-y-1.5" data-testid="bill-for-term">
      <p className="text-sm font-medium">Bill for</p>
      <div className="grid grid-cols-2 gap-2">
        {options.map(o => (
          <button
            key={o.st.termId}
            type="button"
            onClick={() => pick(o.st, o.isNext)}
            aria-pressed={selectedId === o.st.termId}
            className={cn(
              'rounded-lg border px-3 py-2 text-left text-sm transition-colors',
              selectedId === o.st.termId ? 'border-indigo-600 bg-indigo-50 text-indigo-900' : 'border-slate-200 hover:bg-slate-50'
            )}
          >
            <span className="block font-semibold">{o.label}</span>
            <span className="block text-xs text-slate-500">{o.st.term} {o.st.academicYear}</span>
          </button>
        ))}
      </div>
      {recordedElsewhere && <p className="text-[11px] text-slate-500">Currently recorded for {recordedElsewhere}.</p>}
      {isNextSelected ? (
        <p className="flex items-start gap-1.5 text-[11px] text-emerald-700">
          <CalendarClock className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          <span>
            Counted as {choice.next.term} fees (the current bill once school re-opens), not as arrears of {choice.current.term}.
            {choice.reopenDate ? ` Due on the re-opening date, ${choice.reopenDate}.` : ' Set the re-opening date in School Profile so it is used as the due date.'}
          </span>
        </p>
      ) : choice.defaultIsNext ? (
        <p className="text-[11px] text-amber-700">
          {choice.current.term} has ended. Choose &quot;This term&quot; only for a late {choice.current.term} charge: it will be carried forward as arrears at the end-of-term close.
        </p>
      ) : null}
    </div>
  );
}
