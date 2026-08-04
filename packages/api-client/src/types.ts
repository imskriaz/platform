import { z } from 'zod';

export interface ApiInfo {
  network_id: string;
  site_id: string;
  user_id: string;
}

export interface Network {
  id: string;
  name: string;
  domain: string;
  plan: string;
  color: string;
  status: string;
  users: number;
  storage: string;
  created: string;
}

export interface Site {
  id: string;
  name: string;
  domain: string;
  network: string;
  pages: number;
  status: string;
  updated: string;
  color: string;
}

export interface User {
  id: string;
  network_id?: string;
  email: string;
  display_name: string;
  role?: string;
  status?: string;
  is_verified?: boolean;
  created_at?: string;
}

export interface Space {
  id: string;
  network_id?: string;
  name: string;
  slug: string;
  space_type: string;
  members_count?: number;
  created_at?: string;
}

export interface Member {
  id: string;
  name: string;
  email: string;
  role: string;
  status: string;
  joined: string;
  spaces: number;
}

export interface PageBlock {
  id: string;
  title: string;
  slug: string;
  status: string;
  block_type: string;
  updated: string;
}

export interface FieldDef {
  id: string;
  key: string;
  name: string;
  type: string;
  required: boolean;
  searchable: boolean;
  schema: string;
}

export interface Post {
  id: string;
  network_id?: string;
  type_def_id: string;
  title: string;
  slug: string;
  body_markdown: string;
  author?: string;
  status?: string;
  type_key?: string;
  published_at?: string;
  created_at?: string;
}

export interface FormSubmission {
  id: string;
  network_id?: string;
  form_post_id: string;
  status: string;
  created_at?: string;
}

// --- Zod Validation Schemas for Forms ---
export const CreateUserSchema = z.object({
  email: z.string().email('Please enter a valid electronic mail address.'),
  display_name: z.string().min(2, 'Display name must be at least 2 characters long.'),
});
export type CreateUserFormValues = z.infer<typeof CreateUserSchema>;

export const CreateSpaceSchema = z.object({
  name: z.string().min(2, 'Space name must be at least 2 characters long.'),
  slug: z.string().min(2, 'Slug must contain at least 2 alphanumeric characters.').regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, and hyphens only.'),
  space_type: z.string().min(1, 'Please select a space type.'),
});
export type CreateSpaceFormValues = z.infer<typeof CreateSpaceSchema>;

export const CreatePostSchema = z.object({
  type_def_id: z.string().min(1, 'Type definition is required.'),
  title: z.string().min(3, 'Title must be at least 3 characters long.'),
  slug: z.string().min(2, 'Slug must contain at least 2 alphanumeric characters.').regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, and hyphens only.'),
  body_markdown: z.string().min(5, 'Post body content must be at least 5 characters.'),
});
export type CreatePostFormValues = z.infer<typeof CreatePostSchema>;

// --- Database Administration Types ---
export interface TableColumn {
  name: string;
  data_type: string;
  primary_key: boolean;
  not_null: boolean;
  description: string;
}

export interface TableMetadata {
  table_name: string;
  domain: string;
  description: string;
  rls_enabled: boolean;
  columns: TableColumn[];
  estimated_rows: number;
}

export type TableRecord = Record<string, any>;

export interface SqlQueryResponse {
  query: string;
  execution_time_ms: string;
  row_count: number;
  columns: string[];
  rows: Record<string, any>[];
  explain_plan?: string[];
  rls_status?: string;
  error?: string;
}

