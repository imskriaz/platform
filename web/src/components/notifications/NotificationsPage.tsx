'use client';

import {
  ApiError,
  type Notification,
  type ListNotificationsQuery,
  useMarkAllNotificationsRead,
  useNotifications,
  useUpdateNotificationState,
} from '@alumnicommons/api-client';
import { Button, cn } from '@alumnicommons/ui';
import { useRouter } from 'next/navigation';
import { useState } from 'react';
import { LoginRedirect } from '@/components/LoginRedirect';
import { PublicPageChrome } from '@/components/PublicSiteChrome';
import { useSiteTheme } from '@/themes/useSiteTheme';
import { useSiteHref } from '@/components/SitePathProvider';
import { NotificationItems } from './NotificationItems';

type InboxFilter = NonNullable<ListNotificationsQuery['status']>;

const filters: ReadonlyArray<{ label: string; value: InboxFilter }> = [
  { label: 'All', value: 'inbox' },
  { label: 'Unread', value: 'unread' },
  { label: 'Archived', value: 'archived' },
];

export function NotificationsPage() {
  const theme = useSiteTheme();
  const [filter, setFilter] = useState<InboxFilter>('inbox');
  const [pageStarts, setPageStarts] = useState<Array<string | undefined>>([undefined]);
  const beforeId = pageStarts.at(-1);
  const notifications = useNotifications({ status: filter, before_id: beforeId, limit: 20 });
  const updateState = useUpdateNotificationState();
  const markAllRead = useMarkAllNotificationsRead();
  const router = useRouter();
  const siteHref = useSiteHref();

  if (notifications.error instanceof ApiError && notifications.error.status === 401) {
    return <LoginRedirect next="/notifications" />;
  }

  function changeFilter(next: InboxFilter) {
    setFilter(next);
    setPageStarts([undefined]);
    updateState.reset();
  }

  async function activate(notification: Notification) {
    if (notification.status === 'unread') {
      await updateState.mutateAsync({
        notificationId: notification.id,
        input: { status: 'read', revision: notification.revision },
      }).catch(() => undefined);
    }
    if (notification.action_path) router.push(siteHref(notification.action_path));
  }

  function changeState(notification: Notification, status: Notification['status']) {
    updateState.mutate({
      notificationId: notification.id,
      input: { status, revision: notification.revision },
    });
  }

  return (
    <PublicPageChrome activePath="/notifications">
      <theme.Page
        title="Notifications"
        description="Updates that need your attention."
        action={notifications.data?.unread_through_id ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              disabled={markAllRead.isPending}
              onClick={() => markAllRead.mutate({
                through_id: notifications.data!.unread_through_id!,
              })}
            >
              {markAllRead.isPending ? 'Updating…' : 'Mark all as read'}
            </Button>
        ) : undefined}
      >

        <div className="mt-4 flex items-center gap-1" role="tablist" aria-label="Notification filters">
          {filters.map((item, index) => (
            <button
              key={item.value}
              type="button"
              id={`notification-filter-${item.value}`}
              role="tab"
              aria-selected={filter === item.value}
              aria-controls="notifications-panel"
              tabIndex={filter === item.value ? 0 : -1}
              className={cn(
                'min-h-11 rounded-md px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 sm:min-h-9',
                filter === item.value
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-white hover:text-slate-950',
              )}
              onClick={() => changeFilter(item.value)}
              onKeyDown={(event) => {
                if (event.key !== 'ArrowLeft' && event.key !== 'ArrowRight' && event.key !== 'Home' && event.key !== 'End') return;
                event.preventDefault();
                const nextIndex = event.key === 'Home' ? 0 : event.key === 'End' ? filters.length - 1 : (index + (event.key === 'ArrowRight' ? 1 : -1) + filters.length) % filters.length;
                const next = filters[nextIndex];
                changeFilter(next.value);
                document.getElementById(`notification-filter-${next.value}`)?.focus();
              }}
            >
              {item.label}
            </button>
          ))}
        </div>

        <section id="notifications-panel" role="tabpanel" aria-labelledby={`notification-filter-${filter}`} tabIndex={0} className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white" aria-live="polite">
          <NotificationItems
            error={notifications.error}
            isLoading={notifications.isLoading}
            items={notifications.data?.items ?? []}
            mutationError={updateState.error ?? markAllRead.error}
            emptyTitle={filter === 'archived' ? 'No archived notifications.' : filter === 'unread' ? 'No unread notifications.' : undefined}
            emptyDescription={filter === 'archived' ? 'Notifications you archive will appear here.' : filter === 'unread' ? 'You have read every notification.' : undefined}
            pendingId={updateState.isPending ? updateState.variables?.notificationId : undefined}
            onActivate={activate}
            onRetry={() => notifications.refetch()}
            onStateChange={changeState}
          />
        </section>

        {(pageStarts.length > 1 || notifications.data?.next_before_id) && (
          <nav className="mt-4 flex items-center justify-between gap-2" aria-label="Notification pages">
            <Button
              type="button"
              variant="outline"
              disabled={pageStarts.length === 1 || notifications.isFetching}
              onClick={() => setPageStarts((current) => current.slice(0, -1))}
            >
              Previous
            </Button>
            <span className="text-xs text-slate-500">Page {pageStarts.length}</span>
            <Button
              type="button"
              variant="outline"
              disabled={!notifications.data?.next_before_id || notifications.isFetching}
              onClick={() => setPageStarts((current) => [
                ...current,
                notifications.data!.next_before_id!,
              ])}
            >
              Next
            </Button>
          </nav>
        )}
      </theme.Page>
    </PublicPageChrome>
  );
}
