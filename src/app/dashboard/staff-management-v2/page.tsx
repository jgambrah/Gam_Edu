
'use client';

import { useState, useEffect, useCallback, useMemo } from 'react';
import { LoginDetailsCard } from '@/components/auth/LoginDetailsCard';
import { NewAccountPasswordDialog, type NewAccountCredentials } from '@/components/auth/NewAccountPasswordDialog';
import { makeFriendlyPassword } from '@/lib/friendly-password';
import { useFirestore, useCollection, useMemoFirebase, useUser, useAuth } from '@/firebase';
import { useRole } from '@/context/role-context';
import { logAuditEvent } from '@/lib/audit';
import { collection, getDocs, doc, updateDoc, deleteDoc, serverTimestamp, query, where, deleteField } from 'firebase/firestore';
import { UserRole, STAFF_ROLES } from '@/lib/types';
import { createNewUser } from '@/app/actions/create-user';
import { adminResetUserPassword } from '@/app/actions/admin-reset-password';
import { deactivateStaffAccount } from '@/app/actions/staff-admin';

/** A one-off temporary password (the staff member must change it at first sign-in). Before, every new account
 *  and every reset used "password123" — with predictable school e-mail addresses, anyone could sign in first. */
function makeTempPassword(): string {
  return makeFriendlyPassword(); // e.g. "mango4827" — easy to type, different for everyone
}
import { useCurrentSchool } from '@/hooks/use-current-school';
import { cn } from '@/lib/utils';

// UI Components
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table';
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from '@/components/ui/dialog';
import { Badge } from '@/components/ui/badge';
import { useToast } from '@/hooks/use-toast';
import {
  UserCog, UserPlus, Trash2, Loader2, Search, Phone,
  RefreshCw, Edit, Globe, GraduationCap, Heart, FileText, Save, KeyRound, BookOpen, PenTool
} from 'lucide-react';
import { StaffSignatureAdminDialog } from '@/components/profile/StaffSignatureAdminDialog';
import { isStaffSignatureManagerRole } from '@/lib/staff-signature';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Switch } from '@/components/ui/switch';
import { SectionHeroBanner } from '@/components/common/SectionHeroBanner';

// ─── types ────────────────────────────────────────────────────────────────────
type StaffMember = {
  id: string;       // Firestore document ID (matches Auth UID)
  uid?: string;     
  firstName: string;
  lastName: string;
  email: string;
  phone?: string;
  phoneNumber?: string;
  role: UserRole;
  schoolId?: string;
  publicPhotoUrl?: string;
  publicBio?: string;
  qualifications?: string;
  interests?: string;
  showOnWebsite?: boolean;
  signatureUrl?: string | null;
  signatureBase64?: string | null;
};

type Subject = {
    id: string;
    name: string;
    teacherIds: string[];
};

type Class = {
    id: string;
    name: string;
    teacherId?: string;
    schoolId: string;
};

// ═════════════════════════════════════════════════════════════════════════════
export default function StaffManagementPage() {
  const auth = useAuth();
  const firestore = useFirestore();
  const { user } = useUser();
  const { profile, role } = useRole();
  const canManageStaffSignatures = isStaffSignatureManagerRole(role);
  const [isSignaturesOpen, setIsSignaturesOpen] = useState(false);
  const { toast } = useToast();
  const { schoolId: adminSchoolId, loading: isLoadingSchoolId } = useCurrentSchool();
  const schoolName = profile?.schoolName || '';

  // ── state ──────────────────────────────────────────────────────────────────
  const [staff, setStaff] = useState<StaffMember[]>([]);
  const [isLoadingData, setIsLoadingData] = useState(true);

  const [isAddOpen, setIsAddOpen] = useState(false);
  const [editingStaff, setEditingStaff] = useState<StaffMember | null>(null);
  const [isSubmitting, setIsSubmitting] = useState(false);

  // Password Reset State
  const [resetPasswordUser, setResetPasswordUser] = useState<any>(null);
  const [newTempPassword, setNewTempPassword] = useState('');
  const [createdCredentials, setCreatedCredentials] = useState<NewAccountCredentials | null>(null);
  const [loginDetailsTick, setLoginDetailsTick] = useState(0);
  const [isResetting, setIsResetting] = useState(false);

  const [searchTerm, setSearchTerm] = useState('');
  const [newStaffRole, setNewStaffRole] = useState<UserRole>('Teacher');

  // Controlled state for edit modal
  const [editRole, setEditRole] = useState<UserRole>('Teacher');
  const [editShowOnWebsite, setEditShowOnWebsite] = useState(false);

  // ── data loading ───────────────────────────────────────────────────────────
  const subjectsQuery = useMemoFirebase(() => 
    (firestore && adminSchoolId) ? query(collection(firestore, 'subjects'), where('schoolId', '==', adminSchoolId)) : null, 
    [firestore, adminSchoolId]
  );
  const { data: subjects } = useCollection<Subject>(subjectsQuery);

  const classesQuery = useMemoFirebase(() => 
    (firestore && adminSchoolId) ? query(collection(firestore, 'classes'), where('schoolId', '==', adminSchoolId)) : null, 
    [firestore, adminSchoolId]
  );
  const { data: classes } = useCollection<Class>(classesQuery);

  const loadData = useCallback(async () => {
    if (!firestore || !adminSchoolId) return;
    setIsLoadingData(true);
    try {
      const snap = await getDocs(
        query(
          collection(firestore, 'staff'),
          where('schoolId', '==', adminSchoolId),
          where('role', 'in', STAFF_ROLES)
        )
      );
      const data = snap.docs.map(d => {
        const item = d.data();
        return {
          id: d.id,
          ...item,
          phone: item.phone || item.phoneNumber || '',
          phoneNumber: item.phoneNumber || item.phone || '',
        };
      }) as StaffMember[];
      setStaff(data);
    } catch (err: any) {
      console.error('Error loading staff:', err);
      toast({ variant: 'destructive', title: 'Error loading staff', description: err.message });
    } finally {
      setIsLoadingData(false);
    }
  }, [firestore, adminSchoolId, toast]);

  useEffect(() => {
    if (adminSchoolId) loadData();
  }, [loadData, adminSchoolId]);

  // ── add staff ──────────────────────────────────────────────────────────────
  const handleAddStaff = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (isSubmitting || !firestore || !adminSchoolId) return;
    setIsSubmitting(true);

    const fd = new FormData(e.currentTarget);
    const firstName = fd.get('firstName') as string;
    const lastName  = fd.get('lastName')  as string;
    const email     = fd.get('email')     as string;
    const phone     = (fd.get('phone') as string)?.trim() || '';

    try {
      const idToken = await auth?.currentUser?.getIdToken();
      const tempPassword = makeTempPassword();
      const result = await createNewUser(email, tempPassword, newStaffRole, { firstName, lastName, phone }, adminSchoolId, idToken);
      if ('error' in result) throw new Error(result.error);

      if (result.uid && phone) {
        try {
          await updateDoc(doc(firestore, 'staff', result.uid), { phone, phoneNumber: phone });
          await updateDoc(doc(firestore, 'users', result.uid), { phone, phoneNumber: phone });
        } catch (phoneErr) {
          console.warn('Could not set phone directly on docs:', phoneErr);
        }
      }

      await logAuditEvent({
        firestore,
        schoolId: adminSchoolId,
        userName: profile ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() : (user?.displayName || user?.email || 'Anonymous'),
        action: 'ADD_STAFF',
        details: `Created new staff account ${firstName} ${lastName} with role ${newStaffRole}`
      });

      toast({ title: 'Staff added', description: `${firstName} ${lastName} has been created.` });
      setCreatedCredentials({ name: `${firstName} ${lastName}`, email, password: tempPassword, whereLater: 'Staff Management' });
      setIsAddOpen(false);
      loadData();
    } catch (error: any) {
      toast({ variant: 'destructive', title: 'Error', description: error.message });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── update staff ───────────────────────────────────────────────────────────
  const handleUpdateStaff = async (e: React.FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    if (!editingStaff || isSubmitting || !firestore) return;
    setIsSubmitting(true);

    const fd            = new FormData(e.currentTarget);
    const firstName     = fd.get('firstName')     as string;
    const lastName      = fd.get('lastName')      as string;
    const phone         = (fd.get('phone') as string)?.trim() || '';
    const publicPhotoUrl = fd.get('publicPhotoUrl') as string;
    const publicBio     = fd.get('publicBio')     as string;
    const qualifications = fd.get('qualifications') as string;
    const interests     = fd.get('interests')     as string;
    const roleChangeReason = ((fd.get('roleChangeReason') as string) || '').trim();

    // Audit TOBS-30: a role change is recorded with the officer's own reason, not a generated one.
    if (editRole !== editingStaff.role && !roleChangeReason) {
      toast({ variant: 'destructive', title: 'Reason required', description: 'Enter the reason for this role change before saving.' });
      return;
    }

    try {
      const staffRef = doc(firestore, 'staff', editingStaff.id);
      const updateData: any = {
        firstName,
        lastName,
        phone,
        phoneNumber: phone,
        showOnWebsite: editShowOnWebsite,
        publicPhotoUrl: publicPhotoUrl || '',
        publicBio:      publicBio      || '',
        qualifications: qualifications || '',
        interests:      interests      || '',
        updatedAt: serverTimestamp(),
      };

      await updateDoc(staffRef, updateData);

      const targetUid = editingStaff.uid || editingStaff.id;
      if (targetUid) {
        try {
          await updateDoc(doc(firestore, 'users', targetUid), { phone, phoneNumber: phone });
        } catch (userErr) {
          console.warn('Could not sync phone to users collection:', userErr);
        }
      }

      // TOBS-27: Privileged role changes are strictly authorised server-side via /api/staff/role
      if (editRole !== editingStaff.role && targetUid) {
        if (!user) throw new Error('Authentication required to change staff role.');
        const idToken = await user.getIdToken();
        const roleResp = await fetch('/api/staff/role', {
          method: 'POST',
          headers: {
            'Content-Type': 'application/json',
            Authorization: `Bearer ${idToken}`,
          },
          body: JSON.stringify({
            targetUid,
            newRole: editRole,
            reason: roleChangeReason,
          }),
        });
        const roleData = await roleResp.json().catch(() => ({}));
        if (!roleResp.ok) {
          throw new Error(roleData.error || 'Role update was rejected by server authorisation policy.');
        }
      }

      await logAuditEvent({
        firestore,
        schoolId: adminSchoolId,
        userName: profile ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() : (user?.displayName || user?.email || 'Anonymous'),
        action: 'UPDATE_STAFF',
        details: `Updated profile details and configurations for staff ${firstName} ${lastName}`
      });

      toast({ title: 'Saved', description: `${firstName}'s details have been updated.` });
      setEditingStaff(null);
      loadData();
    } catch (error: any) {
      console.error('Update error:', error);
      toast({ variant: 'destructive', title: 'Error', description: error?.message || 'Failed to update staff member.' });
    } finally {
      setIsSubmitting(false);
    }
  };

  // ── delete staff ───────────────────────────────────────────────────────────
  const handleDelete = async (id: string) => {
    if (!firestore || !confirm('Remove this staff member? Their sign-in will be disabled and they will lose all access to the school.')) return;
    const staffObj = staff.find(m => m.id === id);
    const staffName = staffObj ? `${staffObj.firstName} ${staffObj.lastName}` : `Staff UID ${id}`;
    try {
      // Server-side: disables the sign-in, ends their sessions and removes their staff role everywhere
      // (deleting only the staff record used to leave them signed in with their old role).
      const idToken = await auth?.currentUser?.getIdToken();
      const res = await deactivateStaffAccount(staffObj?.uid || id, idToken);
      if (!res.success) throw new Error(res.error || 'Could not remove staff member.');

      await logAuditEvent({
        firestore,
        schoolId: adminSchoolId,
        userName: profile ? `${profile.firstName || ''} ${profile.lastName || ''}`.trim() : (user?.displayName || user?.email || 'Anonymous'),
        action: 'DELETE_STAFF',
        details: `Deleted staff account ${staffName}`
      });

      setStaff(prev => prev.filter(m => m.id !== id));
      toast({ title: 'Deleted', description: 'Staff member removed.' });
    } catch (e: any) {
      toast({ variant: 'destructive', title: 'Error', description: e.message });
    }
  };

  // ── filters ────────────────────────────────────────────────────────────────
  const filteredStaff = useMemo(() => {
    return staff.filter(s =>
      `${s.firstName} ${s.lastName}`.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (s.email || '').toLowerCase().includes(searchTerm.toLowerCase())
    );
  }, [staff, searchTerm]);

  const overallLoading = isLoadingSchoolId || isLoadingData;

  // ── render ─────────────────────────────────────────────────────────────────
  return (
    <div className="space-y-6 animate-in fade-in duration-300">
      {/* Standardized Institutional Hero Banner */}
      <SectionHeroBanner
        eyebrow={`${schoolName.toUpperCase()} • STAFF DIRECTORY`}
        title="Staff Management"
        subtitle="Manage accounts and system access configurations for administrative, academic, and operations team members."
        icon={UserCog}
        badge={{
          label: "Administration & Personnel",
          variant: "info",
        }}
        breadcrumbs={[
          { label: 'Director Suite' },
          { label: 'Administration', href: '/dashboard' },
          { label: 'Staff Management' },
        ]}
        stats={
          adminSchoolId ? [
            { label: 'Total Personnel', value: `${staff.length} Active` },
            { label: 'Public Directory', value: `${staff.filter(s => s.showOnWebsite).length} Listed` },
          ] : undefined
        }
        actions={
          <div className="flex flex-wrap items-center gap-2">
            <Button 
              variant="outline" 
              size="sm"
              onClick={loadData} 
              disabled={overallLoading || !adminSchoolId}
              className="bg-white/10 text-white border-white/20 hover:bg-white/20 hover:text-white rounded-xl h-9 px-3 text-xs font-bold transition-all"
            >
              <RefreshCw className={cn('h-3.5 w-3.5 mr-1.5', overallLoading && 'animate-spin')} />
              <span>Refresh</span>
            </Button>
            {canManageStaffSignatures && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => setIsSignaturesOpen(true)}
                disabled={overallLoading || !adminSchoolId || staff.length === 0}
                className="bg-white/10 text-white border-white/20 hover:bg-white/20 hover:text-white rounded-xl h-9 px-3.5 text-xs font-bold transition-all"
              >
                <PenTool className="h-3.5 w-3.5 mr-1.5" />
                <span>Staff Signatures</span>
              </Button>
            )}
            <Button 
              onClick={() => setIsAddOpen(true)} 
              className="bg-amber-400 hover:bg-amber-300 text-slate-950 font-black text-xs uppercase tracking-wider rounded-xl h-9 px-4 gap-1.5 shadow-sm cursor-pointer shrink-0 transition-all hover:scale-[1.02] active:scale-[0.98]" 
              disabled={!adminSchoolId}
            >
              <UserPlus className="h-4 w-4 text-slate-950" />
              <span>Add Staff Account</span>
            </Button>
          </div>
        }
      />

      {/* Main Table Content container */}
      <Card className="rounded-3xl border-slate-100 shadow-sm overflow-hidden bg-white">
        <CardContent className="p-6 space-y-6">
          <div className="flex items-center justify-between gap-4">
            <div className="relative max-w-sm flex-grow">
              <Search className="absolute left-3.5 top-3 h-4 w-4 text-slate-400" />
              <Input
                placeholder="Search staff by name or email…"
                className="pl-10 h-10 border-slate-200 rounded-xl focus-visible:ring-indigo-500"
                value={searchTerm}
                onChange={e => setSearchTerm(e.target.value)}
              />
            </div>
            <span className="text-xs text-slate-400 font-semibold uppercase tracking-wider">{filteredStaff.length} Records</span>
          </div>

          {overallLoading ? (
            <div className="py-16 flex flex-col items-center justify-center text-slate-400 bg-slate-50 border border-dashed rounded-2xl">
              <Loader2 className="h-8 w-8 animate-spin text-indigo-600 mb-2" />
              <p className="text-xs uppercase font-bold tracking-wider">Loading Personnel Directory...</p>
            </div>
          ) : filteredStaff.length === 0 ? (
            <div className="py-16 text-center text-slate-400 border border-dashed rounded-2xl bg-slate-50 flex flex-col items-center gap-3">
              <Search className="h-8 w-8 text-slate-300" />
              <div>
                <p className="font-semibold text-slate-700">No personnel records found</p>
                <p className="text-xs mt-1 text-slate-400">Try adjusting your search criteria or add a new team member.</p>
              </div>
            </div>
          ) : (
            <div className="rounded-2xl border border-slate-100 overflow-hidden">
              <Table>
                <TableHeader className="bg-slate-50/50">
                  <TableRow>
                    <TableHead className="font-bold text-slate-700 h-12">Name & ID</TableHead>
                    <TableHead className="font-bold text-slate-700 h-12">System Role</TableHead>
                    <TableHead className="font-bold text-slate-700 h-12">Expertise / Classes</TableHead>
                    <TableHead className="font-bold text-slate-700 h-12">Email</TableHead>
                    <TableHead className="font-bold text-slate-700 h-12">Phone / SMS</TableHead>
                    <TableHead className="text-right font-bold text-slate-700 h-12 px-6">Actions</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredStaff.map(member => {
                      const mySubjects = subjects?.filter(s => s.teacherIds?.includes(member.uid || member.id)) || [];
                      const myClasses = classes?.filter(c => c.teacherId === (member.uid || member.id)) || [];
                      return (
                        <TableRow key={member.id} className="hover:bg-slate-50/40 transition-colors group">
                            <TableCell className="py-4">
                                <div className="flex items-center gap-3">
                                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-indigo-50 text-indigo-600 font-bold border border-indigo-100/50 text-sm group-hover:scale-105 transition-transform">
                                        {member.firstName?.charAt(0) || '?'}{member.lastName?.charAt(0) || ''}
                                    </div>
                                    <div>
                                        <div className="font-bold text-slate-800">{member.firstName} {member.lastName}</div>
                                        <div className="text-[10px] text-slate-400 font-mono tracking-wider">UID: {member.id.slice(0, 8).toUpperCase()}</div>
                                    </div>
                                </div>
                            </TableCell>
                            <TableCell className="py-4">
                                <Badge variant="secondary" className="font-bold text-xs bg-slate-100 text-slate-700 hover:bg-slate-100 rounded-md border border-slate-200/50 px-2 py-0.5">
                                    {member.role}
                                </Badge>
                            </TableCell>
                            <TableCell className="py-4">
                                {member.role === 'Teacher' ? (
                                    <div className="flex flex-wrap gap-1 max-w-[240px]">
                                        {mySubjects.map(s => (
                                            <Badge key={s.id} variant="outline" className="text-[9px] bg-emerald-50 text-emerald-700 border-emerald-100 font-black uppercase tracking-widest px-2 py-0.5 rounded">
                                                {s.name}
                                            </Badge>
                                        ))}
                                        {myClasses.map(c => (
                                            <Badge key={c.id} variant="outline" className="text-[9px] bg-indigo-50 text-indigo-700 border-indigo-100 font-black uppercase tracking-widest px-2 py-0.5 rounded">
                                                {c.name}
                                            </Badge>
                                        ))}
                                        {mySubjects.length === 0 && myClasses.length === 0 && (
                                            <span className="text-xs text-amber-500 font-medium italic">Unassigned</span>
                                        )}
                                    </div>
                                ) : (
                                    <span className="text-xs text-slate-400 italic">N/A</span>
                                )}
                            </TableCell>
                            <TableCell className="py-4 text-slate-600 text-sm font-medium">{member.email}</TableCell>
                            <TableCell className="py-4">
                                {member.phone || member.phoneNumber ? (
                                    <div className="flex items-center gap-1.5 font-mono text-xs text-slate-700 font-bold">
                                        <Phone className="h-3.5 w-3.5 text-indigo-500 shrink-0" />
                                        <span>{member.phone || member.phoneNumber}</span>
                                    </div>
                                ) : (
                                    <Badge variant="outline" className="text-[10px] text-slate-400 bg-slate-50 border-slate-200">
                                        No Phone
                                    </Badge>
                                )}
                            </TableCell>
                            <TableCell className="text-right py-4 px-6">
                                <div className="flex justify-end gap-1.5">
                                    <Button variant="ghost" size="sm" onClick={() => { setNewTempPassword(makeTempPassword()); setResetPasswordUser(member); }} title="Reset Password" className="h-8.5 w-8.5 p-0 hover:bg-amber-50 hover:text-amber-600 rounded-lg">
                                        <KeyRound className="h-4.5 w-4.5 text-amber-500"/>
                                    </Button>
                                    <Button variant="ghost" size="sm" onClick={() => setEditingStaff(member)} className="h-8.5 w-8.5 p-0 text-blue-600 hover:text-blue-700 hover:bg-blue-50 rounded-lg">
                                        <Edit className="h-4.5 w-4.5" />
                                    </Button>
                                    <Button variant="ghost" size="sm" onClick={() => handleDelete(member.id)} className="h-8.5 w-8.5 p-0 text-rose-500 hover:text-rose-700 hover:bg-rose-50 rounded-lg">
                                        <Trash2 className="h-4.5 w-4.5" />
                                    </Button>
                                </div>
                            </TableCell>
                        </TableRow>
                      );
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </CardContent>
      </Card>

      {/* ── ADD MODAL ─────────────────────────────────────────────────────────── */}
      <Dialog open={isAddOpen} onOpenChange={setIsAddOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader><DialogTitle>Add New Staff Member</DialogTitle></DialogHeader>
          <form onSubmit={handleAddStaff} className="space-y-4 mt-4">
            <div className="grid grid-cols-2 gap-4">
              <div className="space-y-2"><Label>First Name</Label><Input name="firstName" required placeholder="Jane" /></div>
              <div className="space-y-2"><Label>Last Name</Label><Input name="lastName" required placeholder="Doe" /></div>
            </div>
            <div className="space-y-2">
              <Label>Email Address</Label>
              <Input name="email" type="email" required placeholder="staff@school.com" />
            </div>
            <div className="space-y-2">
              <Label className="flex items-center gap-1.5 font-bold text-slate-700">
                <Phone className="h-3.5 w-3.5 text-indigo-600" />
                <span>Telephone / Mobile (SMS Alerts)</span>
              </Label>
              <Input name="phone" type="tel" placeholder="e.g. 0244123456 / +233244123456" />
              <p className="text-[11px] text-slate-400 font-normal">Used for staff SMS announcements, emergency broadcasts, and direct communications.</p>
            </div>
            <div className="space-y-2">
              <Label>Role Assignment</Label>
              <Select value={newStaffRole} onValueChange={v => setNewStaffRole(v as UserRole)}>
                <SelectTrigger><SelectValue placeholder="Select a role" /></SelectTrigger>
                <SelectContent>{STAFF_ROLES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
              </Select>
            </div>
            <DialogFooter className="pt-4 border-t">
              <Button type="submit" className="w-full h-12 bg-purple-600 hover:bg-purple-700 text-lg font-bold" disabled={isSubmitting}>
                {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <UserPlus className="mr-2 h-4 w-4"/>}
                Create Staff Account
              </Button>
            </DialogFooter>
          </form>
        </DialogContent>
      </Dialog>

      {/* ── EDIT MODAL ────────────────────────────────────────────────────────── */}
      <Dialog open={!!editingStaff} onOpenChange={open => !open && setEditingStaff(null)}>
        <DialogContent className="sm:max-w-[600px] max-h-[90vh] overflow-y-auto">
          <DialogHeader><DialogTitle>Edit Staff Member</DialogTitle></DialogHeader>

          {editingStaff && (
            <form onSubmit={handleUpdateStaff} className="mt-4">
              <Tabs defaultValue="basic" className="space-y-6">
                <TabsList className="grid w-full grid-cols-2">
                  <TabsTrigger value="basic">Internal Info</TabsTrigger>
                  <TabsTrigger value="public" className="gap-2">
                    <Globe className="h-3 w-3" /> Public Profile
                  </TabsTrigger>
                </TabsList>

                {/* ── basic tab ── */}
                <TabsContent value="basic" className="space-y-4">
                  <div className="grid grid-cols-2 gap-4">
                    <div className="space-y-2">
                      <Label>First Name</Label>
                      <Input name="firstName" defaultValue={editingStaff.firstName} required />
                    </div>
                    <div className="space-y-2">
                      <Label>Last Name</Label>
                      <Input name="lastName" defaultValue={editingStaff.lastName} required />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label>Email</Label>
                    <Input value={editingStaff.email} disabled className="bg-slate-100 cursor-not-allowed" />
                  </div>
                  <div className="space-y-2">
                    <Label className="flex items-center gap-1.5 font-bold text-slate-700">
                      <Phone className="h-3.5 w-3.5 text-indigo-600" />
                      <span>Telephone / Mobile (SMS Alerts)</span>
                    </Label>
                    <Input name="phone" type="tel" defaultValue={editingStaff.phone || editingStaff.phoneNumber || ''} placeholder="e.g. 0244123456" />
                    <p className="text-[11px] text-slate-400 font-normal">Update the phone number for this staff member to enable SMS messaging.</p>
                  </div>
                  <div className="space-y-2">
                    <Label>System Role</Label>
                    <Select value={editRole} onValueChange={v => setEditRole(v as UserRole)}>
                      <SelectTrigger className="border-2"><SelectValue /></SelectTrigger>
                      <SelectContent>{STAFF_ROLES.map(r => <SelectItem key={r} value={r}>{r}</SelectItem>)}</SelectContent>
                    </Select>
                  </div>
                  {editRole !== editingStaff.role && (
                    <div className="space-y-2">
                      <Label htmlFor="roleChangeReason">Reason for role change <span className="text-red-600">*</span></Label>
                      <Input id="roleChangeReason" name="roleChangeReason" required maxLength={400} placeholder="e.g. Appointed Head of Science from 1 January" />
                      <p className="text-[11px] text-slate-400 font-normal">Recorded in the audit log with your name, the previous role and the new role.</p>
                    </div>
                  )}
                </TabsContent>

                {/* ── public profile tab ── */}
                <TabsContent value="public" className="space-y-4">
                  <div className="flex items-center justify-between p-4 bg-indigo-50 rounded-xl border border-indigo-100">
                    <div className="space-y-0.5">
                      <Label className="text-indigo-900 font-black uppercase text-[10px] tracking-widest">Show on Microsite</Label>
                      <p className="text-xs text-indigo-600 font-medium">
                        {editShowOnWebsite
                          ? 'This member is currently listed on your public website.'
                          : 'This member is hidden from the public website.'}
                      </p>
                    </div>
                    <Switch checked={editShowOnWebsite} onCheckedChange={setEditShowOnWebsite} />
                  </div>

                  <div className={cn("space-y-4 pt-2 transition-all", !editShowOnWebsite && "opacity-40")}>
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2"><Globe className="h-3 w-3" /> Public Photo URL</Label>
                      <Input name="publicPhotoUrl" defaultValue={editingStaff.publicPhotoUrl} placeholder="https://…" />
                    </div>
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2"><GraduationCap className="h-3 w-3" /> Qualifications</Label>
                      <Input name="qualifications" defaultValue={editingStaff.qualifications} placeholder="e.g. B.Ed Mathematics" />
                    </div>
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2"><Heart className="h-3 w-3" /> Interests & Skills</Label>
                      <Input name="interests" defaultValue={editingStaff.interests} placeholder="e.g. Robotics, Football" />
                    </div>
                    <div className="space-y-2">
                      <Label className="flex items-center gap-2"><FileText className="h-3 w-3" /> Public Biography</Label>
                      <Textarea name="publicBio" defaultValue={editingStaff.publicBio} rows={4}
                        placeholder="A brief introduction for prospective parents…" />
                    </div>
                  </div>
                </TabsContent>
              </Tabs>

              <DialogFooter className="pt-6 border-t mt-6">
                <Button type="button" variant="ghost" onClick={() => setEditingStaff(null)} disabled={isSubmitting}>
                  Cancel
                </Button>
                <Button type="submit" disabled={isSubmitting} className="min-w-[140px] bg-purple-600 hover:bg-purple-700 h-12 font-bold">
                  {isSubmitting ? <Loader2 className="h-4 w-4 animate-spin mr-2" /> : <Save className="mr-2 h-4 w-4"/>}
                  Save Changes
                </Button>
              </DialogFooter>
            </form>
          )}
        </DialogContent>
      </Dialog>

      {/* PASSWORD RESET DIALOG */}
      <Dialog open={!!resetPasswordUser} onOpenChange={(open) => !open && setResetPasswordUser(null)}>
          <DialogContent className="sm:max-w-md">
              <DialogHeader>
                  <DialogTitle>Reset Password</DialogTitle>
                  <DialogDescription>
                      Set a temporary password for <strong>{resetPasswordUser?.firstName} {resetPasswordUser?.lastName}</strong>. 
                  </DialogDescription>
              </DialogHeader>
              <div className="space-y-4 py-4">
                  <LoginDetailsCard
                      uid={resetPasswordUser?.uid || resetPasswordUser?.id}
                      name={`${resetPasswordUser?.firstName || ''} ${resetPasswordUser?.lastName || ''}`.trim()}
                      email={resetPasswordUser?.email}
                      refreshKey={loginDetailsTick}
                  />
                  <div className="space-y-2">
                      <Label>New temporary password (only if they forgot it)</Label>
                      <Input 
                          type="text" 
                          value={newTempPassword} 
                          onChange={e => setNewTempPassword(e.target.value)} 
                          minLength={6}
                      />
                  </div>
                  <Button 
                      onClick={async () => {
                          if (!resetPasswordUser || newTempPassword.length < 6) return;
                          setIsResetting(true);
                          const idToken = await auth?.currentUser?.getIdToken();
                          const res = await adminResetUserPassword(resetPasswordUser.uid, newTempPassword, 'staff', idToken);
                          if (res.success) {
                              toast({ title: "Password Reset", description: `New temporary password: ${(res as any).password || newTempPassword}`, duration: 30000 });
                              setLoginDetailsTick(t => t + 1);
                              setNewTempPassword(makeTempPassword());
                          } else {
                              toast({ variant: 'destructive', title: "Error", description: res.error });
                          }
                          setIsResetting(false);
                      }} 
                      disabled={isResetting || newTempPassword.length < 6} 
                      className="w-full bg-orange-600 hover:bg-orange-700"
                  >
                      {isResetting ? <Loader2 className="animate-spin mr-2"/> : <KeyRound className="mr-2 h-4 w-4"/>}
                      Force Password Reset
                  </Button>
              </div>
          </DialogContent>
      </Dialog>
      {/* Right after an account is created: give the temporary password now, or note where to get it later */}
      <NewAccountPasswordDialog credentials={createdCredentials} onClose={() => setCreatedCredentials(null)} />
      {canManageStaffSignatures && (
        <StaffSignatureAdminDialog
          open={isSignaturesOpen}
          onOpenChange={setIsSignaturesOpen}
          staffList={staff}
          onUpdated={loadData}
        />
      )}
    </div>
  );
}
