import assert from 'node:assert/strict';
import test from 'node:test';
import type { UpdateNetworkSettingsInput } from './types.ts';
import { NetworkSettingsRevisionConflictError } from './errors.ts';
import { SettingsService } from './service.ts';

const tenant = { network_id: '3', site_id: '4', network_admin: true };
const pluginActivation = { enabled: async () => false, enabledKeys: async () => [] } as const;

test('normalizes and forwards a revision-safe Network settings update', async () => {
  let received: UpdateNetworkSettingsInput | undefined;
  const service = new SettingsService({
    updateNetwork: async (_tenant: unknown, input: UpdateNetworkSettingsInput) => {
      received = input;
      return { ...input, revision: '9' };
    },
  } as never, pluginActivation);

  const result = await service.updateNetwork(tenant, {
    network_name: ' Network ', phone: '', locale: 'en', timezone: 'UTC', revision: '8',
  });

  assert.deepEqual(received, {
    network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '8',
  });
  assert.equal(result.revision, '9');
});

test('preserves the typed stale-revision error from the settings store', async () => {
  const service = new SettingsService({
    updateNetwork: async () => {
      throw new NetworkSettingsRevisionConflictError();
    },
  } as never, pluginActivation);

  await assert.rejects(
    () => service.updateNetwork(tenant, {
      network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '8',
    }),
    NetworkSettingsRevisionConflictError,
  );
});

test('projects effective Site Plugins into public presentation without changing the stored revision', async () => {
  const service = new SettingsService({
    getPresentation: async () => ({
      homepage_mode: 'latest_posts', homepage_post_id: null, homepage_post: null,
      cover_asset_id: null, cover_url: null, posts_post_id: null, posts_post: null,
      privacy_policy_post_id: null, privacy_policy_post: null, posts_per_page: 10,
      archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' },
      navigation_items: [], widgets: [], revision: 'A'.repeat(43),
    }),
  } as never, { enabled: async () => false, enabledKeys: async () => ['forms'] });

  const presentation = await service.getPresentation(tenant);
  assert.deepEqual(presentation.active_plugin_keys, ['forms']);
  assert.equal(presentation.revision, 'A'.repeat(43));
});
