'use client';

/**
 * School-specific Accounts & Billing Contact and Term Bill Payment Information settings.
 *
 * Reuses the existing `schoolSettings/{schoolId}` document (backward-compatible with
 * `accountsContact`, `billPaymentInstructions`, and `billNotes`) without duplicating school
 * profile contact storage. Never pulls personal telephone numbers or emails from staff profiles.
 *
 * Restricted to authorised school Administrators and Directors (preserving tenant isolation
 * and audit logging).
 */
import { useEffect, useState } from 'react';
import { doc, setDoc } from 'firebase/firestore';
import { Loader2, PhoneCall, Save, ShieldCheck } from 'lucide-react';
import { useDoc, useFirestore, useMemoFirebase, useUser } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { logAuditEvent } from '@/lib/audit';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import {
  BILLING_CONTACT_DESIGNATIONS,
  BILLING_ENQUIRIES_HEADING,
  BILLING_ENQUIRIES_NOTE,
  DEFAULT_BILLING_APPRECIATION,
  resolveBillingContact,
} from '@/lib/term-bill-presentation';

const PRESET_SET = new Set<string>(BILLING_CONTACT_DESIGNATIONS);

export function BillingContactSettingsCard({ schoolId, role }: { schoolId: string; role?: string | null }) {
  const firestore = useFirestore();
  const { user } = useUser();
  const { toast } = useToast();
  const canEdit = ['Administrator', 'Director', 'Admin', 'SuperAdmin'].includes(role || '');

  const settingsRef = useMemoFirebase(
    () => (firestore && schoolId ? doc(firestore, 'schoolSettings', schoolId) : null),
    [firestore, schoolId],
  );
  const { data: profile, isLoading } = useDoc<any>(settingsRef);

  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [designationChoice, setDesignationChoice] = useState<string>('Accounts Office');
  const [customDesignation, setCustomDesignation] = useState('');
  const [officeHours, setOfficeHours] = useState('');
  const [paymentInstructions, setPaymentInstructions] = useState('');
  const [billNotes, setBillNotes] = useState('');
  const [showAppreciation, setShowAppreciation] = useState(true);
  const [appreciationMessage, setAppreciationMessage] = useState(DEFAULT_BILLING_APPRECIATION);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    if (!profile) return;
    setPhone(profile.billingContactPhone || profile.accountsContact || '');
    setEmail(profile.billingContactEmail || '');
    const savedDesig = String(profile.billingContactDesignation || '').trim();
    if (!savedDesig) {
      setDesignationChoice('Accounts Office');
      setCustomDesignation('');
    } else if (PRESET_SET.has(savedDesig)) {
      setDesignationChoice(savedDesig);
      setCustomDesignation('');
    } else {
      setDesignationChoice('Custom');
      setCustomDesignation(savedDesig);
    }
    setOfficeHours(profile.billingContactHours || '');
    setPaymentInstructions(profile.billPaymentInstructions || '');
    setBillNotes(profile.billNotes || '');
    setShowAppreciation(profile.showBillingAppreciation !== false);
    setAppreciationMessage(profile.billingAppreciationMessage || DEFAULT_BILLING_APPRECIATION);
  }, [profile]);

  const effectiveDesignation =
    designationChoice === 'Custom' ? customDesignation.trim() : designationChoice;

  const previewContact = resolveBillingContact({
    billingContactPhone: phone,
    billingContactEmail: email,
    billingContactDesignation: effectiveDesignation,
    billingContactHours: officeHours,
    showBillingAppreciation: showAppreciation,
    billingAppreciationMessage: appreciationMessage,
    phone: profile?.phone,
    email: profile?.email,
  });

  const handleSave = async () => {
    if (!canEdit || !firestore || !schoolId) return;
    setSaving(true);
    try {
      const cleanPhone = phone.trim();
      const cleanEmail = email.trim();
      const cleanHours = officeHours.trim();
      const cleanPayment = paymentInstructions.trim();
      const cleanNotes = billNotes.trim();
      const cleanAppreciation = appreciationMessage.trim();

      await setDoc(
        doc(firestore, 'schoolSettings', schoolId),
        {
          schoolId,
          billingContactPhone: cleanPhone,
          // Keep legacy `accountsContact` aligned for backward compatibility with older readers
          accountsContact: cleanPhone,
          billingContactEmail: cleanEmail,
          billingContactDesignation: effectiveDesignation || 'Accounts Office',
          billingContactHours: cleanHours,
          billPaymentInstructions: cleanPayment,
          billNotes: cleanNotes,
          showBillingAppreciation: showAppreciation,
          billingAppreciationMessage: cleanAppreciation,
        },
        { merge: true },
      );

      try {
        await logAuditEvent({
          firestore,
          schoolId,
          userId: user?.uid || 'system',
          userName: user?.displayName || user?.email || role || 'Administrator',
          action: 'UPDATE_BILLING_CONTACT_SETTINGS',
          details: `Updated Term Bill payment & billing enquiries contact (${effectiveDesignation || 'Accounts Office'}).`,
        });
      } catch {
        // Non-blocking audit log notice
      }

      toast({
        title: 'Billing Contact Saved',
        description: 'Term Bill payment details and enquiries contact have been updated for this school.',
      });
    } catch (e: any) {
      toast({
        variant: 'destructive',
        title: 'Could Not Save Billing Contact',
        description: e?.message || 'Please check your permissions and try again.',
      });
    } finally {
      setSaving(false);
    }
  };

  return (
    <Card className="border border-slate-200/80 shadow-sm rounded-2xl overflow-hidden bg-white" data-testid="billing-contact-settings-card">
      <CardHeader className="bg-slate-50/70 border-b border-slate-100 pb-4">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="p-2.5 bg-indigo-50 text-indigo-600 rounded-xl border border-indigo-100">
              <PhoneCall className="h-5 w-5" />
            </div>
            <div>
              <CardTitle className="text-slate-900 font-black tracking-tight text-lg">
                Billing &amp; Payment Information (Term Bills)
              </CardTitle>
              <CardDescription className="text-xs font-medium text-slate-500">
                Dedicated Accounts &amp; Billing enquiries contact printed on Term Bills. Your general school letterhead contact remains unchanged.
              </CardDescription>
            </div>
          </div>
          {!canEdit && (
            <span className="inline-flex items-center gap-1 rounded-full bg-amber-50 border border-amber-200 px-3 py-1 text-[11px] font-bold text-amber-800">
              <ShieldCheck className="h-3.5 w-3.5" /> Admin / Director only
            </span>
          )}
        </div>
      </CardHeader>

      <CardContent className="p-6 space-y-5">
        {isLoading ? (
          <div className="flex justify-center p-8"><Loader2 className="h-6 w-6 animate-spin text-indigo-600" /></div>
        ) : (
          <>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Contact Designation</Label>
                <Select value={designationChoice} onValueChange={setDesignationChoice} disabled={!canEdit}>
                  <SelectTrigger className="rounded-xl" data-testid="billing-contact-designation">
                    <SelectValue placeholder="Choose designation" />
                  </SelectTrigger>
                  <SelectContent>
                    {BILLING_CONTACT_DESIGNATIONS.map(d => (
                      <SelectItem key={d} value={d}>{d}</SelectItem>
                    ))}
                    <SelectItem value="Custom">Custom designation…</SelectItem>
                  </SelectContent>
                </Select>
              </div>

              {designationChoice === 'Custom' && (
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Custom Designation Label</Label>
                  <Input
                    value={customDesignation}
                    onChange={e => setCustomDesignation(e.target.value)}
                    disabled={!canEdit}
                    placeholder="e.g. Bursar's Office"
                    className="rounded-xl"
                  />
                </div>
              )}

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Billing Enquiries Telephone</Label>
                <Input
                  value={phone}
                  onChange={e => setPhone(e.target.value)}
                  disabled={!canEdit}
                  placeholder="Leave blank to fall back to general school phone"
                  className="rounded-xl"
                  data-testid="billing-contact-phone"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Billing Enquiries Email (optional)</Label>
                <Input
                  type="email"
                  value={email}
                  onChange={e => setEmail(e.target.value)}
                  disabled={!canEdit}
                  placeholder="e.g. accounts@school.edu.gh"
                  className="rounded-xl"
                  data-testid="billing-contact-email"
                />
              </div>

              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">Office Hours (optional)</Label>
                <Input
                  value={officeHours}
                  onChange={e => setOfficeHours(e.target.value)}
                  disabled={!canEdit}
                  placeholder="e.g. Mon–Fri, 8:00 AM – 4:00 PM"
                  className="rounded-xl"
                  data-testid="billing-contact-hours"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <Label className="text-xs font-bold text-slate-700">How to Pay (Payment Instructions)</Label>
                <Textarea
                  value={paymentInstructions}
                  onChange={e => setPaymentInstructions(e.target.value)}
                  disabled={!canEdit}
                  rows={3}
                  placeholder="e.g. Pay at the accounts office (cash or MoMo) or via bank transfer. Quote the bill reference."
                  className="rounded-xl"
                />
              </div>
              <div className="space-y-3">
                <div className="space-y-1.5">
                  <Label className="text-xs font-bold text-slate-700">Optional Note on Every Bill</Label>
                  <Input
                    value={billNotes}
                    onChange={e => setBillNotes(e.target.value)}
                    disabled={!canEdit}
                    placeholder="e.g. Fees are due on re-opening day."
                    className="rounded-xl"
                  />
                </div>
                <div className="space-y-1.5">
                  <div className="flex items-center justify-between">
                    <Label className="text-xs font-bold text-slate-700">Appreciation Message</Label>
                    <Switch checked={showAppreciation} onCheckedChange={setShowAppreciation} disabled={!canEdit} />
                  </div>
                  {showAppreciation && (
                    <Input
                      value={appreciationMessage}
                      onChange={e => setAppreciationMessage(e.target.value)}
                      disabled={!canEdit}
                      className="rounded-xl"
                    />
                  )}
                </div>
              </div>
            </div>

            {/* Live Preview of how parents will see the Enquiries box */}
            <div className="rounded-xl border border-slate-200 bg-slate-50 p-3.5 space-y-1" data-testid="billing-contact-live-preview">
              <p className="text-[11px] font-black tracking-wide text-indigo-700">{BILLING_ENQUIRIES_HEADING} (PREVIEW)</p>
              <p className="text-xs text-slate-600">{BILLING_ENQUIRIES_NOTE}</p>
              {previewContact.available ? (
                <p className="text-xs font-semibold text-slate-800">
                  {previewContact.designation}: {[
                    previewContact.phone ? `Tel: ${previewContact.phone}` : '',
                    previewContact.email ? `Email: ${previewContact.email}` : '',
                    previewContact.officeHours ? `Hours: ${previewContact.officeHours}` : '',
                  ].filter(Boolean).join(' | ')}
                  {!previewContact.isDedicated && (
                    <span className="ml-2 text-[11px] font-normal text-slate-500">(using general school contact fallback)</span>
                  )}
                </p>
              ) : (
                <p className="text-xs italic text-slate-500">No billing or general school contact configured yet.</p>
              )}
              {previewContact.appreciationMessage && (
                <p className="text-xs italic text-slate-500">{previewContact.appreciationMessage}</p>
              )}
            </div>

            {canEdit && (
              <div className="flex justify-end">
                <Button onClick={handleSave} disabled={saving} className="bg-indigo-600 hover:bg-indigo-700 rounded-xl font-bold">
                  {saving ? <Loader2 className="mr-2 h-4 w-4 animate-spin" /> : <Save className="mr-2 h-4 w-4" />}
                  Save Billing Contact &amp; Payment Info
                </Button>
              </div>
            )}
          </>
        )}
      </CardContent>
    </Card>
  );
}
