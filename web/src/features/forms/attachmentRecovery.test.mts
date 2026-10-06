import assert from 'node:assert/strict';
import test from 'node:test';
import { createFormCreationCommandKey } from '@platform/api-client/form-creation-command';
import { formAttachmentPolicy } from '@platform/api-client/form-attachment-policy';
import { readAttachmentCommands, storeAttachmentCommand } from './attachmentRecovery.ts';

test('attachment recovery retains opaque command identity, expires immutably, bounds admission and fails closed on storage errors', () => {
  const now = Date.now();
  let raw: string | null = null;
  const storage = { getItem: () => raw, setItem: (_key: string, value: string) => { raw = value; } };
  const command = { id: createFormCreationCommandKey(now), revision: 'A'.repeat(43) };
  storeAttachmentCommand(storage, '/site:7:proof', command);
  assert.deepEqual(readAttachmentCommands(storage, now)['/site:7:proof'], command);
  assert.deepEqual(Object.keys(readAttachmentCommands(storage, now + formAttachmentPolicy.lifetimeMs)), []);
  assert.deepEqual(Object.keys(JSON.parse(raw!)[ '/site:7:proof']), ['id', 'revision']);
  for (const invalid of ['{', '[]', '{"a":{"id":"bad","revision":"A"}}', JSON.stringify({ a: { ...command, file_name: 'private.txt' } })]) {
    raw = invalid;
    assert.throws(() => readAttachmentCommands(storage), /Invalid/u);
  }
  raw = null;
  for (let index = 0; index < formAttachmentPolicy.maximumCommandsPerMemberSite; index++) storeAttachmentCommand(storage, `scope:${index}`, command);
  const before = raw;
  assert.throws(() => storeAttachmentCommand(storage, 'overflow', command), /full/u);
  assert.equal(raw, before);
  storeAttachmentCommand(storage, 'scope:0');
  storeAttachmentCommand(storage, 'replacement', command);
  assert.throws(() => storeAttachmentCommand({ getItem: () => null, setItem: () => { throw new Error('QuotaExceededError'); } }, 'scope', command), /QuotaExceeded/u);
  assert.throws(() => readAttachmentCommands({ getItem: () => { throw new Error('SecurityError'); } }), /Security/u);
});
