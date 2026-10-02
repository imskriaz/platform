import { validatePluginValues, validExtensionKey, validPluginCommandIdentity, validPluginActivationGeneration } from '@platform/extensions';
import type { PluginApplicationDescriptor, PluginApplicationPage, PluginApplicationResult, MutatePluginApplicationSettingInput } from '@platform/api-client';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { RoleAuthorizationService } from '../roles/service.ts';
import type { PluginActivationRepository } from './activation.ts';
import type { MarketplacePluginRegistration } from './registry.ts';
import { PluginApplicationConflictError, PluginApplicationUnavailableError, PluginApplicationForbiddenError, siteScope, type PluginApplicationSettingsStore } from './application-settings.ts';
import { unavailablePluginApplications, activePluginApplicationGenerations } from './application-availability.ts';
import { IsolatedPluginError } from './supervisor.ts';
import { PluginApplicationBroker, PluginTaskRetiredError } from './application-broker.ts';
import type { PluginRecordOperation } from './application-persistence.ts';
import { PluginOperationCommandLedger, pluginOperationCommand, pluginOperationRequestHash } from './operation-command-ledger.ts';

/** Signed bounded operations and declarative UI. This surface exposes no database,
 * session, credentials, arbitrary Core hooks, or executable browser code. */
export class PluginApplicationService {
  readonly #registrations: ReadonlyMap<string, MarketplacePluginRegistration>;
  readonly #activation: PluginActivationRepository;
  readonly #authorization: Pick<RoleAuthorizationService, 'allowed'>;
  readonly #settings: PluginApplicationSettingsStore;
  readonly #unavailable: (keys: readonly string[]) => Promise<ReadonlySet<string>>;
  readonly #broker: Pick<PluginApplicationBroker, 'call' | 'capture' | 'recordDescriptor'> & Partial<Pick<PluginApplicationBroker, 'invokeOperation'>>;
  readonly #generations: typeof activePluginApplicationGenerations;
  readonly #operationCommands: PluginOperationCommandLedger;
  constructor(registrations: readonly MarketplacePluginRegistration[], activation: PluginActivationRepository,
    authorization: Pick<RoleAuthorizationService, 'allowed'>, settings: PluginApplicationSettingsStore,
    unavailable?: (keys: readonly string[]) => Promise<ReadonlySet<string>>,
    broker: Pick<PluginApplicationBroker, 'call' | 'capture' | 'recordDescriptor'> & Partial<Pick<PluginApplicationBroker, 'invokeOperation'>> = new PluginApplicationBroker(activation),
    generations: typeof activePluginApplicationGenerations = activePluginApplicationGenerations,
    operationCommands: PluginOperationCommandLedger = new PluginOperationCommandLedger()) {
    this.#registrations = new Map(registrations.map((registration) => [registration.manifest.key, registration]));
    this.#activation = activation;
    this.#authorization = authorization;
    this.#settings = settings;
    this.#unavailable = unavailable ?? ((keys) => unavailablePluginApplications(keys.map((key) => this.#registrations.get(key)!.manifest)));
    this.#broker = broker;
    this.#generations = generations;
    this.#operationCommands = operationCommands;
  }
  async list(context: AdminRequestContext): Promise<PluginApplicationPage> {
    await this.#authorized(context, 'view');
    const enabled = new Set(await this.#activation.enabledKeys(siteScope(context)));
    const canManage = await this.#canManage(context);
    const candidates = [...this.#registrations.values()].filter(({ manifest, process }) => enabled.has(manifest.key)
      && manifest.application && manifest.allowedScopes.includes('site') && process.registration.version === manifest.version);
    const generations = candidates.length ? await this.#generations(candidates.map(({ manifest }) => manifest)) : new Map<string, string>();
    const items = candidates.filter(({ manifest }) => generations.has(manifest.key))
      .map((registration) => descriptor(registration, canManage, generations.get(registration.manifest.key)!))
      .sort((left, right) => left.plugin_key.localeCompare(right.plugin_key));
    return { items };
  }
  async descriptor(context: AdminRequestContext, key: string): Promise<PluginApplicationDescriptor> {
    const registration = await this.#registration(context, key, 'view');
    try {
      const generation = await this.#broker.capture(registration.manifest, context);
      return descriptor(registration, await this.#canManage(context), generation);
    } catch (error) { if (error instanceof PluginTaskRetiredError) throw new PluginApplicationUnavailableError(); throw error; }
  }
  async settings(context: AdminRequestContext, key: string, signal?: AbortSignal, locale?: string) {
    const { manifest } = await this.#registration(context, key, 'view');
    return this.#settings.read(manifest, context, signal, locale);
  }
  async replaceSettings(context: AdminRequestContext, key: string, revision: string, values: unknown, signal?: AbortSignal) {
    const { manifest } = await this.#registration(context, key, 'manage');
    return this.#settings.replace(manifest, context, revision, values, signal);
  }
  async mutateSetting(context: AdminRequestContext, key: string, fieldKey: string, input: MutatePluginApplicationSettingInput, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const { manifest } = await this.#registration(context, key, 'manage');
    return this.#settings.mutateField(manifest, context, fieldKey, input, signal);
  }
  async record(context: AdminRequestContext, key: string, expectedVersion: string, expectedGeneration: string, service: PluginRecordOperation, input: unknown,
    commandIdentity?: string, signal?: AbortSignal): Promise<unknown> {
    signal?.throwIfAborted();
    if (!validPluginActivationGeneration(expectedGeneration)) throw new TypeError('The Plugin activation generation is invalid.');
    const { manifest } = await this.#scopedRegistration(context, key);
    if (manifest.version !== expectedVersion) throw new PluginApplicationConflictError();
    if (!manifest.persistence) throw new PluginApplicationUnavailableError();
    try { return await this.#broker.call(manifest, context, service, input, signal, expectedGeneration, commandIdentity); }
    catch (error) { if (error instanceof PluginTaskRetiredError) throw new PluginApplicationUnavailableError(); throw error; }
  }
  async recordDescriptor(context: AdminRequestContext, key: string, tableKey: string, signal?: AbortSignal) {
    signal?.throwIfAborted();
    const { manifest } = await this.#scopedRegistration(context, key);
    if (!manifest.persistence) throw new PluginApplicationUnavailableError();
    try { return await this.#broker.recordDescriptor(manifest, context, tableKey, signal); }
    catch (error) { if (error instanceof PluginTaskRetiredError) throw new PluginApplicationUnavailableError(); throw error; }
  }
  async enqueueTask(context: AdminRequestContext, key: string, taskKey: string, expectedVersion: string,
    expectedGeneration: string, payload: unknown, idempotencyKey: string, delayMs?: number, signal?: AbortSignal): Promise<{ accepted: boolean }> {
    signal?.throwIfAborted();
    const registration = await this.#scopedRegistration(context, key);
    const { manifest } = registration;
    if (!manifest.runtime) throw new PluginApplicationUnavailableError();
    if (manifest.version !== expectedVersion || !validPluginActivationGeneration(expectedGeneration)
      || !validPluginCommandIdentity(idempotencyKey)) throw new PluginApplicationConflictError();
    const task = manifest.runtime!.tasks.find(({ key: candidate }) => candidate === taskKey);
    if (!task || !task.origins.includes('requester')) throw new PluginApplicationUnavailableError();
    try {
      return await this.#broker.call(manifest, context, 'plugin.tasks.enqueue', { key: taskKey, payload, deduplicationKey: idempotencyKey, ...(delayMs === undefined ? {} : { delayMs }) }, signal, expectedGeneration, idempotencyKey) as { accepted: boolean };
    } catch (error) { if (error instanceof PluginTaskRetiredError) throw new PluginApplicationUnavailableError(); throw error; }
  }
  async invoke(context: AdminRequestContext, key: string, operationKey: string, revision: string, input: unknown,
    idempotencyKey: string, signal?: AbortSignal): Promise<PluginApplicationResult> {
    const registration = await this.#registration(context, key, 'view');
    const { manifest, process } = registration;
    const operation = manifest.application!.operations.find(({ key }) => key === operationKey);
    if (!operation) throw new PluginApplicationUnavailableError();
    const permission = manifest.runtime?.operationPermissions.find(({ operationKey }) => operationKey === operation.key);
    if (permission && !(await this.#authorization.allowed(context.actor, siteScope(context), permission.capabilityKey, permission.action, context.transactionContext))) throw new PluginApplicationForbiddenError();
    if (typeof revision !== 'string' || !/^[a-f0-9]{64}$/u.test(revision)) throw new TypeError('The settings revision is invalid.');
    if (!validPluginCommandIdentity(idempotencyKey)) throw new TypeError('The Plugin command identity is invalid.');
    signal?.throwIfAborted();
    const value = validatePluginValues(operation.input, input);
    let output: unknown;
    let command: ReturnType<typeof pluginOperationCommand> | undefined;
    try {
      const generation = await this.#broker.capture(manifest, context, signal);
      command = pluginOperationCommand(manifest, context, operation.key, generation, idempotencyKey,
        pluginOperationRequestHash({ revision, value }));
      let settings: Awaited<ReturnType<PluginApplicationSettingsStore['read']>> | undefined;
      const replay = await this.#operationCommands.admit(context, command, signal, async () => {
        settings = await this.#settings.read(manifest, context, signal);
        if (settings.revision !== revision) throw new PluginApplicationConflictError();
      });
      if (replay) return replay;
      if (!settings) throw new PluginApplicationConflictError();
      signal?.throwIfAborted();
      const invoke = (hostCall: (service: string, input: unknown, hostSignal: AbortSignal) => Promise<unknown>) => process.invoke({ target: 'pluginOperation', method: 'invoke', key: operation.key,
        args: [value, { version: manifest.version, settings: settings!.values, idempotencyKey }], deadlineAt: Date.now() + 5_000,
        ...(signal ? { signal } : {}), ...(manifest.runtime ? { hostCall: (service: string, input: unknown, hostSignal: AbortSignal) => hostCall(service, input,
          signal ? AbortSignal.any([signal, hostSignal]) : hostSignal) } : {}),
      });
      const settle = async (_client: unknown, raw: unknown) => {
        let result: PluginApplicationResult;
        try { result = { version: manifest.version, output: { ...validatePluginValues(operation.output, raw) } }; }
        catch (error) { throw new IsolatedPluginError('invocation.output_invalid', { cause: error }); }
        if (!command) throw new PluginApplicationConflictError();
        if (this.#operationCommands.completeInTransaction) await this.#operationCommands.completeInTransaction(_client as never, command, result);
        else await this.#operationCommands.complete(context, command, result, signal);
        return result;
      };
      output = this.#broker.invokeOperation
        ? await this.#broker.invokeOperation(manifest, context, generation, idempotencyKey, signal, invoke, settle)
        : await process.invoke({ target: 'pluginOperation', method: 'invoke', key: operation.key,
          args: [value, { version: manifest.version, settings: settings.values, idempotencyKey }], deadlineAt: Date.now() + 5_000,
          ...(signal ? { signal } : {}), ...(manifest.runtime ? { hostCall: (service: string, input: unknown, hostSignal: AbortSignal) => this.#broker.call(manifest, context, service, input,
            signal ? AbortSignal.any([signal, hostSignal]) : hostSignal, generation, idempotencyKey) } : {}),
        });
      signal?.throwIfAborted();
      await this.#broker.capture(manifest, context, signal, generation);
      signal?.throwIfAborted();
    } catch (error) { if (error instanceof PluginTaskRetiredError) throw new PluginApplicationUnavailableError(); throw error; }
    if (this.#broker.invokeOperation) return output as unknown as PluginApplicationResult;
    let result: PluginApplicationResult;
    try { result = { version: manifest.version, output: { ...validatePluginValues(operation.output, output) } }; }
    catch (error) { throw new IsolatedPluginError('invocation.output_invalid', { cause: error }); }
    if (!command) throw new PluginApplicationConflictError();
    await this.#operationCommands.complete(context, command, result, signal);
    return result;
  }
  async #authorized(context: AdminRequestContext, action: 'view' | 'manage') {
    if (!context.tenant.network_id || !context.tenant.site_id || !(await this.#authorization.allowed(
      context.actor, siteScope(context), 'core.plugins', action, context.transactionContext,
    ))) throw new PluginApplicationForbiddenError();
  }
  async #registration(context: AdminRequestContext, key: string, action: 'view' | 'manage') {
    await this.#authorized(context, action);
    const registration = await this.#scopedRegistration(context, key);
    if (!registration.manifest.application) throw new PluginApplicationUnavailableError();
    return registration;
  }
  async #scopedRegistration(context: AdminRequestContext, key: string) {
    if (!context.tenant.network_id || !context.tenant.site_id) throw new PluginApplicationForbiddenError();
    if (!validExtensionKey(key)) throw new PluginApplicationUnavailableError();
    const registration = this.#registrations.get(key);
    if (!registration || !registration.manifest.allowedScopes.includes('site')
      || (await this.#unavailable([key])).has(key)
      || registration.process.registration.version !== registration.manifest.version
      || !(await this.#activation.enabled(siteScope(context), registration.manifest))) throw new PluginApplicationUnavailableError();
    return registration;
  }

  #canManage(context: AdminRequestContext) {
    return this.#authorization.allowed(context.actor, siteScope(context), 'core.plugins', 'manage', context.transactionContext);
  }
}

function descriptor(registration: MarketplacePluginRegistration, canManage: boolean, generation: string): PluginApplicationDescriptor {
  if (!validPluginActivationGeneration(generation)) throw new PluginApplicationUnavailableError();
  const { manifest, ui } = registration;
  const application = manifest.application!;
  return { plugin_key: manifest.key, version: manifest.version, activation_generation: generation, text_domain: manifest.translation!.textDomain, can_manage_settings: canManage,
    ...(ui ? { ui: { sdk_version: 1 as const, text_domain: manifest.translation!.textDomain, generation: ui.generation, sha256: ui.sha256, bytes: ui.bytes, screens: [...ui.screens],
      url: `/api/v1/extensions/${manifest.key}/ui/${ui.generation}/ui.mjs` } } : {}),
    application: { ...application, messages: [...application.messages],
      operations: application.operations.map((operation) => ({ ...operation, input: operation.input.map((field) => ({ ...field })), output: operation.output.map((field) => ({ ...field })) })),
      settings: application.settings.map((setting) => ({ ...setting })), screens: application.screens.map((screen) => ({ ...screen })), hooks: application.hooks.map((hook) => ({ ...hook })) },
  };
}
