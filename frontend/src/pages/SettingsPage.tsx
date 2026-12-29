import { useState } from 'react';
import { toast } from 'sonner';
import { Check, Copy, Crown, Eye, FolderKanban, RefreshCw, ShieldCheck, Ticket, Trash2, UserPlus, UserRound, Users, Wrench, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useChangePassword, useCan, useMembers, useOrgDetails, useOrgMutations, useUpdateProfile } from '@/api/hooks';
import type { Role } from '@/api/types';
import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/api';
import { useActiveOrg, useAuthStore } from '@/stores/auth';
import { cn, formatDate, initials } from '@/lib/utils';
import { PageHeader } from '@/components/PageHeader';
import { ProjectGlyph } from '@/components/blueprint/ProjectGlyph';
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

const ROLE_META: Record<Role, { icon: LucideIcon; chip: string; blurb: string }> = {
  admin: { icon: Crown, chip: 'bg-primary text-white', blurb: 'Manages members, roles and the organization' },
  project_manager: { icon: FolderKanban, chip: 'bg-pink text-primary-strong', blurb: 'Creates projects and drives PRDs' },
  developer: { icon: Wrench, chip: 'bg-ink text-white', blurb: 'Works on projects and reviews PRDs' },
  viewer: { icon: Eye, chip: 'bg-muted text-muted-foreground', blurb: 'Read-only access' },
};

/** Avatar tints cycle through the palette so a list of members isn't a wall of grey circles. */
const AVATAR_TINTS = ['bg-primary text-white', 'bg-pink text-primary-strong', 'bg-ink text-white', 'bg-pink-strong text-ink'];
function tintFor(seed: string) {
  let h = 0;
  for (const ch of seed) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return AVATAR_TINTS[h % AVATAR_TINTS.length];
}

function RoleChip({ role, className }: { role: Role; className?: string }) {
  const { icon: Icon, chip } = ROLE_META[role];
  return (
    <span className={cn('inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-xs font-semibold', chip, className)}>
      <Icon className="size-3.5" strokeWidth={2.4} />
      {ROLE_LABELS[role]}
    </span>
  );
}

function SectionTitle({ title, description }: { title: ReactNode; description?: ReactNode }) {
  return (
    <CardHeader className="sm:px-8 sm:pt-7">
      <CardTitle className="text-2xl">{title}</CardTitle>
      {description && <CardDescription>{description}</CardDescription>}
    </CardHeader>
  );
}

/** Live checklist for the server's password rules (8+ chars, a letter, a number); nothing is guessed. */
function PasswordRules({ value }: { value: string }) {
  const rules = [
    { label: '8+ characters', ok: value.length >= 8 },
    { label: 'A letter', ok: /[a-z]/i.test(value) },
    { label: 'A number', ok: /\d/.test(value) },
  ];
  const met = rules.filter((r) => r.ok).length;
  return (
    <div className="sm:col-span-2" aria-live="polite">
      <div className="mb-2 flex gap-1.5" aria-hidden>
        {rules.map((r, i) => (
          <div key={r.label} className={cn('h-2 flex-1 rounded-full transition-colors duration-300', i < met ? (met === rules.length ? 'bg-success' : 'bg-primary') : 'bg-muted')} />
        ))}
      </div>
      <ul className="flex flex-wrap gap-x-4 gap-y-1 text-xs font-semibold">
        {rules.map((r) => (
          <li key={r.label} className={cn('inline-flex items-center gap-1 transition-colors', r.ok ? 'text-success' : 'text-muted-foreground')}>
            {r.ok ? <Check className="size-3.5 animate-pop-in" strokeWidth={3} /> : <X className="size-3.5" />}
            {r.label}
          </li>
        ))}
      </ul>
    </div>
  );
}

/** A site pass: who you are here, which organization you are in and what your role lets you do. */
function AccessPass() {
  const user = useAuthStore((s) => s.user)!;
  const org = useActiveOrg();
  const details = useOrgDetails(org?.id ?? null);
  return (
    <aside aria-label="Your account" className="ink-slab relative animate-rise overflow-hidden rounded-[28px] p-6 shadow-slab">
      <span aria-hidden className="mx-auto mb-6 block h-2.5 w-14 rounded-full bg-white shadow-[inset_0_1px_2px_rgb(31_25_38/0.5)]" />
      <Avatar className="size-20 ring-4 ring-white/10">
        {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
        <AvatarFallback className="bg-pink font-display text-2xl font-extrabold text-primary">{initials(user.name)}</AvatarFallback>
      </Avatar>
      <div className="mt-5 font-display text-[28px] leading-[1.05] font-extrabold tracking-[-0.03em] [overflow-wrap:anywhere]">{user.name}</div>
      <div className="mt-1.5 truncate text-sm text-white/55">{user.email}</div>
      {org && (
        <>
          <div className="mt-6 flex items-center gap-3 border-t border-white/10 pt-5">
            <ProjectGlyph id={org.id} />
            <div className="min-w-0">
              <div className="truncate text-[15px] font-semibold">{org.name}</div>
              {details.data && (
                <div className="text-[13px] text-white/55">
                  {details.data.memberCount} {details.data.memberCount === 1 ? 'member' : 'members'}, {details.data.projectCount} {details.data.projectCount === 1 ? 'project' : 'projects'}
                </div>
              )}
            </div>
          </div>
          <div className="mt-5 rounded-2xl bg-white/[0.06] p-4 max-lg:hidden">
            <RoleChip role={org.role} />
            <p className="mt-2 text-[13px] leading-relaxed text-white/65">{ROLE_META[org.role].blurb}.</p>
          </div>
        </>
      )}
    </aside>
  );
}

/** Roles as branches of the organization, with how many people sit on each. */
function RoleTree({ members, orgName }: { members: { role: Role }[]; orgName: string }) {
  return (
    <div className="plan-paper rounded-2xl border px-4 pt-5 pb-4">
      <div className="mx-auto w-fit max-w-full truncate rounded-xl bg-ink px-4 py-2 text-sm font-semibold text-white">{orgName}</div>
      <div aria-hidden className="mx-auto h-5 w-0.5 bg-primary/30 max-sm:hidden" />
      <ul className="grid grid-cols-2 gap-3 max-sm:mt-4 sm:grid-cols-4 sm:gap-0" aria-label="Members by role">
        {ROLES.map((r, i) => {
          const count = members.filter((m) => m.role === r).length;
          const { icon: Icon, blurb } = ROLE_META[r];
          return (
            <li key={r} title={blurb} className="relative sm:px-1.5 sm:pt-5">
              <span aria-hidden className={cn('absolute top-0 h-0.5 bg-primary/30 max-sm:hidden', i === 0 ? 'right-0 left-1/2' : i === ROLES.length - 1 ? 'right-1/2 left-0' : 'inset-x-0')} />
              <span aria-hidden className="absolute top-0 left-1/2 h-5 w-0.5 -translate-x-1/2 bg-primary/30 max-sm:hidden" />
              <div className={cn('rounded-xl border bg-card px-3 py-3 text-center transition-colors', count ? 'border-primary/40' : 'border-dashed border-border-strong')}>
                <div className={cn('font-display text-2xl leading-none font-extrabold tabular-nums', count ? 'text-ink' : 'text-muted-foreground')}>{count}</div>
                <div className="mt-1.5 flex items-center justify-center gap-1 text-[13px] text-muted-foreground"><Icon className="size-3.5 max-xl:hidden" />{ROLE_LABELS[r]}</div>
              </div>
            </li>
          );
        })}
      </ul>
    </div>
  );
}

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
        <SectionTitle title="Profile" description="How you appear to your team." />
        <CardContent className="sm:px-8 grid gap-5">
          <div className="flex items-center gap-4 rounded-2xl bg-canvas p-3">
            <Avatar className="size-14 ring-4 ring-pink transition-transform hover:scale-105">{avatarUrl && <AvatarImage src={avatarUrl} alt="" />}<AvatarFallback className="bg-primary text-base font-extrabold text-white">{initials(name || user.name)}</AvatarFallback></Avatar>
            <div className="text-sm">
              <div className="font-medium">{user.email}</div>
              <div className="mt-1 flex gap-1.5">{user.authProviders.map((p) => <Badge key={p} variant="secondary" className="capitalize"><ShieldCheck className="size-3" /> {p}</Badge>)}</div>
            </div>
          </div>
          <Field label="Full name" htmlFor="s-name"><Input id="s-name" value={name} onChange={(e) => setName(e.target.value)} /></Field>
          <Field label="Avatar URL" htmlFor="s-avatar" optional><Input id="s-avatar" value={avatarUrl} onChange={(e) => setAvatarUrl(e.target.value)} placeholder="https://…" /></Field>
        </CardContent>
        <CardFooter className="justify-end py-4 sm:px-8">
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
        <SectionTitle
          title={hasPassword ? 'Change password' : 'Set a password'}
          description={hasPassword ? 'You will be signed out of other sessions.' : 'Add a password so you can also sign in with email.'}
        />
        <CardContent className="sm:px-8 grid items-start gap-5 sm:grid-cols-2">
          {hasPassword && <Field label="Current password" htmlFor="s-cur"><Input id="s-cur" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>}
          <Field label="New password" htmlFor="s-new" hint="8+ characters with a letter and a number."><Input id="s-new" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          {pw.next && <PasswordRules value={pw.next} />}
        </CardContent>
        <CardFooter className="justify-end py-4 sm:px-8">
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
        <SectionTitle title="Organization" description={details.data ? `${details.data.memberCount} ${details.data.memberCount === 1 ? 'member' : 'members'} · ${details.data.projectCount} ${details.data.projectCount === 1 ? 'project' : 'projects'} · created ${formatDate(org.createdAt)}` : ' '} />
        <CardContent className="sm:px-8 grid gap-5">
          <Field label="Name" htmlFor="o-name"><Input id="o-name" disabled={!can('org:update')} value={form.name} onChange={(e) => setOrgForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Description" htmlFor="o-desc" optional><Textarea id="o-desc" rows={2} disabled={!can('org:update')} value={form.description} onChange={(e) => setOrgForm({ ...form, description: e.target.value })} /></Field>
          {isAdmin && details.data?.joinCode && (
            <Field label="Join code" htmlFor="o-code" hint="Anyone with this code can join as a Developer. Rotate it to revoke the old one.">
              <div className="flex items-center gap-2 rounded-2xl border border-dashed border-primary/50 bg-pink/60 p-2">
                <Ticket className="ml-1 size-5 shrink-0 text-primary" aria-hidden />
                <Input id="o-code" readOnly value={details.data.joinCode} className="border-0 bg-transparent font-mono text-base font-bold tracking-[0.2em] text-primary-strong shadow-none" />
                <Button variant="outline" size="icon" aria-label="Copy join code" onClick={() => navigator.clipboard.writeText(details.data!.joinCode!).then(() => toast.success('Copied'))}><Copy /></Button>
                <Button variant="outline" size="icon" aria-label="Rotate join code" onClick={() => m.rotateCode.mutate(undefined, { onSuccess: () => toast.success('New join code created') })}><RefreshCw /></Button>
              </div>
            </Field>
          )}
        </CardContent>
        {can('org:update') && (
          <CardFooter className="justify-end py-4 sm:px-8">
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
        <SectionTitle title="Members" description="Roles control what each person can do in this organization." />
        <CardContent className="sm:px-8 space-y-4">
          {members.data && members.data.length > 0 && (
            <RoleTree members={members.data} orgName={org.name} />
          )}
          {isAdmin && (
            <form
              className="flex flex-col gap-2 rounded-2xl bg-canvas p-3 sm:flex-row"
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
            <div className="divide-y overflow-hidden rounded-2xl border">
              {members.data?.map((mem) => (
                <div key={mem.userId} className={cn('flex items-center gap-3 px-4 py-3 transition-colors hover:bg-pink/40', mem.userId === me?.id && 'bg-pink/25')}>
                  <Avatar>{mem.avatarUrl && <AvatarImage src={mem.avatarUrl} alt="" />}<AvatarFallback className={cn('font-bold', tintFor(mem.email))}>{initials(mem.name)}</AvatarFallback></Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{mem.name}{mem.userId === me?.id && <span className="ml-1.5 rounded-md bg-primary/10 px-1.5 py-0.5 text-xs font-semibold text-primary">You</span>}</div>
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
                    <RoleChip role={mem.role} />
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
  const tab = 'h-12 justify-start gap-3 rounded-xl px-4 text-[15px] data-[state=active]:bg-pink data-[state=active]:shadow-none max-lg:flex-1 max-lg:justify-center max-lg:px-3 max-lg:text-sm';
  return (
    <div>
      <PageHeader title="Settings" description="Your profile, your organization and the people in it." />
      <Tabs defaultValue="profile" className="grid items-start gap-6 lg:grid-cols-[300px_minmax(0,1fr)] lg:gap-8">
        <div className="grid gap-4 lg:sticky lg:top-20">
          <AccessPass />
          <TabsList className="w-full max-w-none border bg-card p-1.5 lg:flex-col lg:items-stretch">
            <TabsTrigger value="profile" className={tab}><UserRound className="size-[18px]" /> Profile</TabsTrigger>
            <TabsTrigger value="organization" className={tab}><Users className="size-[18px]" /> Organization & members</TabsTrigger>
          </TabsList>
        </div>
        <div className="min-w-0">
          <TabsContent value="profile" className="pt-0"><ProfileTab /></TabsContent>
          <TabsContent value="organization" className="pt-0"><OrganizationTab /></TabsContent>
        </div>
      </Tabs>
    </div>
  );
}
