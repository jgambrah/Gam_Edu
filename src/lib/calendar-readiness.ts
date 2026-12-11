/**
 * Calendar readiness (billing completion, item C): would the attendance-date and daily-levy controls in
 * firestore.rules behave as the school expects? The controls are NOT relaxed for a school that is not ready;
 * instead the problem is shown to its administrators (and counted by the pre-deployment report) so it can be
 * fixed before, or immediately after, the rules go live.
 *
 * The rules read the term dates from `schools/{id}` and fall back to `schoolSettings/{id}` only when the
 * `schools` document does not exist; dates must be "yyyy-MM-dd" strings to be checked at all.
 */
const KEY = /^\d{4}-\d{2}-\d{2}$/;

export type ReadinessSeverity = 'blocking' | 'warning' | 'info';
export interface ReadinessIssue { code: string; severity: ReadinessSeverity; message: string }
export interface CalendarReadiness {
  status: 'ready' | 'attention' | 'blocking';
  /** The term dates the Firestore rules will use. */
  rulesTermStart: string | null;
  rulesTermEnd: string | null;
  issues: ReadinessIssue[];
}

const asKey = (v: unknown): string | null => (typeof v === 'string' && KEY.test(v) ? v : null);
const daysBetween = (a: string, b: string) => Math.round((Date.parse(`${b}T00:00:00Z`) - Date.parse(`${a}T00:00:00Z`)) / 86400000);

export function calendarReadiness(input: {
  school: Record<string, any> | null;          // schools/{id} (null = no such document)
  settings: Record<string, any> | null;        // schoolSettings/{id}
  today: string;                               // yyyy-MM-dd (school time)
  unappliedLegacyHolidays?: number;            // Holiday events with no schoolCalendarDays record
}): CalendarReadiness {
  const issues: ReadinessIssue[] = [];
  const rulesProfile = input.school ?? input.settings ?? {};
  const rawStart = rulesProfile.termStartDate;
  const rawEnd = rulesProfile.termEndDate;
  const start = asKey(rawStart);
  const end = asKey(rawEnd);

  if (!input.school && !input.settings) {
    issues.push({ code: 'no-profile', severity: 'warning', message: 'No School Profile found: term dates cannot be checked.' });
  }
  if (rawStart != null && rawStart !== '' && !start) issues.push({ code: 'start-format', severity: 'warning', message: 'The term start date is not stored as a calendar date (yyyy-MM-dd); save it again in School Profile.' });
  if (rawEnd != null && rawEnd !== '' && !end) issues.push({ code: 'end-format', severity: 'warning', message: 'The term end date is not stored as a calendar date (yyyy-MM-dd); save it again in School Profile.' });
  if (!start) issues.push({ code: 'start-missing', severity: 'warning', message: 'Term start date not set: registers before re-opening cannot be refused.' });
  if (!end) issues.push({ code: 'end-missing', severity: 'info', message: 'Term end date not set: registers after closing cannot be refused (normal right after a term is opened).' });
  if (start && end && end < start) issues.push({ code: 'end-before-start', severity: 'blocking', message: `The term ends (${end}) before it starts (${start}): every register will be refused.` });
  if (start && end && end >= start && daysBetween(start, end) > 200) issues.push({ code: 'term-too-long', severity: 'warning', message: `The term runs ${daysBetween(start, end)} days (${start} to ${end}); check the dates.` });
  if (end && input.today > end) issues.push({ code: 'term-ended', severity: 'blocking', message: `The term ended on ${end}. New registers and daily charges are refused until the next term is opened (Term Rollover) or the dates are corrected.` });
  if (start && input.today < start && daysBetween(input.today, start) > 0) issues.push({ code: 'before-term', severity: 'info', message: `The term starts on ${start}; registers before then are refused.` });

  // The rules use schools/{id} when it exists; dates kept only in schoolSettings are then ignored.
  if (input.school && input.settings) {
    const sStart = asKey(input.settings.termStartDate);
    const sEnd = asKey(input.settings.termEndDate);
    if ((sStart && sStart !== start) || (sEnd && sEnd !== end)) {
      issues.push({ code: 'profiles-differ', severity: 'warning', message: `School Profile has two different sets of term dates (${start || '—'} to ${end || '—'} is used for attendance; ${sStart || '—'} to ${sEnd || '—'} is not). Save the School Profile again.` });
    }
  }
  if (input.unappliedLegacyHolidays && input.unappliedLegacyHolidays > 0) {
    issues.push({ code: 'holidays-unapplied', severity: 'warning', message: `${input.unappliedLegacyHolidays} holiday(s) on the calendar are not applied yet: attendance and daily charges are still allowed on them. Use "Apply holidays" on the School Calendar.` });
  }
  const status = issues.some(i => i.severity === 'blocking') ? 'blocking' : issues.some(i => i.severity === 'warning') ? 'attention' : 'ready';
  return { status, rulesTermStart: start, rulesTermEnd: end, issues };
}
