import { BLOCK_CLIENT_ID_PATTERN } from '@platform/extensions';
import { postCommandExpiry } from '@platform/api-client/post-creation-command';
import { BLOCK_RESOURCE_UUID, BLOCK_RESOURCE_REVISION } from './patterns-validation.ts';
import { BLOCK_NOTE_LIMITS, InvalidBlockNoteError, type CreateBlockNoteInput, type UpdateBlockNoteInput } from './notes-types.ts';

export function blockNoteId(id: unknown): string {
  if (typeof id !== 'string' || !BLOCK_RESOURCE_UUID.test(id)) throw new InvalidBlockNoteError('The note identity is invalid.');
  return id;
}
export function blockNoteRevision(revision: unknown): string {
  if (typeof revision !== 'string' || !BLOCK_RESOURCE_REVISION.test(revision)) throw new InvalidBlockNoteError('The note revision is invalid.');
  return revision;
}
export function blockNoteClientId(id: unknown): string {
  if (typeof id !== 'string' || !BLOCK_CLIENT_ID_PATTERN.test(id)) throw new InvalidBlockNoteError('The note block identity is invalid.');
  return id;
}
export function validateBlockNoteInput(value: unknown, create: true): CreateBlockNoteInput;
export function validateBlockNoteInput(value: unknown, create: false): UpdateBlockNoteInput;
export function validateBlockNoteInput(value: unknown, create: boolean): CreateBlockNoteInput | UpdateBlockNoteInput {
  const keys = create ? ['command_key', 'client_id', 'body', 'reply_to'] : ['revision', 'body', 'resolved'];
  if (!value || typeof value !== 'object' || Array.isArray(value) || Object.keys(value).length !== keys.length || Object.keys(value).some(key => !keys.includes(key))) invalid();
  const input = value as CreateBlockNoteInput & UpdateBlockNoteInput;
  if (typeof input.body !== 'string' || !input.body.trim() || input.body.length > BLOCK_NOTE_LIMITS.body * 2
    || Array.from(input.body).length > BLOCK_NOTE_LIMITS.body || /[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f\ud800-\udfff]/u.test(input.body)) invalid();
  if (create) { if (!postCommandExpiry(input.command_key)) invalid(); blockNoteClientId(input.client_id); if (input.reply_to !== null) blockNoteId(input.reply_to); }
  else { blockNoteRevision(input.revision); if (typeof input.resolved !== 'boolean') invalid(); }
  return structuredClone(input);
}
function invalid(): never { throw new InvalidBlockNoteError('The authoring note is invalid or exceeds its bound.'); }
