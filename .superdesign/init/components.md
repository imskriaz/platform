# Shared UI components

Framework: React 19 with Next.js 16. Styling: Tailwind CSS 4 plus semantic CSS variables. Component layer: custom `@platform/ui` primitives with Radix for interaction foundations.

## `core/ui/src/primitives.tsx`

Button, Card, Input, and Badge primitives. The public exports and their props in this file are the reusable contract.

```tsx
import * as React from 'react';
import { Slot } from '@radix-ui/react-slot';
import { cva, type VariantProps } from 'class-variance-authority';
import { cn } from './utils';

// --- Button Primitive & Wrapper ---
const buttonVariants = cva(
  'inline-flex items-center justify-center whitespace-nowrap rounded-md text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-50',
  {
    variants: {
      variant: {
        default: 'bg-teal-600 text-white hover:bg-teal-700 shadow',
        destructive: 'bg-red-600 text-white hover:bg-red-700 shadow-sm',
        outline: 'border border-slate-300 bg-white hover:bg-slate-100 hover:text-slate-900',
        secondary: 'bg-slate-200 text-slate-900 hover:bg-slate-300',
        ghost: 'hover:bg-slate-100 hover:text-slate-900',
        link: 'text-teal-600 underline-offset-4 hover:underline',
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
      'rounded-xl border border-slate-200 bg-white text-slate-950 shadow-sm transition-shadow hover:shadow-md',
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
    className={cn('text-lg font-semibold leading-none tracking-tight text-slate-900', className)}
    {...props}
  />
));
CardTitle.displayName = 'CardTitle';

export const CardDescription = React.forwardRef<
  HTMLParagraphElement,
  React.HTMLAttributes<HTMLParagraphElement>
>(({ className, ...props }, ref) => (
  <p ref={ref} className={cn('text-sm text-slate-500', className)} {...props} />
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

export const Input = React.forwardRef<HTMLInputElement, InputProps>(
  ({ className, type, ...props }, ref) => {
    return (
      <input
        type={type}
        className={cn(
          'flex h-11 w-full rounded-md border border-slate-300 bg-white px-3 py-2 text-sm ring-offset-white file:border-0 file:bg-transparent file:text-sm file:font-medium placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-1 disabled:cursor-not-allowed disabled:opacity-50 sm:h-10',
          className
        )}
        ref={ref}
        {...props}
      />
    );
  }
);
Input.displayName = 'Input';

// --- Badge Component ---
const badgeVariants = cva(
  'inline-flex items-center rounded-full border px-2.5 py-0.5 text-xs font-semibold transition-colors focus:outline-none focus:ring-2 focus:ring-slate-950 focus:ring-offset-2',
  {
    variants: {
      variant: {
        default: 'border-transparent bg-teal-600 text-white hover:bg-teal-700',
        secondary: 'border-transparent bg-slate-100 text-slate-900 hover:bg-slate-200',
        destructive: 'border-transparent bg-red-600 text-white hover:bg-red-700',
        outline: 'text-slate-950 border-slate-300',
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
```

## `core/ui/src/dialog.tsx`

Accessible Radix dialog composition. The public exports and their props in this file are the reusable contract.

```tsx
'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from './utils';

export const Dialog = DialogPrimitive.Root;

export const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-[80] bg-slate-950/45 backdrop-blur-[1px]',
      className,
    )}
    {...props}
  />
));
DialogOverlay.displayName = DialogPrimitive.Overlay.displayName;

export interface DialogContentProps
  extends React.ComponentPropsWithoutRef<typeof DialogPrimitive.Content> {
  closeDisabled?: boolean;
}

export const DialogContent = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Content>,
  DialogContentProps
>(
  (
    {
      children,
      className,
      closeDisabled = false,
      onEscapeKeyDown,
      onInteractOutside,
      style,
      ...props
    },
    ref,
  ) => (
    <DialogPrimitive.Portal>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          'fixed z-[81] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg flex-col overflow-hidden rounded-lg border border-slate-200 bg-white shadow-2xl outline-none',
          className,
        )}
        style={{ left: '50%', top: '50%', transform: 'translate(-50%, -50%)', ...style }}
        onEscapeKeyDown={(event) => {
          if (closeDisabled) event.preventDefault();
          onEscapeKeyDown?.(event);
        }}
        onInteractOutside={(event) => {
          if (closeDisabled) event.preventDefault();
          onInteractOutside?.(event);
        }}
        {...props}
      >
        {children}
        <DialogPrimitive.Close asChild>
          <button
            type="button"
            aria-label="Close"
            className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-md text-slate-500 transition-colors hover:bg-slate-100 hover:text-slate-900 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40 sm:right-3 sm:top-3 sm:h-9 sm:w-9"
            disabled={closeDisabled}
          >
            <X aria-hidden="true" size={18} />
          </button>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
  ),
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'shrink-0 border-b border-slate-200 bg-white px-5 py-3.5 pr-14',
        className,
      )}
      {...props}
    />
  );
}

export const DialogTitle = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Title>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Title>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Title
    ref={ref}
    className={cn('text-base font-semibold text-slate-950', className)}
    {...props}
  />
));
DialogTitle.displayName = DialogPrimitive.Title.displayName;

export const DialogDescription = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Description>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Description>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Description
    ref={ref}
    className={cn('mt-1 text-sm leading-5 text-slate-600', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export function DialogBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('min-h-0 flex-1 overflow-y-auto px-5 py-4', className)} {...props} />
  );
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex shrink-0 flex-col-reverse gap-2 border-t border-slate-200 bg-slate-50/80 px-5 py-3 sm:flex-row sm:justify-end',
        className,
      )}
      {...props}
    />
  );
}
```

## `core/ui/src/states.tsx`

Shared loading, empty, error, and permission states. The public exports and their props in this file are the reusable contract.

```tsx
import * as React from 'react';
import { AlertCircle, RefreshCw, Inbox, Loader2 } from 'lucide-react';
import { Button } from './primitives';
import { cn } from './utils';

// --- Loading State ---
export function LoadingState({ message = 'Loading application data...' }: { message?: string }) {
  return (
    <div className="flex min-h-[180px] flex-col items-center justify-center p-6 text-center text-slate-500 sm:min-h-[250px] sm:p-12" role="status">
      <Loader2 aria-hidden="true" className="mb-4 h-8 w-8 animate-spin text-teal-600" />
      <p className="text-sm font-medium">{message}</p>
    </div>
  );
}

// --- Empty State ---
export interface EmptyStateProps {
  title: string;
  description?: string;
  action?: {
    label: string;
    onClick: () => void;
  };
  className?: string;
}

export function EmptyState({ title, description, action, className }: EmptyStateProps) {
  return (
    <div className={cn('my-4 flex min-h-[180px] flex-col items-center justify-center rounded-xl border-2 border-dashed border-slate-200 bg-slate-50/50 p-6 text-center sm:min-h-[250px] sm:p-12', className)}>
      <div className="h-12 w-12 rounded-full bg-slate-100 flex items-center justify-center mb-4 text-slate-400">
        <Inbox aria-hidden="true" className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-slate-900">{title}</h3>
      {description && <p className="mt-1 text-sm text-slate-500 max-w-md">{description}</p>}
      {action && (
        <Button onClick={action.onClick} className="mt-6" size="sm">
          {action.label}
        </Button>
      )}
    </div>
  );
}

// --- Error State ---
export interface ErrorStateProps {
  title?: string;
  onRetry?: () => void;
  className?: string;
}

export function ErrorState({
  title = 'Something went wrong',
  onRetry,
  className,
}: ErrorStateProps) {
  const errorMessage = 'We could not load this information. Please try again.';
  return (
    <div
      className={cn('my-4 flex min-h-[220px] flex-col items-center justify-center rounded-xl border border-red-200 bg-red-50/50 p-8 text-center text-red-900', className)}
      role="alert"
    >
      <div className="h-10 w-10 rounded-full bg-red-100 flex items-center justify-center mb-3 text-red-600">
        <AlertCircle aria-hidden="true" className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-red-950">{title}</h3>
      <p className="mt-1 text-sm text-red-700 max-w-md">{errorMessage}</p>
      {onRetry && (
        <Button variant="outline" size="sm" onClick={onRetry} className="mt-5 border-red-300 text-red-700 hover:bg-red-100">
          <RefreshCw aria-hidden="true" className="mr-2 h-4 w-4" /> Try again
        </Button>
      )}
    </div>
  );
}

export function PermissionState({
  title = 'You do not have access to this information',
  description = 'Ask an administrator for access, or return to a page you can use.',
  className,
}: {
  title?: string;
  description?: string;
  className?: string;
}) {
  return (
    <div className={cn('my-4 flex min-h-[180px] flex-col items-center justify-center rounded-xl border border-amber-200 bg-amber-50/60 p-6 text-center text-amber-950 sm:p-10', className)} role="status">
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-amber-800">{description}</p>
    </div>
  );
}

// --- Remote Data Container ---
export interface RemoteDataContainerProps<T> {
  isLoading: boolean;
  error: Error | string | null;
  data: T | undefined | null;
  /** Distinguish an authorization boundary from a failed request. */
  permissionDenied?: boolean;
  /** Render a recoverable stale/offline hint while cached data remains usable. */
  isStale?: boolean;
  isOffline?: boolean;
  isEmpty: (data: T) => boolean;
  emptyTitle?: string;
  emptyDescription?: string;
  emptyAction?: { label: string; onClick: () => void };
  onRetry?: () => void;
  children: (data: T) => React.ReactNode;
}

export function RemoteDataContainer<T>({
  isLoading,
  error,
  data,
  permissionDenied = false,
  isStale = false,
  isOffline = false,
  isEmpty,
  emptyTitle = 'No entries found',
  emptyDescription = 'There are no records matching the current view.',
  emptyAction,
  onRetry,
  children,
}: RemoteDataContainerProps<T>) {
  if (isLoading) {
    return <LoadingState />;
  }

  if (permissionDenied) {
    return <PermissionState />;
  }

  if (error) {
    return <ErrorState title={isOffline ? 'You appear to be offline' : undefined} onRetry={onRetry} />;
  }

  if (data === undefined || data === null || isEmpty(data)) {
    return <EmptyState title={emptyTitle} description={emptyDescription} action={emptyAction} />;
  }

  return (
    <>
      {isStale && (
        <p className="mb-3 rounded-md border border-amber-200 bg-amber-50 px-3 py-2 text-xs text-amber-900" role="status">
          Showing saved information. We will refresh when the connection is available.
        </p>
      )}
      {children(data)}
    </>
  );
}
```

## `core/ui/src/tabs.tsx`

Shared accessible tabs. The public exports and their props in this file are the reusable contract.

```tsx
'use client';

import * as React from 'react';
import { cn } from './utils';

type TabsContextValue = {
  baseId: string;
  value: string;
  onValueChange: (value: string) => void;
};

const TabsContext = React.createContext<TabsContextValue | null>(null);

export function Tabs({
  children,
  className,
  value,
  onValueChange,
}: {
  children: React.ReactNode;
  className?: string;
  value: string;
  onValueChange: (value: string) => void;
}) {
  const baseId = `tabs-${React.useId().replaceAll(':', '')}`;
  const context = React.useMemo(
    () => ({ baseId, value, onValueChange }),
    [baseId, onValueChange, value],
  );
  return <TabsContext.Provider value={context}><div className={className}>{children}</div></TabsContext.Provider>;
}

export const TabsList = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement>
>(({ className, onKeyDown, ...properties }, reference) => (
  <div
    {...properties}
    ref={reference}
    className={cn(
      'flex min-w-0 overflow-x-auto border-b border-[var(--border,#dcdcde)] bg-[var(--surface-2,#f6f7f7)]',
      className,
    )}
    role="tablist"
    onKeyDown={(event) => {
      onKeyDown?.(event);
      if (event.defaultPrevented) return;
      const direction = event.key === 'ArrowRight' ? 1 : event.key === 'ArrowLeft' ? -1 : 0;
      if (direction === 0 && event.key !== 'Home' && event.key !== 'End') return;
      const tabs = [...event.currentTarget.querySelectorAll<HTMLButtonElement>('[role="tab"]:not(:disabled)')];
      const currentIndex = tabs.indexOf(document.activeElement as HTMLButtonElement);
      if (tabs.length === 0 || currentIndex < 0) return;
      event.preventDefault();
      const nextIndex = event.key === 'Home'
        ? 0
        : event.key === 'End'
          ? tabs.length - 1
          : (currentIndex + direction + tabs.length) % tabs.length;
      tabs[nextIndex]?.focus();
      tabs[nextIndex]?.click();
    }}
  />
));
TabsList.displayName = 'TabsList';

export const TabsTrigger = React.forwardRef<
  HTMLButtonElement,
  Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'value'> & { value: string }
>(({ children, className, disabled, onClick, value, ...properties }, reference) => {
  const tabs = useTabs();
  const active = tabs.value === value;
  return (
    <button
      {...properties}
      ref={reference}
      aria-controls={tabPanelId(tabs.baseId, value)}
      aria-selected={active}
      className={cn(
        'min-h-11 shrink-0 border border-b-0 px-4 text-sm font-medium transition-colors focus-visible:z-10 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600,#0d9488)] sm:min-h-9',
        active
          ? '-mb-px border-[var(--border-strong,#c3c4c7)] bg-white text-[var(--teal-700,#0f766e)]'
          : 'border-transparent text-[var(--text-secondary,#646970)] hover:bg-white hover:text-[var(--teal-700,#0f766e)]',
        className,
      )}
      disabled={disabled}
      id={tabTriggerId(tabs.baseId, value)}
      role="tab"
      tabIndex={active ? 0 : -1}
      type="button"
      onClick={(event) => {
        onClick?.(event);
        if (!event.defaultPrevented) tabs.onValueChange(value);
      }}
    >
      {children}
    </button>
  );
});
TabsTrigger.displayName = 'TabsTrigger';

export const TabsContent = React.forwardRef<
  HTMLDivElement,
  React.HTMLAttributes<HTMLDivElement> & { value: string; forceMount?: boolean }
>(({ className, forceMount = false, value, ...properties }, reference) => {
  const tabs = useTabs();
  const active = tabs.value === value;
  if (!active && !forceMount) return null;
  return (
    <div
      {...properties}
      ref={reference}
      aria-labelledby={tabTriggerId(tabs.baseId, value)}
      className={cn('focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600,#0d9488)]', className)}
      hidden={!active}
      id={tabPanelId(tabs.baseId, value)}
      role="tabpanel"
      tabIndex={0}
    />
  );
});
TabsContent.displayName = 'TabsContent';

function useTabs(): TabsContextValue {
  const context = React.useContext(TabsContext);
  if (!context) throw new Error('Tabs components must be rendered inside Tabs.');
  return context;
}

function tabTriggerId(baseId: string, value: string): string {
  return `${baseId}-tab-${safeId(value)}`;
}

function tabPanelId(baseId: string, value: string): string {
  return `${baseId}-panel-${safeId(value)}`;
}

function safeId(value: string): string {
  return value.replaceAll(/[^a-zA-Z0-9_-]/gu, '-');
}
```

## `core/ui/src/utils.ts`

Class-name composition helper. The public exports and their props in this file are the reusable contract.

```tsx
import { type ClassValue, clsx } from 'clsx';
import { twMerge } from 'tailwind-merge';

export function cn(...inputs: ClassValue[]) {
  return twMerge(clsx(inputs));
}
```
