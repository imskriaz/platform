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
import { useSiteHref } from '@/components/SitePathProvider';
import { NotificationItems } from './NotificationItems';

type InboxFilter = NonNullable<ListNotificationsQuery['status']>;

const filters: ReadonlyArray<{ label: string; value: InboxFilter }> = [
  { label: 'All', value: 'inbox' },
  { label: 'Unread', value: 'unread' },
  { label: 'Archived', value: 'archived' },
];

export function NotificationsPage() {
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
      try {
        await updateState.mutateAsync({
          notificationId: notification.id,
          input: { status: 'read', revision: notification.revision },
        });
      } catch {
        return;
      }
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
      <main className="mx-auto w-full max-w-4xl px-4 py-6 sm:px-6 sm:py-8">
        <header className="flex flex-wrap items-end justify-between gap-3 border-b border-slate-200 pb-5">
          <div>
            <h1 className="text-2xl font-bold text-slate-950 sm:text-3xl">Notifications</h1>
            <p className="mt-1 text-sm text-slate-500">Updates that need your attention.</p>
          </div>
          {notifications.data?.unread_through_id && (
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
          )}
        </header>

        <div className="mt-4 flex items-center gap-1" role="tablist" aria-label="Notification filters">
          {filters.map((item) => (
            <button
              key={item.value}
              type="button"
              role="tab"
              aria-selected={filter === item.value}
              className={cn(
                'min-h-11 rounded-md px-3 text-sm font-semibold focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-teal-600 sm:min-h-9',
                filter === item.value
                  ? 'bg-slate-900 text-white'
                  : 'text-slate-600 hover:bg-white hover:text-slate-950',
              )}
              onClick={() => changeFilter(item.value)}
            >
              {item.label}
            </button>
          ))}
        </div>

        <section className="mt-3 overflow-hidden rounded-lg border border-slate-200 bg-white" aria-live="polite">
          <NotificationItems
            error={notifications.error}
            isLoading={notifications.isLoading}
            items={notifications.data?.items ?? []}
            mutationError={updateState.error ?? markAllRead.error}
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
      </main>
    </PublicPageChrome>
  );
}
