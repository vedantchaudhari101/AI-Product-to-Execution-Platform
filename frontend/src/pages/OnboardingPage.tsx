import { useState } from 'react';
import { useNavigate, useSearchParams, Link } from 'react-router';
import { Building2, KeyRound } from 'lucide-react';
import { toast } from 'sonner';
import { useCreateOrg, useJoinOrg, useLogout } from '@/api/hooks';
import { errorMessage } from '@/lib/api';
import { useAuthStore } from '@/stores/auth';
import { cn } from '@/lib/utils';
import { LiveBlueprint } from '@/components/blueprint/LiveBlueprint';
import { Logo } from '@/components/Logo';
import { Button } from '@/components/ui/button';
import { Card, CardContent } from '@/components/ui/card';
import { Field } from '@/components/ui/field';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';

/** Organization setup: create a new organization or join one with a join code. */
export function OnboardingPage() {
  const [mode, setMode] = useState<'create' | 'join'>('create');
  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [code, setCode] = useState('');
  const [error, setError] = useState<string>();
  const create = useCreateOrg();
  const join = useJoinOrg();
  const logout = useLogout();
  const navigate = useNavigate();
  const user = useAuthStore((s) => s.user);
  const hasOrgs = useAuthStore((s) => s.organizations.length > 0);
  const [params] = useSearchParams();

  const submit = (e: React.FormEvent) => {
    e.preventDefault();
    setError(undefined);
    if (mode === 'create') {
      if (name.trim().length < 2) return setError('Organization name must be at least 2 characters');
      create.mutate(
        { name: name.trim(), description: description.trim() },
        { onSuccess: (o) => (toast.success(`${o.name} is ready`), navigate('/')), onError: (e) => setError(errorMessage(e)) },
      );
    } else {
      if (code.trim().length < 6) return setError('Enter the join code your admin shared');
      join.mutate(code.trim(), { onSuccess: (o) => (toast.success(`Joined ${o.name}`), navigate('/')), onError: (e) => setError(errorMessage(e)) });
    }
  };

  const options = [
    { key: 'create' as const, icon: Building2, title: 'Create an organization', text: 'Start fresh and invite your team.' },
    { key: 'join' as const, icon: KeyRound, title: 'Join with a code', text: 'Use a code shared by an admin.' },
  ];

  return (
    <div className="relative isolate flex min-h-screen flex-col items-center px-4 py-12">
      <LiveBlueprint className="fixed -z-10" />
      <Logo />
      <div className="mt-10 w-full max-w-lg animate-fade-in">
        <div data-quiet>
        <h1 className="text-center text-[40px] leading-tight font-extrabold tracking-[-0.035em] text-ink">{hasOrgs && params.get('mode') ? 'Add an organization' : `Welcome${user ? `, ${user.name.split(' ')[0]}` : ''}`}</h1>
        <p className="mt-1.5 text-center text-sm text-muted-foreground">Projects live inside an organization. Set one up to get started.</p>
        </div>
        <div className="mt-8 grid grid-cols-2 gap-3">
          {options.map((o) => (
            <button
              key={o.key}
              type="button"
              onClick={() => (setMode(o.key), setError(undefined))}
              className={cn(
                'group cursor-pointer rounded-2xl border bg-card p-4 text-left shadow-soft transition-all hover:-translate-y-0.5 hover:border-primary/40 active:translate-y-0.5 active:shadow-none',
                mode === o.key && 'border-primary bg-primary-soft/40 ring-1 ring-primary',
              )}
            >
              <span className={cn('flex size-10 items-center justify-center rounded-xl transition-transform group-hover:-rotate-6', mode === o.key ? 'bg-primary text-white' : 'bg-pink text-primary')}><o.icon className="size-5" /></span>
              <div className="mt-3 font-display text-[15px] font-extrabold">{o.title}</div>
              <div className="mt-0.5 text-xs text-muted-foreground">{o.text}</div>
            </button>
          ))}
        </div>
        <Card className="mt-4">
          <CardContent>
            <form onSubmit={submit} className="grid gap-4" noValidate>
              {mode === 'create' ? (
                <>
                  <Field label="Organization name" htmlFor="org-name">
                    <Input id="org-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="Acme Product Studio" autoFocus />
                  </Field>
                  <Field label="Description" htmlFor="org-desc" optional>
                    <Textarea id="org-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What does your team build?" rows={3} />
                  </Field>
                </>
              ) : (
                <Field label="Join code" htmlFor="join-code" hint="Admins find it under Settings → Organization.">
                  <Input id="join-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. 8fK2xQ9sLm1a" autoFocus />
                </Field>
              )}
              {error && <p className="rounded-xl border-2 border-red-200 bg-red-50 px-3 py-2 text-sm text-red-700">{error}</p>}
              <Button type="submit" loading={create.isPending || join.isPending}>
                {mode === 'create' ? 'Create organization' : 'Join organization'}
              </Button>
            </form>
          </CardContent>
        </Card>
        <div className="mt-6 text-center text-sm text-muted-foreground">
          {hasOrgs ? (
            <Link to="/" className="hover:text-foreground">Back to dashboard</Link>
          ) : (
            <button className="cursor-pointer hover:text-foreground" onClick={() => logout.mutate(undefined, { onSettled: () => navigate('/login') })}>
              Sign out
            </button>
          )}
        </div>
      </div>
    </div>
  );
}
