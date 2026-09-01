import type { ListMembersQuery, MemberPage } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import { normalizePageInput } from '../../core/pagination.ts';
import type { TenantContext } from '../../core/tenancy/resolver.ts';
import { InvalidMemberDirectoryInputError } from './directory-errors.ts';
import {
  PostgreSQLMemberDirectoryRepository,
  type MemberDirectoryInput,
} from './directory-repository.ts';
import type { ProfileHooks } from './hooks.ts';

const MAXIMUM_PAGE_SIZE = 200;
const MAXIMUM_SEARCH_LENGTH = 100;

export type MemberDirectoryActor = {
  userId: string;
  platformAdmin: boolean;
};

export type MemberDirectoryRepositoryContract = Pick<PostgreSQLMemberDirectoryRepository, 'list'>;
export type MemberDirectoryTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class MemberDirectoryService {
  private readonly repository: MemberDirectoryRepositoryContract;
  private readonly runTransaction: MemberDirectoryTransactionRunner;
  private readonly hooks?: ProfileHooks;

  constructor(
    repository: MemberDirectoryRepositoryContract = new PostgreSQLMemberDirectoryRepository(),
    runTransaction: MemberDirectoryTransactionRunner = withTransaction,
    hooks?: ProfileHooks,
  ) {
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.hooks = hooks;
  }

  async list(
    tenant: TenantContext,
    actor: MemberDirectoryActor,
    input: ListMembersQuery = {},
  ): Promise<MemberPage> {
    requirePositiveIdentifier(actor.userId, 'Authenticated user');
    const normalized = memberDirectoryInput(input);
    const result = await this.runTransaction({
      networkId: tenant.network_id,
      siteId: tenant.site_id,
      userId: actor.userId,
      platformAdmin: actor.platformAdmin,
    }, (client) => this.repository.list(client, tenant, normalized));
    await this.hooks?.doAction('profile.members.listed', tenant, actor, result);
    return this.hooks
      ? this.hooks.applyFilters('profile.members.list', result, tenant, actor, normalized)
      : result;
  }
}

export function memberDirectoryInput(input: ListMembersQuery): MemberDirectoryInput {
  const page = normalizePageInput(input, MAXIMUM_PAGE_SIZE);
  const search = input.search?.trim() ?? '';
  if (search.length > MAXIMUM_SEARCH_LENGTH || /[\u0000-\u001f\u007f]/u.test(search)) {
    throw new InvalidMemberDirectoryInputError('Member search is invalid.');
  }
  return { ...page, search };
}

function requirePositiveIdentifier(value: string, name: string): void {
  if (!/^[1-9][0-9]*$/u.test(value)) throw new InvalidMemberDirectoryInputError(`${name} is invalid.`);
}
