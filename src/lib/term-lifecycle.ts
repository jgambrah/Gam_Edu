/**
 * BILL-30: what the financial term lifecycle looks like for a school, read-only.
 *
 * Facts this summary relies on (established from the code, see billing doc §21):
 *  - The rollover (`executeTermFinancialRollover`, Finance Settings → End of Term) closes the outgoing term AND
 *    makes the incoming term active in the same step: it sets `currentTermId`, `term`, `academicYear`,
 *    `termStatus: 'Active'`, the new `termStartDate` (from `nextTermDate`), clears `termEndDate`/`nextTermDate`,
 *    records `lastRolledOverTermId`/`rolledOverTermIds`, and keeps the closed term's dates and `rolloverId` in
 *    `schoolSettings/{school}/terms/{termId}`. There is no separate activation step.
 *  - A closed term's bills are archived (`closedInTermId`). The only existing unlock (`/api/terms/unlock`,
 *    Academic Reports) is an academic correction window; it does not reopen a closed term financially.
 */
import { compareTermIds, currentTermFromProfile, dayKeyOf, stampFromTermId, type TermStamp } from '@/lib/term';

export interface ClosedTermRow {
  termId: string;
  label: string;
  startDate: string;
  endDate: string;
  financialClosedAt: string;
  rolloverId: string | null;
  correction: 'none' | 'window-open' | 'relocked';
  correctionUntil: string;
}

export interface TermLifecycleSummary {
  active: (TermStamp & { label: string }) | null;
  activeSince: string;           // the active term's start date, '' when not set
  activeEnds: string;            // its closing date, '' when not set
  nextReopens: string;           // the following term's re-opening date, '' when not set
  activatedByRollover: { fromTermId: string; fromLabel: string; at: string } | null;
  closedTerms: ClosedTermRow[];
  warnings: string[];
}

const labelOf = (termId: string) => { const s = stampFromTermId(termId); return s ? `${s.term} ${s.academicYear}` : termId; };

export function summariseTermLifecycle(profile: any, termDocs: Array<{ id: string; data: any }>, todayKey: string): TermLifecycleSummary {
  const active = currentTermFromProfile(profile);
  const activeSince = dayKeyOf(profile?.termStartDate);
  const activeEnds = dayKeyOf(profile?.termEndDate);
  const nextReopens = dayKeyOf(profile?.nextTermDate);
  const rolled: string[] = Array.isArray(profile?.rolledOverTermIds) ? profile.rolledOverTermIds : [];
  const last = typeof profile?.lastRolledOverTermId === 'string' ? profile.lastRolledOverTermId : '';

  const closedTerms: ClosedTermRow[] = termDocs
    .filter(t => t.data?.financialClosedAt || t.data?.rolloverId || rolled.includes(t.id))
    .map(t => {
      const d = t.data || {};
      const until = dayKeyOf(d.unlockExpiresAt || d.unlockedUntil);
      const correction: ClosedTermRow['correction'] = d.isUnlockedForCorrection === true ? 'window-open' : d.relockedAt ? 'relocked' : 'none';
      return {
        termId: t.id, label: labelOf(t.id),
        startDate: dayKeyOf(d.startDate), endDate: dayKeyOf(d.endDate),
        financialClosedAt: dayKeyOf(d.financialClosedAt), rolloverId: d.rolloverId || null,
        correction, correctionUntil: correction === 'window-open' ? until : '',
      };
    })
    .sort((a, b) => compareTermIds(b.termId, a.termId));
  // Closed terms recorded only on the profile (closed before term documents were kept).
  rolled.filter(id => !closedTerms.some(c => c.termId === id)).forEach(id => closedTerms.push({
    termId: id, label: labelOf(id), startDate: '', endDate: '', financialClosedAt: '', rolloverId: null, correction: 'none', correctionUntil: '',
  }));
  closedTerms.sort((a, b) => compareTermIds(b.termId, a.termId));

  const warnings: string[] = [];
  if (!active) warnings.push('No current term is set in School Profile. Billing and the rollover need it.');
  if (active && rolled.includes(active.termId)) warnings.push(`${labelOf(active.termId)} is recorded as closed but is still the current term. Check School Profile before billing.`);
  if (active && !activeEnds) warnings.push('This term has no closing date. Set it (and the next re-opening date) in School Profile: the register and the rollover reminders use them, and the rollover clears them for the new term.');
  if (activeSince && activeEnds && activeEnds < activeSince) warnings.push('The closing date is before the start date. Correct the dates in School Profile.');
  if (activeEnds && todayKey > activeEnds && !(active && rolled.includes(active.termId))) warnings.push(`This term ended on ${activeEnds} and has not been closed. Run the End of Term dry run.`);
  if (activeEnds && !nextReopens) warnings.push('The next re-opening date is not set. The rollover uses it as the new term\'s start date and as the due date of carried balances.');

  const lastAt = dayKeyOf(profile?.lastTermRolloverAt);
  return {
    active: active ? { ...active, label: `${active.term} ${active.academicYear}` } : null,
    activeSince, activeEnds, nextReopens,
    activatedByRollover: last && active && last !== active.termId ? { fromTermId: last, fromLabel: labelOf(last), at: lastAt } : null,
    closedTerms,
    warnings,
  };
}
