import type { PoolClient } from 'pg';
import { validatePluginValues, type LanguageManifest } from '@platform/extensions';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { BackgroundTask, TaskHandlerDefinition } from '../tasks/types.ts';
import type { TaskSchedule } from '../tasks/worker.ts';
import { taskWorkerConfiguration } from '../tasks/configuration.ts';
import { withTransaction } from '../../database/pool.ts';
import type { PluginTransactionRunner } from './types.ts';
import type { RoleAuthorizationService } from '../roles/service.ts';
import { PostgreSQLPluginActivationRepository } from './activation.ts';
import { PluginApplicationBroker, PLUGIN_DISPATCH_TASK, PluginTaskRetiredError } from './application-broker.ts';
import type { CompiledPluginRegistry } from './registry.ts';
import { pluginTaskCommandIdentity } from './application-command-identity.ts';
import { isDeepStrictEqual } from 'node:util';
import type {PluginBoundedHostServices} from './application-host-services.ts';

export type PluginTaskConfiguration = Readonly<{ pulseMs: number; ownersPerPulse: number; sitesPerPage: number; enqueuesPerPulse: number }>;
export const PLUGIN_TASK_DEFAULTS: PluginTaskConfiguration = Object.freeze({ pulseMs: 5_000, ownersPerPulse: 4, sitesPerPage: 16, enqueuesPerPulse: 64 });
export function pluginTaskConfiguration(env: NodeJS.ProcessEnv = process.env): PluginTaskConfiguration {
  const value = (key: string, fallback: number, minimum: number, maximum: number) => {
    const input = env[key]; const result = input === undefined ? fallback : Number(input);
    if (!Number.isSafeInteger(result) || result < minimum || result > maximum) throw new TypeError(`${key} is invalid.`);
    return result;
  };
  return Object.freeze({ pulseMs: value('PLUGIN_TASK_PULSE_MS', PLUGIN_TASK_DEFAULTS.pulseMs, 1_000, 60_000),
    ownersPerPulse: value('PLUGIN_TASK_OWNERS_PER_PULSE', PLUGIN_TASK_DEFAULTS.ownersPerPulse, 1, 16),
    sitesPerPage: value('PLUGIN_TASK_SITES_PER_PAGE', PLUGIN_TASK_DEFAULTS.sitesPerPage, 1, 100),
    enqueuesPerPulse: value('PLUGIN_TASK_ENQUEUES_PER_PULSE', PLUGIN_TASK_DEFAULTS.enqueuesPerPulse, 16, 256) });
}

/** One stable dispatch type keeps retired generations claimable. Schedules
 * visit bounded Site/owner pages and use durable queue bucket deduplication;
 * reconnect/reboot repeats safely; durable progress only determines fairness. */
export class PluginApplicationTaskService {
  #ownerCursor = 0;
  readonly configuration: PluginTaskConfiguration;
  readonly catalog: () => CompiledPluginRegistry;
  readonly environment: NodeJS.ProcessEnv;
  readonly runTransaction: PluginTransactionRunner;
  readonly languageManifests: () => readonly LanguageManifest[];
  readonly authorization?: Pick<RoleAuthorizationService, 'allowed'>;
  readonly hostServices?:PluginBoundedHostServices;
  constructor(catalog: () => CompiledPluginRegistry, environment: NodeJS.ProcessEnv = process.env,
    runTransaction: PluginTransactionRunner = withTransaction,
    languageManifests: () => readonly LanguageManifest[] = () => [], authorization?: Pick<RoleAuthorizationService, 'allowed'>,
    hostServices?:PluginBoundedHostServices) {
    this.catalog = catalog; this.environment = environment; this.runTransaction = runTransaction;
    this.configuration = pluginTaskConfiguration(environment);
    this.languageManifests = languageManifests;
    this.authorization = authorization;
    this.hostServices = hostServices;
  }
  definitions(): readonly TaskHandlerDefinition[] {
    return [{ taskType: PLUGIN_DISPATCH_TASK, handle: (task, signal) => this.#dispatch(task, signal) },
      { taskType: 'plugins.schedule', handle: async (_task, signal) => { await this.scheduleDue(Date.now(), signal); } }];
  }
  schedule(): TaskSchedule {
    return { key: 'plugins.schedule', taskType: 'plugins.schedule', queueKey: taskWorkerConfiguration(this.environment).queueKey,
      intervalMs: this.configuration.pulseMs, maxAttempts: 5 };
  }
  async #dispatch(task: BackgroundTask, signal: AbortSignal): Promise<void> {
    signal.throwIfAborted();
    const envelope = task.payload;
    if (Object.keys(envelope).some((key) => !['pluginKey', 'version', 'generation', 'taskKey', 'input'].includes(key))
      || typeof envelope.pluginKey !== 'string' || typeof envelope.version !== 'string' || typeof envelope.generation !== 'string'
      || typeof envelope.taskKey !== 'string' || !task.networkId || !task.siteId) throw new PluginTaskRetiredError();
    const catalog = this.catalog();
    const registration = catalog.runtimeRegistrations().find(({ manifest }) => manifest.key === envelope.pluginKey && manifest.version === envelope.version);
    const definition = registration?.manifest.runtime?.tasks.find(({ key }) => key === envelope.taskKey);
    if (!registration || !definition || registration.process.registration.version !== envelope.version) throw new PluginTaskRetiredError();
    const authority = task.pluginAuthority;
    if (!authority || authority.ownerKey !== registration.manifest.key || authority.version !== registration.manifest.version || authority.taskKey !== definition.key
      || authority.generation !== envelope.generation || !['requester','scheduled'].includes(authority.origin)
      || (authority.origin === 'scheduled' && authority.requesterUserId !== undefined)
      || (authority.origin === 'requester' && !authority.requesterUserId)) throw new PluginTaskRetiredError();
    const context = taskContext(task.networkId, task.siteId, true, authority.origin === 'requester' ? authority.requesterUserId : undefined);
    const assertCurrent = () => {
      signal.throwIfAborted();
      const current = this.catalog().runtimeRegistrations().find(({manifest})=>manifest.key===registration.manifest.key);
      if (!current || current.process!==registration.process || !isDeepStrictEqual(current.manifest,registration.manifest)) throw new PluginTaskRetiredError();
    };
    context.transactionContext = { ...context.transactionContext, assertActive:assertCurrent };
    const taskIdentity = task.deduplicationKey ?? `task:${task.id}`;
    let invocationKey: string;
    try {
      invocationKey = pluginTaskCommandIdentity({ pluginKey: registration.manifest.key, version: registration.manifest.version,
        generation: envelope.generation as string, networkId: task.networkId, siteId: task.siteId,
        taskKey: definition.key, idempotencyKey: taskIdentity });
    } catch { throw new PluginTaskRetiredError(); }
    const broker = new PluginApplicationBroker(new PostgreSQLPluginActivationRepository(catalog.manifests(), this.runTransaction),
      this.runTransaction, this.environment, { languageManifests: this.languageManifests, authorization: this.authorization,hostServices:this.hostServices });
    const check = async () => this.runTransaction({ ...context.transactionContext, userId: context.actor.userId || undefined, signal }, async (client) => {
      assertCurrent();
      await broker.authorizeTask(client, registration.manifest, context, definition.key);
      await broker.fence(client, registration.manifest, context, envelope.generation as string);
      signal.throwIfAborted();
    });
    await check();
    const output = await registration.process.invoke({ target: 'pluginTask', method: 'invoke', key: definition.key,
      args: [validatePluginValues(definition.input, envelope.input), { version: registration.manifest.version, idempotencyKey: taskIdentity }],
      deadlineAt: Date.now() + 10_000, signal,
      hostCall: (service, input, hostSignal) => broker.call(registration.manifest, context, service, input,
        AbortSignal.any([signal, hostSignal]), envelope.generation as string, invocationKey, definition.key),
    });
    validatePluginValues(definition.output, output);
    signal.throwIfAborted();
    await check();
  }
  async scheduleDue(now = Date.now(), signal?: AbortSignal): Promise<number> {
    if (!Number.isSafeInteger(now) || now < 0) throw new TypeError('The Plugin schedule time is invalid.');
    signal?.throwIfAborted();
    const catalog = this.catalog();
    const registrations = catalog.runtimeRegistrations().filter(({ manifest }) => manifest.runtime!.services.includes('plugin.tasks.enqueue') && manifest.runtime!.tasks.some(({ schedule }) => schedule));
    const owners = new Set(registrations.map(({ manifest }) => manifest.key));
    await this.runTransaction({ taskWorker: true, platformAdmin: true, signal }, (client) => client.query(
      `WITH obsolete AS (SELECT cursor.owner_key,cursor.network_id,cursor.site_id FROM plugin_task_schedule_cursors cursor
       WHERE NOT (cursor.owner_key = ANY($1::TEXT[]))
          OR NOT EXISTS (SELECT 1 FROM sites site WHERE site.network_id=cursor.network_id AND site.id=cursor.site_id
                         AND site.status IN ('public','private'))
       ORDER BY cursor.updated_at,cursor.owner_key,cursor.network_id,cursor.site_id LIMIT $2 FOR UPDATE SKIP LOCKED)
       DELETE FROM plugin_task_schedule_cursors cursor USING obsolete
       WHERE cursor.owner_key=obsolete.owner_key AND cursor.network_id=obsolete.network_id AND cursor.site_id=obsolete.site_id`, [[...owners], this.configuration.enqueuesPerPulse]));
    if (!registrations.length) { this.#ownerCursor = 0; return 0; }
    let enqueued = 0;
    let attempted = 0;
    for (let ownerIndex = 0; ownerIndex < Math.min(registrations.length, this.configuration.ownersPerPulse); ownerIndex += 1) {
      signal?.throwIfAborted();
      const registration = registrations[this.#ownerCursor % registrations.length]!;
      const scheduledCurrent = () => {
        const current = this.catalog().runtimeRegistrations().find(({ manifest }) => manifest.key === registration.manifest.key);
        return Boolean(current && current.process === registration.process && isDeepStrictEqual(current.manifest, registration.manifest));
      };
      const assertScheduledCurrent = () => {
        signal?.throwIfAborted();
        if (!scheduledCurrent()) throw new PluginTaskRetiredError();
      };
      const brokerFor = (client: PoolClient) => {
        const localRunner: PluginTransactionRunner = async (_context, operation) => {
          await client.query("SELECT set_config('app.task_producer','true',true),set_config('app.is_site_admin','true',true)");
          const value = await operation(client); signal?.throwIfAborted(); return value;
        };
        return new PluginApplicationBroker(new PostgreSQLPluginActivationRepository(catalog.manifests(), localRunner), localRunner, this.environment);
      };
      const sites = await this.runTransaction({ platformAdmin: true, taskWorker: true, signal }, async (client) => (await client.query<{ id: string; network_id: string }>(`
        SELECT site.id::TEXT, site.network_id::TEXT FROM sites site JOIN networks network ON network.id = site.network_id
        LEFT JOIN plugin_task_schedule_cursors progress ON progress.owner_key=$2 AND progress.network_id=site.network_id AND progress.site_id=site.id
        WHERE site.status IN ('public', 'private') AND network.status = 'active'
        ORDER BY CASE WHEN progress.task_index>0 THEN 0 ELSE 1 END,
                 COALESCE(progress.updated_at,'-infinity'::TIMESTAMPTZ),site.id LIMIT $1`, [this.configuration.sitesPerPage, registration.manifest.key])).rows);
      for (const site of sites) {
        signal?.throwIfAborted();
        if (attempted >= this.configuration.enqueuesPerPulse) return enqueued;
        const definitions = registration.manifest.runtime!.tasks;
        const outcome = await this.runTransaction({ taskWorker: true, networkId: site.network_id, siteId: site.id, signal, assertActive:assertScheduledCurrent }, async (client) => {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`plugin-schedule:${registration.manifest.key}:${site.network_id}:${site.id}`]);
        const broker = brokerFor(client);
        const generation=await broker.fence(client,registration.manifest,taskContext(site.network_id,site.id,false,undefined,true));
        const cursorRows = (await client.query<{ task_index: number;plugin_version:string|null;plugin_generation:string|null }>('SELECT task_index,plugin_version,plugin_generation::TEXT FROM plugin_task_schedule_cursors WHERE owner_key=$1 AND network_id=$2::BIGINT AND site_id=$3::BIGINT FOR UPDATE', [registration.manifest.key, site.network_id, site.id])).rows;
        const saved=cursorRows[0];
        const firstTask = saved?.plugin_version===registration.manifest.version&&saved.plugin_generation===generation?saved.task_index:0;
        if (!Number.isInteger(firstTask) || firstTask < 0 || firstTask > 16) throw new Error('Invalid Plugin schedule cursor');
        const persist = async (taskIndex: number) => { await client.query(
          `INSERT INTO plugin_task_schedule_cursors(owner_key, network_id, site_id, task_index,plugin_version,plugin_generation) VALUES ($1,$2::BIGINT,$3::BIGINT,$4,$5,$6::BIGINT)
           ON CONFLICT(owner_key, network_id, site_id) DO UPDATE SET task_index=EXCLUDED.task_index,plugin_version=EXCLUDED.plugin_version,plugin_generation=EXCLUDED.plugin_generation, updated_at=NOW()`, [registration.manifest.key,site.network_id,site.id,taskIndex,registration.manifest.version,generation]); };
        let accepted = 0;
        for (let definitionIndex = firstTask; definitionIndex < definitions.length; definitionIndex += 1) {
          const definition = definitions[definitionIndex]!;
          if (!definition.schedule) continue;
          if (attempted >= this.configuration.enqueuesPerPulse) {
            await persist(definitionIndex);
            return { accepted, nextIndex: definitionIndex };
          }
          attempted += 1;
          const result = await broker.call(registration.manifest, taskContext(site.network_id, site.id, false, undefined, true), 'plugin.tasks.enqueue', {
            key: definition.key, payload: definition.schedule.payload, deduplicationKey: `schedule:${definition.key}:${Math.floor(now / definition.schedule.intervalMs)}`,
          }, signal) as { accepted: boolean };
          if (result.accepted) accepted += 1;
          await persist(definitionIndex + 1);
        }
        await persist(0);
        signal?.throwIfAborted();
        return { accepted, nextIndex: 0 };
        }).catch(async (error: unknown) => {
          signal?.throwIfAborted();
          if (!(error instanceof PluginTaskRetiredError)) throw error;
          if (!scheduledCurrent()) return { accepted: 0, nextIndex: 0, retiredOwner: true };
          // Retirement rolls back all Site effects; a zero visit keeps inactive Sites from starving later pages.
          await this.runTransaction({ taskWorker: true, networkId: site.network_id, siteId: site.id, signal }, async (client) => {
            await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,0))', [`plugin-schedule:${registration.manifest.key}:${site.network_id}:${site.id}`]);
            if (!scheduledCurrent()) return;
            try {
              await brokerFor(client).fence(client, registration.manifest, taskContext(site.network_id, site.id, false, undefined, true));
              return;
            } catch (retirement) {
              signal?.throwIfAborted();
              if (!(retirement instanceof PluginTaskRetiredError)) throw retirement;
              if (!scheduledCurrent()) return;
            }
            await client.query(`WITH current_site AS (
              SELECT network_id,id FROM sites WHERE network_id=$2::BIGINT AND id=$3::BIGINT FOR KEY SHARE
            ) INSERT INTO plugin_task_schedule_cursors(owner_key,network_id,site_id,task_index,plugin_version,plugin_generation)
              SELECT $1,network_id,id,0,NULL,NULL FROM current_site
              ON CONFLICT(owner_key,network_id,site_id) DO UPDATE SET task_index=0,plugin_version=NULL,plugin_generation=NULL,updated_at=NOW()` ,
            [registration.manifest.key, site.network_id, site.id]);
          });
          return { accepted: 0, nextIndex: 0, ...(!scheduledCurrent() ? { retiredOwner: true } : {}) };
        });
        if ('retiredOwner' in outcome) break;
        enqueued += outcome.accepted;
        if (outcome.nextIndex > 0) {
          return enqueued;
        }
      }
      this.#ownerCursor = (this.#ownerCursor + 1) % registrations.length;
    }
    return enqueued;
  }

}

function taskContext(networkId: string, siteId: string, worker = false, userId?: string, scheduler = false): AdminRequestContext {
  return { tenant: { network_id: networkId, site_id: siteId } as AdminRequestContext['tenant'],
    actor: { userId: userId ?? '' }, transactionContext: { networkId, siteId, ...(userId ? { userId } : {}), ...(worker ? { taskWorker: true } : {}), ...(scheduler ? { taskScheduler: true } : {}) } };
}
