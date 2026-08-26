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
