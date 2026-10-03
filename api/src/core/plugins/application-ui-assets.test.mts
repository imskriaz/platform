import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import { mkdtemp, mkdir, writeFile, rm } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import test from 'node:test';
import type { PluginApplicationDescriptor } from '@platform/api-client';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { MarketplacePluginRegistration } from './registry.ts';
import { applicationManifest } from './application-test-fixture.mts';
import { PluginUiAssetService, PluginUiAssetUnavailableError, pluginUiAssetConfiguration } from './application-ui-assets.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError } from './application-settings.ts';

const context = {} as AdminRequestContext;

async function fixture() {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-plugin-ui-'));
  const sourceRoot = path.join(root, 'trusted');
  await mkdir(sourceRoot);
  const entryPath = path.join(sourceRoot, 'ui.mjs');
  const content = 'export const sdkVersion = 1;';
  await writeFile(entryPath, content);
  const ui = { generation: 'a'.repeat(64), sha256: createHash('sha256').update(content).digest('hex'),
    bytes: Buffer.byteLength(content), entryPath, sourceRoot, screens: ['text-analysis.analyzer'] };
  const descriptor = { plugin_key: 'text-analysis', version: '1.0.0', activation_generation: '9', can_manage_settings: true,
    ui: { sdk_version: 1, generation: ui.generation, sha256: ui.sha256, bytes: ui.bytes,
      url: `/api/v1/extensions/text-analysis/ui/${ui.generation}/ui.mjs`, screens: ui.screens },
  } as PluginApplicationDescriptor;
  const registration: MarketplacePluginRegistration = { manifest: applicationManifest, ui, process: {
    registration: { protocolVersion: 2, key: applicationManifest.key, version: applicationManifest.version,
      notificationDrivers: [], managedConnections: [], contractDescriptors: [] },
    ping: async () => { throw new Error('Asset serving must not execute Plugin code.'); },
    invoke: async () => { throw new Error('Asset serving must not execute Plugin code.'); },
    stop: async () => { throw new Error('Asset serving must not manage Plugin processes.'); },
  } };
  return { root, ui, content, descriptor, registration, async close() {
    assert.ok(root.startsWith(path.join(os.tmpdir(), 'platform-plugin-ui-')));
    await rm(root, { recursive: true, force: true });
  } };
}

test('serves signed UI bytes and rejects stale, corrupt, missing and unconfined assets', async (t) => {
  const value = await fixture(); t.after(value.close);
  const applications = { descriptor: async () => value.descriptor };
  const service = new PluginUiAssetService(applications, [value.registration]);
  const response = await service.get(context, 'text-analysis', value.ui.generation);
  assert.equal(response.status, 200);
  assert.equal(await response.text(), value.content);
  assert.equal(response.headers.get('cache-control'), 'private, no-store');
  await assert.rejects(() => service.get(context, 'text-analysis', 'b'.repeat(64)), PluginApplicationConflictError);
  await writeFile(value.ui.entryPath, 'x'.repeat(value.ui.bytes));
  await assert.rejects(() => service.get(context, 'text-analysis', value.ui.generation), PluginUiAssetUnavailableError);
  const outside = path.join(value.root, 'outside.mjs');
  await writeFile(outside, value.content);
  const confined = new PluginUiAssetService(applications, [{ ...value.registration, ui: { ...value.ui, entryPath: outside } }]);
  await assert.rejects(() => confined.get(context, 'text-analysis', value.ui.generation), PluginUiAssetUnavailableError);
  await rm(value.ui.entryPath);
  await assert.rejects(() => service.get(context, 'text-analysis', value.ui.generation), PluginUiAssetUnavailableError);
});

test('rechecks lifecycle after IO and retains admission until the read fully settles', async (t) => {
  const value = await fixture(); t.after(value.close);
  let calls = 0;
  let entered!: () => void;
  let release!: () => void;
  const gate = new Promise<void>((resolve) => { release = resolve; });
  const waiting = new Promise<void>((resolve) => { entered = resolve; });
  const service = new PluginUiAssetService({ descriptor: async () => {
    calls += 1;
    if (calls === 2) { entered(); await gate; throw new PluginApplicationUnavailableError(); }
    return value.descriptor;
  } }, [value.registration], { maximumReads: 1 });
  const reading = service.get(context, 'text-analysis', value.ui.generation);
  await waiting;
  await assert.rejects(() => service.get(context, 'text-analysis', value.ui.generation), PluginUiAssetUnavailableError);
  release();
  await assert.rejects(() => reading, PluginApplicationUnavailableError);
  assert.equal((await service.get(context, 'text-analysis', value.ui.generation)).status, 200);
  assert.throws(() => pluginUiAssetConfiguration({ PLUGIN_UI_MAX_READS: '129' }));
});
