import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './utils';

// --- Button Primitive & Wrapper ---
const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus,#2271b1)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-[var(--accent,#2271b1)] text-[var(--on-accent,#fff)] hover:bg-[var(--accent-hover,#135e96)] shadow',
        destructive: 'bg-[var(--danger,#b32d2e)] text-[var(--on-danger,#fff)] hover:bg-[var(--danger-hover,#8a2424)] shadow-sm',
        outline: 'border border-[var(--border-strong,#c3c4c7)] bg-[var(--surface,#fff)] hover:bg-[var(--surface-2,#f0f0f1)] hover:text-[var(--text-primary,#1d2327)]',
        secondary: 'bg-[var(--surface-2,#f0f0f1)] text-[var(--text-primary,#1d2327)] hover:bg-[var(--border,#dcdcde)]',
        ghost: 'hover:bg-[var(--surface-2,#f0f0f1)] hover:text-[var(--text-primary,#1d2327)]',
        link: 'text-[var(--accent,#2271b1)] underline-offset-4 hover:underline',
      },
      size: {
        default: 'h-11 px-4 py-2 sm:h-10',
        sm: 'h-11 rounded-md px-3 text-xs sm:h-9',
        lg: 'h-12 rounded-md px-8 text-base',
        icon: 'h-11 w-11 sm:h-10 sm:w-10',
      },
    },
    defaultVariants: {
      variant: 'default',
      size: 'default',
    },
  }
);

export interface ButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement>,
    VariantProps<typeof buttonVariants> {
  asChild?: boolean;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant, size, asChild = false, ...props }, ref) => {
    const Comp = asChild ? Slot : 'button';
    return (
      <Comp
        className={cn(buttonVariants({ variant, size, className }))}
        ref={ref}
        {...props}
      />
    );
  }
);
Button.displayName = 'Button';

// --- Card Components ---
export const Card = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div
    ref={ref}
    className={cn(
      'rounded-xl border border-[var(--border,#dcdcde)] bg-[var(--surface,#fff)] text-[var(--text-primary,#1d2327)] shadow-sm transition-shadow hover:shadow-md',
      className
    )}
    {...props}
  />
));
Card.displayName = 'Card';

export const CardHeader = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('flex flex-col space-y-1.5 p-6', className)} {...props} />
));
CardHeader.displayName = 'CardHeader';

export const CardTitle = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLHeadingElement>
>(({ className, ...props }, ref) => (
  <h3
    ref={ref}
    className={cn('text-lg font-semibold leading-none tracking-tight text-[var(--text-primary,#1d2327)]', className)}
    {...props}
  />
));
CardTitle.displayName = 'CardTitle';

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn('text-sm text-[var(--text-secondary,#646970)]', className)} {...props} />
));
CardDescription.displayName = 'CardDescription';

export const CardContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, ...props }, ref) => (
  <div ref={ref} className={cn('p-6 pt-0', className)} {...props} />
));
CardContent.displayName = 'CardContent';

// --- Input Component ---
export interface InputProps extends React.InputHTMLAttributes<HTMLInputElement> {}
const textControlClass = 'flex w-full rounded-md border border-[var(--border-strong,#c3c4c7)] bg-[var(--surface,#fff)] px-3 py-2 text-sm text-[var(--text-primary,#1d2327)] ring-offset-[var(--surface,#fff)] placeholder:text-[var(--text-muted,#8c8f94)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus,#2271b1)] focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50';

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          textControlClass, 'h-11 file:border-0 file:bg-transparent file:text-sm file:font-medium sm:h-10',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, React.TextareaHTMLAttributes<HTMLTextAreaElement>>(
  ({ className, ...props }, ref) => <textarea ref={ref} className={cn(textControlClass, 'min-h-24 resize-y', className)} {...props} />,
);
Textarea.displayName = 'Textarea';

export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => <select ref={ref} className={cn(textControlClass, 'h-11 sm:h-10', className)} {...props} />,
);
NativeSelect.displayName = 'NativeSelect';

export function Checkbox({ label, className, ...props }: Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> & { label: React.ReactNode }) {
  return <label className={cn('flex min-h-11 items-center gap-2 text-sm', className)}>
    <input {...props} type="checkbox" className="size-5 accent-[var(--accent)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus)]" />{label}
  </label>;
}

/** One field surface for contextual settings, including read-only provenance
 * and its owning edit/reset controls. Geometry stays in the shared primitive. */
export function FieldGroup({ label, status, actions, children, ...props }: React.HTMLAttributes<HTMLFieldSetElement> & {
  label: React.ReactNode; status?: React.ReactNode; actions?: React.ReactNode;
}) {
  return <fieldset {...props} className={cn('grid min-w-0 gap-3', props.className)}>
    <legend className="mb-3 text-sm font-medium">{label}</legend>
    {status && <div className="text-sm text-[var(--text-secondary)]">{status}</div>}
    {children}
    {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
  </fieldset>;
}

// --- Badge Component ---
const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-[var(--focus,#2271b1)] focus:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-[var(--accent,#2271b1)] text-[var(--on-accent,#fff)] hover:bg-[var(--accent-hover,#135e96)]',
        secondary: 'border-transparent bg-[var(--surface-2,#f0f0f1)] text-[var(--text-primary,#1d2327)] hover:bg-[var(--border,#dcdcde)]',
        destructive: 'border-transparent bg-[var(--danger,#b32d2e)] text-[var(--on-danger,#fff)] hover:bg-[var(--danger-hover,#8a2424)]',
        outline: 'border-[var(--border-strong,#c3c4c7)] text-[var(--text-primary,#1d2327)]',
      },
    },
    defaultVariants: {
      variant: 'default',
    },
  }
);

export interface BadgeProps
  extends React.HTMLAttributes<HTMLDivElement>,
    VariantProps<typeof badgeVariants> {}

export function Badge({ className, variant, ...props }: BadgeProps) {
  return <div className={cn(badgeVariants({ variant }), className)} {...props} />;
}
