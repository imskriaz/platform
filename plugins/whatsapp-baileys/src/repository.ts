import { createHash } from 'node:crypto';
import type {
  NotificationDatabaseClient,
  NotificationTransactionContext,
} from '@platform/notification-contracts';
import {
  InvalidWhatsAppPairingRequestError,
  WhatsAppBaileysCapabilityRequiredError,
  WhatsAppBaileysPairingConflictError,
  WhatsAppBaileysPairingRateLimitedError,
  WhatsAppBaileysRevisionConflictError,
  WhatsAppBaileysStateUnavailableError,
  WhatsAppBaileysUnavailableError,
} from './errors.ts';
import {
  WHATSAPP_BAILEYS_DRIVER_KEY,
  type SignalDataTypeMap,
  type WhatsAppBaileysChannel,
  type WhatsAppBaileysScope,
  type WhatsAppBaileysStateRepositoryContract,
  type WhatsAppBaileysStoredStatus,
} from './types.ts';

const META_PREFIX = 'state.whatsapp-baileys.web.';
export const BAILEYS_CREDENTIALS_META_KEY = `${META_PREFIX}credentials`;
export const BAILEYS_PAIRING_ATTEMPT_META_KEY = `${META_PREFIX}pairing-attempt`;
const LEASE_META_KEY = `${META_PREFIX}lease`;
const LAST_PAIRING_META_KEY = `${META_PREFIX}last-pairing`;
const MAXIMUM_SIGNAL_IDS = 512;
const MAXIMUM_SIGNAL_CHANGES = 512;
const MAXIMUM_SIGNAL_BATCH_BYTES = 1024 * 1024;
const MAXIMUM_STATE_CLEANUP_ROWS = 2_048;

type RepositoryRunner = <T>(
  context: WhatsAppBaileysTransactionContext,
  operation: (client: NotificationDatabaseClient) => Promise<T>,
) => Promise<T>;

type ChannelRow = {
  id: string;
  network_id: string | null;
  driver_key: string;
  status: 'enabled' | 'disabled';
  revision: string;
  driver_active?: boolean;
  pairing_attempt_ciphertext?: string | null;
};

export class PostgreSQLWhatsAppBaileysStateRepository
implements WhatsAppBaileysStateRepositoryContract {
  readonly #runTransaction: RepositoryRunner;
  constructor(runTransaction: RepositoryRunner) {
    this.#runTransaction = runTransaction;
  }

  status(scope: WhatsAppBaileysScope): Promise<WhatsAppBaileysStoredStatus> {
    authorize(scope);
    return this.#runTransaction(adminContext(scope), async (client) => {
      const result = await client.query<ChannelRow>(`
        WITH ancestors AS (
          SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
        ), effective AS (
          SELECT channel.id, channel.network_id, channel.driver_key, channel.status,
                 channel.revision, ancestor.depth
          FROM channels AS channel
          LEFT JOIN ancestors AS ancestor ON ancestor.network_id = channel.network_id
          WHERE channel.site_id IS NULL AND channel.channel_key = 'core.whatsapp'
            AND (
              ($1::BIGINT IS NULL AND channel.network_id IS NULL)
              OR ($1::BIGINT IS NOT NULL AND (ancestor.network_id IS NOT NULL OR channel.network_id IS NULL))
            )
          ORDER BY ancestor.depth DESC NULLS LAST
          LIMIT 1
        )
        SELECT effective.id::TEXT, effective.network_id::TEXT, effective.driver_key,
               effective.status, effective.revision::TEXT,
               effective_network_plugin_status(
                 $1::BIGINT,
                 'whatsapp-baileys'
               ) = 'enabled' AS driver_active,
               CASE
                 WHEN effective.network_id IS NOT DISTINCT FROM $1::BIGINT
                   AND effective.driver_key = $4 THEN (
                   SELECT attempt.value_text
                   FROM channel_meta AS attempt
                   JOIN channel_meta AS lease
                     ON lease.channel_id = attempt.channel_id
                    AND lease.meta_key = $2
                    AND lease.value_kind = 'json'
                   WHERE attempt.channel_id = effective.id
                     AND attempt.meta_key = $3
                     AND attempt.value_kind = 'text'
                     AND attempt.value_text IS NOT NULL
                     AND CASE
                       WHEN lease.value_json->>'expiresAt' ~ '^[0-9]{1,16}$'
                       THEN (lease.value_json->>'expiresAt')::BIGINT
                         > FLOOR(EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT
                       ELSE FALSE
                     END
                   LIMIT 1
                 )
                 ELSE NULL
               END AS pairing_attempt_ciphertext
        FROM effective
      `, [
        scope.networkId ?? null,
        LEASE_META_KEY,
        BAILEYS_PAIRING_ATTEMPT_META_KEY,
        WHATSAPP_BAILEYS_DRIVER_KEY,
      ]);
      const row = result.rows[0];
      if (!row) return emptyStatus(scope);
      return {
        channel: channelFromRow(row),
        source: row.network_id === null ? 'platform' : 'network',
        ...(row.network_id === null ? {} : { sourceNetworkId: row.network_id }),
        revision: scope.networkId !== undefined && row.network_id !== scope.networkId ? '0' : row.revision,
        available: row.driver_active === true,
        connected: row.driver_key === WHATSAPP_BAILEYS_DRIVER_KEY
          && row.driver_active === true
          && row.status === 'enabled',
        ...(row.pairing_attempt_ciphertext
          ? { pairingAttemptCiphertext: row.pairing_attempt_ciphertext }
          : {}),
      };
    });
  }

  preparePairing(
    scope: WhatsAppBaileysScope,
    revision: string,
    leaseOwner: string,
    leaseTtlMs: number,
  ): Promise<WhatsAppBaileysChannel & { revision: string }> {
    authorize(scope);
    validateRevision(revision, true);
    validateLease(leaseOwner, leaseTtlMs);
    return this.#runTransaction(adminContext(scope), async (client) => {
      await lockState(client, scope.networkId);
      if (!await pluginActive(client, scope.networkId)) throw new WhatsAppBaileysUnavailableError();
      const current = await exactChannel(client, scope.networkId, true);
      if ((current?.revision ?? '0') !== revision) throw new WhatsAppBaileysRevisionConflictError();
      if (current && await activeLease(client, current.id)) {
        throw new WhatsAppBaileysPairingConflictError();
      }
      if (current && await pairingRateLimited(client, current.id)) {
        throw new WhatsAppBaileysPairingRateLimitedError();
      }
      if (current) {
        await client.query(`
          DELETE FROM channel_meta
          WHERE channel_id = $1::BIGINT
            AND meta_key LIKE 'state.%'
        `, [current.id]);
      }
      const saved = current
        ? await client.query<ChannelRow>(`
            UPDATE channels
            SET driver_key = $2, status = 'disabled', sender_identity = NULL
            WHERE id = $1::BIGINT
            RETURNING id::TEXT, network_id::TEXT, driver_key, status, revision::TEXT
          `, [current.id, WHATSAPP_BAILEYS_DRIVER_KEY])
        : await client.query<ChannelRow>(`
            INSERT INTO channels (
              network_id, site_id, channel_key, channel_type, driver_key,
              name, status, priority
            ) VALUES ($1::BIGINT, NULL, 'core.whatsapp', 'whatsapp', $2, 'WhatsApp', 'disabled', 100)
            RETURNING id::TEXT, network_id::TEXT, driver_key, status, revision::TEXT
          `, [scope.networkId ?? null, WHATSAPP_BAILEYS_DRIVER_KEY]);
      const row = saved.rows[0];
      if (!row) throw new Error('The WhatsApp channel was not prepared.');
      await client.query(`
        DELETE FROM channel_meta
        WHERE channel_id = $1::BIGINT
          AND (
            (meta_key LIKE $4 AND meta_key NOT IN ($2, $3))
            OR meta_key IN ('endpoint_url', 'timeout_ms', 'credential_ciphertext')
          )
      `, [row.id, LEASE_META_KEY, LAST_PAIRING_META_KEY, `${META_PREFIX}%`]);
      await client.query(`
        INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_json)
        VALUES (
          $1::BIGINT, $2, 'json',
          JSONB_BUILD_OBJECT(
            'owner', $3::TEXT,
            'expiresAt', FLOOR(EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT + $4::BIGINT
          )
        )
        ON CONFLICT (channel_id, meta_key) DO UPDATE
        SET value_kind = 'json', value_json = EXCLUDED.value_json,
            value_text = NULL, value_integer = NULL, value_decimal = NULL,
            value_boolean = NULL, value_timestamp = NULL
      `, [row.id, LEASE_META_KEY, leaseOwner, leaseTtlMs]);
      await client.query(`
        INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_timestamp)
        VALUES ($1::BIGINT, $2, 'timestamp', clock_timestamp())
        ON CONFLICT (channel_id, meta_key) DO UPDATE
        SET value_kind = 'timestamp', value_timestamp = EXCLUDED.value_timestamp,
            value_text = NULL, value_integer = NULL, value_decimal = NULL,
            value_boolean = NULL, value_json = NULL
      `, [row.id, LAST_PAIRING_META_KEY]);
      return { ...channelFromRow(row), revision: row.revision };
    });
  }

  markConnected(
    scope: WhatsAppBaileysScope,
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
  ): Promise<string> {
    authorize(scope);
    validateLease(leaseOwner, 1_000);
    return this.#runTransaction(adminContext(scope), async (client) => {
      await lockState(client, channel.networkId);
      if (!await ownsLease(client, channel.id, leaseOwner)) {
        throw new WhatsAppBaileysPairingConflictError();
      }
      const result = await client.query<{ revision: string }>(`
        UPDATE channels SET status = 'enabled'
        WHERE id = $1::BIGINT AND driver_key = $2
        RETURNING revision::TEXT
      `, [channel.id, WHATSAPP_BAILEYS_DRIVER_KEY]);
      const row = result.rows[0];
      if (!row) throw new WhatsAppBaileysRevisionConflictError();
      await deletePairingAttempt(client, channel.id);
      await deleteOwnedLease(client, channel.id, leaseOwner);
      return row.revision;
    });
  }

  savePairingAttempt(
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
    ciphertext: string,
  ): Promise<void> {
    validateLease(leaseOwner, 1_000);
    validateCiphertext(ciphertext);
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      await lockState(client, channel.networkId);
      await requireOwnedLease(client, channel.id, leaseOwner);
      await client.query(`
        INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
        VALUES ($1::BIGINT, $2, 'text', $3)
        ON CONFLICT (channel_id, meta_key) DO UPDATE
        SET value_kind = 'text', value_text = EXCLUDED.value_text,
            value_integer = NULL, value_decimal = NULL,
            value_boolean = NULL, value_timestamp = NULL, value_json = NULL
      `, [channel.id, BAILEYS_PAIRING_ATTEMPT_META_KEY, ciphertext]);
    });
  }

  prepareDisconnect(
    scope: WhatsAppBaileysScope,
    revision: string,
    leaseOwner: string,
    leaseTtlMs: number,
  ): Promise<WhatsAppBaileysChannel> {
    authorize(scope);
    validateRevision(revision, false);
    validateLease(leaseOwner, leaseTtlMs);
    if (scope.cancelledAttemptId !== undefined && !/^[a-f0-9]{32}$/u.test(scope.cancelledAttemptId)) {
      throw new InvalidWhatsAppPairingRequestError();
    }
    return this.#runTransaction(adminContext(scope), async (client) => {
      await lockState(client, scope.networkId);
      const current = await exactChannel(client, scope.networkId, true);
      if (!current || current.revision !== revision
        || current.driver_key !== WHATSAPP_BAILEYS_DRIVER_KEY) {
        throw new WhatsAppBaileysRevisionConflictError();
      }
      // Core supplies this exact generation only after its physical task settles.
      // A delivery lease or a later pairing generation must never be preempted.
      if (scope.cancelledAttemptId !== undefined) {
        await deleteOwnedLease(client, current.id, scope.cancelledAttemptId);
      }
      if (await activeLease(client, current.id)) throw new WhatsAppBaileysPairingConflictError();
      await saveLease(client, current.id, leaseOwner, leaseTtlMs);
      return channelFromRow(current);
    });
  }

  disconnect(
    scope: WhatsAppBaileysScope,
    revision: string,
    leaseOwner: string,
  ): Promise<string> {
    authorize(scope);
    validateRevision(revision, false);
    validateLease(leaseOwner, 1_000);
    return this.#runTransaction(adminContext(scope), async (client) => {
      await lockState(client, scope.networkId);
      const current = await exactChannel(client, scope.networkId, true);
      if (!current || current.revision !== revision) throw new WhatsAppBaileysRevisionConflictError();
      if (!await ownsLease(client, current.id, leaseOwner)) {
        throw new WhatsAppBaileysPairingConflictError();
      }
      const result = await client.query<{ revision: string }>(`
        UPDATE channels SET status = 'disabled'
        WHERE id = $1::BIGINT AND driver_key = $2
        RETURNING revision::TEXT
      `, [current.id, WHATSAPP_BAILEYS_DRIVER_KEY]);
      const row = result.rows[0];
      if (!row) throw new WhatsAppBaileysRevisionConflictError();
      await clearAllState(client, current.id);
      return row.revision;
    });
  }

  acquireLease(channel: WhatsAppBaileysChannel, owner: string, ttlMs: number): Promise<boolean> {
    validateLease(owner, ttlMs);
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      await lockState(client, channel.networkId);
      if (await activeLease(client, channel.id)) return false;
      await saveLease(client, channel.id, owner, ttlMs);
      return true;
    });
  }

  releaseLease(channel: WhatsAppBaileysChannel, owner: string): Promise<void> {
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      await lockState(client, channel.networkId);
      if (await ownsLease(client, channel.id, owner)) {
        await deletePairingAttempt(client, channel.id);
        await deleteOwnedLease(client, channel.id, owner);
      }
    });
  }

  loadCredentials(channel: WhatsAppBaileysChannel): Promise<string | undefined> {
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      const result = await client.query<{ value_text: string }>(`
        SELECT value_text FROM channel_meta
        WHERE channel_id = $1::BIGINT AND meta_key = $2
          AND value_kind = 'text' AND value_text IS NOT NULL
      `, [channel.id, BAILEYS_CREDENTIALS_META_KEY]);
      return result.rows[0]?.value_text;
    });
  }

  saveCredentials(
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
    ciphertext: string,
  ): Promise<void> {
    validateLease(leaseOwner, 1_000);
    validateCiphertext(ciphertext);
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      await lockState(client, channel.networkId);
      await requireOwnedLease(client, channel.id, leaseOwner);
      await client.query(`
        INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
        VALUES ($1::BIGINT, $2, 'text', $3)
        ON CONFLICT (channel_id, meta_key) DO UPDATE
        SET value_kind = 'text', value_text = EXCLUDED.value_text,
            value_integer = NULL, value_decimal = NULL, value_boolean = NULL,
            value_timestamp = NULL, value_json = NULL
      `, [channel.id, BAILEYS_CREDENTIALS_META_KEY, ciphertext]);
    });
  }

  readSignalKeys(
    channel: WhatsAppBaileysChannel,
    type: keyof SignalDataTypeMap,
    ids: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    validateSignalRequest(type, ids);
    if (ids.length === 0) return Promise.resolve(new Map());
    const names = ids.map((id) => baileysSignalMetaKey(type, id));
    const idsByName = new Map(names.map((name, index) => [name, ids[index]!]));
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      const result = await client.query<{ meta_key: string; value_text: string }>(`
        SELECT meta_key, value_text FROM channel_meta
        WHERE channel_id = $1::BIGINT AND meta_key = ANY($2::TEXT[])
          AND value_kind = 'text' AND value_text IS NOT NULL
      `, [channel.id, names]);
      return new Map(result.rows.flatMap((row) => {
        const id = idsByName.get(row.meta_key);
        return id === undefined ? [] : [[id, row.value_text] as const];
      }));
    });
  }

  writeSignalKeys(
    channel: WhatsAppBaileysChannel,
    leaseOwner: string,
    changes: readonly { type: keyof SignalDataTypeMap; id: string; ciphertext?: string }[],
  ): Promise<void> {
    validateLease(leaseOwner, 1_000);
    if (changes.length > MAXIMUM_SIGNAL_CHANGES) throw new WhatsAppBaileysStateUnavailableError();
    const normalized = changes.map((change) => {
      validateSignalRequest(change.type, [change.id]);
      if (change.ciphertext !== undefined) validateCiphertext(change.ciphertext);
      return { ...change, metaKey: baileysSignalMetaKey(change.type, change.id) };
    });
    const totalBytes = normalized.reduce((total, entry) => (
      total + (entry.ciphertext === undefined ? 0 : Buffer.byteLength(entry.ciphertext, 'utf8'))
    ), 0);
    if (totalBytes > MAXIMUM_SIGNAL_BATCH_BYTES) throw new WhatsAppBaileysStateUnavailableError();
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      await lockState(client, channel.networkId);
      await requireOwnedLease(client, channel.id, leaseOwner);
      const removed = normalized.filter((entry) => entry.ciphertext === undefined).map((entry) => entry.metaKey);
      if (removed.length > 0) {
        await client.query(`
          DELETE FROM channel_meta
          WHERE channel_id = $1::BIGINT AND meta_key = ANY($2::TEXT[])
        `, [channel.id, removed]);
      }
      const saved = normalized.filter((entry): entry is typeof entry & { ciphertext: string } => (
        entry.ciphertext !== undefined
      ));
      if (saved.length > 0) {
        await client.query(`
          INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_text)
          SELECT $1::BIGINT, input.meta_key, 'text', input.value_text
          FROM UNNEST($2::TEXT[], $3::TEXT[]) AS input(meta_key, value_text)
          ON CONFLICT (channel_id, meta_key) DO UPDATE
          SET value_kind = 'text', value_text = EXCLUDED.value_text,
              value_integer = NULL, value_decimal = NULL, value_boolean = NULL,
              value_timestamp = NULL, value_json = NULL
        `, [channel.id, saved.map((entry) => entry.metaKey), saved.map((entry) => entry.ciphertext)]);
      }
    });
  }

  clearAuthState(channel: WhatsAppBaileysChannel, leaseOwner: string): Promise<void> {
    validateLease(leaseOwner, 1_000);
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      await lockState(client, channel.networkId);
      await requireOwnedLease(client, channel.id, leaseOwner);
      await client.query(`
        UPDATE channels SET status = 'disabled'
        WHERE id = $1::BIGINT AND channel_type = 'whatsapp'
          AND driver_key = $2
      `, [channel.id, WHATSAPP_BAILEYS_DRIVER_KEY]);
      await deleteBoundedState(client, channel.id, [
        BAILEYS_CREDENTIALS_META_KEY, `${META_PREFIX}signal.%`,
        BAILEYS_PAIRING_ATTEMPT_META_KEY, LEASE_META_KEY,
      ]);
    });
  }

  clearSignalKeys(channel: WhatsAppBaileysChannel, leaseOwner: string): Promise<void> {
    validateLease(leaseOwner, 1_000);
    return this.#runTransaction(deliveryContext(channel), async (client) => {
      await lockState(client, channel.networkId);
      await requireOwnedLease(client, channel.id, leaseOwner);
      await deleteBoundedState(client, channel.id, [`${META_PREFIX}signal.%`]);
    });
  }
}

async function exactChannel(client: NotificationDatabaseClient, networkId: string | undefined, lock: boolean) {
  const result = await client.query<ChannelRow>(`
    SELECT id::TEXT, network_id::TEXT, driver_key, status, revision::TEXT
    FROM channels
    WHERE network_id IS NOT DISTINCT FROM $1::BIGINT
      AND site_id IS NULL AND channel_key = 'core.whatsapp'
    ${lock ? 'FOR UPDATE' : ''}
  `, [networkId ?? null]);
  return result.rows[0];
}

async function lockState(client: NotificationDatabaseClient, networkId: string | undefined): Promise<void> {
  await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
    `whatsapp-baileys:${networkId ?? 'platform'}`,
  ]);
}

async function activeLease(client: NotificationDatabaseClient, channelId: string): Promise<boolean> {
  const result = await client.query<{ active: boolean }>(`
    SELECT CASE
      WHEN value_json->>'expiresAt' ~ '^[0-9]{1,16}$'
      THEN (value_json->>'expiresAt')::BIGINT
        > FLOOR(EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT
      ELSE FALSE
    END AS active FROM channel_meta
    WHERE channel_id = $1::BIGINT AND meta_key = $2 AND value_kind = 'json'
    FOR UPDATE
  `, [channelId, LEASE_META_KEY]);
  return result.rows[0]?.active === true;
}

async function ownsLease(client: NotificationDatabaseClient, channelId: string, owner: string): Promise<boolean> {
  const result = await client.query<{ owned: boolean }>(`
    SELECT CASE
      WHEN value_json->>'owner' = $3
        AND value_json->>'expiresAt' ~ '^[0-9]{1,16}$'
      THEN (value_json->>'expiresAt')::BIGINT
        > FLOOR(EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT
      ELSE FALSE
    END AS owned FROM channel_meta
    WHERE channel_id = $1::BIGINT AND meta_key = $2 AND value_kind = 'json'
    FOR UPDATE
  `, [channelId, LEASE_META_KEY, owner]);
  return result.rows[0]?.owned === true;
}

async function requireOwnedLease(client: NotificationDatabaseClient, channelId: string, owner: string): Promise<void> {
  if (!await ownsLease(client, channelId, owner)) {
    throw new WhatsAppBaileysPairingConflictError();
  }
}

async function deleteOwnedLease(client: NotificationDatabaseClient, channelId: string, owner: string): Promise<void> {
  await client.query(`
    DELETE FROM channel_meta
    WHERE channel_id = $1::BIGINT AND meta_key = $2 AND value_kind = 'json'
      AND value_json->>'owner' = $3
  `, [channelId, LEASE_META_KEY, owner]);
}

async function saveLease(
  client: NotificationDatabaseClient,
  channelId: string,
  owner: string,
  ttlMs: number,
): Promise<void> {
  await client.query(`
    INSERT INTO channel_meta (channel_id, meta_key, value_kind, value_json)
    VALUES (
      $1::BIGINT, $2, 'json',
      JSONB_BUILD_OBJECT(
        'owner', $3::TEXT,
        'expiresAt', FLOOR(EXTRACT(EPOCH FROM clock_timestamp()) * 1000)::BIGINT + $4::BIGINT
      )
    )
    ON CONFLICT (channel_id, meta_key) DO UPDATE
    SET value_kind = 'json', value_json = EXCLUDED.value_json,
        value_text = NULL, value_integer = NULL, value_decimal = NULL,
        value_boolean = NULL, value_timestamp = NULL
  `, [channelId, LEASE_META_KEY, owner, ttlMs]);
}

async function pairingRateLimited(client: NotificationDatabaseClient, channelId: string): Promise<boolean> {
  const result = await client.query<{ limited: boolean }>(`
    SELECT value_timestamp > NOW() - INTERVAL '60 seconds' AS limited FROM channel_meta
    WHERE channel_id = $1::BIGINT AND meta_key = $2 AND value_kind = 'timestamp'
  `, [channelId, LAST_PAIRING_META_KEY]);
  return result.rows[0]?.limited === true;
}

async function clearAllState(client: NotificationDatabaseClient, channelId: string): Promise<void> {
  await deleteBoundedState(client, channelId, [`${META_PREFIX}%`]);
}

async function deletePairingAttempt(
  client: NotificationDatabaseClient,
  channelId: string,
): Promise<void> {
  await client.query(`
    DELETE FROM channel_meta
    WHERE channel_id = $1::BIGINT AND meta_key = $2
  `, [channelId, BAILEYS_PAIRING_ATTEMPT_META_KEY]);
}

async function deleteBoundedState(
  client: NotificationDatabaseClient,
  channelId: string,
  patterns: readonly string[],
): Promise<void> {
  await client.query(`
    WITH bounded AS MATERIALIZED (
      SELECT id FROM channel_meta
      WHERE channel_id = $1::BIGINT
        AND meta_key LIKE ANY($2::TEXT[])
      ORDER BY id
      LIMIT $3
      FOR UPDATE
    )
    DELETE FROM channel_meta USING bounded
    WHERE channel_meta.id = bounded.id
  `, [channelId, patterns, MAXIMUM_STATE_CLEANUP_ROWS]);
}

export function baileysSignalMetaKey(type: keyof SignalDataTypeMap, id: string): string {
  return `${META_PREFIX}signal.${type}.${createHash('sha256').update(id).digest('hex')}`;
}

function validateSignalRequest(type: keyof SignalDataTypeMap, ids: readonly string[]): void {
  if (!/^[a-z][a-z0-9-]{1,31}$/u.test(type) || ids.length > MAXIMUM_SIGNAL_IDS
    || ids.some((id) => id.length === 0 || Buffer.byteLength(id, 'utf8') > 512)) {
    throw new WhatsAppBaileysStateUnavailableError();
  }
}

function validateCiphertext(value: string): void {
  if (value.length === 0 || Buffer.byteLength(value, 'utf8') > 64 * 1024) {
    throw new WhatsAppBaileysStateUnavailableError();
  }
}

function validateRevision(revision: string, allowZero: boolean): void {
  const pattern = allowZero ? /^(?:0|[1-9][0-9]*)$/u : /^[1-9][0-9]*$/u;
  if (!pattern.test(revision)) throw new InvalidWhatsAppPairingRequestError();
}

function validateLease(owner: string, ttlMs: number): void {
  if (!/^[A-Za-z0-9_-]{16,80}$/u.test(owner)
    || !Number.isSafeInteger(ttlMs) || ttlMs < 1 || ttlMs > 180_000) {
    throw new InvalidWhatsAppPairingRequestError();
  }
}

function authorize(scope: WhatsAppBaileysScope): void {
  if (!scope.platformAdmin && !(scope.networkAdmin && scope.networkId !== undefined)) {
    throw new WhatsAppBaileysCapabilityRequiredError();
  }
  if (scope.networkId !== undefined && !/^[1-9][0-9]*$/u.test(scope.networkId)) {
    throw new InvalidWhatsAppPairingRequestError();
  }
}

function adminContext(scope: WhatsAppBaileysScope): WhatsAppBaileysTransactionContext {
  return {
    networkId: scope.networkId,
    platformAdmin: scope.platformAdmin,
    networkAdmin: scope.networkAdmin,
  };
}

function deliveryContext(channel: WhatsAppBaileysChannel): WhatsAppBaileysTransactionContext {
  return { networkId: channel.effectiveNetworkId, notificationDelivery: true };
}

export type WhatsAppBaileysTransactionContext = NotificationTransactionContext;

function channelFromRow(row: ChannelRow): WhatsAppBaileysChannel {
  return {
    id: row.id,
    ...(row.network_id === null ? {} : { networkId: row.network_id }),
    ...(row.network_id === null ? {} : { effectiveNetworkId: row.network_id }),
    channelKey: 'core.whatsapp',
    type: 'whatsapp',
    driverKey: WHATSAPP_BAILEYS_DRIVER_KEY,
  };
}

function emptyStatus(scope: WhatsAppBaileysScope): WhatsAppBaileysStoredStatus {
  return {
    source: scope.networkId === undefined ? 'platform' : 'network',
    ...(scope.networkId === undefined ? {} : { sourceNetworkId: scope.networkId }),
    revision: '0',
    available: false,
    connected: false,
  };
}

async function pluginActive(client: NotificationDatabaseClient, networkId: string | undefined): Promise<boolean> {
  const result = await client.query<{ active: boolean }>(`
    SELECT effective_network_plugin_status(
      $1::BIGINT,
      'whatsapp-baileys'
    ) = 'enabled' AS active
  `, [networkId ?? null]);
  return result.rows[0]?.active === true;
}
