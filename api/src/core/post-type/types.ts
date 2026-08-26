import type { PostTypeDefinition } from '@platform/api-client';

export type PostTypeLabels = Partial<PostTypeDefinition['labels']> & {
  name?: string;
  singular_name?: string;
};

export type PostTypeRewrite = boolean | string | Readonly<{ slug?: string }>;

export type PostTypeArgs = {
  labels?: PostTypeLabels;
  description?: string;
  public?: boolean;
  publicly_queryable?: boolean;
  exclude_from_search?: boolean;
  show_ui?: boolean;
  show_in_menu?: boolean | string;
  show_in_nav_menus?: boolean;
  show_in_admin_bar?: boolean;
  show_in_rest?: boolean;
  rest_base?: string;
  hierarchical?: boolean;
  rewrite?: PostTypeRewrite;
  query_var?: boolean | string;
  menu_position?: number | null;
  menu_icon?: string | null;
  capability_type?: string | readonly [string, string];
  capability_key?: string;
  map_meta_cap?: boolean;
  supports?: readonly string[];
  taxonomies?: readonly string[];
  has_archive?: boolean | string;
  can_export?: boolean;
  delete_with_user?: boolean;
};

export type PostTypeRegistrationScope = Readonly<{
  register_post_type(postType: string, args?: PostTypeArgs): PostTypeDefinition;
}>;

export type PostTypeRegistrar = (scope: PostTypeRegistrationScope) => void;
