'use client';

/**
 * Isolated Private Paystack Checkout & Signed Payment Link Page (PAY-007 & PAY-009).
 *
 * - Displays ONLY this single school fee payment (zero exposure to other students,
 *   school reports, or accountant controls when opened on the accountant's computer).
 * - Amount, school, student, and merchant are locked server-side via Paystack's
 *   signed `authorization_url` from `POST /transaction/initialize`.
 * - Clearly discloses school fee principal vs processing charge when parent-borne.
 */
import { use, useEffect, useState } from 'react';
import { getSignedPaymentRequestDetails } from '@/app/actions/public-payment';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { CheckCircle2, ExternalLink, Loader2, ShieldCheck } from 'lucide-react';

export default function SignedPaymentRequestPage({ params }: { params: Promise<{ token: string }> }) {
  const { token } = use(params);
  const [data, setData] = useState<any>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  useEffect(() => {
    let live = true;
    getSignedPaymentRequestDetails(token).then(res => {
      if (!live) return;
      if (res.success) setData(res);
      else setError(res.error || 'Invalid payment link.');
      setLoading(false);
    });
    return () => { live = false; };
  }, [token]);

  if (loading) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50">
        <Loader2 className="h-9 w-9 animate-spin text-indigo-600" />
      </div>
    );
  }
  if (error || !data) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-slate-50 p-4">
        <Card className="w-full max-w-md border-rose-200">
          <CardHeader>
            <CardTitle className="text-rose-700 text-lg">Payment Link Unavailable</CardTitle>
            <CardDescription>{error || 'This payment request could not be loaded.'}</CardDescription>
          </CardHeader>
        </Card>
      </div>
    );
  }

  const req = data.request;
  const school = data.school;
  const alreadyPaid = req.postingStatus === 'posted' || req.providerStatus === 'success';

  if (alreadyPaid) {
    return (
      <div className="min-h-screen flex items-center justify-center bg-emerald-50 p-4">
        <Card className="w-full max-w-md border-emerald-200 text-center">
          <CardContent className="pt-8 pb-8 space-y-3">
            <CheckCircle2 className="h-12 w-12 text-emerald-600 mx-auto" />
            <h1 className="text-xl font-black text-emerald-900">Payment Confirmed</h1>
            <p className="text-sm text-emerald-800">
              GH₵{Number(req.studentCreditAmount || 0).toFixed(2)} has been credited for {req.studentLabel}.
            </p>
            <p className="text-xs font-mono text-emerald-700">Ref: {req.reference}</p>
          </CardContent>
        </Card>
      </div>
    );
  }

  return (
    <div className="min-h-screen bg-slate-50 flex items-center justify-center p-4">
      <Card className="w-full max-w-md shadow-xl border-t-8" style={{ borderTopColor: school.primaryColor }}>
        <CardHeader className="text-center pb-2">
          {school.logoUrl && (
            <img src={school.logoUrl} alt={school.name} className="h-14 mx-auto mb-3 object-contain" />
          )}
          <CardTitle className="text-xl font-black">{school.name}</CardTitle>
          <CardDescription className="text-[11px] font-bold uppercase tracking-widest">
            Private Paystack Payment Checkout
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-5 pt-4">
          <div className="rounded-xl border bg-slate-100/80 p-4 space-y-2 text-sm">
            <div className="flex justify-between">
              <span className="text-slate-500">Student</span>
              <span className="font-bold text-slate-900">{req.studentLabel}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-slate-500">School Fee Principal</span>
              <span className="font-bold text-slate-900">GH₵{Number(req.studentCreditAmount || 0).toFixed(2)}</span>
            </div>
            {req.disclosedParentFee > 0 && (
              <div className="flex justify-between text-amber-800">
                <span>Processing Charge</span>
                <span className="font-semibold">GH₵{Number(req.disclosedParentFee).toFixed(2)}</span>
              </div>
            )}
            <div className="border-t pt-2 flex justify-between text-base">
              <span className="font-bold text-slate-800">Total Payable</span>
              <span className="font-black" style={{ color: school.primaryColor }}>
                GH₵{Number(req.grossAmount || 0).toFixed(2)}
              </span>
            </div>
          </div>

          {req.authorizationUrl ? (
            <Button
              asChild
              className="w-full h-14 text-base font-black text-white rounded-xl shadow-lg"
              style={{ backgroundColor: school.primaryColor }}
            >
              <a href={req.authorizationUrl} rel="noopener noreferrer">
                Proceed to Private Paystack Checkout <ExternalLink className="ml-2 h-4 w-4" />
              </a>
            </Button>
          ) : (
            <p className="text-center text-xs text-rose-600 font-semibold">
              Checkout session unavailable. Please ask the Accounts Office for a fresh payment link.
            </p>
          )}

          <p className="text-center text-[10px] font-bold text-slate-400 flex items-center justify-center gap-1 uppercase tracking-widest">
            <ShieldCheck className="h-3.5 w-3.5" /> Secured by Paystack · Private Parent Entry Only
          </p>
        </CardContent>
      </Card>
    </div>
  );
}
