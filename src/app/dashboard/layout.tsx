'use client';

import { effectivePaidUntil, GRACE_DAYS } from '@/lib/subscription';
import React, { useEffect, useState } from 'react';
import { useRouter, usePathname } from 'next/navigation';
import Header from '@/components/navigation/header';
import { useUser, useFirestore } from '@/firebase';
import { Loader2, ShieldAlert } from 'lucide-react';
import AppSidebar from '@/components/navigation/sidebar';
import SchoolSetupWizard from '@/components/onboarding/SchoolSetupWizard';
import TrialBanner from '@/components/TrialBanner';
import { useCurrentSchool } from '@/hooks/use-current-school';
import { doc, getDoc, collection, query, where, getDocs } from 'firebase/firestore';
import { useRole } from '@/context/role-context';
import ForcePasswordChange from '@/components/auth/ForcePasswordChange';
import { AiChat } from '@/components/ai-chat';
import { PushNotificationManager } from '@/components/PushNotificationManager';
import { Button } from '@/components/ui/button';
import Link from 'next/link';

import { OfflineSyncBanner } from '@/components/navigation/offline-sync-banner';
import { getLinkedFinanceAction } from '@/app/actions/parent-finance';
import { QuickGuideProvider } from '@/components/quick-guides';

function DashboardLayoutContent({ children }: { children: React.ReactNode }) {
  const { user, isUserLoading } = useUser();
  const { role, profile, loading: isRoleLoading } = useRole();
  const firestore = useFirestore();
  const { schoolId, loading: isSchoolLoading } = useCurrentSchool();
  const router = useRouter();
  const pathname = usePathname();
  
  const [isLocked, setIsLocked] = useState(false);
  const [studentDebtLocked, setStudentDebtLocked] = useState(false);
  const [activeBrandColor, setActiveBrandColor] = useState<string | null>(null);
  const [activeSecondaryColor, setActiveSecondaryColor] = useState<string | null>(null);

  useEffect(() => {
    async function checkSecurityAndStatus() {
      if (!user || !firestore || !schoolId || !profile) return;
      
      try {
        const schoolDoc = await getDoc(doc(firestore, 'schools', schoolId));
        if (schoolDoc.exists()) {
          const data = schoolDoc.data();
          if (data.brandColor) setActiveBrandColor(data.brandColor);
          if (data.secondaryColor) setActiveSecondaryColor(data.secondaryColor);

          if (user.email === 'jamesgambrah@gmail.com') return;
          if (profile.role === 'Parent') return;

          // 1. Subscription Check
          if (data.plan === 'Trial' && data.trialEndsAt) {
            const expiryDate = data.trialEndsAt.toDate();
            const now = new Date();
            if (now > expiryDate) {
              setIsLocked(true);
              if (!pathname.includes('/dashboard/subscription')) {
                router.replace('/dashboard/subscription');
              }
            } else {
              setIsLocked(false);
            }
          } else if (data.plan === 'Premium' && effectivePaidUntil(data)) {
            // Paid subscription: locks 7 days after the paid period ends (schools upgraded before paidUntil
            // existed have none and are not affected).
            const graceEnd = effectivePaidUntil(data)!.getTime() + GRACE_DAYS * 24 * 60 * 60 * 1000;
            if (Date.now() > graceEnd) {
              setIsLocked(true);
              if (!pathname.includes('/dashboard/subscription')) {
                router.replace('/dashboard/subscription');
              }
            } else {
              setIsLocked(false);
            }
          } else {
            setIsLocked(false);
          }

          // 2. Student Debt Lockout Check
          if (role === 'Student' && data.autoLockStudents === true) {
              const billsQ = query(
                  collection(firestore, 'financialRecords'), 
                  where('schoolId', '==', schoolId), 
                  where('studentId', '==', user.uid),
                  where('status', 'in', ['Unpaid', 'Overdue'])
              );
              const billsSnap = await getDocs(billsQ);
              let myDebt = 0;
              const counted = new Set<string>();
              billsSnap.docs.forEach(d => {
                  const bill = d.data();
                  counted.add(d.id);
                  myDebt += (bill.billedAmount - (bill.amountPaid || 0) - (bill.waiverAmount || 0));
              });
              // Bills under the student's other identifiers, verified on the server (BILL-17): each counted once.
              try {
                  const res = await getLinkedFinanceAction(await user.getIdToken());
                  if (res.ok) {
                      Object.values(res.data.records).flat().forEach((bill: any) => {
                          if (counted.has(bill.id) || bill.isArchived === true || !['Unpaid', 'Overdue'].includes(bill.status)) return;
                          counted.add(bill.id);
                          myDebt += (Number(bill.billedAmount) || 0) - (Number(bill.amountPaid) || 0) - (Number(bill.waiverAmount) || 0);
                      });
                  }
              } catch { /* the uid-keyed total above still applies */ }

              const threshold = Number(data.debtorLockThreshold) || 0;
              if (myDebt > threshold) {
                  setStudentDebtLocked(true);
              } else {
                  setStudentDebtLocked(false);
              }
          }
        }
      } catch (error) {
        console.error('Security status check failed:', error);
      }
    }

    if (!isSchoolLoading && !isUserLoading && !isRoleLoading) {
      checkSecurityAndStatus();
    }
  }, [user, firestore, schoolId, isSchoolLoading, isUserLoading, isRoleLoading, profile, role, pathname, router]);

  useEffect(() => {
    if (!isUserLoading && !user) {
      router.replace('/');
    }
  }, [user, isUserLoading, router]);

  if (isUserLoading || isSchoolLoading || isRoleLoading) {
    return (
      <div className="flex h-screen w-screen items-center justify-center bg-slate-50">
        <Loader2 className="h-10 w-10 animate-spin text-blue-600" />
      </div>
    );
  }

  if (!user) {
    return null;
  }

  // Path protection logic
  const isRestrictedStudentRoute = pathname.includes('/dashboard/assignments') || 
                                   pathname.includes('/dashboard/assessments') || 
                                   pathname.includes('/dashboard/my-reports');

  // Mandatory Password Change Check
  const needsPasswordChange = profile?.requirePasswordChange === true;

  // Determine collection name for push tokens
  let collectionName = 'staff';
  if (role === 'Student' || profile?.role === 'Student' || user?.email?.toLowerCase().includes('-student.')) {
    collectionName = 'students';
  } else if (role === 'Parent' || profile?.role === 'Parent' || user?.email?.toLowerCase().includes('-parent.')) {
    collectionName = 'parents';
  }

  return (
    <div className="flex h-screen overflow-hidden bg-gradient-to-br from-indigo-50 via-white to-purple-50 text-slate-800">
      {activeBrandColor && (
        <style>{`
          :root {
            --school-brand-color: ${activeBrandColor};
            --school-secondary-color: ${activeSecondaryColor || activeBrandColor};
          }
          .bg-brand-primary {
            background-color: ${activeBrandColor} !important;
          }
          .border-brand-primary {
            border-color: ${activeBrandColor} !important;
          }
          .text-brand-primary {
            color: ${activeBrandColor} !important;
          }
        `}</style>
      )}
      <AppSidebar />
      <div className="flex flex-1 flex-col overflow-hidden md:ml-64 relative min-w-0 w-full max-w-full">
        <OfflineSyncBanner />
        <TrialBanner />
        <Header />
        <main className="relative flex-1 overflow-y-auto overflow-x-hidden scroll-smooth w-full max-w-full">
          {/* DECORATIVE BACKGROUND GLOWS */}
          <div className="absolute top-[-10%] left-[-10%] w-96 h-96 bg-blue-400/10 rounded-full blur-3xl pointer-events-none"></div>
          <div className="absolute bottom-[-10%] right-[-10%] w-96 h-96 bg-purple-400/10 rounded-full blur-3xl pointer-events-none"></div>

          <div className="p-4 md:p-8 relative z-10 w-full max-w-full overflow-x-hidden">
            <div className="pb-24">
              {/* STUDENT DEBT LOCKOVER */}
              {role === 'Student' && studentDebtLocked && isRestrictedStudentRoute ? (
                <div className="flex flex-col items-center justify-center min-h-[60vh] p-4 text-center animate-in zoom-in">
                  <div className="bg-orange-100 p-6 rounded-full mb-6">
                    <ShieldAlert className="h-16 w-16 text-orange-600" />
                  </div>
                  <h1 className="text-3xl font-black text-slate-800 mb-2 uppercase">Access Restricted</h1>
                  <p className="text-lg text-slate-600 max-w-md mb-8 font-medium">
                    This section is currently unavailable. Please ask your parents or guardians to check their Parent Portal for important updates regarding your account.
                  </p>
                  <Button asChild className="h-14 px-10 bg-orange-600 hover:bg-orange-700 text-white font-bold rounded-2xl shadow-xl transition-all active:scale-95">
                    <Link href="/dashboard">Return to Dashboard</Link>
                  </Button>
                </div>
              ) : (
                children
              )}
            </div>
          </div>
          
          {/* Overlay for expired trial */}
          {isLocked && !pathname.includes('/dashboard/subscription') && (
            <div key="access-locked-overlay" className="absolute inset-0 z-50 flex items-center justify-center bg-white/90 backdrop-blur-sm">
              <div className="p-8 text-center max-w-md">
                <h2 className="mb-2 text-3xl font-bold text-red-600">Access Locked</h2>
                <p className="mb-6 text-slate-600">
                  Your free trial has ended. Please upgrade your plan to continue accessing
                  your school data.
                </p>
                <Loader2 className="mx-auto h-8 w-8 animate-spin text-red-500" />
                <p className="mt-2 text-xs text-muted-foreground">Redirecting to payment...</p>
              </div>
            </div>
          )}

          {/* Mandatory Password Change Overlay */}
          {needsPasswordChange && (
            <ForcePasswordChange user={user} profile={profile} />
          )}
        </main>
      </div>
      <AiChat />
      {!isRoleLoading && <PushNotificationManager collectionName={collectionName} />}
      <SchoolSetupWizard />
    </div>
  );
}


export default function DashboardLayout({ children }: { children: React.ReactNode }) {
  return (
    <QuickGuideProvider>
      <DashboardLayoutContent>{children}</DashboardLayoutContent>
    </QuickGuideProvider>
  );
}