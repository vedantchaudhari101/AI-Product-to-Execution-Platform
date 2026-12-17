import { useState } from 'react';
import { toast } from 'sonner';
import { Copy, RefreshCw, Settings, Trash2, UserPlus } from 'lucide-react';
import { useChangePassword, useCan, useMembers, useOrgDetails, useOrgMutations, useUpdateProfile } from '@/api/hooks';
import type { Role } from '@/api/types';
import { errorMessage } from '@/lib/api';
import { useActiveOrg, useAuthStore } from '@/stores/auth';
import { formatDate, initials } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { ROLE_LABELS } from '@/components/StatusBadge';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardFooter, CardHeader, CardTitle } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Skeleton } from '@/components/ui/skeleton';

const ROLES: Role[] = ['admin', 'project_manager', 'developer', 'viewer'];

function ProfileTab() {
  const user = useAuthStore((s) => s.user)!;
  const updateProfile = useUpdateProfile();
  const changePassword = useChangePassword();
  const [name, setName] = useState(user.name);
  const [avatarUrl, setAvatarUrl] = useState(user.avatarUrl ?? '');
  const [pw, setPw] = useState({ current: '', next: '' });
  const hasPassword = user.authProviders.includes('password');

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader><CardTitle>Profile</CardTitle><CardDescription>How you appear to your team.</CardDescription></CardHeader>
        <CardContent className="grid gap-5">
          <div className="flex items-center gap-4">
            <Avatar className="size-14">{avatarUrl && <AvatarImage src={avatarUrl} alt="" />}<AvatarFallback className="text-base">{initials(name || user.name)}</AvatarFallback></Avatar>
            <div className="text-sm">
              <div className="font-medium">{user.email}</div>
              <div className="mt-1 flex gap-1.5">{user.authProviders.map((p) => <Badge key={p} variant="secondary" className="capitalize">{p}</Badge>)}</div>
            </div>
          </div>
          <Field label="Full name" htmlFor="s-name"><Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Avatar URL" htmlFor="s-avatar" optional><Input id="s-avatar" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://…" /></Field>
        </CardContent>
        <CardFooter className="justify-end rounded-b-2xl bg-canvas py-4">
          <Button
            loading={updateProfile.isPending}
            disabled={name.trim().length < 2}
            onClick={() => updateProfile.mutate({ name: name.trim(), avatarUrl: avatarUrl.trim() || null }, { onSuccess: () => toast.success('Profile saved'), onError: (e) => toast.error(errorMessage(e)) })}
          >
            Save profile
          </Button>
        </CardFooter>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle>{hasPassword ? 'Change password' : 'Set a password'}</CardTitle>
          <CardDescription>{hasPassword ? 'You will be signed out of other sessions.' : 'Add a password so you can also sign in with email.'}</CardDescription>
        </CardHeader>
        <CardContent className="grid gap-5 sm:grid-cols-2">
          {hasPassword && <Field label="Current password" htmlFor="s-cur"><Input id="s-cur" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>}
          <Field label="New password" htmlFor="s-new" hint="8+ characters with a letter and a number."><Input id="s-new" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
        </CardContent>
        <CardFooter className="justify-end rounded-b-2xl bg-canvas py-4">
          <Button
            variant="outline"
            loading={changePassword.isPending}
            disabled={pw.next.length < 8}
            onClick={() =>
              changePassword.mutate(
                { currentPassword: pw.current || undefined, newPassword: pw.next },
                { onSuccess: () => (toast.success('Password updated'), setPw({ current: '', next: '' })), onError: (e) => toast.error(errorMessage(e)) },
              )
            }
          >
            Update password
          </Button>
        </CardFooter>
      </Card>
    </div>
  );
}

function OrganizationTab() {
  const org = useActiveOrg()!;
  const can = useCan();
  const me = useAuthStore((s) => s.user);
  const details = useOrgDetails(org.id);
  const members = useMembers(org.id);
  const m = useOrgMutations(org.id);
  const [invite, setInvite] = useState<{ email: string; role: Role }>({ email: '', role: 'developer' });
  const [orgForm, setOrgForm] = useState<{ name: string; description: string } | null>(null);
  const isAdmin = can('member:manage');
  const form = orgForm ?? { name: org.name, description: details.data?.description ?? org.description };

  return (
    <div className="grid gap-6">
      <Card>
        <CardHeader><CardTitle>Organization</CardTitle><CardDescription>{details.data ? `${details.data.memberCount} members · ${details.data.projectCount} projects · created ${formatDate(org.createdAt)}` : ' '}</CardDescription></CardHeader>
        <CardContent className="grid gap-5">
          <Field label="Name" htmlFor="o-name"><Input id="o-name" disabled={!can('org:update')} value={form.name} onChange={(e) => setOrgForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Description" htmlFor="o-desc" optional><Textarea id="o-desc" rows={2} disabled={!can('org:update')} value={form.description} onChange={(e) => setOrgForm({ ...form, description: e.target.value })} /></Field>
          {isAdmin && details.data?.joinCode && (
            <Field label="Join code" htmlFor="o-code" hint="Anyone with this code can join as a Developer. Rotate it to revoke the old one.">
              <div className="flex gap-2">
                <Input id="o-code" readOnly value={details.data.joinCode} className="font-mono" />
                <Button variant="outline" size="icon" aria-label="Copy join code" onClick={() => navigator.clipboard.writeText(details.data!.joinCode!).then(() => toast.success('Copied'))}><Copy /></Button>
                <Button variant="outline" size="icon" aria-label="Rotate join code" onClick={() => m.rotateCode.mutate(undefined, { onSuccess: () => toast.success('New join code created') })}><RefreshCw /></Button>
              </div>
            </Field>
          )}
        </CardContent>
        {can('org:update') && (
          <CardFooter className="justify-end rounded-b-2xl bg-canvas py-4">
            <Button
              disabled={!orgForm || form.name.trim().length < 2}
              loading={m.update.isPending}
              onClick={() => m.update.mutate({ name: form.name.trim(), description: form.description.trim() }, { onSuccess: () => (toast.success('Organization updated'), setOrgForm(null)), onError: (e) => toast.error(errorMessage(e)) })}
            >
              Save
            </Button>
          </CardFooter>
        )}
      </Card>

      <Card>
        <CardHeader><CardTitle>Members</CardTitle><CardDescription>Roles control what each person can do in this organization.</CardDescription></CardHeader>
        <CardContent className="space-y-4">
          {isAdmin && (
            <form
              className="flex flex-col gap-2 sm:flex-row"
              onSubmit={(e) => {
                e.preventDefault();
                m.addMember.mutate(invite, {
                  onSuccess: () => (toast.success('Member added'), setInvite({ email: '', role: 'developer' })),
                  onError: (err) => toast.error(errorMessage(err)),
                });
              }}
            >
              <Input type="email" placeholder="colleague@company.com" value={invite.email} onChange={(e) => setInvite({ ...invite, email: e.target.value })} aria-label="Member email" />
              <Select value={invite.role} onValueChange={(v) => setInvite({ ...invite, role: v as Role })}>
                <SelectTrigger className="sm:w-48" aria-label="Role"><SelectValue /></SelectTrigger>
                <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}</SelectContent>
              </Select>
              <Button type="submit" loading={m.addMember.isPending} disabled={!invite.email.includes('@')}><UserPlus /> Add</Button>
            </form>
          )}
          {isAdmin && <p className="text-xs text-muted-foreground">People must have an account first. Otherwise share the join code above.</p>}
          {members.isLoading ? (
            <Skeleton className="h-24" />
          ) : (
            <div className="divide-y overflow-hidden rounded-2xl border-2">
              {members.data?.map((mem) => (
                <div key={mem.userId} className="flex items-center gap-3 px-4 py-3">
                  <Avatar>{mem.avatarUrl && <AvatarImage src={mem.avatarUrl} alt="" />}<AvatarFallback>{initials(mem.name)}</AvatarFallback></Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{mem.name}{mem.userId === me?.id && <span className="text-muted-foreground"> (you)</span>}</div>
                    <div className="truncate text-xs text-muted-foreground">{mem.email}</div>
                  </div>
                  {isAdmin ? (
                    <>
                      <Select value={mem.role} onValueChange={(v) => m.updateRole.mutate({ userId: mem.userId, role: v as Role }, { onSuccess: () => toast.success('Role updated'), onError: (e) => toast.error(errorMessage(e)) })}>
                        <SelectTrigger className="h-8 w-40 text-xs" aria-label={`Role for ${mem.name}`}><SelectValue /></SelectTrigger>
                        <SelectContent>{ROLES.map((r) => <SelectItem key={r} value={r}>{ROLE_LABELS[r]}</SelectItem>)}</SelectContent>
                      </Select>
                      <Button variant="ghost" size="icon-sm" aria-label={`Remove ${mem.name}`} className="text-muted-foreground hover:text-destructive" onClick={() => m.removeMember.mutate(mem.userId, { onSuccess: () => toast.success('Member removed'), onError: (e) => toast.error(errorMessage(e)) })}>
                        <Trash2 />
                      </Button>
                    </>
                  ) : (
                    <Badge variant="secondary">{ROLE_LABELS[mem.role]}</Badge>
                  )}
                </div>
              ))}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

export function SettingsPage() {
  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <PageHeader icon={Settings} title="Settings" description="Manage your profile and organization." />
      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile">Profile</TabsTrigger>
          <TabsTrigger value="organization">Organization & members</TabsTrigger>
        </TabsList>
        <TabsContent value="profile"><ProfileTab /></TabsContent>
        <TabsContent value="organization"><OrganizationTab /></TabsContent>
      </Tabs>
    </div>
  );
}
