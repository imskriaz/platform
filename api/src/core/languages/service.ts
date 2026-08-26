import type { ActiveLanguage } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  ActiveLanguagesRepository,
  type LanguageLifecycleRow,
} from './repository.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import { parseLanguageManifest, type LanguageManifest } from '@platform/extensions';

const MAXIMUM_LANGUAGES = 1_000;
const languageKeyPattern = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const localePattern = /^[a-z]{2,3}(?:-[A-Z]{2})?$/u;
const pathSegmentPattern = /^[a-z]{2,3}(?:-[a-z0-9]{2,8})*$/u;
const versionPattern = /^(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)\.(?:0|[1-9][0-9]*)(?:-[0-9A-Za-z.-]+)?$/u;

export type LanguageScope = 'platform' | 'network' | 'site';

export type { LanguageManifest } from '@platform/extensions';

export type ActiveLanguagesRepositoryContract = Pick<ActiveLanguagesRepository, 'listLifecycle' | 'listPathSegments'>;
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
    const configuration = await this.runTransaction({
      networkId: tenant.network_id,
      siteId: tenant.site_id,
    }, async (client) => ({
      lifecycle: await this.repository.listLifecycle(
        client,
        tenant,
        this.manifests.map((manifest) => manifest.key),
      ),
      pathSegments: await this.repository.listPathSegments(client, tenant),
    }));
    const result = activeLanguages(this.manifests, configuration.lifecycle, tenant, configuration.pathSegments);
    await this.hooks?.doAction('core.languages.listed', tenant, result);
    return this.hooks ? this.hooks.applyFilters('core.languages.list', result, tenant) : result;
  }
}

export function activeLanguages(
  manifests: readonly LanguageManifest[],
  lifecycle: readonly LanguageLifecycleRow[],
  tenant: Pick<TenantContext, 'network_id' | 'site_id'>,
  pathSegments: ReadonlyMap<string, string> = new Map(),
): ActiveLanguage[] {
  const lifecycleByScope = indexLifecycle(lifecycle);
  return manifests.flatMap((manifest) => {
    if (effectiveState(manifest, lifecycleByScope, tenant) !== 'enabled') return [];
    return [{
      language_key: manifest.key,
      name: manifest.name,
      locale: manifest.locale,
      flag_emoji: manifest.flagEmoji,
      path_segment: pathSegments.get(manifest.locale) ?? manifest.pathSegment,
    }];
  });
}

export function validateLanguageCatalog(
  manifests: readonly LanguageManifest[],
): readonly LanguageManifest[] {
  if (manifests.length > MAXIMUM_LANGUAGES) {
    throw new Error(`Language registry exceeds ${MAXIMUM_LANGUAGES} entries.`);
  }
  const keys = new Set<string>();
  const locales = new Set<string>();
  const pathSegments = new Set<string>();
  const validated = manifests.map((manifest) => {
    const parsed = parseLanguageManifest(manifest);
    if (!languageKeyPattern.test(parsed.key) || !localePattern.test(parsed.locale) || !pathSegmentPattern.test(parsed.pathSegment)) {
      throw new Error(`Language manifest ${JSON.stringify(parsed.key)} is invalid.`);
    }
    manifest = parsed;
    if (keys.has(manifest.key)) throw new Error(`Language key ${JSON.stringify(manifest.key)} is duplicated.`);
    if (locales.has(manifest.locale)) throw new Error(`Language locale ${JSON.stringify(manifest.locale)} is duplicated.`);
    if (pathSegments.has(manifest.pathSegment)) {
      throw new Error(`Language path segment ${JSON.stringify(manifest.pathSegment)} is duplicated.`);
    }
    keys.add(manifest.key);
    locales.add(manifest.locale);
    pathSegments.add(manifest.pathSegment);
    return Object.freeze({
      ...manifest,
      allowedScopes: Object.freeze([...manifest.allowedScopes]),
      dependencies: Object.freeze(manifest.dependencies.map((dependency) => Object.freeze({ ...dependency }))),
    });
  });
  validateLanguageDependencies(validated);
  validated.sort((left, right) => {
    if (left.key < right.key) return -1;
    if (left.key > right.key) return 1;
    return 0;
  });
  return Object.freeze(validated);
}


function validateLanguageDependencies(manifests: readonly LanguageManifest[]): void {
  const byKey = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (manifest: LanguageManifest): void => {
    if (visiting.has(manifest.key)) throw new Error(`Language dependency cycle includes ${manifest.key}.`);
    if (visited.has(manifest.key)) return;
    visiting.add(manifest.key);
    for (const dependency of manifest.dependencies) {
      const installed = byKey.get(dependency.key);
      if (!installed || installed.version !== dependency.version) throw new Error(`Language ${manifest.key} requires unavailable dependency ${dependency.key}.`);
      visit(installed);
    }
    visiting.delete(manifest.key);
    visited.add(manifest.key);
  };
  manifests.forEach(visit);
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
    return row.status === 'enabled' ? 'enabled' : 'disabled';
  }
  if (manifest.allowedScopes.includes('network')) {
    const networkRow = [...lifecycleByScope.values()]
      .filter((row) => row.key === manifest.key && row.networkId !== null && row.siteId === null)
      .sort((left, right) => networkRank(right, tenant.network_id) - networkRank(left, tenant.network_id))[0];
    if (networkRow) return networkRow.status === 'enabled' ? 'enabled' : 'disabled';
  }
  if (manifest.allowedScopes.includes('platform')) {
    const platformRow = lifecycleByScope.get(lifecycleKey(manifest.key, null, null));
    if (platformRow) return platformRow.status === 'enabled' ? 'enabled' : 'disabled';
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
    const key = lifecycleKey(row.key, row.networkId, row.siteId);
    if (rowsByScope.has(key)) throw new Error('Language lifecycle contains duplicate scope rows.');
    rowsByScope.set(key, row);
  }
  return rowsByScope;
}

function lifecycleKey(
  languageKey: string,
  networkId: string | null,
  siteId: string | null,
): string {
  return `${languageKey}\u0000${networkId ?? ''}\u0000${siteId ?? ''}`;
}
