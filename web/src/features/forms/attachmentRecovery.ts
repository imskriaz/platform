import { formCreationCommandCreatedAt } from '@platform/api-client/form-creation-command';
import { formAttachmentPolicy } from '@platform/api-client/form-attachment-policy';

export type AttachmentCommand = { id: string; revision: string };
const storageKey = 'platform.form.attachments';
const maximumCommands = formAttachmentPolicy.maximumCommandsPerMemberSite;
const maximumStorageCharacters = maximumCommands * (512 + 160);

/** Opaque command identity only: never retain file names, bytes, or answers. */
export function readAttachmentCommands(storage: Pick<Storage, 'getItem'>, now = Date.now()): Record<string, AttachmentCommand> {
  const raw = storage.getItem(storageKey);
  if (!raw) return {};
  if (raw.length > maximumStorageCharacters) throw new Error('Invalid attachment recovery data');
  let parsed: unknown;
  try { parsed = JSON.parse(raw); } catch { throw new Error('Invalid attachment recovery data'); }
  if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed) || Object.keys(parsed).length > maximumCommands) throw new Error('Invalid attachment recovery data');
  const result: Record<string, AttachmentCommand> = Object.create(null);
  for (const [scope, value] of Object.entries(parsed)) {
    if (!value || typeof value !== 'object' || scope.length > 512) throw new Error('Invalid attachment recovery data');
    const command = value as AttachmentCommand;
    const created = formCreationCommandCreatedAt(command.id, now);
    if (created === null || typeof command.revision !== 'string' || !/^[A-Za-z0-9_-]{43}$/u.test(command.revision)
      || Object.keys(command).some(key => key !== 'id' && key !== 'revision')) throw new Error('Invalid attachment recovery data');
    if (created + formAttachmentPolicy.lifetimeMs > now) result[scope] = { id: command.id, revision: command.revision };
  }
  return result;
}

export function storeAttachmentCommand(storage: Pick<Storage, 'getItem' | 'setItem'>, scope: string, command?: AttachmentCommand): void {
  if (scope.length > 512) throw new Error('Attachment recovery scope too long');
  const commands = readAttachmentCommands(storage);
  if (command) commands[scope] = command;
  else delete commands[scope];
  if (Object.keys(commands).length > maximumCommands) throw new Error('Attachment recovery is full');
  const encoded = JSON.stringify(commands);
  if (encoded.length > maximumStorageCharacters) throw new Error('Attachment recovery is full');
  storage.setItem(storageKey, encoded);
}

/** Accepted receipts own their claimed files; a new response needs new commands. */
export function forgetFormAttachmentCommands(storage: Pick<Storage, 'getItem' | 'setItem'>, siteBasePath: string, formId: string): void {
  const commands = readAttachmentCommands(storage);
  const prefix = `${siteBasePath}:${formId}:`;
  for (const scope of Object.keys(commands)) if (scope.startsWith(prefix)) delete commands[scope];
  storage.setItem(storageKey, JSON.stringify(commands));
}
