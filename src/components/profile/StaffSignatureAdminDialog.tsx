'use client';

import { useState, useMemo, useRef } from 'react';
import { useAuth } from '@/firebase';
import { useToast } from '@/hooks/use-toast';
import { compressSignatureImageFile } from '@/lib/staff-signature';
import {
    Dialog,
    DialogContent,
    DialogDescription,
    DialogHeader,
    DialogTitle,
} from '@/components/ui/dialog';
import { Button } from '@/components/ui/button';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import {
    Select,
    SelectContent,
    SelectItem,
    SelectTrigger,
    SelectValue,
} from '@/components/ui/select';
import { PenTool, UploadCloud, Trash2, Loader2, ShieldCheck, CheckCircle2, AlertCircle } from 'lucide-react';

export interface SignatureStaffOption {
    id: string;
    uid?: string;
    firstName?: string;
    lastName?: string;
    email?: string;
    role?: string;
    signatureUrl?: string | null;
    signatureBase64?: string | null;
}

interface StaffSignatureAdminDialogProps {
    open: boolean;
    onOpenChange: (open: boolean) => void;
    staffList: SignatureStaffOption[];
    onUpdated: () => void;
}

export function StaffSignatureAdminDialog({
    open,
    onOpenChange,
    staffList,
    onUpdated,
}: StaffSignatureAdminDialogProps) {
    const auth = useAuth();
    const { toast } = useToast();
    const fileInputRef = useRef<HTMLInputElement | null>(null);

    const [selectedUid, setSelectedUid] = useState<string>('');
    const [uploading, setUploading] = useState(false);
    const [removing, setRemoving] = useState(false);
    const [localOverrides, setLocalOverrides] = useState<Record<string, string | null>>({});

    const sortedStaff = useMemo(() => {
        return [...(staffList || [])].sort((a, b) => {
            const nameA = `${a.firstName || ''} ${a.lastName || ''}`.trim() || a.email || '';
            const nameB = `${b.firstName || ''} ${b.lastName || ''}`.trim() || b.email || '';
            return nameA.localeCompare(nameB);
        });
    }, [staffList]);

    const getStaffKey = (s: SignatureStaffOption) => s.uid || s.id;

    const getEffectiveSig = (s?: SignatureStaffOption | null): string | null => {
        if (!s) return null;
        const k = getStaffKey(s);
        if (Object.prototype.hasOwnProperty.call(localOverrides, k)) {
            return localOverrides[k];
        }
        return s.signatureBase64 || s.signatureUrl || null;
    };

    const selectedStaff = useMemo(
        () => sortedStaff.find(s => getStaffKey(s) === selectedUid) || null,
        [sortedStaff, selectedUid]
    );
    const currentSignature = getEffectiveSig(selectedStaff);
    const signedCount = useMemo(
        () => sortedStaff.filter(s => Boolean(getEffectiveSig(s))).length,
        // eslint-disable-next-line react-hooks/exhaustive-deps
        [sortedStaff, localOverrides]
    );

    const handleFileSelect = async (e: React.ChangeEvent<HTMLInputElement>) => {
        const file = e.target.files?.[0];
        if (fileInputRef.current) fileInputRef.current.value = '';
        if (!file || !selectedStaff) return;

        setUploading(true);
        try {
            const idToken = await auth?.currentUser?.getIdToken();
            if (!idToken) throw new Error('Please sign in again to upload staff signatures.');

            const { dataUrl } = await compressSignatureImageFile(file);
            const targetUid = getStaffKey(selectedStaff);

            const res = await fetch('/api/staff/signature', {
                method: 'POST',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({
                    staffUid: targetUid,
                    signatureDataUrl: dataUrl,
                }),
            });

            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(json.error || `Upload failed (${res.status}).`);
            }

            setLocalOverrides(prev => ({ ...prev, [targetUid]: json.signatureBase64 || dataUrl }));
            onUpdated();
            toast({
                title: 'Staff Signature Saved',
                description: `Digital signature updated for ${selectedStaff.firstName || ''} ${selectedStaff.lastName || ''}.`,
            });
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: 'Upload Failed',
                description: err?.message || 'Could not upload staff signature.',
            });
        } finally {
            setUploading(false);
        }
    };

    const handleRemove = async () => {
        if (!selectedStaff) return;
        setRemoving(true);
        try {
            const idToken = await auth?.currentUser?.getIdToken();
            if (!idToken) throw new Error('Please sign in again.');

            const targetUid = getStaffKey(selectedStaff);
            const res = await fetch('/api/staff/signature', {
                method: 'DELETE',
                headers: {
                    'Content-Type': 'application/json',
                    Authorization: `Bearer ${idToken}`,
                },
                body: JSON.stringify({ staffUid: targetUid }),
            });

            const json = await res.json().catch(() => ({}));
            if (!res.ok) {
                throw new Error(json.error || `Remove failed (${res.status}).`);
            }

            setLocalOverrides(prev => ({ ...prev, [targetUid]: null }));
            onUpdated();
            toast({
                title: 'Signature Removed',
                description: `Digital signature revoked for ${selectedStaff.firstName || ''} ${selectedStaff.lastName || ''}.`,
            });
        } catch (err: any) {
            toast({
                variant: 'destructive',
                title: 'Remove Failed',
                description: err?.message || 'Could not remove staff signature.',
            });
        } finally {
            setRemoving(false);
        }
    };

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent className="sm:max-w-lg rounded-2xl">
                <DialogHeader>
                    <DialogTitle className="flex items-center gap-2 text-lg font-black">
                        <PenTool className="h-5 w-5 text-indigo-600" />
                        <span>Manage Staff Signatures</span>
                    </DialogTitle>
                    <DialogDescription>
                        Select any staff member in your school to upload or update their report card signature.
                        Large photos are automatically compressed for crisp PDF printing.
                    </DialogDescription>
                </DialogHeader>

                <div className="space-y-5 py-2">
                    <div className="flex items-center justify-between text-xs bg-slate-50 border border-slate-200 rounded-xl px-3.5 py-2.5">
                        <span className="font-semibold text-slate-600">School Signature Coverage</span>
                        <Badge variant="secondary" className="font-bold">
                            {signedCount} / {sortedStaff.length} Staff Signed
                        </Badge>
                    </div>

                    <div className="space-y-2">
                        <Label className="text-xs font-bold uppercase tracking-wider text-slate-600">
                            Select Staff Member
                        </Label>
                        <Select value={selectedUid} onValueChange={setSelectedUid}>
                            <SelectTrigger className="h-11 rounded-xl">
                                <SelectValue placeholder="Choose a teacher or staff member…" />
                            </SelectTrigger>
                            <SelectContent className="max-h-72">
                                {sortedStaff.map(s => {
                                    const k = getStaffKey(s);
                                    const hasSig = Boolean(getEffectiveSig(s));
                                    const fullName = `${s.firstName || ''} ${s.lastName || ''}`.trim() || s.email || k;
                                    return (
                                        <SelectItem key={k} value={k}>
                                            <span className="flex items-center gap-2">
                                                <span>{fullName}</span>
                                                <span className="text-[10px] text-slate-400">({s.role || 'Staff'})</span>
                                                {hasSig ? (
                                                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-600 inline" />
                                                ) : (
                                                    <AlertCircle className="h-3.5 w-3.5 text-amber-500 inline" />
                                                )}
                                            </span>
                                        </SelectItem>
                                    );
                                })}
                            </SelectContent>
                        </Select>
                    </div>

                    {selectedStaff && (
                        <div className="rounded-2xl border-2 border-dashed border-slate-200 bg-slate-50/80 p-6 flex flex-col items-center justify-center gap-4 min-h-[190px]">
                            {currentSignature ? (
                                <>
                                    <div className="bg-white p-4 rounded-xl border border-slate-200 shadow-xs w-full flex justify-center">
                                        <img
                                            src={currentSignature}
                                            alt="Staff signature preview"
                                            className="h-24 w-auto object-contain mix-blend-multiply"
                                        />
                                    </div>
                                    <div className="flex flex-wrap items-center justify-center gap-2">
                                        <span className="inline-flex items-center gap-1 rounded-full bg-emerald-100 text-emerald-800 px-3 py-1 text-[11px] font-bold">
                                            <ShieldCheck className="h-3.5 w-3.5" /> Signature Active
                                        </span>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="outline"
                                            disabled={uploading || removing}
                                            onClick={() => fileInputRef.current?.click()}
                                            className="rounded-xl text-xs font-bold"
                                        >
                                            {uploading ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <UploadCloud className="h-3.5 w-3.5 mr-1.5" />}
                                            Replace Signature
                                        </Button>
                                        <Button
                                            type="button"
                                            size="sm"
                                            variant="destructive"
                                            disabled={uploading || removing}
                                            onClick={handleRemove}
                                            className="rounded-xl text-xs font-bold"
                                        >
                                            {removing ? <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5 mr-1.5" />}
                                            Remove
                                        </Button>
                                    </div>
                                </>
                            ) : (
                                <button
                                    type="button"
                                    disabled={uploading}
                                    onClick={() => fileInputRef.current?.click()}
                                    className="flex flex-col items-center gap-2 text-center cursor-pointer group"
                                >
                                    {uploading ? (
                                        <Loader2 className="h-10 w-10 animate-spin text-indigo-600" />
                                    ) : (
                                        <UploadCloud className="h-10 w-10 text-slate-400 group-hover:text-indigo-600 transition-colors" />
                                    )}
                                    <span className="text-sm font-bold text-slate-800">
                                        {uploading ? 'Compressing & Uploading…' : 'Click to Upload Signature Image'}
                                    </span>
                                    <span className="text-[11px] text-slate-500">
                                        PNG, JPG, or WebP — phone photos are auto-resized
                                    </span>
                                </button>
                            )}

                            <input
                                ref={fileInputRef}
                                type="file"
                                accept="image/png,image/jpeg,image/webp"
                                className="hidden"
                                onChange={handleFileSelect}
                                disabled={uploading}
                            />
                        </div>
                    )}
                </div>
            </DialogContent>
        </Dialog>
    );
}
