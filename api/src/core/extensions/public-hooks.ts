import type { PublishedPostPage } from '@alumnicommons/api-client';
import type { PublicPostListInput } from '../posts/types.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { Hooks } from './hooks.ts';

export type PublicFilterDefinitions = {
  'core.posts.public.list': {
    value: PublishedPostPage;
    args: readonly [tenant: TenantContext, input: PublicPostListInput];
  };
};

export type PublicHooks = Hooks<Record<never, never>, PublicFilterDefinitions>;
export type RegisterPublicHooks = (hooks: PublicHooks) => void;

export function createPublicHooks(
  registrations: readonly RegisterPublicHooks[] = [],
): PublicHooks {
  const hooks = new Hooks<Record<never, never>, PublicFilterDefinitions>();
  for (const register of registrations) register(hooks);
  hooks.freeze();
  return hooks;
}
