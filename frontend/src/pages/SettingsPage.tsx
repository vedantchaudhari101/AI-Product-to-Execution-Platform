import { useState } from 'react';
import { toast } from 'sonner';
import { Building2, Check, Copy, Crown, Eye, FolderKanban, KeyRound, RefreshCw, Settings, ShieldCheck, Sparkles, Ticket, Trash2, UserPlus, UserRound, Users, Wrench, X } from 'lucide-react';
import type { LucideIcon } from 'lucide-react';
import { useChangePassword, useCan, useMembers, useOrgDetails, useOrgMutations, useUpdateProfile } from '@/api/hooks';
import type { Role } from '@/api/types';
import type { ReactNode } from 'react';
import { errorMessage } from '@/lib/api';
import { useActiveOrg, useAuthStore } from '@/stores/auth';
import { cn, formatDate, initials } from '@/lib/utils';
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
    <span className={cn('inline-flex items-center gap-1 rounded-full px-2.5 py-0.5 text-xs font-bold', chip, className)}>
      <Icon className="size-3.5" strokeWidth={2.4} />
      {ROLE_LABELS[role]}
    </span>
  );
}

function SectionTitle({ icon: Icon, title, description, tone = 'primary' }: { icon: LucideIcon; title: ReactNode; description?: ReactNode; tone?: 'primary' | 'pink' | 'ink' }) {
  const tile = { primary: 'bg-primary text-white shadow-[0_3px_0_0_var(--primary-strong)]', pink: 'bg-pink text-primary shadow-[0_3px_0_0_var(--pink-strong)]', ink: 'bg-ink text-white shadow-[0_3px_0_0_#000]' }[tone];
  return (
    <CardHeader className="flex flex-row items-start gap-3.5 space-y-0">
      <div className={cn('flex size-10 shrink-0 items-center justify-center rounded-xl', tile)}>
        <Icon className="size-5" strokeWidth={2.2} />
      </div>
      <div className="min-w-0">
        <CardTitle>{title}</CardTitle>
        {description && <CardDescription className="mt-1">{description}</CardDescription>}
      </div>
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

function IdentityBanner() {
  const user = useAuthStore((s) => s.user)!;
  const org = useActiveOrg();
  const details = useOrgDetails(org?.id ?? null);
  return (
    <div className="hero-wash relative mb-6 overflow-hidden rounded-3xl border border-primary/10 p-5 sm:p-6">
      <div aria-hidden className="pointer-events-none absolute inset-0">
        <div className="absolute -top-6 right-[18%] size-14 rotate-12 rounded-2xl bg-primary/15 animate-float" />
        <div className="absolute right-[6%] bottom-4 size-7 rounded-full bg-pink-strong/70 animate-float [animation-delay:-1.5s]" />
        <div className="dot-grid absolute inset-y-0 right-0 w-1/2 [mask-image:linear-gradient(to_left,black,transparent)]" />
      </div>
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="relative w-fit">
          <Avatar className="size-16 ring-4 ring-white shadow-[0_4px_0_0_var(--primary-strong)] animate-pop-in">
            {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
            <AvatarFallback className="bg-primary text-lg font-extrabold text-white">{initials(user.name)}</AvatarFallback>
          </Avatar>
          <span aria-hidden className="absolute -right-1 -bottom-1 flex size-6 items-center justify-center rounded-full bg-pink-strong text-ink ring-2 ring-white animate-bob">
            <Sparkles className="size-3.5" />
          </span>
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate font-display text-xl font-extrabold text-ink">{user.name}</div>
          <div className="truncate text-sm text-muted-foreground">{user.email}</div>
          {org && (
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <RoleChip role={org.role} />
              <span className="inline-flex items-center gap-1 rounded-full bg-white/80 px-2.5 py-0.5 text-xs font-bold text-ink">
                <Building2 className="size-3.5" /> {org.name}
              </span>
            </div>
          )}
        </div>
        {details.data && (
          <dl className="flex gap-3">
            {[
              { label: 'Members', value: details.data.memberCount, icon: Users },
              { label: 'Projects', value: details.data.projectCount, icon: FolderKanban },
            ].map(({ label, value, icon: Icon }) => (
              <div key={label} className="min-w-24 rounded-2xl border-2 border-border bg-card px-4 py-3 text-center shadow-[0_3px_0_0_var(--border-strong)]">
                <dt className="flex items-center justify-center gap-1 text-[11px] font-bold tracking-wide text-muted-foreground uppercase"><Icon className="size-3.5" />{label}</dt>
                <dd className="font-display text-2xl font-extrabold text-primary">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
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
        <SectionTitle icon={UserRound} title="Profile" description="How you appear to your team." />
        <CardContent className="grid gap-5">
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
        <SectionTitle
          icon={KeyRound}
          tone="pink"
          title={hasPassword ? 'Change password' : 'Set a password'}
          description={hasPassword ? 'You will be signed out of other sessions.' : 'Add a password so you can also sign in with email.'}
        />
        <CardContent className="grid gap-5 sm:grid-cols-2">
          {hasPassword && <Field label="Current password" htmlFor="s-cur"><Input id="s-cur" type="password" autoComplete="current-password" value={pw.current} onChange={(e) => setPw({ ...pw, current: e.target.value })} /></Field>}
          <Field label="New password" htmlFor="s-new" hint="8+ characters with a letter and a number."><Input id="s-new" type="password" autoComplete="new-password" value={pw.next} onChange={(e) => setPw({ ...pw, next: e.target.value })} /></Field>
          {pw.next && <PasswordRules value={pw.next} />}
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
        <SectionTitle icon={Building2} title="Organization" description={details.data ? `${details.data.memberCount} ${details.data.memberCount === 1 ? 'member' : 'members'} · ${details.data.projectCount} ${details.data.projectCount === 1 ? 'project' : 'projects'} · created ${formatDate(org.createdAt)}` : ' '} />
        <CardContent className="grid gap-5">
          <Field label="Name" htmlFor="o-name"><Input id="o-name" disabled={!can('org:update')} value={form.name} onChange={(e) => setOrgForm({ ...form, name: e.target.value })} /></Field>
          <Field label="Description" htmlFor="o-desc" optional><Textarea id="o-desc" rows={2} disabled={!can('org:update')} value={form.description} onChange={(e) => setOrgForm({ ...form, description: e.target.value })} /></Field>
          {isAdmin && details.data?.joinCode && (
            <Field label="Join code" htmlFor="o-code" hint="Anyone with this code can join as a Developer. Rotate it to revoke the old one.">
              <div className="flex items-center gap-2 rounded-2xl border-2 border-dashed border-primary/40 bg-pink/60 p-2">
                <Ticket className="ml-1 size-5 shrink-0 text-primary" aria-hidden />
                <Input id="o-code" readOnly value={details.data.joinCode} className="border-0 bg-transparent font-mono text-base font-bold tracking-[0.2em] text-primary-strong shadow-none" />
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
        <SectionTitle icon={Users} tone="ink" title="Members" description="Roles control what each person can do in this organization." />
        <CardContent className="space-y-4">
          {members.data && members.data.length > 0 && (
            <ul className="grid grid-cols-2 gap-2 sm:grid-cols-4" aria-label="Members by role">
              {ROLES.map((r) => {
                const count = members.data.filter((mm) => mm.role === r).length;
                const { icon: Icon } = ROLE_META[r];
                return (
                  <li key={r} title={ROLE_META[r].blurb} className={cn('rounded-2xl border-2 px-3 py-2.5 transition-all', count ? 'border-border bg-card shadow-[0_3px_0_0_var(--border-strong)]' : 'border-dashed border-border bg-transparent opacity-60')}>
                    <div className="flex items-center gap-1.5 text-xs font-bold text-muted-foreground"><Icon className="size-3.5" />{ROLE_LABELS[r]}</div>
                    <div className="font-display text-xl font-extrabold text-ink">{count}</div>
                  </li>
                );
              })}
            </ul>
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
            <div className="divide-y overflow-hidden rounded-2xl border-2">
              {members.data?.map((mem) => (
                <div key={mem.userId} className={cn('flex items-center gap-3 px-4 py-3 transition-colors hover:bg-pink/40', mem.userId === me?.id && 'bg-pink/25')}>
                  <Avatar>{mem.avatarUrl && <AvatarImage src={mem.avatarUrl} alt="" />}<AvatarFallback className={cn('font-bold', tintFor(mem.email))}>{initials(mem.name)}</AvatarFallback></Avatar>
                  <div className="min-w-0 flex-1">
                    <div className="truncate text-sm font-medium">{mem.name}{mem.userId === me?.id && <span className="ml-1.5 rounded-full bg-primary/10 px-2 py-0.5 text-[11px] font-bold text-primary">You</span>}</div>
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
  return (
    <div className="mx-auto max-w-3xl animate-fade-in">
      <PageHeader icon={Settings} title="Settings" description="Manage your profile and organization." />
      <IdentityBanner />
      <Tabs defaultValue="profile">
        <TabsList>
          <TabsTrigger value="profile"><UserRound className="size-4" /> Profile</TabsTrigger>
          <TabsTrigger value="organization"><Users className="size-4" /> Organization & members</TabsTrigger>
        </TabsList>
        <TabsContent value="profile"><ProfileTab /></TabsContent>
        <TabsContent value="organization"><OrganizationTab /></TabsContent>
      </Tabs>
    </div>
  );
}
