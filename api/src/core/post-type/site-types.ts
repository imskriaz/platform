import type { PostTypeDefinition } from '@platform/api-client';
import type { FieldSchemaDefinition, FieldSubmissionAnswer, FieldValue } from '@platform/field';

export type SitePostTypeConfiguration = {
  definition: PostTypeDefinition;
  source: 'code' | 'site';
  overridden: boolean;
  active: boolean;
  revision: string | null;
};

export type SitePostTypeConfigurationPage = { items: SitePostTypeConfiguration[] };

export type PutSitePostTypeInput = {
  revision: string | null;
  active: boolean;
  labels: PostTypeDefinition['labels'];
  description: string;
  public: boolean;
  hierarchical: boolean;
  rewrite_base: string;
  editor_features: string[];
  taxonomies: string[];
  menu_order: number;
  show_ui: boolean;
  show_in_menu: boolean;
  show_in_nav_menus: boolean;
  show_in_admin_bar: boolean;
  show_in_rest: boolean;
  rest_base: string;
  menu_icon: string | null;
  has_archive: boolean;
};

export type PostFieldSchema = FieldSchemaDefinition & { context_key: 'post' };

export type PostFieldValues = {
  locked_occurrences?: Array<{ field_key: string; occurrence_path: string[] }>;
  schema: PostFieldSchema;
  answers: Array<{ field_key: string; occurrence_path: string[]; value: FieldValue }>;
  revision: string;
};

export type UpdatePostFieldValuesInput = {
  revision: string;
  answers: FieldSubmissionAnswer[];
};
