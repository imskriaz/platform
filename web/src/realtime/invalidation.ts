import { queryKeys } from '@platform/api-client';
import type { LiveTopic } from '@platform/extensions/live-events';

/** Canonical prefixes share one resync map for changes, reconnects and outages. */
export function liveInvalidationKeys(topic?: LiveTopic, authenticated = true): readonly (readonly string[])[] {
  const publicKeys = [queryKeys.info, queryKeys.sitePresentation, queryKeys.activeThemeAssets, queryKeys.activeLanguages, queryKeys.blockTypes, queryKeys.posts];
  if (!authenticated) return publicKeys;
  if (topic === 'notifications') return [queryKeys.notifications];
  if (topic === 'content') return [queryKeys.posts, queryKeys.adminPosts];
  if (topic === 'presentation') return [queryKeys.info, queryKeys.sitePresentation, queryKeys.adminEnvironment, queryKeys.activeLanguages, queryKeys.activeThemeAssets];
  if (topic === 'extensions') return [queryKeys.posts, queryKeys.adminPosts, queryKeys.activeLanguages, queryKeys.blockTypes, queryKeys.activeThemeAssets,
    queryKeys.sitePresentation, queryKeys.adminPlugins, queryKeys.adminThemes, queryKeys.adminLanguages, queryKeys.adminPostTypes, queryKeys.sitePostTypes, queryKeys.adminEnvironment];
  return [...publicKeys, queryKeys.notifications, queryKeys.session, queryKeys.adminPosts, queryKeys.adminPlugins,
    queryKeys.adminThemes, queryKeys.adminLanguages, queryKeys.adminPostTypes, queryKeys.sitePostTypes, queryKeys.adminEnvironment];
}
