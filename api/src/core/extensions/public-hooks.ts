import type { AuthUser, Notification, NotificationPage, PublishedPostPage } from '@alumnicommons/api-client';
import type { NotificationListInput } from '../notifications/types.ts';
import type { PublicPostListInput } from '../posts/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { Hooks } from './hooks.ts';

export type PublicFilterDefinitions = {
  'core.posts.public.list': {
    value: PublishedPostPage;
    args: readonly [tenant: TenantContext, input: PublicPostListInput];
  };
  'core.notifications.inbox.list': {
    value: NotificationPage;
    args: readonly [tenant: TenantContext, principal: AuthUser, input: NotificationListInput];
  };
};

export type PublicActionDefinitions = {
  'core.notifications.inbox_state_changed': readonly [
    tenant: TenantContext,
    principal: AuthUser,
    notificationId: string,
    status: Notification['status'],
  ];
};

export type PublicHooks = Hooks<PublicActionDefinitions, PublicFilterDefinitions>;
export type RegisterPublicHooks = (hooks: PublicHooks) => void;

export function createPublicHooks(
  registrations: readonly RegisterPublicHooks[] = [],
): PublicHooks {
  const hooks = new Hooks<PublicActionDefinitions, PublicFilterDefinitions>();
  for (const register of registrations) register(hooks);
  hooks.freeze();
  return hooks;
}
