import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginBoundedHostServices } from './application-host-services.ts';
import { PluginDerivedCache } from './application-cache.ts';
import { applicationManifest, applicationContext } from './application-test-fixture.mts';

const owner = { ...applicationManifest, runtime: { ...applicationManifest.runtime!,
  cache: { maxTtlMs: 1000, maxEntryBytes: 1024, maxEntries: 2, maxBytes: 2048 } } };

test('cache writes and deletes remain private until successful settlement', () => {
  const cache = new PluginDerivedCache();
  const host = new PluginBoundedHostServices(cache);
  const scope = host.cacheScope(owner, applicationContext, '9');
  cache.set(scope, 'existing', { count: 1 }, 1000, owner.runtime.cache);
  const staged = host.beginCacheTransaction(owner, applicationContext, '9');
  assert.deepEqual(staged.call('plugin.cache.set', { key: 'new', value: { count: 2 }, ttlMs: 1000 }), { stored: true });
  assert.deepEqual(staged.call('plugin.cache.delete', { key: 'existing' }), { deleted: true });
  assert.deepEqual(staged.call('plugin.cache.get', { key: 'new' }), { hit: true, value: { count: 2 } });
  assert.deepEqual(staged.call('plugin.cache.get', { key: 'existing' }), { hit: false, value: null });
  assert.equal(cache.get(scope, 'new').hit, false);
  assert.equal(cache.get(scope, 'existing').hit, true);
  staged.commit();
  assert.equal(cache.get(scope, 'existing').hit, false);
  assert.deepEqual(cache.get(scope, 'new'), { hit: true, value: { count: 2 } });
  staged.commit();
  assert.equal(cache.resources().entries, 1);
});

test('cache expiry includes transaction duration and abandoned changes never publish', () => {
  let now = 0;
  const cache = new PluginDerivedCache({}, () => now);
  const host = new PluginBoundedHostServices(cache);
  const scope = host.cacheScope(owner, applicationContext, '9');
  const abandoned = host.beginCacheTransaction(owner, applicationContext, '9');
  abandoned.call('plugin.cache.set', { key: 'abandoned', value: { count: 1 }, ttlMs: 100 });
  abandoned.abort();
  assert.throws(() => abandoned.call('plugin.cache.get', { key: 'abandoned' }));
  abandoned.commit();
  const committed = host.beginCacheTransaction(owner, applicationContext, '9');
  committed.call('plugin.cache.set', { key: 'expired', value: { count: 2 }, ttlMs: 100 });
  now = 100;
  committed.commit();
  assert.equal(cache.get(scope, 'expired').hit, false);
  assert.equal(cache.get(scope, 'abandoned').hit, false);
  assert.equal(cache.resources().entries, 0);
});

test('staging enforces configured cache capacity and preserves the previous staged value on rejection', () => {
  const cache = new PluginDerivedCache({ PLUGIN_CACHE_GLOBAL_ENTRIES: '1' });
  const host = new PluginBoundedHostServices(cache);
  const staged = host.beginCacheTransaction(owner, applicationContext, '9');
  assert.deepEqual(staged.call('plugin.cache.set', { key: 'first', value: { count: 1 }, ttlMs: 100 }), { stored: true });
  assert.deepEqual(staged.call('plugin.cache.set', { key: 'second', value: { count: 2 }, ttlMs: 100 }), { stored: false });
  assert.deepEqual(staged.call('plugin.cache.get', { key: 'first' }), { hit: true, value: { count: 1 } });
  assert.throws(() => staged.call('plugin.cache.set', { key: 'first', value: {}, ttlMs: 1001 }), TypeError);
  assert.deepEqual(staged.call('plugin.cache.get', { key: 'first' }), { hit: true, value: { count: 1 } });
  staged.commit();
  assert.equal(cache.resources().entries, 1);
});
