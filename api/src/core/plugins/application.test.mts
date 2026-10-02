import assert from 'node:assert/strict';
import test from 'node:test';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import os from 'node:os';
import path from 'node:path';
import { parsePluginManifest, type PluginScalar } from '@platform/extensions';
import { FilePluginArtifactStore } from '@platform/marketplace-client';
import { IsolatedPluginError, IsolatedPluginSupervisor, type IsolatedPluginProcess } from './supervisor.ts';
import { CompiledPluginRegistry } from './registry.ts';
import { PluginApplicationService } from './application-service.ts';
import type { PluginOperationCommandLedger } from './operation-command-ledger.ts';
import { PluginTaskRetiredError } from './application-broker.ts';
import { pluginSettingsRevision, PluginApplicationForbiddenError, PluginApplicationConflictError, PluginApplicationUnavailableError, type PluginSettingsSnapshot } from './application-settings.ts';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { MutatePluginApplicationSettingInput } from '@platform/api-client';

const packageRoot = path.resolve(import.meta.dirname, '../../../../plugins/text-tools');
const descriptorManifest = parsePluginManifest(JSON.parse(await readFile(path.join(packageRoot, 'manifest.json'), 'utf8')));
const context: AdminRequestContext = { tenant: { network_id: '1', site_id: '2', url: 'http://platform.localhost:3000' } as AdminRequestContext['tenant'],
  actor: { userId: '3', networkId: '1', platformAdmin: true } };
const commandIdentity = '12345678-1234-4123-8123-123456789abc';

test('runtime-only Task admission uses its owner capability without requiring Plugin management or screens',async()=>{
  const source=JSON.parse(JSON.stringify(descriptorManifest));
  delete source.application; delete source.persistence; delete source.blocks; delete source.ui;
  source.runtime.operationPermissions=[];
  source.runtime.services=['core.clock.read','plugin.tasks.enqueue'];
  const manifest=parsePluginManifest(source);
  const process:IsolatedPluginProcess={registration:{protocolVersion:2,key:manifest.key,version:manifest.version,
    notificationDrivers:[],managedConnections:[],contractDescriptors:[],runtime:manifest.runtime},
    ping:async()=>undefined,stop:async()=>undefined,invoke:async()=>{throw new Error('Admission must not invoke child code.');}};
  let admitted=0;
  const api=new PluginApplicationService([{manifest,process}],{enabled:async()=>true,enabledKeys:async()=>[manifest.key]},
    {allowed:async()=>false},{read:async()=>{throw new Error('No settings');},replace:async()=>{throw new Error('No settings');},mutateField:async()=>{throw new Error('No settings');}},
    async()=>new Set(),{capture:async()=>{throw new Error('No capture');},recordDescriptor:async()=>{throw new Error('No records');},
      call:async(_owner,_context,service,input,_signal,generation)=>{
        assert.equal(service,'plugin.tasks.enqueue');assert.equal(generation,'9');
        assert.deepEqual(input,{key:'text-tools.verify',payload:{words:1,characters:1},deduplicationKey:commandIdentity});
        admitted+=1;return {accepted:true};
      }});
  assert.deepEqual(await api.enqueueTask(context,manifest.key,'text-tools.verify',manifest.version,'9',{words:1,characters:1},commandIdentity),{accepted:true});
  await assert.rejects(api.descriptor(context,manifest.key),PluginApplicationForbiddenError);
  await assert.rejects(api.enqueueTask(context,manifest.key,'missing',manifest.version,'9',{},commandIdentity),PluginApplicationUnavailableError);
  await assert.rejects(api.enqueueTask(context,manifest.key,'text-tools.verify','0.0.0','9',{},commandIdentity),PluginApplicationConflictError);
  assert.equal(admitted,1);
});

function settings(values: Readonly<Record<string, PluginScalar>>): PluginSettingsSnapshot {
  const complete = { word_limit: 2, heading: '', ...values };
  return { revision: pluginSettingsRevision(descriptorManifest, descriptorManifest.application!, complete,
    { networkId: context.tenant.network_id!, siteId: context.tenant.site_id!, generation: '9', locale: null, sitePrimaryLocale: 'en', fields: [] }), values: complete,
    locale: null, primary_locale: 'en', fields: { word_limit: { source: 'default', primary_locale: null, translation_state: 'none' },
      heading: { source: 'default', primary_locale: null, translation_state: 'primary' } } };
}
function service(process: IsolatedPluginProcess, options: { enabled?: boolean; allowed?: boolean; removed?: boolean;
  ownerDenied?: boolean; commandKeys?: Array<string | undefined>; generation?: string | null;
  fenceFailure?: boolean; captured?: Array<string | undefined>; settingReads?: Array<{ locale: string | undefined; signal: AbortSignal | undefined }>;
  settingCommands?: Array<{ field: string; input: MutatePluginApplicationSettingInput; signal: AbortSignal | undefined }> } = {}) {
  let snapshot = settings({ word_limit: 2 });
  return new PluginApplicationService([{ manifest: descriptorManifest, process }], {
    enabled: async () => options.enabled !== false,
    enabledKeys: async () => options.enabled === false ? [] : ['text-tools'],
  }, { allowed: async (_actor, _scope, capability) => options.allowed !== false && !(options.ownerDenied && capability === 'text-tools.analysis') }, {
    read: async (_manifest, _context, signal, locale) => {
      signal?.throwIfAborted(); options.settingReads?.push({ locale, signal }); return snapshot;
    },
    replace: async (_manifest, _context, revision, values) => {
      if (snapshot.revision !== revision) throw new PluginApplicationConflictError();
      snapshot = settings(values as Record<string, PluginScalar>); return snapshot;
    },
    mutateField: async (_manifest, _context, field, input, signal) => {
      signal?.throwIfAborted(); options.settingCommands?.push({ field, input, signal }); return snapshot;
    },
  }, async () => new Set(options.removed ? ['text-tools'] : []), {
    recordDescriptor: async (_manifest, _context, tableKey, signal) => {
      signal?.throwIfAborted();
      if (options.ownerDenied) throw new PluginApplicationForbiddenError();
      return { plugin_key: 'text-tools', table_key: tableKey, version: '1.0.0', activation_generation: options.generation ?? '9' };
    },
    capture: async (_manifest, _context, signal, expected) => {
      signal?.throwIfAborted(); options.captured?.push(expected);
      if (options.fenceFailure) throw new Error('storage unavailable');
      const generation = options.generation === undefined ? '9' : options.generation;
      if (!generation || options.enabled === false || options.removed || expected !== undefined && expected !== generation) throw new PluginTaskRetiredError();
      return generation;
    },
    call: async (_manifest, _context, operation, _input, signal, generation, commandKey) => {
    signal?.throwIfAborted();
    if (generation !== undefined && generation !== (options.generation === undefined ? '9' : options.generation)) throw new PluginTaskRetiredError();
    options.commandKeys?.push(commandKey);
    if (operation === 'plugin.tasks.enqueue') return { accepted: true };
    if (operation === 'plugin.records.create') return { id: commandIdentity, revision: '1', primary_locale: 'en', locale: 'en',
      values: (_input as { values: unknown }).values, translation_state: { note: 'primary' } };
    if (operation === 'plugin.records.list') return { items: [], next_after_id: null };
    if (operation === 'plugin.settings.read') return snapshot;
    return { now: '2026-10-01T00:00:00.000Z' };
  } }, async (identities) => new Map(options.removed || options.generation === null ? []
    : identities.map(({ key }) => [key, options.generation ?? '9'])),
    { admit: async (_context: unknown, _command: unknown, _signal: unknown, validateNew: () => Promise<void>) => { await validateNew(); return undefined; }, complete: async () => undefined } as unknown as PluginOperationCommandLedger);
}

test('Settings language and request lifetime reach the store only after owning access checks', async () => {
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: descriptorManifest.key, version: descriptorManifest.version,
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
    ping: async () => undefined, stop: async () => undefined, invoke: async () => { throw new Error('Settings reads must not execute child code.'); } };
  const state = { enabled: true, allowed: true, removed: false, settingReads: [] as Array<{ locale: string | undefined; signal: AbortSignal | undefined }> };
  const api = service(process, state); const controller = new AbortController();
  await api.settings(context, 'text-tools', controller.signal, 'bn');
  assert.deepEqual(state.settingReads, [{ locale: 'bn', signal: controller.signal }]);
  state.allowed = false; await assert.rejects(api.settings(context, 'text-tools', controller.signal, 'bn'), PluginApplicationForbiddenError);
  state.allowed = true; state.enabled = false;
  await assert.rejects(api.settings(context, 'text-tools', controller.signal, 'bn'), PluginApplicationUnavailableError);
  state.enabled = true; state.removed = true;
  await assert.rejects(api.settings(context, 'text-tools', controller.signal, 'bn'), PluginApplicationUnavailableError);
  state.removed = false; controller.abort(new Error('read cancelled'));
  await assert.rejects(api.settings(context, 'text-tools', controller.signal, 'bn'), /read cancelled/u);
  assert.equal(state.settingReads.length, 1);
  await api.settings(context, 'text-tools');
  assert.deepEqual(state.settingReads[1], { locale: undefined, signal: undefined });
});

test('field commands enforce owning management access before store effects', async () => {
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: descriptorManifest.key, version: descriptorManifest.version,
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
    ping: async () => undefined, stop: async () => undefined, invoke: async () => { throw new Error('Settings commands must not execute child code.'); } };
  const state = { allowed: true, enabled: true, removed: false, settingCommands: [] as Array<{ field: string; input: MutatePluginApplicationSettingInput; signal: AbortSignal | undefined }> };
  const api = service(process, state); const controller = new AbortController();
  const input = { revision: 'a'.repeat(64), locale: null, action: 'override' as const, value: 30 };
  const send = () => api.mutateSetting(context, 'text-tools', 'word_limit', input, controller.signal);
  await send(); assert.deepEqual(state.settingCommands, [{ field: 'word_limit', input, signal: controller.signal }]);
  state.allowed = false; await assert.rejects(send(), PluginApplicationForbiddenError);
  state.allowed = true; state.enabled = false; await assert.rejects(send(), PluginApplicationUnavailableError);
  state.enabled = true; state.removed = true; await assert.rejects(send(), PluginApplicationUnavailableError);
  state.removed = false; controller.abort(new Error('command cancelled')); await assert.rejects(send(), /command cancelled/u);
  assert.equal(state.settingCommands.length, 1);
});

test('independent manifest-bound artifact installs, runs owner hooks, updates settings and restarts without a host build', async () => {
  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-application-'));
  const builderUrl = new URL('../../../../core/extensions/scripts/build-plugin-marketplace.mjs', import.meta.url).href;
  const { buildPluginReleaseArtifact } = await import(builderUrl);
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: 5_000 });
  let process: IsolatedPluginProcess | undefined;
  try {
    const artifact = await buildPluginReleaseArtifact({ packageRoot, outputPath: path.join(root, 'text-tools.zip') });
    const store = new FilePluginArtifactStore(path.join(root, 'storage'));
    const stored = await store.put(await readFile(artifact.outputPath));
    const candidate = { release_id: '1', plugin_id: '1', plugin_key: descriptorManifest.key, version: descriptorManifest.version,
      artifact_object_key: stored.object_key, artifact_sha256: stored.sha256, manifest: descriptorManifest };
    const installed = await store.prepareInstallation(candidate);
    process = await supervisor.start({ key: descriptorManifest.key, version: descriptorManifest.version, releasePath: installed.release_path, serverEntry: 'server.mjs' });
    const registry = new CompiledPluginRegistry([], [{ manifest: descriptorManifest, process }]);
    assert.equal(registry.applicationRegistrations().length, 1);
    assert.equal(registry.blockRegistrations().length, 1);
    assert.equal(registry.blocks().get('text-tools.callout')!.presentation!.entry, 'main');
    assert.deepEqual(await process.invoke({ target: 'pluginHook', method: 'invoke', key: 'text-tools.post-order',
      args: [{ ids: ['1', '2'] }, { version: '1.0.0' }], deadlineAt: Date.now() + 2_000 }), { ids: ['2', '1'] });
    assert.equal(await process.invoke({ target: 'pluginHook', method: 'invoke', key: 'text-tools.post-change',
      args: [{ change: 'deleted', post_id: '1' }, { version: '1.0.0' }], deadlineAt: Date.now() + 2_000 }), null);
    const api = service(process);
    assert.equal((await api.list(context)).items[0]!.can_manage_settings, true);
    const initial = await api.settings(context, descriptorManifest.key);
    assert.deepEqual(await api.invoke(context, 'text-tools', 'text-tools.analyze', initial.revision, { text: ' one  two\nthree ' }, commandIdentity), {
      version: '1.0.0', output: { words: 3, characters: 16, within_limit: false },
    });
    assert.deepEqual(await process.invoke({ target: 'pluginTask', method: 'invoke', key: 'text-tools.verify',
      args: [{ words: 3, characters: 16 }, { version: '1.0.0', idempotencyKey: 'scheduled:1' }], deadlineAt: Date.now() + 2_000,
      hostCall: async (operation) => operation === 'core.clock.read' ? { now: '2026-10-01T00:00:00.000Z' } : initial,
    }), { within_limit: false, checked_at: '2026-10-01T00:00:00.000Z' });
    const updated = await api.replaceSettings(context, 'text-tools', initial.revision, { word_limit: 4, heading: '' });
    await assert.rejects(() => api.invoke(context, 'text-tools', 'text-tools.analyze', initial.revision, { text: 'one' }, commandIdentity), PluginApplicationConflictError);
    assert.equal((await api.invoke(context, 'text-tools', 'text-tools.analyze', updated.revision, { text: 'one two three' }, commandIdentity)).output.within_limit, true);
    const retired = { generation: '9', commandKeys: [] as Array<string | undefined> };
    let replaceDuringExecution = true;
    const running = process;
    const fencedWorker: IsolatedPluginProcess = { registration: running.registration,
      ping: () => running.ping(), stop: () => running.stop(), invoke: (request) => {
        if (replaceDuringExecution) retired.generation = '10';
        return running.invoke(request);
      } };
    const generationApi = service(fencedWorker, retired);
    const generationSettings = await generationApi.settings(context, 'text-tools');
    await assert.rejects(generationApi.invoke(context, 'text-tools', 'text-tools.analyze', generationSettings.revision, { text: 'hello' }, commandIdentity),
      (error: unknown) => error instanceof PluginApplicationUnavailableError || error instanceof IsolatedPluginError);
    assert.deepEqual(retired.commandKeys, [], 'a retired real worker cannot commit a host effect');
    replaceDuringExecution = false;
    assert.equal((await generationApi.invoke(context, 'text-tools', 'text-tools.analyze', generationSettings.revision, { text: 'hello' }, commandIdentity)).output.words, 1);
    assert.ok(retired.commandKeys.length > 0);
    await process.stop();
    process = await supervisor.start({ key: descriptorManifest.key, version: descriptorManifest.version, releasePath: installed.release_path, serverEntry: 'server.mjs' });
    const afterRestart = service(process);
    const restored = await afterRestart.settings(context, 'text-tools');
    assert.equal((await afterRestart.invoke(context, 'text-tools', 'text-tools.analyze', restored.revision, { text: '' }, commandIdentity)).output.words, 0);
    await writeFile(path.join(installed.release_path, 'server.mjs'), 'export const registration = {};');
    await assert.rejects(() => store.prepareInstallation(candidate), /verification failed/u);
  } finally {
    await process?.stop();
    await rm(root, { recursive: true, force: true });
  }
});

test('application requests fail closed for missing permission, disabled scope, removal and unknown operation', async () => {
  let invocations = 0;
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: 'text-tools', version: '1.0.0',
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
  ping: async () => undefined, stop: async () => undefined, invoke: async () => { invocations += 1; return {}; } };
  await assert.rejects(() => service(process, { allowed: false }).descriptor(context, 'text-tools'), PluginApplicationForbiddenError);
  for (const options of [{ enabled: false }, { removed: true }]) {
    const api = service(process, options);
    assert.deepEqual((await api.list(context)).items, []);
    await assert.rejects(() => api.descriptor(context, 'text-tools'), PluginApplicationUnavailableError);
  }
  const api = service(process);
  await assert.rejects(() => service(process, { ownerDenied: true }).invoke(context, 'text-tools', 'text-tools.analyze', 'a'.repeat(64), { text: 'hello' }, commandIdentity), PluginApplicationForbiddenError);
  await assert.rejects(() => api.invoke(context, 'text-tools', 'text-tools.missing', 'a'.repeat(64), {}, commandIdentity), PluginApplicationUnavailableError);
  await assert.rejects(() => api.invoke(context, 'text-tools', 'text-tools.analyze', 'a'.repeat(64), { text: 'x'.repeat(32769) }, commandIdentity), TypeError);
  assert.equal(invocations, 0);
});

test('operation retries retain the command UUID through the child context and every host call without caching authorization', async () => {
  const workerKeys: string[] = [], hostKeys: Array<string | undefined> = [];
  let unknown = true;
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: 'text-tools', version: '1.0.0',
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
    ping: async () => undefined, stop: async () => undefined, invoke: async (input) => {
      const context = input.args[1] as { idempotencyKey: string }; workerKeys.push(context.idempotencyKey);
      await input.hostCall!('core.clock.read', {}, new AbortController().signal);
      if (unknown) throw new IsolatedPluginError('worker.exited');
      return { words: 1, characters: 5, within_limit: true };
    } };
  const options = { commandKeys: hostKeys, enabled: true };
  const api = service(process, options); const current = await api.settings(context, 'text-tools');
  await assert.rejects(api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision, { text: 'hello' }, commandIdentity), IsolatedPluginError);
  unknown = false;
  await Promise.all([api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision, { text: 'hello' }, commandIdentity),
    api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision, { text: 'hello' }, commandIdentity)]);
  assert.deepEqual(workerKeys, [commandIdentity, commandIdentity, commandIdentity]);
  assert.deepEqual(hostKeys, workerKeys);
  options.enabled = false;
  await assert.rejects(api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision, { text: 'hello' }, commandIdentity), PluginApplicationUnavailableError);
  assert.equal(workerKeys.length, 3);
});

test('malformed command identity, stale settings, input spoofing and pre-cancelled calls create no child work', async () => {
  let calls = 0;
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: 'text-tools', version: '1.0.0',
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
    ping: async () => undefined, stop: async () => undefined, invoke: async () => { calls += 1; return {}; } };
  const api = service(process); const current = await api.settings(context, 'text-tools');
  for (const key of ['invalid', commandIdentity.toUpperCase(), commandIdentity + '\n']) {
    await assert.rejects(api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision, { text: 'hello' }, key), TypeError);
  }
  await assert.rejects(api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision,
    { text: 'hello', idempotencyKey: commandIdentity }, commandIdentity), TypeError);
  await assert.rejects(api.invoke(context, 'text-tools', 'text-tools.analyze', 'a'.repeat(64), { text: 'hello' }, commandIdentity), PluginApplicationConflictError);
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  await assert.rejects(api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision, { text: 'hello' }, commandIdentity, controller.signal), /cancelled/u);
  assert.equal(calls, 0);
});

test('interactive operations pin host effects and reject results from a retired generation including operations without host calls', async () => {
  for (const hostEffect of [false, true]) {
    const options = { generation: '9' as string | null, captured: [] as Array<string | undefined>, commandKeys: [] as Array<string | undefined> };
    let changeGeneration = true; let calls = 0;
    const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: 'text-tools', version: '1.0.0',
      notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
      ping: async () => undefined, stop: async () => undefined, invoke: async (input) => {
        calls += 1;
        if (changeGeneration) options.generation = '10';
        if (hostEffect) await input.hostCall!('core.clock.read', {}, new AbortController().signal);
        return { words: 1, characters: 5, within_limit: true };
      } };
    const api = service(process, options); const current = await api.settings(context, 'text-tools');
    const invoke = () => api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision, { text: 'hello' }, commandIdentity);
    await assert.rejects(invoke(), PluginApplicationUnavailableError);
    assert.deepEqual(options.commandKeys, []);
    assert.deepEqual(options.captured, hostEffect ? [undefined] : [undefined, '9']);
    changeGeneration = false;
    assert.equal((await invoke()).output.words, 1);
    assert.deepEqual(options.captured.slice(-2), [undefined, '10']);
    assert.equal(calls, 2);
  }
});

test('interactive capture failure does not start child work and cancellation or removal during execution cannot return success', async () => {
  const options = { generation: '9' as string | null, fenceFailure: true };
  let calls = 0; let afterStart: () => void = () => undefined;
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: 'text-tools', version: '1.0.0',
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
    ping: async () => undefined, stop: async () => undefined, invoke: async () => {
      calls += 1; afterStart(); return { words: 1, characters: 5, within_limit: true };
    } };
  const api = service(process, options); const current = await api.settings(context, 'text-tools');
  const invoke = (signal?: AbortSignal) => api.invoke(context, 'text-tools', 'text-tools.analyze', current.revision, { text: 'hello' }, commandIdentity, signal);
  await assert.rejects(invoke(), /storage unavailable/u); assert.equal(calls, 0);
  options.fenceFailure = false; options.generation = null;
  await assert.rejects(invoke(), PluginApplicationUnavailableError); assert.equal(calls, 0);
  options.generation = '9'; afterStart = () => { options.generation = null; };
  await assert.rejects(invoke(), PluginApplicationUnavailableError);
  options.generation = '10'; const controller = new AbortController();
  afterStart = () => controller.abort(new Error('cancelled'));
  await assert.rejects(invoke(controller.signal), /cancelled/u);
  afterStart = () => undefined;
  assert.equal((await invoke()).output.words, 1); assert.equal(calls, 3);
});

test('record routing delegates owning authorization to the broker without management grants, fences versions and avoids executable operations', async () => {
  let childCalls = 0;
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: 'text-tools', version: '1.0.0',
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
    ping: async () => undefined, stop: async () => undefined, invoke: async () => { childCalls += 1; return {}; } };
  const api = service(process, { allowed: false });
  assert.deepEqual(await api.record(context, 'text-tools', '1.0.0', '9', 'plugin.records.list', { tableKey: 'analyses' }), { items: [], next_after_id: null });
  await assert.rejects(api.record(context, 'text-tools', '0.9.0', '9', 'plugin.records.list', { tableKey: 'analyses' }), PluginApplicationConflictError);
  const disabled = service(process, { enabled: false });
  await assert.rejects(disabled.record(context, 'text-tools', '1.0.0', '9', 'plugin.records.list', { tableKey: 'analyses' }), PluginApplicationUnavailableError);
  assert.equal(childCalls, 0);
});

test('record commands remain bound to their descriptor activation across same-version retirement and retry', async () => {
  const calls: Array<string | undefined> = [];
  const state = { generation: '9', commandKeys: calls };
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: 'text-tools', version: '1.0.0',
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: descriptorManifest.application },
    ping: async () => undefined, stop: async () => undefined, invoke: async () => { throw new Error('Record HTTP must not execute child code.'); } };
  const api = service(process, state);
  assert.equal((await api.descriptor(context, 'text-tools')).activation_generation, '9');
  const input = { tableKey: 'analyses', values: { note: 'Saved' } };
  await api.record(context, 'text-tools', '1.0.0', '9', 'plugin.records.create', input, commandIdentity);
  state.generation = '10';
  assert.equal((await api.descriptor(context, 'text-tools')).activation_generation, '10');
  assert.equal((await api.list(context)).items[0]!.activation_generation, '10');
  await assert.rejects(api.record(context, 'text-tools', '1.0.0', '9', 'plugin.records.create', input, commandIdentity), PluginApplicationUnavailableError);
  assert.equal(calls.length, 1);
  await api.record(context, 'text-tools', '1.0.0', '10', 'plugin.records.create', input, commandIdentity);
  const restarted = service(process, state);
  await restarted.record(context, 'text-tools', '1.0.0', '10', 'plugin.records.create', input, commandIdentity);
  assert.deepEqual(calls, [commandIdentity, commandIdentity, commandIdentity]);
  for (const generation of ['', '0', '01', '9223372036854775808']) await assert.rejects(
    api.record(context, 'text-tools', '1.0.0', generation, 'plugin.records.create', input, commandIdentity), TypeError);
  assert.equal(calls.length, 3);
});

test('a signed persistence-only package needs no application screen, operation or Core management grant', async () => {
  const source = JSON.parse(JSON.stringify(descriptorManifest));
  delete source.application; delete source.ui; delete source.blocks;
  source.runtime.operationPermissions = []; source.runtime.tasks = []; source.runtime.hooks = [];
  source.runtime.services = source.runtime.services.filter((value: string) => value.startsWith('plugin.records.'));
  source.runtime.messages = [...new Set(source.runtime.capabilities.flatMap((capability: { label: string; actions: { label: string }[] }) =>
    [capability.label, ...capability.actions.map((action) => action.label)]))];
  const manifest = parsePluginManifest(source);
  let childCalls = 0; let brokerCalls = 0; let enabled = true; let removed = false;
  let dependencyFailure = false; let permissionDenied = false;
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: manifest.key, version: manifest.version,
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], runtime: manifest.runtime },
    ping: async () => undefined, stop: async () => undefined, invoke: async () => { childCalls += 1; return {}; } };
  const registry = new CompiledPluginRegistry([], [{ manifest, process }]);
  assert.equal(registry.applicationRegistrations().length, 0);
  assert.deepEqual(registry.recordRegistrations()[0]?.manifest, manifest);
  assert.deepEqual(registry.runtimeRegistrations()[0]?.manifest, manifest);
  const api = new PluginApplicationService(registry.recordRegistrations(), {
    enabled: async () => enabled, enabledKeys: async () => enabled ? [manifest.key] : [],
  }, { allowed: async () => false }, {
    read: async () => { throw new Error('No settings store is needed.'); },
    replace: async () => { throw new Error('No settings store is needed.'); },
    mutateField: async () => { throw new Error('No settings store is needed.'); },
  }, async () => new Set(removed ? [manifest.key] : []), {
    recordDescriptor: async (_owner, _context, tableKey, signal) => {
      signal?.throwIfAborted();
      if (permissionDenied) throw new PluginApplicationForbiddenError();
      return { plugin_key: manifest.key, table_key: tableKey, version: manifest.version, activation_generation: '9' };
    },
    capture: async () => { throw new Error('Record requests fence in their own transaction.'); },
    call: async (owner, ownerContext, operation, _input, signal, generation) => {
      assert.deepEqual(owner, manifest); assert.equal(ownerContext, context); assert.equal(operation, 'plugin.records.list');
      assert.equal(generation, '9');
      signal?.throwIfAborted();
      if (permissionDenied) throw new PluginApplicationForbiddenError();
      if (dependencyFailure) throw new Error('storage unavailable');
      brokerCalls += 1; return { items: [], next_after_id: null };
    },
  });
  const read = (signal?: AbortSignal, version = manifest.version, requestContext = context) =>
    api.record(requestContext, manifest.key, version, '9', 'plugin.records.list', { tableKey: 'analyses' }, undefined, signal);
  assert.deepEqual(await api.recordDescriptor(context, manifest.key, 'analyses'),
    { plugin_key: manifest.key, table_key: 'analyses', version: manifest.version, activation_generation: '9' });
  assert.deepEqual(await read(), { items: [], next_after_id: null });
  await assert.rejects(read(undefined, '0.9.0'), PluginApplicationConflictError);
  await assert.rejects(read(undefined, manifest.version, { ...context, tenant: { ...context.tenant, site_id: null } } as unknown as AdminRequestContext), PluginApplicationForbiddenError);
  enabled = false; await assert.rejects(read(), PluginApplicationUnavailableError);
  enabled = true; removed = true; await assert.rejects(read(), PluginApplicationUnavailableError);
  removed = false; permissionDenied = true; await assert.rejects(read(), PluginApplicationForbiddenError);
  permissionDenied = false; dependencyFailure = true; await assert.rejects(read(), /storage unavailable/u);
  dependencyFailure = false;
  const cancelled = new AbortController(); cancelled.abort(new Error('cancelled'));
  await assert.rejects(read(cancelled.signal), /cancelled/u);
  assert.deepEqual(await read(), { items: [], next_after_id: null });
  assert.equal(brokerCalls, 2); assert.equal(childCalls, 0);

  const manager = new PluginApplicationService(registry.recordRegistrations(), {
    enabled: async () => true, enabledKeys: async () => [manifest.key],
  }, { allowed: async () => true }, {
    read: async () => { throw new Error('Undeclared settings must remain unreachable.'); },
    replace: async () => { throw new Error('Undeclared settings must remain unreachable.'); },
    mutateField: async () => { throw new Error('Undeclared settings must remain unreachable.'); },
  }, async () => new Set());
  assert.deepEqual((await manager.list(context)).items, []);
  await assert.rejects(manager.descriptor(context, manifest.key), PluginApplicationUnavailableError);
  await assert.rejects(manager.settings(context, manifest.key), PluginApplicationUnavailableError);
  await assert.rejects(manager.replaceSettings(context, manifest.key, 'a'.repeat(64), {}), PluginApplicationUnavailableError);
  await assert.rejects(manager.invoke(context, manifest.key, `${manifest.key}.missing`, 'a'.repeat(64), {}, commandIdentity), PluginApplicationUnavailableError);

  const root = await mkdtemp(path.join(os.tmpdir(), 'platform-record-only-'));
  const supervisor = new IsolatedPluginSupervisor({ startupTimeoutMs: 5_000 });
  let isolated: IsolatedPluginProcess | undefined;
  try {
    await writeFile(path.join(root, 'server.mjs'), `const runtime = ${JSON.stringify(manifest.runtime)};\nexport const registration = Object.freeze({registerRuntime(scope) { scope.register(runtime, {tasks: {}, hooks: {}}); }});\n`);
    for (let restart = 0; restart < 2; restart += 1) {
      isolated = await supervisor.start({ key: manifest.key, version: manifest.version, releasePath: root, serverEntry: 'server.mjs' });
      const installed = new CompiledPluginRegistry([], [{ manifest, process: isolated }]);
      assert.equal(installed.applicationRegistrations().length, 0);
      assert.equal(installed.recordRegistrations().length, 1);
      assert.deepEqual(isolated.registration.runtime, manifest.runtime);
      await isolated.stop(); isolated = undefined;
    }
  } finally {
    await isolated?.stop(); await rm(root, { recursive: true, force: true });
  }
});
