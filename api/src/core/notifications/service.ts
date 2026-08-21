import type {
  AuthUser,
  Notification,
  NotificationPage,
  NotificationReadAllResult,
} from '@alumnicommons/api-client';
import type { PublicHooks } from '../extensions/public-hooks.ts';
import { createPublicHooks } from '../extensions/public-hooks.ts';
import { principalTransactionContext } from '../auth/principal.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { InvalidNotificationInputError } from './errors.ts';
import type {
  NotificationListInput,
  NotificationReadAllInput,
  NotificationRepositoryContract,
  NotificationStateInput,
} from './types.ts';
import { positiveId } from './validation.ts';

export interface NotificationServiceContract {
  list(tenant: TenantContext, principal: AuthUser, input: NotificationListInput): Promise<NotificationPage>;
  updateState(
    tenant: TenantContext,
    principal: AuthUser,
    notificationId: string,
    input: NotificationStateInput,
  ): Promise<Notification>;
  markAllRead(
    tenant: TenantContext,
    principal: AuthUser,
    input: NotificationReadAllInput,
  ): Promise<NotificationReadAllResult>;
}

export class NotificationService implements NotificationServiceContract {
  private readonly repository: NotificationRepositoryContract;
  private readonly hooks: PublicHooks;

  constructor(
    repository: NotificationRepositoryContract,
    hooks: PublicHooks = createPublicHooks(),
  ) {
    this.repository = repository;
    this.hooks = hooks;
  }

  async list(
    tenant: TenantContext,
    principal: AuthUser,
    input: NotificationListInput,
  ): Promise<NotificationPage> {
    const page = await this.repository.list(tenant, actor(tenant, principal), input);
    return this.hooks.applyFilters('core.notifications.inbox.list', page, tenant, principal, input);
  }

  async updateState(
    tenant: TenantContext,
    principal: AuthUser,
    notificationId: string,
    input: NotificationStateInput,
  ): Promise<Notification> {
    if (!positiveId(notificationId)) throw new InvalidNotificationInputError();
    const notification = await this.repository.updateState(
      tenant,
      actor(tenant, principal),
      notificationId,
      input,
    );
    await this.notifyStateChanged(tenant, principal, notificationId, input.status);
    return notification;
  }

  async markAllRead(
    tenant: TenantContext,
    principal: AuthUser,
    input: NotificationReadAllInput,
  ): Promise<NotificationReadAllResult> {
    if (!positiveId(input.throughId)) throw new InvalidNotificationInputError();
    const updatedCount = await this.repository.markAllRead(tenant, actor(tenant, principal), input);
    if (updatedCount > 0) await this.notifyStateChanged(tenant, principal, '*', 'read');
    return { updated_count: updatedCount };
  }

  private async notifyStateChanged(
    tenant: TenantContext,
    principal: AuthUser,
    notificationId: string,
    status: Notification['status'],
  ): Promise<void> {
    try {
      await this.hooks.doAction(
        'core.notifications.inbox_state_changed',
        tenant,
        principal,
        notificationId,
        status,
      );
    } catch (error) {
      console.error('Notification state hook failed after the durable state changed.', error);
    }
  }
}

function actor(tenant: TenantContext, principal: AuthUser) {
  return {
    userId: principal.id,
    transactionContext: principalTransactionContext(tenant, principal),
  };
}
