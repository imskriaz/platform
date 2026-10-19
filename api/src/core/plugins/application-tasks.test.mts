import assert from 'node:assert/strict';
import test from 'node:test';
import { PluginApplicationTaskService, pluginTaskConfiguration } from './application-tasks.ts';
import { PluginTaskRetiredError, PluginTaskAuthorizationRevokedError } from './application-broker.ts';
import { parsePluginManifest } from '@platform/extensions';
import { CompiledPluginRegistry } from './registry.ts';
import type { IsolatedPluginProcess } from './supervisor.ts';
import type { BackgroundTask } from '../tasks/types.ts';
import { TaskQueueFullError } from '../tasks/repository.ts';
import { RoleCapabilityRegistry } from '../roles/registry.ts';
import { applicationManifest as manifest, applicationDatabase } from './application-test-fixture.mts';
import type { PluginTransactionRunner } from './types.ts';

function fixture(customManifest = manifest) {
  const db = applicationDatabase(); let invocations = 0;
  let beforeHost:()=>void=()=>{},afterHost:()=>void=()=>{};
  const taskKeys: string[] = [], workerContexts: boolean[] = [];
  const runTransaction: PluginTransactionRunner = async (context, operation) => {
    workerContexts.push(context.taskWorker === true);
    return db.runTransaction(context, operation);
  };
  const process: IsolatedPluginProcess = { registration: { protocolVersion: 2, key: customManifest.key, version: customManifest.version,
    notificationDrivers: [], managedConnections: [], contractDescriptors: [], application: customManifest.application, runtime: customManifest.runtime },
    ping: async () => undefined, stop: async () => undefined,
    invoke: async (input) => {
      invocations += 1;
      taskKeys.push((input.args[1] as { idempotencyKey: string }).idempotencyKey);
      beforeHost();
      const clock = await input.hostCall!('core.clock.read', {}, new AbortController().signal) as { now: string };
      afterHost();
      return { within_limit: true, checked_at: clock.now };
    },
  };
  let catalog = new CompiledPluginRegistry([], [{ manifest:customManifest, process }]);
  let permitted = true;
  const authorization = { allowed:async () => permitted };
  const service = new PluginApplicationTaskService(() => catalog, {}, runTransaction, () => [],authorization);
  return { db, service, taskKeys, workerContexts, invoked: () => invocations, revoke:()=>{permitted=false;},
    onHost:(before:()=>void,after:()=>void=()=>{})=>{beforeHost=before;afterHost=after;},
    retire: () => { catalog = new CompiledPluginRegistry([]); }, catalog };
}
function queued(payload: Record<string, unknown>): BackgroundTask {
  return { id: '1', taskType: 'plugins.dispatch', queueKey: 'server', payload, networkId: '1', siteId: '2',
    priority: 5, status: 'running', attemptCount: 1, maxAttempts: 3, availableAt: new Date(), createdAt: new Date(), updatedAt: new Date(),
    pluginAuthority: { origin: 'scheduled', ownerKey: 'text-analysis', version: manifest.version, generation: String(payload.generation), taskKey: 'text-analysis.verify' } };
}
test('installed capability declarations enter canonical role policy with no automatic grants', () => {
  const { catalog } = fixture();
  const roles = new RoleCapabilityRegistry(catalog.roleContributions());
  assert.deepEqual(roles.capability('text-analysis.analysis')?.actions.map(({ key }) => key), ['analyze']);
  assert.equal(roles.defaultAllowed('user', 'text-analysis.analysis', 'analyze'), false);
  assert.equal(roles.defaultAllowed('guest', 'text-analysis.analysis', 'analyze'), false);
});
test('bounded cron repeats/reboots deduplicate and dispatches through generation-fenced host services', async () => {
  const { db, service, invoked, catalog } = fixture();
  assert.equal(service.schedule().queueKey, 'server');
  assert.equal(await service.scheduleDue(60_000), 1);
  assert.equal(await service.scheduleDue(60_001), 0);
  const restarted = new PluginApplicationTaskService(() => catalog, {}, db.runTransaction);
  assert.equal(await restarted.scheduleDue(60_001), 0);
  const definition = service.definitions().find(({ taskType }) => taskType === 'plugins.dispatch')!;
  await definition.handle(queued(db.jobs()[0]!.payload), new AbortController().signal);
  assert.equal(invoked(), 1);
  assert.equal(await restarted.scheduleDue(120_000), 1);
  assert.equal(db.jobs().length, 2);
});
test('disabled, removed and stale queued generations fail terminally before invoking worker code', async () => {
  for (const condition of ['disabled', 'removed', 'stale', 'unregistered'] as const) {
    const { db, service, invoked, retire } = fixture();
    await service.scheduleDue(60_000);
    if (condition === 'disabled') db.options.enabled = false;
    if (condition === 'removed') db.options.generation = null;
    if (condition === 'stale') db.options.generation = '10';
    if (condition === 'unregistered') retire();
    const definition = service.definitions().find(({ taskType }) => taskType === 'plugins.dispatch')!;
    await assert.rejects(() => definition.handle(queued(db.jobs()[0]!.payload), new AbortController().signal),
      (error: unknown) => error instanceof PluginTaskRetiredError && error.retryable === false);
    assert.equal(invoked(), 0);
  }
});
test('scheduler queue/dependency failure preserves retry position, and cancellation creates no new work', async () => {
  const { db, service } = fixture();
  db.options.queueFull = true;
  await assert.rejects(() => service.scheduleDue(60_000), TaskQueueFullError); assert.equal(db.jobs().length, 0);
  db.options.queueFull = false; db.options.failStorage = true;
  await assert.rejects(() => service.scheduleDue(60_000), /storage unavailable/u);
  db.options.failStorage = false;
  const controller = new AbortController(); controller.abort(new Error('cancelled'));
  await assert.rejects(() => service.scheduleDue(60_000, controller.signal), /cancelled/u);
  assert.equal(await service.scheduleDue(60_000), 1);
});
test('scheduler resource configuration rejects malformed and excessive bounds', () => {
  for (const env of [{ PLUGIN_TASK_PULSE_MS: '0' }, { PLUGIN_TASK_OWNERS_PER_PULSE: '17' }, { PLUGIN_TASK_SITES_PER_PAGE: '101' },
    { PLUGIN_TASK_ENQUEUES_PER_PULSE: '257' }, { PLUGIN_TASK_PULSE_MS: '1.5' }]) assert.throws(() => pluginTaskConfiguration(env), /invalid/u);
});

test('dispatch retries preserve the canonical task key and trusted worker authority is confined to actual dispatch', async () => {
  const { db, service, taskKeys, workerContexts } = fixture();
  await service.scheduleDue(60_000);
  assert.ok(workerContexts.length > 0);
  assert.equal(workerContexts.every(Boolean), true); // Cursor access and queue admission require worker RLS, not Plugin data grants.
  workerContexts.length = 0;
  const definition = service.definitions().find(({ taskType }) => taskType === 'plugins.dispatch')!;
  const original = { ...queued(db.jobs()[0]!.payload), deduplicationKey: 'plugin:canonical-task' };
  await definition.handle(original, new AbortController().signal);
  await definition.handle({ ...original, attemptCount: 2, leaseToken: 'new-lease' }, new AbortController().signal);
  assert.deepEqual(taskKeys, ['plugin:canonical-task', 'plugin:canonical-task']);
  assert.ok(workerContexts.length > 0); assert.equal(workerContexts.every(Boolean), true);
  for (const invalid of [
    { ...original, payload: { ...original.payload, generation: '9\n' } },
    { ...original, deduplicationKey: 'key\n' },
    { ...original, deduplicationKey: 'x'.repeat(193) },
  ]) await assert.rejects(definition.handle(invalid, new AbortController().signal), PluginTaskRetiredError);
  assert.equal(taskKeys.length, 2);
  const aborted = new AbortController(); aborted.abort(new Error('cancelled'));
  await assert.rejects(definition.handle(original, aborted.signal), /cancelled/u);
  assert.equal(taskKeys.length, 2);
});

test('queued requesters lose authority on current identity or permission revocation, including duplicate retry', async()=>{
  for(const reason of ['identity','permission'] as const){
    const {db,service,invoked,revoke}=fixture();
    await service.scheduleDue(60_000);
    const original=queued(db.jobs()[0]!.payload);
    const requester:BackgroundTask={...original,pluginAuthority:{...original.pluginAuthority!,origin:'requester',requesterUserId:'3'}};
    const handle=service.definitions().find(({taskType})=>taskType==='plugins.dispatch')!.handle;
    await handle(requester,new AbortController().signal); assert.equal(invoked(),1);
    if(reason==='identity')db.options.requesterActive=false;else revoke();
    await assert.rejects(handle({...requester,attemptCount:2},new AbortController().signal),PluginTaskAuthorizationRevokedError);
    assert.equal(invoked(),1);
    await assert.rejects(handle({...requester,pluginAuthority:{...requester.pluginAuthority!,requesterUserId:undefined}},new AbortController().signal),PluginTaskRetiredError);
  }
});

test('scheduler partial Site progress and completed Site fairness survive reboot within the per-task budget', async()=>{
  const task=manifest.runtime!.tasks[0]!;
  const source={...manifest,runtime:{...manifest.runtime!,tasks:Array.from({length:15},(_,index)=>({...task,key:`text-analysis.task-${index}`}))}};
  const many=parsePluginManifest(source);
  const {db,service,catalog}=fixture(many); db.options.siteIds=['2','3'];
  const env={PLUGIN_TASK_ENQUEUES_PER_PULSE:'16'};
  const first=new PluginApplicationTaskService(()=>catalog,env,db.runTransaction);
  assert.equal(await first.scheduleDue(60_000),16);
  assert.equal(db.cursors().get('text-analysis:1:3')?.index,1);
  const restarted=new PluginApplicationTaskService(()=>catalog,env,db.runTransaction);
  assert.equal(await restarted.scheduleDue(60_000),14);
  assert.equal(db.jobs().length,30);
  assert.equal(db.cursors().get('text-analysis:1:3')?.index,0);
  assert.equal(await service.scheduleDue(60_000),0);
});

test('mid-Site enqueue failure rolls back both queue effects and durable cursor before retry',async()=>{
  const task=manifest.runtime!.tasks[0]!;
  const many=parsePluginManifest({...manifest,runtime:{...manifest.runtime!,tasks:[task,{...task,key:'text-analysis.second'}]}});
  const {db,service}=fixture(many); db.options.failEnqueueAt=2;
  await assert.rejects(service.scheduleDue(60_000),/enqueue storage failure/u);
  assert.equal(db.jobs().length,0); assert.equal(db.cursors().size,0);
  db.options.failEnqueueAt=0;
  assert.equal(await service.scheduleDue(60_000),2); assert.equal(db.cursors().get('text-analysis:1:2')?.index,0);
});

test('requester revocation between dispatch admission, host effects and completion is rechecked',async()=>{
  for(const phase of ['before-effect','after-effect'] as const){
    const {db,service,onHost,invoked}=fixture();
    await service.scheduleDue(60_000);
    const original=queued(db.jobs()[0]!.payload);
    const requester:BackgroundTask={...original,pluginAuthority:{...original.pluginAuthority!,origin:'requester',requesterUserId:'3'}};
    const revoke=()=>{db.options.requesterActive=false;};
    onHost(phase==='before-effect'?revoke:()=>{},phase==='after-effect'?revoke:()=>{});
    const handle=service.definitions().find(({taskType})=>taskType==='plugins.dispatch')!.handle;
    await assert.rejects(handle(requester,new AbortController().signal),PluginTaskAuthorizationRevokedError);
    assert.equal(invoked(),1);
  }
});

test('catalog retirement during invocation prevents further host effects and successful completion',async()=>{
  for(const phase of ['before-effect','after-effect'] as const){
    const {db,service,onHost,retire}=fixture(); await service.scheduleDue(60_000);
    onHost(phase==='before-effect'?retire:()=>{},phase==='after-effect'?retire:()=>{});
    const handle=service.definitions().find(({taskType})=>taskType==='plugins.dispatch')!.handle;
    await assert.rejects(handle(queued(db.jobs()[0]!.payload),new AbortController().signal),PluginTaskRetiredError);
  }
});

test('partial scheduler progress resets at activation change rather than skipping reordered release work',async()=>{
  const task=manifest.runtime!.tasks[0]!;
  const many=parsePluginManifest({...manifest,runtime:{...manifest.runtime!,tasks:Array.from({length:15},(_,index)=>({...task,key:`text-analysis.task-${index}`}))}});
  const {db,catalog}=fixture(many);db.options.siteIds=['2','3'];
  const environment={PLUGIN_TASK_ENQUEUES_PER_PULSE:'16'};
  await new PluginApplicationTaskService(()=>catalog,environment,db.runTransaction).scheduleDue(60_000);
  assert.equal(db.cursors().get('text-analysis:1:3')?.index,1);
  db.options.generation='10';
  await new PluginApplicationTaskService(()=>catalog,environment,db.runTransaction).scheduleDue(60_000);
  assert.equal(db.jobs().filter(({site,payload})=>site==='3'&&payload.generation==='10').length,15);
  assert.equal(db.cursors().get('text-analysis:1:3')?.generation,'10');
});

test('mid-Site retirement rolls back accepted work, visits later Sites and recovers from task zero after reboot', async () => {
  const task = manifest.runtime!.tasks[0]!;
  const many = parsePluginManifest({ ...manifest, runtime: { ...manifest.runtime!, tasks: [task, { ...task, key: 'text-analysis.second' }] } });
  const { db, service, catalog, invoked } = fixture(many);
  db.options.siteIds = ['2', '3'];
  db.options.retireEnqueueAt = 2;
  assert.equal(await service.scheduleDue(60_000), 2);
  assert.deepEqual(db.jobs().map(job => job.site), ['3', '3'], 'The first Site must retain none of its accepted work.');
  const skipped = db.cursors().get('text-analysis:1:2');
  assert.deepEqual([skipped?.index, skipped?.version, skipped?.generation], [0, null, null]);
  assert.equal(db.enqueueAttempts(), 4);
  db.options.retireEnqueueAt = 0;
  db.options.disabledSiteIds = [];
  const rebooted = new PluginApplicationTaskService(() => catalog, {}, db.runTransaction);
  assert.equal(await rebooted.scheduleDue(60_000), 2);
  assert.deepEqual(db.jobs().filter(job => job.site === '2').map(job => job.payload.taskKey), [task.key, 'text-analysis.second']);
  assert.equal(db.jobs().length, 4, 'The later Site must remain deduplicated in the same schedule bucket.');
  assert.equal(invoked(), 0);
});

test('catalog retirement before Site commit rolls back effects and leaves no stale skip cursor', async () => {
  const task = manifest.runtime!.tasks[0]!;
  const many = parsePluginManifest({ ...manifest, runtime: { ...manifest.runtime!, tasks: [task, { ...task, key: 'text-analysis.second' }] } });
  const { db, catalog, invoked } = fixture(many);
  db.options.siteIds = ['2', '3'];
  let current = catalog;
  const visited: string[] = [];
  const transaction: PluginTransactionRunner = (context, operation) => db.runTransaction(context, async client => {
    if (context.siteId) visited.push(context.siteId);
    const result = await operation(client);
    if (context.siteId === '2') current = new CompiledPluginRegistry([]);
    return result;
  });
  const service = new PluginApplicationTaskService(() => current, {}, transaction);
  assert.equal(await service.scheduleDue(60_000), 0);
  assert.equal(db.enqueueAttempts(), 2, 'Retirement must be detected after real staged effects.');
  assert.equal(db.jobs().length, 0);
  assert.equal(db.cursors().size, 0);
  assert.deepEqual(visited, ['2'], 'A retired owner must stop before visiting later Sites.');
  assert.equal(await service.scheduleDue(60_001), 0);
  const rebooted = new PluginApplicationTaskService(() => catalog, {}, db.runTransaction);
  assert.equal(await rebooted.scheduleDue(60_000), 4);
  assert.equal(db.jobs().length, 4);
  assert.equal(invoked(), 0);
});
