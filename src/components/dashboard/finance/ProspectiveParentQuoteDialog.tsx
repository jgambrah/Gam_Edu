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
import { AlertTriangle, Copy, Download, FileText, Loader2, Lock, Plus, Printer, Trash2 } from 'lucide-react';
import {
  buildProformaFeeQuote,
  canGenerateProformaQuote,
  formatProformaWhatsAppText,
  generateProformaQuotePdf,
  type ProformaDailyRateInput,
  type ProformaExtraItem,
  type ProformaScheduleEntry,
  type ProformaSchoolInfo,
} from '@/lib/proforma-fee-quote';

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

  const [schoolInfo, setSchoolInfo] = useState<ProformaSchoolInfo>({ name: 'School' });
  const [classes, setClasses] = useState<ClassOption[]>([]);
  const [schedules, setSchedules] = useState<ProformaScheduleEntry[]>([]);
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
  const [newExtraLabel, setNewExtraLabel] = useState('');
  const [newExtraAmount, setNewExtraAmount] = useState('');
  const [newExtraCategory, setNewExtraCategory] = useState<'admission' | 'optional'>('admission');

  useEffect(() => {
    if (!open || !user || !schoolId || !allowed) return;
    let live = true;
    setLoading(true);
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/finance/proforma-quote?schoolId=${encodeURIComponent(schoolId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (!res.ok) throw new Error(json?.error || 'Could not load approved fee schedules.');
        if (!live) return;

        setSchoolInfo(json.school || { name: 'School' });
        if (json.academicYear) setAcademicYear(String(json.academicYear));
        if (json.term) setTerm(String(json.term));
        setSchedules(Array.isArray(json.schedules) ? json.schedules : []);
        if (json.dailyRatesConfig) setDailyRatesConfig(json.dailyRatesConfig);

        const activeClasses: ClassOption[] = (Array.isArray(json.classes) ? json.classes : []).filter(
          (c: ClassOption) => !['inactive', 'archived', 'retired', 'disabled'].includes(String(c.status || 'active').toLowerCase()),
        );
        setClasses(activeClasses);
        if (activeClasses.length > 0 && !selectedClassId) {
          setSelectedClassId(activeClasses[0].id);
        }
      } catch (e: any) {
        toast({
          variant: 'destructive',
          title: 'Could Not Load Fee Schedules',
          description: e?.message || 'Unable to load school fee schedules.',
        });
      } finally {
        if (live) setLoading(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [open, user, schoolId, allowed, toast]);

  const approvedForTerm = useMemo(
    () =>
      schedules.filter(
        (s) =>
          s.status === 'Approved' &&
          String(s.academicYear || '').trim() === academicYear.trim() &&
          String(s.term || '').trim() === term.trim(),
      ),
    [schedules, academicYear, term],
  );

  const compulsoryApproved = useMemo(() => approvedForTerm.filter((s) => s.compulsory), [approvedForTerm]);
  const optionalApproved = useMemo(() => approvedForTerm.filter((s) => !s.compulsory), [approvedForTerm]);

  useEffect(() => {
    setSelectedOptionalScheduleIds([]);
  }, [academicYear, term]);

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

  const quote = useMemo(() => {
    if (!selectedClass) return null;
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
    });
  }, [
    schoolInfo,
    academicYear,
    term,
    selectedClass,
    boardingStatus,
    schedules,
    selectedOptionalScheduleIds,
    extras,
    dailyRatesForClass,
    prospectiveStudentName,
    prospectiveParentName,
    user?.displayName,
    user?.email,
  ]);

  if (!allowed) return null;

  const toggleOptionalSchedule = (id: string) => {
    setSelectedOptionalScheduleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
  };

  const handleAddExtra = () => {
    const amt = Number(newExtraAmount);
    if (!newExtraLabel.trim() || !Number.isFinite(amt) || amt <= 0) return;
    setExtras((prev) => [
      ...prev,
      {
        id: `extra_${Date.now()}_${prev.length}`,
        label: newExtraLabel.trim(),
        amount: amt,
        category: newExtraCategory,
      },
    ]);
    setNewExtraLabel('');
    setNewExtraAmount('');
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
                  {classes.length === 0 && <option value="">No active classes found</option>}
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

            {/* PQ-04 No Approved Schedules Banner */}
            {quote?.noApprovedSchedulesForPeriod && !quote.hasBlockingConflicts && (
              <div className="rounded-xl border border-amber-200 bg-amber-50 p-3 text-amber-900 text-xs">
                <strong>No Approved Fee Schedules</strong> exist yet for {term}, {academicYear}. Approve schedules in Finance Settings before quoting term fees (you may still enter one-time admission items below).
              </div>
            )}

            {/* PQ-01: Compulsory (Locked) vs Optional Approved Schedules */}
            {(compulsoryApproved.length > 0 || optionalApproved.length > 0) && (
              <div className="rounded-xl border border-slate-200 p-3 space-y-2.5">
                {compulsoryApproved.length > 0 && (
                  <div className="space-y-1.5">
                    <div className="flex items-center justify-between">
                      <span className="font-bold text-slate-900 flex items-center gap-1.5">
                        <Lock className="h-3.5 w-3.5 text-emerald-700" />
                        Compulsory Approved Fees (Automatically Included)
                      </span>
                      <Badge variant="outline" className="text-[10px] bg-emerald-50 text-emerald-800 border-emerald-200">
                        {compulsoryApproved.length} compulsory
                      </Badge>
                    </div>
                    <div className="flex flex-wrap gap-1.5">
                      {compulsoryApproved.map((s) => (
                        <Badge key={s.id} variant="secondary" className="text-[11px] font-medium">
                          {s.label || s.feeType} (v{s.version})
                        </Badge>
                      ))}
                    </div>
                  </div>
                )}

                {optionalApproved.length > 0 && (
                  <div className="space-y-1.5 pt-2 border-t border-slate-100">
                    <span className="font-bold text-slate-900 block">3. Optional Approved Fee Schedules</span>
                    <div className="grid sm:grid-cols-2 gap-2">
                      {optionalApproved.map((s) => (
                        <label
                          key={s.id}
                          className="flex items-center gap-2 rounded-lg border border-slate-200 px-2.5 py-2 cursor-pointer hover:bg-slate-50"
                        >
                          <Checkbox
                            checked={selectedOptionalScheduleIds.includes(s.id)}
                            onCheckedChange={() => toggleOptionalSchedule(s.id)}
                          />
                          <div>
                            <div className="font-semibold text-slate-900">{s.label || s.feeType}</div>
                            <div className="text-[10px] text-slate-500">Optional · v{s.version}</div>
                          </div>
                        </label>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )}

            {/* One-Time Admission / Optional Items */}
            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <span className="font-bold text-slate-900 block">Add One-Time Admission or Optional Items</span>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <Input
                  value={newExtraLabel}
                  onChange={(e) => setNewExtraLabel(e.target.value)}
                  placeholder="e.g. Admission Form, Uniform Set, Textbooks"
                  className="h-8 text-xs sm:col-span-6"
                />
                <Input
                  type="number"
                  step="0.01"
                  min="0"
                  value={newExtraAmount}
                  onChange={(e) => setNewExtraAmount(e.target.value)}
                  placeholder="GH₵ Amount"
                  className="h-8 text-xs sm:col-span-3"
                />
                <select
                  value={newExtraCategory}
                  onChange={(e) => setNewExtraCategory(e.target.value === 'optional' ? 'optional' : 'admission')}
                  className="h-8 rounded-md border border-slate-200 bg-white px-2 text-xs sm:col-span-2"
                >
                  <option value="admission">One-Time</option>
                  <option value="optional">Optional</option>
                </select>
                <Button type="button" size="sm" variant="outline" onClick={handleAddExtra} className="h-8 sm:col-span-1 px-2">
                  <Plus className="h-3.5 w-3.5" />
                </Button>
              </div>
              {extras.length > 0 && (
                <div className="space-y-1 pt-1">
                  {extras.map((ex) => (
                    <div key={ex.id} className="flex items-center justify-between bg-slate-50 rounded px-2.5 py-1">
                      <span>
                        <strong>{ex.label}</strong> <span className="text-slate-500">({ex.category === 'admission' ? 'One-Time Admission' : 'Optional'})</span>
                      </span>
                      <div className="flex items-center gap-2">
                        <span className="font-semibold">{cedi(ex.amount)}</span>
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
            {quote && !quote.hasBlockingConflicts && (
              <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2.5" data-testid="proforma-quote-preview">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-black text-indigo-950 text-sm">
                      {quote.className} ({quote.boardingStatus}) — {quote.term}, {quote.academicYear}
                    </p>
                    <p className="text-[10px] text-indigo-800">
                      Ref: {quote.quoteReference} · {quote.validityStatement}
                    </p>
                  </div>
                  <Badge className="bg-indigo-100 text-indigo-900 border-indigo-300 text-[10px] font-bold">
                    PROFORMA — NON-POSTING
                  </Badge>
                </div>

                {quote.recurringCompulsoryLines.length > 0 && (
                  <div className="bg-white rounded-lg border border-indigo-100 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-indigo-900">A. Recurring Compulsory Term Fees</p>
                    {quote.recurringCompulsoryLines.map((l) => (
                      <div key={l.id} className="flex justify-between gap-2">
                        <span>{l.label} <span className="text-[10px] text-slate-500">({l.pricingBasis})</span></span>
                        <span className="font-bold">{cedi(l.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {quote.oneTimeAdmissionLines.length > 0 && (
                  <div className="bg-white rounded-lg border border-indigo-100 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-indigo-900">B. One-Time Admission Charges (Non-Recurring)</p>
                    {quote.oneTimeAdmissionLines.map((l) => (
                      <div key={l.id} className="flex justify-between gap-2">
                        <span>{l.label}</span>
                        <span className="font-bold">{cedi(l.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {quote.optionalServiceLines.length > 0 && (
                  <div className="bg-white rounded-lg border border-indigo-100 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-indigo-900">C. Optional Services &amp; Materials</p>
                    {quote.optionalServiceLines.map((l) => (
                      <div key={l.id} className="flex justify-between gap-2">
                        <span>{l.label}</span>
                        <span className="font-bold">{cedi(l.amount)}</span>
                      </div>
                    ))}
                  </div>
                )}

                {quote.dailyRateLines.length > 0 && (
                  <div className="bg-amber-50/70 rounded-lg border border-amber-200 p-2.5 space-y-1">
                    <p className="text-[10px] font-bold uppercase text-amber-900">D. Daily / Usage-Based Rates (Not in Fixed Total)</p>
                    {quote.dailyRateLines.map((d) => (
                      <div key={d.id} className="text-[11px] text-amber-950">
                        • <strong>{d.label}:</strong> {d.note}
                      </div>
                    ))}
                  </div>
                )}

                <div className="rounded-lg bg-emerald-50 border border-emerald-200 p-2.5 space-y-1">
                  <div className="flex items-center justify-between text-sm font-black text-emerald-950">
                    <span>Fixed Initial Admission Cost:</span>
                    <span>{cedi(quote.fixedInitialAdmissionCost)}</span>
                  </div>
                  {quote.recurringTermSubtotal > 0 && (
                    <div className="flex items-center justify-between text-[11px] text-emerald-800">
                      <span>Recurring Compulsory Term Fees (subsequent terms):</span>
                      <strong>{cedi(quote.recurringTermSubtotal)}</strong>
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
                      Additional usage-based charges excluded from estimate: {quote.excludedUsageOnlyLabels.join(', ')}.
                    </p>
                  )}
                </div>
              </div>
            )}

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
