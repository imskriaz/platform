import type {
  AuthUser,
  Notification,
  NotificationPage,
  PublishedPostPage,
} from '@alumnicommons/api-client';
import type { NotificationListInput } from '../notifications/types.ts';
import type { PublicPostListInput } from '../posts/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { Hooks, type HookScope } from './hooks.ts';

export type CoreFilterDefinitions = {
  'core.posts.public.list': {
    value: PublishedPostPage;
    args: readonly [tenant: TenantContext, input: PublicPostListInput];
  };
  'core.notifications.inbox.list': {
    value: NotificationPage;
    args: readonly [tenant: TenantContext, principal: AuthUser, input: NotificationListInput];
  };
};

export type CoreActionDefinitions = {
  'core.notifications.inbox.state_changed': readonly [
    tenant: TenantContext,
    principal: AuthUser,
    notificationId: string,
    status: Notification['status'],
  ];
};

export type CoreHooks = HookScope<CoreActionDefinitions, CoreFilterDefinitions>;
export type RegisterCoreHooks = (hooks: CoreHooks) => void;

export function createCoreHooks(
  registrations: readonly RegisterCoreHooks[] = [],
): CoreHooks {
  const registry = new Hooks<CoreActionDefinitions, CoreFilterDefinitions>();
  const hooks = registry.scope({
    owner: 'core',
    prefix: 'core.',
    names: [
      'core.posts.public.list',
      'core.notifications.inbox.list',
      'core.notifications.inbox.state_changed',
    ],
  });
  for (const register of registrations) register(hooks);
  registry.freeze();
  return hooks;
}
