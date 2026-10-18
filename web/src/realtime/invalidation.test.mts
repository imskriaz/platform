import assert from 'node:assert/strict';
import test from 'node:test';
import { queryKeys } from '@platform/api-client';
import { liveInvalidationKeys } from './invalidation.ts';

test('owner catalog, descriptors and presentation resync through canonical prefixes rather than parallel live data', () => {
  const keys = liveInvalidationKeys('extensions');
  for (const key of [queryKeys.posts, queryKeys.adminPosts, queryKeys.activeLanguages, queryKeys.blockTypes, queryKeys.adminPlugins, queryKeys.activeThemeAssets, queryKeys.sitePresentation]) assert.ok(keys.includes(key));
  assert.equal(keys.includes(queryKeys.notifications), false);
  const domainCatalog = queryKeys.languageCatalog('bn', 'text-analysis');
  assert.ok(keys.some((key) => key.every((value, index) => domainCatalog[index] === value)));
  assert.deepEqual(liveInvalidationKeys('content'), [queryKeys.posts, queryKeys.adminPosts]);
});

test('guest recovery refetches public authorities and leaves private namespaces unrequested', () => {
  const keys = liveInvalidationKeys(undefined, false);
  assert.ok(keys.includes(queryKeys.posts)); assert.ok(keys.includes(queryKeys.blockTypes));
  for (const key of [queryKeys.notifications, queryKeys.session, queryKeys.adminPlugins, queryKeys.adminPosts, queryKeys.adminEnvironment]) assert.equal(keys.includes(key), false);
  assert.ok(liveInvalidationKeys().includes(queryKeys.notifications));
});
