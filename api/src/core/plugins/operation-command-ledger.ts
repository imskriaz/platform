import { createHash } from 'node:crypto';
import type { PoolClient } from 'pg';
import type { PluginApplicationResult } from '@platform/api-client';
import type { AdminRequestContext } from '../admin-control/types.ts';
import type { PluginManifest } from './types.ts';
import { withTransaction } from '../../database/pool.ts';
import { PluginApplicationConflictError } from './application-settings.ts';

export const PLUGIN_OPERATION_COMMAND_LIMITS = Object.freeze({ ttlMs: 86_400_000, maxResultBytes: 65_536, maxCommandsPerRequester: 256 });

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
  private readonly run: typeof withTransaction;

  constructor(run: typeof withTransaction = withTransaction) {
    this.run = run;
  }

  async admit(context: AdminRequestContext, command: PluginOperationCommand, signal?: AbortSignal,
    validateNew?: () => Promise<void>): Promise<PluginApplicationResult | undefined> {
    signal?.throwIfAborted();
    return this.run({ ...context.transactionContext, networkId: command.networkId, siteId: command.siteId, userId: command.requesterUserId,
      platformAdmin: context.actor.platformAdmin, siteAdmin: false, ...(signal ? { signal } : {}) }, async (client) => {
      // One requester-scope lock makes both identity and capacity admission atomic.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`plugin-operation:${command.networkId}:${command.siteId}:${command.requesterUserId}`]);
      signal?.throwIfAborted();
      const existing = await client.query<{ request_hash: string; owner_version: string; activation_generation: string; status: string; result: PluginApplicationResult | null; expired: boolean }>(
        `SELECT request_hash, owner_version, activation_generation::TEXT, status, result, expires_at <= NOW() AS expired
           FROM plugin_operation_command
          WHERE network_id=$1 AND site_id=$2 AND requester_user_id=$3 AND owner_key=$4 AND operation_key=$5 AND command_key=$6::UUID
          FOR UPDATE`, [command.networkId, command.siteId, command.requesterUserId, command.ownerKey, command.operationKey, command.commandKey]);
      const row = existing.rows[0];
      if (row) {
        if (row.expired !== false || row.request_hash !== command.requestHash || row.owner_version !== command.ownerVersion || row.activation_generation !== command.generation) {
          throw new PluginApplicationConflictError('Operation command changed');
        }
        if (row.status === 'completed' && row.result) return row.result;
        // Partial effects may already have committed. Never rerun an uncertain
        // command until the atomic broker transaction can prove rollback.
        throw new PluginApplicationConflictError('Operation command is unresolved');
      }
      await client.query(`WITH expired AS (SELECT ctid FROM plugin_operation_command
        WHERE network_id=$1 AND site_id=$2 AND requester_user_id=$3 AND expires_at <= NOW() LIMIT $4)
        DELETE FROM plugin_operation_command WHERE ctid IN (SELECT ctid FROM expired)`,
        [command.networkId, command.siteId, command.requesterUserId, PLUGIN_OPERATION_COMMAND_LIMITS.maxCommandsPerRequester]);
      const capacity = await client.query<{ count: string }>(`SELECT COUNT(*)::TEXT AS count FROM plugin_operation_command
        WHERE network_id=$1 AND site_id=$2 AND requester_user_id=$3`, [command.networkId, command.siteId, command.requesterUserId]);
      const count = capacity.rows[0]?.count;
      if (typeof count !== 'string' || !/^\d+$/u.test(count) || BigInt(count) >= BigInt(PLUGIN_OPERATION_COMMAND_LIMITS.maxCommandsPerRequester)) {
        throw new PluginApplicationConflictError('Operation command capacity reached');
      }
      await validateNew?.();
      signal?.throwIfAborted();
      await client.query(
        `INSERT INTO plugin_operation_command
          (network_id, site_id, requester_user_id, owner_key, owner_version, operation_key, activation_generation, command_key, request_hash, status, expires_at)
         VALUES ($1,$2,$3,$4,$5,$6,$7::NUMERIC,$8::UUID,$9,'pending',to_timestamp($10/1000.0))`,
        [command.networkId, command.siteId, command.requesterUserId, command.ownerKey, command.ownerVersion, command.operationKey,
          command.generation, command.commandKey, command.requestHash, Date.now() + PLUGIN_OPERATION_COMMAND_LIMITS.ttlMs]);
      return undefined;
    });
  }

  async complete(context: AdminRequestContext, command: PluginOperationCommand, result: PluginApplicationResult, signal?: AbortSignal): Promise<void> {
    const bytes = Buffer.byteLength(JSON.stringify(result), 'utf8');
    if (bytes > PLUGIN_OPERATION_COMMAND_LIMITS.maxResultBytes) throw new PluginApplicationConflictError();
    signal?.throwIfAborted();
    await this.run({ ...context.transactionContext, networkId: command.networkId, siteId: command.siteId, userId: command.requesterUserId,
      platformAdmin: context.actor.platformAdmin, siteAdmin: false, ...(signal ? { signal } : {}) }, async (client) => {
      await this.completeInTransaction(client, command, result);
    });
  }

  async completeInTransaction(client: PoolClient, command: PluginOperationCommand, result: PluginApplicationResult): Promise<void> {
    if (Buffer.byteLength(JSON.stringify(result), 'utf8') > PLUGIN_OPERATION_COMMAND_LIMITS.maxResultBytes) throw new PluginApplicationConflictError();
    const updated = await client.query(
      `UPDATE plugin_operation_command
          SET status='completed', result=$1::JSONB, completed_at=NOW()
        WHERE network_id=$2 AND site_id=$3 AND requester_user_id=$4 AND owner_key=$5 AND operation_key=$6 AND command_key=$7::UUID
          AND request_hash=$8 AND owner_version=$9 AND activation_generation=$10::NUMERIC AND status='pending'`,
      [JSON.stringify(result), command.networkId, command.siteId, command.requesterUserId, command.ownerKey, command.operationKey,
        command.commandKey, command.requestHash, command.ownerVersion, command.generation]);
    if (updated.rowCount !== 1) throw new PluginApplicationConflictError();
  }
}
