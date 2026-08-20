import type { FieldGroupPage, ListFieldGroupsQuery } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { normalizePageInput } from '../pagination.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { FieldGroupsRepository } from './repository.ts';

const MAXIMUM_PAGE_SIZE = 200;

export type FieldGroupsRepositoryContract = Pick<FieldGroupsRepository, 'list'>;
export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class FieldGroupsService {
  private readonly repository: FieldGroupsRepositoryContract;
  private readonly runTransaction: TransactionRunner;

  constructor(
    repository: FieldGroupsRepositoryContract = new FieldGroupsRepository(),
    runTransaction: TransactionRunner = withTransaction,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
  }

  async list(
    tenant: TenantContext,
    input: ListFieldGroupsQuery = {},
  ): Promise<FieldGroupPage> {
    const page = normalizePageInput(input, MAXIMUM_PAGE_SIZE);
    return this.runTransaction({
      networkId: tenant.network_id,
      siteId: tenant.site_id,
    }, (client) => this.repository.list(client, tenant, page));
  }
}
