import { createHash } from 'node:crypto';
import type { AdminPackage, AdminPackagePage, AdminPackageListQuery, PackageScope, UpdateAdminPackageStateInput } from '@alumnicommons/api-client';
import type { AdminRequestContext, AdminScope, PackageCatalog, PackageLifecycleRow, PackageManifest, PackageRepository, PackageStateChange } from './types.ts';
import { AdminPolicyConflictError, AdminPolicyDependencyError, AdminPolicyForbiddenError, AdminPolicyInputError, AdminPolicyNotFoundError } from './errors.ts';
import { resolveEffectivePackageLifecycle } from '../packages/lifecycle.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';

const PACKAGE_KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const REVISION = /^[A-Za-z0-9_-]{43}$/u;

export class AdminPackageService {
  private readonly catalog: PackageCatalog;
  private readonly repository: PackageRepository;
  private readonly hooks?: CoreHooks;
  constructor(catalog: PackageCatalog, repository: PackageRepository, hooks?: CoreHooks) {
    this.catalog = catalog;
    this.repository = repository;
    this.hooks = hooks;
  }

  async list(context: AdminRequestContext, scope: AdminScope, query: AdminPackageListQuery): Promise<AdminPackagePage> {
    ensureScope(context, scope, false);
    const rows = await this.repository.list(scope, context);
    const items = this.buildItems(scope, rows).filter((item) => {
      if (query.type && item.type !== query.type) return false;
      if (query.state && item.effective_state !== query.state) return false;
      if (query.availability && (query.availability === 'available') !== item.available) return false;
      if (query.search && !`${item.key} ${item.name} ${item.summary}`.toLocaleLowerCase().includes(query.search.toLocaleLowerCase())) return false;
      return true;
    });
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 50;
    const result = { items: items.slice(offset, offset + limit), page: { limit, offset, total: items.length } };
    return this.hooks ? this.hooks.applyFilters('core.packages.list', result, context, scope, query) : result;
  }

  async get(context: AdminRequestContext, scope: AdminScope, key: string): Promise<AdminPackage> {
    ensureScope(context, scope, false);
    if (!PACKAGE_KEY.test(key)) throw new AdminPolicyInputError('The package key is invalid.');
    const item = await this.readRaw(context, scope, key);
    return this.hooks ? this.hooks.applyFilters('core.packages.get', item, context, scope, key) : item;
  }

  async updateState(context: AdminRequestContext, scope: AdminScope, key: string, input: UpdateAdminPackageStateInput): Promise<AdminPackage> {
    ensureScope(context, scope, true);
    if (!REVISION.test(input.revision) || input.scope.scope_type !== scope.scopeType) throw new AdminPolicyInputError('The package state input is invalid.');
    if (!PACKAGE_KEY.test(key)) throw new AdminPolicyInputError('The package key is invalid.');
    const rows = await this.repository.list(scope, context);
    const current = this.buildItems(scope, rows).find((candidate) => candidate.key === key);
    if (!current) throw new AdminPolicyNotFoundError('The package is not available at this scope.');
    if (!current.available) throw new AdminPolicyNotFoundError('The package code is unavailable.');
    const candidate = this.hooks
      ? await this.hooks.applyFilters('core.packages.state.before_update', input, context, scope, key, current)
      : input;
    if (!REVISION.test(candidate.revision) || candidate.scope.scope_type !== scope.scopeType) throw new AdminPolicyInputError('The package state input is invalid.');
    if (current.revision !== candidate.revision) throw new AdminPolicyConflictError();
    if (!current.allowed_scopes.includes(scope.scopeType)) throw new AdminPolicyForbiddenError();
    const manifests = new Map(this.catalog.manifests().map((manifest) => [manifest.key, manifest]));
    const manifest = manifests.get(key)!;
    const changes = candidate.desired_state === 'enabled'
      ? activationChanges(context, scope, manifest, rows, manifests)
      : [{ scope, packageKey: manifest.key, packageType: manifest.type, desiredState: candidate.desired_state }];
    const candidateRows = rowsAfterTransitions(rows, changes);
    const candidateEffective = effectiveRow(scope, candidateRows, manifest, manifests);
    if (candidate.desired_state === 'enabled' && candidateEffective.state !== 'enabled') {
      throw new AdminPolicyDependencyError('Package dependencies must be active first.');
    }
    if (candidateEffective.state === 'disabled'
      && current.blockers.some((blocker) => blocker.code === 'active_dependent')) {
      throw new AdminPolicyDependencyError('Active packages depend on this package.');
    }
    await this.repository.replaceStates(scope, changes, candidate.revision, rows, context);
    const result = await this.readRaw(context, scope, key);
    await this.hooks?.doAction('core.packages.state.updated', context, scope, key, result);
    return this.hooks ? this.hooks.applyFilters('core.packages.get', result, context, scope, key) : result;
  }

  private async readRaw(context: AdminRequestContext, scope: AdminScope, key: string): Promise<AdminPackage> {
    ensureScope(context, scope, false);
    if (!PACKAGE_KEY.test(key)) throw new AdminPolicyInputError('The package key is invalid.');
    const item = this.buildItems(scope, await this.repository.list(scope, context)).find((candidate) => candidate.key === key);
    if (!item) throw new AdminPolicyNotFoundError('The package is not available at this scope.');
    return item;
  }

  private buildItems(scope: AdminScope, rows: readonly PackageLifecycleRow[]): AdminPackage[] {
    const manifests = new Map(this.catalog.manifests().map((manifest) => [manifest.key, manifest]));
    const keys = new Set([...manifests.keys(), ...rows.map((row) => row.packageKey)]);
    return [...keys].sort(packageSort).map((key) => {
      const manifest = manifests.get(key);
      const packageRows = rows.filter((row) => row.packageKey === key);
      return packageItem(scope, manifest, packageRows, rows, manifests);
    });
  }
}

export function scopeFromSelection(scopeType: PackageScope['scope_type'], tenant: { network_id: string; site_id: string }): AdminScope {
  if (scopeType === 'platform') return { scopeType };
  if (scopeType === 'network') return { scopeType, networkId: tenant.network_id };
  return { scopeType, networkId: tenant.network_id, siteId: tenant.site_id };
}

function packageItem(scope: AdminScope, manifest: PackageManifest | undefined, packageRows: readonly PackageLifecycleRow[], allRows: readonly PackageLifecycleRow[], manifests: ReadonlyMap<string, PackageManifest>): AdminPackage {
  const selected = packageRows.find((row) => row.networkId === (scope.networkId ?? null) && row.siteId === (scope.siteId ?? null))
    ?? packageRows.find((row) => row.networkId === (scope.networkId ?? null) && row.siteId === null)
    ?? packageRows.find((row) => row.networkId === null && row.siteId === null);
  const exactState: AdminPackage['exact_state'] = selected?.networkId === (scope.networkId ?? null) && selected?.siteId === (scope.siteId ?? null)
    ? selected.status
    : 'inherit';
  const effective = effectiveRow(scope, allRows, manifest, manifests);
  const available = Boolean(manifest);
  const blockers = available ? dependencies(scope, manifest!, allRows, manifests) : [{ code: 'package_code_unavailable', message: 'The package code is not installed.' }];
  const item: AdminPackage = {
    key: manifest?.key ?? packageRows[0]?.packageKey ?? '',
    type: manifest?.type ?? normalizePackageType(packageRows[0]?.packageType),
    name: manifest?.name ?? 'Unavailable package',
    summary: manifest?.summary ?? 'This package is not installed.',
    version: manifest?.version ?? '',
    host_api: manifest?.hostApi ?? 0,
    allowed_scopes: manifest?.allowedScopes ? [...manifest.allowedScopes] : [],
    dependencies: manifest?.dependencies ? [...manifest.dependencies] : [],
    available,
    selected_scope: scopeToContract(scope),
    exact_state: exactState,
    effective_state: effective.state,
    effective_source_scope: effective.source ? scopeToContract(effective.source) : null,
    revision: packageRevision({ manifest, scope, rows: packageRows }),
    blockers,
  };
  if (manifest?.language) item.language = { locale: manifest.language.locale, path_segment: manifest.language.pathSegment };
  return item;
}

function effectiveRow(
  scope: AdminScope,
  rows: readonly PackageLifecycleRow[],
  manifest: PackageManifest | undefined,
  manifests: ReadonlyMap<string, PackageManifest>,
): { state: AdminPackage['effective_state']; source: AdminScope | null } {
  if (!manifest) return { state: 'disabled', source: null };
  return resolveEffectivePackageLifecycle(scope, rows, manifest, manifests);
}

function dependencies(scope: AdminScope, manifest: PackageManifest, rows: readonly PackageLifecycleRow[], manifests: ReadonlyMap<string, PackageManifest>): AdminPackage['blockers'] {
  const blockers: AdminPackage['blockers'] = [];
  for (const dependency of manifest.dependencies ?? []) {
    const dependencyManifest = manifests.get(dependency.key);
    if (!dependencyManifest) blockers.push({ code: 'dependency_unavailable', message: 'A required package is not installed.', package_key: dependency.key });
    else if (effectiveRow(scope, rows, dependencyManifest, manifests).state !== 'enabled') blockers.push({ code: 'dependency_inactive', message: 'A required package is inactive.', package_key: dependency.key });
  }
  for (const candidate of manifests.values()) {
    if (candidate.dependencies?.some((dependency) => dependency.key === manifest.key)
      && effectiveRow(scope, rows, candidate, manifests).state === 'enabled') {
      blockers.push({ code: 'active_dependent', message: 'An active package requires this package.', package_key: candidate.key });
    }
  }
  return blockers;
}

function rowsAfterTransitions(
  rows: readonly PackageLifecycleRow[],
  changes: readonly PackageStateChange[],
): PackageLifecycleRow[] {
  return changes.reduce<PackageLifecycleRow[]>((current, change) => {
    const retained = current.filter((row) => !(
      row.packageKey === change.packageKey
      && row.networkId === (change.scope.networkId ?? null)
      && row.siteId === (change.scope.siteId ?? null)
    ));
    if (change.desiredState === 'inherit') return retained;
    return [...retained, {
      networkId: change.scope.networkId ?? null,
      siteId: change.scope.siteId ?? null,
      packageKey: change.packageKey,
      packageType: change.packageType,
      status: change.desiredState,
    }];
  }, [...rows]);
}

function activationChanges(
  context: AdminRequestContext,
  requestedScope: AdminScope,
  manifest: PackageManifest,
  rows: readonly PackageLifecycleRow[],
  manifests: ReadonlyMap<string, PackageManifest>,
): PackageStateChange[] {
  const changes: PackageStateChange[] = [];
  let candidateRows = [...rows];
  const resolving = new Set<string>();

  const activateDependencies = (consumerScope: AdminScope, consumer: PackageManifest): void => {
    if (resolving.has(consumer.key)) throw new AdminPolicyDependencyError('Package dependencies contain a cycle.');
    resolving.add(consumer.key);
    for (const dependency of consumer.dependencies ?? []) {
      const dependencyManifest = manifests.get(dependency.key);
      if (!dependencyManifest || dependencyManifest.version !== dependency.version) {
        throw new AdminPolicyDependencyError('A required package version is unavailable.');
      }
      if (effectiveRow(consumerScope, candidateRows, dependencyManifest, manifests).state === 'enabled') continue;
      const dependencyScope = nearestPermittedScope(consumerScope, dependencyManifest);
      if (!dependencyScope) throw new AdminPolicyDependencyError('A required package cannot be activated at this scope.');
      try {
        ensureScope(context, dependencyScope, true);
      } catch (error) {
        if (error instanceof AdminPolicyForbiddenError) {
          throw new AdminPolicyDependencyError('A required package needs activation at a higher scope.');
        }
        throw error;
      }
      activateDependencies(dependencyScope, dependencyManifest);
      const change: PackageStateChange = {
        scope: dependencyScope,
        packageKey: dependencyManifest.key,
        packageType: dependencyManifest.type,
        desiredState: 'enabled',
      };
      changes.push(change);
      candidateRows = rowsAfterTransitions(candidateRows, [change]);
      if (effectiveRow(consumerScope, candidateRows, dependencyManifest, manifests).state !== 'enabled') {
        throw new AdminPolicyDependencyError('A required package could not be activated at this scope.');
      }
    }
    resolving.delete(consumer.key);
  };

  activateDependencies(requestedScope, manifest);
  changes.push({
    scope: requestedScope,
    packageKey: manifest.key,
    packageType: manifest.type,
    desiredState: 'enabled',
  });
  return changes;
}

function nearestPermittedScope(scope: AdminScope, manifest: PackageManifest): AdminScope | undefined {
  if (scope.scopeType === 'site' && manifest.allowedScopes.includes('site')) return scope;
  if (scope.scopeType !== 'platform' && manifest.allowedScopes.includes('network')) {
    return { scopeType: 'network', networkId: scope.networkId! };
  }
  if (manifest.allowedScopes.includes('platform')) return { scopeType: 'platform' };
  return undefined;
}

function ensureScope(context: AdminRequestContext, scope: AdminScope, mutate: boolean): void {
  if (!context.actor.userId) throw new AdminPolicyForbiddenError();
  if (scope.scopeType === 'platform') {
    if (!context.actor.platformAdmin) throw new AdminPolicyForbiddenError();
  } else if (context.actor.platformAdmin) {
    // Platform administrators may manage any resolved scope.
  } else if (context.actor.networkId !== scope.networkId || (!context.actor.networkAdmin && scope.scopeType !== 'site')) {
    throw new AdminPolicyForbiddenError();
  } else if (mutate && !context.actor.networkAdmin && !context.actor.siteAdmin) {
    throw new AdminPolicyForbiddenError();
  }
}
function scopeToContract(scope: AdminScope): PackageScope { return { scope_type: scope.scopeType, ...(scope.networkId ? { network_id: scope.networkId } : {}), ...(scope.siteId ? { site_id: scope.siteId } : {}) } as PackageScope; }
function packageRevision(value: unknown): string { return createHash('sha256').update(JSON.stringify(value)).digest('base64url'); }
function packageSort(left: string, right: string): number { return left.localeCompare(right); }
function normalizePackageType(value: string | undefined): AdminPackage['type'] { return value === 'theme' || value === 'language' ? value : 'module'; }
