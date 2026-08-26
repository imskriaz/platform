import { withTransaction } from '../../database/pool.ts';
import type { AdminRequestContext, AdminScope, TransactionRunner } from '../admin-control/types.ts';
import { AdminPolicyConflictError } from '../admin-control/errors.ts';
import type { LifecycleStateChange, LifecycleRepository } from '../scoped-lifecycle/admin.ts';
import type { LifecycleRow } from '../scoped-lifecycle/resolve.ts';
import { lockLifecycleHierarchy, readLifecycleRows, replaceLifecycleState, sameLifecycleRows } from '../scoped-lifecycle/postgresql.ts';

const storage = { table: 'languages', keyColumn: 'language_key', exclusiveEnabled: false } as const;

export class PostgreSQLLanguageRepository implements LifecycleRepository {
  readonly #runTransaction: TransactionRunner;
  constructor(runTransaction: TransactionRunner = withTransaction) { this.#runTransaction = runTransaction; }
  list(scope: AdminScope, context: AdminRequestContext): Promise<readonly LifecycleRow[]> {
    return this.#runTransaction(transactionContext(scope, context), (client) => readLifecycleRows(client, scope, storage));
  }
  async replaceStates(scope: AdminScope, changes: readonly LifecycleStateChange[], _revision: string, expectedRows: readonly LifecycleRow[], context: AdminRequestContext): Promise<void> {
    await this.#runTransaction(transactionContext(scope, context), async (client) => {
      await lockLifecycleHierarchy(client, scope, changes, storage);
      const lockedRows = await readLifecycleRows(client, scope, storage);
      if (!sameLifecycleRows(lockedRows, expectedRows)) throw new AdminPolicyConflictError();
      for (const change of changes) await replaceLifecycleState(client, change, storage);
    });
  }
}
function transactionContext(scope: AdminScope, context: AdminRequestContext) { return { ...context.transactionContext, networkId: scope.networkId, siteId: scope.siteId, userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false, networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: context.actor.siteAdmin ?? false }; }
