import { withTransaction } from '../../database/pool.ts';
import type { AdminRequestContext, AdminScope } from '../admin-control/types.ts';
import { AdminPolicyConflictError } from '../admin-control/errors.ts';
import type { LifecycleStateChange } from '../scoped-lifecycle/admin.ts';
import { lockLifecycleHierarchy, readLifecycleRows, replaceLifecycleState, sameLifecycleRows } from '../scoped-lifecycle/postgresql.ts';
import type { PluginLifecycleRow, PluginRepository, PluginTransactionRunner } from './types.ts';
import type { PluginLifecycleStateCoordinator } from './lifecycle.ts';

const storage = { table: 'plugins', keyColumn: 'plugin_key', exclusiveEnabled: false } as const;

export class PostgreSQLPluginRepository implements PluginRepository {
  readonly #runTransaction: PluginTransactionRunner;
  readonly #coordinator?: PluginLifecycleStateCoordinator;
  constructor(runTransaction: PluginTransactionRunner = withTransaction, coordinator?: PluginLifecycleStateCoordinator) {
    this.#runTransaction = runTransaction;
    this.#coordinator = coordinator;
  }

  list(scope: AdminScope, context: AdminRequestContext): Promise<readonly PluginLifecycleRow[]> {
    return this.#runTransaction(transactionContext(scope, context), (client) => readLifecycleRows(client, scope, storage));
  }

  async replaceStates(scope: AdminScope, changes: readonly LifecycleStateChange[], _revision: string, expectedRows: readonly PluginLifecycleRow[], context: AdminRequestContext): Promise<void> {
    let compensate: (() => Promise<void>) | undefined;
    try {
      await this.#runTransaction(transactionContext(scope, context), async (client) => {
        await lockLifecycleHierarchy(client, scope, changes, storage);
        const lockedRows = await readLifecycleRows(client, scope, storage);
        if (!sameLifecycleRows(lockedRows, expectedRows)) throw new AdminPolicyConflictError();
        compensate = await this.#coordinator?.run(changes, lockedRows);
        for (const change of changes) await replaceLifecycleState(client, change, storage);
      });
    } catch (error) {
      await compensate?.();
      throw error;
    }
  }
}

/** Keeps injected/non-PostgreSQL repositories behaviorally equivalent in
 * focused tests and alternative runtimes. Production uses the transaction-
 * integrated PostgreSQL coordinator above. */
export class LifecycleCoordinatedPluginRepository implements PluginRepository {
  readonly #repository: PluginRepository;
  readonly #coordinator: PluginLifecycleStateCoordinator;
  constructor(repository: PluginRepository, coordinator: PluginLifecycleStateCoordinator) {
    this.#repository = repository;
    this.#coordinator = coordinator;
  }
  list(scope: AdminScope, context: AdminRequestContext): Promise<readonly PluginLifecycleRow[]> {
    return this.#repository.list(scope, context);
  }
  async replaceStates(scope: AdminScope, changes: readonly LifecycleStateChange[], revision: string, expectedRows: readonly PluginLifecycleRow[], context: AdminRequestContext): Promise<void> {
    const compensate = await this.#coordinator.run(changes, expectedRows);
    try {
      await this.#repository.replaceStates(scope, changes, revision, expectedRows, context);
    } catch (error) {
      await compensate();
      throw error;
    }
  }
}

function transactionContext(scope: AdminScope, context: AdminRequestContext) {
  return { ...context.transactionContext, networkId: scope.networkId, siteId: scope.siteId, userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false, networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: context.actor.siteAdmin ?? false };
}
