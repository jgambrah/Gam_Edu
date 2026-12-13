'use client';

/**
 * Prospective Parent Fee Quotation (Proforma Bill) Dialog.
 *
 * Restricted to Accountant, Director, and Administrator roles (`canGenerateProformaQuote`).
 * Strictly non-posting: pulls Approved Fee Schedules for the selected class/term and
 * generates a branded A4 PDF or WhatsApp summary without writing to `financialRecords`.
 */
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { useFirestore, useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Checkbox } from '@/components/ui/checkbox';
import { Copy, Download, FileText, Loader2, Plus, Printer, Trash2 } from 'lucide-react';
import type { FeeScheduleEntry } from '@/lib/billing-engine';
import {
  buildProformaFeeQuote,
  canGenerateProformaQuote,
  formatProformaWhatsAppText,
  generateProformaQuotePdf,
  type ProformaExtraItem,
  type ProformaSchoolInfo,
} from '@/lib/proforma-fee-quote';

const cedi = (n: number) =>
  `GH₵${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

const TERMS = ['First Term', 'Second Term', 'Third Term'];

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
  const firestore = useFirestore();
  const { toast } = useToast();

  const allowed = canGenerateProformaQuote(role);

  const [open, setOpen] = useState(false);
  const [loading, setLoading] = useState(false);

  const [schoolInfo, setSchoolInfo] = useState<ProformaSchoolInfo>({ name: 'School' });
  const [classes, setClasses] = useState<Array<{ id: string; name: string }>>([]);
  const [schedules, setSchedules] = useState<FeeScheduleEntry[]>([]);

  const [academicYear, setAcademicYear] = useState('2026-2027');
  const [term, setTerm] = useState('First Term');
  const [selectedClassId, setSelectedClassId] = useState('');
  const [boardingStatus, setBoardingStatus] = useState<'Day' | 'Boarding'>('Day');
  const [prospectiveParentName, setProspectiveParentName] = useState('');
  const [prospectiveStudentName, setProspectiveStudentName] = useState('');
  const [validDays, setValidDays] = useState(14);

  const [selectedScheduleIds, setSelectedScheduleIds] = useState<string[]>([]);
  const [extras, setExtras] = useState<ProformaExtraItem[]>([]);
  const [newExtraLabel, setNewExtraLabel] = useState('');
  const [newExtraAmount, setNewExtraAmount] = useState('');
  const [newExtraCategory, setNewExtraCategory] = useState<'admission' | 'optional'>('admission');

  useEffect(() => {
    if (!open || !firestore || !schoolId || !allowed) return;
    let live = true;
    setLoading(true);
    (async () => {
      try {
        const [settingsSnap, classSnap, schedSnap] = await Promise.all([
          getDoc(doc(firestore, 'schoolSettings', schoolId)),
          getDocs(query(collection(firestore, 'classes'), where('schoolId', '==', schoolId))),
          getDocs(query(collection(firestore, 'feeSchedules'), where('schoolId', '==', schoolId))),
        ]);
        if (!live) return;

        const st = settingsSnap.exists() ? (settingsSnap.data() as Record<string, any>) : {};
        setSchoolInfo({
          name: String(st.name || st.schoolName || 'School'),
          address: st.address || '',
          phone: st.phone || '',
          email: st.email || '',
          motto: st.motto || '',
          billingContactLabel: st.billingContactLabel || st.billingContactDesignation || '',
          billingContactPhone: st.billingContactPhone || '',
          billingContactEmail: st.billingContactEmail || '',
          billingOfficeHours: st.billingOfficeHours || '',
          paymentInstructions: st.paymentInstructions || st.termBillPaymentInfo || '',
        });
        if (st.academicYear) setAcademicYear(String(st.academicYear));
        if (st.term) setTerm(String(st.term));

        const clsList = classSnap.docs
          .map((d) => ({ id: d.id, name: String((d.data() as any).name || d.id) }))
          .sort((a, b) => a.name.localeCompare(b.name));
        setClasses(clsList);
        if (clsList.length > 0 && !selectedClassId) {
          setSelectedClassId(clsList[0].id);
        }

        const schedList: FeeScheduleEntry[] = schedSnap.docs.map((d) => ({
          id: d.id,
          ...(d.data() as any),
        }));
        setSchedules(schedList);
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
  }, [open, firestore, schoolId, allowed, toast]);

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

  // Auto-select all compulsory Approved schedules whenever term/schedules change
  useEffect(() => {
    setSelectedScheduleIds(approvedForTerm.filter((s) => s.compulsory).map((s) => s.id));
  }, [approvedForTerm]);

  const academicYears = useMemo(() => {
    const yrs = new Set<string>([academicYear, '2025-2026', '2026-2027', '2027-2028']);
    for (const s of schedules) {
      if (s.academicYear) yrs.add(String(s.academicYear));
    }
    return Array.from(yrs).filter(Boolean).sort().reverse();
  }, [schedules, academicYear]);

  const selectedClass = useMemo(
    () => classes.find((c) => c.id === selectedClassId) || { id: selectedClassId, name: 'Selected Class' },
    [classes, selectedClassId],
  );

  const quote = useMemo(() => {
    if (!selectedClassId) return null;
    return buildProformaFeeQuote({
      school: schoolInfo,
      academicYear,
      term,
      classId: selectedClass.id,
      className: selectedClass.name,
      boardingStatus,
      schedules,
      selectedScheduleIds,
      extras,
      prospectiveStudentName,
      prospectiveParentName,
      preparedByName: user?.displayName || user?.email || undefined,
      validDays,
    });
  }, [
    schoolInfo,
    academicYear,
    term,
    selectedClass,
    selectedClassId,
    boardingStatus,
    schedules,
    selectedScheduleIds,
    extras,
    prospectiveStudentName,
    prospectiveParentName,
    user?.displayName,
    user?.email,
    validDays,
  ]);

  if (!allowed) return null;

  const toggleSchedule = (id: string) => {
    setSelectedScheduleIds((prev) => (prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id]));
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

  const handleDownloadPdf = () => {
    if (!quote) return;
    const pdf = generateProformaQuotePdf(quote);
    pdf.save(`${quote.quoteReference}.pdf`);
    toast({ title: 'Proforma Fee Quote Downloaded', description: `Saved ${quote.quoteReference}.pdf (non-posting).` });
  };

  const handlePrintPdf = () => {
    if (!quote) return;
    const pdf = generateProformaQuotePdf(quote);
    const blobUrl = pdf.output('bloburl');
    window.open(blobUrl, '_blank', 'noopener,noreferrer');
  };

  const handleCopyWhatsApp = async () => {
    if (!quote) return;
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
            Generate a branded admission fee breakdown using approved school fee schedules.{' '}
            <strong className="text-indigo-700">Non-posting:</strong> creates zero student accounts or ledger charges.
          </DialogDescription>
        </DialogHeader>

        {loading ? (
          <div className="py-12 flex items-center justify-center text-xs text-slate-500 gap-2">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading approved fee schedules…
          </div>
        ) : (
          <div className="space-y-4 text-xs">
            {/* Step 1: Class, Term & Optional Enquiry Header */}
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
              <div className="space-y-1">
                <Label className="text-xs font-bold">Target Class / Grade</Label>
                <select
                  aria-label="Target Class"
                  value={selectedClassId}
                  onChange={(e) => setSelectedClassId(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium"
                >
                  {classes.length === 0 && <option value="">No classes found</option>}
                  {classes.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Academic Year</Label>
                <select
                  aria-label="Academic Year"
                  value={academicYear}
                  onChange={(e) => setAcademicYear(e.target.value)}
                  className="h-9 w-full rounded-md border border-slate-200 bg-white px-2.5 text-xs font-medium"
                >
                  {academicYears.map((yr) => (
                    <option key={yr} value={yr}>
                      {yr}
                    </option>
                  ))}
                </select>
              </div>
              <div className="space-y-1">
                <Label className="text-xs font-bold">Term &amp; Student Type</Label>
                <div className="grid grid-cols-2 gap-1.5">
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
                  <select
                    aria-label="Boarding Status"
                    value={boardingStatus}
                    onChange={(e) => setBoardingStatus(e.target.value === 'Boarding' ? 'Boarding' : 'Day')}
                    className="h-9 rounded-md border border-slate-200 bg-white px-2 text-xs font-medium"
                  >
                    <option value="Day">Day</option>
                    <option value="Boarding">Boarding</option>
                  </select>
                </div>
              </div>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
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
              <div className="space-y-1">
                <Label className="text-xs">Quote Validity (Days)</Label>
                <Input
                  type="number"
                  min={1}
                  max={90}
                  value={validDays}
                  onChange={(e) => setValidDays(Math.max(1, Number(e.target.value || 14)))}
                  className="h-8 text-xs"
                />
              </div>
            </div>

            {/* Step 2: Approved Fee Schedules for Selected Term */}
            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <div className="flex items-center justify-between">
                <span className="font-bold text-slate-900">Approved Fee Schedules ({term}, {academicYear})</span>
                <Badge variant="outline" className="text-[10px]">
                  {approvedForTerm.length} approved
                </Badge>
              </div>
              {approvedForTerm.length === 0 ? (
                <p className="text-slate-500 text-xs py-1">
                  No Approved fee schedules found for {term} {academicYear}. You can still add admission/fee items below or approve schedules in Finance Settings.
                </p>
              ) : (
                <div className="grid sm:grid-cols-2 gap-2">
                  {approvedForTerm.map((s) => (
                    <label
                      key={s.id}
                      className="flex items-center justify-between gap-2 rounded-lg border border-slate-200 px-2.5 py-2 cursor-pointer hover:bg-slate-50"
                    >
                      <div className="flex items-center gap-2">
                        <Checkbox
                          checked={selectedScheduleIds.includes(s.id)}
                          onCheckedChange={() => toggleSchedule(s.id)}
                        />
                        <div>
                          <div className="font-semibold text-slate-900">{s.label || s.feeType}</div>
                          <div className="text-[10px] text-slate-500">
                            {s.compulsory ? 'Compulsory' : 'Optional'} · v{s.version}
                          </div>
                        </div>
                      </div>
                    </label>
                  ))}
                </div>
              )}
            </div>

            {/* Optional One-Off Admission / Service Items */}
            <div className="rounded-xl border border-slate-200 p-3 space-y-2">
              <span className="font-bold text-slate-900 block">Add New Admission / Optional Items (Not Posted)</span>
              <div className="grid grid-cols-1 sm:grid-cols-12 gap-2">
                <Input
                  value={newExtraLabel}
                  onChange={(e) => setNewExtraLabel(e.target.value)}
                  placeholder="e.g. Admission Form, Uniform, Textbooks, Canteen"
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
                  <option value="admission">Admission</option>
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
                        <strong>{ex.label}</strong> <span className="text-slate-500">({ex.category})</span>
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

            {/* Step 3: Live Proforma Summary Preview */}
            {quote && (
              <div className="rounded-xl border-2 border-indigo-200 bg-indigo-50/40 p-3.5 space-y-2" data-testid="proforma-quote-preview">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <p className="font-black text-indigo-950 text-sm">
                      {quote.className} ({quote.boardingStatus}) — {quote.term}, {quote.academicYear}
                    </p>
                    <p className="text-[10px] text-indigo-800">
                      Ref: {quote.quoteReference} · Valid until {quote.validUntilIso}
                    </p>
                  </div>
                  <Badge className="bg-indigo-100 text-indigo-900 border-indigo-300 text-[10px] font-bold">
                    PROFORMA — NON-POSTING
                  </Badge>
                </div>

                <div className="divide-y divide-indigo-100 bg-white rounded-lg border border-indigo-100 px-3">
                  {[...quote.compulsoryLines, ...quote.optionalLines].length === 0 ? (
                    <p className="py-3 text-center text-slate-500">Select at least one fee schedule or add an admission item.</p>
                  ) : (
                    [...quote.compulsoryLines, ...quote.optionalLines].map((l) => (
                      <div key={l.id} className="py-1.5 flex items-center justify-between gap-2">
                        <div>
                          <span className="font-semibold text-slate-900">{l.label}</span>{' '}
                          <span className="text-[10px] text-slate-500">({l.pricingBasis})</span>
                        </div>
                        <span className="font-bold text-slate-900">{cedi(l.amount)}</span>
                      </div>
                    ))
                  )}
                </div>

                <div className="flex items-center justify-between pt-1 text-sm font-black text-emerald-900">
                  <span>Total Quoted Fees:</span>
                  <span>{cedi(quote.grandTotal)}</span>
                </div>
              </div>
            )}

            {/* Action Buttons */}
            <div className="flex flex-wrap items-center justify-end gap-2 pt-2 border-t">
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!quote || quote.grandTotal <= 0}
                onClick={handleCopyWhatsApp}
                className="text-xs gap-1.5"
              >
                <Copy className="h-3.5 w-3.5" /> Copy WhatsApp Summary
              </Button>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!quote || quote.grandTotal <= 0}
                onClick={handlePrintPdf}
                className="text-xs gap-1.5"
              >
                <Printer className="h-3.5 w-3.5" /> Print Preview
              </Button>
              <Button
                type="button"
                size="sm"
                disabled={!quote || quote.grandTotal <= 0}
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
