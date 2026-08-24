import type { ActiveLanguage } from '@alumnicommons/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  ActiveLanguagesRepository,
  type LanguageLifecycleRow,
} from './repository.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';

const MAXIMUM_LANGUAGE_PACKAGES = 1_000;
const packageKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const localePattern = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u;
const pathSegmentPattern = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/u;

export type LanguageScope = 'platform' | 'network' | 'site';

export type LanguageManifest = {
  key: string;
  name: string;
  locale: string;
  pathSegment: string;
  allowedScopes: readonly LanguageScope[];
};

export type ActiveLanguagesRepositoryContract = Pick<ActiveLanguagesRepository, 'listLifecycle'>;
export type TransactionRunner = <T>(
  context: TransactionContext,
  operation: (client: PoolClient) => Promise<T>,
) => Promise<T>;

export class ActiveLanguagesService {
  private readonly manifests: readonly LanguageManifest[];
  private readonly repository: ActiveLanguagesRepositoryContract;
  private readonly runTransaction: TransactionRunner;
  private readonly hooks?: CoreHooks;

  constructor(
    manifests: readonly LanguageManifest[],
    repository: ActiveLanguagesRepositoryContract = new ActiveLanguagesRepository(),
    runTransaction: TransactionRunner = withTransaction,
    hooks?: CoreHooks,
  ) {
    this.manifests = validateLanguageCatalog(manifests);
    this.repository = repository;
    this.runTransaction = runTransaction;
    this.hooks = hooks;
  }

  async list(tenant: TenantContext): Promise<ActiveLanguage[]> {
    const lifecycle = await this.runTransaction({
      networkId: tenant.network_id,
      siteId: tenant.site_id,
    }, (client) => this.repository.listLifecycle(
      client,
      tenant,
      this.manifests.map((manifest) => manifest.key),
    ));
    const result = activeLanguages(this.manifests, lifecycle, tenant);
    await this.hooks?.doAction('core.languages.listed', tenant, result);
    return this.hooks ? this.hooks.applyFilters('core.languages.list', result, tenant) : result;
  }
}

export function activeLanguages(
  manifests: readonly LanguageManifest[],
  lifecycle: readonly LanguageLifecycleRow[],
  tenant: Pick<TenantContext, 'network_id' | 'site_id'>,
): ActiveLanguage[] {
  const lifecycleByScope = indexLifecycle(lifecycle);
  return manifests.flatMap((manifest) => {
    if (effectiveState(manifest, lifecycleByScope, tenant) !== 'enabled') return [];
    return [{
      package_key: manifest.key,
      name: manifest.name,
      locale: manifest.locale,
      path_segment: manifest.pathSegment,
    }];
  });
}

export function validateLanguageCatalog(
  manifests: readonly LanguageManifest[],
): readonly LanguageManifest[] {
  if (manifests.length > MAXIMUM_LANGUAGE_PACKAGES) {
    throw new Error(`Language catalog exceeds ${MAXIMUM_LANGUAGE_PACKAGES} packages.`);
  }
  const keys = new Set<string>();
  const locales = new Set<string>();
  const pathSegments = new Set<string>();
  const validated = manifests.map((manifest) => {
    if (
      !packageKeyPattern.test(manifest.key)
      || manifest.key.length > 160
      || manifest.name.trim() !== manifest.name
      || manifest.name.length < 1
      || manifest.name.length > 160
      || !localePattern.test(manifest.locale)
      || !pathSegmentPattern.test(manifest.pathSegment)
      || manifest.allowedScopes.length < 1
      || manifest.allowedScopes.length > 3
      || manifest.allowedScopes.some((scope) => !['platform', 'network', 'site'].includes(scope))
      || new Set(manifest.allowedScopes).size !== manifest.allowedScopes.length
    ) {
      throw new Error(`Language manifest ${JSON.stringify(manifest.key)} is invalid.`);
    }
    if (keys.has(manifest.key)) throw new Error(`Language package key ${JSON.stringify(manifest.key)} is duplicated.`);
    if (locales.has(manifest.locale)) throw new Error(`Language locale ${JSON.stringify(manifest.locale)} is duplicated.`);
    if (pathSegments.has(manifest.pathSegment)) {
      throw new Error(`Language path segment ${JSON.stringify(manifest.pathSegment)} is duplicated.`);
    }
    keys.add(manifest.key);
    locales.add(manifest.locale);
    pathSegments.add(manifest.pathSegment);
    return Object.freeze({ ...manifest, allowedScopes: Object.freeze([...manifest.allowedScopes]) });
  });
  validated.sort((left, right) => {
    if (left.key < right.key) return -1;
    if (left.key > right.key) return 1;
    return 0;
  });
  return Object.freeze(validated);
}

function effectiveState(
  manifest: LanguageManifest,
  lifecycleByScope: ReadonlyMap<string, LanguageLifecycleRow>,
  tenant: Pick<TenantContext, 'network_id' | 'site_id'>,
): 'enabled' | 'disabled' {
  const scopes: Array<{ type: LanguageScope; networkId: string | null; siteId: string | null }> = [
    { type: 'site', networkId: tenant.network_id, siteId: tenant.site_id },
  ];
  for (const scope of scopes) {
    if (!manifest.allowedScopes.includes(scope.type)) continue;
    const row = lifecycleByScope.get(lifecycleKey(
      manifest.key,
      scope.networkId,
      scope.siteId,
    ));
    if (!row) continue;
    if (row.packageType !== 'language') return 'disabled';
    return row.status === 'enabled' ? 'enabled' : 'disabled';
  }
  if (manifest.allowedScopes.includes('network')) {
    const networkRow = [...lifecycleByScope.values()]
      .filter((row) => row.packageKey === manifest.key && row.networkId !== null && row.siteId === null)
      .sort((left, right) => networkRank(right, tenant.network_id) - networkRank(left, tenant.network_id))[0];
    if (networkRow) return networkRow.packageType === 'language' && networkRow.status === 'enabled' ? 'enabled' : 'disabled';
  }
  if (manifest.allowedScopes.includes('platform')) {
    const platformRow = lifecycleByScope.get(lifecycleKey(manifest.key, null, null));
    if (platformRow) return platformRow.packageType === 'language' && platformRow.status === 'enabled' ? 'enabled' : 'disabled';
  }
  return 'disabled';
}

function networkRank(row: LanguageLifecycleRow, currentNetworkId: string): number {
  if (row.networkDepth !== undefined) return row.networkDepth;
  return row.networkId === currentNetworkId ? Number.MAX_SAFE_INTEGER : -1;
}

function indexLifecycle(
  lifecycle: readonly LanguageLifecycleRow[],
): ReadonlyMap<string, LanguageLifecycleRow> {
  const rowsByScope = new Map<string, LanguageLifecycleRow>();
  for (const row of lifecycle) {
    const key = lifecycleKey(row.packageKey, row.networkId, row.siteId);
    if (rowsByScope.has(key)) throw new Error('Language lifecycle contains duplicate scope rows.');
    rowsByScope.set(key, row);
  }
  return rowsByScope;
}

function lifecycleKey(
  packageKey: string,
  networkId: string | null,
  siteId: string | null,
): string {
  return `${packageKey}\u0000${networkId ?? ''}\u0000${siteId ?? ''}`;
}
