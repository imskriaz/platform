import { randomUUID } from 'node:crypto';
import { isDeepStrictEqual } from 'node:util';
import { setTimeout as delay } from 'node:timers/promises';
import { performance } from 'node:perf_hooks';
import type { PoolClient } from 'pg';
import { ManagedChannelConnectionError, type ManagedChannelConnectionScope, type ManagedChannelConnectionStatus,
  type PluginCredentialBinding, type PluginCredentialVault, type NotificationTransactionRunner,
  type StartManagedChannelConnectionInput } from '@platform/notification-contracts';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { HostPluginCredentialVault } from '../extensions/plugin-credential-vault.ts';
import { PostgreSQLPluginActivationRepository } from '../plugins/activation.ts';
import type { CompiledPluginRegistry, MarketplacePluginRegistration } from '../plugins/registry.ts';
import { IsolatedPluginError } from '../plugins/supervisor.ts';
import { TaskRepository, TaskQueueFullError } from '../tasks/repository.ts';
import type { BackgroundTask, TaskHandlerDefinition } from '../tasks/types.ts';
import { taskResourceConfiguration } from '../tasks/configuration.ts';
import { normalizeManagedConnectionStatus } from './connection-status.ts';
import { CONNECTION_TASK_QUEUE, CONNECTION_TASK_TYPE, connectionTaskConfiguration } from './connection-task-configuration.ts';

type Attempt = { id: string; status: string; payload: Record<string, unknown>; requester: string | null;
  lease_token: string | null; version: string; generation: string; last_error_code?: string };
const unavailable = () => new ManagedChannelConnectionError('unavailable');

/** Durable socket lifetime uses the Task lease authority, never a release-wide heap. */
export class ManagedConnectionTaskService {
  readonly configuration;
  readonly tasks: TaskRepository;
  readonly catalog: () => CompiledPluginRegistry;
  readonly runTransaction: typeof withTransaction;
  readonly vaultFactory: (owner: string) => PluginCredentialVault;
  constructor(catalog: () => CompiledPluginRegistry, environment: NodeJS.ProcessEnv = process.env,
    runTransaction: typeof withTransaction = withTransaction,
    vaultFactory: (owner: string) => PluginCredentialVault = (owner) => new HostPluginCredentialVault(owner, environment)) {
    this.catalog = catalog;
    this.runTransaction = runTransaction;
    this.vaultFactory = vaultFactory;
    this.configuration = connectionTaskConfiguration(environment);
    this.tasks = new TaskRepository(taskResourceConfiguration(environment), { write: runTransaction });
  }

  async invoke(registration: MarketplacePluginRegistration, providerKey: string, scope: ManagedChannelConnectionScope,
    method: 'status' | 'disconnect', revision?: string): Promise<ManagedChannelConnectionStatus> {
    this.validateScope(scope);
    const cancelledAttemptId = method === 'disconnect' ? await this.cancel(registration, providerKey, scope) : undefined;
    const guarded: NotificationTransactionRunner = (_context, operation) => this.runTransaction(this.context(scope), async (client) => {
      await this.authorize(client, registration, scope);
      return operation(client);
    });
    const current = await guarded({}, (client) => this.authorize(client as PoolClient, registration, scope));
    const args = [{ channelId: scope.channelId, networkId: scope.networkId, platformAdmin: current.platformAdmin,
      networkAdmin: current.networkAdmin, ...(cancelledAttemptId ? { cancelledAttemptId } : {}) },
    ...(method === 'disconnect' ? [revision] : [])];
    return normalizeManagedConnectionStatus(await registration.process.invoke({ target: 'managedConnection', key: providerKey,
      method, args, deadlineAt: Date.now() + 10_000, signal: scope.signal, transactionRunner: guarded }));
  }

  async start(registration: MarketplacePluginRegistration, providerKey: string, scope: ManagedChannelConnectionScope,
    input: StartManagedChannelConnectionInput): Promise<ManagedChannelConnectionStatus> {
    this.validateScope(scope);
    input = connectionInput(input);
    if (!registration.process.registration.managedConnections.some((descriptor) => descriptor.providerKey === providerKey
      && descriptor.artifactKinds.includes(input.artifactKind))) throw new ManagedChannelConnectionError('invalid_request');
    const vault = this.vaultFactory(registration.manifest.key);
    let replay = false;
    const attempt = await this.runTransaction(this.context(scope, true), async (client) => {
      const { generation } = await this.authorize(client, registration, scope);
      await this.lockScope(client, registration.manifest.key, providerKey, scope);
      const existing = await this.latest(client, registration, providerKey, scope, true);
      if (existing && !['pending', 'running'].includes(existing.status)
        && existing.requester === scope.requesterUserId && existing.version === registration.manifest.version
        && existing.generation === generation && Number(existing.payload.deadlineAt) > Date.now()) {
        const original = JSON.parse(await vault.open(this.binding(scope, existing.payload, 'request'), String(existing.payload.requestCiphertext))) as unknown;
        if (isDeepStrictEqual(original, input)) {
          if (existing.status === 'failed' || existing.payload.cancelled === true) throw connectionFailure(existing.last_error_code);
          replay = true;
          return existing;
        }
      }
      if (existing && ['pending', 'running'].includes(existing.status)) {
        if (existing.requester !== scope.requesterUserId || existing.payload.cancelled === true
          || existing.version !== registration.manifest.version || existing.generation !== generation
          || Number(existing.payload.deadlineAt) <= Date.now()) throw new ManagedChannelConnectionError('connection_conflict');
        const original = JSON.parse(await vault.open(this.binding(scope, existing.payload, 'request'), String(existing.payload.requestCiphertext))) as unknown;
        if (!isDeepStrictEqual(original, input)) throw new ManagedChannelConnectionError('connection_conflict');
        replay = true;
        return existing;
      }
      const attemptId = randomUUID().replaceAll('-', '');
      const payload = { attemptId, providerKey, channelId: scope.channelId,
        deadlineAt: Date.now() + this.configuration.lifetimeMs, cancelled: false, physicalSettled: false,
        requestCiphertext: await vault.seal(this.binding(scope, { attemptId }, 'request'), JSON.stringify(input)) };
      const id = await this.tasks.enqueueInTransaction(client, {
        taskType: CONNECTION_TASK_TYPE, queueKey: CONNECTION_TASK_QUEUE, networkId: scope.networkId,
        maxAttempts: 1, deduplicationKey: `connection:${attemptId}`, payload,
        pluginAuthority: { origin: 'requester', ownerKey: registration.manifest.key, version: registration.manifest.version,
          generation, taskKey: `${registration.manifest.key}.connection`, requesterUserId: scope.requesterUserId },
      });
      if (!id) throw unavailable();
      return { id, status: 'pending', payload, requester: scope.requesterUserId!, lease_token: null,
        version: registration.manifest.version, generation };
    }).catch((error: unknown) => { if (error instanceof TaskQueueFullError) throw unavailable(); throw error; });
    return this.pollAttempt(registration, providerKey, scope, attempt, vault, replay);
  }

  async recover(registration: MarketplacePluginRegistration, providerKey: string,
    scope: ManagedChannelConnectionScope): Promise<ManagedChannelConnectionStatus> {
    this.validateScope(scope);
    const attempt = await this.runTransaction(this.context(scope), async (client) => {
      const auth = await this.authorize(client, registration, scope);
      const current = await this.latest(client, registration, providerKey, scope);
      this.assertRecovery(current, registration, scope, auth.generation);
      return current;
    });
    return this.pollAttempt(registration, providerKey, scope, attempt,
      this.vaultFactory(registration.manifest.key), true);
  }

  private assertRecovery(current: Attempt | undefined, registration: MarketplacePluginRegistration,
    scope: ManagedChannelConnectionScope, generation: string, original?: Attempt): asserts current is Attempt {
    scope.signal?.throwIfAborted();
    if (!current || current.requester !== scope.requesterUserId || current.payload.cancelled !== false
      || current.generation !== generation || current.version !== registration.manifest.version
      || !['pending', 'running', 'completed', 'failed'].includes(current.status)
      || !Number.isSafeInteger(current.payload.deadlineAt) || Number(current.payload.deadlineAt) <= Date.now()
      || typeof current.payload.attemptId !== 'string' || !/^[a-f0-9]{32}$/u.test(current.payload.attemptId)
      || (current.payload.channelId !== scope.channelId && current.payload.resultChannelId !== scope.channelId)
      || (original && (current.id !== original.id || current.payload.attemptId !== original.payload.attemptId
        || current.payload.channelId !== original.payload.channelId || current.payload.deadlineAt !== original.payload.deadlineAt))) throw unavailable();
    if (current.status === 'failed') throw connectionFailure(current.last_error_code);
  }

  private async pollAttempt(registration: MarketplacePluginRegistration, providerKey: string,
    scope: ManagedChannelConnectionScope, attempt: Attempt, vault: PluginCredentialVault,
    replay: boolean): Promise<ManagedChannelConnectionStatus> {
    const expires = performance.now() + this.configuration.artifactWaitMs;
    while (performance.now() < expires) {
      scope.signal?.throwIfAborted();
      const status = await this.runTransaction(this.context(scope), async (client) => {
        await this.authorize(client, registration, scope, attempt.generation);
        const current = await this.read(client, attempt.id, registration, scope);
        this.assertRecovery(current, registration, scope, attempt.generation, attempt);
        if (!current.payload.artifactCiphertext) return undefined;
        const status = normalizeManagedConnectionStatus(JSON.parse(await vault.open(
          this.binding(scope, current.payload, 'artifact'), String(current.payload.artifactCiphertext))));
        if (status.channelId !== (current.payload.resultChannelId ?? current.payload.channelId)) throw unavailable();
        return status;
      });
      if (status) {
        if (replay) {
          // Provider storage owns QR rotation. A repeat reads it without starting
          // another socket or replaying the initial, possibly stale QR.
          const recoveredScope = { ...scope, channelId: status.channelId };
          const guarded: NotificationTransactionRunner = (_ignored, operation) => this.runTransaction(this.context(scope), async (client) => {
            await this.authorize(client, registration, scope, attempt.generation);
            const current = await this.read(client, attempt.id, registration, scope);
            this.assertRecovery(current, registration, scope, attempt.generation, attempt);
            const latest = await this.latest(client, registration, providerKey, scope);
            if (latest?.id !== attempt.id) throw unavailable();
            const result = await operation(client);
            scope.signal?.throwIfAborted();
            return result;
          });
          const auth = await guarded({}, (client) => this.authorize(client as PoolClient, registration, scope, attempt.generation));
          const recovered = normalizeManagedConnectionStatus(await registration.process.invoke({ target: 'managedConnection',
            key: providerKey, method: 'status', args: [{ channelId: recoveredScope.channelId, networkId: scope.networkId,
              platformAdmin: auth.platformAdmin, networkAdmin: auth.networkAdmin }],
            deadlineAt: Math.min(Number(attempt.payload.deadlineAt), Date.now() + 10_000), signal: scope.signal, transactionRunner: guarded }));
          await guarded({}, async () => undefined);
          if (recovered.channelId !== status.channelId || !recovered.available || recovered.revision === '0'
            || recovered.source !== status.source || recovered.sourceNetworkId !== status.sourceNetworkId
            || (recovered.status !== 'connected' && (recovered.status !== 'awaiting_artifact' || !recovered.artifact
              || recovered.artifactKind !== status.artifactKind || !recovered.expiresAt
              || Date.parse(recovered.expiresAt) <= Date.now() || Date.parse(recovered.expiresAt) > Number(attempt.payload.deadlineAt)))) throw unavailable();
          return recovered;
        }
        if (status.status !== 'connected' && (!status.expiresAt || Date.parse(status.expiresAt) <= Date.now())) throw unavailable();
        return status;
      }
      await delay(Math.min(this.configuration.pollMs, Math.max(1, expires - performance.now())), undefined, { signal: scope.signal });
    }
    // Request timeout does not regenerate or cancel the owned attempt. Exact repeat
    // start recovers its encrypted artifact while the original lifetime remains.
    throw unavailable();
  }

  async cancel(registration: MarketplacePluginRegistration, providerKey: string, scope: ManagedChannelConnectionScope): Promise<string | undefined> {
    this.validateScope(scope);
    const attempt = await this.runTransaction(this.context(scope, true), async (client) => {
      await this.authorize(client, registration, scope);
      await this.lockScope(client, registration.manifest.key, providerKey, scope);
      const current = await this.latest(client, registration, providerKey, scope, true);
      if (!current) return undefined;
      // A previously interrupted attempt may already be terminal. Its exact
      // identity still fences provider-owned lease cleanup before disconnect.
      if (!['pending', 'running'].includes(current.status)) return current;
      await client.query(`UPDATE background_tasks SET
        payload=payload || jsonb_build_object('cancelled',true,'physicalSettled',CASE WHEN status='pending' THEN true ELSE payload->'physicalSettled' END),
        status=CASE WHEN status='pending' THEN 'failed' ELSE status END,
        last_error_code=CASE WHEN status='pending' THEN 'connection_cancelled' ELSE last_error_code END
        WHERE id=$1 AND task_type=$2`, [current.id, CONNECTION_TASK_TYPE]);
      return current;
    });
    if (!attempt) return undefined;
    const expires = performance.now() + this.configuration.cancellationWaitMs;
    while (performance.now() < expires) {
      const current = await this.runTransaction(this.context(scope), async (client) => {
        await this.authorize(client, registration, scope);
        const current = await this.read(client, attempt.id, registration, scope);
        return current;
      });
      if (!current) throw unavailable();
      if (['completed', 'failed'].includes(current.status)) {
        if (current.payload.physicalSettled === true) return String(attempt.payload.attemptId);
        if (Number(current.payload.deadlineAt) <= Date.now()) return undefined;
        throw unavailable();
      }
      await delay(this.configuration.pollMs, undefined, { signal: scope.signal });
    }
    throw unavailable();
  }

  definition(): TaskHandlerDefinition { return { taskType: CONNECTION_TASK_TYPE, handle: (task, signal) => this.execute(task, signal) }; }

  async execute(task: BackgroundTask, signal: AbortSignal): Promise<void> {
    const authority = task.pluginAuthority;
    const payload = task.payload;
    if (task.taskType !== CONNECTION_TASK_TYPE || task.queueKey !== CONNECTION_TASK_QUEUE || task.siteId !== undefined
      || task.maxAttempts !== 1 || task.attemptCount !== 1
      || !authority?.requesterUserId || authority.origin !== 'requester' || !task.leaseToken
      || typeof payload.channelId !== 'string' || typeof payload.providerKey !== 'string'
      || typeof payload.attemptId !== 'string' || !/^[a-f0-9]{32}$/u.test(payload.attemptId)
      || !Number.isSafeInteger(payload.deadlineAt) || Number(payload.deadlineAt) <= Date.now()
      || Number(payload.deadlineAt) > Date.now() + this.configuration.lifetimeMs || payload.cancelled !== false) throw unavailable();
    const registration = this.catalog().managedConnectionRuntimeRegistrations().find(({ manifest }) =>
      manifest.key === authority.ownerKey && manifest.version === authority.version);
    if (!registration || authority.taskKey !== `${authority.ownerKey}.connection`
      || !registration.process.registration.managedConnections.some(({ providerKey }) => providerKey === payload.providerKey)) throw unavailable();
    const controller = new AbortController();
    const ownedSignal = AbortSignal.any([signal, controller.signal]);
    const scope: ManagedChannelConnectionScope = { channelId: payload.channelId, networkId: task.networkId,
      requesterUserId: authority.requesterUserId, platformAdmin: false, networkAdmin: false, signal: ownedSignal,
      connectionAttemptId: payload.attemptId };
    this.validateScope(scope);
    const vault = this.vaultFactory(registration.manifest.key);
    const guarded: NotificationTransactionRunner = async (_ignored, operation) =>
      this.runTransaction(this.context(scope), async (client) => {
        ownedSignal.throwIfAborted();
        const current = await this.authorize(client, registration, scope, authority.generation);
        await this.assertLease(client, task, payload);
        await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true)",
          [String(current.platformAdmin), String(current.networkAdmin)]);
        const result = await operation(client);
        ownedSignal.throwIfAborted();
        return result;
      });
    let checking: Promise<void> | undefined;
    const timer = setInterval(() => {
      if (checking || ownedSignal.aborted) return;
      checking = guarded({}, async () => undefined).catch((error: unknown) => { controller.abort(error); }).finally(() => { checking = undefined; });
    }, this.configuration.pollMs);
    timer.unref();
    let physicallySettled = false;
    let invocationEntered = false;
    try {
      const current = await guarded({}, async (client) => {
        const auth = await this.authorize(client as PoolClient, registration, scope, authority.generation);
        const input = connectionInput(JSON.parse(await vault.open(this.binding(scope, payload, 'request'), String(payload.requestCiphertext))));
        return { auth, input };
      });
      const providerScope = { channelId: scope.channelId, networkId: scope.networkId,
        platformAdmin: current.auth.platformAdmin, networkAdmin: current.auth.networkAdmin, connectionAttemptId: payload.attemptId };
      invocationEntered = true;
      await registration.process.invoke({ target: 'managedConnection', key: payload.providerKey, method: 'start',
        args: [providerScope, current.input], deadlineAt: Number(payload.deadlineAt), signal: ownedSignal,
        transactionRunner: guarded,
        onProgress: async (value) => {
          const status = normalizeManagedConnectionStatus(value);
          if ((status.status !== 'connected' && (status.status !== 'awaiting_artifact' || !status.artifact || !status.expiresAt
            || Date.parse(status.expiresAt) > Number(payload.deadlineAt) || Date.parse(status.expiresAt) <= Date.now()
            || status.artifactKind !== current.input.artifactKind)) || !status.available || status.revision === '0'
            || (task.networkId ? status.source !== 'network' || status.sourceNetworkId !== task.networkId : status.source !== 'platform')) throw unavailable();
          await guarded({}, async (client) => {
            const descriptor = registration.process.registration.managedConnections.find(({ providerKey }) => providerKey === payload.providerKey)!;
            const identity = await client.query(`SELECT result.id FROM channels AS original JOIN channels AS result
              ON result.channel_key=original.channel_key AND result.site_id IS NULL
              WHERE original.id=$1::bigint AND original.site_id IS NULL AND result.id=$2::bigint
              AND result.network_id IS NOT DISTINCT FROM $3::bigint AND result.driver_key=$4
              AND result.revision >= $5::bigint
              AND (original.id=result.id OR original.network_id IS DISTINCT FROM $3::bigint)
              AND (original.network_id IS NULL OR original.network_id=$3::bigint OR EXISTS (
                SELECT 1 FROM network_ancestor_chain($3::bigint) AS ancestor WHERE ancestor.network_id=original.network_id))
              FOR SHARE OF original,result`, [payload.channelId, status.channelId, task.networkId ?? null, descriptor.driverKey, status.revision]);
            if (identity.rows.length !== 1) throw unavailable();
            const encrypted = await vault.seal(this.binding(scope, payload, 'artifact'), JSON.stringify(status));
            await client.query(`UPDATE background_tasks SET payload=payload || jsonb_build_object('artifactCiphertext',$3::text,'resultChannelId',$4::text)
              WHERE id=$1 AND lease_token=$2::uuid`, [task.id, task.leaseToken, encrypted, status.channelId]);
          });
        },
      });
      physicallySettled = true;
      ownedSignal.throwIfAborted();
    } catch (error) {
      if (!invocationEntered || (error instanceof IsolatedPluginError && error.diagnosticCode !== 'worker.stop_timeout')) physicallySettled = true;
      if (error && typeof error === 'object' && 'diagnosticCode' in error) throw connectionFailure(error.diagnosticCode);
      throw error;
    } finally {
      clearInterval(timer);
      await checking;
      if (physicallySettled) await this.runTransaction({ networkId: task.networkId, taskWorker: true }, async (client) => {
        await client.query(`UPDATE background_tasks SET payload=payload || '{"physicalSettled":true}'::jsonb
          WHERE id=$1 AND task_type=$2 AND status='running' AND lease_token=$3::uuid`,
        [task.id, CONNECTION_TASK_TYPE, task.leaseToken]);
      });
    }
  }

  private context(scope: ManagedChannelConnectionScope, producer = false): TransactionContext {
    return { networkId: scope.networkId, userId: scope.requesterUserId, taskWorker: true, taskProducer: producer, signal: scope.signal };
  }
  private validateScope(scope: ManagedChannelConnectionScope): void {
    if (!/^[1-9][0-9]{0,18}$/u.test(scope.requesterUserId ?? '') || !/^[1-9][0-9]{0,18}$/u.test(scope.channelId)
      || (scope.networkId !== undefined && !/^[1-9][0-9]{0,18}$/u.test(scope.networkId))) throw unavailable();
    scope.signal?.throwIfAborted();
  }
  private async authorize(client: PoolClient, registration: MarketplacePluginRegistration,
    scope: ManagedChannelConnectionScope, expectedGeneration?: string): Promise<{ generation: string; platformAdmin: boolean; networkAdmin: boolean }> {
    const current = (await client.query<{ platform_admin: boolean; network_admin: boolean }>(
      'SELECT * FROM lock_current_requester($1::bigint,$2::bigint,NULL)', [scope.requesterUserId, scope.networkId ?? null])).rows[0];
    if (!current || (!current.platform_admin && !(scope.networkId && current.network_admin))) throw unavailable();
    await client.query("SELECT set_config('app.is_platform_admin',$1,true),set_config('app.is_network_admin',$2,true)",
      [String(current.platform_admin), String(current.network_admin)]);
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`plugin-installation:${registration.manifest.key}`]);
    const generation = (await client.query<{ generation: string }>('SELECT plugin_application_generation($1,$2) AS generation',
      [registration.manifest.key, registration.manifest.version])).rows[0]?.generation;
    const actual = this.catalog().managedConnectionRuntimeRegistrations().find(({ manifest }) => manifest.key === registration.manifest.key);
    if (!generation || !/^[1-9][0-9]{0,18}$/u.test(generation) || (expectedGeneration && generation !== expectedGeneration)
      || actual?.process !== registration.process || !isDeepStrictEqual(actual.manifest, registration.manifest)
      || !await new PostgreSQLPluginActivationRepository(this.catalog().manifests(), this.runTransaction).enabled(
        scope.networkId ? { scopeType: 'network', networkId: scope.networkId } : { scopeType: 'platform' }, registration.manifest, client)) throw unavailable();
    if (scope.networkId) {
      const networks = await client.query<{ status: string }>(`SELECT network.status FROM network_ancestor_chain($1::bigint) ancestor
        JOIN networks network ON network.id=ancestor.network_id ORDER BY ancestor.depth FOR SHARE OF network`, [scope.networkId]);
      if (networks.rows.length === 0 || networks.rows.some(({ status }) => status !== 'active')) throw unavailable();
    }
    return { generation, platformAdmin: current.platform_admin, networkAdmin: current.network_admin };
  }
  private async lockScope(client: PoolClient, owner: string, provider: string, scope: ManagedChannelConnectionScope): Promise<void> {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`connection:${owner}:${provider}:${scope.networkId ?? 'platform'}`]);
  }
  private async latest(client: PoolClient, registration: MarketplacePluginRegistration, provider: string,
    scope: ManagedChannelConnectionScope, lock = false): Promise<Attempt | undefined> {
    const result = await client.query<Attempt>(`SELECT id::text,status,payload,plugin_requester_user_id::text AS requester,
      lease_token::text,plugin_version AS version,plugin_generation::text AS generation,last_error_code FROM background_tasks
      WHERE task_type=$1 AND plugin_owner_key=$2 AND network_id IS NOT DISTINCT FROM $3::bigint
      AND payload->>'providerKey'=$4 AND (payload->>'channelId'=$5 OR payload->>'resultChannelId'=$5)
      ORDER BY id DESC LIMIT 1 ${lock ? 'FOR UPDATE' : ''}`,
    [CONNECTION_TASK_TYPE, registration.manifest.key, scope.networkId ?? null, provider, scope.channelId]);
    return result.rows[0];
  }
  private async read(client: PoolClient, id: string, registration: MarketplacePluginRegistration,
    scope: ManagedChannelConnectionScope): Promise<Attempt | undefined> {
    const result = await client.query<Attempt>(`SELECT id::text,status,payload,plugin_requester_user_id::text AS requester,
      lease_token::text,plugin_version AS version,plugin_generation::text AS generation,last_error_code FROM background_tasks
      WHERE id=$1 AND task_type=$2 AND plugin_owner_key=$3 AND network_id IS NOT DISTINCT FROM $4::bigint`,
    [id, CONNECTION_TASK_TYPE, registration.manifest.key, scope.networkId ?? null]);
    return result.rows[0];
  }
  private async assertLease(client: PoolClient, task: BackgroundTask, payload: Record<string, unknown>): Promise<void> {
    const result = await client.query(`SELECT id FROM background_tasks WHERE id=$1 AND task_type=$2
      AND status='running' AND lease_token=$3::uuid AND lease_expires_at>clock_timestamp()
      AND payload->>'cancelled'='false' AND (payload->>'deadlineAt')::bigint>extract(epoch FROM clock_timestamp())*1000
      AND payload->>'attemptId'=$4 FOR SHARE`, [task.id, CONNECTION_TASK_TYPE, task.leaseToken, payload.attemptId]);
    if (result.rows.length !== 1) throw unavailable();
  }
  private binding(scope: ManagedChannelConnectionScope, payload: Record<string, unknown>, key: string): PluginCredentialBinding {
    return { resourceType: 'connection_attempt', resourceId: String(payload.attemptId), networkId: scope.networkId, key };
  }
}

function connectionInput(value: unknown): StartManagedChannelConnectionInput {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new ManagedChannelConnectionError('invalid_request');
  const input = value as Record<string, unknown>;
  if (Object.keys(input).some((key) => !['artifactKind', 'recipient', 'revision'].includes(key))
    || typeof input.revision !== 'string' || !/^(?:0|[1-9][0-9]{0,19})$/u.test(input.revision)
    || (input.artifactKind === 'qr' ? input.recipient !== undefined
      : input.artifactKind !== 'pairing_code' || typeof input.recipient !== 'string' || !/^\+[1-9][0-9]{7,14}$/u.test(input.recipient))) {
    throw new ManagedChannelConnectionError('invalid_request');
  }
  return { artifactKind: input.artifactKind as 'qr' | 'pairing_code', revision: input.revision,
    ...(input.recipient === undefined ? {} : { recipient: input.recipient as string }) };
}

function connectionFailure(code: unknown): ManagedChannelConnectionError {
  return new ManagedChannelConnectionError(typeof code === 'string' && ['invalid_request', 'revision_conflict', 'connection_conflict', 'rate_limited'].includes(code)
    ? code as 'invalid_request' | 'revision_conflict' | 'connection_conflict' | 'rate_limited' : 'unavailable');
}
