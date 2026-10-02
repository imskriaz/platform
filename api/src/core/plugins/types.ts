import type { ExtensionIdentity, TranslationDeclaration, PluginApplication, PluginRuntime, PluginUi, PluginPersistence, PluginBlocks, PluginContributions } from '@platform/extensions';
import type { PoolClient } from 'pg';
import type { TransactionContext } from '../../database/pool.ts';
import type { LifecycleRow } from '../scoped-lifecycle/resolve.ts';
import type { LifecycleRepository } from '../scoped-lifecycle/admin.ts';
import type { PluginLifecycleRegistry } from './lifecycle.ts';

/** The compiled Plugin identity is the same canonical identity used by the
 * shared extension manifest authority. Artifact-only `serverEntry` metadata
 * is validated by the Marketplace parser and is intentionally not part of a
 * trusted in-process registration. */
export type PluginManifest = ExtensionIdentity & Readonly<{ translation?: TranslationDeclaration; application?: PluginApplication; runtime?: PluginRuntime; ui?: PluginUi; persistence?: PluginPersistence; blocks?: PluginBlocks; contributions?: PluginContributions }>;

export type PluginLifecycleRow = LifecycleRow;

export type PluginRepository = LifecycleRepository;

export type PluginRegistry = {
  manifests(): readonly PluginManifest[];
  lifecycle?(): PluginLifecycleRegistry;
};

export type PluginTransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;
