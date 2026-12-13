'use client';

import { useState, useMemo, Suspense, useEffect } from 'react';
import { useCollection, useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { collection, doc, query, where, orderBy, getDocs, documentId } from 'firebase/firestore';
import { Student, FinancialRecord, PaymentTransaction } from '@/lib/types';
import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { format, startOfDay, endOfDay } from 'date-fns';
import { cn } from '@/lib/utils';
import { DateRange } from 'react-day-picker';
import { DatePickerWithRange } from '@/components/ui/date-picker-with-range';
import { GenerateStatement } from '@/components/dashboard/finance/GenerateStatement';
import { TermBillDialog } from '@/components/dashboard/finance/TermBillDialog';
import { useRole } from '@/context/role-context';
import { useCurrentSchool } from '@/hooks/use-current-school';
import { PaystackButton } from 'react-paystack';
import { useToast } from '@/hooks/use-toast';
import { Loader2, FileText, Users, Coins, CheckCircle2, AlertTriangle, ChevronDown, ChevronUp, Award, Info, Clock, Search } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { GenerateReceipt } from '../accounts/generate-receipt';
import { compareTermIds, stampFromTermId } from '@/lib/term';
import { useLinkedFinance } from '@/hooks/use-linked-finance';

/** Verified records of one child from the server (BILL-17), and whether the balance is not final. */
interface LinkedChildFinance { records: any[]; payments: Record<string, any[]>; incomplete?: { count: number; amount: number } | null }
const INCOMPLETE_NOTE = 'This balance may be incomplete: some earlier records could not be matched to this child with certainty and are being confirmed by the accounts office.';

function BillPaymentsList({ record, preloaded }: { record: FinancialRecord; preloaded?: any[] }) {
    const firestore = useFirestore();
    const paymentsQuery = useMemoFirebase(() => {
        if (!firestore || !record?.id || preloaded) return null; // receipts of a legacy-numbered bill come from the server
        return query(
            collection(firestore, 'financialRecords', record.id, 'payments'),
            orderBy('paidAt', 'desc')
        );
    }, [firestore, record?.id]);
    const { data: livePayments, isLoading: liveLoading } = useCollection<PaymentTransaction>(paymentsQuery);
    const payments = preloaded || livePayments;
    const isLoading = preloaded ? false : liveLoading;

    if (isLoading) {
        return <div className="text-[10px] text-slate-400 p-2 animate-pulse font-bold uppercase">Loading transactions...</div>;
    }

    if (!payments || payments.length === 0) {
        if ((Number((record as any).amountPaid) || 0) > 0.009) {
            return (
                <div className="bg-slate-50/80 p-4 rounded-xl border border-slate-100 space-y-2 mt-2">
                    <p className="text-[9px] font-black uppercase text-indigo-500 tracking-wider">Payment Transaction History</p>
                    <div className="flex justify-between items-center text-xs p-2.5 bg-white rounded-lg border border-slate-150 shadow-sm">
                        <div className="space-y-0.5">
                            <p className="font-black text-slate-700">GH₵ {(Number((record as any).amountPaid) || 0).toFixed(2)}</p>
                            <p className="text-[9px] text-slate-400 font-bold uppercase">Recorded payment</p>
                        </div>
                        <GenerateReceipt
                            transaction={record}
                            payment={{
                                id: 'legacy-' + record.id,
                                amount: Number((record as any).amountPaid) || 0,
                                method: 'Recorded Payment',
                                paidAt: (record as any).lastPaymentDate || (record as any).createdAt,
                                notes: 'Recorded payment',
                                description: (record as any).paymentNarration || record.description,
                            } as any}
                            variant="icon"
                        />
                    </div>
                </div>
            );
        }
        return <div className="text-[10px] text-slate-400 p-2 italic">No transactions recorded for this invoice.</div>;
    }

    return (
        <div className="bg-slate-50/80 p-4 rounded-xl border border-slate-100 space-y-2 mt-2">
            <p className="text-[9px] font-black uppercase text-indigo-500 tracking-wider">Payment Transaction History</p>
            <div className="space-y-1.5">
                {payments.map((p: any) => {
                    const dateStr = p.paidAt?.toDate ? format(p.paidAt.toDate(), 'PPP p') : 'Unknown Date';
                    return (
                        <div key={p.id} className="flex justify-between items-center text-xs p-2.5 bg-white rounded-lg border border-slate-150 shadow-sm hover:border-indigo-100 transition-colors">
                            <div className="space-y-0.5">
                                <p className="font-black text-slate-700">GH₵ {p.amount.toFixed(2)}</p>
                                <p className="text-[9px] text-slate-400 font-bold uppercase">{p.method} • Processed by: {p.processedByName || 'System'}</p>
                            </div>
                            <div className="flex items-center gap-2">
                                <span className="text-[9px] text-slate-450 font-bold uppercase">{dateStr}</span>
                                <GenerateReceipt transaction={record} payment={p} variant="icon" />
                            </div>
                        </div>
                    );
                })}
            </div>
        </div>
    );
}

function StudentBillView({ studentId, linked = null, linkFailed = false }: { studentId: string; linked?: LinkedChildFinance | null; linkFailed?: boolean }) {
    const firestore = useFirestore();
    const { schoolId } = useCurrentSchool();
    const { user } = useUser();
    const { role } = useRole();
    const { toast } = useToast();
    const [dateRange, setDateRange] = useState<DateRange | undefined>(undefined);
    const [expandedPayments, setExpandedPayments] = useState<Record<string, boolean>>({});
    const [searchTerm, setSearchTerm] = useState<string>('');
    const [statusFilter, setStatusFilter] = useState<string>('all');
    const [billTab, setBillTab] = useState<string>('insights');

    const recordsQuery = useMemoFirebase(() => {
        if (!firestore || !studentId || !schoolId) return null;
        return query(
            collection(firestore, 'financialRecords'), 
            where('schoolId', '==', schoolId),
            where('studentId', '==', studentId),
            orderBy('createdAt', 'desc')
        );
    }, [firestore, studentId, schoolId]);
    const { data: uidRecords, isLoading } = useCollection<FinancialRecord>(recordsQuery);

    const { data: student } = useDoc<Student>(useMemoFirebase(() => firestore && studentId ? doc(firestore, 'students', studentId) : null, [firestore, studentId]));

    // Bills filed under the pupil's document id or admission number (Student Billing counts these too).
    const altKeys = useMemo(() => {
        const s: any = student || {};
        return Array.from(new Set([s.id, s.uid, s.studentId, s.admissionNo, s.admissionNumber].filter(Boolean).map(String))).filter(k => k !== studentId).slice(0, 10);
    }, [student, studentId]);
    const altKeysStr = altKeys.join('|');
    // One read per identifier: a parent may only read bills filed under an identifier linked to them, and a
    // single refused identifier must not hide the others (an 'in' query is refused as a whole).
    const [altRecords, setAltRecords] = useState<FinancialRecord[] | null>(null);
    useEffect(() => {
        if (!firestore || !schoolId || altKeys.length === 0) { setAltRecords(null); return; }
        let live = true;
        Promise.allSettled(altKeys.map(k => getDocs(query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId), where('studentId', '==', k)))))
            .then(results => {
                if (!live) return;
                const out: FinancialRecord[] = [];
                results.forEach(r => { if (r.status === 'fulfilled') r.value.docs.forEach(d => out.push({ id: d.id, ...(d.data() as any) } as FinancialRecord)); });
                setAltRecords(out);
            });
        return () => { live = false; };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [firestore, schoolId, altKeysStr]);
    // The child's records: the live uid-keyed bills, plus the records the server verified (other canonical ids and
    // legacy numbers belonging to this child alone). One entry per bill id; the live copy wins (BILL-17).
    const allRecords = useMemo(() => {
        const extra = linked ? linked.records : altRecords;
        if (!uidRecords && !extra) return uidRecords;
        const m = new Map<string, FinancialRecord>();
        [...(extra || []), ...(uidRecords || [])].forEach(r => m.set(r.id, r));
        return Array.from(m.values());
    }, [uidRecords, altRecords, linked]);
    const incomplete = linked?.incomplete && linked.incomplete.count > 0 ? linked.incomplete : (linkFailed ? { count: 1, amount: 0 } : null);

    // Current view = open records only. Bills from a closed term are archived; whatever was left on them
    // is already on the "Arrears/Credit Brought Forward" record, so showing both would double the debt.
    const [viewTermId, setViewTermId] = useState<string | null>(null);
    const closedTerms = useMemo(() => {
        const ids = Array.from(new Set((allRecords || []).map(r => (r as any).closedInTermId).filter(Boolean))) as string[];
        return ids.sort((a, b) => compareTermIds(b, a)).map(id => {
            const st = stampFromTermId(id);
            return { termId: id, label: st ? `${st.term} ${st.academicYear}` : id };
        });
    }, [allRecords]);
    const records = useMemo(() => {
        if (!allRecords) return allRecords;
        return allRecords.filter(r => viewTermId ? (r as any).closedInTermId === viewTermId : (r as any).isArchived !== true);
    }, [allRecords, viewTermId]);


    const schoolSettingsQuery = useMemoFirebase(
      () => (firestore && schoolId) ? doc(firestore, 'schoolSettings', schoolId) : null, 
      [firestore, schoolId]
    );
    const { data: schoolSettings } = useDoc<any>(schoolSettingsQuery as any);

    // Fetch and aggregate all payments across all records
    const [allPayments, setAllPayments] = useState<(PaymentTransaction & { recordDescription: string; record: FinancialRecord })[]>([]);
    const [loadingPayments, setLoadingPayments] = useState(true);

    // Payments are read only for bills that have money on them, and again only when a bill's paid amount
    // changes (it used to read every bill's payments, and re-read them all on any change to any bill).
    const paidRecords = useMemo(() => (records || []).filter(r => (Number((r as any).amountPaid) || 0) > 0), [records]);
    const paidKey = paidRecords.map(r => `${r.id}:${(r as any).amountPaid}`).join('|');
    useEffect(() => {
        let active = true;
        const records = paidRecords;
        if (!firestore || !records || records.length === 0) {
            setAllPayments([]);
            setLoadingPayments(false);
            return;
        }

        const fetchAllPayments = async () => {
            setLoadingPayments(true);
            try {
                const paymentPromises = records.map(async (rec) => {
                    const pre = linked?.payments?.[rec.id];
                    const docs: Array<{ id: string; data: any }> = pre
                        ? pre.map((p: any) => ({ id: p.id, data: p }))
                        : (await getDocs(query(collection(firestore, 'financialRecords', rec.id, 'payments'), orderBy('paidAt', 'desc')))).docs.map(d => ({ id: d.id, data: d.data() }));
                    const list = docs.map(doc => ({
                        id: doc.id,
                        ...doc.data,
                        recordDescription: rec.description,
                        recordId: rec.id,
                        record: rec
                    })) as any[];
                    // Money is on this bill but it has no payment record (a payment that was moved onto it from
                    // another bill, or recorded before payment records existed): still give the parent a receipt.
                    if (list.length === 0 && (Number((rec as any).amountPaid) || 0) > 0.009) {
                        list.push({
                            id: `legacy-${rec.id}`,
                            amount: Number((rec as any).amountPaid) || 0,
                            method: 'Recorded Payment',
                            paidAt: (rec as any).lastPaymentDate || (rec as any).createdAt,
                            notes: 'Recorded payment',
                            description: (rec as any).paymentNarration || rec.description,
                            recordDescription: rec.description,
                            recordId: rec.id,
                            record: rec,
                        } as any);
                    }
                    return list;
                });

                const results = await Promise.all(paymentPromises);
                if (!active) return;
                
                const aggregated = results.flat();
                aggregated.sort((a, b) => {
                    const tA = a.paidAt?.toDate ? a.paidAt.toDate().getTime() : 0;
                    const tB = b.paidAt?.toDate ? b.paidAt.toDate().getTime() : 0;
                    return tB - tA;
                });
                
                setAllPayments(aggregated);
            } catch (err) {
                console.error("Error fetching all payments:", err);
            } finally {
                if (active) {
                    setLoadingPayments(false);
                }
            }
        };

        fetchAllPayments();

        return () => {
            active = false;
        };
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [firestore, paidKey, linked]);

    const overallSummary = useMemo(() => {
        if (!records) return { totalBilled: 0, totalPaid: 0, totalWaivers: 0, balance: 0 };
        // Same as Student Billing: a reversal still awaiting approval is set aside.
        const active = records.filter(r => (r as any).status !== 'Pending Reversal');
        const totalBilled = active.reduce((acc, r) => acc + (Number(r.billedAmount) || 0), 0);
        const totalPaid = active.reduce((acc, r) => acc + (Number(r.amountPaid) || 0), 0);
        const totalWaivers = active.reduce((acc, r) => acc + (Number(r.waiverAmount) || 0), 0);
        const balance = totalBilled - totalPaid - totalWaivers;
        return { totalBilled, totalPaid, totalWaivers, balance };
    }, [records]);

    const percentPaid = useMemo(() => {
        const total = overallSummary.totalBilled - overallSummary.totalWaivers;
        if (total <= 0) return 100;
        return Math.min(100, Math.round((overallSummary.totalPaid / total) * 100));
    }, [overallSummary]);

    const categoryInsights = useMemo(() => {
        if (!records) return [];
        const categories: Record<string, { billed: number; paid: number; waivers: number; balance: number }> = {};
        
        // A clear name per fee type (balances carried from an earlier term were shown as "Other").
        const nameOf = (r: any) => {
            const text = `${r.type || ''} ${r.description || ''} ${r.title || ''}`;
            if (r.isCarryForward || r.isOpeningBalance || /brought forward|opening balance|arrears/i.test(text)) return 'Balance from earlier terms';
            return String(r.type || 'Other').replace(/\s*\((Daily|Termly)\)\s*$/i, '').trim() || 'Other';
        };
        records.filter(r => (r as any).status !== 'Pending Reversal').forEach(r => {
            const catType = nameOf(r);
            if (!categories[catType]) {
                categories[catType] = { billed: 0, paid: 0, waivers: 0, balance: 0 };
            }
            categories[catType].billed += Number(r.billedAmount) || 0;
            categories[catType].paid += Number(r.amountPaid) || 0;
            categories[catType].waivers += Number(r.waiverAmount) || 0;
            categories[catType].balance += (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0);
        });
        
        return Object.entries(categories).map(([name, data]) => {
            const totalToPay = data.billed - data.waivers;
            const pct = totalToPay <= 0 ? 100 : Math.min(100, Math.round((data.paid / totalToPay) * 100));
            return {
                name,
                ...data,
                pct
            };
        }).sort((a, b) => b.balance - a.balance || b.billed - a.billed);
    }, [records]);

    const accountStanding = useMemo(() => {
        if (!records || records.length === 0) return { status: 'good', title: 'No active charges', message: 'No financial records found.' };
        
        const balance = overallSummary.balance;
        if (balance <= 0.01) {
            return {
                status: 'good',
                title: 'Account in Good Standing',
                message: 'All bills have been fully settled. Thank you for your support!',
                variant: 'success'
            };
        }
        
        const now = new Date();
        const overdueRecords = records.filter(r => {
            const billed = r.billedAmount || 0;
            const paid = r.amountPaid || 0;
            const waiver = r.waiverAmount || 0;
            const due = billed - paid - waiver;
            if (due <= 0.01) return false;
            
            if (r.dueDate?.toDate) {
                return r.dueDate.toDate() < now;
            }
            return false;
        });
        
        if (overdueRecords.length > 0) {
            const overdueAmount = overdueRecords.reduce((s, r) => s + (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0), 0);
            const oldest = overdueRecords.map(r => r.dueDate.toDate()).sort((a: Date, b: Date) => a.getTime() - b.getTime())[0];
            return {
                status: 'overdue',
                title: 'Some fees are past their due date',
                message: `GH₵ ${overdueAmount.toLocaleString(undefined, {minimumFractionDigits: 2, maximumFractionDigits: 2})} is past due on ${overdueRecords.length} bill${overdueRecords.length === 1 ? '' : 's'} (the oldest was due ${format(oldest, 'd MMM yyyy')}).`,
                variant: 'destructive'
            };
        }
        
        const unpaidWithDueDate = records
            .filter(r => (r.billedAmount - (r.amountPaid || 0) - (r.waiverAmount || 0)) > 0.01 && r.dueDate?.toDate)
            .sort((a, b) => a.dueDate.toDate().getTime() - b.dueDate.toDate().getTime());
            
        const nextDueStr = unpaidWithDueDate.length > 0 && unpaidWithDueDate[0].dueDate?.toDate
            ? format(unpaidWithDueDate[0].dueDate.toDate(), 'PPP')
            : 'N/A';
            
        return {
            status: 'outstanding',
            title: 'Outstanding Balance Pending',
            message: `A balance of GH₵ ${balance.toLocaleString(undefined, {minimumFractionDigits: 2})} is outstanding. Next payment due date: ${nextDueStr}.`,
            variant: 'warning',
            nextDueDate: nextDueStr
        };
    }, [records, overallSummary]);

    const filteredRecords = useMemo(() => {
        if (!records) return [];
        
        return records.filter(rec => {
            if (searchTerm) {
                const searchLower = searchTerm.toLowerCase();
                const descMatch = rec.description?.toLowerCase().includes(searchLower);
                const typeMatch = rec.type?.toLowerCase().includes(searchLower);
                if (!descMatch && !typeMatch) return false;
            }
            
            const billed = Number(rec.billedAmount) || 0;
            const paid = Number(rec.amountPaid) || 0;
            const waiver = Number(rec.waiverAmount) || 0;
            const balance = billed - paid - waiver;
            const status = rec.status || (balance <= 0 ? 'Paid' : 'Unpaid');
            
            if (statusFilter !== 'all') {
                if (statusFilter === 'paid' && status !== 'Paid') return false;
                if (statusFilter === 'unpaid' && balance <= 0.009) return false;
                if (statusFilter === 'overdue' && status !== 'Overdue') return false;
            }
            
            if (dateRange && dateRange.from) {
                if (!rec.dueDate?.toDate) return false;
                const recDate = rec.dueDate.toDate();
                const from = startOfDay(dateRange.from);
                const to = dateRange.to ? endOfDay(dateRange.to) : endOfDay(dateRange.from);
                if (recDate < from || recDate > to) return false;
            }
            
            return true;
        });
    }, [records, searchTerm, statusFilter, dateRange]);

    const togglePayments = (id: string) => {
        setExpandedPayments(prev => ({
            ...prev,
            [id]: !prev[id]
        }));
    };

    const getStatusColor = (status: string) => {
        switch (status) {
            case 'Paid': return 'bg-emerald-500 hover:bg-emerald-600';
            case 'Unpaid': return 'bg-amber-500 hover:bg-amber-600';
            case 'Overdue': return 'bg-rose-500 hover:bg-rose-650';
            case 'Pending Reversal': return 'bg-blue-500 hover:bg-blue-600';
            default: return 'bg-slate-500 hover:bg-slate-600';
        }
    };

    if (isLoading) {
        return <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin text-indigo-650" /></div>;
    }
    
    const termPicker = closedTerms.length > 0 ? (
        <div className="flex flex-wrap items-center justify-center gap-2 text-xs">
            <span className="font-bold text-slate-500 uppercase tracking-wider">Showing:</span>
            <select
                className="border border-slate-200 rounded-lg px-2 py-1.5 bg-white font-semibold text-slate-800"
                value={viewTermId || 'current'}
                onChange={e => setViewTermId(e.target.value === 'current' ? null : e.target.value)}
            >
                <option value="current">Current term</option>
                {closedTerms.map(t => <option key={t.termId} value={t.termId}>{t.label} (closed)</option>)}
            </select>
            {viewTermId && (
                <span className="text-slate-500">Closed term, for reference. Any balance left was carried into the current term.</span>
            )}
        </div>
    ) : null;

    if (!records || records.length === 0) {
        return (
            <div className="space-y-4">
                {termPicker}
                <p className="text-center text-slate-400 p-8 italic font-black uppercase tracking-widest text-xs">No billing history found.</p>
            </div>
        );
    }

    return (
        <Tabs value={billTab} onValueChange={setBillTab} className="w-full space-y-6">
            {incomplete && (
                <p data-testid="my-bills-incomplete" className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs font-semibold text-amber-900">{INCOMPLETE_NOTE}</p>
            )}
            {termPicker}
            <TabsList className="grid w-full grid-cols-3 bg-slate-100/80 p-1 rounded-2xl border border-slate-200/50 backdrop-blur-sm max-w-lg mx-auto">
                <TabsTrigger value="insights" className="rounded-xl font-black text-xs uppercase tracking-wider py-2.5">
                    Summary
                </TabsTrigger>
                <TabsTrigger value="ledger" className="rounded-xl font-black text-xs uppercase tracking-wider py-2.5">
                    Bills
                </TabsTrigger>
                <TabsTrigger value="payments" className="rounded-xl font-black text-xs uppercase tracking-wider py-2.5">
                    Payments
                </TabsTrigger>
            </TabsList>

            {/* SUMMARY TAB */}
            <TabsContent value="insights" className="space-y-5 outline-none">
                {/* Balance, front and centre */}
                <Card className={cn("rounded-3xl border shadow-sm overflow-hidden",
                    overallSummary.balance > 0.01 ? "border-rose-100" : "border-emerald-100")}>
                    <CardContent className="p-6 space-y-4">
                        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
                            <div>
                                <p className="text-[10px] font-black uppercase tracking-widest text-slate-400">
                                    {overallSummary.balance > 0.01 ? 'Balance to pay' : overallSummary.balance < -0.01 ? 'Paid in advance' : 'Balance'}
                                </p>
                                <p className={cn("text-3xl font-black mt-1", overallSummary.balance > 0.01 ? "text-rose-600" : "text-emerald-600")}>
                                    GH₵ {Math.abs(overallSummary.balance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                </p>
                                <p className="text-xs font-semibold text-slate-500 mt-1">
                                    {student ? `${student.firstName} ${student.lastName}` : ''}{viewTermId ? ' · closed term' : ' · open bills'}
                                </p>
                            </div>
                            {overallSummary.balance > 0.01 && !viewTermId && (
                                <Button onClick={() => { setStatusFilter('unpaid'); setBillTab('ledger'); }} className="bg-rose-600 hover:bg-rose-700 text-white font-black text-xs rounded-xl h-11 px-5 w-fit">
                                    {role === 'Parent' && schoolSettings?.enablePaystack && schoolSettings?.paystackPubKey ? 'Pay online' : 'See unpaid bills'}
                                </Button>
                            )}
                        </div>
                        <div>
                            <div className="flex justify-between text-[11px] font-bold text-slate-500 mb-1.5">
                                <span>{percentPaid}% paid</span>
                                <span>Billed GH₵ {overallSummary.totalBilled.toLocaleString(undefined, { minimumFractionDigits: 2 })} · Paid GH₵ {overallSummary.totalPaid.toLocaleString(undefined, { minimumFractionDigits: 2 })}{overallSummary.totalWaivers > 0 ? ` · Waived GH₵ ${overallSummary.totalWaivers.toLocaleString(undefined, { minimumFractionDigits: 2 })}` : ''}</span>
                            </div>
                            <div className="h-2.5 w-full bg-slate-100 rounded-full overflow-hidden">
                                <div className={cn("h-full rounded-full", percentPaid >= 100 ? "bg-emerald-500" : "bg-indigo-500")} style={{ width: `${percentPaid}%` }} />
                            </div>
                        </div>
                        {accountStanding.status !== 'good' && (
                            <div className={cn("flex items-start gap-3 p-3 rounded-2xl text-xs font-semibold",
                                accountStanding.status === 'overdue' ? "bg-rose-50 text-rose-800" : "bg-amber-50 text-amber-800")}>
                                <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                                <span><b>{accountStanding.title}.</b> {accountStanding.message}</span>
                            </div>
                        )}
                        {accountStanding.status === 'good' && (
                            <div className="flex items-center gap-2 p-3 rounded-2xl bg-emerald-50 text-emerald-800 text-xs font-semibold">
                                <CheckCircle2 className="h-4 w-4" /> {accountStanding.message}
                            </div>
                        )}
                    </CardContent>
                </Card>

                {/* What the balance is made of */}
                <Card className="rounded-3xl border border-slate-100 bg-white shadow-sm">
                    <CardHeader className="pb-2">
                        <CardTitle className="text-xs font-black uppercase tracking-wider text-slate-700">By fee type</CardTitle>
                        <CardDescription className="text-[11px]">What has been billed, what is paid, and what is left on each.</CardDescription>
                    </CardHeader>
                    <CardContent className="p-0">
                        {categoryInsights.map((item) => {
                            const left = Math.round(item.balance * 100) / 100;
                            return (
                                <div key={item.name} className="px-6 py-3.5 border-t border-slate-100">
                                    <div className="flex items-center justify-between gap-3">
                                        <div className="min-w-0">
                                            <p className="text-sm font-black text-slate-800 truncate">{item.name}</p>
                                            <p className="text-[10px] font-bold text-slate-500">Billed GH₵ {(item.billed - item.waivers).toFixed(2)} · Paid GH₵ {item.paid.toFixed(2)}</p>
                                        </div>
                                        <span className={cn("text-sm font-black shrink-0", left > 0.009 ? "text-rose-600" : left < -0.009 ? "text-emerald-600" : "text-slate-400")}>
                                            {left > 0.009 ? `GH₵ ${left.toFixed(2)} left` : left < -0.009 ? `GH₵ ${Math.abs(left).toFixed(2)} extra` : 'Paid'}
                                        </span>
                                    </div>
                                    <div className="w-full bg-slate-100 rounded-full h-1.5 mt-2">
                                        <div className={cn("h-1.5 rounded-full", item.pct >= 100 ? "bg-emerald-500" : item.pct >= 50 ? "bg-indigo-500" : "bg-rose-400")} style={{ width: `${item.pct}%` }} />
                                    </div>
                                </div>
                            );
                        })}
                    </CardContent>
                </Card>
            </TabsContent>

            {/* LEDGER TAB */}
            <TabsContent value="ledger" className="space-y-6 outline-none">
                {/* Filter Toolbar */}
                <div className="flex flex-col xl:flex-row gap-4 justify-between items-stretch xl:items-center bg-slate-50 p-4 rounded-2xl border border-slate-150">
                    <div className="flex flex-col md:flex-row gap-3 items-stretch md:items-center flex-1">
                        {/* Search Input */}
                        <div className="relative flex-1 max-w-md">
                            <Search className="absolute left-3.5 top-1/2 transform -translate-y-1/2 h-4 w-4 text-slate-400" />
                            <input 
                                type="text"
                                placeholder="Search invoices by type or description..."
                                value={searchTerm}
                                onChange={(e) => setSearchTerm(e.target.value)}
                                className="w-full pl-10 pr-4 py-2 border rounded-xl text-xs font-bold bg-white text-slate-700 placeholder-slate-400 outline-none focus:border-indigo-400 transition-colors"
                            />
                        </div>

                        {/* Status Select Toggle */}
                        <div className="flex gap-1.5 p-1 bg-white rounded-xl border border-slate-200">
                            {['all', 'paid', 'unpaid', 'overdue'].map((status) => (
                                <button
                                    key={status}
                                    type="button"
                                    onClick={() => setStatusFilter(status)}
                                    className={cn(
                                        "px-3 py-1.5 text-[10px] font-black uppercase tracking-wider rounded-lg transition-all",
                                        statusFilter === status
                                            ? "bg-indigo-650 text-white shadow-sm"
                                            : "text-slate-500 hover:text-slate-900"
                                    )}
                                >
                                    {status}
                                </button>
                            ))}
                        </div>
                    </div>
                    {/* Date Range Picker */}
                    <div className="shrink-0">
                        <DatePickerWithRange date={dateRange} onDateChange={setDateRange} />
                    </div>
                </div>

                {/* Invoices List Table */}
                <Card className="rounded-[2rem] border border-slate-100 shadow-[0_20px_50px_-12px_rgba(0,0,0,0.03)] bg-white overflow-hidden">
                    <CardHeader className="bg-slate-50/50 border-b p-6">
                        <CardTitle className="text-xs font-black uppercase tracking-widest text-slate-400">Ledger Statement</CardTitle>
                    </CardHeader>
                    <CardContent className="p-0 overflow-x-auto">
                        <Table>
                            <TableHeader className="bg-slate-50/30">
                                <TableRow>
                                    <TableHead className="font-black text-[9px] uppercase pl-6 py-4 tracking-widest">Description</TableHead>
                                    <TableHead className="font-black text-[9px] uppercase tracking-widest text-right">Amount Billed</TableHead>
                                    <TableHead className="font-black text-[9px] uppercase tracking-widest text-right">Paid</TableHead>
                                    <TableHead className="font-black text-[9px] uppercase tracking-widest text-right">Waiver</TableHead>
                                    <TableHead className="font-black text-[9px] uppercase tracking-widest text-right">Balance Due</TableHead>
                                    <TableHead className="font-black text-[9px] uppercase tracking-widest">Due Date</TableHead>
                                    <TableHead className="font-black text-[9px] uppercase tracking-widest">Status</TableHead>
                                    <TableHead className="font-black text-[9px] uppercase tracking-widest pr-6 text-right">Actions</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {filteredRecords.length === 0 ? (
                                    <TableRow>
                                        <TableCell colSpan={8} className="text-center py-10 font-bold text-xs text-slate-400 uppercase tracking-widest">
                                            No ledger items match the filters.
                                        </TableCell>
                                    </TableRow>
                                ) : (
                                    filteredRecords.map(rec => {
                                        const billed = Number(rec.billedAmount) || 0;
                                        const paid = Number(rec.amountPaid) || 0;
                                        const waiver = Number(rec.waiverAmount) || 0;
                                        const balance = billed - paid - waiver;
                                        const status = rec.status || (balance <= 0 ? 'Paid' : 'Unpaid');
                                        const hasPaymentHistory = paid > 0;

                                        return (
                                            <Suspense key={rec.id} fallback={<TableRow><TableCell colSpan={8} className="h-20 animate-pulse bg-slate-50/50" /></TableRow>}>
                                                <TableRow className="hover:bg-slate-50/50 transition-colors h-16">
                                                    <TableCell className="font-black text-slate-700 text-xs pl-6">
                                                        <div className="flex flex-col">
                                                            <span>{rec.description}</span>
                                                            {rec.type && <span className="text-[8px] text-indigo-400 font-bold uppercase tracking-wider mt-0.5">{rec.type}</span>}
                                                        </div>
                                                    </TableCell>
                                                    <TableCell className="text-right font-black text-slate-700 text-xs font-mono">
                                                        GH₵ {billed.toLocaleString(undefined, {minimumFractionDigits: 2})}
                                                    </TableCell>
                                                    <TableCell className="text-right font-bold text-emerald-600 text-xs font-mono">
                                                        GH₵ {paid.toLocaleString(undefined, {minimumFractionDigits: 2})}
                                                    </TableCell>
                                                    <TableCell className="text-right font-bold text-indigo-650 text-xs font-mono">
                                                        GH₵ {waiver > 0 ? waiver.toLocaleString(undefined, {minimumFractionDigits: 2}) : '—'}
                                                    </TableCell>
                                                    <TableCell className={cn(
                                                        "text-right font-black text-xs font-mono",
                                                        balance > 0.01 ? "text-rose-600" : "text-slate-500"
                                                    )}>
                                                        GH₵ {Math.max(0, balance).toLocaleString(undefined, {minimumFractionDigits: 2})}
                                                    </TableCell>
                                                    <TableCell className="text-[10px] font-semibold text-slate-500">
                                                        {rec.dueDate?.toDate ? format(rec.dueDate.toDate(), 'PPP') : 'N/A'}
                                                    </TableCell>
                                                    <TableCell>
                                                        <Badge className={cn(
                                                            "border-none font-black text-[8px] tracking-wider px-2.5 py-0.5 rounded-full uppercase text-white shadow-sm shrink-0",
                                                            getStatusColor(status)
                                                        )}>
                                                            {status}
                                                        </Badge>
                                                    </TableCell>
                                                    <TableCell className="pr-6 text-right">
                                                        <div className="flex items-center justify-end gap-2">
                                                            {/* Payments Expander */}
                                                            {hasPaymentHistory && (
                                                                <Button 
                                                                    variant="ghost" 
                                                                    size="sm" 
                                                                    onClick={() => togglePayments(rec.id)}
                                                                    className="text-[10px] font-black uppercase text-indigo-600 hover:text-indigo-700 flex items-center gap-1 h-8 px-2.5 rounded-lg hover:bg-slate-100 transition-colors"
                                                                >
                                                                    {expandedPayments[rec.id] ? <ChevronUp className="h-3 w-3" /> : <ChevronDown className="h-3 w-3" />}
                                                                    <span>History</span>
                                                                </Button>
                                                            )}

                                                            {/* Paystack Online Payment — Server-Authorised Payment Request (Section 3) */}
                                                            {role === 'Parent' && schoolSettings?.enablePaystack && schoolSettings?.paystackPubKey && balance > 0.01 && !(rec as any).isArchived && (
                                                                <Button
                                                                    type="button"
                                                                    size="sm"
                                                                    className="bg-emerald-600 hover:bg-emerald-700 text-white px-3 py-1.5 rounded-lg text-[10px] font-black uppercase tracking-wider transition-all active:scale-95 shadow-md shadow-emerald-100/50 flex items-center gap-1 h-8 cursor-pointer"
                                                                    onClick={async () => {
                                                                        if (!user || !schoolId || !studentId) return;
                                                                        try {
                                                                            const idToken = await user.getIdToken();
                                                                            const res = await fetch('/api/parent/paystack/initiate', {
                                                                                method: 'POST',
                                                                                headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
                                                                                body: JSON.stringify({ schoolId, studentId, recordId: rec.id, amountGhs: balance }),
                                                                            });
                                                                            const data = await res.json();
                                                                            if (!res.ok || !data?.result?.authorizationUrl) {
                                                                                throw new Error(data?.error || 'Could not start online payment.');
                                                                            }
                                                                            window.open(data.result.authorizationUrl, '_blank', 'noopener,noreferrer');
                                                                            toast({
                                                                                title: 'Paystack Checkout Opened',
                                                                                description: `Ref ${data.result.reference} — your child's balance updates automatically once payment is confirmed.`,
                                                                            });
                                                                        } catch (e: any) {
                                                                            toast({ variant: 'destructive', title: 'Payment Error', description: e?.message || 'Could not start online payment.' });
                                                                        }
                                                                    }}
                                                                >
                                                                    Pay Online
                                                                </Button>
                                                            )}
                                                        </div>
                                                    </TableCell>
                                                </TableRow>

                                                {/* Expandable Payments Ledger */}
                                                {expandedPayments[rec.id] && (
                                                    <TableRow className="bg-slate-50/20 hover:bg-slate-50/20">
                                                        <TableCell colSpan={8} className="p-3 pl-8 bg-slate-50/10 border-t border-b border-slate-150">
                                                            <BillPaymentsList record={rec} preloaded={linked?.payments?.[rec.id]} />
                                                        </TableCell>
                                                    </TableRow>
                                                )}
                                            </Suspense>
                                        );
                                    })
                                )}
                            </TableBody>
                        </Table>
                    </CardContent>
                    <CardFooter className="bg-slate-50/50 p-5 border-t flex items-center gap-3">
                        <div className="p-1.5 bg-white rounded-lg shadow-sm border border-slate-100">
                            <Info className="h-3.5 w-3.5 text-indigo-500" />
                        </div>
                        <p className="text-[9px] font-bold text-slate-400 uppercase tracking-widest leading-relaxed">
                            Online payments are securely processed. Balances automatically update upon payment gateway confirmation.
                        </p>
                    </CardFooter>
                </Card>

                {/* Statement Generation */}
                {student && (
                    <div className="flex flex-wrap justify-end gap-2 pt-2">
                        <div><TermBillDialog student={student as any} records={records || []} incomplete={incomplete} /></div>
                        <div>
                        <GenerateStatement 
                            student={student as any}
                            records={filteredRecords}
                            allRecords={records}
                            dateRange={dateRange}
                            summary={overallSummary}
                        />
                        </div>
                    </div>
                )}
            </TabsContent>

            {/* PAYMENTS HISTORY TAB */}
            <TabsContent value="payments" className="space-y-6 outline-none">
                <Card className="rounded-[2rem] border border-slate-100 bg-white shadow-sm overflow-hidden">
                    <CardHeader className="bg-slate-50/50 border-b p-6">
                        <CardTitle className="text-xs font-black uppercase tracking-widest text-slate-400">Payment History Timeline</CardTitle>
                    </CardHeader>
                    <CardContent className="p-6">
                        {loadingPayments ? (
                            <div className="flex flex-col items-center justify-center py-10 space-y-2">
                                <Loader2 className="h-8 w-8 animate-spin text-indigo-650" />
                                <p className="text-[10px] font-black uppercase text-slate-400 tracking-wider">Loading chronological history...</p>
                            </div>
                        ) : allPayments.length === 0 ? (
                            <div className="text-center py-12 text-slate-450">
                                <Clock className="h-10 w-10 mx-auto mb-3 opacity-30 text-slate-500" />
                                <p className="text-xs font-black uppercase tracking-wider">No payments recorded yet</p>
                                <p className="text-[10px] text-slate-400 font-bold mt-1">Transactions will appear here once billing payments are processed.</p>
                            </div>
                        ) : (
                            <div className="relative border-l-2 border-slate-100 pl-6 space-y-6 ml-3 my-2">
                                {allPayments.map((p) => {
                                    const dateStr = p.paidAt?.toDate ? format(p.paidAt.toDate(), 'PPP p') : 'Unknown Date';
                                    return (
                                        <div key={`${(p as any).recordId}-${p.id}`} className="relative group">
                                            {/* Timeline dot */}
                                            <div className="absolute -left-[31px] top-1.5 bg-emerald-500 border-4 border-white h-4 w-4 rounded-full shadow-md group-hover:scale-125 transition-transform" />
                                            
                                            <div className="bg-slate-50/50 border border-slate-100 rounded-2xl p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4 hover:bg-slate-50 transition-colors shadow-sm">
                                                <div className="space-y-1">
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-sm font-black text-emerald-600 font-mono">
                                                            + GH₵ {p.amount.toFixed(2)}
                                                        </span>
                                                        <Badge variant="outline" className="border-slate-200 bg-white font-black text-[8px] uppercase tracking-wider py-0.5 px-2">
                                                            {p.method}
                                                        </Badge>
                                                    </div>
                                                    <p className="text-xs font-bold text-slate-755">
                                                        Applied to: <span className="text-indigo-600">{p.recordDescription}</span>
                                                    </p>
                                                    <div className="flex items-center gap-1.5 text-[9px] text-slate-450 font-bold uppercase tracking-wider">
                                                        <span>Ref ID: #{p.id.slice(0, 8)}</span>
                                                        <span>•</span>
                                                        <span>Processed by: {p.processedByName || 'System'}</span>
                                                    </div>
                                                </div>
                                                <div className="flex items-center justify-between sm:justify-end w-full sm:w-auto gap-4">
                                                    <span className="text-[10px] text-slate-400 font-bold uppercase whitespace-nowrap">
                                                        {dateStr}
                                                    </span>
                                                    {p.record && (
                                                        <GenerateReceipt 
                                                            transaction={p.record} 
                                                            payment={p} 
                                                            variant="full" 
                                                        />
                                                    )}
                                                </div>
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </TabsContent>
        </Tabs>
    );
}

function MyBillsPageContent() {
    const { user } = useUser();
    const { role, profile } = useRole();
    const firestore = useFirestore();
    const { schoolId } = useCurrentSchool();
    const [selectedChildId, setSelectedChildId] = useState<string>('');

    // Robust field mapping for linked students
    const studentIds = useMemo(() => {
        return profile?.studentIds || profile?.student_ids || profile?.students || profile?.childrenIds || profile?.linkedStudentIds || profile?.linked_students || profile?.studentIDs || [];
    }, [profile]);
    
    // Children and verified records from the server: all approved linkages (the parent's record, user profile,
    // or the student's record naming the parent), the caller's school only (BILL-26, BILL-17).
    const linkedFinance = useLinkedFinance(role === 'Parent' || role === 'Student');
    const linkedChildren = linkedFinance.data?.children || [];
    const childIds = useMemo(() => Array.from(new Set([...(studentIds as string[]), ...linkedChildren.map(c => c.uid || c.id)])).filter(Boolean), [studentIds, linkedChildren]);
    const linkedFor = (ownerId: string): LinkedChildFinance | null => {
        const d = linkedFinance.data;
        if (!d) return null;
        const child = d.children.find(c => c.uid === ownerId || c.id === ownerId);
        const owner = child ? (child.uid || child.id) : ownerId;
        return d.records[owner] ? { records: d.records[owner], payments: d.payments, incomplete: d.incomplete[owner] || null } : null;
    };

    const { data: studentForStudentRole } = useCollection<Student>(
        useMemoFirebase(() => (role === 'Student' && user && firestore) ? query(collection(firestore, 'students'), where('uid', '==', user.uid)) : null, [firestore, user?.uid, role])
    );
    
    const activeChildId = useMemo(() => {
        if (role === 'Student') return studentForStudentRole?.[0]?.uid || '';
        return selectedChildId || childIds[0] || '';
    }, [role, studentForStudentRole, selectedChildId, childIds]);

    const { data: students } = useCollection<Student>(
        useMemoFirebase(() => {
            if (!firestore || !schoolId || role !== 'Parent' || studentIds.length === 0) return null;
            return query(
                collection(firestore, 'students'),
                where('schoolId', '==', schoolId),
                where(documentId(), 'in', studentIds.slice(0, 10))
            );
        }, [firestore, schoolId, studentIds, role])
    );

    if (role === 'Student') {
        const student = studentForStudentRole?.[0];
        if (!student) {
            return (
                <Card>
                    <CardContent className="p-8 text-center text-muted-foreground">
                        Your student profile could not be loaded.
                    </CardContent>
                </Card>
            );
        }
        return (
            <div className="space-y-6">
                <Card className="border-t-4 border-t-indigo-650 shadow-xl rounded-[2.5rem] overflow-hidden">
                    <CardHeader className="bg-slate-50/50 border-b p-8">
                        <CardTitle className="text-lg font-black flex items-center gap-2 uppercase italic tracking-tight"><FileText className="text-indigo-650 h-5 w-5" /> My Bills</CardTitle>
                        <CardDescription className="text-xs font-bold uppercase tracking-widest text-slate-450 mt-1">A detailed summary of your bills and fees ledger</CardDescription>
                    </CardHeader>
                    <CardContent className="p-8">
                        <StudentBillView studentId={student.uid} linked={linkedFor(student.uid)} linkFailed={linkedFinance.failed} />
                    </CardContent>
                </Card>
            </div>
        );
    }

    if (role === 'Parent') {
        if (childIds.length === 0) {
            if (linkedFinance.loading) return <div className="p-8 text-center text-xs font-bold uppercase text-slate-400">Loading…</div>;
            return (
                <Card className="border-2 border-dashed bg-slate-50 max-w-2xl mx-auto rounded-[2rem] p-8">
                    <CardHeader className="text-center">
                        <Users className="h-12 w-12 text-slate-300 mx-auto mb-2" />
                        <CardTitle className="text-lg font-black uppercase text-slate-800">No Children Linked</CardTitle>
                        <CardDescription className="text-xs font-bold uppercase tracking-wider text-slate-400">We couldn't find any children linked to your parent account.</CardDescription>
                    </CardHeader>
                    <CardContent className="text-center pb-4">
                        <p className="text-sm text-slate-500 font-medium">Please contact the school administration office to establish your family account association.</p>
                    </CardContent>
                </Card>
            );
        }
        
        return (
            <div className="space-y-5">
                {/* Header */}
                <div>
                    <p className="text-[10px] font-black tracking-[0.2em] uppercase text-emerald-700">Fees</p>
                    <h1 className="text-2xl font-black text-slate-900 tracking-tight">School Fees</h1>
                    <p className="text-xs text-slate-500 font-medium mt-1">Balance, bills and receipts for each child.</p>
                </div>

                {/* Child buttons */}
                {(() => { const list: any[] = linkedChildren.length ? linkedChildren : (students || []); return list.length > 1 && (
                    <div className="flex flex-wrap gap-2">
                        {list.map((st: any) => {
                            const targetId = st.uid || st.id;
                            const on = activeChildId === targetId;
                            return (
                                <button key={targetId} onClick={() => setSelectedChildId(targetId)}
                                    className={cn("px-4 py-2.5 text-xs font-black rounded-xl border transition-all",
                                        on ? "bg-emerald-700 text-white border-emerald-700 shadow" : "bg-white text-slate-600 border-slate-200 hover:border-emerald-300")}>
                                    {st.firstName} {st.lastName}
                                </button>
                            );
                        })}
                    </div>
                ); })()}

                {activeChildId && (
                    <div className="animate-in fade-in duration-300">
                        <StudentBillView key={activeChildId} studentId={activeChildId} linked={linkedFor(activeChildId)} linkFailed={linkedFinance.failed} />
                    </div>
                )}
            </div>
        );
    }

    // Fallback for other roles
    return (
        <Card>
            <CardHeader>
                <CardTitle>Access Denied</CardTitle>
                <CardDescription>This page is for parents and students only.</CardDescription>
            </CardHeader>
        </Card>
    );
}

export default function MyBillsPage() {
    const { isUserLoading } = useUser();
    const { loading: isRoleLoading } = useRole();

    const isLoading = isUserLoading || isRoleLoading;
    
    return (
      <Suspense fallback={<div className="flex justify-center p-20"><Loader2 className="h-10 w-10 animate-spin text-primary" /></div>}>
        {isLoading ? (
          <div className="flex justify-center p-20">
            <Loader2 className="h-10 w-10 animate-spin text-primary" />
          </div>
        ) : (
          <div className="p-4 md:p-6 max-w-6xl mx-auto">
            <MyBillsPageContent />
          </div>
        )}
      </Suspense>
    );
}
