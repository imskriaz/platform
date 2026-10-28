'use client';

import {
  type Notification,
  useMarkAllNotificationsRead,
  useNotifications,
  useUpdateNotificationState,
} from '@platform/api-client';
import {
  Button,
  cn,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@platform/ui';
import { Bell } from 'lucide-react';
import { useNavigate } from 'react-router';
import { useState } from 'react';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { usePublicLocalization } from '@/components/PublicLocalization';
import type { MessageTranslator } from '@/lib/messageTranslator';
import { NotificationItems } from './NotificationItems';

export function NotificationCenter({
  admin = false,
  locale: providedLocale,
  onOpenChange,
  open: controlledOpen,
  translate: providedTranslate,
}: {
  admin?: boolean;
  locale?: string;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  translate?: MessageTranslator;
}) {
  const localization = usePublicLocalization();
  const translate = providedTranslate ?? localization.translate;
  const locale = providedLocale ?? localization.locale;
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const notifications = useNotifications({ status: 'inbox', limit: 5 });
  const updateState = useUpdateNotificationState();
  const markAllRead = useMarkAllNotificationsRead();
  const navigate = useNavigate();
  const siteHref = useSiteHref();
  const unreadCount = notifications.data?.unread_count ?? 0;
  const unreadLabel = notifications.data?.unread_overflow || unreadCount > 99 ? '99+' : String(unreadCount);

  async function activate(notification: Notification) {
    if (notification.status === 'unread') {
      await updateState.mutateAsync({
        notificationId: notification.id,
        input: { status: 'read', revision: notification.revision },
      }).catch(() => undefined);
    }
    if (notification.action_path) {
      setOpen(false);
      navigate(siteHref(notification.action_path));
    }
  }

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <button
          type="button"
          aria-label={unreadCount > 0
            ? translate('Notifications, {count} unread', { count: unreadLabel })
            : translate('Notifications')}
          className={cn(
            'relative grid place-items-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset',
            admin
              ? 'h-11 w-11 shrink-0 text-[var(--admin-theme-text-inverse)] hover:bg-[var(--admin-theme-navigation-hover)] focus-visible:ring-[var(--admin-theme-focus-ring)]'
              : 'h-11 w-11 shrink-0 rounded-[var(--site-control-radius)] text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:ring-[var(--focus)]',
          )}
        >
          <Bell aria-hidden="true" size={17} />
          {unreadCount > 0 && (
            <span
              className={cn(
                'absolute grid min-w-4 place-items-center rounded-full bg-[var(--danger-strong)] px-1 text-[9px] font-bold leading-4 text-[var(--on-danger)]',
                admin ? 'right-0 top-0 sm:-right-0.5 sm:-top-0.5' : '-right-0.5 -top-0.5',
              )}
              aria-hidden="true"
            >
              {unreadLabel}
            </span>
          )}
        </button>
      </PopoverTrigger>
      <PopoverContent
        data-notification-popover
        role="dialog"
        aria-label={translate('Notifications')}
        className="w-[calc(100vw-1rem)] max-w-[min(23rem,var(--radix-popover-content-available-width))] overflow-x-hidden p-0"
        collisionPadding={8}
      >
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{translate('Notifications')}</h2>
          {notifications.data?.unread_through_id && (
            <Button
              type="button"
              variant="ghost"
              size="sm"
              className="whitespace-normal text-[var(--site-link)]"
              disabled={markAllRead.isPending}
              onClick={() => markAllRead.mutate({
                through_id: notifications.data!.unread_through_id!,
              })}
            >
              {translate(markAllRead.isPending ? 'Updating…' : 'Mark all read')}
            </Button>
          )}
        </div>
        <div className="max-h-[min(28rem,calc(100dvh-9rem))] overflow-y-auto">
          <NotificationItems
            compact
            error={notifications.error}
            isLoading={notifications.isLoading}
            items={notifications.data?.items ?? []}
            locale={locale}
            mutationError={updateState.error ?? markAllRead.error}
            pendingId={updateState.isPending ? updateState.variables?.notificationId : undefined}
            translate={translate}
            onActivate={activate}
            onRetry={() => notifications.refetch()}
          />
        </div>
        <div className="border-t border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
          <Button asChild variant="ghost" size="sm" className="w-full whitespace-normal text-[var(--site-link)]">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
            >
              {translate('View all notifications')}
            </Link>
          </Button>
        </div>
      </PopoverContent>
    </Popover>
  );
}

