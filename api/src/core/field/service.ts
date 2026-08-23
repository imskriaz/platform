import type { FieldGroupPage, ListFieldGroupsQuery } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { normalizePageInput } from '../pagination.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import { FieldGroupsRepository } from './repository.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';

const MAXIMUM_PAGE_SIZE = 200;

export type FieldGroupsRepositoryContract = Pick<FieldGroupsRepository, 'list'>;
export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class FieldGroupsService {
  private readonly repository: FieldGroupsRepositoryContract;
  private readonly runTransaction: TransactionRunner;
  private readonly hooks?: CoreHooks;

  constructor(
    repository: FieldGroupsRepositoryContract = new FieldGroupsRepository(),
    runTransaction: TransactionRunner = withTransaction,
    hooks?: CoreHooks,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.hooks = hooks;
  }

  async list(
    tenant: TenantContext,
    input: ListFieldGroupsQuery = {},
  ): Promise<FieldGroupPage> {
    const page = normalizePageInput(input, MAXIMUM_PAGE_SIZE);
    const result = await this.runTransaction({
      networkId: tenant.network_id,
      siteId: tenant.site_id,
    }, (client) => this.repository.list(client, tenant, page));
    await this.hooks?.doAction('core.field.listed', tenant, result);
    return this.hooks ? this.hooks.applyFilters('core.field.list', result, tenant, input) : result;
  }
}
