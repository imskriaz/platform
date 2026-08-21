import type { Notification, NotificationPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';

export type NotificationStatus = Notification['status'];
export type NotificationListStatus = 'inbox' | 'unread' | 'archived';

export type NotificationListInput = {
  status: NotificationListStatus;
  beforeId?: string;
  limit: number;
};

export type NotificationStateInput = {
  status: NotificationStatus;
  revision: string;
};

export type NotificationReadAllInput = {
  throughId: string;
};

export type NotificationActor = {
  userId: string;
  transactionContext: TransactionContext;
};

export interface NotificationRepositoryContract {
  list(
    tenant: TenantContext,
    actor: NotificationActor,
    input: NotificationListInput,
  ): Promise<NotificationPage>;
  updateState(
    tenant: TenantContext,
    actor: NotificationActor,
    notificationId: string,
    input: NotificationStateInput,
  ): Promise<Notification>;
  markAllRead(
    tenant: TenantContext,
    actor: NotificationActor,
    input: NotificationReadAllInput,
  ): Promise<number>;
}

export type NotificationTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
