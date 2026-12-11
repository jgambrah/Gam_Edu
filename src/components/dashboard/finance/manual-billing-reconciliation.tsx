'use client';

import { useState } from 'react';
import { useFirestore } from '@/firebase';
import { collection, query, where, getDocs, doc, getDoc, Timestamp } from 'firebase/firestore';
import { format } from 'date-fns';
import { deduplicateAttendanceForDate, schoolDayQueryBoundsUtc, schoolTodayLocalDate } from '@/lib/attendance-date';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Calendar } from '@/components/ui/calendar';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { CalendarIcon, Loader2, Search, AlertCircle, CheckCircle2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { useToast } from '@/hooks/use-toast';
import { Checkbox } from '@/components/ui/checkbox';
import { Label } from '@/components/ui/label';
import { chargeSavedRegister } from '@/lib/register-charging';
import { isDailyTransportSubscriber, shouldBillDailyCanteen } from '@/lib/billing-predicates';

interface MissingBillItem {
    id: string; // Unique ID (e.g. canteen-studentID-date)
    studentId: string;
    studentName: string;
    classId: string;
    type: 'Canteen' | 'Transport';
    amount: number;
    reason: string;
}

export function ManualBillingReconciliation({ schoolId }: { schoolId: string }) {
    const firestore = useFirestore();
    const { toast } = useToast();
    
    const [date, setDate] = useState<Date>(() => schoolTodayLocalDate());
    const [isLoading, setIsLoading] = useState(false);
    const [isFixing, setIsFixing] = useState(false);
    const [missingBills, setMissingBills] = useState<MissingBillItem[]>([]);
    // Students of the last scan, by uid (the register's studentId), for recording the charges (BILL-29).
    const [scanStudents, setScanStudents] = useState<Map<string, any>>(new Map());
    const [selectedItems, setSelectedItems] = useState<string[]>([]); 

    // --- 1. SCAN LOGIC ---
    const handleCheck = async () => {
        if (!firestore || !schoolId) return;
        setIsLoading(true);
        setMissingBills([]);
        setSelectedItems([]);

        try {
            // A. Fetch Canteen Rates & Model
            const canteenSettingsSnap = await getDoc(doc(firestore, 'schoolSettings', schoolId, 'rates', 'canteen'));
            const canteenData = canteenSettingsSnap.data();
            const canteenModel = canteenData?.pricingModel || 'Flat';
            const globalCanteenRate = canteenData?.dailyRate || 0;
            const classCanteenRates = canteenData?.classRates || {};

            // B. Fetch Transport Routes Map (To build Student -> Rate lookup)
            const routesQuery = query(collection(firestore, 'routes'), where('schoolId', '==', schoolId));
            const routesSnap = await getDocs(routesQuery);
            const studentToTransportRateMap = new Map<string, number>();
            
            routesSnap.docs.forEach(d => {
                const data = d.data();
                const rate = Number(data.dailyRate) || 0;
                data.stops?.forEach((stop: any) => {
                    stop.assignedStudentIds?.forEach((sid: string) => {
                        studentToTransportRateMap.set(sid, rate);
                    });
                });
            });

            // C. Fetch Student Metadata (For subscription models)
            const studentsQuery = query(collection(firestore, 'students'), where('schoolId', '==', schoolId));
            const studentsSnap = await getDocs(studentsQuery);
            // Registers name students by uid; a student whose document id differs from the uid was skipped before.
            const studentMap = new Map<string, any>();
            studentsSnap.docs.forEach(d => { const data: any = { id: d.id, ...d.data() }; data.uid = data.uid || d.id; studentMap.set(d.id, data); studentMap.set(data.uid, data); });
            setScanStudents(studentMap);

            const { queryStart, queryEnd, targetDateStr: dateStr } = schoolDayQueryBoundsUtc(date);

            // D. Get Attendance (Who was present?) — timezone-safe day window + deduplication
            const attendanceQ = query(
                collection(firestore, 'attendance'),
                where('schoolId', '==', schoolId),
                where('date', '>=', Timestamp.fromDate(queryStart)),
                where('date', '<=', Timestamp.fromDate(queryEnd))
            );
            const attendanceSnap = await getDocs(attendanceQ);
            const presentRows = deduplicateAttendanceForDate(
                attendanceSnap.docs.map(d => ({ id: d.id, data: d.data() })),
                dateStr,
                'all'
            ).filter(r => r.status === 'Present' || r.status === 'Late');
            
            if (presentRows.length === 0) {
                toast({ title: "No Attendance Found", description: "No students were marked Present/Late on this date." });
                setIsLoading(false);
                return;
            }

            // E. Get Existing Bills (Who already has a bill on this DAY?)
            // SAFETY (H2): Keep ALL existing bill IDs — including voided or archived bills — in `existingBillIds`
            // so a bill that was paid and later voided via an absence correction is NEVER overwritten with amountPaid: 0.
            const billsQ = query(
                collection(firestore, 'financialRecords'),
                where('schoolId', '==', schoolId),
                where('dueDate', '>=', Timestamp.fromDate(queryStart)),
                where('dueDate', '<=', Timestamp.fromDate(queryEnd))
            );
            const billsSnap = await getDocs(billsQ);
            const existingBillIds = new Set(billsSnap.docs.map(d => d.id));

            const detectedMissing: MissingBillItem[] = [];

            // F. Compare
            let missingCounter = 0; 
            for (const att of presentRows) {
                const studentMeta = studentMap.get(att.studentId);
                if (!studentMeta || studentMeta.enrollmentStatus === 'Inactive') continue;

                const studentName = att.studentName || `${studentMeta.firstName} ${studentMeta.lastName}`;
                
                // 1. Check Canteen Gap (shared predicate with billing.ts)
                if (shouldBillDailyCanteen(studentMeta)) {
                    let currentCanteenRate = canteenModel === 'Flat' ? globalCanteenRate : (classCanteenRates[att.classId] || 0);
                    
                    if (currentCanteenRate > 0) {
                        const expectedCanteenId = `canteen-${att.studentId}-${dateStr}`;
                        if (!existingBillIds.has(expectedCanteenId)) {
                            detectedMissing.push({
                                id: `${expectedCanteenId}-${missingCounter++}`,
                                studentId: att.studentId,
                                studentName: studentName,
                                classId: att.classId,
                                type: 'Canteen',
                                amount: currentCanteenRate,
                                reason: `Daily subscriber present. Missing bill.`
                            });
                        }
                    }
                }

                // 2. Check Transport Gap (shared predicate with billing.ts)
                if (isDailyTransportSubscriber(studentMeta)) {
                    const specificTransportRate = studentToTransportRateMap.get(att.studentId) || 0;
                    
                    if (specificTransportRate > 0) {
                        const expectedTransportId = `transport-${att.studentId}-${dateStr}`;
                        if (!existingBillIds.has(expectedTransportId)) {
                            detectedMissing.push({
                                id: `${expectedTransportId}-${missingCounter++}`,
                                studentId: att.studentId,
                                studentName: studentName,
                                classId: att.classId,
                                type: 'Transport',
                                amount: specificTransportRate,
                                reason: 'Daily bus subscriber present. Missing bill.'
                            });
                        }
                    }
                }
            }

            setMissingBills(detectedMissing);
            setSelectedItems(detectedMissing.map(m => m.id)); 

            if (detectedMissing.length === 0) {
                toast({ title: "All Clean ✅", description: "No missing bills found for this date." });
            } else {
                toast({ title: "Issues Found", description: `Found ${detectedMissing.length} students missing bills.` });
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

    const toggleSelectAll = () => {
        if (selectedItems.length === missingBills.length) setSelectedItems([]);
        else setSelectedItems(missingBills.map(m => m.id));
    };

    return (
        <Card className="mt-8 border-orange-200 bg-orange-50/20">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-orange-700">
                    <AlertCircle className="h-5 w-5"/> Missing Bill Detector
                </CardTitle>
                <CardDescription>
                    Scan a specific date to find students who attended school but were not billed correctly.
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

                {/* RESULTS */}
                {missingBills.length > 0 && (
                    <div className="border rounded-md bg-white overflow-hidden shadow-sm">
                        <div className="p-3 bg-orange-100 border-b flex justify-between items-center">
                            <h4 className="font-bold text-orange-800 text-sm flex items-center gap-2">
                                <AlertCircle className="h-4 w-4"/> Found {missingBills.length} Missing Bills
                            </h4>
                            <Button size="sm" onClick={handleProcess} disabled={isFixing || selectedItems.length === 0} className="bg-orange-600 hover:bg-orange-700">
                                {isFixing ? <Loader2 className="h-3 w-3 animate-spin mr-2"/> : <CheckCircle2 className="h-3 w-3 mr-2"/>}
                                Fix Selected ({selectedItems.length})
                            </Button>
                        </div>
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
                                            <span className={`px-2 py-1 rounded text-xs font-bold border ${bill.type === 'Canteen' ? 'bg-blue-50 text-blue-700 border-blue-200' : 'bg-yellow-50 text-yellow-700 border-yellow-200'}`}>
                                                {bill.type}
                                            </span>
                                        </TableCell>
                                        <TableCell>{"GH₵" + bill.amount.toFixed(2)}</TableCell>
                                        <TableCell className="text-muted-foreground text-xs">{bill.reason}</TableCell>
                                    </TableRow>
                                ))}
                            </TableBody>
                        </Table>
                    </div>
                )}
            </CardContent>
        </Card>
    );
}
