import type { PostTypeDefinition } from '@alumnicommons/api-client';
import type { ManagedChannelConnectionRegistrationScope } from '@alumnicommons/notification-contracts';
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
import { validateExtensionDependencyGraph, validateExtensionIdentity } from '@alumnicommons/extensions';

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
    validateExtensionDependencyGraph(registrations.map(({ manifest }) => manifest), 'Plugin');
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
  coreHookRegistrations(): readonly CoreHookRegistration[] {
    return Object.freeze(this.#registrations.flatMap(({ manifest, registerCoreHooks }) => registerCoreHooks ? [{
      owner: manifest.key,
      register: registerCoreHooks,
    }] : []));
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
  if (!manifest) {
    throw new Error('Compiled Plugin registration is invalid.');
  }
  validateExtensionIdentity(manifest, 'Plugin');
  if (registration.roleContribution && registration.roleContribution.owner !== manifest.key) {
    throw new Error(`Plugin ${JSON.stringify(manifest.key)} must own its role contribution.`);
  }
}
