import { withTransaction } from '../../database/pool.ts';
import type { AdminRequestContext, AdminScope } from '../admin-control/types.ts';
import { AdminPolicyConflictError } from '../admin-control/errors.ts';
import type { LifecycleStateChange } from '../scoped-lifecycle/admin.ts';
import { lockLifecycleHierarchy, readLifecycleRows, replaceLifecycleState, sameLifecycleRows } from '../scoped-lifecycle/postgresql.ts';
import type { PluginLifecycleRow, PluginRepository, PluginTransactionRunner } from './types.ts';

const storage = { table: 'plugins', keyColumn: 'plugin_key', exclusiveEnabled: false } as const;

export class PostgreSQLPluginRepository implements PluginRepository {
  readonly #runTransaction: PluginTransactionRunner;
  constructor(runTransaction: PluginTransactionRunner = withTransaction) { this.#runTransaction = runTransaction; }

  list(scope: AdminScope, context: AdminRequestContext): Promise<readonly PluginLifecycleRow[]> {
    return this.#runTransaction(transactionContext(scope, context), (client) => readLifecycleRows(client, scope, storage));
  }

  async replaceStates(scope: AdminScope, changes: readonly LifecycleStateChange[], _revision: string, expectedRows: readonly PluginLifecycleRow[], context: AdminRequestContext): Promise<void> {
    await this.#runTransaction(transactionContext(scope, context), async (client) => {
      await lockLifecycleHierarchy(client, scope, changes, storage);
      const lockedRows = await readLifecycleRows(client, scope, storage);
      if (!sameLifecycleRows(lockedRows, expectedRows)) throw new AdminPolicyConflictError();
      for (const change of changes) await replaceLifecycleState(client, change, storage);
    });
  }
}

function transactionContext(scope: AdminScope, context: AdminRequestContext) {
  return { ...context.transactionContext, networkId: scope.networkId, siteId: scope.siteId, userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false, networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: context.actor.siteAdmin ?? false };
}
