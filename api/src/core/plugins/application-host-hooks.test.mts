import assert from 'node:assert/strict';
import test from 'node:test';
import type { PublishedPostPage, Post } from '@platform/api-client';
import { createCoreHooks } from '../extensions/core-hooks.ts';
import { InstalledPluginHostHooks, pluginHostHookConfiguration } from './application-host-hooks.ts';
import type { IsolatedPluginProcess } from './supervisor.ts';
import { applicationManifest as manifest, applicationDatabase, applicationContext } from './application-test-fixture.mts';
import type { PluginTransactionRunner } from './types.ts';

const page = { items: [{ id: '1', title: 'First private-shaped field', body_markdown: 'not sent', comments_enabled: false }, { id: '2', title: 'Second', comments_enabled: true }],
  page: { limit: 2, offset: 0, total: 2 }, archive_context: { template: 'search', label: 'Results' } } as PublishedPostPage;
const input = { limit: 2, offset: 0 };

function fixture(invoke: IsolatedPluginProcess['invoke'] = async (invocation) => ({ ids: [...(invocation.args[0] as { ids: string[] }).ids].reverse() }),
  environment: NodeJS.ProcessEnv = {}, overrideTransaction?: PluginTransactionRunner) {
  const db = applicationDatabase();
  const invocations: Parameters<IsolatedPluginProcess['invoke']>[0][] = [];
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: manifest.key, version: manifest.version,
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: manifest.application, runtime: manifest.runtime },
    ping: async () => undefined, stop: async () => undefined, invoke: async (invocation) => { invocations.push(invocation); return invoke(invocation); } };
  const service = new InstalledPluginHostHooks([{ manifest, process }], { enabled: async () => db.options.enabled, enabledKeys: async () => ['text-analysis'] },
    overrideTransaction ?? db.runTransaction, environment);
  const hooks = createCoreHooks(service.registrations());
  return { db, service, hooks, invocations, filter: () => hooks.applyFilters('core.posts.public.list', page, applicationContext.tenant, input) };
}

test('installed safe filter receives IDs only and preserves authorized objects, pagination and archive metadata', async () => {
  const { filter, invocations } = fixture();
  const reordered = await filter();
  assert.deepEqual(reordered.items.map(({ id }) => id), ['2', '1']);
  assert.equal(reordered.items[1], page.items[0]); assert.equal(reordered.page, page.page);
  assert.deepEqual(reordered.items.map(({ comments_enabled }) => comments_enabled), [true, false]);
  assert.equal(reordered.archive_context, page.archive_context);
  assert.deepEqual(invocations[0]!.args, [{ ids: ['1', '2'] }, { version: manifest.version }]);
  assert.equal(invocations[0]!.target, 'pluginHook'); assert.equal(invocations[0]!.hostCall, undefined);
  assert.equal(JSON.stringify(invocations[0]!.args).includes('not sent'), false);
});

test('unknown, removed, disabled, malformed and failed projections preserve the exact authorized page', async () => {
  for (const output of [{ ids: ['1'] }, { ids: ['1', '3'] }, { ids: ['1', '1'] }, { ids: ['2', '1'], actor: 'private' }]) {
    const { filter, service } = fixture(async () => output); assert.equal(await filter(), page);
    assert.equal(service.diagnostics().items[0]!.last_error_code, 'projection_invalid');
  }
  for (const state of ['removed', 'disabled', 'offline'] as const) {
    const { db, filter, invocations } = fixture();
    if (state === 'removed') db.options.generation = null;
    if (state === 'disabled') db.options.enabled = false;
    if (state === 'offline') db.options.failStorage = true;
    assert.equal(await filter(), page); assert.equal(invocations.length, 0);
  }
  const failed = fixture(async () => { throw new Error('secret body and credential'); });
  assert.equal(await failed.filter(), page);
  assert.equal(JSON.stringify(failed.service.diagnostics()).includes('secret'), false);
});

test('post actions redact actor/body and failures never report an already committed write as failed', async () => {
  const { hooks, invocations, service } = fixture(async () => { throw new Error('private diagnostic'); });
  const post = { id: '1', post_type: 'post', revision: 'a'.repeat(64), body_markdown: 'private' } as Post;
  await hooks.doAction('core.posts.updated', applicationContext.tenant, { userId: 'secret', platformAdmin: true }, post);
  assert.deepEqual(invocations[0]!.args[0], { change: 'updated', post_id: '1', post_type: 'post', revision: 'a'.repeat(64) });
  await hooks.doAction('core.posts.deleted', applicationContext.tenant, { userId: 'secret' }, '1');
  assert.deepEqual(invocations[1]!.args[0], { change: 'deleted', post_id: '1' });
  assert.equal(service.diagnostics().items[0]!.failures, 2);
});

test('expired work retains admission until actual settlement, rejects overload and never invokes a late worker', async () => {
  let release!: () => void;
  const blocked = new Promise<void>((resolve) => { release = resolve; });
  const db = applicationDatabase();
  const runTransaction: PluginTransactionRunner = async (context, operation) => { await blocked; return db.runTransaction(context, operation); };
  const { filter, service, invocations } = fixture(undefined, { PLUGIN_HOOK_DEADLINE_MS: '50', PLUGIN_HOOK_MAX_ACTIVE: '1' }, runTransaction);
  assert.equal(await filter(), page); assert.equal(service.diagnostics().active, 1);
  assert.equal(await filter(), page); assert.equal(service.diagnostics().items[0]!.last_error_code, 'hook_overloaded');
  release(); await new Promise((resolve) => setImmediate(resolve));
  assert.equal(service.diagnostics().active, 0); assert.equal(invocations.length, 0);
});

test('resource configuration has bounded portable defaults and rejects unbounded input', () => {
  assert.deepEqual(pluginHostHookConfiguration({}), { deadlineMs: 250, maximumActive: 16 });
  for (const environment of [{ PLUGIN_HOOK_DEADLINE_MS: '0' }, { PLUGIN_HOOK_MAX_ACTIVE: '65' }, { PLUGIN_HOOK_DEADLINE_MS: 'bad' }]) {
    assert.throws(() => pluginHostHookConfiguration(environment), /invalid/u);
  }
});
