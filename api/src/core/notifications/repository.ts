import type { Notification, NotificationPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { parseDatabaseCount } from '../pagination.ts';
import { withTransaction } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  NotificationNotFoundError,
  NotificationRevisionConflictError,
} from './errors.ts';
import type {
  NotificationActor,
  NotificationListInput,
  NotificationReadAllInput,
  NotificationRepositoryContract,
  NotificationStateInput,
  NotificationTransactionRunner,
} from './types.ts';

type NotificationRow = {
  id: string | null;
  site_id: string | null;
  title: string | null;
  body: string | null;
  action_url: string | null;
  status: Notification['status'] | null;
  read_at: Date | null;
  archived_at: Date | null;
  created_at: Date | null;
  updated_at: Date | null;
  revision: string | null;
  unread_count?: string;
  unread_overflow?: boolean;
  unread_through_id?: string | null;
};

export class NotificationRepository implements NotificationRepositoryContract {
  private readonly runTransaction: NotificationTransactionRunner;

  constructor(runTransaction: NotificationTransactionRunner = withTransaction) {
    this.runTransaction = runTransaction;
  }

  list(
    tenant: TenantContext,
    actor: NotificationActor,
    input: NotificationListInput,
  ): Promise<NotificationPage> {
    return this.runTransaction(actor.transactionContext, async (client) => {
      const result = await client.query<NotificationRow>(`
        WITH unread_sample AS (
          SELECT notification.id
          FROM notifications AS notification
          WHERE notification.network_id = $1::BIGINT
            AND notification.recipient_user_id = $2::BIGINT
            AND (notification.site_id IS NULL OR notification.site_id = $3::BIGINT)
            AND notification.visibility = 'inbox'
            AND notification.status = 'unread'
          ORDER BY notification.id DESC
          LIMIT 101
        ),
        summary AS (
          SELECT
            LEAST(COUNT(*), 100)::TEXT AS unread_count,
            COUNT(*) > 100 AS unread_overflow,
            MAX(id)::TEXT AS unread_through_id
          FROM unread_sample
        ),
        page_rows AS (
          SELECT
            notification.id::TEXT AS id,
            notification.site_id::TEXT AS site_id,
            notification.title,
            notification.body,
            notification.action_url,
            notification.status,
            notification.read_at,
            notification.archived_at,
            notification.created_at,
            notification.updated_at,
            to_char(
              notification.updated_at AT TIME ZONE 'UTC',
              'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
            ) AS revision
          FROM notifications AS notification
          WHERE notification.network_id = $1::BIGINT
            AND notification.recipient_user_id = $2::BIGINT
            AND (notification.site_id IS NULL OR notification.site_id = $3::BIGINT)
            AND notification.visibility = 'inbox'
            AND (
              ($4::TEXT = 'inbox' AND notification.status <> 'archived')
              OR notification.status = $4::TEXT
            )
            AND ($5::BIGINT IS NULL OR notification.id < $5::BIGINT)
          ORDER BY notification.id DESC
          LIMIT $6::INTEGER
        )
        SELECT summary.*, page_rows.*
        FROM summary
        LEFT JOIN page_rows ON TRUE
      `, [
        tenant.network_id,
        actor.userId,
        tenant.site_id,
        input.status,
        input.beforeId ?? null,
        input.limit + 1,
      ]);

      const first = result.rows[0];
      if (!first) throw new Error('Notification summary was not returned by PostgreSQL.');
      const rows = result.rows.filter(hasNotification);
      const hasMore = rows.length > input.limit;
      const visibleRows = hasMore ? rows.slice(0, input.limit) : rows;
      return {
        items: visibleRows.map(notificationFromRow),
        next_before_id: hasMore ? visibleRows.at(-1)?.id ?? null : null,
        unread_count: countFromDatabase(first.unread_count),
        unread_overflow: first.unread_overflow === true,
        unread_through_id: first.unread_through_id ?? null,
      };
    });
  }

  updateState(
    tenant: TenantContext,
    actor: NotificationActor,
    notificationId: string,
    input: NotificationStateInput,
  ): Promise<Notification> {
    return this.runTransaction(actor.transactionContext, async (client) => {
      const update = await client.query<NotificationRow>(`
        UPDATE notifications
        SET
          status = $5::TEXT,
          read_at = CASE
            WHEN $5::TEXT = 'unread' THEN NULL
            WHEN $5::TEXT = 'read' THEN COALESCE(read_at, NOW())
            ELSE read_at
          END,
          archived_at = CASE WHEN $5::TEXT = 'archived' THEN NOW() ELSE NULL END
        WHERE network_id = $1::BIGINT
          AND recipient_user_id = $2::BIGINT
          AND (site_id IS NULL OR site_id = $3::BIGINT)
          AND visibility = 'inbox'
          AND id = $4::BIGINT
          AND to_char(
            updated_at AT TIME ZONE 'UTC',
            'YYYY-MM-DD"T"HH24:MI:SS.US"Z"'
          ) = $6::TEXT
        RETURNING
          id::TEXT, site_id::TEXT, title, body, action_url, status,
          read_at, archived_at, created_at, updated_at,
          to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS revision
      `, [
        tenant.network_id,
        actor.userId,
        tenant.site_id,
        notificationId,
        input.status,
        input.revision,
      ]);
      const updated = update.rows[0];
      if (updated && hasNotification(updated)) return notificationFromRow(updated);

      const current = await notificationById(client, tenant, actor.userId, notificationId);
      if (!current) throw new NotificationNotFoundError();
      if (!hasNotification(current)) {
        throw new Error('PostgreSQL returned an invalid notification row.');
      }
      if (current.status === input.status) return notificationFromRow(current);
      throw new NotificationRevisionConflictError();
    });
  }

  markAllRead(
    tenant: TenantContext,
    actor: NotificationActor,
    input: NotificationReadAllInput,
  ): Promise<number> {
    return this.runTransaction(actor.transactionContext, async (client) => {
      const result = await client.query(`
        UPDATE notifications
        SET status = 'read', read_at = NOW(), archived_at = NULL
        WHERE network_id = $1::BIGINT
          AND recipient_user_id = $2::BIGINT
          AND (site_id IS NULL OR site_id = $3::BIGINT)
          AND visibility = 'inbox'
          AND status = 'unread'
          AND id <= $4::BIGINT
      `, [tenant.network_id, actor.userId, tenant.site_id, input.throughId]);
      return result.rowCount ?? 0;
    });
  }
}

async function notificationById(
  client: PoolClient,
  tenant: TenantContext,
  userId: string,
  notificationId: string,
): Promise<NotificationRow | undefined> {
  const result = await client.query<NotificationRow>(`
    SELECT
      id::TEXT, site_id::TEXT, title, body, action_url, status,
      read_at, archived_at, created_at, updated_at,
      to_char(updated_at AT TIME ZONE 'UTC', 'YYYY-MM-DD"T"HH24:MI:SS.US"Z"') AS revision
    FROM notifications
    WHERE network_id = $1::BIGINT
      AND recipient_user_id = $2::BIGINT
      AND (site_id IS NULL OR site_id = $3::BIGINT)
      AND visibility = 'inbox'
      AND id = $4::BIGINT
  `, [tenant.network_id, userId, tenant.site_id, notificationId]);
  return result.rows[0];
}

function hasNotification(row: NotificationRow): row is NotificationRow & {
  id: string;
  title: string;
  body: string;
  status: Notification['status'];
  created_at: Date;
  updated_at: Date;
  revision: string;
} {
  return row.id !== null
    && row.title !== null
    && row.body !== null
    && row.status !== null
    && row.created_at instanceof Date
    && row.updated_at instanceof Date
    && typeof row.revision === 'string';
}

function notificationFromRow(row: NotificationRow & {
  id: string;
  title: string;
  body: string;
  status: Notification['status'];
  created_at: Date;
  updated_at: Date;
  revision: string;
}): Notification {
  return {
    id: row.id,
    site_id: row.site_id,
    title: row.title,
    body: row.body,
    action_path: safeActionPath(row.action_url),
    status: row.status,
    read_at: timestamp(row.read_at),
    archived_at: timestamp(row.archived_at),
    created_at: row.created_at.toISOString(),
    revision: row.revision,
  };
}

function safeActionPath(value: string | null): string | null {
  if (!value || !value.startsWith('/') || value.startsWith('//') || /[ #]/u.test(value)) return null;
  return value.length <= 500 ? value : null;
}

function timestamp(value: Date | null): string | null {
  return value instanceof Date && !Number.isNaN(value.valueOf()) ? value.toISOString() : null;
}

function countFromDatabase(value: string | undefined): number {
  const count = parseDatabaseCount(value, {
    invalid: 'Notification count was not returned by PostgreSQL.',
    overflow: 'Notification count exceeds the contract bound.',
  });
  if (count > 100) {
    throw new Error('Notification count exceeds the contract bound.');
  }
  return count;
}
