'use client';

import {
  type Notification,
  useMarkAllNotificationsRead,
  useNotifications,
  useUpdateNotificationState,
} from '@platform/api-client';
import {
  cn,
  Popover,
  PopoverContent,
  PopoverTrigger,
} from '@platform/ui';
import { Bell } from 'lucide-react';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { SiteLink as Link, useSiteHref } from '@/components/SitePathProvider';
import { NotificationItems } from './NotificationItems';

export function NotificationCenter({
  admin = false,
  onOpenChange,
  open: controlledOpen,
  translate = identityTranslation,
}: {
  admin?: boolean;
  onOpenChange?: (open: boolean) => void;
  open?: boolean;
  translate?: (message: string, values?: Readonly<Record<string, string | number>>) => string;
}) {
  const [localOpen, setLocalOpen] = useState(false);
  const open = controlledOpen ?? localOpen;
  const setOpen = onOpenChange ?? setLocalOpen;
  const notifications = useNotifications(
    { status: 'inbox', limit: 5 },
    { refetchInterval: open ? 60_000 : false },
  );
  const updateState = useUpdateNotificationState();
  const markAllRead = useMarkAllNotificationsRead();
  const router = useRouter();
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
      router.push(siteHref(notification.action_path));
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
              ? 'h-11 w-11 text-[#c3c4c7] hover:bg-[#2c3338] hover:text-white focus-visible:ring-[var(--teal-500)] sm:h-8 sm:w-9'
              : 'h-11 w-11 rounded-md text-[var(--text-secondary)] hover:bg-[var(--surface-2)] hover:text-[var(--text-primary)] focus-visible:ring-[var(--teal-600)] sm:h-9 sm:w-9',
          )}
        >
          <Bell aria-hidden="true" size={17} />
          {unreadCount > 0 && (
            <span
              className={cn(
                'absolute grid min-w-4 place-items-center rounded-full bg-red-600 px-1 text-[9px] font-bold leading-4 text-white',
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
        className="w-[calc(100vw-1rem)] max-w-[23rem] overflow-hidden p-0"
        collisionPadding={8}
      >
        <div className="flex min-h-12 items-center justify-between gap-3 border-b border-[var(--border)] px-4 py-2.5">
          <h2 className="text-sm font-semibold text-[var(--text-primary)]">{translate('Notifications')}</h2>
          {notifications.data?.unread_through_id && (
            <button
              type="button"
              className="min-h-9 text-xs font-semibold text-[var(--teal-700)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
              disabled={markAllRead.isPending}
              onClick={() => markAllRead.mutate({
                through_id: notifications.data!.unread_through_id!,
              })}
            >
              {translate(markAllRead.isPending ? 'Updating…' : 'Mark all read')}
            </button>
          )}
        </div>
        <div className="max-h-[min(28rem,calc(100dvh-9rem))] overflow-y-auto">
          <NotificationItems
            compact
            error={notifications.error}
            isLoading={notifications.isLoading}
            items={notifications.data?.items ?? []}
            mutationError={updateState.error ?? markAllRead.error}
            pendingId={updateState.isPending ? updateState.variables?.notificationId : undefined}
            translate={translate}
            onActivate={activate}
            onRetry={() => notifications.refetch()}
          />
        </div>
        <div className="border-t border-[var(--border)] bg-[var(--surface-2)] px-3 py-2">
          <Link
            href="/notifications"
            className="flex min-h-9 items-center justify-center rounded-md text-xs font-semibold text-[var(--teal-700)] hover:bg-[var(--surface)] hover:text-[var(--text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--teal-600)]"
            onClick={() => setOpen(false)}
          >
            {translate('View all notifications')}
          </Link>
        </div>
      </PopoverContent>
    </Popover>
  );
}

function identityTranslation(message: string): string {
  return message;
}
