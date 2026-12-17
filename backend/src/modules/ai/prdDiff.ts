import { SECTION_KEYS, SECTION_TITLES, type PrdContent, type PrdSectionKey } from './prd.schema';

/**
 * Section-level comparison of two PRDs. Lists are matched by item id (or by text for plain string
 * lists), so a reworded requirement shows as "modified", not as one removal plus one addition.
 * Used for refinement proposals, version comparison and to verify that refinements leave
 * unrelated sections untouched.
 */
export type ChangeKind = 'added' | 'removed' | 'modified';

export interface ItemChange {
  id: string;
  label: string;
  change: ChangeKind;
  /** Field names that differ (modified items only). */
  fields?: string[];
  before?: unknown;
  after?: unknown;
}

export interface SectionDiff {
  key: PrdSectionKey;
  title: string;
  changed: boolean;
  kind: 'text' | 'list';
  before?: string;
  after?: string;
  items: ItemChange[];
  counts: Record<ChangeKind, number>;
}

export interface PrdDiff {
  sections: SectionDiff[];
  changedSections: PrdSectionKey[];
  totals: Record<ChangeKind, number>;
}

/** Key-order-insensitive JSON, so a re-serialised but identical item never shows as modified. */
function stable(v: unknown): string {
  if (Array.isArray(v)) return `[${v.map(stable).join(',')}]`;
  if (v && typeof v === 'object') {
    return `{${Object.keys(v as object)
      .sort()
      .map((k) => `${JSON.stringify(k)}:${stable((v as Record<string, unknown>)[k])}`)
      .join(',')}}`;
  }
  return JSON.stringify(v ?? null);
}
const same = (a: unknown, b: unknown) => stable(a) === stable(b);
const clip = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function labelOf(item: unknown): string {
  if (typeof item === 'string') return clip(item);
  const o = item as Record<string, unknown>;
  const text = o.title ?? o.name ?? o.goal ?? o.feature ?? o.statement ?? o.rule ?? o.constraint ?? o.question ?? o.risk ?? o.recommendation ?? '';
  return clip(String(text));
}

function diffList(before: unknown[], after: unknown[], keyOf: (x: unknown) => string, prefix = ''): ItemChange[] {
  const out: ItemChange[] = [];
  const a = new Map(before.map((x) => [keyOf(x), x]));
  const b = new Map(after.map((x) => [keyOf(x), x]));
  for (const [k, x] of b) {
    const prev = a.get(k);
    if (prev === undefined) out.push({ id: prefix + k, label: labelOf(x), change: 'added', after: x });
    else if (!same(prev, x)) {
      const fields =
        typeof x === 'object' && x
          ? Object.keys({ ...(prev as object), ...(x as object) }).filter((f) => !same((prev as Record<string, unknown>)[f], (x as Record<string, unknown>)[f]))
          : undefined;
      out.push({ id: prefix + k, label: labelOf(x), change: 'modified', fields, before: prev, after: x });
    }
  }
  for (const [k, x] of a) if (!b.has(k)) out.push({ id: prefix + k, label: labelOf(x), change: 'removed', before: x });
  return out;
}

const byId = (x: unknown) => String((x as { id: string }).id);
const byText = (x: unknown) => String(x);

function diffSection(key: PrdSectionKey, a: PrdContent, b: PrdContent): SectionDiff {
  const base = { key, title: SECTION_TITLES[key] };
  const va = a[key];
  const vb = b[key];
  let items: ItemChange[] = [];
  let kind: SectionDiff['kind'] = 'list';
  let before: string | undefined;
  let after: string | undefined;

  if (typeof va === 'string' || typeof vb === 'string') {
    kind = 'text';
    before = String(va ?? '');
    after = String(vb ?? '');
  } else if (key === 'targetAudience') {
    items = diffList(va as string[], vb as string[], byText);
  } else if (key === 'scope') {
    const sa = a.scope;
    const sb = b.scope;
    if (sa.summary !== sb.summary) items.push({ id: 'summary', label: 'Scope summary', change: 'modified', fields: ['summary'], before: sa.summary, after: sb.summary });
    items.push(...diffList(sa.inScope, sb.inScope, byId));
    items.push(...diffList(sa.outOfScope, sb.outOfScope, (x) => (x as { feature: string }).feature, 'Out of scope: '));
  } else if (key === 'mvpRecommendations') {
    const ma = a.mvpRecommendations;
    const mb = b.mvpRecommendations;
    if (ma.summary !== mb.summary) items.push({ id: 'summary', label: 'MVP summary', change: 'modified', fields: ['summary'], before: ma.summary, after: mb.summary });
    items.push(...diffList(ma.recommendations, mb.recommendations, byId));
  } else {
    items = diffList(va as unknown[], vb as unknown[], byId);
  }

  const changed = kind === 'text' ? before !== after : items.length > 0;
  const counts = { added: 0, removed: 0, modified: 0 } as Record<ChangeKind, number>;
  if (kind === 'text' && changed) counts.modified = 1;
  for (const i of items) counts[i.change] += 1;
  return { ...base, changed, kind, before, after, items, counts };
}

export function diffPrd(a: PrdContent, b: PrdContent): PrdDiff {
  const sections = SECTION_KEYS.map((k) => diffSection(k, a, b));
  const totals = { added: 0, removed: 0, modified: 0 } as Record<ChangeKind, number>;
  for (const s of sections) for (const k of Object.keys(totals) as ChangeKind[]) totals[k] += s.counts[k];
  return { sections, changedSections: sections.filter((s) => s.changed).map((s) => s.key), totals };
}

/** IDs present in `a` but missing from `b`, across every id-carrying list. */
export function removedIds(a: PrdContent, b: PrdContent): string[] {
  const d = diffPrd(a, b);
  return d.sections.flatMap((s) => s.items.filter((i) => i.change === 'removed' && /^[A-Z]+-\d+$/.test(i.id)).map((i) => i.id));
}
