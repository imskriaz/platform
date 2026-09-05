import type { ProfileConnection, ProfileConnectionPage } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { withReadOnlyTransaction, withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import type { ProfileHooks } from './hooks.ts';
import {
  connectionRevision,
  PostgreSQLProfileConnectionRepository,
  requestKeyHash,
  type ProfileConnectionRow,
  type ProfileConnectionStatus,
  ProfileConnectionConflictError,
  ProfileConnectionForbiddenError,
  ProfileConnectionNotFoundError,
} from './connection-repository.ts';

export type ProfileConnectionActor = {
  userId: string;
  platformAdmin: boolean;
  networkAdmin: boolean;
  siteAdmin: boolean;
};
export class ProfileConnectionInputError extends Error {}
type Runner = <T>(context: TransactionContext, operation: (client: PoolClient) => Promise<T>) => Promise<T>;

export class ProfileConnectionService {
  private readonly repository: PostgreSQLProfileConnectionRepository;
  private readonly runTransaction: Runner;
  private readonly runReadOnlyTransaction: Runner;
  private readonly hooks?: ProfileHooks;

  constructor(
    repository = new PostgreSQLProfileConnectionRepository(),
    runTransaction: Runner = withTransaction,
    runReadOnlyTransaction: Runner = withReadOnlyTransaction,
    hooks?: ProfileHooks,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.runReadOnlyTransaction = runReadOnlyTransaction;
    this.hooks = hooks;
  }

  async list(tenant: TenantContext, actor: ProfileConnectionActor, input: { status?: ProfileConnectionStatus; limit: number; offset: number }): Promise<ProfileConnectionPage> {
    validateActor(actor);
    if (!Number.isInteger(input.limit) || input.limit < 1 || input.limit > 100 || !Number.isInteger(input.offset) || input.offset < 0 || input.offset > 100_000) throw new ProfileConnectionInputError();
    return this.runReadOnlyTransaction(context(tenant, actor), async (client) => {
      const page = await this.repository.list(client, tenant, actor.userId, input);
      return {
        items: page.rows.map(toContract),
        page: { limit: input.limit, offset: input.offset, total: page.total },
      };
    });
  }

  async request(tenant: TenantContext, actor: ProfileConnectionActor, memberId: string, idempotencyKey: string): Promise<ProfileConnection> {
    validateActor(actor);
    const target = validId(memberId);
    if (!target || target === actor.userId || typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) throw new ProfileConnectionInputError();
    const result = await this.runTransaction(context(tenant, actor), (client) => this.repository.request(client, tenant, actor.userId, target, requestKeyHash(idempotencyKey)));
    const contract = toContract(result);
    await this.hooks?.doAction('profile.connection.requested', tenant, actor, contract);
    return contract;
  }

  async update(tenant: TenantContext, actor: ProfileConnectionActor, memberId: string, input: { revision: string; status: 'accepted' | 'declined' }): Promise<ProfileConnection> {
    validateActor(actor);
    const target = validId(memberId);
    if (!target || !validRevision(input?.revision) || !['accepted', 'declined'].includes(input?.status)) throw new ProfileConnectionInputError();
    const result = await this.runTransaction(context(tenant, actor), (client) => this.repository.update(client, tenant, actor.userId, target, input.status, input.revision));
    const contract = toContract(result);
    await this.hooks?.doAction('profile.connection.updated', tenant, actor, contract);
    return contract;
  }

  async remove(tenant: TenantContext, actor: ProfileConnectionActor, memberId: string, revision: string): Promise<ProfileConnection> {
    validateActor(actor);
    const target = validId(memberId);
    if (!target || !validRevision(revision)) throw new ProfileConnectionInputError();
    const result = await this.runTransaction(context(tenant, actor), (client) => this.repository.remove(client, tenant, actor.userId, target, revision));
    const contract = toContract(result);
    await this.hooks?.doAction('profile.connection.removed', tenant, actor, contract);
    return contract;
  }
}

function toContract(row: ProfileConnectionRow): ProfileConnection {
  return {
    id: row.id,
    network_id: row.network_id,
    requester_user_id: row.requester_user_id,
    addressee_user_id: row.addressee_user_id,
    requester_display_name: row.requester_display_name,
    addressee_display_name: row.addressee_display_name,
    status: row.status,
    revision: connectionRevision(row),
    updated_at: row.updated_at.toISOString(),
  };
}

function context(tenant: TenantContext, actor: ProfileConnectionActor): TransactionContext {
  return { networkId: tenant.network_id, siteId: tenant.site_id, userId: actor.userId, platformAdmin: actor.platformAdmin, networkAdmin: actor.networkAdmin, siteAdmin: actor.siteAdmin };
}
function validId(value: unknown): string | undefined { return typeof value === 'string' && /^[1-9][0-9]*$/u.test(value) ? value : undefined; }
function validRevision(value: unknown): value is string { return typeof value === 'string' && /^[A-Za-z0-9_-]{43}$/u.test(value); }
function validateActor(actor: ProfileConnectionActor): void { if (!validId(actor.userId)) throw new ProfileConnectionForbiddenError(); }

export { ProfileConnectionConflictError, ProfileConnectionForbiddenError, ProfileConnectionNotFoundError };
