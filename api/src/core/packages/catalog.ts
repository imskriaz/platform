import type { PostTypeDefinition } from '@alumnicommons/api-client';
import { alumniCommonsThemeManifest, DEFAULT_THEME_KEY } from '@alumnicommons/theme-alumnicommons/manifest';
import type { LanguageManifest } from '../languages/service.ts';
import type { PostTypeCatalog } from '../posts/types.ts';
import type { PackageManifest } from '../admin-roles-packages/types.ts';
import type { RoleCapabilityContribution } from '../roles/types.ts';
import { formsManifest, formsRoleContribution } from '../../modules/forms/manifest.ts';

export type CompiledThemeRegistration = Omit<PackageManifest, 'key' | 'type' | 'language'> & {
  theme: CompiledThemeManifest['theme'];
};

export type CompiledPackageRegistration = {
  key: string;
  language?: Omit<LanguageManifest, 'key'>;
  theme?: CompiledThemeRegistration;
  manifest?: Omit<PackageManifest, 'key'>;
  roleContribution?: RoleCapabilityContribution;
};

export type CompiledThemeManifest = PackageManifest & {
  type: 'theme';
  theme: Readonly<{ isDefault: boolean }>;
};

export { DEFAULT_THEME_KEY } from '@alumnicommons/theme-alumnicommons/manifest';

export class CompiledPackageCatalog implements PostTypeCatalog {
  private readonly postTypeDefinitions: readonly PostTypeDefinition[];
  private readonly languageDefinitions: readonly LanguageManifest[];
  private readonly packageDefinitions: readonly PackageManifest[];
  private readonly themeDefinitions: readonly CompiledThemeManifest[];
  private readonly roleCapabilityContributions: readonly RoleCapabilityContribution[];

  constructor(
    postTypes: readonly PostTypeDefinition[],
    packages: readonly CompiledPackageRegistration[],
  ) {
    this.postTypeDefinitions = Object.freeze(postTypes.map(clonePostType));
    this.languageDefinitions = Object.freeze(packages.flatMap((registration) => {
      if (!registration.language) return [];
      return [Object.freeze({ key: registration.key, ...registration.language })];
    }));
    this.themeDefinitions = Object.freeze(packages.flatMap((registration) => {
      if (!registration.theme) return [];
      return [freezeThemeManifest({ key: registration.key, type: 'theme', ...registration.theme })];
    }));
    const packageKeys = new Set<string>();
    for (const registration of packages) {
      if (packageKeys.has(registration.key)) throw new Error(`Duplicate compiled package key "${registration.key}".`);
      packageKeys.add(registration.key);
    }
    this.roleCapabilityContributions = Object.freeze(packages.flatMap((registration) =>
      registration.roleContribution ? [registration.roleContribution] : []));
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
      ...packages.flatMap((registration) => registration.manifest
        ? [freezePackageManifest({ key: registration.key, ...registration.manifest })]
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
  themeRegistration(alumniCommonsThemeManifest),
  {
    key: formsManifest.key,
    manifest: withoutKey(formsManifest),
    roleContribution: formsRoleContribution,
  },
  {
    key: 'english',
    language: {
      name: 'English',
      locale: 'en',
      pathSegment: 'en',
      allowedScopes: ['platform', 'network', 'site'],
    },
  },
  {
    key: 'bangla',
    language: {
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

function withoutKey(manifest: PackageManifest): Omit<PackageManifest, 'key'> {
  const { key: _key, ...definition } = manifest;
  return definition;
}

function themeRegistration(manifest: CompiledThemeManifest): CompiledPackageRegistration {
  const { key, type: _type, ...theme } = manifest;
  return { key, theme };
}
