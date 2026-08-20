import { createHash } from 'node:crypto';
import type { AdminPackage, AdminPackagePage, AdminPackageListQuery, PackageScope, UpdateAdminPackageStateInput } from '@alumnicommons/api-client';
import type { AdminRequestContext, AdminScope, PackageCatalog, PackageLifecycleRow, PackageManifest, PackageRepository } from './types.ts';
import { AdminPolicyConflictError, AdminPolicyDependencyError, AdminPolicyForbiddenError, AdminPolicyInputError, AdminPolicyNotFoundError } from './errors.ts';

const PACKAGE_KEY = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const REVISION = /^[A-Za-z0-9_-]{43}$/u;

export class AdminPackageService {
  private readonly catalog: PackageCatalog;
  private readonly repository: PackageRepository;
  constructor(catalog: PackageCatalog, repository: PackageRepository) { this.catalog = catalog; this.repository = repository; }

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
    return { items: items.slice(offset, offset + limit), page: { limit, offset, total: items.length } };
  }

  async get(context: AdminRequestContext, scope: AdminScope, key: string): Promise<AdminPackage> {
    ensureScope(context, scope, false);
    if (!PACKAGE_KEY.test(key)) throw new AdminPolicyInputError('The package key is invalid.');
    const item = this.buildItems(scope, await this.repository.list(scope, context)).find((candidate) => candidate.key === key);
    if (!item) throw new AdminPolicyNotFoundError('The package is not available at this scope.');
    return item;
  }

  async updateState(context: AdminRequestContext, scope: AdminScope, key: string, input: UpdateAdminPackageStateInput): Promise<AdminPackage> {
    ensureScope(context, scope, true);
    if (!REVISION.test(input.revision) || input.scope.scope_type !== scope.scopeType) throw new AdminPolicyInputError('The package state input is invalid.');
    const current = await this.get(context, scope, key);
    if (!current.available) throw new AdminPolicyNotFoundError('The package code is unavailable.');
    if (current.revision !== input.revision) throw new AdminPolicyConflictError();
    if (!current.allowed_scopes.includes(scope.scopeType)) throw new AdminPolicyForbiddenError();
    if (input.desired_state === 'enabled' && current.blockers.length) throw new AdminPolicyDependencyError('Package dependencies must be active first.');
    if (input.desired_state === 'disabled' && current.blockers.some((blocker) => blocker.code === 'active_dependent')) throw new AdminPolicyDependencyError('Active packages depend on this package.');
    await this.repository.replaceState(scope, key, current.type, input.desired_state, input.revision, context);
    return this.get(context, scope, key);
  }

  private buildItems(scope: AdminScope, rows: readonly PackageLifecycleRow[]): AdminPackage[] {
    const manifests = new Map(this.catalog.manifests().map((manifest) => [manifest.key, manifest]));
    const keys = new Set([...manifests.keys(), ...rows.map((row) => row.packageKey)]);
    return [...keys].sort(packageSort).map((key) => {
      const manifest = manifests.get(key);
      const scopedRows = rows.filter((row) => row.packageKey === key);
      return packageItem(scope, manifest, scopedRows, manifests);
    });
  }
}

export function scopeFromSelection(scopeType: PackageScope['scope_type'], tenant: { network_id: string; site_id: string }): AdminScope {
  if (scopeType === 'platform') return { scopeType };
  if (scopeType === 'network') return { scopeType, networkId: tenant.network_id };
  return { scopeType, networkId: tenant.network_id, siteId: tenant.site_id };
}

function packageItem(scope: AdminScope, manifest: PackageManifest | undefined, rows: readonly PackageLifecycleRow[], manifests: ReadonlyMap<string, PackageManifest>): AdminPackage {
  const selected = rows.find((row) => row.networkId === (scope.networkId ?? null) && row.siteId === (scope.siteId ?? null))
    ?? rows.find((row) => row.networkId === (scope.networkId ?? null) && row.siteId === null)
    ?? rows.find((row) => row.networkId === null && row.siteId === null);
  const exactState: AdminPackage['exact_state'] = selected?.networkId === (scope.networkId ?? null) && selected?.siteId === (scope.siteId ?? null)
    ? selected.status
    : 'inherit';
  const effective = effectiveRow(scope, rows, manifest);
  const available = Boolean(manifest);
  const blockers = available ? dependencies(scope, manifest!, effective, rows, manifests) : [{ code: 'package_code_unavailable', message: 'The package code is not installed.' }];
  const item: AdminPackage = {
    key: manifest?.key ?? rows[0]?.packageKey ?? '',
    type: manifest?.type ?? normalizePackageType(rows[0]?.packageType),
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
    revision: packageRevision({ manifest, scope, rows }),
    blockers,
  };
  if (manifest?.language) item.language = { locale: manifest.language.locale, path_segment: manifest.language.pathSegment };
  return item;
}

function effectiveRow(scope: AdminScope, rows: readonly PackageLifecycleRow[], manifest: PackageManifest | undefined): { state: AdminPackage['effective_state']; source: AdminScope | null } {
  if (manifest?.type === 'module' && scope.scopeType === 'site') {
    const networkScope: AdminScope = { scopeType: 'network', networkId: scope.networkId };
    const networkRow = rows.find((row) => row.packageKey === manifest.key && row.networkId === scope.networkId && row.siteId === null);
    if (networkRow?.packageType === 'module' && networkRow.status === 'enabled') return { state: 'enabled', source: networkScope };
    const siteRow = rows.find((row) => row.packageKey === manifest.key && row.networkId === scope.networkId && row.siteId === scope.siteId);
    if (siteRow) return siteRow.packageType === 'module' ? { state: siteRow.status, source: scope } : { state: 'disabled', source: null };
    return { state: 'disabled', source: null };
  }
  const candidates: AdminScope[] = scope.scopeType === 'site' ? [scope, { scopeType: 'network', networkId: scope.networkId }, { scopeType: 'platform' }] : scope.scopeType === 'network' ? [scope, { scopeType: 'platform' }] : [scope];
  for (const candidate of candidates) {
    if (manifest && !manifest.allowedScopes.includes(candidate.scopeType)) continue;
    const row = rows.find((candidateRow) => candidateRow.networkId === (candidate.networkId ?? null) && candidateRow.siteId === (candidate.siteId ?? null));
    if (row) return { state: row.status, source: candidate };
  }
  return { state: 'disabled', source: null };
}

function dependencies(scope: AdminScope, manifest: PackageManifest, effective: { state: AdminPackage['effective_state']; source: AdminScope | null }, rows: readonly PackageLifecycleRow[], manifests: ReadonlyMap<string, PackageManifest>): AdminPackage['blockers'] {
  const blockers: AdminPackage['blockers'] = [];
  if (manifest.type === 'module' && scope.scopeType === 'site' && rows.some((row) => row.packageKey === manifest.key && row.networkId === scope.networkId && row.siteId === null && row.packageType === 'module' && row.status === 'enabled')) blockers.push({ code: 'network_activated', message: 'Network activation controls this module on every Site in the Network.' });
  for (const dependency of manifest.dependencies ?? []) {
    const dependencyManifest = manifests.get(dependency.key);
    if (!dependencyManifest) blockers.push({ code: 'dependency_unavailable', message: 'A required package is not installed.', package_key: dependency.key });
    else if (effectiveRow(scope, rows, dependencyManifest).state !== 'enabled') blockers.push({ code: 'dependency_inactive', message: 'A required package is inactive.', package_key: dependency.key });
  }
  for (const candidate of manifests.values()) {
    if (candidate.dependencies?.some((dependency) => dependency.key === manifest.key) && effectiveRow(scope, rows, candidate).state === 'enabled') blockers.push({ code: 'active_dependent', message: 'An active package requires this package.', package_key: candidate.key });
  }
  return blockers;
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
