'use client';

import { useState, useEffect } from 'react';
import { useFirestore, useDoc, useMemoFirebase, useUser } from '@/firebase';
import { doc, setDoc, serverTimestamp, Timestamp, increment } from 'firebase/firestore';
import { getStorage, ref, uploadBytes, getDownloadURL } from 'firebase/storage';
import { useRole } from '@/context/role-context';
import { useCurrentSchool } from '@/hooks/use-current-school';
import { logAuditEvent } from '@/lib/audit';
import { getSchoolSecretStatusAction, saveSchoolSecretsAction, type SecretStatus } from '@/app/actions/school-secrets';
import { getSchoolSMSBalanceAction } from '@/app/actions/sms';
import type { SMSBalanceResult } from '@/lib/sms-balance';
import { cleanSignatureDataUrl } from '@/lib/signature-cleanup';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Button } from '@/components/ui/button';
import { Textarea } from '@/components/ui/textarea';
import { Checkbox } from '@/components/ui/checkbox';
import { Switch } from '@/components/ui/switch';
import { 
  Building2, Save, Loader2, Phone, Mail, Globe, 
  Upload, CheckCircle2, AlertCircle, GraduationCap,
  CalendarDays, CalendarIcon, ArrowRightCircle, PenTool, X,
  Facebook, Instagram, Linkedin, Shield, Palette, Lock, Eraser,
  MessageSquare,
  MessageCircle,
  CreditCard,
  DollarSign,
  MapPin,
  Clock,
  Trash2,
  Layers,
  ShoppingBag,
  RefreshCw
} from 'lucide-react';
import { Separator } from '@/components/ui/separator';
import { cn, DEFAULT_GRADING_SYSTEM, type GradeBracket } from '@/lib/utils';
import { format, parseISO } from 'date-fns';
import { MOCK_ACADEMIC_YEARS, MOCK_TERMS } from '@/lib/data';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Calendar } from '@/components/ui/calendar';
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

export default function SchoolProfilePage() {
  const firestore = useFirestore();
  const { user } = useUser();
  const { role, profile: userProfile } = useRole();
  const { schoolId, loading: isSchoolLoading } = useCurrentSchool();
  const { toast } = useToast();
  
  const [isSaving, setIsSaving] = useState(false);
  const [isUploadingLogo, setIsUploadingLogo] = useState(false);

  const schoolRef = useMemoFirebase(
    () => (firestore && schoolId ? doc(firestore, 'schools', schoolId) : null),
    [firestore, schoolId]
  );
  
  const { data: profile, isLoading } = useDoc(schoolRef);

  const [name, setName] = useState('');
  const [motto, setMotto] = useState('');
  const [address, setAddress] = useState('');
  
  const [customDomain, setCustomDomain] = useState('');
  const [slug, setSlug] = useState('');
  
  const isSuperAdmin = user?.email === 'jamesgambrah@gmail.com' || user?.uid === 'L4oE5XWweKRYrhtIXn6hB8IDHBC2';
  const [phone, setPhone] = useState('');
  const [whatsappNumber, setWhatsappNumber] = useState('');
  const [email, setEmail] = useState('');
  const [website, setWebsite] = useState('');
  const [logoUrl, setLogoUrl] = useState('');
  const [brandColor, setBrandColor] = useState('#2563eb');
  const [secondaryColor, setSecondaryColor] = useState('');
  // Printed on Term Bills (how to pay, notes, accounts contact).
  const [headmasterName, setHeadmasterName] = useState<string>('');
  const [headmasterSignature, setHeadmasterSignature] = useState<string>('');
  const [allowAdminFinanceAccess, setAllowAdminFinanceAccess] = useState(true);
  const [allowAdminBillingToggles, setAllowAdminBillingToggles] = useState(false);
  const [autoLockDebtors, setAutoLockDebtors] = useState(false);
  const [autoLockStudents, setAutoLockStudents] = useState(false);
  const [debtorLockThreshold, setDebtorLockThreshold] = useState(0);
  const [highArrearsThreshold, setHighArrearsThreshold] = useState<number>(10000);
  const [reportCardPositionMode, setReportCardPositionMode] = useState<'both' | 'subject_only' | 'none'>('both');
  const [gradingSystem, setGradingSystem] = useState<GradeBracket[]>([]);
  const [customCostCenters, setCustomCostCenters] = useState<{ id: string, name: string }[]>([]);

  const addCostCenter = () => {
    setCustomCostCenters(prev => [...prev, { id: '', name: '' }]);
  };

  const updateCostCenter = (index: number, field: 'id' | 'name', value: string) => {
    setCustomCostCenters(prev => {
      const updated = [...prev];
      updated[index] = { ...updated[index], [field]: value };
      if (field === 'id') {
        updated[index].id = value.replace(/[^a-zA-Z0-9]/g, '');
      }
      return updated;
    });
  };

  const deleteCostCenter = (index: number) => {
    setCustomCostCenters(prev => prev.filter((_, i) => i !== index));
  };

  // Geofencing States
  const [schoolLat, setSchoolLat] = useState<number | ''>('');
  const [schoolLng, setSchoolLng] = useState<number | ''>('');
  const [allowedRadius, setAllowedRadius] = useState<number>(200);

  // Time Tracking States
  const [schoolStartTime, setSchoolStartTime] = useState('07:30');
  const [schoolCloseTime, setSchoolCloseTime] = useState('15:00');
  const [trackStaffOnWeekends, setTrackStaffOnWeekends] = useState(false);
  const [vacationMode, setVacationMode] = useState(false);

  // WhatsApp Automation States
  const [waInstanceId, setWaInstanceId] = useState('');
  const [waToken, setWaToken] = useState('');
  const [enableWhatsApp, setEnableWhatsApp] = useState(false);

  // SMS Automation States
  const [enableSms, setEnableSms] = useState(false);
  // Payment-receipt SMS preferences (on unless the school switches them off).
  const [smsOnCanteen, setSmsOnCanteen] = useState(true);
  const [smsOnTransport, setSmsOnTransport] = useState(true);
  const [smsProvider, setSmsProvider] = useState<'arkesel' | 'hubtel'>('arkesel');
  const [smsApiKey, setSmsApiKey] = useState('');
  const [smsSenderId, setSmsSenderId] = useState('');

  // Fee Collection States (BYOG)
  const [paystackPubKey, setPaystackPubKey] = useState('');
  const [paystackSecKey, setPaystackSecKey] = useState('');
  const [paystackFeePolicy, setPaystackFeePolicy] = useState<'school_borne' | 'parent_borne'>('school_borne');
  const [paystackFeeRatePercent, setPaystackFeeRatePercent] = useState<number>(1.95);
  const [paystackAlreadyChargesCustomer, setPaystackAlreadyChargesCustomer] = useState(false);
  const [paystackSettlementDelayDays, setPaystackSettlementDelayDays] = useState<number>(1);
  const [paystackPayoutThresholdGhs, setPaystackPayoutThresholdGhs] = useState<number>(0);
  const [paystackAutoSmsReceipt, setPaystackAutoSmsReceipt] = useState(false);
  const [enableAccountantMoMo, setEnableAccountantMoMo] = useState(false);
  // Masked status of keys held in the server-only store, e.g. { smsApiKey: '••••1a2b' }.
  const [secretStatus, setSecretStatus] = useState<SecretStatus | null>(null);
  // Explicit opt-in per secret field so browser password managers can never silently autofill & overwrite saved API keys.
  const [editingSecrets, setEditingSecrets] = useState<Partial<Record<keyof SecretStatus, boolean>>>({});
  const [smsBalance, setSmsBalance] = useState<SMSBalanceResult | null>(null);
  const [isCheckingSmsBalance, setIsCheckingSmsBalance] = useState(false);

  const handleCheckSmsBalance = async () => {
    if (!user || !schoolId) return;
    setIsCheckingSmsBalance(true);
    try {
      const idToken = await user.getIdToken();
      const res = await getSchoolSMSBalanceAction(schoolId, idToken);
      setSmsBalance(res);
    } catch (err: any) {
      setSmsBalance({ success: false, error: err?.message || 'Unable to check SMS balance.' });
    } finally {
      setIsCheckingSmsBalance(false);
    }
  };
  const [enablePaystack, setEnablePaystack] = useState(false);
  const [enableTransflow, setEnableTransflow] = useState(false);
  const [shopTillMode, setShopTillMode] = useState<'cashier' | 'main' | 'disabled'>('cashier');
  
  // Social Links
  const [facebookUrl, setFacebookUrl] = useState('');
  const [instagramUrl, setInstagramUrl] = useState('');
  const [linkedinUrl, setLinkedinUrl] = useState('');

  const [caWeight, setCaWeight] = useState<number>(30);
  const [examWeight, setExamWeight] = useState<number>(70);
  
  const [termStartDate, setTermStartDate] = useState<Date | undefined>(undefined);
  const [termEndDate, setTermEndDate] = useState<Date | undefined>(undefined);
  const [nextTermDate, setNextTermDate] = useState<Date | undefined>(undefined);

  const [academicYear, setAcademicYear] = useState('2024-2025');
  const [term, setTerm] = useState('First Term');

  const updateGradingBracket = (index: number, field: keyof GradeBracket, value: any) => {
      const updated = [...gradingSystem];
      if (field === 'minScore' || field === 'maxScore') {
          updated[index] = { ...updated[index], [field]: Number(value) || 0 };
      } else {
          updated[index] = { ...updated[index], [field]: value };
      }
      setGradingSystem(updated);
  };

  const addGradingBracket = () => {
      setGradingSystem([...gradingSystem, { minScore: 0, maxScore: 0, grade: '', remark: '' }]);
  };

  const deleteGradingBracket = (index: number) => {
      const updated = gradingSystem.filter((_, i) => i !== index);
      setGradingSystem(updated);
  };

  const resetGradingSystem = () => {
      setGradingSystem(DEFAULT_GRADING_SYSTEM);
  };

  useEffect(() => {
    if (profile) {
        setName(profile.name || '');
        setMotto(profile.motto || '');
        setAddress(profile.address || '');
        setCustomDomain(profile.customDomain || '');
        setSlug(profile.slug || '');
        setPhone(profile.phone || '');
        setWhatsappNumber(profile.whatsappNumber || '');
        setEmail(profile.email || '');
        setWebsite(profile.website || '');
        setLogoUrl(profile.logoUrl || '');
        setBrandColor(profile.brandColor || '#2563eb');
        setSecondaryColor(profile.secondaryColor || '');
        setHeadmasterName(profile.headmasterName || '');
        setHeadmasterSignature(profile.headmasterSignature || profile.headmasterSignatureUrl || '');
        setFacebookUrl(profile.facebookUrl || '');
        setInstagramUrl(profile.instagramUrl || '');
        setLinkedinUrl(profile.linkedinUrl || '');
        setCaWeight(profile.caWeight ?? 30);
        setExamWeight(profile.examWeight ?? 70);
        setAllowAdminFinanceAccess(profile.allowAdminFinanceAccess !== false);
        setAllowAdminBillingToggles(profile.allowAdminBillingToggles === true);
        setAutoLockDebtors(profile.autoLockDebtors === true);
        setAutoLockStudents(profile.autoLockStudents === true);
        setDebtorLockThreshold(Number(profile.debtorLockThreshold) || 0);
        setHighArrearsThreshold(Number(profile.highArrearsThreshold) || 10000);

        setSchoolLat(profile.schoolLat ?? '');
        setSchoolLng(profile.schoolLng ?? '');
        setAllowedRadius(profile.allowedRadius ?? 200);

        setSchoolStartTime(profile.schoolStartTime || '07:30');
        setSchoolCloseTime(profile.schoolCloseTime || '15:00');
        setTrackStaffOnWeekends(profile.trackStaffOnWeekends === true);
        setVacationMode(profile.vacationMode === true);

        // Keys are never loaded into the browser; only their saved status (see secretStatus below).
        setEnableWhatsApp(profile.enableWhatsApp === true);

        setEnableSms(profile.enableSms === true);
        setSmsOnCanteen(profile.smsOnCanteenPayments !== false);
        setSmsOnTransport(profile.smsOnTransportPayments !== false);
        setSmsProvider(profile.smsProvider || 'arkesel');
        setSmsSenderId(profile.smsSenderId || '');

        setPaystackPubKey(profile.paystackPubKey || '');
        setEnablePaystack(profile.enablePaystack === true);
        setPaystackFeePolicy(profile.paystackFeePolicy === 'parent_borne' ? 'parent_borne' : 'school_borne');
        setPaystackFeeRatePercent(typeof profile.paystackFeeRatePercent === 'number' ? profile.paystackFeeRatePercent : 1.95);
        setPaystackAlreadyChargesCustomer(profile.paystackAlreadyChargesCustomer === true);
        setPaystackSettlementDelayDays(typeof profile.paystackSettlementDelayDays === 'number' ? profile.paystackSettlementDelayDays : 1);
        setPaystackPayoutThresholdGhs(typeof profile.paystackPayoutThresholdGhs === 'number' ? profile.paystackPayoutThresholdGhs : 0);
        setPaystackAutoSmsReceipt(profile.paystackAutoSmsReceipt === true);
        setEnableAccountantMoMo(profile.enableAccountantMoMo === true);
        setEnableTransflow(profile.enableTransflow === true);
        setShopTillMode(profile.shopTillMode || 'cashier');
        
        const parseSafeLocalDate = (val: any): Date | undefined => {
            if (!val) return undefined;
            if (typeof val === 'string') {
                const parts = val.split('-');
                if (parts.length === 3) {
                    const y = parseInt(parts[0], 10);
                    const m = parseInt(parts[1], 10) - 1;
                    const d = parseInt(parts[2], 10);
                    if (!isNaN(y) && !isNaN(m) && !isNaN(d)) {
                        return new Date(y, m, d, 12, 0, 0);
                    }
                }
                return parseISO(val);
            }
            if (typeof val.toDate === 'function') {
                const d = val.toDate();
                return new Date(d.getFullYear(), d.getMonth(), d.getDate(), 12, 0, 0);
            }
            return undefined;
        };

        if (profile.termStartDate) {
            setTermStartDate(parseSafeLocalDate(profile.termStartDate));
        }
        if (profile.termEndDate) {
            setTermEndDate(parseSafeLocalDate(profile.termEndDate));
        }
        if (profile.nextTermDate) {
            setNextTermDate(parseSafeLocalDate(profile.nextTermDate));
        }
        setReportCardPositionMode(profile.reportCardPositionMode || 'both');
        const normalizeTermStr = (val: any): string => {
            if (!val || typeof val !== 'string') return 'Third Term';
            const clean = val.trim().toLowerCase();
            if (clean.includes('1') || clean.includes('first')) return 'First Term';
            if (clean.includes('2') || clean.includes('second')) return 'Second Term';
            if (clean.includes('3') || clean.includes('third')) return 'Third Term';
            return 'Third Term';
        };

        const normalizeYearStr = (val: any): string => {
            if (!val || typeof val !== 'string') return '2025-2026';
            return val.trim().replace('/', '-');
        };

        const rawYear = profile.academicYear || profile.activeAcademicYear || '2025-2026';
        const rawTerm = profile.term || profile.activeTerm || profile.currentTerm || 'Third Term';

        setAcademicYear(normalizeYearStr(rawYear));
        setTerm(normalizeTermStr(rawTerm));
    }
  }, [profile]);

  const canManage = role === 'Director' || user?.email === 'jamesgambrah@gmail.com';

  useEffect(() => {
    let active = true;
    if (!user || !schoolId || !canManage) return;
    user.getIdToken()
      .then(token => getSchoolSecretStatusAction(token, schoolId))
      .then(res => { if (active && res.ok) setSecretStatus(res.status); })
      .catch(() => undefined);
    return () => { active = false; };
  }, [user, schoolId, canManage]);

  const savedHint = (field: keyof SecretStatus, fallback: string) =>
    secretStatus?.[field] ? `Saved ${secretStatus[field]} (leave blank to keep, type to replace)` : fallback;

  const handleLogoUpload = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file || !schoolId) return;

    if (file.size > 2 * 1024 * 1024) {
      toast({ variant: 'destructive', title: "File Too Large", description: "Logo must be smaller than 2MB." });
      return;
    }

    setIsUploadingLogo(true);
    try {
      const storage = getStorage();
      const storageRef = ref(storage, `schools/${schoolId}/assets/logo`);
      const snapshot = await uploadBytes(storageRef, file);
      const url = await getDownloadURL(snapshot.ref);
      setLogoUrl(url);
      toast({ title: "Logo Uploaded", description: "Preview updated. Remember to save changes." });
    } catch (error: any) {
      console.error(`logo upload error:`, error);
      toast({ variant: 'destructive', title: "Upload Failed", description: "Could not save logo." });
    } finally {
      setIsUploadingLogo(false);
    }
  };

  const handleSignatureUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    if (!file.type.startsWith('image/')) {
        toast({ variant: 'destructive', title: 'Invalid file', description: 'Please upload a PNG, JPG, or WebP signature image.' });
        return;
    }

    if (file.size > 5 * 1024 * 1024) {
        toast({ variant: 'destructive', title: 'File too large', description: 'Please choose an image under 5MB.' });
        return;
    }

    const reader = new FileReader();
    reader.onloadend = async () => {
        const rawDataUrl = reader.result as string;
        try {
            const cleaned = await cleanSignatureDataUrl(rawDataUrl);
            setHeadmasterSignature(cleaned);
            toast({ title: 'Signature Cleaned & Ready', description: 'Paper background removed automatically. Click "Save Changes" to apply.' });
        } catch {
            setHeadmasterSignature(rawDataUrl);
            toast({ title: 'Signature Ready', description: 'Click "Save Changes" at the bottom to apply this signature to report cards.' });
        }
    };
    reader.readAsDataURL(file);
    e.target.value = '';
  };

  const handleCleanExistingSignature = async () => {
    if (!headmasterSignature) return;
    try {
      const cleaned = await cleanSignatureDataUrl(headmasterSignature);
      setHeadmasterSignature(cleaned);
      toast({ title: 'Background Removed', description: 'Paper background stripped to clean transparent ink. Click "Save Changes" to apply.' });
    } catch {
      toast({ variant: 'destructive', title: 'Could not clean image', description: 'Try re-uploading the signature image to strip the paper background.' });
    }
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!firestore || !schoolId) return;

    if (caWeight + examWeight !== 100) {
        toast({ variant: 'destructive', title: "Weighting Error", description: "The sum of CA and Exam weights must equal 100%." });
        return;
    }

    setIsSaving(true);
    try {
        const cleanedGrading = gradingSystem
            .filter((b) => b.grade && b.grade.trim() !== '')
            .sort((a, b) => b.minScore - a.minScore);
        setGradingSystem(cleanedGrading);

        const brandingData = {
            name, motto, address, phone, whatsappNumber, email, website, logoUrl, brandColor,
            secondaryColor,
            // Term Bill payment details are edited in Finance Settings → Billing Contact (server API, audited);
            // they are no longer written from here so this form can never restore stale values (AUD-FIN-05).
            headmasterName: headmasterName.trim(),
            headmasterSignature,
            headmasterSignatureUrl: headmasterSignature,
            customDomain: customDomain.trim(),
            slug: slug.trim().toLowerCase().replace(/[^a-z0-9-]/g, ''),
            facebookUrl,
            instagramUrl,
            linkedinUrl,
            termStartDate: termStartDate ? format(termStartDate, 'yyyy-MM-dd') : null,
            termEndDate: termEndDate ? format(termEndDate, 'yyyy-MM-dd') : null,
            nextTermDate: nextTermDate ? format(nextTermDate, 'yyyy-MM-dd') : null,
            academicYear,
            term,
            activeTerm: term,
            currentTerm: term,
            activeAcademicYear: academicYear,
            allowAdminFinanceAccess,
            allowAdminBillingToggles,
            autoLockDebtors,
            autoLockStudents,
            debtorLockThreshold: Number(debtorLockThreshold),
            highArrearsThreshold: Number(highArrearsThreshold),
            schoolLat: schoolLat !== '' ? Number(schoolLat) : null,
            schoolLng: schoolLng !== '' ? Number(schoolLng) : null,
            allowedRadius: Number(allowedRadius),
            schoolStartTime,
            schoolCloseTime,
            trackStaffOnWeekends,
            vacationMode,
            enableWhatsApp,
            enableSms,
            smsOnCanteenPayments: smsOnCanteen,
            smsOnTransportPayments: smsOnTransport,
            smsProvider,
            smsSenderId,
            paystackPubKey,
            enablePaystack,
            paystackFeePolicy,
            paystackFeeRatePercent: Number(paystackFeeRatePercent),
            paystackAlreadyChargesCustomer,
            paystackSettlementDelayDays: Math.max(1, Math.round(Number(paystackSettlementDelayDays || 1))),
            paystackPayoutThresholdGhs: Math.max(0, Number(paystackPayoutThresholdGhs || 0)),
            paystackAutoSmsReceipt,
            enableAccountantMoMo,
            enableTransflow,
            shopTillMode,
            reportCardPositionMode,
            gradingSystem: cleanedGrading,
            customCostCenters: customCostCenters.filter(cc => cc.id.trim() !== '' && cc.name.trim() !== ''),
            updatedAt: serverTimestamp()
        };

        await setDoc(doc(firestore, 'schools', schoolId), {
            ...brandingData,
            caWeight, examWeight,
        }, { merge: true });

        // PAY-F01: Paystack charge policy and the Accountant-MoMo pilot switch are written only by the server policy API
        // (Director/Administrator, audited). The rules refuse a browser write of these fields to schoolSettings.
        const SERVER_ONLY_POLICY_KEYS = ['paystackFeePolicy', 'paystackFeeRatePercent', 'paystackAlreadyChargesCustomer', 'paystackSettlementDelayDays', 'paystackPayoutThresholdGhs', 'paystackAutoSmsReceipt', 'enableAccountantMoMo'];
        const settingsData: Record<string, any> = {
            ...brandingData,
            caWeight,
            examWeight,
            // ACAD-18: Bump academicConfigVersion on every academic settings save so active snapshots invalidate cleanly.
            academicConfigVersion: increment(1),
        };
        for (const k of SERVER_ONLY_POLICY_KEYS) delete settingsData[k];
        await setDoc(doc(firestore, 'schoolSettings', schoolId), settingsData, { merge: true });
        
        await logAuditEvent({
            firestore,
            schoolId,
            userName: userProfile ? `${userProfile.firstName || ''} ${userProfile.lastName || ''}`.trim() : (user?.displayName || user?.email || 'Anonymous'),
            action: 'UPDATE_SCHOOL_SETTINGS',
            details: `Updated school settings: name="${name}", caWeight=${caWeight}%, examWeight=${examWeight}%`
        });
        
        // Keys go to the server-only store. This also moves any keys still held in the old (public)
        // locations for this school and removes them from there.
        if (user) {
            const idToken = await user.getIdToken();
            // Server-enforced Director/Administrator Paystack charge policy audit trail
            try {
                const policyRes = await fetch('/api/finance/paystack/policy', {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${idToken}` },
                    body: JSON.stringify({
                        schoolId,
                        paystackFeePolicy,
                        paystackFeeRatePercent: Number(paystackFeeRatePercent),
                        paystackAlreadyChargesCustomer,
                        paystackSettlementDelayDays: Math.max(1, Math.round(Number(paystackSettlementDelayDays || 1))),
                        paystackPayoutThresholdGhs: Math.max(0, Number(paystackPayoutThresholdGhs || 0)),
                        paystackAutoSmsReceipt,
                        enableAccountantMoMo,
                    }),
                });
                if (!policyRes.ok) {
                    const pj = await policyRes.json().catch(() => ({}));
                    toast({ variant: 'destructive', title: 'Paystack settings not saved', description: pj?.error || 'Only the Director or an authorised Administrator can change Paystack charge settings.' });
                }
            } catch {
                toast({ variant: 'destructive', title: 'Paystack settings not saved', description: 'Could not reach the server. Try again.' });
            }
            const secretsPayload = {
                waInstanceId: (!secretStatus?.waInstanceId || editingSecrets.waInstanceId) ? waInstanceId : '',
                waToken: (!secretStatus?.waToken || editingSecrets.waToken) ? waToken : '',
                smsApiKey: (!secretStatus?.smsApiKey || editingSecrets.smsApiKey) ? smsApiKey : '',
                paystackSecKey: (!secretStatus?.paystackSecKey || editingSecrets.paystackSecKey) ? paystackSecKey : '',
            };
            const updatedSmsKey = Boolean(secretsPayload.smsApiKey.trim());
            const res = await saveSchoolSecretsAction(idToken, schoolId, secretsPayload);
            if (res.ok) {
                setSecretStatus(res.status);
                setWaInstanceId(''); setWaToken(''); setSmsApiKey(''); setPaystackSecKey('');
                setEditingSecrets({});
                if (updatedSmsKey) {
                    void handleCheckSmsBalance();
                }
            } else {
                toast({ variant: 'destructive', title: 'Keys not saved', description: res.error });
            }
        }

        toast({ title: "Settings Saved", description: "School profile updated successfully." });
    } catch (error: any) {
        console.error(error);
        toast({ variant: 'destructive', title: "Error", description: "Could not save profile." });
    } finally {
        setIsSaving(false);
    }
  };

  // One-click save for the payment-SMS switches (no need to press the page's Save button).
  const savePaymentSmsPref = async (field: 'smsOnCanteenPayments' | 'smsOnTransportPayments', value: boolean) => {
    const setLocal = field === 'smsOnCanteenPayments' ? setSmsOnCanteen : setSmsOnTransport;
    if (!firestore || !schoolId) return;
    setLocal(value);
    try {
      await setDoc(doc(firestore, 'schools', schoolId), { [field]: value }, { merge: true });
      await setDoc(doc(firestore, 'schoolSettings', schoolId), { [field]: value }, { merge: true });
      toast({ title: value ? 'SMS turned on' : 'SMS turned off', description: `${field === 'smsOnCanteenPayments' ? 'Canteen' : 'Transport'} payment SMS to parents is now ${value ? 'ON' : 'OFF'}.` });
    } catch (err) {
      console.error(err);
      setLocal(!value);
      toast({ variant: 'destructive', title: 'Not saved', description: 'Could not update the SMS preference. Please try again.' });
    }
  };

  if (isLoading || isSchoolLoading) return <div className="flex justify-center p-10"><Loader2 className="animate-spin text-blue-600 h-8 w-8"/></div>;

  if (!canManage) {
      return (
          <div className="p-8 text-center flex flex-col items-center justify-center min-h-[50vh]">
              <h2 className="text-2xl font-bold text-red-600 mb-2">Access Denied</h2>
              <p className="text-slate-600">Only the School Director can modify School Settings and Permissions.</p>
          </div>
      );
  }

  return (
    <div className="max-w-4xl mx-auto p-6 space-y-6 pb-24 text-black">
        <Card className="border-t-4 border-t-blue-600 shadow-md">
            <CardHeader>
                <CardTitle className="flex items-center gap-2 text-xl font-black uppercase tracking-tight">
                    <Building2 className="text-blue-600"/> School Profile Settings
                </CardTitle>
                <CardDescription className="font-medium">Configure official school information for reports and receipts.</CardDescription>
            </CardHeader>
            <CardContent>
                <form onSubmit={handleSave} className="space-y-8">
                    <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                        <div className="space-y-3">
                            <Label className="text-sm font-bold text-slate-700">Official School Logo</Label>
                            <div className="flex flex-col items-center gap-4 p-6 border-2 border-dashed border-slate-200 rounded-[2rem] bg-slate-50/50 transition-colors hover:bg-slate-50 h-full justify-center text-center">
                                <div className="relative h-32 w-32 border-4 border-white rounded-2xl overflow-hidden bg-white shadow-xl flex items-center justify-center shrink-0">
                                    {logoUrl ? <img src={logoUrl} alt="Logo" className="max-h-full max-w-full object-contain"/> : <Building2 className="h-12 w-12 text-slate-200" />}
                                </div>
                                <div>
                                    <input id="logo-upload" type="file" accept="image/*" onChange={handleLogoUpload} disabled={isUploadingLogo} className="hidden"/>
                                    <Button type="button" variant="outline" onClick={() => document.getElementById('logo-upload')?.click()} disabled={isUploadingLogo} className="bg-white border-2 font-bold rounded-xl h-10 px-6">
                                        {isUploadingLogo ? <Loader2 className="animate-spin h-4 w-4"/> : <Upload className="mr-2 h-4 w-4"/>} Upload Logo
                                    </Button>
                                </div>
                            </div>
                        </div>

                        <div className="space-y-4 bg-slate-50/80 p-6 rounded-3xl border border-slate-200">
                            <div className="flex items-center justify-between">
                              <Label className="text-sm font-black text-slate-800 uppercase tracking-tight flex items-center space-x-2">
                                <Palette className="w-4 h-4 text-indigo-600" />
                                <span>1-Click White-Label Theme Customizer</span>
                              </Label>
                              <span className="text-[10px] bg-indigo-100 text-indigo-800 font-mono font-bold px-2.5 py-0.5 rounded-full">
                                Dynamic Branding Active
                              </span>
                            </div>

                            {/* Preset Theme Palettes */}
                            <div className="space-y-2">
                              <Label className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Quick Theme Presets</Label>
                              <div className="grid grid-cols-2 sm:grid-cols-5 gap-2">
                                <button
                                  type="button"
                                  onClick={() => { setBrandColor('#1e3a8a'); setSecondaryColor('#d97706'); }}
                                  className="p-2 bg-white border border-slate-200 rounded-xl text-left hover:border-indigo-500 transition-all cursor-pointer space-y-1"
                                >
                                  <div className="flex space-x-1">
                                    <div className="w-4 h-4 rounded-full bg-[#1e3a8a]" />
                                    <div className="w-4 h-4 rounded-full bg-[#d97706]" />
                                  </div>
                                  <span className="block text-[9px] font-black text-slate-700">Royal Gold</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => { setBrandColor('#065f46'); setSecondaryColor('#10b981'); }}
                                  className="p-2 bg-white border border-slate-200 rounded-xl text-left hover:border-indigo-500 transition-all cursor-pointer space-y-1"
                                >
                                  <div className="flex space-x-1">
                                    <div className="w-4 h-4 rounded-full bg-[#065f46]" />
                                    <div className="w-4 h-4 rounded-full bg-[#10b981]" />
                                  </div>
                                  <span className="block text-[9px] font-black text-slate-700">Emerald Green</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => { setBrandColor('#881337'); setSecondaryColor('#f59e0b'); }}
                                  className="p-2 bg-white border border-slate-200 rounded-xl text-left hover:border-indigo-500 transition-all cursor-pointer space-y-1"
                                >
                                  <div className="flex space-x-1">
                                    <div className="w-4 h-4 rounded-full bg-[#881337]" />
                                    <div className="w-4 h-4 rounded-full bg-[#f59e0b]" />
                                  </div>
                                  <span className="block text-[9px] font-black text-slate-700">Burgundy</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => { setBrandColor('#0e7490'); setSecondaryColor('#4f46e5'); }}
                                  className="p-2 bg-white border border-slate-200 rounded-xl text-left hover:border-indigo-500 transition-all cursor-pointer space-y-1"
                                >
                                  <div className="flex space-x-1">
                                    <div className="w-4 h-4 rounded-full bg-[#0e7490]" />
                                    <div className="w-4 h-4 rounded-full bg-[#4f46e5]" />
                                  </div>
                                  <span className="block text-[9px] font-black text-slate-700">Cyan Indigo</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => { setBrandColor('#581c87'); setSecondaryColor('#c084fc'); }}
                                  className="p-2 bg-white border border-slate-200 rounded-xl text-left hover:border-indigo-500 transition-all cursor-pointer space-y-1"
                                >
                                  <div className="flex space-x-1">
                                    <div className="w-4 h-4 rounded-full bg-[#581c87]" />
                                    <div className="w-4 h-4 rounded-full bg-[#c084fc]" />
                                  </div>
                                  <span className="block text-[9px] font-black text-slate-700">Royal Purple</span>
                                </button>
                              </div>
                            </div>

                            <div className="space-y-6 pt-2">
                                <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-2 font-bold text-[10px] uppercase tracking-widest text-slate-500">Primary Theme Color</Label>
                                        <div className="flex gap-2 items-center">
                                            <input 
                                                type="color" 
                                                value={brandColor} 
                                                onChange={e => setBrandColor(e.target.value)} 
                                                className="h-12 w-12 rounded-xl cursor-pointer border-4 border-white shadow-sm p-0 overflow-hidden" 
                                            />
                                            <Input value={brandColor} onChange={e => setBrandColor(e.target.value)} className="font-mono font-bold uppercase border-2 h-12" />
                                        </div>
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="flex items-center gap-2 font-bold text-[10px] uppercase tracking-widest text-slate-500">Secondary Accent Color</Label>
                                        <div className="flex gap-2 items-center">
                                            <input 
                                                type="color" 
                                                value={secondaryColor || '#ffffff'} 
                                                onChange={e => setSecondaryColor(e.target.value)} 
                                                className="h-12 w-12 rounded-xl cursor-pointer border-4 border-white shadow-sm p-0 overflow-hidden" 
                                            />
                                            <Input value={secondaryColor} onChange={e => setSecondaryColor(e.target.value)} placeholder="None" className="font-mono font-bold uppercase border-2 h-12" />
                                            <Button type="button" variant="ghost" size="icon" onClick={() => setSecondaryColor('')} className="h-12 w-12 border-2 text-slate-400 hover:text-red-500"><Eraser className="h-4 w-4"/></Button>
                                        </div>
                                    </div>
                                </div>

                                {/* Live Interactive Portal Preview Box */}
                                <div className="p-4 rounded-2xl border border-slate-300 bg-white space-y-3 shadow-inner">
                                  <div className="flex justify-between items-center text-[10px] font-black text-slate-400 uppercase tracking-widest border-b pb-2">
                                    <span>🖥️ Live Portal Preview for Parents & Staff</span>
                                    <span>Brand Theme Active</span>
                                  </div>

                                  <div 
                                    className="p-4 rounded-xl text-white space-y-2 shadow-md transition-all"
                                    style={{ backgroundColor: brandColor }}
                                  >
                                    <div className="flex items-center justify-between">
                                      <div className="flex items-center space-x-2">
                                        {logoUrl ? (
                                          <img src={logoUrl} alt="Crest" className="w-7 h-7 rounded-md object-cover border border-white/40" />
                                        ) : (
                                          <GraduationCap className="w-6 h-6 text-white" />
                                        )}
                                        <span className="font-black text-sm uppercase tracking-tight">{name || 'School Name'}</span>
                                      </div>
                                      <span 
                                        className="text-[9px] font-bold px-2 py-0.5 rounded-full text-slate-900 font-mono"
                                        style={{ backgroundColor: secondaryColor || '#ffffff' }}
                                      >
                                        Parent Portal
                                      </span>
                                    </div>
                                    <p className="text-[11px] opacity-90 italic">{motto || 'Excellence in Education'}</p>
                                  </div>
                                </div>
                            </div>
                        </div>
                    </div>

                    <Separator />

                    <div className="space-y-6">
                        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                            <div className="space-y-2"><Label className="font-bold">School Name</Label><Input value={name} onChange={e => setName(e.target.value)} placeholder="e.g. Sunnyside International School" className="h-12 border-2 rounded-xl" required /></div>
                            <div className="space-y-2"><Label className="font-bold">Motto / Slogan</Label><Input value={motto} onChange={e => setMotto(e.target.value)} placeholder="e.g. Excellence & Integrity" className="h-12 border-2 rounded-xl" /></div>
                        </div>
                        <div className="p-5 rounded-2xl border-2 border-indigo-100 bg-indigo-50/30 space-y-4">
                            <div className="flex items-center gap-2">
                                <PenTool className="h-4 w-4 text-indigo-600" />
                                <Label className="text-sm font-black uppercase tracking-tight text-indigo-900">Head of School Name &amp; Official Signature (Report Cards &amp; Term Bills)</Label>
                            </div>
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6 items-start">
                                <div className="space-y-2">
                                    <Label className="font-bold">Headmaster / Headmistress Name</Label>
                                    <Input
                                        value={headmasterName}
                                        onChange={e => setHeadmasterName(e.target.value)}
                                        placeholder="e.g. Mrs. Abena Osei or Mr. Kwame Mensah"
                                        className="h-12 border-2 rounded-xl bg-white"
                                    />
                                    <p className="text-[11px] text-slate-500">Appears directly below the Head of School signature on student report cards.</p>
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-bold">Official Signature Image</Label>
                                    <div className="flex items-center gap-3 p-3 rounded-xl border-2 border-dashed border-indigo-200 bg-white min-h-[68px]">
                                        {headmasterSignature ? (
                                            <img
                                                src={headmasterSignature}
                                                alt="Head of School Signature"
                                                className="h-12 max-w-[180px] object-contain mix-blend-multiply"
                                            />
                                        ) : (
                                            <span className="text-xs text-slate-400 italic">No signature uploaded yet</span>
                                        )}
                                        <div className="ml-auto flex items-center gap-2 shrink-0">
                                            <label className="cursor-pointer inline-flex items-center gap-1.5 px-3 py-2 rounded-lg bg-indigo-600 hover:bg-indigo-700 text-white text-xs font-bold transition-colors">
                                                <Upload className="h-3.5 w-3.5" />
                                                <span>{headmasterSignature ? 'Replace' : 'Upload'}</span>
                                                <input
                                                    type="file"
                                                    accept="image/png,image/jpeg,image/webp"
                                                    onChange={handleSignatureUpload}
                                                    className="hidden"
                                                />
                                            </label>
                                            {headmasterSignature && (
                                                <>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-8 px-2.5 text-indigo-700 border-indigo-200 hover:bg-indigo-50 text-xs font-bold gap-1"
                                                        onClick={handleCleanExistingSignature}
                                                        title="Remove paper background"
                                                    >
                                                        <Eraser className="h-3.5 w-3.5" />
                                                        Clean Bg
                                                    </Button>
                                                    <Button
                                                        type="button"
                                                        variant="outline"
                                                        size="sm"
                                                        className="h-8 px-2 text-rose-600 border-rose-200 hover:bg-rose-50"
                                                        onClick={() => setHeadmasterSignature('')}
                                                        title="Remove signature"
                                                    >
                                                        <Trash2 className="h-3.5 w-3.5" />
                                                    </Button>
                                                </>
                                            )}
                                        </div>
                                    </div>
                                    <p className="text-[11px] text-slate-500">PNG or JPG (white/transparent background works best; auto-optimized up to 5MB). Click <strong>Save Changes</strong> to publish.</p>
                                </div>
                            </div>
                        </div>
                        <div className="space-y-2"><Label className="font-bold">Physical Address</Label><Textarea value={address} onChange={e => setAddress(e.target.value)} placeholder="e.g. 123 Education Street, Accra, Ghana" rows={3} className="border-2 rounded-xl" /></div>
                        <div className="space-y-1 rounded-xl border-2 border-dashed p-4" data-testid="term-bill-settings">
                            <p className="text-sm font-bold">Term Bill: payment details</p>
                            <p className="text-sm text-slate-600">How to pay, bill notes and the billing enquiries contact are now set by an Administrator or Director in <a href="/dashboard/finance/settings" className="font-semibold text-indigo-700 underline">Finance Settings → Billing Contact</a>. Every change there is recorded in the audit log.</p>
                        </div>
                        <div className="grid grid-cols-1 sm:grid-cols-2 md:grid-cols-4 gap-6">
                            <div className="space-y-2"><Label className="flex items-center gap-2 font-bold"><Phone className="h-3 w-3"/> Phone</Label><Input value={phone} onChange={e => setPhone(e.target.value)} placeholder="+233..." className="h-11 border-2 rounded-xl" /></div>
                            <div className="space-y-2"><Label className="flex items-center gap-2 font-bold"><MessageCircle className="h-3 w-3 text-emerald-600"/> WhatsApp</Label><Input value={whatsappNumber} onChange={e => setWhatsappNumber(e.target.value)} placeholder="e.g. +233241234567" className="h-11 border-2 rounded-xl" /></div>
                            <div className="space-y-2"><Label className="flex items-center gap-2 font-bold"><Mail className="h-3 w-3"/> Email</Label><Input value={email} onChange={e => setEmail(e.target.value)} placeholder="admin@school.com" className="h-11 border-2 rounded-xl" /></div>
                            <div className="space-y-2"><Label className="flex items-center gap-2 font-bold"><Globe className="h-3 w-3"/> Website</Label><Input value={website} onChange={e => setWebsite(e.target.value)} placeholder="www.school.com" className="h-11 border-2 rounded-xl" /></div>
                        </div>

                        {/* --- WORKING HOURS SECTION --- */}
                        <div className="space-y-4 p-5 border-2 rounded-[2rem] bg-slate-50 border-slate-200 mt-6 shadow-sm">
                            <div className="flex items-center justify-between mb-2">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-black text-slate-800 flex items-center gap-2 uppercase tracking-tight">
                                        <Clock className="h-5 w-5 text-indigo-600"/> Official Working Hours
                                    </Label>
                                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Automatic flagging for late arrivals and early departures</p>
                                </div>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                                Set the official times for your school. Staff who clock in after the start time (plus a 5-minute grace period) will be marked as "Late". Staff who clock out before the close time will be flagged as "Left Early".
                            </p>
                            
                            <div className="grid md:grid-cols-2 gap-4 pt-2">
                                <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-slate-400">Clock-In Deadline (Start Time)</Label>
                                    <Input type="time" value={schoolStartTime} onChange={e => setSchoolStartTime(e.target.value)} className="h-11 border-2 rounded-xl bg-white w-full sm:w-48" />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-slate-400">Clock-Out Threshold (Close Time)</Label>
                                    <Input type="time" value={schoolCloseTime} onChange={e => setSchoolCloseTime(e.target.value)} className="h-11 border-2 rounded-xl bg-white w-full sm:w-48" />
                                </div>
                            </div>
                        </div>

                        {/* --- GEOFENCING SECTION --- */}
                        <div className="space-y-4 p-5 border-2 rounded-[2rem] bg-slate-50 border-slate-200 mt-4 shadow-sm">
                            <div className="flex items-center justify-between mb-2">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-black text-slate-800 flex items-center gap-2 uppercase tracking-tight">
                                        <MapPin className="h-5 w-5 text-indigo-600"/> Attendance Geofencing (GPS)
                                    </Label>
                                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Automatic flagging for off-campus staff check-ins</p>
                                </div>
                                <Button 
                                    type="button" 
                                    variant="outline" 
                                    size="sm" 
                                    className="bg-white border-2 rounded-xl font-bold h-9"
                                    onClick={() => {
                                        if (navigator.geolocation) {
                                            // Request high accuracy for the master location anchor
                                            navigator.geolocation.getCurrentPosition((pos) => {
                                                setSchoolLat(pos.coords.latitude);
                                                setSchoolLng(pos.coords.longitude);
                                                const acc = Math.round(pos.coords.accuracy || 0);
                                                toast({
                                                    variant: acc > 150 ? "destructive" : undefined,
                                                    title: acc > 150 ? `Low GPS Accuracy (±${acc}m)` : `Coordinates Captured (±${acc}m)`,
                                                    description: acc > 150
                                                        ? "This device gave an approximate network/ISP location. For best accuracy, set this from a phone while standing on the school compound."
                                                        : "School location set based on your current GPS position. Remember to click Save Changes.",
                                                });
                                            }, () => toast({ variant: "destructive", title: "Error", description: "Could not get location. Ensure GPS is enabled." }), { enableHighAccuracy: true, timeout: 15000, maximumAge: 0 });
                                        }
                                    }}
                                >
                                    📍 Get Current Location
                                </Button>
                            </div>
                            <p className="text-xs text-slate-600 leading-relaxed max-w-2xl">
                                Set the official GPS coordinates of the school (best captured on a mobile phone on campus). When staff clock in, the system accounts for indoor GPS drift and AI classroom/campus background checks before flagging off-campus check-ins.
                            </p>
                            {schoolLat !== '' && schoolLng !== '' && (
                                <div className="pt-1">
                                    <a
                                        href={`https://www.google.com/maps?q=${schoolLat},${schoolLng}`}
                                        target="_blank"
                                        rel="noopener noreferrer"
                                        className="text-xs font-bold text-indigo-600 hover:underline inline-flex items-center gap-1"
                                    >
                                        🗺️ View Saved School Pin on Google Maps ↗
                                    </a>
                                </div>
                            )}
                            
                            <div className="grid md:grid-cols-3 gap-4 pt-2">
                                <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-slate-400">School Latitude</Label>
                                    <Input type="number" step="any" value={schoolLat} onChange={e => setSchoolLat(e.target.value === '' ? '' : parseFloat(e.target.value))} className="h-11 border-2 rounded-xl bg-white" placeholder="e.g. 5.6037" />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-slate-400">School Longitude</Label>
                                    <Input type="number" step="any" value={schoolLng} onChange={e => setSchoolLng(e.target.value === '' ? '' : parseFloat(e.target.value))} className="h-11 border-2 rounded-xl bg-white" placeholder="e.g. -0.1870" />
                                </div>
                                <div className="space-y-2">
                                    <Label className="text-[10px] font-black uppercase text-slate-400">Allowed Radius (Meters)</Label>
                                    <Input type="number" value={allowedRadius} onChange={e => setAllowedRadius(parseInt(e.target.value) || 0)} className="h-11 border-2 rounded-xl bg-white" placeholder="200" />
                                </div>
                            </div>
                        </div>

                        {/* --- WHATSAPP AUTOMATION SECTION --- */}
                        <div className="space-y-4 p-5 border-2 rounded-[2rem] bg-emerald-50/30 border-emerald-100 mt-4 shadow-sm">
                            <div className="flex items-center justify-between">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-black text-emerald-800 flex items-center gap-2 uppercase tracking-tight">
                                        <MessageCircle className="h-5 w-5 text-emerald-600"/> WhatsApp Automation (API)
                                    </Label>
                                    <p className="text-[10px] font-bold text-emerald-600 uppercase tracking-widest">Connect your school to the WhatsApp network</p>
                                </div>
                                <Checkbox 
                                    checked={enableWhatsApp} 
                                    onCheckedChange={(c) => setEnableWhatsApp(!!c)} 
                                    className="h-7 w-7 rounded-lg border-2 data-[state=checked]:bg-emerald-600 data-[state=checked]:border-emerald-600"
                                />
                            </div>
                            
                            {enableWhatsApp && (
                                <div className="grid md:grid-cols-2 gap-4 animate-in slide-in-from-top-2 pt-2">
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Instance ID</Label>
                                        {secretStatus?.waInstanceId && !editingSecrets.waInstanceId ? (
                                            <div className="flex items-center justify-between gap-2 border-2 bg-slate-50 rounded-xl h-11 px-3">
                                                <span className="font-mono text-xs text-slate-700 flex items-center gap-1.5">
                                                    <Lock className="h-3.5 w-3.5 text-emerald-600" />
                                                    Saved ({secretStatus.waInstanceId})
                                                </span>
                                                <Button type="button" variant="outline" size="sm" className="h-7 text-[11px] font-bold" onClick={() => { setWaInstanceId(''); setEditingSecrets(prev => ({ ...prev, waInstanceId: true })); }}>
                                                    Replace
                                                </Button>
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-2">
                                                <Input 
                                                    name="gam_edu_wa_instance_id"
                                                    autoComplete="off"
                                                    data-lpignore="true"
                                                    data-1p-ignore="true"
                                                    value={waInstanceId} 
                                                    onChange={e => setWaInstanceId(e.target.value)} 
                                                    placeholder="e.g. instance8372" 
                                                    className="border-2 bg-white rounded-xl h-11 font-mono text-xs" 
                                                />
                                                {secretStatus?.waInstanceId && (
                                                    <Button type="button" variant="ghost" size="sm" className="h-11 px-2 text-xs" onClick={() => { setWaInstanceId(''); setEditingSecrets(prev => ({ ...prev, waInstanceId: false })); }}>
                                                        Cancel
                                                    </Button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase tracking-widest text-slate-500">API Token</Label>
                                        {secretStatus?.waToken && !editingSecrets.waToken ? (
                                            <div className="flex items-center justify-between gap-2 border-2 bg-slate-50 rounded-xl h-11 px-3">
                                                <span className="font-mono text-xs text-slate-700 flex items-center gap-1.5">
                                                    <Lock className="h-3.5 w-3.5 text-emerald-600" />
                                                    Saved ({secretStatus.waToken})
                                                </span>
                                                <Button type="button" variant="outline" size="sm" className="h-7 text-[11px] font-bold" onClick={() => { setWaToken(''); setEditingSecrets(prev => ({ ...prev, waToken: true })); }}>
                                                    Replace
                                                </Button>
                                            </div>
                                        ) : (
                                            <div className="flex items-center gap-2">
                                                <Input 
                                                    name="gam_edu_wa_token"
                                                    type="password" 
                                                    autoComplete="new-password"
                                                    data-lpignore="true"
                                                    data-1p-ignore="true"
                                                    value={waToken} 
                                                    onChange={e => setWaToken(e.target.value)} 
                                                    placeholder="e.g. 1a2b3c4d5e..." 
                                                    className="border-2 bg-white rounded-xl h-11 font-mono text-xs" 
                                                />
                                                {secretStatus?.waToken && (
                                                    <Button type="button" variant="ghost" size="sm" className="h-11 px-2 text-xs" onClick={() => { setWaToken(''); setEditingSecrets(prev => ({ ...prev, waToken: false })); }}>
                                                        Cancel
                                                    </Button>
                                                )}
                                            </div>
                                        )}
                                    </div>
                                    
                                    <div className="col-span-2 md:col-span-2 bg-green-50 p-4 rounded-xl border border-green-200 mt-2">
                                        <h4 className="text-sm font-bold text-green-900 mb-2">How to connect your school's WhatsApp:</h4>
                                        <ol className="list-decimal pl-5 text-xs text-green-800 space-y-1 mb-3">
                                            <li>
                                                Go to <a href="https://ultramsg.com/" target="_blank" rel="noopener noreferrer" className="text-blue-600 font-bold hover:underline inline-flex items-center">UltraMsg.com <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-1"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></a> and create a free account.
                                            </li>
                                            <li>Copy your new <strong>Instance ID</strong> and <strong>Token</strong> and paste them in the boxes above.</li>
                                            <li>On the UltraMsg dashboard, scan the QR Code using your school's official WhatsApp phone to link the number.</li>
                                        </ol>
                                        <p className="text-[11px] text-green-700 italic">
                                            * No need to type your phone number here! Once you scan the QR code on UltraMsg, messages will automatically send from your school's phone.
                                        </p>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* --- SMS AUTOMATION SECTION (BYOK) --- */}
                        <div className="space-y-4 p-5 border-2 rounded-[2rem] bg-blue-50/30 border-blue-100 mt-4 shadow-sm">
                            <div className="flex items-center justify-between">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-black text-blue-800 flex items-center gap-2 uppercase tracking-tight">
                                        <MessageSquare className="h-5 w-5 text-blue-600"/> SMS Automation (API)
                                    </Label>
                                    <p className="text-[10px] font-bold text-blue-600 uppercase tracking-widest">Bring your own key (Arkesel / Hubtel)</p>
                                </div>
                                <Checkbox 
                                    checked={enableSms} 
                                    onCheckedChange={(c) => setEnableSms(!!c)} 
                                    className="h-7 w-7 rounded-lg border-2 data-[state=checked]:bg-blue-600 data-[state=checked]:border-blue-600"
                                />
                            </div>
                            
                            {enableSms && (
                                <div className="space-y-4 animate-in slide-in-from-top-2 mt-4">
                                    <div className="grid md:grid-cols-3 gap-4">
                                        <div className="space-y-2">
                                            <Label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Provider</Label>
                                            <Select value={smsProvider} onValueChange={(v: any) => setSmsProvider(v)}>
                                                <SelectTrigger className="border-2 bg-white rounded-xl h-11 font-bold"><SelectValue/></SelectTrigger>
                                                <SelectContent>
                                                    <SelectItem value="arkesel">Arkesel</SelectItem>
                                                    <SelectItem value="hubtel">Hubtel</SelectItem>
                                                </SelectContent>
                                            </Select>
                                        </div>
                                        <div className="space-y-2 md:col-span-2">
                                            <Label className="text-[10px] font-black uppercase tracking-widest text-slate-500">API Key</Label>
                                            {secretStatus?.smsApiKey && !editingSecrets.smsApiKey ? (
                                                <div className="flex items-center justify-between gap-2 border-2 bg-white rounded-xl h-11 px-3">
                                                    <span className="font-mono text-xs text-slate-700 flex items-center gap-1.5">
                                                        <Lock className="h-3.5 w-3.5 text-blue-600" />
                                                        Saved ({secretStatus.smsApiKey}) — protected from browser autofill
                                                    </span>
                                                    <Button type="button" variant="outline" size="sm" className="h-7 text-[11px] font-bold shrink-0" onClick={() => { setSmsApiKey(''); setEditingSecrets(prev => ({ ...prev, smsApiKey: true })); }}>
                                                        Replace Key
                                                    </Button>
                                                </div>
                                            ) : (
                                                <div className="flex items-center gap-2">
                                                    <Input 
                                                      name="gam_edu_sms_api_key"
                                                      type="password" 
                                                      autoComplete="new-password"
                                                      data-lpignore="true"
                                                      data-1p-ignore="true"
                                                      value={smsApiKey} 
                                                      onChange={e => setSmsApiKey(e.target.value)} 
                                                      placeholder="Paste your provider's API key here" 
                                                      className="border-2 bg-white rounded-xl h-11 font-mono text-xs" 
                                                    />
                                                    {secretStatus?.smsApiKey && (
                                                        <Button type="button" variant="ghost" size="sm" className="h-11 px-2 text-xs shrink-0" onClick={() => { setSmsApiKey(''); setEditingSecrets(prev => ({ ...prev, smsApiKey: false })); }}>
                                                            Cancel
                                                        </Button>
                                                    )}
                                                </div>
                                            )}
                                        </div>
                                    </div>

                                    {/* Live SMS Credit Balance Checker */}
                                    <div className="flex flex-wrap items-center justify-between gap-3 p-3.5 bg-white rounded-xl border-2 border-blue-100">
                                        <div className="space-y-0.5">
                                            <p className="text-[10px] font-black uppercase tracking-widest text-slate-500">SMS Credit Balance</p>
                                            {smsBalance?.success ? (
                                                <div className="flex items-center gap-2 flex-wrap">
                                                    <span className={cn("text-sm font-black", (smsBalance.smsBalance ?? 0) < 100 ? "text-amber-600" : "text-emerald-700")}>
                                                        {smsBalance.smsBalance?.toLocaleString()} SMS credits
                                                    </span>
                                                    {smsBalance.mainBalance && (
                                                        <span className="text-xs font-semibold text-slate-500">({smsBalance.mainBalance})</span>
                                                    )}
                                                    {(smsBalance.smsBalance ?? 0) < 100 && (
                                                        <span className="text-[11px] font-bold text-amber-700 bg-amber-50 border border-amber-200 px-2 py-0.5 rounded-full">Low balance</span>
                                                    )}
                                                </div>
                                            ) : smsBalance && !smsBalance.success ? (
                                                <p className="text-xs font-semibold text-rose-600">{smsBalance.error}</p>
                                            ) : (
                                                <p className="text-xs text-slate-500">Verify your API key and view live SMS credits from {smsProvider === 'arkesel' ? 'Arkesel' : 'Hubtel'}.</p>
                                            )}
                                        </div>
                                        <Button
                                            type="button"
                                            variant="outline"
                                            size="sm"
                                            disabled={isCheckingSmsBalance}
                                            onClick={handleCheckSmsBalance}
                                            className="rounded-xl border-blue-200 text-blue-700 hover:bg-blue-50 font-bold text-xs gap-1.5"
                                        >
                                            {isCheckingSmsBalance ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                                            Check Balance
                                        </Button>
                                    </div>
                                    
                                    <div className="space-y-2">
                                        <Label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Sender ID (Max 11 characters)</Label>
                                        <Input 
                                          value={smsSenderId} 
                                          onChange={e => setSmsSenderId(e.target.value)} 
                                          placeholder="e.g. SUNNYSIDE" 
                                          maxLength={11} 
                                          className="border-2 bg-white rounded-xl h-11 max-w-[200px] font-black uppercase" 
                                        />
                                    </div>

                                    <div className="space-y-3 p-4 bg-white rounded-xl border-2 border-blue-100">
                                        <div>
                                            <Label className="text-[10px] font-black uppercase tracking-widest text-slate-500">Payment SMS to parents</Label>
                                            <p className="text-[11px] text-slate-500">School fees and other payments always send an SMS receipt. Choose whether the daily Canteen and Transport payments should too. Changes save instantly.</p>
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm font-bold text-slate-700">Send SMS for Canteen payments</span>
                                            <Switch checked={smsOnCanteen} onCheckedChange={(v) => savePaymentSmsPref('smsOnCanteenPayments', v)} />
                                        </div>
                                        <div className="flex items-center justify-between">
                                            <span className="text-sm font-bold text-slate-700">Send SMS for Transport payments</span>
                                            <Switch checked={smsOnTransport} onCheckedChange={(v) => savePaymentSmsPref('smsOnTransportPayments', v)} />
                                        </div>
                                    </div>

                                    <div className="bg-blue-50 p-4 rounded-xl border border-blue-200 text-xs text-blue-800 space-y-1">
                                        <strong>How to setup:</strong>
                                        <ol className="list-decimal pl-4 mt-1 space-y-1">
                                            <li>Create an account at <a href="https://arkesel.com" target="_blank" rel="noopener noreferrer" className="font-bold underline text-indigo-600">Arkesel.com</a> or <a href="https://hubtel.com" target="_blank" rel="noopener noreferrer" className="font-bold underline text-indigo-600">Hubtel.com</a>.</li>
                                            <li>Purchase an SMS bundle on their platform.</li>
                                            <li>Copy your API Key and paste it here. Ensure your Sender ID is approved by the provider!</li>
                                        </ol>
                                    </div>
                                </div>
                            )}
                        </div>

                        {/* --- FEE COLLECTION GATEWAYS (BYOG) --- */}
                        <Card className="mt-6 border-t-4 border-t-green-600 rounded-[2rem] shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-green-800 flex items-center gap-2 uppercase tracking-tight">
                                    <CreditCard className="h-5 w-5"/> Fee Collection Gateways
                                </CardTitle>
                                <CardDescription className="font-medium italic">Connect your own merchant accounts to receive school fees directly from parents.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-6">
                                {/* Paystack Integration */}
                                <div className="p-5 border rounded-2xl bg-green-50/30 border-green-100 shadow-sm">
                                    <div className="flex items-center justify-between mb-4 border-b border-green-100 pb-3">
                                        <div>
                                            <Label className="text-lg font-black text-green-900 flex items-center gap-2">
                                                <DollarSign className="h-5 w-5 text-green-600"/> Paystack (MoMo & Cards)
                                            </Label>
                                            <p className="text-xs text-green-700 mt-1">Allow parents to pay school fees directly into your school's bank account.</p>
                                        </div>
                                        <Checkbox checked={enablePaystack} onCheckedChange={(c) => setEnablePaystack(!!c)} className="h-6 w-6 data-[state=checked]:bg-green-600 data-[state=checked]:border-green-600" />
                                    </div>

                                    {enablePaystack && (
                                        <div className="space-y-6 animate-in slide-in-from-top-2">
                                            
                                            {/* 1-2-3 Setup Guide */}
                                            <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-sm">
                                                <h4 className="text-sm font-bold text-slate-800 mb-3">How to connect your school's Paystack:</h4>
                                                <ol className="list-decimal pl-5 text-xs text-slate-600 space-y-2">
                                                    <li>
                                                        Log in to your <a href="https://dashboard.paystack.com/#/settings/developer" target="_blank" rel="noopener noreferrer" className="text-blue-600 font-bold hover:underline inline-flex items-center">Paystack Developer Settings <svg xmlns="http://www.w3.org/2000/svg" width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" className="ml-1"><path d="M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6"></path><polyline points="15 3 21 3 21 9"></polyline><line x1="10" y1="14" x2="21" y2="3"></line></svg></a>.
                                                    </li>
                                                    <li>Ensure you are in <strong>Live Mode</strong> (Toggle at the top left of Paystack).</li>
                                                    <li>Copy your <strong>Live Public Key</strong> and <strong>Live Secret Key</strong>, and paste them into the boxes below.</li>
                                                    <li>
                                                        In Paystack, paste this exact URL into the <strong>Live Webhook URL</strong> box:
                                                        <div className="mt-2 mb-1 p-2 bg-slate-100 rounded border border-slate-200 font-mono text-blue-700 flex justify-between items-center select-all">
                                                            https://gam-it-service.app/api/webhooks/school-fees
                                                        </div>
                                                        <span className="text-[10px] italic text-slate-400">This URL ensures our system automatically clears student debts when they pay.</span>
                                                    </li>
                                                </ol>
                                            </div>

                                            {/* Credential Inputs */}
                                            <div className="grid md:grid-cols-2 gap-4">
                                                <div className="space-y-2">
                                                    <Label className="text-green-800 font-bold">Live Public Key</Label>
                                                    <Input 
                                                        value={paystackPubKey} 
                                                        onChange={e => setPaystackPubKey(e.target.value)} 
                                                        placeholder="pk_live_..." 
                                                        className="bg-white border-green-200 focus-visible:ring-green-500" 
                                                    />
                                                </div>
                                                <div className="space-y-2">
                                                    <Label className="text-green-800 font-bold">Live Secret Key</Label>
                                                    {secretStatus?.paystackSecKey && !editingSecrets.paystackSecKey ? (
                                                        <div className="flex items-center justify-between gap-2 border bg-white border-green-200 rounded-md h-10 px-3">
                                                            <span className="font-mono text-xs text-slate-700 flex items-center gap-1.5">
                                                                <Lock className="h-3.5 w-3.5 text-green-600" />
                                                                Saved ({secretStatus.paystackSecKey})
                                                            </span>
                                                            <Button type="button" variant="outline" size="sm" className="h-7 text-[11px] font-bold" onClick={() => { setPaystackSecKey(''); setEditingSecrets(prev => ({ ...prev, paystackSecKey: true })); }}>
                                                                Replace Key
                                                            </Button>
                                                        </div>
                                                    ) : (
                                                        <div className="flex items-center gap-2">
                                                            <Input 
                                                                name="gam_edu_paystack_sec_key"
                                                                type="password" 
                                                                autoComplete="new-password"
                                                                data-lpignore="true"
                                                                data-1p-ignore="true"
                                                                value={paystackSecKey} 
                                                                onChange={e => setPaystackSecKey(e.target.value)} 
                                                                placeholder="sk_live_..." 
                                                                className="bg-white border-green-200 focus-visible:ring-green-500" 
                                                            />
                                                            {secretStatus?.paystackSecKey && (
                                                                <Button type="button" variant="ghost" size="sm" className="h-10 px-2 text-xs shrink-0" onClick={() => { setPaystackSecKey(''); setEditingSecrets(prev => ({ ...prev, paystackSecKey: false })); }}>
                                                                    Cancel
                                                                </Button>
                                                            )}
                                                        </div>
                                                    )}
                                                </div>
                                            </div>

                                            {/* Commercial Fee Policy, Settlement Schedule & Auto-SMS Receipt Settings */}
                                            <div className="space-y-4 pt-3 border-t border-green-200/70">
                                                <div className="grid md:grid-cols-2 gap-4">
                                                    <div className="space-y-1.5">
                                                        <Label className="text-green-900 font-bold text-xs">Transaction Charge Policy (Director / Admin Only)</Label>
                                                        <select
                                                            aria-label="Paystack Transaction Charge Policy"
                                                            value={paystackFeePolicy}
                                                            onChange={e => setPaystackFeePolicy(e.target.value === 'parent_borne' ? 'parent_borne' : 'school_borne')}
                                                            className="h-9 w-full rounded-md border border-green-200 bg-white px-2.5 text-xs font-medium"
                                                        >
                                                            <option value="school_borne">School bears Paystack transaction charges</option>
                                                            <option value="parent_borne">Parent bears Paystack transaction charges</option>
                                                        </select>
                                                        <p className="text-[11px] text-green-800/80">
                                                            Student accounts always receive 100% of the school fee amount. Policy changes are logged in the audit trail and never alter past transactions.
                                                        </p>
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label className="text-green-900 font-bold text-xs">Merchant Processing Rate (%)</Label>
                                                        <Input
                                                            type="number"
                                                            step="0.05"
                                                            min="0"
                                                            max="14.95"
                                                            value={paystackFeeRatePercent}
                                                            onChange={e => setPaystackFeeRatePercent(Number(e.target.value))}
                                                            className="h-9 bg-white border-green-200 text-xs"
                                                        />
                                                        <p className="text-[11px] text-green-800/80">
                                                            Match your Paystack merchant pricing agreement (e.g. 1.95%). Actual fee is recorded from Paystack on settlement.
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="grid md:grid-cols-2 gap-4">
                                                    <div className="space-y-1.5">
                                                        <Label className="text-green-900 font-bold text-xs">Expected Settlement Schedule (Working Days)</Label>
                                                        <Input
                                                            type="number"
                                                            min="1"
                                                            max="10"
                                                            value={paystackSettlementDelayDays}
                                                            onChange={e => setPaystackSettlementDelayDays(Math.max(1, Number(e.target.value || 1)))}
                                                            className="h-9 bg-white border-green-200 text-xs"
                                                        />
                                                        <p className="text-[11px] text-green-800/80">
                                                            Default T+1 working day (excludes weekends and Ghanaian public holidays).
                                                        </p>
                                                    </div>
                                                    <div className="space-y-1.5">
                                                        <Label className="text-green-900 font-bold text-xs">Minimum Payout Threshold (GH₵)</Label>
                                                        <Input
                                                            type="number"
                                                            min="0"
                                                            step="1"
                                                            value={paystackPayoutThresholdGhs}
                                                            onChange={e => setPaystackPayoutThresholdGhs(Math.max(0, Number(e.target.value || 0)))}
                                                            className="h-9 bg-white border-green-200 text-xs"
                                                        />
                                                        <p className="text-[11px] text-green-800/80">
                                                            Optional Paystack payout threshold (0 = no minimum threshold).
                                                        </p>
                                                    </div>
                                                </div>

                                                <div className="space-y-2">
                                                    <div className="flex items-center gap-2.5">
                                                        <Checkbox
                                                            id="paystackAlreadyChargesCustomer"
                                                            checked={paystackAlreadyChargesCustomer}
                                                            onCheckedChange={c => setPaystackAlreadyChargesCustomer(!!c)}
                                                        />
                                                        <Label htmlFor="paystackAlreadyChargesCustomer" className="text-xs font-semibold text-green-900 cursor-pointer">
                                                            Paystack merchant dashboard already adds customer-borne fees (prevents duplicate fee charging)
                                                        </Label>
                                                    </div>
                                                    <div className="flex items-center gap-2.5">
                                                        <Checkbox
                                                            id="enableAccountantMoMo"
                                                            checked={enableAccountantMoMo}
                                                            onCheckedChange={c => setEnableAccountantMoMo(!!c)}
                                                        />
                                                        <Label htmlFor="enableAccountantMoMo" className="text-xs font-bold text-emerald-900 cursor-pointer">
                                                            Enable Accountant-Initiated &ldquo;Request MoMo Payment&rdquo; (School Pilot Activation — Off by Default)
                                                        </Label>
                                                    </div>
                                                    <div className="flex items-center gap-2.5">
                                                        <Checkbox
                                                            id="paystackAutoSmsReceipt"
                                                            checked={paystackAutoSmsReceipt}
                                                            onCheckedChange={c => setPaystackAutoSmsReceipt(!!c)}
                                                        />
                                                        <Label htmlFor="paystackAutoSmsReceipt" className="text-xs font-semibold text-green-900 cursor-pointer">
                                                            Send automatic Arkesel SMS receipt after verified Paystack payment (uses school SMS credits)
                                                        </Label>
                                                    </div>
                                                </div>
                                            </div>
                                            
                                        </div>
                                    )}
                                </div>

                                {/* Transflow Integration Placeholder */}
                                <div className="p-5 border-2 rounded-2xl bg-blue-50/30 border-blue-100">
                                    <div className="flex items-center justify-between mb-2">
                                        <Label className="text-base font-black text-blue-900 uppercase tracking-tighter">Bank Transflow API</Label>
                                        <Checkbox 
                                            checked={enableTransflow} 
                                            onCheckedChange={(c) => setEnableTransflow(!!c)} 
                                            className="h-7 w-7 rounded-lg border-2 data-[state=checked]:bg-blue-600"
                                        />
                                    </div>
                                    {enableTransflow && (
                                        <div className="space-y-3 pt-2">
                                            <p className="text-xs text-blue-700 font-medium leading-relaxed">
                                                Bank-to-School direct integration is active. Provide this unique endpoint to your partner bank (Ecobank, GCB, etc.) for direct ledger posting:
                                            </p>
                                            <code className="block p-3 bg-white rounded-xl border-2 border-blue-100 text-blue-600 font-bold select-all text-xs">
                                                https://gam-it-service.app/api/transflow/{schoolId}
                                            </code>
                                        </div>
                                    )}
                                </div>
                            </CardContent>
                        </Card>

                        {/* --- SCHOOL SHOP CONFIGURATION --- */}
                        <Card className="mt-6 border-t-4 border-t-emerald-600 rounded-[2rem] shadow-sm">
                            <CardHeader>
                                <CardTitle className="text-emerald-800 flex items-center gap-2 uppercase tracking-tight">
                                    <ShoppingBag className="h-5 w-5"/> School Shop & POS Till Settings
                                </CardTitle>
                                <CardDescription className="font-medium italic">Configure how transaction cash flows from the school shop are routed to tills.</CardDescription>
                            </CardHeader>
                            <CardContent className="space-y-4">
                                <div className="space-y-2">
                                    <Label className="font-bold">Shop Sales Till Routing Mode</Label>
                                    <Select value={shopTillMode} onValueChange={(v: any) => setShopTillMode(v)}>
                                        <SelectTrigger className="bg-white border-2 h-11 rounded-xl font-bold">
                                            <SelectValue />
                                        </SelectTrigger>
                                        <SelectContent>
                                            <SelectItem value="cashier" className="font-semibold">Logged-in Cashier Till (Separate store till tracking)</SelectItem>
                                            <SelectItem value="main" className="font-semibold">Main Accountant Open Till (All sales go to the accountant)</SelectItem>
                                            <SelectItem value="shop_drawer" className="font-semibold">Dedicated Shop Drawer (Clear to Accountant Till)</SelectItem>
                                            <SelectItem value="disabled" className="font-semibold">Direct/Bypass Till Tracking (No cash till requirement)</SelectItem>
                                        </SelectContent>
                                    </Select>
                                    <p className="text-xs text-slate-500 mt-1 leading-relaxed">
                                        <strong>Cashier Till:</strong> Requires the logged-in staff member (e.g. store keeper or cash clerk) to open their own till; shop sales update their individual till balance.<br />
                                        <strong>Main Accountant Till:</strong> Routes all shop sales to any active open till in the school. Useful for smaller schools where the store keeper doesn't manage their own till.<br />
                                        <strong>Dedicated Shop Drawer:</strong> Accumulates all shop cash sales inside a dedicated "School Shop Cash Drawer". The store keeper can drop the daily cash to clear/transfer the bulk amount to the main accountant till.<br />
                                        <strong>Direct/Bypass Till:</strong> Permits making cash shop sales without requiring an open till.
                                    </p>
                                </div>
                            </CardContent>
                        </Card>
                    </div>

                    <Separator />

                    <div className="space-y-6">
                        <div className="flex items-center gap-2"><Globe className="h-5 w-5 text-indigo-600"/><h3 className="text-lg font-black text-slate-800 uppercase tracking-tight italic">Social Media Links</h3></div>
                        <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                            <div className="space-y-2"><Label className="flex items-center gap-2 text-blue-600"><Facebook className="h-3 w-3"/> Facebook</Label><Input value={facebookUrl} onChange={e => setFacebookUrl(e.target.value)} placeholder="https://..." className="h-11 border-2 rounded-xl" /></div>
                            <div className="space-y-2"><Label className="flex items-center gap-2 text-pink-600"><Instagram className="h-3 w-3"/> Instagram</Label><Input value={instagramUrl} onChange={e => setInstagramUrl(e.target.value)} placeholder="https://..." className="h-11 border-2 rounded-xl" /></div>
                            <div className="space-y-2"><Label className="flex items-center gap-2 text-blue-800"><Linkedin className="h-3 w-3"/> LinkedIn</Label><Input value={linkedinUrl} onChange={e => setLinkedinUrl(e.target.value)} placeholder="https://..." className="h-11 border-2 rounded-xl" /></div>
                        </div>
                    </div>

                    <Separator />

                    <div className="space-y-6">
                        <div className="flex items-center gap-2"><CalendarDays className="h-5 w-5 text-indigo-600"/><h3 className="text-lg font-black text-slate-800 uppercase tracking-tight italic">Current Academic Term</h3></div>
                        <div className="bg-indigo-50/50 p-6 rounded-2xl border border-indigo-100 shadow-inner space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
                                <div className="space-y-2">
                                    <Label className="font-black text-slate-700 text-[10px] uppercase tracking-widest">Active Academic Year</Label>
                                    <Select key={`year-select-${academicYear}`} value={academicYear} onValueChange={setAcademicYear}>
                                        <SelectTrigger className="bg-white border-2 h-12 rounded-xl font-bold text-slate-900">
                                            <SelectValue placeholder="Select Academic Year...">
                                                {academicYear}
                                            </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                            {MOCK_ACADEMIC_YEARS.map(y => (
                                                <SelectItem key={y} value={y} className="font-semibold">{y}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-black text-slate-700 text-[10px] uppercase tracking-widest">Active Term</Label>
                                    <Select key={`term-select-${term}`} value={term} onValueChange={setTerm}>
                                        <SelectTrigger className="bg-white border-2 h-12 rounded-xl font-bold text-slate-900">
                                            <SelectValue placeholder="Select Active Term...">
                                                {term}
                                            </SelectValue>
                                        </SelectTrigger>
                                        <SelectContent>
                                            {MOCK_TERMS.map(t => (
                                                <SelectItem key={t} value={t} className="font-semibold">{t}</SelectItem>
                                            ))}
                                        </SelectContent>
                                    </Select>
                                </div>
                            </div>

                            <Separator className="bg-indigo-100" />

                            <div className="grid grid-cols-1 md:grid-cols-3 gap-6">
                                <div className="space-y-2">
                                    <Label className="font-black text-slate-700 text-[10px] uppercase tracking-widest">Term Start</Label>
                                    <Popover>
                                        <PopoverTrigger asChild><Button variant="outline" className="w-full text-left font-bold bg-white h-12 border-2 rounded-xl">{termStartDate ? format(termStartDate, "PPP") : <span className="opacity-40">Pick date</span>}<CalendarIcon className="ml-auto h-4 w-4 opacity-50 text-indigo-600" /></Button></PopoverTrigger>
                                        <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={termStartDate} onSelect={setTermStartDate} initialFocus /></PopoverContent>
                                    </Popover>
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-black text-slate-700 text-[10px] uppercase tracking-widest">Term End</Label>
                                    <Popover>
                                        <PopoverTrigger asChild><Button variant="outline" className="w-full text-left font-bold bg-white h-12 border-2 rounded-xl">{termEndDate ? format(termEndDate, "PPP") : <span className="opacity-40">Pick date</span>}<CalendarIcon className="ml-auto h-4 w-4 opacity-50 text-indigo-600" /></Button></PopoverTrigger>
                                        <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={termEndDate} onSelect={setTermEndDate} initialFocus /></PopoverContent>
                                    </Popover>
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-black text-indigo-700 text-[10px] uppercase tracking-widest flex items-center gap-1"><ArrowRightCircle className="h-3 w-3" /> Next Term Begins</Label>
                                    <Popover>
                                        <PopoverTrigger asChild><Button variant="outline" className="w-full text-left font-black bg-white h-12 border-4 border-indigo-100 rounded-xl text-indigo-600">{nextTermDate ? format(nextTermDate, "PPP") : <span>To Be Announced</span>}<CalendarIcon className="ml-auto h-4 w-4 opacity-50" /></Button></PopoverTrigger>
                                        <PopoverContent className="w-auto p-0" align="start"><Calendar mode="single" selected={nextTermDate} onSelect={setNextTermDate} initialFocus /></PopoverContent>
                                    </Popover>
                                </div>
                            </div>
                        </div>
                    </div>

                    <Separator />

                    <div className="space-y-6">
                        <div className="flex items-center gap-2"><GraduationCap className="h-5 w-5 text-indigo-600"/><h3 className="text-lg font-black text-slate-800 uppercase tracking-tight italic">Academic & Security Settings</h3></div>
                        <div className="bg-slate-50 p-6 rounded-[2rem] border-2 border-slate-200 space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-2"><div className="flex justify-between"><Label className="font-black text-xs uppercase tracking-widest text-slate-500">CA Weight (%)</Label><span className="text-indigo-600 font-black">{caWeight}%</span></div><Input type="number" value={caWeight} onChange={e => { const val = parseInt(e.target.value) || 0; setCaWeight(val); setExamWeight(100 - val); }} min={0} max={100} className="h-12 border-2 rounded-xl font-bold"/></div>
                                <div className="space-y-2"><div className="flex justify-between"><Label className="font-black text-xs uppercase tracking-widest text-slate-500">Exam Weight (%)</Label><span className="text-indigo-600 font-black">{examWeight}%</span></div><Input type="number" value={examWeight} onChange={e => { const val = parseInt(e.target.value) || 0; setExamWeight(val); setCaWeight(100 - val); }} min={0} max={100} className="h-12 border-2 rounded-xl font-bold"/></div>
                            </div>
                            <div className="space-y-2">
                                <Label className="font-black text-xs uppercase tracking-widest text-slate-500">Report Card Position Display Mode</Label>
                                <Select value={reportCardPositionMode} onValueChange={(val: any) => setReportCardPositionMode(val)}>
                                    <SelectTrigger className="bg-white border-2 h-12 rounded-xl font-bold">
                                        <SelectValue placeholder="Choose mode..." />
                                    </SelectTrigger>
                                    <SelectContent>
                                        <SelectItem value="both" className="font-semibold">Show Both (Overall Class Position & Subject Positions)</SelectItem>
                                        <SelectItem value="subject_only" className="font-semibold">Show Subject Positions Only (Hide Overall Class Position)</SelectItem>
                                        <SelectItem value="none" className="font-semibold">Hide Both (No positions on report card)</SelectItem>
                                    </SelectContent>
                                </Select>
                                <p className="text-[10px] font-bold text-slate-400 uppercase leading-tight mt-1">
                                    Configure whether student ranks/positions are printed on official report transcripts.
                                </p>
                            </div>

                            <div className="flex items-center justify-between p-4 bg-white rounded-2xl border border-slate-200/60 shadow-sm mt-4">
                                <div className="space-y-0.5">
                                    <Label className="text-xs font-black uppercase tracking-widest text-slate-700">Track Staff Attendance on Weekends</Label>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase leading-tight">
                                        If checked, staff absences are tracked on Saturdays and Sundays. If unchecked, weekends are ignored.
                                    </p>
                                </div>
                                <Checkbox 
                                    checked={trackStaffOnWeekends} 
                                    onCheckedChange={(c) => setTrackStaffOnWeekends(!!c)} 
                                    className="h-6 w-6 rounded-lg border-2 data-[state=checked]:bg-indigo-600 data-[state=checked]:border-indigo-600"
                                />
                            </div>

                            <div className="flex items-center justify-between p-4 bg-white rounded-2xl border border-slate-200/60 shadow-sm mt-4">
                                <div className="space-y-0.5">
                                    <Label className="text-xs font-black uppercase tracking-widest text-slate-700">Vacation Mode / Academic Holiday</Label>
                                    <p className="text-[10px] font-bold text-slate-400 uppercase leading-tight">
                                        Activate this to freeze all staff and student absence warnings during school holidays or vacations.
                                    </p>
                                </div>
                                <Checkbox 
                                    checked={vacationMode} 
                                    onCheckedChange={(c) => setVacationMode(!!c)} 
                                    className="h-6 w-6 rounded-lg border-2 data-[state=checked]:bg-indigo-600 data-[state=checked]:border-indigo-600"
                                />
                            </div>

                            <div className="space-y-4 pt-2">
                                <div className="flex justify-between items-center">
                                    <div>
                                        <Label className="font-black text-xs uppercase tracking-widest text-slate-500">Custom Grading Scale System</Label>
                                        <p className="text-[10px] font-bold text-slate-400 uppercase leading-tight mt-1">
                                            Define the score ranges, letter grades, and auto-remarks displayed on report cards.
                                        </p>
                                    </div>
                                    <Button type="button" variant="outline" size="sm" onClick={resetGradingSystem} className="rounded-lg font-bold text-xs h-8 border-2 border-slate-200">
                                        Reset to Default
                                    </Button>
                                </div>

                                <div className="bg-white p-4 rounded-[1.5rem] border-2 border-slate-200/60 space-y-3 shadow-sm">
                                    <div className="grid grid-cols-12 gap-2 text-[9px] font-black uppercase tracking-wider text-slate-400 px-2">
                                        <div className="col-span-3 text-center">Min Score (%)</div>
                                        <div className="col-span-3 text-center">Max Score (%)</div>
                                        <div className="col-span-2 text-center">Grade</div>
                                        <div className="col-span-3 text-center">Remark</div>
                                        <div className="col-span-1 text-center"></div>
                                    </div>

                                    <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                                        {gradingSystem.map((bracket, index) => (
                                            <div key={index} className="grid grid-cols-12 gap-2 items-center">
                                                <div className="col-span-3">
                                                    <Input 
                                                        type="number" 
                                                        value={bracket.minScore} 
                                                        onChange={(e) => updateGradingBracket(index, 'minScore', e.target.value)} 
                                                        min={0} max={100}
                                                        className="h-10 border-2 rounded-lg font-bold text-xs text-center"
                                                    />
                                                </div>
                                                <div className="col-span-3">
                                                    <Input 
                                                        type="number" 
                                                        value={bracket.maxScore} 
                                                        onChange={(e) => updateGradingBracket(index, 'maxScore', e.target.value)} 
                                                        min={0} max={100}
                                                        className="h-10 border-2 rounded-lg font-bold text-xs text-center"
                                                    />
                                                </div>
                                                <div className="col-span-2">
                                                    <Input 
                                                        type="text" 
                                                        value={bracket.grade} 
                                                        onChange={(e) => updateGradingBracket(index, 'grade', e.target.value)} 
                                                        className="h-10 border-2 rounded-lg font-bold text-xs text-center uppercase"
                                                        placeholder="Grade"
                                                    />
                                                </div>
                                                <div className="col-span-3">
                                                    <Input 
                                                        type="text" 
                                                        value={bracket.remark} 
                                                        onChange={(e) => updateGradingBracket(index, 'remark', e.target.value)} 
                                                        className="h-10 border-2 rounded-lg font-semibold text-xs"
                                                        placeholder="Remark"
                                                    />
                                                </div>
                                                <div className="col-span-1 flex justify-center">
                                                    <Button 
                                                        type="button" 
                                                        variant="ghost" 
                                                        size="icon" 
                                                        onClick={() => deleteGradingBracket(index)}
                                                        className="h-9 w-9 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                                                    >
                                                        <Trash2 className="h-4 w-4" />
                                                    </Button>
                                                </div>
                                            </div>
                                        ))}

                                        {gradingSystem.length === 0 && (
                                            <div className="text-center py-6 text-xs text-slate-400 font-bold uppercase">
                                                No grade brackets defined. Report cards will default to standard scale.
                                            </div>
                                        )}
                                    </div>

                                    <Button 
                                        type="button" 
                                        variant="outline" 
                                        onClick={addGradingBracket} 
                                        className="w-full border-dashed border-2 h-10 text-xs font-bold text-slate-500 hover:text-indigo-600 hover:border-indigo-300 rounded-xl mt-2 bg-slate-50/50"
                                    >
                                        + Add Grade Bracket
                                    </Button>
                                </div>
                            </div>

                            {/* --- CUSTOM COST CENTERS SECTION --- */}
                            <div className="space-y-4 p-5 border-2 rounded-[2rem] bg-indigo-50/20 border-indigo-100 mt-4 shadow-sm">
                                <div className="space-y-0.5">
                                    <Label className="text-base font-black text-slate-800 flex items-center gap-2 uppercase tracking-tight">
                                        <Layers className="h-5 w-5 text-indigo-600"/> Custom Departmental Cost Centers
                                    </Label>
                                    <p className="text-[10px] font-bold text-slate-500 uppercase tracking-widest">Add extra cost centers for budgeting, payments, and expenses</p>
                                </div>

                                <div className="space-y-4 pt-2">
                                    <div className="space-y-2">
                                        <div className="grid grid-cols-12 gap-2 text-[10px] font-black uppercase text-slate-400">
                                            <div className="col-span-4 pl-2">Center ID (e.g. Sports)</div>
                                            <div className="col-span-7 pl-2">Display Name (e.g. Sports & Athletics)</div>
                                            <div className="col-span-1 text-center"></div>
                                        </div>

                                        <div className="space-y-2 max-h-[300px] overflow-y-auto pr-1">
                                            {customCostCenters.map((cc, index) => (
                                                <div key={index} className="grid grid-cols-12 gap-2 items-center">
                                                    <div className="col-span-4">
                                                        <Input 
                                                            type="text" 
                                                            value={cc.id} 
                                                            onChange={(e) => updateCostCenter(index, 'id', e.target.value)} 
                                                            className="h-10 border-2 rounded-lg font-bold text-xs"
                                                            placeholder="ID (e.g. Catering)"
                                                        />
                                                    </div>
                                                    <div className="col-span-7">
                                                        <Input 
                                                            type="text" 
                                                            value={cc.name} 
                                                            onChange={(e) => updateCostCenter(index, 'name', e.target.value)} 
                                                            className="h-10 border-2 rounded-lg font-bold text-xs"
                                                            placeholder="Display Name (e.g. Boarding)"
                                                        />
                                                    </div>
                                                    <div className="col-span-1 flex justify-center">
                                                        <Button 
                                                            type="button" 
                                                            variant="ghost" 
                                                            size="icon" 
                                                            onClick={() => deleteCostCenter(index)}
                                                            className="h-9 w-9 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg"
                                                        >
                                                            <Trash2 className="h-4 w-4" />
                                                        </Button>
                                                    </div>
                                                </div>
                                            ))}

                                            {customCostCenters.length === 0 && (
                                                <div className="text-center py-6 text-xs text-slate-400 font-bold uppercase">
                                                    No custom cost centers added. Only default centers will be available.
                                                </div>
                                            )}
                                        </div>

                                        <Button 
                                            type="button" 
                                            variant="outline" 
                                            onClick={addCostCenter} 
                                            className="w-full border-dashed border-2 h-10 text-xs font-bold text-slate-500 hover:text-indigo-600 hover:border-indigo-300 rounded-xl mt-2 bg-slate-50/50"
                                        >
                                            + Add Cost Center
                                        </Button>
                                    </div>
                                </div>
                            </div>

                            <div className="flex flex-row items-center justify-between rounded-2xl border-2 border-indigo-100 p-6 bg-white shadow-sm">
                                <div className="space-y-1 pr-4">
                                    <Label className="text-base font-black text-slate-800 flex items-center gap-2">
                                        <Shield className="h-4 w-4 text-indigo-600"/>
                                        Administrator Finance Access
                                    </Label>
                                    <p className="text-xs font-medium text-slate-500 max-w-md">Allow staff with the 'Administrator' role to view and manage financial records, bills, and tills.</p>
                                </div>
                                <Checkbox 
                                    checked={allowAdminFinanceAccess} 
                                    onCheckedChange={(checked) => setAllowAdminFinanceAccess(!!checked)} 
                                    className="h-7 w-7 rounded-lg border-2"
                                />
                            </div>

                            <div className="flex flex-row items-center justify-between rounded-2xl border-2 border-orange-100 p-6 bg-white shadow-sm">
                                <div className="space-y-1 pr-4">
                                    <Label className="text-base font-black text-slate-800 flex items-center gap-2">
                                        <Lock className="h-4 w-4 text-orange-600"/>
                                        Administrator Billing Toggles
                                    </Label>
                                    <p className="text-xs font-medium text-slate-500 max-w-md">Allow Administrators to turn Canteen and Transport billing ON/OFF for students.</p>
                                </div>
                                <Checkbox 
                                    checked={allowAdminBillingToggles} 
                                    onCheckedChange={(checked) => setAllowAdminBillingToggles(!!checked)} 
                                    className="h-7 w-7 rounded-lg border-2"
                                />
                            </div>

                            {/* --- FINANCIAL ENFORCEMENT --- */}
                            <div className="flex flex-col rounded-2xl border-4 p-6 bg-red-50/50 border-red-100 shadow-sm space-y-6">
                                <div className="flex flex-row items-center justify-between">
                                    <div className="space-y-1 pr-4">
                                        <Label className="text-base font-black text-red-800 flex items-center gap-2">
                                            <Shield className="h-4 w-4 text-red-600"/>
                                            Auto-Lock Debtors (Parent Portal)
                                        </Label>
                                        <p className="text-xs font-medium text-red-600/70 max-w-md">Restrict parent access to report cards and grades if they owe fees above a threshold.</p>
                                    </div>
                                    <Checkbox 
                                        checked={autoLockDebtors} 
                                        onCheckedChange={(checked) => setAutoLockDebtors(!!checked)} 
                                        className="h-7 w-7 rounded-lg border-2 data-[state=checked]:bg-red-600 data-[state=checked]:border-red-600"
                                    />
                                </div>

                                <div className="flex flex-row items-center justify-between rounded-2xl border p-4 mt-2 bg-orange-50/50 border-orange-100">
                                    <div className="space-y-1 pr-4">
                                        <Label className="text-base font-black text-orange-800 flex items-center gap-2">
                                            <Shield className="h-4 w-4 text-orange-600"/>
                                            Auto-Lock Students (Assignments & Reports)
                                        </Label>
                                        <p className="text-xs font-medium text-orange-600/70 max-w-md">Restrict student access to official assessments and report cards if their fees exceed the threshold. (Learning clubs remain open).</p>
                                    </div>
                                    <Checkbox 
                                        checked={autoLockStudents} 
                                        onCheckedChange={(checked) => setAutoLockStudents(!!checked)} 
                                        className="h-7 w-7 rounded-lg border-2 data-[state=checked]:bg-orange-600 data-[state=checked]:border-orange-600"
                                    />
                                </div>

                                {(autoLockDebtors || autoLockStudents) && (
                                    <div className="space-y-2 animate-in slide-in-from-top-2 duration-300">
                                        <Label className="text-red-800 font-bold uppercase text-[10px] tracking-widest">Lock threshold amount PER CHILD (GH₵)</Label>
                                        <Input 
                                            type="number" 
                                            value={debtorLockThreshold} 
                                            onChange={e => setDebtorLockThreshold(Number(e.target.value))} 
                                            className="max-w-[200px] h-12 border-2 border-red-200 font-black text-red-600 text-lg rounded-xl focus:ring-red-500"
                                            placeholder="0.00"
                                        />
                                        <p className="text-[10px] font-bold text-red-500 uppercase italic">Example: If set to 500, a parent with 3 children is locked out only if their total debt exceeds 1,500 GH₵.</p>
                                    </div>
                                )}

                                <div className="space-y-2 pt-4 border-t border-red-100">
                                    <Label className="text-red-800 font-bold uppercase text-[10px] tracking-widest flex items-center gap-1.5">
                                        <AlertCircle className="h-4 w-4 text-red-600"/>
                                        High Arrears Alert Threshold (GH₵)
                                    </Label>
                                    <p className="text-[11px] font-medium text-red-600/70 max-w-md">
                                        Set the total outstanding fee threshold above which the dashboard displays a "High Arrears Level" warning.
                                    </p>
                                    <Input 
                                        type="number" 
                                        value={highArrearsThreshold} 
                                        onChange={e => setHighArrearsThreshold(Number(e.target.value))} 
                                        className="max-w-[200px] h-12 border-2 border-red-200 font-black text-red-600 text-lg rounded-xl focus:ring-red-500"
                                        placeholder="10000"
                                    />
                                    <p className="text-[10px] font-bold text-red-500/80 uppercase italic">Default: 10,000 GH₵</p>
                                </div>
                            </div>
                        </div>
                    </div>

                    <Separator />

                    <div className="space-y-6">
                        <div className="flex items-center gap-2">
                            <Globe className="h-5 w-5 text-indigo-650" />
                            <h3 className="text-lg font-black text-slate-800 uppercase tracking-tight italic">Domain & Storefront Settings</h3>
                        </div>
                        <div className="bg-slate-50 p-6 rounded-[2rem] border-2 border-slate-200 space-y-6">
                            <div className="grid grid-cols-1 md:grid-cols-2 gap-8">
                                <div className="space-y-2">
                                    <Label className="font-black text-xs uppercase tracking-widest text-slate-500">Custom Domain Name</Label>
                                    <Input 
                                        type="text" 
                                        value={customDomain} 
                                        onChange={e => setCustomDomain(e.target.value)} 
                                        placeholder="e.g. www.yourschool.com" 
                                        disabled={!isSuperAdmin}
                                        className="h-12 border-2 rounded-xl font-bold bg-white"
                                    />
                                    <p className="text-[10px] font-bold text-slate-400 uppercase leading-tight mt-1">
                                        Point your domain's DNS A record to <code className="text-slate-650 font-black">76.76.21.21</code> and connect it in Vercel first.
                                    </p>
                                </div>
                                <div className="space-y-2">
                                    <Label className="font-black text-xs uppercase tracking-widest text-slate-500">Unique School Slug (URL Prefix)</Label>
                                    <Input 
                                        type="text" 
                                        value={slug} 
                                        onChange={e => setSlug(e.target.value)} 
                                        placeholder="e.g. yourschool" 
                                        disabled={!isSuperAdmin}
                                        className="h-12 border-2 rounded-xl font-bold bg-white"
                                    />
                                    <p className="text-[10px] font-bold text-slate-400 uppercase leading-tight mt-1">
                                        Used for storefront lookup: <code className="text-slate-655 font-black">gamedu.com/s/{slug || 'slug'}</code>. Letters, numbers, and hyphens only.
                                    </p>
                                </div>
                            </div>
                            {!isSuperAdmin && (
                                <div className="p-3 bg-amber-50 rounded-xl border border-amber-200 text-amber-800 text-[10px] font-bold uppercase leading-tight">
                                    ⚠️ Note: Domain configurations are locked. Please contact the platform super-admin (support@gamedu.com) to link or modify custom domains.
                                </div>
                            )}
                        </div>
                    </div>

                    <div className="pt-8 border-t flex justify-end">
                        <Button type="submit" disabled={isSaving} className="bg-slate-900 hover:bg-black text-white w-full sm:w-[220px] h-14 text-lg font-black uppercase tracking-widest rounded-2xl shadow-xl shadow-slate-200 transition-all active:scale-95">
                            {isSaving ? <Loader2 className="animate-spin mr-2 h-5 w-5"/> : <Save className="mr-2 h-5 w-5"/>} Save Settings
                        </Button>
                    </div>
                </form>
            </CardContent>
        </Card>
    </div>
  );
}
