import { z } from 'zod';

// Client-side form validation schemas. API request/response types come from
// the generated OpenAPI contract (re-exported in index.ts); these schemas are
// form-level validation, not a second contract.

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
