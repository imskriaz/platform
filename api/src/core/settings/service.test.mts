import assert from 'node:assert/strict';
import test from 'node:test';
import type { UpdateNetworkSettingsInput } from './types.ts';
import { NetworkSettingsRevisionConflictError } from './errors.ts';
import { SettingsService } from './service.ts';
import { testSiteDesignSystem } from '../../testing/site-design-system.mts';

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
      tagline: 'A saved tagline',
      homepage_mode: 'latest_posts', homepage_post_id: null, homepage_post: null,
      cover_asset_id: null, cover_url: null, posts_post_id: null, posts_post: null,
      privacy_policy_post_id: null, privacy_policy_post: null, posts_per_page: 10,
      archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' },
      navigation_items: [], widgets: [], revision: 'A'.repeat(43),
    }),
  } as never, { enabled: async () => false, enabledKeys: async () => ['forms'] });

  const presentation = await service.getPresentation(tenant);
  assert.deepEqual(presentation.active_plugin_keys, ['forms']);
  assert.equal(presentation.tagline, 'A saved tagline');
  assert.equal(presentation.revision, 'A'.repeat(43));
});

test('public presentation retains the stored homepage, Posts and privacy Page template choices', async () => {
  const page = { id: '12', title: 'Selected Page', slug: 'selected', body_markdown: '', template_key: 'page-feature' };
  const service = new SettingsService({ getPresentation: async () => ({
    tagline: '',
    homepage_mode: 'page', homepage_post_id: '12', homepage_post: page,
    cover_asset_id: null, cover_url: null, posts_post_id: '13', posts_post: { ...page, id: '13', template_key: 'default' },
    privacy_policy_post_id: '14', privacy_policy_post: { ...page, id: '14', template_key: 'page' }, posts_per_page: 10,
    archive_bases: { category: 'category', tag: 'tag', author: 'author', search: 'search' },
    navigation_items: [], widgets: [], revision: 'A'.repeat(43),
  }) } as never, pluginActivation);
  const presentation = await service.getPresentation(tenant);
  assert.equal(presentation.homepage_post!.template_key, 'page-feature');
  assert.equal(presentation.posts_post!.template_key, 'default');
  assert.equal(presentation.privacy_policy_post!.template_key, 'page');
  assert.equal(presentation.revision, 'A'.repeat(43));
});

test('Site reads and updates preserve the store-owned preview defaults and saved tagline', async () => {
  const stored = { design_system_defaults: testSiteDesignSystem, presentation: { tagline: 'Saved tagline' } };
  const service = new SettingsService({ getSite: async () => stored, updateSite: async () => stored } as never,
    { enabled: async () => false, enabledKeys: async () => ['forms'] });
  const saved = await service.updateSite(tenant, {
    site_title: 'Site', tagline: 'Saved tagline', administration_email: '', phone: '', status: 'public', primary_locale: 'en',
    language_paths: [], timezone: 'UTC', date_format: 'F j, Y', icon_asset_id: null,
  });
  for (const value of [await service.getSite(tenant), saved]) {
    assert.deepEqual(value.design_system_defaults, testSiteDesignSystem);
    assert.equal(value.presentation.tagline, 'Saved tagline');
    assert.deepEqual(value.presentation.active_plugin_keys, ['forms']);
  }
});

test('keeps host session hashes and request lifetimes inside the store rather than extension hook data', async () => {
  const requestContext = { userId: '9', sessionTokenHash: 'a'.repeat(64), signal: new AbortController().signal, assertActive() {} };
  let storedContext: unknown; let emittedTenant: unknown;
  const service = new SettingsService({ updateNetwork: async (scope: unknown, input: UpdateNetworkSettingsInput) => {
    storedContext = scope; return { ...input, revision: '2' };
  } } as never, pluginActivation, { doAction: async (_name: string, scope: unknown) => { emittedTenant = scope; } } as never);
  await service.updateNetwork({ ...tenant, request_context: requestContext }, { network_name: 'Network', phone: '', locale: 'en', timezone: 'UTC', revision: '1' });
  assert.deepEqual(storedContext, { ...tenant, request_context: requestContext });
  assert.deepEqual(emittedTenant, tenant);
});
