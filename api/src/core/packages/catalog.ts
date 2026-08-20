import type { PostTypeDefinition } from '@alumnicommons/api-client';
import type { LanguageManifest } from '../languages/service.ts';
import type { PostTypeCatalog } from '../posts/types.ts';
import type { PackageManifest } from '../admin-roles-packages/types.ts';

export type CompiledPackageRegistration = {
  key: string;
  language?: Omit<LanguageManifest, 'key'>;
};

export class CompiledPackageCatalog implements PostTypeCatalog {
  private readonly postTypeDefinitions: readonly PostTypeDefinition[];
  private readonly languageDefinitions: readonly LanguageManifest[];

  constructor(
    postTypes: readonly PostTypeDefinition[],
    packages: readonly CompiledPackageRegistration[],
  ) {
    this.postTypeDefinitions = Object.freeze(postTypes.map(clonePostType));
    this.languageDefinitions = Object.freeze(packages.flatMap((registration) => {
      if (!registration.language) return [];
      return [Object.freeze({ key: registration.key, ...registration.language })];
    }));
  }

  types(): readonly PostTypeDefinition[] {
    return this.postTypeDefinitions;
  }

  languages(): readonly LanguageManifest[] {
    return this.languageDefinitions;
  }

  manifests(): readonly PackageManifest[] {
    return Object.freeze(this.languageDefinitions.map((language) => Object.freeze({
      key: language.key,
      type: 'language' as const,
      name: language.name,
      summary: `${language.name} language package.`,
      version: '1.0.0',
      hostApi: 1,
      allowedScopes: Object.freeze([...language.allowedScopes]),
      dependencies: Object.freeze([]),
      language: Object.freeze({ locale: language.locale, pathSegment: language.pathSegment }),
    })));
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
