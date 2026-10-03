import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { PluginApplicationResult } from '@platform/api-client';
import { pluginOperationCommandExpiry, pluginOperationCommandPolicy } from '@platform/api-client/plugin-operation-command';
import { PLUGIN_PERSISTENCE_LIMITS, validExtensionKey, validPluginCommandIdentity } from '@platform/extensions';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { PluginManifest } from './types.ts';
import { PluginApplicationConflictError } from './application-settings.ts';

export type PluginOperationEvidence = Readonly<{
  capabilities: readonly Readonly<{ capabilityKey: string; action: string }>[];
  records: readonly Readonly<{ tableKey: string; id: string; revision: string | null; deleted: boolean }>[];
}>;
export type PluginOperationReceipt = PluginOperationEvidence & Readonly<{ result: PluginApplicationResult }>;

export type PluginOperationCommand = Readonly<{
  networkId: string; siteId: string; requesterUserId: string; ownerKey: string; ownerVersion: string;
  operationKey: string; generation: string; commandKey: string; requestHash: string;
}>;

export function pluginOperationRequestHash(input: Readonly<{ revision: string; value: unknown }>): string {
  const canonical = (value: unknown): unknown => Array.isArray(value) ? value.map(canonical)
    : value && typeof value === 'object' ? Object.fromEntries(Object.entries(value).sort(([left], [right]) => left < right ? -1 : left > right ? 1 : 0).map(([key, item]) => [key, canonical(item)])) : value;
  const value = canonical(input.value);
  return createHash('sha256').update(JSON.stringify([input.revision, value])).digest('hex');
}

export function pluginOperationCommand(manifest: PluginManifest, context: AdminRequestContext, operationKey: string,
  generation: string, commandKey: string, requestHash: string): PluginOperationCommand {
  const requesterUserId = context.actor.userId;
  if (!context.tenant.network_id || !context.tenant.site_id || !requesterUserId) throw new PluginApplicationConflictError();
  return { networkId: context.tenant.network_id, siteId: context.tenant.site_id, requesterUserId,
    ownerKey: manifest.key, ownerVersion: manifest.version, operationKey, generation, commandKey, requestHash };
}

export class PluginOperationCommandLedger {
  // The caller owns the transaction: admission, effects and receipt commit or roll back together.
  async admitInTransaction(client: PoolClient, command: PluginOperationCommand, signal?: AbortSignal): Promise<PluginOperationReceipt | undefined> {
    signal?.throwIfAborted();
    const expiry = commandExpiry(command);
    // One requester-scope lock makes both identity and capacity admission atomic.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`plugin-operation:${command.networkId}:${command.siteId}:${command.requesterUserId}`]);
    signal?.throwIfAborted();
    commandExpiry(command);
    const existing = await client.query<{ request_hash: string; owner_version: string; activation_generation: string; status: string; result: unknown; capability_witnesses: unknown; record_witnesses: unknown; expiry_ms: string; receipt_bytes: number; expired: boolean }>(
      `SELECT request_hash, owner_version, activation_generation::TEXT, status, result, capability_witnesses, record_witnesses,
              (EXTRACT(EPOCH FROM expires_at)*1000)::TEXT AS expiry_ms, expires_at <= clock_timestamp() AS expired,
              octet_length(jsonb_build_object('result',result,'capabilities',capability_witnesses,'records',record_witnesses)::TEXT) AS receipt_bytes
         FROM plugin_operation_command
        WHERE network_id=$1 AND site_id=$2 AND requester_user_id=$3 AND owner_key=$4 AND operation_key=$5 AND command_key=$6::UUID
        FOR UPDATE`, [command.networkId, command.siteId, command.requesterUserId, command.ownerKey, command.operationKey, command.commandKey]);
    const row = existing.rows[0];
    signal?.throwIfAborted();
    commandExpiry(command);
    if (row) {
      if (row.expired !== false || typeof row.expiry_ms !== 'string' || Number(row.expiry_ms) !== expiry
        || row.request_hash !== command.requestHash || row.owner_version !== command.ownerVersion || row.activation_generation !== command.generation) {
        throw new PluginApplicationConflictError('Operation command changed');
      }
      if (row.status === 'completed') {
        if (!Number.isSafeInteger(row.receipt_bytes) || row.receipt_bytes < 0 || row.receipt_bytes > pluginOperationCommandPolicy.maximumReceiptBytes) {
          throw new PluginApplicationConflictError('Operation receipt is invalid');
        }
        return validateReceipt(command, row.result, { capabilities: row.capability_witnesses, records: row.record_witnesses });
      }
      // Partial effects may already have committed. Never rerun an uncertain
      // command until the atomic broker transaction can prove rollback.
      throw new PluginApplicationConflictError('Operation command is unresolved');
    }
    await client.query(`WITH expired AS (SELECT ctid FROM plugin_operation_command
      WHERE network_id=$1 AND site_id=$2 AND requester_user_id=$3 AND expires_at <= clock_timestamp() LIMIT $4)
      DELETE FROM plugin_operation_command WHERE ctid IN (SELECT ctid FROM expired)`,
      [command.networkId, command.siteId, command.requesterUserId, pluginOperationCommandPolicy.cleanupBatch]);
    signal?.throwIfAborted();
    const capacity = await client.query<{ count: string }>(`SELECT COUNT(*)::TEXT AS count FROM plugin_operation_command
      WHERE network_id=$1 AND site_id=$2 AND requester_user_id=$3`, [command.networkId, command.siteId, command.requesterUserId]);
    const count = capacity.rows[0]?.count;
    if (typeof count !== 'string' || count.length > 20 || !/^\d+$(?![\s\S])/u.test(count) || BigInt(count) >= BigInt(pluginOperationCommandPolicy.maximumPendingPerUserSite)) {
      throw new PluginApplicationConflictError('Operation command capacity reached');
    }
    signal?.throwIfAborted();
    commandExpiry(command);
    await client.query(
      `INSERT INTO plugin_operation_command
        (network_id, site_id, requester_user_id, owner_key, owner_version, operation_key, activation_generation, command_key, request_hash, status, expires_at, capability_witnesses, record_witnesses)
       VALUES ($1,$2,$3,$4,$5,$6,$7::NUMERIC,$8::UUID,$9,'pending',to_timestamp($10/1000.0),'[]'::JSONB,'[]'::JSONB)`,
      [command.networkId, command.siteId, command.requesterUserId, command.ownerKey, command.ownerVersion, command.operationKey,
        command.generation, command.commandKey, command.requestHash, expiry]);
    signal?.throwIfAborted();
    commandExpiry(command);
    return undefined;
  }

  async completeInTransaction(client: PoolClient, command: PluginOperationCommand, result: PluginApplicationResult, evidence: PluginOperationEvidence): Promise<void> {
    const expiry = commandExpiry(command);
    const receipt = validateReceipt(command, result, evidence);
    const updated = await client.query(
      `UPDATE plugin_operation_command
          SET status='completed', result=$1::JSONB, capability_witnesses=$11::JSONB, record_witnesses=$12::JSONB, completed_at=NOW()
        WHERE network_id=$2 AND site_id=$3 AND requester_user_id=$4 AND owner_key=$5 AND operation_key=$6 AND command_key=$7::UUID
          AND request_hash=$8 AND owner_version=$9 AND activation_generation=$10::NUMERIC AND status='pending'
          AND expires_at=to_timestamp($13/1000.0) AND expires_at > clock_timestamp()
          AND octet_length(jsonb_build_object('result',$1::JSONB,'capabilities',$11::JSONB,'records',$12::JSONB)::TEXT) <= $14`,
      [JSON.stringify(receipt.result), command.networkId, command.siteId, command.requesterUserId, command.ownerKey, command.operationKey,
        command.commandKey, command.requestHash, command.ownerVersion, command.generation,
        JSON.stringify(receipt.capabilities), JSON.stringify(receipt.records), expiry, pluginOperationCommandPolicy.maximumReceiptBytes]);
    if (updated.rowCount !== 1) throw new PluginApplicationConflictError();
  }
}

function commandExpiry(command: PluginOperationCommand): number {
  const expiry = pluginOperationCommandExpiry(command.commandKey);
  if (expiry === null) throw new PluginApplicationConflictError('Operation command expired or invalid');
  return expiry;
}

function object(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return !!value && typeof value === 'object' && !Array.isArray(value)
    && Object.keys(value).length === keys.length && keys.every(key => Object.hasOwn(value, key));
}
function validateReceipt(command: PluginOperationCommand, result: unknown, evidence: unknown): PluginOperationReceipt {
  function invalid(): never { throw new PluginApplicationConflictError('Operation receipt is invalid'); }
  if (!object(result, ['version', 'activation_generation', 'output']) || result.version !== command.ownerVersion
    || result.activation_generation !== command.generation || !result.output || typeof result.output !== 'object' || Array.isArray(result.output)
    || !Object.values(result.output).every(value => typeof value === 'string' || typeof value === 'boolean' || typeof value === 'number' && Number.isFinite(value))) invalid();
  if (!object(evidence, ['capabilities', 'records']) || !Array.isArray(evidence.capabilities) || !Array.isArray(evidence.records)
    || evidence.capabilities.length > pluginOperationCommandPolicy.maximumCapabilities || evidence.records.length > pluginOperationCommandPolicy.maximumRecordWitnesses) invalid();
  const capabilities = new Set<string>();
  for (const item of evidence.capabilities) {
    if (!object(item, ['capabilityKey', 'action']) || typeof item.capabilityKey !== 'string'
      || item.capabilityKey !== item.capabilityKey.trim() || item.capabilityKey.split('.').length !== 2
      || !item.capabilityKey.split('.').every(key => key === key.trim() && validExtensionKey(key)) || typeof item.action !== 'string' || item.action.length > 48
      || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$(?![\s\S])/u.test(item.action)) invalid();
    const key = `${item.capabilityKey}:${item.action}`;
    if (capabilities.has(key)) invalid();
    capabilities.add(key);
  }
  const records = new Set<string>();
  for (const item of evidence.records) {
    if (!object(item, ['tableKey', 'id', 'revision', 'deleted']) || typeof item.tableKey !== 'string' || item.tableKey.length > PLUGIN_PERSISTENCE_LIMITS.nameLength
      || !/^[a-z][a-z0-9]*(?:_[a-z0-9]+)*$(?![\s\S])/u.test(item.tableKey) || typeof item.id !== 'string' || item.id !== item.id.trim()
      || !validPluginCommandIdentity(item.id) || typeof item.deleted !== 'boolean'
      || (item.revision === null ? item.deleted !== true : typeof item.revision !== 'string' || !/^[1-9][0-9]{0,18}$(?![\s\S])/u.test(item.revision)
        || BigInt(item.revision) > 9_223_372_036_854_775_807n)) invalid();
    const key = `${item.tableKey}:${item.id}`;
    if (records.has(key)) invalid();
    records.add(key);
  }
  const receipt: PluginOperationReceipt = {
    result: { version: command.ownerVersion, activation_generation: command.generation,
      output: result.output as PluginApplicationResult['output'] },
    capabilities: evidence.capabilities, records: evidence.records,
  };
  try {
    if (Buffer.byteLength(JSON.stringify(receipt), 'utf8') > pluginOperationCommandPolicy.maximumReceiptBytes) invalid();
  } catch { invalid(); }
  return receipt;
}
