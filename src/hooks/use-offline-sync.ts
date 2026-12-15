'use client';

import { useState, useEffect, useCallback } from 'react';
import { useFirestore } from '@/firebase';
import { collection, writeBatch, doc, Timestamp, getDocs, query, where } from 'firebase/firestore';
import { chargeSavedRegister } from '@/lib/register-charging';
import { schoolDayFromDateStr } from '@/lib/attendance-date';
import { useToast } from '@/hooks/use-toast';
import { validateAssessmentInput } from '@/lib/assessment-validation';

export interface OfflineAttendanceBatch {
  id: string;
  type: 'attendance';
  timestamp: number;
  schoolId: string;
  classId: string;
  dateStr: string;
  records: Array<{
    studentId: string;
    studentName?: string;
    status: 'Present' | 'Absent' | 'Late' | 'Excused';
    notes?: string;
    usesBusService?: string;
    usesCanteen?: string;
  }>;
}

export interface OfflineGradeBatch {
  id: string;
  type: 'grade';
  timestamp: number;
  schoolId: string;
  classId: string;
  subjectId: string;
  assessmentName: string;
  maxScore: number;
  grades: Array<{
    studentId: string;
    studentName?: string;
    score: number;
    remarks?: string;
  }>;
}

export type OfflineQueueItem = OfflineAttendanceBatch | OfflineGradeBatch;

const ATTENDANCE_QUEUE_KEY = 'gam_offline_attendance_queue_v1';
const ATTENDANCE_REJECTED_KEY = 'gam_offline_attendance_rejected_v1';
const GRADES_QUEUE_KEY = 'gam_offline_grades_queue_v1';
const GRADES_REJECTED_KEY = 'gam_offline_grades_rejected_v1';

export function useOfflineSync() {
  const firestore = useFirestore();
  const { toast } = useToast();

  const [isOnline, setIsOnline] = useState<boolean>(true);
  const [isSyncing, setIsSyncing] = useState<boolean>(false);
  const [pendingCount, setPendingCount] = useState<number>(0);

  // Read stored queue count
  const updatePendingCount = useCallback(() => {
    if (typeof window === 'undefined') return;
    try {
      const attendanceQueue: OfflineAttendanceBatch[] = JSON.parse(localStorage.getItem(ATTENDANCE_QUEUE_KEY) || '[]');
      const gradesQueue: OfflineGradeBatch[] = JSON.parse(localStorage.getItem(GRADES_QUEUE_KEY) || '[]');
      setPendingCount(attendanceQueue.length + gradesQueue.length);
    } catch (e) {
      console.warn('Failed to parse offline queues from localStorage:', e);
    }
  }, []);

  // Save Offline Attendance Batch
  const saveOfflineAttendance = useCallback((data: Omit<OfflineAttendanceBatch, 'id' | 'type' | 'timestamp'>) => {
    if (typeof window === 'undefined') return;
    try {
      const queue: OfflineAttendanceBatch[] = JSON.parse(localStorage.getItem(ATTENDANCE_QUEUE_KEY) || '[]');
      const newItem: OfflineAttendanceBatch = {
        ...data,
        id: `att_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        type: 'attendance',
        timestamp: Date.now()
      };
      queue.push(newItem);
      localStorage.setItem(ATTENDANCE_QUEUE_KEY, JSON.stringify(queue));
      updatePendingCount();

      toast({
        title: 'Saved Offline 📡',
        description: `Saved attendance for ${data.records.length} students locally. Will auto-sync when internet reconnects.`,
      });
    } catch (e) {
      console.error('Failed to save offline attendance batch:', e);
    }
  }, [toast, updatePendingCount]);

  // Save Offline Grade Batch
  const saveOfflineGrade = useCallback((data: Omit<OfflineGradeBatch, 'id' | 'type' | 'timestamp'>) => {
    if (typeof window === 'undefined') return;
    try {
      const queue: OfflineGradeBatch[] = JSON.parse(localStorage.getItem(GRADES_QUEUE_KEY) || '[]');
      const newItem: OfflineGradeBatch = {
        ...data,
        id: `grd_${Date.now()}_${Math.random().toString(36).substring(2, 7)}`,
        type: 'grade',
        timestamp: Date.now()
      };
      queue.push(newItem);
      localStorage.setItem(GRADES_QUEUE_KEY, JSON.stringify(queue));
      updatePendingCount();

      toast({
        title: 'Saved Offline 📡',
        description: `Saved ${data.assessmentName} grades for ${data.grades.length} students locally. Will auto-sync when internet reconnects.`,
      });
    } catch (e) {
      console.error('Failed to save offline grade batch:', e);
    }
  }, [toast, updatePendingCount]);

  // Sync function to process offline items when online
  const syncOfflineData = useCallback(async () => {
    if (typeof window === 'undefined' || !firestore || isSyncing) return;

    try {
      const attendanceQueue: OfflineAttendanceBatch[] = JSON.parse(localStorage.getItem(ATTENDANCE_QUEUE_KEY) || '[]');
      const gradesQueue: OfflineGradeBatch[] = JSON.parse(localStorage.getItem(GRADES_QUEUE_KEY) || '[]');

      const totalItems = attendanceQueue.length + gradesQueue.length;
      if (totalItems === 0) return;

      setIsSyncing(true);
      console.log(`Starting offline sync for ${totalItems} batch items...`);

      // 1. Sync Attendance Batches
      if (attendanceQueue.length > 0) {
        const remainingAttendance: OfflineAttendanceBatch[] = [];

        for (const batchItem of attendanceQueue) {
          try {
            const batch = writeBatch(firestore);
            const attDate = schoolDayFromDateStr(batchItem.dateStr);
            if (!attDate) {
              console.warn('Skipping malformed offline attendance dateStr:', batchItem.dateStr);
              continue;
            }

            for (const rec of batchItem.records) {
              const deterministicId = `att-${batchItem.schoolId}-${batchItem.classId}-${rec.studentId}-${batchItem.dateStr}`;
              const newRef = doc(firestore, 'attendance', deterministicId);
              batch.set(newRef, {
                schoolId: batchItem.schoolId,
                classId: batchItem.classId,
                studentId: rec.studentId,
                studentName: rec.studentName || 'Student',
                status: rec.status,
                notes: rec.notes || '',
                date: Timestamp.fromDate(attDate),
                dateStr: batchItem.dateStr,
                syncedFromOffline: true,
                updatedAt: Timestamp.fromMillis(batchItem.timestamp),
                createdAt: Timestamp.now()
              }, { merge: true });
            }
            await batch.commit();
            // BILL-29: an offline register is charged when it is replayed, exactly as the register page charges an
            // online save (idempotent; never fails the sync). Before, replayed registers were never charged.
            try {
              const classStudents = await getDocs(query(collection(firestore, 'students'),
                where('schoolId', '==', batchItem.schoolId), where('classId', '==', batchItem.classId)));
              const charge = await chargeSavedRegister(firestore, batchItem.schoolId, batchItem.dateStr,
                batchItem.records.map(r => ({ studentId: r.studentId, status: r.status })),
                classStudents.docs.map(d => ({ id: d.id, ...(d.data() as any), uid: (d.data() as any).uid || d.id })));
              if (charge.error || charge.unknownStudents > 0) {
                toast({
                  title: 'Register synced; charges pending',
                  description: `The register for ${batchItem.dateStr} is saved, but some canteen/transport charges could not be recorded from this device. The accounts office will complete them (Missing Bill Detector).`,
                });
              }
            } catch (chargeErr) {
              console.warn('Offline register saved; charging left to reconciliation:', chargeErr);
              toast({
                title: 'Register synced; charges pending',
                description: `The register for ${batchItem.dateStr} is saved, but its canteen/transport charges could not be recorded from this device. The accounts office will complete them (Missing Bill Detector).`,
              });
            }
          } catch (err: any) {
            console.error('Failed to sync attendance batch:', batchItem, err);
            if (err?.code === 'permission-denied') {
              // Refused by the rules (e.g. the date is not a school day): retrying cannot succeed. Keep it aside
              // (never silently dropped) so an administrator can record it as an authorised correction.
              try {
                const rejected = JSON.parse(localStorage.getItem(ATTENDANCE_REJECTED_KEY) || '[]');
                rejected.push({ ...batchItem, rejectedAt: Date.now(), reason: 'permission-denied' });
                localStorage.setItem(ATTENDANCE_REJECTED_KEY, JSON.stringify(rejected));
              } catch {}
              toast({
                variant: 'destructive',
                title: 'Offline register not saved',
                description: `The register for ${batchItem.dateStr} was refused (the date may not be a school day). It is kept on this device; ask an administrator.`,
              });
            } else {
              remainingAttendance.push(batchItem);
            }
          }
        }
        localStorage.setItem(ATTENDANCE_QUEUE_KEY, JSON.stringify(remainingAttendance));
      }

      // 2. Sync Grade Batches (ACAD-08: enforce shared validateAssessmentInput contract)
      if (gradesQueue.length > 0) {
        const remainingGrades: OfflineGradeBatch[] = [];

        for (const batchItem of gradesQueue) {
          try {
            const batch = writeBatch(firestore);
            let validInBatch = 0;
            const rejectedInBatch: Array<{ studentId: string; errors: string[] }> = [];

            for (const g of batchItem.grades) {
              const chk = validateAssessmentInput({
                schoolId: batchItem.schoolId,
                studentId: g.studentId,
                classId: batchItem.classId,
                subjectId: batchItem.subjectId,
                academicYear: (batchItem as any).academicYear || 'Current',
                term: (batchItem as any).term || 'Current',
                assessmentType: (batchItem as any).assessmentType || 'Class Exercise (CA)',
                assessmentName: batchItem.assessmentName,
                score: g.score,
                maxScore: batchItem.maxScore,
                status: (g as any).status || 'recorded',
              }, { expectedSchoolId: batchItem.schoolId });

              if (!chk.valid) {
                rejectedInBatch.push({ studentId: g.studentId, errors: chk.errors });
                continue;
              }

              const newRef = doc(collection(firestore, 'grades'));
              batch.set(newRef, {
                schoolId: batchItem.schoolId,
                classId: batchItem.classId,
                subjectId: batchItem.subjectId,
                assessmentName: batchItem.assessmentName,
                maxScore: chk.normalizedMaxScore,
                studentId: g.studentId,
                score: chk.normalizedScore,
                status: chk.normalizedStatus,
                remarks: g.remarks || '',
                syncedFromOffline: true,
                createdAt: Timestamp.now()
              });
              validInBatch++;
            }

            if (rejectedInBatch.length > 0) {
              try {
                const prevRejected = JSON.parse(localStorage.getItem(GRADES_REJECTED_KEY) || '[]');
                prevRejected.push({ ...batchItem, rejectedAt: Date.now(), rejectedInBatch });
                localStorage.setItem(GRADES_REJECTED_KEY, JSON.stringify(prevRejected));
              } catch {}
              toast({
                variant: 'destructive',
                title: 'Invalid Offline Grades Quarantined',
                description: `${rejectedInBatch.length} invalid offline grade entry(s) failed validation and were not uploaded.`,
              });
            }

            if (validInBatch > 0) {
              await batch.commit();
            }
          } catch (err) {
            console.error('Failed to sync grade batch:', batchItem, err);
            remainingGrades.push(batchItem);
          }
        }
        localStorage.setItem(GRADES_QUEUE_KEY, JSON.stringify(remainingGrades));
      }

      updatePendingCount();
      toast({
        title: 'Offline Sync Complete 🔄',
        description: `Successfully uploaded ${totalItems} offline attendance/grade entries to database.`,
      });
    } catch (e) {
      console.error('Error during offline sync process:', e);
    } finally {
      setIsSyncing(false);
    }
  }, [firestore, isSyncing, toast, updatePendingCount]);

  // Network Online/Offline Listeners
  useEffect(() => {
    if (typeof window === 'undefined') return;

    setIsOnline(navigator.onLine);
    updatePendingCount();

    const handleOnline = () => {
      setIsOnline(true);
      toast({
        title: 'Internet Reconnected 🌐',
        description: 'Connection restored. Checking for offline items to sync...',
      });
      syncOfflineData();
    };

    const handleOffline = () => {
      setIsOnline(false);
      toast({
        variant: 'destructive',
        title: 'Offline Mode Active 📡',
        description: 'Internet connection lost. You can continue marking attendance and grades; changes will save locally.',
      });
    };

    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);

    // Initial sync check if online
    if (navigator.onLine) {
      syncOfflineData();
    }

    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, [syncOfflineData, toast, updatePendingCount]);

  return {
    isOnline,
    isSyncing,
    pendingCount,
    saveOfflineAttendance,
    saveOfflineGrade,
    syncOfflineData
  };
}
