"use client";

import {
  ApiError,
  type Notification,
  type ListNotificationsQuery,
  useMarkAllNotificationsRead,
  useNotifications,
  useUpdateNotificationState,
} from "@platform/api-client";
import {
  Button,
  Tabs,
  TabsContent,
  TabsList,
  TabsTrigger,
} from "@platform/ui";
import { useNavigate } from "react-router";
import { useState } from "react";
import { LoginRedirect } from "@/components/LoginRedirect";
import { SitePageChrome } from "@/components/SiteChrome";
import { useSiteTheme } from "@/themes/useSiteTheme";
import { useSiteHref } from "@/components/SitePathProvider";
import { usePublicLocalization } from "@/components/PublicLocalization";
import { NotificationItems } from "./NotificationItems";

type InboxFilter = NonNullable<ListNotificationsQuery["status"]>;

const filters: ReadonlyArray<{ label: string; value: InboxFilter }> = [
  { label: "All", value: "inbox" },
  { label: "Unread", value: "unread" },
  { label: "Archived", value: "archived" },
];

export function NotificationsPage() {
  const { locale, translate: __ } = usePublicLocalization();
  const theme = useSiteTheme();
  const [filter, setFilter] = useState<InboxFilter>("inbox");
  const [pageStarts, setPageStarts] = useState<Array<string | undefined>>([
    undefined,
  ]);
  const beforeId = pageStarts.at(-1);
  const notifications = useNotifications({
    status: filter,
    before_id: beforeId,
    limit: 20,
  });
  const updateState = useUpdateNotificationState();
  const markAllRead = useMarkAllNotificationsRead();
  const navigate = useNavigate();
  const siteHref = useSiteHref();

  if (
    notifications.error instanceof ApiError &&
    notifications.error.status === 401
  ) {
    return <LoginRedirect next="/notifications" />;
  }

  function changeFilter(next: InboxFilter) {
    setFilter(next);
    setPageStarts([undefined]);
    updateState.reset();
  }

  async function activate(notification: Notification) {
    if (notification.status === "unread") {
      await updateState
        .mutateAsync({
          notificationId: notification.id,
          input: { status: "read", revision: notification.revision },
        })
        .catch(() => undefined);
    }
    if (notification.action_path)
      navigate(siteHref(notification.action_path));
  }

  function changeState(
    notification: Notification,
    status: Notification["status"],
  ) {
    updateState.mutate({
      notificationId: notification.id,
      input: { status, revision: notification.revision },
    });
  }

  return (
    <SitePageChrome>
      <theme.Page
        title={__("Notifications")}
        description={__("Updates that need your attention.")}
        action={
          notifications.data?.unread_through_id ? (
            <Button
              type="button"
              variant="outline"
              size="sm"
              className="whitespace-normal"
              disabled={markAllRead.isPending}
              onClick={() =>
                markAllRead.mutate({
                  through_id: notifications.data!.unread_through_id!,
                })
              }
            >
              {__(markAllRead.isPending ? "Updating…" : "Mark all as read")}
            </Button>
          ) : undefined
        }
      >
        <Tabs
          className="mt-4"
          value={filter}
          onValueChange={(value) => changeFilter(value as InboxFilter)}
        >
          <TabsList
            aria-label={__("Notification filters")}
            className="border-0 bg-transparent"
          >
            {filters.map((item) => (
              <TabsTrigger
                key={item.value}
                className="border-0"
                value={item.value}
              >
                {__(item.label)}
              </TabsTrigger>
            ))}
          </TabsList>
          {filters.map((item) => <TabsContent
            key={item.value}
            value={item.value}
            className="mt-3 overflow-hidden rounded-[var(--site-card-radius)] border border-[var(--border)] bg-[var(--surface)]"
            aria-live="polite"
          >
            {filter === item.value && <NotificationItems
              locale={locale}
              translate={__}
              error={notifications.error}
              isLoading={notifications.isLoading}
              items={notifications.data?.items ?? []}
              mutationError={updateState.error ?? markAllRead.error}
              emptyTitle={
                filter === "archived"
                  ? "No archived notifications."
                  : filter === "unread"
                    ? "No unread notifications."
                    : undefined
              }
              emptyDescription={
                filter === "archived"
                  ? "Notifications you archive will appear here."
                  : filter === "unread"
                    ? "You have read every notification."
                    : undefined
              }
              pendingId={
                updateState.isPending
                  ? updateState.variables?.notificationId
                  : undefined
              }
              onActivate={activate}
              onRetry={() => notifications.refetch()}
              onStateChange={changeState}
            />}
          </TabsContent>)}
        </Tabs>

        {(pageStarts.length > 1 || notifications.data?.next_before_id) && (
          <nav
            className="mt-4 flex items-center justify-between gap-2"
            aria-label={__("Notification pages")}
          >
            <Button
              type="button"
              variant="outline"
              disabled={pageStarts.length === 1 || notifications.isFetching}
              onClick={() => setPageStarts((current) => current.slice(0, -1))}
            >
              {__("Previous")}
            </Button>
            <span className="text-xs text-[var(--text-secondary)]">
              {__("Page {number}", { number: pageStarts.length })}
            </span>
            <Button
              type="button"
              variant="outline"
              disabled={
                !notifications.data?.next_before_id || notifications.isFetching
              }
              onClick={() =>
                setPageStarts((current) => [
                  ...current,
                  notifications.data!.next_before_id!,
                ])
              }
            >
              {__("Next")}
            </Button>
          </nav>
        )}
      </theme.Page>
    </SitePageChrome>
  );
}
