import * as React from 'react';
import {
  Badge as RadixBadge,
  Box,
  Button as RadixButton,
  Card as RadixCard,
  Checkbox as RadixCheckbox,
  Flex,
  Heading,
  Text,
  TextArea as RadixTextArea,
  TextField,
  type ButtonProps as RadixButtonProps,
  type CardProps as RadixCardProps,
} from '@radix-ui/themes';
import { cn } from './utils';

// Radix owns the control treatment. These aliases preserve the public Core API
// while mapping legacy names to the bounded Radix variant and size vocabulary.
type ButtonVariant = 'default' | 'destructive' | 'outline' | 'secondary' | 'ghost' | 'link';
type ButtonSize = 'default' | 'sm' | 'lg' | 'icon';

export interface ButtonProps extends Omit<RadixButtonProps, 'variant' | 'size' | 'color'> {
  variant?: ButtonVariant;
  size?: ButtonSize;
}

export const Button = React.forwardRef<HTMLButtonElement, ButtonProps>(
  ({ className, variant = 'default', size = 'default', ...props }, ref) => {
    const radixVariant: RadixButtonProps['variant'] = variant === 'default' || variant === 'destructive'
      ? 'solid'
      : variant === 'secondary'
        ? 'soft'
        : variant === 'link'
          ? 'ghost'
          : variant;
    const radixSize: RadixButtonProps['size'] = size === 'icon' ? '2' : size === 'sm' ? '2' : size === 'lg' ? '4' : '3';
    return (
      <RadixButton
        {...props}
        ref={ref}
        variant={radixVariant}
        color={variant === 'destructive' ? 'red' : undefined}
        size={radixSize}
        className={cn('min-h-9 min-w-9 max-sm:min-h-11 max-sm:min-w-11', variant === 'link' && 'underline-offset-4 hover:underline', size === 'icon' && 'aspect-square', className)}
      />
    );
  },
);
Button.displayName = 'Button';

export const Card = React.forwardRef<HTMLDivElement, RadixCardProps>(
  ({ className, size = '1', variant = 'surface', ...props }, ref) => (
    <RadixCard ref={ref} size={size} variant={variant} className={className} {...props} />
  ),
);
Card.displayName = 'Card';

export const CardHeader = React.forwardRef<HTMLDivElement, Omit<React.HTMLAttributes<HTMLDivElement>, 'color'>>(
  ({ className, ...props }, ref) => <Flex ref={ref} direction="column" gap="2" className={cn('p-4', className)} {...props} />,
);
CardHeader.displayName = 'CardHeader';

export const CardTitle = React.forwardRef<HTMLHeadingElement, Omit<React.HTMLAttributes<HTMLHeadingElement>, 'color'>>(
  ({ className, ...props }, ref) => <Heading ref={ref} as="h3" size="4" className={className} {...props} />,
);
CardTitle.displayName = 'CardTitle';

export const CardDescription = React.forwardRef<HTMLParagraphElement, Omit<React.HTMLAttributes<HTMLParagraphElement>, 'color'>>(
  ({ className, ...props }, ref) => <Text ref={ref} as="p" size="2" color="gray" className={className} {...props} />,
);
CardDescription.displayName = 'CardDescription';

export const CardContent = React.forwardRef<HTMLDivElement, Omit<React.HTMLAttributes<HTMLDivElement>, 'color'>>(
  ({ className, ...props }, ref) => <Box ref={ref} className={cn('p-4 pt-0', className)} {...props} />,
);
CardContent.displayName = 'CardContent';

export interface InputProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'size' | 'color' | 'defaultValue' | 'value'> {
  size?: '1' | '2' | '3';
  defaultValue?: string | number;
  value?: string | number;
}

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type = 'text', size = '2', ...props }, ref) => {
    // Radix TextField intentionally excludes file inputs; retain the native
    // upload control so browser file selection and form semantics stay intact.
    if (type === 'file') return <input {...props} ref={ref} type={type} className={className} />;
    return <TextField.Root {...props} ref={ref} type={type as React.ComponentProps<typeof TextField.Root>['type']} size={size} className={cn('min-h-9 max-sm:min-h-11', className)} />;
  },
);
Input.displayName = 'Input';

export const Textarea = React.forwardRef<HTMLTextAreaElement, Omit<React.TextareaHTMLAttributes<HTMLTextAreaElement>, 'color' | 'defaultValue' | 'value'> & { defaultValue?: string; value?: string }>(
  ({ className, ...props }, ref) => <RadixTextArea ref={ref} className={cn('min-h-24', className)} {...props} />,
);
Textarea.displayName = 'Textarea';

// Native selects remain the compatibility boundary for existing option trees,
// form refs, and browser-native keyboard semantics. Radix Select is used where
// the owning feature already has a typed item model.
export const NativeSelect = React.forwardRef<HTMLSelectElement, React.SelectHTMLAttributes<HTMLSelectElement>>(
  ({ className, ...props }, ref) => <select ref={ref} className={cn('min-h-9 w-full rounded-[var(--radius-3)] border border-[var(--gray-7)] bg-[var(--color-panel-solid)] px-2 text-sm text-[var(--gray-12)] outline-none focus-visible:ring-2 focus-visible:ring-[var(--accent-8)] max-sm:min-h-11', className)} {...props} />,
);
NativeSelect.displayName = 'NativeSelect';

export function Checkbox({ label, className, onChange, ...props }: Omit<React.ComponentPropsWithoutRef<typeof RadixCheckbox>, 'onCheckedChange' | 'onChange' | 'children'> & {
  label?: React.ReactNode;
  onChange?: React.ChangeEventHandler<HTMLInputElement>;
}) {
  const control = (
    <RadixCheckbox
      {...props}
      className={className}
      onCheckedChange={(checked) => onChange?.({ target: { checked: checked === true } } as React.ChangeEvent<HTMLInputElement>)}
    />
  );
  return label === undefined ? control : <label className="inline-flex min-h-11 items-center gap-2 text-sm">{control}{label}</label>;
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

export interface BadgeProps extends Omit<React.ComponentPropsWithoutRef<typeof RadixBadge>, 'variant' | 'color'> {
  variant?: 'default' | 'secondary' | 'destructive' | 'outline';
}

export function Badge({ className, variant = 'default', ...props }: BadgeProps) {
  const radixVariant = variant === 'default' || variant === 'destructive' ? 'solid' : variant === 'secondary' ? 'soft' : 'outline';
  return <RadixBadge {...props} variant={radixVariant} color={variant === 'destructive' ? 'red' : undefined} className={className} />;
}
