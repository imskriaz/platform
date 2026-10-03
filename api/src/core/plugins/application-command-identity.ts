import { createHash } from 'node:crypto';
import { PLUGIN_PERSISTENCE_LIMITS, validExtensionKey, validExtensionVersion, validPluginCommandIdentity } from '@platform/extensions';

function validScopeIdentity(value: unknown): value is string {
  return typeof value === 'string' && value.trim() === value && /^[1-9][0-9]{0,19}$/u.test(value);
}

function derivedUuid(namespace: string, parts: readonly (string | null)[]): string {
  const hash = createHash('sha256').update(JSON.stringify([namespace, ...parts])).digest();
  hash[6] = (hash[6]! & 0x0f) | 0x80;
  hash[8] = (hash[8]! & 0x3f) | 0x80;
  const hex = hash.subarray(0, 16).toString('hex');
  const result = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  if (!validPluginCommandIdentity(result)) throw new Error('The Plugin command identity could not be derived.');
  return result;
}

/** The owning table/scope are resolved by the host before calling this helper.
 * Release upgrades preserve record identity; caller UUIDs cannot collide across
 * owners, collections, Sites, Networks or owning users.
 */
export function derivePluginRecordIdentity(owner: string, tableKey: string, tenantNetwork: string, tenantSite: string,
  owningUserId: string | null, commandUUID: string): string {
  if (!validExtensionKey(owner) || typeof tableKey !== 'string' || tableKey.trim() !== tableKey || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$/u.test(tableKey)
    || tableKey.length > PLUGIN_PERSISTENCE_LIMITS.nameLength || !validScopeIdentity(tenantNetwork)
    || !validScopeIdentity(tenantSite) || (owningUserId !== null && !validScopeIdentity(owningUserId))
    || !validPluginCommandIdentity(commandUUID)) throw new TypeError('The Plugin record command identity is invalid.');
  return derivedUuid('plugin-record-command-v1', [owner, tableKey, tenantNetwork, tenantSite, owningUserId, commandUUID]);
}

/** An operation's ordered host effects have distinct identities while exact
 * retries retain the same identity. The host supplies the ordinal. */
export function pluginOperationEffectIdentity(commandUUID: string, ordinal: number): string {
  if (!validPluginCommandIdentity(commandUUID) || !Number.isSafeInteger(ordinal) || ordinal < 1) {
    throw new TypeError('The Plugin effect identity is invalid.');
  }
  return derivedUuid('plugin-operation-effect-v1', [commandUUID, String(ordinal)]);
}

/** Derives one host UUID from an existing durable task identity; this is not a
 * command ledger and never incorporates a worker attempt, lease or clock.
 */
export function pluginTaskCommandIdentity(input: Readonly<{
  pluginKey: string; version: string; generation: string; networkId: string; siteId: string;
  taskKey: string; idempotencyKey: string;
}>): string {
  if (!validExtensionKey(input.pluginKey) || !validExtensionVersion(input.version)
    || !validScopeIdentity(input.generation) || !validScopeIdentity(input.networkId)
    || !validScopeIdentity(input.siteId) || !input.taskKey.startsWith(`${input.pluginKey}.`)
    || input.taskKey.length > 129 || /[\u0000-\u001f\u007f]/u.test(input.taskKey)
    || typeof input.idempotencyKey !== 'string' || input.idempotencyKey.length < 1 || input.idempotencyKey.length > 192
    || /[\u0000-\u001f\u007f]/u.test(input.idempotencyKey)) throw new TypeError('The Plugin task command identity is invalid.');
  return derivedUuid('plugin-task-command-v1', [input.pluginKey, input.version,
    input.generation, input.networkId, input.siteId, input.taskKey, input.idempotencyKey]);
}
