import type { ActiveLanguage } from '@platform/api-client';
import type { PoolClient } from 'pg';
import { withTransaction, type TransactionContext } from '../../database/pool.ts';
import type { TenantContext } from '../tenancy/resolver.ts';
import {
  ActiveLanguagesRepository,
  type LanguageLifecycleRow,
} from './repository.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import { parseLanguageManifest, validateExtensionDependencyGraph, type LanguageManifest } from '@platform/extensions';
import { resolveEffectiveLifecycle } from '../scoped-lifecycle/resolve.ts';

const MAXIMUM_LANGUAGES = 1_000;

export type LanguageScope = 'platform' | 'network' | 'site';
export type LanguageTenant = Pick<TenantContext, 'network_id' | 'site_id'>;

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
    const configuration = await this.#configuration(tenant);
    const result = activeLanguages(this.manifests, configuration.lifecycle, tenant, configuration.pathSegments);
    await this.hooks?.doAction('core.languages.listed', tenant, result);
    return this.hooks ? this.hooks.applyFilters('core.languages.list', result, tenant) : result;
  }

  #configuration(tenant: LanguageTenant): Promise<Readonly<{
    lifecycle: readonly LanguageLifecycleRow[];
    pathSegments: ReadonlyMap<string, string>;
  }>> {
    return this.runTransaction({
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
  }
}

export function activeLanguages(
  manifests: readonly LanguageManifest[],
  lifecycle: readonly LanguageLifecycleRow[],
  tenant: LanguageTenant,
  pathSegments: ReadonlyMap<string, string> = new Map(),
): ActiveLanguage[] {
  indexLifecycle(lifecycle);
  const manifestMap = new Map(manifests.map((manifest) => [manifest.key, manifest]));
  const scope = { scopeType: 'site' as const, networkId: tenant.network_id, siteId: tenant.site_id };
  return manifests.flatMap((manifest) => {
    if (!platformAvailable(manifest, lifecycle, manifestMap)) return [];
    if (resolveEffectiveLifecycle(scope, lifecycle, manifest, manifestMap).state !== 'enabled') return [];
    return [{
      language_key: manifest.key,
      name: manifest.name,
      locale: manifest.locale,
      flag_emoji: manifest.flagEmoji,
      path_segment: pathSegments.get(manifest.locale) ?? manifest.pathSegment,
    }];
  });
}

function platformAvailable(
  manifest: LanguageManifest,
  lifecycle: readonly LanguageLifecycleRow[],
  manifests: ReadonlyMap<string, LanguageManifest>,
  resolving: ReadonlySet<string> = new Set(),
): boolean {
  if (resolving.has(manifest.key)) return false;
  if (manifest.allowedScopes.includes('platform') && !lifecycle.some((row) => row.key === manifest.key
    && row.networkId === null && row.siteId === null && row.status === 'enabled')) return false;
  const next = new Set(resolving).add(manifest.key);
  return manifest.dependencies.every((dependency) => {
    const target = manifests.get(dependency.key);
    return Boolean(target && target.version === dependency.version && platformAvailable(target, lifecycle, manifests, next));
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
  validateExtensionDependencyGraph(validated, 'Language');
  validated.sort((left, right) => {
    if (left.key < right.key) return -1;
    if (left.key > right.key) return 1;
    return 0;
  });
  return Object.freeze(validated);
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
