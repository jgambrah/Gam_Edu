'use client';

import { useState, useMemo, useEffect, useCallback } from 'react';
import { useFirestore, useCollection, useMemoFirebase, useUser } from '@/firebase';
import { collection, query, where } from 'firebase/firestore';
import { useCurrentSchool } from '@/hooks/use-current-school';
import { sendSchoolBulkSMSAction, getSchoolSMSBalanceAction } from '@/app/actions/sms'; 
import type { SMSBalanceResult } from '@/lib/sms-balance';
import { sendSchoolWhatsApp } from '@/app/actions/whatsapp';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { 
  Loader2, Send, Users, Filter, Search, Sparkles, 
  CheckCircle2, MessageSquare, Check, BadgeInfo,
  Layers, Settings, Sparkle, AlertTriangle, GraduationCap, Briefcase, Phone, RefreshCw
} from 'lucide-react';
import { useToast } from '@/hooks/use-toast';
import { generateSMSDraftAction } from '@/app/actions/sms-ai';
import { Dialog, DialogContent, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group';
import { FinancialRecord, Student, Class } from '@/lib/types';
import { cn } from '@/lib/utils';
import { useRole } from '@/context/role-context';
import { isFinanceRoleName } from '@/lib/finance-access';
import { Badge } from '@/components/ui/badge';
import { SectionHeroBanner } from '@/components/common/SectionHeroBanner';

interface ParentRecipient {
  id: string;
  firstName: string;
  lastName: string;
  phone: string;
  email?: string;
  studentIds?: string[];
}

interface UniversalRecipient {
  id: string;
  firstName: string;
  lastName: string;
  displayName: string;
  phone: string;
  email?: string;
  role: string;
  type: 'parent' | 'staff';
  wardNames?: string;
  totalArrears?: number;
}

const QUICK_SMS_TEMPLATES = [
  {
    title: "Fees Reminder (With Names & Amount)",
    topic: "Outstanding Fee Statement with Exact Balance",
    targetType: "parent",
    text: "Dear Parent, kindly note that your ward {student_name} has an outstanding fee balance of GH₵ {amount_owed}. Please log in to your portal or visit the accounts office to settle. Thank you. - {school_name}",
    badgeColor: "bg-amber-100 text-amber-900 border-amber-300 font-extrabold hover:bg-amber-200/50"
  },
  {
    title: "Staff Briefing",
    topic: "General Staff Briefing & Academic Coordination",
    targetType: "staff",
    text: "Dear Colleague, kindly be reminded of our upcoming general staff briefing scheduled for tomorrow at 8:00 AM in the staff room. Agenda: Termly milestones and academic updates. Thank you.",
    badgeColor: "bg-emerald-50 text-emerald-700 border-emerald-200/50 hover:bg-emerald-100/40"
  },
  {
    title: "Marks Submission",
    topic: "Continuous Assessment & Exam Scores Deadline",
    targetType: "staff",
    text: "Dear Teacher, this is a reminder that continuous assessments, test scores, and terminal remarks must be submitted and finalized on the portal before Friday 4:00 PM. Management.",
    badgeColor: "bg-purple-50 text-purple-700 border-purple-200/50 hover:bg-purple-100/40"
  },
  {
    title: "Fees Reminder",
    topic: "Outstanding Fee Statement Notice",
    targetType: "parent",
    text: "Dear Parent, this is a friendly reminder that school fees for this term are overdue. Please visit the accounts dashboard to view statement details and settle outstanding arrears. Thank you.",
    badgeColor: "bg-amber-50 text-amber-700 border-amber-200/50 hover:bg-amber-100/40"
  },
  {
    title: "Weather Alert",
    topic: "School Operations Suspended due to Inclement Weather",
    targetType: "all",
    text: "Dear Parent/Staff, due to heavy rainfall and flood alerts, regular on-campus school operations will be suspended tomorrow. Classes will run online via the student portal. Stay safe.",
    badgeColor: "bg-blue-50 text-blue-700 border-blue-200/50 hover:bg-blue-100/40"
  },
  {
    title: "PTA Meeting",
    topic: "General PTA Assembly Invitation",
    targetType: "parent",
    text: "Dear Parent, you are cordially invited to our General PTA Assembly this Saturday at 10:00 AM in the school hall. We will align on administrative schedules. Warm regards.",
    badgeColor: "bg-indigo-50 text-indigo-700 border-indigo-200/50 hover:bg-indigo-100/40"
  },
  {
    title: "Urgent Notice",
    topic: "General School Operations Update",
    targetType: "all",
    text: "Dear Parent/Colleague, please review the urgent administrative notice posted on the portal regarding calendar adjustments and event dates. School Management.",
    badgeColor: "bg-rose-50 text-rose-700 border-rose-200/50 hover:bg-rose-100/40"
  }
];

export default function BulkSMSPage() {
  const { user } = useUser();
  const { profile } = useRole();
  const schoolName = profile?.schoolName || '';
  const { schoolId } = useCurrentSchool();
  const firestore = useFirestore();
  const { toast } = useToast();
  
  const [message, setMessage] = useState('');
  const [targetGroup, setTargetGroup] = useState('staff_all'); 
  const [selectedRecipients, setSelectedRecipients] = useState<string[]>([]); 
  const [channel, setChannel] = useState<'sms' | 'whatsapp'>('sms');
  const [mode, setMode] = useState<'bulk' | 'manual'>('bulk'); 

  // AI Prompt Drawer State
  const [isAiOpen, setIsAiOpen] = useState(false);
  const [aiTopic, setAiTopic] = useState('');
  const [aiTone, setAiTone] = useState<'formal' | 'urgent' | 'friendly'>('formal');
  const [isGenerating, setIsGenerating] = useState(false);

  // Manual Selection Search & Sub-Filter State
  const [manualSearch, setManualSearch] = useState('');
  const [manualAudienceFilter, setManualAudienceFilter] = useState<'all' | 'staff' | 'teachers' | 'parents'>('all');

  // Live SMS Credit Balance
  const [smsBalance, setSmsBalance] = useState<SMSBalanceResult | null>(null);
  const [loadingSmsBalance, setLoadingSmsBalance] = useState(false);

  const fetchSmsBalance = useCallback(async () => {
    if (!user || !schoolId) return;
    setLoadingSmsBalance(true);
    try {
      const idToken = await user.getIdToken();
      const res = await getSchoolSMSBalanceAction(schoolId, idToken);
      setSmsBalance(res);
    } catch (err: any) {
      setSmsBalance({ success: false, error: err?.message || 'Unable to fetch SMS balance.' });
    } finally {
      setLoadingSmsBalance(false);
    }
  }, [user, schoolId]);

  useEffect(() => {
    void fetchSmsBalance();
  }, [fetchSmsBalance]);

  // Transmission Progress Console States
  const [isBroadcasting, setIsBroadcasting] = useState(false);
  const [broadcastTotal, setBroadcastTotal] = useState(0);
  const [broadcastCurrent, setBroadcastCurrent] = useState(0);
  const [broadcastProgress, setBroadcastProgress] = useState(0);
  const [broadcastStatusText, setBroadcastStatusText] = useState('');
  const [broadcastLogs, setBroadcastLogs] = useState<string[]>([]);
  const [isBroadcastCompleted, setIsBroadcastCompleted] = useState(false);

  // --- FIRESTORE QUERIES ---
  // 1. Staff Members (Teachers, Administrators, Support Staff)
  const staffQuery = useMemoFirebase(
    () => (firestore && schoolId) ? query(collection(firestore, 'staff'), where('schoolId', '==', schoolId)) : null,
    [firestore, schoolId]
  );
  const { data: rawStaff, isLoading: isLoadingStaff } = useCollection<any>(staffQuery);

  // 2. Parents
  const parentsQuery = useMemoFirebase(
    () => (firestore && schoolId) ? query(collection(firestore, 'parents'), where('schoolId', '==', schoolId)) : null,
    [firestore, schoolId]
  );
  const { data: parents, isLoading: isLoadingParents } = useCollection<ParentRecipient>(parentsQuery);

  // 3. Students
  const studentsQuery = useMemoFirebase(
    () => (firestore && schoolId) ? query(collection(firestore, 'students'), where('schoolId', '==', schoolId)) : null,
    [firestore, schoolId]
  );
  const { data: students } = useCollection<Student>(studentsQuery);
  
  // 4. Classes
  const classesQuery = useMemoFirebase(
    () => (firestore && schoolId) ? query(collection(firestore, 'classes'), where('schoolId', '==', schoolId)) : null,
    [firestore, schoolId]
  );
  const { data: classes } = useCollection<Class>(classesQuery);

  // 5. Debtors / Financial Records
  // BILL-16: who owes what is finance information: only finance staff and administrators load it (fee-reminder
  // audiences are empty for other staff).
  const canSeeFees = isFinanceRoleName(profile?.role);
  const financialRecordsQuery = useMemoFirebase(
    () => (firestore && schoolId && canSeeFees) ? query(collection(firestore, 'financialRecords'), where('schoolId', '==', schoolId), where('status', 'in', ['Unpaid', 'Overdue'])) : null,
    [firestore, schoolId, canSeeFees]
  );
  const { data: financialRecords } = useCollection<FinancialRecord>(financialRecordsQuery);

  // --- NORMALIZE STAFF RECORDS ---
  const staffList = useMemo(() => {
    if (!rawStaff) return [];
    return rawStaff
      .filter((s: any) => s.status !== 'Inactive' && s.active !== false)
      .map((s: any) => {
        const firstName = s.firstName || (s.name ? String(s.name).split(' ')[0] : 'Staff');
        const lastName = s.lastName || (s.name ? String(s.name).split(' ').slice(1).join(' ') : 'Member');
        const displayName = `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.displayName || s.name || s.email || 'Staff Member';
        const rawPhone = s.phone || s.phoneNumber || s.mobile || s.contact || s.telephone || '';
        const phone = String(rawPhone || '').trim();
        const role = s.role || 'Staff';

        return {
          id: s.id,
          firstName,
          lastName,
          displayName,
          phone,
          email: s.email || '',
          role,
          type: 'staff' as const,
        };
      });
  }, [rawStaff]);

  // Teachers Only (Teaching Faculty)
  const teachersList = useMemo(() => {
    return staffList.filter((s) => {
      const r = (s.role || '').toLowerCase();
      return r === 'teacher' || r === 'faculty' || r === 'instructor' || r === 'educator';
    });
  }, [staffList]);

  // Non-Teaching Staff (Support Staff, Admin, Drivers, Security, Cooks, etc.)
  const nonTeachingStaffList = useMemo(() => {
    return staffList.filter((s) => {
      const r = (s.role || '').toLowerCase();
      return !(r === 'teacher' || r === 'faculty' || r === 'instructor' || r === 'educator');
    });
  }, [staffList]);

  // --- NORMALIZE PARENT RECORDS ---
  const parentsList = useMemo(() => {
    if (!parents || !students) return [];
    const activeStudentIds = new Set(students.filter(s => s.enrollmentStatus !== 'Inactive').map(s => s.uid));
    
    return parents
      .filter(p => p.studentIds?.some((sid: string) => activeStudentIds.has(sid)))
      .map(p => ({
        id: p.id,
        firstName: p.firstName || '',
        lastName: p.lastName || '',
        displayName: `${p.firstName || ''} ${p.lastName || ''}`.trim() || 'Parent',
        phone: String(p.phone || '').trim(),
        email: p.email || '',
        studentIds: p.studentIds,
        role: 'Parent',
        type: 'parent' as const,
      }));
  }, [parents, students]);

  // --- BULK AUDIENCE RESOLUTION ---
  const bulkTargets: UniversalRecipient[] = useMemo(() => {
    // 1. Staff Segments
    if (targetGroup === 'staff_all') {
      return staffList;
    }

    if (targetGroup === 'staff_teachers') {
      return teachersList;
    }

    if (targetGroup === 'staff_non_teaching') {
      return nonTeachingStaffList;
    }

    // 2. Parent Segments
    if (targetGroup === 'all') {
      return parentsList;
    }
    
    if (targetGroup === 'debtors') {
      if (!financialRecords || !students || !parents) return [];
      const activeStudentMap = new Map(
        students.filter(s => s.enrollmentStatus !== 'Inactive').map(s => [s.uid, `${s.firstName || ''} ${s.lastName || ''}`.trim() || 'Student'])
      );

      // Compute total unpaid debt per student
      const studentDebtMap = new Map<string, number>();
      financialRecords.forEach(r => {
        if ((r.status === 'Unpaid' || r.status === 'Overdue') && activeStudentMap.has(r.studentId)) {
          const debt = (Number(r.billedAmount) || 0) - (Number(r.amountPaid) || 0) - (Number(r.waiverAmount) || 0);
          if (debt > 0.01) {
            studentDebtMap.set(r.studentId, (studentDebtMap.get(r.studentId) || 0) + debt);
          }
        }
      });

      return parentsList
        .filter(p => p.studentIds?.some(sid => studentDebtMap.has(sid)))
        .map(p => {
          const owingWards = (p.studentIds || [])
            .filter(sid => studentDebtMap.has(sid))
            .map(sid => ({
              name: activeStudentMap.get(sid) || 'Student',
              balance: studentDebtMap.get(sid) || 0,
            }));

          const totalDebt = owingWards.reduce((sum, w) => sum + w.balance, 0);
          let wardNamesStr = '';
          if (owingWards.length === 1) {
            wardNamesStr = owingWards[0].name;
          } else if (owingWards.length > 1) {
            wardNamesStr = owingWards.map(w => `${w.name} (GH₵${w.balance.toFixed(2)})`).join(' & ');
          }

          return {
            ...p,
            wardNames: wardNamesStr,
            totalArrears: totalDebt,
          };
        });
    }
    
    if (targetGroup.startsWith('class_')) {
      const classId = targetGroup.replace('class_', '');
      if (!students) return [];
      const studentIdsInClass = students.filter(s => s.classId === classId && s.enrollmentStatus !== 'Inactive').map(s => s.uid);
      return parentsList.filter(p => p.studentIds?.some((sid: string) => studentIdsInClass.includes(sid)));
    }
    
    return [];
  }, [targetGroup, staffList, teachersList, nonTeachingStaffList, parentsList, financialRecords, students, parents]);

  // --- UNIFIED DIRECTORY FOR MANUAL SELECTION ---
  const allManualCandidates: UniversalRecipient[] = useMemo(() => {
    return [...staffList, ...parentsList];
  }, [staffList, parentsList]);

  // Filtered Manual Directory
  const filteredManualDirectory = useMemo(() => {
    let list = allManualCandidates;

    // Audience Sub-filter
    if (manualAudienceFilter === 'staff') {
      list = list.filter(r => r.type === 'staff');
    } else if (manualAudienceFilter === 'teachers') {
      list = list.filter(r => {
        const role = (r.role || '').toLowerCase();
        return r.type === 'staff' && (role === 'teacher' || role === 'faculty' || role === 'instructor' || role === 'educator');
      });
    } else if (manualAudienceFilter === 'parents') {
      list = list.filter(r => r.type === 'parent');
    }

    // Search query filter
    if (!manualSearch.trim()) return list;
    const term = manualSearch.toLowerCase().trim();
    return list.filter(r =>
      r.displayName.toLowerCase().includes(term) ||
      (r.phone || '').includes(term) ||
      (r.email || '').toLowerCase().includes(term) ||
      (r.role || '').toLowerCase().includes(term)
    );
  }, [allManualCandidates, manualAudienceFilter, manualSearch]);

  // Final Selected Recipient List for Transmission
  const finalRecipients: UniversalRecipient[] = useMemo(() => {
    if (mode === 'bulk') {
      return bulkTargets;
    }
    const selectedSet = new Set(selectedRecipients);
    return allManualCandidates.filter(r => selectedSet.has(r.id));
  }, [mode, bulkTargets, selectedRecipients, allManualCandidates]);

  // Toggle individual selection
  const toggleRecipient = (id: string) => {
    setSelectedRecipients(prev => 
      prev.includes(id) ? prev.filter(item => item !== id) : [...prev, id]
    );
  };

  // Toggle select all visible
  const toggleSelectAllFiltered = () => {
    const visibleIds = filteredManualDirectory.map(r => r.id);
    const allSelected = visibleIds.length > 0 && visibleIds.every(id => selectedRecipients.includes(id));
    if (allSelected) {
      setSelectedRecipients(prev => prev.filter(id => !visibleIds.includes(id)));
    } else {
      setSelectedRecipients(prev => Array.from(new Set([...prev, ...visibleIds])));
    }
  };

  // Check gateway availability
  const isConfigured = true;

  // --- SEND CAMPAIGN DISPATCH HANDLER ---
  const handleSend = async () => {
    if (finalRecipients.length === 0 || !schoolId) return;

    setIsBroadcasting(true);
    setBroadcastTotal(finalRecipients.length);
    setBroadcastCurrent(0);
    setBroadcastProgress(0);
    setIsBroadcastCompleted(false);
    setBroadcastStatusText("Initiating institutional gateway dispatches...");
    setBroadcastLogs([
      `[INFO] Starting bulk campaign dispatches via ${channel.toUpperCase()}...`,
      `[INFO] Target count: ${finalRecipients.length} recipients (${targetGroup.startsWith('staff') ? 'Staff & Faculty' : 'General Audience'}).`
    ]);

    let count = 0;
    let failCount = 0;

    if (channel === 'sms') {
      const validRecipients = finalRecipients.filter(p => p.phone && p.phone.trim().length >= 7);
      const skipRecipients = finalRecipients.filter(p => !p.phone || p.phone.trim().length < 7);

      // Process skipped entries first
      skipRecipients.forEach(rec => {
        setBroadcastLogs(prev => [...prev, `[SKIP] ${rec.role || 'Member'} "${rec.displayName}" has no valid registered phone number.`]);
      });
      failCount += skipRecipients.length;

      // Deduplicate by clean phone number to ensure parents with multiple children receive ONE combined message
      const seenPhones = new Set<string>();
      const dedupedValidRecipients = validRecipients.filter(rec => {
        const cleanPhone = rec.phone.replace(/[\s\-\(\)\+]/g, '');
        if (seenPhones.has(cleanPhone)) return false;
        seenPhones.add(cleanPhone);
        return true;
      });

      if (dedupedValidRecipients.length > 0) {
        const hasPersonalizedTags = /\{(student_name|student_names|amount_owed|total_balance|parent_name|school_name)\}/i.test(message);
        const idToken = await user?.getIdToken();

        if (hasPersonalizedTags) {
          // Send personalized individual SMS with exact student names and balance
          for (let i = 0; i < dedupedValidRecipients.length; i++) {
            const rec = dedupedValidRecipients[i];
            const personalMsg = message
              .replace(/\{student_name\}/gi, rec.wardNames || 'your ward')
              .replace(/\{student_names\}/gi, rec.wardNames || 'your ward')
              .replace(/\{amount_owed\}/gi, rec.totalArrears !== undefined ? rec.totalArrears.toFixed(2) : '0.00')
              .replace(/\{total_balance\}/gi, rec.totalArrears !== undefined ? rec.totalArrears.toFixed(2) : '0.00')
              .replace(/\{parent_name\}/gi, rec.displayName || 'Parent')
              .replace(/\{school_name\}/gi, schoolName);

            setBroadcastCurrent(i + 1);
            setBroadcastProgress(Math.round(((i + 1) / dedupedValidRecipients.length) * 100));
            setBroadcastStatusText(`Delivering personalized SMS to ${rec.displayName}...`);

            try {
              const res = await sendSchoolBulkSMSAction(schoolId, [rec.phone], personalMsg, idToken);
              if (res.success) {
                count++;
                setBroadcastLogs(prev => [...prev, `[SUCCESS] SMS delivered to ${rec.displayName} (${rec.phone})`]);
              } else {
                failCount++;
                setBroadcastLogs(prev => [...prev, `[ERROR] Failed for ${rec.displayName}: ${res.error || 'Gateway reject'}`]);
              }
            } catch (err: any) {
              failCount++;
              setBroadcastLogs(prev => [...prev, `[FATAL] Error for ${rec.displayName}: ${err.message}`]);
            }
          }
        } else {
          // Uniform campaign broadcast in a single fast call
          const phones = dedupedValidRecipients.map(p => p.phone);
          try {
            setBroadcastStatusText(`Delivering bulk SMS to ${dedupedValidRecipients.length} recipients...`);
            const res = await sendSchoolBulkSMSAction(schoolId, phones, message, idToken);
            
            if (res.success) {
              count += dedupedValidRecipients.length;
              setBroadcastLogs(prev => [
                ...prev, 
                `[SUCCESS] Bulk SMS broadcast successfully accepted by Arkesel/Hubtel gateway for ${dedupedValidRecipients.length} numbers.`
              ]);
            } else {
              failCount += dedupedValidRecipients.length;
              setBroadcastLogs(prev => [
                ...prev, 
                `[ERROR] Bulk SMS broadcast failed: ${res.error || 'Gateway Reject'}`
              ]);
            }
          } catch (err: any) {
            failCount += dedupedValidRecipients.length;
            setBroadcastLogs(prev => [...prev, `[FATAL] Gateway Error: ${err.message}`]);
          }
        }
      }
      
      // Complete progress for bulk single-call action
      setBroadcastProgress(100);
      setBroadcastCurrent(finalRecipients.length);
    } else {
      // Deduplicate recipients by clean phone number so parents with multiple children receive 1 WhatsApp
      const seenPhones = new Set<string>();
      const dedupedRecipients = finalRecipients.filter(rec => {
        const cleanPhone = (rec.phone || '').replace(/[\s\-\(\)\+]/g, '');
        if (!cleanPhone) return true;
        if (seenPhones.has(cleanPhone)) return false;
        seenPhones.add(cleanPhone);
        return true;
      });

      // Run sequential loop for WhatsApp
      for (let i = 0; i < dedupedRecipients.length; i++) {
        const recipient = dedupedRecipients[i];
        const phone = recipient.phone;
        const name = recipient.displayName;

        setBroadcastCurrent(i + 1);
        setBroadcastProgress(Math.round(((i + 1) / finalRecipients.length) * 100));
        setBroadcastStatusText(`Delivering message to ${name}...`);

        if (phone && phone.trim().length >= 7) {
          const personalMsg = message
            .replace(/\{student_name\}/gi, recipient.wardNames || 'your ward')
            .replace(/\{student_names\}/gi, recipient.wardNames || 'your ward')
            .replace(/\{amount_owed\}/gi, recipient.totalArrears !== undefined ? recipient.totalArrears.toFixed(2) : '0.00')
            .replace(/\{total_balance\}/gi, recipient.totalArrears !== undefined ? recipient.totalArrears.toFixed(2) : '0.00')
            .replace(/\{parent_name\}/gi, recipient.displayName || 'Parent')
            .replace(/\{school_name\}/gi, schoolName);

          try {
            const res = await sendSchoolWhatsApp(schoolId, phone, personalMsg, await user?.getIdToken());
            if (res.success) {
              count++;
              setBroadcastLogs(prev => [...prev, `[SUCCESS] WhatsApp delivered to ${name} (${phone})`]);
            } else {
              failCount++;
              setBroadcastLogs(prev => [...prev, `[ERROR] WhatsApp failed for ${name}: ${res.error || 'Gateway Timeout'}`]);
            }
          } catch (err: any) {
            failCount++;
            setBroadcastLogs(prev => [...prev, `[FATAL] Gateway Error for ${name}: ${err.message}`]);
          }
        } else {
          failCount++;
          setBroadcastLogs(prev => [...prev, `[SKIP] ${recipient.role || 'Member'} "${name}" has no valid registered phone number.`]);
        }
      }
    }

    setIsBroadcastCompleted(true);
    setBroadcastStatusText("Campaign dispatches completed.");
    setBroadcastLogs(prev => [
      ...prev,
      `[INFO] Transmission sequence finished. Delivered: ${count}, Skipped/Failed: ${failCount}`
    ]);

    if (channel === 'sms' && count > 0) {
      void fetchSmsBalance();
    }

    toast({
      title: "Campaign Broadcast Dispatched",
      description: `Delivered to ${count} recipient${count !== 1 ? 's' : ''}. (${failCount} skipped/failed)`,
    });
  };

  // AI Generator Trigger
  const handleAiGenerate = async () => {
    if (!aiTopic.trim()) return;
    setIsGenerating(true);
    try {
      const audienceDescription = targetGroup.startsWith('staff_teachers')
        ? 'teaching staff and academic faculty'
        : targetGroup.startsWith('staff')
          ? 'school staff and workforce members'
          : 'parents and guardians of students';

      const res = await generateSMSDraftAction(
        `${schoolName}: ${aiTopic} (Target audience: ${audienceDescription})`, 
        aiTone
      );
      if (res.success && res.text) {
        setMessage(res.text);
        setIsAiOpen(false);
        setAiTopic('');
        toast({ title: "Draft Generated", description: "AI copy populated into the message composer." });
      } else {
        toast({ variant: 'destructive', title: "Generation Failed", description: res.error || "Unable to draft message" });
      }
    } catch (err: any) {
      toast({ variant: 'destructive', title: "AI Error", description: err.message });
    } finally {
      setIsGenerating(false);
    }
  };

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300">
        
        {/* HERO BANNER */}
        <SectionHeroBanner
            title="Institutional SMS & Telemetry Hub"
            subtitle="Broadcast real-time announcements, emergency alerts, fee reminders, or staff briefs with verified carrier routing."
            icon={Send}
            badge={{
                label: isConfigured ? "Hubtel / Arkesel Integrated" : "Gateway Active",
                variant: isConfigured ? "success" : "info",
            }}
            breadcrumbs={[
                { label: 'Director Suite' },
                { label: 'Communications', href: '/dashboard' },
                { label: 'Bulk SMS & Telemetry' },
            ]}
            stats={[
                {
                    label: 'SMS Credit Balance',
                    value: loadingSmsBalance
                        ? '...'
                        : smsBalance?.success
                            ? `${(smsBalance.smsBalance ?? 0).toLocaleString()} credits`
                            : smsBalance?.unsupported
                                ? 'Hubtel Portal'
                                : smsBalance
                                    ? 'Check API Key'
                                    : '—',
                },
                { label: 'Targeted Recipients', value: finalRecipients.length },
                { label: 'Active Staff & Faculty', value: staffList.length },
                { label: 'Registered Parents', value: parentsList.length },
            ]}
            actions={
                <div className="flex items-center gap-2 flex-wrap">
                    <Badge
                        title={smsBalance?.error || (smsBalance?.mainBalance ? `Wallet: ${smsBalance.mainBalance}` : 'Live SMS gateway balance')}
                        className={cn(
                            "border font-bold text-[10px] px-2.5 py-1 uppercase tracking-wider flex items-center gap-1.5",
                            smsBalance?.success
                                ? (smsBalance.smsBalance ?? 0) < 100
                                    ? "bg-amber-500/20 text-amber-100 border-amber-300/40"
                                    : "bg-emerald-500/20 text-emerald-100 border-emerald-300/40"
                                : smsBalance && !smsBalance.unsupported
                                    ? "bg-rose-500/20 text-rose-100 border-rose-300/40"
                                    : "bg-white/10 text-slate-200 border-white/15"
                        )}
                    >
                        <span className={cn(
                            "h-2 w-2 rounded-full",
                            smsBalance?.success
                                ? (smsBalance.smsBalance ?? 0) < 100 ? "bg-amber-400 animate-pulse" : "bg-emerald-400 animate-pulse"
                                : smsBalance && !smsBalance.unsupported ? "bg-rose-400" : "bg-slate-400"
                        )} />
                        {loadingSmsBalance
                            ? "Checking Balance..."
                            : smsBalance?.success
                                ? `SMS Balance: ${(smsBalance.smsBalance ?? 0).toLocaleString()}${smsBalance.mainBalance ? ` (${smsBalance.mainBalance})` : ''}`
                                : smsBalance?.unsupported
                                    ? "Hubtel Balance (Portal)"
                                    : smsBalance
                                        ? "SMS Key Invalid / Unconfigured"
                                        : (isConfigured ? "SMS Balance: Active" : "Gateway Ready")}
                    </Badge>
                    <Button
                        type="button"
                        onClick={() => void fetchSmsBalance()}
                        disabled={loadingSmsBalance}
                        className="bg-white/15 hover:bg-white/25 text-white border border-white/20 font-bold text-xs uppercase tracking-wider rounded-xl h-9 px-3 gap-1.5 shadow-sm cursor-pointer shrink-0"
                    >
                        <RefreshCw className={cn("h-3.5 w-3.5", loadingSmsBalance && "animate-spin")} />
                        <span>Refresh Balance</span>
                    </Button>
                    <Button
                        onClick={() => {
                            toast({
                                title: smsBalance?.success ? "SMS Gateway Connected" : "Gateway Configuration",
                                description: smsBalance?.success
                                    ? `Provider: ${(smsBalance.provider || 'Arkesel').toUpperCase()} · Balance: ${(smsBalance.smsBalance ?? 0).toLocaleString()} SMS credits${smsBalance.mainBalance ? ` (${smsBalance.mainBalance})` : ''}. Manage keys in School Profile.`
                                    : (smsBalance?.error || "Manage your school's SMS and WhatsApp API keys under Admin → School Profile."),
                            });
                        }}
                        className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl h-9 px-4 gap-1.5 shadow-sm cursor-pointer shrink-0 transition-all hover:scale-[1.02] active:scale-[0.98]"
                    >
                        <Settings className="h-4 w-4 text-slate-950" />
                        <span>Gateway Keys</span>
                    </Button>
                </div>
            }
        />

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-8">
            {/* LEFT COLUMN: Target Configuration */}
            <div className="lg:col-span-7 space-y-6">
                
                {/* 1. CHANNEL SELECTOR */}
                <Card className="rounded-[2rem] border border-slate-150 shadow-md bg-white overflow-hidden">
                    <CardHeader className="pb-4">
                      <CardTitle className="text-slate-800 text-base font-black uppercase tracking-tight flex items-center gap-2">
                        <Layers className="h-4.5 w-4.5 text-indigo-500" />
                        Step 1: Choose Output Gateway
                      </CardTitle>
                      <CardDescription className="text-xs font-semibold text-slate-400">
                        Select the transmission medium for this notification.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <div className="grid grid-cols-2 gap-4">
                          {/* Standard SMS Card */}
                          <button
                              type="button"
                              onClick={() => setChannel('sms')}
                              className={cn(
                                  "p-5 border rounded-2xl cursor-pointer text-left flex flex-col justify-between h-[120px] transition-all hover:scale-102 active:scale-98 relative overflow-hidden",
                                  channel === 'sms' 
                                      ? "border-blue-500 bg-blue-50/50 ring-2 ring-blue-500/15 shadow-md shadow-blue-100/40" 
                                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/40"
                              )}
                          >
                              <div className="flex justify-between items-start w-full">
                                  <div className={cn("p-2 rounded-xl", channel === 'sms' ? "bg-blue-500 text-white" : "bg-slate-100 text-slate-400")}>
                                      <MessageSquare className="h-5 w-5" />
                                  </div>
                                  {channel === 'sms' && (
                                      <span className="h-5 w-5 rounded-full bg-blue-500 text-white flex items-center justify-center animate-in zoom-in-50">
                                          <Check className="h-3.5 w-3.5" />
                                      </span>
                                  )}
                              </div>
                              <div>
                                  <h3 className="font-bold text-xs text-slate-800 uppercase tracking-tight">Standard SMS Gateway</h3>
                                  <p className="text-[10px] font-semibold text-slate-400 mt-0.5">Direct telecom cellular text delivery.</p>
                              </div>
                          </button>

                          {/* WhatsApp Card */}
                          <button
                              type="button"
                              onClick={() => setChannel('whatsapp')}
                              className={cn(
                                  "p-5 border rounded-2xl cursor-pointer text-left flex flex-col justify-between h-[120px] transition-all hover:scale-102 active:scale-98 relative overflow-hidden",
                                  channel === 'whatsapp' 
                                      ? "border-emerald-500 bg-emerald-50/50 ring-2 ring-emerald-500/15 shadow-md shadow-emerald-100/40" 
                                      : "border-slate-200 bg-white hover:border-slate-300 hover:bg-slate-50/40"
                              )}
                          >
                              <div className="flex justify-between items-start w-full">
                                  <div className={cn("p-2 rounded-xl", channel === 'whatsapp' ? "bg-emerald-500 text-white" : "bg-slate-100 text-slate-400")}>
                                      <svg xmlns="http://www.w3.org/2000/svg" width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5" strokeLinecap="round" strokeLinejoin="round"><path d="M3 21l1.65-3.8a9 9 0 1 1 3.4 2.9L3 21"/><path d="M9 10a.5.5 0 0 0 1 0V9a.5.5 0 0 0-1 0v1a5 5 0 0 0 5 5h1a.5.5 0 0 0 0-1h-1a.5.5 0 0 0 0 1"/></svg>
                                  </div>
                                  {channel === 'whatsapp' && (
                                      <span className="h-5 w-5 rounded-full bg-emerald-500 text-white flex items-center justify-center animate-in zoom-in-50">
                                          <Check className="h-3.5 w-3.5" />
                                      </span>
                                  )}
                              </div>
                              <div>
                                  <h3 className="font-bold text-xs text-slate-800 uppercase tracking-tight">WhatsApp Business</h3>
                                  <p className="text-[10px] font-semibold text-slate-400 mt-0.5">Rich text instant message alerts.</p>
                              </div>
                          </button>
                      </div>
                    </CardContent>
                </Card>

                {/* 2. RECIPIENTS TARGET PANEL */}
                <Card className="rounded-[2rem] border border-slate-150 shadow-md bg-white overflow-hidden">
                    <CardHeader className="pb-4">
                      <CardTitle className="text-slate-800 text-base font-black uppercase tracking-tight flex items-center gap-2">
                        <Users className="h-4.5 w-4.5 text-indigo-500" />
                        Step 2: Choose Target Audience
                      </CardTitle>
                      <CardDescription className="text-xs font-semibold text-slate-400">
                        Filter staff alone, teachers only, parents, or select individual members.
                      </CardDescription>
                    </CardHeader>
                    <CardContent>
                      <Tabs value={mode} onValueChange={(v) => setMode(v as 'bulk' | 'manual')} className="w-full">
                          <TabsList className="grid w-full grid-cols-2 p-1 bg-slate-50 border border-slate-150 rounded-xl mb-5">
                              <TabsTrigger value="bulk" className="rounded-lg py-2 text-xs font-black uppercase tracking-wider">Bulk Segments</TabsTrigger>
                              <TabsTrigger value="manual" className="rounded-lg py-2 text-xs font-black uppercase tracking-wider">Individual Selection</TabsTrigger>
                          </TabsList>

                          {/* TAB 1: BULK SEGMENTS */}
                          <TabsContent value="bulk" className="space-y-4 outline-none">
                              <div className="space-y-2">
                                  <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                                    <Filter className="h-3.5 w-3.5 text-slate-500" /> 
                                    Target Group Selection
                                  </label>
                                  <Select value={targetGroup} onValueChange={setTargetGroup}>
                                      <SelectTrigger className="h-11 rounded-xl border border-slate-200 text-xs font-semibold bg-slate-50/50">
                                        <SelectValue />
                                      </SelectTrigger>
                                      <SelectContent className="rounded-xl max-h-[360px]">
                                          {/* --- STAFF & FACULTY SEGMENTS --- */}
                                          <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-indigo-700 bg-indigo-50/80 rounded-lg mx-1 my-1 flex items-center gap-1.5">
                                            <Briefcase className="h-3 w-3" />
                                            Staff & Faculty Groups
                                          </div>
                                          
                                          <SelectItem value="staff_all" className="text-xs font-semibold cursor-pointer pl-3">
                                            👥 All School Staff ({staffList.length} members)
                                          </SelectItem>
                                          
                                          <SelectItem value="staff_teachers" className="text-xs font-semibold cursor-pointer pl-3">
                                            👨‍🏫 Teachers Only ({teachersList.length} educators)
                                          </SelectItem>
                                          
                                          <SelectItem value="staff_non_teaching" className="text-xs font-semibold cursor-pointer pl-3">
                                            🛠️ Non-Teaching Staff Only ({nonTeachingStaffList.length} staff)
                                          </SelectItem>

                                          {/* --- PARENTS & GUARDIANS SEGMENTS --- */}
                                          <div className="px-3 py-1.5 text-[10px] font-black uppercase tracking-wider text-slate-600 bg-slate-100 rounded-lg mx-1 mt-2.5 mb-1 flex items-center gap-1.5">
                                            <Users className="h-3 w-3" />
                                            Parents & Guardians
                                          </div>
                                          
                                          <SelectItem value="all" className="text-xs font-semibold cursor-pointer pl-3">
                                            👨‍👩‍👦 All Registered Parents ({parentsList.length})
                                          </SelectItem>
                                          
                                          <SelectItem value="debtors" className="text-xs font-semibold cursor-pointer pl-3">
                                            💳 Outstanding Debtors ({financialRecords?.length || 0} bills pending)
                                          </SelectItem>
                                          
                                          {classes && classes.length > 0 && (
                                            <div className="px-3 py-1 text-[9px] font-bold text-slate-400 uppercase tracking-wider pl-3 mt-1.5">
                                              Filter Parents by Class
                                            </div>
                                          )}
                                          
                                          {classes?.map(c => (
                                            <SelectItem key={c.id} value={`class_${c.id}`} className="text-xs font-medium cursor-pointer pl-4">
                                              Class: {c.name}
                                            </SelectItem>
                                          ))}
                                      </SelectContent>
                                  </Select>
                              </div>

                              {/* Target estimation card */}
                              <div className="bg-slate-50 rounded-2xl p-4.5 border border-slate-100 flex items-center gap-4">
                                  <div className="h-10 w-10 rounded-xl bg-indigo-50 text-indigo-650 flex items-center justify-center shrink-0">
                                    <BadgeInfo className="h-5 w-5" />
                                  </div>
                                  <div className="min-w-0">
                                    <h4 className="text-xs font-black uppercase tracking-tight text-slate-700">Estimated Target Size</h4>
                                    <p className="text-[11px] font-bold text-slate-500 mt-0.5">
                                      This segment targets approximately{' '}
                                      <span className="text-indigo-600 font-extrabold">
                                        {bulkTargets.length}{' '}
                                        {targetGroup === 'staff_teachers' 
                                          ? 'teachers' 
                                          : targetGroup.startsWith('staff') 
                                            ? 'staff members' 
                                            : 'parents'}
                                      </span>.
                                    </p>
                                  </div>
                              </div>
                          </TabsContent>

                          {/* TAB 2: INDIVIDUAL SELECTION */}
                          <TabsContent value="manual" className="space-y-4 outline-none">
                              {/* Audience sub-filter pills */}
                              <div className="flex items-center gap-1.5 overflow-x-auto pb-1">
                                  <Button
                                      type="button"
                                      variant={manualAudienceFilter === 'all' ? 'default' : 'outline'}
                                      size="sm"
                                      onClick={() => setManualAudienceFilter('all')}
                                      className={cn(
                                        "h-7 text-[10px] font-black uppercase tracking-wider rounded-lg px-2.5",
                                        manualAudienceFilter === 'all' ? "bg-slate-850 text-white" : "border-slate-200 text-slate-600"
                                      )}
                                  >
                                      All Directory ({allManualCandidates.length})
                                  </Button>
                                  <Button
                                      type="button"
                                      variant={manualAudienceFilter === 'staff' ? 'default' : 'outline'}
                                      size="sm"
                                      onClick={() => setManualAudienceFilter('staff')}
                                      className={cn(
                                        "h-7 text-[10px] font-black uppercase tracking-wider rounded-lg px-2.5",
                                        manualAudienceFilter === 'staff' ? "bg-indigo-600 text-white" : "border-slate-200 text-slate-600"
                                      )}
                                  >
                                      Staff Alone ({staffList.length})
                                  </Button>
                                  <Button
                                      type="button"
                                      variant={manualAudienceFilter === 'teachers' ? 'default' : 'outline'}
                                      size="sm"
                                      onClick={() => setManualAudienceFilter('teachers')}
                                      className={cn(
                                        "h-7 text-[10px] font-black uppercase tracking-wider rounded-lg px-2.5",
                                        manualAudienceFilter === 'teachers' ? "bg-emerald-600 text-white" : "border-slate-200 text-slate-600"
                                      )}
                                  >
                                      Teachers Only ({teachersList.length})
                                  </Button>
                                  <Button
                                      type="button"
                                      variant={manualAudienceFilter === 'parents' ? 'default' : 'outline'}
                                      size="sm"
                                      onClick={() => setManualAudienceFilter('parents')}
                                      className={cn(
                                        "h-7 text-[10px] font-black uppercase tracking-wider rounded-lg px-2.5",
                                        manualAudienceFilter === 'parents' ? "bg-blue-600 text-white" : "border-slate-200 text-slate-600"
                                      )}
                                  >
                                      Parents ({parentsList.length})
                                  </Button>
                              </div>

                              <div className="flex items-center gap-2">
                                  <div className="relative flex-1">
                                      <Search className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-slate-400" />
                                      <Input
                                          placeholder="Search by name, role, or phone..."
                                          value={manualSearch}
                                          onChange={(e) => setManualSearch(e.target.value)}
                                          className="pl-10 h-10 rounded-xl text-xs font-semibold border-slate-200"
                                      />
                                  </div>
                                  <Button 
                                      type="button" 
                                      variant="ghost" 
                                      size="sm"
                                      onClick={toggleSelectAllFiltered}
                                      className="text-[10px] font-bold uppercase tracking-wider h-10 px-3 rounded-xl border border-slate-200 hover:bg-slate-50 shrink-0"
                                  >
                                      Select Visible
                                  </Button>
                              </div>

                              <div className="border border-slate-150 rounded-2xl h-[280px] overflow-y-auto p-2 space-y-1.5 bg-slate-50/20">
                                  {filteredManualDirectory.length === 0 ? (
                                    <div className="h-full flex flex-col items-center justify-center text-center p-4 text-slate-400 gap-2">
                                      <Search className="h-8 w-8 opacity-30" />
                                      <p className="text-xs font-bold text-slate-450">No recipients match search criteria.</p>
                                    </div>
                                  ) : (
                                    filteredManualDirectory.map(r => {
                                        const isSelected = selectedRecipients.includes(r.id);
                                        const avatarChar = r.firstName?.[0] || (r.type === 'staff' ? 'S' : 'P');
                                        const isTeacher = r.type === 'staff' && (r.role.toLowerCase() === 'teacher' || r.role.toLowerCase() === 'faculty');
                                        const hasPhone = r.phone && r.phone.trim().length >= 7;

                                        return (
                                            <div 
                                                key={r.id} 
                                                className={cn(
                                                  "flex items-center justify-between p-2.5 hover:bg-slate-50 rounded-xl cursor-pointer border transition-all duration-200",
                                                  isSelected ? "bg-white border-indigo-200 shadow-sm" : "bg-transparent border-transparent"
                                                )}
                                                onClick={() => toggleRecipient(r.id)}
                                            >
                                                <div className="flex items-center space-x-3 min-w-0">
                                                    <Checkbox checked={isSelected} className="rounded-md" />
                                                    <div className={cn(
                                                      "h-8 w-8 rounded-full flex items-center justify-center font-bold text-xs shrink-0 uppercase",
                                                      isTeacher ? "bg-emerald-100 text-emerald-700" : r.type === 'staff' ? "bg-indigo-100 text-indigo-700" : "bg-slate-100 text-slate-700"
                                                    )}>
                                                      {avatarChar}
                                                    </div>
                                                    <div className="min-w-0">
                                                        <p className="text-xs font-bold text-slate-800 truncate">{r.displayName}</p>
                                                        <p className={cn("text-[10px] font-mono mt-0.5", hasPhone ? "text-slate-400" : "text-amber-500 font-bold")}>
                                                          {hasPhone ? r.phone : "⚠️ No Phone"}
                                                        </p>
                                                    </div>
                                                </div>
                                                <Badge className={cn(
                                                  "text-[9px] font-black uppercase tracking-wider px-2 py-0.5 border shadow-none",
                                                  isTeacher 
                                                    ? "bg-emerald-50 text-emerald-700 border-emerald-200" 
                                                    : r.type === 'staff'
                                                      ? "bg-indigo-50 text-indigo-700 border-indigo-200"
                                                      : "bg-slate-100 text-slate-600 border-slate-200"
                                                )}>
                                                  {r.role || (r.type === 'staff' ? 'Staff' : 'Parent')}
                                                </Badge>
                                            </div>
                                        );
                                    })
                                  )}
                              </div>
                              
                              <div className="flex justify-between items-center bg-slate-50 px-4 py-2.5 rounded-xl border border-slate-100 text-xs shrink-0">
                                  <span className="text-slate-400 font-bold uppercase text-[9px] tracking-wider">Manual Target Total</span>
                                  <span className="font-extrabold text-indigo-650">{selectedRecipients.length} recipient{selectedRecipients.length !== 1 ? 's' : ''} selected</span>
                              </div>
                          </TabsContent>
                      </Tabs>
                    </CardContent>
                </Card>
            </div>

            {/* RIGHT COLUMN: Message Composer & Settings */}
            <div className="lg:col-span-5 space-y-6">
                
                {/* 3. MESSAGE COMPOSER */}
                <Card className="rounded-[2rem] border border-slate-150 shadow-md bg-white overflow-hidden h-fit">
                    <CardHeader className="pb-4">
                      <CardTitle className="text-slate-800 text-base font-black uppercase tracking-tight flex items-center gap-2">
                        <MessageSquare className="h-4.5 w-4.5 text-indigo-500" />
                        Step 3: Composer Console
                      </CardTitle>
                      <CardDescription className="text-xs font-semibold text-slate-400">
                        Draft your broadcast announcement text.
                      </CardDescription>
                    </CardHeader>
                    <CardContent className="space-y-5">
                        
                        {/* QUICK TEMPLATES BADGES */}
                        <div className="space-y-2">
                            <label className="text-[10px] font-black uppercase tracking-wider text-slate-400 flex items-center gap-1.5">
                              <Sparkles className="h-3 w-3 text-indigo-500" />
                              Quick Announcement Templates
                            </label>
                            <div className="flex flex-wrap gap-1.5">
                                {QUICK_SMS_TEMPLATES.map((tpl, idx) => (
                                    <button
                                        key={idx}
                                        type="button"
                                        onClick={() => setMessage(tpl.text)}
                                        className={cn(
                                          "text-[10px] font-black px-2.5 py-1 rounded-lg border transition-all cursor-pointer",
                                          tpl.badgeColor
                                        )}
                                    >
                                        {tpl.title}
                                    </button>
                                ))}
                            </div>
                        </div>
                        
                        <div className="space-y-1.5">
                            <div className="flex justify-between items-center">
                                <div className="flex flex-col gap-1">
  <label className="text-[10px] font-black uppercase tracking-wider text-slate-400">Message Content</label>
  {targetGroup === 'debtors' && (
    <div className="flex flex-wrap gap-1 text-[9px] font-bold text-slate-500">
      <span className="text-indigo-600 font-extrabold uppercase">Dynamic Tags:</span>
      <span className="bg-indigo-50 text-indigo-700 px-1.5 py-0.5 rounded cursor-pointer border border-indigo-200/60" onClick={() => setMessage(prev => prev + ' {student_name}')}>{'{student_name}'}</span>
      <span className="bg-amber-50 text-amber-700 px-1.5 py-0.5 rounded cursor-pointer border border-amber-200/60" onClick={() => setMessage(prev => prev + ' {amount_owed}')}>{'{amount_owed}'}</span>
      <span className="bg-slate-100 text-slate-700 px-1.5 py-0.5 rounded cursor-pointer border border-slate-200" onClick={() => setMessage(prev => prev + ' {school_name}')}>{'{school_name}'}</span>
    </div>
  )}
</div>
                                <Button 
                                  variant="ghost" 
                                  size="sm" 
                                  className="text-purple-600 hover:text-purple-700 hover:bg-purple-50 h-7 gap-1 font-bold text-[10px] uppercase tracking-wider rounded-lg px-2" 
                                  onClick={() => setIsAiOpen(true)}
                                >
                                    <Sparkles className="h-3 w-3 animate-pulse"/> AI Draft Copier
                                </Button>
                            </div>
                            <Textarea 
                                placeholder={
                                  targetGroup.startsWith('staff_teachers')
                                    ? "Dear Teacher, please be informed that..."
                                    : targetGroup.startsWith('staff')
                                      ? "Dear Staff Member, please be informed that..."
                                      : "Dear Parent, we would like to notify you that..."
                                } 
                                value={message}
                                onChange={e => setMessage(e.target.value)}
                                rows={6}
                                className="resize-none rounded-xl border border-slate-200 text-xs font-semibold p-3.5 bg-slate-50/20 focus:bg-white focus:ring-2 focus:ring-indigo-500/10 focus:border-indigo-400 transition-all leading-relaxed"
                            />
                            {channel === 'sms' && (
                              <p className="text-[9px] text-right font-black uppercase text-slate-400 mt-1">
                                  {message.length} chars · <span className="text-slate-700">{Math.ceil(message.length / 160)} SMS units</span>
                              </p>
                            )}
                        </div>

                        {/* WARNING IF CHANNEL NOT CONFIGURED */}
                        {!isConfigured && (
                            <div className="bg-amber-50 text-amber-800 p-4 rounded-2xl border border-amber-200 text-xs flex items-start gap-3 animate-in fade-in">
                                <AlertTriangle className="h-5 w-5 shrink-0 text-amber-600 mt-0.5" />
                                <div>
                                    <strong className="font-extrabold uppercase tracking-tight text-[10px]">Gateway API Keys Missing</strong>
                                    <p className="mt-1 font-semibold leading-relaxed text-amber-700">
                                      {channel === 'sms' 
                                        ? "Configure your Arkesel or Hubtel SMS keys in School settings to enable dispatch."
                                        : "Configure your WhatsApp UltraMsg credentials in settings to enable dispatch."
                                      }
                                    </p>
                                </div>
                            </div>
                        )}
                        
                        <Button 
                            onClick={handleSend} 
                            disabled={!isConfigured || !message.trim() || finalRecipients.length === 0} 
                            className={cn(
                              "w-full transition-all active:scale-97 hover:scale-102 py-5 font-black text-xs uppercase tracking-widest border-none rounded-xl shadow-md", 
                              channel === 'whatsapp' 
                                ? "bg-gradient-to-r from-emerald-500 to-green-600 text-white hover:from-emerald-600 hover:to-green-700 shadow-green-100" 
                                : "bg-gradient-to-r from-blue-600 to-indigo-600 text-white hover:from-blue-700 hover:to-indigo-700 shadow-blue-100"
                            )}
                        >
                            <Send className="mr-2 h-4 w-4 shrink-0"/>
                            Send Campaign to {finalRecipients.length} Recipient{finalRecipients.length !== 1 ? 's' : ''} ({channel})
                        </Button>
                    </CardContent>
                </Card>
            </div>
        </div>

        {/* --- AI MESSAGE GENERATOR DIALOG --- */}
        <Dialog open={isAiOpen} onOpenChange={setIsAiOpen}>
          <DialogContent className="sm:max-w-[480px] p-0 overflow-hidden rounded-[2rem] border-0 shadow-2xl bg-white">
            <div className="bg-gradient-to-br from-purple-600 to-indigo-700 p-6 pb-8 text-white relative">
                <DialogHeader>
                  <DialogTitle className="text-white text-xl font-black uppercase italic tracking-tight flex items-center gap-2">
                    <Sparkles className="h-5 w-5 text-white animate-pulse" />
                    AI SMS Message Copier
                  </DialogTitle>
                </DialogHeader>
                <p className="text-purple-200 text-xs font-semibold mt-1">Generate polished announcements for staff or parents.</p>
            </div>

            <div className="p-6 space-y-4">
                <div className="space-y-1.5">
                    <Label className="text-[10px] font-black uppercase tracking-wider text-slate-450">Announcements Prompt Topic</Label>
                    <Input 
                      placeholder={
                        targetGroup.startsWith('staff')
                          ? "e.g. Staff meeting tomorrow at 8 AM regarding curriculum..."
                          : "e.g. Closure next Monday due to regional assembly..."
                      } 
                      value={aiTopic} 
                      onChange={e => setAiTopic(e.target.value)} 
                      className="h-10 rounded-xl text-xs font-semibold border-slate-200"
                    />
                </div>
                <div className="space-y-2">
                    <Label className="text-[10px] font-black uppercase tracking-wider text-slate-455">Tone of Copywriting</Label>
                    <RadioGroup value={aiTone} onValueChange={(v: any) => setAiTone(v)} className="grid grid-cols-3 gap-2">
                        <div className="flex items-center space-x-2 border border-slate-150 p-2.5 rounded-xl hover:bg-slate-50 cursor-pointer">
                          <RadioGroupItem value="formal" id="tone-formal" />
                          <Label htmlFor="tone-formal" className="text-xs cursor-pointer font-bold">Formal</Label>
                        </div>
                        <div className="flex items-center space-x-2 border border-slate-150 p-2.5 rounded-xl hover:bg-slate-50 cursor-pointer">
                          <RadioGroupItem value="friendly" id="tone-friendly" />
                          <Label htmlFor="tone-friendly" className="text-xs cursor-pointer font-bold">Friendly</Label>
                        </div>
                        <div className="flex items-center space-x-2 border border-slate-150 p-2.5 rounded-xl hover:bg-slate-50 cursor-pointer">
                          <RadioGroupItem value="urgent" id="tone-urgent" />
                          <Label htmlFor="tone-urgent" className="text-xs cursor-pointer font-bold text-rose-650">Urgent</Label>
                        </div>
                    </RadioGroup>
                </div>
            </div>

            <div className="bg-slate-50 px-6 py-4 flex justify-end gap-2 border-t shrink-0">
                <Button variant="outline" onClick={() => setIsAiOpen(false)} disabled={isGenerating} className="rounded-xl h-10 px-4 text-xs font-bold text-slate-500">
                    Cancel
                </Button>
                <Button onClick={handleAiGenerate} disabled={isGenerating || !aiTopic.trim()} className="bg-gradient-to-r from-purple-600 to-indigo-700 hover:from-purple-700 hover:to-indigo-800 text-white rounded-xl h-10 px-5 font-black text-xs uppercase tracking-wider shadow-md shadow-purple-100 flex items-center gap-1.5 border-none">
                    {isGenerating ? <Loader2 className="animate-spin h-3.5 w-3.5"/> : <Sparkle className="h-3.5 w-3.5"/>}
                    Generate Copy
                </Button>
            </div>
          </DialogContent>
        </Dialog>

        {/* --- DYNAMIC TRANSMISSION CONSOLE LOG DIALOG --- */}
        <Dialog open={isBroadcasting} onOpenChange={() => {}}>
            <DialogContent className="sm:max-w-[460px] p-6 rounded-3xl border-0 shadow-2xl bg-slate-950 text-white text-center font-sans">
                
                {/* SVG circular progress ring */}
                <div className="relative h-28 w-28 mx-auto flex items-center justify-center mt-3">
                    <svg className="h-full w-full rotate-270 transform">
                        <circle
                            cx="56"
                            cy="56"
                            r="36"
                            stroke="currentColor"
                            strokeWidth="6"
                            className="text-slate-800"
                            fill="transparent"
                        />
                        <circle
                            cx="56"
                            cy="56"
                            r="36"
                            stroke={channel === 'whatsapp' ? 'url(#whatsapp-progress-gradient)' : 'url(#sms-progress-gradient)'}
                            strokeWidth="6"
                            className="transition-all duration-300"
                            fill="transparent"
                            strokeDasharray={2 * Math.PI * 36}
                            strokeDashoffset={(2 * Math.PI * 36) - (broadcastProgress / 100) * (2 * Math.PI * 36)}
                            strokeLinecap="round"
                        />
                        <defs>
                            <linearGradient id="sms-progress-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#3b82f6" />
                                <stop offset="100%" stopColor="#8b5cf6" />
                            </linearGradient>
                            <linearGradient id="whatsapp-progress-gradient" x1="0%" y1="0%" x2="100%" y2="100%">
                                <stop offset="0%" stopColor="#10b981" />
                                <stop offset="100%" stopColor="#059669" />
                            </linearGradient>
                        </defs>
                    </svg>
                    
                    <div className="absolute flex flex-col items-center justify-center">
                        {isBroadcastCompleted ? (
                            <CheckCircle2 className="h-8 w-8 text-emerald-400 animate-in zoom-in-50 duration-300" />
                        ) : (
                            <span className="text-lg font-black text-white font-mono leading-none">{broadcastProgress}%</span>
                        )}
                    </div>
                </div>

                <div className="space-y-1.5 mt-2">
                    <DialogTitle className="text-white text-base font-black uppercase tracking-tight">
                        {isBroadcastCompleted ? 'Campaign Completed' : 'Transmitting Alerts'}
                    </DialogTitle>
                    <p className="text-slate-450 text-[10px] font-black uppercase tracking-widest font-mono">
                        Recipient {broadcastCurrent} of {broadcastTotal}
                    </p>
                </div>

                {/* Real-time Logger Console */}
                <div className="bg-black/60 border border-slate-900 rounded-2xl p-4 h-[150px] overflow-y-auto text-left font-mono text-[9px] leading-relaxed text-slate-300 space-y-1 shadow-inner select-none mt-2">
                    {broadcastLogs.map((log, index) => {
                        const isError = log.includes('[ERROR]') || log.includes('[FATAL]');
                        const isSuccess = log.includes('[SUCCESS]');
                        const isSkip = log.includes('[SKIP]');
                        return (
                            <div key={index} className={cn(
                                "flex items-start gap-1.5",
                                isError ? "text-rose-400" : isSuccess ? "text-emerald-400" : isSkip ? "text-amber-400" : "text-slate-400"
                            )}>
                                <span className="opacity-70">[{index + 1}]</span>
                                <span className="break-all">{log}</span>
                            </div>
                        );
                    })}
                </div>

                <p className={cn(
                    "text-xs font-bold italic mt-3 animate-pulse uppercase tracking-wider leading-none",
                    isBroadcastCompleted ? "text-emerald-400" : "text-slate-450"
                )}>
                    {broadcastStatusText}
                </p>

                {/* Bottom Trigger button on complete */}
                {isBroadcastCompleted && (
                    <div className="pt-2">
                        <Button 
                            onClick={() => {
                              setIsBroadcasting(false);
                              setIsBroadcastCompleted(false);
                            }}
                            className={cn(
                              "w-full text-white font-black text-xs uppercase tracking-widest rounded-xl py-3 active:scale-97 hover:scale-102 transition-all duration-200 border-none h-11 shadow-md",
                              channel === 'whatsapp' 
                                ? "bg-gradient-to-r from-emerald-500 to-green-600 hover:from-emerald-600 hover:to-green-700"
                                : "bg-gradient-to-r from-blue-600 to-indigo-600 hover:from-blue-700 hover:to-indigo-700"
                            )}
                        >
                            Dismiss Console
                        </Button>
                    </div>
                )}
            </DialogContent>
        </Dialog>
    </div>
  );
}
