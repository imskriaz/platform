'use client';

import type { Notification } from '@platform/api-client';
import { Archive, Check, Circle, RotateCcw } from 'lucide-react';
import { cn } from '@platform/ui';
import { useEffect, useState } from 'react';
import { formatNotificationTime } from './model';

export function NotificationItems({
  compact = false,
  emptyDescription = 'New updates will appear here.',
  emptyTitle = 'You’re all caught up.',
  error,
  isLoading,
  items,
  mutationError,
  pendingId,
  translate = identityTranslation,
  onActivate,
  onRetry,
  onStateChange,
}: {
  compact?: boolean;
  emptyDescription?: string;
  emptyTitle?: string;
  error: unknown;
  isLoading: boolean;
  items: readonly Notification[];
  mutationError?: unknown;
  pendingId?: string;
  translate?: (message: string) => string;
  onActivate: (notification: Notification) => void | Promise<void>;
  onRetry: () => void;
  onStateChange?: (notification: Notification, status: Notification['status']) => void;
}) {
  const [now, setNow] = useState<number | undefined>();

  useEffect(() => {
    const update = () => setNow(Date.now());
    update();
    const timer = window.setInterval(update, 60_000);
    return () => window.clearInterval(timer);
  }, []);

  if (isLoading) {
    return (
      <div className="divide-y divide-[var(--border)]" aria-label={translate('Loading notifications')} aria-busy="true">
        {[0, 1, 2].map((item) => (
          <div key={item} className="space-y-2 px-4 py-3.5">
            <div className="h-3 w-2/3 animate-pulse rounded bg-[var(--border)]" />
            <div className="h-3 w-full animate-pulse rounded bg-[var(--surface-2)]" />
          </div>
        ))}
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <div className="px-5 py-8 text-center">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{translate('Notifications could not load.')}</p>
        <button
          type="button"
          className="mt-2 min-h-9 text-sm font-semibold text-[var(--teal-700)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
          onClick={onRetry}
        >
          {translate('Try again')}
        </button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="px-5 py-10 text-center">
        <Check aria-hidden="true" className="mx-auto text-[var(--teal-700)]" size={22} />
        <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">{translate(emptyTitle)}</p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">{translate(emptyDescription)}</p>
      </div>
    );
  }

  return (
    <div>
      {Boolean(error) && (
        <p className="border-b border-amber-200 bg-amber-50 px-4 py-2 text-xs text-amber-900" role="status">
          {translate('Updates may be delayed.')}
        </p>
      )}
      {Boolean(mutationError) && (
        <p className="border-b border-red-200 bg-red-50 px-4 py-2 text-xs text-red-800" role="alert">
          {translate('That change could not be saved. Try again.')}
        </p>
      )}
      <ol className="divide-y divide-[var(--border)]">
        {items.map((notification) => {
          const unread = notification.status === 'unread';
          const pending = pendingId === notification.id;
          return (
            <li
              key={notification.id}
              className={cn('relative', unread && 'bg-[var(--accent-subtle)]')}
            >
              <button
                type="button"
                className={cn(
                  'flex w-full min-w-0 gap-3 px-4 text-left transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--teal-600)] disabled:opacity-60',
                  compact ? 'py-3' : 'py-4 pr-36 sm:pr-40',
                )}
                disabled={pending}
                onClick={() => onActivate(notification)}
              >
                <span className="mt-1 flex w-2 shrink-0 justify-center">
                  {unread && <Circle aria-hidden="true" className="fill-[var(--teal-600)] text-[var(--teal-600)]" size={7} />}
                </span>
                <span className="min-w-0 flex-1">
                  <span className={cn('block text-sm text-[var(--text-primary)]', unread ? 'font-semibold' : 'font-medium')}>
                    {notification.title}
                  </span>
                  {notification.body && (
                    <span className={cn(
                      'mt-0.5 block text-xs leading-5 text-[var(--text-secondary)]',
                      compact ? 'line-clamp-1' : 'line-clamp-2 sm:line-clamp-none',
                    )}>
                      {notification.body}
                    </span>
                  )}
                  <time
                    className="mt-1 block text-[11px] text-[var(--text-muted)]"
                    dateTime={notification.created_at}
                  >
                    {formatNotificationTime(notification.created_at, now)}
                  </time>
                  {unread && <span className="sr-only">{translate('Unread notification.')}</span>}
                </span>
              </button>

              {!compact && onStateChange && (
                <div className="absolute right-3 top-1/2 flex -translate-y-1/2 items-center gap-1">
                  {notification.status === 'read' ? (
                    <StateButton
                      label={translate('Mark unread')}
                      disabled={pending}
                      onClick={() => onStateChange(notification, 'unread')}
                    >
                      <RotateCcw aria-hidden="true" size={15} />
                    </StateButton>
                  ) : notification.status === 'unread' ? (
                    <StateButton
                      label={translate('Mark read')}
                      disabled={pending}
                      onClick={() => onStateChange(notification, 'read')}
                    >
                      <Check aria-hidden="true" size={15} />
                    </StateButton>
                  ) : null}
                  {notification.status !== 'archived' && (
                    <StateButton
                      label={translate('Archive')}
                      disabled={pending}
                      onClick={() => onStateChange(notification, 'archived')}
                    >
                      <Archive aria-hidden="true" size={15} />
                    </StateButton>
                  )}
                </div>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

function identityTranslation(message: string): string {
  return message;
}

function StateButton({
  children,
  disabled,
  label,
  onClick,
}: {
  children: React.ReactNode;
  disabled: boolean;
  label: string;
  onClick: () => void;
}) {
  return (
    <button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      className="grid h-11 w-11 place-items-center rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)] disabled:opacity-50 sm:h-9 sm:w-9"
      onClick={onClick}
    >
      {children}
    </button>
  );
}
