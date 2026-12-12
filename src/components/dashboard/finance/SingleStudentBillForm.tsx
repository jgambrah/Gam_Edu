'use client';

/**
 * Single Student Billing Form (Workstream B — UAT-02).
 *
 * Three clearly separated billing modes sharing the EXACT same authoritative server-side
 * preview & posting engine as Bulk Bill Students:
 *   A. From Approved Fee Schedule (DEFAULT) — auto-resolves class/category rates, version,
 *      approved concessions/exemptions via `POST /api/finance/billing/preview`; read-only amount
 *      for Accountants; Director/Admin-only exceptional override with mandatory justification.
 *   B. One-Off Custom Charge — explicit non-recurring charge with mandatory justification/reference;
 *      server blocks bypassing any active Approved recurring fee schedule for the same period/fee.
 *   C. Opening Balance / Historical Arrears — distinct historical pathway requiring original period
 *      and supporting reference; stamped `Arrears B/F` + `isOpeningBalance: true` + `isCarryForward: true`
 *      so it reports under Section A (Previous Balance), never as new current-term revenue.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertTriangle, CheckCircle2, FileCheck2, History, Loader2, PlusCircle, ShieldAlert } from 'lucide-react';
import { useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useToast } from '@/hooks/use-toast';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import { makeTermStamp } from '@/lib/term';
import type { BulkPreviewResult, PreviewChargeLine } from '@/lib/bulk-billing-preview';

export type SingleBillMode = 'schedule' | 'custom' | 'opening_balance';

const cedi = (n: number) =>
  `${n < 0 ? '-' : ''}GH₵${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const getDefaultAcademicYear = () => {
  const y = new Date().getFullYear();
  return `${y}-${y + 1}`;
};

const CUSTOM_FEE_CATEGORIES = [
  'Admission Fee',
  'Maintenance Fee',
  'Library Fine',
  'Lab Fee',
  'Sports Fee',
  'Excursion / Field Trip',
  'Graduation Fee',
  'Uniform / Books',
  'Other',
];

export interface SingleStudentBillFormProps {
  schoolId: string;
  students: any[];
  classes: Array<{ id: string; name: string }>;
  defaultAcademicYear?: string;
  defaultTerm?: string;
  onSuccess: () => void;
  onCancel?: () => void;
}

export function SingleStudentBillForm({
  schoolId,
  students,
  classes,
  defaultAcademicYear,
  defaultTerm,
  onSuccess,
  onCancel,
}: SingleStudentBillFormProps) {
  const { user } = useUser();
  const { role } = useRole();
  const { toast } = useToast();
  const isApprover = ['Administrator', 'Director', 'Admin', 'SuperAdmin'].includes(role || '');

  const [mode, setMode] = useState<SingleBillMode>('schedule');
  const [studentId, setStudentId] = useState('');
  const [studentQuery, setStudentQuery] = useState('');
  const [academicYear, setAcademicYear] = useState(defaultAcademicYear || getDefaultAcademicYear());
  const [term, setTerm] = useState(defaultTerm || 'Second Term');
  const [dueDate, setDueDate] = useState(new Date(Date.now() + 14 * 86_400_000).toISOString().slice(0, 10));

  // Mode A: Approved Fee Schedule state
  const [schedules, setSchedules] = useState<any[]>([]);
  const [loadingSchedules, setLoadingSchedules] = useState(false);
  const [selectedScheduleId, setSelectedScheduleId] = useState('');
  const [occurrenceKey, setOccurrenceKey] = useState('term');
  const [enableOverride, setEnableOverride] = useState(false);
  const [overrideAmount, setOverrideAmount] = useState('');
  const [overrideReason, setOverrideReason] = useState('');
  const [previewBusy, setPreviewBusy] = useState(false);
  const [previewError, setPreviewError] = useState<string | null>(null);
  const [previewResult, setPreviewResult] = useState<BulkPreviewResult | null>(null);

  // Mode B: One-Off Custom Charge state
  const [customFeeType, setCustomFeeType] = useState('Other');
  const [customDescription, setCustomDescription] = useState('');
  const [customAmount, setCustomAmount] = useState('');
  const [customReference, setCustomReference] = useState('');

  // Mode C: Opening Balance / Historical Arrears state
  const [originalPeriod, setOriginalPeriod] = useState('');
  const [openingAmount, setOpeningAmount] = useState('');
  const [openingReference, setOpeningReference] = useState('');

  const [submitting, setSubmitting] = useState(false);

  const classMap = useMemo(() => new Map((classes || []).map(c => [c.id, c.name || c.id])), [classes]);
  const selectedStudent = useMemo(() => students.find(s => s.uid === studentId || s.id === studentId) || null, [students, studentId]);
  const filteredStudents = useMemo(() => {
    const q = studentQuery.trim().toLowerCase();
    if (!q) return students || [];
    return (students || []).filter(s => {
      const text = `${s.firstName || ''} ${s.lastName || ''} ${s.name || ''} ${s.studentId || ''} ${classMap.get(s.classId) || ''}`.toLowerCase();
      return text.includes(q);
    });
  }, [students, studentQuery, classMap]);
  const currentTermStamp = useMemo(() => makeTermStamp(academicYear, term), [academicYear, term]);

  // Load applicable Approved schedules for the selected school & period
  const loadApprovedSchedules = useCallback(async () => {
    if (!user || !schoolId) return;
    setLoadingSchedules(true);
    try {
      const token = await user.getIdToken();
      const qs = new URLSearchParams({ schoolId, includeHistory: 'false' });
      const res = await fetch(`/api/finance/fee-schedules?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.schedules)) {
        const targetId = currentTermStamp?.termId?.replace(/__/g, '_');
        const approvedForPeriod = data.schedules.filter((s: any) => {
          if (s.status !== 'Approved') return false;
          const sStamp = s.termId ? String(s.termId) : makeTermStamp(s.academicYear, s.term)?.termId;
          if (!targetId || !sStamp) return true;
          return sStamp.replace(/__/g, '_') === targetId;
        });
        setSchedules(approvedForPeriod);
        if (approvedForPeriod.length > 0 && !approvedForPeriod.some((s: any) => s.id === selectedScheduleId)) {
          setSelectedScheduleId(approvedForPeriod[0].id);
        } else if (approvedForPeriod.length === 0) {
          setSelectedScheduleId('');
        }
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingSchedules(false);
    }
  }, [user, schoolId, currentTermStamp?.termId, selectedScheduleId]);

  useEffect(() => {
    if (mode === 'schedule') {
      loadApprovedSchedules();
    }
  }, [mode, academicYear, term, loadApprovedSchedules]);

  // Authoritatively preview the scheduled fee whenever Student + Schedule + Override changes
  const runAuthoritativeSinglePreview = useCallback(async () => {
    if (mode !== 'schedule' || !user || !schoolId || !studentId || !selectedScheduleId) {
      setPreviewResult(null);
      setPreviewError(null);
      return;
    }
    if (enableOverride && (!overrideReason.trim() || overrideAmount.trim() === '')) {
      setPreviewResult(null);
      setPreviewError('Enter both override amount and mandatory justification to preview an override.');
      return;
    }
    setPreviewBusy(true);
    setPreviewError(null);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/billing/preview', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          schoolId,
          academicYear,
          term,
          dueDate,
          targetScope: 'selected',
          studentIds: [studentId],
          feeItems: [
            {
              scheduleId: selectedScheduleId,
              occurrenceKey: occurrenceKey.trim() || 'term',
              ...(isApprover && enableOverride
                ? { overrideAmount: Number(overrideAmount), overrideReason: overrideReason.trim() }
                : {}),
            },
          ],
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not calculate scheduled fee.');
      setPreviewResult(data.preview);
    } catch (e: any) {
      setPreviewResult(null);
      setPreviewError(e?.message || 'Could not calculate scheduled fee.');
    } finally {
      setPreviewBusy(false);
    }
  }, [
    mode,
    user,
    schoolId,
    studentId,
    selectedScheduleId,
    academicYear,
    term,
    dueDate,
    occurrenceKey,
    isApprover,
    enableOverride,
    overrideAmount,
    overrideReason,
  ]);

  useEffect(() => {
    runAuthoritativeSinglePreview();
  }, [runAuthoritativeSinglePreview]);

  const previewLine: PreviewChargeLine | null = previewResult?.lines?.[0] || null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!user || !schoolId || !studentId) {
      toast({ variant: 'destructive', title: 'Select Student', description: 'Please choose a student first.' });
      return;
    }

    let feeItem: Record<string, any>;
    let isOpening = false;

    if (mode === 'schedule') {
      if (!selectedScheduleId) {
        toast({ variant: 'destructive', title: 'No Approved Schedule', description: 'Select an approved fee schedule first.' });
        return;
      }
      if (previewLine && previewLine.status !== 'eligible') {
        toast({
          variant: 'destructive',
          title: 'Cannot Post Scheduled Bill',
          description: previewLine.reason || `Student line status is "${previewLine.status}".`,
        });
        return;
      }
      if (enableOverride && (!isApprover || !overrideReason.trim() || overrideAmount.trim() === '')) {
        toast({ variant: 'destructive', title: 'Override Invalid', description: 'Director/Admin override requires an amount and mandatory reason.' });
        return;
      }
      feeItem = {
        scheduleId: selectedScheduleId,
        occurrenceKey: occurrenceKey.trim() || 'term',
        ...(isApprover && enableOverride
          ? { overrideAmount: Number(overrideAmount), overrideReason: overrideReason.trim() }
          : {}),
      };
    } else if (mode === 'custom') {
      if (!customDescription.trim() || !customReference.trim() || !Number.isFinite(Number(customAmount)) || Number(customAmount) <= 0) {
        toast({
          variant: 'destructive',
          title: 'Incomplete Custom Charge',
          description: 'Enter a valid amount (> 0), description, and supporting justification/reference.',
        });
        return;
      }
      feeItem = {
        customFeeType,
        customLabel: customDescription.trim(),
        customAmount: Number(customAmount),
        occurrenceKey: occurrenceKey.trim() || 'term',
        overrideReason: customReference.trim(),
      };
    } else {
      isOpening = true;
      if (!originalPeriod.trim() || !openingReference.trim() || !Number.isFinite(Number(openingAmount)) || Number(openingAmount) <= 0) {
        toast({
          variant: 'destructive',
          title: 'Incomplete Opening Balance',
          description: 'Enter the original period, supporting reference, and arrears amount (> 0).',
        });
        return;
      }
      feeItem = {
        isOpeningBalance: true,
        originalPeriod: originalPeriod.trim(),
        customFeeType: 'Arrears B/F',
        customLabel: 'Opening Balance / Arrears Brought Forward',
        customAmount: Number(openingAmount),
        occurrenceKey: 'opening_balance',
        overrideReason: `${originalPeriod.trim()} — Ref: ${openingReference.trim()}`,
      };
    }

    setSubmitting(true);
    try {
      const token = await user.getIdToken();
      const billingRequest = {
        schoolId,
        academicYear,
        term,
        dueDate,
        targetScope: 'selected' as const,
        studentIds: [studentId],
        feeItems: [feeItem],
      };

      // Always obtain/verify an authoritative server preview token & hash before posting (AUD-FIN-24 / AUD-FIN-32)
      let activePreview = mode === 'schedule' ? previewResult : null;
      if (!activePreview?.previewHash || !activePreview?.previewToken) {
        const prevRes = await fetch('/api/finance/billing/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(billingRequest),
        });
        const prevData = await prevRes.json();
        if (!prevRes.ok) throw new Error(prevData.error || 'Could not compute authoritative preview.');
        activePreview = prevData.preview;
        const firstLine = activePreview?.lines?.[0];
        if (firstLine && firstLine.status !== 'eligible') {
          throw new Error(firstLine.reason || `Cannot post charge: status is "${firstLine.status}".`);
        }
      }

      const res = await fetch('/api/finance/billing/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          mode: 'single',
          request: billingRequest,
          previewHash: activePreview?.previewHash,
          previewToken: activePreview?.previewToken,
          previewExpiresAt: activePreview?.previewExpiresAt,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to post bill.');
      if (data.result?.postedCount === 0 && data.result?.duplicateConflicts > 0) {
        toast({
          variant: 'destructive',
          title: 'Duplicate Bill Blocked',
          description: 'This student already has an active obligation for this fee and period.',
        });
        return;
      }
      toast({
        title: isOpening ? 'Opening Balance Recorded' : 'Student Bill Posted & Reconciled',
        description: `Posted ${cedi(Number(data.result?.postedTotal || 0))} (Batch ${data.result?.batchId || 'confirmed'}).`,
      });
      onSuccess();
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Billing Error', description: err?.message || 'Failed to post bill.' });
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <form onSubmit={handleSubmit} className="space-y-4" data-testid="single-student-bill-form">
      {/* Mode Selector Tabs (A: Approved Schedule [Default], B: One-Off Custom, C: Opening Balance) */}
      <div className="grid grid-cols-1 sm:grid-cols-3 gap-2" role="tablist" aria-label="Single billing mode">
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'schedule'}
          onClick={() => setMode('schedule')}
          data-testid="single-bill-mode-schedule"
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
            mode === 'schedule'
              ? 'border-emerald-600 bg-emerald-50 text-emerald-900 shadow-sm'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          <FileCheck2 className="h-3.5 w-3.5" /> Approved Fee Schedule
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'custom'}
          onClick={() => setMode('custom')}
          data-testid="single-bill-mode-custom"
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
            mode === 'custom'
              ? 'border-indigo-600 bg-indigo-50 text-indigo-900 shadow-sm'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          <PlusCircle className="h-3.5 w-3.5" /> One-Off Custom Charge
        </button>
        <button
          type="button"
          role="tab"
          aria-selected={mode === 'opening_balance'}
          onClick={() => setMode('opening_balance')}
          data-testid="single-bill-mode-opening"
          className={`flex items-center justify-center gap-1.5 rounded-xl border px-3 py-2 text-xs font-bold transition ${
            mode === 'opening_balance'
              ? 'border-amber-600 bg-amber-50 text-amber-900 shadow-sm'
              : 'border-slate-200 bg-white text-slate-600 hover:bg-slate-50'
          }`}
        >
          <History className="h-3.5 w-3.5" /> Opening Balance / Arrears
        </button>
      </div>

      {/* Shared Student & Financial Period Picker */}
      <div className="space-y-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-bold">Student</Label>
          <Input
            value={studentQuery}
            onChange={e => setStudentQuery(e.target.value)}
            placeholder="Filter student by name, ID, or class..."
            className="h-8 text-xs"
            data-testid="single-bill-student-search"
          />
          <select
            aria-label="Select student"
            value={studentId}
            onChange={e => setStudentId(e.target.value)}
            className="h-9 w-full rounded-md border bg-white px-2.5 text-xs font-medium"
            data-testid="single-bill-student-select"
          >
            <option value="">-- Select Student ({filteredStudents.length} matching) --</option>
            {filteredStudents.map(s => {
              const id = s.uid || s.id;
              const nm = `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.name || id;
              return (
                <option key={id} value={id}>
                  {nm} ({s.studentId || id} · {classMap.get(s.classId) || 'Unassigned'}{s.boardingStatus ? ` · ${s.boardingStatus}` : ''})
                </option>
              );
            })}
          </select>
        </div>

        <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
          <div className="space-y-1">
            <Label className="text-xs font-bold">Academic Year</Label>
            <Input value={academicYear} onChange={e => setAcademicYear(e.target.value)} placeholder="2026-2027" className="h-9 text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold">Term</Label>
            <select value={term} onChange={e => setTerm(e.target.value)} className="h-9 w-full rounded-md border bg-white px-2.5 text-xs">
              <option value="First Term">First Term</option>
              <option value="Second Term">Second Term</option>
              <option value="Third Term">Third Term</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold">Due Date</Label>
            <Input type="date" value={dueDate} onChange={e => setDueDate(e.target.value)} className="h-9 text-xs" />
          </div>
        </div>
      </div>

      {/* MODE A: FROM APPROVED FEE SCHEDULE (DEFAULT) */}
      {mode === 'schedule' && (
        <div className="space-y-3 rounded-xl border border-emerald-200/80 bg-emerald-50/30 p-3.5" data-testid="single-bill-schedule-panel">
          {loadingSchedules ? (
            <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading approved schedules for {term} {academicYear}…</p>
          ) : schedules.length === 0 ? (
            <div className="rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900 space-y-1" data-testid="single-bill-no-schedule">
              <p className="font-bold flex items-center gap-1.5"><AlertTriangle className="h-3.5 w-3.5" /> No Approved Fee Schedules for {term} {academicYear}</p>
              <p>Configure and approve fee schedules in <strong>Finance Settings → Approved Fee Schedules</strong> first, or switch to <strong>One-Off Custom Charge</strong> for an exceptional non-recurring charge.</p>
            </div>
          ) : (
            <>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                <div className="sm:col-span-2 space-y-1">
                  <Label className="text-xs font-bold">Approved Fee Schedule</Label>
                  <select
                    value={selectedScheduleId}
                    onChange={e => setSelectedScheduleId(e.target.value)}
                    className="h-9 w-full rounded-md border bg-white px-2.5 text-xs font-medium"
                    data-testid="single-bill-schedule-select"
                  >
                    {schedules.map(s => {
                      const stuClassName = selectedStudent ? (classMap.get(selectedStudent.classId) || selectedStudent.className || '') : '';
                      const isPicked = s.id === selectedScheduleId;
                      const resolvedAmt = isPicked && previewLine && previewLine.scheduleId === s.id
                        ? `${previewLine.pricingBasis || 'Applicable'}: ${cedi(previewLine.grossAmount)}`
                        : selectedStudent && s.classAmounts && typeof s.classAmounts[selectedStudent.classId] === 'number'
                          ? `${stuClassName || 'Class'}: ${cedi(s.classAmounts[selectedStudent.classId])} (Default ${cedi(Number(s.defaultAmount || 0))})`
                          : `Default ${cedi(Number(s.defaultAmount || 0))}`;
                      return (
                        <option key={s.id} value={s.id}>
                          {s.label || s.feeType} (v{s.version || 1} — {resolvedAmt})
                        </option>
                      );
                    })}
                  </select>
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Occurrence Key</Label>
                  <Input value={occurrenceKey} onChange={e => setOccurrenceKey(e.target.value)} placeholder="term" className="h-9 bg-white text-xs" />
                </div>
              </div>

              {/* Authoritative Calculation Breakdown */}
              {previewBusy && (
                <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Resolving class rate &amp; approved concessions…</p>
              )}
              {previewError && (
                <p className="rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-semibold text-rose-800">{previewError}</p>
              )}
              {previewLine && !previewBusy && (
                <div className="rounded-lg border bg-white p-3 text-xs space-y-2" data-testid="single-bill-resolved-breakdown">
                  <div className="flex flex-wrap items-center justify-between gap-2 border-b pb-2">
                    <div className="flex flex-wrap items-center gap-1.5">
                      <span className="font-bold text-slate-800">{previewLine.label}</span>
                      <Badge variant="outline" className="text-[10px] font-mono">v{previewLine.scheduleVersion || 1}</Badge>
                      {previewLine.pricingBasis && (
                        <Badge
                          className={
                            previewLine.pricingSource === 'schedule_class'
                              ? 'bg-emerald-100 text-emerald-900 hover:bg-emerald-100 text-[10px]'
                              : 'bg-slate-100 text-slate-700 hover:bg-slate-100 text-[10px]'
                          }
                          data-testid="single-bill-pricing-basis"
                        >
                          {previewLine.pricingBasis}
                        </Badge>
                      )}
                    </div>
                    <span className="text-slate-500">
                      Class: <strong>{previewLine.className}</strong>{selectedStudent?.boardingStatus ? ` · ${selectedStudent.boardingStatus}` : ''}
                    </span>
                  </div>
                  <div className="grid grid-cols-3 gap-2 text-center">
                    <div className="rounded-lg bg-slate-50 p-2">
                      <p className="text-[10px] uppercase text-slate-500">Gross Fee</p>
                      <p className="font-bold text-slate-900 tabular-nums" data-testid="single-bill-gross">{cedi(previewLine.grossAmount)}</p>
                    </div>
                    <div className="rounded-lg bg-indigo-50 p-2">
                      <p className="text-[10px] uppercase text-indigo-700">Concession</p>
                      <p className="font-bold text-indigo-900 tabular-nums" data-testid="single-bill-discount">-{cedi(previewLine.discountAmount)}</p>
                    </div>
                    <div className="rounded-lg bg-emerald-50 p-2">
                      <p className="text-[10px] uppercase text-emerald-700">Net Payable</p>
                      <p className="font-black text-emerald-900 tabular-nums" data-testid="single-bill-net">{cedi(previewLine.netAmount)}</p>
                    </div>
                  </div>
                  {previewLine.status !== 'eligible' ? (
                    <p className="rounded-md border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-amber-900 font-semibold flex items-center gap-1.5">
                      <ShieldAlert className="h-3.5 w-3.5 shrink-0" />
                      {previewLine.status === 'duplicate_conflict' ? `Duplicate Blocked: ${previewLine.reason}` : previewLine.reason || previewLine.status}
                    </p>
                  ) : (
                    <p className="text-[11px] text-emerald-700 flex items-center gap-1">
                      <CheckCircle2 className="h-3.5 w-3.5" /> Server-verified against Approved schedule. Amount cannot be edited directly by Accountants.
                    </p>
                  )}
                </div>
              )}

              {/* Director / Admin-only Exceptional Override */}
              {isApprover && (
                <div className="rounded-lg border border-slate-200 bg-white p-2.5 space-y-2">
                  <label className="flex items-center gap-2 text-xs font-bold text-slate-700">
                    <Switch checked={enableOverride} onCheckedChange={setEnableOverride} />
                    Director / Admin Exceptional Amount Override (audited)
                  </label>
                  {enableOverride && (
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                      <Input
                        type="number"
                        min="0"
                        step="0.01"
                        placeholder="Override Amount (GH₵)"
                        value={overrideAmount}
                        onChange={e => setOverrideAmount(e.target.value)}
                        className="h-8 text-xs"
                      />
                      <Input
                        placeholder="Mandatory audit justification"
                        value={overrideReason}
                        onChange={e => setOverrideReason(e.target.value)}
                        className="h-8 text-xs"
                      />
                    </div>
                  )}
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* MODE B: ONE-OFF CUSTOM CHARGE */}
      {mode === 'custom' && (
        <div className="space-y-3 rounded-xl border border-indigo-200/80 bg-indigo-50/30 p-3.5" data-testid="single-bill-custom-panel">
          <p className="text-[11px] text-indigo-900 font-medium">
            For exceptional one-off charges not covered by an Approved recurring fee schedule. The server blocks custom charges that duplicate an active Approved fee type for the same term.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Fee Category</Label>
              <select value={customFeeType} onChange={e => setCustomFeeType(e.target.value)} className="h-9 w-full rounded-md border bg-white px-2.5 text-xs">
                {CUSTOM_FEE_CATEGORIES.map(c => (
                  <option key={c} value={c}>{c}</option>
                ))}
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Amount (GH₵)</Label>
              <Input type="number" min="0.01" step="0.01" value={customAmount} onChange={e => setCustomAmount(e.target.value)} placeholder="0.00" className="h-9 bg-white text-xs" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold">Charge Description</Label>
            <Input value={customDescription} onChange={e => setCustomDescription(e.target.value)} placeholder="e.g. Science Museum Excursion Fee" className="h-9 bg-white text-xs" />
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold">Supporting Justification / Reference (mandatory, audited)</Label>
            <Input value={customReference} onChange={e => setCustomReference(e.target.value)} placeholder="e.g. Memo #2026-14 approved by Headmaster" className="h-9 bg-white text-xs" />
          </div>
        </div>
      )}

      {/* MODE C: OPENING BALANCE / HISTORICAL ARREARS */}
      {mode === 'opening_balance' && (
        <div className="space-y-3 rounded-xl border border-amber-200/80 bg-amber-50/30 p-3.5" data-testid="single-bill-opening-panel">
          <p className="text-[11px] text-amber-950 font-medium">
            Records historical unpaid arrears brought forward (<strong>Section A: Previous Balance</strong> on Term Bills — never counted as new current-term fee revenue). Protected against duplication.
          </p>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Original Period (mandatory)</Label>
              <Input value={originalPeriod} onChange={e => setOriginalPeriod(e.target.value)} placeholder="e.g. 2025-2026 Third Term" className="h-9 bg-white text-xs" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Historical Arrears Amount (GH₵)</Label>
              <Input type="number" min="0.01" step="0.01" value={openingAmount} onChange={e => setOpeningAmount(e.target.value)} placeholder="0.00" className="h-9 bg-white text-xs" />
            </div>
          </div>
          <div className="space-y-1">
            <Label className="text-xs font-bold">Supporting Ledger Reference / Authorisation (mandatory, audited)</Label>
            <Input value={openingReference} onChange={e => setOpeningReference(e.target.value)} placeholder="e.g. Legacy Ledger Folio #42 verified by Director" className="h-9 bg-white text-xs" />
          </div>
        </div>
      )}

      <div className="flex justify-end gap-2 pt-2">
        {onCancel && (
          <Button type="button" variant="outline" onClick={onCancel} disabled={submitting}>Cancel</Button>
        )}
        <Button
          type="submit"
          disabled={
            submitting ||
            !studentId ||
            (mode === 'schedule' && (!selectedScheduleId || previewBusy || (previewLine !== null && previewLine.status !== 'eligible')))
          }
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold"
          data-testid="single-bill-submit"
        >
          {submitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />}
          {mode === 'opening_balance'
            ? 'Record Opening Balance'
            : mode === 'custom'
              ? 'Post One-Off Custom Charge'
              : previewLine?.status === 'eligible'
                ? `Post Approved Fee (${cedi(previewLine.netAmount)})`
                : 'Post Approved Fee'}
        </Button>
      </div>
    </form>
  );
}
