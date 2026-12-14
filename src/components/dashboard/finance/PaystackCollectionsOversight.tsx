'use client';

/**
 * Director's Paystack Collections & Settlements Oversight (Sections 4–12).
 *
 * Mounted inside the existing Finance Dashboard (`src/app/dashboard/accounts/page.tsx`).
 * Reuses `paymentRequests`, `paystackSettlements`, and the dedicated Online Till (`tills/online-{schoolId}`).
 *
 * Financial & Accounting Safeguards:
 *  - Pending/failed requests are strictly excluded from successful totals.
 *  - Successful-at-Paystack / internally unposted payments are isolated as operational exceptions.
 *  - Expected settlements are explicitly labelled as ESTIMATED (never confirmed bank receipt).
 *  - Provider-reported settlements (`provider_reported_settled`) are strictly distinct from
 *    bank-confirmed receipts (`reconciled` / `reconciliation_exception`).
 *  - Confirming a settlement NEVER credits student accounts a second time or alters student balances.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog';
import {
  AlertTriangle,
  Banknote,
  CalendarClock,
  CheckCircle2,
  Download,
  Filter,
  Loader2,
  Printer,
  RefreshCw,
  ShieldCheck,
  Smartphone,
  Wallet,
} from 'lucide-react';
import {
  exportPaystackReportCsv,
  fromPesewas,
  type CollectionReportRow,
  type DailyCollectionSummary,
  type MorningSettlementSummary,
  type PaystackSettlementBatchDoc,
  type SettlementForecastBucket,
} from '@/lib/paystack-settlement-service';

const cedi = (n: number) => `GH₵${Number(n || 0).toLocaleString('en-GH', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;

interface CollectionsPayload {
  todayIso: string;
  historicalUnavailable?: boolean;
  historicalStatus?: {
    available: boolean;
    unavailable: boolean;
    warning: string | null;
    diagnosticCode: string | null;
  };
  morningSummary: MorningSettlementSummary;
  dailySummary: DailyCollectionSummary;
  forecast: SettlementForecastBucket[];
  rows: CollectionReportRow[];
  unpostedExceptions: CollectionReportRow[];
  settlementBatches: PaystackSettlementBatchDoc[];
  onlineTill: {
    id: string;
    name: string;
    expectedNetSettlementTotal: number;
    confirmedSettlementTotal: number;
    totalCollectedGross: number;
  } | null;
  schoolPolicyConfig: {
    paystackFeePolicy: 'school_borne' | 'parent_borne';
    paystackFeeRatePercent: number;
    paystackAlreadyChargesCustomer: boolean;
    settlementDelayWorkingDays: number;
    payoutThresholdGhs: number;
  };
}

export function PaystackCollectionsOversight({ schoolId }: { schoolId: string }) {
  const { user } = useUser();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [data, setData] = useState<CollectionsPayload | null>(null);
  const [viewMode, setViewMode] = useState<'summary' | 'detailed'>('detailed');

  // Section 11 Filters
  const [collectionDateFrom, setCollectionDateFrom] = useState('');
  const [collectionDateTo, setCollectionDateTo] = useState('');
  const [expectedSettlementDateFrom, setExpectedSettlementDateFrom] = useState('');
  const [expectedSettlementDateTo, setExpectedSettlementDateTo] = useState('');
  const [actualSettlementDateFrom, setActualSettlementDateFrom] = useState('');
  const [actualSettlementDateTo, setActualSettlementDateTo] = useState('');
  const [mobileMoneyOnly, setMobileMoneyOnly] = useState(false);
  const [network, setNetwork] = useState('all');
  const [channel, setChannel] = useState('all');
  const [feePolicy, setFeePolicy] = useState('all');
  const [settlementStatus, setSettlementStatus] = useState('all');
  const [transactionStatus, setTransactionStatus] = useState('successful');
  const [initiatedBy, setInitiatedBy] = useState('');

  // Controlled Manual Bank-Statement Confirmation Modal (Section 9 & 10)
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [confirmBusy, setConfirmBusy] = useState(false);
  const [confirmBatchId, setConfirmBatchId] = useState('');
  const [confirmSettlementDate, setConfirmSettlementDate] = useState('');
  const [confirmExpectedGross, setConfirmExpectedGross] = useState('0');
  const [confirmExpectedFees, setConfirmExpectedFees] = useState('0');
  const [confirmActualReceipt, setConfirmActualReceipt] = useState('');
  const [confirmBankRef, setConfirmBankRef] = useState('');
  const [confirmActualDate, setConfirmActualDate] = useState('');
  const [confirmRefs, setConfirmRefs] = useState<string[]>([]);
  const [confirmNotes, setConfirmNotes] = useState('');

  const loadData = useCallback(async () => {
    if (!user || !schoolId) return;
    setLoading(true);
    try {
      const token = await user.getIdToken();
      const qs = new URLSearchParams({ schoolId });
      if (collectionDateFrom) qs.set('collectionDateFrom', collectionDateFrom);
      if (collectionDateTo) qs.set('collectionDateTo', collectionDateTo);
      if (expectedSettlementDateFrom) qs.set('expectedSettlementDateFrom', expectedSettlementDateFrom);
      if (expectedSettlementDateTo) qs.set('expectedSettlementDateTo', expectedSettlementDateTo);
      if (actualSettlementDateFrom) qs.set('actualSettlementDateFrom', actualSettlementDateFrom);
      if (actualSettlementDateTo) qs.set('actualSettlementDateTo', actualSettlementDateTo);
      if (mobileMoneyOnly) qs.set('mobileMoneyOnly', 'true');
      if (network !== 'all') qs.set('network', network);
      if (channel !== 'all') qs.set('channel', channel);
      if (feePolicy !== 'all') qs.set('feePolicy', feePolicy);
      if (settlementStatus !== 'all') qs.set('settlementStatus', settlementStatus);
      if (transactionStatus !== 'all') qs.set('transactionStatus', transactionStatus);
      if (initiatedBy.trim()) qs.set('initiatedBy', initiatedBy.trim());

      const res = await fetch(`/api/finance/paystack/collections?${qs.toString()}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Could not load Paystack collections.');
      setData(json);
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Paystack Collections Error', description: e?.message || 'Load failed.' });
    } finally {
      setLoading(false);
    }
  }, [
    user,
    schoolId,
    collectionDateFrom,
    collectionDateTo,
    expectedSettlementDateFrom,
    expectedSettlementDateTo,
    actualSettlementDateFrom,
    actualSettlementDateTo,
    mobileMoneyOnly,
    network,
    channel,
    feePolicy,
    settlementStatus,
    transactionStatus,
    initiatedBy,
    toast,
  ]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSyncPaystackSettlements = async () => {
    if (!user || !schoolId) return;
    setSyncing(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/paystack/settlements/sync', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ schoolId }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Could not sync Paystack settlements.');
      toast({
        title: 'Paystack Settlements Synced',
        description: `${json.syncedCount} provider-reported batch(es) synced. Confirm against bank statement to reconcile.`,
      });
      loadData();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Settlement Sync Unavailable', description: e?.message });
    } finally {
      setSyncing(false);
    }
  };

  const openConfirmForForecast = (b: SettlementForecastBucket) => {
    setConfirmBatchId('');
    setConfirmSettlementDate(b.expectedSettlementDate);
    setConfirmActualDate(data?.todayIso || b.expectedSettlementDate);
    setConfirmExpectedGross(b.grossCollectionsGhs.toFixed(2));
    setConfirmExpectedFees(b.processingChargesGhs.toFixed(2));
    setConfirmActualReceipt(b.expectedNetProceedsGhs.toFixed(2));
    setConfirmBankRef('');
    setConfirmRefs(b.references);
    setConfirmNotes('');
    setConfirmOpen(true);
  };

  const openConfirmForBatch = (b: PaystackSettlementBatchDoc) => {
    setConfirmBatchId(b.id);
    setConfirmSettlementDate(b.settlementDate);
    setConfirmActualDate(b.actualBankReceiptDate || b.settlementDate);
    setConfirmExpectedGross(fromPesewas(b.expectedGrossPesewas).toFixed(2));
    setConfirmExpectedFees(fromPesewas(b.expectedFeesPesewas).toFixed(2));
    setConfirmActualReceipt(
      b.actualConfirmedReceiptPesewas != null
        ? fromPesewas(b.actualConfirmedReceiptPesewas).toFixed(2)
        : fromPesewas(b.providerReportedNetPesewas ?? b.expectedNetPesewas).toFixed(2),
    );
    setConfirmBankRef(b.bankStatementReference || '');
    setConfirmRefs(b.transactionReferences || []);
    setConfirmNotes(b.notes || '');
    setConfirmOpen(true);
  };

  const handleConfirmBankReceipt = async () => {
    if (!user || !schoolId) return;
    setConfirmBusy(true);
    try {
      const token = await user.getIdToken();
      const res = await fetch('/api/finance/paystack/settlements/confirm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          schoolId,
          batchId: confirmBatchId || undefined,
          settlementDate: confirmSettlementDate,
          actualBankReceiptDate: confirmActualDate || confirmSettlementDate,
          expectedGrossGhs: Number(confirmExpectedGross || 0),
          expectedFeesGhs: Number(confirmExpectedFees || 0),
          actualConfirmedReceiptGhs: Number(confirmActualReceipt || 0),
          bankStatementReference: confirmBankRef,
          transactionReferences: confirmRefs,
          notes: confirmNotes,
        }),
      });
      const json = await res.json();
      if (!res.ok) throw new Error(json?.error || 'Could not confirm bank receipt.');
      toast({
        title:
          json.result?.status === 'reconciled'
            ? 'Settlement Reconciled (GH₵0.00 Variance)'
            : 'Settlement Recorded with Reconciliation Exception',
        description: `Expected ${cedi(json.result?.expectedNetGhs)} vs Actual ${cedi(json.result?.actualConfirmedReceiptGhs)} (Difference: ${cedi(json.result?.reconciliationDifferenceGhs)}). Student balances were NOT modified.`,
      });
      setConfirmOpen(false);
      loadData();
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Confirmation Failed', description: e?.message });
    } finally {
      setConfirmBusy(false);
    }
  };

  const handleExportCsv = () => {
    if (!data) return;
    const csv = exportPaystackReportCsv(data.rows);
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `paystack-collections-${data.todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const morning = data?.morningSummary;
  const daily = data?.dailySummary;
  const expectedNetModal = useMemo(
    () => Math.max(0, Number(confirmExpectedGross || 0) - Number(confirmExpectedFees || 0)),
    [confirmExpectedGross, confirmExpectedFees],
  );
  const modalVariance = useMemo(
    () => Number(confirmActualReceipt || 0) - expectedNetModal,
    [confirmActualReceipt, expectedNetModal],
  );

  return (
    <div className="space-y-6 pb-16" data-testid="paystack-collections-oversight">
      {/* Header & Top Actions */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="text-xl font-black text-slate-900 flex items-center gap-2">
            <Wallet className="h-5 w-5 text-emerald-600" />
            Paystack Collections &amp; Settlements Oversight
          </h2>
          <p className="text-xs text-slate-600 mt-0.5">
            Dedicated Online Till tracking (completely separate from physical cashier cash). Active policy:{' '}
            <strong>
              {data?.schoolPolicyConfig?.paystackFeePolicy === 'parent_borne'
                ? 'Parent bears Paystack transaction charges'
                : 'School bears Paystack transaction charges'}
            </strong>
            .
          </p>
          {data?.schoolPolicyConfig?.paystackFeePolicy === 'parent_borne' &&
            data?.schoolPolicyConfig?.paystackAlreadyChargesCustomer && (
              <p className="text-[11px] text-amber-800 bg-amber-50 border border-amber-200 rounded-md px-2.5 py-1 mt-1.5 inline-block" data-testid="paystack-double-charge-flag-note">
                <strong>Policy note:</strong> &ldquo;Paystack already charges customer&rdquo; is ON, so GAM EDU does not add gross-up. If Paystack is deducting processing fees from the school&apos;s settlement instead of charging the parent, turn that switch OFF in Paystack Policy Settings.
              </p>
            )}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <Button variant="outline" size="sm" onClick={loadData} disabled={loading} className="text-xs gap-1.5">
            {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <RefreshCw className="h-3.5 w-3.5" />}
            Refresh
          </Button>
          <Button
            variant="outline"
            size="sm"
            onClick={handleSyncPaystackSettlements}
            disabled={syncing}
            className="text-xs gap-1.5 border-indigo-200 text-indigo-800 hover:bg-indigo-50"
          >
            {syncing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <CalendarClock className="h-3.5 w-3.5" />}
            Sync Paystack Settlements
          </Button>
          <Button variant="outline" size="sm" onClick={() => window.print()} className="text-xs gap-1.5">
            <Printer className="h-3.5 w-3.5" /> Print
          </Button>
          <Button variant="default" size="sm" onClick={handleExportCsv} disabled={!data?.rows?.length} className="text-xs gap-1.5 bg-emerald-600 hover:bg-emerald-700">
            <Download className="h-3.5 w-3.5" /> Export Excel (CSV)
          </Button>
        </div>
      </div>

      {/* PAY-F12: Explicit Incomplete-Data Warning when Historical Query Fails */}
      {data?.historicalUnavailable && (
        <div
          role="alert"
          className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-xs text-amber-950 flex items-start gap-2.5"
        >
          <AlertTriangle className="h-4 w-4 text-amber-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">Incomplete Historical Collections Data</p>
            <p className="mt-0.5">
              {data.historicalStatus?.warning ||
                'Historical legacy Paystack receipts could not be loaded. Totals shown reflect active paymentRequests only.'}
            </p>
            {data.historicalStatus?.diagnosticCode && (
              <p className="text-[10px] text-amber-800/80 mt-1 font-mono">
                Diagnostic code: {data.historicalStatus.diagnosticCode}
              </p>
            )}
          </div>
        </div>
      )}

      {/* Section 8: Director's Morning Settlement Summary */}
      {morning && (
        <Card className="border-emerald-200 bg-gradient-to-br from-emerald-50/70 via-white to-slate-50 shadow-sm">
          <CardHeader className="pb-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="text-base font-black text-emerald-950 flex items-center gap-2">
                  <Banknote className="h-4 w-4 text-emerald-600" />
                  Morning Settlement Summary — {morning.todayIso}
                </CardTitle>
                <CardDescription className="text-xs text-emerald-800/80">
                  Daily cash-flow forecast from Paystack (estimated working-day payout — not confirmed bank receipt until verified against bank statement).
                </CardDescription>
              </div>
              <Badge variant="outline" className="bg-amber-50 border-amber-300 text-amber-900 text-[10px] font-bold">
                ESTIMATED PAYOUT — CONFIRM VIA BANK STATEMENT
              </Badge>
            </div>
          </CardHeader>
          <CardContent>
            <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
              <div className="rounded-xl bg-white border border-emerald-200 p-3">
                <p className="text-[10px] font-bold uppercase text-emerald-700">Expected Today (Net)</p>
                <p className="text-lg font-black text-emerald-950 mt-0.5">{cedi(morning.expectedTodayNetGhs)}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">
                  {morning.expectedTodayTxCount} tx · Period:{' '}
                  {morning.collectionPeriodFrom
                    ? `${morning.collectionPeriodFrom}${morning.collectionPeriodTo && morning.collectionPeriodTo !== morning.collectionPeriodFrom ? ` → ${morning.collectionPeriodTo}` : ''}`
                    : 'None'}
                </p>
              </div>
              <div className="rounded-xl bg-white border border-slate-200 p-3">
                <p className="text-[10px] font-bold uppercase text-slate-500">Gross / Charges Today</p>
                <p className="text-sm font-black text-slate-900 mt-0.5">{cedi(morning.expectedTodayGrossGhs)}</p>
                <p className="text-[10px] text-rose-700 mt-0.5">Charges: {cedi(morning.expectedTodayChargesGhs)}</p>
              </div>
              <div className="rounded-xl bg-white border border-amber-200 p-3">
                <p className="text-[10px] font-bold uppercase text-amber-700">Previously Overdue</p>
                <p className="text-sm font-black text-amber-900 mt-0.5">{cedi(morning.previouslyOverdueNetGhs)}</p>
                <p className="text-[10px] text-amber-700 mt-0.5">{morning.previouslyOverdueCount} unsettled tx(s)</p>
              </div>
              <div className="rounded-xl bg-white border border-indigo-200 p-3">
                <p className="text-[10px] font-bold uppercase text-indigo-700">Confirmed Bank Receipts</p>
                <p className="text-sm font-black text-indigo-950 mt-0.5">{cedi(morning.confirmedSettlementsGhs)}</p>
                <p className="text-[10px] text-slate-500 mt-0.5">Bank-statement verified</p>
              </div>
              <div className="rounded-xl bg-white border border-rose-200 p-3">
                <p className="text-[10px] font-bold uppercase text-rose-700">Reconciliation Exceptions</p>
                <p className="text-sm font-black text-rose-900 mt-0.5">
                  {morning.unresolvedReconciliationExceptionsCount} ({cedi(morning.unresolvedReconciliationVarianceGhs)})
                </p>
                <p className="text-[10px] text-rose-700 mt-0.5">
                  Unposted paid tx: {morning.unpostedSuccessfulPaymentsCount}
                </p>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Operational Exception Alert (Section 5: Successful at Paystack but internally unposted) */}
      {data && data.unpostedExceptions.length > 0 && (
        <div className="rounded-xl border border-rose-300 bg-rose-50 p-4 flex items-start gap-3 text-xs text-rose-950">
          <AlertTriangle className="h-5 w-5 text-rose-600 shrink-0 mt-0.5" />
          <div>
            <p className="font-bold">
              Operational Exception: {data.unpostedExceptions.length} payment(s) succeeded at Paystack but are NOT yet posted internally.
            </p>
            <p className="text-rose-800 mt-0.5">
              These transactions are excluded from reconciled collection totals until automatic or manual recovery completes posting.
            </p>
          </div>
        </div>
      )}

      {/* Section 5: Daily Collection Summary KPIs */}
      {daily && (
        <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3 text-xs">
          {[
            ['Successful Payments', `${daily.successfulCount}`, 'Posted & verified only'],
            ['Principal Credited', cedi(daily.totalPrincipalGhs), '100% credited to students'],
            ['Gross Paid by Parents', cedi(daily.totalGrossPaidGhs), 'All Paystack channels'],
            ['Processing Charges', cedi(daily.totalProcessingChargesGhs), `School: ${cedi(daily.chargesBorneBySchoolGhs)} · Parent: ${cedi(daily.chargesBorneByParentsGhs)}`],
            ['Expected Net Settlement', cedi(daily.expectedNetSettlementGhs), `Confirmed: ${cedi(daily.confirmedActualSettlementGhs)} · Outstanding: ${cedi(daily.outstandingSettlementsGhs)} · Diff: ${cedi(daily.reconciliationDifferenceGhs)}`],
          ].map(([title, value, sub]) => (
            <Card key={title} className="border-slate-200">
              <CardContent className="p-3.5">
                <p className="text-[10px] font-bold uppercase tracking-wider text-slate-500">{title}</p>
                <p className="text-base font-black text-slate-900 mt-1">{value}</p>
                <p className="text-[10px] text-slate-500 mt-1 leading-snug">{sub}</p>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Section 7 & 10: Expected Settlement Forecast + Settlement Batches Reconciliation */}
      <div className="grid lg:grid-cols-2 gap-4">
        <Card className="border-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <CalendarClock className="h-4 w-4 text-indigo-600" />
              Expected Settlement Forecast (Working Days)
            </CardTitle>
            <CardDescription className="text-xs">
              Accounts for weekends, Ghanaian public holidays, payout thresholds, and overdue payouts. Estimated only — never bank confirmed.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-y text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="p-2.5 text-left">Expected Date</th>
                  <th className="p-2.5 text-right">Tx</th>
                  <th className="p-2.5 text-right">Gross</th>
                  <th className="p-2.5 text-right">Charges</th>
                  <th className="p-2.5 text-right">Expected Net</th>
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {!data?.forecast?.length ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-slate-500">
                      No unsettled Paystack collections pending payout.
                    </td>
                  </tr>
                ) : (
                  data.forecast.map((b) => (
                    <tr key={b.expectedSettlementDate} className="hover:bg-slate-50/70">
                      <td className="p-2.5 font-semibold text-slate-900">
                        <div>{b.expectedSettlementDate}</div>
                        <div className="flex gap-1 mt-0.5">
                          <Badge variant="outline" className="text-[9px] bg-slate-50">Estimated</Badge>
                          {b.isOverdue && <Badge className="text-[9px] bg-amber-100 text-amber-900 border-amber-300">Overdue</Badge>}
                          {b.deferredBelowThreshold && <Badge className="text-[9px] bg-purple-100 text-purple-900 border-purple-300">Below Threshold</Badge>}
                        </div>
                      </td>
                      <td className="p-2.5 text-right">{b.transactionCount}</td>
                      <td className="p-2.5 text-right">{cedi(b.grossCollectionsGhs)}</td>
                      <td className="p-2.5 text-right text-rose-700">{cedi(b.processingChargesGhs)}</td>
                      <td className="p-2.5 text-right font-bold text-emerald-800">{cedi(b.expectedNetProceedsGhs)}</td>
                      <td className="p-2.5 text-right">
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => openConfirmForForecast(b)}>
                          Confirm Receipt
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>

        <Card className="border-slate-200">
          <CardHeader className="pb-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <ShieldCheck className="h-4 w-4 text-emerald-600" />
              Settlement Batches &amp; Bank Reconciliation
            </CardTitle>
            <CardDescription className="text-xs">
              Provider-reported payouts vs bank-statement confirmed receipts. Variances are retained without altering student accounts.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-0 overflow-x-auto">
            <table className="w-full text-xs">
              <thead className="bg-slate-50 border-y text-[10px] uppercase text-slate-500">
                <tr>
                  <th className="p-2.5 text-left">Date / Ref</th>
                  <th className="p-2.5 text-right">Expected Net</th>
                  <th className="p-2.5 text-right">Actual Bank</th>
                  <th className="p-2.5 text-right">Difference</th>
                  <th className="p-2.5 text-left">Status</th>
                  <th className="p-2.5 text-right">Action</th>
                </tr>
              </thead>
              <tbody className="divide-y">
                {!data?.settlementBatches?.length ? (
                  <tr>
                    <td colSpan={6} className="p-4 text-center text-slate-500">
                      No settlement batches recorded yet. Sync from Paystack or confirm directly from a forecast bucket.
                    </td>
                  </tr>
                ) : (
                  data.settlementBatches.map((b) => (
                    <tr key={b.id} className="hover:bg-slate-50/70">
                      <td className="p-2.5">
                        <div className="font-semibold text-slate-900">{b.settlementDate}</div>
                        <div className="text-[10px] text-slate-500">{b.bankStatementReference || b.paystackSettlementId || b.id}</div>
                      </td>
                      <td className="p-2.5 text-right">{cedi(fromPesewas(b.expectedNetPesewas))}</td>
                      <td className="p-2.5 text-right font-semibold">
                        {b.actualConfirmedReceiptPesewas != null ? cedi(fromPesewas(b.actualConfirmedReceiptPesewas)) : '—'}
                      </td>
                      <td className="p-2.5 text-right font-bold">
                        {b.reconciliationDifferencePesewas != null ? cedi(fromPesewas(b.reconciliationDifferencePesewas)) : '—'}
                      </td>
                      <td className="p-2.5">
                        <Badge
                          variant="outline"
                          className={
                            b.status === 'reconciled'
                              ? 'bg-emerald-50 text-emerald-800 border-emerald-200 text-[10px]'
                              : b.status === 'reconciliation_exception'
                                ? 'bg-rose-50 text-rose-800 border-rose-200 text-[10px]'
                                : 'bg-amber-50 text-amber-800 border-amber-200 text-[10px]'
                          }
                        >
                          {b.status === 'provider_reported_settled'
                            ? 'Provider Reported (Unconfirmed)'
                            : b.status === 'reconciled'
                              ? 'Reconciled'
                              : b.status === 'reconciliation_exception'
                                ? 'Variance Exception'
                                : 'Bank Confirmed'}
                        </Badge>
                      </td>
                      <td className="p-2.5 text-right">
                        <Button size="sm" variant="outline" className="h-7 text-[11px]" onClick={() => openConfirmForBatch(b)}>
                          {b.status === 'reconciled' ? 'View' : 'Confirm'}
                        </Button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </CardContent>
        </Card>
      </div>

      {/* Section 11: Report Filters */}
      <Card className="border-slate-200">
        <CardHeader className="pb-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <CardTitle className="text-sm font-bold flex items-center gap-2">
              <Filter className="h-4 w-4 text-slate-600" />
              Transaction-Level Collection Report
            </CardTitle>
            <div className="flex items-center gap-2">
              <Button
                size="sm"
                variant={mobileMoneyOnly ? 'default' : 'outline'}
                onClick={() => setMobileMoneyOnly((v) => !v)}
                className="h-7 text-xs gap-1"
              >
                <Smartphone className="h-3.5 w-3.5" /> Mobile Money Only
              </Button>
              <Button
                size="sm"
                variant={viewMode === 'summary' ? 'default' : 'outline'}
                onClick={() => setViewMode('summary')}
                className="h-7 text-xs"
              >
                Summary
              </Button>
              <Button
                size="sm"
                variant={viewMode === 'detailed' ? 'default' : 'outline'}
                onClick={() => setViewMode('detailed')}
                className="h-7 text-xs"
              >
                Detailed
              </Button>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Quick Transaction Outcome Filter Pills (Default: Successful Collections) */}
          <div className="flex flex-wrap items-center gap-1.5 text-xs" data-testid="paystack-outcome-filter-bar">
            {[
              { id: 'successful', label: 'Successful Collections' },
              { id: 'all', label: 'All Attempts' },
              { id: 'successful_posted', label: 'Successful & Posted' },
              { id: 'successful_unposted', label: 'Successful (Unposted)' },
              { id: 'pending', label: 'Pending' },
              { id: 'failed', label: 'Failed' },
              { id: 'expired', label: 'Expired' },
            ].map((opt) => (
              <Button
                key={opt.id}
                type="button"
                size="sm"
                variant={transactionStatus === opt.id ? 'default' : 'outline'}
                onClick={() => setTransactionStatus(opt.id)}
                className="h-7 text-[11px]"
                data-testid={`paystack-filter-${opt.id}`}
              >
                {opt.label}
              </Button>
            ))}
          </div>

          <div className="grid grid-cols-2 md:grid-cols-4 lg:grid-cols-6 gap-2 text-xs">
            <div>
              <Label className="text-[10px] text-slate-500">Collection From</Label>
              <Input type="date" value={collectionDateFrom} onChange={(e) => setCollectionDateFrom(e.target.value)} className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-slate-500">Collection To</Label>
              <Input type="date" value={collectionDateTo} onChange={(e) => setCollectionDateTo(e.target.value)} className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-slate-500">Expected Settle From</Label>
              <Input type="date" value={expectedSettlementDateFrom} onChange={(e) => setExpectedSettlementDateFrom(e.target.value)} className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-slate-500">Actual Settle From</Label>
              <Input type="date" value={actualSettlementDateFrom} onChange={(e) => setActualSettlementDateFrom(e.target.value)} className="h-8 text-xs" />
            </div>
            <div>
              <Label className="text-[10px] text-slate-500">Network / Method</Label>
              <select value={network} onChange={(e) => setNetwork(e.target.value)} className="h-8 w-full rounded-md border px-2 text-xs bg-white">
                <option value="all">All Networks</option>
                <option value="mtn">MTN MoMo</option>
                <option value="atl">ATMoney</option>
                <option value="vod">Telecel Cash</option>
                <option value="card">Card</option>
                <option value="bank">Bank</option>
              </select>
            </div>
            <div>
              <Label className="text-[10px] text-slate-500">Initiation Channel</Label>
              <select value={channel} onChange={(e) => setChannel(e.target.value)} className="h-8 w-full rounded-md border px-2 text-xs bg-white">
                <option value="all">All Channels</option>
                <option value="accountant_momo">Accountant MoMo</option>
                <option value="parent_portal">Parent Portal Pay Now</option>
                <option value="payment_link">Secure Payment Link</option>
                <option value="historical_legacy">Historical Paystack (Legacy)</option>
                <option value="other">Other Paystack</option>
              </select>
            </div>
            <div>
              <Label className="text-[10px] text-slate-500">Charge Policy</Label>
              <select value={feePolicy} onChange={(e) => setFeePolicy(e.target.value)} className="h-8 w-full rounded-md border px-2 text-xs bg-white">
                <option value="all">All Policies</option>
                <option value="school_borne">School Bears Charges</option>
                <option value="parent_borne">Parent Bears Charges</option>
              </select>
            </div>
            <div>
              <Label className="text-[10px] text-slate-500">Settlement Status</Label>
              <select value={settlementStatus} onChange={(e) => setSettlementStatus(e.target.value)} className="h-8 w-full rounded-md border px-2 text-xs bg-white">
                <option value="all">All Statuses</option>
                <option value="pending_settlement">Pending Settlement</option>
                <option value="provider_reported_settled">Provider Reported</option>
                <option value="reconciled">Reconciled</option>
                <option value="reconciliation_exception">Variance Exception</option>
                <option value="historical_unverified">Historical (Unverified)</option>
                <option value="historical_reversed">Historical (Reversed — Accounting)</option>
              </select>
            </div>
            <div className="col-span-2">
              <Label className="text-[10px] text-slate-500">Initiating Accountant</Label>
              <Input
                value={initiatedBy}
                onChange={(e) => setInitiatedBy(e.target.value)}
                placeholder="Filter by accountant name or UID"
                className="h-8 text-xs"
              />
            </div>
          </div>

          {viewMode === 'detailed' && (
            <div className="overflow-x-auto border rounded-lg">
              <table className="w-full text-[11px]">
                <thead className="bg-slate-50 border-b text-[10px] uppercase text-slate-500">
                  <tr>
                    <th className="p-2 text-left">Date / Time</th>
                    <th className="p-2 text-left">Student</th>
                    <th className="p-2 text-left">Ref / Receipt</th>
                    <th className="p-2 text-left">Channel / Staff</th>
                    <th className="p-2 text-left">Network / Phone</th>
                    <th className="p-2 text-right">Requested Principal</th>
                    <th className="p-2 text-right">Actual Gross Paid</th>
                    <th className="p-2 text-right">Charge</th>
                    <th className="p-2 text-left">Policy</th>
                    <th className="p-2 text-right">Student Credit</th>
                    <th className="p-2 text-right">Expected Net</th>
                    <th className="p-2 text-left">Statuses / Batch</th>
                  </tr>
                </thead>
                <tbody className="divide-y">
                  {!data?.rows?.length ? (
                    <tr>
                      <td colSpan={12} className="p-6 text-center text-slate-500">
                        No Paystack transactions match the selected filters.
                      </td>
                    </tr>
                  ) : (
                    data.rows.map((r) => (
                      <tr key={r.reference} className="hover:bg-slate-50/70">
                        <td className="p-2 whitespace-nowrap">{r.paidAt ? r.paidAt.slice(0, 16).replace('T', ' ') : '—'}</td>
                        <td className="p-2">
                          <div className="font-semibold text-slate-900">{r.studentName}</div>
                          <div className="text-[10px] text-slate-500">{r.studentAdmissionNumber || r.studentId}</div>
                        </td>
                        <td className="p-2">
                          <div className="font-mono text-[10px]">{r.reference}</div>
                          <div className="text-[10px] text-slate-500">{r.receiptNumber || 'No receipt'}</div>
                        </td>
                        <td className="p-2">
                          <div className="font-medium flex items-center gap-1">
                            <span>{r.channelLabel}</span>
                            {r.isHistoricalLegacy && (
                              <Badge variant="outline" className="text-[9px] px-1 py-0 bg-slate-100 text-slate-700 border-slate-300">
                                {r.isAccountingReversed ? 'Historical · Reversed (Accounting)' : 'Historical'}
                              </Badge>
                            )}
                          </div>
                          <div className="text-[10px] text-slate-500">{r.initiatedByName}</div>
                        </td>
                        <td className="p-2">
                          <div>{r.networkLabel}</div>
                          <div className="text-[10px] text-slate-500">{r.maskedPhone}</div>
                        </td>
                        <td className="p-2 text-right font-semibold">
                          <div>{cedi(r.requestedPrincipalGhs ?? r.principalGhs)}</div>
                          {Math.abs((r.requestedGrossGhs ?? r.principalGhs) - (r.requestedPrincipalGhs ?? r.principalGhs)) > 0.005 && (
                            <div className="text-[9px] text-slate-500 font-normal">
                              Req. Gross {cedi(r.requestedGrossGhs)}
                            </div>
                          )}
                        </td>
                        <td className="p-2 text-right">
                          {r.grossPaidDisplay === 'Pending' ? (
                            <span className="text-[10px] italic text-amber-700">Pending</span>
                          ) : r.actualGrossPaidGhs === 0 && r.providerStatus !== 'success' ? (
                            <span className="text-slate-400">{cedi(0)}</span>
                          ) : (
                            cedi(r.grossPaidGhs)
                          )}
                        </td>
                        <td className="p-2 text-right text-rose-700">
                          {r.actualProcessingChargeDisplay === 'Not Applicable' ||
                          r.actualProcessingChargeDisplay === 'Pending' ||
                          r.actualProcessingChargeDisplay === 'Unknown' ||
                          r.actualProcessingChargeDisplay === 'Unavailable (Historical)' ? (
                            <span className="text-[10px] italic text-slate-500">{r.actualProcessingChargeDisplay}</span>
                          ) : (
                            cedi(r.actualProcessingChargeGhs)
                          )}
                        </td>
                        <td className="p-2">{r.feePolicy === 'parent_borne' ? 'Parent' : 'School'}</td>
                        <td className="p-2 text-right font-bold text-emerald-700">
                          {r.studentCreditDisplay === 'Pending' ? (
                            <span className="text-[10px] italic text-amber-700 font-normal">Pending</span>
                          ) : r.studentCreditDisplay.includes('Unposted') || r.studentCreditDisplay.includes('Reversed') ? (
                            <span className="text-[10px] italic text-amber-800 font-normal">{r.studentCreditDisplay}</span>
                          ) : r.actualStudentCreditGhs === 0 && r.providerStatus !== 'success' ? (
                            <span className="text-slate-400 font-normal">{cedi(0)}</span>
                          ) : (
                            cedi(r.studentCreditGhs)
                          )}
                        </td>
                        <td className="p-2 text-right font-bold text-indigo-800">
                          {r.expectedNetSettlementDisplay === 'Not Applicable' ||
                          r.expectedNetSettlementDisplay === 'Unknown' ||
                          r.expectedNetSettlementDisplay === 'Unverified (Historical)' ? (
                            <span className="text-[10px] italic text-slate-500 font-normal">{r.expectedNetSettlementDisplay}</span>
                          ) : (
                            cedi(r.expectedNetSettlementGhs)
                          )}
                        </td>
                        <td className="p-2">
                          <div className="text-[10px]">
                            Provider: <strong>{r.providerStatus}</strong> · Post: <strong>{r.postingStatus}</strong>
                          </div>
                          <div className="text-[10px] text-slate-500">
                            Settle: {r.settlementStatus} {r.settlementBatchId ? `(${r.settlementBatchId})` : ''}
                          </div>
                        </td>
                      </tr>
                    ))
                  )}
                </tbody>
              </table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Controlled Manual Bank-Statement Confirmation Dialog (Section 9 & 10) */}
      <Dialog open={confirmOpen} onOpenChange={setConfirmOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="flex items-center gap-2 text-base">
              <CheckCircle2 className="h-4 w-4 text-emerald-600" />
              Confirm Bank Settlement Receipt
            </DialogTitle>
            <DialogDescription className="text-xs">
              Reconcile actual funds credited to the school&apos;s bank statement against expected Paystack net proceeds.
              Student balances will NOT be modified or credited a second time.
            </DialogDescription>
          </DialogHeader>
          <div className="space-y-3 text-xs">
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Expected Settlement Date</Label>
                <Input type="date" value={confirmSettlementDate} onChange={(e) => setConfirmSettlementDate(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Actual Bank Credit Date</Label>
                <Input type="date" value={confirmActualDate} onChange={(e) => setConfirmActualDate(e.target.value)} />
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3">
              <div>
                <Label className="text-xs">Gross Collections (GH₵)</Label>
                <Input type="number" step="0.01" value={confirmExpectedGross} onChange={(e) => setConfirmExpectedGross(e.target.value)} />
              </div>
              <div>
                <Label className="text-xs">Processing Charges (GH₵)</Label>
                <Input type="number" step="0.01" value={confirmExpectedFees} onChange={(e) => setConfirmExpectedFees(e.target.value)} />
              </div>
            </div>
            <div className="rounded-lg bg-slate-50 border p-2.5 space-y-1">
              <div className="flex justify-between">
                <span>Expected Net Settlement:</span>
                <strong className="text-slate-900">{cedi(expectedNetModal)}</strong>
              </div>
              <div className="flex justify-between">
                <span>Reconciliation Difference:</span>
                <strong className={Math.abs(modalVariance) < 0.005 ? 'text-emerald-700' : 'text-rose-700'}>
                  {cedi(modalVariance)}
                </strong>
              </div>
            </div>
            <div>
              <Label className="text-xs font-bold">Actual Confirmed Bank Receipt (GH₵)</Label>
              <Input
                type="number"
                step="0.01"
                value={confirmActualReceipt}
                onChange={(e) => setConfirmActualReceipt(e.target.value)}
              />
            </div>
            <div>
              <Label className="text-xs font-bold">Bank Statement Reference / Narration</Label>
              <Input
                value={confirmBankRef}
                onChange={(e) => setConfirmBankRef(e.target.value)}
                placeholder="e.g. GCB-CR-20261214-PAYSTACK"
              />
            </div>
            <div>
              <Label className="text-xs">Reconciliation Notes (Optional)</Label>
              <Input
                value={confirmNotes}
                onChange={(e) => setConfirmNotes(e.target.value)}
                placeholder="Explain any variance or bank charge if applicable"
              />
            </div>
          </div>
          <DialogFooter>
            <Button variant="outline" size="sm" onClick={() => setConfirmOpen(false)}>
              Cancel
            </Button>
            <Button
              size="sm"
              disabled={confirmBusy || !confirmBankRef.trim() || !confirmSettlementDate}
              onClick={handleConfirmBankReceipt}
              className="bg-emerald-600 hover:bg-emerald-700 text-white"
            >
              {confirmBusy && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />}
              Confirm Bank Receipt
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
