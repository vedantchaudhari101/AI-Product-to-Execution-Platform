import { useLayoutEffect, useRef } from 'react';
import { Plus, Trash2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import type { Origin, Priority } from '@/api/types';

/** Textarea that grows with its content, for inline PRD editing. */
export function AutoText({ value, onChange, className, placeholder, label }: { value: string; onChange: (v: string) => void; className?: string; placeholder?: string; label: string }) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = 'auto';
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      rows={1}
      aria-label={label}
      value={value}
      placeholder={placeholder}
      onChange={(e) => onChange(e.target.value)}
      className={cn(
        'w-full resize-none overflow-hidden rounded-md border border-dashed border-input bg-card px-2.5 py-1.5 text-sm outline-none focus:border-solid focus:border-ring focus:ring-[3px] focus:ring-ring/20',
        !value.trim() && 'border-destructive/60',
        className,
      )}
    />
  );
}

export function PrioritySelect({ value, onChange }: { value: Priority; onChange: (v: Priority) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Priority)}>
      <SelectTrigger className="h-8 w-28 text-xs" aria-label="Priority"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="must">Must</SelectItem>
        <SelectItem value="should">Should</SelectItem>
        <SelectItem value="could">Could</SelectItem>
        <SelectItem value="wont">Won't</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function OriginSelect({ value, onChange }: { value: Origin; onChange: (v: Origin) => void }) {
  return (
    <Select value={value} onValueChange={(v) => onChange(v as Origin)}>
      <SelectTrigger className="h-8 w-36 text-xs" aria-label="Source"><SelectValue /></SelectTrigger>
      <SelectContent>
        <SelectItem value="user_provided">From brief</SelectItem>
        <SelectItem value="ai_inferred">AI assumption</SelectItem>
      </SelectContent>
    </Select>
  );
}

export function RemoveButton({ onClick, label }: { onClick: () => void; label: string }) {
  return (
    <Button type="button" variant="ghost" size="icon-sm" onClick={onClick} aria-label={label} className="text-muted-foreground hover:text-destructive">
      <Trash2 />
    </Button>
  );
}

export function AddButton({ onClick, children }: { onClick: () => void; children: React.ReactNode }) {
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick} className="border-dashed">
      <Plus /> {children}
    </Button>
  );
}

/** Next sequential ID for a prefix, e.g. FR-007 after FR-006. */
export function nextId(ids: string[], prefix: string, pad: number) {
  const max = ids.reduce((m, id) => Math.max(m, Number(id.replace(/\D/g, '')) || 0), 0);
  return `${prefix}-${String(max + 1).padStart(pad, '0')}`;
}

export function update<T>(list: T[], index: number, patch: Partial<T>): T[] {
  return list.map((item, i) => (i === index ? { ...item, ...patch } : item));
}
