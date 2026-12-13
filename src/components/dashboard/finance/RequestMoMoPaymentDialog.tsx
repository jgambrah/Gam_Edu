'use client';

/**
 * Accountant-Initiated "Request MoMo Payment" Dialog (Mavis Test Compliant).
 *
 * Simple 5-step cashier flow:
 *  1. Confirm student & authoritative outstanding balance
 *  2. Enter agreed payment amount
 *  3. Confirm/edit parent MoMo number & select provider (MTN / ATMoney / Telecel)
 *  4. Confirm parent consent -> click "Request MoMo Payment"
 *  5. Parent privately approves on handset (MTN/AT) or isolated Private Checkout (Telecel)
 *     -> GAM EDU verifies, credits student account, updates Online Till, and generates receipt.
 *
 * NEVER requests, collects, or stores parent PINs, OTPs, or voucher codes.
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
  RefreshCw,
  ShieldCheck,
  Smartphone,
  AlertTriangle,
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
    }
  }, [open, outstandingBalance, defaultPhone]);

  // Fetch authoritative school charge policy & amount disclosure before initiation (Sections 1-3)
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

  // Automatic status polling while dialog is open & awaiting authorisation (background recovery also runs server-side)
  useEffect(() => {
    if (!open || !activeRequest?.reference) return;
    const st = String(activeRequest.providerStatus || '');
    if (!['awaiting_authorisation', 'processing', 'requires_private_checkout', 'uncertain'].includes(st)) return;
    if (activeRequest.postingStatus === 'posted') return;
    const id = setInterval(() => {
      checkStatus(activeRequest.reference, true);
    }, 6000);
    return () => clearInterval(id);
  }, [open, activeRequest?.reference, activeRequest?.providerStatus, activeRequest?.postingStatus, checkStatus]);

  const handleRequestMoMo = async () => {
    if (!user || !schoolId || !studentId) return;
    setErrorMsg(null);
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
      setActiveRequest(data.result);
      if (data.result?.privateCheckoutToken && typeof window !== 'undefined') {
        setGeneratedLink(`${window.location.origin}/pay/req/${data.result.privateCheckoutToken}`);
      }
      if (data.result?.alreadyPaidByExistingRequest) {
        toast({
          title: 'Previous Payment Already Completed',
          description: data.result.displayText,
        });
        onPaid?.();
      } else {
        toast({ title: 'MoMo Request Created', description: data.result.displayText });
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
        displayText: 'Secure signed payment link generated. Open Private Checkout for the parent or share the link.',
      });
      toast({ title: 'Secure Payment Link Ready', description: 'Share with parent or open Private Checkout.' });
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

  const isPaid = activeRequest?.postingStatus === 'posted' || activeRequest?.postingStatus === 'reconciliation_exception';
  const needsCheckoutFallback =
    activeRequest?.providerStatus === 'requires_private_checkout' ||
    activeRequest?.providerStatus === 'unsupported_auth_requires_checkout';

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
      <DialogContent className="sm:max-w-[520px]">
        <DialogHeader>
          <DialogTitle className="flex items-center gap-2">
            <Smartphone className="h-5 w-5 text-emerald-600" /> Request MoMo Payment (Paystack)
          </DialogTitle>
          <DialogDescription>
            Send a Mobile Money payment prompt directly to the parent&apos;s phone. Verified payments credit the
            student&apos;s account and Online Till automatically — do not record manually again.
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

          {!activeRequest ? (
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
                <Label className="text-xs font-bold">Mobile Money Provider</Label>
                <div className="grid grid-cols-3 gap-2">
                  {(
                    [
                      ['mtn', 'MTN MoMo', 'Phone prompt'],
                      ['atl', 'ATMoney', 'Phone prompt'],
                      ['vod', 'Telecel Cash', 'Private checkout'],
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

              {/* Authoritative Transaction Amount Disclosure (Sections 1, 2 & 3) */}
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
                  I confirm the parent has consented to pay the total amount of{' '}
                  <strong>{cedi(disclosure ? disclosure.totalPayableByParentGhs : Number(amount || 0))}</strong>
                  {disclosure?.feePolicy === 'parent_borne' && disclosure.parentProcessingChargeGhs > 0
                    ? ` (School Fee ${cedi(disclosure.schoolFeePrincipalGhs)} + Processing Charge ${cedi(disclosure.parentProcessingChargeGhs)})`
                    : ''}{' '}
                  via Mobile Money.{' '}
                  <span className="text-slate-500">(Never ask for or enter the parent&apos;s PIN, OTP, or voucher.)</span>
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
                >
                  <Link2 className="h-3.5 w-3.5" /> Send Payment Link
                </Button>
                <Button
                  type="button"
                  disabled={busy || !consented || !Number(amount) || !phone.trim()}
                  onClick={handleRequestMoMo}
                  className="bg-emerald-600 hover:bg-emerald-700 text-white font-bold text-xs gap-1.5"
                  data-testid="momo-submit-btn"
                >
                  {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Smartphone className="h-3.5 w-3.5" />}
                  {provider === 'vod' ? 'Start Telecel Private Checkout' : 'Request MoMo Payment'}
                </Button>
              </div>
            </div>
          ) : (
            <div className="space-y-3">
              <div
                className={`rounded-xl border p-4 space-y-2 ${
                  isPaid
                    ? 'border-emerald-300 bg-emerald-50/70'
                    : activeRequest.providerStatus === 'failed' || activeRequest.providerStatus === 'expired'
                    ? 'border-rose-200 bg-rose-50/70'
                    : 'border-amber-200 bg-amber-50/70'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <Badge variant="outline" className="font-mono text-[10px] bg-white">
                    {activeRequest.reference}
                  </Badge>
                  <Badge
                    className={
                      isPaid
                        ? 'bg-emerald-600 text-white'
                        : activeRequest.providerStatus === 'failed' || activeRequest.providerStatus === 'expired'
                        ? 'bg-rose-600 text-white'
                        : 'bg-amber-600 text-white'
                    }
                  >
                    {isPaid ? 'Confirmed & Posted' : String(activeRequest.providerStatus || 'pending').replace(/_/g, ' ')}
                  </Badge>
                </div>

                {isPaid ? (
                  <div className="space-y-1 text-xs text-emerald-900">
                    <p className="font-bold flex items-center gap-1.5 text-sm">
                      <CheckCircle2 className="h-4 w-4 text-emerald-600" />
                      {cedi(activeRequest.postResult?.studentCreditAmount || activeRequest.studentCreditAmount || Number(amount))}{' '}
                      credited automatically!
                    </p>
                    <p>Receipt Reference: <strong>{activeRequest.postResult?.receiptId || 'Generated'}</strong></p>
                    <p className="text-[11px] text-emerald-800">
                      Posted to Online Till (does not affect physical cash drawer). Receipt sent to parent.
                    </p>
                  </div>
                ) : (
                  <p className="text-xs text-slate-800 leading-relaxed">{activeRequest.displayText}</p>
                )}
              </div>

              {/* PAY-007 Isolated Private Checkout / Payment Link Fallback */}
              {!isPaid && needsCheckoutFallback && (
                <div className="rounded-xl border border-indigo-200 bg-indigo-50/60 p-3 space-y-2 text-xs">
                  <p className="font-bold text-indigo-950 flex items-center gap-1.5">
                    <ShieldCheck className="h-4 w-4 text-indigo-600" /> Private Parent Checkout (Isolated Screen)
                  </p>
                  <p className="text-indigo-900">
                    Opens a dedicated single-payment screen with no access to other students or school reports.
                  </p>
                  <div className="flex flex-wrap gap-2">
                    {generatedLink ? (
                      <>
                        <Button
                          type="button"
                          size="sm"
                          className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5"
                          onClick={() => window.open(generatedLink, '_blank', 'noopener,noreferrer')}
                        >
                          <ExternalLink className="h-3.5 w-3.5" /> Open Isolated Checkout
                        </Button>
                        <Button type="button" size="sm" variant="outline" className="bg-white text-xs gap-1.5" onClick={copyLink}>
                          <Copy className="h-3.5 w-3.5" /> Copy Link
                        </Button>
                      </>
                    ) : (
                      <Button
                        type="button"
                        size="sm"
                        disabled={busy}
                        onClick={() => handleGenerateLink(activeRequest.reference)}
                        className="bg-indigo-600 hover:bg-indigo-700 text-white text-xs gap-1.5"
                      >
                        <Link2 className="h-3.5 w-3.5" /> Create Private Checkout Session
                      </Button>
                    )}
                  </div>
                </div>
              )}

              <div className="flex items-center justify-between pt-1">
                {!isPaid ? (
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
                ) : (
                  <Button type="button" size="sm" variant="outline" onClick={() => window.print()} className="text-xs">
                    Print Receipt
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
