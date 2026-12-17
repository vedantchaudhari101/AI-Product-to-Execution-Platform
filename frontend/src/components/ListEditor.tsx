import { useState } from 'react';
import { Plus, X } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Button } from '@/components/ui/button';

/** Editable list of short strings (objectives, features...). Enter adds an item. */
export function ListEditor({ id, value, onChange, placeholder, disabled }: { id?: string; value: string[]; onChange: (v: string[]) => void; placeholder?: string; disabled?: boolean }) {
  const [draft, setDraft] = useState('');
  const add = () => {
    const v = draft.trim();
    if (!v) return;
    onChange([...value, v]);
    setDraft('');
  };
  return (
    <div className="grid gap-2">
      {value.length > 0 && (
        <ul className="grid gap-1.5">
          {value.map((item, i) => (
            <li key={`${item}-${i}`} className="group flex items-center gap-2 rounded-xl border-2 bg-pink/50 border-pink-strong/60 py-1.5 pr-1.5 pl-3 text-sm">
              <span className="size-1.5 shrink-0 rounded-full bg-primary/60" />
              <span className="flex-1">{item}</span>
              {!disabled && (
                <button
                  type="button"
                  aria-label={`Remove ${item}`}
                  onClick={() => onChange(value.filter((_, j) => j !== i))}
                  className="rounded p-1 text-muted-foreground opacity-60 hover:bg-muted hover:text-foreground group-hover:opacity-100"
                >
                  <X className="size-3.5" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
      {!disabled && (
        <div className="flex gap-2">
          <Input
            id={id}
            value={draft}
            placeholder={placeholder}
            onChange={(e) => setDraft(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === 'Enter') {
                e.preventDefault();
                add();
              }
            }}
          />
          <Button type="button" variant="outline" onClick={add} disabled={!draft.trim()}>
            <Plus /> Add
          </Button>
        </div>
      )}
    </div>
  );
}
