'use client';

/**
 * Bulk Term Bills — for selected students, a class or the whole school, for the current or next term.
 * Preview first (totals per student), then ONE combined PDF (each student's bill starts on its own page and
 * is numbered on its own) or a single student's PDF. The figures come from termBillForStudent, the same
 * function the individual Term Bill uses. Read-only: nothing is written or charged, and no PDF is stored.
 * Finance staff only (the accounts page is restricted); every read is limited to this school.
 */
import { useEffect, useMemo, useState } from 'react';
import { collection, doc, getDoc, getDocs, query, where } from 'firebase/firestore';
import { format } from 'date-fns';
import { Download, FileStack, Loader2 } from 'lucide-react';
import { useFirestore } from '@/firebase';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { formatStudentId } from '@/lib/student-utils';
import { buildTermBillPdf } from '@/lib/term-bill-pdf';
import { resolveStudentClassDetailForPeriod, termBillProfile, type ResolvedStudentClassDetail, type TermBillFormat } from '@/lib/term-bill-presentation';
import { compareTermIds } from '@/lib/term';
import {
  chunk, studentRecordKeys, termBillBatchTotals, termBillsForStudents,
  TERM_BILL_BATCH_SIZE, TERM_BILL_MAX_STUDENTS, type TermBillBatchRow, type TermBillContext,
} from '@/lib/term-bill-batch';
import { billingTermChoice } from '@/components/finance/BillForTermPicker';
import { logoAsDataUrl, termBillSchoolInfo } from './TermBillDialog';
import type { jsPDF } from 'jspdf';
import { buildIdentityIndex } from '@/lib/student-identity';

const cedi = (n: number) => `${n < 0 ? '-' : ''}GH₵${Math.abs(n).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
type Scope = 'class' | 'selected' | 'school';

const nameOf = (s: any) => `${s?.firstName || ''} ${s?.lastName || ''}`.trim() || s?.name || 'Student';

/** Every bill of these students in this school (studentId `in` groups of 30 — the Firestore limit). */
export async function loadRecordsForStudents(firestore: any, schoolId: string, students: any[]): Promise<any[]> {
  const keys = Array.from(new Set(students.flatMap(studentRecordKeys)));
  const map = new Map<string, any>();
  for (const group of chunk(keys, 30)) {
    const snap = await getDocs(query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId), where('studentId', 'in', group)));
    snap.docs.forEach(d => map.set(d.id, { id: d.id, ...(d.data() as any) }));
  }
  return Array.from(map.values());
}

export function BulkTermBillDialog({ schoolId, students, classes, allStudents }: { schoolId: string; students: any[]; classes: Array<{ id: string; name?: string }>; /** every student of the school, withdrawn included (identity resolution) */ allStudents?: any[] }) {
  const firestore = useFirestore();
  const [open, setOpen] = useState(false);
  const [profile, setProfile] = useState<any>(null);
  const [scope, setScope] = useState<Scope>('class');
  const [classId, setClassId] = useState('');
  const [picked, setPicked] = useState<Set<string>>(new Set());
  const [search, setSearch] = useState('');
  const [termId, setTermId] = useState('');
  const [rows, setRows] = useState<Array<TermBillBatchRow & { classDetail?: ResolvedStudentClassDetail }> | null>(null);
  const [formatMode, setFormatMode] = useState<TermBillFormat>('detailed');
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [logo, setLogo] = useState('');

  useEffect(() => {
    if (!open || !firestore || !schoolId) return;
    let live = true;
    Promise.all([getDoc(doc(firestore, 'schools', schoolId)).catch(() => null), getDoc(doc(firestore, 'schoolSettings', schoolId)).catch(() => null)])
      .then(([a, b]) => {
        if (!live) return;
        // Billing fields only from schoolSettings, exactly as the individual bill (AUD-FIN-05).
        const p = termBillProfile(b?.exists() ? b.data() : null, a?.exists() ? a.data() : null) as any;
        setProfile(p);
        logoAsDataUrl(p.logoUrl).then(v => live && setLogo(v));
      });
    return () => { live = false; };
  }, [open, firestore, schoolId]);

  const today = format(new Date(), 'yyyy-MM-dd');
  const choice = useMemo(() => (profile ? billingTermChoice(profile, today) : null), [profile, today]);
  useEffect(() => { if (choice && !termId) setTermId((choice.defaultIsNext ? choice.next : choice.current).termId); }, [choice, termId]);
  const term = choice ? (termId === choice.next.termId ? choice.next : choice.current) : null;
  const isNext = !!choice && term?.termId === choice.next.termId;
  const classNames = useMemo(() => Object.fromEntries((classes || []).map(c => [c.id, c.name || c.id])), [classes]);

  const targets = useMemo(() => {
    const list = scope === 'school' ? students : scope === 'class' ? students.filter(s => s.classId === classId) : students.filter(s => picked.has(s.uid || s.id));
    return [...list].sort((a, b) => (classNames[a.classId] || '').localeCompare(classNames[b.classId] || '') || nameOf(a).localeCompare(nameOf(b)));
  }, [scope, students, classId, picked, classNames]);
  useEffect(() => { setRows(null); setError(null); }, [scope, classId, picked, termId]);

  const prepare = async () => {
    if (!firestore || !term || targets.length === 0) return;
    if (targets.length > TERM_BILL_MAX_STUDENTS) { setError(`At most ${TERM_BILL_MAX_STUDENTS} students at a time; choose a class.`); return; }
    setError(null);
    setBusy('Reading rates…');
    try {
      const [canteenSnap, routeSnap, arrSnap] = await Promise.all([
        getDoc(doc(firestore, 'schoolSettings', schoolId, 'rates', 'canteen')),
        getDocs(query(collection(firestore, 'routes'), where('schoolId', '==', schoolId))),
        getDocs(query(collection(firestore, 'serviceArrangements'), where('schoolId', '==', schoolId), where('status', '==', 'Approved'))).catch(() => null),
      ]);
      const ctx: TermBillContext = {
        schoolId, term, today,
        termStartDate: isNext ? profile?.nextTermDate : profile?.termStartDate,
        reopeningDate: isNext ? profile?.nextTermDate || null : profile?.termStartDate || null,
        canteen: canteenSnap.exists() ? canteenSnap.data() : null,
        routes: routeSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })),
        arrangements: arrSnap ? arrSnap.docs.map(d => ({ id: d.id, ...(d.data() as any) })) : [],
        arrangementsUnavailable: !arrSnap,
        rateDay: isNext && profile?.nextTermDate ? String(profile.nextTermDate).slice(0, 10) : today,
        classNames,
        // The whole school's students (the dialog is given all of them): a number shared by two students is
        // detected and never attributed to either (BILL-17).
        identity: buildIdentityIndex(allStudents && allStudents.length ? allStudents : students, schoolId),
      };
      const out: Array<TermBillBatchRow & { classDetail?: ResolvedStudentClassDetail }> = [];
      const groups = chunk(targets, TERM_BILL_BATCH_SIZE);
      for (let i = 0; i < groups.length; i++) {
        setBusy(`Reading accounts… ${Math.min((i + 1) * TERM_BILL_BATCH_SIZE, targets.length)} of ${targets.length}`);
        const records = await loadRecordsForStudents(firestore, schoolId, groups[i]);
        const isHistoricalTerm = !!choice && compareTermIds(term.termId, choice.current.termId) < 0;
        for (const row of termBillsForStudents(groups[i], records, ctx)) {
          // Class from this student's own attributed bills for the term, with a disclosure note (AUD-FIN-06).
          const included = new Set(row.bill.reconciliation.includedRecordIds);
          const classDetail = resolveStudentClassDetailForPeriod({
            student: row.student,
            records: records.filter((r: any) => included.has(String(r?.id || ''))),
            termId: term.termId, isHistoricalTerm, classNames,
          });
          out.push({ ...row, classDetail });
        }
      }
      setRows(out);
    } catch (e: any) {
      console.error('Bulk term bills failed:', e);
      setError(e?.message || 'Could not prepare the term bills.');
    } finally {
      setBusy(null);
    }
  };

  const pdfFor = (row: TermBillBatchRow & { classDetail?: ResolvedStudentClassDetail }, appendTo?: jsPDF | null) => buildTermBillPdf({
    bill: row.bill,
    student: {
      name: nameOf(row.student),
      code: formatStudentId(row.student),
      className: row.classDetail?.className,
      classNote: row.classDetail?.note,
    },
    school: termBillSchoolInfo(profile, logo),
    format: formatMode,
    appendTo,
  });

  const scopeLabel = scope === 'school' ? 'Whole_School' : scope === 'class' ? (classNames[classId] || 'Class') : 'Selected';
  const downloadCombined = async () => {
    if (!rows?.length) return;
    setBusy('Creating PDF…');
    try {
      let combined: jsPDF | null = null;
      for (let i = 0; i < rows.length; i++) {
        combined = pdfFor(rows[i], combined);
        if (i % 20 === 19) await new Promise(r => setTimeout(r, 0)); // keep the page responsive
      }
      combined?.save(`Term_Bills_${scopeLabel}_${term?.termId}_${formatMode}.pdf`.replace(/\s+/g, '_'));
    } finally {
      setBusy(null);
    }
  };

  const totals = rows ? termBillBatchTotals(rows) : null;
  const pickable = useMemo(() => {
    const q = search.trim().toLowerCase();
    return students.filter(s => !q || nameOf(s).toLowerCase().includes(q) || String(formatStudentId(s)).toLowerCase().includes(q)).slice(0, 60);
  }, [students, search]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button variant="outline" className="border-indigo-200 text-indigo-700 hover:bg-indigo-50 shadow-sm font-semibold" data-testid="bulk-term-bills-trigger">
          <FileStack className="mr-2 h-4 w-4" /> Print / Download Term Bills (Bulk)
        </Button>
      </DialogTrigger>
      <DialogContent className="max-w-4xl">
        <DialogHeader>
          <DialogTitle>Term Bills for many students</DialogTitle>
          <DialogDescription>Preview, then download one PDF with each student&apos;s bill on its own pages. Nothing is charged or saved.</DialogDescription>
        </DialogHeader>

        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <p className="text-xs font-semibold text-slate-500">Students</p>
            <div className="flex gap-1" role="group" aria-label="Students">
              {(['class', 'selected', 'school'] as Scope[]).map(s => (
                <Button key={s} size="sm" variant={scope === s ? 'default' : 'outline'} onClick={() => setScope(s)}>
                  {s === 'class' ? 'A class' : s === 'selected' ? 'Selected' : 'Whole school'}
                </Button>
              ))}
            </div>
          </div>
          {scope === 'class' && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500">Class</p>
              <select className="h-9 w-full rounded-md border px-2 text-sm" value={classId} onChange={e => setClassId(e.target.value)} data-testid="bulk-term-bills-class">
                <option value="">Choose a class…</option>
                {(classes || []).map(c => <option key={c.id} value={c.id}>{c.name || c.id}</option>)}
              </select>
            </div>
          )}
          {choice && (
            <div className="space-y-1">
              <p className="text-xs font-semibold text-slate-500">Term</p>
              <div className="flex gap-1" role="group" aria-label="Term">
                {[choice.current, choice.next].map(t => (
                  <Button key={t.termId} size="sm" variant={term?.termId === t.termId ? 'default' : 'outline'} onClick={() => setTermId(t.termId)}>{t.term} {t.academicYear}</Button>
                ))}
              </div>
            </div>
          )}
        </div>

        {scope === 'selected' && (
          <div className="space-y-2 rounded-lg border p-2">
            <Input placeholder="Search students" value={search} onChange={e => setSearch(e.target.value)} className="h-8" />
            <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto text-xs">
              {pickable.map(s => {
                const k = s.uid || s.id;
                return (
                  <label key={k} className="flex items-center gap-1 rounded border bg-white px-2 py-1">
                    <input type="checkbox" checked={picked.has(k)} onChange={e => setPicked(p => { const n = new Set(p); e.target.checked ? n.add(k) : n.delete(k); return n; })} />
                    {nameOf(s)} <span className="text-slate-400">{classNames[s.classId] || ''}</span>
                  </label>
                );
              })}
            </div>
          </div>
        )}

        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-sm text-slate-600">{targets.length} student(s){term ? ` · ${term.term} ${term.academicYear}` : ''}</p>
          <div className="flex items-center gap-2">
            <div className="flex items-center gap-1" role="group" aria-label="Bill Format" data-testid="bulk-term-bill-format-toggle">
              <Button size="sm" variant={formatMode === 'summary' ? 'default' : 'outline'} onClick={() => setFormatMode('summary')}>Summary</Button>
              <Button size="sm" variant={formatMode === 'detailed' ? 'default' : 'outline'} onClick={() => setFormatMode('detailed')}>Detailed</Button>
            </div>
            <Button onClick={prepare} disabled={!term || targets.length === 0 || !!busy} data-testid="bulk-term-bills-preview">
              {busy && !rows ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : null} Preview
            </Button>
          </div>
        </div>
        {!choice && open && profile && <p className="text-sm text-amber-700">Set the current academic year and term in School Profile to create term bills.</p>}
        {busy && <p className="text-xs text-slate-500" role="status">{busy}</p>}
        {error && <p className="text-sm text-rose-700" role="alert">{error}</p>}

        {rows && totals && (
          <>
            <div className="grid grid-cols-2 gap-2 text-sm sm:grid-cols-4" data-testid="bulk-term-bills-totals">
              <div className="rounded border p-2"><p className="text-[10px] font-bold text-slate-400">STUDENTS</p><p className="font-semibold">{totals.students}</p></div>
              <div className="rounded border p-2"><p className="text-[10px] font-bold text-slate-400">BROUGHT FORWARD</p><p className="font-semibold">{cedi(totals.previousBalance)}</p></div>
              <div className="rounded border p-2"><p className="text-[10px] font-bold text-slate-400">TERM CHARGES</p><p className="font-semibold">{cedi(totals.currentCharges)}</p></div>
              <div className="rounded border p-2"><p className="text-[10px] font-bold text-slate-400">NET PAYABLE ({totals.owing} owing)</p><p className="font-semibold">{cedi(totals.netPayable)}</p></div>
            </div>
            <div className="max-h-[40vh] overflow-y-auto rounded border">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-slate-50 text-left text-xs text-slate-500">
                  <tr><th className="p-2">Student</th><th className="p-2">Class</th><th className="p-2 text-right">Brought forward</th><th className="p-2 text-right">Term charges</th><th className="p-2 text-right">Net payable</th><th className="p-2" /></tr>
                </thead>
                <tbody>
                  {rows.map(r => (
                    <tr key={r.student.uid || r.student.id} className="border-t">
                      <td className="p-2">{nameOf(r.student)}</td>
                      <td className="p-2">{classNames[r.student.classId] || '—'}</td>
                      <td className="p-2 text-right tabular-nums">{cedi(r.bill.summary.previousBalance)}</td>
                      <td className="p-2 text-right tabular-nums">{cedi(r.bill.summary.currentCharges)}</td>
                      <td className={`p-2 text-right font-semibold tabular-nums ${r.bill.summary.netPayable < 0 ? 'text-emerald-700' : ''}`}>{cedi(r.bill.summary.netPayable)}</td>
                      <td className="p-2 text-right">
                        <Button size="sm" variant="ghost" onClick={() => pdfFor(r).save(`Term_Bill_${nameOf(r.student)}_${term?.termId}.pdf`.replace(/\s+/g, '_'))}>PDF</Button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            <div className="flex justify-end">
              <Button onClick={downloadCombined} disabled={!!busy} className="bg-indigo-600 hover:bg-indigo-700" data-testid="bulk-term-bills-download">
                {busy ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Download className="mr-2 h-4 w-4" />} Download all ({rows.length}) as one PDF
              </Button>
            </div>
          </>
        )}
      </DialogContent>
    </Dialog>
  );
}
