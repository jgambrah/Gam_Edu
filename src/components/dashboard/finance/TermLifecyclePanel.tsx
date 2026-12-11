'use client';
/**
 * BILL-30: the financial term lifecycle, in Finance Settings. Read-only except for the existing, authorised
 * End of Term action (dry run, then close and roll over), which it re-uses unchanged. It shows which term is
 * active (the rollover activates the incoming term itself), the dates the lifecycle depends on, and the closed
 * terms. It deliberately offers no financial reopening of a closed term: corrections are posted in the current
 * term (see docs/billing/ADVANCE-BILLING-AND-TERM-LIFECYCLE.md §21).
 */
import { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { collection, doc, getDoc, getDocs } from 'firebase/firestore';
import { useFirestore } from '@/firebase';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { AlertTriangle, CalendarClock, CheckCircle2, Loader2, RefreshCw } from 'lucide-react';
import { TermRolloverModal } from '@/components/dashboard/term-rollover-modal';
import { summariseTermLifecycle, type TermLifecycleSummary } from '@/lib/term-lifecycle';
import { schoolTodayDateStr } from '@/lib/attendance-date';

export function TermLifecyclePanel({ schoolId }: { schoolId: string }) {
  const firestore = useFirestore();
  const [summary, setSummary] = useState<TermLifecycleSummary | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    if (!firestore || !schoolId) return;
    setLoading(true);
    setError(null);
    try {
      const [settingsSnap, schoolSnap, termsSnap] = await Promise.all([
        getDoc(doc(firestore, 'schoolSettings', schoolId)),
        getDoc(doc(firestore, 'schools', schoolId)),
        getDocs(collection(firestore, 'schoolSettings', schoolId, 'terms')),
      ]);
      const settings: any = settingsSnap.exists() ? settingsSnap.data() : {};
      const school: any = schoolSnap.exists() ? schoolSnap.data() : {};
      // Same reading as the rollover: the school profile wins, the closed-term list comes from either copy.
      const profile = { ...settings, ...school, rolledOverTermIds: settings.rolledOverTermIds || school.rolledOverTermIds || [] };
      setSummary(summariseTermLifecycle(profile, termsSnap.docs.map(d => ({ id: d.id, data: d.data() })), schoolTodayDateStr()));
    } catch (e: any) {
      setError(e?.message || 'Could not read the term settings.');
    } finally {
      setLoading(false);
    }
  }, [firestore, schoolId]);

  useEffect(() => { load(); }, [load]);

  return (
    <Card className="rounded-3xl border border-slate-200" data-testid="term-lifecycle-panel">
      <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
        <div>
          <CardTitle className="font-black flex items-center gap-2"><CalendarClock className="h-5 w-5 text-indigo-600" /> Term lifecycle</CardTitle>
          <CardDescription>Active term, the dates billing depends on, and closed terms.</CardDescription>
        </div>
        <Button variant="outline" size="sm" onClick={load} disabled={loading} aria-label="Refresh term lifecycle">
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <RefreshCw className="h-4 w-4" />}
        </Button>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        {error && <p className="text-red-700">{error}</p>}
        {summary && (
          <>
            <div className="grid gap-3 sm:grid-cols-3">
              <div className="p-3 rounded-xl border bg-slate-50">
                <p className="text-[10px] uppercase font-bold text-slate-400">Active term</p>
                <p className="font-black text-slate-900" data-testid="active-term">{summary.active?.label || 'Not set'}</p>
                <p className="text-xs text-slate-500">{summary.activeSince ? `From ${summary.activeSince}` : 'Start date not set'}{summary.activeEnds ? ` to ${summary.activeEnds}` : ''}</p>
              </div>
              <div className="p-3 rounded-xl border bg-slate-50">
                <p className="text-[10px] uppercase font-bold text-slate-400">Next re-opening</p>
                <p className="font-black text-slate-900">{summary.nextReopens || 'Not set'}</p>
                <p className="text-xs text-slate-500">Used for next-term bills and as the new term&apos;s start at rollover</p>
              </div>
              <div className="p-3 rounded-xl border bg-slate-50 flex flex-col justify-between gap-2">
                <p className="text-[10px] uppercase font-bold text-slate-400">Close the term</p>
                <TermRolloverModal schoolId={schoolId} onSuccess={load}
                  trigger={<Button size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold w-fit">End of Term (dry run first)</Button>} />
              </div>
            </div>

            {summary.activatedByRollover && (
              <p className="flex items-start gap-2 p-3 rounded-xl border border-emerald-200 bg-emerald-50 text-emerald-900" data-testid="activated-by-rollover">
                <CheckCircle2 className="h-4 w-4 mt-0.5 shrink-0" />
                <span>{summary.activatedByRollover.fromLabel} was closed{summary.activatedByRollover.at ? ` on ${summary.activatedByRollover.at}` : ''} and {summary.active?.label} became the active term in the same step. No separate activation is needed.</span>
              </p>
            )}

            {summary.warnings.map(w => (
              <p key={w} className="flex items-start gap-2 p-3 rounded-xl border border-amber-200 bg-amber-50 text-amber-900">
                <AlertTriangle className="h-4 w-4 mt-0.5 shrink-0" /> <span>{w}</span>
              </p>
            ))}

            <ol className="list-decimal pl-5 space-y-1 text-slate-600 text-xs">
              <li><b>Prepare the incoming term:</b> set its re-opening date in <Link className="underline" href="/dashboard/admin/school-profile">School Profile</Link>; raise its bills with &ldquo;Bill for: Next term&rdquo;. They stay open through the close.</li>
              <li><b>Close the outgoing term and roll over:</b> End of Term — dry run, review, then close. Balances carry as Arrears/Credit Brought Forward; the term&apos;s bills become read-only.</li>
              <li><b>Activate the incoming term:</b> done by the rollover itself. Then set the new term&apos;s closing date and next re-opening date in School Profile.</li>
              <li><b>Correct a closed term:</b> its bills are not reopened. Post the correction in the active term (adjustment, credit or a new bill) so carried arrears, receipts and advance bills stay as they are. A misfiled bill needs the owner-approved procedure (billing doc §4).</li>
              <li><b>Reopen a closed term:</b> not available. The Academic Reports correction window is for grades and attendance; it does not reopen fees.</li>
            </ol>

            <div>
              <p className="text-[10px] uppercase font-bold text-slate-400 mb-1">Closed terms</p>
              {summary.closedTerms.length === 0 ? <p className="text-xs text-slate-500">No term has been closed through the rollover yet.</p> : (
                <div className="overflow-x-auto border rounded-xl">
                  <table className="w-full text-xs">
                    <thead className="bg-slate-50"><tr className="text-left text-slate-500"><th className="p-2">Term</th><th className="p-2">Dates</th><th className="p-2">Closed</th><th className="p-2">Status</th></tr></thead>
                    <tbody>
                      {summary.closedTerms.map(t => (
                        <tr key={t.termId} className="border-t">
                          <td className="p-2 font-semibold">{t.label}</td>
                          <td className="p-2">{t.startDate || '—'} to {t.endDate || '—'}</td>
                          <td className="p-2">{t.financialClosedAt || 'recorded'}</td>
                          <td className="p-2">
                            {t.correction === 'window-open'
                              ? <Badge className="bg-amber-100 text-amber-900 border border-amber-200">Academic correction window{t.correctionUntil ? ` until ${t.correctionUntil}` : ''}</Badge>
                              : <Badge variant="secondary">Closed, read-only</Badge>}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </>
        )}
      </CardContent>
    </Card>
  );
}
