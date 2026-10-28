import * as React from 'react';
import { AlertCircle, RefreshCw, Inbox, Loader2 } from 'lucide-react';
import { Button } from './primitives';
import { cn } from './utils';

// --- Loading State ---
export function LoadingState({ message = 'Loading application data...' }: { message?: string }) {
  return (
    <div className="flex min-h-36 flex-col items-center justify-center p-4 text-center text-[var(--text-secondary,#646970)] sm:min-h-44 sm:p-6" role="status">
      <Loader2 aria-hidden="true" className="mb-4 h-8 w-8 animate-spin text-[var(--accent,#2271b1)]" />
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
    <div className={cn('my-4 flex min-h-36 flex-col items-center justify-center rounded-[var(--site-card-radius)] border-2 border-dashed border-[var(--border,#dcdcde)] bg-[var(--surface-2,#f0f0f1)] p-4 text-center sm:min-h-44 sm:p-6', className)}>
      <div className="mb-4 flex h-12 w-12 items-center justify-center rounded-full bg-[var(--surface,#fff)] text-[var(--text-muted,#8c8f94)]">
        <Inbox aria-hidden="true" className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-[var(--text-primary,#1d2327)]">{title}</h3>
      {description && <p className="mt-1 max-w-md text-sm text-[var(--text-secondary,#646970)]">{description}</p>}
      {action && (
        <Button type="button" onClick={action.onClick} className="mt-3" size="sm">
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
      className={cn('my-4 flex min-h-44 flex-col items-center justify-center rounded-[var(--site-card-radius)] border border-[var(--danger-border,#f0b8b8)] bg-[var(--danger-surface,#fcf0f1)] p-4 text-center text-[var(--danger,#b32d2e)]', className)}
      role="alert"
    >
      <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-full bg-[var(--danger-surface,#fcf0f1)] text-[var(--danger,#b32d2e)]">
        <AlertCircle aria-hidden="true" className="h-6 w-6" />
      </div>
      <h3 className="text-base font-semibold text-[var(--danger,#b32d2e)]">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[var(--danger,#b32d2e)]">{errorMessage}</p>
      {onRetry && (
        <Button type="button" variant="outline" size="sm" onClick={onRetry} className="mt-3 min-h-11 border-[var(--danger-border,#f0b8b8)] text-[var(--danger,#b32d2e)] hover:bg-[var(--danger-surface,#fcf0f1)]">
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
    <div className={cn('my-4 flex min-h-36 flex-col items-center justify-center rounded-[var(--site-card-radius)] border border-[var(--warning-border,#f0c36d)] bg-[var(--warning-surface,#fff8e5)] p-4 text-center text-[var(--warning,#996800)] sm:p-6', className)} role="status">
      <h3 className="text-base font-semibold">{title}</h3>
      <p className="mt-1 max-w-md text-sm text-[var(--warning,#996800)]">{description}</p>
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
        <p className="mb-3 rounded-[var(--site-card-radius)] border border-[var(--warning-border,#f0c36d)] bg-[var(--warning-surface,#fff8e5)] px-3 py-2 text-xs text-[var(--warning,#996800)]" role="status">
          Showing saved information. We will refresh when the connection is available.
        </p>
      )}
      {children(data)}
    </>
  );
}
