'use client';

/**
 * Bulk Bill Students Wizard (Workstream B — Stage B2).
 *
 * Clearly differentiated from `Print / Download Term Bills (Bulk)` (`BulkTermBillDialog`).
 * Guides finance staff through:
 *   Step 1: Billing Period (Academic Year, Term, Billing Date, Due Date)
 *   Step 2: Student Selection (Whole School / Multiple Classes / Single Class / Selected Students,
 *           search, Active / Not-Yet-Billed / Category filters, manual exclusions)
 *   Step 3: Fee Selection (Multi-select Approved Fee Schedules, optional one-off custom charge,
 *           Director/Admin-only overrides with mandatory reason, optional instalment occurrence key)
 *   Step 4: Authoritative Server-Side Preview (`POST /api/finance/billing/preview`) showing
 *           per-student gross/discount/net lines, duplicate conflicts, review flags, totals by
 *           fee and class, and tamper-resistant previewHash (creates ZERO charges during preview).
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { format } from 'date-fns';
import { AlertTriangle, CheckCircle2, FilePlus2, Loader2, Search, ShieldAlert } from 'lucide-react';
import { useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { formatStudentId } from '@/lib/student-utils';
import type { BulkPreviewResult, PreviewFeeSelection } from '@/lib/bulk-billing-preview';

const getDefaultAcademicYear = () => {
  const y = new Date().getFullYear();
  return `${y}-${y + 1}`;
};

const cedi = (n: number) => `${n < 0 ? '-' : ''}GH₵${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

type TargetScope = 'school' | 'classes' | 'class' | 'selected';

export function BulkBillStudentsDialog({
  schoolId,
  students,
  classes,
  defaultAcademicYear,
  defaultTerm,
}: {
  schoolId: string;
  students: any[];
  classes: Array<{ id: string; name?: string }>;
  defaultAcademicYear?: string;
  defaultTerm?: string;
}) {
  const { user } = useUser();
  const { role } = useRole();
  const { toast } = useToast();
  const isApprover = ['Administrator', 'Director', 'Admin', 'SuperAdmin'].includes(role || '');

  const [open, setOpen] = useState(false);
  const [step, setStep] = useState<1 | 2 | 3 | 4>(1);

  // Step 1: Billing period
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear || getDefaultAcademicYear());
  const [term, setTerm] = useState(defaultTerm || 'Second Term');
  const [billingDate, setBillingDate] = useState(format(new Date(), 'yyyy-MM-dd'));
  const [dueDate, setDueDate] = useState(format(new Date(Date.now() + 14 * 86400000), 'yyyy-MM-dd'));

  // Step 2: Student selection & filters
  const [scope, setScope] = useState<TargetScope>('classes');
  const [selectedClassIds, setSelectedClassIds] = useState<Set<string>>(new Set());
  const [selectedStudentIds, setSelectedStudentIds] = useState<Set<string>>(new Set());
  const [excludedStudentIds, setExcludedStudentIds] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [activeOnly, setActiveOnly] = useState(true);
  const [notYetBilledOnly, setNotYetBilledOnly] = useState(false);
  const [boardingStatus, setBoardingStatus] = useState('');

  // Step 3: Fee schedules & custom charges
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [pickedScheduleIds, setPickedScheduleIds] = useState<Set<string>>(new Set());
  const [occurrenceKey, setOccurrenceKey] = useState('term');
  const [includeCustom, setIncludeCustom] = useState(false);
  const [customFeeType, setCustomFeeType] = useState('Other');
  const [customLabel, setCustomLabel] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [customReason, setCustomReason] = useState('');

  // Step 4: Authoritative preview
  const [preview, setPreview] = useState<BulkPreviewResult | null>(null);
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);

  const classMap = useMemo(() => new Map((classes || []).map(c => [c.id, c.name || c.id])), [classes]);
  const nameOf = (s: any) => `${s?.firstName || ''} ${s?.lastName || ''}`.trim() || s?.name || 'Student';

  const loadApprovedSchedules = useCallback(async () => {
    if (!user || !schoolId) return;
    setLoadingSchedules(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/finance/fee-schedules?schoolId=${encodeURIComponent(schoolId)}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.schedules)) {
        setSchedules(data.schedules.filter((s: any) => s.status === 'Approved'));
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingSchedules(false);
    }
  }, [user, schoolId]);

  useEffect(() => {
    if (open) {
      loadApprovedSchedules();
      setPreview(null);
      setPreviewError(null);
    }
  }, [open, loadApprovedSchedules]);

  const filteredStudents = useMemo(() => {
    const q = search.trim().toLowerCase();
    return (students || []).filter(s => {
      if (activeOnly && s.enrollmentStatus && s.enrollmentStatus !== 'Active') return false;
      if (boardingStatus && String(s.boardingStatus || '').toLowerCase() !== boardingStatus.toLowerCase()) return false;
      if (scope === 'classes' || scope === 'class') {
        if (selectedClassIds.size > 0 && !selectedClassIds.has(String(s.classId || ''))) return false;
      }
      if (q && !nameOf(s).toLowerCase().includes(q) && !String(formatStudentId(s)).toLowerCase().includes(q)) return false;
      return true;
    });
  }, [students, activeOnly, boardingStatus, scope, selectedClassIds, search]);

  const targetCount = useMemo(() => {
    if (scope === 'selected') return selectedStudentIds.size;
    return filteredStudents.filter(s => !excludedStudentIds.has(String(s.uid || s.id))).length;
  }, [scope, selectedStudentIds, filteredStudents, excludedStudentIds]);

  const runPreview = async () => {
    if (!user || !schoolId) return;
    setPreviewBusy(true);
    setPreviewError(null);
    try {
      const feeItems: PreviewFeeSelection[] = Array.from(pickedScheduleIds).map(id => ({
        scheduleId: id,
        occurrenceKey: occurrenceKey.trim() || 'term',
      }));
      if (includeCustom && customFeeType.trim() && customAmount.trim() !== '') {
        feeItems.push({
          customFeeType: customFeeType.trim(),
          customLabel: customLabel.trim() || customFeeType.trim(),
          customAmount: Number(customAmount),
          occurrenceKey: occurrenceKey.trim() || 'term',
          overrideReason: customReason.trim(),
        });
      }
      if (feeItems.length === 0) {
        setPreviewError('Select at least one approved fee schedule or enter a custom charge.');
        setPreviewBusy(false);
        return;
      }

      const token = await user.getIdToken();
      const res = await fetch('/api/finance/billing/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          schoolId,
          academicYear,
          term,
          billingDate,
          dueDate,
          targetScope: scope,
          classIds: Array.from(selectedClassIds),
          studentIds: Array.from(selectedStudentIds),
          excludedStudentIds: Array.from(excludedStudentIds),
          filters: {
            activeOnly,
            notYetBilledOnly,
            boardingStatus: boardingStatus || undefined,
          },
          feeItems,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Preview failed.');
      setPreview(data.preview);
      setStep(4);
    } catch (e: any) {
      setPreviewError(e?.message || 'Could not generate authoritative preview.');
      toast({ variant: 'destructive', title: 'Preview Error', description: e?.message || 'Preview failed.' });
    } finally {
      setPreviewBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button className="bg-emerald-600 hover:bg-emerald-700 text-white shadow-sm font-semibold" data-testid="bulk-bill-students-trigger">
          <FilePlus2 className="mr-2 h-4 w-4" /> Bulk Bill Students
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Bulk Bill Students (Authoritative Preview &amp; Posting)</DialogTitle>
          <DialogDescription>
            Select billing period, eligible students, and approved fee schedules. Preview runs server-side and creates zero charges until confirmed.
          </DialogDescription>
        </DialogHeader>

        {/* Step Indicator */}
        <div className="flex flex-wrap gap-2 border-b pb-3">
          {([
            [1, '1. Period'],
            [2, '2. Students'],
            [3, '3. Fees'],
            [4, '4. Authoritative Preview'],
          ] as const).map(([n, title]) => (
            <Button
              key={n}
              size="sm"
              variant={step === n ? 'default' : 'outline'}
              onClick={() => (n < 4 || preview ? setStep(n) : runPreview())}
              disabled={n === 4 && previewBusy}
            >
              {title}
            </Button>
          ))}
        </div>

        {/* STEP 1: PERIOD */}
        {step === 1 && (
          <div className="space-y-4">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Academic Year</Label>
                <Input value={academicYear} onChange={e => setAcademicYear(e.target.value)} placeholder="2025-2026" />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Academic Term</Label>
                <select value={term} onChange={e => setTerm(e.target.value)} className="h-10 w-full rounded-md border px-3 text-sm">
                  <option value="First Term">First Term</option>
                  <option value="Second Term">Second Term</option>
                  <option value="Third Term">Third Term</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Billing Date</Label>
                <Input type="date" value={billingDate} onChange={e => setBillingDate(e.target.value)} />
              </div>
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Payment Due Date</Label>
                <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} />
              </div>
            </div>
            <div className="flex justify-end">
              <Button onClick={() => setStep(2)}>Next: Select Students</Button>
            </div>
          </div>
        )}

        {/* STEP 2: STUDENTS */}
        {step === 2 && (
          <div className="space-y-4">
            <div className="flex flex-wrap gap-2">
              {([
                ['school', 'Whole School'],
                ['classes', 'Multiple Classes'],
                ['selected', 'Selected Students'],
              ] as const).map(([val, lbl]) => (
                <Button key={val} size="sm" variant={scope === val ? 'default' : 'outline'} onClick={() => setScope(val)}>
                  {lbl}
                </Button>
              ))}
            </div>

            {scope === 'classes' && (
              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Choose Classes ({selectedClassIds.size} selected)</Label>
                <div className="flex flex-wrap gap-2 rounded-lg border p-2.5">
                  {(classes || []).map(c => (
                    <label key={c.id} className="flex items-center gap-1.5 rounded border bg-slate-50 px-2.5 py-1 text-xs cursor-pointer">
                      <input
                        type="checkbox"
                        checked={selectedClassIds.has(c.id)}
                        onChange={e => setSelectedClassIds(prev => {
                          const next = new Set(prev);
                          e.target.checked ? next.add(c.id) : next.delete(c.id);
                          return next;
                        })}
                      />
                      {c.name || c.id}
                    </label>
                  ))}
                </div>
              </div>
            )}

            <div className="flex flex-wrap items-center gap-4 text-xs">
              <label className="flex items-center gap-2 font-semibold"><Switch checked={activeOnly} onCheckedChange={setActiveOnly} /> Active students only</label>
              <label className="flex items-center gap-2 font-semibold"><Switch checked={notYetBilledOnly} onCheckedChange={setNotYetBilledOnly} /> Hide already-billed</label>
              <select value={boardingStatus} onChange={e => setBoardingStatus(e.target.value)} className="h-8 rounded border px-2 text-xs">
                <option value="">All categories (Day &amp; Boarding)</option>
                <option value="Day">Day only</option>
                <option value="Boarding">Boarding only</option>
              </select>
            </div>

            <div className="space-y-2 rounded-lg border p-3">
              <div className="flex items-center gap-2">
                <Search className="h-4 w-4 text-slate-400" />
                <Input placeholder="Search student name or ID…" value={search} onChange={e => setSearch(e.target.value)} className="h-8" />
                <Badge variant="outline">{targetCount} eligible</Badge>
              </div>
              <div className="max-h-44 overflow-y-auto grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                {filteredStudents.slice(0, 80).map(s => {
                  const uid = String(s.uid || s.id);
                  const checked = scope === 'selected' ? selectedStudentIds.has(uid) : !excludedStudentIds.has(uid);
                  return (
                    <label key={uid} className="flex items-center justify-between rounded border px-2 py-1 bg-white cursor-pointer">
                      <span className="flex items-center gap-1.5">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={e => {
                            if (scope === 'selected') {
                              setSelectedStudentIds(prev => { const n = new Set(prev); e.target.checked ? n.add(uid) : n.delete(uid); return n; });
                            } else {
                              setExcludedStudentIds(prev => { const n = new Set(prev); e.target.checked ? n.delete(uid) : n.add(uid); return n; });
                            }
                          }}
                        />
                        <span className="font-medium">{nameOf(s)}</span>
                      </span>
                      <span className="text-[10px] text-slate-400">{classMap.get(s.classId) || 'Unassigned'}</span>
                    </label>
                  );
                })}
              </div>
            </div>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(1)}>Back</Button>
              <Button onClick={() => setStep(3)} disabled={targetCount === 0}>Next: Select Fees ({targetCount} students)</Button>
            </div>
          </div>
        )}

        {/* STEP 3: FEES */}
        {step === 3 && (
          <div className="space-y-4">
            <div className="space-y-2">
              <Label className="text-xs font-bold">Approved Fee Schedules (Select one or multiple)</Label>
              {loadingSchedules ? (
                <div className="flex items-center gap-2 text-xs text-slate-500 py-3"><Loader2 className="h-4 w-4 animate-spin" /> Loading approved schedules…</div>
              ) : schedules.length === 0 ? (
                <p className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
                  No approved fee schedules configured yet. Configure and approve fee schedules in Finance Settings, or add an authorised one-off charge below.
                </p>
              ) : (
                <div className="space-y-1.5">
                  {schedules.map(s => (
                    <label key={s.id} className="flex items-center justify-between rounded-lg border p-2.5 text-sm cursor-pointer hover:bg-slate-50">
                      <span className="flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={pickedScheduleIds.has(s.id)}
                          onChange={e => setPickedScheduleIds(prev => { const n = new Set(prev); e.target.checked ? n.add(s.id) : n.delete(s.id); return n; })}
                        />
                        <span className="font-semibold">{s.label || s.feeType}</span>
                        <Badge variant="outline" className="text-[10px]">v{s.version || 1}</Badge>
                        <span className="text-xs text-slate-500">({s.term} {s.academicYear})</span>
                      </span>
                      <span className="font-bold tabular-nums">{cedi(Number(s.defaultAmount || 0))}</span>
                    </label>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 rounded-lg border p-3 bg-slate-50/70">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Occurrence Key (for instalments / one-offs)</Label>
                <Input value={occurrenceKey} onChange={e => setOccurrenceKey(e.target.value)} placeholder="term (or inst-1, inst-2)" className="h-8 bg-white text-xs" />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <Switch checked={includeCustom} onCheckedChange={setIncludeCustom} />
                <Label className="text-xs font-bold">Add one-off custom charge</Label>
              </div>
              {includeCustom && (
                <>
                  <Input placeholder="Fee type (e.g. Excursion)" value={customFeeType} onChange={e => setCustomFeeType(e.target.value)} className="h-8 bg-white text-xs" />
                  <Input placeholder="Amount (GH₵)" type="number" min="0" step="0.01" value={customAmount} onChange={e => setCustomAmount(e.target.value)} className="h-8 bg-white text-xs" />
                  <Input placeholder="Label / description" value={customLabel} onChange={e => setCustomLabel(e.target.value)} className="h-8 bg-white text-xs" />
                  <Input placeholder="Authorisation justification (required)" value={customReason} onChange={e => setCustomReason(e.target.value)} className="h-8 bg-white text-xs" />
                </>
              )}
            </div>

            {previewError && (
              <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">{previewError}</p>
            )}

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(2)}>Back</Button>
              <Button onClick={runPreview} disabled={previewBusy} className="bg-indigo-600 hover:bg-indigo-700" data-testid="bulk-bill-run-preview">
                {previewBusy && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
                Generate Authoritative Preview
              </Button>
            </div>
          </div>
        )}

        {/* STEP 4: AUTHORITATIVE PREVIEW */}
        {step === 4 && preview && (
          <div className="space-y-4" data-testid="bulk-bill-preview-result">
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 text-xs">
              <div className="rounded-xl border bg-slate-50 p-3"><p className="text-slate-500">Eligible Students</p><p className="text-lg font-black">{preview.summary.eligibleStudents}</p></div>
              <div className="rounded-xl border bg-slate-50 p-3"><p className="text-slate-500">Proposed Records</p><p className="text-lg font-black">{preview.summary.proposedRecords}</p></div>
              <div className="rounded-xl border bg-emerald-50 p-3"><p className="text-emerald-700">Total Net Proposed</p><p className="text-lg font-black text-emerald-800">{cedi(preview.summary.totalNetProposed)}</p></div>
              <div className="rounded-xl border bg-amber-50 p-3"><p className="text-amber-700">Duplicates / Review</p><p className="text-lg font-black text-amber-800">{preview.summary.duplicateConflicts} / {preview.summary.needsReviewCount}</p></div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 text-xs">
              <div className="rounded-lg border p-3 space-y-1">
                <p className="font-bold text-slate-700">Totals by Fee Type</p>
                {preview.totalsByFee.map(f => (
                  <div key={f.feeType + f.label} className="flex justify-between"><span>{f.label} ({f.count})</span><span className="font-semibold tabular-nums">{cedi(f.net)}</span></div>
                ))}
              </div>
              <div className="rounded-lg border p-3 space-y-1">
                <p className="font-bold text-slate-700">Totals by Class</p>
                {preview.totalsByClass.map(c => (
                  <div key={c.classId} className="flex justify-between"><span>{c.className} ({c.studentCount} students)</span><span className="font-semibold tabular-nums">{cedi(c.net)}</span></div>
                ))}
              </div>
            </div>

            <div className="max-h-56 overflow-y-auto rounded-lg border text-xs">
              <table className="w-full text-left">
                <thead className="bg-slate-100 text-[11px] font-bold text-slate-600 sticky top-0">
                  <tr><th className="p-2">Student</th><th className="p-2">Class</th><th className="p-2">Fee</th><th className="p-2 text-right">Net</th><th className="p-2">Status</th></tr>
                </thead>
                <tbody>
                  {preview.lines.slice(0, 100).map((l, idx) => (
                    <tr key={l.billingKey + idx} className="border-t">
                      <td className="p-2 font-medium">{l.studentName} <span className="text-slate-400">({l.studentCode})</span></td>
                      <td className="p-2">{l.className}</td>
                      <td className="p-2">{l.label}</td>
                      <td className="p-2 text-right tabular-nums">{cedi(l.netAmount)}</td>
                      <td className="p-2">
                        {l.status === 'eligible' ? (
                          <span className="inline-flex items-center gap-1 text-emerald-700 font-semibold"><CheckCircle2 className="h-3 w-3" /> Eligible</span>
                        ) : l.status === 'duplicate_conflict' ? (
                          <span className="inline-flex items-center gap-1 text-amber-700 font-semibold"><AlertTriangle className="h-3 w-3" /> {l.reason}</span>
                        ) : (
                          <span className="inline-flex items-center gap-1 text-slate-600"><ShieldAlert className="h-3 w-3" /> {l.reason || l.status}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <p className="text-[11px] text-slate-500">
              Preview snapshot: <code className="font-mono">{preview.previewHash.slice(0, 16)}…</code> · Expires {preview.previewExpiresAt.slice(11, 19)} UTC · {preview.metrics.firestoreQueries} queries / {preview.metrics.documentReads} doc reads · Read-only (0 charges posted).
              {!isApprover && ' Overrides require Director/Admin approval.'}
            </p>

            <div className="flex justify-between">
              <Button variant="outline" onClick={() => setStep(3)}>Adjust Selection</Button>
              <Badge variant="outline" className="py-1.5 px-3 text-xs text-indigo-700 border-indigo-200 bg-indigo-50">
                Authoritative Posting activates in Stage B3
              </Badge>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}
