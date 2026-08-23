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
import { formsManifest, formsRoleContribution } from '../../modules/forms/manifest.ts';

export type CompiledModuleRegistration = {
  type: 'module';
  manifest: PackageManifest & { type: 'module' };
  roleContribution?: RoleCapabilityContribution;
  postTypes?: readonly PostTypeDefinition[];
  registerCoreHooks?: RegisterCoreHooks;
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
  private readonly languageDefinitions: readonly LanguageManifest[];
  private readonly packageDefinitions: readonly PackageManifest[];
  private readonly themeDefinitions: readonly CompiledThemeManifest[];
  private readonly roleCapabilityContributions: readonly RoleCapabilityContribution[];
  private readonly coreHookRegistrationsValue: readonly RegisterCoreHooks[];

  constructor(
    postTypes: readonly PostTypeDefinition[],
    packages: readonly CompiledPackageRegistration[],
  ) {
    for (const registration of packages) validateCompiledRegistration(registration);
    this.postTypeDefinitions = freezePostTypes(postTypes, packages);
    this.languageDefinitions = Object.freeze(packages.flatMap((registration) =>
      registration.type === 'language' ? [freezeLanguageManifest(registration.manifest)] : []));
    this.themeDefinitions = Object.freeze(packages.flatMap((registration) =>
      registration.type === 'theme' ? [freezeThemeManifest(registration.manifest)] : []));
    const packageKeys = new Set<string>();
    for (const registration of packages) {
      const key = registration.manifest.key;
      if (packageKeys.has(key)) throw new Error(`Duplicate compiled package key "${key}".`);
      packageKeys.add(key);
    }
    this.roleCapabilityContributions = Object.freeze(packages.flatMap((registration) =>
      registration.type === 'module' && registration.roleContribution
        ? [registration.roleContribution]
        : []));
    this.coreHookRegistrationsValue = Object.freeze(packages.flatMap((registration) =>
      registration.type === 'module' && registration.registerCoreHooks
        ? [registration.registerCoreHooks]
        : []));
    const defaultThemes = this.themeDefinitions.filter((theme) => theme.theme.isDefault);
    if (defaultThemes.length !== 1) throw new Error('The compiled package catalog must declare exactly one default theme.');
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
}

const corePostTypes = Object.freeze([
  {
    key: 'post',
    owner: 'core',
    labels: {
      name: 'Posts',
      singular_name: 'Post',
      add_new_item: 'Add new post',
      edit_item: 'Edit post',
      view_item: 'View post',
      search_items: 'Search posts',
      not_found: 'No posts found',
    },
    capability_key: 'core.posts',
    public: true,
    hierarchical: false,
    rewrite_base: '',
    editor_features: ['title', 'editor', 'excerpt', 'author', 'revisions'],
    taxonomies: ['category', 'tag'],
    menu_order: 100,
  },
  {
    key: 'page',
    owner: 'core',
    labels: {
      name: 'Pages',
      singular_name: 'Page',
      add_new_item: 'Add new page',
      edit_item: 'Edit page',
      view_item: 'View page',
      search_items: 'Search pages',
      not_found: 'No pages found',
    },
    capability_key: 'core.pages',
    public: true,
    hierarchical: true,
    rewrite_base: '',
    editor_features: ['title', 'editor', 'excerpt', 'author', 'revisions', 'page-attributes'],
    taxonomies: [],
    menu_order: 200,
  },
] satisfies readonly PostTypeDefinition[]);

const compiledPackages = Object.freeze([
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
  catalog ??= new CompiledPackageCatalog(corePostTypes, compiledPackages);
  return catalog;
}

function clonePostType(definition: PostTypeDefinition): PostTypeDefinition {
  return Object.freeze({
    ...definition,
    labels: Object.freeze({ ...definition.labels }),
    editor_features: Object.freeze([...definition.editor_features]) as string[],
    taxonomies: Object.freeze([...definition.taxonomies]) as string[],
  });
}

function freezePostTypes(
  coreDefinitions: readonly PostTypeDefinition[],
  packages: readonly CompiledPackageRegistration[],
): readonly PostTypeDefinition[] {
  const definitions = [
    ...coreDefinitions,
    ...packages.flatMap((registration) => registration.type === 'module' ? [...(registration.postTypes ?? [])] : []),
  ];
  const seen = new Set<string>();
  for (const definition of definitions) {
    if (!/^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u.test(definition.key) || seen.has(definition.key)) {
      throw new Error(`Duplicate or invalid compiled post type ${JSON.stringify(definition.key)}.`);
    }
    seen.add(definition.key);
    if (!definition.owner || !definition.capability_key) {
      throw new Error(`Compiled post type ${JSON.stringify(definition.key)} is missing ownership or capability.`);
    }
  }
  for (const registration of packages) {
    if (registration.type !== 'module') continue;
    for (const definition of registration.postTypes ?? []) {
      if (definition.owner !== registration.manifest.key) {
        throw new Error(`Module ${JSON.stringify(registration.manifest.key)} must own its post type ${JSON.stringify(definition.key)}.`);
      }
    }
  }
  return Object.freeze(definitions.map(clonePostType));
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
  const type = (registration as { type?: unknown }).type;
  if (registration.type === 'module') {
    if (registration.manifest.type !== 'module' || registration.manifest.language !== undefined) {
      throw new Error(`Compiled module registration ${JSON.stringify(registration.manifest.key)} is invalid.`);
    }
    if (registration.roleContribution && registration.roleContribution.owner !== registration.manifest.key) {
      throw new Error(`Module ${JSON.stringify(registration.manifest.key)} must own its role contribution.`);
    }
    return;
  }
  if (registration.type === 'theme') {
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
  if (type === 'language') return;
  throw new Error(`Compiled package registration type ${JSON.stringify(type)} is invalid.`);
}
