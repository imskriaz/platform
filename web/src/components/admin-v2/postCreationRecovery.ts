import type { CreatePostInput } from '@platform/api-client';
import { createPostCommandKey, postCommandExpiry, postCreationCommandPolicy } from '@platform/api-client/post-creation-command';

type CommandStorage = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;
type DraftInput = Omit<CreatePostInput, 'command_key'>;
const storageKey = (scope: string) => `platform.postCreation.${scope}`;
const commandFields = new Set<keyof CreatePostInput>([
  'command_key', 'post_type', 'locale', 'parent_post_id', 'menu_order', 'translation_post_id',
  'visibility', 'title', 'slug', 'excerpt', 'body_markdown', 'category_term_ids',
  'tag_term_ids', 'distribution_site_ids', 'template_key', 'post_format',
]);
const identity = (value: unknown) => typeof value === 'string' && /^[1-9][0-9]{0,18}$/u.test(value)
  && BigInt(value) <= 9223372036854775807n;

export class PostCreationRecoveryError extends Error {}

/** Session-local recovery data is scoped to the authenticated user and Site. */
export function pendingPostCreation(scope: string, storage: CommandStorage): CreatePostInput | null {
  const text = storage.getItem(storageKey(scope));
  if (text === null) return null;
  if (new TextEncoder().encode(text).byteLength > postCreationCommandPolicy.maximumBrowserCommandBytes) throw new PostCreationRecoveryError('Invalid draft command.');
  let input: unknown;
  try { input = JSON.parse(text); } catch { throw new PostCreationRecoveryError('Invalid draft command.'); }
  if (!input || typeof input !== 'object' || Array.isArray(input)
    || Object.keys(input).some((key) => !commandFields.has(key as keyof CreatePostInput))
    || !postCommandExpiry((input as CreatePostInput).command_key)
    || typeof (input as CreatePostInput).post_type !== 'string'
    || typeof (input as CreatePostInput).body_markdown !== 'string'
    || typeof (input as CreatePostInput).locale !== 'string'
    || !/^[a-z]{2,3}(?:-[A-Z]{2})?$/u.test((input as CreatePostInput).locale)
    || typeof (input as CreatePostInput).title !== 'string'
    || typeof (input as CreatePostInput).slug !== 'string'
    || !['public', 'private'].includes((input as CreatePostInput).visibility)
    || !Number.isSafeInteger((input as CreatePostInput).menu_order)
    || ![(input as CreatePostInput).parent_post_id, (input as CreatePostInput).translation_post_id]
      .every((id) => id === null || identity(id))
    || ![(input as CreatePostInput).excerpt, (input as CreatePostInput).template_key, (input as CreatePostInput).post_format]
      .every((value) => value === undefined || typeof value === 'string')
    || ![(input as CreatePostInput).category_term_ids, (input as CreatePostInput).tag_term_ids,
      (input as CreatePostInput).distribution_site_ids].every((ids) => Array.isArray(ids) && ids.every(identity)))
    throw new PostCreationRecoveryError('Invalid draft command.');
  return input as CreatePostInput;
}

export function beginPostCreation(scope: string, draft: DraftInput, storage: CommandStorage): CreatePostInput {
  // An unknown result must settle its original command before later edits.
  const previous = pendingPostCreation(scope, storage);
  if (previous) return previous;
  const input: CreatePostInput = { ...draft, command_key: createPostCommandKey() };
  const text = JSON.stringify(input);
  if (new TextEncoder().encode(text).byteLength > postCreationCommandPolicy.maximumBrowserCommandBytes) throw new Error('Draft command is too large.');
  storage.setItem(storageKey(scope), text);
  if (storage.getItem(storageKey(scope)) !== text) throw new Error('Draft command storage is unavailable.');
  return input;
}

export function completePostCreation(scope: string, key: string, storage: CommandStorage): void {
  const text = storage.getItem(storageKey(scope));
  if (text !== null && (JSON.parse(text) as CreatePostInput).command_key === key) {
    storage.removeItem(storageKey(scope));
    if (storage.getItem(storageKey(scope)) !== null) throw new Error('Draft command storage is unavailable.');
  }
}

/** Only an explicit user-confirmed new intent can discard unresolved recovery. */
export function discardPostCreation(scope: string, storage: CommandStorage): void {
  storage.removeItem(storageKey(scope));
  if (storage.getItem(storageKey(scope)) !== null) throw new Error('Draft command storage is unavailable.');
}

export function samePostCreation(left: CreatePostInput, right: DraftInput): boolean {
  const signature = (input: CreatePostInput | DraftInput) => JSON.stringify(Object.fromEntries(
    Object.entries(input).filter(([key, value]) => key !== 'command_key' && value !== undefined).sort(([a], [b]) => a.localeCompare(b)),
  ));
  return signature(left) === signature(right);
}
