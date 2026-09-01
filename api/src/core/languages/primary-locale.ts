import type { LanguageManifest } from '@platform/extensions';
import type { PoolClient } from 'pg';
import { activeLanguages } from './service.ts';
import { ActiveLanguagesRepository } from './repository.ts';
import { lockLifecycleHierarchy, readLifecycleRows, replaceLifecycleState } from '../scoped-lifecycle/postgresql.ts';
import { resolveEffectiveLifecycle, type LifecycleRow } from '../scoped-lifecycle/resolve.ts';

const repository = new ActiveLanguagesRepository();
const storage = { table: 'languages', keyColumn: 'language_key', exclusiveEnabled: false } as const;

export type PrimaryLocaleTenant = Readonly<{
  network_id: string;
  site_id: string;
}>;

/**
 * Take the shared side of the same ordered hierarchy locks used by Language
 * lifecycle mutation. Call this before locking or inserting the Site row.
 */
export async function lockPrimaryLocaleAvailability(
  client: PoolClient,
  networkId: string,
): Promise<void> {
  await client.query(
    'SELECT pg_advisory_xact_lock_shared(hashtextextended($1::TEXT, 0))',
    ['languages:platform'],
  );
  const ancestors = await client.query<{ network_id: string }>(`
    SELECT network_id::TEXT
    FROM network_ancestor_chain($1::BIGINT)
    ORDER BY depth
  `, [networkId]);
  for (const ancestor of ancestors.rows) {
    await client.query(
      'SELECT pg_advisory_xact_lock_shared(hashtextextended($1::TEXT, 0))',
      [`languages:network:${ancestor.network_id}`],
    );
  }
}

/** Take the Site lifecycle lock after the Site identity is known. */
export function lockPrimaryLocaleSite(
  client: PoolClient,
  tenant: PrimaryLocaleTenant,
): Promise<unknown> {
  return client.query(
    'SELECT pg_advisory_xact_lock_shared(hashtextextended($1::TEXT, 0))',
    [`languages:site:${tenant.network_id}:${tenant.site_id}`],
  );
}

/** Resolve the selected locale through the canonical compiled lifecycle graph. */
export async function primaryLocaleIsActive(
  client: PoolClient,
  tenant: PrimaryLocaleTenant,
  locale: string,
  manifests: readonly LanguageManifest[],
): Promise<boolean> {
  if (!manifests.length) return false;
  const lifecycle = await repository.listLifecycle(client, tenant, manifests.map(({ key }) => key));
  return activeLanguages(manifests, lifecycle, tenant).some((language) => language.locale === locale);
}

/**
 * Bootstrap only the new Site's selected Language graph. Existing effective
 * parent activation is preserved; Network and Platform state is never widened.
 * The caller owns the surrounding transaction, so a failed availability check
 * rolls back both the new Site and these lifecycle rows.
 */
export async function ensurePrimaryLocaleActiveForNewSite(
  client: PoolClient,
  tenant: PrimaryLocaleTenant,
  locale: string,
  manifests: readonly LanguageManifest[],
): Promise<boolean> {
  const manifestsByKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  const selected = manifests.find((manifest) => manifest.locale === locale);
  if (!selected) return false;
  const ordered = dependencyOrder(selected, manifestsByKey);
  if (!ordered) return false;
  const scope = { scopeType: 'site' as const, networkId: tenant.network_id, siteId: tenant.site_id };
  const possibleChanges = ordered.filter((manifest) => manifest.allowedScopes.includes('site')).map((manifest) => ({
    scope,
    key: manifest.key,
    desiredState: 'enabled' as const,
  }));
  await lockLifecycleHierarchy(client, scope, possibleChanges, storage);
  let rows: LifecycleRow[] = await readLifecycleRows(client, scope, storage);
  for (const manifest of ordered) {
    if (resolveEffectiveLifecycle(scope, rows, manifest, manifestsByKey).state === 'enabled') continue;
    if (!manifest.allowedScopes.includes('site')) return false;
    const change = { scope, key: manifest.key, desiredState: 'enabled' as const };
    await replaceLifecycleState(client, change, storage);
    rows = rows.filter((row) => !(row.key === manifest.key
      && row.networkId === tenant.network_id && row.siteId === tenant.site_id));
    rows.push({ key: manifest.key, networkId: tenant.network_id, siteId: tenant.site_id, status: 'enabled' });
  }
  return primaryLocaleIsActive(client, tenant, locale, manifests);
}

function dependencyOrder(
  selected: LanguageManifest,
  manifests: ReadonlyMap<string, LanguageManifest>,
): readonly LanguageManifest[] | null {
  const ordered: LanguageManifest[] = [];
  const visited = new Set<string>();
  const visiting = new Set<string>();
  const visit = (manifest: LanguageManifest): boolean => {
    if (visited.has(manifest.key)) return true;
    if (visiting.has(manifest.key)) return false;
    visiting.add(manifest.key);
    for (const dependency of manifest.dependencies) {
      const target = manifests.get(dependency.key);
      if (!target || target.version !== dependency.version || !visit(target)) return false;
    }
    visiting.delete(manifest.key);
    visited.add(manifest.key);
    ordered.push(manifest);
    return true;
  };
  return visit(selected) ? ordered : null;
}
