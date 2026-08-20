import type { ListUsersQuery, UserPage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { normalizePageInput } from '../pagination.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { UserDirectoryRepository } from './repository.ts';

const MAXIMUM_PAGE_SIZE = 200;

export type UserDirectoryActor = {
  userId: string;
  platformAdmin: boolean;
};

export type UserDirectoryRepositoryContract = Pick<UserDirectoryRepository, 'list'>;
export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class UserDirectoryService {
  private readonly repository: UserDirectoryRepositoryContract;
  private readonly runTransaction: TransactionRunner;

  constructor(
    repository: UserDirectoryRepositoryContract = new UserDirectoryRepository(),
    runTransaction: TransactionRunner = withTransaction,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
  }

  async list(
    tenant: TenantContext,
    actor: UserDirectoryActor,
    input: ListUsersQuery = {},
  ): Promise<UserPage> {
    requirePositiveIdentifier(actor.userId, 'Authenticated user');
    const page = normalizePageInput(input, MAXIMUM_PAGE_SIZE);
    return this.runTransaction({
      networkId: tenant.network_id,
      siteId: tenant.site_id,
      userId: actor.userId,
      platformAdmin: actor.platformAdmin,
    }, (client) => this.repository.list(client, tenant, page));
  }
}

function requirePositiveIdentifier(value: string, name: string): void {
  if (!/^[1-9][0-9]*$/u.test(value)) throw new Error(`${name} is invalid.`);
}
