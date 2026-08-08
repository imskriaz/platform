import { z } from 'zod';

// Handwritten contracts for the tenant APIs that are not part of the OpenAPI
// contract yet. These mirror the Go DTOs field-for-field; the generated
// OpenAPI types (re-exported from index.ts) cover all admin and profile-schema
// endpoints.

export interface ApiInfo {
  network_id: string;
  tenant_name: string;
  site_id: string;
  site_name: string;
  account_id?: string;
  domain: string;
  scope: string;
}

export interface Network {
  id: string;
  name: string;
  slug: string;
  status: string;
  domain?: string;
  users: number;
  created: string;
}

export interface Site {
  id: string;
  name: string;
  slug: string;
  status: string;
  network: string;
  domain?: string;
  updated: string;
}

export interface User {
  id: string;
  network_id: string;
  email: string;
  display_name: string;
  role: string;
  status: string;
}

export interface Member {
  id: string;
  name: string;
  email?: string;
  role: string;
  status: string;
  joined: string;
  member_slug?: string;
  headline?: string;
  spaces: number;
}

export interface Space {
  id: string;
  network_id: string;
  name: string;
  slug: string;
  space_type: string;
  members_count: number;
}

export interface Post {
  id: string;
  network_id: string;
  type_def_id: string;
  title: string;
  slug: string;
  body_markdown: string;
  author?: string;
  status: string;
  type_key: string;
  published_at?: string;
  updated_at?: string;
}

export interface FormSubmission {
  id: string;
  network_id: string;
  form_post_id: string;
  status: string;
  created_at: string;
}

export type ProfileVisibility = 'public' | 'network' | 'private';

// Member self-service profile (GET/PUT /api/v1/me/profile).
export interface MemberProfileField {
  key: string;
  label: string;
  type: string;
  section_key: string;
  origin: 'platform' | 'network';
  required: boolean;
  editable: boolean;
  visibility: ProfileVisibility;
  allowed_visibility: ProfileVisibility[];
  value: unknown;
}

export interface MemberProfile {
  account_id: string;
  display_name: string;
  email: string;
  username?: string;
  member_slug?: string;
  headline?: string;
  network_id: string;
  fields: MemberProfileField[];
}

export interface MemberProfileValueInput {
  field_key: string;
  value: unknown;
  visibility?: ProfileVisibility;
}

// --- Authentication (passwordless email OTP) ---

export interface AuthAccount {
  id: string;
  display_name: string;
  email: string;
  username: string;
}

export interface RequestOtpResponse {
  email: string;
  expires_in: number;
  /** Local development only (AUTH_OTP_DEV_ECHO): the code instead of an email. */
  dev_code?: string;
}

export interface VerifyOtpInput {
  email: string;
  code: string;
}

export interface VerifyOtpResponse {
  access_token: string;
  account: AuthAccount;
  scope: string;
  network_id?: string;
  expires_at: string;
}

export interface AuthSession {
  authenticated: boolean;
  account?: AuthAccount;
  scope?: string;
  network_id?: string;
  expires_at?: string;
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
  type_def_id: z.string().regex(/^\d+$/, 'Type definition id is a number.'),
  title: z.string().min(3, 'Title must be at least 3 characters long.'),
  slug: z.string().min(2, 'Slug must contain at least 2 alphanumeric characters.').regex(/^[a-z0-9-]+$/, 'Slug must be lowercase letters, numbers, and hyphens only.'),
  body_markdown: z.string().min(5, 'Post body content must be at least 5 characters.'),
});
export type CreatePostFormValues = z.infer<typeof CreatePostSchema>;
