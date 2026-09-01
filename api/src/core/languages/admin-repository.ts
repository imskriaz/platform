import { withTransaction } from '../../database/pool.ts';
import type { LanguageManifest } from '@platform/extensions';
import type { PoolClient } from 'pg';
import type { AdminRequestContext, AdminScope, TransactionRunner } from '../admin-control/types.ts';
import { AdminPolicyConflictError, AdminPolicyDependencyError } from '../admin-control/errors.ts';
import type { LifecycleStateChange, LifecycleRepository } from '../scoped-lifecycle/admin.ts';
import type { LifecycleRow } from '../scoped-lifecycle/resolve.ts';
import { lockLifecycleHierarchy, readLifecycleRows, replaceLifecycleState, sameLifecycleRows } from '../scoped-lifecycle/postgresql.ts';

const storage = { table: 'languages', keyColumn: 'language_key', exclusiveEnabled: false } as const;
const MAXIMUM_GUARDED_PRIMARY_SITES = 10_000;

export class PostgreSQLLanguageRepository implements LifecycleRepository {
  readonly #runTransaction: TransactionRunner;
  readonly #manifests: ReadonlyMap<string, LanguageManifest>;
  readonly #affectedPrimaryLocales: ReadonlyMap<string, readonly string[]>;
  constructor(manifests: readonly LanguageManifest[] = [], runTransaction: TransactionRunner = withTransaction) {
    this.#manifests = new Map(manifests.map((manifest) => [manifest.key, manifest]));
    this.#affectedPrimaryLocales = affectedPrimaryLocales(manifests);
    this.#runTransaction = runTransaction;
  }
  list(scope: AdminScope, context: AdminRequestContext): Promise<readonly LifecycleRow[]> {
    return this.#runTransaction(transactionContext(scope, context), (client) => readLifecycleRows(client, scope, storage));
  }
  async replaceStates(scope: AdminScope, changes: readonly LifecycleStateChange[], _revision: string, expectedRows: readonly LifecycleRow[], context: AdminRequestContext): Promise<void> {
    await this.#runTransaction(transactionContext(scope, context), async (client) => {
      await lockLifecycleHierarchy(client, scope, changes, storage);
      const lockedRows = await readLifecycleRows(client, scope, storage);
      if (!sameLifecycleRows(lockedRows, expectedRows)) throw new AdminPolicyConflictError();
      for (const change of changes) {
        const manifest = this.#manifests.get(change.key);
        if (change.desiredState !== 'enabled' && manifest) {
          await assertPrimaryLocaleCanRemainAvailable(
            client,
            scope,
            change,
            manifest,
            this.#affectedPrimaryLocales,
          );
        }
        await replaceLifecycleState(client, change, storage);
      }
    });
  }
}

async function assertPrimaryLocaleCanRemainAvailable(
  client: PoolClient,
  scope: AdminScope,
  change: LifecycleStateChange,
  manifest: LanguageManifest,
  affectedLocales: ReadonlyMap<string, readonly string[]>,
): Promise<void> {
  const locales = affectedLocales.get(change.key);
  if (!locales?.length) return;
  const targets = await client.query<{ site_id: string }>(`
    SELECT site.id::TEXT AS site_id
    FROM sites AS site
    WHERE site.default_locale = ANY($1::TEXT[])
      AND ($2::TEXT = 'platform'
        OR ($2::TEXT = 'network' AND EXISTS (
          SELECT 1 FROM network_ancestor_chain(site.network_id) AS ancestor
          WHERE ancestor.network_id = $3::BIGINT
        ))
        OR ($2::TEXT = 'site' AND site.network_id = $3::BIGINT AND site.id = $4::BIGINT))
    ORDER BY site.id
    LIMIT $5::INTEGER
    FOR SHARE
  `, [locales, scope.scopeType, scope.networkId ?? null, scope.siteId ?? null, MAXIMUM_GUARDED_PRIMARY_SITES + 1]);
  if (targets.rows.length > MAXIMUM_GUARDED_PRIMARY_SITES) {
    throw new Error(`Primary Site language guard exceeds ${MAXIMUM_GUARDED_PRIMARY_SITES} Sites.`);
  }
  if (!targets.rows.length) return;

  const unavailable = await client.query<{ site_id: string }>(`
    WITH candidate AS MATERIALIZED (
      SELECT language.network_id, language.site_id, language.status
      FROM languages AS language
      WHERE language.language_key = $1
        AND NOT (
          language.network_id IS NOT DISTINCT FROM $2::BIGINT
          AND language.site_id IS NOT DISTINCT FROM $3::BIGINT
        )
      UNION ALL
      SELECT $2::BIGINT, $3::BIGINT, $4::TEXT
      WHERE $4::TEXT <> 'inherit'
    )
    SELECT target.id::TEXT AS site_id
    FROM sites AS target
    LEFT JOIN LATERAL (
      SELECT lifecycle.status
      FROM candidate AS lifecycle
      LEFT JOIN LATERAL (
        SELECT ancestor.depth
        FROM network_ancestor_chain(target.network_id) AS ancestor
        WHERE ancestor.network_id = lifecycle.network_id
      ) AS inherited_network ON lifecycle.site_id IS NULL AND lifecycle.network_id IS NOT NULL
      WHERE ($8::BOOLEAN
          AND lifecycle.network_id = target.network_id
          AND lifecycle.site_id = target.id)
        OR ($7::BOOLEAN
          AND lifecycle.site_id IS NULL
          AND lifecycle.network_id IS NOT NULL
          AND inherited_network.depth IS NOT NULL)
      ORDER BY (lifecycle.site_id IS NOT NULL) DESC, inherited_network.depth DESC NULLS LAST
      LIMIT 1
    ) AS nearest ON TRUE
    WHERE target.id = ANY($5::BIGINT[])
      AND (
        ($6::BOOLEAN AND NOT EXISTS (
          SELECT 1
          FROM candidate AS platform
          WHERE platform.network_id IS NULL
            AND platform.site_id IS NULL
            AND platform.status = 'enabled'
        ))
        OR COALESCE(nearest.status, 'disabled') <> 'enabled'
      )
    ORDER BY target.id
    LIMIT 1
  `, [
    change.key,
    change.scope.networkId ?? null,
    change.scope.siteId ?? null,
    change.desiredState,
    targets.rows.map(({ site_id }) => site_id),
    manifest.allowedScopes.includes('platform'),
    manifest.allowedScopes.includes('network'),
    manifest.allowedScopes.includes('site'),
  ]);
  if (unavailable.rows.length) {
    throw new AdminPolicyDependencyError('The primary Site language cannot be disabled. Select another active language first.');
  }
}

function affectedPrimaryLocales(manifests: readonly LanguageManifest[]): ReadonlyMap<string, readonly string[]> {
  const result = new Map<string, Set<string>>();
  const byKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  for (const primary of manifests) {
    const visited = new Set<string>();
    const visit = (key: string): void => {
      if (visited.has(key)) return;
      visited.add(key);
      const locales = result.get(key) ?? new Set<string>();
      locales.add(primary.locale);
      result.set(key, locales);
      for (const dependency of byKey.get(key)?.dependencies ?? []) visit(dependency.key);
    };
    visit(primary.key);
  }
  return new Map([...result].map(([key, locales]) => [key, Object.freeze([...locales].sort())]));
}
function transactionContext(scope: AdminScope, context: AdminRequestContext) { return { ...context.transactionContext, networkId: scope.networkId, siteId: scope.siteId, userId: context.actor.userId, platformAdmin: context.actor.platformAdmin ?? false, networkAdmin: context.actor.networkAdmin ?? false, siteAdmin: context.actor.siteAdmin ?? false }; }
