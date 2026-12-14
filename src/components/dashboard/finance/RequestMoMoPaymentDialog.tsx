'use client';

/**
 * Accountant-Initiated "Request MoMo Payment" Dialog (Mavis Test Compliant).
 *
 * Seamless Ghanaian MoMo merchant experience:
 *  1. Confirm student & authoritative outstanding balance
 *  2. Enter agreed payment amount (with authoritative school-policy charge disclosure)
 *  3. Enter parent MoMo number & select network (MTN MoMo / ATMoney / Telecel Cash)
 *  4. Confirm parent consent -> click "Request MoMo Payment"
 *  5. Two seamless provider-supported completion paths:
 *     - Direct handset prompt (MTN/AT when Paystack returns pay_offline): parent privately enters MoMo PIN on their phone.
 *     - Integrated Paystack Customer Verification Window (when Paystack requires OTP on MTN/AT, or Telecel Cash voucher):
 *       automatically opens Paystack's official hosted checkout window (`PaystackPop.resumeTransaction` / `checkout.paystack.com`)
 *       right on the Accounts Office computer — zero Vercel login, zero separate smartphone/internet required, zero GAM EDU session exposure.
 *  6. GAM EDU automatically confirms payment, credits 100% of principal, updates Online Till, and provides immediate receipt.
 *
 * NEVER requests, collects, logs, or stores parent PINs, OTPs, or voucher codes.
 */
import { useCallback, useEffect, useState } from 'react';
import { useUser } from '@/firebase';
import { useRole } from '@/context/role-context';
import { useToast } from '@/hooks/use-toast';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
  CheckCircle2,
  Copy,
  ExternalLink,
  Link2,
  Loader2,
  Printer,
  RefreshCw,
  RotateCcw,
  ShieldCheck,
  Smartphone,
  AlertTriangle,
  XCircle,
} from 'lucide-react';
import type { MoMoProviderCode } from '@/lib/paystack-posting-service';

export interface RequestMoMoPaymentDialogProps {
  schoolId: string;
  student: {
    id?: string;
    uid?: string;
    firstName?: string;
    lastName?: string;
    name?: string;
    parentPhone?: string;
    phone?: string;
    guardianPhone?: string;
  };
  outstandingBalance: number;
  recordId?: string;
  onPaid?: () => void;
}

const cedi = (n: number) => `GH₵${Number(n || 0).toFixed(2)}`;

const ALLOWED_MOMO_ROLES = new Set([
  'accountant',
  'accounts officer',
  'finance',
  'finance officer',
  'bursar',
  'cashier',
  'director',
  'administrator',
  'admin',
  'principal',
  'headmaster',
  'headmistress',
  'owner',
  'super_admin',
  'super admin',
]);

declare global {
  interface Window {
    PaystackPop?: new () => {
      resumeTransaction: (
        accessCode: string,
        callbacks?: {
          onSuccess?: (transaction?: any) => void;
          onCancel?: () => void;
          onError?: (error?: any) => void;
        },
      ) => void;
    };
  }
}

let paystackInlineScriptPromise: Promise<boolean> | null = null;

function loadPaystackInlineV2(): Promise<boolean> {
  if (typeof window === 'undefined') return Promise.resolve(false);
  if (typeof window.PaystackPop === 'function') return Promise.resolve(true);
  if (paystackInlineScriptPromise) return paystackInlineScriptPromise;

  paystackInlineScriptPromise = new Promise<boolean>((resolve) => {
    const existing = document.querySelector<HTMLScriptElement>('script[src="https://js.paystack.co/v2/inline.js"]');
    if (existing) {
      existing.addEventListener('load', () => resolve(typeof window.PaystackPop === 'function'), { once: true });
      existing.addEventListener('error', () => resolve(false), { once: true });
      setTimeout(() => resolve(typeof window.PaystackPop === 'function'), 2500);
      return;
    }
    const script = document.createElement('script');
    script.src = 'https://js.paystack.co/v2/inline.js';
    script.async = true;
    script.onload = () => resolve(typeof window.PaystackPop === 'function');
    script.onerror = () => resolve(false);
    document.head.appendChild(script);
  });

  return paystackInlineScriptPromise;
}

type PaymentUiStage =
  | 'ready'
  | 'customer_verification_required'
  | 'awaiting_phone_approval'
  | 'confirming'
  | 'successful'
  | 'unsuccessful_or_cancelled'
  | 'confirmation_pending';

function resolvePaymentUiStage(activeRequest: any, verifying: boolean, customerCancelled: boolean): PaymentUiStage {
  if (!activeRequest) return 'ready';
  const posting = String(activeRequest.postingStatus || '');
  const providerSt = String(activeRequest.providerStatus || '');

  if (posting === 'posted' || posting === 'reconciliation_exception') return 'successful';
  if (verifying || providerSt === 'processing') return 'confirming';
  if (providerSt === 'failed' || providerSt === 'expired' || customerCancelled) return 'unsuccessful_or_cancelled';
  if (providerSt === 'requires_private_checkout' || providerSt === 'unsupported_auth_requires_checkout') {
    return 'customer_verification_required';
  }
  if (providerSt === 'awaiting_authorisation') return 'awaiting_phone_approval';
  return 'confirmation_pending';
}

const STAGE_META: Record<
  Exclude<PaymentUiStage, 'ready'>,
  { label: string; badgeClass: string; boxClass: string; guidance: string }
> = {
  customer_verification_required: {
    label: 'Customer Verification Required',
    badgeClass: 'bg-indigo-600 text-white',
    boxClass: 'border-indigo-200 bg-indigo-50/70',
    guidance:
      'Paystack requires one-time verification. Let the parent enter their SMS verification code or voucher privately in the Paystack window — never ask for their SMS code or MoMo PIN.',
  },
  awaiting_phone_approval: {
    label: "Awaiting Approval on Customer's Phone",
    badgeClass: 'bg-amber-600 text-white',
    boxClass: 'border-amber-200 bg-amber-50/70',
    guidance:
      "Ask the parent to check their mobile phone and approve the Mobile Money prompt using their private MoMo PIN. This screen updates automatically once confirmed.",
  },
  confirming: {
    label: 'Confirming Payment',
    badgeClass: 'bg-blue-600 text-white',
    boxClass: 'border-blue-200 bg-blue-50/70',
    guidance: "Verifying the payment with Paystack and crediting the student's account automatically...",
  },
  successful: {
    label: 'Payment Successful',
    badgeClass: 'bg-emerald-600 text-white',
    boxClass: 'border-emerald-300 bg-emerald-50/70',
    guidance: 'Payment verified and credited automatically to the student account and Online Till.',
  },
  unsuccessful_or_cancelled: {
    label: 'Payment Unsuccessful or Cancelled',
    badgeClass: 'bg-rose-600 text-white',
    boxClass: 'border-rose-200 bg-rose-50/70',
    guidance: 'No funds were credited. Confirm status if the parent already approved, or start a fresh payment request.',
  },
  confirmation_pending: {
    label: 'Payment Confirmation Pending',
    badgeClass: 'bg-amber-700 text-white',
    boxClass: 'border-amber-300 bg-amber-50/80',
    guidance:
      'Paystack confirmation is still pending. Do not start a second payment yet — click "Check Payment Status" or wait for automatic background confirmation.',
  },
};

export function RequestMoMoPaymentDialog({
  schoolId,
  student,
  outstandingBalance,
  recordId,
  onPaid,
}: RequestMoMoPaymentDialogProps) {
  const { user } = useUser();
  const { role } = useRole();
  const { toast } = useToast();

  const roleAllowed = ALLOWED_MOMO_ROLES.has(String(role || '').trim().toLowerCase());
  const [schoolMoMoEnabled, setSchoolMoMoEnabled] = useState(false);

  useEffect(() => {
    if (!roleAllowed || !user || !schoolId) {
      setSchoolMoMoEnabled(false);
      return;
    }
    let live = true;
    (async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(`/api/finance/paystack/policy?schoolId=${encodeURIComponent(schoolId)}`, {
          headers: { Authorization: `Bearer ${token}` },
        });
        const json = await res.json();
        if (live && res.ok) {
          setSchoolMoMoEnabled(json?.policy?.enablePaystack === true && json?.policy?.enableAccountantMoMo === true);
        }
      } catch {
        if (live) setSchoolMoMoEnabled(false);
      }
    })();
    return () => {
      live = false;
    };
  }, [roleAllowed, user, schoolId]);

  const studentId = String(student.uid || student.id || '');
  const studentName = `${student.firstName || ''} ${student.lastName || ''}`.trim() || student.name || 'Student';
  const defaultPhone = student.parentPhone || student.guardianPhone || student.phone || '';

  const [open, setOpen] = useState(false);
  const [amount, setAmount] = useState(outstandingBalance > 0 ? outstandingBalance.toFixed(2) : '');
  const [phone, setPhone] = useState(defaultPhone);
  const [provider, setProvider] = useState<MoMoProviderCode>('mtn');
  const [consented, setConsented] = useState(false);

  const [busy, setBusy] = useState(false);
  const [verifying, setVerifying] = useState(false);
  const [customerCancelled, setCustomerCancelled] = useState(false);
  const [activeRequest, setActiveRequest] = useState<any>(null);
  const [generatedLink, setGeneratedLink] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [disclosure, setDisclosure] = useState<{
    schoolFeePrincipalGhs: number;
    parentProcessingChargeGhs: number;
    estimatedProviderChargeGhs: number;
    totalPayableByParentGhs: number;
    studentAccountCreditGhs: number;
    expectedSchoolNetSettlementGhs: number;
    feePolicy: 'school_borne' | 'parent_borne';
    paystackAlreadyChargesCustomer: boolean;
  } | null>(null);

  useEffect(() => {
    if (open) {
      setAmount(outstandingBalance > 0 ? outstandingBalance.toFixed(2) : '');
      setPhone(defaultPhone);
      setConsented(false);
      setErrorMsg(null);
      setActiveRequest(null);
      setGeneratedLink(null);
      setCustomerCancelled(false);
      // Warm up Paystack v2 inline SDK in background while dialog is open
      void loadPaystackInlineV2();
    }
  }, [open, outstandingBalance, defaultPhone]);

  // Fetch authoritative school charge policy & amount disclosure before initiation
  useEffect(() => {
    if (!open || !user || !schoolId) return;
    const amt = Number(amount || 0);
    if (!Number.isFinite(amt) || amt <= 0) {
      setDisclosure(null);
      return;
    }
    let live = true;
    const timer = setTimeout(async () => {
      try {
        const token = await user.getIdToken();
        const res = await fetch(
          `/api/finance/paystack/policy?schoolId=${encodeURIComponent(schoolId)}&amountGhs=${encodeURIComponent(amt.toFixed(2))}`,
          { headers: { Authorization: `Bearer ${token}` } },
        );
        const data = await res.json();
        if (live && res.ok && data?.disclosure) {
          setDisclosure(data.disclosure);
        }
      } catch {
        // Ignore transient network errors during typing
      }
    }, 200);
    return () => {
      live = false;
      clearTimeout(timer);
    };
  }, [open, user, schoolId, amount]);

  const checkStatus = useCallback(
    async (ref: string, silent = false) => {
      if (!user || !schoolId || !ref) return;
      if (!silent) setVerifying(true);
      try {
        const token = await user.getIdToken();
        const res = await fetch('/api/finance/paystack/verify', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
          body: JSON.stringify({ schoolId, reference: ref }),
        });
        const data = await res.json();
        if (!res.ok) throw new Error(data?.error || 'Could not check status.');
        const outcome = data.result;
        setActiveRequest((prev: any) => ({
          ...(prev || { reference: ref }),
          providerStatus: outcome.providerStatus,
          postingStatus: outcome.postingStatus,
          postResult: outcome.postResult,
          gatewayResponse: outcome.gatewayResponse,
        }));
        if (outcome.postingStatus === 'posted' || outcome.postingStatus === 'reconciliation_exception') {
          setCustomerCancelled(false);
          toast({
            title: 'MoMo Payment Confirmed',
            description: `${cedi(outcome.postResult?.studentCreditAmount || Number(amount))} credited automatically (Receipt ${outcome.postResult?.receiptId || ''}).`,
          });
          onPaid?.();
        }
      } catch (e: any) {
        if (!silent) setErrorMsg(e?.message || 'Verification failed.');
      } finally {
        if (!silent) setVerifying(false);
      }
    },
    [user, schoolId, amount, toast, onPaid],
  );

  // Launch Paystack's official cross-origin customer verification window directly on the Accounts computer.
  // Never routes through Vercel preview URLs and never exposes the accountant's GAM EDU session.
  const openPaystackCustomerWindow = useCallback(
    async (req: { reference: string; accessCode?: string; authorizationUrl?: string }) => {
      if (typeof window === 'undefined') return;
      setCustomerCancelled(false);
      const { reference, accessCode, authorizationUrl } = req;

      if (accessCode) {
        const loaded = await loadPaystackInlineV2();
        if (loaded && typeof window.PaystackPop === 'function') {
          try {
            const popup = new window.PaystackPop();
            popup.resumeTransaction(accessCode, {
              onSuccess: () => {
                setActiveRequest((prev: any) => (prev ? { ...prev, providerStatus: 'processing' } : prev));
                void checkStatus(reference, false);
              },
              onCancel: () => {
                setCustomerCancelled(true);
                void checkStatus(reference, true);
              },
              onError: () => {
                if (authorizationUrl) {
                  window.open(authorizationUrl, 'paystack_customer_checkout', 'width=520,height=740,noopener,noreferrer');
                }
              },
            });
            return;
          } catch {
            // Fall through to direct Paystack hosted checkout popup
          }
        }
      }

      if (authorizationUrl) {
        window.open(authorizationUrl, 'paystack_customer_checkout', 'width=520,height=740,noopener,noreferrer');
      }
    },
    [checkStatus],
  );

  // Automatic status polling while dialog is open & awaiting authorisation
  useEffect(() => {
    if (!open || !activeRequest?.reference) return;
    const st = String(activeRequest.providerStatus || '');
    if (!['awaiting_authorisation', 'processing', 'requires_private_checkout', 'uncertain'].includes(st)) return;
    if (activeRequest.postingStatus === 'posted' || activeRequest.postingStatus === 'reconciliation_exception') return;
    const id = setInterval(() => {
      void checkStatus(activeRequest.reference, true);
    }, 5000);
    return () => clearInterval(id);
  }, [open, activeRequest?.reference, activeRequest?.providerStatus, activeRequest?.postingStatus, checkStatus]);

  const handleRequestMoMo = async () => {
    if (!user || !schoolId || !studentId) return;
    setErrorMsg(null);
    setCustomerCancelled(false);
    setBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/paystack/momo/initiate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          schoolId,
          studentId,
          recordId,
          amountGhs: Number(amount),
          phone,
          provider,
          parentConsented: consented,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not send MoMo payment request.');
      const result = data.result;
      setActiveRequest(result);
      if (result?.privateCheckoutToken && typeof window !== 'undefined') {
        setGeneratedLink(`${window.location.origin}/pay/req/${result.privateCheckoutToken}`);
      }
      if (result?.alreadyPaidByExistingRequest) {
        toast({
          title: 'Previous Payment Already Completed',
          description: result.displayText,
        });
        onPaid?.();
      } else if (result?.providerStatus === 'requires_private_checkout' && (result?.accessCode || result?.authorizationUrl)) {
        // Seamlessly open Paystack's official customer verification window right away (zero extra click!)
        toast({
          title: 'Customer Verification Window Ready',
          description: 'Let the parent complete verification privately in the Paystack window.',
        });
        void openPaystackCustomerWindow({
          reference: result.reference,
          accessCode: result.accessCode,
          authorizationUrl: result.authorizationUrl,
        });
      } else {
        toast({ title: 'MoMo Prompt Sent', description: result.displayText });
      }
    } catch (e: any) {
      setErrorMsg(e?.message || 'Failed to initiate MoMo request.');
    } finally {
      setBusy(false);
    }
  };

  const handleGenerateLink = async (supersedesRequestId?: string) => {
    if (!user || !schoolId || !studentId) return;
    setErrorMsg(null);
    setCustomerCancelled(false);
    setBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/paystack/payment-link', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          schoolId,
          studentId,
          recordId,
          amountGhs: Number(amount),
          supersedesRequestId,
        }),
      });
      const data = await res.json();
      if (!res.ok) throw new Error(data?.error || 'Could not generate payment link.');
      const fullUrl =
        typeof window !== 'undefined'
          ? `${window.location.origin}${data.result.paymentPath}`
          : data.result.paymentPath;
      setGeneratedLink(fullUrl);
      setActiveRequest({
        reference: data.result.reference,
        providerStatus: 'requires_private_checkout',
        postingStatus: 'unposted',
        authorizationUrl: data.result.authorizationUrl,
        displayText: 'Remote payment link ready. Share the link with the parent or open the Paystack checkout window directly.',
      });
      toast({ title: 'Payment Link Ready', description: 'Share with a remote parent via WhatsApp or SMS.' });
    } catch (e: any) {
      setErrorMsg(e?.message || 'Could not create payment link.');
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    if (!generatedLink || typeof navigator === 'undefined') return;
    await navigator.clipboard.writeText(generatedLink);
    toast({ title: 'Payment Link Copied', description: 'Send to parent via SMS or WhatsApp.' });
  };

  const uiStage = resolvePaymentUiStage(activeRequest, verifying, customerCancelled);
  const isPaid = uiStage === 'successful';
  const isTerminalClosed =
    activeRequest?.providerStatus === 'failed' || activeRequest?.providerStatus === 'expired';
  const hasCustomerCheckoutWindow = Boolean(activeRequest?.accessCode || activeRequest?.authorizationUrl);

  if (!roleAllowed || !schoolMoMoEnabled) return null;

  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>
        <Button
          size="sm"
          variant="default"
          className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5 shadow-xs"
          data-testid="request-momo-payment-trigger"
        >
          <Smartphone className="h-3.5 w-3.5" /> Request MoMo Payment
        </Button>
      </DialogTrigger>
      <DialogContent className="sm:max-w-[520px] max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-emerald-600" /> Request MoMo Payment (Paystack)
          </DialogTitle>
          <DialogDescription>
            Collect school fees via Mobile Money on this computer. Verified payments credit the student&apos;s
            account and Online Till automatically — do not record manually again.
          </DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          {/* Student & Authoritative Balance Summary */}
          <div className="rounded-xl border bg-slate-50 p-3 flex items-center justify-between text-xs">
            <div>
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Student</p>
              <p className="font-bold text-slate-900 text-sm">{studentName}</p>
            </div>
            <div className="text-right">
              <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">Authoritative Balance</p>
              <p className="font-black text-rose-700 text-base">{cedi(outstandingBalance)}</p>
            </div>
          </div>

          {uiStage === 'ready' ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Payment Amount (GH₵)</Label>
                  <Input
                    type="number"
                    step="0.01"
                    min="1"
                    value={amount}
                    onChange={e => setAmount(e.target.value)}
                    placeholder="e.g. 500.00"
                    data-testid="momo-amount-input"
                  />
                </div>
                <div className="space-y-1">
                  <Label className="text-xs font-bold">Parent MoMo Number</Label>
                  <Input
                    type="tel"
                    value={phone}
                    onChange={e => setPhone(e.target.value)}
                    placeholder="0241234567"
                    data-testid="momo-phone-input"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold">Mobile Money Network</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['mtn', 'MTN MoMo', 'Phone prompt / OTP'],
                      ['atl', 'ATMoney', 'Phone prompt / OTP'],
                      ['vod', 'Telecel Cash', 'Paystack window'],
                    ] as Array<[MoMoProviderCode, string, string]>
                  ).map(([code, label, hint]) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => setProvider(code)}
                      data-testid={`momo-provider-${code}`}
                      className={`rounded-xl border p-2 text-left transition ${
                        provider === code
                          ? 'border-emerald-600 bg-emerald-50 text-emerald-950 shadow-sm'
                          : 'border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                      }`}
                    >
                      <p className="text-xs font-bold">{label}</p>
                      <p className="text-[10px] text-slate-500">{hint}</p>
                    </button>
                  ))}
                </div>
              </div>

              {/* One-time operational guidance for accountants (UI only; does not alter the payment flow) */}
              <div
                className="rounded-xl border border-sky-200 bg-sky-50/70 p-3 text-xs text-sky-950 space-y-1.5"
                data-testid="momo-guidance"
                role="note"
              >
                <p className="flex items-center gap-1.5 font-bold text-sky-900">
                  <ShieldCheck className="h-3.5 w-3.5 shrink-0" />
                  Mobile Money Payment Guidance
                </p>
                <ul className="list-disc space-y-1 pl-4 leading-snug">
                  <li>
                    For first-time payments, it is advisable to have the parent or payer present, as Paystack may send a one-time
                    verification code (OTP) to their mobile phone.
                  </li>
                  <li>If verification is required, allow the payer to enter the code privately in the Paystack verification window.</li>
                  <li>
                    Subsequent payments using the same Mobile Money number may proceed directly to handset approval, although Paystack
                    may occasionally require verification again.
                  </li>
                  <li>
                    <strong>Never ask for the payer&apos;s Mobile Money PIN.</strong> The payer must approve the payment privately on
                    their own phone.
                  </li>
                </ul>
                <p className="text-[11px] text-sky-800">If the parent is not with you, use Remote Payment Link below.</p>
              </div>

              {/* Authoritative Transaction Amount Disclosure */}
              {disclosure && Number(amount || 0) > 0 && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/50 p-3 space-y-1.5 text-xs" data-testid="momo-amount-disclosure">
                  <div className="flex items-center justify-between">
                    <span className="font-bold text-indigo-950 uppercase tracking-wider text-[10px]">
                      Transaction Amount Disclosure
                    </span>
                    <Badge variant="outline" className="text-[10px] bg-white border-indigo-200 text-indigo-800">
                      {disclosure.feePolicy === 'parent_borne' ? 'Parent Bears Charge' : 'School Bears Charge'}
                    </Badge>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>School Fee Amount (Credited to Student):</span>
                    <span className="font-bold text-slate-900">{cedi(disclosure.schoolFeePrincipalGhs)}</span>
                  </div>
                  <div className="flex justify-between text-slate-700">
                    <span>
                      {disclosure.feePolicy === 'parent_borne'
                        ? 'Processing Charge (Paid by Parent):'
                        : 'Est. Paystack Charge (Borne by School):'}
                    </span>
                    <span className="font-semibold text-slate-800">
                      {disclosure.feePolicy === 'parent_borne'
                        ? disclosure.paystackAlreadyChargesCustomer
                          ? 'Applied by Paystack at checkout'
                          : cedi(disclosure.parentProcessingChargeGhs)
                        : `${cedi(disclosure.estimatedProviderChargeGhs)} (GH₵0.00 to parent)`}
                    </span>
                  </div>
                  <div className="flex justify-between border-t border-indigo-200/70 pt-1.5 text-sm font-black text-indigo-950">
                    <span>Total Amount Payable by Parent:</span>
                    <span>{cedi(disclosure.totalPayableByParentGhs)}</span>
                  </div>
                  <p className="text-[10px] text-indigo-800/80">
                    Approved school policy (cannot be overridden per transaction). Student account receives full{' '}
                    <strong>{cedi(disclosure.studentAccountCreditGhs)}</strong>.
                  </p>
                </div>
              )}

              <label className="flex items-start gap-2 rounded-lg border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-700 cursor-pointer">
                <input
                  type="checkbox"
                  checked={consented}
                  onChange={e => setConsented(e.target.checked)}
                  className="mt-0.5"
                  data-testid="momo-consent-checkbox"
                />
                <span>
                  I confirm the parent has consented to pay{' '}
                  <strong>{cedi(disclosure ? disclosure.totalPayableByParentGhs : Number(amount || 0))}</strong>
                  {disclosure?.feePolicy === 'parent_borne' && disclosure.parentProcessingChargeGhs > 0
                    ? ` (School Fee ${cedi(disclosure.schoolFeePrincipalGhs)} + Processing Charge ${cedi(disclosure.parentProcessingChargeGhs)})`
                    : ''}{' '}
                  via Mobile Money.{' '}
                  <span className="text-slate-500">(Never ask for the parent&apos;s MoMo PIN or SMS code.)</span>
                </span>
              </label>

              {errorMsg && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={busy || !Number(amount)}
                  onClick={() => handleGenerateLink()}
                  className="text-xs gap-1.5"
                  title="Optional: send a payment link if the parent is not physically present"
                >
                  <Link2 className="h-3.5 w-3.5" /> Remote Payment Link
                </Button>
                <Button
                  type="button"
                  disabled={busy || !consented || !Number(amount) || !phone.trim()}
                  onClick={handleRequestMoMo}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5"
                  data-testid="momo-submit-btn"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}
                  Request Payment
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              {/* Clear Mavis-Friendly Payment Status Card */}
              <div className={`rounded-xl border p-4 space-y-2 ${STAGE_META[uiStage].boxClass}`} data-testid={`momo-stage-${uiStage}`}>
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-[10px] bg-white">
                    {activeRequest.reference}
                  </Badge>
                  <Badge className={STAGE_META[uiStage].badgeClass}>{STAGE_META[uiStage].label}</Badge>
                </div>

                {isPaid ? (
                  <div className="space-y-1 text-xs text-emerald-900">
                    <p className="font-bold flex items-center gap-1.5 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      {cedi(activeRequest.postResult?.studentCreditAmount || activeRequest.studentCreditAmount || Number(amount))}{' '}
                      credited automatically!
                    </p>
                    <p>
                      Receipt Reference: <strong>{activeRequest.postResult?.receiptId || 'Generated'}</strong>
                    </p>
                    <p className="text-[11px] text-emerald-800">
                      Posted to Online Till (does not affect physical cash drawer). Director collections updated.
                    </p>
                  </div>
                ) : uiStage === 'confirming' ? (
                  <div className="flex items-center gap-2 text-xs text-blue-900 font-medium">
                    <Loader2 className="h-4 w-4 animate-spin text-blue-600 shrink-0" />
                    <span>{STAGE_META[uiStage].guidance}</span>
                  </div>
                ) : uiStage === 'unsuccessful_or_cancelled' ? (
                  <div className="space-y-1 text-xs text-rose-900">
                    <p className="font-semibold flex items-center gap-1.5">
                      <XCircle className="h-4 w-4 text-rose-600 shrink-0" />
                      {customerCancelled
                        ? 'Customer closed the Paystack verification window before completing payment.'
                        : activeRequest.gatewayResponse || STAGE_META[uiStage].guidance}
                    </p>
                    <p className="text-[11px] text-rose-800">{STAGE_META[uiStage].guidance}</p>
                  </div>
                ) : (
                  <div className="space-y-1 text-xs text-slate-800 leading-relaxed">
                    <p className="font-medium">{STAGE_META[uiStage].guidance}</p>
                    {activeRequest.displayText && activeRequest.displayText !== STAGE_META[uiStage].guidance && (
                      <p className="text-[11px] text-slate-600">{activeRequest.displayText}</p>
                    )}
                  </div>
                )}
              </div>

              {/* Integrated Paystack Customer Verification Window Controls */}
              {!isPaid && !isTerminalClosed && (uiStage === 'customer_verification_required' || customerCancelled) && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2.5 text-xs">
                  <p className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-indigo-600" /> Paystack Customer Verification Window
                  </p>
                  <p className="text-indigo-900">
                    Opens Paystack&apos;s official secure checkout directly on this computer (no parent smartphone,
                    internet, or GAM EDU login needed; your accountant session stays isolated).
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {hasCustomerCheckoutWindow ? (
                      <Button
                        type="button"
                        size="sm"
                        className="bg-indigo-600 hover:bg-indigo-700 text-white font-bold text-xs gap-1.5"
                        data-testid="momo-open-paystack-window-btn"
                        onClick={() =>
                          void openPaystackCustomerWindow({
                            reference: activeRequest.reference,
                            accessCode: activeRequest.accessCode,
                            authorizationUrl: activeRequest.authorizationUrl,
                          })
                        }
                      >
                        <ExternalLink className="h-3.5 w-3.5" /> Open Paystack Verification Window
                      </Button>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleGenerateLink(activeRequest.reference)}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5"
                      >
                        <Link2 className="h-3.5 w-3.5" /> Open Verification Session
                      </Button>
                    )}
                    {generatedLink && (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        className="bg-white text-xs gap-1.5"
                        onClick={copyLink}
                        title="Optional: share link with a parent who is not physically present"
                      >
                        <Copy className="h-3.5 w-3.5" /> Copy Remote Link
                      </Button>
                    )}
                  </div>
                </div>
              )}

              {errorMsg && (
                <div className="rounded-lg border border-rose-200 bg-rose-50 p-2.5 text-xs text-rose-800 flex items-start gap-2">
                  <AlertTriangle className="h-4 w-4 shrink-0 mt-0.5" />
                  <span>{errorMsg}</span>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-1">
                {!isPaid ? (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={verifying}
                      onClick={() => checkStatus(activeRequest.reference)}
                      className="text-xs gap-1.5"
                    >
                      {verifying ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
                      Check Payment Status
                    </Button>
                    {isTerminalClosed && (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setActiveRequest(null);
                          setCustomerCancelled(false);
                          setErrorMsg(null);
                        }}
                        className="text-xs gap-1.5"
                      >
                        <RotateCcw className="h-3.5 w-3.5" /> Try Again
                      </Button>
                    )}
                  </div>
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => window.print()} className="text-xs gap-1.5">
                    <Printer className="h-3.5 w-3.5" /> Print Receipt
                  </Button>
                )}
                <Button type="button" size="sm" onClick={() => setOpen(false)} className="text-xs">
                  Close
                </Button>
              </div>
            </div>
          )}
        </div>
      </DialogContent>
    </Dialog>
  );
}
