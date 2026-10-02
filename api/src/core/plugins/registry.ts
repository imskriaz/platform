import type { PostTypeDefinition } from '@platform/api-client';
import { isDeepStrictEqual } from 'node:util';
import { createHash } from 'node:crypto';
import path from 'node:path';
import type {
  ManagedChannelConnectionRegistrationScope,
  ManagedChannelConnectionStatus,
  NotificationDriverRegistrationScope,
  NotificationTransport,
} from '@platform/notification-contracts';
import { compileBlocks, registerCoreBlocks, type BlockCatalog, type BlockRegistrar } from '../blocks/index.ts';
import type { PluginNotificationDriverRegistration, RegisterNotificationDrivers } from '../channels/service.ts';
import type { CoreHookRegistration, RegisterCoreHooks } from '../extensions/core-hooks.ts';
import { compilePostTypes, type PostTypeRegistrar } from '../post-type/index.ts';
import type { PostTypeCatalog } from '../posts/types.ts';
import type { RoleCapabilityContribution } from '../roles/types.ts';
import { formsManifest, formsRoleContribution } from '../../plugins/forms/manifest.ts';
import { membershipsManifest, membershipsRoleContribution } from '../../plugins/memberships/manifest.ts';
import { profileManifest, profileRoleContribution } from '../../plugins/profile/manifest.ts';
import type { PluginManifest } from './types.ts';
import { PLUGIN_UI_MAX_BYTES, validateExtensionDependencyGraph, validateExtensionIdentity, type PluginManifest as MarketplacePluginManifest } from '@platform/extensions';
import { readArtifactFile, type PluginArtifactStore } from '@platform/marketplace-client';
import { managedPluginArtifacts } from '../extension-installation/storage.ts';
import { ExtensionReleaseLoadError, reconcileExtensionReleases, type ExtensionReconciliationTransactionRunner, type InstalledExtensionRelease } from '../extension-installation/reconciler.ts';
import { IsolatedPluginSupervisor, IsolatedPluginError, type IsolatedPluginProcess, type IsolatedPluginRegistration } from './supervisor.ts';
import { validNotificationTransport } from '../channels/validation.ts';
import {
  PluginContractRegistry,
  type PluginContractRegistration,
  type PluginContractRegistrationScope,
} from './contracts.ts';
import { PluginLifecycleRegistry, type PluginLifecycleRegistration } from './lifecycle.ts';
import { PostgreSQLPluginLifecycleLedger, type PluginLifecycleLedger } from './lifecycle-ledger.ts';
import { pluginBlockDefinition } from './application-blocks.ts';
import { applyInstalledPluginSchema } from './application-persistence-schema.ts';

const MAX_RUNTIME_PLUGINS = 100;

export type RegisterManagedChannelConnections = (scope: ManagedChannelConnectionRegistrationScope) => void;
export type RegisterPluginContracts = (scope: PluginContractRegistrationScope) => void;

export type PluginManagedChannelConnectionRegistration = Readonly<{
  owner: string;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  registrar: RegisterManagedChannelConnections;
}>;

export type CompiledPluginRegistration = Readonly<{
  manifest: PluginManifest;
  roleContribution?: RoleCapabilityContribution;
  registerPostTypes?: PostTypeRegistrar;
  registerBlocks?: BlockRegistrar;
  registerCoreHooks?: RegisterCoreHooks;
  registerNotificationDrivers?: RegisterNotificationDrivers;
  registerManagedChannelConnections?: RegisterManagedChannelConnections;
  registerContracts?: RegisterPluginContracts;
  lifecycle?: PluginLifecycleRegistration;
}>;

export type MarketplacePluginRegistration = Readonly<{
  manifest: PluginManifest;
  process: IsolatedPluginProcess;
  ui?: Readonly<{ generation: string; sha256: string; bytes: number; entryPath: string; sourceRoot: string; screens: readonly string[] }>;
}>;

export class CompiledPluginRegistry implements PostTypeCatalog {
  readonly #registrations: readonly CompiledPluginRegistration[];
  readonly #postTypes: readonly PostTypeDefinition[];
  readonly #blocks: BlockCatalog;
  readonly #marketplace: readonly MarketplacePluginRegistration[];
  readonly #contracts: PluginContractRegistry;
  readonly #lifecycle: PluginLifecycleRegistry;

  constructor(
    registrations: readonly CompiledPluginRegistration[],
    marketplace: readonly MarketplacePluginRegistration[] = [],
  ) {
    if (registrations.length + marketplace.length > MAX_RUNTIME_PLUGINS) {
      throw new Error(`The Plugin runtime supports at most ${MAX_RUNTIME_PLUGINS} active registrations.`);
    }
    registrations.forEach(validateRegistration);
    marketplace.forEach(validateMarketplaceRegistration);
    validateExtensionDependencyGraph([
      ...registrations.map(({ manifest }) => manifest),
      ...marketplace.map(({ manifest }) => manifest),
    ], 'Plugin');
    this.#registrations = Object.freeze(registrations.map(freezeRegistration));
    this.#marketplace = Object.freeze(marketplace.map(freezeMarketplaceRegistration));
    this.#contracts = new PluginContractRegistry(
      [...this.#registrations, ...this.#marketplace].map(({ manifest }) => manifest),
      this.#registrations.flatMap(({ manifest, registerContracts }) => registerContracts ? [{
        owner: manifest.key,
        register: registerContracts,
      }] : []).concat(this.#marketplace.flatMap(({ manifest, process }) => (process.registration.contractDescriptors?.length ?? 0) > 0 ? [{
        owner: manifest.key,
        register: (scope: PluginContractRegistrationScope) => {
          for (const descriptor of process.registration.contractDescriptors ?? []) {
            scope.register({
              ...descriptor,
              handle: (input, context) => process.invoke({
                target: 'pluginContract', key: descriptor.id, method: 'invoke',
                args: [input, {
                  pluginKey: context.pluginKey,
                  ...(context.networkId === undefined ? {} : { networkId: context.networkId }),
                  ...(context.siteId === undefined ? {} : { siteId: context.siteId }),
                }],
                deadlineAt: Date.now() + 5_000,
                signal: context.signal,
              }),
            });
          }
        },
      }] : [])),
    );
    this.#lifecycle = new PluginLifecycleRegistry(
      [...this.#registrations, ...this.#marketplace].map(({ manifest }) => manifest),
      this.#registrations.flatMap(({ manifest, lifecycle }) => lifecycle ? [{ owner: manifest.key, registration: lifecycle }] : []),
    );
    this.#postTypes = compilePostTypes(registerCorePostTypes, this.#registrations.flatMap((registration) => (
      registration.registerPostTypes
        ? [{ owner: registration.manifest.key, registrar: registration.registerPostTypes }]
        : []
    )).concat([...this.#registrations, ...this.#marketplace].flatMap(({ manifest }) => manifest.contributions?.postTypes.length ? [{
      owner: manifest.key,
      registrar: (scope) => { for (const type of manifest.contributions!.postTypes) scope.register_post_type(type.key, {
        labels: Object.fromEntries(Object.entries(type.labels).map(([key, message]) => [key, manifest.contributions!.messages[message]!])),
        description: type.description ? manifest.contributions!.messages[type.description]! : '', capability_key: type.capabilityKey,
        public: type.public, hierarchical: type.hierarchical, show_ui: type.showUi, show_in_menu: type.showUi,
        show_in_nav_menus: type.showInNavigation, show_in_admin_bar: type.showUi, show_in_rest: true,
        rest_base: type.key.replace('.', '-'), rewrite: type.rewriteBase || false, has_archive: type.hasArchive,
        supports: type.supports, taxonomies: type.taxonomies,
      }); },
    }] : []))).map((definition) => {
      const owner = [...this.#registrations, ...this.#marketplace].find(({ manifest }) => manifest.key === definition.owner)?.manifest;
      return owner?.contributions && owner.translation ? Object.freeze({ ...definition, text_domain: owner.translation.textDomain }) : definition;
    });
    const rewriteOwners = new Map<string, string>();
    for (const definition of this.#postTypes) {
      if (!definition.public || !definition.rewrite_base) continue;
      if (rewriteOwners.has(definition.rewrite_base)) throw new TypeError('The Plugin PostType rewrite base is already registered.');
      rewriteOwners.set(definition.rewrite_base, definition.owner);
    }
    this.#blocks = compileBlocks(registerCoreBlocks, this.#registrations.flatMap((registration) => (
      registration.registerBlocks
        ? [{ owner: registration.manifest.key, registrar: registration.registerBlocks }]
        : []
    )).concat([...this.#registrations, ...this.#marketplace].flatMap(({ manifest }) => manifest.blocks ? [{ owner: manifest.key,
      registrar: (scope) => { for (const block of manifest.blocks!.definitions) scope.register_block(pluginBlockDefinition(manifest, block)); },
    }] : [])));
  }

  types(): readonly PostTypeDefinition[] { return this.#postTypes; }
  blocks(): BlockCatalog { return this.#blocks; }
  manifests(): readonly PluginManifest[] { return Object.freeze([
    ...this.#registrations.map(({ manifest }) => manifest),
    ...this.#marketplace.map(({ manifest }) => manifest),
  ]); }
  compiledManifests(): readonly PluginManifest[] {
    return Object.freeze(this.#registrations.map(({ manifest }) => manifest));
  }
  roleContributions(): readonly RoleCapabilityContribution[] {
    return Object.freeze([
      ...this.#registrations.flatMap(({ roleContribution }) => roleContribution ? [roleContribution] : []),
      ...this.#marketplace.flatMap(({ manifest }) => manifest.runtime?.capabilities.length ? [{ owner: manifest.key,
        groups: [{ key: `${manifest.key}.runtime`, name: manifest.name, description: '', order: 1_000, ...(manifest.translation ? { textDomain: manifest.translation.textDomain } : {}) }],
        capabilities: manifest.runtime.capabilities.map((capability) => ({ key: capability.key, groupKey: `${manifest.key}.runtime`,
          name: capability.label, description: '', scopes: ['site'] as const,
          actions: capability.actions.map((action, order) => ({ key: action.key, name: action.label, order })),
        })),
      }] : []),
    ]);
  }
  applicationRegistrations(): readonly MarketplacePluginRegistration[] {
    return Object.freeze(this.#marketplace.filter(({ manifest }) => manifest.application !== undefined));
  }
  recordRegistrations(): readonly MarketplacePluginRegistration[] {
    return Object.freeze(this.#marketplace.filter(({ manifest }) => manifest.persistence !== undefined));
  }
  runtimeRegistrations(): readonly MarketplacePluginRegistration[] {
    return Object.freeze(this.#marketplace.filter(({ manifest }) => manifest.runtime !== undefined));
  }
  blockRegistrations(): readonly MarketplacePluginRegistration[] {
    return Object.freeze(this.#marketplace.filter(({ manifest }) => manifest.blocks !== undefined));
  }
  coreHookRegistrations(): readonly CoreHookRegistration[] {
    return Object.freeze(this.#registrations.flatMap(({ manifest, registerCoreHooks }) => registerCoreHooks ? [{
      owner: manifest.key,
      register: registerCoreHooks,
    }] : []));
  }
  notificationDriverRegistrations(): readonly PluginNotificationDriverRegistration[] {
    return Object.freeze([
      ...this.#registrations.flatMap((registration) => registration.registerNotificationDrivers ? [{
      owner: registration.manifest.key,
      allowedScopes: registration.manifest.allowedScopes,
      registrar: registration.registerNotificationDrivers,
      }] : []),
      ...this.#marketplace.flatMap((registration) => marketplaceDriverRegistrations(registration)),
    ]);
  }
  managedConnectionRegistrations(): readonly PluginManagedChannelConnectionRegistration[] {
    return Object.freeze([
      ...this.#registrations.flatMap((registration) => registration.registerManagedChannelConnections ? [{
      owner: registration.manifest.key,
      allowedScopes: registration.manifest.allowedScopes,
      registrar: registration.registerManagedChannelConnections,
      }] : []),
      ...this.#marketplace.flatMap((registration) => marketplaceConnectionRegistrations(registration)),
    ]);
  }

  /** Versioned provider/consumer contracts exposed by compiled Plugins. */
  contracts(): PluginContractRegistry { return this.#contracts; }

  /** Bounded install/upgrade/activation callbacks and migrations for compiled Plugins. */
  lifecycle(): PluginLifecycleRegistry { return this.#lifecycle; }
}

export const builtInPluginRegistrations = Object.freeze([
  { manifest: formsManifest, roleContribution: formsRoleContribution },
  { manifest: profileManifest, roleContribution: profileRoleContribution },
  { manifest: membershipsManifest, roleContribution: membershipsRoleContribution },
] satisfies readonly CompiledPluginRegistration[]);

let registry: CompiledPluginRegistry | undefined;

export function compiledPluginRegistry(): CompiledPluginRegistry {
  registry ??= new CompiledPluginRegistry(builtInPluginRegistrations);
  return registry;
}

let marketplaceSupervisor: IsolatedPluginSupervisor | undefined;
let marketplaceRegistryInFlight: Promise<CompiledPluginRegistry> | undefined;
let marketplaceClosing = false;
let marketplaceCloseInFlight: Promise<void> | undefined;
const marketplaceProcessHandles = new Map<string, ReconciledPluginProcess>();

export function stopMarketplacePluginProcesses(): Promise<void> {
  marketplaceClosing = true;
  marketplaceCloseInFlight ??= (async () => {
    const supervisor = marketplaceSupervisor;
    await supervisor?.close();
    if (marketplaceRegistryInFlight) await Promise.allSettled([marketplaceRegistryInFlight]);
    marketplaceProcessHandles.clear();
    marketplaceSupervisor = undefined;
  })().finally(() => { marketplaceCloseInFlight = undefined; });
  return marketplaceCloseInFlight;
}

export async function stopMarketplacePlugin(key: string): Promise<void> {
  const process = marketplaceProcessHandles.get(key);
  if (!process) return;
  await process.stop();
  marketplaceProcessHandles.delete(key);
}

export function reconciledPluginRegistry(options: Readonly<{
  artifacts?: PluginArtifactStore;
  runTransaction?: ExtensionReconciliationTransactionRunner;
  supervisor?: IsolatedPluginSupervisor;
  lifecycleLedger?: PluginLifecycleLedger;
}> = {}): Promise<CompiledPluginRegistry> {
  if (marketplaceClosing) return Promise.reject(new IsolatedPluginError('worker.shutting_down'));
  if (options.artifacts || options.runTransaction || options.supervisor || options.lifecycleLedger) {
    return reconcilePlugins(options);
  }
  marketplaceRegistryInFlight ??= reconcilePlugins(options).finally(() => {
    marketplaceRegistryInFlight = undefined;
  });
  return marketplaceRegistryInFlight;
}

async function reconcilePlugins(options: Readonly<{
  artifacts?: PluginArtifactStore;
  runTransaction?: ExtensionReconciliationTransactionRunner;
  supervisor?: IsolatedPluginSupervisor;
  lifecycleLedger?: PluginLifecycleLedger;
}>): Promise<CompiledPluginRegistry> {
  const artifacts = options.artifacts ?? managedPluginArtifacts();
  const supervisor = options.supervisor ?? (marketplaceSupervisor ??= new IsolatedPluginSupervisor());
  const handles = options.artifacts || options.runTransaction || options.supervisor
    ? new Map<string, ReconciledPluginProcess>()
    : marketplaceProcessHandles;
  const reconciled = await reconcileExtensionReleases({
    family: 'plugin',
    baseManifests: builtInPluginRegistrations.map(({ manifest }) => manifest),
    load: (release) => loadMarketplacePluginRelease(
      release as unknown as InstalledExtensionRelease<MarketplacePluginManifest>,
      artifacts,
      supervisor,
      options.runTransaction,
    ),
    validateSnapshot: (loaded) => new CompiledPluginRegistry(
      builtInPluginRegistrations,
      loaded,
    ),
    ...(options.runTransaction ? { runTransaction: options.runTransaction } : {}),
  });
  const active = reconciled.map(({ loaded }) => loaded);
  const stable = active.map((registration) => Object.freeze({
    manifest: registration.manifest,
    process: reconcileProcessHandle(handles, registration.manifest.key, registration.process),
    ...(registration.ui ? { ui: registration.ui } : {}),
  }));
  await supervisor.retain(active.map(({ process }) => process));
  const registry = new CompiledPluginRegistry(
    builtInPluginRegistrations,
    stable,
  );
  const lifecycleLedger = options.lifecycleLedger
    ?? new PostgreSQLPluginLifecycleLedger(options.runTransaction);
  await lifecycleLedger.reconcile(registry.compiledManifests(), registry.lifecycle());
  return registry;
}

class ReconciledPluginProcess implements IsolatedPluginProcess {
  #current: IsolatedPluginProcess;

  constructor(process: IsolatedPluginProcess) {
    this.#current = process;
  }

  get registration(): IsolatedPluginRegistration { return this.#current.registration; }
  replace(process: IsolatedPluginProcess): void { this.#current = process; }
  ping(): Promise<void> { return this.#current.ping(); }
  invoke(input: Parameters<IsolatedPluginProcess['invoke']>[0]): Promise<unknown> { return this.#current.invoke(input); }
  stop(): Promise<void> { return this.#current.stop(); }
}

function reconcileProcessHandle(
  handles: Map<string, ReconciledPluginProcess>,
  key: string,
  process: IsolatedPluginProcess,
): ReconciledPluginProcess {
  const existing = handles.get(key);
  if (existing) {
    existing.replace(process);
    return existing;
  }
  const handle = new ReconciledPluginProcess(process);
  handles.set(key, handle);
  return handle;
}

async function loadMarketplacePluginRelease(
  release: InstalledExtensionRelease<MarketplacePluginManifest>,
  artifacts: PluginArtifactStore,
  supervisor: IsolatedPluginSupervisor,
  runTransaction?: ExtensionReconciliationTransactionRunner,
): Promise<MarketplacePluginRegistration> {
  const load = async (): Promise<MarketplacePluginRegistration> => {
  try {
    const installed = await artifacts.prepareInstallation({
      release_id: release.releaseId,
      plugin_id: release.releaseId,
      plugin_key: release.key,
      version: release.version,
      artifact_object_key: release.artifactObjectKey,
      artifact_sha256: release.artifactSha256,
      manifest: release.manifest,
    });
    const process = await supervisor.start({
      key: release.key,
      version: release.version,
      releasePath: installed.release_path,
      serverEntry: release.manifest.serverEntry,
    });
    await artifacts.retainRuntimeRelease?.(installed.release_path);
    let ui: MarketplacePluginRegistration['ui'];
    if (release.manifest.ui) {
      const entryPath = path.join(installed.release_path, release.manifest.ui.entry);
      const content = await readArtifactFile(entryPath, PLUGIN_UI_MAX_BYTES, installed.release_path);
      if (content.byteLength < 1 || content.byteLength > PLUGIN_UI_MAX_BYTES) throw new Error('The Plugin UI entry exceeds its limit.');
      ui = Object.freeze({ generation: release.artifactSha256, sha256: createHash('sha256').update(content).digest('hex'),
        bytes: content.byteLength, entryPath, sourceRoot: installed.release_path, screens: release.manifest.ui.screens });
    }
    const registration = Object.freeze({ manifest: release.manifest as unknown as PluginManifest, process, ...(ui ? { ui } : {}) });
    validateMarketplaceRegistration(registration);
    await applyInstalledPluginSchema(release, runTransaction);
    return registration;
  } catch (error) {
    if (error instanceof ExtensionReleaseLoadError) throw error;
    throw new ExtensionReleaseLoadError(
      error && typeof error === 'object' && 'diagnosticCode' in error
        ? String((error as { diagnosticCode: unknown }).diagnosticCode)
        : 'worker.start_failed',
      'The isolated Plugin process could not be started.',
      { cause: error },
    );
  }
  };
  return artifacts.withPin ? artifacts.withPin(load) : load();
}

function validateMarketplaceRegistration(registration: MarketplacePluginRegistration): void {
  validateExtensionIdentity(registration.manifest, 'Plugin');
  const { key } = registration.manifest;
  if (!registration.process || registration.process.registration.key !== key
    || registration.process.registration.version !== registration.manifest.version) {
    throw new Error(`Marketplace Plugin ${JSON.stringify(key)} has an inconsistent isolated registration.`);
  }
  const descriptors = [
    ...registration.process.registration.notificationDrivers.map(({ key: descriptorKey }) => descriptorKey),
    ...registration.process.registration.managedConnections.map(({ providerKey }) => providerKey),
    ...(registration.process.registration.contractDescriptors ?? []).map(({ id }) => id),
    ...(registration.process.registration.application?.operations ?? []).map(({ key }) => key),
    ...(registration.process.registration.application?.hooks ?? []).map(({ key }) => key),
    ...(registration.process.registration.runtime?.tasks ?? []).map(({ key }) => key),
    ...(registration.process.registration.runtime?.hooks ?? []).map(({ key }) => key),
    ...(registration.manifest.blocks?.definitions ?? []).map(({ key }) => key),
    ...(registration.manifest.contributions?.postTypes ?? []).map(({ key }) => key),
    ...(registration.manifest.contributions?.roles ?? []).map(({ key }) => key),
  ];
  if ((descriptors.length === 0 && !registration.manifest.persistence) || new Set(descriptors).size !== descriptors.length
    || descriptors.some((descriptorKey) => !descriptorKey.startsWith(`${key}.`))) {
    throw new Error(`Marketplace Plugin ${JSON.stringify(key)} has an invalid contribution namespace.`);
  }
  if (!isDeepStrictEqual(registration.manifest.application, registration.process.registration.application)
    || !isDeepStrictEqual(registration.manifest.runtime, registration.process.registration.runtime)) {
    throw new Error(`Marketplace Plugin ${JSON.stringify(key)} has a descriptor that differs from its signed manifest.`);
  }
  const notificationDrivers = registration.process.registration.notificationDrivers;
  for (const descriptor of notificationDrivers) {
    if (!/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(descriptor.key)
      || descriptor.supportedTypes.length < 1 || descriptor.supportedTypes.length > 16
      || new Set(descriptor.supportedTypes).size !== descriptor.supportedTypes.length
      || descriptor.supportedTypes.some((type) => !validNotificationTransport(type))
      || (descriptor.configurationMode !== 'manual' && descriptor.configurationMode !== 'managed')) {
      throw new Error(`Marketplace Plugin ${JSON.stringify(key)} has an invalid notification driver descriptor.`);
    }
  }
  for (const descriptor of registration.process.registration.managedConnections) {
    if (!/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(descriptor.providerKey)
      || !/^[a-z][a-z0-9]*(?:[._-][a-z0-9]+)+$/u.test(descriptor.driverKey)
      || descriptor.name.length < 1 || descriptor.name.length > 160
      || descriptor.supportedTypes.length < 1 || descriptor.supportedTypes.length > 8
      || new Set(descriptor.supportedTypes).size !== descriptor.supportedTypes.length
      || descriptor.supportedTypes.some((type) => !validNotificationTransport(type))
      || descriptor.artifactKinds.length < 1 || descriptor.artifactKinds.length > 2
      || new Set(descriptor.artifactKinds).size !== descriptor.artifactKinds.length
      || (descriptor.adminNotice !== undefined && descriptor.adminNotice.length > 500)) {
      throw new Error(`Marketplace Plugin ${JSON.stringify(key)} has an invalid connection descriptor.`);
    }
  }
}

function freezeMarketplaceRegistration(registration: MarketplacePluginRegistration): MarketplacePluginRegistration {
  return Object.freeze({
    manifest: Object.freeze({
      ...registration.manifest,
      allowedScopes: Object.freeze([...registration.manifest.allowedScopes]),
      dependencies: Object.freeze(registration.manifest.dependencies.map((dependency) => Object.freeze({ ...dependency }))),
    }),
    process: registration.process,
    ...(registration.ui ? { ui: Object.freeze({ ...registration.ui, screens: Object.freeze([...registration.ui.screens]) }) } : {}),
  });
}

function marketplaceDriverRegistrations(registration: MarketplacePluginRegistration): readonly PluginNotificationDriverRegistration[] {
  return Object.freeze(registration.process.registration.notificationDrivers.map((descriptor) => ({
    owner: registration.manifest.key,
    allowedScopes: registration.manifest.allowedScopes,
    registrar: (scope: NotificationDriverRegistrationScope) => {
      scope.register({
        key: descriptor.key,
        supportedTypes: descriptor.supportedTypes as unknown as NotificationChannelDriverRegistrationType,
        configurationMode: descriptor.configurationMode,
        ready: (channel) => channel.driverKey === descriptor.key && descriptor.supportedTypes.includes(channel.type),
        send: (channel, message, context) => registration.process.invoke({
          target: 'notificationDriver', key: descriptor.key, method: 'send',
          args: [channel, message], deadlineAt: context.deadlineAt, signal: context.signal,
        }).then((result) => normalizeDriverResult(result)),
      });
    },
  })));
}

function marketplaceConnectionRegistrations(registration: MarketplacePluginRegistration): readonly PluginManagedChannelConnectionRegistration[] {
  return Object.freeze(registration.process.registration.managedConnections.map((descriptor) => ({
    owner: registration.manifest.key,
    allowedScopes: registration.manifest.allowedScopes,
    registrar: (scope: ManagedChannelConnectionRegistrationScope) => {
      scope.register({
        providerKey: descriptor.providerKey,
        driverKey: descriptor.driverKey,
        name: descriptor.name,
        supportedTypes: descriptor.supportedTypes as unknown as readonly NotificationChannelConnectionType[],
        artifactKinds: descriptor.artifactKinds,
        community: descriptor.community,
        ...(descriptor.adminNotice === undefined ? {} : { adminNotice: descriptor.adminNotice }),
        status: (input) => registration.process.invoke({ target: 'managedConnection', key: descriptor.providerKey, method: 'status', args: [input], deadlineAt: Date.now() + 10_000 }).then(normalizeConnectionStatus),
        start: (input, value) => registration.process.invoke({ target: 'managedConnection', key: descriptor.providerKey, method: 'start', args: [input, value], deadlineAt: Date.now() + 10_000 }).then(normalizeConnectionStatus),
        disconnect: (input, revision) => registration.process.invoke({ target: 'managedConnection', key: descriptor.providerKey, method: 'disconnect', args: [input, revision], deadlineAt: Date.now() + 10_000 }).then(normalizeConnectionStatus),
      });
    },
  })));
}

function normalizeDriverResult(value: unknown): { providerMessageId?: string } {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The isolated Plugin returned an invalid driver result.');
  const providerMessageId = (value as { providerMessageId?: unknown }).providerMessageId;
  if (providerMessageId !== undefined && (typeof providerMessageId !== 'string' || providerMessageId.length > 512)) {
    throw new Error('The isolated Plugin returned an invalid provider message id.');
  }
  return providerMessageId === undefined ? {} : { providerMessageId };
}

function normalizeConnectionStatus(value: unknown): ManagedChannelConnectionStatus {
  if (!value || typeof value !== 'object' || Array.isArray(value)) throw new Error('The isolated Plugin returned an invalid connection status.');
  const status = value as Record<string, unknown>;
  if (typeof status.channelId !== 'string' || typeof status.status !== 'string'
    || !['disconnected', 'connecting', 'awaiting_artifact', 'connected'].includes(status.status)
    || (status.source !== 'platform' && status.source !== 'network')
    || typeof status.available !== 'boolean' || typeof status.revision !== 'string') {
    throw new Error('The isolated Plugin returned an invalid connection status.');
  }
  return value as ManagedChannelConnectionStatus;
}

type NotificationChannelConnectionType = NotificationTransport;
type NotificationChannelDriverRegistrationType = readonly NotificationTransport[];

function registerCorePostTypes(scope: { register_post_type(postType: string, args?: import('../post-type/types.ts').PostTypeArgs): PostTypeDefinition }): void {
  scope.register_post_type('post', {
    labels: { name: 'Posts', singular_name: 'Post', add_new_item: 'Add new post', edit_item: 'Edit post', view_item: 'View post', search_items: 'Search posts', not_found: 'No posts found' },
    capability_key: 'core.posts', public: true, rewrite: false, supports: ['title', 'editor', 'excerpt', 'author', 'thumbnail', 'comments', 'revisions'], taxonomies: ['category', 'tag'], menu_position: 100, menu_icon: 'dashicons-admin-post', show_in_rest: true,
  });
  scope.register_post_type('page', {
    labels: { name: 'Pages', singular_name: 'Page', add_new_item: 'Add new page', edit_item: 'Edit page', view_item: 'View page', search_items: 'Search pages', not_found: 'No pages found' },
    capability_key: 'core.pages', public: true, hierarchical: true, rewrite: false, supports: ['title', 'editor', 'excerpt', 'author', 'thumbnail', 'revisions', 'page-attributes'], menu_position: 200, menu_icon: 'dashicons-admin-page', show_in_rest: true,
  });
}

function freezeRegistration(registration: CompiledPluginRegistration): CompiledPluginRegistration {
  return Object.freeze({
    ...registration,
    manifest: Object.freeze({
      ...registration.manifest,
      allowedScopes: Object.freeze([...registration.manifest.allowedScopes]),
      dependencies: Object.freeze(registration.manifest.dependencies.map((dependency) => Object.freeze({ ...dependency }))),
    }),
  });
}

function validateRegistration(registration: CompiledPluginRegistration): void {
  const manifest = registration?.manifest;
  if (!manifest) {
    throw new Error('Compiled Plugin registration is invalid.');
  }
  validateExtensionIdentity(manifest, 'Plugin');
  if (registration.roleContribution && registration.roleContribution.owner !== manifest.key) {
    throw new Error(`Plugin ${JSON.stringify(manifest.key)} must own its role contribution.`);
  }
  for (const callback of [registration.registerContracts]) {
    if (callback !== undefined && typeof callback !== 'function') {
      throw new TypeError(`Plugin ${JSON.stringify(manifest.key)} contract registration is invalid.`);
    }
  }
}
