import type { PoolClient } from 'pg';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  InvalidEncryptedNotificationError,
  NotificationChannelUnavailableError,
  NotificationEncryptionKeyUnavailableError,
  NotificationIdempotencyConflictError,
} from './errors.ts';
import { DeliveryPayloadVault } from './payload-vault.ts';
import type {
  DeliveryChannelSnapshot, DeliveryClaim, DeliveryPayload, DeliveryRecord, NormalizedNotification,
  NotificationDeliveryRepositoryContract, NotificationDeliveryTransactionRunner,
} from './types.ts';
import type { ConfiguredChannel, NotificationTransport } from '@platform/notification-contracts';
import { taskResourceConfiguration, type TaskResourceConfiguration } from '../tasks/configuration.ts';
import { notificationOutboxResourceConfiguration, type NotificationOutboxResourceConfiguration } from './outbox-configuration.ts';
import { NotificationSendFailedError } from '@platform/notification-contracts';

const MAXIMUM_ATTEMPTS = 10;

type ChannelRow = {
  id: string; network_id: string | null; channel_key: string; channel_type: NotificationTransport;
  driver_key: string; sender_identity: string | null; revision: string;
};
type MetaRow = {
  meta_key: string | null;
  value_kind: 'text' | 'integer' | 'decimal' | 'boolean' | 'timestamp' | 'json' | null;
  value_text: string | null; value_integer: string | null; value_boolean: boolean | null;
};
type DeliveryRow = {
  id: string; network_id: string; site_id: string; channel_id: string;
  request_hash: string; idempotency_key: string; delivery_status: DeliveryRecord['status'];
  attempt_count: number; delivery_lease_token: string | null; provider_message_id: string | null;
  delivery_lease_expires_at?: Date | null;
  encrypted_payload?: string | null;
  current_channel_revision?: string;
  current_driver_key?: string;
  current_credential_authority?: string | null;
};
type NotificationWorkerTransactionRunner = <T>(operation: (client: PoolClient) => Promise<T>) => Promise<T>;

export class NotificationDeliveryRepository implements NotificationDeliveryRepositoryContract {
  private readonly runTransaction: NotificationDeliveryTransactionRunner;
  private readonly runWorkerTransaction: NotificationWorkerTransactionRunner;
  private readonly payloadVault: DeliveryPayloadVault;
  private readonly resources: TaskResourceConfiguration;
  private readonly outboxResources: NotificationOutboxResourceConfiguration;

  constructor(
    runTransaction: NotificationDeliveryTransactionRunner = deliveryTransaction,
    environment: NodeJS.ProcessEnv = process.env,
    runWorkerTransaction: NotificationWorkerTransactionRunner = notificationWorkerTransaction,
  ) {
    this.runTransaction = runTransaction;
    this.runWorkerTransaction = runWorkerTransaction;
    this.payloadVault = new DeliveryPayloadVault(environment);
    this.resources = taskResourceConfiguration(environment);
    this.outboxResources = notificationOutboxResourceConfiguration(environment);
  }

  resolveChannel(networkId: string, type: NotificationTransport): Promise<ConfiguredChannel | undefined> {
    return this.runTransaction(networkId, (client) => resolveChannel(client, networkId, type));
  }

  reserve(
    tenant: TenantContext,
    notification: NormalizedNotification,
    claimImmediately: boolean,
  ): Promise<DeliveryRecord> {
    return this.runTransaction(tenant.network_id, (client) => (
      this.reserveInTransaction(client, tenant, notification, claimImmediately)
    ));
  }

  async reserveInTransaction(
    client: PoolClient,
    tenant: TenantContext,
    notification: NormalizedNotification,
    claimImmediately: boolean,
  ): Promise<DeliveryRecord> {
      // Every reservation producer, including transactional extension writes,
      // shares this lock. Idempotent reads succeed even when the queue is full.
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [`notification-outbox:${tenant.network_id}`]);
      let existing = await deliveryByKey(client, tenant, notification.idempotencyKey);
      let created = false;
      if (!existing) {
        if (notification.supersedePending) {
          await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [
            ['notification-supersession', tenant.network_id, tenant.site_id,
              notification.type, notification.notificationType, notification.recipient].join(':'),
          ]);
          // A duplicate caller can have inserted while this transaction waited
          // for the supersession lock. Recheck before retiring older work so an
          // idempotent replay cannot cancel the delivery it is replaying.
          existing = await deliveryByKey(client, tenant, notification.idempotencyKey);
        }
        if (!existing) {
          const channel = await resolveChannel(client, tenant.network_id, notification.type);
          if (!channel) throw new NotificationChannelUnavailableError();
          if (notification.supersedePending) await supersedePending(client, tenant, notification);
          await this.admit(client, tenant.network_id);
          const inserted = await client.query<DeliveryRow>(`
          INSERT INTO notifications (
            network_id, site_id, channel_id, recipient_user_id, recipient_address,
            notification_type, title, body, action_url, visibility, sensitive,
            idempotency_key, request_hash, next_attempt_at, expires_at, driver_owner
          ) VALUES (
            $1::BIGINT, $2::BIGINT, $3::BIGINT, $4::BIGINT, $5,
            $6, $7, $8, $9, $10, $11, $12, $13, NOW(), $14::TIMESTAMPTZ, $15
          )
          ON CONFLICT (network_id, site_id, idempotency_key) DO NOTHING
          RETURNING ${deliveryColumns()}
          `, [
            tenant.network_id, tenant.site_id, channel.id, notification.recipientUserId ?? null,
            notification.recipient, notification.notificationType, notification.subject,
            notification.body, notification.actionPath ?? null, notification.visibility,
            notification.sensitive, notification.idempotencyKey, notification.requestHash,
            notification.expiresAt ?? null, channel.driverKey.split('.', 1)[0],
          ]);
          existing = inserted.rows[0] ?? await deliveryByKey(client, tenant, notification.idempotencyKey);
          created = inserted.rows[0] !== undefined;
          if (!existing) throw new Error('The notification reservation was not returned by PostgreSQL.');
          if (created) {
            const encryptedPayload = this.payloadVault.seal(binding(existing), {
              channel,
              ...(notification.source === undefined ? {} : { source: notification.source }),
              ...(notification.attachments === undefined ? {} : { attachments: notification.attachments }),
              message: {
                type: notification.type, to: notification.recipient,
                ...(channel.senderIdentity === undefined ? {} : { from: channel.senderIdentity }),
                ...((notification.type === 'mail' || notification.type === 'push') ? { subject: notification.deliverySubject } : {}),
                ...(notification.actionPath === undefined ? {} : { actionPath: notification.actionPath }),
                body: notification.deliveryBody,
              },
            });
            await client.query(`
            INSERT INTO notification_meta (
              network_id, notification_id, meta_key, value_kind, value_text
            ) VALUES ($1::BIGINT, $2::BIGINT, 'delivery_payload', 'text', $3)
            `, [tenant.network_id, existing.id, encryptedPayload]);
            if (notification.source) await client.query(`
              INSERT INTO notification_source (notification_id, network_id, site_id, owner_key, resource_id, event_id)
              VALUES ($1::BIGINT,$2::BIGINT,$3::BIGINT,$4,$5,$6)
            `, [existing.id, tenant.network_id, tenant.site_id, notification.source.owner, notification.source.resourceId, notification.source.eventId]);
          }
        }
      }
      if (existing.request_hash !== notification.requestHash) throw new NotificationIdempotencyConflictError();
      if (!claimImmediately) return deliveryRecord(existing, false, created);
      await terminalizeExpired(client, tenant.network_id, 16);
      const { claim, terminalized } = await claimOne(
        client, tenant.network_id, existing.id, this.payloadVault, this.resources.leaseMs,
      );
      return claim
        ? deliveryRecord({ ...existing, delivery_status: 'sending' }, true, created, claim)
        : deliveryRecord(
            terminalized ? { ...existing, delivery_status: 'failed' }
              : await deliveryByKey(client, tenant, notification.idempotencyKey) ?? existing,
            false,
            created,
          );
  }

  private async admit(client: PoolClient, networkId: string): Promise<void> {
    const result = await client.query<{ active: string; payloads: string }>(`
      SELECT
        (SELECT COUNT(*) FROM (SELECT id FROM notifications
          WHERE network_id = $1::BIGINT AND delivery_status IN ('pending', 'sending')
          LIMIT $2::INTEGER) AS bounded_active)::TEXT AS active,
        (SELECT COUNT(*) FROM (SELECT notification_id FROM notification_meta
          WHERE network_id = $1::BIGINT AND meta_key = 'delivery_payload' AND value_kind = 'text'
          LIMIT $3::INTEGER) AS bounded_payloads)::TEXT AS payloads
    `, [networkId, this.outboxResources.activeCapacity, this.outboxResources.retainedPayloadCapacity]);
    const counts = result.rows[0];
    if (!counts) throw new Error('Notification outbox capacity was not returned.');
    const active = Number(counts.active);
    const payloads = Number(counts.payloads);
    if (!Number.isSafeInteger(active) || active < 0 || !Number.isSafeInteger(payloads) || payloads < 0) {
      throw new Error('Notification outbox capacity was invalid.');
    }
    if (active >= this.outboxResources.activeCapacity || payloads >= this.outboxResources.retainedPayloadCapacity) {
      throw new NotificationSendFailedError('Notification delivery is busy. Try again.', true);
    }
  }

  discoverDueNetworks(limit: number, afterNetworkId?: string): Promise<string[]> {
    return this.runWorkerTransaction(async (client) => {
      const result = await client.query<{ network_id: string }>(`
        WITH candidates AS (
          (SELECT network.id AS network_id, 0 AS traversal_pass
           FROM networks AS network
           WHERE ($2::BIGINT IS NULL OR network.id > $2::BIGINT)
             AND ${actionableNotificationExists('network.id')}
           ORDER BY network.id
           LIMIT $1)
          UNION ALL
          (SELECT network.id AS network_id, 1 AS traversal_pass
           FROM networks AS network
           WHERE $2::BIGINT IS NOT NULL
             AND network.id <= $2::BIGINT
             AND ${actionableNotificationExists('network.id')}
           ORDER BY network.id
           LIMIT $1)
        )
        SELECT network_id::TEXT FROM candidates
        ORDER BY traversal_pass, network_id
        LIMIT $1
      `, [limit, afterNetworkId ?? null]);
      return result.rows.map((row) => row.network_id);
    });
  }

  discoverCleanupNetworks(limit: number, afterNetworkId?: string): Promise<string[]> {
    return this.runWorkerTransaction(async (client) => {
      const result = await client.query<{ network_id: string }>(`
        WITH candidates AS (
          (SELECT network.id AS network_id, 0 AS traversal_pass
           FROM networks AS network
           WHERE ($2::BIGINT IS NULL OR network.id > $2::BIGINT)
             AND ${cleanupNotificationExists('network.id')}
           ORDER BY network.id
           LIMIT $1)
          UNION ALL
          (SELECT network.id AS network_id, 1 AS traversal_pass
           FROM networks AS network
           WHERE $2::BIGINT IS NOT NULL
             AND network.id <= $2::BIGINT
             AND ${cleanupNotificationExists('network.id')}
           ORDER BY network.id
           LIMIT $1)
        )
        SELECT network_id::TEXT FROM candidates
        ORDER BY traversal_pass, network_id
        LIMIT $1
      `, [limit, afterNetworkId ?? null]);
      return result.rows.map((row) => row.network_id);
    });
  }

  claimDue(networkId: string, limit: number): Promise<DeliveryClaim[]> {
    return this.runTransaction(networkId, async (client) => {
      await terminalizeExpired(client, networkId, Math.max(limit, 16));
      const result = await client.query<DeliveryRow>(claimQuery(), [networkId, null, limit, this.resources.leaseMs]);
      return validateClaimedChannels(client, networkId, result.rows, this.payloadVault);
    });
  }

  renew(claim: DeliveryClaim): Promise<boolean> {
    return this.runTransaction(claim.networkId, async (client) => {
      const result = await client.query(`
        UPDATE notifications SET delivery_lease_expires_at = NOW() + $5::INTEGER * INTERVAL '1 millisecond'
        WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
          AND delivery_status = 'sending' AND delivery_lease_token = $4::UUID
          AND delivery_lease_expires_at > NOW()
          AND (expires_at IS NULL OR expires_at > NOW())
        RETURNING id
      `, [claim.networkId, claim.siteId, claim.id, claim.leaseToken, this.resources.leaseMs]);
      return result.rows.length === 1;
    });
  }

  markSent(claim: DeliveryClaim, providerMessageId?: string): Promise<void> {
    return this.runTransaction(claim.networkId, async (client) => {
      const result = await client.query<{ changed: string }>(`
        WITH updated AS (
          UPDATE notifications SET delivery_status = 'sent', sent_at = NOW(), failed_at = NULL,
              provider_message_id = $4, next_attempt_at = NULL,
              delivery_lease_token = NULL, delivery_lease_expires_at = NULL
          WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
            AND delivery_status = 'sending' AND delivery_lease_token = $5::UUID
            AND delivery_lease_expires_at > NOW()
          RETURNING id, network_id
        ), deleted AS (
          DELETE FROM notification_meta AS meta USING updated
          WHERE meta.network_id = updated.network_id AND meta.notification_id = updated.id
            AND meta.meta_key = 'delivery_payload'
        )
        SELECT COUNT(*)::TEXT AS changed FROM updated
      `, [claim.networkId, claim.siteId, claim.id, providerMessageId ?? null, claim.leaseToken]);
      if (result.rows[0]?.changed !== '1') throw new Error('The claimed notification could not be marked sent.');
    });
  }

  scheduleRetry(claim: DeliveryClaim, nextAttemptAt: Date): Promise<'pending' | 'failed'> {
    return this.runTransaction(claim.networkId, async (client) => {
      const terminal = claim.attemptCount >= MAXIMUM_ATTEMPTS;
      const result = await client.query<{ delivery_status: 'pending' | 'failed' }>(`
        WITH updated AS (
          UPDATE notifications
          SET delivery_status = CASE WHEN $6::BOOLEAN THEN 'failed' ELSE 'pending' END,
              failed_at = CASE WHEN $6::BOOLEAN THEN NOW() ELSE NULL END,
              next_attempt_at = CASE WHEN $6::BOOLEAN THEN NULL ELSE $5::TIMESTAMPTZ END,
              delivery_lease_token = NULL, delivery_lease_expires_at = NULL
          WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
            AND delivery_status = 'sending' AND delivery_lease_token = $4::UUID
            AND delivery_lease_expires_at > NOW()
          RETURNING id, network_id, delivery_status
        ), deleted AS (
          DELETE FROM notification_meta AS meta USING updated
          WHERE $6::BOOLEAN AND meta.network_id = updated.network_id
            AND meta.notification_id = updated.id AND meta.meta_key = 'delivery_payload'
        )
        SELECT delivery_status FROM updated
      `, [claim.networkId, claim.siteId, claim.id, claim.leaseToken, nextAttemptAt, terminal]);
      const status = result.rows[0]?.delivery_status;
      if (!status) throw new Error('The claimed notification could not be scheduled for retry.');
      return status;
    });
  }

  markFailed(claim: DeliveryClaim): Promise<void> {
    return this.runTransaction(claim.networkId, async (client) => {
      const result = await client.query<{ changed: string }>(`
        WITH updated AS (
          UPDATE notifications SET delivery_status = 'failed', failed_at = NOW(), sent_at = NULL,
              delivered_at = NULL, next_attempt_at = NULL,
              delivery_lease_token = NULL, delivery_lease_expires_at = NULL
          WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND id = $3::BIGINT
            AND delivery_status = 'sending' AND delivery_lease_token = $4::UUID
            AND delivery_lease_expires_at > NOW()
          RETURNING id, network_id
        ), deleted AS (
          DELETE FROM notification_meta AS meta USING updated
          WHERE meta.network_id = updated.network_id AND meta.notification_id = updated.id
            AND meta.meta_key = 'delivery_payload'
        )
        SELECT COUNT(*)::TEXT AS changed FROM updated
      `, [claim.networkId, claim.siteId, claim.id, claim.leaseToken]);
      if (result.rows[0]?.changed !== '1') throw new Error('The claimed notification could not be marked failed.');
    });
  }

  cleanupTerminal(networkId: string, limit: number): Promise<number> {
    return this.runTransaction(networkId, async (client) => {
      // Terminal payloads are delivery bytes, not inbox/audit objects. Clear
      // stranded bytes independently while preserving every business record.
      await client.query(`
        WITH candidates AS MATERIALIZED (
          SELECT meta.id FROM notification_meta AS meta
          JOIN notifications AS notification ON notification.network_id = meta.network_id AND notification.id = meta.notification_id
          WHERE meta.network_id = $1::BIGINT AND meta.meta_key = 'delivery_payload' AND meta.value_kind = 'text'
            AND notification.delivery_status IN ('sent', 'delivered', 'failed')
          -- Delivery can delete immutable payloads but cannot update metadata.
          -- Serialize cleanup on its owning notification using the existing
          -- scoped delivery UPDATE policy, without widening metadata RLS.
          ORDER BY meta.notification_id LIMIT $2 FOR UPDATE OF notification SKIP LOCKED
        )
        DELETE FROM notification_meta USING candidates WHERE notification_meta.id = candidates.id
      `, [networkId, limit]);
      const result = await client.query(`
        WITH candidates AS MATERIALIZED (
          SELECT id FROM notifications
          WHERE network_id = $1::BIGINT AND visibility = 'delivery_only'
            AND delivery_status IN ('sent', 'delivered', 'failed')
            AND updated_at <= NOW() - INTERVAL '30 days'
          ORDER BY updated_at, id LIMIT $2 FOR UPDATE SKIP LOCKED
        )
        DELETE FROM notifications USING candidates
        WHERE notifications.network_id = $1::BIGINT AND notifications.id = candidates.id
      `, [networkId, limit]);
      return result.rowCount ?? 0;
    });
  }
}

function actionableNotificationExists(networkIdExpression: string): string {
  return `EXISTS (
    SELECT 1 FROM notifications AS notification
    WHERE notification.network_id = ${networkIdExpression}
      AND notification.delivery_status IN ('pending', 'sending')
      AND (
        (notification.delivery_status = 'pending' AND notification.next_attempt_at <= NOW())
        OR (notification.delivery_status = 'sending' AND notification.delivery_lease_expires_at <= NOW())
        OR notification.attempt_count >= ${MAXIMUM_ATTEMPTS}
        OR (notification.expires_at IS NOT NULL AND notification.expires_at <= NOW())
        OR network.status <> 'active'
        OR NOT EXISTS (
          SELECT 1 FROM sites AS active_site
          WHERE active_site.id = notification.site_id
            AND active_site.network_id = notification.network_id
            AND active_site.status IN ('public', 'private')
        )
        OR (notification.driver_owner <> 'core' AND effective_network_plugin_status(
          notification.network_id, notification.driver_owner
        ) IS DISTINCT FROM 'enabled')
        OR NOT EXISTS (
          SELECT 1 FROM channels AS active_channel
          WHERE active_channel.id = notification.channel_id
            AND active_channel.status = 'enabled'
        )
        OR NOT EXISTS (
          SELECT 1 FROM notification_meta AS payload
          WHERE payload.network_id = notification.network_id
            AND payload.notification_id = notification.id
            AND payload.meta_key = 'delivery_payload' AND payload.value_kind = 'text'
        )
      )
  )`;
}

function cleanupNotificationExists(networkIdExpression: string): string {
  return `(EXISTS (
    SELECT 1 FROM notifications AS notification
    WHERE notification.network_id = ${networkIdExpression}
      AND notification.visibility = 'delivery_only'
      AND notification.delivery_status IN ('sent', 'delivered', 'failed')
      AND notification.updated_at <= NOW() - INTERVAL '30 days'
  ) OR EXISTS (
    SELECT 1 FROM notification_meta AS meta
    JOIN notifications AS notification ON notification.network_id = meta.network_id AND notification.id = meta.notification_id
    WHERE meta.network_id = ${networkIdExpression} AND meta.meta_key = 'delivery_payload' AND meta.value_kind = 'text'
      AND notification.delivery_status IN ('sent', 'delivered', 'failed')
  ))`;
}

async function resolveChannel(client: PoolClient, networkId: string, type: NotificationTransport) {
  const result = await client.query<ChannelRow & MetaRow>(`
    WITH ancestors AS (
      SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
    ), effective_channels AS (
      SELECT DISTINCT ON (channel.channel_key)
             channel.id, channel.network_id, channel.channel_key, channel.channel_type,
             channel.driver_key, channel.sender_identity, channel.status, channel.priority,
             channel.revision
      FROM channels AS channel
      LEFT JOIN ancestors AS ancestor ON ancestor.network_id=channel.network_id
      WHERE (ancestor.network_id IS NOT NULL OR channel.network_id IS NULL)
        AND channel.site_id IS NULL AND channel.channel_type = $2
      ORDER BY channel.channel_key, ancestor.depth DESC NULLS LAST
    ), selected_channel AS (
      SELECT * FROM effective_channels
      WHERE status = 'enabled' AND (
        SPLIT_PART(driver_key, '.', 1) = 'core'
        OR effective_network_plugin_status(
          $1::BIGINT, SPLIT_PART(effective_channels.driver_key, '.', 1)
        ) = 'enabled'
      )
      ORDER BY priority, id LIMIT 1
    )
    SELECT selected_channel.id::TEXT, selected_channel.network_id::TEXT,
           selected_channel.channel_key, selected_channel.channel_type,
           selected_channel.driver_key, selected_channel.sender_identity,
           selected_channel.revision::TEXT,
           meta.meta_key, meta.value_kind, meta.value_text,
           meta.value_integer::TEXT, meta.value_boolean
    FROM selected_channel LEFT JOIN channel_meta AS meta
      ON meta.channel_id = selected_channel.id
     AND meta.meta_key NOT LIKE 'state.%'
    ORDER BY meta.meta_key
  `, [networkId, type]);
  const row = result.rows[0];
  if (!row) return undefined;
  const metadata = result.rows.filter((entry): entry is ChannelRow & MetaRow & {
    meta_key: string; value_kind: NonNullable<MetaRow['value_kind']>;
  } => entry.meta_key !== null && entry.value_kind !== null);
  return {
    id: row.id, ...(row.network_id === null ? {} : { networkId: row.network_id }),
    effectiveNetworkId: networkId,
    channelKey: row.channel_key, type: row.channel_type, driverKey: row.driver_key,
    revision: row.revision,
    ...(row.sender_identity === null ? {} : { senderIdentity: row.sender_identity }),
    metadata: Object.freeze(Object.fromEntries(metadata.map((entry) => [entry.meta_key, metaValue(entry)]))),
  } satisfies DeliveryChannelSnapshot;
}

async function deliveryByKey(client: PoolClient, tenant: TenantContext, idempotencyKey: string) {
  const result = await client.query<DeliveryRow>(`
    SELECT ${deliveryColumns()} FROM notifications
    WHERE network_id = $1::BIGINT AND site_id = $2::BIGINT AND idempotency_key = $3
  `, [tenant.network_id, tenant.site_id, idempotencyKey]);
  return result.rows[0];
}

async function claimOne(
  client: PoolClient,
  networkId: string,
  notificationId: string,
  payloadVault: DeliveryPayloadVault,
  leaseMs: number,
) {
  const result = await client.query<DeliveryRow>(claimQuery(), [networkId, notificationId, 1, leaseMs]);
  const claims = await validateClaimedChannels(client, networkId, result.rows, payloadVault);
  return { claim: claims[0], terminalized: result.rows.length > 0 && claims.length === 0 };
}

function claimQuery(): string {
  return `
    WITH ${effectiveChannelSelection()}, candidates AS MATERIALIZED (
      SELECT notification.id, current_channel.revision::TEXT AS current_channel_revision,
             current_channel.driver_key AS current_driver_key,
             current_channel.credential_authority AS current_credential_authority
      FROM notifications AS notification
      JOIN selected_channels AS current_channel
        ON current_channel.id = notification.channel_id
      WHERE notification.network_id = $1::BIGINT
        AND ($2::BIGINT IS NULL OR notification.id = $2::BIGINT)
        AND notification.attempt_count < ${MAXIMUM_ATTEMPTS}
        AND EXISTS (
          SELECT 1 FROM networks AS active_network
          WHERE active_network.id = notification.network_id
            AND active_network.status = 'active'
        )
        AND EXISTS (
          SELECT 1 FROM sites AS active_site
          WHERE active_site.id = notification.site_id
            AND active_site.network_id = notification.network_id
            AND active_site.status IN ('public', 'private')
        )
        AND (
          notification.driver_owner = 'core'
          OR effective_network_plugin_status(
            notification.network_id, notification.driver_owner
          ) = 'enabled'
        )
        AND (notification.expires_at IS NULL OR notification.expires_at > NOW())
        AND EXISTS (
          SELECT 1 FROM notification_meta AS payload
          WHERE payload.network_id = notification.network_id
            AND payload.notification_id = notification.id
            AND payload.meta_key = 'delivery_payload' AND payload.value_kind = 'text'
        )
        AND ((notification.delivery_status = 'pending' AND notification.next_attempt_at <= NOW())
          OR (notification.delivery_status = 'sending' AND notification.delivery_lease_expires_at <= NOW()))
      ORDER BY COALESCE(notification.next_attempt_at, notification.delivery_lease_expires_at), notification.id
      LIMIT $3 FOR UPDATE OF notification SKIP LOCKED
    ), claimed AS (
      UPDATE notifications AS notification
      SET delivery_status = 'sending', last_attempt_at = NOW(),
          attempt_count = notification.attempt_count + 1, next_attempt_at = NULL,
          delivery_lease_token = gen_random_uuid(),
          delivery_lease_expires_at = NOW() + $4::INTEGER * INTERVAL '1 millisecond', failed_at = NULL
      FROM candidates WHERE notification.id = candidates.id
      RETURNING notification.id, notification.network_id, notification.site_id,
                notification.channel_id, notification.request_hash, notification.idempotency_key,
                notification.delivery_status, notification.attempt_count,
                notification.delivery_lease_token, notification.provider_message_id,
                notification.delivery_lease_expires_at,
                candidates.current_channel_revision, candidates.current_driver_key,
                candidates.current_credential_authority
    )
    SELECT claimed.id::TEXT, claimed.network_id::TEXT, claimed.site_id::TEXT,
           claimed.channel_id::TEXT, claimed.request_hash, claimed.idempotency_key,
           claimed.delivery_status, claimed.attempt_count,
           claimed.delivery_lease_token::TEXT, claimed.provider_message_id,
           claimed.delivery_lease_expires_at,
           payload.value_text AS encrypted_payload, claimed.current_channel_revision,
           claimed.current_driver_key, claimed.current_credential_authority
    FROM claimed JOIN notification_meta AS payload
      ON payload.network_id = claimed.network_id AND payload.notification_id = claimed.id
     AND payload.meta_key = 'delivery_payload' AND payload.value_kind = 'text'
    ORDER BY claimed.id
  `;
}

async function terminalizeExpired(client: PoolClient, networkId: string, limit: number): Promise<void> {
  await client.query(`
    WITH ${effectiveChannelSelection()}, candidates AS MATERIALIZED (
      SELECT id FROM notifications
      WHERE network_id = $1::BIGINT AND delivery_status IN ('pending', 'sending')
        AND (delivery_status = 'pending' OR delivery_lease_expires_at <= NOW())
        AND (
          attempt_count >= ${MAXIMUM_ATTEMPTS}
          OR (expires_at IS NOT NULL AND expires_at <= NOW())
          OR NOT EXISTS (
            SELECT 1 FROM networks AS active_network
            WHERE active_network.id = notifications.network_id
              AND active_network.status = 'active'
          )
          OR NOT EXISTS (
            SELECT 1 FROM sites AS active_site
            WHERE active_site.id = notifications.site_id
              AND active_site.network_id = notifications.network_id
              AND active_site.status IN ('public', 'private')
          )
          OR (driver_owner <> 'core' AND effective_network_plugin_status(
            notifications.network_id, notifications.driver_owner
          ) IS DISTINCT FROM 'enabled')
          OR NOT EXISTS (
            SELECT 1 FROM selected_channels AS current_channel
            WHERE current_channel.id = notifications.channel_id
          )
          OR NOT EXISTS (
            SELECT 1 FROM notification_meta AS payload
            WHERE payload.network_id = notifications.network_id
              AND payload.notification_id = notifications.id
              AND payload.meta_key = 'delivery_payload' AND payload.value_kind = 'text'
          )
        )
      ORDER BY COALESCE(expires_at, last_attempt_at, created_at), id
      LIMIT $2 FOR UPDATE SKIP LOCKED
    ), updated AS (
      UPDATE notifications AS notification
      SET delivery_status = 'failed', failed_at = NOW(), next_attempt_at = NULL,
          last_attempt_at = COALESCE(notification.last_attempt_at, NOW()),
          attempt_count = GREATEST(notification.attempt_count, 1),
          delivery_lease_token = NULL, delivery_lease_expires_at = NULL
      FROM candidates WHERE notification.id = candidates.id
      RETURNING notification.id, notification.network_id
    )
    DELETE FROM notification_meta AS meta USING updated
    WHERE meta.network_id = updated.network_id AND meta.notification_id = updated.id
      AND meta.meta_key = 'delivery_payload'
  `, [networkId, limit]);
}

function effectiveChannelSelection(): string {
  return `ancestors AS MATERIALIZED (
      SELECT network_id, depth FROM network_ancestor_chain($1::BIGINT)
    ), effective_channels AS MATERIALIZED (
      SELECT DISTINCT ON (channel.channel_key)
             channel.id, channel.channel_type, channel.driver_key, channel.status,
             channel.priority, channel.revision,
             (SELECT credential.value_text
              FROM channel_meta AS credential
              WHERE credential.channel_id = channel.id
                AND credential.meta_key = 'credential_ciphertext'
                AND credential.value_kind = 'text') AS credential_authority
      FROM channels AS channel
      LEFT JOIN ancestors AS ancestor ON ancestor.network_id = channel.network_id
      WHERE (ancestor.network_id IS NOT NULL OR channel.network_id IS NULL)
        AND channel.site_id IS NULL
      ORDER BY channel.channel_key, ancestor.depth DESC NULLS LAST
    ), selected_channels AS MATERIALIZED (
      SELECT DISTINCT ON (effective.channel_type) effective.*
      FROM effective_channels AS effective
      WHERE effective.status = 'enabled'
        AND (SPLIT_PART(effective.driver_key, '.', 1) = 'core'
          OR effective_network_plugin_status(
            $1::BIGINT, SPLIT_PART(effective.driver_key, '.', 1)
          ) = 'enabled')
      ORDER BY effective.channel_type, effective.priority, effective.id
    )`;
}

async function validateClaimedChannels(
  client: PoolClient,
  networkId: string,
  rows: DeliveryRow[],
  payloadVault: DeliveryPayloadVault,
): Promise<DeliveryClaim[]> {
  const claims: DeliveryClaim[] = [];
  const stale: DeliveryClaim[] = [];
  for (const row of rows) {
    const claim = deliveryClaim(row);
    try {
      const payload = payloadVault.open(claim, claim.encryptedPayload);
      if (deliveryAuthorityMatches(row, payload)) claims.push(claim);
      else stale.push(claim);
    } catch (error) {
      // The service owns payload corruption and key-ring recovery semantics;
      // neither path can contact a provider before successfully opening it.
      if (error instanceof InvalidEncryptedNotificationError
        || error instanceof NotificationEncryptionKeyUnavailableError) {
        claims.push(claim);
      } else {
        throw error;
      }
    }
  }
  if (stale.length > 0) await terminalizeStaleClaims(client, networkId, stale);
  return claims;
}

function deliveryAuthorityMatches(row: DeliveryRow, payload: DeliveryPayload): boolean {
  const credential = payload.channel.metadata.credential_ciphertext;
  return payload.channel.id === row.channel_id
    && payload.channel.revision !== undefined
    && payload.channel.revision === row.current_channel_revision
    && payload.channel.driverKey === row.current_driver_key
    && (typeof credential === 'string' ? credential : null)
      === (row.current_credential_authority ?? null);
}

async function terminalizeStaleClaims(
  client: PoolClient,
  networkId: string,
  claims: DeliveryClaim[],
): Promise<void> {
  await client.query(`
    WITH stale AS (
      SELECT * FROM UNNEST($2::BIGINT[], $3::UUID[]) AS entry(id, lease_token)
    ), updated AS (
      UPDATE notifications AS notification
      SET delivery_status = 'failed', failed_at = NOW(), next_attempt_at = NULL,
          delivery_lease_token = NULL, delivery_lease_expires_at = NULL
      FROM stale
      WHERE notification.network_id = $1::BIGINT AND notification.id = stale.id
        AND notification.delivery_status = 'sending'
        AND notification.delivery_lease_token = stale.lease_token
      RETURNING notification.id, notification.network_id
    )
    DELETE FROM notification_meta AS meta USING updated
    WHERE meta.network_id = updated.network_id AND meta.notification_id = updated.id
      AND meta.meta_key = 'delivery_payload'
  `, [networkId, claims.map((claim) => claim.id), claims.map((claim) => claim.leaseToken)]);
}

async function supersedePending(
  client: PoolClient,
  tenant: TenantContext,
  notification: NormalizedNotification,
): Promise<void> {
  await client.query(`
    WITH candidates AS MATERIALIZED (
      SELECT candidate.id
      FROM notifications AS candidate
      JOIN channels AS channel ON channel.id = candidate.channel_id
      WHERE candidate.network_id = $1::BIGINT AND candidate.site_id = $2::BIGINT
        AND candidate.visibility = 'delivery_only' AND candidate.delivery_status = 'pending'
        AND candidate.notification_type = $3 AND candidate.recipient_address = $4
        AND channel.channel_type = $5
      ORDER BY candidate.id LIMIT 20 FOR UPDATE OF candidate SKIP LOCKED
    ), updated AS (
      UPDATE notifications AS candidate
      SET delivery_status = 'failed', failed_at = NOW(), next_attempt_at = NULL,
          last_attempt_at = COALESCE(candidate.last_attempt_at, NOW()),
          attempt_count = GREATEST(candidate.attempt_count, 1)
      FROM candidates WHERE candidate.id = candidates.id
      RETURNING candidate.id, candidate.network_id
    )
    DELETE FROM notification_meta AS meta USING updated
    WHERE meta.network_id = updated.network_id AND meta.notification_id = updated.id
      AND meta.meta_key = 'delivery_payload'
  `, [tenant.network_id, tenant.site_id, notification.notificationType,
    notification.recipient, notification.type]);
}

function deliveryRecord(row: DeliveryRow, claimed: boolean, created: boolean, claim?: DeliveryClaim): DeliveryRecord {
  return {
    id: row.id, requestHash: row.request_hash, status: row.delivery_status,
    ...(row.provider_message_id === null ? {} : { providerMessageId: row.provider_message_id }),
    claimed, created, ...(claim === undefined ? {} : { claim }),
  };
}

function deliveryClaim(row: DeliveryRow): DeliveryClaim {
  if (!row.delivery_lease_token || !row.encrypted_payload) throw new Error('The claimed delivery payload is unavailable.');
  if (!row.delivery_lease_expires_at || !Number.isFinite(new Date(row.delivery_lease_expires_at).getTime())) {
    throw new Error('The claimed delivery lease is unavailable.');
  }
  return {
    id: row.id, networkId: row.network_id, siteId: row.site_id, channelId: row.channel_id,
    requestHash: row.request_hash, idempotencyKey: row.idempotency_key,
    attemptCount: Number(row.attempt_count), leaseToken: row.delivery_lease_token,
    leaseExpiresAt: new Date(row.delivery_lease_expires_at!),
    encryptedPayload: row.encrypted_payload,
  };
}

function binding(row: DeliveryRow) {
  return { id: row.id, networkId: row.network_id, siteId: row.site_id, channelId: row.channel_id, requestHash: row.request_hash };
}

function deliveryColumns(): string {
  return `id::TEXT, network_id::TEXT, site_id::TEXT, channel_id::TEXT, request_hash,
          idempotency_key, delivery_status, attempt_count,
          delivery_lease_token::TEXT, provider_message_id`;
}

async function deliveryTransaction<T>(networkId: string, operation: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction({ networkId, notificationDelivery: true }, operation);
}

function notificationWorkerTransaction<T>(operation: (client: PoolClient) => Promise<T>): Promise<T> {
  return withTransaction({ notificationWorker: true }, operation);
}

function metaValue(row: MetaRow): string | number | boolean {
  if (row.value_kind === 'text' && row.value_text !== null) return row.value_text;
  if (row.value_kind === 'integer' && row.value_integer !== null) {
    const value = Number(row.value_integer);
    if (Number.isSafeInteger(value)) return value;
  }
  if (row.value_kind === 'boolean' && row.value_boolean !== null) return row.value_boolean;
  throw new Error(`Channel metadata ${row.meta_key} has an unsupported value kind.`);
}
