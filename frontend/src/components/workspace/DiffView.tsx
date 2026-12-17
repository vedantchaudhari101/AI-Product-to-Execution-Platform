import { useState } from 'react';
import { Minus, PencilLine, Plus } from 'lucide-react';
import type { ItemChange, PrdDiff, SectionDiff } from '@/api/types';
import { cn } from '@/lib/utils';
import { Badge } from '@/components/ui/badge';
import { humanize } from './meta';

/** Renders any PRD value compactly: strings as-is, string lists as bullets, objects as field rows. */
function Value({ value }: { value: unknown }) {
  if (value === null || value === undefined || value === '') return <span className="text-muted-foreground italic">empty</span>;
  if (typeof value === 'string' || typeof value === 'number' || typeof value === 'boolean') return <span className="whitespace-pre-line">{String(value)}</span>;
  if (Array.isArray(value)) {
    if (!value.length) return <span className="text-muted-foreground italic">none</span>;
    return (
      <ul className="list-disc space-y-0.5 pl-4">
        {value.map((v, i) => <li key={i}><Value value={v} /></li>)}
      </ul>
    );
  }
  const entries = Object.entries(value as Record<string, unknown>).filter(([k]) => k !== 'sourceRef' || (value as Record<string, unknown>)[k]);
  return (
    <dl className="grid gap-1">
      {entries.map(([k, v]) => (
        <div key={k} className="grid grid-cols-[8rem_1fr] gap-2">
          <dt className="text-muted-foreground">{humanize(k)}</dt>
          <dd><Value value={v} /></dd>
        </div>
      ))}
    </dl>
  );
}

const TONE = {
  added: { icon: Plus, row: 'border-emerald-200 bg-emerald-50/60', badge: 'success' as const, label: 'Added' },
  removed: { icon: Minus, row: 'border-red-200 bg-red-50/60', badge: 'danger' as const, label: 'Removed' },
  modified: { icon: PencilLine, row: 'border-amber-200 bg-amber-50/50', badge: 'warning' as const, label: 'Changed' },
};

function ItemRow({ item }: { item: ItemChange }) {
  const [open, setOpen] = useState(item.change !== 'modified' || (item.fields?.length ?? 0) <= 3);
  const t = TONE[item.change];
  const before = item.before as Record<string, unknown> | string | undefined;
  const after = item.after as Record<string, unknown> | string | undefined;
  return (
    <li className={cn('rounded-xl border px-3 py-2.5 text-[13px]', t.row)}>
      <button type="button" className="flex w-full cursor-pointer items-start gap-2 text-left" onClick={() => setOpen((o) => !o)} aria-expanded={open}>
        <t.icon className="mt-0.5 size-3.5 shrink-0" />
        <span className="font-mono text-[11px] font-semibold text-muted-foreground">{item.id.length < 14 ? item.id : ''}</span>
        <span className={cn('min-w-0 flex-1 font-medium', item.change === 'removed' && 'line-through decoration-red-400')}>{item.label || item.id}</span>
        {item.fields?.length ? <span className="text-xs text-muted-foreground">{item.fields.map(humanize).join(', ')}</span> : null}
      </button>
      {open && (
        <div className="mt-2 pl-5">
          {item.change === 'modified' && typeof before === 'object' && typeof after === 'object' && item.fields ? (
            <div className="space-y-2">
              {item.fields.map((f) => (
                <div key={f} className="grid gap-1.5 md:grid-cols-2">
                  <div className="rounded-md bg-red-100/50 px-2.5 py-1.5"><div className="mb-0.5 text-[11px] font-medium text-red-800">{humanize(f)} · before</div><Value value={(before as Record<string, unknown>)[f]} /></div>
                  <div className="rounded-md bg-emerald-100/50 px-2.5 py-1.5"><div className="mb-0.5 text-[11px] font-medium text-emerald-800">{humanize(f)} · after</div><Value value={(after as Record<string, unknown>)[f]} /></div>
                </div>
              ))}
            </div>
          ) : item.change === 'modified' ? (
            <div className="grid gap-1.5 md:grid-cols-2">
              <div className="rounded-md bg-red-100/50 px-2.5 py-1.5"><Value value={before} /></div>
              <div className="rounded-md bg-emerald-100/50 px-2.5 py-1.5"><Value value={after} /></div>
            </div>
          ) : (
            <Value value={item.change === 'added' ? after : before} />
          )}
        </div>
      )}
    </li>
  );
}

function SectionCard({ s, description }: { s: SectionDiff; description?: string }) {
  return (
    <section className="rounded-xl border bg-card" data-testid={`diff-${s.key}`}>
      <header className="flex flex-wrap items-center gap-2 border-b px-4 py-3">
        <h3 className="text-sm font-semibold">{s.title}</h3>
        <div className="ml-auto flex gap-1.5">
          {s.counts.added > 0 && <Badge variant="success">+{s.counts.added} added</Badge>}
          {s.counts.modified > 0 && <Badge variant="warning">{s.counts.modified} changed</Badge>}
          {s.counts.removed > 0 && <Badge variant="danger">−{s.counts.removed} removed</Badge>}
        </div>
        {description && <p className="w-full text-[13px] text-muted-foreground">{description}</p>}
      </header>
      <div className="p-4">
        {s.kind === 'text' ? (
          <div className="grid gap-3 text-[13px] md:grid-cols-2">
            <div className="rounded-xl border border-red-200 bg-red-50/60 p-3"><div className="mb-1 text-[11px] font-semibold tracking-wide text-red-800 uppercase">Before</div><span className="whitespace-pre-line">{s.before}</span></div>
            <div className="rounded-xl border border-emerald-200 bg-emerald-50/60 p-3"><div className="mb-1 text-[11px] font-semibold tracking-wide text-emerald-800 uppercase">After</div><span className="whitespace-pre-line">{s.after}</span></div>
          </div>
        ) : (
          <ul className="space-y-2">{s.items.map((i) => <ItemRow key={`${i.change}-${i.id}`} item={i} />)}</ul>
        )}
      </div>
    </section>
  );
}

/** Section-level comparison. Unchanged sections are summarised so reviewers see what was preserved. */
export function DiffView({ diff, descriptions = {} }: { diff: PrdDiff; descriptions?: Record<string, string> }) {
  const changed = diff.sections.filter((s) => s.changed);
  const unchanged = diff.sections.filter((s) => !s.changed);
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap gap-2 text-sm">
        <Badge variant="success">+{diff.totals.added} added</Badge>
        <Badge variant="warning">{diff.totals.modified} changed</Badge>
        <Badge variant="danger">−{diff.totals.removed} removed</Badge>
        <span className="text-muted-foreground">across {changed.length} section{changed.length === 1 ? '' : 's'}</span>
      </div>
      {changed.length === 0 && <p className="rounded-xl border border-dashed p-4 text-sm text-muted-foreground">These versions are identical.</p>}
      {changed.map((s) => <SectionCard key={s.key} s={s} description={descriptions[s.key]} />)}
      {unchanged.length > 0 && (
        <p className="text-xs text-muted-foreground">
          Unchanged and preserved: {unchanged.map((s) => s.title).join(', ')}.
        </p>
      )}
    </div>
  );
}
