'use client';

/**
 * Student Term Bill — preview, print, PDF download and share (phone share sheet: WhatsApp, email…).
 * Read-only: it is computed from the bills already loaded for the student and never writes anything.
 * Distinct from the Account Statement (GenerateStatement) and the Payment Receipt.
 */
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { format } from 'date-fns';
import { FileText, Download, Loader2, Printer, Share2 } from 'lucide-react';
import { useDoc, useFirestore, useMemoFirebase } from '@/firebase';
import { useCurrentSchool } from '@/hooks/use-current-school';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { formatStudentId } from '@/lib/student-utils';
import { DAILY_CHARGING_BASIS, describeDailyService, formatBillDate, type DailyServiceLine, type TermBill, type TermBillLine } from '@/lib/term-bill';
import {
  BILLING_ENQUIRIES_HEADING,
  BILLING_ENQUIRIES_NOTE,
  resolveBillingContact,
  resolveStudentClassDetailForPeriod,
  termBillProfile,
  summarizePreviousBalance,
  type ResolvedBillingContact,
  type TermBillFormat,
} from '@/lib/term-bill-presentation';
import { termBillForStudent } from '@/lib/term-bill-batch';
import { buildTermBillPdf } from '@/lib/term-bill-pdf';
import { billingTermChoice } from '@/components/finance/BillForTermPicker';
import { compareTermIds, type TermStamp } from '@/lib/term';

const cedi = (n: number) => `${n < 0 ? '-' : ''}GH₵${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

export async function logoAsDataUrl(url?: string): Promise<string> {
  if (!url) return '';
  try {
    const fetchUrl = url.startsWith('https://firebasestorage.googleapis.com') ? `/api/proxy-image?url=${encodeURIComponent(url)}` : url;
    const res = await fetch(fetchUrl);
    if (!res.ok) return '';
    const blob = await res.blob();
    return await new Promise(resolve => { const r = new FileReader(); r.onloadend = () => resolve(String(r.result || '')); r.readAsDataURL(blob); });
  } catch { return ''; }
}

/** School details printed on every Term Bill (individual and bulk). */
export function termBillSchoolInfo(profile: any, logo: string) {
  const billingContact = resolveBillingContact(profile);
  return {
    name: profile?.name, motto: profile?.motto, address: profile?.address,
    contactLine: [profile?.phone, profile?.email, profile?.website || profile?.schoolWebsite].filter(Boolean).join(' | '),
    logoDataUrl: logo || undefined, primaryColor: profile?.brandColor, secondaryColor: profile?.secondaryColor,
    paymentInstructions: profile?.billPaymentInstructions, notes: profile?.billNotes,
    accountsContact: billingContact.phone,
    billingContact,
  };
}

export interface TermBillDialogProps {
  student: any;
  /** The student's bills already loaded by the page (any term). */
  records: any[];
  className?: string;
  triggerLabel?: string;
  /** Records that may be this student's but could not be attributed safely (BILL-17): the bill says the balance is not final. */
  incomplete?: { count: number; amount: number } | null;
}

export function TermBillDialog({ student, records, className, triggerLabel = 'Term Bill', incomplete = null }: TermBillDialogProps) {
  const firestore = useFirestore();
  const { schoolId } = useCurrentSchool();
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [logo, setLogo] = useState('');
  const [canteen, setCanteen] = useState<any>(null);
  const [routes, setRoutes] = useState<any[]>([]);
  const [arrangements, setArrangements] = useState<any[]>([]);
  const [fetchedClassName, setFetchedClassName] = useState<string | undefined>(undefined);
  const [formatMode, setFormatMode] = useState<TermBillFormat>('detailed');
  // null = still loading / could not be read: individual rates are then unknown, so no daily rate is printed
  // (never a standard rate that might be wrong for this student).
  const [arrangementsLoaded, setArrangementsLoaded] = useState<boolean | null>(null);

  const settingsRef = useMemoFirebase(() => (firestore && schoolId ? doc(firestore, 'schoolSettings', schoolId) : null), [firestore, schoolId]);
  const { data: settingsDoc } = useDoc<any>(settingsRef);
  // Same rule as bulk bills: billing fields only from schoolSettings (AUD-FIN-05).
  const profile = useMemo(() => (settingsDoc ? termBillProfile(settingsDoc) : settingsDoc), [settingsDoc]);
  // Names of every class referenced by this student's bills (historical class on the bill, AUD-FIN-06).
  const [recordClassNames, setRecordClassNames] = useState<Record<string, string>>({});

  // Rates are read only when the dialog is opened (2 small reads), and never written.
  useEffect(() => {
    if (!open || !firestore || !schoolId) return;
    let live = true;
    getDoc(doc(firestore, 'schoolSettings', schoolId, 'rates', 'canteen')).then(s => live && setCanteen(s.exists() ? s.data() : null)).catch(() => undefined);
    getDocs(query(collection(firestore, 'routes'), where('schoolId', '==', schoolId)))
      .then(s => live && setRoutes(s.docs.map(d => ({ id: d.id, ...(d.data() as any) })))).catch(() => undefined);
    // Approved individual rates/exemptions of this student (shown on the bill exactly as billing applies them).
    // One query per identifier, filtered to Approved (the only ones a parent may read); a refused identifier
    // (not linked to this parent) is skipped, but if none can be read the rates are treated as unknown.
    const keys = Array.from(new Set([student?.uid, student?.id].filter(Boolean)));
    setArrangementsLoaded(null);
    Promise.allSettled(keys.map(k => getDocs(query(collection(firestore, 'serviceArrangements'),
      where('schoolId', '==', schoolId), where('studentId', '==', k), where('status', '==', 'Approved')))))
      .then(results => {
        if (!live) return;
        const ok = results.filter((r): r is PromiseFulfilledResult<any> => r.status === 'fulfilled');
        setArrangements(ok.flatMap(r => r.value.docs.map((d: any) => ({ id: d.id, ...(d.data() as any) }))));
        setArrangementsLoaded(keys.length === 0 || ok.length > 0);
      });
    logoAsDataUrl(profile?.logoUrl).then(v => live && setLogo(v));
    if (!className && !student?.className && student?.classId) {
      getDoc(doc(firestore, 'classes', student.classId))
        .then(s => {
          if (!live || !s.exists()) return;
          const d: any = s.data();
          if (!d?.schoolId || d.schoolId === schoolId) setFetchedClassName(d?.name || undefined);
        })
        .catch(() => undefined);
    } else {
      setFetchedClassName(undefined);
    }
    const recordClassIds = Array.from(new Set((records || [])
      .map((r: any) => (typeof r?.classId === 'string' ? r.classId.trim() : ''))
      .filter((id: string) => id && !['all', 'unassigned', 'none', 'null', 'undefined'].includes(id.toLowerCase()))))
      .slice(0, 20);
    Promise.allSettled(recordClassIds.map(id => getDoc(doc(firestore, 'classes', id))))
      .then(results => {
        if (!live) return;
        const map: Record<string, string> = {};
        results.forEach(r => {
          if (r.status !== 'fulfilled' || !r.value.exists()) return;
          const d: any = r.value.data();
          if ((!d?.schoolId || d.schoolId === schoolId) && d?.name) map[r.value.id] = d.name;
        });
        setRecordClassNames(map);
      });
    return () => { live = false; };
  }, [open, firestore, schoolId, profile?.logoUrl, className, student?.classId, student?.className, records]);

  const today = format(new Date(), 'yyyy-MM-dd');
  const choice = useMemo(() => billingTermChoice(profile, today), [profile, today]);
  const [termId, setTermId] = useState<string>('');
  useEffect(() => {
    if (choice && !termId) setTermId((choice.defaultIsNext ? choice.next : choice.current).termId);
  }, [choice, termId]);
  const term: TermStamp | null = choice ? (termId === choice.next.termId ? choice.next : choice.current) : null;
  const isNext = !!choice && term?.termId === choice.next.termId;

  // The student's CURRENT class: used for today's daily rates only.
  const currentClassName = className || fetchedClassName || undefined;

  const bill: TermBill | null = useMemo(() => {
    if (!term || !student || !schoolId) return null;
    return termBillForStudent(student, records || [], {
      schoolId,
      term,
      termStartDate: isNext ? profile?.nextTermDate : profile?.termStartDate,
      reopeningDate: isNext ? profile?.nextTermDate || null : profile?.termStartDate || null,
      today,
      canteen,
      routes,
      arrangements,
      arrangementsUnavailable: arrangementsLoaded !== true,
      rateDay: isNext && profile?.nextTermDate ? String(profile.nextTermDate).slice(0, 10) : today,
      // Daily rates are today's rates, so they follow the CURRENT class (never a historical one).
      classNames: currentClassName && student.classId ? { [student.classId]: currentClassName } : undefined,
      incomplete,
    });
  }, [term, student, records, isNext, profile, canteen, routes, arrangements, arrangementsLoaded, currentClassName, today, schoolId, incomplete?.count, incomplete?.amount]);

  // Class printed on the bill: the class on this term's own bills (only records attributed to this student by
  // the bill itself), with a visible note when it falls back to the current class or is ambiguous (AUD-FIN-06).
  const classDetail = useMemo(() => {
    const included = new Set(bill?.reconciliation.includedRecordIds || []);
    const names: Record<string, string> = { ...recordClassNames };
    if (student?.classId && currentClassName) names[student.classId] = currentClassName;
    return resolveStudentClassDetailForPeriod({
      student,
      records: (records || []).filter((r: any) => included.has(String(r?.id || ''))),
      termId: term?.termId,
      isHistoricalTerm: !!choice && !!term && compareTermIds(term.termId, choice.current.termId) < 0,
      classNames: names,
      explicitClassName: currentClassName,
    });
  }, [bill, records, recordClassNames, student, currentClassName, term, choice]);
  const resolvedClassName = classDetail.className;

  const studentName = `${student?.firstName || ''} ${student?.lastName || ''}`.trim();
  const fileName = `Term_Bill_${studentName}_${term?.termId || ''}_${formatMode}.pdf`.replace(/\s+/g, '_');

  const run = async (action: 'download' | 'print' | 'share') => {
    if (!bill) return;
    setBusy(true);
    try {
      const pdf = buildTermBillPdf({
        bill,
        student: { name: studentName, code: formatStudentId(student), className: resolvedClassName, classNote: classDetail.note },
        school: termBillSchoolInfo(profile, logo),
        format: formatMode,
      });
      if (action === 'download') { pdf.save(fileName); return; }
      if (action === 'print') {
        pdf.autoPrint();
        const win = window.open(pdf.output('bloburl') as unknown as string, '_blank');
        if (!win) pdf.save(fileName);
        return;
      }
      const file = new File([pdf.output('blob')], fileName, { type: 'application/pdf' });
      const nav = navigator as Navigator & { canShare?: (d: ShareData) => boolean };
      if (nav.share && nav.canShare?.({ files: [file] })) {
        try { await nav.share({ files: [file], title: `Term Bill — ${studentName}` }); }
        catch (e: any) { if (e?.name !== 'AbortError') throw e; }
      } else {
        pdf.save(fileName);
      }
    } catch (e) {
      console.error('Term bill PDF failed:', e);
      alert('Could not create the term bill. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" size="sm" className="w-full"><FileText className="mr-2 h-4 w-4" /> {triggerLabel}</Button>
      </DialogTrigger>
      <DialogContent className="max-w-3xl">
        <DialogHeader>
          <DialogTitle>Term Bill</DialogTitle>
          <DialogDescription>Previous balance, this term&apos;s fees and daily levies for {studentName || 'the student'}. Nothing is charged by creating it.</DialogDescription>
        </DialogHeader>

        <div className="flex flex-wrap items-center justify-between gap-2">
          {choice && (
            <div className="flex gap-2" role="group" aria-label="Term">
              {[choice.current, choice.next].map(t => (
                <Button key={t.termId} size="sm" variant={term?.termId === t.termId ? 'default' : 'outline'} onClick={() => setTermId(t.termId)}>
                  {t.term} {t.academicYear}
                </Button>
              ))}
            </div>
          )}
          <div className="flex items-center gap-1" role="group" aria-label="Bill Format" data-testid="term-bill-format-toggle">
            <Button size="sm" variant={formatMode === 'summary' ? 'default' : 'outline'} onClick={() => setFormatMode('summary')}>Summary</Button>
            <Button size="sm" variant={formatMode === 'detailed' ? 'default' : 'outline'} onClick={() => setFormatMode('detailed')}>Detailed</Button>
          </div>
        </div>

        <div className="max-h-[60vh] overflow-y-auto rounded-lg bg-slate-100 p-3">
          {!bill ? (
            <p className="p-6 text-center text-sm text-slate-500">Set the current academic year and term in School Profile to create term bills.</p>
          ) : (
            <TermBillPreview
              bill={bill}
              studentName={studentName}
              studentCode={formatStudentId(student)}
              className={resolvedClassName}
              classNote={classDetail.note}
              schoolName={profile?.name}
              format={formatMode}
              paymentInstructions={profile?.billPaymentInstructions}
              billNotes={profile?.billNotes}
              billingContact={resolveBillingContact(profile)}
            />
          )}
        </div>

        <div className="flex flex-wrap justify-end gap-2">
          <Button variant="outline" onClick={() => run('share')} disabled={!bill || busy}><Share2 className="mr-2 h-4 w-4" /> Share</Button>
          <Button variant="outline" onClick={() => run('print')} disabled={!bill || busy}><Printer className="mr-2 h-4 w-4" /> Print</Button>
          <Button onClick={() => run('download')} disabled={!bill || busy} className="bg-indigo-600 hover:bg-indigo-700">
            {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />} Download PDF
          </Button>
        </div>
      </DialogContent>
    </Dialog>
  );
}

function Lines({ items, sign = 1 }: { items: TermBillLine[]; sign?: number }) {
  return (
    <>
      {items.map(l => (
        <div key={l.recordId + l.label} className="flex justify-between py-0.5 pl-3 text-sm">
          <span>{l.label}</span><span className="tabular-nums">{cedi(sign * l.amount)}</span>
        </div>
      ))}
    </>
  );
}

function Total({ label, amount, strong }: { label: string; amount: number; strong?: boolean }) {
  return (
    <div className={`mt-1 flex justify-between rounded bg-slate-100 px-2 py-1 text-sm font-semibold ${strong ? 'text-base' : ''} ${amount < 0 ? 'text-emerald-700' : ''}`}>
      <span>{label}</span><span className="tabular-nums">{cedi(amount)}</span>
    </div>
  );
}

export function TermBillPreview({
  bill,
  studentName,
  studentCode,
  className,
  classNote,
  schoolName,
  format = 'detailed',
  paymentInstructions,
  billNotes,
  billingContact,
}: {
  bill: TermBill;
  studentName: string;
  studentCode?: string;
  className?: string;
  classNote?: string;
  schoolName?: string;
  format?: TermBillFormat;
  paymentInstructions?: string;
  billNotes?: string;
  billingContact?: ResolvedBillingContact;
}) {
  const p = bill.previous;
  const s = bill.summary;
  const isSummary = format === 'summary';
  const services: DailyServiceLine[] = bill.daily.services
    || bill.daily.rates.map(r => ({ service: r.service, status: 'daily' as const, rate: r.rate, basis: r.basis }));
  const asAt = formatBillDate(bill.issueDate);
  const groupedPrevious = isSummary ? summarizePreviousBalance(p) : [];
  const contact = billingContact || resolveBillingContact(null);
  return (
    <div className="space-y-4 rounded-lg bg-white p-5 text-slate-800 shadow-sm" data-testid="term-bill-preview" data-format={format}>
      <div className="flex items-start justify-between border-b pb-3">
        <div>
          <p className="text-lg font-bold uppercase">{schoolName || 'School'}</p>
          <p className="text-xs text-slate-500">{isSummary ? 'Summary' : 'Detailed'} · Ref {bill.reference} · Issued {bill.issueDate}</p>
        </div>
        <div className="text-right">
          <p className="text-xl font-black">TERM BILL</p>
          <p className="text-sm">{bill.term.term} {bill.term.academicYear}</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-3">
        <div><p className="text-[10px] font-bold text-slate-400">STUDENT</p><p className="font-semibold">{studentName}</p><p className="font-mono text-xs text-slate-500">{studentCode}</p></div>
        <div><p className="text-[10px] font-bold text-slate-400">CLASS</p><p data-testid="term-bill-class">{className || '—'}</p>{classNote && <p className="text-[10px] italic text-amber-700" data-testid="term-bill-class-note">{classNote}</p>}</div>
        <div><p className="text-[10px] font-bold text-slate-400">RE-OPENING · DUE</p><p>{bill.reopeningDate || '—'} · {bill.paymentDueDate || '—'}</p></div>
      </div>

      {bill.incomplete && (
        <p data-testid="term-bill-incomplete" className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs font-medium text-amber-900">This balance may be incomplete: some earlier records could not be matched to this student with certainty and are being confirmed by the accounts office.</p>
      )}
      <div data-testid="term-bill-payable" className={`flex items-center justify-between rounded-lg px-4 py-3 text-white ${s.netPayable < 0 ? 'bg-emerald-600' : 'bg-indigo-700'}`}>
        <div>
          <p className="text-sm font-black">{s.netPayable < 0 ? 'CREDIT IN YOUR FAVOUR' : 'NET AMOUNT PAYABLE'}</p>
          <p className="text-xs opacity-90">Balance as at {asAt}{s.netPayable >= 0 && bill.paymentDueDate ? ` · due by ${formatBillDate(bill.paymentDueDate)}` : ''}</p>
        </div>
        <p className="text-2xl font-black tabular-nums">{cedi(Math.abs(s.netPayable))}</p>
      </div>

      <section>
        <h3 className="border-b text-xs font-bold tracking-wide text-indigo-700">
          {isSummary ? 'A. PREVIOUS ACCOUNT BALANCE (SUMMARY)' : 'A. PREVIOUS ACCOUNT BALANCE'}
        </h3>
        {!p.fees.length && !p.dailyLevies.length && !p.credits.length && <p className="py-1 text-sm text-slate-500">No balance brought forward from earlier terms</p>}
        {isSummary ? (
          groupedPrevious.map(g => (
            <div key={g.key} className="flex justify-between py-0.5 pl-3 text-sm">
              <span>{g.label}{g.count > 1 ? ` (${g.count} items)` : ''}</span>
              <span className="tabular-nums">{cedi(g.amount)}</span>
            </div>
          ))
        ) : (
          <>
            {p.fees.length > 0 && <><p className="pt-1 text-sm font-medium">Outstanding fees from earlier terms</p><Lines items={p.fees} /></>}
            {p.dailyLevies.length > 0 && <><p className="pt-1 text-sm font-medium">Unpaid daily levies (earlier)</p><Lines items={p.dailyLevies} /></>}
            {p.credits.length > 0 && <><p className="pt-1 text-sm font-medium">Credits and adjustments</p><Lines items={p.credits} /></>}
          </>
        )}
        <Total label={p.total < 0 ? 'Net credit brought forward' : 'Net balance brought forward'} amount={p.total} />
      </section>

      <section>
        <h3 className="border-b text-xs font-bold tracking-wide text-indigo-700">B. {bill.term.term.toUpperCase()} FEES</h3>
        {bill.current.charges.length ? <Lines items={bill.current.charges} /> : <p className="py-1 text-sm text-slate-500">No fees billed for this term yet</p>}
        {bill.current.discounts.length > 0 && <Lines items={bill.current.discounts} sign={-1} />}
        <Total label="Total term fees" amount={bill.current.netCharges} />
      </section>

      <section>
        <h3 className="border-b text-xs font-bold tracking-wide text-indigo-700">C. PAYMENT SUMMARY (BALANCES AS AT {asAt.toUpperCase()})</h3>
        <div className="flex justify-between py-0.5 text-sm"><span>Previous net balance (A)</span><span>{cedi(s.previousBalance)}</span></div>
        <div className="flex justify-between py-0.5 text-sm"><span>Current term charges (B, before discounts)</span><span>{cedi(s.currentCharges)}</span></div>
        {s.discounts > 0 && <div className="flex justify-between py-0.5 text-sm"><span>Less discounts and scholarships</span><span>{cedi(-s.discounts)}</span></div>}
        {s.payments > 0 && <div className="flex justify-between py-0.5 text-sm"><span>Less payments received on this term&apos;s fees</span><span>{cedi(-s.payments)}</span></div>}
        {Math.abs(s.dailyLeviesUnpaid) > 0.009 && <div className="flex justify-between py-0.5 text-sm"><span>Daily levies already charged this term and not yet paid</span><span>{cedi(s.dailyLeviesUnpaid)}</span></div>}
        <Total label={`${s.netPayable < 0 ? 'Credit in your favour' : 'Net amount payable'} as at ${asAt}`} amount={s.netPayable} strong />
      </section>

      {(services.length > 0 || bill.daily.incurred.count > 0) && (
        <section data-testid="term-bill-daily">
          <h3 className="border-b text-xs font-bold tracking-wide text-indigo-700">D. DAILY LEVIES</h3>
          {bill.daily.incurred.count > 0 && (
            <>
              <p className="pt-1 text-sm font-medium">Already charged this term (included in C above)</p>
              <div className="flex justify-between py-0.5 pl-3 text-sm"><span>{bill.daily.incurred.count} daily charge(s): {cedi(bill.daily.incurred.billed)} charged, {cedi(bill.daily.incurred.paid)} paid; unpaid</span><span>{cedi(bill.daily.incurred.unpaid)}</span></div>
            </>
          )}
          {services.length > 0 && (
            <>
              <p className="pt-1 text-sm font-medium">Daily rates from now on (not included in the amount payable)</p>
              {services.map(l => {
                const d = describeDailyService(l);
                return (
                  <div key={l.service} data-status={l.status} className="flex justify-between py-0.5 pl-3 text-sm">
                    <span>{d.label} {d.note && <span className="text-xs text-slate-500">({d.note})</span>}</span>
                    <span>{d.amount !== null ? cedi(d.amount) : ''}</span>
                  </div>
                );
              })}
              {bill.daily.rates.length > 1 && <div className="flex justify-between py-0.5 pl-3 text-sm font-semibold"><span>Combined daily rate</span><span>{cedi(bill.daily.combinedRate)}</span></div>}
            </>
          )}
          <p className="pt-1 text-xs italic text-amber-700">{DAILY_CHARGING_BASIS}</p>
        </section>
      )}

      {bill.reconciliation.excludedLaterTermBills.count > 0 && (
        <p className="text-xs text-slate-500">{bill.reconciliation.excludedLaterTermBills.count} bill(s) prepared for a later term are not on this bill.</p>
      )}

      <div className="space-y-3 border-t pt-3">
        <div>
          <h4 className="text-xs font-bold tracking-wide text-slate-700">HOW TO PAY</h4>
          <p className="mt-0.5 text-xs text-slate-600">
            {paymentInstructions || `Pay at the school accounts office and quote the bill reference ${bill.reference}. Keep your receipt.`}
          </p>
          {billNotes && <p className="mt-1 text-xs text-slate-500">{billNotes}</p>}
        </div>

        <div className="rounded-lg border border-slate-200 bg-slate-50 p-3 space-y-1" data-testid="term-bill-enquiries">
          <h4 className="text-xs font-bold tracking-wide text-indigo-700">{BILLING_ENQUIRIES_HEADING}</h4>
          <p className="text-xs text-slate-600">{BILLING_ENQUIRIES_NOTE}</p>
          {contact.available && (
            <p className="text-xs font-semibold text-slate-800" data-testid="term-bill-enquiries-contact">
              {contact.designation}: {[
                contact.phone ? `Tel: ${contact.phone}` : '',
                contact.email ? `Email: ${contact.email}` : '',
                contact.officeHours ? `Hours: ${contact.officeHours}` : '',
              ].filter(Boolean).join(' | ')}
            </p>
          )}
          {contact.appreciationMessage && (
            <p className="text-xs italic text-slate-500">{contact.appreciationMessage}</p>
          )}
        </div>
      </div>
    </div>
  );
}
