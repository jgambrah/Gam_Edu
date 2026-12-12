'use client';

import { approveWaiverRequest } from '@/lib/waiver-approval';
import Link from 'next/link';
import React, { useState, useMemo, useEffect, useCallback } from 'react';
import { useUser, useCollection, useFirestore, useMemoFirebase, useDoc } from '@/firebase'; 
import { useRole } from '@/context/role-context';
import { collection, query, doc, writeBatch, serverTimestamp, updateDoc, setDoc, where, getDocs, getDoc, increment, orderBy, deleteField, addDoc, Timestamp, deleteDoc, runTransaction, limit, arrayUnion } from 'firebase/firestore';
import { standardStatus, billBalance, reversiblePayments, round2 as round2Money } from '@/lib/bill-actions';
import { format, isPast, startOfDay, endOfDay, startOfMonth, isAfter, isToday, differenceInDays } from 'date-fns';
import { schoolDayStartUtc, schoolTodayDateStr, schoolTodayLocalDate } from '@/lib/attendance-date';
import { createTermlyServiceBills, describeTermlySkips } from '@/lib/termly-service-billing';
import type { DateRange } from 'react-day-picker';

import { Card, CardContent, CardDescription, CardHeader, CardTitle, CardFooter } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger, DialogFooter } from '@/components/ui/dialog';
import { 
  DropdownMenu, 
  DropdownMenuContent, 
  DropdownMenuItem, 
  DropdownMenuLabel, 
  DropdownMenuSeparator, 
  DropdownMenuTrigger 
} from '@/components/ui/dropdown-menu';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { useToast } from '@/hooks/use-toast';
import { Loader2, PlusCircle, FileCog, Edit, Utensils, Bus as BusIcon, DollarSign, HandCoins, Receipt, AlertCircle, Wallet, CalendarIcon, RefreshCw, ChevronsUpDown, Check, XCircle, CheckCircle2, MoreVertical, Search, Sparkles, Route as RouteIcon, ChevronDown, ChevronLeft, ChevronRight, ShieldAlert, Trash2, Globe, Send, Clock, TrendingUp, Layers, BookOpen, ArrowUpRight, AlertTriangle, X, Printer, Info, Users, Zap, Archive, ArrowRightLeft, Database, BarChart3, Eye, History, Coins, Download } from 'lucide-react';
import { downloadXlsx } from '@/lib/xlsx-lite';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';
import { z } from 'zod';
import { Form, FormControl, FormField, FormItem, FormLabel, FormMessage, FormDescription } from '@/components/ui/form';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import { cn } from '@/lib/utils';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from '@/components/ui/accordion';
import { Separator } from '@/components/ui/separator';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Progress } from '@/components/ui/progress';

import { Student, financialRecordSchema, recordPaymentSchema, bulkBillingSchema, applyWaiverSchema, Class, PaymentTransaction, Route, FinancialRecord } from '@/lib/types';
import { StudentDisplay } from '@/components/student-display';
import { searchStudent, generateNextReceiptId, sendPaymentNotificationToParent } from '@/lib/student-utils';
import { GenerateReceipt } from './generate-receipt';
import { GenerateStatement } from '@/components/dashboard/finance/GenerateStatement';
import { TermBillDialog } from '@/components/dashboard/finance/TermBillDialog';
import { ServiceArrangementsDialog } from '@/components/dashboard/finance/ServiceArrangementsDialog';
import { BulkTermBillDialog } from '@/components/dashboard/finance/BulkTermBillDialog';
import { BulkBillStudentsDialog } from '@/components/dashboard/finance/BulkBillStudentsDialog';
import { useCurrentSchool } from '@/hooks/use-current-school';
import { billMultipleStudents } from '@/lib/billing';
import { makeTermStamp, termStampOfRecord, currentTermFromProfile, stampFromTermId, compareTermIds } from '@/lib/term';
import { BillForTermPicker, billingTermChoice, billingFormDefaults, type BillingTermChoice } from '@/components/finance/BillForTermPicker';
import { summaryGrossDebt, summaryCredits, summaryYearPerformance, summaryDebtSplit } from '@/lib/finance-summary';

/** termId (+ isArchived:false) for a new bill. academicYear/term are written by the caller as before. */
const billTermFields = (academicYear?: string, term?: string) => {
    const st = makeTermStamp(academicYear, term);
    return st ? { termId: st.termId, isArchived: false } : { isArchived: false };
};
/**
 * Which records a ledger shows.
 *  - Current (viewTermId null): every record that is still open (not archived). After a rollover this is the
 *    new term's bills plus its Arrears/Credit Brought Forward — never the archived originals, so no debt
 *    is counted twice.
 *  - A closed term: exactly the records archived by that term's rollover (read-only).
 */
const isVisibleInLedger = (r: any, viewTermId?: string | null) =>
    viewTermId ? r?.closedInTermId === viewTermId : r?.isArchived !== true;

/** A balance carried into the current term by the rollover (or entered as an opening balance). */
const isCarriedIntoTerm = (r: any) =>
    r?.isCarryForward === true || r?.isOpeningBalance === true || r?.category === 'Arrears' ||
    /brought forward|arrears/i.test(`${r?.title || ''} ${r?.description || ''}`);

/** A bill's date in ms (due date, else creation date); 0 when it has none. */
const recordDateMs = (r: any): number => {
    const toMs = (v: any) => {
        if (!v) return 0;
        if (typeof v?.toMillis === 'function') return v.toMillis();
        if (typeof v?.seconds === 'number') return v.seconds * 1000;
        const t = new Date(v).getTime();
        return isNaN(t) ? 0 : t;
    };
    return Math.max(toMs(r?.dueDate), toMs(r?.createdAt));
};

/** A payment is stamped with the term of the bill it pays. */
const paymentTermFields = (bill: any) => {
    const st = termStampOfRecord(bill);
    return st ? { termId: st.termId, academicYear: st.academicYear } : {};
};
import { ManualBillingReconciliation } from '@/components/dashboard/finance/manual-billing-reconciliation';
import { TargetedBillingPurgeTool } from '@/components/dashboard/finance/TargetedBillingPurgeTool';
import { TermRolloverModal } from '@/components/dashboard/term-rollover-modal';
import { StudentSearchInput } from '@/components/student-search';
import { sendSchoolSMSAction } from '@/app/actions/sms';
import { getPublicInvoiceDetails } from '@/app/actions/public-payment';
import { useDashboardSummary } from '@/hooks/use-dashboard-summary';
import { normalizeAcademicYear, getAcademicYearStart, isPriorAcademicYear, isSameAcademicYear, getDefaultAcademicYear } from '@/lib/financials';
import { attributeRecords, buildIdentityIndex, lookupKeysOf, ownerKeyOf, resolveRecordOwner, verifiedFinancialKeys } from '@/lib/student-identity';
import { clientStudentFinder } from '@/lib/student-identity-firestore';
import { FinancialIdentityProvider, ownRecords, unresolvedFor, useFinancialIdentity } from '@/components/dashboard/finance/financial-identity';
import { fetchStudentRecords, orderAllocationTargets, planAllocation, reallocateExistingOverpayments, recordBalance, setStudentCreditMarker } from '@/lib/credit-allocation';

const extendedFinancialRecordSchema = financialRecordSchema.extend({
    isOpeningBalance: z.boolean().optional(),
});

// --- SUB-COMPONENT: Apply Waiver Dialog ---
function ApplyWaiverDialog({ record, open, setOpen, onUpdate }: { record: FinancialRecord, open: boolean, setOpen: (open: boolean) => void, onUpdate: () => void }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { role, profile } = useRole();
    const { user } = useUser();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [waiverScope, setWaiverScope] = useState<'single' | 'sameType' | 'allStudent'>('single');
    const [studentUnpaidBills, setStudentUnpaidBills] = useState<FinancialRecord[]>([]);
    const [isLoadingStudentBills, setIsLoadingStudentBills] = useState(false);
    const form = useForm<z.infer<typeof applyWaiverSchema>>({
        resolver: zodResolver(applyWaiverSchema),
        defaultValues: { amount: 0, reason: '' }
    });

    const isDirector = role === 'Director';
    const singleBalance = round2Money(Math.max(0, record.billedAmount - (record.amountPaid || 0) - (record.waiverAmount || 0)));

    useEffect(() => {
        if (!open || !firestore || !isDirector || !record.studentId || !record.schoolId) {
            setStudentUnpaidBills([]);
            return;
        }
        let cancelled = false;
        setIsLoadingStudentBills(true);
        (async () => {
            try {
                const q = query(
                    collection(firestore, 'financialRecords'),
                    where('schoolId', '==', record.schoolId),
                    where('studentId', '==', record.studentId),
                );
                const snap = await getDocs(q);
                if (cancelled) return;
                const unpaid = snap.docs
                    .map((d) => ({ id: d.id, ...(d.data() as any) }) as FinancialRecord)
                    .filter((r: any) => r.isArchived !== true && billBalance(r) > 0.009)
                    .sort((a: any, b: any) => {
                        if (a.id === record.id) return -1;
                        if (b.id === record.id) return 1;
                        const ta = a.createdAt?.toMillis?.() ?? a.dueDate?.toMillis?.() ?? 0;
                        const tb = b.createdAt?.toMillis?.() ?? b.dueDate?.toMillis?.() ?? 0;
                        return ta - tb;
                    });
                setStudentUnpaidBills(unpaid);
            } catch (err) {
                console.warn('Could not load student unpaid bills for cascading waiver:', err);
            } finally {
                if (!cancelled) setIsLoadingStudentBills(false);
            }
        })();
        return () => { cancelled = true; };
    }, [open, firestore, isDirector, record.id, record.studentId, record.schoolId]);

    const sameTypeBills = useMemo(() => {
        if (!record.type) return studentUnpaidBills.filter((r) => r.id === record.id);
        return studentUnpaidBills.filter((r) => r.type === record.type);
    }, [studentUnpaidBills, record.type, record.id]);

    const sameTypeBalance = useMemo(
        () => round2Money(sameTypeBills.reduce((sum, r) => sum + billBalance(r), 0)),
        [sameTypeBills],
    );
    const allStudentBalance = useMemo(
        () => round2Money(studentUnpaidBills.reduce((sum, r) => sum + billBalance(r), 0)),
        [studentUnpaidBills],
    );

    const activeTargetBills = useMemo(() => {
        if (!isDirector || waiverScope === 'single') return [record];
        if (waiverScope === 'sameType') return sameTypeBills.length > 0 ? sameTypeBills : [record];
        return studentUnpaidBills.length > 0 ? studentUnpaidBills : [record];
    }, [isDirector, waiverScope, record, sameTypeBills, studentUnpaidBills]);

    const balance = useMemo(() => {
        if (!isDirector || waiverScope === 'single') return singleBalance;
        if (waiverScope === 'sameType') return sameTypeBalance > 0 ? sameTypeBalance : singleBalance;
        return allStudentBalance > 0 ? allStudentBalance : singleBalance;
    }, [isDirector, waiverScope, singleBalance, sameTypeBalance, allStudentBalance]);

    async function onSubmit(values: z.infer<typeof applyWaiverSchema>) {
        if (!firestore || !record.id) return;
        const amount = round2Money(values.amount);
        // A waiver can only reduce what is still owed across the selected scope — never create a credit.
        if (amount > balance + 0.009) {
            toast({
                variant: 'destructive',
                title: 'Waiver too large',
                description: `Only GH₵${balance.toFixed(2)} is outstanding in the selected scope.`,
            });
            return;
        }
        setIsSubmitting(true);
        try {
            const byName = profile?.firstName ? `${profile.firstName} ${profile.lastName || ''}`.trim() : (user?.displayName || 'Director');
            if (isDirector) {
                if (waiverScope === 'single' || activeTargetBills.length <= 1) {
                    const recordRef = doc(firestore, 'financialRecords', record.id);
                    // Re-read the bill inside a transaction so a payment or another waiver made meanwhile is not lost.
                    await runTransaction(firestore, async (tx) => {
                        const snap = await tx.get(recordRef);
                        if (!snap.exists()) throw new Error('Bill not found.');
                        const r: any = snap.data();
                        if (r.isArchived === true) throw new Error('This bill belongs to a closed term.');
                        const outstanding = billBalance(r);
                        if (amount > outstanding + 0.009) throw new Error(`Only GH₵${outstanding.toFixed(2)} is outstanding now.`);
                        const newWaiverAmount = round2Money((Number(r.waiverAmount) || 0) + amount);
                        tx.update(recordRef, {
                            waiverAmount: newWaiverAmount,
                            waiverReason: values.reason,
                            status: standardStatus(Number(r.billedAmount) || 0, Number(r.amountPaid) || 0, newWaiverAmount, r.status),
                            waiverHistory: arrayUnion({ amount, reason: values.reason, by: user?.uid || '', byName, at: new Date().toISOString(), approval: 'Director (direct)' }),
                        });
                        tx.set(doc(collection(firestore, 'auditLogs')), {
                            schoolId: r.schoolId || '',
                            userName: byName,
                            userId: user?.uid || null,
                            action: 'APPLY_WAIVER',
                            details: `Waived GH₵${amount.toFixed(2)} on "${r.description || 'bill'}" for ${r.studentName || 'student'}. Reason: ${values.reason}`,
                            recordId: record.id,
                            timestamp: serverTimestamp(),
                        });
                    });
                    toast({ title: 'Waiver Applied Directly', description: `GH₵${amount.toFixed(2)} waived.` });
                } else {
                    // Cascading lump-sum waiver across multiple unpaid bills for this student (atomic transaction)
                    const targetIds = activeTargetBills.map((b) => b.id).filter(Boolean) as string[];
                    if (targetIds.length > 450) {
                        throw new Error('Too many unpaid bills for a single waiver transaction (max 450). Please waive in two batches.');
                    }
                    let totalWaivedActual = 0;
                    let billsAffected = 0;
                    const nowIso = new Date().toISOString();
                    await runTransaction(firestore, async (tx) => {
                        const refs = targetIds.map((id) => doc(firestore, 'financialRecords', id));
                        const snaps = await Promise.all(refs.map((ref) => tx.get(ref)));
                        let remaining = amount;
                        const plannedUpdates: Array<{ ref: typeof refs[number]; newWaiver: number; slice: number; billed: number; paid: number; status: any }> = [];
                        for (let i = 0; i < snaps.length && remaining > 0.009; i++) {
                            const snap = snaps[i];
                            if (!snap.exists()) continue;
                            const r: any = snap.data();
                            if (r.isArchived === true) continue;
                            const outstanding = billBalance(r);
                            if (outstanding <= 0.009) continue;
                            const slice = round2Money(Math.min(remaining, outstanding));
                            const newWaiver = round2Money((Number(r.waiverAmount) || 0) + slice);
                            plannedUpdates.push({
                                ref: refs[i],
                                newWaiver,
                                slice,
                                billed: Number(r.billedAmount) || 0,
                                paid: Number(r.amountPaid) || 0,
                                status: r.status,
                            });
                            remaining = round2Money(remaining - slice);
                        }
                        if (remaining > 0.01) {
                            const available = round2Money(amount - remaining);
                            throw new Error(`Only GH₵${available.toFixed(2)} is currently outstanding across the selected bills.`);
                        }
                        for (const u of plannedUpdates) {
                            tx.update(u.ref, {
                                waiverAmount: u.newWaiver,
                                waiverReason: values.reason,
                                status: standardStatus(u.billed, u.paid, u.newWaiver, u.status),
                                waiverHistory: arrayUnion({
                                    amount: u.slice,
                                    reason: values.reason,
                                    by: user?.uid || '',
                                    byName,
                                    at: nowIso,
                                    approval: 'Director (cascading direct)',
                                }),
                            });
                            totalWaivedActual = round2Money(totalWaivedActual + u.slice);
                            billsAffected += 1;
                        }
                        const scopeLabel = waiverScope === 'sameType' ? `all unpaid ${record.type || 'same-type'} bills` : 'all unpaid student bills';
                        tx.set(doc(collection(firestore, 'auditLogs')), {
                            schoolId: record.schoolId || '',
                            userName: byName,
                            userId: user?.uid || null,
                            action: 'APPLY_CASCADING_WAIVER',
                            details: `Waived GH₵${totalWaivedActual.toFixed(2)} across ${billsAffected} bill(s) (${scopeLabel}) for ${record.studentName || 'student'}. Reason: ${values.reason}`,
                            recordId: record.id,
                            timestamp: serverTimestamp(),
                        });
                    });
                    toast({
                        title: 'Cascading Waiver Applied',
                        description: `GH₵${totalWaivedActual.toFixed(2)} waived across ${billsAffected} unpaid bill${billsAffected === 1 ? '' : 's'}.`,
                    });
                }
            } else {
                await addDoc(collection(firestore, 'waiverRequests'), {
                    studentId: record.studentId,
                    studentName: record.studentName || 'Student',
                    recordId: record.id,
                    recordDescription: record.description || 'Fees Charge',
                    billedAmount: record.billedAmount,
                    amountPaid: record.amountPaid || 0,
                    currentWaiverAmount: record.waiverAmount || 0,
                    requestedAmount: values.amount,
                    reason: values.reason,
                    status: 'Pending',
                    requestedBy: user?.uid || '',
                    requestedByName: profile?.firstName ? `${profile.firstName} ${profile.lastName || ''}`.trim() : 'Accountant',
                    schoolId: record.schoolId || '',
                    createdAt: serverTimestamp()
                });
                
                toast({ 
                    title: 'Waiver Requested', 
                    description: `Request for GH₵${values.amount.toFixed(2)} waiver has been submitted for Director approval.` 
                });
            }
            onUpdate();
            setOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Error", description: e.message });
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="sm:max-w-lg">
                <DialogHeader>
                    <DialogTitle>Apply Waiver</DialogTitle>
                    <DialogDescription>
                        Reducing the amount owed for {record.studentName || 'student'} ({record.description})
                    </DialogDescription>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        {isDirector && (
                            <div className="space-y-1.5">
                                <Label className="text-xs font-semibold text-slate-600">Waiver Scope</Label>
                                <div className="grid grid-cols-3 gap-2">
                                    <button
                                        type="button"
                                        onClick={() => setWaiverScope('single')}
                                        className={cn(
                                            'rounded-lg border p-2 text-left text-xs transition-colors',
                                            waiverScope === 'single'
                                                ? 'border-orange-500 bg-orange-50 text-orange-950 font-semibold'
                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                                        )}
                                    >
                                        <div>This Bill Only</div>
                                        <div className="mt-0.5 font-mono text-[11px] font-bold">GH₵{singleBalance.toFixed(2)}</div>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isLoadingStudentBills || sameTypeBills.length <= 1}
                                        onClick={() => setWaiverScope('sameType')}
                                        className={cn(
                                            'rounded-lg border p-2 text-left text-xs transition-colors disabled:opacity-50',
                                            waiverScope === 'sameType'
                                                ? 'border-orange-500 bg-orange-50 text-orange-950 font-semibold'
                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                                        )}
                                    >
                                        <div className="truncate">All {record.type || 'Same'} ({sameTypeBills.length})</div>
                                        <div className="mt-0.5 font-mono text-[11px] font-bold">
                                            {isLoadingStudentBills ? '...' : `GH₵${sameTypeBalance.toFixed(2)}`}
                                        </div>
                                    </button>
                                    <button
                                        type="button"
                                        disabled={isLoadingStudentBills || studentUnpaidBills.length <= 1}
                                        onClick={() => setWaiverScope('allStudent')}
                                        className={cn(
                                            'rounded-lg border p-2 text-left text-xs transition-colors disabled:opacity-50',
                                            waiverScope === 'allStudent'
                                                ? 'border-orange-500 bg-orange-50 text-orange-950 font-semibold'
                                                : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50',
                                        )}
                                    >
                                        <div>All Unpaid ({studentUnpaidBills.length})</div>
                                        <div className="mt-0.5 font-mono text-[11px] font-bold">
                                            {isLoadingStudentBills ? '...' : `GH₵${allStudentBalance.toFixed(2)}`}
                                        </div>
                                    </button>
                                </div>
                            </div>
                        )}
                        <div className="p-4 bg-orange-50 border border-orange-100 rounded-lg text-center">
                            <p className="text-xs uppercase font-bold text-orange-600">
                                {waiverScope === 'single'
                                    ? 'Current Bill Outstanding'
                                    : waiverScope === 'sameType'
                                        ? `Total Unpaid ${record.type || 'Same-Type'} (${activeTargetBills.length} bills)`
                                        : `Total Student Unpaid Balance (${activeTargetBills.length} bills)`}
                            </p>
                            <p className="text-2xl font-bold text-orange-900">GH₵{balance.toFixed(2)}</p>
                        </div>
                        <FormField control={form.control} name="amount" render={({ field }) => {
                          return (
                            <FormItem>
                                <div className="flex items-center justify-between">
                                    <FormLabel>{"Waiver Amount (GH₵)"}</FormLabel>
                                    <button
                                        type="button"
                                        onClick={() => form.setValue('amount', balance, { shouldValidate: true })}
                                        className="text-xs font-semibold text-orange-700 hover:underline"
                                    >
                                        Fill Full Balance (GH₵{balance.toFixed(2)})
                                    </button>
                                </div>
                                <FormControl><Input type="number" step="0.01" {...field} onChange={e => field.onChange(parseFloat(e.target.value) || 0)}/></FormControl>
                                <FormMessage />
                            </FormItem>
                          );
                        }}/>
                        <FormField control={form.control} name="reason" render={({ field }) => {
                          return (
                            <FormItem>
                                <FormLabel>Reason for Waiver</FormLabel>
                                <FormControl><Textarea placeholder="e.g. Scholarship discount, Administrative correction" {...field}/></FormControl>
                                <FormMessage />
                            </FormItem>
                          );
                        }}/>
                        <Button type="submit" disabled={isSubmitting} className="w-full">
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>}
                            {waiverScope === 'single' ? 'Apply Waiver' : `Apply Cascading Waiver (${activeTargetBills.length} bills)`}
                        </Button>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// --- SUB-COMPONENT: Edit Record Dialog ---
function EditRecordDialog({ 
    record, 
    activeAcademicYear,
    termChoice,
    open, 
    setOpen, 
    onUpdate 
}: { 
    record: FinancialRecord, 
    activeAcademicYear?: string,
    termChoice?: BillingTermChoice | null,
    open: boolean, 
    setOpen: (open: boolean) => void, 
    onUpdate: () => void 
}) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { role, profile } = useRole();
    const { user } = useUser();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [editReason, setEditReason] = useState('');
    // Corrections are allowed straight away (no waiting for approval). Every change by anyone other than the
    // Director is copied by the server to the Director's "Fee Changes to Review" list, with this reason.
    const isDirector = role === 'Director';
    const initialDue = record.dueDate?.toDate ? record.dueDate.toDate() : new Date(record.dueDate);
    
    const form = useForm<z.infer<typeof financialRecordSchema>>({
        resolver: zodResolver(financialRecordSchema),
        defaultValues: {
            studentId: record.studentId,
            type: record.type as any,
            description: record.description,
            billedAmount: record.billedAmount,
            dueDate: isNaN(initialDue.getTime()) ? new Date() : initialDue,
            academicYear: record.academicYear || activeAcademicYear || undefined,
            term: record.term || undefined
        }
    });

    async function onSubmit(values: z.infer<typeof financialRecordSchema>) {
        if (!firestore || !record.id) return;
        const newBilled = round2Money(values.billedAmount);
        const oldBilled = round2Money(record.billedAmount);
        if (!isDirector && editReason.trim().length < 5) {
            toast({ variant: 'destructive', title: 'Reason Required', description: 'Briefly say why this bill is being changed (e.g. "Wrong amount entered, fee is GH₵450"). The Director will see it.' });
            return;
        }
        if (newBilled < round2Money((record.amountPaid || 0) + (record.waiverAmount || 0)) - 0.009) {
            const ok = typeof window === 'undefined' || window.confirm(`The new amount (GH₵${newBilled.toFixed(2)}) is less than what has already been paid and waived. The difference will become the student's credit. Continue?`);
            if (!ok) return;
        }
        setIsSubmitting(true);
        try {
            const recordRef = doc(firestore, 'financialRecords', record.id);
            
            // Retain academicYear and term, prioritizing existing record or active academic year
            const resolvedAcademicYear = values.academicYear || record.academicYear || activeAcademicYear;
            const resolvedTerm = values.term || record.term;

            const rawPayload: Record<string, any> = {
                type: values.type,
                description: values.description,
                billedAmount: newBilled,
                dueDate: Timestamp.fromDate(values.dueDate),
                updatedAt: serverTimestamp(),
                lastEditReason: editReason.trim(),
                lastEditedBy: user?.uid || '',
                // A new id per save: the server lists exactly these deliberate edits for the Director.
                lastEditId: `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`,
            };

            if (resolvedAcademicYear) {
                rawPayload.academicYear = resolvedAcademicYear;
            }
            if (resolvedTerm) {
                rawPayload.term = resolvedTerm;
            }
            const editStamp = makeTermStamp(resolvedAcademicYear, resolvedTerm);
            if (editStamp) {
                rawPayload.termId = editStamp.termId;
            }

            // Sanitize payload to strip any undefined values before calling updateDoc
            const sanitizedPayload = Object.fromEntries(
                Object.entries(rawPayload).filter(([_, v]) => v !== undefined)
            );
            
            const editorName = profile?.firstName ? `${profile.firstName} ${profile.lastName || ''}`.trim() : (user?.displayName || user?.email || 'Staff');
            // Re-read inside a transaction: status follows the CURRENT payments/waivers (keeps "Overdue"),
            // and every change is kept in editHistory + the audit log.
            await runTransaction(firestore, async (tx) => {
                const snap = await tx.get(recordRef);
                if (!snap.exists()) throw new Error('Bill not found.');
                const cur: any = snap.data();
                if (cur.isArchived === true) throw new Error('This bill belongs to a closed term and cannot be edited.');
                const changes: Record<string, any> = {};
                (['type', 'description', 'billedAmount', 'termId'] as const).forEach(k => { if (k in sanitizedPayload && cur[k] !== sanitizedPayload[k]) changes[k] = { from: cur[k] ?? null, to: sanitizedPayload[k] ?? null }; });
                tx.update(recordRef, {
                    ...sanitizedPayload,
                    status: standardStatus(newBilled, Number(cur.amountPaid) || 0, Number(cur.waiverAmount) || 0, cur.status),
                    ...(cur.originalBilledAmount === undefined && cur.billedAmount !== newBilled ? { originalBilledAmount: cur.billedAmount } : {}),
                    editHistory: arrayUnion({ at: new Date().toISOString(), by: user?.uid || '', byName: editorName, changes, reason: editReason.trim() }),
                });
                if (Object.keys(changes).length) {
                    tx.set(doc(collection(firestore, 'auditLogs')), {
                        schoolId: cur.schoolId || '',
                        userName: editorName,
                        userId: user?.uid || null,
                        action: 'EDIT_BILL',
                        details: `Edited "${cur.description || 'bill'}" for ${cur.studentName || 'student'}: ` + Object.entries(changes).map(([k, v]: any) => `${k} ${v.from} → ${v.to}`).join('; ') + (editReason.trim() ? ` | Reason: ${editReason.trim()}` : ''),
                        recordId: record.id,
                        timestamp: serverTimestamp(),
                    });
                }
            });
            
            toast({ title: 'Bill Updated', description: isDirector ? undefined : 'The change has been sent to the Director\'s review list.' });
            setEditReason('');
            onUpdate();
            setOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Update Failed', description: e.message });
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle>Edit Bill</DialogTitle>
                    <DialogDescription>Modify the details of this financial record.</DialogDescription>
                </DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        <FormField control={form.control} name="type" render={({ field }) => {
                          return (
                            <FormItem>
                                <FormLabel>Fee Type</FormLabel>
                                <Select onValueChange={field.onChange} defaultValue={field.value}>
                                    <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                                    <SelectContent>
                                        {['Tuition Fee', 'Admission Fee', 'Maintenance Fee', 'Examination Fee', 'PTA Levy', 'Library Fine', 'Lab Fee', 'Sports Fee', 'Canteen Fee', 'Transport Fee', 'Other', 'Correction / Reversal'].map(t => (
                                            <SelectItem key={t} value={t}>{t}</SelectItem>
                                        ))}
                                    </SelectContent>
                                </Select>
                            </FormItem>
                          );
                        }}/>
                        <FormField control={form.control} name="description" render={({ field }) => {
                          return (
                            <FormItem>
                                <FormLabel>Description</FormLabel>
                                <FormControl><Input {...field} /></FormControl>
                            </FormItem>
                          );
                        }}/>
                        <div className="grid grid-cols-2 gap-4">
                            <FormField control={form.control} name="billedAmount" render={({ field }) => {
                              return (
                                <FormItem>
                                    <FormLabel>{"Total Bill (GH₵)"}</FormLabel>
                                    <FormControl><Input type="number" step="0.01" {...field} onChange={e => field.onChange(parseFloat(e.target.value) || 0)}/></FormControl>
                                </FormItem>
                              );
                            }}/>
                            <FormField control={form.control} name="dueDate" render={({ field }) => {
                              return (
                                <FormItem className="flex flex-col">
                                    <FormLabel>Due Date</FormLabel>
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <FormControl>
                                                <Button variant={'outline'} className={cn("pl-3 text-left font-normal", !field.value && "text-muted-foreground")}>
                                                    {field.value ? format(field.value, "PPP") : <span>Pick a date</span>}
                                                    <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                                </Button>
                                            </FormControl>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0" align="start">
                                            <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus />
                                        </PopoverContent>
                                    </Popover>
                                </FormItem>
                              );
                            }}/>
                        </div>
                        {/* Which academic term this bill is for (e.g. correct a next-term bill recorded under the closing term). */}
                        {!(record as any).isCarryForward && !(record as any).isOpeningBalance && (record as any).category !== 'Arrears' && (
                            <BillForTermPicker choice={termChoice} form={form} adjustDueDate={false} />
                        )}
                        {!isDirector && (
                            <div className="space-y-1.5">
                                <label className="text-sm font-medium">Reason for the change <span className="text-rose-600">*</span></label>
                                <Textarea
                                    value={editReason}
                                    onChange={e => setEditReason(e.target.value)}
                                    placeholder='e.g. "Typed GH₵540 instead of GH₵450"'
                                    rows={2}
                                />
                                <p className="text-[11px] text-slate-500">Saved immediately. The Director is shown every bill change (what changed, by whom, when and why) and can query it.</p>
                            </div>
                        )}
                        <Button type="submit" disabled={isSubmitting} className="w-full">
                            {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>} Save Changes
                        </Button>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

// --- SUB-COMPONENT: Reversal Request Dialog ---
// --- SUB-COMPONENT: Reversal Request Dialog ---
function ReversalRequestDialog({ record, activeTill, open, setOpen, onUpdate }: { record: FinancialRecord, activeTill: any, open: boolean, setOpen: (open: boolean) => void, onUpdate: () => void }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const { user } = useUser();
    const { schoolId } = useCurrentSchool();
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [reason, setReason] = useState('');
    const [payments, setPayments] = useState<PaymentTransaction[]>([]);
    const [loadingPayments, setLoadingPayments] = useState(true);

    useEffect(() => {
        async function fetchPayments() {
            if (!firestore || !record.id || !open) return;
            setLoadingPayments(true);
            try {
                const querySnap = await getDocs(collection(firestore, 'financialRecords', record.id, 'payments'));
                const list = querySnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as PaymentTransaction));
                // Only active receipts can be reversed (not ones already reversed, the "-REV" entries, or
                // credit brought forward from a closed term).
                setPayments(reversiblePayments(list as any[]) as PaymentTransaction[]);
            } catch (e) {
                console.error("Failed to fetch payments for reversal check:", e);
            } finally {
                setLoadingPayments(false);
            }
        }
        fetchPayments();
    }, [firestore, record.id, open]);

    const isEligibleForImmediate = useMemo(() => {
        if (!activeTill || activeTill.status !== 'Open') return false;
        if (loadingPayments) return false;
        
        const openTime = activeTill.dateOpened?.toMillis ? activeTill.dateOpened.toMillis() : activeTill.dateOpened?.seconds ? activeTill.dateOpened.seconds * 1000 : 0;
        if (!openTime) return false;
        if (payments.length === 0) return false; // nothing to reverse

        // If there are payments, check if all were logged under the current active till
        return payments.every(p => {
            if (p.tillId && p.tillId === activeTill.id) return true;
            
            // Fallback: Check if payment was paid during the active till session (paidAt >= dateOpened)
            const payTime = p.paidAt?.toMillis ? p.paidAt.toMillis() : p.paidAt?.seconds ? p.paidAt.seconds * 1000 : 0;
            return payTime >= openTime;
        });
    }, [payments, activeTill, loadingPayments]);

    async function handleRequest() {
        if (!firestore || !record.id || !reason.trim()) return;
        setIsSubmitting(true);
        try {
            if (payments.length === 0) {
                throw new Error('There are no receipts on this bill to reverse. To cancel a wrong charge, edit the bill or ask the Director to delete it.');
            }
            await updateDoc(doc(firestore, 'financialRecords', record.id), {
                status: 'Pending Reversal',
                statusBeforeReversal: record.status || null, // restored if the request is rejected
                reversalReason: reason,
                reversalRequestedAt: serverTimestamp(),
                reversalRequestedBy: user?.displayName || user?.email || ''
            });
            toast({ title: 'Reversal Requested', description: 'Administrator will review this request.' });
            onUpdate();
            setOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsSubmitting(false);
        }
    }

    async function handleImmediateReversal() {
        if (!firestore || !record.id || isSubmitting) return;
        setIsSubmitting(true);
        try {
            const batch = writeBatch(firestore);
            
            // 1. Mark payments as Reversed and write Reversal Payment Transactions
            let lastReversalId = '';
            for (const payment of payments) {
                const paymentRef = doc(firestore, 'financialRecords', record.id, 'payments', payment.id);
                batch.update(paymentRef, {
                    status: 'Reversed',
                    reversedAt: serverTimestamp(),
                    reversedBy: user?.displayName || user?.email || 'System'
                });

                // Write the reversal payment transaction
                const revId = `${payment.id}-REV`;
                lastReversalId = revId;
                const revPaymentRef = doc(firestore, 'financialRecords', record.id, 'payments', revId);
                batch.set(revPaymentRef, {
                    id: revId,
                    amount: -payment.amount,
                    method: payment.method,
                    notes: `Immediate Reversal of Receipt #${payment.id}`,
                    paidAt: serverTimestamp(),
                    processedById: user?.uid || 'system',
                    processedByName: user?.displayName || user?.email || 'System',
                    studentId: record.studentId,
                    description: `Reversal of Receipt #${payment.id}`,
                    schoolId: schoolId || record.schoolId || '',
                    tillId: activeTill ? activeTill.id : '',
                    status: 'Completed',
                    ...paymentTermFields(record),
                    isReversal: true,
                    reversedReceiptId: payment.id
                });
                
                // 2. If Cash and activeTill, write negative reversal transaction and adjust drawer cash balance
                if (payment.method === 'Cash' && activeTill && (!payment.tillId || payment.tillId === activeTill.id)) {
                    const tillTransRef = doc(collection(firestore, `tills/${activeTill.id}/transactions`));
                    batch.set(tillTransRef, {
                        amount: -payment.amount,
                        studentName: record.studentName,
                        timestamp: serverTimestamp(),
                        type: 'Reversal',
                        description: `Reversal of Receipt #${payment.id} for ${record.description}`,
                        status: 'Completed',
                        schoolId: record.schoolId || ''
                    });
                    
                    const tillRef = doc(firestore, 'tills', activeTill.id);
                    batch.update(tillRef, {
                        currentBalance: increment(-payment.amount)
                    });
                }
            }
            
            // 3. Reset the parent record charge to unpaid/partially paid instead of deleting it
            const recordRef = doc(firestore, 'financialRecords', record.id);
            // (lastReversalId is set in the loop above; the rules require "amount paid" to fall only together
            //  with a reversal record written in the same save.)
            const totalReversed = round2Money(payments.reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
            const newAmountPaid = round2Money(Math.max(0, (record.amountPaid || 0) - totalReversed));
            const newStatus = standardStatus(record.billedAmount, newAmountPaid, record.waiverAmount || 0, (record as any).statusBeforeReversal);
            
            batch.update(recordRef, {
                amountPaid: newAmountPaid,
                status: newStatus,
                ...(lastReversalId ? { lastPaymentId: lastReversalId } : {}),
                reversalReason: deleteField(),
                reversalRequestedAt: deleteField(),
                statusBeforeReversal: deleteField()
            });

            // 4. Log the reversal to a permanent audit collection
            const logRef = doc(collection(firestore, 'reversalLogs'));
            batch.set(logRef, {
                id: logRef.id,
                recordId: record.id,
                studentId: record.studentId,
                studentName: record.studentName,
                chargeDescription: record.description,
                billedAmount: record.billedAmount,
                amountReversed: totalReversed,
                reason: 'Immediate Reversal',
                approvedBy: 'Cashier (Immediate)',
                timestamp: serverTimestamp(),
                schoolId: record.schoolId || ''
            });
            
            await batch.commit();
            
            toast({ title: 'Reversal Completed', description: 'Payment reversed immediately. The bill has been reset to unpaid/partially paid.' });
            onUpdate();
            setOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Reversal Failed', description: e.message });
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
                <DialogHeader>
                    <DialogTitle>{isEligibleForImmediate ? "Cancel & Reverse Transaction" : "Request Transaction Reversal"}</DialogTitle>
                    <DialogDescription>
                        {isEligibleForImmediate 
                          ? "This transaction is eligible for immediate cancellation and reversal." 
                          : "This will flag the record for administrative review and possible cancellation."}
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-4 py-4">
                    <div className="border border-slate-200 p-4 rounded-2xl bg-slate-50/50 space-y-2.5 shadow-xs">
                        <div className="flex justify-between items-start">
                            <div>
                                <span className="block text-[10px] uppercase font-black text-slate-400 tracking-wider">Student Profile</span>
                                <span className="text-sm font-bold text-slate-800">{record.studentName}</span>
                            </div>
                            <div className="text-right">
                                <span className="block text-[10px] uppercase font-black text-slate-400 tracking-wider">Charge Item</span>
                                <span className="text-xs font-bold text-slate-650 max-w-[180px] truncate block">{record.description}</span>
                            </div>
                        </div>
                        <div className="border-t border-dashed border-slate-200 my-2 pt-2 grid grid-cols-2 gap-4">
                            <div>
                                <span className="block text-[10px] uppercase font-black text-slate-400 tracking-wider">Total Billed</span>
                                <span className="text-xs font-mono font-bold text-slate-700">GH₵{record.billedAmount.toFixed(2)}</span>
                            </div>
                            <div className="text-right">
                                <span className="block text-[10px] uppercase font-black text-slate-400 tracking-wider">To Be Reversed</span>
                                <span className="text-sm font-mono font-black text-red-600">GH₵{(record.amountPaid || 0).toFixed(2)}</span>
                            </div>
                        </div>
                    </div>

                    {loadingPayments ? (
                        <div className="flex items-center justify-center py-6 text-xs text-slate-400 font-bold uppercase tracking-wider">
                            <Loader2 className="h-5 w-5 animate-spin mr-2 text-indigo-650" /> Evaluating reversal eligibility...
                        </div>
                    ) : isEligibleForImmediate ? (
                        <>
                            <div className="bg-indigo-50 border border-indigo-100 p-4 rounded-2xl space-y-1.5 shadow-sm">
                                <p className="text-xs font-black text-indigo-850 uppercase tracking-wider flex items-center gap-1.5">
                                    <Sparkles className="h-4 w-4 text-indigo-600 animate-pulse" /> Immediate Reversal Eligible
                                </p>
                                <p className="text-[11.5px] text-indigo-650 leading-relaxed font-semibold">
                                    All payments associated with this charge were logged during your current open till session. Your till balance will be automatically adjusted.
                                </p>
                            </div>
                            <Button variant="destructive" onClick={handleImmediateReversal} disabled={isSubmitting} className="w-full h-11 text-sm font-black uppercase tracking-wider shadow-sm mt-2">
                                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>} Execute Immediate Reversal
                            </Button>
                        </>
                    ) : (
                        <>
                            <div className="bg-slate-50 border border-slate-200 p-4 rounded-2xl space-y-1.5 shadow-xs">
                                <p className="text-xs font-black text-slate-700 uppercase tracking-wider flex items-center gap-1.5">
                                    <Info className="h-4 w-4 text-slate-500" /> Director Approval Required
                                </p>
                                <p className="text-[11.5px] text-slate-600 leading-relaxed font-semibold">
                                    This transaction belongs to a closed/submitted till session, or has past-shift payments. The request must be reviewed and approved by the Director.
                                </p>
                            </div>
                            
                            <div className="space-y-2">
                                <Label className="text-xs font-bold text-slate-600 uppercase tracking-wider">Reason for Reversal</Label>
                                <Textarea value={reason} onChange={e => setReason(e.target.value)} placeholder="Explain why this transaction needs to be reversed..." className="min-h-[100px] text-sm" />
                            </div>
                            <Button variant="destructive" onClick={handleRequest} disabled={isSubmitting || !reason.trim()} className="w-full h-11 text-sm font-black uppercase tracking-wider shadow-sm mt-2">
                                {isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin"/>} Submit Reversal Request
                            </Button>
                        </>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}

// --- SUB-COMPONENT: Daily Charge Form ---
function DailyChargeForm({ setOpen, classes, students, schoolId, onRecordsAdded, academicYear, term }: { setOpen: (open: boolean) => void; classes: any[], students: Student[], schoolId: string, onRecordsAdded: () => void, academicYear?: string, term?: string }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    const [chargeType, setChargeType] = useState<'Canteen' | 'Transport'>('Canteen');
    const [selectedClassId, setSelectedClassId] = useState('');
    const [date, setDate] = useState<Date>(() => schoolTodayLocalDate());
    
    const [canteenSettings, setCanteenSettings] = useState<any>(null);
    const [studentToRouteRateMap, setStudentToRouteRateMap] = useState<Map<string, number>>(new Map());
    
    const [selectedStudents, setSelectedStudents] = useState<string[]>([]);
    const [studentSearch, setStudentSearch] = useState('');
    
    const classStudents = useMemo(() => students.filter(s => s.classId === selectedClassId), [students, selectedClassId]);
    const filteredStudents = useMemo(() => 
        classStudents.filter(s => searchStudent(s, studentSearch)), 
    [classStudents, studentSearch]);

    // Fetch Rates on Mount
    useEffect(() => {
        if(!firestore || !schoolId) return;
        const fetchRates = async () => {
            const cSnap = await getDoc(doc(firestore, 'schoolSettings', schoolId, 'rates', 'canteen'));
            if(cSnap.exists()) setCanteenSettings(cSnap.data());

            const rSnap = await getDocs(query(collection(firestore, 'routes'), where('schoolId', '==', schoolId)));
            const sMap = new Map<string, number>();
            
            rSnap.docs.forEach(d => {
                const data = d.data();
                const rate = Number(data.dailyRate) || 0;
                data.stops?.forEach((stop: any) => {
                    stop.assignedStudentIds?.forEach((sid: string) => {
                        sMap.set(sid, rate);
                    });
                });
            });
            setStudentToRouteRateMap(sMap);
        };
        fetchRates();
    }, [firestore, schoolId]);

    const toggleStudent = (uid: string) => {
        if(selectedStudents.includes(uid)) setSelectedStudents(prev => prev.filter(id => id !== uid));
        else setSelectedStudents(prev => [...prev, uid]);
    };

    const toggleAll = () => {
        if(selectedStudents.length === filteredStudents.length && filteredStudents.length > 0) setSelectedStudents([]);
        else setSelectedStudents(filteredStudents.map(s => s.uid));
    };

    const handleSubmit = async () => {
        if(!firestore || !schoolId) return;
        if(selectedStudents.length === 0) return toast({ variant: 'destructive', title: 'Error', description: 'Select at least one student.' });

        setIsSubmitting(true);
        try {
            const batch = writeBatch(firestore);
            const dateStr = format(date, 'yyyy-MM-dd');
            let billedCount = 0;

            selectedStudents.forEach(uid => {
                const student = classStudents.find(s => s.uid === uid);
                if(!student) return;

                let appliedRate = 0;
                if (chargeType === 'Canteen' && canteenSettings) {
                    const model = canteenSettings.pricingModel || 'Flat';
                    if (model === 'Flat') appliedRate = canteenSettings.dailyRate || 0;
                    else appliedRate = canteenSettings.classRates?.[selectedClassId] || 0;
                } else if (chargeType === 'Transport') {
                    appliedRate = studentToRouteRateMap.get(uid) || 0;
                }

                if (appliedRate <= 0) return;

                const recordId = `${chargeType.toLowerCase()}-${uid}-${dateStr}`;
                const recordRef = doc(firestore, 'financialRecords', recordId);
                
                batch.set(recordRef, {
                    studentId: uid,
                    studentName: `${student.firstName} ${student.lastName}`,
                    classId: selectedClassId,
                    type: `${chargeType} Fee (Daily)`,
                    description: `${chargeType} (Manual) - ${format(date, 'PPP')}`,
                    billedAmount: appliedRate,
                    amountPaid: 0,
                    status: 'Unpaid',
                    dueDate: Timestamp.fromDate(schoolDayStartUtc(date)),
                    createdAt: serverTimestamp(),
                    schoolId: schoolId,
                    academicYear: normalizeAcademicYear(academicYear) || getDefaultAcademicYear(),
                    term: term || 'Term 1',
                    ...billTermFields(normalizeAcademicYear(academicYear) || getDefaultAcademicYear(), term || 'Term 1')
                }, { merge: true });
                
                billedCount++;
            });

            if (billedCount === 0) {
                toast({ variant: 'destructive', title: 'No Bills Created', description: 'Check if students have assigned routes or if rates are > 0.' });
                return;
            }

            await batch.commit();
            toast({ title: 'Success', description: `Generated ${billedCount} bills successfully.` });
            onRecordsAdded();
            setOpen(false);
        } catch(e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsSubmitting(false);
        }
    };

    return (
        <Dialog open={true} onOpenChange={(open) => !open && setOpen(false)}>
            <DialogContent className="sm:max-w-[500px]">
                <DialogHeader>
                    <DialogTitle>Add Daily Charge (Manual)</DialogTitle>
                    <DialogDescription>Manually bill specific students for Canteen or Transport.</DialogDescription>
                </DialogHeader>
                
                <div className="space-y-4 py-2">
                    <div className="flex gap-4">
                        <div className="flex-1 space-y-2">
                            <Label>Type</Label>
                            <Select value={chargeType} onValueChange={(v: any) => setChargeType(v)}>
                                <SelectTrigger><SelectValue /></SelectTrigger>
                                <SelectContent><SelectItem value="Canteen">Canteen</SelectItem><SelectItem value="Transport">Transport</SelectItem></SelectContent>
                            </Select>
                        </div>
                        <div className="flex-1 space-y-2">
                            <Label>Date</Label>
                            <Popover>
                                <PopoverTrigger asChild><Button variant={'outline'} className="w-full justify-start text-left font-normal"><CalendarIcon className="mr-2 h-4 w-4" />{date ? format(date, 'PP') : <span>Pick a date</span>}</Button></PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={date} onSelect={(d) => d && setDate(d)} initialFocus/></PopoverContent>
                            </Popover>
                        </div>
                    </div>

                    <div className="space-y-2">
                        <Label>Class</Label>
                        <Select value={selectedClassId} onValueChange={setSelectedClassId}>
                            <SelectTrigger><SelectValue placeholder="Select Class" /></SelectTrigger>
                            <SelectContent>{classes?.map((c: any) => <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}</SelectContent>
                        </Select>
                    </div>

                    {selectedClassId && (
                        <div className="space-y-3">
                            <div className="relative">
                                <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                <StudentSearchInput value={studentSearch} onChange={setStudentSearch} placeholder="Search student in class..." className="pl-8 h-9" />
                            </div>
                            <div className="border rounded-md max-h-[300px] overflow-y-auto p-2 bg-slate-50/50">
                                <div className="flex items-center gap-2 p-2 border-b mb-2 sticky top-0 bg-white z-10">
                                    <Checkbox checked={selectedStudents.length === filteredStudents.length && filteredStudents.length > 0} onCheckedChange={toggleAll}/>
                                    <Label className="text-xs font-bold uppercase text-slate-500">Select All ({filteredStudents.length})</Label>
                                </div>
                                {filteredStudents.map(s => (
                                    <div key={s.uid} className="flex items-center gap-2 p-2 hover:bg-white rounded transition-colors cursor-pointer" onClick={() => toggleStudent(s.uid)}>
                                        <Checkbox checked={selectedStudents.includes(s.uid)} onCheckedChange={() => toggleStudent(s.uid)}/>
                                        <span className="text-sm font-medium">{s.firstName} {s.lastName}</span>
                                        <Badge variant="outline" className="text-[10px] ml-auto">
                                            {chargeType === 'Transport' ? `GH₵ ${studentToRouteRateMap.get(s.uid) || 0}` : `Canteen`}
                                        </Badge>
                                    </div>
                                ))}
                                {filteredStudents.length === 0 && <p className="text-center py-10 text-muted-foreground text-xs italic">No students match your search.</p>}
                            </div>
                        </div>
                    )}

                    <Button onClick={handleSubmit} disabled={isSubmitting || selectedStudents.length === 0} className="w-full h-12 text-lg">
                        {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <PlusCircle className="mr-2 h-4 w-4"/>}
                        Generate Bills
                    </Button>
                </div>
            </DialogContent>
        </Dialog>
    );
}

interface SearchableSelectOption {
  id: string;
  name: string;
  subtext?: string;
}

interface SearchableSelectProps {
  options: SearchableSelectOption[];
  value: string;
  onValueChange: (value: string) => void;
  placeholder?: string;
  className?: string;
}

function SearchableSelect({
  options,
  value,
  onValueChange,
  placeholder = "Search and select...",
  className = ""
}: SearchableSelectProps) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState('');
  
  const selectedOption = options.find(opt => opt.id === value);
  const displayValue = isOpen ? searchQuery : (selectedOption ? selectedOption.name : '');

  const filteredOptions = options.filter(opt => 
    opt.name.toLowerCase().includes(searchQuery.toLowerCase()) ||
    (opt.subtext && opt.subtext.toLowerCase().includes(searchQuery.toLowerCase())) ||
    opt.id.toLowerCase().includes(searchQuery.toLowerCase())
  );

  return (
    <div className={cn("relative w-full", className)}>
      <div className="relative">
        <Input
          type="text"
          placeholder={selectedOption ? selectedOption.name : placeholder}
          value={displayValue}
          onChange={(e) => {
            setSearchQuery(e.target.value);
            if (!isOpen) setIsOpen(true);
          }}
          onFocus={() => {
            setIsOpen(true);
            setSearchQuery('');
          }}
          onBlur={() => {
            // Delay to allow clicking items in dropdown
            setTimeout(() => setIsOpen(false), 250);
          }}
          className="bg-white border-2 pr-10 cursor-pointer text-xs h-9 rounded-xl w-full"
        />
        <div className="absolute right-3 top-1/2 -translate-y-1/2 flex items-center gap-1 text-slate-400">
          {value && (
            <button
              type="button"
              onClick={(e) => {
                e.preventDefault();
                e.stopPropagation();
                onValueChange('');
                setSearchQuery('');
              }}
              className="hover:text-rose-500 p-0.5"
            >
              <X size={14} />
            </button>
          )}
          <ChevronsUpDown size={14} className="pointer-events-none" />
        </div>
      </div>

      {isOpen && (
        <div className="absolute z-50 w-full mt-1 max-h-60 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-lg ring-1 ring-black/5 animate-in fade-in slide-in-from-top-1 duration-150">
          {filteredOptions.length > 0 ? (
            filteredOptions.map((opt) => (
              <button
                key={opt.id}
                type="button"
                onMouseDown={() => {
                  onValueChange(opt.id);
                  setSearchQuery('');
                  setIsOpen(false);
                }}
                className={cn(
                  "w-full text-left px-3 py-2 text-xs rounded-lg transition-colors flex flex-col",
                  value === opt.id 
                    ? 'bg-indigo-50 text-indigo-900 font-bold' 
                    : 'hover:bg-slate-50 text-slate-700'
                )}
              >
                <span>{opt.name}</span>
                {opt.subtext && (
                  <span className="text-[10px] text-slate-400 font-normal mt-0.5">{opt.subtext}</span>
                )}
              </button>
            ))
          ) : (
            <div className="p-3 text-center text-xs text-slate-400 italic">No results found</div>
          )}
        </div>
      )}
    </div>
  );
}

function FinancialRecordForm({ setOpen, students, classes, schoolId, onRecordAdded, academicYear, term, termChoice }: { setOpen: (open: boolean) => void; students: Student[], classes: Class[], schoolId: string, onRecordAdded: () => void, academicYear?: string, term?: string, termChoice?: BillingTermChoice | null }) {
  const { user } = useUser();
  const { toast } = useToast();
  const [isSubmitting, setIsSubmitting] = useState(false);
  
  const classMap = useMemo(() => {
    const map = new Map<string, string>();
    (classes || []).forEach(c => map.set(c.id, c.name));
    return map;
  }, [classes]);

  const form = useForm<z.infer<typeof extendedFinancialRecordSchema>>({ 
    resolver: zodResolver(extendedFinancialRecordSchema), 
    defaultValues: { 
      studentId: '',
      type: 'Tuition Fee', 
      description: '',
      billedAmount: 0, 
      ...billingFormDefaults(termChoice, normalizeAcademicYear(academicYear) || getDefaultAcademicYear(), term || 'Term 1'),
      isOpeningBalance: false 
    } 
  });

  const isOpeningBalance = form.watch('isOpeningBalance');

  useEffect(() => {
      if (isOpeningBalance) { 
        form.setValue('type', 'Other'); 
        form.setValue('description', 'Opening Balance (Arrears from previous term)'); 
      }
  }, [isOpeningBalance, form]);

  async function onSubmit(values: z.infer<typeof extendedFinancialRecordSchema>) {
    if (!user || !schoolId) return;
    setIsSubmitting(true);
    try {
      const student = students.find(s => s.uid === values.studentId);
      if (!student) throw new Error('Student not found');
      const resolvedAcademicYear = normalizeAcademicYear(values.academicYear || academicYear) || getDefaultAcademicYear();
      const resolvedTerm = values.term || term || 'Term 1';
      const dueDateIso = (values.dueDate || new Date()).toISOString().slice(0, 10);
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/billing/post', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          mode: 'single',
          isOpeningBalance: Boolean(isOpeningBalance),
          request: {
            schoolId,
            academicYear: resolvedAcademicYear,
            term: resolvedTerm,
            dueDate: dueDateIso,
            targetScope: 'selected',
            studentIds: [student.uid],
            feeItems: [
              {
                customFeeType: values.type,
                customLabel: values.description || values.type,
                customAmount: Number(values.billedAmount),
                occurrenceKey: isOpeningBalance ? 'opening_balance' : 'term',
                overrideReason: values.description || (isOpeningBalance ? 'Opening balance arrears' : 'Single student bill'),
              },
            ],
          },
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data.error || 'Failed to add record.');
      if (data.result?.postedCount === 0 && data.result?.duplicateConflicts > 0) {
        toast({
          variant: 'destructive',
          title: 'Duplicate Bill Blocked',
          description: 'This student already has an active bill for this fee type and term. Use Bulk Bill Students with an instalment occurrence key for instalments.',
        });
        return;
      }
      toast({ title: 'Success', description: isOpeningBalance ? 'Opening balance recorded.' : 'Bill added and reconciled.' });
      onRecordAdded();
      setOpen(false);
      form.reset();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e?.message || 'Failed to add record.' });
    } finally {
      setIsSubmitting(false);
    }
  }

  return (
    <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <div className="flex items-center gap-2 p-2 bg-slate-100 rounded mb-2">
                <Checkbox 
                    id="openingBalance" 
                    checked={isOpeningBalance}
                    onCheckedChange={(checked) => form.setValue('isOpeningBalance', checked as boolean)}
                />
                <label htmlFor="openingBalance" className="text-sm font-medium text-slate-700 cursor-pointer">
                    This is an Opening Balance (Arrears)
                </label>
            </div>

            <FormField 
                control={form.control} 
                name="studentId" 
                render={({ field }) => (
                    <FormItem>
                        <FormLabel>Search & Select Student</FormLabel>
                        <FormControl>
                            <SearchableSelect
                                options={students.map(s => ({
                                    id: s.uid,
                                    name: `${s.firstName} ${s.lastName}`,
                                    subtext: `ID: ${s.studentId || s.uid} | Class: ${classMap.get(s.classId) || 'N/A'}`
                                }))}
                                value={field.value}
                                onValueChange={field.onChange}
                                placeholder="Start typing name or ID..."
                            />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                )}
            />

            {isOpeningBalance ? null : (
                <FormField 
                    control={form.control} 
                    name="type" 
                    render={({ field }) => {
                      return (
                        <FormItem>
                            <FormLabel>Fee Type</FormLabel>
                            <Select onValueChange={field.onChange} defaultValue={field.value}>
                                <FormControl>
                                    <SelectTrigger><SelectValue placeholder="Select type"/></SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    {[
                                        'Tuition Fee', 
                                        'Admission Fee',
                                        'Maintenance Fee',
                                        'Examination Fee',
                                        'PTA Levy',
                                        'Library Fine', 
                                        'Lab Fee', 
                                        'Sports Fee', 
                                        'Canteen Fee', 
                                        'Other', 
                                        'Correction / Reversal'
                                    ].map(t => (
                                        <SelectItem key={t} value={t}>{t}</SelectItem>
                                    ))}
                                </SelectContent>
                            </Select>
                            <FormMessage />
                        </FormItem>
                      );
                    }}
                />
            )}

            <FormField 
                control={form.control} 
                name="description" 
                render={({ field }) => {
                  return (
                    <FormItem>
                        <FormLabel>Description</FormLabel>
                        <FormControl>
                            <Input placeholder="Brief description of charge" {...field} />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                  );
                }}
            />

            {isOpeningBalance ? null : <BillForTermPicker choice={termChoice} form={form} />}

            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="billedAmount" 
                    render={({ field }) => {
                      return (
                        <FormItem>
                            <FormLabel>{"Amount (GH₵)"}</FormLabel>
                            <FormControl>
                                <Input type="number" {...field} onChange={e => field.onChange(e.target.value === '' ? 0 : parseFloat(e.target.value))} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                      );
                    }}
                />
                <FormField 
                    control={form.control} 
                    name="dueDate" 
                    render={({ field }) => {
                      return (
                        <FormItem className="flex flex-col">
                            <FormLabel>Due Date</FormLabel>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <FormControl>
                                        <Button variant={'outline'} className={cn('pl-3 text-left font-normal',!field.value && 'text-muted-foreground')}>
                                            {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                        </Button>
                                    </FormControl>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus/>
                                </PopoverContent>
                            </Popover>
                            <FormMessage />
                        </FormItem>
                      );
                    }}
                />
            </div>
            <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-lg">
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null} 
                {isOpeningBalance ? 'Save Opening Balance' : 'Add Bill'}
            </Button>
        </form>
    </Form>
  );
}

function BulkBillingForm({ setOpen, classes, students, schoolId, onRecordsAdded, academicYear, term, termChoice }: { setOpen: (open: boolean) => void; classes: Class[], students: Student[], schoolId: string, onRecordsAdded: () => void, academicYear?: string, term?: string, termChoice?: BillingTermChoice | null }) {
    const { user } = useUser();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);
    
    const defaultYear = normalizeAcademicYear(academicYear) || getDefaultAcademicYear();
    const defaultTermValue = term || 'Term 1';

    const form = useForm<z.infer<typeof bulkBillingSchema>>({ 
      resolver: zodResolver(bulkBillingSchema), 
      defaultValues: { 
        classId: '',
        type: 'Tuition Fee', 
        description: '', 
        billedAmount: 0, 
        ...billingFormDefaults(termChoice, defaultYear, defaultTermValue),
      } 
    });
  
    async function onSubmit(values: z.infer<typeof bulkBillingSchema>) {
      if (!user || !schoolId) return;
      setIsSubmitting(true);

      const targetStudents = values.classId === 'all'
        ? students
        : students.filter(s => s.classId === values.classId);

      if (targetStudents.length === 0) {
        toast({
          variant: 'destructive',
          title: 'No Students',
          description: values.classId === 'all' ? 'There are no active students in the school.' : 'There are no active students in the selected class.',
        });
        setIsSubmitting(false);
        return;
      }

      try {
        const resolvedAcademicYear = normalizeAcademicYear(values.academicYear || academicYear) || getDefaultAcademicYear();
        const resolvedTerm = values.term || term || 'Term 1';
        const dueDateIso = (values.dueDate || new Date()).toISOString().slice(0, 10);
        const token = await user.getIdToken();

        const reqPayload = {
          schoolId,
          academicYear: resolvedAcademicYear,
          term: resolvedTerm,
          dueDate: dueDateIso,
          targetScope: values.classId === 'all' ? 'school' : 'class',
          classIds: values.classId === 'all' ? [] : [values.classId],
          feeItems: [
            {
              customFeeType: values.type,
              customLabel: values.description || values.type,
              customAmount: Number(values.billedAmount),
              occurrenceKey: 'term',
              overrideReason: values.description || `Bulk billing (${values.type})`,
            },
          ],
        };

        // Route through the exact same authoritative Preview -> Post pipeline (no bypass possible)
        const prevRes = await fetch('/api/finance/billing/preview', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify(reqPayload),
        });
        const prevData = await prevRes.json();
        if (!prevRes.ok) throw new Error(prevData.error || 'Authoritative preview failed.');

        const postRes = await fetch('/api/finance/billing/post', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({
            mode: 'bulk',
            request: reqPayload,
            previewHash: prevData.preview.previewHash,
          }),
        });
        const postData = await postRes.json();
        if (!postRes.ok) throw new Error(postData.error || 'Failed to post bulk bills.');

        toast({
          title: 'Bulk Billing Complete',
          description: `Posted ${postData.result.postedCount} charges (${postData.result.duplicateConflicts} duplicates skipped). Batch: ${postData.result.batchId}`,
        });
        onRecordsAdded();
        setOpen(false);
        form.reset();
      } catch (e: any) {
        toast({ variant: 'destructive', title: 'Error', description: e?.message || 'Failed to create bulk bills.' });
      } finally {
        setIsSubmitting(false);
      }
    }
  
    return (
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <FormField 
                control={form.control} 
                name="classId" 
                render={({ field }) => {
                  return (
                    <FormItem>
                        <FormLabel>Class / Target</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                                <SelectTrigger><SelectValue placeholder="Select target..."/></SelectTrigger>
                            </FormControl>
                            <SelectContent>
                                <SelectItem value="all" className="font-bold text-indigo-600 italic">All Active Students (Whole School)</SelectItem>
                                <Separator className="my-1" />
                                {classes?.map(c => c && <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                            </SelectContent>
                        </Select>
                        <FormMessage />
                    </FormItem>
                  );
                }}
            />
            <FormField 
                control={form.control} 
                name="type" 
                render={({ field }) => {
                  return (
                    <FormItem>
                        <FormLabel>Fee Type</FormLabel>
                        <Select onValueChange={field.onChange} value={field.value}>
                            <FormControl>
                                <SelectTrigger><SelectValue placeholder="Select fee type"/></SelectTrigger>
                            </FormControl>
                            <SelectContent>
                                {[
                                    'Tuition Fee', 
                                    'Admission Fee',
                                    'Maintenance Fee',
                                    'Examination Fee',
                                    'PTA Levy',
                                    'Lab Fee', 
                                    'Sports Fee', 
                                    'Canteen Fee', 
                                    'Transport Fee', 
                                    'Other'
                                ].map(t => (
                                    <SelectItem key={t} value={t}>{t}</SelectItem>
                                ))}
                            </SelectContent>
                        </Select>
                        <FormMessage />
                    </FormItem>
                  );
                }}
            />
            <FormField 
                control={form.control} 
                name="description" 
                render={({ field }) => {
                  return (
                    <FormItem>
                        <FormLabel>Description</FormLabel>
                        <FormControl>
                            <Input placeholder="e.g., Spring Term Tuition" {...field} />
                        </FormControl>
                        <FormMessage />
                    </FormItem>
                  );
                }}
            />
            <BillForTermPicker choice={termChoice} form={form} />
            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="academicYear" 
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Academic Year</FormLabel>
                            <FormControl>
                                <Input placeholder="e.g., 2026-2027" {...field} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                    )}
                />
                <FormField 
                    control={form.control} 
                    name="term" 
                    render={({ field }) => (
                        <FormItem>
                            <FormLabel>Term</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value || 'Term 1'}>
                                <FormControl>
                                    <SelectTrigger><SelectValue placeholder="Select term"/></SelectTrigger>
                                </FormControl>
                                <SelectContent>
                                    <SelectItem value="Term 1">Term 1</SelectItem>
                                    <SelectItem value="Term 2">Term 2</SelectItem>
                                    <SelectItem value="Term 3">Term 3</SelectItem>
                                </SelectContent>
                            </Select>
                            <FormMessage />
                        </FormItem>
                    )}
                />
            </div>
            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="billedAmount" 
                    render={({ field }) => {
                      return (
                        <FormItem>
                            <FormLabel>{"Amount per Student (GH₵)"}</FormLabel>
                            <FormControl>
                                <Input type="number" {...field} onChange={e => field.onChange(e.target.value === '' ? 0 : parseFloat(e.target.value))} />
                            </FormControl>
                            <FormMessage />
                        </FormItem>
                      );
                    }}
                />
                <FormField 
                    control={form.control} 
                    name="dueDate" 
                    render={({ field }) => {
                      return (
                        <FormItem className="flex flex-col">
                            <FormLabel>Due Date</FormLabel>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <FormControl>
                                        <Button variant={'outline'} className={cn('pl-3 text-left font-normal',!field.value && 'text-muted-foreground')}>
                                            {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                        </Button>
                                    </FormControl>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus/>
                                </PopoverContent>
                            </Popover>
                            <FormMessage />
                        </FormItem>
                      );
                    }}
                />
            </div>
            <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-lg">
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-6 animate-spin"/> : null} 
                Add Bulk Bill
            </Button>
        </form>
      </Form>
    );
}

function TermlyTransportForm({ setOpen, classes, students, schoolId, onRecordsAdded, defaultAcademicYear, defaultTerm, termChoice }: { setOpen: (open: boolean) => void; classes: Class[], students: Student[], schoolId: string, onRecordsAdded: () => void, defaultAcademicYear?: string, defaultTerm?: string, termChoice?: BillingTermChoice | null }) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);

    // Fetch Routes
    const routesQuery = useMemoFirebase(() => (firestore && schoolId) ? query(collection(firestore, 'routes'), where('schoolId', '==', schoolId)) : null, [firestore, schoolId]);
    const { data: routes } = useCollection<Route>(routesQuery);

    const termlyTransportSchema = z.object({
      academicYear: z.string().min(1, "Academic Year is required"),
      term: z.string().min(1, "Term is required"),
      targetType: z.enum(['all', 'class', 'route']),
      targetId: z.string().optional(),
      dueDate: z.date({ required_error: "Due Date is required" }),
      rateModel: z.enum(['route', 'flat']),
      flatAmount: z.coerce.number().optional()
    }).refine(data => data.targetType === 'all' || !!data.targetId, {
      message: "Target Selection is required",
      path: ["targetId"]
    }).refine(data => data.rateModel === 'route' || (data.flatAmount !== undefined && data.flatAmount > 0), {
      message: "Flat amount override must be greater than 0",
      path: ["flatAmount"]
    });

    const form = useForm<z.infer<typeof termlyTransportSchema>>({ 
      resolver: zodResolver(termlyTransportSchema), 
      defaultValues: { 
        ...billingFormDefaults(termChoice, normalizeAcademicYear(defaultAcademicYear) || getDefaultAcademicYear(), defaultTerm || 'Term 1'),
        targetType: 'all',
        targetId: '',
        rateModel: 'route',
        flatAmount: 0
      } 
    });

    const targetType = form.watch('targetType');
    const rateModel = form.watch('rateModel');

    async function onSubmit(values: z.infer<typeof termlyTransportSchema>) {
      if (!firestore || !schoolId) return;
      setIsSubmitting(true);
      // Everyone in the selected group is considered; the shared planner bills only students on a termly plan
      // (own setting or an approved arrangement) who are not yet billed for this term and have a valid rate.
      let targets = students;
      if (values.targetType === 'class' && values.targetId) {
        targets = targets.filter(s => s.classId === values.targetId);
      } else if (values.targetType === 'route' && values.targetId) {
        targets = targets.filter(s => s.routeId === values.targetId);
      }
      try {
        // Route rates: the student's route, else the route whose stop lists the student.
        const routesSnap = await getDocs(query(collection(firestore, 'routes'), where('schoolId', '==', schoolId)));
        const routeById = new Map<string, any>();
        const routeByStudent = new Map<string, any>();
        routesSnap.docs.forEach(d => {
          const data: any = { ...d.data(), id: d.id };
          routeById.set(d.id, data);
          data.stops?.forEach((stop: any) => stop.assignedStudentIds?.forEach((sid: string) => routeByStudent.set(sid, data)));
        });
        const ratesFor = (st: Student) => ({ route: (st.routeId && routeById.get(st.routeId)) || routeByStudent.get(st.uid) || null });
        const stamp = makeTermStamp(values.academicYear, values.term);
        const effectiveDay = stamp && termChoice?.next.termId === stamp.termId && termChoice.reopenDate
          ? termChoice.reopenDate : schoolTodayDateStr();
        const res = await createTermlyServiceBills(firestore, {
          service: 'transport', schoolId, students: targets, academicYear: values.academicYear, term: values.term,
          dueDate: values.dueDate, overrideAmount: values.rateModel === 'flat' ? (values.flatAmount || 0) : null,
          ratesFor, effectiveDay, createdBy: user?.uid,
        });
        if (res.created === 0) {
          toast({
            variant: 'destructive',
            title: 'No Invoices Created',
            description: res.skipped.length ? `Skipped: ${describeTermlySkips(res.skipped)}.` : 'No students match your selection.'
          });
          return;
        }
        toast({
          title: 'Success',
          description: `Billed ${res.created} students (GHS ${res.total.toFixed(2)}).${res.skipped.length ? ` Skipped: ${describeTermlySkips(res.skipped)}.` : ''}`
        });
        onRecordsAdded();
        setOpen(false);
      } catch (e: any) {
        console.error(e);
        toast({ variant: 'destructive', title: 'Error', description: e.message });
      } finally {
        setIsSubmitting(false);
      }
    }

    return (
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <BillForTermPicker choice={termChoice} form={form} />
            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="academicYear" 
                    render={({ field }) => (
                      <FormItem>
                          <FormLabel>Academic Year</FormLabel>
                          <FormControl><Input placeholder="e.g., 2025/2026" {...field} /></FormControl>
                          <FormMessage />
                      </FormItem>
                    )}
                />
                <FormField 
                    control={form.control} 
                    name="term" 
                    render={({ field }) => (
                      <FormItem>
                          <FormLabel>Term</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                              <SelectContent>
                                  {['Term 1', 'Term 2', 'Term 3'].map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                              </SelectContent>
                          </Select>
                          <FormMessage />
                      </FormItem>
                    )}
                />
            </div>

            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="targetType" 
                    render={({ field }) => (
                      <FormItem>
                          <FormLabel>Billing Target</FormLabel>
                          <Select onValueChange={(val) => { field.onChange(val); form.setValue('targetId', ''); }} value={field.value}>
                              <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                              <SelectContent>
                                  <SelectItem value="all">All Termly Subscribers</SelectItem>
                                  <SelectItem value="class">Specific Class</SelectItem>
                                  <SelectItem value="route">Specific Route</SelectItem>
                              </SelectContent>
                          </Select>
                          <FormMessage />
                      </FormItem>
                    )}
                />
                
                {targetType !== 'all' && (
                  <FormField 
                      control={form.control} 
                      name="targetId" 
                      render={({ field }) => (
                        <FormItem>
                            <FormLabel>{targetType === 'class' ? 'Select Class' : 'Select Route'}</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl><SelectTrigger><SelectValue placeholder="Choose..." /></SelectTrigger></FormControl>
                                <SelectContent>
                                    {targetType === 'class' 
                                      ? classes?.map(c => c && <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)
                                      : (routes || []).map(r => r && <SelectItem key={r.id} value={r.id}>{r.name}</SelectItem>)
                                    }
                                </SelectContent>
                            </Select>
                            <FormMessage />
                        </FormItem>
                      )}
                  />
                )}
            </div>

            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="rateModel" 
                    render={({ field }) => (
                      <FormItem>
                          <FormLabel>Rate Option</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                              <SelectContent>
                                  <SelectItem value="route">Use Route Termly Rates</SelectItem>
                                  <SelectItem value="flat">Flat Override Amount</SelectItem>
                              </SelectContent>
                          </Select>
                          <FormMessage />
                      </FormItem>
                    )}
                />

                {rateModel === 'flat' ? (
                  <FormField 
                      control={form.control} 
                      name="flatAmount" 
                      render={({ field }) => (
                        <FormItem>
                            <FormLabel>Flat Fee (GH₵)</FormLabel>
                            <FormControl><Input type="number" step="0.01" {...field} onChange={e => field.onChange(parseFloat(e.target.value) || 0)}/></FormControl>
                            <FormMessage />
                        </FormItem>
                      )}
                  />
                ) : (
                  <FormField 
                      control={form.control} 
                      name="dueDate" 
                      render={({ field }) => (
                        <FormItem className="flex flex-col justify-end">
                            <FormLabel className="mb-2">Invoice Due Date</FormLabel>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <FormControl>
                                        <Button variant={'outline'} className={cn('pl-3 text-left font-normal', !field.value && 'text-muted-foreground')}>
                                            {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                        </Button>
                                    </FormControl>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus/>
                                </PopoverContent>
                            </Popover>
                            <FormMessage />
                        </FormItem>
                      )}
                  />
                )}
            </div>

            {rateModel === 'flat' && (
              <FormField 
                  control={form.control} 
                  name="dueDate" 
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                        <FormLabel>Invoice Due Date</FormLabel>
                        <Popover>
                            <PopoverTrigger asChild>
                                <FormControl>
                                    <Button variant={'outline'} className={cn('pl-3 text-left font-normal', !field.value && 'text-muted-foreground')}>
                                        {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                                        <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                    </Button>
                                </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus/>
                            </PopoverContent>
                        </Popover>
                        <FormMessage />
                    </FormItem>
                  )}
              />
            )}

            <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-lg">
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-6 animate-spin"/> : null} 
                Generate Termly Transport Invoices
            </Button>
        </form>
      </Form>
    );
}

function TermlyCanteenForm({ setOpen, classes, students, schoolId, onRecordsAdded, defaultAcademicYear, defaultTerm, termChoice }: { setOpen: (open: boolean) => void; classes: Class[], students: Student[], schoolId: string, onRecordsAdded: () => void, defaultAcademicYear?: string, defaultTerm?: string, termChoice?: BillingTermChoice | null }) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();
    const [isSubmitting, setIsSubmitting] = useState(false);

    const termlyCanteenSchema = z.object({
      academicYear: z.string().min(1, "Academic Year is required"),
      term: z.string().min(1, "Term is required"),
      targetType: z.enum(['all', 'class']),
      targetId: z.string().optional(),
      dueDate: z.date({ required_error: "Due Date is required" }),
      rateModel: z.enum(['settings', 'flat']),
      flatAmount: z.coerce.number().optional()
    }).refine(data => data.targetType === 'all' || !!data.targetId, {
      message: "Target Selection is required",
      path: ["targetId"]
    }).refine(data => data.rateModel === 'settings' || (data.flatAmount !== undefined && data.flatAmount > 0), {
      message: "Flat amount override must be greater than 0",
      path: ["flatAmount"]
    });

    const form = useForm<z.infer<typeof termlyCanteenSchema>>({ 
      resolver: zodResolver(termlyCanteenSchema), 
      defaultValues: { 
        ...billingFormDefaults(termChoice, normalizeAcademicYear(defaultAcademicYear) || getDefaultAcademicYear(), defaultTerm || 'Term 1'),
        targetType: 'all',
        targetId: '',
        rateModel: 'settings',
        flatAmount: 0
      } 
    });

    const targetType = form.watch('targetType');
    const rateModel = form.watch('rateModel');

    async function onSubmit(values: z.infer<typeof termlyCanteenSchema>) {
      if (!firestore || !schoolId) return;
      setIsSubmitting(true);
      // Everyone in the selected group is considered; the shared planner bills only students on a termly plan
      // (own setting or an approved arrangement) who are not yet billed for this term and have a valid rate.
      let targets = students;
      if (values.targetType === 'class' && values.targetId) {
        targets = targets.filter(s => s.classId === values.targetId);
      }
      try {
        const cSnap = await getDoc(doc(firestore, 'schoolSettings', schoolId, 'rates', 'canteen'));
        const canteenSettings: any = cSnap.exists() ? cSnap.data() : null;
        const ratesFor = () => ({ canteen: canteenSettings });
        const stamp = makeTermStamp(values.academicYear, values.term);
        const effectiveDay = stamp && termChoice?.next.termId === stamp.termId && termChoice.reopenDate
          ? termChoice.reopenDate : schoolTodayDateStr();
        const res = await createTermlyServiceBills(firestore, {
          service: 'canteen', schoolId, students: targets, academicYear: values.academicYear, term: values.term,
          dueDate: values.dueDate, overrideAmount: values.rateModel === 'flat' ? (values.flatAmount || 0) : null,
          ratesFor, effectiveDay, createdBy: user?.uid,
        });
        if (res.created === 0) {
          toast({
            variant: 'destructive',
            title: 'No Invoices Created',
            description: res.skipped.length ? `Skipped: ${describeTermlySkips(res.skipped)}.` : 'No students match your selection.'
          });
          return;
        }
        toast({
          title: 'Success',
          description: `Billed ${res.created} students (GHS ${res.total.toFixed(2)}).${res.skipped.length ? ` Skipped: ${describeTermlySkips(res.skipped)}.` : ''}`
        });
        onRecordsAdded();
        setOpen(false);
      } catch (e: any) {
        console.error(e);
        toast({ variant: 'destructive', title: 'Error', description: e.message });
      } finally {
        setIsSubmitting(false);
      }
    }

    return (
      <Form {...form}>
        <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
            <BillForTermPicker choice={termChoice} form={form} />
            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="academicYear" 
                    render={({ field }) => (
                      <FormItem>
                          <FormLabel>Academic Year</FormLabel>
                          <FormControl><Input placeholder="e.g., 2025/2026" {...field} /></FormControl>
                          <FormMessage />
                      </FormItem>
                    )}
                />
                <FormField 
                    control={form.control} 
                    name="term" 
                    render={({ field }) => (
                      <FormItem>
                          <FormLabel>Term</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                              <SelectContent>
                                  {['Term 1', 'Term 2', 'Term 3'].map(t => <SelectItem key={t} value={t}>{t}</SelectItem>)}
                              </SelectContent>
                          </Select>
                          <FormMessage />
                      </FormItem>
                    )}
                />
            </div>

            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="targetType" 
                    render={({ field }) => (
                      <FormItem>
                          <FormLabel>Billing Target</FormLabel>
                          <Select onValueChange={(val) => { field.onChange(val); form.setValue('targetId', ''); }} value={field.value}>
                              <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                              <SelectContent>
                                  <SelectItem value="all">All Termly Subscribers</SelectItem>
                                  <SelectItem value="class">Specific Class</SelectItem>
                              </SelectContent>
                          </Select>
                          <FormMessage />
                      </FormItem>
                    )}
                />
                
                {targetType !== 'all' && (
                  <FormField 
                      control={form.control} 
                      name="targetId" 
                      render={({ field }) => (
                        <FormItem>
                            <FormLabel>Select Class</FormLabel>
                            <Select onValueChange={field.onChange} value={field.value}>
                                <FormControl><SelectTrigger><SelectValue placeholder="Choose..." /></SelectTrigger></FormControl>
                                <SelectContent>
                                    {classes?.map(c => c && <SelectItem key={c.id} value={c.id}>{c.name}</SelectItem>)}
                                </SelectContent>
                            </Select>
                            <FormMessage />
                        </FormItem>
                      )}
                  />
                )}
            </div>

            <div className="grid grid-cols-2 gap-4">
                <FormField 
                    control={form.control} 
                    name="rateModel" 
                    render={({ field }) => (
                      <FormItem>
                          <FormLabel>Rate Option</FormLabel>
                          <Select onValueChange={field.onChange} value={field.value}>
                              <FormControl><SelectTrigger><SelectValue /></SelectTrigger></FormControl>
                              <SelectContent>
                                  <SelectItem value="settings">Use Settings Termly Rates</SelectItem>
                                  <SelectItem value="flat">Flat Override Amount</SelectItem>
                              </SelectContent>
                          </Select>
                          <FormMessage />
                      </FormItem>
                    )}
                />

                {rateModel === 'flat' ? (
                  <FormField 
                      control={form.control} 
                      name="flatAmount" 
                      render={({ field }) => (
                        <FormItem>
                            <FormLabel>Flat Fee (GH₵)</FormLabel>
                            <FormControl><Input type="number" step="0.01" {...field} onChange={e => field.onChange(parseFloat(e.target.value) || 0)}/></FormControl>
                            <FormMessage />
                        </FormItem>
                      )}
                  />
                ) : (
                  <FormField 
                      control={form.control} 
                      name="dueDate" 
                      render={({ field }) => (
                        <FormItem className="flex flex-col justify-end">
                            <FormLabel className="mb-2">Invoice Due Date</FormLabel>
                            <Popover>
                                <PopoverTrigger asChild>
                                    <FormControl>
                                        <Button variant={'outline'} className={cn('pl-3 text-left font-normal', !field.value && 'text-muted-foreground')}>
                                            {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                                            <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                        </Button>
                                    </FormControl>
                                </PopoverTrigger>
                                <PopoverContent className="w-auto p-0" align="start">
                                    <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus/>
                                </PopoverContent>
                            </Popover>
                            <FormMessage />
                        </FormItem>
                      )}
                  />
                )}
            </div>

            {rateModel === 'flat' && (
              <FormField 
                  control={form.control} 
                  name="dueDate" 
                  render={({ field }) => (
                    <FormItem className="flex flex-col">
                        <FormLabel>Invoice Due Date</FormLabel>
                        <Popover>
                            <PopoverTrigger asChild>
                                <FormControl>
                                    <Button variant={'outline'} className={cn('pl-3 text-left font-normal', !field.value && 'text-muted-foreground')}>
                                        {field.value ? format(field.value, 'PPP') : <span>Pick a date</span>}
                                        <CalendarIcon className="ml-auto h-4 w-4 opacity-50" />
                                    </Button>
                                </FormControl>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar mode="single" selected={field.value} onSelect={field.onChange} initialFocus/>
                            </PopoverContent>
                        </Popover>
                        <FormMessage />
                    </FormItem>
                  )}
              />
            )}

            <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-lg">
                {isSubmitting ? <Loader2 className="mr-2 h-4 w-6 animate-spin"/> : null} 
                Generate Termly Canteen Invoices
            </Button>
        </form>
      </Form>
    );
}

function RecordPaymentDialog({ record, open, setOpen, onUpdate }: { record: FinancialRecord, open: boolean, setOpen: (open: boolean) => void, onUpdate: () => void }) {
    const firestore = useFirestore(); 
    const { user } = useUser(); 
    const { toast } = useToast(); 
    const [isSubmitting, setIsSubmitting] = useState(false); 
    const { schoolId } = useCurrentSchool();
    const balance = record.billedAmount - (record.amountPaid || 0) - (record.waiverAmount || 0);
    const form = useForm<z.infer<typeof recordPaymentSchema>>({ resolver: zodResolver(recordPaymentSchema), defaultValues: { method: 'Cash', amount: 0, notes: '', customDescription: '' } });
    
    useEffect(() => {
        if (record && open) {
            const newBalance = record.billedAmount - (record.amountPaid || 0) - (record.waiverAmount || 0);
            form.reset({ method: 'Cash', amount: newBalance > 0 ? parseFloat(newBalance.toFixed(2)) : 0, notes: '', customDescription: '' });
        }
    }, [record, open, form]);

    async function onSubmit(values: z.infer<typeof recordPaymentSchema>) {
        if (!firestore || !user || !record.id || !schoolId) return;
        setIsSubmitting(true);
        try {
            // Retrieve open till session for the accountant if one exists
            const tillQuery = query(collection(firestore, 'tills'), where('accountantId', '==', user.uid), where('status', '==', 'Open'), where('schoolId', '==', schoolId));
            const tillSnap = await getDocs(tillQuery);
            const activeTill = !tillSnap.empty ? tillSnap.docs[0] : null;

            if (values.method === 'Cash') {
                if (!activeTill) {
                    throw new Error("You must have an OPEN TILL to accept cash.");
                }
                const activeTillData = activeTill.data();
                if (activeTillData?.directorApproval?.rejectionReason) {
                    throw new Error(`Your active cash till was rejected by the Director: "${activeTillData.directorApproval.rejectionReason}". You must resolve this discrepancy and re-submit the till report first.`);
                }
                const dateOpened = activeTillData?.dateOpened?.toDate();
                if (dateOpened) {
                    const todayMidnight = new Date();
                    todayMidnight.setHours(0, 0, 0, 0);
                    if (dateOpened < todayMidnight) {
                        throw new Error("Your active cash till was opened on a previous day. You must submit that till's report first on the Cash Till page before starting today's work.");
                    }
                }
            }

            const receiptId = await generateNextReceiptId(firestore, schoolId);
            const paymentDescription = values.customDescription?.trim() || record.description || 'School Fees Payment';
            
            const paymentData = { 
                id: receiptId,
                amount: values.amount, 
                method: values.method, 
                notes: values.notes || '', 
                paidAt: serverTimestamp(), 
                processedById: user.uid, 
                processedByName: user.displayName || user.email, 
                studentId: record.studentId, 
                description: paymentDescription, 
                schoolId: schoolId,
                tillId: activeTill ? activeTill.id : ''
            };
            const recordRef = doc(firestore, 'financialRecords', record.id);
            let updatedAmountPaid = (record.amountPaid || 0) + values.amount;

            // If the payment exceeds this bill's balance, gather the student's other unpaid bills so the
            // surplus is applied to them instead of sitting as a hidden credit on this one bill.
            const currentBalance = record.billedAmount - (record.amountPaid || 0) - (record.waiverAmount || 0);
            let allocationCandidates: any[] = [];
            if (values.amount - Math.max(0, currentBalance) > 0.009) {
                // All of the student's ids: some older bills (often daily canteen charges) use the admission number.
                let owner: any = null;
                try {
                    const byId = await getDoc(doc(firestore, 'students', record.studentId));
                    if (byId.exists()) owner = { id: byId.id, ...byId.data() };
                    else {
                        const byUid = await getDocs(query(collection(firestore, 'students'), where('schoolId', '==', schoolId), where('uid', '==', record.studentId), limit(1)));
                        if (!byUid.empty) owner = { id: byUid.docs[0].id, ...byUid.docs[0].data() };
                    }
                } catch { /* resolved below, or no allocation */ }
                // BILL-17: the surplus may go only to bills verified to be this same student's. A bill filed under a
                // legacy number is linked to a student only if that number identifies exactly one student.
                const finder = clientStudentFinder(firestore, schoolId);
                if (!owner && record.studentId) {
                    try {
                        const hits = new Set<string>();
                        for (const field of ['studentId', 'admissionNumber', 'admissionNo'] as const) (await finder(field, String(record.studentId))).forEach(o => hits.add(o));
                        if (hits.size === 1) {
                            const only = await getDoc(doc(firestore, 'students', Array.from(hits)[0]));
                            if (only.exists()) owner = { id: only.id, ...only.data() };
                        }
                    } catch { /* unresolved: no allocation to other bills */ }
                }
                const keys = owner ? await verifiedFinancialKeys(owner, finder) : [];
                const studentRecs = keys.length ? await fetchStudentRecords(firestore, schoolId, keys) : [];
                allocationCandidates = orderAllocationTargets(studentRecs, record).slice(0, 12); // one save may pay at most ~12 other bills (security-rule check limit); any rest stays as credit
            }
            const allocatedTo: { description: string; portion: number }[] = [];
            let leftoverCredit = 0;
            
            await runTransaction(firestore, async (transaction) => {
                const freshRecordDoc = await transaction.get(recordRef);
                if (!freshRecordDoc.exists) {
                    throw new Error("Financial record not found.");
                }
                const freshData: any = { id: record.id, ...freshRecordDoc.data() };
                const candidateRefs = allocationCandidates.map(c => doc(firestore, 'financialRecords', c.id));
                const candidateSnaps = await Promise.all(candidateRefs.map(r => transaction.get(r)));
                const candidatesFresh = candidateSnaps.filter(s => s.exists()).map(s => ({ id: s.id, ...(s.data() as any) }));

                const plan = planAllocation(values.amount, freshData, candidatesFresh);

                for (const { recordId, portion } of plan) {
                    const isSource = recordId === record.id;
                    const target: any = isSource ? freshData : candidatesFresh.find(c => c.id === recordId);
                    if (!target) continue;
                    const newAmountPaid = (Number(target.amountPaid) || 0) + portion;
                    const isFullyPaid = ((Number(target.billedAmount) || 0) - newAmountPaid - (Number(target.waiverAmount) || 0)) <= 0.001;
                    if (isSource) {
                        updatedAmountPaid = newAmountPaid;
                        leftoverCredit = Math.max(0, newAmountPaid + (Number(target.waiverAmount) || 0) - (Number(target.billedAmount) || 0)) - Math.max(0, (Number(target.amountPaid) || 0) + (Number(target.waiverAmount) || 0) - (Number(target.billedAmount) || 0));
                    }
                    else allocatedTo.push({ description: target.description || target.type || 'Bill', portion });

                    transaction.update(doc(firestore, 'financialRecords', recordId), { 
                        amountPaid: newAmountPaid, 
                        status: isFullyPaid ? 'Paid' : (target.status === 'Overdue' ? 'Overdue' : 'Unpaid'), 
                        lastPaymentDate: serverTimestamp(),
                        paymentNarration: paymentDescription,
                        // The security rules only let "amount paid" change together with the payment record named here.
                        lastPaymentId: receiptId,
                    });
                    // One payment doc per bill (same receipt number) so per-bill history & reversals stay accurate.
                    transaction.set(doc(firestore, 'financialRecords', recordId, 'payments', receiptId), {
                        ...paymentData,
                        amount: portion,
                        description: isSource ? paymentDescription : (target.description || paymentDescription),
                        receiptNo: receiptId,
                        receiptTotal: values.amount,
                        ...paymentTermFields(target),
                        ...(isSource ? {} : { allocatedFromRecordId: record.id, isAllocation: true }),
                    });
                }
                
                if (values.method === 'Cash' && activeTill) {
                    const tillTransRef = doc(collection(firestore, `tills/${activeTill.id}/transactions`));
                    transaction.set(tillTransRef, { amount: values.amount, studentName: record.studentName, timestamp: serverTimestamp(), type: 'Payment', description: `Cash: ${paymentDescription} (Receipt: ${receiptId})`, status: 'Completed', schoolId: schoolId });
                    transaction.update(doc(firestore, 'tills', activeTill.id), { currentBalance: increment(values.amount) });
                }
            });

            // Payment left money over with no bill to absorb it (e.g. prepaid the week): mark the student as
            // holding credit so the next daily canteen/transport bills are paid from it automatically.
            // One save pays at most 12 other bills; if extra is still left, keep spreading it onto the
            // pupil's remaining unpaid bills (in further saves) before holding it as credit.
            if (leftoverCredit > 0.009 && record.studentId) {
                try {
                    const res = await reallocateExistingOverpayments({ firestore, schoolId, studentKeys: [record.studentId], performedBy: user.displayName || user.email || 'Accountant' });
                    leftoverCredit = Math.max(0, Math.min(leftoverCredit, res.remainingCredit));
                } catch (spreadErr) {
                    console.warn('Could not spread the rest of the payment:', spreadErr);
                }
            }
            if (leftoverCredit > 0.009 && record.studentId) {
                try {
                    await updateDoc(doc(firestore, 'students', record.studentId), {
                        hasAccountCredit: true,
                        accountCreditBalance: increment(Math.round(leftoverCredit * 100) / 100),
                    });
                } catch (markErr) {
                    console.warn('Could not mark student credit:', markErr);
                }
            }

            // Send DM and SMS payment notification to parent(s) asynchronously
            const targetStudentId = record.studentId || (record as any).studentDocId || (record as any).student_id;
            if (targetStudentId) {
                const idToken = await user.getIdToken();

                // Compute student's overall outstanding balance across all active financial records (Opening Balance, Current Bills, etc.)
                let overallRemainingBalance: number | undefined = undefined;
                try {
                    const sKeys = Array.from(new Set([
                        targetStudentId,
                        record.studentId,
                        (record as any).studentUid,
                        (record as any).uid
                    ].filter(Boolean)));
                    
                    const qAll = query(
                        collection(firestore, 'financialRecords'),
                        where('schoolId', '==', schoolId),
                        where('studentId', 'in', sKeys.slice(0, 10))
                    );
                    const allSnap = await getDocs(qAll);
                    if (!allSnap.empty) {
                        let totalB = 0;
                        let totalP = 0;
                        let totalW = 0;
                        allSnap.docs.forEach(docSnap => {
                            const r = docSnap.data();
                            if (r.status === 'Pending Reversal' || r.status === 'Void' || r.isArchived) return;
                            totalB += Number(r.billedAmount ?? r.amount ?? 0);
                            totalP += Number(r.amountPaid ?? 0);
                            totalW += Number(r.waiverAmount ?? 0);
                        });
                        const netBal = totalB - totalP - totalW;
                        overallRemainingBalance = netBal > 0.009 ? parseFloat(netBal.toFixed(2)) : 0;
                    }
                } catch (calcErr) {
                    console.warn("Could not query all student financial records for overall balance, falling back:", calcErr);
                }

                if (overallRemainingBalance === undefined) {
                    overallRemainingBalance = Math.max(0, record.billedAmount - (updatedAmountPaid || 0) - (record.waiverAmount || 0));
                }

                sendPaymentNotificationToParent({
                    firestore,
                    schoolId,
                    studentId: targetStudentId,
                    studentName: record.studentName || 'Student',
                    paymentAmount: values.amount,
                    feeType: paymentDescription,
                    receiptId,
                    paymentMethod: values.method,
                    senderUid: user.uid,
                    senderName: user.displayName || user.email || 'Staff',
                    senderRole: 'Accountant',
                    idToken,
                    remainingBalance: overallRemainingBalance
                }).catch(err => {
                    console.error("Failed to send parent payment notification:", err);
                });
            }

            const allocatedTotal = allocatedTo.reduce((s, a) => s + a.portion, 0);
            toast({
                title: 'Payment Logged',
                description: allocatedTotal > 0
                    ? `Receipt ${receiptId} generated. Surplus GH₵${allocatedTotal.toFixed(2)} applied to ${allocatedTo.length} other unpaid bill${allocatedTo.length === 1 ? '' : 's'}.`
                    : `Receipt ${receiptId} generated.`,
            });
            onUpdate(); setOpen(false);
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Payment Failed', description: e.message });
        } finally {
            setIsSubmitting(false);
        }
    }

    return (
        <Dialog open={open} onOpenChange={setOpen}>
            <DialogContent>
                <DialogHeader><DialogTitle>Record Payment</DialogTitle><DialogDescription>Paying for: {record.description}</DialogDescription></DialogHeader>
                <Form {...form}>
                    <form onSubmit={form.handleSubmit(onSubmit)} className="space-y-4">
                        <div className={`p-4 border rounded-lg text-center mb-4 ${balance <= 0 ? "bg-green-50 border-green-200" : "bg-indigo-50 border-indigo-100"}`}>
                            <p className="text-xs uppercase font-semibold text-slate-500">{balance <= 0 ? "Current Credit" : "Outstanding Balance"}</p>
                            <p className={`text-3xl font-bold ${balance <= 0 ? "text-green-700" : "text-indigo-900"}`}>GH₵{Math.abs(balance).toFixed(2)}</p>
                        </div>
                        <FormField control={form.control} name="amount" render={({ field }) => {
                          return (
                            <FormItem><FormLabel>{"Payment Amount (GH₵)"}</FormLabel><FormControl><Input type="number" step="0.01" {...field} onChange={e => field.onChange(parseFloat(e.target.value) || 0)}/></FormControl><FormMessage /></FormItem>
                          );
                        }}/>
                        <FormField control={form.control} name="method" render={({ field }) => {
                          return (
                            <FormItem>
                                <FormLabel>Payment Method</FormLabel>
                                <Select onValueChange={field.onChange} defaultValue={field.value}>
                                    <FormControl><SelectTrigger><SelectValue/></SelectTrigger></FormControl>
                                    <SelectContent>
                                        {['Cash', 'Card', 'Bank Transfer', 'Mobile Money', 'Other'].map(m => <SelectItem key={m} value={m}>{m}</SelectItem>)}
                                    </SelectContent>
                                </Select>
                                <FormMessage />
                            </FormItem>
                          );
                        }}/>
                        <FormField control={form.control} name="customDescription" render={({ field }) => {
                          return (
                            <FormItem>
                                <FormLabel>Custom Narration (Optional)</FormLabel>
                                <FormControl><Input placeholder={`Default: ${record.description}`} {...field}/></FormControl>
                                <FormDescription className="text-[10px] text-slate-500">
                                    Leave blank to use the standard narration: "{record.description}".
                                </FormDescription>
                                <FormMessage />
                            </FormItem>
                          );
                        }}/>
                        <FormField control={form.control} name="notes" render={({ field }) => {
                          return (
                            <FormItem>
                                <FormLabel>Reference / Notes (Optional)</FormLabel>
                                <FormControl><Textarea placeholder="Ref or notes..." {...field}/></FormControl>
                                <FormMessage />
                            </FormItem>
                          );
                        }}/>
                        <Button type="submit" disabled={isSubmitting} className="w-full h-12 text-lg">{isSubmitting && <Loader2 className="mr-2 h-4 w-4 animate-spin" />} Confirm Payment</Button>
                    </form>
                </Form>
            </DialogContent>
        </Dialog>
    );
}

function PaymentHistory({ record }: { record: FinancialRecord }) {
    const firestore = useFirestore();
    const paymentsQuery = useMemoFirebase(() =>
        (firestore && record?.id) ? 
        query(
            collection(firestore, 'financialRecords', record.id, 'payments'), 
            orderBy('paidAt', 'desc')
        ) : null,
        [firestore, record?.id]
    );
    const { data: payments, isLoading } = useCollection<PaymentTransaction>(paymentsQuery);

    if (isLoading) return <div className="p-4 text-xs animate-pulse">Loading history...</div>;
    
    if ((!payments || payments.length === 0) && (record.amountPaid || 0) > 0) {
        return (
            <div className="p-4 bg-blue-50 border border-blue-100 rounded-md m-2 flex justify-between items-center">
                <div>
                    <p className="text-xs font-semibold text-blue-800">Legacy Payment Found</p>
                    <p className="text-[10px] text-blue-600">This payment was recorded before the detailed tracking update.</p>
                </div>
                <GenerateReceipt 
                    transaction={record} 
                    payment={{
                        id: 'legacy-' + record.id,
                        amount: record.amountPaid,
                        method: 'Recorded Payment',
                        paidAt: record.lastPaymentDate || record.createdAt,
                        notes: 'Legacy record',
                        description: (record as any).paymentNarration || record.description
                    } as any} 
                    variant="full" 
                />
            </div>
        );
    }

    if (!payments || payments.length === 0) {
        return (
            <div className="p-4 bg-slate-50 border border-dashed rounded-md m-2">
                <p className="text-xs text-muted-foreground italic text-center">
                    No payment transactions recorded for this charge.
                </p>
            </div>
        );
    }

    return (
        <div className="p-4 space-y-2">
            {payments.map(p => (
                <div key={p.id} className="flex justify-between items-center text-xs bg-white p-2 border rounded">
                    <span>{p.id}: GH₵{p.amount.toFixed(2)} ({p.method}) - {p.paidAt?.toDate ? format(p.paidAt.toDate(), 'dd MMM yy') : ''}</span>
                    <GenerateReceipt transaction={record} payment={p} variant="icon" />
                </div>
            ))}
        </div>
    );
}

function StudentLedgerDetail({ 
    student, 
    records, 
    cachedRecords,
    globalDateRange, 
    onRecordPayment, 
    onApplyWaiver, 
    onEditRecord, 
    onReverseTransaction,
    onRecordsLoaded,
    onLoadingChange,
    effectiveAcademicYear,
    viewTermId = null
}: { 
    student: Student; 
    records?: FinancialRecord[] | null; 
    cachedRecords?: FinancialRecord[];
    globalDateRange?: DateRange; 
    onRecordPayment: (record: FinancialRecord) => void; 
    onApplyWaiver: (record: FinancialRecord) => void; 
    onEditRecord: (record: FinancialRecord) => void; 
    onReverseTransaction: (record: FinancialRecord) => void; 
    onRecordsLoaded?: (studentKey: string, records: FinancialRecord[]) => void;
    onLoadingChange?: (loading: boolean) => void;
    effectiveAcademicYear?: string;
    /** null = current open ledger; a term id = that closed term, read-only. */
    viewTermId?: string | null;
}) {
    const isClosedTermView = Boolean(viewTermId);
    const firestore = useFirestore();
    const { user } = useUser();
    const { schoolId } = useCurrentSchool();
    const { toast } = useToast();
    const [isBilling, setIsBilling] = useState(false);
    const [dateRange, setDateRange] = useState<DateRange | undefined>(globalDateRange || { from: startOfMonth(new Date()), to: endOfDay(new Date()) });
    const [openRowId, setOpenRowId] = useState<string | null>(null);
    const [studentArchiveRecords, setStudentArchiveRecords] = useState<FinancialRecord[] | null>(cachedRecords || null);
    const [isLoadingArchive, setIsLoadingArchive] = useState(false);

    useEffect(() => {
        if (globalDateRange) {
            setDateRange(globalDateRange);
        }
    }, [globalDateRange]);

    useEffect(() => {
        if (cachedRecords && cachedRecords.length > 0) {
            setStudentArchiveRecords(cachedRecords);
        }
    }, [cachedRecords]);

    const handleLoadStudentArchive = async () => {
        if (!firestore || !schoolId || !student) return;
        setIsLoadingArchive(true);
        if (onLoadingChange) onLoadingChange(true);
        try {
            const sKeys = [student.id, student.uid, student.studentId, (student as any).admissionNo, (student as any).admissionNumber].filter(Boolean);
            const docsMap = new Map<string, FinancialRecord>();
            for (const k of sKeys) {
                const q = query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId), where('studentId', '==', k));
                const snap = await getDocs(q);
                snap.docs.forEach(d => docsMap.set(d.id, { id: d.id, ...d.data() } as FinancialRecord));
            }
            const fetched = Array.from(docsMap.values());
            setStudentArchiveRecords(fetched);
            const sKey = student.uid || student.id || student.studentId || '';
            if (sKey && onRecordsLoaded) {
                onRecordsLoaded(sKey, fetched);
            }
            toast({ title: 'Student Ledger Loaded', description: `Retrieved ${fetched.length} records for ${student.firstName || (student as any).name || 'student'}.` });
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: 'Archive Load Error', description: e.message });
        } finally {
            setIsLoadingArchive(false);
            if (onLoadingChange) onLoadingChange(false);
        }
    };

    // Auto-fetch student ledger on mount if not already loaded from whole-school records or cache
    useEffect(() => {
        const hasExisting = (records && records.length > 0) || (cachedRecords && cachedRecords.length > 0) || (studentArchiveRecords && studentArchiveRecords.length > 0);
        if (!hasExisting && !isLoadingArchive && firestore && schoolId && student) {
            handleLoadStudentArchive();
        }
    }, [student, schoolId, firestore]);
    
    // BILL-17: only records attributed to THIS student (a number shared with another student is not used).
    const identityIndex = useFinancialIdentity();
    const effectiveRecords = useMemo(() => {
        const map = new Map<string, FinancialRecord>();
        [...(records || []), ...(studentArchiveRecords || [])].forEach(r => r && map.set(r.id, r));
        return ownRecords(student as any, Array.from(map.values()), identityIndex, schoolId).filter(r => isVisibleInLedger(r, viewTermId));
    }, [student, records, studentArchiveRecords, viewTermId, identityIndex, schoolId]);
    const unresolvedForStudent = useMemo(() => {
        const map = new Map<string, FinancialRecord>();
        [...(records || []), ...(studentArchiveRecords || [])].forEach(r => r && map.set(r.id, r));
        return unresolvedFor(student as any, Array.from(map.values()), identityIndex).filter(r => (r as any).isArchived !== true);
    }, [student, records, studentArchiveRecords, identityIndex]);

    // Ledger date for a bill = its due date (what the filter button advertises), falling back to creation date.
    const getLedgerDate = (rec: FinancialRecord): Date | null => {
        const raw: any = rec.dueDate || rec.createdAt;
        if (!raw) return null;
        if (typeof raw.toDate === 'function') return raw.toDate();
        if (typeof raw.seconds === 'number') return new Date(raw.seconds * 1000);
        const d = new Date(raw);
        return isNaN(d.getTime()) ? null : d;
    };
    const ledgerSortKey = (rec: FinancialRecord) => getLedgerDate(rec)?.getTime() || 0;

    const filteredRecords = useMemo(() => {
        if (!effectiveRecords) return [];
        if (!dateRange || !dateRange.from) return [...effectiveRecords].sort((a,b) => ledgerSortKey(b) - ledgerSortKey(a));
        const fromDate = startOfDay(dateRange.from);
        const toDate = dateRange.to ? endOfDay(dateRange.to) : endOfDay(dateRange.from);
        return effectiveRecords.filter(rec => { 
            const recDate = getLedgerDate(rec);
            // Undated legacy records can't be placed in a period — keep them visible so nothing is hidden.
            if (!recDate) return true;
            return recDate >= fromDate && recDate <= toDate; 
        }).sort((a,b) => ledgerSortKey(b) - ledgerSortKey(a));
    }, [effectiveRecords, dateRange]);

    const overallSummary = useMemo(() => {
        const activeRecords = effectiveRecords.filter(r => r.status !== 'Pending Reversal');
        const totalBilled = activeRecords.reduce((acc, r) => acc + (Number(r.billedAmount) || 0), 0);
        const totalPaid = activeRecords.reduce((acc, r) => acc + (Number(r.amountPaid) || 0) + (Number(r.waiverAmount) || 0), 0);
        return { totalBilled, totalPaid, balance: totalBilled - totalPaid };
    }, [effectiveRecords]);

    // 4-Part Breakdown for the selected period:
    //   Balance B/F (prior years, arrears, and anything due before the period)
    // + Billed in period - Paid/waived against those bills = Net Outstanding at period end.
    // Bills due AFTER the period are reported separately so the boxes always reconcile to Total Balance.
    const detailedLedgerKPIs = useMemo(() => {
        const activeRecords = effectiveRecords.filter(r => r.status !== 'Pending Reversal');
        const fromDate = dateRange?.from ? startOfDay(dateRange.from) : null;
        const toDate = dateRange?.from ? (dateRange.to ? endOfDay(dateRange.to) : endOfDay(dateRange.from)) : null;
        
        let balanceBroughtForward = 0;
        let currentPeriodBilled = 0;
        let currentPeriodPaid = 0;
        let billedAfterPeriod = 0;

        activeRecords.forEach(r => {
            const isPastDebt = (
                (r as any).isOpeningBalance === true ||
                r.category === 'Arrears' ||
                (r.title || '').toLowerCase().includes('arrears') ||
                (r.type === 'Other' && (r.description || '').toLowerCase().includes('opening balance')) ||
                (r.type === 'Other' && (r.description || '').toLowerCase().includes('arrears')) ||
                // Prior-year bills are always brought forward (paid ones contribute 0, credits reduce B/F).
                (effectiveAcademicYear && r.academicYear && isPriorAcademicYear(r.academicYear, effectiveAcademicYear))
            );

            const billed = Number(r.billedAmount) || 0;
            const paid = (Number(r.amountPaid) || 0) + (Number(r.waiverAmount) || 0);
            const recDate = getLedgerDate(r);

            if (isPastDebt || (fromDate && recDate && recDate < fromDate)) {
                balanceBroughtForward += (billed - paid);
            } else if (toDate && recDate && recDate > toDate) {
                billedAfterPeriod += (billed - paid);
            } else {
                currentPeriodBilled += billed;
                currentPeriodPaid += paid;
            }
        });

        const netOutstanding = balanceBroughtForward + currentPeriodBilled - currentPeriodPaid;

        return {
            balanceBroughtForward,
            currentPeriodBilled,
            currentPeriodPaid,
            netOutstanding,
            billedAfterPeriod,
        };
    }, [effectiveRecords, effectiveAcademicYear, dateRange]);

    // Bills carrying more payment than they were billed for, while other bills are still unpaid.
    const overpaymentRepair = useMemo(() => {
        const active = effectiveRecords.filter(r => r.status !== 'Pending Reversal' && !(r as any).isArchived);
        const surplus = active.reduce((s, r) => { const b = recordBalance(r); return b < -0.009 ? s - b : s; }, 0);
        const unpaid = active.reduce((s, r) => { const b = recordBalance(r); return b > 0.009 ? s + b : s; }, 0);
        return { surplus, unpaid, applicable: Math.min(surplus, unpaid) };
    }, [effectiveRecords]);
    const [isReallocating, setIsReallocating] = useState(false);

    const handleReallocateOverpayments = async () => {
        if (!firestore || !schoolId || !student || isReallocating) return;
        const amt = overpaymentRepair.applicable.toFixed(2);
        if (!window.confirm(overpaymentRepair.applicable > 0.009
            ? `Apply GH₵${amt} of surplus payments to this student's unpaid bills, and hold any remainder as credit for upcoming bills?\n\nSame fee type is settled first, then the oldest bills. Total balance does not change — only which bills show as paid.`
            : `Hold GH₵${overpaymentRepair.surplus.toFixed(2)} as credit? It will be applied automatically as new daily bills are created.`)) return;
        setIsReallocating(true);
        try {
            const keys = await verifiedFinancialKeys(student as any, clientStudentFinder(firestore, schoolId)); // BILL-17
            const res = await reallocateExistingOverpayments({ firestore, schoolId, studentKeys: keys, performedBy: user?.displayName || user?.email || 'Staff' });
            await setStudentCreditMarker(firestore, student.id || student.uid, res.remainingCredit);
            toast({
                title: 'Overpayments Applied',
                description: `${res.moved > 0 ? `GH₵${res.moved.toFixed(2)} moved onto unpaid bills. ` : ''}${res.remainingCredit > 0.009 ? `GH₵${res.remainingCredit.toFixed(2)} held as credit for upcoming bills.` : res.moved > 0 ? '' : 'Nothing to reallocate.'}`,
            });
            await handleLoadStudentArchive();
        } catch (e: any) {
            console.error(e);
            toast({ variant: 'destructive', title: 'Reallocation Failed', description: e.message });
        } finally {
            setIsReallocating(false);
        }
    };

    const handleManualServiceBill = async () => {
        if (!firestore || !schoolId || isBilling) return;
        setIsBilling(true);
        try {
            // Same path as attendance (rates, arrangements, calendar, fixed-term cover). The single-student
            // helper called here before had no rates and always billed GHS 0.
            const result = await billMultipleStudents(firestore, [student], schoolTodayLocalDate(), schoolId);
            if (result.failed > 0) throw new Error(result.errors.join('; ') || 'Billing failed');
            toast({
                title: result.totalBilled > 0 ? "Billed" : "Nothing to bill",
                description: result.totalBilled > 0
                    ? `Billed GHS ${result.totalBilled.toFixed(2)} for today's services.`
                    : 'Already billed today, or no daily service applies today (termly plan, exemption, non-school day, pause or no rate).',
            });
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Billing Failed", description: e.message });
        } finally {
            setIsBilling(false);
        }
    };

    const getStatusVariant = (status: FinancialRecord['status']) => {
        switch (status) { case 'Paid': return 'default'; case 'Unpaid': return 'secondary'; case 'Overdue': return 'destructive'; case 'Pending Reversal': return 'secondary'; case 'Rejected Reversal': return 'destructive'; default: return 'outline'; }
    };

    return (
      <div className="space-y-4">
          <div className="flex flex-col sm:flex-row justify-between sm:items-center gap-4">
              <Popover>
                  <PopoverTrigger asChild>
                      <Button variant={"outline"} className={cn("w-full sm:w-[300px] justify-start text-left font-normal", !dateRange && "text-muted-foreground")}>
                          <CalendarIcon className="mr-2 h-4 w-4" />
                          {dateRange?.from ? (dateRange.to ? (<>{format(dateRange.from, "LLL dd, y")} - {format(dateRange.to, "LLL dd, y")}</>) : (format(dateRange.from, "LLL dd, y"))) : (<span>Filter by Due Date</span>)}
                      </Button>
                  </PopoverTrigger>
                  <PopoverContent className="w-auto p-0" align="start">
                      <Calendar initialFocus mode="range" defaultMonth={dateRange?.from} selected={dateRange} onSelect={setDateRange} numberOfMonths={2} />
                  </PopoverContent>
              </Popover>
              <div className="flex gap-2 flex-wrap items-center">
                {!studentArchiveRecords ? (
                  <Button 
                    variant="outline" 
                    size="sm" 
                    onClick={handleLoadStudentArchive} 
                    disabled={isLoadingArchive} 
                    className="text-xs text-blue-700 bg-blue-50/50 border-blue-200 hover:bg-blue-100"
                  >
                      {isLoadingArchive ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5"/> : <Clock className="h-3.5 w-3.5 mr-1.5"/>}
                      Load Complete Archive
                  </Button>
                ) : (
                  <Badge variant="outline" className="text-[10px] bg-blue-50 text-blue-800 border-blue-200">
                    Full Archive ({studentArchiveRecords.length} records)
                  </Badge>
                )}
                {!isClosedTermView && (
                <Button variant="secondary" size="sm" onClick={handleManualServiceBill} disabled={isBilling} className="bg-orange-50 text-orange-700 border-orange-200">
                    {isBilling ? <Loader2 className="h-4 w-4 animate-spin mr-2"/> : <Utensils className="h-4 w-4 mr-2"/>}
                    Bill Today's Services
                </Button>
                )}
                {isClosedTermView && (
                  <Badge variant="outline" className="text-[10px] bg-slate-100 text-slate-700 border-slate-300">
                    Closed term · read-only
                  </Badge>
                )}
                {student && (<GenerateStatement student={student} records={filteredRecords} allRecords={effectiveRecords} dateRange={dateRange} summary={overallSummary} />)}
                {student && !isClosedTermView && (<TermBillDialog student={student} records={effectiveRecords}
                    incomplete={unresolvedForStudent.length ? { count: unresolvedForStudent.length, amount: unresolvedForStudent.reduce((t, r) => t + (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0), 0) } : null} />)}
                {unresolvedForStudent.length > 0 && (
                    <p data-testid="ledger-unresolved" className="w-full text-xs text-amber-800 bg-amber-50 border border-amber-200 rounded-lg px-3 py-2">
                        {unresolvedForStudent.length} record(s) filed under a number this student shares with another student are not included in this balance. Correct the student identifier on those bills.
                    </p>
                )}
                {student && schoolId && !isClosedTermView && (<ServiceArrangementsDialog student={student} schoolId={schoolId} />)}
              </div>
          </div>

          {/* Precision 4-Part Ledger Breakdown Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3 p-3 bg-slate-50/80 border border-slate-200/80 rounded-xl">
              <div className="p-3 bg-white border border-amber-100 rounded-lg shadow-2xs">
                  <p className="text-[11px] font-semibold text-amber-800 uppercase tracking-wider">{dateRange?.from ? 'Balance B/F' : 'Arrears Brought Fwd'}</p>
                  <p className="text-base sm:text-lg font-black text-amber-600 mt-1">
                      GH₵ {Math.abs(detailedLedgerKPIs.balanceBroughtForward).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{detailedLedgerKPIs.balanceBroughtForward < -0.009 ? ' (CR)' : ''}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">{dateRange?.from ? `Prior years + due before ${format(dateRange.from, 'dd MMM yy')}` : 'Prior years / opening arrears'}</p>
              </div>
              <div className="p-3 bg-white border border-blue-100 rounded-lg shadow-2xs">
                  <p className="text-[11px] font-semibold text-blue-800 uppercase tracking-wider">{dateRange?.from ? 'Billed This Period' : 'Current Year Billed'}</p>
                  <p className="text-base sm:text-lg font-black text-blue-600 mt-1">
                      GH₵ {detailedLedgerKPIs.currentPeriodBilled.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">{dateRange?.from ? `${format(dateRange.from, 'dd MMM')} – ${format(dateRange.to || dateRange.from, 'dd MMM yy')}` : `${effectiveAcademicYear || 'Current Year'} fees`}</p>
              </div>
              <div className="p-3 bg-white border border-emerald-100 rounded-lg shadow-2xs">
                  <p className="text-[11px] font-semibold text-emerald-800 uppercase tracking-wider">{dateRange?.from ? 'Paid On These Bills' : 'Current Year Paid'}</p>
                  <p className="text-base sm:text-lg font-black text-emerald-600 mt-1">
                      GH₵ {detailedLedgerKPIs.currentPeriodPaid.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">Collections + waivers</p>
              </div>
              <div className={cn(
                  "p-3 bg-white border rounded-lg shadow-2xs",
                  detailedLedgerKPIs.netOutstanding > 0 ? "border-rose-200 bg-rose-50/20" : "border-emerald-100"
              )}>
                  <p className={cn("text-[11px] font-semibold uppercase tracking-wider", detailedLedgerKPIs.netOutstanding > 0 ? "text-rose-800" : "text-emerald-800")}>
                      {dateRange?.from ? 'Outstanding at Period End' : 'Net Outstanding Due'}
                  </p>
                  <p className={cn("text-base sm:text-lg font-black mt-1", detailedLedgerKPIs.netOutstanding > 0 ? "text-rose-600" : "text-emerald-600")}>
                      GH₵ {Math.abs(detailedLedgerKPIs.netOutstanding).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}{detailedLedgerKPIs.netOutstanding < -0.009 ? ' (CR)' : ''}
                  </p>
                  <p className="text-[10px] text-slate-400 mt-0.5">
                      {Math.abs(detailedLedgerKPIs.billedAfterPeriod) > 0.009
                          ? `+ GH₵${detailedLedgerKPIs.billedAfterPeriod.toFixed(2)} due after period = GH₵${(detailedLedgerKPIs.netOutstanding + detailedLedgerKPIs.billedAfterPeriod).toFixed(2)} total`
                          : detailedLedgerKPIs.netOutstanding > 0 ? 'Actionable balance' : detailedLedgerKPIs.netOutstanding < -0.009 ? 'Credit on account' : 'Fully settled'}
                  </p>
              </div>
          </div>

          {(overpaymentRepair.applicable > 0.009 || (overpaymentRepair.surplus > 0.009 && !(student as any)?.hasAccountCredit)) && (
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3 p-3 bg-amber-50 border border-amber-200 rounded-xl text-xs text-amber-900">
                  <div className="flex items-start gap-2">
                      <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
                      <span>
                          <strong>GH₵{overpaymentRepair.surplus.toFixed(2)}</strong> has been paid in excess on some bills.
                          {overpaymentRepair.applicable > 0.009
                              ? ` Applying it will settle GH₵${overpaymentRepair.applicable.toFixed(2)} of unpaid bills`
                              : ' There are no unpaid bills right now'}
                          {overpaymentRepair.surplus - overpaymentRepair.applicable > 0.009 ? ` and hold GH₵${(overpaymentRepair.surplus - overpaymentRepair.applicable).toFixed(2)} as credit for upcoming daily bills` : ''}. The total balance stays the same.
                      </span>
                  </div>
                  <Button
                      id="apply-overpayments-btn"
                      size="sm"
                      variant="outline"
                      onClick={handleReallocateOverpayments}
                      disabled={isReallocating}
                      className="h-8 text-xs font-semibold bg-white border-amber-300 text-amber-900 hover:bg-amber-100 shrink-0"
                  >
                      {isReallocating ? <Loader2 className="h-3.5 w-3.5 animate-spin mr-1.5" /> : <ArrowRightLeft className="h-3.5 w-3.5 mr-1.5" />}
                      {overpaymentRepair.applicable > 0.009 ? 'Apply Overpayments to Unpaid Bills' : 'Hold Credit for Upcoming Bills'}
                  </Button>
              </div>
          )}

          <div className="overflow-x-auto w-full border rounded-md bg-white">
              <Table>
                  <TableHeader>
                      <TableRow>
                          <TableHead>Date & Description</TableHead>
                          <TableHead className="text-right">Billed</TableHead>
                          <TableHead className="text-right">Paid</TableHead>
                          <TableHead>Due Date</TableHead>
                          <TableHead>Status</TableHead>
                          <TableHead className="text-right w-[200px]">Actions</TableHead>
                      </TableRow>
                  </TableHeader>
                  <TableBody>
                      {isLoadingArchive && filteredRecords.length === 0 ? (
                          <TableRow>
                              <TableCell colSpan={6} className="h-28 text-center">
                                  <div className="flex flex-col items-center justify-center space-y-2">
                                      <Loader2 className="h-5 w-5 animate-spin text-indigo-600" />
                                      <p className="text-xs text-slate-500 font-medium">Fetching complete student ledger & computing balance...</p>
                                  </div>
                              </TableCell>
                          </TableRow>
                      ) : filteredRecords.length === 0 ? (
                          <TableRow>
                              <TableCell colSpan={6} className="h-24 text-center text-xs text-slate-400">
                                  No billing or transaction records found for this student.
                              </TableCell>
                          </TableRow>
                      ) : (
                          filteredRecords.map(rec => {
                          const balance = (Number(rec.billedAmount) || 0) - (Number(rec.amountPaid) || 0) - (Number(rec.waiverAmount) || 0);
                          return (
                              <React.Fragment key={rec.id}>
                                  <TableRow>
                                      <TableCell>
                                          <p className="text-[10px] text-muted-foreground">{rec.createdAt?.toDate ? format(rec.createdAt.toDate(), 'dd MMM yy') : 'Pending...'}</p>
                                          <span className="font-medium">{rec.description}</span>
                                          <p className="text-[10px] uppercase font-bold text-slate-400">{rec.type}</p>
                                      </TableCell>
                                      <TableCell className={`text-right font-mono ${rec.billedAmount < 0 ? 'text-green-600' : ''}`}>GH₵{rec.billedAmount.toFixed(2)}</TableCell>
                                      <TableCell className="text-right font-mono text-green-600">GH₵{(rec.amountPaid || 0).toFixed(2)}</TableCell>
                                      <TableCell className="text-xs">{rec.dueDate?.toDate ? format(rec.dueDate.toDate(), 'PPP') : 'N/A'}</TableCell>
                                      <TableCell>
                                          <span className={cn(
                                              "px-2 py-0.5 rounded text-[10px] font-bold border uppercase tracking-wider",
                                              rec.status === 'Paid' ? "bg-emerald-50 text-emerald-700 border-emerald-250" :
                                              rec.status === 'Unpaid' ? "bg-slate-50 text-slate-655 border-slate-200" :
                                              rec.status === 'Overdue' ? "bg-rose-50 text-rose-700 border-rose-200" :
                                              rec.status === 'Pending Reversal' ? "bg-amber-50 text-amber-700 border-amber-200 animate-pulse" :
                                              "bg-slate-100 text-slate-500 border-slate-200"
                                          )}>
                                              {rec.status}
                                          </span>
                                      </TableCell>
                                      <TableCell>
                                          <div className="flex gap-1 justify-end">
                                              <Button variant="ghost" size="icon" onClick={() => setOpenRowId(openRowId === rec.id ? null : rec.id)}><ChevronsUpDown className="h-4 w-4 text-slate-500"/></Button>
                                              <DropdownMenu>
                                                  <DropdownMenuTrigger asChild><Button variant="ghost" size="icon"><MoreVertical className="h-4 w-4"/></Button></DropdownMenuTrigger>
                                                  <DropdownMenuContent>
                                                      {/* Archived (closed-term) records are read-only: their balance now lives on the Brought Forward record. */}
                                                      <DropdownMenuItem onClick={() => onRecordPayment(rec)} disabled={(rec as any).isArchived === true}><DollarSign className="mr-2 h-4 w-4"/> Record Payment</DropdownMenuItem>
                                                      <DropdownMenuItem onClick={() => onApplyWaiver(rec)} disabled={balance <= 0 || (rec as any).isArchived === true}><FileCog className="mr-2 h-4 w-4"/> Apply Waiver</DropdownMenuItem>
                                                      <DropdownMenuItem onClick={() => onEditRecord(rec)} disabled={(rec as any).isArchived === true}><Edit className="mr-2 h-4 w-4"/> Edit Record</DropdownMenuItem>
                                                      <DropdownMenuSeparator />
                                                      <DropdownMenuItem onClick={() => onReverseTransaction(rec)} disabled={(rec as any).isArchived === true} className="text-red-600"><RefreshCw className="mr-2 h-4 w-4"/> Request Reversal</DropdownMenuItem>
                                                      <DropdownMenuSeparator />
                                                      <Dialog>
                                                          <DialogTrigger asChild><DropdownMenuItem onSelect={(e) => e.preventDefault()}><Receipt className="mr-2 h-4 w-4"/> Print Full Receipt</DropdownMenuItem></DialogTrigger>
                                                          <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                                                              <DialogHeader><DialogTitle>Full Statement Receipt</DialogTitle><DialogDescription>Consolidated receipt for all payments made against this bill.</DialogDescription></DialogHeader>
                                                              <GenerateReceipt transaction={rec} payment={{ id: 'consolidated-' + rec.id, amount: rec.amountPaid, method: 'Total Recorded', paidAt: rec.lastPaymentDate || rec.createdAt, notes: 'Consolidated Receipt for ' + rec.description, description: (rec as any).paymentNarration || rec.description } as any} variant="full" />
                                                          </DialogContent>
                                                      </Dialog>
                                                      <DropdownMenuItem 
                                                          disabled={balance <= 0.01}
                                                          onClick={async () => {
                                                              // 1. Don't send a link that cannot work: online payment must be enabled for the school.
                                                              const check = await getPublicInvoiceDetails(rec.id);
                                                              if (!check.success) {
                                                                  return toast({ variant: 'destructive', title: "Payment link not available", description: check.error || 'Online payment is not set up for this school.' });
                                                              }
                                                              // 2. Find the parent by any of the student's ids (bills may use the uid or the record id).
                                                              const keys = Array.from(new Set([rec.studentId, student.id, student.uid, student.studentId].filter(Boolean))).slice(0, 10) as string[];
                                                              const parentQ = query(collection(firestore!, 'parents'), where('schoolId', '==', schoolId), where('studentIds', 'array-contains-any', keys));
                                                              const pSnap = await getDocs(parentQ);
                                                              const parentDoc = pSnap.docs.find(d => d.data().phone);
                                                              if (!parentDoc) {
                                                                  return toast({ variant: 'destructive', title: "No Parent Phone Found" });
                                                              }
                                                              const phone = parentDoc.data().phone;
                                                              const origin = typeof window !== 'undefined' ? window.location.origin : 'https://gam-it-service.app';
                                                              const link = `${origin}/pay/${rec.id}`;
                                                              const msg = `Dear Parent, you have an outstanding bill of GHS ${balance.toFixed(2)} for ${rec.studentName} (${rec.description}). Please pay securely here: ${link} - GAM Edu`;
                                                              // 3. SMS costs money: confirm before sending.
                                                              if (typeof window !== 'undefined' && !window.confirm(`Send this SMS to ${phone}?\n\n${msg}`)) return;
                                                              toast({ title: "Sending SMS...", description: "Please wait." });
                                                              const idToken = await user?.getIdToken();
                                                              const result = await sendSchoolSMSAction(schoolId!, phone, msg, idToken);
                                                              
                                                              if (result.success) toast({ title: "Payment Link Sent!" });
                                                              else toast({ variant: 'destructive', title: "Failed to send SMS", description: result.error });
                                                          }}
                                                      >
                                                          <Globe className="mr-2 h-4 w-4 text-blue-600"/> Send Payment Link via SMS
                                                      </DropdownMenuItem>
                                                  </DropdownMenuContent>
                                              </DropdownMenu>
                                          </div>
                                      </TableCell>
                                  </TableRow>
                                  {openRowId === rec.id && (<TableRow className="bg-slate-50/50"><TableCell colSpan={6} className="p-0"><PaymentHistory record={rec} /></TableCell></TableRow>)}
                              </React.Fragment>
                          ); 
                      }))}
                  </TableBody>
              </Table>
          </div>
      </div>
    );
}

// --- SUB-COMPONENT: Print Debtors Dialog ---
interface PrintDebtorsDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  classes: Class[];
  printMode: 'all-classes-split' | 'single-class' | 'whole-school-grouped';
  setPrintMode: (mode: 'all-classes-split' | 'single-class' | 'whole-school-grouped') => void;
  selectedClassId: string;
  setSelectedClassId: (id: string) => void;
  minDebt: number;
  setMinDebt: (val: number) => void;
  debtorsCount: number;
  classDebtorsCount: number;
  totalSum: number;
  onPrint: () => void;
  onDownload?: () => void;
  sourceNote?: string;
}

function PrintDebtorsDialog({ 
  open, 
  setOpen, 
  classes, 
  printMode, 
  setPrintMode, 
  selectedClassId, 
  setSelectedClassId, 
  minDebt, 
  setMinDebt,
  debtorsCount,
  classDebtorsCount,
  totalSum,
  onPrint,
  onDownload,
  sourceNote
}: PrintDebtorsDialogProps) {
  useEffect(() => {
    if (classes && classes.length > 0 && !selectedClassId) {
      setSelectedClassId(classes[0].id);
    }
  }, [classes, selectedClassId, setSelectedClassId]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Printer className="h-5 w-5 text-indigo-650" /> Print Debtors Lists
          </DialogTitle>
          <DialogDescription>
            Configure the printing format. You can print sheet-by-sheet for class teachers or a full school list.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-3">
          <div className="space-y-2">
            <Label className="font-bold text-xs uppercase text-slate-500">Print Mode Option</Label>
            <Select value={printMode} onValueChange={(v: any) => setPrintMode(v)}>
              <SelectTrigger>
                <SelectValue />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="all-classes-split">All Classes (Individual sheets - Page breaks)</SelectItem>
                <SelectItem value="single-class">Single Class Only</SelectItem>
                <SelectItem value="whole-school-grouped">Whole School (Grouped by Class)</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {printMode === 'single-class' && (
            <div className="space-y-2">
              <Label className="font-bold text-xs uppercase text-slate-500">Select Class</Label>
              <Select value={selectedClassId} onValueChange={setSelectedClassId}>
                <SelectTrigger>
                  <SelectValue placeholder="Choose a class..." />
                </SelectTrigger>
                <SelectContent>
                  {classes?.map(c => c && (
                    <SelectItem key={c.id} value={c.id}>
                      {c.name}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}

          <div className="space-y-2">
            <Label className="font-bold text-xs uppercase text-slate-500">Minimum Balance Owed (GH₵)</Label>
            <Input
              type="number"
              step="0.01"
              value={minDebt}
              onChange={e => setMinDebt(parseFloat(e.target.value) || 0)}
              placeholder="e.g. 5"
            />
          </div>

          <div className="p-3 bg-slate-50 border rounded-xl text-xs space-y-1.5 text-slate-650">
            <div className="flex justify-between">
              <span>Total school debtors found:</span>
              <span className="font-bold text-slate-800">{debtorsCount} students</span>
            </div>
            {printMode === 'single-class' && (
              <div className="flex justify-between">
                <span>Debtors in selected class:</span>
                <span className="font-bold text-slate-800">
                  {classDebtorsCount} students
                </span>
              </div>
            )}
            <div className="flex justify-between">
              <span>Total outstanding sum:</span>
              <span className="font-bold text-slate-800">
                GH₵{totalSum.toLocaleString(undefined, { minimumFractionDigits: 2 })}
              </span>
            </div>
          </div>

          {sourceNote ? <p className="text-[11px] text-slate-500 font-semibold leading-relaxed">{sourceNote}</p> : null}
          <Button onClick={() => { setOpen(false); onPrint(); }} disabled={debtorsCount === 0 || (printMode === 'single-class' && classDebtorsCount === 0)}
            className="w-full bg-rose-600 hover:bg-rose-700 text-white font-bold h-11 rounded-xl">
            <Printer className="mr-2 h-4 w-4" /> {debtorsCount === 0 ? 'No debtors to print' : 'Open Print Setup / Print'}
          </Button>
          {onDownload && (
            <Button variant="outline" onClick={onDownload} disabled={debtorsCount === 0 || (printMode === 'single-class' && classDebtorsCount === 0)}
              className="w-full font-bold h-11 rounded-xl">
              <Download className="mr-2 h-4 w-4" /> Download PDF
            </Button>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}



interface ParentLetterPrintAreaProps {
  parentId: string;
  parents: any[];
  students: Student[];
  classes: Class[];
  records: FinancialRecord[];
  schoolProfile: any;
}

function ParentLetterPrintArea({
  parentId,
  parents,
  students,
  classes,
  records,
  schoolProfile
}: ParentLetterPrintAreaProps) {
  const identityIndex = useFinancialIdentity();
  const parent = parents?.find(p => p.id === parentId || p.uid === parentId);
  if (!parent) return null;

  const parentName = parent.name || `${parent.title ? parent.title + ' ' : ''}${parent.firstName || ''} ${parent.lastName || ''}`.trim() || 'Parent / Guardian';
  const schoolName = schoolProfile?.name || schoolProfile?.schoolName || 'GAM Edu School';
  const brandColor = schoolProfile?.brandColor || '#1e293b';

  const classMap = new Map<string, string>();
  classes?.forEach(c => classMap.set(c.id, c.name));

  const parentChildren = students?.filter(s => parent.studentIds?.includes(s.uid) || parent.studentIds?.includes(s.id)) || [];

  const childrenDebts = parentChildren.map(s => {
    const studentRecords = ownRecords(s as any, records || [], identityIndex, (s as any).schoolId).filter(r => r.status !== 'Pending Reversal' && (r as any).isArchived !== true);
    const totalBilled = studentRecords.reduce((sum, r) => sum + (Number(r.billedAmount) || 0), 0);
    const totalPaid = studentRecords.reduce((sum, r) => sum + (Number(r.amountPaid) || 0) + (Number(r.waiverAmount) || 0), 0);
    const balance = totalBilled - totalPaid;

    const tuitionDebt = studentRecords.filter(r => (r.type || '').toLowerCase().includes('tuition')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
    const canteenDebt = studentRecords.filter(r => (r.type || '').toLowerCase().includes('canteen')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
    const transportDebt = studentRecords.filter(r => (r.type || '').toLowerCase().includes('transport')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
    const otherDebt = balance - tuitionDebt - canteenDebt - transportDebt;

    return {
      student: s,
      balance: Math.max(0, balance),
      breakdown: {
        tuition: Math.max(0, tuitionDebt),
        canteen: Math.max(0, canteenDebt),
        transport: Math.max(0, transportDebt),
        other: Math.max(0, otherDebt)
      }
    };
  }).filter(cd => cd.balance > 0);

  const grandTotal = childrenDebts.reduce((sum, cd) => sum + cd.balance, 0);

  return (
    <div id="parent-letter-print-area" className="hidden print:block text-black bg-white w-full p-4 font-serif leading-normal">
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          * {
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          html, body {
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            overflow: hidden !important;
            background: white !important;
            color: black !important;
            margin: 0 !important;
            padding: 0 !important;
            font-family: Georgia, 'Times New Roman', serif !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
            scrollbar-width: none !important;
            -ms-overflow-style: none !important;
          }

          ::-webkit-scrollbar {
            display: none !important;
            width: 0 !important;
            height: 0 !important;
          }

          /* Hide all interactive app elements */
          aside, nav, header, footer, button, [role="dialog"], [data-radix-portal], .fixed, .absolute, .fixed.inset-0 {
            display: none !important;
            height: 0 !important;
            width: 0 !important;
            visibility: hidden !important;
          }

          /* Reset layouts for natural A4 flow */
          div.flex.h-screen,
          div.flex.flex-1.flex-col,
          main,
          div.p-4.md\:p-8,
          div.pb-24,
          div.space-y-6.accounts-page-container {
            display: block !important;
            height: auto !important;
            min-height: 0 !important;
            max-height: none !important;
            overflow: hidden !important;
            position: static !important;
            padding: 0 !important;
            margin: 0 !important;
            border: none !important;
            box-shadow: none !important;
            background: transparent !important;
          }

          div.space-y-6.accounts-page-container > *:not(#parent-letter-print-area) {
            display: none !important;
          }

          #parent-letter-print-area {
            display: block !important;
            visibility: visible !important;
            position: static !important;
            width: 100% !important;
            height: auto !important;
            overflow: hidden !important;
            background: white !important;
            color: black !important;
            padding: 0.3in !important;
            margin: 0 !important;
            font-size: 12pt !important;
          }

          #parent-letter-print-area .print-banner-table {
            background-color: white !important;
            color: #0f172a !important;
            border-bottom: 3px solid ${brandColor} !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          
          #parent-letter-print-area .print-banner-table td {
            color: #0f172a !important;
            background-color: white !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }
          
          #parent-letter-print-area .print-banner-table h1 {
            color: ${brandColor} !important;
          }
          
          #parent-letter-print-area .print-banner-table p,
          #parent-letter-print-area .print-banner-table span {
            color: #475569 !important;
          }

          .letterhead-divider {
            border-top: 3px double ${brandColor} !important;
            margin-top: 8px !important;
            margin-bottom: 12px !important;
          }

          table.letter-table {
            width: 100% !important;
            border-collapse: collapse !important;
            margin-top: 10px !important;
            margin-bottom: 10px !important;
          }

          table.letter-table th, table.letter-table td {
            font-size: 12px !important;
            padding: 6px 8px !important;
            border: 1px solid #94a3b8 !important;
            text-align: left !important;
          }

          table.letter-table th {
            background-color: ${brandColor} !important;
            color: white !important;
            font-weight: bold !important;
            border-bottom: 2px solid ${brandColor} !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          table.letter-table td.amount {
            text-align: right !important;
            font-family: Courier, monospace !important;
            font-weight: 700;
          }

          .summary-box {
            border: 2.5px solid ${brandColor} !important;
            background-color: #f8fafc !important;
            padding: 10px 15px !important;
            margin-top: 12px !important;
            margin-bottom: 12px !important;
            border-radius: 6px !important;
            page-break-inside: avoid !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          .recipient-box {
            border: 1px solid #e2e8f0 !important;
            background-color: #fafafa !important;
            padding: 10px !important;
            border-radius: 6px !important;
            -webkit-print-color-adjust: exact !important;
            print-color-adjust: exact !important;
          }

          .metadata-table {
            width: 100% !important;
            max-width: 100% !important;
            table-layout: fixed !important;
            border-collapse: collapse !important;
            border: none !important;
            margin-bottom: 12px !important;
          }

          .metadata-left-cell {
            width: 55% !important;
            vertical-align: top !important;
            border: none !important;
            padding: 0 !important;
            text-align: left !important;
          }

          .metadata-right-cell {
            width: 45% !important;
            vertical-align: top !important;
            border: none !important;
            padding: 0 !important;
            text-align: right !important;
          }

          .metadata-right-cell div {
            text-align: right !important;
            width: 100% !important;
            display: block !important;
          }

          .metadata-right-cell p {
            text-align: right !important;
            margin: 0 0 2px auto !important;
            display: block !important;
          }

          .metadata-right-cell .badge-container {
            text-align: right !important;
            display: block !important;
            width: 100% !important;
            margin-top: 4px !important;
          }

          .metadata-right-cell .badge {
            display: inline-block !important;
            float: right !important;
          }

          @page {
            size: A4 portrait;
            margin: 0.4in !important;
          }
        }
      `}} />

      {/* 1. Official School Letterhead Banner (Table-based for maximum print safety) */}
      <table className="print-banner-table" style={{
        width: '100%',
        backgroundColor: 'white',
        color: '#0f172a',
        borderBottom: `3px solid ${brandColor}`,
        borderRadius: '0px',
        marginBottom: '18px',
        borderCollapse: 'collapse',
        border: 'none',
        WebkitPrintColorAdjust: 'exact',
        printColorAdjust: 'exact'
      }}>
        <tbody>
          <tr>
            <td style={{
              padding: '12px 0',
              width: '70px',
              verticalAlign: 'middle',
              border: 'none',
              backgroundColor: 'white'
            }}>
              {schoolProfile?.logoUrl ? (
                <div style={{
                  backgroundColor: 'white',
                  padding: '4px',
                  borderRadius: '8px',
                  display: 'inline-block',
                  width: '56px',
                  height: '56px',
                  textAlign: 'center',
                  boxSizing: 'border-box',
                  border: '1px solid #e2e8f0'
                }}>
                  <img src={schoolProfile.logoUrl} alt="Logo" style={{ height: '46px', width: '46px', objectFit: 'contain', verticalAlign: 'middle' }} />
                </div>
              ) : (
                <div style={{
                  backgroundColor: '#f1f5f9',
                  borderRadius: '8px',
                  display: 'inline-block',
                  width: '56px',
                  height: '56px',
                  lineHeight: '56px',
                  textAlign: 'center',
                  fontSize: '10px',
                  fontWeight: 'bold',
                  color: brandColor,
                  border: `1px solid ${brandColor}`
                }}>
                  GAM Edu
                </div>
              )}
            </td>
            <td style={{
              padding: '12px 16px',
              verticalAlign: 'middle',
              textAlign: 'left',
              border: 'none',
              backgroundColor: 'white'
            }}>
              <h1 style={{ fontSize: '20px', fontWeight: '900', margin: '0', textTransform: 'uppercase', color: brandColor, lineHeight: '1.1' }}>
                {schoolName}
              </h1>
              {schoolProfile?.motto && (
                <p style={{ fontSize: '11px', fontStyle: 'italic', margin: '3px 0 0 0', color: '#475569', lineHeight: '1.2' }}>"{schoolProfile.motto}"</p>
              )}
              <p style={{ fontSize: '10px', margin: '3px 0 0 0', color: '#475569', lineHeight: '1.2' }}>
                {schoolProfile?.address || 'School Location Address'}
              </p>
              <p style={{ fontSize: '9px', margin: '2px 0 0 0', color: '#64748b', lineHeight: '1.2' }}>
                {schoolProfile?.phone && `Tel: ${schoolProfile.phone}`}
                {schoolProfile?.phone && schoolProfile?.email && ` | `}
                {schoolProfile?.email && `Email: ${schoolProfile.email}`}
              </p>
            </td>
          </tr>
        </tbody>
      </table>

      {/* 2. Letter Metadata layout (Float-based for absolute alignment safety) */}
      <div style={{ width: '100%', marginBottom: '12px', clear: 'both', display: 'block', overflow: 'hidden' }}>
        <div style={{ float: 'left', width: '50%', textAlign: 'left' }}>
          <div className="recipient-box" style={{ marginRight: '10px', textAlign: 'left' }}>
            <p className="font-bold text-slate-500 uppercase tracking-wider text-[11px] mb-0.5" style={{ margin: '0', textAlign: 'left' }}>To Parent / Guardian:</p>
            <p className="text-sm font-bold text-slate-900" style={{ margin: '2px 0 0 0', textAlign: 'left' }}>{parentName}</p>
            {parent.phone && <p className="mt-0.5 text-[12px] font-medium text-slate-600" style={{ margin: '2px 0 0 0', textAlign: 'left' }}>Phone: {parent.phone}</p>}
            {parent.email && <p className="text-[12px] font-medium text-slate-600" style={{ margin: '2px 0 0 0', textAlign: 'left' }}>Email: {parent.email}</p>}
          </div>
        </div>
        <div style={{ float: 'right', width: '45%', textAlign: 'right' }}>
          <div style={{ textAlign: 'right', float: 'right', width: '100%' }}>
            <p style={{ fontSize: '12px', fontWeight: 'bold', color: '#0f172a', margin: '0', textTransform: 'uppercase', letterSpacing: '0.05em', textAlign: 'right' }}>OFFICIAL NOTICE</p>
            <p style={{ fontSize: '10px', color: '#64748b', fontFamily: 'monospace', margin: '2px 0 4px 0', textAlign: 'right' }}>REF: GAM-EDU/{format(new Date(), 'yyyy')}/DEBT-{parentId.slice(-6).toUpperCase()}</p>
            <p style={{ fontSize: '12px', fontWeight: '500', margin: '0 0 4px 0', textAlign: 'right' }}><span style={{ fontWeight: 'bold' }}>DATE:</span> {format(new Date(), 'MMMM dd, yyyy')}</p>
            <div style={{ width: '100%', textAlign: 'right', marginTop: '4px', clear: 'both', display: 'block' }}>
              <span className="inline-flex rounded bg-rose-50 px-2 py-0.5 text-[11px] font-bold uppercase tracking-wider text-rose-700 border border-rose-200" style={{ display: 'inline-block', float: 'right' }}>
                Payment Demand
              </span>
            </div>
          </div>
        </div>
      </div>

      {/* 3. Subject */}
      <div className="border-b border-slate-900 pb-0.5 mb-3">
        <h2 className="text-[12px] font-black uppercase tracking-wide text-slate-850">
          SUBJECT: NOTICE OF OUTSTANDING SCHOOL FEES ARREARS
        </h2>
      </div>

      {/* 4. Body Content */}
      <div className="space-y-3.5 text-[12pt] font-serif text-slate-800 leading-relaxed">
        <p>Dear {parentName},</p>
        
        <p>
          We request your prompt attention to outstanding fee balances on your child(ren)'s institutional ledger accounts. Below is the itemized breakdown of dues owed to **{schoolName}**:
        </p>

        {/* 5. Horizontal Wards Table */}
        <table className="letter-table">
          <thead>
            <tr>
              <th>Student (Ward) Name</th>
              <th>Class</th>
              <th className="text-right">Tuition</th>
              <th className="text-right">Canteen</th>
              <th className="text-right">Transport</th>
              <th className="text-right">Other Dues</th>
              <th className="text-right">Total Owed</th>
            </tr>
          </thead>
          <tbody>
            {childrenDebts.map((cd: any) => {
              let tuition = Math.max(0, cd.breakdown.tuition);
              let canteen = Math.max(0, cd.breakdown.canteen);
              let transport = Math.max(0, cd.breakdown.transport);
              const sumCategories = tuition + canteen + transport;
              let other = 0;

              if (sumCategories < cd.balance) {
                other = cd.balance - sumCategories;
              } else if (sumCategories > cd.balance) {
                const ratio = cd.balance / (sumCategories || 1);
                tuition = tuition * ratio;
                canteen = canteen * ratio;
                transport = transport * ratio;
                other = 0;
              }

              return (
                <tr key={cd.student.uid}>
                  <td className="font-bold text-slate-900">{cd.student.firstName} {cd.student.lastName}</td>
                  <td className="text-slate-600">{classMap.get(cd.student.classId) || 'N/A'}</td>
                  <td className="amount">GH₵{tuition.toFixed(2)}</td>
                  <td className="amount">GH₵{canteen.toFixed(2)}</td>
                  <td className="amount">GH₵{transport.toFixed(2)}</td>
                  <td className="amount">GH₵{other.toFixed(2)}</td>
                  <td className="amount font-bold text-rose-600">GH₵{cd.balance.toFixed(2)}</td>
                </tr>
              );
            })}
          </tbody>
        </table>

        {/* 6. Grand Summary Box */}
        <div className="summary-box">
          <table style={{ width: '100%', borderCollapse: 'collapse', border: 'none' }}>
            <tbody>
              <tr>
                <td style={{ border: 'none', padding: '0' }}>
                  <p className="text-[11px] uppercase font-black tracking-wider" style={{ color: brandColor }}>Total Consolidated Arrears Owed</p>
                  <p className="text-[10px] text-slate-500 italic mt-0.5">Aggregated family balance due immediately</p>
                </td>
                <td style={{ border: 'none', padding: '0', textAlign: 'right' }}>
                  <p className="text-xl font-black text-rose-600 font-mono">
                    GH₵{grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                  </p>
                </td>
              </tr>
            </tbody>
          </table>
        </div>

        {/* 7. Polite request & payment instructions */}
        <p>
          Kindly arrange to clear these overdue arrears immediately. Your prompt support is crucial in helping the school run smoothly and maintain operational standards.
        </p>

        <div className="border-t pt-2 mt-2 page-break-inside-avoid">
          <p className="font-bold text-[11px] uppercase text-slate-700 mb-0.5">
            APPROVED PAYMENT OPTIONS:
          </p>
          <p className="text-[12px] text-slate-600">
            • <strong>Portal:</strong> Pay instantly via Mobile Money (MoMo) or Card. 
            • <strong>Bank Transfer:</strong> Pay to school's bank account & submit slip. 
            • <strong>POS/Cash:</strong> Walk in to pay at the finance office desk.
          </p>
        </div>

        <p className="italic text-[11px] text-slate-400">
          *Note: If you have made payments recently, please present the receipts at our accounts desk for immediate reconciliation. If you have any questions or require a payment plan, please contact the Principal or Accounts Officer.
        </p>

        {/* 8. Sign-off and headmaster signature */}
        <div className="pt-3 page-break-inside-avoid">
          <p>Sincerely,</p>
          <div style={{ marginTop: '8px' }}>
            {schoolProfile?.headmasterSignatureUrl ? (
              <img src={schoolProfile.headmasterSignatureUrl} alt="Headmaster Signature" style={{ height: '35px', objectFit: 'contain', display: 'block', marginBottom: '4px' }} />
            ) : (
              <div style={{ height: '35px', borderBottom: '1px dashed #cbd5e1', width: '150px', marginBottom: '4px' }}></div>
            )}
            <p className="font-bold text-slate-800 uppercase text-[12px] tracking-wide">Headmaster / Principal</p>
            <p className="text-slate-500 font-medium text-[11px]">{schoolName}</p>
          </div>
        </div>
      </div>
    </div>
  );
}

interface SponsorStatementPrintAreaProps {
  sponsorId: string;
  sponsorsList: any[] | null;
  students: Student[];
  classes: Class[];
  records: any[] | null;
  schoolName: string;
  schoolProfile: any;
}

function SponsorStatementPrintArea({
  sponsorId,
  sponsorsList,
  students,
  classes,
  records,
  schoolName,
  schoolProfile
}: SponsorStatementPrintAreaProps) {
  const sponsor = sponsorsList?.find(sp => sp.id === sponsorId);
  
  const sponsorStudents = useMemo(() => {
    if (!sponsorId || !students || !records) return [];
    const list = students.filter(s => s.isSponsored && s.sponsorId === sponsorId);
    return list.map(s => {
        const studentRecords = records.filter(r => r.studentId === s.uid && r.status !== 'Pending Reversal');
        const tuition = studentRecords.filter(r => r.type.toLowerCase().includes('tuition')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
        const canteen = studentRecords.filter(r => r.type.toLowerCase().includes('canteen')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
        const transport = studentRecords.filter(r => r.type.toLowerCase().includes('transport')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
        const total = studentRecords.reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
        const other = total - tuition - canteen - transport;
        const classObj = classes?.find(c => c.id === s.classId);

        return {
            student: s,
            className: classObj?.name || 'Unplaced',
            tuition,
            canteen,
            transport,
            other,
            total
        };
    });
  }, [sponsorId, students, records, classes]);

  const grandTotal = useMemo(() => {
    return sponsorStudents.reduce((sum, s) => sum + s.total, 0);
  }, [sponsorStudents]);

  if (!sponsor) return null;

  return (
    <div id="sponsor-statement-print-area" className="hidden print:block text-black bg-white w-full p-4 font-sans leading-normal">
      <style dangerouslySetInnerHTML={{ __html: `
        @media print {
          div.space-y-6.accounts-page-container > *:not(#sponsor-statement-print-area) {
            display: none !important;
          }
          #sponsor-statement-print-area {
            display: block !important;
            position: absolute;
            left: 0;
            top: 0;
            width: 100%;
          }
          .no-print { display: none !important; }
        }
        #sponsor-statement-print-area table {
          width: 100%;
          border-collapse: collapse;
          margin-top: 15px;
        }
        #sponsor-statement-print-area th, #sponsor-statement-print-area td {
          border: 1px solid #cbd5e1;
          padding: 8px;
          text-align: left;
          font-size: 11px;
        }
        #sponsor-statement-print-area th {
          background-color: #f8fafc !important;
          font-weight: 800;
        }
      `}} />

      {/* School Letterhead */}
      <div className="border-b-4 border-slate-900 pb-4 text-center">
        <h1 className="text-2xl font-black uppercase tracking-tight">{schoolName}</h1>
        <p className="text-xs text-slate-500 font-bold uppercase mt-1">Sponsorship Billing Statement Invoice</p>
        <p className="text-xs text-slate-400 font-medium mt-0.5">Date Generated: {format(new Date(), 'PPpp')}</p>
      </div>

      {/* Metadata */}
      <div className="grid grid-cols-2 gap-4 py-4 text-xs border-b">
        <div>
          <h3 className="font-extrabold uppercase text-slate-500 mb-1">Billed To (Sponsor):</h3>
          <p className="font-black text-sm text-slate-800">{sponsor.name}</p>
          {sponsor.contactPerson && <p className="font-medium text-slate-600">Attn: {sponsor.contactPerson}</p>}
          {sponsor.email && <p>Email: {sponsor.email}</p>}
          {sponsor.phone && <p>Phone: {sponsor.phone}</p>}
        </div>
        <div className="text-right flex flex-col justify-between items-end">
          <div>
            <h3 className="font-extrabold uppercase text-slate-500 mb-1">Invoice Metadata:</h3>
            <p><strong>Total Sponsored Ward(s):</strong> {sponsorStudents.length} student(s)</p>
            <p><strong>Sponsorship Credit Limit:</strong> GH₵{sponsor.budgetLimit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
          </div>
          <div className="mt-2 p-2 bg-slate-50 border rounded-lg inline-block self-end text-right">
            <span className="text-[10px] font-bold text-slate-500 uppercase">Grand Outstanding Total</span>
            <p className="text-base font-black text-indigo-700 font-mono">GH₵{grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
          </div>
        </div>
      </div>

      {/* Table */}
      <table>
        <thead>
          <tr>
            <th>Student ID</th>
            <th>Name</th>
            <th>Class</th>
            <th className="text-right">Tuition</th>
            <th className="text-right">Canteen</th>
            <th className="text-right">Transport</th>
            <th className="text-right">Other</th>
            <th className="text-right">Total Owed</th>
          </tr>
        </thead>
        <tbody>
          {sponsorStudents.map(s => (
            <tr key={s.student.uid}>
              <td className="font-mono">{s.student.studentId || 'ID Pending'}</td>
              <td className="font-bold">{s.student.firstName} {s.student.lastName}</td>
              <td>{s.className}</td>
              <td className="text-right font-mono">GH₵{s.tuition.toFixed(2)}</td>
              <td className="text-right font-mono">GH₵{s.canteen.toFixed(2)}</td>
              <td className="text-right font-mono">GH₵{s.transport.toFixed(2)}</td>
              <td className="text-right font-mono">GH₵{s.other.toFixed(2)}</td>
              <td className="text-right font-bold font-mono text-indigo-700">GH₵{s.total.toFixed(2)}</td>
            </tr>
          ))}
          <tr className="bg-slate-50 font-bold">
            <td colSpan={3} className="text-right font-black uppercase text-xs">Total Bill Sum:</td>
            <td className="text-right font-mono">GH₵{sponsorStudents.reduce((sum, s) => sum + s.tuition, 0).toFixed(2)}</td>
            <td className="text-right font-mono">GH₵{sponsorStudents.reduce((sum, s) => sum + s.canteen, 0).toFixed(2)}</td>
            <td className="text-right font-mono">GH₵{sponsorStudents.reduce((sum, s) => sum + s.transport, 0).toFixed(2)}</td>
            <td className="text-right font-mono">GH₵{sponsorStudents.reduce((sum, s) => sum + s.other, 0).toFixed(2)}</td>
            <td className="text-right font-black font-mono text-indigo-700 text-sm">GH₵{grandTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}</td>
          </tr>
        </tbody>
      </table>

      {/* Payment details */}
      <div className="mt-8 border p-3 rounded-lg bg-slate-50 text-[11px] leading-relaxed">
        <p className="font-bold text-slate-700 uppercase mb-0.5">Approved Disbursement Options:</p>
        <p className="text-slate-600">
          • Please remit bulk payment to the school's bank account.<br />
          • Specify the Sponsor / NGO Name: <strong>{sponsor.name}</strong> as reference on the slip.
        </p>
      </div>

      {/* Signatures */}
      <div className="grid grid-cols-2 gap-8 pt-16 text-center text-xs">
        <div>
          <div className="border-b border-slate-400 h-8 max-w-[200px] mx-auto"></div>
          <p className="font-bold text-slate-500 mt-2 uppercase text-[9px]">Sponsor Representative Sign & Seal</p>
        </div>
        <div>
          <div className="border-b border-slate-400 h-8 max-w-[200px] mx-auto"></div>
          <p className="font-bold text-slate-500 mt-2 uppercase text-[9px]">Authorized School Finance Officer</p>
        </div>
      </div>
    </div>
  );
}

interface ParentDemandLettersDialogProps {
  open: boolean;
  setOpen: (open: boolean) => void;
  parents: any[];
  students: Student[];
  classes: Class[];
  records: FinancialRecord[];
  isSending: boolean;
  onPrint: (parentId: string) => void;
  balanceForStudent?: (s: any) => number | null;
}

function ParentDemandLettersDialog({
  open,
  setOpen,
  parents,
  students,
  classes,
  records,
  isSending,
  onPrint,
  balanceForStudent
}: ParentDemandLettersDialogProps) {
  const [selectedParentId, setSelectedParentId] = useState('');
  const classMap = useMemo(() => {
    const map = new Map<string, string>();
    (classes || []).forEach(c => map.set(c.id, c.name));
    return map;
  }, [classes]);

  const selectedParent = useMemo(() => {
    return parents?.find(p => p.id === selectedParentId || p.uid === selectedParentId);
  }, [selectedParentId, parents]);

  const childrenDebts = useMemo(() => {
    if (!selectedParent || !students || !records) return [];
    
    return (selectedParent.studentIds || []).map((sid: string) => {
      const student = students.find(s => s.uid === sid || s.id === sid);
      if (!student) return null;
      const fromHelper = balanceForStudent ? balanceForStudent(student) : null;
      const balance = fromHelper !== null && fromHelper !== undefined ? fromHelper
        : records.filter(r => r.studentId === sid && r.status !== 'Pending Reversal' && (r as any).isArchived !== true)
            .reduce((sum, r) => sum + (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0), 0);
      return { student, balance };
    }).filter((cd: any) => cd !== null);
  }, [selectedParent, students, records, balanceForStudent]);

  const totalOutstanding = useMemo(() => {
    return childrenDebts.reduce((sum: number, cd: any) => sum + cd.balance, 0);
  }, [childrenDebts]);

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <FileCog className="h-5 w-5 text-indigo-650" /> Parent Debt Letters
          </DialogTitle>
          <DialogDescription>
            Generate beautifully formatted print/PDF correspondence sheets for parents, itemized by child.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4 py-3">
          <div className="space-y-2">
            <Label className="font-bold text-xs uppercase text-slate-500">Select Parent</Label>
            <SearchableSelect
              options={(parents || []).filter(Boolean).map(p => ({
                id: p.id || p.uid,
                name: p.name || `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Unnamed Parent',
                subtext: `Phone: ${p.phone || 'N/A'} | Linked Children: ${p.studentIds?.length || 0}`
              }))}
              value={selectedParentId}
              onValueChange={setSelectedParentId}
              placeholder="Search parent by name..."
            />
          </div>

          {selectedParentId && selectedParent && (
            <div className="space-y-4 animate-in fade-in slide-in-from-top-1">
              <div className="p-4 bg-slate-50 border rounded-xl space-y-2 text-xs text-slate-700">
                <div className="flex justify-between border-b pb-1 font-bold">
                  <span>Parent: {selectedParent.name || `${selectedParent.firstName || ''} ${selectedParent.lastName || ''}`.trim()}</span>
                  <span className="text-slate-550 font-mono">Phone: {selectedParent.phone || 'N/A'}</span>
                </div>
                <div className="space-y-1.5 pt-1">
                  <p className="font-bold text-[10px] text-slate-400 uppercase">Linked Children Balances:</p>
                  {childrenDebts.map((cd: any) => (
                    <div key={cd.student.uid} className="flex justify-between items-center">
                      <span>{cd.student.firstName} {cd.student.lastName} ({classMap.get(cd.student.classId) || 'N/A'})</span>
                      <span className={cn("font-mono font-bold", cd.balance > 0.01 ? "text-rose-600" : "text-emerald-600")}>
                        GH₵{cd.balance.toFixed(2)}
                      </span>
                    </div>
                  ))}
                </div>
                <div className="flex justify-between items-center border-t pt-2 font-black text-sm mt-2 text-slate-800">
                  <span>Total Debt Owed:</span>
                  <span className={totalOutstanding > 0.01 ? "text-rose-600 font-mono" : "text-emerald-600 font-mono"}>
                    GH₵{totalOutstanding.toFixed(2)}
                  </span>
                </div>
              </div>

              {totalOutstanding > 0.01 ? (
                <Button
                  onClick={() => onPrint(selectedParentId)}
                  disabled={isSending}
                  className="w-full bg-indigo-600 hover:bg-indigo-700 text-white font-bold h-11 rounded-xl shadow-md transition-all active:scale-95"
                >
                  {isSending ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Printer className="mr-2 h-4 w-4" />} {isSending ? 'Preparing letter…' : 'Print/Save PDF Letter'}
                </Button>
              ) : (
                <div className="p-3 bg-emerald-50 border border-emerald-100 rounded-xl text-center text-xs text-emerald-800 font-semibold">
                  {childrenDebts.length === 0 ? 'No children are linked to this parent (link them on the Parents page).' : 'This parent owes nothing at the moment, so there is no letter to print.'}
                </div>
              )}
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}

export default function AccountsPage() {
  const { role, profile } = useRole(); 
  const firestore = useFirestore(); 
  const { schoolId } = useCurrentSchool();
  const { toast } = useToast();
  const { user } = useUser();
  
  const [activeForm, setActiveForm] = useState<'single' | 'bulk' | 'levy' | 'termly-transport' | 'termly-canteen' | 'daily' | 'targeted-purge' | null>(null); 
  const [searchTerm, setSearchTerm] = useState('');
  const [dialogState, setDialogState] = useState<{ type: 'payment' | 'waiver' | 'reversal' | 'history', record: FinancialRecord | null }>({ type: 'payment', record: null });
  const [editingRecord, setEditingRecord] = useState<FinancialRecord | null>(null); 
  const [printDebtorsOpen, setPrintDebtorsOpen] = useState(false); 
  const [parentLettersOpen, setParentLettersOpen] = useState(false);
  const [selectedParentIdForPrint, setSelectedParentIdForPrint] = useState<string>('');
  const [activePrintType, setActivePrintType] = useState<'debtors-list' | 'parent-letter' | 'sponsor-statement' | null>(null);
  const [printMode, setPrintMode] = useState<'all-classes-split' | 'single-class' | 'whole-school-grouped'>('all-classes-split');
  const [selectedClassId, setSelectedClassId] = useState<string>('');
  const [minDebt, setMinDebt] = useState<number>(1);
  const [activeTab, setActiveTab] = useState('billing');

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const params = new URLSearchParams(window.location.search);
      const tabParam = params.get('tab');
      if (tabParam === 'approval' || tabParam === 'sponsors' || tabParam === 'billing') {
        setActiveTab(tabParam);
      }
    }
  }, []);

  // Approving reversals (and waivers) is the Director's decision only — not Administrators.
  const canApprove = (role as any) === 'Director' || (role as any) === 'SuperAdmin' || (profile?.role === 'Director');
  const isDirectorOrAdminRole = canApprove || (role as any) === 'Administrator' || (role as any) === 'Admin';
  const [analyticsTab, setAnalyticsTab] = useState('summary');
  const [advisoryScope, setAdvisoryScope] = useState<'all-time' | 'current-term'>('all-time');
  const [isProcessingReversal, setIsProcessingReversal] = useState<string | null>(null);
  const [isProcessingWaiver, setIsProcessingWaiver] = useState<string | null>(null);
  
  const [isSponsorDialogOpen, setIsSponsorDialogOpen] = useState(false);
  const [editingSponsor, setEditingSponsor] = useState<any>(null);
  const [isSavingSponsor, setIsSavingSponsor] = useState(false);
  const [sponsorForm, setSponsorForm] = useState({ name: '', contactPerson: '', phone: '', email: '', budgetLimit: 0 });
  
  const [selectedSponsorIdForStudents, setSelectedSponsorIdForStudents] = useState<string | null>(null);
  const [selectedSponsorIdForPrint, setSelectedSponsorIdForPrint] = useState<string>('');
  
  const [isOpeningTill, setIsOpeningTill] = useState(false);
  const [sendingSMSStudentId, setSendingSMSStudentId] = useState<string | null>(null);
  const [globalDateRange, setGlobalDateRange] = useState<DateRange | undefined>({ 
      from: startOfMonth(new Date()), 
      to: endOfDay(new Date()) 
  });

  const activeTillQuery = useMemoFirebase(() => 
    (firestore && user?.uid && schoolId) ? 
    query(
        collection(firestore, 'tills'), 
        where('schoolId', '==', schoolId),
        where('accountantId', '==', user.uid), 
        where('status', '==', 'Open')
    ) : null,
    [firestore, user?.uid, schoolId]
  );
  const { data: activeTills, isLoading: isLoadingTills, forceRefetch: refetchActiveTill } = useCollection<any>(activeTillQuery);
  const activeTill = activeTills?.[0];

  const isTillFromPreviousDay = useMemo(() => {
    if (!activeTill || !activeTill.dateOpened) return false;
    const dateOpenedObj = activeTill.dateOpened.toDate ? activeTill.dateOpened.toDate() : new Date(activeTill.dateOpened);
    const todayMidnight = new Date();
    todayMidnight.setHours(0, 0, 0, 0);
    return dateOpenedObj < todayMidnight;
  }, [activeTill]);

  const isTillRejected = useMemo(() => {
    return !!activeTill?.directorApproval?.rejectionReason;
  }, [activeTill]);

  const recentTillsQuery = useMemoFirebase(() => 
    (firestore && user?.uid && schoolId) ? 
    query(
        collection(firestore, 'tills'), 
        where('schoolId', '==', schoolId),
        where('accountantId', '==', user.uid),
        limit(10)
    ) : null,
    [firestore, user?.uid, schoolId]
  );
  const { data: recentTills } = useCollection<any>(recentTillsQuery);

  const lastClosedTill = useMemo(() => {
    if (!recentTills || recentTills.length === 0) return null;
    return recentTills
      .filter((t: any) => t.status !== 'Open' && t.id !== activeTill?.id)
      .sort((a: any, b: any) => {
        const timeA = a.dateClosed?.seconds || a.dateOpened?.seconds || 0;
        const timeB = b.dateClosed?.seconds || b.dateOpened?.seconds || 0;
        return timeB - timeA;
      })[0] || null;
  }, [recentTills, activeTill?.id]);

  const formatTillTimestamp = (timestamp: any) => {
    if (!timestamp) return 'Recently';
    try {
      const date = timestamp.toDate ? timestamp.toDate() : new Date(timestamp);
      if (isNaN(date.getTime())) return 'Recently';
      if (isToday(date)) {
        return `Today, ${format(date, 'h:mm a')}`;
      }
      return format(date, 'MMM d, h:mm a');
    } catch {
      return 'Recently';
    }
  };

  const handleOpenTill = useCallback(async () => {
    if (!user || !schoolId || !firestore) return;
    setIsOpeningTill(true);
    try {
        const newTillRef = doc(collection(firestore, 'tills'));
        await setDoc(newTillRef, {
            accountantId: user.uid,
            accountantName: user.displayName || user.email,
            openingBalance: 0,
            currentBalance: 0,
            closingBalance: null,
            dateOpened: serverTimestamp(),
            dateClosed: null,
            status: 'Open',
            directorApproval: { directorId: null, directorName: null, approvedAt: null },
            schoolId: schoolId,
        });
        toast({ title: 'Success', description: 'New till opened for the day.' });
        if (refetchActiveTill) refetchActiveTill();
    } catch (e: any) {
        console.error(e);
        toast({ variant: 'destructive', title: 'Error', description: 'Failed to open till: ' + e.message });
    } finally {
        setIsOpeningTill(false);
    }
  }, [user, schoolId, firestore, refetchActiveTill, toast]);

  // Complete school financial ledger ensuring 100% accurate balances and zero missing payments
  const [selectedBillingClassId, setSelectedBillingClassId] = useState<string>('all');
  const [billingStatusFilter, setBillingStatusFilter] = useState<'all' | 'debtors' | 'settled'>('all');
  const [billingPage, setBillingPage] = useState<number>(1);
  const [billingPageSize, setBillingPageSize] = useState<number>(25);
  const [expandedStudentKey, setExpandedStudentKey] = useState<string>('');
  const [loadingStudentKey, setLoadingStudentKey] = useState<string | null>(null);

  // School profile and settings for term detection
  const schoolRef = useMemoFirebase(
    () => (firestore && schoolId ? doc(firestore, 'schools', schoolId) : null),
    [firestore, schoolId]
  );
  const { data: schoolProfile } = useDoc<any>(schoolRef);
  const schoolName = schoolProfile?.name || 'GAM Edu School';

  const schoolSettingsRef = useMemoFirebase(
    () => (firestore && schoolId) ? doc(firestore, 'schoolSettings', schoolId) : null,
    [firestore, schoolId]
  );
  const { data: schoolSettings } = useDoc<any>(schoolSettingsRef);

  // Active term detection (supports currentTermId, currentTerm, or term)
  const detectedActiveTerm = useMemo(() => {
    // The School Profile term ("First Term" + academic year) is the source of truth.
    const fromProfile = currentTermFromProfile(schoolProfile) || currentTermFromProfile(schoolSettings);
    if (fromProfile) return fromProfile.term;
    return (
      schoolSettings?.currentTermId ||
      schoolSettings?.currentTerm ||
      schoolSettings?.term ||
      schoolProfile?.term ||
      schoolProfile?.activeTerm ||
      schoolProfile?.currentTermId ||
      'Term 1'
    ).toString();
  }, [schoolSettings, schoolProfile]);

  // Active academic year detection & selection (supports multi-year auditing)
  const detectedActiveAcademicYear = useMemo(() => {
    const fromProfile = currentTermFromProfile(schoolProfile) || currentTermFromProfile(schoolSettings);
    if (fromProfile) return fromProfile.academicYear;
    const fromSettings = (
      schoolSettings?.academicYear ||
      schoolSettings?.activeAcademicYear ||
      schoolProfile?.academicYear ||
      schoolProfile?.activeAcademicYear ||
      ''
    ).toString().trim();
    return normalizeAcademicYear(fromSettings) || getDefaultAcademicYear();
  }, [schoolSettings, schoolProfile]);

  const activeAcademicYear = detectedActiveAcademicYear;
  const [selectedAcademicYear, setSelectedAcademicYearState] = useState<string>(() => {
    if (typeof window !== 'undefined') {
      const saved = localStorage.getItem('gam_accounts_academic_year');
      if (saved) return normalizeAcademicYear(saved);
    }
    return '';
  });

  const setSelectedAcademicYear = useCallback((yr: string) => {
    const normalized = normalizeAcademicYear(yr);
    setSelectedAcademicYearState(normalized);
    if (typeof window !== 'undefined') {
      if (normalized) localStorage.setItem('gam_accounts_academic_year', normalized);
      else localStorage.removeItem('gam_accounts_academic_year');
    }
  }, []);

  useEffect(() => {
    if (!selectedAcademicYear && activeAcademicYear) {
      setSelectedAcademicYear(activeAcademicYear);
    }
  }, [activeAcademicYear, selectedAcademicYear, setSelectedAcademicYear]);

  const effectiveAcademicYear = selectedAcademicYear || activeAcademicYear;

  // Generate comprehensive academic years for selection & auditing
  const availableAcademicYears = useMemo(() => {
    const currentDefault = getDefaultAcademicYear();
    const currentStart = getAcademicYearStart(currentDefault) || new Date().getFullYear();
    const effStart = getAcademicYearStart(effectiveAcademicYear) || currentStart;
    const actStart = getAcademicYearStart(activeAcademicYear) || currentStart;
    const maxStart = Math.max(currentStart + 1, effStart, actStart);

    const yearsSet = new Set<string>();
    for (let s = maxStart; s >= maxStart - 5; s--) {
      yearsSet.add(`${s}-${s + 1}`);
    }
    if (effectiveAcademicYear) yearsSet.add(normalizeAcademicYear(effectiveAcademicYear));
    if (activeAcademicYear) yearsSet.add(normalizeAcademicYear(activeAcademicYear));
    if (currentDefault) yearsSet.add(normalizeAcademicYear(currentDefault));

    return Array.from(yearsSet).sort((a, b) => {
      const startA = getAcademicYearStart(a) || 0;
      const startB = getAcademicYearStart(b) || 0;
      return startB - startA;
    });
  }, [effectiveAcademicYear, activeAcademicYear]);

  const [isRolloverModalOpen, setIsRolloverModalOpen] = useState<boolean>(false);
  const activeTerm = detectedActiveTerm;

  // "Bill for: This term / Next term" in the billing forms. Once the term has ended, new bills default to the
  // coming term (bills sent before re-opening). Not offered while auditing a different academic year.
  const billingChoice = useMemo(() => {
    if (selectedAcademicYear && normalizeAcademicYear(selectedAcademicYear) !== normalizeAcademicYear(activeAcademicYear)) return null;
    const profileForTerm = currentTermFromProfile(schoolProfile) ? schoolProfile : schoolSettings;
    return billingTermChoice(profileForTerm, format(new Date(), 'yyyy-MM-dd'));
  }, [schoolProfile, schoolSettings, selectedAcademicYear, activeAcademicYear]);

  // Term view: null = the current (open) ledger; otherwise a closed term, shown read-only.
  const [viewTermId, setViewTermId] = useState<string | null>(null);
  const closedTerms = useMemo(() => {
    const ids: string[] = Array.from(new Set([
      ...((schoolSettings?.rolledOverTermIds as string[]) || []),
      ...((schoolProfile?.rolledOverTermIds as string[]) || []),
    ])).filter(id => Boolean(stampFromTermId(id)));
    return ids.sort((a, b) => compareTermIds(b, a)).map(id => {
      const st = stampFromTermId(id)!;
      return { termId: id, label: `${st.term} ${st.academicYear}`, academicYear: st.academicYear };
    });
  }, [schoolSettings, schoolProfile]);
  const viewedClosedTerm = useMemo(() => closedTerms.find(t => t.termId === viewTermId) || null, [closedTerms, viewTermId]);
  const currentTermLabel = useMemo(() => {
    const st = currentTermFromProfile(schoolProfile) || currentTermFromProfile(schoolSettings);
    return st ? `${st.term} ${st.academicYear}` : 'Current term';
  }, [schoolProfile, schoolSettings]);

  // Ledger mode: 'on-demand' (fast, cashier flow with 0 upfront reads) or 'full-school' (loads scoped records for school-wide auditing)
  const [ledgerMode, setLedgerMode] = useState<'on-demand' | 'full-school'>('on-demand');
  const [cachedStudentRecords, setCachedStudentRecords] = useState<Record<string, FinancialRecord[]>>({});

  // -------------------------------------------------------------------------------------------------
  // 2-TIER PRECISION FINANCIAL LEDGER QUERIES
  // Guarantees 100% accurate balances with ZERO prior debt cut-off while saving 98%+ Firestore reads.
  // Tier 1: All active unsettled debts/arrears across entire school history (ensures zero debt is lost)
  // Tier 2: All transactions for the selected academic year (bills, payments, receipts, fee streams)
  // -------------------------------------------------------------------------------------------------
  // The full ledger loads EVERY bill of the school (archived ones are dropped in memory), so its totals match
  // the Director dashboard, which is computed from the same set on the server. The old two-query load
  // (status Unpaid/Overdue + this year's bills) missed older bills marked 'Partially Paid' or 'Pending' that
  // still had a balance, and every older over-paid bill (parents' credit), so debts and credits came out
  // lower here than on the Director dashboard.
  // After backfill-term-stamps.js --apply every bill carries isArchived, and only OPEN bills are read
  // (archived/closed terms are skipped), so the load stays small once terms are closed.
  const billsHaveArchiveFlag = schoolSettings?.billsHaveArchiveFlag === true;
  const unpaidDebtsQuery = useMemoFirebase(() => (firestore && schoolId && ledgerMode === 'full-school' && !viewTermId) ? (
    billsHaveArchiveFlag
      ? query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId), where('isArchived', '==', false))
      : query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId))
  ) : null, [firestore, schoolId, ledgerMode, viewTermId, billsHaveArchiveFlag]);
  const { data: unpaidRecords, isLoading: isLoadingUnpaidRecords, forceRefetch: refetchUnpaid } = useCollection<FinancialRecord>(unpaidDebtsQuery);

  const yearVariations = useMemo(() => {
    const yr = normalizeAcademicYear(effectiveAcademicYear);
    const withSlash = yr.replace('-', '/');
    const withSpacesHyphen = yr.replace('-', ' - ');
    const withSpacesSlash = yr.replace('-', ' / ');
    return [yr, withSlash, withSpacesHyphen, withSpacesSlash, effectiveAcademicYear].filter((v, i, a) => Boolean(v) && a.indexOf(v) === i);
  }, [effectiveAcademicYear]);

  // Not needed any more: the query above already loads every bill (kept as a no-op so nothing else changes).
  const yearRecordsQuery = useMemoFirebase(() => null as any, [firestore, schoolId, ledgerMode, yearVariations, viewTermId]);
  const { data: yearRecords, isLoading: isLoadingYearRecords, forceRefetch: refetchYear } = useCollection<FinancialRecord>(yearRecordsQuery);

  // A closed term: exactly the bills its rollover archived (read-only view).
  const closedTermQuery = useMemoFirebase(() => (firestore && schoolId && ledgerMode === 'full-school' && viewTermId) ? query(
    collection(firestore, 'financialRecords'),
    where('schoolId', '==', schoolId),
    where('closedInTermId', '==', viewTermId)
  ) : null, [firestore, schoolId, ledgerMode, viewTermId]);
  const { data: closedTermRecords, isLoading: isLoadingClosedTerm } = useCollection<FinancialRecord>(closedTermQuery);

  // Deduplicated unified dataset from Tier 1 and Tier 2
  const records = useMemo(() => {
    if (ledgerMode !== 'full-school') return null;
    if (viewTermId) return (closedTermRecords || []).filter(r => isVisibleInLedger(r, viewTermId));
    const map = new Map<string, FinancialRecord>();
    (yearRecords || []).forEach(r => {
      if (r.id) map.set(r.id, r);
    });
    (unpaidRecords || []).forEach(r => {
      if (r.id) map.set(r.id, r);
    });
    return Array.from(map.values()).filter(r => isVisibleInLedger(r, null));
  }, [ledgerMode, yearRecords, unpaidRecords, viewTermId, closedTermRecords]);

  const isLoadingRecords = viewTermId ? isLoadingClosedTerm : (isLoadingUnpaidRecords || isLoadingYearRecords);
  const isLedgerLoaded = Boolean(ledgerMode === 'full-school' && !isLoadingRecords && records);

  const forceRefetch = useCallback(() => {
    if (refetchUnpaid) refetchUnpaid();
    if (refetchYear) refetchYear();
  }, [refetchUnpaid, refetchYear]);

  // Daily audit quota for loading full-school financial ledger (protects Firestore read limits)
  // Quota: 1 audit/day for Accountants, 2 audits/day for Directors/Administrators
  const isDirectorOrAdmin = Boolean(isDirectorOrAdminRole); // ledger-audit allowance (unchanged)
  const userMaxAudits = isDirectorOrAdmin ? 2 : 1;
  const todayStr = useMemo(() => format(new Date(), 'yyyy-MM-dd'), []);

  const currentQuota = useMemo(() => {
    const q = schoolSettings?.dailyLedgerAuditQuota;
    if (q && q.date === todayStr) {
      return {
        date: todayStr,
        accountantAudits: typeof q.accountantAudits === 'number' ? q.accountantAudits : 0,
        directorAudits: typeof q.directorAudits === 'number' ? q.directorAudits : 0,
        lastAuditedBy: q.lastAuditedBy,
        lastAuditedRole: q.lastAuditedRole,
      };
    }
    return {
      date: todayStr,
      accountantAudits: 0,
      directorAudits: 0,
      lastAuditedBy: undefined,
      lastAuditedRole: undefined,
    };
  }, [schoolSettings?.dailyLedgerAuditQuota, todayStr]);

  const userAuditsUsed = isDirectorOrAdmin ? currentQuota.directorAudits : currentQuota.accountantAudits;
  const userAuditsRemaining = Math.max(0, userMaxAudits - userAuditsUsed);
  const isQuotaExhausted = userAuditsRemaining <= 0;
  const [isUpdatingQuota, setIsUpdatingQuota] = useState(false);

  const handleRequestFullLedger = useCallback(async () => {
    if (ledgerMode === 'full-school') return;

    if (isQuotaExhausted) {
      toast({
        variant: 'destructive',
        title: 'Daily Audit Limit Reached',
        description: isDirectorOrAdmin
          ? `Your school has reached the daily limit of ${userMaxAudits} full-ledger audits for Directors/Administrators. Instant summaries and student balance lookups remain active.`
          : `Accountants are limited to ${userMaxAudits} full-ledger audit per day to prevent database read spikes. Contact your Director if an additional school-wide audit is urgently required today.`,
      });
      return;
    }

    if (!firestore || !schoolId) {
      setLedgerMode('full-school');
      return;
    }

    setIsUpdatingQuota(true);
    try {
      const today = format(new Date(), 'yyyy-MM-dd');
      const latestQuota = schoolSettings?.dailyLedgerAuditQuota?.date === today
        ? schoolSettings.dailyLedgerAuditQuota
        : { accountantAudits: 0, directorAudits: 0 };

      const newAccountantAudits = isDirectorOrAdmin
        ? (latestQuota.accountantAudits || 0)
        : (latestQuota.accountantAudits || 0) + 1;
      const newDirectorAudits = isDirectorOrAdmin
        ? (latestQuota.directorAudits || 0) + 1
        : (latestQuota.directorAudits || 0);

      await setDoc(
        doc(firestore, 'schoolSettings', schoolId),
        {
          dailyLedgerAuditQuota: {
            date: today,
            accountantAudits: newAccountantAudits,
            directorAudits: newDirectorAudits,
            lastAuditedBy: user?.displayName || user?.email || (isDirectorOrAdmin ? 'Director' : 'Accountant'),
            lastAuditedRole: isDirectorOrAdmin ? 'Director/Admin' : 'Accountant',
            lastAuditedAt: serverTimestamp(),
          },
        },
        { merge: true }
      );

      setLedgerMode('full-school');
      toast({
        title: 'Full School Ledger Loaded',
        description: `Full ledger loaded successfully. You have ${Math.max(0, userAuditsRemaining - 1)} audit(s) remaining today.`,
      });
    } catch (err: any) {
      console.error('Error recording daily audit quota:', err);
      setLedgerMode('full-school');
      toast({
        title: 'Full School Ledger Loaded',
        description: 'School financial records retrieved.',
      });
    } finally {
      setIsUpdatingQuota(false);
    }
  }, [ledgerMode, isQuotaExhausted, isDirectorOrAdmin, userMaxAudits, firestore, schoolId, schoolSettings?.dailyLedgerAuditQuota, user?.displayName, user?.email, userAuditsRemaining, toast]);

  // Pre-aggregated single summary document subscriptions (cost: 1 Firestore read)
  // Primary: dashboard_summaries/{schoolId} (central server-aggregated cache)
  const { summary: dashboardSummary, isLoading: isLoadingDashboardSummary } = useDashboardSummary(schoolId);
  const isLoadingSummary = isLoadingDashboardSummary;

  const preAggregatedBilling = useMemo(() => {
    const fin = (dashboardSummary as any)?.financials || {};
    const aging = (dashboardSummary as any)?.debtAging || {};

    // Read the server summary exactly like the Director and Accountant dashboards (src/lib/finance-summary).
    const yp = summaryYearPerformance(dashboardSummary, effectiveAcademicYear);
    const rawGross = summaryGrossDebt(dashboardSummary);
    const rawCredits = (aging.overpayments ?? fin.advancePayments ?? fin.overpayments ?? null) !== null ? summaryCredits(dashboardSummary) : null;
    const rawCollected = yp ? yp.paid : (fin.totalRevenue ?? fin.totalCollectedThisTerm ?? null);
    const rawRate = yp ? yp.rate : (fin.collectionRate ?? null);
    const rawBilled = yp ? yp.billed : (fin.totalBilled ?? null);

    const hasData = rawGross !== null || rawCollected !== null || rawRate !== null;

    const totalGross = rawGross !== null ? Number(rawGross) : 0;
    const totalCredits = rawCredits !== null ? Number(rawCredits) : 0;
    const totalColl = rawCollected !== null ? Number(rawCollected) : 0;
    const netOutstanding = Math.max(0, totalGross - totalCredits);
    
    let rate = rawRate !== null ? Number(rawRate) : null;
    if (rate === null && (totalGross + totalColl) > 0) {
      rate = (totalColl / (totalGross + totalColl)) * 100;
    }

    const streamDebts = fin.streamDebts || {
      tuition: fin.outstandingTuition || 0,
      canteen: fin.outstandingCanteen || 0,
      transport: fin.outstandingTransport || 0,
      other: fin.otherDebt || 0
    };

    return {
      hasData,
      totalGrossOutstanding: totalGross,
      totalAdvanceCredits: totalCredits,
      netOutstanding,
      totalCollected: totalColl,
      overallCollectionRate: rate,
      totalBilled: rawBilled !== null ? Number(rawBilled) : (totalGross + totalColl),
      streamDebts,
      debtSplit: summaryDebtSplit(dashboardSummary, effectiveAcademicYear),
    };
  }, [dashboardSummary, effectiveAcademicYear]);

  const waiverRequestsQuery = useMemoFirebase(() => (firestore && schoolId) ? query(collection(firestore, 'waiverRequests'), where('schoolId', '==', schoolId), where('status', '==', 'Pending')) : null, [firestore, schoolId]);
  const { data: pendingWaivers, forceRefetch: refetchWaivers } = useCollection<any>(waiverRequestsQuery);
  
  // Dedicated real-time query for reversal requests awaiting Director approval (0 to a few reads, independent of heavy ledger)
  const pendingReversalsQuery = useMemoFirebase(
    () => (firestore && schoolId) ? query(
      collection(firestore, 'financialRecords'),
      where('schoolId', '==', schoolId),
      where('status', '==', 'Pending Reversal')
    ) : null,
    [firestore, schoolId]
  );
  const { data: directPendingReversals, isLoading: isLoadingPendingReversals, forceRefetch: refetchPendingReversals } = useCollection<FinancialRecord>(pendingReversalsQuery);

  const combinedRefetch = useCallback(() => {
      forceRefetch();
      refetchWaivers();
      refetchPendingReversals();
  }, [forceRefetch, refetchWaivers, refetchPendingReversals]);

  const handleRecordUpdate = useCallback(async (targetStudentId?: string) => {
    if (ledgerMode === 'full-school') {
      forceRefetch();
      return;
    }
    const studentToFetch = targetStudentId || dialogState.record?.studentId || editingRecord?.studentId;
    if (studentToFetch && firestore && schoolId) {
      try {
        const q = query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId), where('studentId', '==', studentToFetch));
        const snap = await getDocs(q);
        const fetched = snap.docs.map(d => ({ id: d.id, ...d.data() } as FinancialRecord));
        setCachedStudentRecords(prev => ({
          ...prev,
          [studentToFetch]: fetched
        }));
      } catch (e) {
        console.error('Error updating cached student record:', e);
      }
    }
    forceRefetch();
  }, [ledgerMode, forceRefetch, dialogState.record, editingRecord, firestore, schoolId]);
  
  // The student list comes from ONE roster document (studentRoster/{schoolId}, kept up to date by the server)
  // instead of reading every student document through a live listener (which also re-read on every change).
  // If the roster is not available yet (before the first rebuild, or a very large school), the page falls
  // back to reading the students collection once, as before.
  const [rosterStudents, setRosterStudents] = useState<Student[] | null>(null);
  const [rosterChecked, setRosterChecked] = useState(false);
  const loadRoster = useCallback(async () => {
    if (!firestore || !schoolId) return;
    try {
      const snap = await getDoc(doc(firestore, 'studentRoster', schoolId));
      const data: any = snap.exists() ? snap.data() : null;
      if (data && !data.tooLarge && data.students && typeof data.students === 'object') {
        setRosterStudents(Object.entries(data.students).map(([id, v]: [string, any]) => ({ id, schoolId, ...v } as Student)));
      } else {
        setRosterStudents(null);
      }
    } catch {
      setRosterStudents(null);
    } finally {
      setRosterChecked(true);
    }
  }, [firestore, schoolId]);
  useEffect(() => { loadRoster(); }, [loadRoster]);
  const rawStudentsQuery = useMemoFirebase(() => (firestore && schoolId && rosterChecked && !rosterStudents) ? query(collection(firestore, 'students'), where('schoolId', '==', schoolId)) : null, [firestore, schoolId, rosterChecked, rosterStudents]);
  const { data: queriedStudents, isLoading: isLoadingQueriedStudents } = useCollection<Student>(rawStudentsQuery);
  const rawStudents = rosterStudents ?? queriedStudents;
  const isLoadingStudents = !rosterChecked || (!rosterStudents && isLoadingQueriedStudents);

  const sponsorsQuery = useMemoFirebase(() => (firestore && schoolId) ? query(collection(firestore, 'sponsors'), where('schoolId', '==', schoolId)) : null, [firestore, schoolId]);
  const { data: sponsorsList, forceRefetch: refetchSponsors } = useCollection<any>(sponsorsQuery);
  
  const students = useMemo(() => {
      if (!rawStudents) return [];
      // Same rule as the Director dashboard summary: active (or no status) and not archived.
      return rawStudents.filter(s => (s.enrollmentStatus === 'Active' || !s.enrollmentStatus) && (s as any).isArchived !== true);
  }, [rawStudents]);
  // Financial identity (BILL-17): every record is attributed to at most one student of this school.
  const identityIndex = useMemo(() => (rawStudents && rawStudents.length ? buildIdentityIndex(rawStudents as any[], schoolId) : null), [rawStudents, schoolId]);

  const classesQuery = useMemoFirebase(() => (firestore && schoolId) ? query(collection(firestore, 'classes'), where('schoolId', '==', schoolId)) : null, [firestore, schoolId]);
  const { data: classes } = useCollection<Class>(classesQuery);

  // Parents are read only when Parent Debt Letters is opened (they were read on every visit to this page).
  const needParents = parentLettersOpen || activePrintType === 'parent-letter';
  const parentsQuery = useMemoFirebase(() => (firestore && schoolId && needParents) ? query(collection(firestore, 'parents'), where('schoolId', '==', schoolId)) : null, [firestore, schoolId, needParents]);
  const { data: parents, isLoading: isLoadingParents } = useCollection<any>(parentsQuery);

  // Records that cannot be attributed to exactly one student (shared or unknown identifier): never counted for a
  // student, never silently dropped — shown to the accounts office with their total.
  const unattributed = useMemo(() => {
    if (!isLedgerLoaded || !records || !identityIndex) return null;
    const open = records.filter(r => r.status !== 'Pending Reversal' && (r as any).isArchived !== true);
    const a = attributeRecords(open, identityIndex);
    const bal = (list: FinancialRecord[]) => Math.round(list.reduce((t, r) => t + (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0), 0) * 100) / 100;
    return { ambiguous: a.ambiguous.length, ambiguousBalance: bal(a.ambiguous), unmatched: a.unmatched.length, unmatchedBalance: bal(a.unmatched) };
  }, [isLedgerLoaded, records, identityIndex]);

  // Debtors from the loaded school ledger (with the fee breakdown).
  const ledgerDebtors = useMemo((): any[] => {
    if (!students || !records) return [];

    const studentRecordsMap: Record<string, FinancialRecord[]> = {};
    records.forEach(r => {
      if (r.status === 'Pending Reversal') return;
      // A closed term's bills are archived; what was left on them is on the Brought Forward bill already.
      if ((r as any).isArchived === true) return;
      const who = identityIndex ? resolveRecordOwner(r, identityIndex) : null;
      const key = who ? (who.status === 'resolved' ? who.owner : '') : r.studentId;
      if (!key) return; // shared or unknown identifier: listed as unattributed, never counted for a student
      if (!studentRecordsMap[key]) studentRecordsMap[key] = [];
      studentRecordsMap[key].push(r);
    });

    return students.map(s => {
      const sKeys = identityIndex ? [ownerKeyOf(s)] : [s.id, s.uid, s.studentId, (s as any).admissionNo, (s as any).admissionNumber].filter(Boolean);
      const seenIds = new Set<string>();
      const recs: FinancialRecord[] = [];
      sKeys.forEach(k => {
        (studentRecordsMap[k] || []).forEach(r => {
          const recKey = r.id || `${r.studentId}-${r.billedAmount}-${(r as any).date || (r as any).dueDate || ''}`;
          if (!seenIds.has(recKey)) {
            seenIds.add(recKey);
            recs.push(r);
          }
        });
      });

      const totalBilled = recs.reduce((sum, r) => sum + (Number(r.billedAmount) || 0), 0);
      const totalPaid = recs.reduce((sum, r) => sum + (Number(r.amountPaid) || 0) + (Number(r.waiverAmount) || 0), 0);
      const balance = totalBilled - totalPaid;

      const tuitionDebt = recs.filter(r => (r.type || '').toLowerCase().includes('tuition')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
      const canteenDebt = recs.filter(r => (r.type || '').toLowerCase().includes('canteen')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
      const transportDebt = recs.filter(r => (r.type || '').toLowerCase().includes('transport')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
      const otherDebt = balance - tuitionDebt - canteenDebt - transportDebt;

      return {
        student: s,
        balance,
        breakdown: {
          tuition: Math.max(0, tuitionDebt),
          canteen: Math.max(0, canteenDebt),
          transport: Math.max(0, transportDebt),
          other: Math.max(0, otherDebt)
        }
      };
    }).filter(d => d.balance > 0.009 && d.balance >= minDebt);
  }, [students, records, minDebt]);

  const sponsorsWithBalances = useMemo(() => {
      if (!sponsorsList || !students || !records) return [];
      
      const studentSponsorMap = new Map<string, string>();
      students.forEach(s => {
          if (s.isSponsored && s.sponsorId) {
              if (s.id) studentSponsorMap.set(s.id, s.sponsorId);
              if (s.uid) studentSponsorMap.set(s.uid, s.sponsorId);
              if (s.studentId) studentSponsorMap.set(s.studentId, s.sponsorId);
          }
      });
      
      const sponsorBalances = new Map<string, number>();
      records.forEach(r => {
          if (r.status === 'Pending Reversal') return;
          const sId = studentSponsorMap.get(r.studentId);
          if (sId) {
              const balance = (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0);
              if (balance > 0) {
                  sponsorBalances.set(sId, (sponsorBalances.get(sId) || 0) + balance);
              }
          }
      });
      
      return (sponsorsList || []).filter(Boolean).map((sp: any) => {
          const outstanding = sponsorBalances.get(sp.id) || 0;
          const sponsoredCount = students.filter(s => s.isSponsored && s.sponsorId === sp.id).length;
          
          const hasBills = records.some(r => {
              if (r.status === 'Pending Reversal') return false;
              const sId = studentSponsorMap.get(r.studentId);
              return sId === sp.id;
          });

          return {
              ...sp,
              outstanding,
              sponsoredCount,
              hasBills
          };
      });
  }, [sponsorsList, students, records]);

  const selectedSponsor = useMemo(() => {
      return sponsorsList?.find((sp: any) => sp.id === selectedSponsorIdForStudents);
  }, [sponsorsList, selectedSponsorIdForStudents]);

  const sponsoredStudentsBreakdown = useMemo(() => {
      if (!selectedSponsorIdForStudents || !students || !records) return [];
      
      const list = students.filter(s => s.isSponsored && s.sponsorId === selectedSponsorIdForStudents);
      
      return list.map(s => {
          const studentRecords = records.filter(r => r.studentId === s.uid && r.status !== 'Pending Reversal');
          
          const tuition = studentRecords.filter(r => r.type.toLowerCase().includes('tuition')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
          const canteen = studentRecords.filter(r => r.type.toLowerCase().includes('canteen')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
          const transport = studentRecords.filter(r => r.type.toLowerCase().includes('transport')).reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
          const total = studentRecords.reduce((sum, r) => sum + (Number(r.billedAmount) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0)), 0);
          const other = total - tuition - canteen - transport;
          const classObj = classes?.find(c => c.id === s.classId);

          return {
              student: s,
              className: classObj?.name || 'Unplaced',
              tuition: Math.max(0, tuition),
              canteen: Math.max(0, canteen),
              transport: Math.max(0, transport),
              other: Math.max(0, other),
              total: Math.max(0, total)
          };
      });
  }, [selectedSponsorIdForStudents, students, records, classes]);

  const classesMap = useMemo(() => {
    const map = new Map<string, string>();
    (classes || []).forEach(c => map.set(c.id, c.name));
    return map;
  }, [classes]);

  const handleDownloadDebtorsPdf = async (openForPrint = false) => {
    // Open the tab synchronously (inside the click) so pop-up blockers allow it.
    const win = openForPrint ? window.open('', '_blank') : null;
    try {
      const { buildDebtorsPdf } = await import('@/lib/debtors-pdf');
      const toRow = (d: any) => ({
        studentId: String(d.student.studentId || d.student.admissionNo || d.student.admissionNumber || ''),
        name: `${d.student.firstName || ''} ${d.student.lastName || ''}`.trim(),
        breakdown: d.breakdown ? { tuition: d.breakdown.tuition, canteen: d.breakdown.canteen, transport: d.breakdown.transport, other: d.breakdown.other } : null,
        className: classesMap.get(d.student.classId) || '',
        oldestOverdueDays: d.oldestOverdueDays || null,
        balance: d.balance,
      });
      const sections = (classesToPrint || []).filter(Boolean).map((c: any) => ({ className: c.name, rows: (classGroupedDebtors[c.id] || []).map(toRow) }));
      const doc = buildDebtorsPdf({ schoolName: String(schoolName || 'School'), sections, hasBreakdown: debtorsHaveBreakdown, pagePerClass: printMode !== 'whole-school-grouped' });
      const label = String(schoolName || 'School').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_');
      const fileName = `${label}_Debtors_List_${format(new Date(), 'yyyy-MM-dd')}.pdf`;
      if (openForPrint && win) {
        // Print from the PDF viewer: no browser header/footer, and nothing else from the app can leak onto the page.
        win.location.href = URL.createObjectURL(doc.output('blob'));
        toast({ title: 'Debtors list ready', description: 'Press Ctrl+P in the new tab to print.' });
      } else {
        doc.save(fileName);
        toast({ title: 'PDF downloaded', description: `${sections.reduce((n: number, x: any) => n + x.rows.length, 0)} debtors.` });
      }
    } catch (e) {
      win?.close();
      console.error(e);
      toast({ variant: 'destructive', title: 'Could not create PDF', description: 'Please try again or use Print.' });
    }
  };

  const handlePrintDebtorsList = () => { void handleDownloadDebtorsPdf(true); };

  // Reads this family's open bills (a few reads) so the letter is right even when the school ledger is not
  // loaded (before, the letter showed GH₵0 and "no outstanding balance" unless the whole ledger was loaded).
  const [letterRecords, setLetterRecords] = useState<FinancialRecord[] | null>(null);
  const [isPreparingLetter, setIsPreparingLetter] = useState(false);
  const handlePrintParentLetter = async (parentId: string) => {
    if (!firestore || !schoolId) return;
    const parent = (parents || []).find((p: any) => p.id === parentId || p.uid === parentId);
    if (!parent) return;
    setIsPreparingLetter(true);
    try {
      const kids = (students || []).filter(s => (parent.studentIds || []).includes(s.uid) || (parent.studentIds || []).includes(s.id));
      const keys = Array.from(new Set(kids.flatMap(s => [s.uid, s.id, s.studentId, (s as any).admissionNo, (s as any).admissionNumber]).filter(Boolean).map(String)));
      const out = new Map<string, FinancialRecord>();
      for (let i = 0; i < keys.length; i += 30) {
        const snap = await getDocs(query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId), where('studentId', 'in', keys.slice(i, i + 30))));
        snap.docs.forEach(d => out.set(d.id, { id: d.id, ...d.data() } as FinancialRecord));
      }
      setLetterRecords(Array.from(out.values()).filter(r => (r as any).isArchived !== true && r.status !== 'Pending Reversal'));
      setSelectedParentIdForPrint(parentId);
      setActivePrintType('parent-letter');
      setParentLettersOpen(false);
      setTimeout(() => { window.print(); }, 300);
    } catch (err: any) {
      toast({ variant: 'destructive', title: 'Could not prepare the letter', description: err?.message || 'Please try again.' });
    } finally {
      setIsPreparingLetter(false);
    }
  };

  const canAccess = 
    role === 'Director' || 
    role === 'Accountant' || 
    profile?.role === 'Director' ||
    profile?.email?.toLowerCase() === 'jamesgambrah@gmail.com' ||
    user?.email?.toLowerCase() === 'jamesgambrah@gmail.com' ||
    user?.uid === 'L4oE5XWweKRYrhtIXn6hB8IDHBC2';

  const isLoading = isLoadingRecords || isLoadingStudents;

  const activeTermStamp = useMemo(
    () => currentTermFromProfile(schoolProfile) || currentTermFromProfile(schoolSettings),
    [schoolProfile, schoolSettings]
  );

  const advisoryActiveRecords = useMemo(() => {
    if (!isLedgerLoaded || !records || !students) return [];
    const activeStudentIds = new Set(
      students
        .flatMap(s => [s.uid, s.id, s.studentId, (s as any).admissionNo, (s as any).admissionNumber])
        .filter(Boolean)
    );
    const activeOwners = new Set(students.map(s => ownerKeyOf(s as any)).filter(Boolean));
    // "Current Term Only" compares canonical term ids (e.g. "2026-2027_T1"). The old text match compared
    // "first term" with ids like "2026-2027_t1" (never equal, so stamped bills vanished) and matched every
    // year's "First Term" (so last year's first-term bills were counted as this term's).
    const termStartMs = (() => {
      const raw = schoolProfile?.termStartDate || schoolSettings?.termStartDate;
      const t = raw ? new Date(`${raw}T00:00:00`).getTime() : NaN;
      return isNaN(t) ? 0 : t;
    })();

    return records.filter(r => {
      if (r.status === 'Pending Reversal') return false;
      if (activeStudentIds.size > 0 && r.studentId) {
        // Attributed records follow their student; a record under a shared number (not attributed to anyone)
        // is still a school obligation; an unknown identifier is treated as before.
        const who = identityIndex ? resolveRecordOwner(r, identityIndex) : null;
        if (who && who.status === 'resolved') { if (!activeOwners.has(who.owner)) return false; }
        else if (!(who && who.status === 'ambiguous') && !activeStudentIds.has(r.studentId)) return false;
      }
      if (advisoryScope === 'current-term' && activeTermStamp) {
        // Balances carried into this term (Arrears / Credit Brought Forward, opening balances) belong to it.
        if (isCarriedIntoTerm(r)) return true;
        const st = termStampOfRecord(r);
        if (st) return st.termId === activeTermStamp.termId;
        // No term on the bill (older daily charges): use its date when the term start date is known.
        if (!termStartMs) return true;
        return recordDateMs(r) >= termStartMs;
      }
      return true;
    });
  }, [isLedgerLoaded, records, students, advisoryScope, schoolSettings, schoolProfile, activeTermStamp]);

  // Collection performance (revenue, billed, collection rate, per-fee rates) is measured on ONE consistent set
  // of bills: this term's (Current Term Only) or this academic year's (All-Time). Open bills from earlier
  // years are still in the debt figures, but not in the rate: their fully-paid siblings are not loaded, so
  // including them made the rate look worse than it is.
  const performanceRecords = useMemo(() => {
    if (advisoryScope === 'current-term') return advisoryActiveRecords;
    const year = normalizeAcademicYear(effectiveAcademicYear) || activeTermStamp?.academicYear || normalizeAcademicYear(activeAcademicYear);
    if (!year) return advisoryActiveRecords;
    return advisoryActiveRecords.filter(r => {
      const st = termStampOfRecord(r);
      const ry = st?.academicYear || normalizeAcademicYear((r as any).academicYear);
      return ry === year;
    });
  }, [advisoryActiveRecords, advisoryScope, activeTermStamp, activeAcademicYear, effectiveAcademicYear]);

  const dashboardStats = useMemo(() => {
    if (isLedgerLoaded && advisoryActiveRecords.length > 0) {
      let totalPaid = 0, outstandingTuition = 0, outstandingCanteen = 0, outstandingTransport = 0, otherDebt = 0, totalBilled = 0, totalWaived = 0;
      let advancePayments = 0, earlierYearsDebt = 0;
      const inPerformance = new Set(performanceRecords);

      // Revenue and billing come from the performance set (this term / this academic year) ...
      for (const record of performanceRecords) {
          totalPaid += Number(record.amountPaid) || 0;
          totalBilled += Number(record.billedAmount) || 0;
          totalWaived += Number(record.waiverAmount) || 0;
      }

      // ... debts and credits from every open bill in scope (including older years' unpaid bills).
      for (const record of advisoryActiveRecords) {
          const billed = Number(record.billedAmount) || 0;
          const paid = Number(record.amountPaid) || 0;
          const waiver = Number(record.waiverAmount) || 0;
          const balance = billed - paid - waiver;
          if (balance > 0.01 && !inPerformance.has(record)) earlierYearsDebt += balance;
          
          if (balance > 0.01) {
              const type = (record.type || '').toLowerCase();
              if (type.includes('tuition')) outstandingTuition += balance;
              else if (type.includes('canteen')) outstandingCanteen += balance;
              else if (type.includes('transport')) outstandingTransport += balance;
              else otherDebt += balance;
          } else if (balance < -0.01) {
              advancePayments += Math.abs(balance);
          }
      }
      const totalOutstanding = outstandingTuition + outstandingCanteen + outstandingTransport + otherDebt;
      const netOutstanding = Math.max(0, totalOutstanding - advancePayments);

      return { 
          totalRevenue: totalPaid, 
          totalOutstanding, 
          advancePayments,
          netOutstanding,
          outstandingTuition, 
          outstandingCanteen, 
          outstandingTransport, 
          otherDebt,
          totalBilled,
          totalWaived,
          earlierYearsDebt
      };
    }

    if (preAggregatedBilling.hasData) {
      return { 
        totalRevenue: preAggregatedBilling.totalCollected, 
        totalOutstanding: preAggregatedBilling.totalGrossOutstanding, 
        advancePayments: preAggregatedBilling.totalAdvanceCredits,
        netOutstanding: preAggregatedBilling.netOutstanding,
        outstandingTuition: preAggregatedBilling.streamDebts.tuition || 0, 
        outstandingCanteen: preAggregatedBilling.streamDebts.canteen || 0, 
        outstandingTransport: preAggregatedBilling.streamDebts.transport || 0, 
        otherDebt: preAggregatedBilling.streamDebts.other || 0, 
        totalBilled: preAggregatedBilling.totalBilled,
        totalWaived: 0,
        earlierYearsDebt: preAggregatedBilling.debtSplit ? preAggregatedBilling.debtSplit.earlier + preAggregatedBilling.debtSplit.unfiled : 0
      };
    }

    return { 
      totalRevenue: 0, 
      totalOutstanding: 0, 
      advancePayments: 0,
      netOutstanding: 0,
      outstandingTuition: 0, 
      outstandingCanteen: 0, 
      outstandingTransport: 0, 
      otherDebt: 0, 
      totalBilled: 0,
      totalWaived: 0,
      earlierYearsDebt: 0
    };
  }, [isLedgerLoaded, advisoryActiveRecords, performanceRecords, preAggregatedBilling]);

  const hasDisplayStats = isLedgerLoaded || preAggregatedBilling.hasData;
  // Per-fee debts are in the server summary too (1 read), so they show without loading the full ledger.
  const hasStreamSummary = !isLedgerLoaded && Boolean((dashboardSummary as any)?.financials?.streamDebts);

  // Every student's balance from ONE document (studentBalances/{schoolId}), kept up to date by the server.
  // Opening Student Billing costs 1 read for all balances instead of reading any bills, so the list can show
  // balances and put the highest debts first. A student's full ledger is still read only when opened.
  const [balanceIndex, setBalanceIndex] = useState<{ byStudent?: Record<string, { debt?: number; credit?: number }>; updatedAt?: any } | null>(null);
  const [loadingBalanceIndex, setLoadingBalanceIndex] = useState(false);
  const [balanceIndexIssue, setBalanceIndexIssue] = useState<'missing' | 'denied' | null>(null);
  const loadBalanceIndex = useCallback(async () => {
    if (!firestore || !schoolId) return;
    setLoadingBalanceIndex(true);
    try {
      const snap = await getDoc(doc(firestore, 'studentBalances', schoolId));
      setBalanceIndex(snap.exists() ? (snap.data() as any) : null);
      setBalanceIndexIssue(snap.exists() ? null : 'missing');
    } catch (e: any) {
      setBalanceIndex(null); // no access or not built yet: the list falls back to "View Ledger & Balance"
      setBalanceIndexIssue(String(e?.code || e?.message || '').includes('permission') ? 'denied' : 'missing');
    } finally {
      setLoadingBalanceIndex(false);
    }
  }, [firestore, schoolId]);
  useEffect(() => { loadBalanceIndex(); }, [loadBalanceIndex]);
  const balanceIndexUpdated = useMemo(() => {
    const t: any = balanceIndex?.updatedAt;
    const ms = t?.toMillis?.() ?? (t?.seconds ? t.seconds * 1000 : 0);
    return ms ? new Date(ms) : null;
  }, [balanceIndex]);

  // Per-student figures from the balance index (no bill reads): debt, credit, aging, oldest unpaid bill and
  // this academic year's billed/paid/waived. Used by the aged-debt call list, debt aging and class pace
  // when the full ledger has not been loaded.
  const indexRows = useMemo(() => {
    const map: any = balanceIndex?.byStudent;
    if (!map || viewTermId || !students) return null;
    const year = normalizeAcademicYear(effectiveAcademicYear) || activeTermStamp?.academicYear || '';
    const now = Date.now();
    return students.map(student => {
      // Only identifiers that belong to this student alone (a shared number is not added to anyone).
      const keys = identityIndex ? lookupKeysOf(student as any, identityIndex) : Array.from(new Set([student.id, student.uid, student.studentId, (student as any).admissionNo, (student as any).admissionNumber].filter(Boolean).map(String)));
      let debt = 0, credit = 0, c = 0, a30 = 0, a60 = 0, a90 = 0, oldest = 0, yb = 0, yp = 0, yw = 0;
      keys.forEach(k => {
        const e = map[k];
        if (!e) return;
        debt += Number(e.debt) || 0;
        credit += Number(e.credit) || 0;
        c += Number(e.aging?.c) || 0; a30 += Number(e.aging?.a30) || 0; a60 += Number(e.aging?.a60) || 0; a90 += Number(e.aging?.a90) || 0;
        if (e.oldestDue && (!oldest || e.oldestDue < oldest)) oldest = Number(e.oldestDue);
        const y = year ? e.years?.[year] : null;
        if (y) { yb += Number(y.b) || 0; yp += Number(y.p) || 0; yw += Number(y.w) || 0; }
      });
      // Aging is refreshed nightly; debt is live. New bills since then count as "not yet due", and if
      // payments since then reduced the debt, the aged amounts are scaled down to match.
      const aged = c + a30 + a60 + a90;
      const scale = aged > debt && aged > 0 ? debt / aged : 1;
      const aging = { current: c * scale + Math.max(0, debt - aged), age30: a30 * scale, age60: a60 * scale, age90: a90 * scale };
      const oldestOverdueDays = oldest && debt > 0.01 ? Math.max(0, Math.floor((now - oldest) / 86400000)) : 0;
      return { student, debt, credit, balance: Math.round((debt - credit) * 100) / 100, aging, agedRaw: aged, oldestOverdueDays, yb, yp, yw };
    });
  }, [balanceIndex, viewTermId, students, effectiveAcademicYear, activeTermStamp]);

  // Print Debtors uses the loaded ledger when there is one (fee breakdown), otherwise the balance index
  // (1 read, every pupil). Before, it used only the ledger, so with the ledger unloaded it printed nothing.
  const debtors = useMemo((): any[] => {
    if (isLedgerLoaded) return ledgerDebtors;
    if (!indexRows) return [];
    return indexRows
      .filter((r: any) => r.balance > 0.009 && r.balance >= minDebt)
      .map((r: any) => ({ student: r.student, balance: r.balance, breakdown: null, oldestOverdueDays: r.oldestOverdueDays }));
  }, [isLedgerLoaded, ledgerDebtors, indexRows, minDebt]);
  const debtorsHaveBreakdown = isLedgerLoaded;
  // One pupil's balance for the letters preview: from the loaded ledger, else the balance index.
  const letterBalanceFor = useCallback((s: any): number | null => {
    if (isLedgerLoaded && records) {
      return Math.round(ownRecords(s, records, identityIndex, schoolId).filter(r => r.status !== 'Pending Reversal' && (r as any).isArchived !== true)
        .reduce((sum, r) => sum + (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0), 0) * 100) / 100;
    }
    const row = indexRows?.find((r: any) => r.student.uid === s.uid || r.student.id === s.id);
    return row ? row.balance : null;
  }, [isLedgerLoaded, records, indexRows, identityIndex, schoolId]);

  const classGroupedDebtors = useMemo(() => {
    const groups: Record<string, typeof debtors> = {};
    debtors.forEach(d => {
      const cid = d.student.classId && (classes || []).some(c => c.id === d.student.classId) ? d.student.classId : 'unassigned';
      if (!groups[cid]) groups[cid] = [];
      groups[cid].push(d);
    });
    Object.values(groups).forEach(list => list.sort((x: any, y: any) => `${x.student.lastName} ${x.student.firstName}`.localeCompare(`${y.student.lastName} ${y.student.firstName}`)));
    return groups;
  }, [debtors, classes]);

  const classesToPrint = useMemo(() => {
    if (printMode === 'single-class') {
      return (classes || []).filter(c => c.id === selectedClassId);
    }
    const list = (classes || [])
      .filter(c => (classGroupedDebtors[c.id] || []).length > 0)
      .sort((a, b) => a.name.localeCompare(b.name));
    // Pupils with no (or a deleted) class used to be left off every printed list.
    if ((classGroupedDebtors['unassigned'] || []).length > 0) list.push({ id: 'unassigned', name: 'No class assigned' } as any);
    return list;
  }, [classes, printMode, selectedClassId, classGroupedDebtors]);

  // The aged-debt list, debt aging and class pace work from the balance index too (no full ledger needed).
  const advisoryAvailable = isLedgerLoaded || Boolean(indexRows);
  // The balance index only carries aging once the server has rebuilt it (nightly job / rebuild script, after the
  // functions are deployed). Without it every cedi of debt used to show as "Current (Not Overdue)" — 100%.
  const indexAgingMissing = useMemo(() => {
    if (isLedgerLoaded || !indexRows) return false;
    let debt = 0, aged = 0;
    indexRows.forEach((r: any) => { debt += r.debt || 0; aged += r.agedRaw || 0; });
    return debt > 0.01 && aged < 0.01;
  }, [isLedgerLoaded, indexRows]);

  // --- DEBT AGING CALCULATION ---
  const debtAgingStats = useMemo(() => {
    if (!isLedgerLoaded && indexRows) {
      const t = indexRows.reduce((acc, r) => {
        acc.current += r.aging.current; acc.age30 += r.aging.age30; acc.age60 += r.aging.age60; acc.age90 += r.aging.age90; acc.overpayments += r.credit;
        return acc;
      }, { current: 0, age30: 0, age60: 0, age90: 0, overpayments: 0 });
      const grossTotal = t.current + t.age30 + t.age60 + t.age90;
      return { ...t, grossTotal, total: grossTotal - t.overpayments };
    }
    if (!advisoryActiveRecords.length || !students) return { current: 0, age30: 0, age60: 0, age90: 0, total: 0, overpayments: 0, grossTotal: 0 };
    
    const today = startOfDay(new Date());

    let current = 0; // Due date in the future or today
    let age30 = 0;   // Overdue 1-30 days
    let age60 = 0;   // Overdue 31-60 days
    let age90 = 0;   // Overdue 61+ days
    let overpayments = 0;

    advisoryActiveRecords.forEach(r => {
      const billed = Number(r.billedAmount) || 0;
      const paid = Number(r.amountPaid) || 0;
      const waiver = Number(r.waiverAmount) || 0;
      const balance = billed - paid - waiver;

      if (balance < 0) {
        overpayments += Math.abs(balance);
        return;
      }
      if (balance <= 0.01) return;

      const rawDueDate = r.dueDate || (r as any).date || (r as any).createdAt;
      const dueDate = rawDueDate?.toDate ? rawDueDate.toDate() : (rawDueDate ? new Date(rawDueDate) : null);
      const validDueDate = (dueDate && !isNaN(dueDate.getTime())) ? dueDate : null;

      if (!validDueDate || isAfter(validDueDate, today) || isToday(validDueDate)) {
        current += balance;
      } else {
        const days = differenceInDays(today, validDueDate);
        if (days <= 30) age30 += balance;
        else if (days <= 60) age60 += balance;
        else age90 += balance;
      }
    });

    const total = current + age30 + age60 + age90 - overpayments;
    const grossTotal = current + age30 + age60 + age90;
    return { current, age30, age60, age90, total, overpayments, grossTotal };
  }, [advisoryActiveRecords, students, isLedgerLoaded, indexRows]);

  // --- CLASS COLLECTIONS PACE CALCULATION ---
  const classCollectionsStats = useMemo(() => {
    if (!isLedgerLoaded && indexRows && classes) {
      const byClass: Record<string, { n: number; b: number; p: number; w: number; owed: number }> = {};
      indexRows.forEach(r => {
        const cid = r.student.classId;
        if (!cid) return;
        const e = (byClass[cid] = byClass[cid] || { n: 0, b: 0, p: 0, w: 0, owed: 0 });
        e.n++; e.b += r.yb; e.p += r.yp; e.w += r.yw; e.owed += r.debt;
      });
      return classes.map(c => {
        const e = byClass[c.id] || { n: 0, b: 0, p: 0, w: 0, owed: 0 };
        const netBilled = e.b - e.w;
        return {
          classId: c.id, className: c.name, studentCount: e.n, totalBilled: e.b, totalPaid: e.p, totalWaivers: e.w,
          outstanding: e.owed, rate: netBilled > 0 ? Math.min(100, (e.p / netBilled) * 100) : (e.owed > 0.01 ? 0 : 100),
        };
      }).sort((a, b) => b.rate - a.rate);
    }
    if (!advisoryActiveRecords.length || !students || !classes) return [];

    const studentsByClass: Record<string, Student[]> = {};
    students.forEach(s => {
      if (!studentsByClass[s.classId]) studentsByClass[s.classId] = [];
      studentsByClass[s.classId].push(s);
    });

    const performanceSet = new Set(performanceRecords);
    const recordsByStudent: Record<string, FinancialRecord[]> = {};
    advisoryActiveRecords.forEach(r => {
      const who = identityIndex ? resolveRecordOwner(r, identityIndex) : null;
      const key = who ? (who.status === 'resolved' ? who.owner : '') : r.studentId;
      if (!key) return;
      if (!recordsByStudent[key]) recordsByStudent[key] = [];
      recordsByStudent[key].push(r);
    });

    return classes.map(c => {
      const classStudents = studentsByClass[c.id] || [];
      let totalBilled = 0;
      let totalPaid = 0;
      let totalWaivers = 0;
      let owed = 0;

      classStudents.forEach(s => {
        const sKeys = identityIndex ? [ownerKeyOf(s)] : [s.id, s.uid, s.studentId, (s as any).admissionNo, (s as any).admissionNumber].filter(Boolean);
        const seenIds = new Set<string>();
        sKeys.forEach(k => {
          (recordsByStudent[k] || []).forEach(r => {
            const recKey = r.id || `${r.studentId}-${r.billedAmount}-${(r as any).date || (r as any).dueDate || ''}`;
            if (!seenIds.has(recKey)) {
              seenIds.add(recKey);
              const bal = (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0);
              if (bal > 0.01) owed += bal; // every open bill, like the debt cards
              if (performanceSet.has(r)) { // the rate uses the same bills as the overall gauge
                totalBilled += Number(r.billedAmount) || 0;
                totalPaid += Number(r.amountPaid) || 0;
                totalWaivers += Number(r.waiverAmount) || 0;
              }
            }
          });
        });
      });

      const netBilled = totalBilled - totalWaivers;
      const outstanding = owed;
      const rate = netBilled > 0 ? Math.min(100, (totalPaid / netBilled) * 100) : (owed > 0.01 ? 0 : 100);

      return {
        classId: c.id,
        className: c.name,
        studentCount: classStudents.length,
        totalBilled,
        totalPaid,
        totalWaivers,
        outstanding: outstanding > 0 ? outstanding : 0,
        rate
      };
    }).sort((a, b) => b.rate - a.rate); // default sort by collection rate descending
  }, [advisoryActiveRecords, performanceRecords, students, classes, isLedgerLoaded, indexRows]);


  const studentFinancials = useMemo(() => {
    if (!students) return [];
    
    const recordsByStudent: Record<string, FinancialRecord[]> = {};
    if (records && records.length > 0) {
      records.forEach(r => { 
        // Each record is grouped under the ONE student it belongs to (BILL-17).
        const who = identityIndex ? resolveRecordOwner(r, identityIndex) : null;
        const keys = (who ? (who.status === 'resolved' ? [who.owner] : []) : [r.studentId, (r as any).studentUid, (r as any).uid, (r as any).admissionNumber, (r as any).admissionNo].filter(Boolean)) as string[];
        const seenForThisRecord = new Set<string>();
        keys.forEach(k => {
          if (!seenForThisRecord.has(k)) {
            seenForThisRecord.add(k);
            if (!recordsByStudent[k]) recordsByStudent[k] = []; 
            recordsByStudent[k].push(r); 
          }
        });
      });
    }
    
    return students.map(student => {
      const sKeys = [student.id, student.uid, student.studentId, (student as any).admissionNo, (student as any).admissionNumber].filter(Boolean);
      const seenIds = new Set<string>();
      const studentRecords: FinancialRecord[] = [];
      
      const owner = ownerKeyOf(student as any);
      const ownedHere = (r: FinancialRecord) => {
        if (!identityIndex) return true;
        const w = resolveRecordOwner(r, identityIndex);
        return w.status === 'resolved' && w.owner === owner;
      };
      // Pull from full-school records if available
      (identityIndex ? [owner] : sKeys).forEach(k => {
        (recordsByStudent[k] || []).forEach(r => {
          const recKey = r.id || `${r.studentId}-${r.billedAmount}-${(r as any).date || (r as any).dueDate || ''}`;
          if (!seenIds.has(recKey)) {
            seenIds.add(recKey);
            studentRecords.push(r);
          }
        });
      });

      // Pull from on-demand cached records if available (only those visible in the selected term view)
      sKeys.forEach(k => {
        (cachedStudentRecords[k] || []).filter(r => isVisibleInLedger(r, viewTermId) && ownedHere(r)).forEach(r => {
          const recKey = r.id || `${r.studentId}-${r.billedAmount}-${(r as any).date || (r as any).dueDate || ''}`;
          if (!seenIds.has(recKey)) {
            seenIds.add(recKey);
            studentRecords.push(r);
          }
        });
      });

      const isLoaded = Boolean(records && records.length > 0) || sKeys.some(k => k in cachedStudentRecords) || studentRecords.length > 0;
      // Balance from the server index when this student's ledger has not been opened (current term view only).
      const indexMap = !viewTermId ? balanceIndex?.byStudent : undefined;
      const indexBalance = indexMap
        ? (identityIndex ? lookupKeysOf(student as any, identityIndex) : Array.from(new Set(sKeys.map(String)))).reduce((t, k) => t + (Number(indexMap[k]?.debt) || 0) - (Number(indexMap[k]?.credit) || 0), 0)
        : null;
      const fromIndex = !isLoaded && indexBalance !== null;
      const activeRecords = studentRecords.filter(r => r.status !== 'Pending Reversal');
      const totalBilled = activeRecords.reduce((acc, r) => acc + (Number(r.billedAmount) || 0), 0);
      const totalPaid = activeRecords.reduce((acc, r) => acc + (Number(r.amountPaid) || 0) + (Number(r.waiverAmount) || 0), 0);
      
      // 1. Outstanding Balance Brought Forward:
      // Includes explicit Arrears/Opening records AND any unpaid debt strictly from prior academic years
      const isPastDebtRecord = (r: FinancialRecord) => (
        r.category === 'Arrears' || 
        (r as any).isOpeningBalance === true || 
        (r.title || '').toLowerCase().includes('arrears') ||
        (r.type === 'Other' && (r.description || '').toLowerCase().includes('opening balance')) ||
        (r.type === 'Other' && (r.description || '').toLowerCase().includes('arrears')) ||
        (effectiveAcademicYear && r.academicYear && isPriorAcademicYear(r.academicYear, effectiveAcademicYear) && (Number(r.billedAmount || 0) - Number(r.amountPaid || 0) - Number(r.waiverAmount || 0)) > 0.001)
      );

      const openingArrears = activeRecords
        .filter(isPastDebtRecord)
        .reduce((sum, r) => sum + (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0), 0);

      // 2. Current Year Bills
      const currentTermBilled = activeRecords
        .filter(r => !isPastDebtRecord(r) && (isSameAcademicYear(r.academicYear, effectiveAcademicYear) || !r.academicYear))
        .reduce((sum, r) => sum + (Number(r.billedAmount) || 0), 0);

      // 3. Current Year Paid
      const currentTermPaid = activeRecords
        .filter(r => !isPastDebtRecord(r) && (isSameAcademicYear(r.academicYear, effectiveAcademicYear) || !r.academicYear))
        .reduce((sum, r) => sum + (Number(r.amountPaid) || 0) + (Number(r.waiverAmount) || 0), 0);

      return { 
        student, 
        isLoaded,
        fromIndex,
        hasBalance: isLoaded || fromIndex,
        balance: fromIndex ? Math.round((indexBalance as number) * 100) / 100 : totalBilled - totalPaid, 
        openingArrears: Math.max(0, openingArrears),
        currentTermBilled,
        currentTermPaid,
        hasOverdue: activeRecords.some(r => r.status === 'Overdue'), 
        records: studentRecords 
      };
    }).sort((a, b) => {
      // Highest debt first (students whose balance is known — from the index or an opened ledger).
      if (a.hasBalance && !b.hasBalance) return -1;
      if (!a.hasBalance && b.hasBalance) return 1;
      return b.balance - a.balance;
    });
  }, [records, students, cachedStudentRecords, effectiveAcademicYear, viewTermId, balanceIndex]);

  const filteredStudentsWithBills = useMemo(() => {
    return studentFinancials.filter(sf => {
      if (searchTerm && !searchStudent(sf.student, searchTerm)) return false;
      if (selectedBillingClassId !== 'all' && sf.student.classId !== selectedBillingClassId) return false;
      if (billingStatusFilter === 'debtors') {
        if (sf.hasBalance) return sf.balance > 0.01;
        return true;
      }
      if (billingStatusFilter === 'settled') {
        if (sf.hasBalance) return sf.balance <= 0.01;
        return true;
      }
      return true;
    });
  }, [studentFinancials, searchTerm, selectedBillingClassId, billingStatusFilter]);

  useEffect(() => {
    setBillingPage(1);
  }, [searchTerm, selectedBillingClassId, billingStatusFilter]);

  const totalBillingPages = Math.max(1, Math.ceil(filteredStudentsWithBills.length / (billingPageSize === -1 ? 999999 : billingPageSize)));

  const paginatedStudentsWithBills = useMemo(() => {
    if (billingPageSize === -1) return filteredStudentsWithBills;
    const start = (billingPage - 1) * billingPageSize;
    return filteredStudentsWithBills.slice(start, start + billingPageSize);
  }, [filteredStudentsWithBills, billingPage, billingPageSize]);

  const pendingReversals = useMemo(() => {
    const rawList = directPendingReversals || (records ? records.filter(r => r.status === 'Pending Reversal') : []);
    return [...rawList].sort((a, b) => {
      const timeA = (a as any).reversalRequestedAt?.toMillis ? (a as any).reversalRequestedAt.toMillis() : ((a as any).reversalRequestedAt?.seconds ? (a as any).reversalRequestedAt.seconds * 1000 : 0);
      const timeB = (b as any).reversalRequestedAt?.toMillis ? (b as any).reversalRequestedAt.toMillis() : ((b as any).reversalRequestedAt?.seconds ? (b as any).reversalRequestedAt.seconds * 1000 : 0);
      return timeB - timeA;
    });
  }, [directPendingReversals, records]);

  const collectionRate = useMemo(() => {
    if (isLedgerLoaded) {
      // Same formula as the per-fee rates: paid ÷ (billed − waivers). Waived amounts are not collectible.
      const collectible = dashboardStats.totalBilled - (dashboardStats.totalWaived || 0);
      return collectible > 0 ? Math.min(100, (dashboardStats.totalRevenue / collectible) * 100) : (dashboardStats.totalOutstanding > 0.01 ? 0 : 100);
    }
    if (preAggregatedBilling.hasData && preAggregatedBilling.overallCollectionRate !== null) {
      return preAggregatedBilling.overallCollectionRate;
    }
    return null;
  }, [isLedgerLoaded, dashboardStats, preAggregatedBilling]);

  const categoryCollections = useMemo(() => {
    if (!isLedgerLoaded || !advisoryActiveRecords.length) return [];
    
    const categories: Record<string, { billed: number, paid: number, waived: number, owed: number }> = {
        'Tuition': { billed: 0, paid: 0, waived: 0, owed: 0 },
        'Canteen': { billed: 0, paid: 0, waived: 0, owed: 0 },
        'Transport': { billed: 0, paid: 0, waived: 0, owed: 0 },
        'PTA Levy': { billed: 0, paid: 0, waived: 0, owed: 0 },
        'Other': { billed: 0, paid: 0, waived: 0, owed: 0 }
    };
    const catOf = (r: any) => {
        const type = (r.type || '').toLowerCase();
        if (type.includes('tuition')) return 'Tuition';
        if (type.includes('canteen')) return 'Canteen';
        if (type.includes('transport')) return 'Transport';
        if (type.includes('pta')) return 'PTA Levy';
        return 'Other';
    };
    
    // Rates: the same bills as the overall gauge.
    performanceRecords.forEach(r => {
        const cat = catOf(r);
        categories[cat].billed += Number(r.billedAmount) || 0;
        categories[cat].paid += Number(r.amountPaid) || 0;
        categories[cat].waived += Number(r.waiverAmount) || 0;
    });
    // Amount owed: the same figure as the debt cards (each bill's unpaid balance; overpayments are shown
    // separately as Advance Credits instead of being netted against one fee's debt).
    advisoryActiveRecords.forEach(r => {
        const bal = (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0);
        if (bal > 0.01) categories[catOf(r)].owed += bal;
    });
    
    return Object.entries(categories).map(([name, stats]) => {
        const netBilled = stats.billed - stats.waived;
        const rate = netBilled > 0 ? Math.min(100, (stats.paid / netBilled) * 100) : (stats.owed > 0.01 ? 0 : 100);
        return {
            name,
            billed: stats.billed,
            paid: stats.paid,
            waived: stats.waived,
            outstanding: stats.owed,
            rate
        };
    });
  }, [isLedgerLoaded, advisoryActiveRecords, performanceRecords]);

  const effectiveCategoryCollections = useMemo(() => {
    if (isLedgerLoaded && categoryCollections.length > 0) {
      return categoryCollections;
    }
    if (dashboardSummary?.financials?.categoryCollections?.length) {
      return dashboardSummary.financials.categoryCollections;
    }
    return [];
  }, [isLedgerLoaded, categoryCollections, dashboardSummary]);

  const [debtorSearchQuery, setDebtorSearchQuery] = useState('');

  const allDebtorsList = useMemo((): any[] => {
      if (!isLedgerLoaded) {
          // From the balance index: every student who owes, highest debt first (no bill reads).
          if (!indexRows) return [];
          return indexRows
              .filter(r => r.balance > 0.01)
              .map(r => ({ student: r.student, balance: r.balance, records: [] as FinancialRecord[], oldestOverdueDays: r.oldestOverdueDays }))
              .sort((a, b) => b.balance - a.balance);
      }
      return studentFinancials
          .filter(sf => sf.balance > 0.01)
          .sort((a, b) => b.balance - a.balance);
  }, [isLedgerLoaded, studentFinancials, indexRows]);

  const topDebtors = useMemo(() => {
      if (!debtorSearchQuery.trim()) return allDebtorsList;
      const q = debtorSearchQuery.toLowerCase().trim();
      return allDebtorsList.filter(({ student }) => {
          const name = `${student.firstName || ''} ${student.lastName || ''}`.toLowerCase();
          const adm = (student.studentId || (student as any).admissionNumber || (student as any).admissionNo || '').toLowerCase();
          return name.includes(q) || adm.includes(q);
      });
  }, [allDebtorsList, debtorSearchQuery]);

  const getOldestOverdueDays = useCallback((studentRecords: FinancialRecord[]) => {
      const unpaidOrOverdue = studentRecords.filter(r => 
          (r.status === 'Unpaid' || r.status === 'Overdue') && 
          (r.billedAmount - (r.amountPaid || 0) - (r.waiverAmount || 0) > 0.01)
      );
      if (unpaidOrOverdue.length === 0) return 0;
      
      const oldestDueDate = unpaidOrOverdue.reduce((oldest, current) => {
          const currentD = current.dueDate?.toDate ? current.dueDate.toDate() : new Date(current.dueDate);
          const oldestD = oldest.dueDate?.toDate ? oldest.dueDate.toDate() : new Date(oldest.dueDate);
          return currentD < oldestD ? current : oldest;
      });
      
      const oldestD = oldestDueDate.dueDate?.toDate ? oldestDueDate.dueDate.toDate() : new Date(oldestDueDate.dueDate);
      const diffTime = new Date().getTime() - oldestD.getTime();
      const diffDays = Math.ceil(diffTime / (1000 * 60 * 60 * 24));
      return diffDays > 0 ? diffDays : 0;
  }, []);

  // The aged-debt call list as an Excel file (the list shown, so a search narrows it).
  const handleDownloadDebtorsExcel = useCallback(() => {
      const bracket = (d: number) => d <= 0 ? 'Current' : d <= 30 ? '1–30 days' : d <= 60 ? '31–60 days' : d <= 90 ? '61–90 days' : 'Over 90 days';
      const header = ['No.', 'Student', 'Student ID', 'Class', 'Parent / guardian', 'Phone', 'Outstanding (GH₵)', 'Oldest overdue (days)', 'Age bracket'];
      const rows = topDebtors.map(({ student, balance, records: recs, oldestOverdueDays }: any, i: number) => {
          const days = typeof oldestOverdueDays === 'number' ? oldestOverdueDays : getOldestOverdueDays(recs || []);
          const cls = classes?.find((c: any) => c.id === student.classId)?.name || student.className || '';
          return [
              i + 1,
              `${student.firstName || ''} ${student.lastName || ''}`.trim(),
              student.studentId || student.admissionNumber || student.admissionNo || '',
              cls,
              student.guardianName || '',
              student.guardianPhone || student.parentPhone || '',
              Math.round((Number(balance) || 0) * 100) / 100,
              typeof days === 'number' ? days : '',
              bracket(Number(days) || 0),
          ];
      });
      const total = rows.reduce((s, r) => s + (Number(r[6]) || 0), 0);
      const schoolLabel = String(schoolSettings?.name || schoolSettings?.schoolName || 'School').replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_');
      downloadXlsx(`${schoolLabel}_Aged_Debt_${format(new Date(), 'yyyy-MM-dd')}.xlsx`, 'Aged debt',
          [header, ...rows, [], ['', 'TOTAL', '', '', '', '', Math.round(total * 100) / 100, '', `${rows.length} students`]],
          [6, 30, 16, 16, 24, 15, 18, 20, 14]);
      toast({ title: 'Excel downloaded', description: `${rows.length} students, GH₵ ${total.toLocaleString(undefined, { minimumFractionDigits: 2 })} outstanding.` });
  }, [topDebtors, classes, getOldestOverdueDays, schoolSettings, toast]);

  const handleSendOverallSMSReminder = useCallback(async (studentId: string, studentName: string, balance: number) => {
      if (!firestore || !schoolId) return;
      setSendingSMSStudentId(studentId);
      try {
          const parentQ = query(collection(firestore, 'parents'), where('schoolId', '==', schoolId), where('studentIds', 'array-contains', studentId));
          const pSnap = await getDocs(parentQ);
          if (pSnap.empty) {
              toast({ variant: 'destructive', title: "No Parent Found", description: "No parent record is linked to this student." });
              return;
          }
          const parentData = pSnap.docs[0].data();
          const phone = parentData.phone;
          if (!phone) {
              toast({ variant: 'destructive', title: "No Phone Number", description: "Parent record has no phone number." });
              return;
          }

          const msg = `Dear Parent, you have an outstanding balance of GHS ${balance.toFixed(2)} for ${studentName}. Please log in to your Parent Portal to view bills and pay online. - GAM Edu`;
          
          toast({ title: "Sending SMS Reminder...", description: `Sending to ${phone}` });
          const idToken = await user?.getIdToken();
          const result = await sendSchoolSMSAction(schoolId, phone, msg, idToken);
          
          if (result.success) {
              toast({ title: "Reminder Sent!", description: "Parent has been notified successfully." });
          } else {
              throw new Error(result.error);
          }
      } catch (e: any) {
          toast({ variant: 'destructive', title: "Failed to send SMS", description: e.message });
      } finally {
          setSendingSMSStudentId(null);
      }
  }, [firestore, schoolId, toast]);



  // --- REVERSAL HANDLERS ---
  const handleApproveReversal = async (record: FinancialRecord) => {
    if (!firestore || isProcessingReversal) return;
    setIsProcessingReversal(record.id);
    try {
        const batch = writeBatch(firestore);
        
        // 1. Fetch payments from subcollection, mark them reversed, and add negative reversal transactions
        const querySnap = await getDocs(collection(firestore, 'financialRecords', record.id, 'payments'));
        // Only active receipts (never ones already reversed, "-REV" entries or credit brought forward).
        const paymentsList = reversiblePayments(querySnap.docs.map(doc => ({ id: doc.id, ...doc.data() } as PaymentTransaction)) as any[]) as PaymentTransaction[];
        if (paymentsList.length === 0) {
            throw new Error('This bill has no receipts left to reverse. Reject the request instead.');
        }
        const freshSnap = await getDoc(doc(firestore, 'financialRecords', record.id));
        const fresh: any = freshSnap.exists() ? freshSnap.data() : record;
        
        let lastReversalId = '';
        for (const p of paymentsList) {
            // Update original payment to mark as Reversed
            batch.update(doc(firestore, 'financialRecords', record.id, 'payments', p.id), {
                status: 'Reversed',
                reversedAt: serverTimestamp(),
                reversedBy: 'Director Approved'
            });

            // Write the negative reversal transaction
            const revId = `${p.id}-REV`;
            lastReversalId = revId;
            batch.set(doc(firestore, 'financialRecords', record.id, 'payments', revId), {
                id: revId,
                amount: -p.amount,
                method: p.method,
                notes: `Reversal of Receipt #${p.id}. Reason: ${(record as any).reversalReason || 'Director Approved Reversal'}`,
                paidAt: serverTimestamp(),
                processedById: user?.uid || 'system',
                processedByName: 'Director',
                studentId: record.studentId,
                description: `Reversal of Receipt #${p.id}`,
                schoolId: schoolId || record.schoolId || '',
                status: 'Completed',
                ...paymentTermFields(record),
                isReversal: true,
                reversedReceiptId: p.id
            });
        }
        
        // 2. Reset parent record charge status and amountPaid
        const recordRef = doc(firestore, 'financialRecords', record.id);
        const totalReversed = round2Money(paymentsList.reduce((sum, p) => sum + (Number(p.amount) || 0), 0));
        const newAmountPaid = round2Money(Math.max(0, (Number(fresh.amountPaid) || 0) - totalReversed));
        const newStatus = standardStatus(Number(fresh.billedAmount) || 0, newAmountPaid, Number(fresh.waiverAmount) || 0, fresh.statusBeforeReversal);

        batch.update(recordRef, {
            amountPaid: newAmountPaid,
            status: newStatus,
            ...(lastReversalId ? { lastPaymentId: lastReversalId } : {}),
            reversalReason: deleteField(),
            reversalRequestedAt: deleteField(),
            statusBeforeReversal: deleteField()
        });

        // 3. Log the reversal to a permanent audit collection
        const logRef = doc(collection(firestore, 'reversalLogs'));
        batch.set(logRef, {
            id: logRef.id,
            recordId: record.id,
            studentId: record.studentId,
            studentName: record.studentName,
            chargeDescription: record.description,
            billedAmount: record.billedAmount,
            amountReversed: totalReversed,
            reason: (record as any).reversalReason || 'Director Approved Reversal',
            approvedBy: 'Director',
            timestamp: serverTimestamp(),
            schoolId: record.schoolId || ''
        });
        
        await batch.commit();
        toast({ title: "Reversal Approved", description: "The payment has been reversed. The bill has been reset to unpaid/partially paid on the student's ledger." });
        refetchPendingReversals();
        forceRefetch();
        if (record.studentId) {
            handleRecordUpdate(record.studentId);
        }
    } catch (e: any) {
        toast({ variant: 'destructive', title: "Approval Failed", description: e.message });
    } finally {
        setIsProcessingReversal(null);
    }
  };

  const handleRejectReversal = async (record: FinancialRecord) => {
    if (!firestore || isProcessingReversal) return;
    setIsProcessingReversal(record.id);
    try {
        // The bill goes back to normal (its debt counts again). The old 'Rejected Reversal' status made the
        // bill drop out of debt totals for good.
        const snap = await getDoc(doc(firestore, 'financialRecords', record.id));
        const cur: any = snap.exists() ? snap.data() : record;
        await updateDoc(doc(firestore, 'financialRecords', record.id), {
            status: standardStatus(Number(cur.billedAmount) || 0, Number(cur.amountPaid) || 0, Number(cur.waiverAmount) || 0, cur.statusBeforeReversal),
            reversalRejectedAt: serverTimestamp(),
            reversalRejectedBy: user?.displayName || user?.email || 'Director',
            statusBeforeReversal: deleteField()
        });
        toast({ title: "Reversal Rejected", description: "The bill remains active on the student's ledger." });
        refetchPendingReversals();
        forceRefetch();
        if (record.studentId) {
            handleRecordUpdate(record.studentId);
        }
    } catch (e: any) {
        toast({ variant: 'destructive', title: "Rejection Failed", description: e.message });
    } finally {
        setIsProcessingReversal(null);
    }
  };

  const handleApproveWaiver = async (req: any) => {
    if (!firestore || isProcessingWaiver) return;
    setIsProcessingWaiver(req.id);
    try {
        const waived = await approveWaiverRequest(firestore, req, {
            uid: user?.uid,
            name: profile?.firstName ? `${profile.firstName} ${profile.lastName || ''}`.trim() : 'Director',
        });
        toast({ title: "Waiver Approved", description: `GH₵${waived.toFixed(2)} waiver has been applied successfully.` });
        combinedRefetch();
    } catch (e: any) {
        toast({ variant: 'destructive', title: "Approval Failed", description: e.message });
    } finally {
        setIsProcessingWaiver(null);
    }
  };

  const handleRejectWaiver = async (req: any) => {
    if (!firestore || isProcessingWaiver) return;
    setIsProcessingWaiver(req.id);
    try {
        const requestRef = doc(firestore, 'waiverRequests', req.id);
        await updateDoc(requestRef, {
            status: 'Rejected',
            rejectedBy: user?.uid || 'system',
            rejectedByName: profile?.firstName ? `${profile.firstName} ${profile.lastName || ''}`.trim() : 'Director',
            rejectedAt: serverTimestamp()
        });
        
        await addDoc(collection(firestore, 'auditLogs'), {
            schoolId: req.schoolId || schoolId || '',
            userName: profile?.firstName ? `${profile.firstName} ${profile.lastName || ''}`.trim() : 'Director',
            action: 'REJECT_WAIVER',
            details: `Rejected waiver request of GH₵${req.requestedAmount.toFixed(2)} for student ${req.studentName} on invoice ${req.recordDescription}.`,
            timestamp: serverTimestamp(),
            userId: user?.uid || null
        });

        toast({ title: "Waiver Rejected", description: `Waiver request of GH₵${req.requestedAmount.toFixed(2)} has been rejected.` });
        combinedRefetch();
    } catch (e: any) {
        toast({ variant: 'destructive', title: "Rejection Failed", description: e.message });
    } finally {
        setIsProcessingWaiver(null);
    }
  };

  if (!canAccess && !isLoading) {
    return (
        <div className="p-6">
            <Card className="border-red-100 bg-red-50/50">
                <CardHeader className="text-center">
                    <div className="bg-red-100 p-3 rounded-full w-fit mx-auto mb-4">
                        <ShieldAlert className="h-8 w-8 text-red-600" />
                    </div>
                    <CardTitle>Access Denied</CardTitle>
                    <CardDescription>The Director has restricted financial access for Administrators.</CardDescription>
                </CardHeader>
            </Card>
        </div>
    );
  }

  return (
    <FinancialIdentityProvider students={rawStudents as any[]} schoolId={schoolId}>
    <div className="space-y-6 accounts-page-container pb-20 sm:pb-24">
        {unattributed && (unattributed.ambiguous + unattributed.unmatched) > 0 && (
          <div data-testid="unattributed-records" className="rounded-xl border border-amber-300 bg-amber-50 p-3 text-sm text-amber-900">
            <b>Records not attributed to a student:</b>{' '}
            {unattributed.ambiguous > 0 && <>{unattributed.ambiguous} under a number shared by more than one student (balance GH₵{unattributed.ambiguousBalance.toFixed(2)}){unattributed.unmatched > 0 ? '; ' : ''}</>}
            {unattributed.unmatched > 0 && <>{unattributed.unmatched} under an identifier that matches no current student record (balance GH₵{unattributed.unmatchedBalance.toFixed(2)})</>}.
            {' '}They are not included in any student's balance. Correct the student identifier on these bills.
          </div>
        )}
        {/* PREMIUM gradient hero banner */}
        <div className="bg-gradient-to-r from-teal-600 via-emerald-600 to-green-700 text-white p-6 rounded-2xl shadow-lg relative overflow-hidden">
            <div className="absolute right-0 top-0 translate-x-1/4 -translate-y-1/4 w-80 h-80 bg-white/10 rounded-full blur-2xl pointer-events-none" />
            <div className="absolute left-1/3 bottom-0 translate-y-1/2 w-60 h-60 bg-teal-500/20 rounded-full blur-xl pointer-events-none" />
            <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-6 relative z-10">
                <div>
                    <div className="flex items-center gap-2 mb-1.5">
                        <Sparkles className="h-5 w-5 text-emerald-300 animate-pulse" />
                        <span className="text-xs font-bold uppercase tracking-wider text-emerald-200">Financial Model</span>
                    </div>
                    <h1 className="text-3xl font-extrabold tracking-tight">Student Accounts & Billing</h1>
                    <p className="text-emerald-100 text-sm mt-1 max-w-xl">
                        Manage student ledgers, record fees, apply waivers, process daily attendance charges, and execute batch termly invoices.
                    </p>
                </div>
                {/* High Level Quick KPI Badge: Active Roster & Term Session */}
                <div className="flex items-center gap-4 bg-white/10 backdrop-blur-md p-4 rounded-xl border border-white/20 shadow-md">
                    <div className="p-3 bg-emerald-500/30 rounded-lg text-emerald-100">
                        <Users className="h-6 w-6" />
                    </div>
                    <div>
                        <div className="flex items-center gap-1.5">
                            <p className="text-[10px] text-emerald-200 font-bold uppercase tracking-wide">Active Roster & Session</p>
                            <span className="text-[9px] bg-white/20 text-emerald-100 font-semibold px-2 py-0.5 rounded-full flex items-center gap-0.5">
                                {activeTerm}
                            </span>
                            <span className="text-[9px] bg-emerald-700/60 text-white font-semibold px-2 py-0.5 rounded-full flex items-center gap-0.5">
                                {effectiveAcademicYear}
                            </span>
                        </div>
                        <p className="text-2xl font-extrabold tracking-tight text-white mt-0.5">
                            {isLoadingDashboardSummary && !students?.length && !dashboardSummary?.studentCount ? (
                                <span className="text-base font-semibold flex items-center gap-1.5 text-white/90">
                                    <Loader2 className="h-4 w-4 animate-spin" /> Loading...
                                </span>
                            ) : (
                                `${students?.length ?? dashboardSummary?.studentCount?.active ?? dashboardSummary?.studentCount?.total ?? 224} Active Students`
                            )}
                        </p>
                    </div>
                </div>
            </div>
        </div>

        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full">
            <TabsList className="bg-slate-100/80 p-1 rounded-xl mb-4 border border-slate-200/50 flex gap-1 w-fit">
                <TabsTrigger value="billing" className="rounded-lg font-semibold px-4">Student Billing</TabsTrigger>
                <TabsTrigger value="approval" className="rounded-lg font-semibold px-4">
                    Approvals / Requests 
                    {(pendingReversals.length + (pendingWaivers?.length || 0)) > 0 && (
                        <Badge className="ml-2 bg-red-500 text-white border-0 hover:bg-red-600">
                            {pendingReversals.length + (pendingWaivers?.length || 0)}
                        </Badge>
                    )}
                </TabsTrigger>
                <TabsTrigger value="sponsors" className="rounded-lg font-semibold px-4">Sponsors Registry</TabsTrigger>
            </TabsList>
            <TabsContent value="billing" className="space-y-6 pb-20">
                {/* Director Pending Reversals Action Alert Banner */}
                {pendingReversals.length > 0 && (
                    <div className="bg-amber-50/95 border border-amber-200 rounded-2xl p-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 shadow-xs animate-in fade-in">
                        <div className="flex items-center gap-3">
                            <div className="h-9 w-9 rounded-xl bg-amber-100 flex items-center justify-center shrink-0 border border-amber-200">
                                <AlertTriangle className="h-5 w-5 text-amber-700" />
                            </div>
                            <div>
                                <p className="text-xs font-bold text-amber-900 flex items-center gap-2">
                                    <span>{pendingReversals.length} Fee Payment Reversal Request{pendingReversals.length > 1 ? 's' : ''} Awaiting Director Approval</span>
                                    <Badge className="bg-amber-200 text-amber-800 border border-amber-300 font-black text-[9px]">Action Required</Badge>
                                </p>
                                <p className="text-[11px] text-amber-700 mt-0.5">
                                    Cashiers or accounts staff have submitted payment cancellation/reversal requests that require Director authorization.
                                </p>
                            </div>
                        </div>
                        <Button 
                            size="sm" 
                            onClick={() => setActiveTab('approval')} 
                            className="bg-amber-600 hover:bg-amber-700 text-white font-bold text-xs rounded-xl shrink-0 gap-1.5 shadow-xs"
                        >
                            <span>Review Approvals</span>
                            <Badge className="bg-white/20 text-white text-[10px] ml-1 px-1.5 py-0">{pendingReversals.length}</Badge>
                        </Button>
                    </div>
                )}
                {/* Advanced Analytics Grid */}
                <div className="grid grid-cols-1 lg:grid-cols-3 gap-6 items-start">
                    {/* Left: Collections Advisory Desk */}
                    <div className="lg:col-span-2 bg-white border border-slate-200/60 rounded-2xl p-5 shadow-sm flex flex-col justify-between">
                        <Tabs value={analyticsTab} onValueChange={setAnalyticsTab} className="w-full flex-1 flex flex-col">
                            <div className="flex flex-col gap-3 border-b pb-3 mb-4">
                                <div className="flex flex-wrap items-center justify-between gap-3">
                                    <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wider flex items-center gap-2 shrink-0">
                                        <BarChart3 className="h-4 w-4 text-indigo-600" /> Collections Advisory Desk
                                    </h3>
                                    {isLedgerLoaded && (
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <Select value={selectedAcademicYear || activeAcademicYear} onValueChange={(v) => setSelectedAcademicYear(v)}>
                                                <SelectTrigger className="h-7 text-[11px] px-2 bg-slate-50 border-slate-200 font-semibold text-slate-700">
                                                    <SelectValue placeholder="Year" />
                                                </SelectTrigger>
                                                <SelectContent>
                                                    {availableAcademicYears.map(yr => (
                                                        <SelectItem key={yr} value={yr} className="text-xs">
                                                            {yr} {yr === activeAcademicYear ? '(Current)' : ''}
                                                        </SelectItem>
                                                    ))}
                                                </SelectContent>
                                            </Select>
                                            <div className="flex items-center p-0.5 bg-slate-100 rounded-lg border text-xs shrink-0">
                                                <button
                                                    type="button"
                                                    onClick={() => setAdvisoryScope('all-time')}
                                                    className={cn(
                                                        "px-2 py-0.5 rounded-md font-semibold transition-all text-[11px]",
                                                        advisoryScope === 'all-time' 
                                                            ? "bg-white text-indigo-700 shadow-xs border font-bold" 
                                                            : "text-slate-500 hover:text-slate-800"
                                                    )}
                                                >
                                                    All-Time Ledger
                                                </button>
                                                <button
                                                    type="button"
                                                    onClick={() => setAdvisoryScope('current-term')}
                                                    className={cn(
                                                        "px-2 py-0.5 rounded-md font-semibold transition-all text-[11px]",
                                                        advisoryScope === 'current-term' 
                                                            ? "bg-white text-indigo-700 shadow-xs border font-bold" 
                                                            : "text-slate-500 hover:text-slate-800"
                                                    )}
                                                >
                                                    Current Term Only
                                                </button>
                                            </div>
                                        </div>
                                    )}
                                </div>
                                <div className="w-full overflow-x-auto no-scrollbar pt-0.5">
                                    <TabsList className="bg-slate-100 p-0.5 rounded-lg border flex flex-nowrap overflow-x-auto no-scrollbar max-w-full items-center whitespace-nowrap h-auto w-full sm:w-auto">
                                        <TabsTrigger value="summary" className="text-[11px] sm:text-xs px-3 py-1.5 rounded-md font-medium shrink-0 whitespace-nowrap">
                                            Financial Summary
                                        </TabsTrigger>
                                        <TabsTrigger value="debtors" className="text-[11px] sm:text-xs px-3 py-1.5 rounded-md font-medium flex items-center gap-1 shrink-0 whitespace-nowrap">
                                            <span>Aged Debt Call List</span>
                                            {!advisoryAvailable && (
                                                <span className="text-[10px] text-indigo-600 font-bold ml-0.5" title="Requires on-demand full ledger load">⚡</span>
                                            )}
                                        </TabsTrigger>
                                        <TabsTrigger value="aging" className="text-[11px] sm:text-xs px-3 py-1.5 rounded-md font-medium flex items-center gap-1 shrink-0 whitespace-nowrap">
                                            <span>Debt Aging</span>
                                            {!advisoryAvailable && (
                                                <span className="text-[10px] text-indigo-600 font-bold ml-0.5" title="Requires on-demand full ledger load">⚡</span>
                                            )}
                                        </TabsTrigger>
                                        <TabsTrigger value="classPace" className="text-[11px] sm:text-xs px-3 py-1.5 rounded-md font-medium flex items-center gap-1 shrink-0 whitespace-nowrap">
                                            <span>Class Pace</span>
                                            {!advisoryAvailable && (
                                                <span className="text-[10px] text-indigo-600 font-bold ml-0.5" title="Requires on-demand full ledger load">⚡</span>
                                            )}
                                        </TabsTrigger>
                                    </TabsList>
                                </div>
                            </div>

                            {!hasDisplayStats ? (
                                <div className="flex-1 my-auto py-14 px-6 text-center border-2 border-dashed border-indigo-200/80 rounded-2xl bg-gradient-to-b from-indigo-50/50 via-slate-50/20 to-white flex flex-col items-center justify-center gap-4 shadow-xs">
                                    <div className="h-16 w-16 rounded-2xl bg-indigo-100 flex items-center justify-center text-indigo-600 shadow-inner">
                                        <Database className="h-8 w-8 text-indigo-600 animate-pulse" />
                                    </div>
                                    <div className="space-y-2 max-w-md">
                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full bg-indigo-100/80 text-indigo-800 text-[10px] font-bold uppercase tracking-wider">
                                            ⚡ Read Quota Optimized
                                        </div>
                                        <h4 className="text-xl font-black text-slate-900 tracking-tight">
                                            School-wide Financial Analytics are Unloaded
                                        </h4>
                                        <p className="text-xs text-slate-500 leading-relaxed">
                                            Aggregating 17,000+ records consumes high read quota. Daily quota: 1 audit/day for Accountants, 2 audits/day for Directors. Instant summaries and student balance lookups remain free and unlimited.
                                        </p>
                                    </div>
                                    <div className="pt-2 flex flex-col sm:flex-row items-center gap-3">
                                        <Button
                                            onClick={handleRequestFullLedger}
                                            disabled={isLoadingRecords || isUpdatingQuota || (isQuotaExhausted && ledgerMode !== 'full-school')}
                                            className={cn(
                                                "font-bold rounded-xl h-11 px-7 shadow-md transition-all gap-2 text-xs cursor-pointer",
                                                isQuotaExhausted && ledgerMode !== 'full-school'
                                                    ? "bg-slate-200 text-slate-500 hover:bg-slate-200 cursor-not-allowed border border-slate-300 shadow-none"
                                                    : "bg-indigo-600 hover:bg-indigo-700 text-white hover:shadow-lg"
                                            )}
                                        >
                                            {isLoadingRecords || isUpdatingQuota ? (
                                                <>
                                                    <Loader2 className="h-4 w-4 animate-spin" />
                                                    <span>Loading School Ledger (Computing Analytics)...</span>
                                                </>
                                            ) : isQuotaExhausted && ledgerMode !== 'full-school' ? (
                                                <>
                                                    <ShieldAlert className="h-4 w-4 text-amber-600" />
                                                    <span>Daily Limit Reached (0/{userMaxAudits} audits remaining)</span>
                                                </>
                                            ) : (
                                                <>
                                                    <Database className="h-4 w-4" />
                                                    <span>Load School Ledger ({userAuditsRemaining}/{userMaxAudits} audits left today)</span>
                                                </>
                                            )}
                                        </Button>
                                    </div>
                                    <div className="flex flex-wrap items-center justify-center gap-4 text-[11px] text-slate-400 pt-3 border-t border-slate-100 w-full max-w-sm">
                                        <span>⚡ {userAuditsRemaining}/{userMaxAudits} audits left today</span>
                                        <span>•</span>
                                        <span>0 upfront reads</span>
                                        <span>•</span>
                                        <span>Debt aging</span>
                                        <span>•</span>
                                        <span>Fee streams</span>
                                    </div>
                                </div>
                            ) : (
                                <>
                                    <TabsContent value="summary" className="mt-0 space-y-6 animate-in fade-in-50">
                                {/* Top Reconciled Metric Cards */}
                                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                                    <Card className={cn("border-l-4 border-l-rose-500 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300", !hasDisplayStats && "opacity-85")}>
                                        <CardHeader className="p-3.5 pb-1 flex flex-row justify-between items-center space-y-0">
                                            <div>
                                                <CardTitle className="text-[10px] font-bold text-muted-foreground uppercase">Gross Outstanding</CardTitle>
                                                <p className="text-[9px] text-slate-400 font-medium">Before advance credits</p>
                                            </div>
                                            <Wallet className="h-4 w-4 text-rose-500" />
                                        </CardHeader>
                                        <CardContent className="p-3.5 pt-1">
                                            <div className="text-lg font-black text-rose-600">
                                                {hasDisplayStats ? `GH₵${dashboardStats.totalOutstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "GH₵ —.—"}
                                            </div>
                                            {hasDisplayStats && (dashboardStats.earlierYearsDebt || 0) > 0.01 && (
                                                <p className="text-[9px] text-slate-500 font-medium mt-0.5">
                                                    incl. GH₵{(dashboardStats.earlierYearsDebt || 0).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} from earlier years or bills with no year
                                                </p>
                                            )}
                                        </CardContent>
                                    </Card>

                                    <Card className={cn("border-l-4 border-l-emerald-500 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300", !hasDisplayStats && "opacity-85")}>
                                        <CardHeader className="p-3.5 pb-1 flex flex-row justify-between items-center space-y-0">
                                            <div>
                                                <CardTitle className="text-[10px] font-bold text-emerald-700 uppercase">Advance Credits</CardTitle>
                                                <p className="text-[9px] text-emerald-600 font-medium">Paid ahead by parents — deducted from Gross</p>
                                            </div>
                                            <HandCoins className="h-4 w-4 text-emerald-500" />
                                        </CardHeader>
                                        <CardContent className="p-3.5 pt-1">
                                            <div className="text-lg font-black text-emerald-600">
                                                {hasDisplayStats ? `GH₵${dashboardStats.advancePayments.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "GH₵ —.—"}
                                            </div>
                                        </CardContent>
                                    </Card>

                                    <Card className={cn("border-l-4 border-l-red-600 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300 bg-rose-50/20", !hasDisplayStats && "opacity-85")}>
                                        <CardHeader className="p-3.5 pb-1 flex flex-row justify-between items-center space-y-0">
                                            <div>
                                                <CardTitle className="text-[10px] font-bold text-red-700 uppercase">Net Collectible</CardTitle>
                                                <p className="text-[9px] text-red-500 font-medium">Gross less deposits</p>
                                            </div>
                                            <AlertCircle className="h-4 w-4 text-red-600" />
                                        </CardHeader>
                                        <CardContent className="p-3.5 pt-1">
                                            <div className="text-lg font-black text-red-700">
                                                {hasDisplayStats ? `GH₵${dashboardStats.netOutstanding.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "GH₵ —.—"}
                                            </div>
                                        </CardContent>
                                    </Card>

                                    <Card className={cn("border-l-4 border-l-indigo-500 hover:shadow-md hover:-translate-y-0.5 transition-all duration-300", !hasDisplayStats && "opacity-85")}>
                                        <CardHeader className="p-3.5 pb-1 flex flex-row justify-between items-center space-y-0">
                                            <div>
                                                <CardTitle className="text-[10px] font-bold text-muted-foreground uppercase">Total Revenue</CardTitle>
                                                <p className="text-[9px] text-slate-400 font-medium">Collected on {advisoryScope === 'current-term' ? "this term's" : "this academic year's"} bills</p>
                                            </div>
                                            <DollarSign className="h-4 w-4 text-indigo-500" />
                                        </CardHeader>
                                        <CardContent className="p-3.5 pt-1">
                                            <div className="text-lg font-black text-indigo-600">
                                                {hasDisplayStats ? `GH₵${dashboardStats.totalRevenue.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}` : "GH₵ —.—"}
                                            </div>
                                        </CardContent>
                                    </Card>
                                </div>

                                {/* Fee Stream Breakdown Cards */}
                                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 pt-1">
                                    <Card className={cn("border-slate-200 shadow-none bg-slate-50/40 transition-all", !isLedgerLoaded && "border-dashed bg-slate-50/20")}>
                                        <CardHeader className="p-3 pb-1 flex flex-row justify-between items-center space-y-0">
                                            <CardTitle className="text-[10px] font-bold text-slate-500 uppercase">Tuition Debt</CardTitle>
                                            <BookOpen className="h-3.5 w-3.5 text-blue-500" />
                                        </CardHeader>
                                        <CardContent className="p-3 pt-1">
                                            {(isLedgerLoaded || hasStreamSummary) ? (
                                                <>
                                                    <div className="text-base font-bold text-slate-800 font-mono">
                                                        GH₵{dashboardStats.outstandingTuition.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">{isLedgerLoaded ? 'Calculated from ledger' : 'From server summary (1 read)'}</p>
                                                    {!isLedgerLoaded && preAggregatedBilling.debtSplit && preAggregatedBilling.debtSplit.tuitionOther > 0.01 && (
                                                        <p className="text-[10px] text-amber-700 font-semibold mt-0.5">
                                                            GH₵{preAggregatedBilling.debtSplit.tuitionThisYear.toLocaleString(undefined, { maximumFractionDigits: 0 })} this year · GH₵{preAggregatedBilling.debtSplit.tuitionOther.toLocaleString(undefined, { maximumFractionDigits: 0 })} earlier years / no year
                                                        </p>
                                                    )}
                                                </>
                                            ) : (
                                                <>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-base font-bold text-slate-400 font-mono">GH₵ —.—</span>
                                                        <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-dashed border-slate-300 text-slate-400 font-medium">
                                                            On Demand
                                                        </Badge>
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5" title="Requires full ledger load to calculate stream breakdown">
                                                        Requires full ledger load
                                                    </p>
                                                </>
                                            )}
                                        </CardContent>
                                    </Card>
                                    <Card className={cn("border-slate-200 shadow-none bg-slate-50/40 transition-all", !isLedgerLoaded && "border-dashed bg-slate-50/20")}>
                                        <CardHeader className="p-3 pb-1 flex flex-row justify-between items-center space-y-0">
                                            <CardTitle className="text-[10px] font-bold text-slate-500 uppercase">Canteen Debt</CardTitle>
                                            <Utensils className="h-3.5 w-3.5 text-orange-500" />
                                        </CardHeader>
                                        <CardContent className="p-3 pt-1">
                                            {(isLedgerLoaded || hasStreamSummary) ? (
                                                <>
                                                    <div className="text-base font-bold text-slate-800 font-mono">
                                                        GH₵{dashboardStats.outstandingCanteen.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">{isLedgerLoaded ? 'Calculated from ledger' : 'From server summary (1 read)'}</p>
                                                </>
                                            ) : (
                                                <>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-base font-bold text-slate-400 font-mono">GH₵ —.—</span>
                                                        <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-dashed border-slate-300 text-slate-400 font-medium">
                                                            On Demand
                                                        </Badge>
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5" title="Requires full ledger load to calculate stream breakdown">
                                                        Requires full ledger load
                                                    </p>
                                                </>
                                            )}
                                        </CardContent>
                                    </Card>
                                    <Card className={cn("border-slate-200 shadow-none bg-slate-50/40 transition-all", !isLedgerLoaded && "border-dashed bg-slate-50/20")}>
                                        <CardHeader className="p-3 pb-1 flex flex-row justify-between items-center space-y-0">
                                            <CardTitle className="text-[10px] font-bold text-slate-500 uppercase">Transport Debt</CardTitle>
                                            <BusIcon className="h-3.5 w-3.5 text-amber-500" />
                                        </CardHeader>
                                        <CardContent className="p-3 pt-1">
                                            {(isLedgerLoaded || hasStreamSummary) ? (
                                                <>
                                                    <div className="text-base font-bold text-slate-800 font-mono">
                                                        GH₵{dashboardStats.outstandingTransport.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">{isLedgerLoaded ? 'Calculated from ledger' : 'From server summary (1 read)'}</p>
                                                </>
                                            ) : (
                                                <>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-base font-bold text-slate-400 font-mono">GH₵ —.—</span>
                                                        <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-dashed border-slate-300 text-slate-400 font-medium">
                                                            On Demand
                                                        </Badge>
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5" title="Requires full ledger load to calculate stream breakdown">
                                                        Requires full ledger load
                                                    </p>
                                                </>
                                            )}
                                        </CardContent>
                                    </Card>
                                    <Card className={cn("border-slate-200 shadow-none bg-slate-50/40 transition-all", !isLedgerLoaded && "border-dashed bg-slate-50/20")}>
                                        <CardHeader className="p-3 pb-1 flex flex-row justify-between items-center space-y-0">
                                            <CardTitle className="text-[10px] font-bold text-slate-500 uppercase">Other Fees</CardTitle>
                                            <HandCoins className="h-3.5 w-3.5 text-slate-400" />
                                        </CardHeader>
                                        <CardContent className="p-3 pt-1">
                                            {(isLedgerLoaded || hasStreamSummary) ? (
                                                <>
                                                    <div className="text-base font-bold text-slate-800 font-mono">
                                                        GH₵{dashboardStats.otherDebt.toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5">{isLedgerLoaded ? 'Calculated from ledger' : 'From server summary (1 read)'}</p>
                                                </>
                                            ) : (
                                                <>
                                                    <div className="flex items-center gap-2">
                                                        <span className="text-base font-bold text-slate-400 font-mono">GH₵ —.—</span>
                                                        <Badge variant="outline" className="text-[9px] px-1.5 py-0 border-dashed border-slate-300 text-slate-400 font-medium">
                                                            On Demand
                                                        </Badge>
                                                    </div>
                                                    <p className="text-[10px] text-slate-400 font-medium mt-0.5" title="Requires full ledger load to calculate stream breakdown">
                                                        Requires full ledger load
                                                    </p>
                                                </>
                                            )}
                                        </CardContent>
                                    </Card>
                                </div>

                                <div className="grid grid-cols-1 md:grid-cols-5 gap-6 mt-6 pt-6 border-t border-slate-100">
                                    {/* SVG Target Collection Gauge */}
                                    <div className="md:col-span-2 flex flex-col items-center justify-center text-center p-4 bg-slate-50/50 rounded-xl border border-slate-100 min-h-[220px]">
                                        <div className="flex items-center gap-1.5 mb-4">
                                            <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Overall Target Pace</h4>
                                            {!isLedgerLoaded && preAggregatedBilling.hasData && (
                                                <Badge variant="outline" className="text-[9px] bg-emerald-50 text-emerald-700 border-emerald-200">
                                                    1-Read Summary
                                                </Badge>
                                            )}
                                        </div>
                                        {hasDisplayStats && collectionRate !== null ? (
                                            <>
                                                <div className="relative flex items-center justify-center h-32 w-32">
                                                    {/* Background Circle */}
                                                    <svg className="w-full h-full transform -rotate-90">
                                                        <circle
                                                            cx="64"
                                                            cy="64"
                                                            r="52"
                                                            className="stroke-slate-200 fill-none"
                                                            strokeWidth="10"
                                                        />
                                                        {/* Foreground Progress Circle */}
                                                        <circle
                                                            cx="64"
                                                            cy="64"
                                                            r="52"
                                                            className="stroke-emerald-500 fill-none transition-all duration-1000 ease-out"
                                                            strokeWidth="10"
                                                            strokeDasharray={2 * Math.PI * 52}
                                                            strokeDashoffset={2 * Math.PI * 52 - (((collectionRate ?? 0)) / 100) * (2 * Math.PI * 52)}
                                                            strokeLinecap="round"
                                                        />
                                                    </svg>
                                                    <div className="absolute flex flex-col items-center justify-center">
                                                        <span className="text-2xl font-black text-slate-800 font-mono">{(collectionRate ?? 0).toFixed(1)}%</span>
                                                        <span className="text-[9px] font-bold text-slate-400 uppercase tracking-wider">Collected</span>
                                                    </div>
                                                </div>
                                                <div className="mt-4 max-w-[240px]">
                                                    <p className="text-[11px] font-medium text-slate-500 leading-normal">
                                                        {(collectionRate ?? 0) >= 80 ? (
                                                            "Excellent collection health. Continue regular cash auditing."
                                                        ) : (collectionRate ?? 0) >= 55 ? (
                                                            "Moderate collection health. Trigger reminders for aging accounts."
                                                        ) : (
                                                            "Urgent attention needed. Overall collection rate is critical."
                                                        )}
                                                    </p>
                                                </div>
                                            </>
                                        ) : (
                                            <div className="flex flex-col items-center justify-center text-center p-3 my-auto space-y-3">
                                                <div className="h-12 w-12 rounded-2xl bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600 shadow-xs">
                                                    <Database className="h-6 w-6" />
                                                </div>
                                                <div className="space-y-1">
                                                    <p className="text-xs font-bold text-slate-800">Ledger Unloaded</p>
                                                    <p className="text-[11px] text-slate-500 max-w-[210px] leading-relaxed">
                                                        Click &apos;Load School Ledger&apos; to calculate pace
                                                    </p>
                                                </div>
                                                <Button
                                                    size="sm"
                                                    variant="outline"
                                                    onClick={handleRequestFullLedger}
                                                    disabled={isLoadingRecords || isUpdatingQuota || (isQuotaExhausted && ledgerMode !== 'full-school')}
                                                    className={cn(
                                                        "h-7 text-[11px] font-semibold shadow-xs",
                                                        isQuotaExhausted && ledgerMode !== 'full-school'
                                                            ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                                                            : "bg-white text-blue-700 border-blue-300 hover:bg-blue-50"
                                                    )}
                                                >
                                                    {isLoadingRecords || isUpdatingQuota ? (
                                                        <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                                    ) : isQuotaExhausted && ledgerMode !== 'full-school' ? (
                                                        <ShieldAlert className="h-3 w-3 mr-1 text-amber-500" />
                                                    ) : (
                                                        <Database className="h-3 w-3 mr-1 text-blue-600" />
                                                    )}
                                                    {isQuotaExhausted && ledgerMode !== 'full-school' ? `Limit Reached (0/${userMaxAudits})` : `Load School Ledger (${userAuditsRemaining}/${userMaxAudits})`}
                                                </Button>
                                            </div>
                                        )}
                                    </div>
                                    
                                    {/* Category Collections Pace */}
                                    <div className="md:col-span-3 space-y-4">
                                        <div className="flex items-center justify-between">
                                            <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider">Fee Stream Collection Performance</h4>
                                            {!isLedgerLoaded && (
                                                <Badge 
                                                    variant="outline" 
                                                    className={cn(
                                                        "text-[10px] font-semibold border rounded-full px-2.5 py-0.5",
                                                        effectiveCategoryCollections.length > 0 
                                                            ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                                                            : "bg-slate-100 text-slate-600 border border-slate-200 shadow-2xs"
                                                    )}
                                                >
                                                    {effectiveCategoryCollections.length > 0 ? "1-Read Summary" : "Standby"}
                                                </Badge>
                                            )}
                                        </div>
                                        {isLedgerLoaded || effectiveCategoryCollections.length > 0 ? (
                                            <div className="space-y-3">
                                                {effectiveCategoryCollections.map((cat: any) => {
                                                    const color = cat.rate >= 80 ? 'bg-emerald-500' : cat.rate >= 50 ? 'bg-amber-500' : 'bg-rose-500';
                                                    const textColor = cat.rate >= 80 ? 'text-emerald-700' : cat.rate >= 50 ? 'text-amber-700' : 'text-rose-700';
                                                    return (
                                                        <div key={cat.name} className="space-y-1">
                                                            <div className="flex justify-between text-xs">
                                                                <span className="font-semibold text-slate-700">{cat.name}</span>
                                                                <span className={cn("font-bold font-mono", textColor)}>{(Number(cat.billed) || 0) - (Number(cat.waived) || 0) > 0 ? `${cat.rate.toFixed(1)}% of this year paid` : 'Not billed this year'} · {cat.outstanding > 0 ? `GH₵${Math.round(cat.outstanding).toLocaleString()} owed (all terms)` : 'Settled'}</span>
                                                            </div>
                                                            <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                                                <div 
                                                                    className={cn("h-full transition-all duration-500", color)}
                                                                    style={{ width: `${Math.min(cat.rate, 100)}%` }}
                                                                />
                                                            </div>
                                                        </div>
                                                    );
                                                })}
                                            </div>
                                        ) : (
                                            <div className="p-6 border border-dashed rounded-xl bg-slate-50/50 flex flex-col items-center justify-center text-center space-y-2 h-[160px]">
                                                <HandCoins className="h-6 w-6 text-slate-300" />
                                                <p className="text-xs font-semibold text-slate-600">Fee Stream Breakdown Standby</p>
                                                <p className="text-[11px] text-slate-400 max-w-sm">
                                                    Load full school ledger to calculate collection pace across Tuition, Canteen, Transport, and Levies.
                                                </p>
                                            </div>
                                        )}
                                    </div>
                                </div>

                            </TabsContent>

                            <TabsContent value="debtors" className="mt-0 space-y-4 animate-in fade-in-50">
                                <div className="rounded-xl border border-slate-100 bg-slate-50/50 p-4 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-3">
                                    <div>
                                        <h4 className="font-bold text-slate-800 text-xs uppercase tracking-wider mb-1 flex items-center gap-1.5">
                                            <AlertTriangle className="h-4 w-4 text-rose-500" /> Actionable Aged Debt Reminders ({allDebtorsList.length} Students Owed)
                                        </h4>
                                        <p className="text-xs text-slate-500 leading-normal">
                                            Showing all students with outstanding balances. Click Send Reminder beside any student, or use the Bulk SMS Hub to notify all parents at once.
                                        </p>
                                        {indexAgingMissing && (
                                            <p className="text-[11px] text-amber-700 font-semibold mt-1">
                                                Days overdue are not available yet (debt aging is calculated by the server each night). Balances shown are current.
                                            </p>
                                        )}
                                    </div>
                                    <div className="flex flex-wrap gap-2 shrink-0">
                                        {advisoryAvailable && topDebtors.length > 0 && (
                                            <Button size="sm" variant="outline" onClick={handleDownloadDebtorsExcel}
                                                className="text-emerald-700 border-emerald-300 hover:bg-emerald-50 text-xs font-bold gap-1.5 rounded-xl h-8 px-3">
                                                <Download className="h-3.5 w-3.5" /> Download Excel{debtorSearchQuery.trim() ? ` (${topDebtors.length})` : ''}
                                            </Button>
                                        )}
                                        <Link href="/dashboard/communication/sms">
                                            <Button size="sm" className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold gap-1.5 rounded-xl h-8 px-3">
                                                <Send className="h-3.5 w-3.5" /> Broadcast via Bulk SMS
                                            </Button>
                                        </Link>
                                    </div>
                                </div>
                                {advisoryAvailable && allDebtorsList.length > 0 && (
                                    <div className="relative">
                                        <Search className="absolute left-3 top-1/2 -translate-y-1/2 h-3.5 w-3.5 text-slate-400" />
                                        <Input
                                            placeholder="Search debtors by student name or admission number..."
                                            value={debtorSearchQuery}
                                            onChange={(e) => setDebtorSearchQuery(e.target.value)}
                                            className="pl-9 h-9 text-xs rounded-xl border-slate-200"
                                        />
                                    </div>
                                )}
                                
                                {!advisoryAvailable ? (
                                    <div className="text-center py-12 px-4 border border-dashed rounded-xl bg-slate-50/50 flex flex-col items-center justify-center space-y-3">
                                        <div className="h-12 w-12 rounded-2xl bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600 shadow-xs">
                                            <Database className="h-6 w-6" />
                                        </div>
                                        <div className="space-y-1">
                                            <p className="text-xs font-bold text-slate-800">Ledger Unloaded</p>
                                            <p className="text-[11px] text-slate-500 max-w-sm leading-relaxed">
                                                Load the complete school ledger to identify and rank aged debtor accounts.
                                            </p>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={handleRequestFullLedger}
                                            disabled={isLoadingRecords || isUpdatingQuota || (isQuotaExhausted && ledgerMode !== 'full-school')}
                                            className={cn(
                                                "h-7 text-[11px] font-semibold shadow-xs",
                                                isQuotaExhausted && ledgerMode !== 'full-school'
                                                    ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                                                    : "bg-white text-blue-700 border-blue-300 hover:bg-blue-50"
                                            )}
                                        >
                                            {isLoadingRecords || isUpdatingQuota ? (
                                                <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                            ) : isQuotaExhausted && ledgerMode !== 'full-school' ? (
                                                <ShieldAlert className="h-3 w-3 mr-1 text-amber-500" />
                                            ) : (
                                                <Database className="h-3 w-3 mr-1 text-blue-600" />
                                            )}
                                            {isQuotaExhausted && ledgerMode !== 'full-school' ? `Limit Reached (0/${userMaxAudits})` : `Load School Ledger (${userAuditsRemaining}/${userMaxAudits})`}
                                        </Button>
                                    </div>
                                ) : (
                                    <div className="grid gap-3 max-h-[520px] overflow-y-auto pr-1">
                                        {topDebtors.map(({ student, balance, records: studentRecs, oldestOverdueDays }: any) => {
                                            const sKey = student.uid || student.id || student.studentId;
                                            const overdueDays = typeof oldestOverdueDays === 'number' ? oldestOverdueDays : getOldestOverdueDays(studentRecs);
                                            const isSending = sendingSMSStudentId === sKey;
                                            
                                            return (
                                                <div key={sKey} className="bg-white border hover:border-slate-350 p-3.5 rounded-xl shadow-sm hover:shadow transition-all duration-300 flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                                                    <div className="flex items-center gap-3">
                                                        <StudentDisplay student={student} variant="compact" />
                                                        <div className="hidden sm:block border-l pl-3 py-1">
                                                            <p className="text-[10px] text-muted-foreground uppercase font-bold">Oldest Aging</p>
                                                            <p className={cn("text-xs font-semibold mt-0.5", overdueDays > 30 ? "text-rose-600" : "text-slate-500")}>
                                                                {overdueDays > 0 ? `${overdueDays} Days Overdue` : "Current"}
                                                            </p>
                                                        </div>
                                                    </div>
                                                    <div className="flex items-center justify-between sm:justify-end gap-6 w-full sm:w-auto border-t sm:border-t-0 pt-2 sm:pt-0">
                                                        <div className="text-left sm:text-right">
                                                            <p className="text-[10px] text-muted-foreground uppercase font-bold">Outstanding</p>
                                                            <p className="text-md font-extrabold text-rose-600 font-mono">
                                                                GH₵{balance.toFixed(2)}
                                                            </p>
                                                        </div>
                                                        <div className="flex gap-2">
                                                            <Button 
                                                                variant="outline" 
                                                                size="sm" 
                                                                className="h-9 px-3 text-xs text-blue-600 border-blue-200 hover:bg-blue-50/50"
                                                                onClick={() => {
                                                                    setSearchTerm(`${student.firstName} ${student.lastName}`);
                                                                    setActiveTab('billing');
                                                                }}
                                                            >
                                                                View Ledger
                                                            </Button>
                                                            <Button 
                                                                size="sm" 
                                                                className="h-9 px-3 text-xs bg-emerald-600 hover:bg-emerald-700 text-white"
                                                                disabled={isSending}
                                                                onClick={() => handleSendOverallSMSReminder(student.uid, `${student.firstName} ${student.lastName}`, balance)}
                                                            >
                                                                {isSending ? (
                                                                    <>
                                                                        <Loader2 className="h-3 w-3 animate-spin mr-1.5" /> Sending...
                                                                    </>
                                                                ) : (
                                                                    <>
                                                                        <Send className="h-3 w-3 mr-1.5" /> Send Reminder
                                                                    </>
                                                                )}
                                                            </Button>
                                                        </div>
                                                    </div>
                                                </div>
                                            );
                                        })}
                                        {topDebtors.length === 0 && (
                                            <div className="text-center py-10 text-muted-foreground italic text-xs">
                                                All accounts are in good standing! No outstanding debt found.
                                            </div>
                                        )}
                                    </div>
                                )}
                            </TabsContent>
                            
                            <TabsContent value="aging" className="mt-0">
                                {!advisoryAvailable ? (
                                    <div className="text-center py-12 px-4 border border-dashed rounded-xl bg-slate-50/50 flex flex-col items-center justify-center space-y-3">
                                        <div className="h-12 w-12 rounded-2xl bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600 shadow-xs">
                                            <Clock className="h-6 w-6" />
                                        </div>
                                        <div className="space-y-1">
                                            <p className="text-xs font-bold text-slate-800">Debt Aging Analysis Standby</p>
                                            <p className="text-[11px] text-slate-500 max-w-sm leading-relaxed">
                                                Load the full school ledger to compute aging brackets across student balances.
                                            </p>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={handleRequestFullLedger}
                                            disabled={isLoadingRecords || isUpdatingQuota || (isQuotaExhausted && ledgerMode !== 'full-school')}
                                            className={cn(
                                                "h-7 text-[11px] font-semibold shadow-xs",
                                                isQuotaExhausted && ledgerMode !== 'full-school'
                                                    ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                                                    : "bg-white text-blue-700 border-blue-300 hover:bg-blue-50"
                                            )}
                                        >
                                            {isLoadingRecords || isUpdatingQuota ? (
                                                <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                            ) : isQuotaExhausted && ledgerMode !== 'full-school' ? (
                                                <ShieldAlert className="h-3 w-3 mr-1 text-amber-500" />
                                            ) : (
                                                <Database className="h-3 w-3 mr-1 text-blue-600" />
                                            )}
                                            {isQuotaExhausted && ledgerMode !== 'full-school' ? `Limit Reached (0/${userMaxAudits})` : `Load School Ledger (${userAuditsRemaining}/${userMaxAudits})`}
                                        </Button>
                                    </div>
                                ) : indexAgingMissing ? (
                                    <div className="text-center py-10 px-4 border border-dashed border-amber-300 rounded-xl bg-amber-50/60 flex flex-col items-center justify-center space-y-2">
                                        <Clock className="h-6 w-6 text-amber-600" />
                                        <p className="text-xs font-bold text-slate-800">Debt aging has not been calculated yet</p>
                                        <p className="text-[11px] text-slate-600 max-w-md leading-relaxed">
                                            The server works out how overdue each balance is every night, once the updated functions are deployed
                                            (or straight away with the rebuild script). Until then the split by age is not known — this used to show
                                            every balance as "Current". Load the full school ledger above for an exact breakdown now.
                                        </p>
                                        <p className="text-[11px] text-slate-500">Gross debt: GH₵{debtAgingStats.grossTotal.toFixed(2)} · Overpayments: GH₵{debtAgingStats.overpayments.toFixed(2)}</p>
                                    </div>
                                ) : (
                                    <div className="space-y-4">
                                        <div className="h-5 flex rounded-lg overflow-hidden bg-slate-100 border shadow-inner">
                                            {debtAgingStats.grossTotal > 0 ? (
                                                <>
                                                    {debtAgingStats.current > 0 && (
                                                        <div 
                                                            style={{ width: `${(debtAgingStats.current / debtAgingStats.grossTotal) * 100}%` }} 
                                                            className="bg-emerald-500 transition-all duration-500 hover:opacity-90"
                                                            title={`Current: GH₵ ${debtAgingStats.current.toFixed(2)}`}
                                                        />
                                                    )}
                                                    {debtAgingStats.age30 > 0 && (
                                                        <div 
                                                            style={{ width: `${(debtAgingStats.age30 / debtAgingStats.grossTotal) * 100}%` }} 
                                                            className="bg-amber-400 transition-all duration-500 hover:opacity-90"
                                                            title={`1-30 Days Overdue: GH₵ ${debtAgingStats.age30.toFixed(2)}`}
                                                        />
                                                    )}
                                                    {debtAgingStats.age60 > 0 && (
                                                        <div 
                                                            style={{ width: `${(debtAgingStats.age60 / debtAgingStats.grossTotal) * 100}%` }} 
                                                            className="bg-orange-500 transition-all duration-500 hover:opacity-90"
                                                            title={`31-60 Days Overdue: GH₵ ${debtAgingStats.age60.toFixed(2)}`}
                                                        />
                                                    )}
                                                    {debtAgingStats.age90 > 0 && (
                                                        <div 
                                                            style={{ width: `${(debtAgingStats.age90 / debtAgingStats.grossTotal) * 100}%` }} 
                                                            className="bg-rose-600 transition-all duration-500 hover:opacity-90"
                                                            title={`61+ Days Overdue: GH₵ ${debtAgingStats.age90.toFixed(2)}`}
                                                        />
                                                    )}
                                                </>
                                            ) : (
                                                <div className="w-full bg-slate-100 flex items-center justify-center text-xs text-muted-foreground italic">No Outstanding Debt</div>
                                            )}
                                        </div>
                                        
                                        <div className={cn("grid grid-cols-2 gap-4", debtAgingStats.overpayments > 0 ? "md:grid-cols-3 lg:grid-cols-5" : "md:grid-cols-4")}>
                                            <Card className="p-3 border-l-4 border-l-emerald-500 bg-emerald-50/10 bg-slate-50/20">
                                                <p className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1"><CheckCircle2 className="h-3 w-3 text-emerald-500" /> Current (Not Overdue)</p>
                                                <p className="text-lg font-bold text-slate-800 mt-1">GH₵{debtAgingStats.current.toFixed(2)}</p>
                                                <p className="text-[10px] text-muted-foreground">{debtAgingStats.grossTotal > 0 ? ((debtAgingStats.current / debtAgingStats.grossTotal) * 100).toFixed(1) : 0}% of gross</p>
                                            </Card>
                                            <Card className="p-3 border-l-4 border-l-amber-400 bg-amber-50/10 bg-slate-50/20">
                                                <p className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1"><Clock className="h-3 w-3 text-amber-500" /> 1 - 30 Days Overdue</p>
                                                <p className="text-lg font-bold text-amber-700 mt-1">GH₵{debtAgingStats.age30.toFixed(2)}</p>
                                                <p className="text-[10px] text-muted-foreground">{debtAgingStats.grossTotal > 0 ? ((debtAgingStats.age30 / debtAgingStats.grossTotal) * 100).toFixed(1) : 0}% of gross</p>
                                            </Card>
                                            <Card className="p-3 border-l-4 border-l-orange-500 bg-orange-50/10 bg-slate-50/20">
                                                <p className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1"><Clock className="h-3 w-3 text-orange-500" /> 31 - 60 Days Overdue</p>
                                                <p className="text-lg font-bold text-orange-700 mt-1">GH₵{debtAgingStats.age60.toFixed(2)}</p>
                                                <p className="text-[10px] text-muted-foreground">{debtAgingStats.grossTotal > 0 ? ((debtAgingStats.age60 / debtAgingStats.grossTotal) * 100).toFixed(1) : 0}% of gross</p>
                                            </Card>
                                            <Card className="p-3 border-l-4 border-l-rose-600 bg-rose-50/10 bg-slate-50/20">
                                                <p className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1"><AlertCircle className="h-3 w-3 text-rose-600" /> 61+ Days Overdue</p>
                                                <p className="text-lg font-bold text-rose-700 mt-1">GH₵{debtAgingStats.age90.toFixed(2)}</p>
                                                <p className="text-[10px] text-muted-foreground">{debtAgingStats.grossTotal > 0 ? ((debtAgingStats.age90 / debtAgingStats.grossTotal) * 100).toFixed(1) : 0}% of gross</p>
                                            </Card>
                                            {debtAgingStats.overpayments > 0 && (
                                                <Card className="p-3 border-l-4 border-l-teal-500 bg-teal-50/10 bg-slate-50/20">
                                                    <p className="text-[10px] uppercase font-bold text-slate-500 flex items-center gap-1"><HandCoins className="h-3 w-3 text-teal-650" /> Overpayments</p>
                                                    <p className="text-lg font-bold text-teal-700 mt-1">-GH₵{debtAgingStats.overpayments.toFixed(2)}</p>
                                                    <p className="text-[10px] text-muted-foreground">Prepayments & credits</p>
                                                </Card>
                                            )}
                                        </div>
                                    </div>
                                )}
                            </TabsContent>
                            
                            <TabsContent value="classPace" className="mt-0">
                                {!advisoryAvailable ? (
                                    <div className="text-center py-12 px-4 border border-dashed rounded-xl bg-slate-50/50 flex flex-col items-center justify-center space-y-3">
                                        <div className="h-12 w-12 rounded-2xl bg-blue-50 border border-blue-200/70 flex items-center justify-center text-blue-600 shadow-xs">
                                            <Database className="h-6 w-6" />
                                        </div>
                                        <div className="space-y-1">
                                            <p className="text-xs font-bold text-slate-800">Class Pace Standby</p>
                                            <p className="text-[11px] text-slate-500 max-w-sm leading-relaxed">
                                                Load the full school ledger to compute billing and collection velocity per classroom.
                                            </p>
                                        </div>
                                        <Button
                                            size="sm"
                                            variant="outline"
                                            onClick={handleRequestFullLedger}
                                            disabled={isLoadingRecords || isUpdatingQuota || (isQuotaExhausted && ledgerMode !== 'full-school')}
                                            className={cn(
                                                "h-7 text-[11px] font-semibold shadow-xs",
                                                isQuotaExhausted && ledgerMode !== 'full-school'
                                                    ? "bg-slate-100 text-slate-400 border-slate-200 cursor-not-allowed"
                                                    : "bg-white text-blue-700 border-blue-300 hover:bg-blue-50"
                                            )}
                                        >
                                            {isLoadingRecords || isUpdatingQuota ? (
                                                <Loader2 className="h-3 w-3 animate-spin mr-1" />
                                            ) : isQuotaExhausted && ledgerMode !== 'full-school' ? (
                                                <ShieldAlert className="h-3 w-3 mr-1 text-amber-500" />
                                            ) : (
                                                <Database className="h-3 w-3 mr-1 text-blue-600" />
                                            )}
                                            {isQuotaExhausted && ledgerMode !== 'full-school' ? `Limit Reached (0/${userMaxAudits})` : `Load School Ledger (${userAuditsRemaining}/${userMaxAudits})`}
                                        </Button>
                                    </div>
                                ) : classCollectionsStats.length === 0 ? (
                                    <p className="text-center py-10 text-muted-foreground italic text-xs">No class data found.</p>
                                ) : (
                                    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                                        {classCollectionsStats.map(stat => {
                                            const progressBarColor = stat.rate >= 80 ? 'bg-emerald-500' : stat.rate >= 50 ? 'bg-amber-500' : 'bg-rose-500';
                                            const badgeColor = stat.rate >= 80 ? 'bg-emerald-50 text-emerald-700 border-emerald-200' : stat.rate >= 50 ? 'bg-amber-50 text-amber-700 border-amber-200' : 'bg-rose-50 text-rose-700 border-rose-200';
                                            
                                            return (
                                                <Card key={stat.classId} className="p-4 flex flex-col justify-between hover:border-slate-300 hover:shadow-md transition-all duration-300 bg-slate-50/20">
                                                    <div>
                                                        <div className="flex justify-between items-start mb-2">
                                                            <div>
                                                                <h4 className="font-bold text-slate-800 text-sm">{stat.className}</h4>
                                                                <p className="text-[10px] text-muted-foreground mt-0.5">{stat.studentCount} Students</p>
                                                            </div>
                                                            <Badge variant="outline" className={cn("font-bold text-xs px-2 py-0.5", badgeColor)}>
                                                                {stat.rate.toFixed(1)}%
                                                            </Badge>
                                                        </div>
                                                        <div className="space-y-1.5 mt-3">
                                                            <div className="flex justify-between text-xs font-mono text-slate-600">
                                                                <span>Billed:</span>
                                                                <span>GH₵{(stat.totalBilled - stat.totalWaivers).toFixed(0)}</span>
                                                            </div>
                                                            <div className="flex justify-between text-xs font-mono text-emerald-600">
                                                                <span>Collected:</span>
                                                                <span>GH₵{stat.totalPaid.toFixed(0)}</span>
                                                            </div>
                                                            <div className="flex justify-between text-xs font-mono text-rose-600">
                                                                <span>Owed:</span>
                                                                <span>GH₵{stat.outstanding.toFixed(0)}</span>
                                                            </div>
                                                        </div>
                                                    </div>
                                                    <div className="mt-4 pt-2 border-t">
                                                        <div className="w-full bg-slate-100 h-2 rounded-full overflow-hidden">
                                                            <div 
                                                                className={cn("h-full transition-all duration-500", progressBarColor)}
                                                                style={{ width: `${Math.min(stat.rate, 100)}%` }}
                                                            />
                                                        </div>
                                                    </div>
                                                </Card>
                                            );
                                        })}
                                    </div>
                                )}
                            </TabsContent>
                                </>
                            )}
                        </Tabs>
                    </div>
                    
                    {/* Right: Cash Register Registry Widget */}
                    <div className="bg-white border border-slate-200/60 rounded-2xl p-5 shadow-sm self-start lg:sticky lg:top-6 transition-all">
                        <Card className="border-0 shadow-none p-0 flex flex-col bg-transparent">
                            <div>
                                <div className="flex items-center justify-between mb-4">
                                    <h3 className="font-bold text-slate-800 text-sm uppercase tracking-wider flex items-center gap-2">
                                        <Wallet className="h-4 w-4 text-slate-500" /> Cash Register Desk
                                    </h3>
                                    {isLoadingTills ? (
                                        <Loader2 className="h-4 w-4 animate-spin text-slate-400" />
                                    ) : activeTill ? (
                                        isTillRejected ? (
                                            <Badge className="bg-red-500 hover:bg-red-600 text-white font-extrabold flex items-center gap-1.5 py-0.5 animate-pulse">
                                                Rejected
                                            </Badge>
                                        ) : isTillFromPreviousDay ? (
                                            <Badge className="bg-amber-500 hover:bg-amber-600 text-white font-extrabold flex items-center gap-1.5 py-0.5 animate-pulse">
                                                Unsubmitted
                                            </Badge>
                                        ) : (
                                            <Badge className="bg-emerald-500 hover:bg-emerald-600 text-white font-extrabold flex items-center gap-1.5 py-0.5">
                                                <span className="h-1.5 w-1.5 rounded-full bg-white animate-ping" /> Open
                                            </Badge>
                                        )
                                    ) : (
                                        <Badge variant="destructive" className="font-extrabold py-0.5">Closed</Badge>
                                    )}
                                </div>
                                
                                {activeTill ? (
                                    isTillRejected ? (
                                        <div className="space-y-4 animate-in fade-in duration-300">
                                            <div className="p-4 bg-red-50 border border-red-200 rounded-xl flex items-start gap-2.5 shadow-sm">
                                                <AlertTriangle className="h-5 w-5 text-red-500 flex-shrink-0 mt-0.5 animate-bounce" />
                                                <div>
                                                    <p className="text-xs font-bold text-red-800">Till Rejected Alert</p>
                                                    <p className="text-[11px] text-red-700 mt-1 leading-normal font-medium">
                                                        Your cash till was rejected by the Director: &quot;{activeTill.directorApproval?.rejectionReason}&quot;. You must resolve discrepancies and re-submit it before you can record any payments.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    ) : isTillFromPreviousDay ? (
                                        <div className="space-y-4 animate-in fade-in duration-300">
                                            <div className="p-4 bg-amber-50 border border-amber-200 rounded-xl flex items-start gap-2.5 shadow-sm">
                                                <AlertTriangle className="h-5 w-5 text-amber-500 flex-shrink-0 mt-0.5 animate-bounce" />
                                                <div>
                                                    <p className="text-xs font-bold text-amber-800">Unsubmitted Till Alert</p>
                                                    <p className="text-[11px] text-amber-700 mt-1 leading-normal font-medium">
                                                        This register till was opened on a previous day. You are blocked from accepting new payments until you submit yesterday&apos;s till audit report.
                                                    </p>
                                                </div>
                                            </div>
                                        </div>
                                    ) : (
                                        <div className="space-y-4">
                                            <div className="p-4 bg-emerald-50/50 border border-emerald-100 rounded-xl">
                                                <p className="text-[10px] text-emerald-600 font-extrabold uppercase tracking-wide">Cash Balance in Till</p>
                                                <p className="text-3xl font-black text-emerald-800 tracking-tight mt-1">
                                                    GH₵{activeTill.currentBalance?.toFixed(2) || "0.00"}
                                                </p>
                                                <p className="text-[9px] text-slate-500 mt-2 font-medium">
                                                    Session ID: #{activeTill.id.substring(0, 8).toUpperCase()}
                                                </p>
                                            </div>
                                            <p className="text-xs text-slate-500 leading-relaxed">
                                                You are authorized to log cash payments from students. Receipts will link to this register desk.
                                            </p>
                                        </div>
                                    )
                                ) : (
                                    <div className="space-y-3">
                                        <div className="p-3.5 bg-rose-50/50 border border-rose-100 rounded-xl flex items-start gap-2.5">
                                            <AlertTriangle className="h-4 w-4 text-rose-500 flex-shrink-0 mt-0.5 animate-pulse" />
                                            <div>
                                                <p className="text-xs font-bold text-rose-800">Closed Registry</p>
                                                <p className="text-[11px] text-rose-600/90 mt-0.5 leading-normal">
                                                    You must open a cash till session before accepting any Cash payments from student bill ledgers.
                                                </p>
                                            </div>
                                        </div>
                                        <p className="text-xs text-slate-500 leading-relaxed">
                                            Opening registry initiates the digital cashier till tracking for correct payment reconciliation.
                                        </p>
                                    </div>
                                )}
                            </div>
                            <div className="mt-4 pt-3.5 border-t flex flex-col gap-2">
                                {activeTill ? (
                                    <Button asChild className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold h-10 text-xs shadow-xs">
                                        <a href="/dashboard/accounts/cash-till" className="flex items-center justify-center gap-2 cursor-pointer">
                                            {isTillRejected ? "Review & Re-submit Till" : isTillFromPreviousDay ? "Resolve & Submit Till" : "Open Till Dashboard"} <ArrowUpRight className="h-4 w-4" />
                                        </a>
                                    </Button>
                                ) : (
                                    <>
                                        <Button 
                                            onClick={handleOpenTill} 
                                            disabled={isOpeningTill || isLoadingTills}
                                            className="w-full bg-slate-900 hover:bg-slate-800 text-white font-bold h-10 text-xs shadow-xs cursor-pointer transition-all"
                                        >
                                            {isOpeningTill ? (
                                                <>
                                                    <Loader2 className="mr-2 h-4 w-4 animate-spin"/> Opening Till Session...
                                                </>
                                            ) : (
                                                <>
                                                    <PlusCircle className="mr-2 h-4 w-4 text-emerald-400" /> Open Till Session
                                                </>
                                            )}
                                        </Button>

                                        {/* Brief summary of last closed till session & quick links */}
                                        <div className="mt-3 pt-3 border-t border-slate-100 space-y-2.5">
                                            <div className="flex items-center justify-between text-[11px]">
                                                <span className="font-bold text-slate-700 flex items-center gap-1.5">
                                                    <History className="h-3.5 w-3.5 text-slate-500" />
                                                    Last Closed Session
                                                </span>
                                                {lastClosedTill && (
                                                    <Badge variant="outline" className="text-[10px] font-mono text-slate-500 bg-slate-50 border-slate-200 px-1.5 py-0">
                                                        #{lastClosedTill.id.substring(0, 6).toUpperCase()}
                                                    </Badge>
                                                )}
                                            </div>

                                            {lastClosedTill ? (
                                                <div className="p-2.5 bg-slate-50/80 rounded-xl border border-slate-200/60 text-[11px] space-y-1.5">
                                                    <div className="flex justify-between items-center text-slate-600">
                                                        <span className="text-slate-400">Closed:</span>
                                                        <span className="font-semibold text-slate-700">
                                                            {formatTillTimestamp(lastClosedTill.dateClosed || lastClosedTill.dateOpened)}
                                                        </span>
                                                    </div>
                                                    <div className="flex justify-between items-center text-slate-600">
                                                        <span className="text-slate-400">Expected Handover:</span>
                                                        <span className="font-mono font-bold text-slate-900">
                                                            GH₵{(lastClosedTill.expectedBalance ?? lastClosedTill.actualCashCounted ?? lastClosedTill.closingBalance ?? lastClosedTill.currentBalance ?? 0).toFixed(2)}
                                                        </span>
                                                    </div>
                                                    {lastClosedTill.accountantName && (
                                                        <div className="flex justify-between items-center text-slate-600">
                                                            <span className="text-slate-400">Cashier:</span>
                                                            <span className="text-slate-600 truncate max-w-[130px] font-medium">
                                                                {lastClosedTill.accountantName}
                                                            </span>
                                                        </div>
                                                    )}
                                                </div>
                                            ) : (
                                                <div className="p-2.5 bg-slate-50/60 rounded-xl border border-dashed border-slate-200 text-center">
                                                    <p className="text-[11px] text-slate-400">No previous till handover on record</p>
                                                </div>
                                            )}

                                            {/* Quick Till-Management Links */}
                                            <div className="grid grid-cols-2 gap-2 pt-1">
                                                <Button asChild variant="outline" size="sm" className="h-7 text-[11px] font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200">
                                                    <a href="/dashboard/accounts/cash-till" className="flex items-center justify-center gap-1.5 cursor-pointer">
                                                        <History className="h-3 w-3 text-slate-500" /> Till History
                                                    </a>
                                                </Button>
                                                <Button asChild variant="outline" size="sm" className="h-7 text-[11px] font-medium bg-slate-50 hover:bg-slate-100 text-slate-700 border-slate-200">
                                                    <a href="/dashboard/accounts/cash-till" className="flex items-center justify-center gap-1.5 cursor-pointer">
                                                        <Coins className="h-3 w-3 text-slate-500" /> Float Setup
                                                    </a>
                                                </Button>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>
                        </Card>
                    </div>
                </div>
                
                <Card className="border border-slate-200/60 shadow-sm rounded-2xl overflow-hidden">
                    <CardHeader className="bg-slate-50/50 border-b pb-4">
                        <div className="flex flex-col sm:flex-row justify-between items-start sm:items-center gap-4">
                            <div>
                                <CardTitle className="text-lg font-bold text-slate-800">Student Accounts & Invoices</CardTitle>
                                <CardDescription>Search for students to view ledgers, record custom bills, or register payments.</CardDescription>
                            </div>
                            <div className="flex items-center gap-3 flex-wrap">
                                <Button 
                                    variant="default" 
                                    className="bg-blue-600 hover:bg-blue-700 shadow-sm"
                                    onClick={() => setActiveForm(activeForm === 'single' ? null : 'single')}
                                >
                                    <PlusCircle className="mr-2 h-4 w-4" /> Single Bill
                                </Button>



                                <Button
                                    variant="outline"
                                    className="border-indigo-200 text-indigo-700 hover:bg-indigo-50 shadow-sm font-semibold"
                                    onClick={() => setParentLettersOpen(true)}
                                >
                                    <Printer className="mr-2 h-4 w-4" /> Parent Debt Letters
                                </Button>

                                {schoolId && (
                                  <BulkBillStudentsDialog
                                    schoolId={schoolId}
                                    students={students}
                                    classes={classes || []}
                                    defaultAcademicYear={effectiveAcademicYear}
                                    defaultTerm={activeTerm}
                                  />
                                )}
                                {schoolId && <BulkTermBillDialog schoolId={schoolId} students={students} allStudents={rawStudents as any[]} classes={classes || []} />}

                                <Button
                                    variant="outline"
                                    className="border-rose-200 text-rose-700 hover:bg-rose-50 shadow-sm font-semibold"
                                    onClick={() => setPrintDebtorsOpen(true)}
                                >
                                    <Printer className="mr-2 h-4 w-4" /> Print Debtors
                                </Button>

                                <Dialog open={activeForm === 'daily'} onOpenChange={(open) => setActiveForm(open ? 'daily' : null)}>
                                    <DialogTrigger asChild>
                                        <Button variant="outline" className="border-indigo-200 text-indigo-700 bg-indigo-50 shadow-sm">
                                            <RefreshCw className="mr-2 h-4 w-4" /> Sync Daily Bills
                                        </Button>
                                    </DialogTrigger>
                                    <DialogContent className="max-w-4xl max-h-[90vh] overflow-y-auto">
                                        <DialogHeader>
                                            <DialogTitle>Daily Billing Sync</DialogTitle>
                                            <DialogDescription>Scan attendance records and generate missing invoices.</DialogDescription>
                                        </DialogHeader>
                                        {schoolId && <ManualBillingReconciliation schoolId={schoolId} />}
                                    </DialogContent>
                                </Dialog>

                                <Button 
                                    variant={activeForm === 'levy' ? 'default' : 'outline'} 
                                    className="border-orange-200 text-orange-700 hover:bg-orange-50 shadow-sm"
                                    onClick={() => setActiveForm(activeForm === 'levy' ? null : 'levy')}
                                >
                                    <HandCoins className="mr-2 h-4 w-4" /> Manual Levy
                                </Button>

                                <DropdownMenu>
                                    <DropdownMenuTrigger asChild>
                                        <Button variant="outline" className="bg-slate-50 border-slate-300 text-slate-700">
                                            Termly Batch Operations <ChevronDown className="ml-2 h-4 w-4 text-slate-500" />
                                        </Button>
                                    </DropdownMenuTrigger>
                                    <DropdownMenuContent align="end" className="w-56">
                                        <DropdownMenuLabel>Start of Term Billing</DropdownMenuLabel>
                                        <DropdownMenuSeparator />
                                        
                                        <DropdownMenuItem onClick={() => setActiveForm('bulk')} className="cursor-pointer">
                                            <FileCog className="mr-2 h-4 w-4 text-blue-600" /> Batch Bill Class (General)
                                        </DropdownMenuItem>
                                        
                                        <DropdownMenuItem onClick={() => setActiveForm('termly-transport')} className="cursor-pointer">
                                            <BusIcon className="mr-2 h-4 w-4 text-amber-600" /> Generate Termly Transport
                                        </DropdownMenuItem>
                                        
                                        <DropdownMenuItem onClick={() => setActiveForm('termly-canteen')} className="cursor-pointer">
                                            <Utensils className="mr-2 h-4 w-4 text-green-600" /> Generate Termly Canteen
                                        </DropdownMenuItem>

                                        <DropdownMenuSeparator />

                                        <DropdownMenuItem onClick={() => setIsRolloverModalOpen(true)} className="cursor-pointer text-indigo-700 focus:text-indigo-800 focus:bg-indigo-50 font-bold">
                                            <ArrowRightLeft className="mr-2 h-4 w-4 text-indigo-600" /> End-of-Term Rollover (Roll Arrears Forward)
                                        </DropdownMenuItem>
                                    </DropdownMenuContent>
                                </DropdownMenu>

                                {schoolId && (
                                    <TermRolloverModal
                                        schoolId={schoolId}
                                        currentTermId={activeTerm}
                                        nextTermId={activeTerm.toLowerCase().includes('1') ? 'Term 2' : activeTerm.toLowerCase().includes('2') ? 'Term 3' : 'Term 1'}
                                        open={isRolloverModalOpen}
                                        onOpenChange={setIsRolloverModalOpen}
                                        onSuccess={() => forceRefetch()}
                                        trigger={null}
                                    />
                                )}
                            </div>
                        </div>
                    </CardHeader>
                    <CardContent className="p-6 space-y-6">
                        {activeForm === 'single' && schoolId && (
                            <div className="bg-blue-50/30 p-5 rounded-2xl border border-blue-100 mb-6 shadow-sm animate-in slide-in-from-top-2">
                                <div className="flex items-center gap-2 mb-4">
                                    <PlusCircle className="h-5 w-5 text-blue-600" />
                                    <h3 className="font-bold text-blue-900 text-sm">Create Single Custom Bill</h3>
                                </div>
                                <FinancialRecordForm setOpen={() => setActiveForm(null)} students={students || []} classes={classes || []} schoolId={schoolId} onRecordAdded={forceRefetch} academicYear={effectiveAcademicYear} term={activeTerm} termChoice={billingChoice} />
                            </div>
                        )}
                        
                        {activeForm === 'bulk' && schoolId && (
                            <div className="bg-indigo-50/30 p-5 rounded-2xl border border-indigo-100 mb-6 shadow-sm animate-in slide-in-from-top-2">
                                <div className="flex items-center gap-2 mb-4">
                                    <FileCog className="h-5 w-5 text-indigo-600" />
                                    <h3 className="font-bold text-indigo-900 text-sm">{"Bulk Class Billing Setup (Tuition / Levies)"}</h3>
                                </div>
                                <BulkBillingForm setOpen={() => setActiveForm(null)} classes={classes || []} students={students || []} schoolId={schoolId} onRecordsAdded={forceRefetch} academicYear={effectiveAcademicYear} term={activeTerm} termChoice={billingChoice} />
                            </div>
                        )}

                        {activeForm === 'termly-transport' && schoolId && (
                            <div className="bg-amber-50/30 p-5 rounded-2xl border border-amber-100 mb-6 shadow-sm animate-in slide-in-from-top-2">
                                <div className="flex items-center gap-2 mb-4">
                                    <BusIcon className="h-5 w-5 text-amber-600" />
                                    <h3 className="font-bold text-amber-900 text-sm">Batch Bill Termly Transport Subscriptions</h3>
                                </div>
                                <TermlyTransportForm setOpen={() => setActiveForm(null)} classes={classes || []} students={students || []} schoolId={schoolId} onRecordsAdded={forceRefetch} defaultAcademicYear={effectiveAcademicYear} defaultTerm={activeTerm} termChoice={billingChoice} />
                            </div>
                        )}

                        {activeForm === 'termly-canteen' && schoolId && (
                            <div className="bg-emerald-50/30 p-5 rounded-2xl border border-emerald-100 mb-6 shadow-sm animate-in slide-in-from-top-2">
                                <div className="flex items-center gap-2 mb-4">
                                    <Utensils className="h-5 w-5 text-emerald-600" />
                                    <h3 className="font-bold text-emerald-900 text-sm">Batch Bill Termly Canteen Subscriptions</h3>
                                </div>
                                <TermlyCanteenForm setOpen={() => setActiveForm(null)} classes={classes || []} students={students || []} schoolId={schoolId} onRecordsAdded={forceRefetch} defaultAcademicYear={effectiveAcademicYear} defaultTerm={activeTerm} termChoice={billingChoice} />
                            </div>
                        )}

                        {activeForm === 'levy' && schoolId && (
                            <div className="bg-orange-50/30 p-5 rounded-2xl border border-orange-100 mb-6 shadow-sm animate-in slide-in-from-top-2">
                                <div className="flex items-center gap-2 mb-4">
                                    <HandCoins className="h-5 w-5 text-orange-600" />
                                    <h3 className="font-bold text-orange-950 text-sm">Generate Daily Attendance-based Charges (Manual)</h3>
                                </div>
                                <DailyChargeForm 
                                    setOpen={() => setActiveForm(null)} 
                                    classes={classes || []} 
                                    students={students || []} 
                                    schoolId={schoolId} 
                                    onRecordsAdded={forceRefetch} 
                                    academicYear={effectiveAcademicYear}
                                    term={activeTerm}
                                />
                            </div>
                        )}

                        {activeForm === 'targeted-purge' && (
                            <div className="mb-6 animate-in slide-in-from-top-2">
                                <TargetedBillingPurgeTool 
                                    schoolId={schoolId || undefined}
                                    onClose={() => setActiveForm(null)}
                                    onPurgeComplete={() => {
                                        setActiveForm(null);
                                        forceRefetch();
                                    }}
                                />
                            </div>
                        )}

                        {/* Interactive Financial Ledger Mode Bar */}
                        {ledgerMode === 'on-demand' ? (
                            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5 px-3.5 py-2.5 bg-slate-50/80 border border-slate-200/80 rounded-xl text-xs mb-4">
                                <div className="flex items-center gap-2.5">
                                    <div className="flex items-center justify-center h-6 w-6 rounded-md bg-blue-100 text-blue-700 font-bold shrink-0">
                                        <Zap className="h-3.5 w-3.5" />
                                    </div>
                                    <p className="text-slate-600 text-xs">
                                        <span className="font-semibold text-slate-800">On-Demand Cashier Mode:</span> Searching or clicking any student loads only their ledger on-demand (~15–30 reads).
                                        {!viewTermId && (balanceIndex
                                            ? <> Balances for all students come from one summary (1 read), highest debt first{balanceIndexUpdated ? ` · updated ${balanceIndexUpdated.toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : ''}.</>
                                            : balanceIndexIssue === 'denied'
                                                ? <> Balances are not available to this account yet (database rules not deployed, or your role is not a finance role).</>
                                                : <> Balances will appear once the balance summary has been built (run the summary rebuild once after deploying).</>)}
                                    </p>
                                    {!viewTermId && (
                                        <Button variant="ghost" size="sm" onClick={() => { loadBalanceIndex(); loadRoster(); }} disabled={loadingBalanceIndex} className="h-7 px-2 text-[11px] text-indigo-700 shrink-0">
                                            {loadingBalanceIndex ? <Loader2 className="h-3 w-3 animate-spin" /> : 'Refresh balances'}
                                        </Button>
                                    )}
                                </div>
                                {Object.keys(cachedStudentRecords).length > 0 && (
                                    <Badge variant="secondary" className="text-[10px] bg-indigo-50 text-indigo-700 border border-indigo-200/60 font-medium shrink-0">
                                        {Object.keys(cachedStudentRecords).length} Student(s) Loaded in Session
                                    </Badge>
                                )}
                            </div>
                        ) : (
                            <div className="flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 bg-gradient-to-r from-emerald-50/90 via-teal-50/60 to-slate-50 border border-emerald-200/70 rounded-xl shadow-xs text-xs mb-4">
                                <div className="flex items-center gap-3">
                                    <div className="flex items-center justify-center h-8 w-8 rounded-lg bg-emerald-600 text-white font-black shadow-xs shrink-0">
                                        <CheckCircle2 className="h-4 w-4" />
                                    </div>
                                    <div>
                                        <div className="flex items-center gap-2 flex-wrap">
                                            <span className="font-bold text-slate-900 text-sm">
                                                ✅ 2-Tier Precision Ledger Active ({effectiveAcademicYear})
                                            </span>
                                            <Badge variant="default" className="bg-emerald-600 hover:bg-emerald-700 text-[10px]">
                                                {records?.length || 0} Records Reconciled
                                            </Badge>
                                        </div>
                                        <p className="text-slate-500 text-[11px] mt-0.5">
                                            Preserving 100% of unpaid arrears across all prior years, combined with all itemized transactions for {effectiveAcademicYear}.
                                        </p>
                                    </div>
                                </div>
                                <div className="flex items-center gap-2 shrink-0">
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => setLedgerMode('on-demand')}
                                        className="h-8 text-xs font-medium text-slate-600 hover:text-slate-900 bg-white"
                                    >
                                        <Zap className="h-3.5 w-3.5 mr-1.5 text-amber-600" /> Switch to On-Demand Mode
                                    </Button>
                                    <Button
                                        variant="outline"
                                        size="sm"
                                        onClick={() => forceRefetch()}
                                        disabled={isLoadingRecords}
                                        className="h-8 text-xs font-medium"
                                    >
                                        <RefreshCw className={cn("h-3.5 w-3.5 mr-1.5", isLoadingRecords && "animate-spin")} /> Refresh
                                    </Button>
                                </div>
                            </div>
                        )}

                        {/* Day-to-Day Cashier Search & Filter Strip */}
                        <div className="bg-white border border-slate-200/80 rounded-xl p-3 shadow-xs mb-4">
                            <div className="flex flex-col md:flex-row gap-3 justify-between items-stretch md:items-center flex-wrap">
                                <div className="flex flex-1 items-center gap-2 min-w-[240px]">
                                    <div className="relative w-full">
                                        <Search className="absolute left-2.5 top-2.5 h-4 w-4 text-muted-foreground" />
                                        <StudentSearchInput value={searchTerm} onChange={setSearchTerm} className="pl-8 bg-slate-50/50 border-slate-200 text-xs h-9 focus:bg-white transition-colors" placeholder="Search student by name or ID..." />
                                    </div>
                                </div>
                                
                                <div className="flex items-center gap-2 flex-wrap">
                                    {/* Term view: current open ledger, or a closed term (read-only) */}
                                    <Select
                                        value={viewTermId || 'current'}
                                        onValueChange={(v) => {
                                            if (v === 'current') {
                                                setViewTermId(null);
                                                setSelectedAcademicYear(activeAcademicYear);
                                            } else {
                                                setViewTermId(v);
                                                const t = closedTerms.find(ct => ct.termId === v);
                                                if (t) setSelectedAcademicYear(t.academicYear);
                                            }
                                        }}
                                    >
                                        <SelectTrigger className="h-9 text-xs w-[190px] bg-emerald-50/40 border-emerald-200 text-emerald-950 font-medium">
                                            <SelectValue placeholder="Term" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="current" className="text-xs font-medium">{currentTermLabel} (Current)</SelectItem>
                                            {closedTerms.map(t => (
                                                <SelectItem key={t.termId} value={t.termId} className="text-xs font-medium">{t.label} (Closed)</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    {/* Academic Year Selector (Multi-Year Auditing & History) */}
                                    <Select value={selectedAcademicYear || activeAcademicYear} onValueChange={(v) => setSelectedAcademicYear(v)}>
                                        <SelectTrigger className="h-9 text-xs w-[145px] bg-indigo-50/40 border-indigo-200 text-indigo-950 font-medium">
                                            <CalendarIcon className="mr-1.5 h-3.5 w-3.5 text-indigo-600" />
                                            <SelectValue placeholder="Academic Year" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            {availableAcademicYears.map(yr => (
                                                <SelectItem key={yr} value={yr} className="text-xs font-medium">
                                                    {yr} {yr === activeAcademicYear ? '(Current)' : '(Archive)'}
                                                </SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    {/* Class Filter */}
                                    <Select value={selectedBillingClassId} onValueChange={setSelectedBillingClassId}>
                                        <SelectTrigger className="h-9 text-xs w-[135px] bg-slate-50/50 border-slate-200">
                                            <SelectValue placeholder="All Classes" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All Classes</SelectItem>
                                            {(classes || []).map(cls => (
                                                <SelectItem key={cls.id} value={cls.id}>{cls.name}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>

                                    {/* Status Filter (Debtors vs Settled) */}
                                    <Select value={billingStatusFilter} onValueChange={(v: any) => setBillingStatusFilter(v)}>
                                        <SelectTrigger className="h-9 text-xs w-[135px] bg-slate-50/50 border-slate-200">
                                            <SelectValue placeholder="Status" />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="all">All Statuses</SelectItem>
                                            <SelectItem value="debtors">Debtors (Owing)</SelectItem>
                                            <SelectItem value="settled">Settled (No Debt)</SelectItem>
                                        </SelectContent>
                                    </Select>

                                    {/* Date Filter */}
                                    <Popover>
                                        <PopoverTrigger asChild>
                                            <Button variant={"outline"} className={cn("h-9 justify-start text-left font-normal text-xs bg-slate-50/50 border-slate-200", !globalDateRange && "text-muted-foreground")}>
                                                <CalendarIcon className="mr-2 h-4 w-4 text-slate-400" />
                                                {globalDateRange?.from ? (
                                                    globalDateRange.to ? (
                                                        <>{format(globalDateRange.from, "LLL dd, y")} - {format(globalDateRange.to, "LLL dd, y")}</>
                                                    ) : (
                                                        format(globalDateRange.from, "LLL dd, y")
                                                    )
                                                ) : (
                                                    <span>Date Range</span>
                                                )}
                                            </Button>
                                        </PopoverTrigger>
                                        <PopoverContent className="w-auto p-0" align="end">
                                            <Calendar initialFocus mode="range" defaultMonth={globalDateRange?.from} selected={globalDateRange} onSelect={setGlobalDateRange} numberOfMonths={2} />
                                        </PopoverContent>
                                    </Popover>

                                    {(searchTerm || selectedBillingClassId !== 'all' || billingStatusFilter !== 'all' || globalDateRange || (selectedAcademicYear && selectedAcademicYear !== activeAcademicYear)) && (
                                        <Button 
                                            variant="ghost" 
                                            size="sm"
                                            onClick={() => {
                                                setSearchTerm('');
                                                setSelectedBillingClassId('all');
                                                setBillingStatusFilter('all');
                                                setGlobalDateRange(undefined);
                                                setSelectedAcademicYear(activeAcademicYear);
                                            }}
                                            className="h-9 text-xs text-slate-500 hover:text-slate-800"
                                        >
                                            Reset Filters
                                        </Button>
                                    )}
                                </div>
                            </div>
                        </div>

                        {/* Closed-term banner */}
                        {viewedClosedTerm && (
                            <div className="mb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 bg-slate-100 border border-slate-300 rounded-xl text-xs text-slate-900 shadow-2xs">
                                <div>
                                    <span className="font-bold">Closed term: {viewedClosedTerm.label}.</span>{' '}
                                    These bills are archived and read-only. Any balance left on them was carried into the next term as Arrears or Credit Brought Forward, so it is not owed twice.
                                </div>
                                <Button size="sm" variant="outline" onClick={() => { setViewTermId(null); setSelectedAcademicYear(activeAcademicYear); }} className="h-8 text-xs font-semibold bg-white shrink-0">
                                    Back to {currentTermLabel}
                                </Button>
                            </div>
                        )}

                        {/* Historical Audit Alert Banner */}
                        {!viewTermId && selectedAcademicYear && selectedAcademicYear !== activeAcademicYear && (
                            <div className="mb-4 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-3 p-3.5 bg-amber-50/90 border border-amber-200 rounded-xl text-xs text-amber-950 shadow-2xs animate-in fade-in">
                                <div className="flex items-center gap-2.5">
                                    <div className="p-1.5 rounded-lg bg-amber-100 text-amber-700">
                                        <Clock className="h-4 w-4" />
                                    </div>
                                    <div>
                                        <span className="font-bold">Historical Audit Mode Active:</span> Viewing academic year <strong>{selectedAcademicYear}</strong>. 
                                        <span className="text-amber-800 ml-1">Prior unpaid arrears remain preserved in student opening balances without loss.</span>
                                    </div>
                                </div>
                                <Button 
                                    size="sm" 
                                    variant="outline" 
                                    onClick={() => setSelectedAcademicYear(activeAcademicYear)}
                                    className="h-8 text-xs font-semibold bg-white border-amber-300 text-amber-900 hover:bg-amber-100 shrink-0"
                                >
                                    Return to Current Year ({activeAcademicYear})
                                </Button>
                            </div>
                        )}
                        
                        {isLoading ? <div className="flex justify-center p-8"><Loader2 className="h-8 w-8 animate-spin"/></div> : (
                            <div className="space-y-2">
                                {filteredStudentsWithBills.length === 0 ? (
                                    <div className="text-center py-10 text-muted-foreground border-2 border-dashed rounded-lg">
                                        <p className="font-medium text-slate-600">No students match your filter criteria.</p>
                                        <p className="text-xs text-slate-400 mt-1">Try resetting the class, status, or search query.</p>
                                    </div>
                                ) : (
                                    <>
                                        <Accordion 
                                            type="single" 
                                            collapsible 
                                            value={expandedStudentKey} 
                                            onValueChange={(key) => {
                                                 // Prevent registering multiple rapid clicks while a student ledger is actively fetching
                                                 if (loadingStudentKey) return;
                                                 setExpandedStudentKey(key);
                                                 if (key) {
                                                     const isAlreadyLoaded = Boolean(records && records.length > 0) || (key in cachedStudentRecords);
                                                     if (!isAlreadyLoaded) {
                                                         setLoadingStudentKey(key);
                                                     } else {
                                                         setLoadingStudentKey(null);
                                                     }
                                                 } else {
                                                     setLoadingStudentKey(null);
                                                 }
                                             }} 
                                            className="w-full"
                                        >
                                            {paginatedStudentsWithBills.map(({ student, isLoaded, fromIndex, balance, openingArrears, currentTermBilled, records: sRecords }) => {
                                                const sKey = student.uid || student.id || student.studentId || '';
                                                const isExpanded = expandedStudentKey === sKey;
                                                const isCardLoading = (loadingStudentKey === sKey) || (isExpanded && !isLoaded);
                                                return (
                                                  <AccordionItem value={sKey} key={sKey} className="border rounded-lg mb-2 px-4 bg-white hover:border-slate-300 transition-colors">
                                                    <AccordionTrigger className={cn("hover:no-underline py-4", isCardLoading && "pointer-events-none cursor-wait opacity-90")}>
                                                        <div className='flex justify-between items-center w-full pr-4'>
                                                            <StudentDisplay student={student} variant="full" showAvatar />
                                                            <div className="flex items-center gap-4 text-right">
                                                                {isLoaded && openingArrears > 0.01 && (
                                                                    <div className="hidden sm:block text-right">
                                                                        <p className="text-[10px] uppercase font-bold text-amber-600">Arrears Brought Fwd</p>
                                                                        <p className="font-semibold text-xs text-amber-700 font-mono">GH₵{openingArrears.toFixed(2)}</p>
                                                                    </div>
                                                                )}
                                                                <div className="flex flex-col items-end">
                                                                    <p className="text-[10px] uppercase font-bold text-muted-foreground tracking-wider">Total Balance</p>
                                                                    {(isLoaded || fromIndex) && !isCardLoading ? (
                                                                        <div className="flex items-center gap-1.5 mt-0.5">
                                                                            <p className={cn("font-black text-base font-mono tracking-tight", balance > 0.01 ? "text-rose-600" : "text-emerald-600")}>
                                                                                GH₵{Math.abs(balance).toLocaleString(undefined, { minimumFractionDigits: 2, maximumFractionDigits: 2 })} {balance < -0.01 ? "(CR)" : ""}
                                                                            </p>
                                                                            <Badge 
                                                                                variant="outline"
                                                                                className={cn(
                                                                                    "text-[9px] font-bold px-1.5 py-0 uppercase tracking-wider",
                                                                                    balance > 0.01 
                                                                                        ? "bg-rose-50 text-rose-700 border-rose-200/80" 
                                                                                        : balance < -0.01
                                                                                            ? "bg-teal-50 text-teal-700 border-teal-200/80"
                                                                                            : "bg-emerald-50 text-emerald-700 border-emerald-200/80"
                                                                                )}
                                                                            >
                                                                                {balance > 0.01 ? "Debt" : balance < -0.01 ? "Credit" : "Settled"}
                                                                            </Badge>
                                                                        </div>
                                                                    ) : isCardLoading ? (
                                                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-indigo-50 text-indigo-700 border border-indigo-200 mt-0.5 animate-pulse shadow-2xs cursor-wait select-none">
                                                                            <Loader2 className="h-3 w-3 animate-spin text-indigo-600" />
                                                                            <span>Loading Ledger...</span>
                                                                        </div>
                                                                    ) : (
                                                                        <div className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md text-[11px] font-semibold bg-slate-50 text-slate-600 border border-slate-200/80 shadow-2xs hover:bg-slate-100 hover:text-slate-900 transition-colors mt-0.5">
                                                                            <Receipt className="h-3 w-3 text-slate-500" />
                                                                            <span>View Ledger & Balance</span>
                                                                        </div>
                                                                    )}
                                                                </div>
                                                            </div>
                                                        </div>
                                                    </AccordionTrigger>
                                                    <AccordionContent className="pt-2 pb-4 border-t mt-2">
                                                        {isExpanded ? (
                                                            <StudentLedgerDetail 
                                                                student={student} 
                                                                records={sRecords} 
                                                                cachedRecords={cachedStudentRecords[sKey] || cachedStudentRecords[student.id || ''] || cachedStudentRecords[student.uid || '']}
                                                                globalDateRange={globalDateRange}
                                                                viewTermId={viewTermId}
                                                                onLoadingChange={(loading) => {
                                                                    if (!loading && loadingStudentKey === sKey) {
                                                                        setLoadingStudentKey(null);
                                                                    }
                                                                }}
                                                                onRecordsLoaded={(loadedKey, recs) => {
                                                                    setLoadingStudentKey(null);
                                                                    setCachedStudentRecords(prev => {
                                                                        const updated = { ...prev, [loadedKey]: recs };
                                                                        if (student.id) updated[student.id] = recs;
                                                                        if (student.uid) updated[student.uid] = recs;
                                                                        if (student.studentId) updated[student.studentId] = recs;
                                                                        return updated;
                                                                    });
                                                                }}
                                                                onRecordPayment={(rec) => setDialogState({ type: 'payment', record: rec })} 
                                                                onApplyWaiver={(rec) => setDialogState({ type: 'waiver', record: rec })} 
                                                                onEditRecord={(rec) => setEditingRecord(rec)} 
                                                                onReverseTransaction={(rec) => setDialogState({ type: 'reversal', record: rec })}
                                                                effectiveAcademicYear={effectiveAcademicYear}
                                                            />
                                                        ) : (
                                                            <div className="py-4 text-center text-xs text-slate-400 flex items-center justify-center gap-2">
                                                                <Loader2 className="h-3.5 w-3.5 animate-spin text-slate-400" />
                                                                <span>Loading ledger...</span>
                                                            </div>
                                                        )}
                                                    </AccordionContent>
                                                  </AccordionItem>
                                                );
                                            })}
                                        </Accordion>

                                        {/* Pagination Footer */}
                                        <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-3 pb-12 sm:pb-16 mb-4 border-t border-slate-100 text-xs text-slate-600">
                                            <div className="flex items-center gap-2">
                                                <span>
                                                    Showing <strong className="text-slate-900 font-semibold">{billingPageSize === -1 ? 1 : Math.min(filteredStudentsWithBills.length, (billingPage - 1) * billingPageSize + 1)}</strong> to <strong className="text-slate-900 font-semibold">{billingPageSize === -1 ? filteredStudentsWithBills.length : Math.min(filteredStudentsWithBills.length, billingPage * billingPageSize)}</strong> of <strong className="text-slate-900 font-semibold">{filteredStudentsWithBills.length}</strong> students
                                                </span>
                                                {billingStatusFilter !== 'all' && (
                                                    <Badge variant="outline" className="text-[10px] uppercase">
                                                        {billingStatusFilter}
                                                    </Badge>
                                                )}
                                                {selectedBillingClassId !== 'all' && (
                                                    <Badge variant="outline" className="text-[10px]">
                                                        Class: {(classes || []).find(c => c.id === selectedBillingClassId)?.name || 'Filtered'}
                                                    </Badge>
                                                )}
                                            </div>
                                            <div className="flex items-center gap-3">
                                                <div className="flex items-center gap-1">
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-8 w-8 p-0"
                                                        disabled={billingPage <= 1}
                                                        onClick={() => setBillingPage(p => Math.max(1, p - 1))}
                                                    >
                                                        <ChevronLeft className="h-4 w-4" />
                                                    </Button>
                                                    <span className="text-xs px-2 font-medium">
                                                        Page {billingPage} of {totalBillingPages}
                                                    </span>
                                                    <Button
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-8 w-8 p-0"
                                                        disabled={billingPage >= totalBillingPages}
                                                        onClick={() => setBillingPage(p => Math.min(totalBillingPages, p + 1))}
                                                    >
                                                        <ChevronRight className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                                <div className="flex items-center gap-1.5 ml-2">
                                                    <span className="text-[11px] text-slate-500">Per page:</span>
                                                    <Select value={String(billingPageSize)} onValueChange={(val) => { setBillingPageSize(Number(val)); setBillingPage(1); }}>
                                                        <SelectTrigger className="h-8 text-xs w-[80px]">
                                                            <SelectValue />
                                                        </SelectTrigger>
                                                        <SelectContent>
                                                            <SelectItem value="15">15</SelectItem>
                                                            <SelectItem value="25">25</SelectItem>
                                                            <SelectItem value="50">50</SelectItem>
                                                            <SelectItem value="100">100</SelectItem>
                                                            <SelectItem value="-1">All</SelectItem>
                                                        </SelectContent>
                                                    </Select>
                                                </div>
                                            </div>
                                        </div>
                                    </>
                                )}
                            </div>
                        )}
                    </CardContent>
                </Card>
            </TabsContent>
            <TabsContent value="approval" className="space-y-6">
                 <Card>
                    <CardHeader>
                        <CardTitle className="flex items-center gap-2">
                            <span>Transaction Reversal Approvals</span>
                            {pendingReversals.length > 0 && (
                                <Badge className="bg-red-500 text-white font-bold text-[10px] ml-1">
                                    {pendingReversals.length} Pending
                                </Badge>
                            )}
                        </CardTitle>
                        <CardDescription>
                            Review and authorize requests submitted by cashiers and accountants to reverse recorded fee payments or bills.
                            {!canApprove && (
                                <span className="text-red-500 font-bold block mt-1 text-[11px] uppercase tracking-wider">
                                    ⚠️ Action locked: Only the Director can approve reversals.
                                </span>
                            )}
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                          <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Student</TableHead>
                                    <TableHead>Description</TableHead>
                                    <TableHead>Amount</TableHead>
                                    <TableHead>Reason</TableHead>
                                    <TableHead>Requested</TableHead>
                                    <TableHead className="text-right">Action</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {isLoadingPendingReversals && pendingReversals.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="text-center py-10">
                                            <div className="flex items-center justify-center gap-2 text-slate-500 text-xs">
                                                <Loader2 className="h-4 w-4 animate-spin text-indigo-600" />
                                                <span>Checking pending reversal requests...</span>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                )}
                                {pendingReversals.map(r => (
                                    <TableRow key={r.id}>
                                        <TableCell>
                                            <p className="font-bold text-slate-900">{r.studentName}</p>
                                            <p className="text-[10px] text-slate-400 font-mono">{r.studentId}</p>
                                        </TableCell>
                                        <TableCell>
                                            <span className="text-sm font-medium">{r.description}</span>
                                            <p className="text-[10px] uppercase font-bold text-slate-400">{r.type || 'Bill'}</p>
                                        </TableCell>
                                        <TableCell className="font-mono font-bold text-rose-600">GH₵{r.billedAmount.toFixed(2)}</TableCell>
                                        <TableCell className="max-w-xs italic text-xs text-slate-600">{(r as any).reversalReason || 'No reason specified'}</TableCell>
                                        <TableCell className="text-xs text-slate-500">
                                            {(r as any).reversalRequestedAt?.toDate ? format((r as any).reversalRequestedAt.toDate(), 'dd MMM yy, p') : 'Pending'}
                                        </TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex justify-end gap-2">
                                                <Button 
                                                    size="sm" 
                                                    variant="outline" 
                                                    className="text-slate-600 hover:text-red-600 hover:bg-red-50" 
                                                    disabled={isProcessingReversal === r.id || !canApprove}
                                                    onClick={() => handleRejectReversal(r)}
                                                >
                                                    {isProcessingReversal === r.id ? <Loader2 className="h-4 w-4 animate-spin"/> : "Reject"}
                                                </Button>
                                                <Button 
                                                    size="sm" 
                                                    className="bg-emerald-600 hover:bg-emerald-700 text-white font-semibold"
                                                    disabled={isProcessingReversal === r.id || !canApprove}
                                                    onClick={() => handleApproveReversal(r)}
                                                >
                                                    {isProcessingReversal === r.id ? <Loader2 className="h-4 w-4 animate-spin"/> : (
                                                        <span className="flex items-center gap-1">
                                                            <CheckCircle2 className="h-3.5 w-3.5" />
                                                            <span>Approve Reversal</span>
                                                        </span>
                                                    )}
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {!isLoadingPendingReversals && pendingReversals.length === 0 && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="text-center py-10 text-muted-foreground italic">
                                            No pending reversal requests.
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                          </Table>
                    </CardContent>
                 </Card>

                 <Card>
                    <CardHeader>
                        <CardTitle className="text-slate-800">Fees Waiver Approvals</CardTitle>
                        <CardDescription>
                            Review and authorize waiver requests submitted by the Accountant.
                            {role !== 'Director' && <span className="text-red-500 font-bold block mt-1 text-[11px] uppercase tracking-wider">⚠️ Action locked: Only the Director can approve waivers.</span>}
                        </CardDescription>
                    </CardHeader>
                    <CardContent>
                          <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead>Student</TableHead>
                                    <TableHead>Description</TableHead>
                                    <TableHead>Requested Waiver</TableHead>
                                    <TableHead>Reason</TableHead>
                                    <TableHead>Requested By</TableHead>
                                    <TableHead className="text-right">Action</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {pendingWaivers && pendingWaivers.map((w: any) => (
                                    <TableRow key={w.id}>
                                        <TableCell className="font-bold">{w.studentName}</TableCell>
                                        <TableCell className="text-sm">{w.recordDescription}</TableCell>
                                        <TableCell className="font-mono font-bold text-indigo-650">GH₵{w.requestedAmount.toFixed(2)}</TableCell>
                                        <TableCell className="max-w-xs italic text-xs">{w.reason}</TableCell>
                                        <TableCell className="text-xs">{w.requestedByName || 'Accountant'}</TableCell>
                                        <TableCell className="text-right">
                                            <div className="flex justify-end gap-2">
                                                <Button 
                                                    size="sm" 
                                                    variant="outline" 
                                                    className="text-red-650 hover:bg-red-50" 
                                                    disabled={isProcessingWaiver === w.id || role !== 'Director'}
                                                    onClick={() => handleRejectWaiver(w)}
                                                >
                                                    {isProcessingWaiver === w.id ? <Loader2 className="h-4 w-4 animate-spin"/> : "Reject"}
                                                </Button>
                                                <Button 
                                                    size="sm" 
                                                    className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold"
                                                    disabled={isProcessingWaiver === w.id || role !== 'Director'}
                                                    onClick={() => handleApproveWaiver(w)}
                                                >
                                                    {isProcessingWaiver === w.id ? <Loader2 className="h-4 w-4 animate-spin"/> : "Approve"}
                                                </Button>
                                            </div>
                                        </TableCell>
                                    </TableRow>
                                ))}
                                {(!pendingWaivers || pendingWaivers.length === 0) && (
                                    <TableRow>
                                        <TableCell colSpan={6} className="text-center py-10 text-muted-foreground italic">
                                            No pending waiver requests.
                                        </TableCell>
                                    </TableRow>
                                )}
                            </TableBody>
                          </Table>
                    </CardContent>
                 </Card>
             </TabsContent>
             <TabsContent value="sponsors" className="space-y-6">
                <div className="flex justify-between items-center">
                    <div>
                        <h2 className="text-xl font-bold text-slate-800">Sponsors & NGO Registry</h2>
                        <p className="text-sm text-slate-500 mt-1">Configure external sponsors and track deferred outstanding student balances against termly budgets.</p>
                    </div>
                    <Button onClick={() => {
                        setEditingSponsor(null);
                        setSponsorForm({ name: '', contactPerson: '', phone: '', email: '', budgetLimit: 0 });
                        setIsSponsorDialogOpen(true);
                    }}>
                        <PlusCircle className="h-4 w-4 mr-2" /> Add New Sponsor
                    </Button>
                </div>

                <div className="grid gap-6">
                    <Card>
                        <CardContent className="p-0">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Sponsor / NGO Name</TableHead>
                                        <TableHead>Contact Details</TableHead>
                                        <TableHead className="text-center">Sponsored Students</TableHead>
                                        <TableHead className="text-right">Termly Budget Limit</TableHead>
                                        <TableHead className="text-right">Total Outstanding Balance</TableHead>
                                        <TableHead className="text-center">Budget Utilization</TableHead>
                                        <TableHead className="text-right">Actions</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {sponsorsWithBalances.map((sp: any) => {
                                        const utilization = sp.budgetLimit > 0 ? Math.min(100, Math.round((sp.outstanding / sp.budgetLimit) * 100)) : 0;
                                        const limitExceeded = sp.outstanding > sp.budgetLimit && sp.budgetLimit > 0;
                                        return (
                                            <TableRow key={sp.id}>
                                                <TableCell className="font-bold text-slate-800">
                                                    <div className="flex flex-col">
                                                        <span>{sp.name}</span>
                                                        {limitExceeded && (
                                                            <span className="text-[10px] text-rose-600 font-extrabold uppercase mt-1 flex items-center gap-1 animate-pulse">
                                                                <AlertTriangle className="h-3 w-3" /> Budget Limit Exceeded
                                                            </span>
                                                        )}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-xs">
                                                    <div className="flex flex-col gap-0.5 text-slate-600">
                                                        {sp.contactPerson && <span className="font-medium text-slate-800">{sp.contactPerson}</span>}
                                                        {sp.phone && <span>Phone: {sp.phone}</span>}
                                                        {sp.email && <span>Email: {sp.email}</span>}
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-center">
                                                    {sp.sponsoredCount > 0 ? (
                                                        <Button 
                                                            variant="link" 
                                                            onClick={() => setSelectedSponsorIdForStudents(sp.id)}
                                                            className="font-bold text-indigo-650 hover:text-indigo-800 p-0 underline"
                                                        >
                                                            {sp.sponsoredCount} students
                                                        </Button>
                                                    ) : (
                                                        <span className="font-bold text-slate-400">0</span>
                                                    )}
                                                </TableCell>
                                                <TableCell className="text-right font-mono font-bold text-slate-700">GH₵{sp.budgetLimit.toLocaleString(undefined, { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="text-right font-mono font-black text-indigo-700">GH₵{sp.outstanding.toLocaleString(undefined, { minimumFractionDigits: 2 })}</TableCell>
                                                <TableCell className="max-w-[150px]">
                                                    <div className="flex flex-col gap-1 px-4">
                                                        <div className="flex justify-between text-[10px] font-bold text-slate-500">
                                                            <span>{utilization}%</span>
                                                            {sp.budgetLimit > 0 && <span>Limit: GH₵{Math.round(sp.budgetLimit)}</span>}
                                                        </div>
                                                        <Progress 
                                                            value={utilization} 
                                                            className={cn(
                                                                "h-2", 
                                                                limitExceeded ? "bg-rose-100 [&>[data-state=checked]]:bg-rose-600 animate-pulse" : "bg-slate-100 [&>[data-state=checked]]:bg-indigo-600"
                                                            )} 
                                                        />
                                                    </div>
                                                </TableCell>
                                                <TableCell className="text-right">
                                                    <div className="flex gap-2 justify-end">
                                                        <Button variant="ghost" size="icon" onClick={() => {
                                                            setEditingSponsor(sp);
                                                            setSponsorForm({
                                                                name: sp.name,
                                                                contactPerson: sp.contactPerson || '',
                                                                phone: sp.phone || '',
                                                                email: sp.email || '',
                                                                budgetLimit: sp.budgetLimit || 0
                                                            });
                                                            setIsSponsorDialogOpen(true);
                                                        }}>
                                                            <Edit className="h-4 w-4 text-blue-600" />
                                                        </Button>
                                                        <Button variant="ghost" size="icon" onClick={async () => {
                                                            if (sp.outstanding > 0.01) {
                                                                toast({
                                                                    variant: 'destructive',
                                                                    title: 'Cannot Delete',
                                                                    description: 'This sponsor has outstanding bills of GH₵' + sp.outstanding.toFixed(2) + '. You cannot delete a sponsor with active financial liabilities.'
                                                                });
                                                                return;
                                                            }
                                                            if (sp.hasBills) {
                                                                toast({
                                                                    variant: 'destructive',
                                                                    title: 'Cannot Delete',
                                                                    description: 'This sponsor has historical billing records associated with their sponsored students. Deleting them would violate audit trails.'
                                                                });
                                                                return;
                                                            }
                                                            if (sp.sponsoredCount > 0) {
                                                                toast({
                                                                    variant: 'destructive',
                                                                    title: 'Cannot Delete',
                                                                    description: 'This sponsor is currently assigned to ' + sp.sponsoredCount + ' students. Unlink them first.'
                                                                });
                                                                return;
                                                            }
                                                            if (confirm('Are you sure you want to delete sponsor ' + sp.name + '?')) {
                                                                try {
                                                                    await deleteDoc(doc(firestore!, 'sponsors', sp.id));
                                                                    toast({ title: 'Deleted', description: 'Sponsor deleted successfully.' });
                                                                    if (refetchSponsors) refetchSponsors();
                                                                } catch (e: any) {
                                                                    toast({ variant: 'destructive', title: 'Error', description: e.message });
                                                                }
                                                            }
                                                        }}>
                                                            <Trash2 className="h-4 w-4 text-rose-600" />
                                                        </Button>
                                                    </div>
                                                </TableCell>
                                            </TableRow>
                                        );
                                    })}
                                    {sponsorsWithBalances.length === 0 && (
                                        <TableRow>
                                            <TableCell colSpan={7} className="text-center py-20 text-slate-400 italic text-xs uppercase tracking-wider font-bold">
                                                No Sponsors or NGOs registered. Click 'Add New Sponsor' to begin.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </CardContent>
                    </Card>
                </div>

                <Dialog open={isSponsorDialogOpen} onOpenChange={setIsSponsorDialogOpen}>
                    <DialogContent className="sm:max-w-[450px]">
                        <DialogHeader>
                            <DialogTitle>{editingSponsor ? 'Edit Sponsor Details' : 'Register New Sponsor'}</DialogTitle>
                            <DialogDescription>Add a new sponsor to the master registry to manage deferred student billing.</DialogDescription>
                        </DialogHeader>
                        <form onSubmit={async (e) => {
                            e.preventDefault();
                            if (!firestore || !schoolId) return;
                            setIsSavingSponsor(true);
                            try {
                                if (editingSponsor) {
                                    await updateDoc(doc(firestore, 'sponsors', editingSponsor.id), {
                                        ...sponsorForm,
                                        budgetLimit: Number(sponsorForm.budgetLimit) || 0,
                                        updatedAt: serverTimestamp()
                                    });
                                    toast({ title: 'Updated', description: 'Sponsor details saved successfully.' });
                                } else {
                                    const newSponsorRef = doc(collection(firestore, 'sponsors'));
                                    await setDoc(newSponsorRef, {
                                        id: newSponsorRef.id,
                                        ...sponsorForm,
                                        budgetLimit: Number(sponsorForm.budgetLimit) || 0,
                                        schoolId,
                                        createdAt: serverTimestamp()
                                    });
                                    toast({ title: 'Registered', description: 'New sponsor created successfully.' });
                                }
                                setIsSponsorDialogOpen(false);
                                if (refetchSponsors) refetchSponsors();
                            } catch (error: any) {
                                toast({ variant: 'destructive', title: 'Error', description: error.message });
                            } finally {
                                setIsSavingSponsor(false);
                            }
                        }} className="space-y-4 py-2">
                            <div className="space-y-1">
                                <Label>Sponsor / NGO Name *</Label>
                                <Input 
                                    required
                                    value={sponsorForm.name}
                                    onChange={e => setSponsorForm({...sponsorForm, name: e.target.value})}
                                    placeholder="e.g. Save the Children, Compassion Intl"
                                    className="bg-white"
                                />
                            </div>
                            <div className="space-y-1">
                                <Label>Contact Person</Label>
                                <Input 
                                    value={sponsorForm.contactPerson}
                                    onChange={e => setSponsorForm({...sponsorForm, contactPerson: e.target.value})}
                                    placeholder="e.g. James Gambrah"
                                    className="bg-white"
                                />
                            </div>
                            <div className="grid grid-cols-2 gap-4">
                                <div className="space-y-1">
                                    <Label>Phone Number</Label>
                                    <Input 
                                        value={sponsorForm.phone}
                                        onChange={e => setSponsorForm({...sponsorForm, phone: e.target.value})}
                                        placeholder="e.g. +23324..."
                                        className="bg-white"
                                    />
                                </div>
                                <div className="space-y-1">
                                    <Label>Email Address</Label>
                                    <Input 
                                        type="email"
                                        value={sponsorForm.email}
                                        onChange={e => setSponsorForm({...sponsorForm, email: e.target.value})}
                                        placeholder="e.g. contact@ngo.org"
                                        className="bg-white"
                                    />
                                </div>
                            </div>
                            <div className="space-y-1">
                                <Label>Termly Budget / Credit Limit (GH₵) *</Label>
                                <Input 
                                    type="number"
                                    required
                                    value={sponsorForm.budgetLimit}
                                    onChange={e => setSponsorForm({...sponsorForm, budgetLimit: parseFloat(e.target.value) || 0})}
                                    placeholder="e.g. 10000"
                                    className="bg-white"
                                />
                                <span className="text-[10px] text-slate-400">Sets the maximum limit of sponsored outstanding fees allowed for this term.</span>
                            </div>
                            <DialogFooter className="pt-4 border-t">
                                <Button type="submit" className="w-full" disabled={isSavingSponsor}>
                                    {isSavingSponsor ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : null}
                                    {editingSponsor ? 'Save Details' : 'Register Sponsor'}
                                </Button>
                            </DialogFooter>
                        </form>
                    </DialogContent>
                </Dialog>
            </TabsContent>
        </Tabs>

        {dialogState.record && dialogState.type === 'payment' && (
            <RecordPaymentDialog record={dialogState.record} open={true} setOpen={() => setDialogState({type:'payment', record: null})} onUpdate={() => handleRecordUpdate(dialogState.record?.studentId)} />
        )}
        {dialogState.record && dialogState.type === 'waiver' && (
            <ApplyWaiverDialog record={dialogState.record} open={true} setOpen={() => setDialogState({type:'waiver', record: null})} onUpdate={() => handleRecordUpdate(dialogState.record?.studentId)} />
        )}
        {dialogState.record && dialogState.type === 'reversal' && (
            <ReversalRequestDialog record={dialogState.record} activeTill={activeTill} open={true} setOpen={() => setDialogState({type:'reversal', record: null})} onUpdate={() => { handleRecordUpdate(dialogState.record?.studentId); refetchPendingReversals(); }} />
        )}
        {editingRecord && (
            <EditRecordDialog 
                record={editingRecord} 
                activeAcademicYear={effectiveAcademicYear || activeAcademicYear}
                termChoice={billingChoice}
                open={true} 
                setOpen={() => setEditingRecord(null)} 
                onUpdate={() => handleRecordUpdate(editingRecord?.studentId)} 
            />
        )}
        {selectedSponsorIdForStudents && (
            <Dialog open={true} onOpenChange={(open) => !open && setSelectedSponsorIdForStudents(null)}>
                <DialogContent className="sm:max-w-4xl max-h-[85vh] overflow-y-auto">
                    <DialogHeader>
                        <DialogTitle className="flex items-center gap-2 text-lg font-bold">
                            <Users className="h-5 w-5 text-indigo-650" />
                            {selectedSponsor?.name} - Sponsored Student Invoices
                        </DialogTitle>
                        <DialogDescription>
                            Itemized breakdown of fees and outstanding balances for all students sponsored by this organization.
                        </DialogDescription>
                    </DialogHeader>

                    <div className="space-y-4 py-2">
                        {/* Quick metrics */}
                        <div className="grid grid-cols-3 gap-4">
                            <div className="bg-slate-50 border p-3 rounded-xl">
                                <span className="text-[10px] font-bold text-slate-500 uppercase">Total Ward(s)</span>
                                <p className="text-xl font-extrabold text-slate-800 mt-1">{sponsoredStudentsBreakdown.length}</p>
                            </div>
                            <div className="bg-slate-50 border p-3 rounded-xl">
                                <span className="text-[10px] font-bold text-slate-500 uppercase">Total Budget Limit</span>
                                <p className="text-xl font-extrabold text-slate-800 mt-1">GH₵{selectedSponsor?.budgetLimit.toLocaleString()}</p>
                            </div>
                            <div className="bg-slate-50 border p-3 rounded-xl border-indigo-100 bg-indigo-50/20">
                                <span className="text-[10px] font-bold text-indigo-500 uppercase">Grand Outstanding Total</span>
                                <p className="text-xl font-black text-indigo-700 mt-1 font-mono">GH₵{sponsoredStudentsBreakdown.reduce((sum, s) => sum + s.total, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
                            </div>
                        </div>

                        {/* Students breakdown table */}
                        <div className="border rounded-lg overflow-hidden bg-white">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead>Student ID</TableHead>
                                        <TableHead>Student Name</TableHead>
                                        <TableHead>Class</TableHead>
                                        <TableHead className="text-right">Tuition</TableHead>
                                        <TableHead className="text-right">Canteen</TableHead>
                                        <TableHead className="text-right">Transport</TableHead>
                                        <TableHead className="text-right">Other</TableHead>
                                        <TableHead className="text-right">Total Owed</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {sponsoredStudentsBreakdown.map((s) => (
                                        <TableRow key={s.student.uid}>
                                            <TableCell className="font-mono text-xs">{s.student.studentId || 'ID Pending'}</TableCell>
                                            <TableCell className="font-bold text-slate-800">{s.student.firstName} {s.student.lastName}</TableCell>
                                            <TableCell className="text-xs font-semibold text-slate-500">{s.className}</TableCell>
                                            <TableCell className="text-right font-mono text-xs">GH₵{s.tuition.toFixed(2)}</TableCell>
                                            <TableCell className="text-right font-mono text-xs">GH₵{s.canteen.toFixed(2)}</TableCell>
                                            <TableCell className="text-right font-mono text-xs">GH₵{s.transport.toFixed(2)}</TableCell>
                                            <TableCell className="text-right font-mono text-xs">GH₵{s.other.toFixed(2)}</TableCell>
                                            <TableCell className="text-right font-bold font-mono text-indigo-650 text-xs">GH₵{s.total.toFixed(2)}</TableCell>
                                        </TableRow>
                                    ))}
                                    {sponsoredStudentsBreakdown.length === 0 && (
                                        <TableRow>
                                            <TableCell colSpan={8} className="text-center py-10 text-slate-400 italic text-xs uppercase tracking-wider font-bold">
                                                No students are currently linked to this sponsor.
                                            </TableCell>
                                        </TableRow>
                                    )}
                                </TableBody>
                            </Table>
                        </div>
                    </div>

                    <DialogFooter className="pt-4 border-t mt-2">
                        <Button variant="outline" onClick={() => setSelectedSponsorIdForStudents(null)}>Close</Button>
                        <Button 
                            disabled={sponsoredStudentsBreakdown.length === 0}
                            onClick={() => {
                                setSelectedSponsorIdForPrint(selectedSponsor.id);
                                setActivePrintType('sponsor-statement');
                                setTimeout(() => {
                                    window.print();
                                }, 150);
                            }}
                            className="bg-indigo-600 hover:bg-indigo-700"
                        >
                            <Printer className="mr-2 h-4 w-4" /> Print Sponsor Statement Invoice
                        </Button>
                    </DialogFooter>
                </DialogContent>
            </Dialog>
        )}
        {activePrintType === 'sponsor-statement' && (
            <SponsorStatementPrintArea 
                sponsorId={selectedSponsorIdForPrint}
                sponsorsList={sponsorsList}
                students={students}
                classes={classes || []}
                records={records}
                schoolName={schoolName}
                schoolProfile={schoolProfile}
            />
        )}
        <PrintDebtorsDialog 
            open={printDebtorsOpen} 
            setOpen={setPrintDebtorsOpen} 
            classes={classes || []} 
            printMode={printMode}
            setPrintMode={setPrintMode}
            selectedClassId={selectedClassId}
            setSelectedClassId={setSelectedClassId}
            minDebt={minDebt}
            setMinDebt={setMinDebt}
            debtorsCount={debtors.length}
            sourceNote={isLedgerLoaded ? '' : (indexRows ? 'Balances come from the live balance list. Load the school ledger first if you want the Tuition / Canteen / Transport columns.' : 'Balances are still loading…')}
            classDebtorsCount={(classGroupedDebtors[selectedClassId] || []).length}
            totalSum={debtors.reduce((sum, d) => sum + d.balance, 0)}
            onPrint={handlePrintDebtorsList}
            onDownload={() => { void handleDownloadDebtorsPdf(false); }}
        />


        <ParentDemandLettersDialog
            open={parentLettersOpen}
            setOpen={setParentLettersOpen}
            parents={parents || []}
            students={students || []}
            classes={classes || []}
            records={records || []}
            isSending={isPreparingLetter}
            onPrint={handlePrintParentLetter}
            balanceForStudent={letterBalanceFor}
        />

        {activePrintType === 'parent-letter' && (
          <ParentLetterPrintArea
            parentId={selectedParentIdForPrint}
            parents={parents || []}
            students={students || []}
            classes={classes || []}
            records={letterRecords || records || []}
            schoolProfile={schoolProfile}
          />
        )}

        {activePrintType === 'debtors-list' && (
          <div id="debtors-print-area" className="hidden print:block text-black bg-white w-full">
            <style dangerouslySetInnerHTML={{ __html: `
              @media print {
                * {
                  -webkit-print-color-adjust: exact !important;
                  print-color-adjust: exact !important;
                }
                html, body {
                  height: auto !important;
                  min-height: 0 !important;
                  max-height: none !important;
                  overflow: hidden !important;
                  background: white !important;
                  color: black !important;
                  margin: 0 !important;
                  padding: 0 !important;
                  scrollbar-width: none !important;
                  -ms-overflow-style: none !important;
                }

                ::-webkit-scrollbar {
                  display: none !important;
                  width: 0 !important;
                  height: 0 !important;
                }

                /* Hide all interactive app elements and portal dialogs */
                aside, nav, header, footer, button, [role="dialog"], [data-radix-portal], .fixed.inset-0 {
                  display: none !important;
                  height: 0 !important;
                  width: 0 !important;
                  overflow: hidden !important;
                  visibility: hidden !important;
                }

                /* Reset parent layouts to block / natural flow and remove margins */
                div.flex.h-screen {
                  display: block !important;
                  height: auto !important;
                  min-height: 0 !important;
                  max-height: none !important;
                  overflow: hidden !important;
                  position: static !important;
                }

                div.flex.flex-1.flex-col {
                  display: block !important;
                  margin-left: 0 !important;
                  padding-left: 0 !important;
                  height: auto !important;
                  min-height: 0 !important;
                  max-height: none !important;
                  overflow: hidden !important;
                  position: static !important;
                }

                main {
                  display: block !important;
                  height: auto !important;
                  min-height: 0 !important;
                  max-height: none !important;
                  overflow: hidden !important;
                  position: static !important;
                  padding: 0 !important;
                  margin: 0 !important;
                }

                div.p-4.md\:p-8,
                div.pb-24,
                div.space-y-6.accounts-page-container {
                  display: block !important;
                  height: auto !important;
                  min-height: 0 !important;
                  max-height: none !important;
                  overflow: visible !important;
                  position: static !important;
                  padding: 0 !important;
                  margin: 0 !important;
                  border: none !important;
                  box-shadow: none !important;
                }

                /* Hide other elements inside accounts-page-container except print area */
                .accounts-page-container > *:not(#debtors-print-area) {
                  display: none !important;
                }

                #debtors-print-area {
                  display: block !important;
                  visibility: visible !important;
                  position: static !important;
                  width: 100% !important;
                  height: auto !important;
                  overflow: visible !important;
                  background: white !important;
                  color: black !important;
                  margin: 0 !important;
                  padding: 0 !important;
                }

                .page-break {
                  page-break-after: always !important;
                  break-after: page !important;
                  height: 0 !important;
                  overflow: hidden !important;
                }

                table {
                  width: 100% !important;
                  border-collapse: collapse !important;
                  table-layout: fixed !important;
                  margin-top: 10px !important;
                }

                thead { display: table-header-group !important; }
                tr {
                  page-break-inside: avoid !important;
                  break-inside: avoid !important;
                }
                h1, h2, h3 { break-after: avoid !important; }

                th, td {
                  font-size: 12px !important;
                  padding: 6px 6px !important;
                  border: 1px solid #1e293b !important;
                  word-wrap: break-word !important;
                  overflow: hidden !important;
                }

                th {
                  font-size: 13px !important;
                  background-color: #cbd5e1 !important;
                  color: #0f172a !important;
                  font-weight: 800 !important;
                }

                /* Make student name bold and highly readable */
                td:nth-child(2) {
                  font-size: 12px !important;
                  font-weight: 700 !important;
                  color: #0f172a !important;
                }

                /* Make financial numbers columns bold and clear */
                td.text-right {
                  font-weight: 700 !important;
                  font-size: 12.5px !important;
                  color: #1e293b !important;
                }

                /* Highlight outstanding total balance column with rose color and soft background */
                td.text-right:last-child {
                  font-weight: 900 !important;
                  font-size: 14px !important;
                  color: #be123c !important;
                  background-color: #fff1f2 !important;
                }

                /* Sizing and visibility overrides for headings */
                h1 {
                  font-size: 26px !important;
                  font-weight: 900 !important;
                  color: #0f172a !important;
                }
                h2 {
                  font-size: 18px !important;
                  font-weight: 800 !important;
                  color: #1e293b !important;
                }
                h3 {
                  font-size: 15px !important;
                  font-weight: 800 !important;
                  color: #0f172a !important;
                }

                /* Meta data info box at top of class sheet */
                .p-4.bg-slate-50 {
                  background-color: #f8fafc !important;
                  border: 2px solid #94a3b8 !important;
                  font-size: 12px !important;
                }
                .p-4.bg-slate-50 span {
                  font-weight: 800 !important;
                }

                .col-id { width: 14% !important; }
                .col-name { width: 22% !important; }
                .col-fee { width: 12% !important; }
                .col-total { width: 16% !important; }

                @page {
                  size: A4 portrait;
                  margin: 0.4in !important;
                }
              }
            `}} />

            {printMode === 'whole-school-grouped' ? (
              <div className="space-y-6">
                <div className="border-b-4 border-slate-900 pb-4 text-center">
                  <h1 className="text-2xl font-black uppercase tracking-tight">{schoolName}</h1>
                  <h2 className="text-lg font-extrabold uppercase tracking-wide text-slate-700 mt-1">Whole School Debtors List Report</h2>
                  <p className="text-xs text-slate-500 font-bold uppercase mt-1">Generated: {format(new Date(), 'PPpp')}</p>
                </div>

                <div className="grid grid-cols-2 gap-4 py-4 text-sm border-b mb-4">
                  <div className="border p-3 rounded-lg text-center bg-slate-50">
                    <p className="text-xs font-bold text-slate-500 uppercase">Total School Debtors</p>
                    <p className="text-xl font-extrabold text-slate-800 mt-1">{debtors.length}</p>
                  </div>
                  <div className="border p-3 rounded-lg text-center bg-slate-50">
                    <p className="text-xs font-bold text-slate-500 uppercase">Total Outstanding Sum</p>
                    <p className="text-xl font-extrabold text-rose-600 mt-1">GH₵{debtors.reduce((sum, d) => sum + d.balance, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}</p>
                  </div>
                </div>

                <div className="space-y-8">
                  {classesToPrint?.map(c => {
                    if (!c) return null;
                    const classDebtors = classGroupedDebtors[c.id] || [];
                    if (classDebtors.length === 0) return null;

                    return (
                      <div key={c.id} className="space-y-3">
                        <div className="bg-slate-100 p-2 rounded-lg border flex justify-between items-center">
                          <h3 className="font-extrabold text-sm uppercase text-slate-800">{c.name}</h3>
                          <span className="text-xs font-bold text-slate-650 font-mono">
                            {classDebtors.length} debtors | Total: GH₵{classDebtors.reduce((sum, d) => sum + d.balance, 0).toLocaleString(undefined, { minimumFractionDigits: 2 })}
                          </span>
                        </div>

                        <table>
                          <thead>
                            <tr>
                              <th className="col-id text-left">Student ID</th>
                              <th className="col-name text-left">Name</th>
                              {debtorsHaveBreakdown ? (<>
                              <th className="col-fee text-right">Tuition</th>
                              <th className="col-fee text-right">Canteen</th>
                              <th className="col-fee text-right">Transport</th>
                              <th className="col-fee text-right">Other</th>
                              </>) : (<>
                              <th className="col-fee text-left">Class</th>
                              <th className="col-fee text-right">Oldest overdue</th>
                              </>)}
                              <th className="col-total text-right">Total Balance</th>
                            </tr>
                          </thead>
                          <tbody>
                            {classDebtors.map(d => (
                              <tr key={d.student.uid}>
                                <td className="font-mono text-left">{d.student.studentId || (d.student as any).admissionNo || (d.student as any).admissionNumber || '—'}</td>
                                <td className="font-bold text-left">{d.student.firstName} {d.student.lastName}</td>
                                {d.breakdown ? (<>
                                <td className="text-right font-mono">GH₵{d.breakdown.tuition.toFixed(2)}</td>
                                <td className="text-right font-mono">GH₵{d.breakdown.canteen.toFixed(2)}</td>
                                <td className="text-right font-mono">GH₵{d.breakdown.transport.toFixed(2)}</td>
                                <td className="text-right font-mono">GH₵{d.breakdown.other.toFixed(2)}</td>
                                </>) : (<>
                                <td className="text-left">{classesMap.get(d.student.classId) || '—'}</td>
                                <td className="text-right font-mono">{d.oldestOverdueDays ? `${d.oldestOverdueDays} days` : '—'}</td>
                                </>)}
                                <td className="text-right font-bold font-mono text-rose-600">GH₵{d.balance.toFixed(2)}</td>
                              </tr>
                            ))}
                          </tbody>
                        </table>
                      </div>
                    );
                  })}
                </div>

                <div className="grid grid-cols-2 gap-8 pt-12 text-center text-xs">
                  <div>
                    <div className="border-b border-slate-400 h-8 max-w-[220px] mx-auto"></div>
                    <p className="font-bold text-slate-500 mt-2 uppercase text-[10px]">Accounts Officer Signature</p>
                  </div>
                  <div>
                    <div className="border-b border-slate-400 h-8 max-w-[220px] mx-auto"></div>
                    <p className="font-bold text-slate-500 mt-2 uppercase text-[10px]">Headmaster / Director Approval</p>
                  </div>
                </div>
              </div>
            ) : (
              <div className="space-y-12">
                {classesToPrint?.map((c, index) => {
                  if (!c) return null;
                  const classDebtors = classGroupedDebtors[c.id] || [];
                  if (classDebtors.length === 0) return null;

                  const classTotal = classDebtors.reduce((sum, d) => sum + d.balance, 0);

                  return (
                    <div key={c.id} className={cn("space-y-6", index < classesToPrint.length - 1 && "page-break")}>
                      <div className="border-b-4 border-slate-900 pb-4 text-center">
                        <h1 className="text-2xl font-black uppercase tracking-tight">{schoolName}</h1>
                        <h2 className="text-lg font-extrabold uppercase tracking-wide text-slate-700 mt-1">Class Debtors Collection Sheet</h2>
                        <h3 className="text-base font-black text-rose-600 uppercase tracking-wider mt-1">Class Target: {c.name}</h3>
                        <p className="text-xs text-slate-500 font-bold uppercase mt-1">Printed Date: {format(new Date(), 'PP')}</p>
                      </div>

                      <div className="p-4 bg-slate-50 border-2 border-slate-200 rounded-xl grid grid-cols-2 gap-4 text-xs font-bold text-slate-700 uppercase">
                        <div>Class: <span className="font-extrabold text-slate-900">{c.name}</span></div>
                        <div className="text-right">Debtors Owed: <span className="font-extrabold text-slate-900">{classDebtors.length} ward(s)</span></div>
                        <div className="col-span-2 text-center border-t pt-2 mt-2 text-sm text-rose-700 font-black">
                          Total Class Deficit Owed: GH₵{classTotal.toLocaleString(undefined, { minimumFractionDigits: 2 })}
                        </div>
                      </div>

                      <table>
                        <thead>
                          <tr>
                            <th className="col-id text-left">Student ID</th>
                            <th className="col-name text-left">Student Name</th>
                            {debtorsHaveBreakdown ? (<>
                            <th className="col-fee text-right">Tuition</th>
                            <th className="col-fee text-right">Canteen</th>
                            <th className="col-fee text-right">Transport</th>
                            <th className="col-fee text-right">Other</th>
                            </>) : (<>
                            <th className="col-fee text-left">Class</th>
                            <th className="col-fee text-right">Oldest overdue</th>
                            </>)}
                            <th className="col-total text-right">Total Balance</th>
                          </tr>
                        </thead>
                        <tbody>
                          {classDebtors.map(d => (
                            <tr key={d.student.uid}>
                              <td className="font-mono text-left">{d.student.studentId || (d.student as any).admissionNo || (d.student as any).admissionNumber || '—'}</td>
                              <td className="font-black text-slate-800 text-left">{d.student.firstName} {d.student.lastName}</td>
                              {d.breakdown ? (<>
                              <td className="text-right font-mono">GH₵{d.breakdown.tuition.toFixed(2)}</td>
                              <td className="text-right font-mono">GH₵{d.breakdown.canteen.toFixed(2)}</td>
                              <td className="text-right font-mono">GH₵{d.breakdown.transport.toFixed(2)}</td>
                              <td className="text-right font-mono">GH₵{d.breakdown.other.toFixed(2)}</td>
                              </>) : (<>
                              <td className="text-left">{classesMap.get(d.student.classId) || '—'}</td>
                              <td className="text-right font-mono">{d.oldestOverdueDays ? `${d.oldestOverdueDays} days` : '—'}</td>
                              </>)}
                              <td className="text-right font-black font-mono text-rose-600 text-[11px]">GH₵{d.balance.toFixed(2)}</td>
                            </tr>
                          ))}
                        </tbody>
                      </table>

                      <div className="pt-4 text-[10px] text-slate-400 leading-normal italic">
                        Notice to Class Teacher: Please check receipts or online portals for payments recorded after the printed date before enforcing balance reminders.
                      </div>

                      <div className="grid grid-cols-2 gap-8 pt-10 text-center text-xs">
                        <div>
                          <div className="border-b border-slate-400 h-8 max-w-[200px] mx-auto"></div>
                          <p className="font-bold text-slate-500 mt-2 uppercase text-[9px]">Class Teacher Signature</p>
                        </div>
                        <div>
                          <div className="border-b border-slate-400 h-8 max-w-[200px] mx-auto"></div>
                          <p className="font-bold text-slate-500 mt-2 uppercase text-[9px]">Authorized Finance Auditor</p>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        )}
    </div>
    </FinancialIdentityProvider>
  );
}
