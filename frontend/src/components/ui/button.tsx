import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Chunky, tactile buttons: solid variants sit on a darker "ledge" (bottom shadow) that they press
 * into on click, lift slightly on hover, and use the rounded display face.
 */
export const buttonVariants = cva(
  [
    'relative inline-flex items-center justify-center gap-2 whitespace-nowrap rounded-xl font-display text-sm font-bold tracking-[0.01em] select-none shrink-0 cursor-pointer outline-none',
    'transition-[transform,box-shadow,background-color,border-color,color] duration-150 ease-out',
    'disabled:pointer-events-none disabled:opacity-50 disabled:shadow-none',
    'focus-visible:ring-[3px] focus-visible:ring-ring/35 focus-visible:ring-offset-1',
    '[&_svg]:pointer-events-none [&_svg:not([class*="size-"])]:size-4 [&_svg]:transition-transform',
  ].join(' '),
  {
    variants: {
      variant: {
        default:
          'bg-primary text-primary-foreground shadow-[0_4px_0_0_var(--primary-strong)] hover:-translate-y-px hover:bg-[#6c34d6] hover:shadow-[0_5px_0_0_var(--primary-strong)] active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--primary-strong)] hover:[&_svg]:scale-110',
        destructive:
          'bg-destructive text-white shadow-[0_4px_0_0_var(--destructive-strong)] hover:-translate-y-px hover:bg-[#ec5a5f] active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--destructive-strong)]',
        success:
          'bg-success text-white shadow-[0_4px_0_0_var(--success-strong)] hover:-translate-y-px hover:bg-[#1cb479] active:translate-y-[3px] active:shadow-[0_1px_0_0_var(--success-strong)]',
        outline:
          'border-2 border-border-strong bg-card text-foreground shadow-[0_3px_0_0_var(--border-strong)] hover:-translate-y-px hover:border-primary/35 hover:bg-primary-soft/40 hover:text-primary-strong hover:shadow-[0_4px_0_0_rgb(96_42_197/0.25)] active:translate-y-[2px] active:shadow-[0_1px_0_0_var(--border-strong)]',
        secondary:
          'bg-pink text-secondary-foreground shadow-[0_3px_0_0_var(--pink-strong)] hover:-translate-y-px hover:bg-[#f9dcff] active:translate-y-[2px] active:shadow-[0_1px_0_0_var(--pink-strong)]',
        ghost: 'text-foreground/80 hover:bg-primary-soft/70 hover:text-primary-strong active:scale-[0.97]',
        link: 'h-auto px-0 text-primary underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-10 px-5',
        sm: 'h-8 gap-1.5 rounded-lg px-3.5 text-[13px]',
        lg: 'h-12 rounded-2xl px-7 text-[15px]',
        icon: 'size-10',
        'icon-sm': 'size-8 rounded-lg',
      },
    },
    compoundVariants: [
      // Ghost and link buttons have no ledge, so they don't need the extra bottom room.
      { variant: 'ghost', size: 'icon-sm', className: 'text-muted-foreground' },
    ],
    defaultVariants: { variant: 'default', size: 'default' },
  },
);

export interface ButtonProps extends React.ComponentProps<'button'>, VariantProps<typeof buttonVariants> {
  asChild?: boolean;
  loading?: boolean;
}

export function Button({ className, variant, size, asChild = false, loading, disabled, children, ...props }: ButtonProps) {
  const Comp = asChild ? Slot : 'button';
  return (
    <Comp className={cn(buttonVariants({ variant, size, className }))} disabled={disabled || loading} {...props}>
      {asChild ? (
        children
      ) : (
        <>
          {loading && <Loader2 className="animate-spin" />}
          {children}
        </>
      )}
    </Comp>
  );
}
