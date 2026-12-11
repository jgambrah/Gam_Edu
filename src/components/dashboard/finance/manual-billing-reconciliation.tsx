'use client';

import { useState } from 'react';
import { useFirestore, useUser } from '@/firebase';
import { collection, query, where, getDocs, doc, getDoc, Timestamp } from 'firebase/firestore';
import { format } from 'date-fns';
import { schoolDayQueryBoundsUtc, schoolTodayLocalDate } from '@/lib/attendance-date';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CalendarIcon, Loader2, Search, AlertCircle, CheckCircle2, Undo2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { chargeSavedRegister } from '@/lib/register-charging';
import { dailyDecisionFor, fetchBillingPauses, fetchCurrentTermStamp, loadDailyChargeInputs, serviceBillsByIds } from '@/lib/billing';
import { isServicePausedOnDate } from '@/lib/billing-pause';
import {
    absenceLevyIds,
    applyAbsenceRecovery,
    isRecordedPresence,
    planAbsenceRecovery,
    planMissingCharges,
    type AbsenceRecoveryItem,
    type MissingChargeItem,
    type RecoveryRun,
} from '@/lib/billing-recovery';
import { firestoreRecoveryIO, readDayAttendance } from '@/lib/billing-recovery-firestore';

const NOT_CHARGEABLE_LABEL: Record<string, string> = {
    'covered-by-fixed-term': 'covered by a termly bill',
    'billed-by-fixed-term': 'on termly billing',
    'exempt': 'exempt or zero individual rate',
    'paused': 'service paused',
    'no-rate': 'no rate set',
    'not-a-service-day': 'not a service day in the calendar',
    'conflicting-arrangements': 'conflicting individual arrangements (resolve in Individual Rates)',
};
const money = (n: number) => `GH₵${(Number(n) || 0).toFixed(2)}`;
const serviceLabel = (s: string) => (s === 'canteen' ? 'Canteen' : 'Transport');

export function ManualBillingReconciliation({ schoolId }: { schoolId: string }) {
    const firestore = useFirestore();
    const { user } = useUser();
    const { toast } = useToast();

    const [date, setDate] = useState<Date>(() => schoolTodayLocalDate());
    const [isLoading, setIsLoading] = useState(false);
    const [isFixing, setIsFixing] = useState(false);
    const [missingBills, setMissingBills] = useState<MissingChargeItem[]>([]);
    const [notChargeable, setNotChargeable] = useState<Record<string, number>>({});
    // Students of the last scan, by uid (the register's studentId), for recording the charges (BILL-29).
    const [scanStudents, setScanStudents] = useState<Map<string, any>>(new Map());
    const [selectedItems, setSelectedItems] = useState<string[]>([]);
    // Absence-correction recovery (BILL-29): levies still standing for students recorded absent.
    const [scan, setScan] = useState<{ dateStr: string; currentTermId: string | null } | null>(null);
    const [absenceItems, setAbsenceItems] = useState<AbsenceRecoveryItem[]>([]);
    const [selectedAbsence, setSelectedAbsence] = useState<string[]>([]);
    const [reviewed, setReviewed] = useState(false);
    const [isRecovering, setIsRecovering] = useState(false);
    const [recoveryRun, setRecoveryRun] = useState<RecoveryRun | null>(null);

    // --- 1. SCAN LOGIC ---
    const handleCheck = async () => {
        if (!firestore || !schoolId) return;
        setIsLoading(true);
        setMissingBills([]);
        setSelectedItems([]);
        setNotChargeable({});
        setAbsenceItems([]);
        setSelectedAbsence([]);
        setReviewed(false);
        setRecoveryRun(null);
        setScan(null);

        try {
            const { queryStart, queryEnd, targetDateStr: dateStr } = schoolDayQueryBoundsUtc(date);
            const [canteenSnap, routesSnap, studentsSnap, termStamp, pauses, rows, billsSnap] = await Promise.all([
                getDoc(doc(firestore, 'schoolSettings', schoolId, 'rates', 'canteen')),
                getDocs(query(collection(firestore, 'routes'), where('schoolId', '==', schoolId))),
                getDocs(query(collection(firestore, 'students'), where('schoolId', '==', schoolId))),
                fetchCurrentTermStamp(firestore, schoolId),
                fetchBillingPauses(firestore, schoolId),
                // Timezone-safe day window, one status per student (missing attendance is never treated as absence).
                readDayAttendance(firestore, schoolId, dateStr),
                // SAFETY (H2): every existing bill of the day, voided ones included, so none is ever overwritten.
                getDocs(query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId),
                    where('dueDate', '>=', Timestamp.fromDate(queryStart)), where('dueDate', '<=', Timestamp.fromDate(queryEnd)))),
            ]);

            // Registers name students by uid; a student whose document id differs from the uid is found by both.
            const studentMap = new Map<string, any>();
            studentsSnap.docs.forEach(d => { const data: any = { id: d.id, ...d.data() }; data.uid = data.uid || d.id; studentMap.set(d.id, data); studentMap.set(data.uid, data); });
            setScanStudents(studentMap);

            const routeRate = new Map<string, number>();
            routesSnap.docs.forEach(d => {
                const data = d.data();
                const rate = Number(data.dailyRate) || 0;
                data.stops?.forEach((stop: any) => stop.assignedStudentIds?.forEach((sid: string) => routeRate.set(sid, rate)));
            });

            if (rows.length === 0) {
                toast({ title: "No Attendance Found", description: "No attendance is recorded for this date. Nothing is charged or reversed for unrecorded days." });
                return;
            }

            // A. Missing charges: the shared daily decision (calendar, pauses, individual rates, fixed-term cover).
            const presentUids = Array.from(new Set(rows.filter(r => isRecordedPresence(r.status))
                .map(r => studentMap.get(r.studentId)?.uid).filter(Boolean))) as string[];
            const chargeInputs = await loadDailyChargeInputs(firestore, schoolId, dateStr, presentUids, termStamp);
            const canteenRates = canteenSnap.exists() ? canteenSnap.data() : null;
            const paused = { canteen: isServicePausedOnDate(pauses, dateStr, 'canteen'), transport: isServicePausedOnDate(pauses, dateStr, 'transport') };
            const dayBills = new Map<string, any>(billsSnap.docs.map(d => [d.id, d.data()]));
            const missing = planMissingCharges({
                dateStr, rows, studentByKey: studentMap, bills: dayBills,
                decide: (s: any) => dailyDecisionFor(s, dateStr, canteenRates, routeRate.get(s.uid), chargeInputs, termStamp, paused),
            });

            // B. Absence-correction recovery: the absent students' two daily-levy ids only, read by id.
            const ids = absenceLevyIds(rows, studentMap, dateStr);
            const levySnaps = ids.length ? await serviceBillsByIds(firestore, schoolId, ids) : [];
            const absentLevies = new Map<string, any>();
            levySnaps.forEach(s => s.docs.forEach(d => absentLevies.set(d.id, d.data())));
            const currentTermId = termStamp?.termId || null;
            const recovery = planAbsenceRecovery({ schoolId, dateStr, currentTermId, rows, studentByKey: studentMap, bills: absentLevies });

            setMissingBills(missing.items);
            setSelectedItems(missing.items.map(m => m.id));
            setNotChargeable(missing.notChargeable);
            setAbsenceItems(recovery);
            setSelectedAbsence(recovery.filter(r => r.outcome === 'eligible').map(r => r.billId));
            setScan({ dateStr, currentTermId });

            const eligible = recovery.filter(r => r.outcome === 'eligible').length;
            if (missing.items.length === 0 && eligible === 0) {
                toast({ title: "All Clean ✅", description: "No missing charges and no uncorrected absences for this date." });
            } else {
                toast({ title: "Issues Found", description: `${missing.items.length} missing charge(s); ${eligible} levy(ies) for absent students to correct.` });
            }

        } catch (error: any) {
            console.error(error);
            toast({ variant: 'destructive', title: "Scan Failed", description: error.message });
        } finally {
            setIsLoading(false);
        }
    };

    // --- 2. FIX LOGIC ---
    // BILL-29: the selected students' charges are recorded by the same shared daily decision the register page
    // uses (calendar, pauses, approved individual rates, fixed-term cover), never with a raw rate: a student
    // covered for the term, or on an approved individual rate, is charged exactly as attendance would have
    // charged them. Idempotent: existing bills are never overwritten; a voided one is restored.
    const handleProcess = async () => {
        if (!firestore || !schoolId) return;
        setIsFixing(true);
        const itemsToProcess = missingBills.filter(item => selectedItems.includes(item.id));
        const uids = Array.from(new Set(itemsToProcess.map(i => i.studentId)));
        const students = uids.map(u => scanStudents.get(u)).filter(Boolean);
        try {
            const dateStr = schoolDayQueryBoundsUtc(date).targetDateStr;
            const res = await chargeSavedRegister(firestore, schoolId, dateStr, uids.map(u => ({ studentId: u, status: 'Present' })), students as any[]);
            if (res.error && !res.billed) throw new Error(res.error);
            toast({
                title: res.error ? 'Partly recorded' : 'Charges recorded',
                description: `${res.billed?.successful ?? 0} student(s) processed, GH₵${(res.billed?.totalBilled ?? 0).toFixed(2)} charged under the school's charging rules.${res.error ? ' ' + res.error + ' Scan again to see what is left.' : ''}`,
            });
            setMissingBills(prev => prev.filter(p => !selectedItems.includes(p.id)));
            setSelectedItems([]);
        } catch (e: any) {
            toast({ variant: 'destructive', title: "Error", description: e.message });
        } finally {
            setIsFixing(false);
        }
    };

    // --- 3. ABSENCE RECOVERY ---
    // Only after the preview has been reviewed. Attendance and each levy are re-checked at the moment of change.
    const handleRecover = async () => {
        if (!firestore || !schoolId || !scan) return;
        const chosen = absenceItems.filter(i => i.outcome === 'eligible' && selectedAbsence.includes(i.billId));
        if (chosen.length === 0) return;
        setIsRecovering(true);
        try {
            const name = user?.displayName || user?.email || 'Accounts office';
            const run = await applyAbsenceRecovery(
                firestoreRecoveryIO(firestore, schoolId, scan.dateStr, { uid: user?.uid, name }),
                { schoolId, dateStr: scan.dateStr, currentTermId: scan.currentTermId, performedBy: name },
                chosen,
            );
            setRecoveryRun(run);
            const done = new Set(run.results.filter(r => r.outcome === 'applied' || r.outcome === 'already-corrected').map(r => r.billId));
            setAbsenceItems(prev => prev.filter(p => !done.has(p.billId)));
            setSelectedAbsence([]);
            setReviewed(false);
            toast({
                variant: run.failed ? 'destructive' : undefined,
                title: run.failed ? 'Absence corrections partly applied' : 'Absence corrections applied',
                description: `${run.applied} corrected, ${run.notApplied} not changed, ${run.failed} failed. ${money(run.amountRemoved)} removed from accounts; ${money(run.creditHeld)} held as credit for the accounts office to apply.${run.auditRecorded ? '' : ' The audit entry could not be written.'}`,
            });
        } catch (e: any) {
            toast({ variant: 'destructive', title: 'Error', description: e.message });
        } finally {
            setIsRecovering(false);
        }
    };

    const toggleSelectAll = () => {
        if (selectedItems.length === missingBills.length) setSelectedItems([]);
        else setSelectedItems(missingBills.map(m => m.id));
    };
    const eligibleAbsence = absenceItems.filter(i => i.outcome === 'eligible');
    const otherAbsence = absenceItems.filter(i => i.outcome !== 'eligible');
    const notChargeableEntries = Object.entries(notChargeable).filter(([, n]) => n > 0);

    return (
        <Card className="mt-8 border-orange-200 bg-orange-50/20">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-orange-700">
                    <AlertCircle className="h-5 w-5"/> Missing Bill Detector
                </CardTitle>
                <CardDescription>
                    Scan a date for students recorded present who were not charged, and for daily levies still standing on students recorded absent.
                </CardDescription>
            </CardHeader>
            <CardContent className="space-y-6">

                {/* CONTROLS */}
                <div className="flex flex-col sm:flex-row gap-4 items-end bg-white p-4 rounded-lg border">
                    <div className="space-y-2 flex-1 w-full">
                        <Label>Select Date to Audit</Label>
                        <Popover>
                            <PopoverTrigger asChild>
                                <Button variant={"outline"} className={cn("w-full justify-start text-left font-normal h-12 border-2 bg-white", !date && "text-muted-foreground")}>
                                    <CalendarIcon className="mr-2 h-4 w-4" />
                                    {date ? format(date, "PPP") : <span>Pick a date</span>}
                                </Button>
                            </PopoverTrigger>
                            <PopoverContent className="w-auto p-0" align="start">
                                <Calendar mode="single" selected={date} onSelect={(d) => d && setDate(d)} initialFocus />
                            </PopoverContent>
                        </Popover>
                    </div>
                    <Button onClick={handleCheck} disabled={isLoading} className="bg-orange-600 hover:bg-orange-700 w-full sm:w-auto">
                        {isLoading ? <Loader2 className="mr-2 h-4 w-4 animate-spin"/> : <Search className="mr-2 h-4 w-4"/>}
                        Scan for Errors
                    </Button>
                </div>

                {notChargeableEntries.length > 0 && (
                    <p className="text-xs text-slate-600 bg-white border rounded-md p-3" data-testid="not-chargeable-summary">
                        Not listed (correctly not charged under the school&apos;s charging rules):{' '}
                        {notChargeableEntries.map(([k, n]) => `${n} × ${NOT_CHARGEABLE_LABEL[k] || k}`).join('; ')}.
                    </p>
                )}

                {/* RESULTS: missing charges */}
                {missingBills.length > 0 && (
                    <div className="border rounded-md bg-white overflow-hidden shadow-sm">
                        <div className="p-3 bg-orange-100 border-b flex justify-between items-center gap-2 flex-wrap">
                            <h4 className="font-bold text-orange-800 text-sm flex items-center gap-2">
                                <AlertCircle className="h-4 w-4"/> Found {missingBills.length} Missing Charges
                            </h4>
                            <Button size="sm" onClick={handleProcess} disabled={isFixing || selectedItems.length === 0} className="bg-orange-600 hover:bg-orange-700">
                                {isFixing ? <Loader2 className="h-3 w-3 animate-spin mr-2"/> : <CheckCircle2 className="h-3 w-3 mr-2"/>}
                                Fix Selected ({selectedItems.length})
                            </Button>
                        </div>
                        <div className="overflow-x-auto">
                        <Table>
                            <TableHeader>
                                <TableRow>
                                    <TableHead className="w-[50px]">
                                        <Checkbox checked={selectedItems.length === missingBills.length && missingBills.length > 0} onCheckedChange={toggleSelectAll} />
                                    </TableHead>
                                    <TableHead>Student</TableHead>
                                    <TableHead>Missing Fee</TableHead>
                                    <TableHead>Amount</TableHead>
                                    <TableHead>Reason</TableHead>
                                </TableRow>
                            </TableHeader>
                            <TableBody>
                                {missingBills.map((bill) => (
                                    <TableRow key={bill.id}>
                                        <TableCell>
                                            <Checkbox
                                                checked={selectedItems.includes(bill.id)}
                                                onCheckedChange={(checked) => {
                                                    if(checked) setSelectedItems([...selectedItems, bill.id]);
                                                    else setSelectedItems(selectedItems.filter(id => id !== bill.id));
                                                }}
                                            />
                                        </TableCell>
                                        <TableCell className="font-medium">{bill.studentName}</TableCell>
                                        <TableCell>
                                            <span className={`px-2 py-1 rounded text-xs font-bold border ${bill.service === 'canteen' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-yellow-50 text-yellow-700 border-yellow-200'}`}>
                                                {serviceLabel(bill.service)}
                                            </span>
                                        </TableCell>
                                        <TableCell>{money(bill.amount)}</TableCell>
                                        <TableCell className="text-muted-foreground text-xs">{bill.reason}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                        </div>
                    </div>
                )}

                {/* RESULTS: absence-correction recovery */}
                {(absenceItems.length > 0 || recoveryRun) && (
                    <div className="border rounded-md bg-white overflow-hidden shadow-sm" data-testid="absence-recovery">
                        <div className="p-3 bg-sky-50 border-b space-y-1">
                            <h4 className="font-bold text-sky-900 text-sm flex items-center gap-2">
                                <Undo2 className="h-4 w-4"/> Absence corrections not applied ({eligibleAbsence.length})
                            </h4>
                            <p className="text-xs text-sky-900/80">
                                Daily canteen/transport levies still standing for students recorded <b>Absent</b> or <b>Excused</b> on this date.
                                An unpaid levy is removed; a paid one is voided and the payment stays as the student&apos;s credit, which you then
                                apply from Accounts. Termly bills and other charges are never touched; days with no attendance recorded are never treated as absence.
                            </p>
                        </div>
                        {eligibleAbsence.length > 0 && (
                            <div className="overflow-x-auto">
                            <Table>
                                <TableHeader>
                                    <TableRow>
                                        <TableHead className="w-[50px]">
                                            <Checkbox
                                                checked={selectedAbsence.length === eligibleAbsence.length && eligibleAbsence.length > 0}
                                                onCheckedChange={() => setSelectedAbsence(selectedAbsence.length === eligibleAbsence.length ? [] : eligibleAbsence.map(i => i.billId))}
                                            />
                                        </TableHead>
                                        <TableHead>Student</TableHead>
                                        <TableHead>Levy</TableHead>
                                        <TableHead>Billed / Paid</TableHead>
                                        <TableHead>Correction</TableHead>
                                    </TableRow>
                                </TableHeader>
                                <TableBody>
                                    {eligibleAbsence.map(item => (
                                        <TableRow key={item.billId}>
                                            <TableCell>
                                                <Checkbox checked={selectedAbsence.includes(item.billId)} onCheckedChange={(c) => setSelectedAbsence(c ? [...selectedAbsence, item.billId] : selectedAbsence.filter(id => id !== item.billId))} />
                                            </TableCell>
                                            <TableCell className="font-medium">{item.studentName}<span className="text-xs text-muted-foreground"> · {item.attendanceStatus}</span></TableCell>
                                            <TableCell>{serviceLabel(item.service)}</TableCell>
                                            <TableCell className="text-xs">{money(item.billedAmount)} / {money(item.amountPaid)}{item.waiverAmount > 0 ? ` · waived ${money(item.waiverAmount)}` : ''}</TableCell>
                                            <TableCell className="text-muted-foreground text-xs">{item.note}</TableCell>
                                        </TableRow>
                                    ))}
                                </TableBody>
                            </Table>
                            </div>
                        )}
                        {otherAbsence.length > 0 && (
                            <div className="p-3 border-t text-xs text-slate-600 space-y-1" data-testid="absence-unresolved">
                                <p className="font-semibold">Listed for information, not changed here ({otherAbsence.length}):</p>
                                {otherAbsence.slice(0, 20).map(i => <p key={i.billId}>• {i.studentName} · {serviceLabel(i.service)}: {i.note}</p>)}
                            </div>
                        )}
                        {eligibleAbsence.length > 0 && (
                            <div className="p-3 border-t flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                                <label className="flex items-start gap-2 text-xs text-slate-700">
                                    <Checkbox checked={reviewed} onCheckedChange={(c) => setReviewed(!!c)} />
                                    <span>I have reviewed these levies. Apply the absence correction to the selected ones.</span>
                                </label>
                                <Button size="sm" onClick={handleRecover} disabled={!reviewed || isRecovering || selectedAbsence.length === 0} className="bg-sky-700 hover:bg-sky-800">
                                    {isRecovering ? <Loader2 className="h-3 w-3 animate-spin mr-2"/> : <Undo2 className="h-3 w-3 mr-2"/>}
                                    Apply corrections ({selectedAbsence.length})
                                </Button>
                            </div>
                        )}
                        {recoveryRun && (
                            <div className="p-3 border-t text-xs space-y-1" data-testid="absence-recovery-results">
                                <p className="font-semibold">
                                    Last run: {recoveryRun.applied} corrected · {recoveryRun.notApplied} not changed · {recoveryRun.failed} failed ·
                                    {' '}{money(recoveryRun.amountRemoved)} removed · {money(recoveryRun.creditHeld)} credit held for the accounts office
                                    {recoveryRun.auditRecorded ? ' · recorded in the audit log' : ' · audit entry not written'}
                                </p>
                                {recoveryRun.results.map(r => (
                                    <p key={r.billId} className={r.outcome === 'failed' ? 'text-red-700' : r.outcome === 'applied' ? 'text-emerald-800' : 'text-slate-600'}>
                                        • {r.studentName} · {serviceLabel(r.service)} — {r.outcome}: {r.note}
                                    </p>
                                ))}
                                {(recoveryRun.failed > 0 || recoveryRun.notApplied > 0) && <p className="text-slate-500">Scan again to see what is left; nothing is corrected twice.</p>}
                            </div>
                        )}
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
