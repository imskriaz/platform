'use client';

import * as React from 'react';
import * as DialogPrimitive from '@radix-ui/react-dialog';
import { X } from 'lucide-react';
import { cn } from './utils';
import { useFieldTranslation } from './field-translation';
import { createDialogFocusHandlers } from './dialog-focus.ts';

const DialogModalContext = React.createContext(true);

export function Dialog({ modal = true, ...props }: React.ComponentPropsWithoutRef<typeof DialogPrimitive.Root>) {
  return (
    <DialogModalContext.Provider value={modal}>
      <DialogPrimitive.Root modal={modal} {...props} />
    </DialogModalContext.Provider>
  );
}

export const DialogOverlay = React.forwardRef<
  React.ElementRef<typeof DialogPrimitive.Overlay>,
  React.ComponentPropsWithoutRef<typeof DialogPrimitive.Overlay>
>(({ className, ...props }, ref) => (
  <DialogPrimitive.Overlay
    ref={ref}
    className={cn(
      'fixed inset-0 z-[80] bg-[color-mix(in_srgb,var(--text-primary,#1d2327)_45%,transparent)] backdrop-blur-[1px] print:hidden',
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
      onOpenAutoFocus,
      onCloseAutoFocus,
      style,
      ...props
    },
    ref,
  ) => {
    const translate = useFieldTranslation();
    const modal = React.useContext(DialogModalContext);
    const focusHandlers = React.useRef<ReturnType<typeof createDialogFocusHandlers> | null>(null);
    focusHandlers.current ??= createDialogFocusHandlers();
    return (
    <DialogPrimitive.Portal container={typeof document === 'undefined' ? undefined : document.fullscreenElement as HTMLElement | null}>
      <DialogOverlay />
      <DialogPrimitive.Content
        ref={ref}
        className={cn(
          'fixed z-[81] flex max-h-[calc(100dvh-2rem)] w-[calc(100%-2rem)] max-w-lg flex-col overflow-hidden rounded-[var(--site-card-radius,0.5rem)] border border-[var(--border,#dcdcde)] bg-[var(--surface,#fff)] text-[var(--text-primary,#1d2327)] shadow-[var(--site-card-shadow)] outline-none',
          className,
        )}
        style={{ left: '50%', top: '50%', transform: 'translate(-50%, -50%)', ...style }}
        onOpenAutoFocus={(event) => focusHandlers.current!.open(event, onOpenAutoFocus)}
        onCloseAutoFocus={(event) => focusHandlers.current!.close(event, onCloseAutoFocus, modal)}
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
            aria-label={translate('Close')}
            className="absolute right-2 top-2 grid h-11 w-11 place-items-center rounded-[var(--site-control-radius,0.375rem)] text-[var(--text-secondary,#646970)] transition-colors hover:bg-[var(--surface-2,#f0f0f1)] hover:text-[var(--text-primary,#1d2327)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--focus,#2271b1)] focus-visible:ring-offset-2 disabled:pointer-events-none disabled:opacity-40 sm:right-3 sm:top-3 print:hidden"
            disabled={closeDisabled}
          >
            <X aria-hidden="true" size={18} />
          </button>
        </DialogPrimitive.Close>
      </DialogPrimitive.Content>
    </DialogPrimitive.Portal>
    );
  },
);
DialogContent.displayName = DialogPrimitive.Content.displayName;

export function DialogHeader({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'shrink-0 border-b border-[var(--border,#dcdcde)] bg-[var(--surface,#fff)] px-5 py-3.5 pr-14',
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
    className={cn('break-words text-base font-semibold text-[var(--text-primary,#1d2327)]', className)}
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
    className={cn('mt-1 text-sm leading-5 text-[var(--text-secondary,#646970)]', className)}
    {...props}
  />
));
DialogDescription.displayName = DialogPrimitive.Description.displayName;

export function DialogBody({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div className={cn('min-w-0 max-w-full min-h-0 flex-1 overflow-y-auto px-5 py-4', className)} {...props} />
  );
}

export function DialogFooter({
  className,
  ...props
}: React.HTMLAttributes<HTMLDivElement>) {
  return (
    <div
      className={cn(
        'flex shrink-0 flex-col-reverse gap-2 border-t border-[var(--border,#dcdcde)] bg-[var(--surface-2,#f0f0f1)] px-5 py-3 sm:flex-row sm:justify-end',
        className,
      )}
      {...props}
    />
  );
}
