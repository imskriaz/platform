import type { PostTypeDefinition } from '@alumnicommons/api-client';
import {
  alumniCommonsThemeManifest,
  DEFAULT_THEME_KEY,
  type ThemePackageManifest,
} from '@alumnicommons/theme-alumnicommons/manifest';
import type { LanguageManifest } from '../languages/service.ts';
import type { PostTypeCatalog } from '../posts/types.ts';
import type { PackageManifest } from '../admin-roles-packages/types.ts';
import type { RoleCapabilityContribution } from '../roles/types.ts';
import type { RegisterCoreHooks } from '../extensions/core-hooks.ts';
import type {
  PackageNotificationDriverRegistration,
  RegisterNotificationDrivers,
} from '../channels/service.ts';
import type {
  ManagedChannelConnectionRegistrationScope,
} from '@alumnicommons/notification-contracts';
import { compilePostTypes, type PostTypeRegistrar } from '../post-type/index.ts';
import { compileBlocks, registerCoreBlocks, type BlockRegistrar, type BlockCatalog } from '../blocks/index.ts';
import { formsManifest, formsRoleContribution } from '../../modules/forms/manifest.ts';
import { profileManifest, profileRoleContribution } from '../../modules/profile/manifest.ts';
import { membershipsManifest, membershipsRoleContribution } from '../../modules/memberships/manifest.ts';
export type RegisterManagedChannelConnections = (
  scope: ManagedChannelConnectionRegistrationScope,
) => void;

export type PackageManagedChannelConnectionRegistration = {
  owner: string;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  registrar: RegisterManagedChannelConnections;
};

export type CompiledModuleRegistration = {
  type: 'module';
  manifest: PackageManifest & { type: 'module' };
  roleContribution?: RoleCapabilityContribution;
  registerPostTypes?: PostTypeRegistrar;
  registerBlocks?: BlockRegistrar;
  registerCoreHooks?: RegisterCoreHooks;
  registerNotificationDrivers?: RegisterNotificationDrivers;
  registerManagedChannelConnections?: RegisterManagedChannelConnections;
};

export type CompiledThemeRegistration = {
  type: 'theme';
  manifest: CompiledThemeManifest;
};

export type CompiledLanguageRegistration = {
  type: 'language';
  manifest: LanguageManifest;
};

export type CompiledPackageRegistration =
  | CompiledModuleRegistration
  | CompiledThemeRegistration
  | CompiledLanguageRegistration;

export type CompiledThemeManifest = ThemePackageManifest;

export { DEFAULT_THEME_KEY } from '@alumnicommons/theme-alumnicommons/manifest';

export class CompiledPackageCatalog implements PostTypeCatalog {
  private readonly postTypeDefinitions: readonly PostTypeDefinition[];
  private readonly blockCatalog: BlockCatalog;
  private readonly languageDefinitions: readonly LanguageManifest[];
  private readonly packageDefinitions: readonly PackageManifest[];
  private readonly themeDefinitions: readonly CompiledThemeManifest[];
  private readonly roleCapabilityContributions: readonly RoleCapabilityContribution[];
  private readonly coreHookRegistrationsValue: readonly RegisterCoreHooks[];
  private readonly notificationDriverRegistrationsValue: readonly PackageNotificationDriverRegistration[];
  private readonly managedConnectionRegistrationsValue: readonly PackageManagedChannelConnectionRegistration[];

  constructor(packages: readonly CompiledPackageRegistration[]) {
    for (const registration of packages) validateCompiledRegistration(registration);
    validatePackageGraph(packages);
    const languageDefinitions = packages.flatMap((registration) =>
      registration.type === 'language' ? [freezeLanguageManifest(registration.manifest)] : []);
    const themeDefinitions = packages.flatMap((registration) =>
      registration.type === 'theme' ? [freezeThemeManifest(registration.manifest)] : []);
    const defaultThemes = themeDefinitions.filter((theme) => theme.theme.isDefault);
    if (defaultThemes.length !== 1) throw new Error('The compiled package catalog must declare exactly one default theme.');

    // Registrars are installed code. Run them only after every manifest and dependency
    // has passed the deterministic, side-effect-free catalog preflight above.
    this.postTypeDefinitions = compilePostTypes(registerCorePostTypes, packages.flatMap((registration) =>
      registration.type === 'module' && registration.registerPostTypes
        ? [{ owner: registration.manifest.key, registrar: registration.registerPostTypes }]
        : []));
    this.blockCatalog = compileBlocks(registerCoreBlocks, packages.flatMap((registration) =>
      registration.type === 'module' && registration.registerBlocks
        ? [{ owner: registration.manifest.key, registrar: registration.registerBlocks }]
        : []));
    this.languageDefinitions = Object.freeze(languageDefinitions);
    this.themeDefinitions = Object.freeze(themeDefinitions);
    this.roleCapabilityContributions = Object.freeze(packages.flatMap((registration) =>
      registration.type === 'module' && registration.roleContribution
        ? [registration.roleContribution]
        : []));
    this.coreHookRegistrationsValue = Object.freeze(packages.flatMap((registration) =>
      registration.type === 'module' && registration.registerCoreHooks
        ? [registration.registerCoreHooks]
        : []));
    this.notificationDriverRegistrationsValue = Object.freeze(packages.flatMap((registration) =>
      registration.type === 'module' && registration.registerNotificationDrivers
        ? [{
            owner: registration.manifest.key,
            allowedScopes: registration.manifest.allowedScopes,
            registrar: registration.registerNotificationDrivers,
          }]
        : []));
    this.managedConnectionRegistrationsValue = Object.freeze(packages.flatMap((registration) =>
      registration.type === 'module' && registration.registerManagedChannelConnections
        ? [{
            owner: registration.manifest.key,
            allowedScopes: registration.manifest.allowedScopes,
            registrar: registration.registerManagedChannelConnections,
          }]
        : []));
    this.packageDefinitions = Object.freeze([
      ...this.languageDefinitions.map((language) => Object.freeze({
        key: language.key,
        type: 'language' as const,
        name: language.name,
        summary: `${language.name} language package.`,
        version: '1.0.0',
        hostApi: 1,
        allowedScopes: Object.freeze([...language.allowedScopes]),
        dependencies: Object.freeze([]),
        language: Object.freeze({ locale: language.locale, pathSegment: language.pathSegment }),
      })),
      ...this.themeDefinitions,
      ...packages.flatMap((registration) => registration.type === 'module'
        ? [freezePackageManifest(registration.manifest)]
        : []),
    ]);
  }

  types(): readonly PostTypeDefinition[] {
    return this.postTypeDefinitions;
  }

  blocks(): BlockCatalog {
    return this.blockCatalog;
  }

  languages(): readonly LanguageManifest[] {
    return this.languageDefinitions;
  }

  themes(): readonly CompiledThemeManifest[] {
    return this.themeDefinitions;
  }

  defaultTheme(): CompiledThemeManifest {
    return this.themeDefinitions.find((theme) => theme.theme.isDefault)!;
  }

  manifests(): readonly PackageManifest[] {
    return this.packageDefinitions;
  }

  roleContributions(): readonly RoleCapabilityContribution[] {
    return this.roleCapabilityContributions;
  }

  coreHookRegistrations(): readonly RegisterCoreHooks[] {
    return this.coreHookRegistrationsValue;
  }

  notificationDriverRegistrations(): readonly PackageNotificationDriverRegistration[] {
    return this.notificationDriverRegistrationsValue;
  }

  managedConnectionRegistrations(): readonly PackageManagedChannelConnectionRegistration[] {
    return this.managedConnectionRegistrationsValue;
  }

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

export const builtInPackageRegistrations = Object.freeze([
  {
    type: 'theme',
    manifest: alumniCommonsThemeManifest,
  },
  {
    type: 'module',
    manifest: formsManifest,
    roleContribution: formsRoleContribution,
  },
  {
    type: 'module',
    manifest: profileManifest,
    roleContribution: profileRoleContribution,
  },
  {
    type: 'module',
    manifest: membershipsManifest,
    roleContribution: membershipsRoleContribution,
  },
  {
    type: 'language',
    manifest: {
      key: 'english',
      name: 'English',
      locale: 'en',
      pathSegment: 'en',
      allowedScopes: ['platform', 'network', 'site'],
    },
  },
  {
    type: 'language',
    manifest: {
      key: 'bangla',
      name: 'Bangla',
      locale: 'bn',
      pathSegment: 'bn',
      allowedScopes: ['platform', 'network', 'site'],
    },
  },
] satisfies readonly CompiledPackageRegistration[]);

let catalog: CompiledPackageCatalog | undefined;

export function compiledPackageCatalog(): CompiledPackageCatalog {
  catalog ??= new CompiledPackageCatalog(builtInPackageRegistrations);
  return catalog;
}

function freezeThemeManifest(manifest: CompiledThemeManifest): CompiledThemeManifest {
  return Object.freeze({
    ...manifest,
    allowedScopes: Object.freeze([...manifest.allowedScopes]),
    dependencies: Object.freeze([...(manifest.dependencies ?? [])]),
    theme: Object.freeze({ ...manifest.theme }),
  });
}

function freezePackageManifest(manifest: PackageManifest): PackageManifest {
  return Object.freeze({
    ...manifest,
    allowedScopes: Object.freeze([...manifest.allowedScopes]),
    dependencies: Object.freeze([...(manifest.dependencies ?? [])]),
  });
}

function freezeLanguageManifest(manifest: LanguageManifest): LanguageManifest {
  return Object.freeze({
    ...manifest,
    allowedScopes: Object.freeze([...manifest.allowedScopes]),
  });
}

function validateCompiledRegistration(registration: CompiledPackageRegistration): void {
  if (!registration || typeof registration !== 'object' || Array.isArray(registration)
    || !registration.manifest || typeof registration.manifest !== 'object') {
    throw new Error('Compiled package registration is invalid.');
  }
  const type = (registration as { type?: unknown }).type;
  if (registration.type === 'module') {
    validatePackageManifest(registration.manifest);
    if (registration.manifest.type !== 'module' || registration.manifest.language !== undefined) {
      throw new Error(`Compiled module registration ${JSON.stringify(registration.manifest.key)} is invalid.`);
    }
    for (const registrar of [
      registration.registerPostTypes,
      registration.registerBlocks,
      registration.registerCoreHooks,
      registration.registerNotificationDrivers,
      registration.registerManagedChannelConnections,
    ]) {
      if (registrar !== undefined && typeof registrar !== 'function') {
        throw new Error(`Compiled module registration ${JSON.stringify(registration.manifest.key)} is invalid.`);
      }
    }
    if (registration.roleContribution && registration.roleContribution.owner !== registration.manifest.key) {
      throw new Error(`Module ${JSON.stringify(registration.manifest.key)} must own its role contribution.`);
    }
    return;
  }
  if (registration.type === 'theme') {
    validatePackageManifest(registration.manifest);
    if (
      registration.manifest.type !== 'theme'
      || !registration.manifest.theme
      || !Number.isSafeInteger(registration.manifest.theme.slotApiVersion)
      || registration.manifest.theme.slotApiVersion < 1
    ) {
      throw new Error(`Compiled theme registration ${JSON.stringify(registration.manifest.key)} is invalid.`);
    }
    return;
  }
  if (type === 'language') {
    const manifest = registration.manifest;
    if (!validPackageKey(manifest.key)
      || !safeText(manifest.name, 160)
      || !Array.isArray(manifest.allowedScopes)
      || !validScopes(manifest.allowedScopes)
      || typeof manifest.locale !== 'string'
      || manifest.locale.length < 2
      || manifest.locale.length > 20
      || typeof manifest.pathSegment !== 'string'
      || !/^[a-z][a-z0-9-]{0,19}$/u.test(manifest.pathSegment)) {
      throw new Error(`Compiled language registration ${JSON.stringify(manifest.key)} is invalid.`);
    }
    return;
  }
  throw new Error(`Compiled package registration type ${JSON.stringify(type)} is invalid.`);
}

function validatePackageManifest(manifest: PackageManifest): void {
  if (!validPackageKey(manifest.key)
    || !safeText(manifest.name, 160)
    || !safeText(manifest.summary, 500)
    || typeof manifest.version !== 'string'
    || !/^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u.test(manifest.version)
    || manifest.hostApi !== 1
    || !Array.isArray(manifest.allowedScopes)
    || !validScopes(manifest.allowedScopes)
    || (manifest.dependencies !== undefined && !Array.isArray(manifest.dependencies))) {
    throw new Error(`Compiled package manifest ${JSON.stringify(manifest.key)} is invalid.`);
  }
  const dependencies = manifest.dependencies ?? [];
  if (dependencies.length > 50 || dependencies.some((dependency) => (
    !dependency
    || typeof dependency !== 'object'
    || !validPackageKey(dependency.key)
    || typeof dependency.version !== 'string'
    || dependency.version.length < 1
    || dependency.version.length > 100
  ))) {
    throw new Error(`Compiled package manifest ${JSON.stringify(manifest.key)} is invalid.`);
  }
}

function validPackageKey(value: unknown): value is string {
  return typeof value === 'string'
    && value.length <= 80
    && /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u.test(value);
}

function validScopes(value: readonly unknown[]): boolean {
  return value.length >= 1
    && value.length <= 3
    && new Set(value).size === value.length
    && value.every((scope) => scope === 'platform' || scope === 'network' || scope === 'site');
}

function safeText(value: unknown, maximum: number): value is string {
  return typeof value === 'string'
    && value.length >= 1
    && value.length <= maximum
    && value.trim() === value
    && !/[\u0000-\u001F\u007F]/u.test(value);
}

function validatePackageGraph(packages: readonly CompiledPackageRegistration[]): void {
  const manifests = new Map<string, { version: string; dependencies: readonly { key: string; version: string }[] }>();
  for (const registration of packages) {
    const key = registration.manifest.key;
    if (manifests.has(key)) throw new Error(`Duplicate compiled package key "${key}".`);
    const version = registration.type === 'language' ? '1.0.0' : registration.manifest.version;
    const dependencies = registration.type === 'language' ? [] : (registration.manifest.dependencies ?? []);
    manifests.set(key, { version, dependencies });
  }

  for (const key of [...manifests.keys()].sort()) {
    const dependencies = manifests.get(key)!.dependencies;
    const seen = new Set<string>();
    for (const dependency of dependencies) {
      if (seen.has(dependency.key)) throw new Error(`Compiled package "${key}" declares duplicate dependency "${dependency.key}".`);
      seen.add(dependency.key);
      const installed = manifests.get(dependency.key);
      if (!installed) throw new Error(`Compiled package dependency "${dependency.key}" required by "${key}" is missing.`);
      if (installed.version !== dependency.version) {
        throw new Error(`Compiled package dependency "${dependency.key}" required by "${key}" has an incompatible version.`);
      }
    }
  }

  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (key: string, path: readonly string[]): void => {
    if (visiting.has(key)) throw new Error(`Compiled package dependency cycle: ${[...path, key].join(' -> ')}.`);
    if (visited.has(key)) return;
    visiting.add(key);
    const dependencyKeys = manifests.get(key)!.dependencies.map(({ key: dependencyKey }) => dependencyKey).sort();
    for (const dependencyKey of dependencyKeys) visit(dependencyKey, [...path, key]);
    visiting.delete(key);
    visited.add(key);
  };
  for (const key of [...manifests.keys()].sort()) visit(key, []);
}
