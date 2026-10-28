'use client';

import type { Notification } from '@platform/api-client';
import { Archive, Check, Circle, RotateCcw } from 'lucide-react';
import { Button, cn } from '@platform/ui';
import { useEffect, useState } from 'react';
import type { MessageTranslator } from '@/lib/messageTranslator';
import { formatNotificationTime } from './model';

export function NotificationItems({
  compact = false,
  emptyDescription = 'New updates will appear here.',
  emptyTitle = 'You’re all caught up.',
  error,
  isLoading,
  items,
  locale,
  mutationError,
  pendingId,
  translate,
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
  locale: string;
  mutationError?: unknown;
  pendingId?: string;
  translate: MessageTranslator;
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
            <div className="h-3 w-2/3 animate-pulse rounded-[var(--site-control-radius)] bg-[var(--border)] motion-reduce:animate-none" />
            <div className="h-3 w-full animate-pulse rounded-[var(--site-control-radius)] bg-[var(--surface-2)] motion-reduce:animate-none" />
          </div>
        ))}
      </div>
    );
  }

  if (error && items.length === 0) {
    return (
      <div className="px-5 py-8 text-center">
        <p className="text-sm font-semibold text-[var(--text-primary)]">{translate('Notifications could not load.')}</p>
        <Button
          type="button"
          variant="ghost"
          size="sm"
          className="mt-2 text-[var(--site-link)]"
          onClick={onRetry}
        >
          {translate('Try again')}
        </Button>
      </div>
    );
  }

  if (items.length === 0) {
    return (
      <div className="px-5 py-10 text-center">
        <Check aria-hidden="true" className="mx-auto text-[var(--success)]" size={22} />
        <p className="mt-2 text-sm font-semibold text-[var(--text-primary)]">{translate(emptyTitle)}</p>
        <p className="mt-1 text-xs text-[var(--text-secondary)]">{translate(emptyDescription)}</p>
      </div>
    );
  }

  return (
    <div>
      {Boolean(error) && (
        <p className="border-b border-[var(--warning-border)] bg-[var(--warning-surface)] px-4 py-2 text-xs text-[var(--warning)]" role="status">
          {translate('Updates may be delayed.')}
        </p>
      )}
      {Boolean(mutationError) && (
        <p className="border-b border-[var(--danger-border)] bg-[var(--danger-surface)] px-4 py-2 text-xs text-[var(--danger)]" role="alert">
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
              className={cn('relative flex min-w-0 items-center', unread && 'bg-[var(--accent-subtle)]')}
            >
              <button
                type="button"
                className={cn(
                  'flex min-h-11 min-w-0 flex-1 gap-3 px-4 text-left transition-colors hover:bg-[var(--surface-2)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--focus)] disabled:opacity-60 motion-reduce:transition-none',
                  compact ? 'py-3' : 'py-4',
                )}
                disabled={pending}
                onClick={() => onActivate(notification)}
              >
                <span className="mt-1 flex w-2 shrink-0 justify-center">
                  {unread && <Circle aria-hidden="true" className="fill-[var(--accent)] text-[var(--accent)]" size={7} />}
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
                    {formatNotificationTime(notification.created_at, locale, translate, now)}
                  </time>
                  {unread && <span className="sr-only">{translate('Unread notification.')}</span>}
                </span>
              </button>

              {!compact && onStateChange && (
                <div className="flex shrink-0 items-center gap-1 pr-3">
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
    <Button
      type="button"
      aria-label={label}
      title={label}
      disabled={disabled}
      variant="ghost"
      size="icon"
      className="shrink-0 text-[var(--text-secondary)]"
      onClick={onClick}
    >
      {children}
    </Button>
  );
}
