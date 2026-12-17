import { cn } from '@/lib/utils';

export function Logo({ className, withText = true, inverted = false }: { className?: string; withText?: boolean; inverted?: boolean }) {
  return (
    <div className={cn('group/logo flex items-center gap-2.5', className)}>
      <svg viewBox="0 0 32 32" className="size-8 shrink-0 transition-transform duration-300 group-hover/logo:-rotate-6 group-hover/logo:scale-105" aria-hidden>
        <rect y="2" width="32" height="30" rx="9" fill="#461c97" />
        <rect width="32" height="30" rx="9" fill="#602ac5" />
        <path d="M10 8.5h8.2a3.8 3.8 0 0 1 0 7.6H10zM10 16.1h9.2a3.8 3.8 0 0 1 0 7.6H10z" fill="none" stroke="#fff" strokeWidth="2.6" strokeLinejoin="round" />
        <circle cx="25" cy="7" r="2.2" fill="#fceaff" />
      </svg>
      {withText && <span className={cn('font-display text-[17px] font-extrabold tracking-tight', inverted ? 'text-white' : 'text-ink')}>Blueprint</span>}
    </div>
  );
}
