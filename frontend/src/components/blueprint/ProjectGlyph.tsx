import { useMemo } from 'react';
import { cn } from '@/lib/utils';

const TINTS = [
  { bg: '#fceaff', line: '#602ac5', node: '#602ac5' },
  { bg: '#602ac5', line: '#fceaff', node: '#ffffff' },
  { bg: '#1f1926', line: '#efc4f7', node: '#fceaff' },
  { bg: '#f1e9ff', line: '#1f1926', node: '#602ac5' },
];

/** Picks 4 or 5 points on a 3x3 grid, left to right, from the project id. The same id always draws the same mark. */
export function glyphFor(id: string) {
  let h = 2166136261;
  for (const ch of id) h = Math.imul(h ^ ch.charCodeAt(0), 16777619) >>> 0;
  const take = (n: number) => { h = Math.imul(h ^ (h >>> 13), 1540483477) >>> 0; return (h >>> 8) % n; };
  const at = (c: number, r: number) => [10 + c * 10, 10 + r * 10] as const;
  const start = take(3);
  const end = take(3);
  const mid = take(3);
  const branch = (mid + 1 + take(2)) % 3;
  const points = [at(0, start), at(1, mid), at(1, branch), at(2, end)];
  if (take(2)) points.push(at(2, (end + 1 + take(2)) % 3));
  const [s, m, b, e, extra] = points;
  const lines = [[s, m], [s, b], [m, e], [b, extra ?? e]];
  return { points, lines, tint: TINTS[take(TINTS.length)] };
}

/** A project's own little dependency graph, used instead of a letter tile. */
export function ProjectGlyph({ id, className }: { id: string; className?: string }) {
  const g = useMemo(() => glyphFor(id), [id]);
  return (
    <svg viewBox="0 0 40 40" className={cn('size-10 shrink-0', className)} aria-hidden>
      <rect x="0.5" y="0.5" width="39" height="39" rx="11.5" fill={g.tint.bg} stroke="#fceaff" strokeOpacity="0.22" />
      {g.lines.map(([a, b], i) => <path key={i} d={`M${a[0]} ${a[1]}L${b[0]} ${b[1]}`} stroke={g.tint.line} strokeWidth="2" strokeLinecap="round" opacity="0.55" />)}
      {g.points.map(([x, y], i) => <circle key={i} cx={x} cy={y} r={i === 0 ? 3.6 : 2.7} fill={g.tint.node} />)}
    </svg>
  );
}
