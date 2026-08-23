import type { PostTypeDefinition } from '@alumnicommons/api-client';
import type { PostTypeRegistrar, PostTypeRegistrationScope, WordPressPostTypeArgs, WordPressPostTypeLabels, WordPressPostTypeRewrite } from './types.ts';

const POST_TYPE_KEY = /^[a-z][a-z0-9]*(?:[.-][a-z0-9]+)*$/u;
const MENU_KEY = /^[a-z][a-z0-9]*(?:[-_][a-z0-9]+)*$/u;
const MAXIMUM_POST_TYPES = 1_000;

type RegistryState = { definitions: PostTypeDefinition[]; keys: Set<string> };

export function createPostTypeRegistry(owner = 'core', state: RegistryState = { definitions: [], keys: new Set<string>() }): PostTypeRegistrationScope & { definitions(): readonly PostTypeDefinition[] } {
  const register_post_type = (postType: string, args: WordPressPostTypeArgs = {}): PostTypeDefinition => {
    if (!POST_TYPE_KEY.test(postType) || postType.length > 60) throw new TypeError('The post type key is invalid.');
    if (state.keys.has(postType)) throw new Error(`Post type ${JSON.stringify(postType)} is registered more than once.`);
    if (state.definitions.length >= MAXIMUM_POST_TYPES) throw new RangeError('The compiled post type registry exceeds its bound.');
    const definition = normalizePostType(postType, args, owner);
    state.keys.add(postType);
    state.definitions.push(definition);
    return definition;
  };
  return Object.freeze({
    register_post_type,
    definitions: () => Object.freeze(state.definitions.map((definition) => definition)),
  });
}

export function compilePostTypes(
  coreRegistrar: PostTypeRegistrar,
  packageRegistrars: readonly Readonly<{ owner: string; registrar: PostTypeRegistrar }>[],
): readonly PostTypeDefinition[] {
  const state: RegistryState = { definitions: [], keys: new Set<string>() };
  coreRegistrar(createPostTypeRegistry('core', state));
  for (const { owner, registrar } of packageRegistrars) registrar(createPostTypeRegistry(owner, state));
  return Object.freeze(state.definitions.map(cloneDefinition));
}

function normalizePostType(postType: string, args: WordPressPostTypeArgs, owner: string): PostTypeDefinition {
  const publicValue = args.public ?? false;
  const showUi = args.show_ui ?? publicValue;
  const showInMenu = args.show_in_menu ?? showUi;
  const rewriteBase = rewriteSlug(args.rewrite, postType);
  const menuPosition = args.menu_position ?? null;
  const labels = normalizeLabels(postType, args.labels);
  const capabilityKey = args.capability_key ?? `${owner}.${postType}`;
  return Object.freeze({
    key: postType,
    owner,
    labels: Object.freeze(labels),
    capability_key: capabilityKey,
    public: publicValue,
    hierarchical: args.hierarchical ?? false,
    rewrite_base: rewriteBase,
    editor_features: Object.freeze([...(args.supports ?? [])]) as string[],
    taxonomies: Object.freeze([...(args.taxonomies ?? [])]) as string[],
    menu_order: menuPosition ?? 100,
    description: args.description ?? '',
    show_ui: showUi,
    show_in_menu: showInMenu,
    show_in_nav_menus: args.show_in_nav_menus ?? publicValue,
    show_in_admin_bar: args.show_in_admin_bar ?? (typeof showInMenu === 'boolean' ? showInMenu : true),
    show_in_rest: args.show_in_rest ?? false,
    rest_base: args.rest_base ?? postType,
    menu_position: menuPosition,
    menu_icon: args.menu_icon ?? null,
    has_archive: args.has_archive ?? false,
  });
}


function normalizeLabels(postType: string, input?: WordPressPostTypeLabels): PostTypeDefinition['labels'] {
  const singular = input?.singular_name ?? humanize(postType);
  const plural = input?.name ?? `${singular}s`;
  return {
    name: plural,
    singular_name: singular,
    add_new_item: input?.add_new_item ?? `Add ${singular.toLocaleLowerCase()}`,
    edit_item: input?.edit_item ?? `Edit ${singular.toLocaleLowerCase()}`,
    view_item: input?.view_item ?? `View ${singular.toLocaleLowerCase()}`,
    search_items: input?.search_items ?? `Search ${plural.toLocaleLowerCase()}`,
    not_found: input?.not_found ?? `No ${plural.toLocaleLowerCase()} found`,
  };
}

function rewriteSlug(rewrite: WordPressPostTypeRewrite | undefined, postType: string): string {
  if (rewrite === false) return '';
  const slug = typeof rewrite === 'string' ? rewrite : typeof rewrite === 'object' ? rewrite.slug ?? postType : postType;
  if (slug !== '' && !MENU_KEY.test(slug)) throw new TypeError('The post type rewrite slug is invalid.');
  return slug;
}

function humanize(value: string): string {
  return value.split(/[._-]/u).map((part) => part ? `${part[0]!.toUpperCase()}${part.slice(1)}` : part).join(' ');
}

function cloneDefinition(definition: PostTypeDefinition): PostTypeDefinition {
  return Object.freeze({
    ...definition,
    labels: Object.freeze({ ...definition.labels }),
    editor_features: Object.freeze([...definition.editor_features]) as string[],
    taxonomies: Object.freeze([...definition.taxonomies]) as string[],
  });
}
