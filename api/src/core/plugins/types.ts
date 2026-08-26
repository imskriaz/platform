import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { LifecycleManifest, LifecycleRow } from '../scoped-lifecycle/resolve.ts';
import type { LifecycleRepository } from '../scoped-lifecycle/admin.ts';

export type PluginManifest = LifecycleManifest & Readonly<{
  name: string;
  summary: string;
  hostApi: number;
}>;

export type PluginLifecycleRow = LifecycleRow;

export type PluginRepository = LifecycleRepository;

export type PluginRegistry = {
  manifests(): readonly PluginManifest[];
};

export type PluginTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
