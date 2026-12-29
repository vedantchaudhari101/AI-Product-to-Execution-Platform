import { Fragment, useEffect, useState } from 'react';
import { Link, useLocation, useMatch } from 'react-router';
import { useAIStatus, useProject } from '@/api/hooks';
import { cn } from '@/lib/utils';
import { MotionToggle } from '@/components/blueprint/MotionToggle';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';

const PROVIDER: Record<string, string> = { gemini: 'Gemini', anthropic: 'Claude', openai: 'OpenAI', 'openai-compatible': 'AI model' };

/** Whether PRD generation is available, and with which model. */
export function AiStatusChip() {
  const { data } = useAIStatus();
  if (!data) return null;
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <span tabIndex={0} className="inline-flex h-8 cursor-default items-center gap-2 rounded-lg px-2.5 text-[13px] font-medium text-foreground/75 outline-none focus-visible:ring-2 focus-visible:ring-primary">
          <span className={cn('size-2 rounded-full', data.configured ? 'bg-success' : 'bg-warning')} />
          {data.configured ? `${PROVIDER[data.provider ?? ''] ?? 'AI'} ready` : 'AI not configured'}
        </span>
      </TooltipTrigger>
      <TooltipContent>{data.configured ? `PRDs are drafted with ${data.model ?? 'the configured model'}` : 'An administrator needs to add an API key on the backend'}</TooltipContent>
    </Tooltip>
  );
}

function useTrail(): { label: string; to?: string }[] {
  const { pathname } = useLocation();
  const m = useMatch('/projects/:id/*');
  const id = m?.params.id === 'new' ? undefined : m?.params.id;
  const project = useProject(id);
  if (pathname === '/') return [{ label: 'Dashboard' }];
  if (pathname.startsWith('/settings')) return [{ label: 'Settings' }];
  if (pathname === '/projects') return [{ label: 'Projects' }];
  if (pathname === '/projects/new') return [{ label: 'Projects', to: '/projects' }, { label: 'New project' }];
  if (id) {
    const name = project.data?.name ?? 'Project';
    const base = [{ label: 'Projects', to: '/projects' }];
    return pathname.endsWith('/brief') ? [...base, { label: name, to: `/projects/${id}` }, { label: 'Brief' }] : [...base, { label: name }];
  }
  return [{ label: 'Not found' }];
}

/** Desktop header: where you are, drawn as connected points, and the state of the AI. */
export function TopBar() {
  const trail = useTrail();
  const [scrolled, setScrolled] = useState(false);
  useEffect(() => {
    const on = () => setScrolled(window.scrollY > 12);
    on();
    window.addEventListener('scroll', on, { passive: true });
    return () => window.removeEventListener('scroll', on);
  }, []);
  return (
    <header className={cn('sticky top-0 z-20 hidden h-16 items-center justify-between gap-4 px-10 transition-[background-color,box-shadow] duration-300 lg:flex', scrolled && 'bg-white/85 shadow-header backdrop-blur-md')}>
      <nav aria-label="Breadcrumb" data-quiet>
        <ol className="flex items-center text-sm">
          {trail.map((t, i) => (
            <Fragment key={`${i}-${t.label}`}>
              {i > 0 && <li aria-hidden className="mx-2.5 h-0.5 w-6 rounded-full bg-border-strong" />}
              <li className="flex min-w-0 items-center gap-2">
                <span aria-hidden className={cn('size-2 rounded-full', i === trail.length - 1 ? 'bg-primary ring-4 ring-primary/12' : 'bg-border-strong')} />
                {t.to ? (
                  <Link to={t.to} className="max-w-56 truncate rounded font-medium text-muted-foreground transition-colors hover:text-primary">{t.label}</Link>
                ) : (
                  <span aria-current="page" className="max-w-72 truncate font-semibold text-ink">{t.label}</span>
                )}
              </li>
            </Fragment>
          ))}
        </ol>
      </nav>
      <div className="flex items-center gap-1" data-quiet>
        <AiStatusChip />
        <MotionToggle />
      </div>
    </header>
  );
}
