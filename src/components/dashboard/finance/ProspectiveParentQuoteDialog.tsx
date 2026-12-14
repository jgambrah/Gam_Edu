'use client';

/**
 * Prospective Parent Fee Quotation (Proforma Bill) Dialog (PQ-01 through PQ-08).
 *
 * - Strictly restricted to Accountant, Director, and Administrator roles (both UI guard & server API `requireFinanceStaff`).
 * - Strictly non-posting: loads read-only data via `GET /api/finance/proforma-quote` and writes ZERO records.
 * - Compulsory approved fees are automatically included and cannot be deselected (PQ-01).
 * - Separates Recurring Compulsory (A), One-Time Admission (B), Optional Services (C), and Daily Rates (D) (PQ-02).
 * - Blocks output if unresolved pricing conflicts or inactive class errors exist (PQ-03).
 */
import { useEffect, useMemo, useState } from 'react';
import { useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { AlertTriangle, Copy, Download, FileText, Info, Loader2, Lock, Plus, Printer, Trash2 } from 'lucide-react';
import {
  buildProformaFeeQuote,
  canGenerateProformaQuote,
  deriveTargetTermStartIso,
  formatProformaWhatsAppText,
  generateProformaQuotePdf,
  PROFORMA_SUBTITLE,
  PROFORMA_TITLE,
  type ProformaAcademicCalendar,
  type ProformaDailyRateInput,
  type ProformaExtraItem,
  type ProformaPeriodStatusCounts,
  type ProformaScheduleOption,
  type ProformaScheduleEntry,
  type ProformaSchoolInfo,
} from '@/lib/proforma-fee-quote';
import { logoAsDataUrl } from './TermBillDialog';

const cedi = (n: number) =>
  `GH₵${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const TERMS = ['First Term', 'Second Term', 'Third Term'];

interface ClassOption {
  id: string;
  name: string;
  status?: string;
  section?: string;
}

export function ProspectiveParentQuoteDialog({
  schoolId,
  triggerVariant = 'outline',
  triggerClassName,
}: {
  schoolId: string;
  triggerVariant?: 'default' | 'outline' | 'secondary';
  triggerClassName?: string;
}) {
  const { role } = useRole();
  const { user } = useUser();
  const { toast } = useToast();

  const allowed = canGenerateProformaQuote(role);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);

  const [schoolInfo, setSchoolInfo] = useState<ProformaSchoolInfo>({ name: 'School' });
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [schedules, setSchedules] = useState<ProformaScheduleEntry[]>([]);
  const [academicCalendar, setAcademicCalendar] = useState<ProformaAcademicCalendar | null>(null);
  const [periodStatusSummary, setPeriodStatusSummary] = useState<Record<string, ProformaPeriodStatusCounts>>({});
  const [dailyRatesConfig, setDailyRatesConfig] = useState<{
    canteenDailyDefault: number;
    transportDailyDefault: number;
    customClassCanteenRates: Record<string, number>;
  }>({ canteenDailyDefault: 0, transportDailyDefault: 0, customClassCanteenRates: {} });

  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [term, setTerm] = useState('First Term');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [boardingStatus, setBoardingStatus] = useState<'Day' | 'Boarding'>('Day');
  const [prospectiveParentName, setProspectiveParentName] = useState('');
  const [prospectiveStudentName, setProspectiveStudentName] = useState('');

  // PQ-01: Only genuinely OPTIONAL schedules can be toggled; compulsory ones are always included
  const [selectedOptionalScheduleIds, setSelectedOptionalScheduleIds] = useState<string[]>([]);
  const [extras, setExtras] = useState<ProformaExtraItem[]>([]);
  const [showAddOther, setShowAddOther] = useState(false);
  const [newExtraLabel, setNewExtraLabel] = useState('');
  const [newExtraAmount, setNewExtraAmount] = useState('');
  const [newExtraQty, setNewExtraQty] = useState('1');
  const [newExtraCategory, setNewExtraCategory] = useState<ProformaExtraItem['category']>('admission');
  const [addError, setAddError] = useState<string | null>(null);
  /** Shown after the class, student category or term changes so stale choices are reviewed, never silently kept. */
  const [reviewNotice, setReviewNotice] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !user || !schoolId || !allowed) return;
    let live = true;
    setLoading(true);
    setLoadError(null);
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/finance/proforma-quote?schoolId=${encodeURIComponent(schoolId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Could not load approved fee schedules.');
        if (!live) return;

        const loadedSchool: ProformaSchoolInfo = json.school || { name: 'School' };
        setSchoolInfo(loadedSchool);
        if (loadedSchool.logoUrl) {
          logoAsDataUrl(loadedSchool.logoUrl)
            .then((dataUrl) => {
              if (live && dataUrl) setSchoolInfo((prev) => ({ ...prev, logoDataUrl: dataUrl }));
            })
            .catch(() => undefined);
        }
        if (json.academicYear) setAcademicYear(String(json.academicYear));
        if (json.term) setTerm(String(json.term));
        setAcademicCalendar(json.academicCalendar || null);
        setPeriodStatusSummary(
          json.periodStatusSummary && typeof json.periodStatusSummary === 'object' ? json.periodStatusSummary : {},
        );
        setSchedules(Array.isArray(json.schedules) ? json.schedules : []);
        if (json.dailyRatesConfig) setDailyRatesConfig(json.dailyRatesConfig);

        const activeClasses: ClassOption[] = (Array.isArray(json.classes) ? json.classes : []).filter(
          (c: ClassOption) => !['inactive', 'archived', 'retired', 'disabled'].includes(String(c.status || 'active').toLowerCase()),
        );
        setClasses(activeClasses);
      } catch (e: any) {
        if (!live) return;
        const msg = e?.message || 'Unable to retrieve fee schedules from Fees Settings right now.';
        setLoadError(msg);
        toast({
          variant: 'destructive',
          title: 'Could Not Load Fee Schedules',
          description: msg,
        });
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [open, user, schoolId, allowed, toast, retryNonce]);

  // Whenever the class, student category or term changes, configured fees are re-resolved from Fees Settings
  // (the quotation below is recomputed from scratch). Optional selections that no longer apply are dropped and
  // manually added items are kept but flagged for review.
  const [prevSelection, setPrevSelection] = useState({ selectedClassId, boardingStatus, academicYear, term });
  useEffect(() => {
    const changed =
      prevSelection.selectedClassId !== selectedClassId ||
      prevSelection.boardingStatus !== boardingStatus ||
      prevSelection.academicYear !== academicYear ||
      prevSelection.term !== term;
    if (!changed) return;
    setPrevSelection({ selectedClassId, boardingStatus, academicYear, term });
    setSelectedOptionalScheduleIds([]);
    if (prevSelection.selectedClassId !== '' || extras.length > 0) {
      setReviewNotice(
        extras.length > 0
          ? 'Class, category or term changed: configured fees were refreshed from Fees Settings and optional selections cleared. Please review the items you added manually, as they may no longer apply.'
          : 'Class, category or term changed: configured fees were refreshed from Fees Settings and optional selections cleared.',
      );
    }
  }, [selectedClassId, boardingStatus, academicYear, term, prevSelection, extras.length]);

  const academicYears = useMemo(() => {
    const yrs = new Set<string>([academicYear, '2025-2026', '2026-2027', '2027-2028']);
    for (const s of schedules) {
      if (s.academicYear) yrs.add(String(s.academicYear));
    }
    return Array.from(yrs).filter(Boolean).sort().reverse();
  }, [schedules, academicYear]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || null,
    [classes, selectedClassId],
  );

  const dailyRatesForClass: ProformaDailyRateInput[] = useMemo(() => {
    const out: ProformaDailyRateInput[] = [];
    if (!selectedClass) return out;
    const customCanteen =
      dailyRatesConfig.customClassCanteenRates[selectedClass.id] ??
      dailyRatesConfig.customClassCanteenRates[selectedClass.name] ??
      dailyRatesConfig.canteenDailyDefault;
    if (customCanteen > 0) {
      out.push({
        id: 'daily-canteen',
        label: 'Daily Canteen / Feeding',
        serviceKey: 'canteen',
        dailyRateGhs: customCanteen,
      });
    }
    if (dailyRatesConfig.transportDailyDefault > 0) {
      out.push({
        id: 'daily-transport',
        label: 'Daily School Bus / Transport',
        serviceKey: 'transport',
        dailyRateGhs: dailyRatesConfig.transportDailyDefault,
      });
    }
    return out;
  }, [selectedClass, dailyRatesConfig]);

  const targetTermStartIso = useMemo(
    () => deriveTargetTermStartIso(academicCalendar, academicYear, term),
    [academicCalendar, academicYear, term],
  );

  const periodStatusCounts = useMemo(
    () => periodStatusSummary[`${String(academicYear || '').trim()}__${String(term || '').trim()}`] || null,
    [periodStatusSummary, academicYear, term],
  );

  const quote = useMemo(() => {
    if (!selectedClass || loadError) return null;
    const isCurrentTerm =
      academicCalendar &&
      String(academicCalendar.currentAcademicYear || '').trim() === String(academicYear || '').trim() &&
      String(academicCalendar.currentTerm || '').trim() === String(term || '').trim();
    return buildProformaFeeQuote({
      school: schoolInfo,
      academicYear,
      term,
      classId: selectedClass.id,
      className: selectedClass.name,
      classStatus: selectedClass.status,
      section: selectedClass.section,
      boardingStatus,
      schedules,
      selectedOptionalScheduleIds,
      extras,
      dailyRates: dailyRatesForClass,
      prospectiveStudentName,
      prospectiveParentName,
      preparedByName: user?.displayName || user?.email || undefined,
      targetTermStartIso,
      periodStatusCounts,
      paymentDueDateIso: isCurrentTerm ? academicCalendar?.paymentDueDate || null : null,
    });
  }, [
    schoolInfo,
    academicYear,
    term,
    selectedClass,
    loadError,
    boardingStatus,
    schedules,
    selectedOptionalScheduleIds,
    extras,
    dailyRatesForClass,
    prospectiveStudentName,
    prospectiveParentName,
    user?.displayName,
    user?.email,
    targetTermStartIso,
    periodStatusCounts,
    academicCalendar,
  ]);

  const compulsoryOptions = quote ? quote.scheduleOptions.filter((o) => o.compulsory) : [];
  const optionalOptions = quote ? quote.scheduleOptions.filter((o) => !o.compulsory) : [];

  if (!allowed) return null;

  const toggleOptionalSchedule = (id: string) => {
    setSelectedOptionalScheduleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const unitNum = Number(newExtraAmount);
  const qtyNum = Number(newExtraQty);
  const isDailyNew = newExtraCategory === 'daily';
  const newExtraTotal =
    Number.isFinite(unitNum) && unitNum > 0 && Number.isFinite(qtyNum) && qtyNum > 0
      ? Math.round(unitNum * 100 * qtyNum) / 100
      : 0;

  const startAddFor = (label: string) => {
    setNewExtraLabel(label);
    setNewExtraAmount('');
    setNewExtraQty('1');
    setNewExtraCategory('admission');
    setAddError(null);
    setShowAddOther(true);
  };

  const handleAddExtra = () => {
    setAddError(null);
    const label = newExtraLabel.trim();
    if (!label) return setAddError('Enter a name for the item.');
    if (!Number.isFinite(unitNum) || unitNum <= 0) return setAddError(isDailyNew ? 'Enter the rate per day.' : 'Enter the unit amount.');
    if (!isDailyNew && (!Number.isFinite(qtyNum) || qtyNum <= 0)) return setAddError('Quantity must be 1 or more.');
    const key = (v: string) => v.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
    const inQuote = quote
      ? [...quote.recurringCompulsoryLines, ...quote.oneTimeAdmissionLines, ...quote.optionalServiceLines, ...quote.dailyRateLines].some(
          (l) => key(l.label) === key(label),
        )
      : false;
    if (inQuote || extras.some((x) => key(x.label) === key(label))) {
      return setAddError(`"${label}" is already in this quotation.`);
    }
    setExtras((prev) => [
      ...prev,
      {
        id: `extra_${Date.now()}_${prev.length}`,
        label,
        amount: isDailyNew ? unitNum : newExtraTotal,
        unitAmount: unitNum,
        quantity: isDailyNew ? (Number.isFinite(qtyNum) && qtyNum > 0 && newExtraQty.trim() !== '' ? Math.round(qtyNum) : undefined) : qtyNum,
        category: newExtraCategory,
      },
    ]);
    setNewExtraLabel('');
    setNewExtraAmount('');
    setNewExtraQty(isDailyNew ? '' : '1');
  };

  const canIssue = Boolean(quote && !quote.hasBlockingConflicts && quote.totalInitialAdmissionCost > 0);

  const handleDownloadPdf = () => {
    if (!quote || !canIssue) return;
    const pdf = generateProformaQuotePdf(quote);
    pdf.save(`${quote.quoteReference}.pdf`);
    toast({ title: 'Proforma Fee Quote Downloaded', description: `Saved ${quote.quoteReference}.pdf (non-posting).` });
  };

  const handlePrintPdf = () => {
    if (!quote || !canIssue) return;
    const pdf = generateProformaQuotePdf(quote);
    const blobUrl = pdf.output('bloburl');
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyWhatsApp = async () => {
    if (!quote || !canIssue) return;
    const txt = formatProformaWhatsAppText(quote);
    try {
      await navigator.clipboard.writeText(txt);
      toast({
        title: 'WhatsApp Summary Copied',
        description: 'Paste directly into WhatsApp or SMS for the prospective parent.',
      });
    } catch {
      toast({ variant: 'destructive', title: 'Copy Failed', description: 'Please allow clipboard access.' });
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          variant={triggerVariant}
          size="sm"
          className={triggerClassName || 'gap-1.5 text-xs font-semibold border-indigo-200 text-indigo-800 hover:bg-indigo-50'}
          data-testid="proforma-quote-trigger"
        >
          <FileText className="h-3.5 w-3.5" />
          Prospective Parent Bill
        </Button>
      </DialogTrigger>

      <DialogContent className="sm:max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2 text-base font-black text-slate-900">
            <FileText className="h-4 w-4 text-indigo-600" />
            Prospective Parent Fee Quotation (Proforma Bill)
          </DialogTitle>
          <DialogDescription className="text-xs">
            Select target class, term, and optional admission items to print or share a branded quotation.{' '}
            <strong className="text-indigo-700">Non-posting:</strong> creates zero student accounts or ledger charges.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-12 flex items-center justify-center text-xs text-slate-500 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading approved fee schedules…
          </div>
        ) : loadError ? (
          <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 text-rose-900 space-y-2.5 text-xs" data-testid="proforma-load-error">
            <p className="font-bold flex items-center gap-1.5">
              <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
              Fee Data Could Not Be Retrieved
            </p>
            <p>{loadError}</p>
            <p className="text-[11px] text-rose-800">
              Configured term fees could not be loaded from Fees Settings. Please retry before issuing a quotation.
            </p>
            <Button type="button" size="sm" variant="outline" onClick={() => setRetryNonce((n) => n + 1)} className="h-8 text-xs">
              Retry Loading Fees
            </Button>
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {/* Step 1 & 2: Target Class, Academic Period & Student Category */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">1. Target Class</Label>
                <select
                  aria-label="Target Class"
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium"
                >
                  <option value="">{classes.length === 0 ? 'No active classes found' : 'Select class…'}</option>
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">2. Academic Year &amp; Term</Label>
                <div className="grid grid-cols-2 gap-1.5">
                  <select
                    aria-label="Academic Year"
                    value={academicYear}
                    onChange={(e) => setAcademicYear(e.target.value)}
                    className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium"
                  >
                    {academicYears.map((yr) => (
                      <option key={yr} value={yr}>
                        {yr}
                      </option>
                    ))}
                  </select>
                  <select
                    aria-label="Academic Term"
                    value={term}
                    onChange={(e) => setTerm(e.target.value)}
                    className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium"
                  >
                    {TERMS.map((t) => (
                      <option key={t} value={t}>
                        {t}
                      </option>
                    ))}
                  </select>
                </div>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Student Category</Label>
                <select
                  aria-label="Boarding Status"
                  value={boardingStatus}
                  onChange={(e) => setBoardingStatus(e.target.value === 'Boarding' ? 'Boarding' : 'Day')}
                  className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium"
                >
                  <option value="Day">Day Student</option>
                  <option value="Boarding">Boarding Student</option>
                </select>
              </div>
            </div>

            {/* Step 4: Optional Prospective Parent / Child Name */}
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs">Prospective Parent Name (Optional)</Label>
                <Input
                  value={prospectiveParentName}
                  onChange={(e) => setProspectiveParentName(e.target.value)}
                  placeholder="e.g. Mrs. Akosua Mensah"
                  className="h-8 text-xs"
                />
              </div>
              <div className="space-y-1">
                <Label className="text-xs">Prospective Child Name (Optional)</Label>
                <Input
                  value={prospectiveStudentName}
                  onChange={(e) => setProspectiveStudentName(e.target.value)}
                  placeholder="e.g. Kofi Mensah"
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* PQ-03 Blocking Conflict Banner */}
            {quote?.hasBlockingConflicts && (
              <div className="rounded-xl border border-rose-300 bg-rose-50 p-3 text-rose-900 space-y-1" data-testid="proforma-conflict-alert">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-rose-600 shrink-0" />
                  Action Required: Resolve Approved Fee Schedule Before Issuing Quote
                </p>
                {quote.classInactiveError && <p className="text-xs">{quote.classInactiveError}</p>}
                {quote.conflicts.map((c) => (
                  <p key={c.scheduleId} className="text-xs">
                    • <strong>{c.label}:</strong> {c.reason}
                  </p>
                ))}
              </div>
            )}

            {/* PQ-04 Specific Diagnostic Banner (never conflate empty config, pending approval, date window, or missing class rate) */}
            {quote && quote.scheduleDiagnostic !== 'ok' && quote.scheduleDiagnostic !== 'blocking_conflicts' && quote.scheduleDiagnosticMessage && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 text-xs" data-testid="proforma-diagnostic-alert">
                <strong>
                  {quote.scheduleDiagnostic === 'awaiting_approval'
                    ? 'Schedules Awaiting Approval: '
                    : quote.scheduleDiagnostic === 'excluded_by_effective_date'
                      ? 'Schedules Outside Effective Date Window: '
                      : quote.scheduleDiagnostic === 'no_class_rate_configured'
                        ? 'No Applicable Class Rate Configured: '
                        : 'No Approved Fee Schedules: '}
                </strong>
                {quote.scheduleDiagnosticMessage}
              </div>
            )}

            {!selectedClass && (
              <div className="rounded-xl border border-indigo-200 bg-indigo-50 p-3 text-indigo-900 flex items-start gap-2" data-testid="proforma-select-class-prompt">
                <Info className="h-4 w-4 shrink-0 mt-0.5" />
                <span>Select the prospective class (and Day or Boarding) to load that class&apos;s fees from Fees Settings automatically.</span>
              </div>
            )}

            {reviewNotice && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 flex items-start justify-between gap-2" data-testid="proforma-review-notice">
                <span className="flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                  {reviewNotice}
                </span>
                <button type="button" className="text-[11px] font-bold underline shrink-0" onClick={() => setReviewNotice(null)}>
                  Dismiss
                </button>
              </div>
            )}

            {/* Fees loaded automatically from Fees Settings for the selected class (PQ-01) */}
            {quote && quote.scheduleOptions.length > 0 && (
              <div className="rounded-xl border border-slate-200 p-3 space-y-2.5" data-testid="proforma-fee-list">
                {compulsoryOptions.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-emerald-700" />
                        Fees for {quote.className} ({quote.boardingStatus}) — included automatically
                      </span>
                      <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-200">
                        From Fees Settings
                      </Badge>
                    </div>
                    <div className="space-y-1">
                      {compulsoryOptions.map((o) => (
                        <OptionRow key={o.id} option={o} onAddManually={startAddFor} />
                      ))}
                    </div>
                  </div>
                )}

                {optionalOptions.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <span className="font-bold text-slate-900 block">Optional fees — tick any that the parent needs</span>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {optionalOptions.map((o) => (
                        <label
                          key={o.id}
                          className={`flex items-start gap-2 rounded-lg border px-2.5 py-2 ${o.status === 'ok' ? 'border-slate-200 cursor-pointer hover:bg-slate-50' : 'border-amber-200 bg-amber-50/60'}`}
                        >
                          <Checkbox
                            checked={selectedOptionalScheduleIds.includes(o.id)}
                            disabled={o.status !== 'ok'}
                            onCheckedChange={() => toggleOptionalSchedule(o.id)}
                            className="mt-0.5"
                          />
                          <div className="min-w-0">
                            <div className="font-semibold text-slate-900">{o.label}</div>
                            {o.status === 'ok' ? (
                              <div className="text-[10px] text-slate-600">
                                {cedi(o.amount || 0)} · {o.pricingBasis} · From Fees Settings
                              </div>
                            ) : (
                              <div className="text-[10px] text-amber-900">
                                {o.status === 'conflict' ? 'Conflicting rates — resolve in Fees Settings' : 'Rate Not Configured'}
                                {o.status === 'not_configured' && (
                                  <button type="button" className="ml-1 underline font-bold" onClick={() => startAddFor(o.label)}>
                                    Add manually
                                  </button>
                                )}
                              </div>
                            )}
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {quote && quote.unconfiguredItems.length > 0 && (
              <div className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-amber-950 space-y-1" data-testid="proforma-unconfigured-alert">
                <p className="font-bold flex items-center gap-1.5">
                  <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0" />
                  Rate Not Configured — not included in the totals
                </p>
                {quote.unconfiguredItems.map((u) => (
                  <p key={u.scheduleId} className="text-xs">
                    • <strong>{u.label}</strong>: {u.reason}{' '}
                    <button type="button" className="underline font-bold" onClick={() => startAddFor(u.label)}>
                      Add manually
                    </button>
                  </p>
                ))}
              </div>
            )}

            {quote && quote.duplicateExtrasSkipped.length > 0 && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-2.5 text-amber-950 text-xs" data-testid="proforma-duplicate-alert">
                {quote.duplicateExtrasSkipped.map((d) => (
                  <p key={d.label}>{d.reason}</p>
                ))}
              </div>
            )}

            {/* Add Other Item: anything not configured in Fees Settings */}
            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="font-bold text-slate-900">Other items not in Fees Settings</span>
                <Button type="button" size="sm" variant="outline" className="h-8 gap-1 text-xs" onClick={() => { setAddError(null); setShowAddOther((v) => !v); }} data-testid="proforma-add-other">
                  <Plus className="h-3.5 w-3.5" /> Add Other Item
                </Button>
              </div>
              {showAddOther && (
                <div className="space-y-2 rounded-lg bg-slate-50 p-2.5">
                  <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                    <div className="sm:col-span-5 space-y-1">
                      <Label className="text-[11px]">Item name</Label>
                      <Input
                        value={newExtraLabel}
                        onChange={(e) => setNewExtraLabel(e.target.value)}
                        placeholder="e.g. Admission Form, Uniform Set, Textbooks"
                        className="h-8 text-xs"
                        aria-label="Other item name"
                      />
                    </div>
                    <div className="sm:col-span-3 space-y-1">
                      <Label className="text-[11px]">Type</Label>
                      <select
                        aria-label="Other item type"
                        value={newExtraCategory}
                        onChange={(e) => setNewExtraCategory(e.target.value as ProformaExtraItem['category'])}
                        className="h-8 w-full rounded-md border border-slate-200 bg-white px-2 text-xs"
                      >
                        <option value="admission">One-time (admission)</option>
                        <option value="optional">Optional</option>
                        <option value="recurring">Recurring term fee</option>
                        <option value="daily">Daily / usage-based</option>
                      </select>
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-[11px]">{isDailyNew ? 'Rate per day (GH₵)' : 'Unit amount (GH₵)'}</Label>
                      <Input
                        type="number"
                        step="0.01"
                        min="0"
                        value={newExtraAmount}
                        onChange={(e) => setNewExtraAmount(e.target.value)}
                        className="h-8 text-xs"
                        aria-label="Unit amount"
                      />
                    </div>
                    <div className="sm:col-span-2 space-y-1">
                      <Label className="text-[11px]">{isDailyNew ? 'Est. school days' : 'Quantity'}</Label>
                      <Input
                        type="number"
                        min="0"
                        step="1"
                        value={newExtraQty}
                        onChange={(e) => setNewExtraQty(e.target.value)}
                        className="h-8 text-xs"
                        aria-label="Quantity"
                      />
                    </div>
                  </div>
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] text-slate-700">
                      {isDailyNew
                        ? 'Daily items are shown as a rate. Enter school days only if you want an estimate.'
                        : `Line total: ${cedi(newExtraTotal)}`}
                    </span>
                    <Button type="button" size="sm" onClick={handleAddExtra} className="h-8 text-xs">
                      Add to quotation
                    </Button>
                  </div>
                  {addError && <p className="text-[11px] font-semibold text-rose-700" role="alert">{addError}</p>}
                </div>
              )}
              {extras.length > 0 && (
                <div className="space-y-1 pt-1">
                  {extras.map((ex) => (
                    <div key={ex.id} className="flex items-center justify-between bg-slate-50 rounded px-2.5 py-1">
                      <span>
                        <strong>{ex.label}</strong>{' '}
                        <span className="text-slate-500">
                          ({ex.category === 'admission' ? 'One-Time' : ex.category === 'recurring' ? 'Recurring' : ex.category === 'daily' ? 'Daily rate' : 'Optional'}) · Manually Added
                        </span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">
                          {cedi(ex.category === 'daily' ? ex.unitAmount ?? ex.amount : ex.amount)}
                          {ex.category === 'daily' ? '/day' : ''}
                        </span>
                        <button
                          type="button"
                          onClick={() => setExtras((prev) => prev.filter((x) => x.id !== ex.id))}
                          className="text-rose-600 hover:text-rose-800"
                          aria-label={`Remove ${ex.label}`}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              )}
            </div>

            {/* Live Authoritative Proforma Preview (PQ-02 & PQ-07) */}
            {quote && !quote.hasBlockingConflicts && (quote.totalInitialAdmissionCost > 0 || quote.dailyRateLines.length > 0) && (() => {
              const secLetters = ['A', 'B', 'C', 'D', 'E'];
              let sIdx = 0;
              const nextSec = () => secLetters[sIdx++] || String(sIdx);
              const brandBg = schoolInfo.primaryColor && /^#[0-9a-fA-F]{6}$/.test(schoolInfo.primaryColor) ? schoolInfo.primaryColor : '#1e293b';
              return (
              <div className="rounded-xl border-2 border-indigo-200 bg-white overflow-hidden space-y-2.5" data-testid="proforma-quote-preview">
                <div className="p-3.5 text-white flex flex-wrap items-center justify-between gap-2" style={{ backgroundColor: brandBg }}>
                  <div className="flex items-center gap-2.5">
                    {schoolInfo.logoDataUrl && (
                      <img src={schoolInfo.logoDataUrl} alt={schoolInfo.name} className="h-10 w-10 rounded-lg bg-white p-1 object-contain shrink-0" />
                    )}
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider opacity-90">{schoolInfo.name}</p>
                      <p className="font-black text-sm leading-tight">
                        {PROFORMA_TITLE} — {quote.className} ({quote.boardingStatus})
                      </p>
                      <p className="text-[10px] opacity-90">
                        {PROFORMA_SUBTITLE} · {quote.term}, {quote.academicYear} · Ref: {quote.quoteReference}
                      </p>
                      {quote.paymentDueDateIso && (
                        <p className="text-[10px] font-semibold opacity-95" data-testid="proforma-payment-due-date">
                          School fees payment due date: {quote.paymentDueDateIso}.
                        </p>
                      )}
                    </div>
                  </div>
                  <Badge className="bg-white/20 text-white border-white/30 text-[10px] font-bold">
                    NON-POSTING QUOTATION
                  </Badge>
                </div>

                <div className="px-3.5 pb-3.5 space-y-2.5">
                {!quote.hasConfiguredTermFees && quote.totalInitialAdmissionCost > 0 && (
                  <div className="rounded-lg border border-amber-300 bg-amber-50 px-2.5 py-1.5 text-[11px] text-amber-950" data-testid="proforma-manual-only-notice">
                    <strong>Note:</strong> Configured term fees have not been included in this quotation (manual items only).
                  </div>
                )}

                {quote.recurringCompulsoryLines.length > 0 && (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-slate-900">{nextSec()}. Recurring Term Fees</p>
                    {quote.recurringCompulsoryLines.map((l) => (
                      <div key={l.id} className="flex justify-between gap-2">
                        <span>{l.label} <span className="text-[10px] text-slate-500">({l.pricingBasis})</span> <SourceTag source={l.source} /></span>
                        <span className="font-bold">{cedi(l.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {quote.oneTimeAdmissionLines.length > 0 && (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-slate-900">{nextSec()}. One-Time Admission Charges</p>
                    {quote.oneTimeAdmissionLines.map((l) => (
                      <div key={l.id} className="flex justify-between gap-2">
                        <span>{l.label} <SourceTag source={l.source} /></span>
                        <span className="font-bold">{cedi(l.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {quote.annualSpecialLines.length > 0 && (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-slate-900">{nextSec()}. Annual / Special Charges</p>
                    {quote.annualSpecialLines.map((l) => (
                      <div key={l.id} className="flex justify-between gap-2">
                        <span>{l.label} <SourceTag source={l.source} /></span>
                        <span className="font-bold">{cedi(l.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {quote.optionalServiceLines.length > 0 && (
                  <div className="bg-slate-50 rounded-lg border border-slate-200 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-slate-900">{nextSec()}. Optional Materials &amp; Services</p>
                    {quote.optionalServiceLines.map((l) => (
                      <div key={l.id} className="flex justify-between gap-2">
                        <span>{l.label} <SourceTag source={l.source} /></span>
                        <span className="font-bold">{cedi(l.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {quote.dailyRateLines.length > 0 && (
                  <div className="bg-amber-50/70 rounded-lg border border-amber-200 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-amber-900">{nextSec()}. Daily / Usage-Based Charges (Not in Fixed Total)</p>
                    {quote.dailyRateLines.map((d) => (
                      <div key={d.id} className="text-[11px] text-amber-950">
                        • <strong>{d.label}:</strong> {d.note} <SourceTag source={d.source} />
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 space-y-1">
                  <div className="flex items-center justify-between text-sm font-black text-emerald-950">
                    <span>Total Fixed Initial Admission Cost:</span>
                    <span>{cedi(quote.fixedInitialAdmissionCost)}</span>
                  </div>
                  {quote.recurringTermSubtotal > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-emerald-800">
                      <span>Indicative Recurring Term Fees (at current approved rates):</span>
                      <strong>{cedi(quote.recurringTermSubtotal)}</strong>
                    </div>
                  )}
                  {quote.annualSpecialSubtotal > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-slate-700">
                      <span>Annual / Special Charges:</span>
                      <strong>{cedi(quote.annualSpecialSubtotal)}</strong>
                    </div>
                  )}
                  {quote.combinedEstimatedExpenditure !== null && (
                    <>
                      <div className="flex items-center justify-between text-[11px] text-amber-900 pt-1 border-t border-emerald-200/70">
                        <span>Estimated Daily Charges ({quote.includedEstimatedDailyLabels.join(', ')}):</span>
                        <strong>{cedi(quote.estimatedDailyChargesSubtotal)}</strong>
                      </div>
                      <div className="flex items-center justify-between text-xs font-black text-indigo-950">
                        <span>Combined Estimated Expenditure (Indicative):</span>
                        <span>{cedi(quote.combinedEstimatedExpenditure)}</span>
                      </div>
                    </>
                  )}
                  {quote.excludedUsageOnlyLabels.length > 0 && (
                    <p className="text-[10px] text-slate-600 italic">
                      Usage-based charges excluded from fixed total: {quote.excludedUsageOnlyLabels.join(', ')}.
                    </p>
                  )}
                </div>
                </div>
              </div>
              );
            })()}

            {/* Step 5: Print, Download or Copy */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canIssue}
                onClick={handleCopyWhatsApp}
                className="text-xs gap-1.5"
              >
                <Copy className="h-3.5 w-3.5" /> Copy WhatsApp Summary
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!canIssue}
                onClick={handlePrintPdf}
                className="text-xs gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" /> Print Preview
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!canIssue}
                onClick={handleDownloadPdf}
                className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5"
              >
                <Download className="h-3.5 w-3.5" /> Download Branded PDF
              </Button>
            </div>
          </div>
        )}
      </DialogContent>
    </Dialog>
  );
}

function SourceTag({ source }: { source: 'fees_settings' | 'manual' }) {
  return source === 'manual' ? (
    <span className="ml-1 rounded bg-slate-200 px-1 py-0.5 text-[9px] font-bold uppercase text-slate-700">Manually Added</span>
  ) : (
    <span className="ml-1 rounded bg-emerald-100 px-1 py-0.5 text-[9px] font-bold uppercase text-emerald-800">From Fees Settings</span>
  );
}

function OptionRow({ option, onAddManually }: { option: ProformaScheduleOption; onAddManually: (label: string) => void }) {
  return (
    <div className="flex items-center justify-between gap-2 rounded bg-slate-50 px-2.5 py-1">
      <span className="min-w-0">
        <span className="font-semibold text-slate-900">{option.label}</span>
        <span className="ml-1 text-[10px] text-slate-500">{option.status === 'ok' ? option.pricingBasis : ''}</span>
      </span>
      {option.status === 'ok' ? (
        <span className="font-bold shrink-0">{cedi(option.amount || 0)}</span>
      ) : (
        <span className="text-[11px] font-bold text-amber-800 shrink-0">
          {option.status === 'conflict' ? 'Conflicting rates' : 'Rate Not Configured'}
          {option.status === 'not_configured' && (
            <button type="button" className="ml-1 underline" onClick={() => onAddManually(option.label)}>
              Add manually
            </button>
          )}
        </span>
      )}
    </div>
  );
}
