import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import { validatePluginValues, validPluginActivationGeneration, PLUGIN_BOUNDED_HOST_SERVICES, type PluginBoundedHostService, type LanguageManifest } from '@platform/extensions';
import {PluginBoundedHostServices,boundedHostInput} from './application-host-services.ts';
import {lockPluginHostMessageLanguages} from './application-host-messages.ts';
import { withTransaction } from '../../database/pool.ts';
import type { AdminRequestContext } from '../admin-control/types.ts';
import { TaskRepository } from '../tasks/repository.ts';
import { taskResourceConfiguration, taskWorkerConfiguration } from '../tasks/configuration.ts';
import type { PluginActivationRepository } from './activation.ts';
import type { PluginManifest, PluginTransactionRunner } from './types.ts';
import { PluginApplicationUnavailableError, PluginApplicationConflictError, readPluginApplicationSettings, siteScope } from './application-settings.ts';
import { isDeepStrictEqual } from 'node:util';
import type { RoleAuthorizationService } from '../roles/service.ts';
import { lockPrimaryLocaleAvailability, lockPrimaryLocaleSite } from '../languages/primary-locale.ts';
import { PluginRecordRepository, pluginRecordInput, type PluginRecordOperation } from './application-persistence.ts';
import { PluginApplicationForbiddenError } from './application-settings.ts';
import type { PluginRecordDescriptor } from '@platform/api-client';
import { lockActiveSite } from '../tenancy/active-site-lock.ts';
import { pluginSupervisorResourceConfiguration } from './supervisor-configuration.ts';
import { pluginOperationCommandPolicy } from '@platform/api-client/plugin-operation-command';
import type { PluginOperationEvidence, PluginOperationReceipt } from './operation-command-ledger.ts';
import { pluginOperationEffectIdentity } from './application-command-identity.ts';
import { admitPluginOperation, type PluginOperationAdmission } from './operation-admission.ts';

export const PLUGIN_DISPATCH_TASK = 'plugins.dispatch';
export class PluginTaskRetiredError extends Error {
  readonly code = 'plugin_generation_retired';
  readonly retryable = false;
}
export class PluginTaskAuthorizationRevokedError extends Error {
  readonly code = 'plugin_task_authorization_revoked';
  readonly retryable = false;
}

/** Invocation identity is supplied by the host. Downloaded code may supply
 * only exact bounded service inputs; SQL, actor and tenant are never inputs. */
export class PluginApplicationBroker {
  readonly activation: PluginActivationRepository;
  readonly runTransaction: PluginTransactionRunner;
  readonly environment: NodeJS.ProcessEnv;
  readonly recordRepository: PluginRecordRepository;
  readonly hostServices:PluginBoundedHostServices;
  readonly dependencies: Readonly<{ authorization?: Pick<RoleAuthorizationService, 'allowed'>; languageManifests?: () => readonly LanguageManifest[];hostServices?:PluginBoundedHostServices }>;
  constructor(activation: PluginActivationRepository, runTransaction: PluginTransactionRunner = withTransaction,
    environment: NodeJS.ProcessEnv = process.env,
    dependencies: Readonly<{ authorization?: Pick<RoleAuthorizationService, 'allowed'>; languageManifests?: () => readonly LanguageManifest[];hostServices?:PluginBoundedHostServices }> = {}) {
    this.activation = activation; this.runTransaction = runTransaction; this.environment = environment;
    this.dependencies = dependencies; this.recordRepository = new PluginRecordRepository(environment);
    this.hostServices=dependencies.hostServices??new PluginBoundedHostServices();
  }
  async capture(manifest: PluginManifest, context: AdminRequestContext, signal?: AbortSignal, expectedGeneration?: string): Promise<string> {
    signal?.throwIfAborted();
    const generation = await this.runTransaction({ ...context.transactionContext, networkId: context.tenant.network_id,
      siteId: context.tenant.site_id, userId: context.actor.userId || undefined,
      platformAdmin: context.actor.platformAdmin, siteAdmin: true, ...(signal ? { signal } : {}) }, async (client) => {
      const generation = await this.fence(client, manifest, context, expectedGeneration);
      signal?.throwIfAborted();
      return generation;
    });
    signal?.throwIfAborted();
    return generation;
  }
  async call(manifest: PluginManifest, context: AdminRequestContext, service: string, input: unknown, signal?: AbortSignal, expectedGeneration?: string, invocationKey?: string, taskKey?: string): Promise<unknown> {
    try {
      return await this.runTransaction({ ...context.transactionContext, networkId: context.tenant.network_id, siteId: context.tenant.site_id,
        userId: context.actor.userId || undefined, platformAdmin: context.actor.platformAdmin,
        siteAdmin: service.startsWith('plugin.records.') || PLUGIN_BOUNDED_HOST_SERVICES.includes(service as PluginBoundedHostService) ? context.transactionContext?.siteAdmin : true,
        taskProducer: service === 'plugin.tasks.enqueue', notificationDelivery: service === 'plugin.notifications.enqueue', ...(signal ? { signal } : {}) },
        (client) => this.callInTransaction(client, manifest, context, service, input, signal, expectedGeneration, invocationKey, taskKey));
    } catch (error) {
      if (PLUGIN_BOUNDED_HOST_SERVICES.includes(service as PluginBoundedHostService) && service.startsWith('plugin.cache.')) this.hostServices.cache.removeOwner(manifest.key);
      throw error;
    }
  }

  async callInTransaction(client: PoolClient, manifest: PluginManifest, context: AdminRequestContext, service: string, input: unknown,
    signal?: AbortSignal, expectedGeneration?: string, invocationKey?: string, taskKey?: string,
    cacheCall?: (service: PluginBoundedHostService, input: ReturnType<typeof boundedHostInput>) => unknown): Promise<unknown> {
    signal?.throwIfAborted();
    if (!manifest.runtime?.services.includes(service as typeof manifest.runtime.services[number])) throw new PluginApplicationUnavailableError();
    if (!input || typeof input !== 'object' || Array.isArray(input)) throw new TypeError('The host service input is invalid.');
    const value = input as Record<string, unknown>;
    const enqueue = service === 'plugin.tasks.enqueue';
    const records = service.startsWith('plugin.records.');
    const bounded=PLUGIN_BOUNDED_HOST_SERVICES.includes(service as PluginBoundedHostService);
    const boundedInput=bounded?boundedHostInput(service as PluginBoundedHostService,input):undefined;
    const recordInput = records ? pluginRecordInput(service as PluginRecordOperation, input, invocationKey) : undefined;
    if (!records && !bounded && Object.keys(value).some((key) => !(enqueue ? ['key', 'payload', 'deduplicationKey', 'delayMs'] : []).includes(key))) throw new TypeError('The host service input is invalid.');
    const result = await (async () => {
      // Acquire policy/requester fences before Site/hierarchy row locks, matching
      // policy writer ordering and pinning authorization through commit.
      if (taskKey) context = await this.authorizeTask(client, manifest, context, taskKey);
      if(bounded){
        const permission=manifest.runtime!.hostPermissions?.find(({service:declared})=>declared===service);
        if(!permission)throw new PluginApplicationForbiddenError();
        if(context.actor.userId)context=await this.authorizeRequester(client,context,permission.capabilityKey,permission.action);
        else{
          const task=manifest.runtime!.tasks.find(({key})=>key===taskKey);
          if(!taskKey||service==='plugin.notifications.enqueue'||!task?.origins.includes('scheduled')||!context.transactionContext?.taskWorker
            ||task.capabilityKey!==permission.capabilityKey||task.action!==permission.action)throw new PluginApplicationForbiddenError();
        }
        if(service.startsWith('plugin.media.')&&context.actor.userId&&!(await this.dependencies.authorization?.allowed(context.actor,siteScope(context),'core.assets','view',context.transactionContext,client)))throw new PluginApplicationForbiddenError();
      }
      if (enqueue && context.actor.userId && typeof value.key === 'string') {
        if (!manifest.runtime!.tasks.some(({key})=>key===value.key)) throw new PluginApplicationUnavailableError();
        context = await this.authorizeTask(client, manifest, context, value.key);
      }
      if(service==='plugin.notifications.enqueue')await lockPluginHostMessageLanguages(client,context);
      if (records) {
        await lockPrimaryLocaleAvailability(client, context.tenant.network_id);
        await lockPrimaryLocaleSite(client, context.tenant);
      }
      const generation = await this.fence(client, manifest, context, expectedGeneration);
      signal?.throwIfAborted();
      // Reset both flags on each shared-client call, matching standalone RLS
      // context without carrying a previous service's authority forward.
      await client.query("SELECT set_config('app.task_producer',$1,true),set_config('app.notification_delivery',$2,true)",
        [String(enqueue), String(service === 'plugin.notifications.enqueue')]);
      if(bounded){
        if(service.startsWith('plugin.cache.'))return cacheCall ? cacheCall(service as PluginBoundedHostService,boundedInput!) : this.hostServices.cacheCall(manifest,context,generation,service as PluginBoundedHostService,boundedInput!);
        return this.hostServices.call(client,manifest,context,generation,service as PluginBoundedHostService,boundedInput!,invocationKey);
      }
      if (records) {
        const table = this.recordRepository.table(manifest, recordInput!.tableKey);
        const permission = ['plugin.records.list', 'plugin.records.get'].includes(service) ? table.permissions.read : table.permissions.write;
        const declaration = taskKey ? manifest.runtime?.tasks.find(({ key }) => key === taskKey) : undefined;
        const trustedTask = Boolean(declaration?.origins.includes('scheduled') && context.transactionContext?.taskWorker === true
          && !context.actor.userId && table.scope === 'site' && declaration.capabilityKey === permission.capabilityKey && declaration.action === permission.action);
        if (!trustedTask && (!context.actor.userId || !(await this.dependencies.authorization?.allowed(context.actor, siteScope(context),
          permission.capabilityKey, permission.action, context.transactionContext, client)))) throw new PluginApplicationForbiddenError();
        const result = await this.recordRepository.execute(client, manifest, context, service as PluginRecordOperation, recordInput!,
          this.dependencies.languageManifests?.() ?? [], signal);
        signal?.throwIfAborted();
        return result;
      }
      if (service === 'core.clock.read') return { now: new Date().toISOString() };
      if (service === 'plugin.settings.read') {
        if (!manifest.application) throw new PluginApplicationUnavailableError();
        return readPluginApplicationSettings(client, manifest, context);
      }
      if (!enqueue || typeof value.key !== 'string' || typeof value.deduplicationKey !== 'string'
        || !/^[A-Za-z0-9][A-Za-z0-9._:-]{0,127}$/u.test(value.deduplicationKey)
        || (value.delayMs !== undefined && (!Number.isSafeInteger(value.delayMs) || Number(value.delayMs) < 0 || Number(value.delayMs) > 86_400_000))) throw new TypeError('The host service input is invalid.');
      const task = manifest.runtime!.tasks.find(({ key }) => key === value.key);
      if (!task) throw new PluginApplicationUnavailableError();
      const origin = context.actor.userId ? 'requester' : context.transactionContext?.taskScheduler ? 'scheduled' : undefined;
      if (!origin || !task.origins.includes(origin)) throw new PluginApplicationForbiddenError();
      const payload = validatePluginValues(task.input, value.payload);
      const identity = createHash('sha256').update(JSON.stringify([manifest.key, generation, context.tenant.network_id, context.tenant.site_id, task.key, origin, context.actor.userId || null, value.deduplicationKey])).digest('hex');
      const envelope = { pluginKey: manifest.key, version: manifest.version, generation, taskKey: task.key, input: payload };
      // The owner installation fence protects lifecycle changes. This narrower
      // identity fence also serializes lookup plus enqueue so a concurrent
      // equal-key request cannot both observe absence and rely on a swallowed
      // unique-key conflict without comparing the winning envelope.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`plugin-task-dedup:${identity}`]);
      signal?.throwIfAborted();
      const existing = await client.query<{ payload: unknown }>('SELECT payload FROM background_tasks WHERE deduplication_key = $1 LIMIT 1', [`plugin:${identity}`]);
      if (existing.rows[0]) {
        if (!isDeepStrictEqual(existing.rows[0].payload, envelope)) throw new PluginApplicationConflictError();
        return { accepted: false };
      }
      const repository = new TaskRepository(taskResourceConfiguration(this.environment), { write: (_context, operation) => operation(client) });
      signal?.throwIfAborted();
      const taskId = await repository.enqueue({ taskType: PLUGIN_DISPATCH_TASK, queueKey: taskWorkerConfiguration(this.environment).queueKey,
        networkId: context.tenant.network_id, siteId: context.tenant.site_id, maxAttempts: task.maxAttempts,
        availableAt: new Date(Date.now() + Number(value.delayMs ?? 0)), deduplicationKey: `plugin:${identity}`,
        payload: envelope, pluginAuthority: { origin, ownerKey: manifest.key, version: manifest.version, generation, taskKey: task.key, ...(origin === 'requester' ? { requesterUserId: context.actor.userId } : {}) } });
      signal?.throwIfAborted();
      return { accepted: taskId !== null };
    })();
    try{signal?.throwIfAborted();context.transactionContext?.assertActive?.();}
    catch(error){if(bounded&&service.startsWith('plugin.cache.'))this.hostServices.cache.removeOwner(manifest.key);throw error;}
    return result;
  }
  /** Runs an interactive Plugin operation and all host effects in one database
   * transaction. Host calls are serialized because one PoolClient is the
   * operation's authoritative transaction boundary. */
  async invokeOperation<T>(manifest: PluginManifest, context: AdminRequestContext, expectedGeneration: string,
    invocationKey: string, signal: AbortSignal | undefined,
    invoke: (hostCall: (service: string, input: unknown, hostSignal: AbortSignal) => Promise<unknown>, client: PoolClient, current: AdminRequestContext,
      lifetime: Pick<PluginOperationAdmission, 'signal' | 'deadlineAt'>) => Promise<T>,
    settle?: (client: PoolClient, value: T, evidence: PluginOperationEvidence) => Promise<T>): Promise<T> {
    const limits = pluginSupervisorResourceConfiguration(this.environment);
    context.transactionContext?.assertActive?.();
    const requestSignals = [signal, context.transactionContext?.signal].filter((value): value is AbortSignal => value !== undefined);
    const admission = admitPluginOperation(this.environment, requestSignals.length ? AbortSignal.any(requestSignals) : undefined);
    const assertRequestActive = context.transactionContext?.assertActive;
    signal = admission.signal;
    context = { ...context, transactionContext: { ...context.transactionContext, signal,
      assertActive: () => { assertRequestActive?.(); admission.assertActive(); } } };
    let cache: ReturnType<PluginBoundedHostServices['beginCacheTransaction']> | undefined;
    try {
      const committed = await this.runTransaction({ ...context.transactionContext, networkId: context.tenant.network_id, siteId: context.tenant.site_id,
        userId: context.actor.userId || undefined, platformAdmin: context.actor.platformAdmin, siteAdmin: false,
        ...(signal ? { signal } : {}) }, async (client) => {
        signal?.throwIfAborted();
        // Policy/requester, Language hierarchy, then installation/Site is the
        // writer-compatible order. Later host calls reacquire these held locks.
        if (!context.actor.userId) throw new PluginApplicationForbiddenError();
        context = await this.currentRequester(client, context);
        admission.assertActive();
        if (manifest.runtime?.services.some((service) => service.startsWith('plugin.records.') || service === 'plugin.notifications.enqueue')) {
          await lockPrimaryLocaleAvailability(client, context.tenant.network_id);
          admission.assertActive();
          await lockPrimaryLocaleSite(client, context.tenant);
          admission.assertActive();
        }
        const generation = await this.fence(client, manifest, context, expectedGeneration);
        admission.assertActive();
        cache = this.hostServices.beginCacheTransaction(manifest, context, generation);
        const capabilities = new Map<string, PluginOperationEvidence['capabilities'][number]>();
        const records = new Map<string, PluginOperationEvidence['records'][number]>();
        let serial: Promise<unknown> = Promise.resolve();
        let accepting = true;
        let calls = 0;
        let failed = false;
        let failure: unknown;
        const fail = (error: unknown) => {
          if (!failed) { failed = true; failure = error; }
        };
        const hostCall = (service: string, input: unknown, hostSignal: AbortSignal) => {
          if (!accepting || failed || ++calls > limits.maxHostCallsPerInvocation) {
            const error = new PluginApplicationUnavailableError();
            fail(error);
            return Promise.reject(error);
          }
          const ordinal = calls;
          const result = serial.then(async () => {
            if (failed) throw failure;
            const combined = signal ? AbortSignal.any([signal, hostSignal]) : hostSignal;
            context.transactionContext?.assertActive?.();
            combined.throwIfAborted();
            const value = await this.callInTransaction(client, manifest, context, service, input,
              combined, generation, service === 'plugin.records.create' ? pluginOperationEffectIdentity(invocationKey, ordinal) : invocationKey,
              undefined, (service, input) => cache!.call(service, input));
            const remember = (permission: PluginOperationEvidence['capabilities'][number] | undefined) => {
              if (!permission) throw new PluginApplicationForbiddenError();
              capabilities.set(JSON.stringify([permission.capabilityKey, permission.action]), { capabilityKey: permission.capabilityKey, action: permission.action });
              if (capabilities.size > pluginOperationCommandPolicy.maximumCapabilities) throw new PluginApplicationConflictError();
            };
            const body = input as Record<string, unknown>;
            if (PLUGIN_BOUNDED_HOST_SERVICES.includes(service as PluginBoundedHostService)) {
              remember(manifest.runtime?.hostPermissions?.find((permission) => permission.service === service));
              if (service.startsWith('plugin.media.')) remember({ capabilityKey: 'core.assets', action: 'view' });
            }
            if (service === 'plugin.tasks.enqueue') remember(manifest.runtime?.tasks.find(({ key }) => key === body.key));
            if (service.startsWith('plugin.records.')) {
              const tableKey = body.tableKey as string;
              const table = this.recordRepository.table(manifest, tableKey);
              remember(['plugin.records.list', 'plugin.records.get'].includes(service) ? table.permissions.read : table.permissions.write);
              const ids = new Set<string>();
              if (typeof body.id === 'string') ids.add(body.id);
              if (value && typeof value === 'object') {
                const result = value as { id?: unknown; items?: unknown };
                if (typeof result.id === 'string') ids.add(result.id);
                if (Array.isArray(result.items)) for (const item of result.items) {
                  if (item && typeof item === 'object' && typeof item.id === 'string') ids.add(item.id);
                }
              }
              for (const id of ids) {
                const witness = await this.recordRepository.witness(client, manifest, context, tableKey, id);
                records.set(JSON.stringify([tableKey, id]), witness);
                if (records.size > pluginOperationCommandPolicy.maximumRecordWitnesses) throw new PluginApplicationConflictError();
              }
            }
            return value;
          });
          serial = result.then(() => undefined, fail);
          return result;
        };
        let result: T;
        try { result = await invoke(hostCall, client, context, admission); }
        catch (error) { fail(error); throw error; }
        finally {
          accepting = false;
          // Even when invoke fails while a host call is running, finish draining
          // before rollback/releasing the PoolClient. Never start queued effects
          // after the first failure.
          await serial;
        }
        if (failed) throw failure;
        admission.assertActive();
        for (const [identity, reference] of records) {
          records.set(identity, await this.recordRepository.witness(client, manifest, context, reference.tableKey, reference.id));
          admission.assertActive();
        }
        const settled = settle ? await settle(client, result, { capabilities: [...capabilities.values()], records: [...records.values()] }) : result;
        if (failed) throw failure;
        signal?.throwIfAborted();
        context.transactionContext?.assertActive?.();
        return settled;
      });
      try { cache?.commit(); } catch { this.hostServices.cache.removeOwner(manifest.key); }
      admission.assertActive();
      return committed;
    } catch (error) {
      // Derived entries are disposable; no value from a rolled-back operation
      // may survive as a cached success.
      cache?.abort();
      this.hostServices.cache.removeOwner(manifest.key);
      throw error;
    } finally { admission.release(); }
  }
  async authorizeOperation(client: PoolClient, manifest: PluginManifest, context: AdminRequestContext, operationKey: string): Promise<void> {
    const permission = manifest.runtime?.operationPermissions.find((permission) => permission.operationKey === operationKey);
    if (!context.actor.userId || !manifest.application?.operations.some(({ key }) => key === operationKey) || !permission) throw new PluginApplicationForbiddenError();
    for (const required of [{ capabilityKey: 'core.plugins', action: 'view' }, permission]) {
      if (!(await this.dependencies.authorization?.allowed(context.actor, siteScope(context), required.capabilityKey,
        required.action, context.transactionContext, client))) throw new PluginApplicationForbiddenError();
    }
  }
  async validateOperationReceipt(client: PoolClient, manifest: PluginManifest, context: AdminRequestContext, receipt: PluginOperationReceipt): Promise<void> {
    if (receipt.capabilities.length > pluginOperationCommandPolicy.maximumCapabilities || receipt.records.length > pluginOperationCommandPolicy.maximumRecordWitnesses) throw new PluginApplicationConflictError();
    for (const permission of receipt.capabilities) {
      if (!(await this.dependencies.authorization?.allowed(context.actor, siteScope(context), permission.capabilityKey,
        permission.action, context.transactionContext, client))) throw new PluginApplicationForbiddenError();
    }
    for (const expected of receipt.records) {
      const current = await this.recordRepository.witness(client, manifest, context, expected.tableKey, expected.id);
      if (!isDeepStrictEqual(current, expected)) throw new PluginApplicationConflictError('Operation result changed');
    }
  }
  async recordDescriptor(manifest: PluginManifest, context: AdminRequestContext, tableKey: string, signal?: AbortSignal): Promise<PluginRecordDescriptor> {
    signal?.throwIfAborted();
    const table = this.recordRepository.table(manifest, tableKey);
    if (!manifest.runtime?.services.includes('plugin.records.list')) throw new PluginApplicationUnavailableError();
    const result = await this.runTransaction({ ...context.transactionContext, networkId: context.tenant.network_id, siteId: context.tenant.site_id,
      userId: context.actor.userId || undefined, platformAdmin: context.actor.platformAdmin,
      ...(signal ? { signal } : {}) }, async (client) => {
      const generation = await this.fence(client, manifest, context);
      if (table.scope === 'user' && !context.actor.userId || !(await this.dependencies.authorization?.allowed(context.actor,
        siteScope(context), table.permissions.read.capabilityKey, table.permissions.read.action, context.transactionContext, client))) {
        throw new PluginApplicationForbiddenError();
      }
      signal?.throwIfAborted();
      return { plugin_key: manifest.key, table_key: table.key, version: manifest.version, activation_generation: generation };
    });
    signal?.throwIfAborted(); return result;
  }
  async fence(client: PoolClient, manifest: PluginManifest, context: AdminRequestContext, expectedGeneration?: string): Promise<string> {
    if (!context.tenant.network_id || !context.tenant.site_id) throw new PluginTaskRetiredError();
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`plugin-installation:${manifest.key}`]);
    const generation = (await client.query<{ generation: string | null }>('SELECT plugin_application_generation($1, $2) AS generation', [manifest.key, manifest.version])).rows[0]?.generation;
    if (!validPluginActivationGeneration(generation) || (expectedGeneration !== undefined && expectedGeneration !== generation)
      || !(await this.activation.enabled(siteScope(context), manifest, client))) throw new PluginTaskRetiredError();
    if (!(await lockActiveSite(client, context.tenant, context.transactionContext?.signal))) throw new PluginTaskRetiredError();
    return generation;
  }
  async authorizeTask(client: PoolClient, manifest: PluginManifest, context: AdminRequestContext, taskKey: string): Promise<AdminRequestContext> {
    const definition = manifest.runtime?.tasks.find(({ key }) => key === taskKey);
    const origin = context.actor.userId ? 'requester' : 'scheduled';
    if (!definition?.origins.includes(origin)) throw new PluginTaskAuthorizationRevokedError();
    if (origin === 'scheduled') {
      if (!context.transactionContext?.taskWorker && !context.transactionContext?.taskScheduler) throw new PluginTaskAuthorizationRevokedError();
      return context;
    }
    return this.authorizeRequester(client,context,definition.capabilityKey,definition.action);
  }
  async authorizeRequester(client:PoolClient,context:AdminRequestContext,capabilityKey:string,action:string):Promise<AdminRequestContext>{
    const current = await this.currentRequester(client, context);
    if (!(await this.dependencies.authorization?.allowed(current.actor, siteScope(current), capabilityKey, action, current.transactionContext, client))) throw new PluginTaskAuthorizationRevokedError();
    return current;
  }
  private async currentRequester(client: PoolClient, context: AdminRequestContext): Promise<AdminRequestContext> {
    const principal = (await client.query<{ platform_admin: boolean; network_admin: boolean }>(
      'SELECT * FROM lock_current_requester($1::BIGINT,$2::BIGINT,$3::BIGINT)',
      [context.actor.userId, context.tenant.network_id, context.tenant.site_id])).rows;
    if (principal.length !== 1 || typeof principal[0]?.platform_admin !== 'boolean' || typeof principal[0]?.network_admin !== 'boolean') throw new PluginTaskAuthorizationRevokedError();
    const current = { ...context, actor: { userId: context.actor.userId, networkId: context.tenant.network_id,
      platformAdmin: principal[0].platform_admin, networkAdmin: principal[0].network_admin },
      transactionContext: { ...context.transactionContext, platformAdmin: principal[0].platform_admin, networkAdmin: principal[0].network_admin, siteAdmin: false } };
    await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true),set_config('app.is_site_admin','false',true)",
      [String(current.actor.platformAdmin), String(current.actor.networkAdmin)]);
    return current;
  }
}
