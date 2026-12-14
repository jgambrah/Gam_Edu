'use client';

/**
 * School Fee Schedules Configuration Card (Workstream B — Stage B2 + UAT-01).
 *
 * UAT-01 operational improvements:
 *  - Defaults to the school's currently applicable Academic Year & Term.
 *  - Main operational list displays ONLY Approved and Draft schedules with clear visual distinction.
 *  - Hides Inactive and Superseded schedules by default behind a collapsible, lazy-loaded
 *    "Show Schedule History (N)" drawer (read-only historical audit inspection; zero deletion).
 *  - Provides Academic Year, Term, and Status filters.
 */
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { CheckCircle2, ChevronDown, ChevronRight, Copy, FileClock, History, Layers, Loader2, Plus, ShieldCheck, XCircle } from 'lucide-react';
import { useFirestore, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Switch } from '@/components/ui/switch';
import type { CopyPreviewResult } from '@/lib/fee-schedule-copy';
import {
  ADMISSION_ITEM_CATALOGUE,
  CHARGE_FREQUENCY_OPTIONS,
  chargeFrequencyLabel,
  resolveEffectiveChargeFrequency,
  type AdmissionCatalogueItem,
  type ChargeFrequency,
} from '@/lib/admission-fee-config';
import { canonicalFeeFamilySlug } from '@/lib/billing-engine';

const getDefaultAcademicYear = () => {
  const y = new Date().getFullYear();
  return `${y}-${y + 1}`;
};

export function FeeSchedulesCard({ schoolId, role }: { schoolId: string; role?: string | null }) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const isApprover = ['Administrator', 'Director', 'Admin', 'SuperAdmin'].includes(role || '');

  const [activeSchedules, setActiveSchedules] = useState<any[]>([]);
  const [historySchedules, setHistorySchedules] = useState<any[]>([]);
  const [historyCount, setHistoryCount] = useState(0);
  const [showHistory, setShowHistory] = useState(false);
  const [loadingHistory, setLoadingHistory] = useState(false);
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  // Filters (default to current school academic year & term once loaded)
  const [filterYear, setFilterYear] = useState<string>('ALL');
  const [filterTerm, setFilterTerm] = useState<string>('ALL');
  const [filterStatus, setFilterStatus] = useState<'ALL_ACTIVE' | 'Approved' | 'Draft'>('ALL_ACTIVE');

  // New schedule form state
  const [feeType, setFeeType] = useState('Tuition Fee');
  const [label, setLabel] = useState('');
  const [academicYear, setAcademicYear] = useState(getDefaultAcademicYear());
  const [term, setTerm] = useState('Second Term');
  const [defaultAmount, setDefaultAmount] = useState('');
  const [compulsory, setCompulsory] = useState(true);
  const [chargeFrequency, setChargeFrequency] = useState<ChargeFrequency>('every_term');
  const [explicitZeroAllowed, setExplicitZeroAllowed] = useState(false);
  const [effectiveDate, setEffectiveDate] = useState(new Date().toISOString().slice(0, 10));
  const [classAmounts, setClassAmounts] = useState<Record<string, string>>({});
  const [boardingAmount, setBoardingAmount] = useState('');
  const [dayAmount, setDayAmount] = useState('');
  const [approveImmediately, setApproveImmediately] = useState(false);

  // Additive New Admission Fee Settings panel state
  const [showAdmissionSettings, setShowAdmissionSettings] = useState(false);
  const [reclassifyingSourceLabel, setReclassifyingSourceLabel] = useState<string | null>(null);
  const scheduleFormRef = useRef<HTMLDivElement | null>(null);

  const focusScheduleForm = () => {
    setTimeout(() => {
      scheduleFormRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
    }, 50);
  };

  // UAT-04: Copy Fee Schedules to Another Term state
  const [showCopyPanel, setShowCopyPanel] = useState(false);
  const [copySrcYear, setCopySrcYear] = useState(getDefaultAcademicYear());
  const [copySrcTerm, setCopySrcTerm] = useState('Second Term');
  const [copyDstYear, setCopyDstYear] = useState(getDefaultAcademicYear());
  const [copyDstTerm, setCopyDstTerm] = useState('Third Term');
  const [copyDstDate, setCopyDstDate] = useState(new Date().toISOString().slice(0, 10));
  const [copySelectedIds, setCopySelectedIds] = useState<Set<string>>(new Set());
  const [copyPreview, setCopyPreview] = useState<CopyPreviewResult | null>(null);
  const [copyApprove, setCopyApprove] = useState(false);
  const [copyConfirmApprove, setCopyConfirmApprove] = useState(false);
  const [copyBusy, setCopyBusy] = useState(false);

  // Load active (Approved + Draft) schedules efficiently (includeHistory=false)
  const loadSchedules = useCallback(async () => {
    if (!user || !schoolId) return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/finance/fee-schedules?schoolId=${encodeURIComponent(schoolId)}&includeHistory=false`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.schedules)) {
        const list = data.schedules;
        setActiveSchedules(list.filter((s: any) => s.status === 'Approved' || s.status === 'Draft'));
        if (typeof data.historyCount === 'number') {
          setHistoryCount(data.historyCount);
        } else {
          const hist = list.filter((s: any) => s.status !== 'Approved' && s.status !== 'Draft');
          setHistoryCount(hist.length);
          setHistorySchedules(hist);
        }
      }
    } catch {
      // handled gracefully
    } finally {
      setLoading(false);
    }
  }, [user, schoolId]);

  const loadHistorySchedules = useCallback(async () => {
    if (!user || !schoolId) return;
    setLoadingHistory(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch(`/api/finance/fee-schedules?schoolId=${encodeURIComponent(schoolId)}&includeHistory=true`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json();
      if (res.ok && Array.isArray(data.schedules)) {
        const hist = data.schedules.filter((s: any) => s.status !== 'Approved' && s.status !== 'Draft');
        setHistorySchedules(hist);
        setHistoryCount(hist.length);
      }
    } catch {
      // handled gracefully
    } finally {
      setLoadingHistory(false);
    }
  }, [user, schoolId]);

  useEffect(() => {
    loadSchedules();
    if (!firestore || !schoolId) return;
    getDocs(query(collection(firestore, 'classes'), where('schoolId', '==', schoolId)))
      .then(s => setClasses(s.docs.map(d => ({ id: d.id, name: String((d.data() as any).name || d.id) }))))
      .catch(() => undefined);
    getDoc(doc(firestore, 'schoolSettings', schoolId))
      .then(snap => {
        if (!snap.exists()) return;
        const d: any = snap.data();
        if (d?.academicYear) {
          setAcademicYear(String(d.academicYear));
          setFilterYear(String(d.academicYear));
        }
        if (d?.term) {
          setTerm(String(d.term));
          setFilterTerm(String(d.term));
        }
      })
      .catch(() => undefined);
  }, [loadSchedules, firestore, schoolId]);

  const toggleHistory = async () => {
    const next = !showHistory;
    setShowHistory(next);
    if (next) await loadHistorySchedules();
  };

  const availableYears = useMemo(() => {
    const set = new Set<string>([academicYear]);
    for (const s of [...activeSchedules, ...historySchedules]) {
      if (s?.academicYear) set.add(String(s.academicYear));
    }
    return Array.from(set).sort().reverse();
  }, [academicYear, activeSchedules, historySchedules]);

  const filteredActive = useMemo(() => {
    return activeSchedules.filter(s => {
      if (filterYear !== 'ALL' && String(s.academicYear || '') !== filterYear) return false;
      if (filterTerm !== 'ALL' && String(s.term || '') !== filterTerm) return false;
      if (filterStatus !== 'ALL_ACTIVE' && s.status !== filterStatus) return false;
      return true;
    });
  }, [activeSchedules, filterYear, filterTerm, filterStatus]);

  const filteredHistory = useMemo(() => {
    return historySchedules.filter(s => {
      if (filterYear !== 'ALL' && String(s.academicYear || '') !== filterYear) return false;
      if (filterTerm !== 'ALL' && String(s.term || '') !== filterTerm) return false;
      return true;
    });
  }, [historySchedules, filterYear, filterTerm]);

  const runCopyPreview = async () => {
    if (!user || !schoolId) return;
    setCopyBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/fee-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'copy_preview',
          schoolId,
          sourceAcademicYear: copySrcYear,
          sourceTerm: copySrcTerm,
          targetAcademicYear: copyDstYear,
          targetTerm: copyDstTerm,
          targetEffectiveDate: copyDstDate,
          scheduleIds: copySelectedIds.size > 0 ? Array.from(copySelectedIds) : undefined,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not preview schedule copy.');
      setCopyPreview(data.preview);
      setCopySelectedIds(new Set((data.preview.items || []).filter((i: any) => i.status === 'copyable').map((i: any) => i.sourceScheduleId)));
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Copy Preview Error', description: e?.message || 'Preview failed.' });
    } finally {
      setCopyBusy(false);
    }
  };

  const runCopyExecute = async () => {
    if (!user || !schoolId || !copyPreview) return;
    if (copyApprove && !copyConfirmApprove) {
      toast({ variant: 'destructive', title: 'Confirmation Required', description: 'Tick the approval confirmation box before Copying & Approving.' });
      return;
    }
    setCopyBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/fee-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'copy_execute',
          schoolId,
          sourceAcademicYear: copySrcYear,
          sourceTerm: copySrcTerm,
          targetAcademicYear: copyDstYear,
          targetTerm: copyDstTerm,
          targetEffectiveDate: copyDstDate,
          scheduleIds: Array.from(copySelectedIds),
          approveImmediately: isApprover && copyApprove,
          confirmApprove: isApprover && copyApprove && copyConfirmApprove,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Copy failed.');
      toast({
        title: 'Fee Schedules Copied',
        description: `Copied ${data.result.copiedCount} schedule(s) as ${data.result.status} to ${copyDstTerm} ${copyDstYear} (skipped ${data.result.skippedConflictCount} conflict(s)). Zero student bills created.`,
      });
      setCopyPreview(null);
      setCopyApprove(false);
      setCopyConfirmApprove(false);
      setShowCopyPanel(false);
      await loadSchedules();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Copy Error', description: e?.message || 'Copy failed.' });
    } finally {
      setCopyBusy(false);
    }
  };

  const handleCreate = async () => {
    if (!user || !schoolId || !feeType.trim()) return;
    setSaving(true);
    try {
      const token = await user.getIdToken();
      const parsedClassAmounts: Record<string, number> = {};
      for (const [cid, val] of Object.entries(classAmounts)) {
        if (val.trim() !== '' && Number.isFinite(Number(val))) parsedClassAmounts[cid] = Number(val);
      }
      const categoryAmounts: Record<string, number> = {};
      if (boardingAmount.trim() !== '' && Number.isFinite(Number(boardingAmount))) categoryAmounts.Boarder = Number(boardingAmount);
      if (dayAmount.trim() !== '' && Number.isFinite(Number(dayAmount))) categoryAmounts.Day = Number(dayAmount);

      const res = await fetch('/api/finance/fee-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          action: 'create',
          schoolId,
          feeType: feeType.trim(),
          label: label.trim() || `${term} ${feeType.trim()}`,
          academicYear,
          term,
          defaultAmount: Number(defaultAmount || 0),
          compulsory,
          chargeFrequency,
          ...(explicitZeroAllowed ? { explicitZeroAllowed: true } : {}),
          effectiveDate,
          classAmounts: parsedClassAmounts,
          categoryAmounts,
          approveImmediately: isApprover && approveImmediately,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Could not create fee schedule.');
      toast({ title: 'Fee Schedule Created', description: `Saved v${data.version} (${data.status}).` });
      setLabel('');
      setDefaultAmount('');
      setChargeFrequency('every_term');
      setExplicitZeroAllowed(false);
      setReclassifyingSourceLabel(null);
      setClassAmounts({});
      setBoardingAmount('');
      setDayAmount('');
      await loadSchedules();
      if (showHistory) await loadHistorySchedules();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'Failed to save schedule.' });
    } finally {
      setSaving(false);
    }
  };

  const handleStatusChange = async (scheduleId: string, action: 'approve' | 'deactivate', scheduleObj?: any) => {
    if (!user || !isApprover) return;
    setSaving(true);
    try {
      const token = await user.getIdToken();
      if (action === 'approve' && scheduleObj?.requiresReview) {
        const droppedIds: string[] = Array.isArray(scheduleObj?.copyExceptions?.droppedClassIds)
          ? scheduleObj.copyExceptions.droppedClassIds
          : [];
        // A dropped key that still names one of this school's classes is remapped to that class at the copied
        // rate (never silently retired); only keys that match no class are confirmed as retired.
        const droppedRates: Record<string, number> = scheduleObj?.copyExceptions?.droppedRates || {};
        const normKey = (v: unknown) => String(v || '').trim().toLowerCase().replace(/\s+/g, ' ');
        const plan: Record<string, { action: 'remap'; targetClassId: string; amount: number } | { action: 'confirm_retired' }> = {};
        const planLines: string[] = [];
        for (const cid of droppedIds) {
          const matches = classes.filter(c => c.id === cid || normKey(c.name) === normKey(cid));
          if (matches.length === 1 && typeof droppedRates[cid] === 'number') {
            plan[cid] = { action: 'remap', targetClassId: matches[0].id, amount: droppedRates[cid] };
            planLines.push(`${cid} -> ${matches[0].name} at GH₵${droppedRates[cid].toFixed(2)}`);
          } else if (matches.length === 0) {
            plan[cid] = { action: 'confirm_retired' };
            planLines.push(`${cid} -> retired (no such class now)`);
          } else {
            toast({ variant: 'destructive', title: 'Resolution Required', description: `"${cid}" matches a class but its rate cannot be mapped automatically. Edit the schedule to set that class's rate.` });
            setSaving(false);
            return;
          }
        }
        const note = typeof window !== 'undefined'
          ? window.prompt(
              `This copied schedule has dropped class rate(s). They will be resolved as follows:\n${planLines.join('\n')}\n\nEnter a resolution note (at least 10 characters) to resolve and approve:`,
            )
          : null;
        if (!note || note.trim().length < 10) {
          toast({ variant: 'destructive', title: 'Resolution Required', description: 'Approval blocked — enter a resolution note of at least 10 characters.' });
          setSaving(false);
          return;
        }
        const resolutions = plan;
        const resolveRes = await fetch('/api/finance/fee-schedules', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            action: 'resolve_exceptions',
            schoolId,
            scheduleId,
            resolutions,
            resolutionNote: note.trim(),
          }),
        });
        const resolveData = await resolveRes.json();
        if (!resolveRes.ok) throw new Error(resolveData.error || 'Could not resolve schedule exceptions.');
      }
      const res = await fetch('/api/finance/fee-schedules', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ action, schoolId, scheduleId }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Status update failed.');
      toast({
        title: action === 'approve' ? 'Schedule Approved' : 'Schedule Deactivated',
        description: action === 'deactivate' ? 'Moved to Schedule History (audit trail preserved).' : 'Now active for Bulk & Single Billing.',
      });
      await loadSchedules();
      if (showHistory) await loadHistorySchedules();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'Update failed.' });
    } finally {
      setSaving(false);
    }
  };

  /** Pre-fills the governed versioned schedule form from an existing schedule to change its frequency without duplicating it. */
  const prefillFromExistingSchedule = (sched: any, targetFreq: ChargeFrequency) => {
    setFeeType(String(sched.feeType || ''));
    setLabel(String(sched.label || sched.feeType || ''));
    if (sched.academicYear) setAcademicYear(String(sched.academicYear));
    if (sched.term) setTerm(String(sched.term));
    setDefaultAmount(String(sched.defaultAmount ?? ''));
    setCompulsory(sched.compulsory !== false);
    setChargeFrequency(targetFreq);
    setExplicitZeroAllowed(sched.explicitZeroAllowed === true);
    if (sched.effectiveDate) setEffectiveDate(String(sched.effectiveDate).slice(0, 10));
    const nextCls: Record<string, string> = {};
    if (sched.classAmounts && typeof sched.classAmounts === 'object') {
      for (const [k, v] of Object.entries(sched.classAmounts)) {
        nextCls[k] = String(v);
      }
    }
    setClassAmounts(nextCls);
    setBoardingAmount(sched.categoryAmounts?.Boarder != null ? String(sched.categoryAmounts.Boarder) : sched.categoryAmounts?.Boarding != null ? String(sched.categoryAmounts.Boarding) : '');
    setDayAmount(sched.categoryAmounts?.Day != null ? String(sched.categoryAmounts.Day) : '');
    setReclassifyingSourceLabel(
      `Creating new version of "${sched.label || sched.feeType}" (${sched.term} ${sched.academicYear}) as ${chargeFrequencyLabel(targetFreq)} — existing rates preserved; historical v${sched.version || 1} stays intact.`,
    );
    toast({
      title: `Loaded "${sched.label || sched.feeType}" as ${chargeFrequencyLabel(targetFreq)}`,
      description: 'Review the pre-filled schedule below and click "Save Schedule" to apply.',
    });
    focusScheduleForm();
  };

  /** Pre-fills the governed schedule form from a reusable admission catalogue item (zero default amount). */
  const prefillFromCatalogueItem = (item: AdmissionCatalogueItem) => {
    setFeeType(item.feeType);
    setLabel(item.suggestedLabel);
    setDefaultAmount('');
    setCompulsory(item.suggestedCompulsory);
    setChargeFrequency(item.suggestedFrequency);
    setExplicitZeroAllowed(false);
    setClassAmounts({});
    setBoardingAmount('');
    setDayAmount('');
    setReclassifyingSourceLabel(
      `Configuring "${item.feeType}" (${chargeFrequencyLabel(item.suggestedFrequency)}) — enter your school's applicable rates and save for approval.`,
    );
    toast({
      title: `Configuring "${item.feeType}"`,
      description: 'Enter your school’s applicable rates in the form below and click "Save Schedule".',
    });
    focusScheduleForm();
  };

  const configuredAdmissionSlugs = useMemo(() => {
    const slugs = new Set<string>();
    for (const s of filteredActive) {
      slugs.add(canonicalFeeFamilySlug(s.feeType || ''));
    }
    return slugs;
  }, [filteredActive]);

  return (
    <Card className="border border-slate-200/80 shadow-sm rounded-2xl overflow-hidden bg-white" data-testid="fee-schedules-card">
      <CardHeader className="bg-slate-50/70 border-b border-slate-100 pb-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl border border-emerald-100">
              <Layers className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-slate-900 font-black tracking-tight text-lg">
                Approved Fee Schedules (Bulk &amp; Single Billing)
              </CardTitle>
              <CardDescription className="text-xs font-medium text-slate-500">
                Configure versioned fee schedules by term, class, and category. Approving a new version supersedes the prior version without altering posted bills.
              </CardDescription>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => setShowAdmissionSettings(v => !v)}
              className="rounded-xl border-emerald-200 bg-white text-emerald-700 hover:bg-emerald-50 font-bold text-xs"
              data-testid="toggle-admission-fee-settings-btn"
            >
              {showAdmissionSettings ? <ChevronDown className="mr-1.5 h-3.5 w-3.5" /> : <ChevronRight className="mr-1.5 h-3.5 w-3.5" />}
              New Admission Fee Settings
            </Button>
            <Button
              type="button"
              size="sm"
              variant="outline"
              onClick={() => {
                setCopySrcYear(academicYear);
                setCopySrcTerm(term);
                setCopyDstYear(academicYear);
                setCopyDstTerm(term === 'First Term' ? 'Second Term' : term === 'Second Term' ? 'Third Term' : 'First Term');
                setCopyPreview(null);
                setShowCopyPanel(v => !v);
              }}
              className="rounded-xl border-indigo-200 bg-white text-indigo-700 hover:bg-indigo-50 font-bold text-xs"
              data-testid="open-copy-schedules-btn"
            >
              <Copy className="mr-1.5 h-3.5 w-3.5" /> Copy Fee Schedules to Another Term
            </Button>
            {!isApprover && (
              <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-800">
                <ShieldCheck className="h-3.5 w-3.5" /> Drafts require Director / Admin approval
              </span>
            )}
          </div>
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-6">
        {/* Additive New Admission Fee Settings Section (single authoritative fee source) */}
        {showAdmissionSettings && (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50/40 p-4 space-y-4" data-testid="new-admission-fee-settings">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-sm font-black text-emerald-950">New Admission Fee Settings</p>
                <p className="text-xs text-emerald-900 mt-0.5">
                  Configure fees, materials and other requirements applicable to newly admitted students. These settings automatically populate the Prospective Parent Fee Quotation according to the selected class and academic period.
                </p>
                <p className="text-[11px] text-slate-600 mt-1">
                  <strong>Scope note:</strong> Charge frequency governs Prospective Parent Fee Quotations in this release. Normal student billing eligibility and calculations remain unchanged.
                </p>
              </div>
              <Button
                type="button"
                size="sm"
                variant="outline"
                className="bg-white text-xs font-bold border-emerald-300 text-emerald-800"
                onClick={() => {
                  setFeeType('');
                  setLabel('');
                  setDefaultAmount('');
                  setChargeFrequency('admission_only');
                  setCompulsory(true);
                  setExplicitZeroAllowed(false);
                  setClassAmounts({});
                  setBoardingAmount('');
                  setDayAmount('');
                  setReclassifyingSourceLabel('Adding a custom admission item — enter the item name, applicable rates, and save for approval.');
                  toast({
                    title: 'New Custom Admission Item',
                    description: 'Enter the item name and rates in the form below, then click "Save Schedule".',
                  });
                  focusScheduleForm();
                }}
                data-testid="add-custom-admission-item-btn"
              >
                <Plus className="mr-1 h-3.5 w-3.5" /> Add Custom Admission Item
              </Button>
            </div>

            {/* 1. Reuse / Classify Existing Configured Schedules (zero duplication) */}
            <div className="space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wider text-emerald-900">
                1. Existing Configured Fee Items (Reuse &amp; Set Charge Frequency)
              </p>
              {filteredActive.length === 0 ? (
                <p className="text-xs text-slate-600 rounded-lg border border-dashed bg-white/80 p-2.5">
                  No active fee schedules found for the current filter. Configure one below or choose from the admission catalogue.
                </p>
              ) : (
                <div className="grid grid-cols-1 md:grid-cols-2 gap-2" data-testid="admission-existing-items">
                  {filteredActive.map(s => {
                    const effFreq = resolveEffectiveChargeFrequency(s);
                    const isAdmOnly = effFreq === 'admission_only';
                    return (
                      <div key={s.id} className="flex items-center justify-between gap-2 rounded-lg border border-emerald-100 bg-white px-3 py-2 text-xs">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-bold text-slate-900 truncate">{s.label || s.feeType}</span>
                            <Badge variant="outline" className="text-[10px]">
                              {chargeFrequencyLabel(effFreq)}
                            </Badge>
                          </div>
                          <p className="text-[11px] text-slate-500">
                            Default GH₵{Number(s.defaultAmount || 0).toFixed(2)} · {s.term} {s.academicYear} (v{s.version || 1})
                          </p>
                        </div>
                        <div className="flex items-center gap-1 shrink-0">
                          {!isAdmOnly ? (
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              className="h-7 text-[11px] border-emerald-300 text-emerald-800 hover:bg-emerald-50"
                              onClick={() => prefillFromExistingSchedule(s, 'admission_only')}
                              data-testid={`classify-admission-only-${s.id}`}
                            >
                              Set Admission Only
                            </Button>
                          ) : (
                            <Button
                              type="button"
                              size="sm"
                              variant="ghost"
                              className="h-7 text-[11px] text-slate-600"
                              onClick={() => prefillFromExistingSchedule(s, 'every_term')}
                            >
                              Change Frequency
                            </Button>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>

            {/* 2. Reusable 16-Item Admission Catalogue (inactive by default, zero default amounts) */}
            <div className="space-y-2">
              <p className="text-[11px] font-black uppercase tracking-wider text-emerald-900">
                2. Reusable Admission Item Catalogue (Inactive Until Configured)
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-2" data-testid="admission-catalogue-grid">
                {ADMISSION_ITEM_CATALOGUE.map(item => {
                  const alreadyConfigured = configuredAdmissionSlugs.has(canonicalFeeFamilySlug(item.feeType));
                  return (
                    <div
                      key={item.key}
                      className={`rounded-lg border p-2.5 text-xs flex flex-col justify-between gap-2 ${
                        alreadyConfigured ? 'border-emerald-200 bg-emerald-50/70' : 'border-slate-200 bg-white'
                      }`}
                    >
                      <div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="font-bold text-slate-900">{item.feeType}</span>
                          {alreadyConfigured ? (
                            <Badge className="bg-emerald-100 text-emerald-800 hover:bg-emerald-100 text-[9px]">Configured</Badge>
                          ) : (
                            <Badge variant="secondary" className="text-[9px]">Inactive</Badge>
                          )}
                        </div>
                        <p className="text-[10px] text-slate-500 mt-0.5">{item.description}</p>
                      </div>
                      {!alreadyConfigured && (
                        <Button
                          type="button"
                          size="sm"
                          variant="outline"
                          className="h-7 w-full text-[11px] font-semibold"
                          onClick={() => prefillFromCatalogueItem(item)}
                          data-testid={`configure-catalogue-${item.key}`}
                        >
                          <Plus className="mr-1 h-3 w-3" /> Configure
                        </Button>
                      )}
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        )}

        {/* UAT-04: Copy Fee Schedules to Another Term Panel */}
        {showCopyPanel && (
          <div className="rounded-xl border border-indigo-200 bg-indigo-50/40 p-4 space-y-3" data-testid="copy-schedules-panel">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <p className="text-xs font-black uppercase tracking-wider text-indigo-900">Copy Fee Schedules to Another Term</p>
                <p className="text-[11px] text-indigo-800">
                  Copies Approved schedule definitions (default, class-specific &amp; category rates) as Drafts by default. Creates zero student bills and never alters existing schedules.
                </p>
              </div>
              <Button type="button" size="sm" variant="ghost" onClick={() => setShowCopyPanel(false)} className="h-7 text-xs">Close</Button>
            </div>
            <div className="grid grid-cols-1 sm:grid-cols-5 gap-2 text-xs">
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Source Year</Label>
                <Input value={copySrcYear} onChange={e => setCopySrcYear(e.target.value)} className="h-8 bg-white text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Source Term</Label>
                <select value={copySrcTerm} onChange={e => setCopySrcTerm(e.target.value)} className="h-8 w-full rounded-md border bg-white px-2 text-xs">
                  <option value="First Term">First Term</option>
                  <option value="Second Term">Second Term</option>
                  <option value="Third Term">Third Term</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Destination Year</Label>
                <Input value={copyDstYear} onChange={e => setCopyDstYear(e.target.value)} className="h-8 bg-white text-xs" />
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Destination Term</Label>
                <select value={copyDstTerm} onChange={e => setCopyDstTerm(e.target.value)} className="h-8 w-full rounded-md border bg-white px-2 text-xs">
                  <option value="First Term">First Term</option>
                  <option value="Second Term">Second Term</option>
                  <option value="Third Term">Third Term</option>
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-[11px] font-bold">Dest. Effective Date</Label>
                <Input type="date" value={copyDstDate} onChange={e => setCopyDstDate(e.target.value)} className="h-8 bg-white text-xs" />
              </div>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              <Button type="button" size="sm" variant="outline" onClick={runCopyPreview} disabled={copyBusy} className="bg-white text-xs font-bold" data-testid="copy-schedules-preview-btn">
                {copyBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />} Preview Schedules to Copy
              </Button>
            </div>
            {copyPreview && (
              <div className="rounded-lg border bg-white p-3 space-y-2 text-xs" data-testid="copy-schedules-preview-result">
                <p className="font-bold text-slate-800">
                  Copyable: <span className="text-emerald-700">{copyPreview.copyableCount}</span> · Destination Conflicts (skipped): <span className="text-amber-700">{copyPreview.conflictCount}</span>
                </p>
                {copyPreview.items.length === 0 ? (
                  <p className="text-slate-500">No Approved schedules found in {copySrcTerm} {copySrcYear}.</p>
                ) : (
                  <div className="space-y-1.5 max-h-48 overflow-y-auto">
                    {copyPreview.items.map(it => (
                      <label key={it.sourceScheduleId} className="flex items-center justify-between gap-2 rounded border p-2">
                        <span className="flex items-center gap-2">
                          <input
                            type="checkbox"
                            disabled={it.status !== 'copyable'}
                            checked={copySelectedIds.has(it.sourceScheduleId)}
                            onChange={e =>
                              setCopySelectedIds(prev => {
                                const n = new Set(prev);
                                e.target.checked ? n.add(it.sourceScheduleId) : n.delete(it.sourceScheduleId);
                                return n;
                              })
                            }
                          />
                          <span className="font-semibold">{it.label} (v{it.sourceVersion})</span>
                          <span className="text-slate-500">· Default GH₵{it.defaultAmount.toFixed(2)} · {it.validClassRateCount} class rate(s)</span>
                          {it.droppedClassIds.length > 0 && (
                            <span className="text-amber-700">({it.droppedClassIds.length} invalid class ID dropped)</span>
                          )}
                        </span>
                        {it.status === 'copyable' ? (
                          <Badge className="bg-emerald-100 text-emerald-800 text-[10px]">Ready to Copy</Badge>
                        ) : (
                          <Badge variant="secondary" className="text-amber-800 bg-amber-100 text-[10px]">{it.conflictReason}</Badge>
                        )}
                      </label>
                    ))}
                  </div>
                )}
                {isApprover && copySelectedIds.size > 0 && (
                  <div className="rounded border border-slate-200 bg-slate-50 p-2 space-y-1.5">
                    <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                      <Switch checked={copyApprove} onCheckedChange={v => { setCopyApprove(v); if (!v) setCopyConfirmApprove(false); }} />
                      Copy &amp; Approve immediately (Director / Admin only; default is Draft)
                    </label>
                    {copyApprove && (
                      <label className="flex items-center gap-2 text-xs text-emerald-900 font-medium">
                        <input type="checkbox" checked={copyConfirmApprove} onChange={e => setCopyConfirmApprove(e.target.checked)} />
                        I confirm these copied schedules are newly approved for {copyDstTerm} {copyDstYear}.
                      </label>
                    )}
                  </div>
                )}
                <div className="flex justify-end">
                  <Button
                    type="button"
                    size="sm"
                    disabled={copyBusy || copySelectedIds.size === 0 || (copyApprove && !copyConfirmApprove)}
                    onClick={runCopyExecute}
                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs"
                    data-testid="copy-schedules-confirm-btn"
                  >
                    {copyBusy && <Loader2 className="mr-1.5 h-3.5 w-3.5 animate-spin" />}
                    {copyApprove ? `Copy & Approve ${copySelectedIds.size} Schedule(s)` : `Copy ${copySelectedIds.size} Schedule(s) as Draft`}
                  </Button>
                </div>
              </div>
            )}
          </div>
        )}
        {/* Create New Schedule Form */}
        <div
          ref={scheduleFormRef}
          className={`rounded-xl border p-4 space-y-4 transition-all ${
            reclassifyingSourceLabel
              ? 'border-emerald-400 bg-emerald-50/40 ring-2 ring-emerald-300/70'
              : 'border-slate-200 bg-slate-50/60'
          }`}
        >
          <div className="flex flex-wrap items-center justify-between gap-2">
            <p className="text-xs font-black uppercase tracking-wider text-slate-600">New Fee Schedule / Version</p>
            {reclassifyingSourceLabel && (
              <span className="text-[11px] font-semibold text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-2.5 py-1" data-testid="reclassify-banner">
                {reclassifyingSourceLabel}
              </span>
            )}
          </div>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Fee Type</Label>
              <Input value={feeType} onChange={e => setFeeType(e.target.value)} placeholder="e.g. Tuition Fee, Exam Fee, PTA" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Schedule Label</Label>
              <Input value={label} onChange={e => setLabel(e.target.value)} placeholder="e.g. Second Term Tuition" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Default Amount (GH₵)</Label>
              <Input type="number" min="0" step="0.01" value={defaultAmount} onChange={e => setDefaultAmount(e.target.value)} placeholder="0.00" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Academic Year</Label>
              <Input value={academicYear} onChange={e => setAcademicYear(e.target.value)} placeholder="2026-2027" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Term</Label>
              <select value={term} onChange={e => setTerm(e.target.value)} className="h-10 w-full rounded-xl border bg-white px-3 text-sm">
                <option value="First Term">First Term</option>
                <option value="Second Term">Second Term</option>
                <option value="Third Term">Third Term</option>
              </select>
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Effective Date</Label>
              <Input type="date" value={effectiveDate} onChange={e => setEffectiveDate(e.target.value)} className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1 md:col-span-3">
              <Label className="text-xs font-bold">Charge Frequency (Prospective Quotation Classification)</Label>
              <select
                aria-label="Charge Frequency"
                value={chargeFrequency}
                onChange={e => setChargeFrequency(e.target.value as ChargeFrequency)}
                className="h-10 w-full rounded-xl border bg-white px-3 text-sm"
                data-testid="schedule-charge-frequency"
              >
                {CHARGE_FREQUENCY_OPTIONS.map(opt => (
                  <option key={opt.value} value={opt.value}>
                    {opt.label} — {opt.description}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
            <div className="space-y-1">
              <Label className="text-xs font-bold">Day Student Amount (optional override, GH₵)</Label>
              <Input type="number" min="0" step="0.01" value={dayAmount} onChange={e => setDayAmount(e.target.value)} placeholder="Uses default if blank" className="rounded-xl bg-white" />
            </div>
            <div className="space-y-1">
              <Label className="text-xs font-bold">Boarding Student Amount (optional override, GH₵)</Label>
              <Input type="number" min="0" step="0.01" value={boardingAmount} onChange={e => setBoardingAmount(e.target.value)} placeholder="Uses default if blank" className="rounded-xl bg-white" />
            </div>
          </div>

          {classes.length > 0 && (
            <div className="space-y-1.5">
              <Label className="text-xs font-bold">Class-Specific Amounts (optional, GH₵)</Label>
              <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
                {classes.map(c => (
                  <div key={c.id} className="space-y-0.5">
                    <span className="text-[11px] font-semibold text-slate-600">{c.name}</span>
                    <Input
                      type="number"
                      min="0"
                      step="0.01"
                      placeholder="Default"
                      value={classAmounts[c.id] || ''}
                      onChange={e => setClassAmounts(prev => ({ ...prev, [c.id]: e.target.value }))}
                      className="h-8 rounded-lg bg-white text-xs"
                    />
                  </div>
                ))}
              </div>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-5">
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-700">
                <Switch checked={compulsory} onCheckedChange={setCompulsory} /> Compulsory fee
              </label>
              <label className="flex items-center gap-2 text-xs font-semibold text-slate-600">
                <Switch checked={explicitZeroAllowed} onCheckedChange={setExplicitZeroAllowed} /> Allow explicit GH₵0.00 rate
              </label>
              {isApprover && (
                <label className="flex items-center gap-2 text-xs font-semibold text-emerald-800">
                  <Switch checked={approveImmediately} onCheckedChange={setApproveImmediately} /> Approve immediately
                </label>
              )}
            </div>
            <Button onClick={handleCreate} disabled={saving || !feeType.trim()} className="bg-emerald-600 hover:bg-emerald-700 rounded-xl font-bold">
              {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Plus className="mr-2 h-4 w-4" />}
              Save Schedule
            </Button>
          </div>
        </div>

        {/* UAT-01 Filters: Academic Year, Term & Status */}
        <div className="flex flex-wrap items-end justify-between gap-3 border-b pb-3" data-testid="fee-schedules-filters">
          <div>
            <p className="text-xs font-black uppercase tracking-wider text-slate-700">Active Schedules (Approved &amp; Draft)</p>
            <p className="text-[11px] text-slate-500">Deactivated and superseded schedules are kept safely in Schedule History below.</p>
          </div>
          <div className="flex flex-wrap items-center gap-2 text-xs">
            <select
              aria-label="Filter by academic year"
              value={filterYear}
              onChange={e => setFilterYear(e.target.value)}
              className="h-8 rounded-lg border bg-white px-2.5 text-xs font-medium"
              data-testid="fee-filter-year"
            >
              <option value="ALL">All Years</option>
              {availableYears.map(y => (
                <option key={y} value={y}>{y}</option>
              ))}
            </select>
            <select
              aria-label="Filter by term"
              value={filterTerm}
              onChange={e => setFilterTerm(e.target.value)}
              className="h-8 rounded-lg border bg-white px-2.5 text-xs font-medium"
              data-testid="fee-filter-term"
            >
              <option value="ALL">All Terms</option>
              <option value="First Term">First Term</option>
              <option value="Second Term">Second Term</option>
              <option value="Third Term">Third Term</option>
            </select>
            <select
              aria-label="Filter by status"
              value={filterStatus}
              onChange={e => setFilterStatus(e.target.value as any)}
              className="h-8 rounded-lg border bg-white px-2.5 text-xs font-medium"
              data-testid="fee-filter-status"
            >
              <option value="ALL_ACTIVE">Approved &amp; Drafts</option>
              <option value="Approved">Approved Only</option>
              <option value="Draft">Drafts Only</option>
            </select>
          </div>
        </div>

        {/* Active Operational Schedules List */}
        {loading ? (
          <div className="flex justify-center p-6"><Loader2 className="h-6 w-6 animate-spin text-indigo-600" /></div>
        ) : filteredActive.length === 0 ? (
          <p className="text-center text-xs text-slate-500 py-4 rounded-xl border border-dashed bg-slate-50/50">
            No active Approved or Draft schedules match the selected period/filter.
          </p>
        ) : (
          <div className="space-y-2" data-testid="fee-schedules-active-list">
            {filteredActive.map(s => {
              const isApproved = s.status === 'Approved';
              return (
                <div
                  key={s.id}
                  className={`flex flex-wrap items-center justify-between gap-3 rounded-xl border p-3 text-sm ${
                    isApproved ? 'border-emerald-200 bg-emerald-50/30' : 'border-amber-200 bg-amber-50/30'
                  }`}
                >
                  <div className="space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      {isApproved ? (
                        <CheckCircle2 className="h-4 w-4 text-emerald-600 shrink-0" />
                      ) : (
                        <FileClock className="h-4 w-4 text-amber-600 shrink-0" />
                      )}
                      <span className="font-bold text-slate-900">{s.label || s.feeType}</span>
                      <Badge variant="outline" className="text-[10px] font-mono">v{s.version || 1}</Badge>
                      <Badge className={isApproved ? 'bg-emerald-100 text-emerald-800 hover:bg-emerald-100' : 'bg-amber-100 text-amber-800 hover:bg-amber-100'}>
                        {s.status}
                      </Badge>
                      <Badge variant="outline" className="text-[10px] border-indigo-200 text-indigo-800 bg-indigo-50/50">
                        {chargeFrequencyLabel(resolveEffectiveChargeFrequency(s))}
                      </Badge>
                      {(s as any).requiresReview && (
                        <Badge className="bg-rose-100 text-rose-800 hover:bg-rose-100 text-[10px]" data-testid="schedule-review-required-badge">
                          Review Required
                        </Badge>
                      )}
                      <span className="text-xs font-medium text-slate-600">{s.term} · {s.academicYear}</span>
                    </div>
                    <p className="text-xs text-slate-600">
                      Category: <strong>{s.feeType}</strong> · Default: <strong>GH₵{Number(s.defaultAmount || 0).toFixed(2)}</strong>
                      {s.classAmounts && Object.keys(s.classAmounts).length > 0 ? ` · ${Object.keys(s.classAmounts).length} class-specific rate(s)` : ''}
                      {s.categoryAmounts && Object.keys(s.categoryAmounts).length > 0 ? ` · ${Object.keys(s.categoryAmounts).length} category rate(s)` : ''}
                      {s.compulsory ? ' · Compulsory' : ' · Optional'}
                      {s.effectiveDate ? ` · Effective ${s.effectiveDate}` : ''}
                    </p>
                    {(s as any).requiresReview && (s as any).copyExceptions?.droppedClassIds?.length > 0 && (
                      <p className="text-[11px] font-medium text-rose-700">
                        Dropped class rate(s) during copy: {(s as any).copyExceptions.droppedClassIds.join(', ')} — review before approving.
                      </p>
                    )}
                  </div>
                  {isApprover && (
                    <div className="flex items-center gap-2">
                      {s.status === 'Draft' && (
                        <Button size="sm" variant="outline" className="text-emerald-700 border-emerald-300 bg-white hover:bg-emerald-50" onClick={() => handleStatusChange(s.id, 'approve', s)} disabled={saving}>
                          <CheckCircle2 className="mr-1 h-3.5 w-3.5" /> {(s as any).requiresReview ? 'Resolve & Approve' : 'Approve'}
                        </Button>
                      )}
                      {s.status === 'Approved' && (
                        <Button size="sm" variant="outline" className="text-rose-700 border-rose-200 bg-white hover:bg-rose-50" onClick={() => handleStatusChange(s.id, 'deactivate')} disabled={saving}>
                          <XCircle className="mr-1 h-3.5 w-3.5" /> Deactivate
                        </Button>
                      )}
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}

        {/* UAT-01 Collapsible Schedule History (Inactive & Superseded — Read-Only Audit Trail) */}
        <div className="border-t pt-3">
          <button
            type="button"
            onClick={toggleHistory}
            className="flex items-center gap-2 text-xs font-bold text-slate-600 hover:text-slate-900"
            data-testid="toggle-schedule-history"
          >
            {showHistory ? <ChevronDown className="h-4 w-4" /> : <ChevronRight className="h-4 w-4" />}
            <History className="h-3.5 w-3.5 text-slate-500" />
            <span>Show Schedule History</span>
            <Badge variant="secondary" className="text-[10px] font-mono">{historyCount}</Badge>
          </button>

          {showHistory && (
            <div className="mt-3 space-y-2" data-testid="fee-schedules-history-list">
              {loadingHistory ? (
                <p className="text-xs text-slate-500 flex items-center gap-2"><Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading historical schedules…</p>
              ) : filteredHistory.length === 0 ? (
                <p className="text-xs text-slate-500 rounded-lg border bg-slate-50 p-3">No deactivated or superseded schedules for this filter.</p>
              ) : (
                filteredHistory.map(s => (
                  <div key={s.id} className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 text-xs text-slate-600 space-y-1">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="font-semibold text-slate-700">{s.label || s.feeType}</span>
                        <Badge variant="outline" className="text-[10px] font-mono">v{s.version || 1}</Badge>
                        <Badge variant="secondary" className="text-[10px]">{s.status}</Badge>
                        <span>{s.term} · {s.academicYear}</span>
                      </div>
                      <span className="font-mono text-[10px] text-slate-400">Read-only audit record</span>
                    </div>
                    <p>
                      Category: {s.feeType} · Default: GH₵{Number(s.defaultAmount || 0).toFixed(2)}
                      {s.approvedByName ? ` · Approved by ${s.approvedByName}` : ''}
                      {s.effectiveDate ? ` · Effective ${s.effectiveDate}` : ''}
                    </p>
                  </div>
                ))
              )}
            </div>
          )}
        </div>
      </CardContent>
    </Card>
  );
}
