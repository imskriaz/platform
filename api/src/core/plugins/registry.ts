import type { PostTypeDefinition } from '@alumnicommons/api-client';
import type { ManagedChannelConnectionRegistrationScope } from '@alumnicommons/notification-contracts';
import { compileBlocks, registerCoreBlocks, type BlockCatalog, type BlockRegistrar } from '../blocks/index.ts';
import type { PluginNotificationDriverRegistration, RegisterNotificationDrivers } from '../channels/service.ts';
import type { RegisterCoreHooks } from '../extensions/core-hooks.ts';
import { compilePostTypes, type PostTypeRegistrar } from '../post-type/index.ts';
import type { PostTypeCatalog } from '../posts/types.ts';
import type { RoleCapabilityContribution } from '../roles/types.ts';
import { formsManifest, formsRoleContribution } from '../../plugins/forms/manifest.ts';
import { membershipsManifest, membershipsRoleContribution } from '../../plugins/memberships/manifest.ts';
import { profileManifest, profileRoleContribution } from '../../plugins/profile/manifest.ts';
import type { PluginManifest } from './types.ts';

export type RegisterManagedChannelConnections = (scope: ManagedChannelConnectionRegistrationScope) => void;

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
}>;

export class CompiledPluginRegistry implements PostTypeCatalog {
  readonly #registrations: readonly CompiledPluginRegistration[];
  readonly #postTypes: readonly PostTypeDefinition[];
  readonly #blocks: BlockCatalog;

  constructor(registrations: readonly CompiledPluginRegistration[]) {
    registrations.forEach(validateRegistration);
    validateDependencyGraph(registrations.map(({ manifest }) => manifest));
    this.#registrations = Object.freeze(registrations.map(freezeRegistration));
    this.#postTypes = compilePostTypes(registerCorePostTypes, this.#registrations.flatMap((registration) => (
      registration.registerPostTypes
        ? [{ owner: registration.manifest.key, registrar: registration.registerPostTypes }]
        : []
    )));
    this.#blocks = compileBlocks(registerCoreBlocks, this.#registrations.flatMap((registration) => (
      registration.registerBlocks
        ? [{ owner: registration.manifest.key, registrar: registration.registerBlocks }]
        : []
    )));
  }

  types(): readonly PostTypeDefinition[] { return this.#postTypes; }
  blocks(): BlockCatalog { return this.#blocks; }
  manifests(): readonly PluginManifest[] { return this.#registrations.map(({ manifest }) => manifest); }
  roleContributions(): readonly RoleCapabilityContribution[] {
    return Object.freeze(this.#registrations.flatMap(({ roleContribution }) => roleContribution ? [roleContribution] : []));
  }
  coreHookRegistrations(): readonly RegisterCoreHooks[] {
    return Object.freeze(this.#registrations.flatMap(({ registerCoreHooks }) => registerCoreHooks ? [registerCoreHooks] : []));
  }
  notificationDriverRegistrations(): readonly PluginNotificationDriverRegistration[] {
    return Object.freeze(this.#registrations.flatMap((registration) => registration.registerNotificationDrivers ? [{
      owner: registration.manifest.key,
      allowedScopes: registration.manifest.allowedScopes,
      registrar: registration.registerNotificationDrivers,
    }] : []));
  }
  managedConnectionRegistrations(): readonly PluginManagedChannelConnectionRegistration[] {
    return Object.freeze(this.#registrations.flatMap((registration) => registration.registerManagedChannelConnections ? [{
      owner: registration.manifest.key,
      allowedScopes: registration.manifest.allowedScopes,
      registrar: registration.registerManagedChannelConnections,
    }] : []));
  }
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

function registerCorePostTypes(scope: { register_post_type(postType: string, args?: import('../post-type/types.ts').WordPressPostTypeArgs): PostTypeDefinition }): void {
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
  if (!manifest || !validKey(manifest.key) || !safeText(manifest.name, 160) || !safeText(manifest.summary, 500)
    || !validVersion(manifest.version) || manifest.hostApi !== 1 || !validScopes(manifest.allowedScopes)
    || !Array.isArray(manifest.dependencies) || manifest.dependencies.length > 50) {
    throw new Error(`Compiled Plugin registration ${JSON.stringify(manifest?.key)} is invalid.`);
  }
  if (manifest.dependencies.some((dependency) => !validKey(dependency.key) || !validVersion(dependency.version))) {
    throw new Error(`Compiled Plugin registration ${JSON.stringify(manifest.key)} has an invalid dependency.`);
  }
  if (registration.roleContribution && registration.roleContribution.owner !== manifest.key) {
    throw new Error(`Plugin ${JSON.stringify(manifest.key)} must own its role contribution.`);
  }
}

function validateDependencyGraph(manifests: readonly PluginManifest[]): void {
  const byKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  if (byKey.size !== manifests.length) throw new Error('Compiled Plugin keys must be unique.');
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (manifest: PluginManifest): void => {
    if (visiting.has(manifest.key)) throw new Error(`Compiled Plugin dependency cycle includes ${manifest.key}.`);
    if (visited.has(manifest.key)) return;
    visiting.add(manifest.key);
    for (const dependency of manifest.dependencies) {
      const installed = byKey.get(dependency.key);
      if (!installed || installed.version !== dependency.version) {
        throw new Error(`Plugin ${manifest.key} requires unavailable dependency ${dependency.key}.`);
      }
      visit(installed);
    }
    visiting.delete(manifest.key);
    visited.add(manifest.key);
  };
  manifests.forEach(visit);
}

function validKey(value: unknown): value is string {
  return typeof value === 'string' && value.length <= 80 && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value);
}
function validVersion(value: unknown): value is string {
  return typeof value === 'string' && /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u.test(value);
}
function validScopes(value: readonly unknown[]): boolean {
  return value.length >= 1 && value.length <= 3 && new Set(value).size === value.length
    && value.every((scope) => scope === 'platform' || scope === 'network' || scope === 'site');
}
function safeText(value: unknown, maximum: number): value is string {
  return typeof value === 'string' && value.length >= 1 && value.length <= maximum && value.trim() === value
    && !/[\u0000-\u001F\u007F]/u.test(value);
}
