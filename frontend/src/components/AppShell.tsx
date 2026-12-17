import { useState } from 'react';
import { Link, NavLink, Outlet, useMatch, useNavigate, useResolvedPath } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronsUpDown, FolderKanban, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, Settings, Sparkles, UserRound, X } from 'lucide-react';
import { useCan, useLogout } from '@/api/hooks';
import { useActiveOrg, useAuthStore } from '@/stores/auth';
import { cn, initials } from '@/lib/utils';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { Logo } from './Logo';
import { ROLE_LABELS } from './StatusBadge';

function OrgSwitcher() {
  const orgs = useAuthStore((s) => s.organizations);
  const setActive = useAuthStore((s) => s.setActiveOrg);
  const active = useActiveOrg();
  const qc = useQueryClient();
  const navigate = useNavigate();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="group flex w-full cursor-pointer items-center gap-2.5 rounded-2xl border border-white/10 bg-white/[0.04] p-2 text-left outline-none transition-colors hover:border-white/20 hover:bg-white/[0.08] focus-visible:ring-2 focus-visible:ring-primary">
        <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#8b5cf6] to-primary font-display text-xs font-extrabold text-white shadow-[0_2px_0_0_var(--primary-strong)]">
          {initials(active?.name ?? '?')}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-white">{active?.name}</div>
          <div className="truncate text-xs text-white/55">{active ? ROLE_LABELS[active.role] : ''}</div>
        </div>
        <ChevronsUpDown className="size-4 text-white/50 transition-colors group-hover:text-white/80" />
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="w-60">
        <DropdownMenuLabel>Organizations</DropdownMenuLabel>
        {orgs.map((o) => (
          <DropdownMenuItem
            key={o.id}
            onSelect={() => {
              setActive(o.id);
              qc.removeQueries({ predicate: (q) => q.queryKey[0] !== 'auth-config' && q.queryKey[0] !== 'ai-status' });
              navigate('/');
            }}
          >
            <span className="flex-1 truncate">{o.name}</span>
            {o.id === active?.id && <Check />}
          </DropdownMenuItem>
        ))}
        <DropdownMenuSeparator />
        <DropdownMenuItem onSelect={() => navigate('/onboarding?mode=new')}>
          <Plus /> Create or join organization
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function UserMenu() {
  const user = useAuthStore((s) => s.user);
  const logout = useLogout();
  const navigate = useNavigate();
  if (!user) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger className="flex w-full cursor-pointer items-center gap-2.5 rounded-2xl p-2 text-left outline-none transition-colors hover:bg-white/[0.06] focus-visible:ring-2 focus-visible:ring-primary">
        <Avatar className="size-9 ring-2 ring-white/15">
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
          <AvatarFallback className="bg-pink text-primary">{initials(user.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-semibold text-white">{user.name}</div>
          <div className="truncate text-xs text-white/50">{user.email}</div>
        </div>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="start" side="top" className="w-56">
        <DropdownMenuItem onSelect={() => navigate('/settings')}>
          <UserRound /> Profile & settings
        </DropdownMenuItem>
        <DropdownMenuSeparator />
        <DropdownMenuItem variant="destructive" onSelect={() => logout.mutate(undefined, { onSettled: () => navigate('/login') })}>
          <LogOut /> Sign out
        </DropdownMenuItem>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const nav = [
  { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
  { to: '/projects', label: 'Projects', icon: FolderKanban, end: false },
  { to: '/settings', label: 'Settings', icon: Settings, end: false },
];

/** True when `to` is the current route. Computed here because NavLink's function className can't pass through Radix Slot. */
function useIsActive(to: string, end: boolean) {
  const path = useResolvedPath(to);
  const exact = useMatch({ path: path.pathname, end: true });
  const nested = useMatch({ path: path.pathname, end: false });
  // "/projects/new" has its own button, so it shouldn't also light up "Projects".
  const isNew = useMatch('/projects/new');
  return end ? !!exact : !!nested && !(to === '/projects' && isNew);
}

function SideNavItem({ to, label, icon: Icon, end, onNavigate }: (typeof nav)[number] & { onNavigate?: () => void }) {
  const active = useIsActive(to, end);
  return (
    <NavLink
      to={to}
      end={end}
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group relative flex items-center gap-3 rounded-2xl px-2.5 py-2 font-display text-[15px] font-bold text-white/65 transition-all duration-150 hover:bg-white/[0.06] hover:text-white',
        active && 'bg-primary/25 text-white ring-1 ring-primary/60 ring-inset hover:bg-primary/30',
      )}
    >
      <span
        className={cn(
          'flex size-8 items-center justify-center rounded-xl bg-white/[0.06] text-white/70 transition-all duration-200 group-hover:scale-105 group-hover:bg-white/10 group-hover:text-white',
          active && 'bg-primary text-white shadow-[0_3px_0_0_var(--primary-strong)] group-hover:bg-primary',
        )}
      >
        <Icon className="size-[18px]" strokeWidth={2.2} />
      </span>
      {label}
      {active && <span className="ml-auto size-1.5 rounded-full bg-pink-strong" aria-hidden />}
    </NavLink>
  );
}

function Sidebar({ onNavigate, onCollapse }: { onNavigate?: () => void; onCollapse?: () => void }) {
  const can = useCan();
  return (
    <div className="flex h-full flex-col gap-5 p-4">
      <div className="flex items-center justify-between px-1 pt-1">
        <Link to="/" onClick={onNavigate} className="rounded-lg outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <Logo inverted />
        </Link>
        {onCollapse && (
          <Button variant="ghost" size="icon-sm" onClick={onCollapse} aria-label="Collapse sidebar" className="text-white/50 hover:bg-white/10 hover:text-white">
            <PanelLeftClose />
          </Button>
        )}
      </div>
      <OrgSwitcher />
      {can('project:create') && (
        <Button asChild className="w-full" onClick={onNavigate}>
          <Link to="/projects/new">
            <Plus strokeWidth={2.6} /> New project
          </Link>
        </Button>
      )}
      <nav className="grid gap-1" aria-label="Main">
        <div className="px-2.5 pb-1 text-[11px] font-bold tracking-[0.12em] text-white/35 uppercase">Workspace</div>
        {nav.map((n) => (
          <SideNavItem key={n.to} {...n} onNavigate={onNavigate} />
        ))}
      </nav>
      <div className="mt-auto grid gap-3">
        <div className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-primary/35 to-primary/10 p-3.5 ring-1 ring-white/10">
          <Sparkles className="absolute -top-1 -right-1 size-12 text-white/10 animate-spin-slow" />
          <div className="font-display text-sm font-extrabold text-white">Brief → PRD</div>
          <p className="mt-0.5 text-xs leading-relaxed text-white/60">Write a brief or upload a spec, and the AI drafts a reviewable PRD.</p>
        </div>
        <UserMenu />
      </div>
    </div>
  );
}

function RailItem({ to, label, icon: Icon, end = false }: { to: string; label: string; icon: typeof Plus; end?: boolean }) {
  const active = useIsActive(to, end);
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <NavLink
          to={to}
          end={end}
          aria-label={label}
          aria-current={active ? 'page' : undefined}
          className={cn(
            'flex size-10 items-center justify-center rounded-xl text-white/60 transition-all duration-150 hover:scale-105 hover:bg-white/10 hover:text-white',
            active && 'bg-primary text-white shadow-[0_3px_0_0_var(--primary-strong)] hover:bg-primary',
          )}
        >
          <Icon className="size-[18px]" strokeWidth={2.2} />
        </NavLink>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
}

/** Icon-only rail used when the sidebar is collapsed (and by default in the PRD workspace). */
function SidebarRail({ onExpand }: { onExpand: () => void }) {
  const can = useCan();
  const active = useActiveOrg();
  const user = useAuthStore((s) => s.user);
  return (
    <div className="flex h-full flex-col items-center gap-3 py-4">
      <Link to="/" aria-label="Dashboard"><Logo withText={false} inverted /></Link>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex size-9 items-center justify-center rounded-xl bg-gradient-to-br from-[#8b5cf6] to-primary font-display text-[11px] font-extrabold text-white">{initials(active?.name ?? '?')}</div>
        </TooltipTrigger>
        <TooltipContent side="right">{active?.name}</TooltipContent>
      </Tooltip>
      {can('project:create') && (
        <Tooltip>
          <TooltipTrigger asChild>
            <Button asChild size="icon" aria-label="New project"><Link to="/projects/new"><Plus strokeWidth={2.6} /></Link></Button>
          </TooltipTrigger>
          <TooltipContent side="right">New project</TooltipContent>
        </Tooltip>
      )}
      <div className="h-px w-7 bg-white/10" />
      {nav.map((n) => <RailItem key={n.to} {...n} />)}
      <div className="mt-auto flex flex-col items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={onExpand} aria-label="Expand sidebar" className="text-white/50 hover:bg-white/10 hover:text-white"><PanelLeftOpen /></Button>
          </TooltipTrigger>
          <TooltipContent side="right">Expand sidebar</TooltipContent>
        </Tooltip>
        {user && (
          <Link to="/settings" aria-label="Profile and settings">
            <Avatar className="size-9 ring-2 ring-white/15">
              {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
              <AvatarFallback className="bg-pink text-[11px] text-primary">{initials(user.name)}</AvatarFallback>
            </Avatar>
          </Link>
        )}
      </div>
    </div>
  );
}

const COLLAPSE_KEY = 'blueprint.sidebar';

export function AppShell() {
  const [open, setOpen] = useState(false);
  // The PRD workspace needs the width, so it starts with the rail; users can still expand it.
  const workspace = !!useMatch('/projects/:id/prd');
  const [pref, setPref] = useState<'expanded' | 'collapsed' | null>(() => (localStorage.getItem(COLLAPSE_KEY) as 'expanded' | 'collapsed' | null) ?? null);
  const collapsed = pref ? pref === 'collapsed' : workspace;
  const setCollapsed = (c: boolean) => {
    const v = c ? 'collapsed' : 'expanded';
    localStorage.setItem(COLLAPSE_KEY, v);
    setPref(v);
  };
  return (
    <div
      className={cn('min-h-screen bg-background lg:grid', collapsed ? 'lg:grid-cols-[68px_1fr]' : 'lg:grid-cols-[272px_1fr]')}
      style={{ '--sidebar-w': collapsed ? '68px' : '272px' } as React.CSSProperties}
    >
      <aside className="z-30 hidden bg-sidebar lg:block">
        <div className="sticky top-0 h-screen">
          {collapsed ? <SidebarRail onExpand={() => setCollapsed(false)} /> : <Sidebar onCollapse={() => setCollapsed(true)} />}
        </div>
      </aside>
      <header className="sticky top-0 z-30 flex h-[60px] items-center justify-between bg-sidebar px-4 text-white shadow-header lg:hidden">
        <Link to="/"><Logo inverted /></Link>
        <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Open menu" className="text-white/80 hover:bg-white/10 hover:text-white">
          <Menu />
        </Button>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-ink/45 backdrop-blur-[2px] animate-fade-in" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 bg-sidebar shadow-2xl animate-slide-in-right">
            <button className="absolute top-4 right-4 cursor-pointer rounded-lg p-1.5 text-white/60 hover:bg-white/10 hover:text-white" onClick={() => setOpen(false)} aria-label="Close menu">
              <X className="size-4" />
            </button>
            <Sidebar onNavigate={() => setOpen(false)} />
          </aside>
        </div>
      )}
      <main className="min-w-0">
        {workspace ? (
          <Outlet />
        ) : (
          <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-8">
            <Outlet />
          </div>
        )}
      </main>
    </div>
  );
}
