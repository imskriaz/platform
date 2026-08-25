import { profileManifest, profileRoleContribution } from './manifest.ts';
import { createProfileHooks, type RegisterProfileHooks } from './hooks.ts';
import type { ProfileRegistration, ProfileServiceFactory } from './types.ts';

export function registerProfile(
  createServices: ProfileServiceFactory,
  hookRegistrations: readonly RegisterProfileHooks[] = [],
): ProfileRegistration {
  const hooks = createProfileHooks(hookRegistrations);
  return Object.freeze({
    manifest: profileManifest,
    roleContribution: profileRoleContribution,
    hooks,
    ...createServices(hooks),
  });
}
