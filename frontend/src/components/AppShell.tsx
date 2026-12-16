import { useState } from 'react';
import { Link, NavLink, Outlet, useMatch, useNavigate } from 'react-router';
import { useQueryClient } from '@tanstack/react-query';
import { Check, ChevronsUpDown, FolderKanban, LayoutDashboard, LogOut, Menu, PanelLeftClose, PanelLeftOpen, Plus, Settings, UserRound, X } from 'lucide-react';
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
      <DropdownMenuTrigger className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg border bg-card p-2 text-left shadow-xs outline-none hover:bg-muted/60">
        <div className="flex size-8 items-center justify-center rounded-md bg-gradient-to-br from-primary to-violet-500 text-xs font-semibold text-white">
          {initials(active?.name ?? '?')}
        </div>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{active?.name}</div>
          <div className="truncate text-xs text-muted-foreground">{active ? ROLE_LABELS[active.role] : ''}</div>
        </div>
        <ChevronsUpDown className="size-4 text-muted-foreground" />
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
      <DropdownMenuTrigger className="flex w-full cursor-pointer items-center gap-2.5 rounded-lg p-2 text-left outline-none hover:bg-muted">
        <Avatar>
          {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
          <AvatarFallback>{initials(user.name)}</AvatarFallback>
        </Avatar>
        <div className="min-w-0 flex-1">
          <div className="truncate text-sm font-medium">{user.name}</div>
          <div className="truncate text-xs text-muted-foreground">{user.email}</div>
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

function Sidebar({ onNavigate, onCollapse }: { onNavigate?: () => void; onCollapse?: () => void }) {
  const can = useCan();
  return (
    <div className="flex h-full flex-col gap-4 p-3">
      <div className="flex items-center justify-between px-2 pt-1">
        <Link to="/" onClick={onNavigate}>
          <Logo />
        </Link>
        {onCollapse && (
          <Button variant="ghost" size="icon-sm" onClick={onCollapse} aria-label="Collapse sidebar" className="text-muted-foreground">
            <PanelLeftClose />
          </Button>
        )}
      </div>
      <OrgSwitcher />
      {can('project:create') && (
        <Button asChild className="w-full justify-start" onClick={onNavigate}>
          <Link to="/projects/new">
            <Plus /> New project
          </Link>
        </Button>
      )}
      <nav className="grid gap-0.5">
        {nav.map(({ to, label, icon: Icon, end }) => (
          <NavLink
            key={to}
            to={to}
            end={end}
            onClick={onNavigate}
            className={({ isActive }) =>
              cn(
                'flex items-center gap-2.5 rounded-md px-2.5 py-2 text-sm font-medium text-muted-foreground transition-colors hover:bg-muted hover:text-foreground',
                isActive && 'bg-card text-foreground shadow-xs ring-1 ring-border',
              )
            }
          >
            <Icon className="size-4" /> {label}
          </NavLink>
        ))}
      </nav>
      <div className="mt-auto">
        <UserMenu />
      </div>
    </div>
  );
}

/** Icon-only rail used when the sidebar is collapsed (and by default in the PRD workspace). */
function SidebarRail({ onExpand }: { onExpand: () => void }) {
  const can = useCan();
  const active = useActiveOrg();
  const user = useAuthStore((s) => s.user);
  const item = (to: string, label: string, Icon: typeof Plus, end = false) => (
    <Tooltip key={to}>
      <TooltipTrigger asChild>
        <NavLink
          to={to}
          end={end}
          aria-label={label}
          className={({ isActive }) =>
            cn('flex size-9 items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground', isActive && 'bg-card text-foreground shadow-xs ring-1 ring-border')
          }
        >
          <Icon className="size-4" />
        </NavLink>
      </TooltipTrigger>
      <TooltipContent side="right">{label}</TooltipContent>
    </Tooltip>
  );
  return (
    <div className="flex h-full flex-col items-center gap-3 py-3">
      <Link to="/" aria-label="Dashboard"><Logo withText={false} /></Link>
      <Tooltip>
        <TooltipTrigger asChild>
          <div className="flex size-8 items-center justify-center rounded-md bg-gradient-to-br from-primary to-violet-500 text-[11px] font-semibold text-white">{initials(active?.name ?? '?')}</div>
        </TooltipTrigger>
        <TooltipContent side="right">{active?.name}</TooltipContent>
      </Tooltip>
      {can('project:create') && item('/projects/new', 'New project', Plus)}
      <div className="h-px w-6 bg-border" />
      {nav.map((n) => item(n.to, n.label, n.icon, n.end))}
      <div className="mt-auto flex flex-col items-center gap-2">
        <Tooltip>
          <TooltipTrigger asChild>
            <Button variant="ghost" size="icon-sm" onClick={onExpand} aria-label="Expand sidebar" className="text-muted-foreground"><PanelLeftOpen /></Button>
          </TooltipTrigger>
          <TooltipContent side="right">Expand sidebar</TooltipContent>
        </Tooltip>
        {user && (
          <Link to="/settings" aria-label="Profile and settings">
            <Avatar className="size-8">
              {user.avatarUrl && <AvatarImage src={user.avatarUrl} alt="" />}
              <AvatarFallback className="text-[11px]">{initials(user.name)}</AvatarFallback>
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
      className={cn('min-h-screen lg:grid', collapsed ? 'lg:grid-cols-[60px_1fr]' : 'lg:grid-cols-[260px_1fr]')}
      style={{ '--sidebar-w': collapsed ? '60px' : '260px' } as React.CSSProperties}
    >
      <aside className="sticky top-0 z-30 hidden h-screen border-r bg-sidebar lg:block">
        {collapsed ? <SidebarRail onExpand={() => setCollapsed(false)} /> : <Sidebar onCollapse={() => setCollapsed(true)} />}
      </aside>
      <header className="sticky top-0 z-30 flex items-center justify-between border-b bg-card/80 px-4 py-2.5 backdrop-blur lg:hidden">
        <Logo />
        <Button variant="ghost" size="icon" onClick={() => setOpen(true)} aria-label="Open menu">
          <Menu />
        </Button>
      </header>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-black/30" onClick={() => setOpen(false)} />
          <aside className="absolute inset-y-0 left-0 w-72 border-r bg-sidebar shadow-xl animate-fade-in">
            <button className="absolute top-3 right-3 rounded p-1 text-muted-foreground" onClick={() => setOpen(false)} aria-label="Close menu">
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
          <div className="mx-auto w-full max-w-6xl px-4 py-6 sm:px-6 lg:px-10 lg:py-10">
            <Outlet />
          </div>
        )}
      </main>
    </div>
  );
}
