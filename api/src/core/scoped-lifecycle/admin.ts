import { createHash } from 'node:crypto';
import type { AdminRequestContext, AdminScope } from '../admin-control/types.ts';
import {
  AdminPolicyConflictError,
  AdminPolicyDependencyError,
  AdminPolicyForbiddenError,
  AdminPolicyInputError,
  AdminPolicyNotFoundError,
} from '../admin-control/errors.ts';
import { resolveEffectiveLifecycle, type LifecycleActivationMode, type LifecycleDependencyMode, type LifecycleManifest, type LifecycleRow } from './resolve.ts';

const KEY_PATTERN = /^[a-z][a-z0-9]*(?:-[a-z0-9]+)*$/u;
const REVISION_PATTERN = /^[A-Za-z0-9_-]{43}$/u;

export type LifecycleQuery = Readonly<{
  state?: 'enabled' | 'disabled';
  availability?: 'available' | 'unavailable';
  search?: string;
  limit?: number;
  offset?: number;
}>;

export type LifecycleDefinition = LifecycleManifest & Readonly<{
  name: string;
  summary: string;
  author: string;
  hostApi: number;
}>;

export type LifecycleBlocker = Readonly<{
  code: string;
  message: string;
  key?: string;
}>;

export type AdminLifecycleItem = Readonly<{
  key: string;
  name: string;
  summary: string;
  author: string;
  version: string;
  hostApi: number;
  allowedScopes: readonly ('platform' | 'network' | 'site')[];
  dependencies: readonly Readonly<{ key: string; version: string }>[];
  available: boolean;
  selectedScope: AdminScope;
  exactState: 'inherit' | 'enabled' | 'disabled';
  effectiveState: 'enabled' | 'disabled';
  effectiveSourceScope: AdminScope | null;
  revision: string;
  blockers: readonly LifecycleBlocker[];
}>;

export type LifecycleStateChange = Readonly<{
  scope: AdminScope;
  key: string;
  desiredState: 'inherit' | 'enabled' | 'disabled';
}>;

export type LifecycleRepository = Readonly<{
  list(scope: AdminScope, context: AdminRequestContext): Promise<readonly LifecycleRow[]>;
  replaceStates(
    requestedScope: AdminScope,
    changes: readonly LifecycleStateChange[],
    revision: string,
    expectedRows: readonly LifecycleRow[],
    context: AdminRequestContext,
  ): Promise<void>;
}>;

export class ScopedLifecycleAdmin {
  readonly #definitions: ReadonlyMap<string, LifecycleDefinition>;
  readonly #repository: LifecycleRepository;
  readonly #resourceName: string;
  readonly #exclusiveEnabled: boolean;
  readonly #activationMode: LifecycleActivationMode;
  readonly #dependencyMode: LifecycleDependencyMode;

  constructor(definitions: readonly LifecycleDefinition[], repository: LifecycleRepository, resourceName: string, exclusiveEnabled = false, activationMode: LifecycleActivationMode = 'network-or-site', dependencyMode: LifecycleDependencyMode = 'active') {
    this.#definitions = new Map(definitions.map((definition) => [definition.key, definition]));
    this.#repository = repository;
    this.#resourceName = resourceName;
    this.#exclusiveEnabled = exclusiveEnabled;
    this.#activationMode = activationMode;
    this.#dependencyMode = dependencyMode;
  }

  async list(context: AdminRequestContext, scope: AdminScope, query: LifecycleQuery): Promise<Readonly<{ items: readonly AdminLifecycleItem[]; page: { limit: number; offset: number; total: number } }>> {
    ensureAdminScope(context, scope, false);
    const rows = await this.#repository.list(scope, context);
    const items = this.#buildItems(scope, rows).filter((item) => {
      if (query.state && listState(scope, item, this.#activationMode) !== query.state) return false;
      if (query.availability && (query.availability === 'available') !== item.available) return false;
      if (query.search && !`${item.key} ${item.name} ${item.summary}`.toLocaleLowerCase().includes(query.search.toLocaleLowerCase())) return false;
      return true;
    });
    const offset = query.offset ?? 0;
    const limit = query.limit ?? 50;
    return { items: items.slice(offset, offset + limit), page: { limit, offset, total: items.length } };
  }

  async get(context: AdminRequestContext, scope: AdminScope, key: string): Promise<AdminLifecycleItem> {
    ensureAdminScope(context, scope, false);
    assertKey(key, this.#resourceName);
    return this.#read(context, scope, key);
  }

  async updateState(
    context: AdminRequestContext,
    scope: AdminScope,
    key: string,
    input: Readonly<{ desired_state: 'inherit' | 'enabled' | 'disabled'; revision: string; scope: { scope_type: 'platform' | 'network' | 'site' } }>,
  ): Promise<AdminLifecycleItem> {
    ensureAdminScope(context, scope, true);
    assertKey(key, this.#resourceName);
    if (!REVISION_PATTERN.test(input.revision) || input.scope.scope_type !== scope.scopeType) {
      throw new AdminPolicyInputError(`The ${this.#resourceName} state input is invalid.`);
    }
    const rows = await this.#repository.list(scope, context);
    const current = this.#buildItems(scope, rows).find((candidate) => candidate.key === key);
    if (!current) throw new AdminPolicyNotFoundError(`The ${this.#resourceName} is not available at this scope.`);
    if (!current.available) throw new AdminPolicyNotFoundError(`The ${this.#resourceName} code is unavailable.`);
    if (current.revision !== input.revision) throw new AdminPolicyConflictError();
    if (!current.allowedScopes.includes(scope.scopeType)) throw new AdminPolicyForbiddenError();
    const manifest = this.#definitions.get(key)!;
    const changes = input.desired_state === 'enabled'
      ? activationChanges(context, scope, manifest, rows, this.#definitions, this.#resourceName, this.#exclusiveEnabled, this.#activationMode, this.#dependencyMode)
      : [{ scope, key, desiredState: input.desired_state }];
    const candidateRows = rowsAfterTransitions(rows, changes, this.#exclusiveEnabled);
    const candidateEffective = effective(scope, candidateRows, manifest, this.#definitions, this.#activationMode, this.#dependencyMode);
    if (input.desired_state === 'enabled' && scope.scopeType === 'site' && candidateEffective.state !== 'enabled') {
      throw new AdminPolicyDependencyError(`${this.#resourceName} dependencies must be active first.`);
    }
    if (candidateEffective.state === 'disabled' && current.blockers.some(({ code }) => code === 'active_dependent')) {
      throw new AdminPolicyDependencyError(`An active ${this.#resourceName} depends on this ${this.#resourceName}.`);
    }
    await this.#repository.replaceStates(scope, changes, input.revision, rows, context);
    return this.#read(context, scope, key);
  }

  async #read(context: AdminRequestContext, scope: AdminScope, key: string): Promise<AdminLifecycleItem> {
    const item = this.#buildItems(scope, await this.#repository.list(scope, context)).find((candidate) => candidate.key === key);
    if (!item) throw new AdminPolicyNotFoundError(`The ${this.#resourceName} is not available at this scope.`);
    return item;
  }

  #buildItems(scope: AdminScope, rows: readonly LifecycleRow[]): AdminLifecycleItem[] {
    const keys = new Set([...this.#definitions.keys(), ...rows.map(({ key }) => key)]);
    return [...keys].sort().flatMap((key) => {
      const manifest = this.#definitions.get(key);
      if (manifest && !visibleAtScope(scope, manifest, rows)) return [];
      return [lifecycleItem(scope, key, manifest, rows, this.#definitions, this.#resourceName, this.#activationMode, this.#dependencyMode)];
    });
  }
}

/**
 * Platform rows are availability gates, not activation. A site-only Theme's
 * Network row is also availability-only; using effectiveState there would
 * make an enabled row disappear from the enabled filter because no Site can
 * be active at Network scope.
 */
function listState(scope: AdminScope, item: AdminLifecycleItem, activationMode: LifecycleActivationMode): 'enabled' | 'disabled' {
  if (scope.scopeType === 'platform' || (activationMode === 'site-only' && scope.scopeType === 'network')) {
    return item.exactState === 'enabled' ? 'enabled' : 'disabled';
  }
  return item.effectiveState;
}

export function scopeFromAdminSelection(
  scopeType: 'platform' | 'network' | 'site',
  tenant: { network_id: string; site_id: string },
): AdminScope {
  if (scopeType === 'platform') return { scopeType };
  if (scopeType === 'network') return { scopeType, networkId: tenant.network_id };
  return { scopeType, networkId: tenant.network_id, siteId: tenant.site_id };
}

function lifecycleItem(
  scope: AdminScope,
  key: string,
  manifest: LifecycleDefinition | undefined,
  allRows: readonly LifecycleRow[],
  manifests: ReadonlyMap<string, LifecycleDefinition>,
  resourceName: string,
  activationMode: LifecycleActivationMode,
  dependencyMode: LifecycleDependencyMode,
): AdminLifecycleItem {
  const rows = allRows.filter((row) => row.key === key);
  const selected = rows.find((row) => row.networkId === (scope.networkId ?? null) && row.siteId === (scope.siteId ?? null))
    ?? rows.find((row) => row.networkId === (scope.networkId ?? null) && row.siteId === null)
    ?? rows.find((row) => row.networkId === null && row.siteId === null);
  const exactState = selected?.networkId === (scope.networkId ?? null) && selected?.siteId === (scope.siteId ?? null)
    ? selected.status
    : 'inherit';
  const effectiveState = manifest ? effective(scope, allRows, manifest, manifests, activationMode, dependencyMode) : { state: 'disabled' as const, source: null };
  const blockers = manifest
    ? [
        ...(!manifest.allowedScopes.includes(scope.scopeType)
          ? [{ code: 'scope_not_supported', message: `This ${resourceName} cannot be managed at this scope.` }]
          : []),
        ...dependencies(scope, manifest, allRows, manifests, resourceName, activationMode, dependencyMode),
      ]
    : [{ code: 'code_unavailable', message: `This ${resourceName} is not installed.` }];
  return {
    key,
    name: manifest?.name ?? `Unavailable ${resourceName}`,
    summary: manifest?.summary ?? `This ${resourceName} is not installed.`,
    author: manifest?.author ?? '',
    version: manifest?.version ?? '',
    hostApi: manifest?.hostApi ?? 0,
    allowedScopes: manifest?.allowedScopes ?? [],
    dependencies: manifest?.dependencies ?? [],
    available: Boolean(manifest),
    selectedScope: scope,
    exactState,
    effectiveState: effectiveState.state,
    effectiveSourceScope: effectiveState.source,
    revision: createHash('sha256').update(JSON.stringify({ manifest, scope, rows })).digest('base64url'),
    blockers,
  };
}

function dependencies(
  scope: AdminScope,
  manifest: LifecycleDefinition,
  rows: readonly LifecycleRow[],
  manifests: ReadonlyMap<string, LifecycleDefinition>,
  resourceName: string,
  activationMode: LifecycleActivationMode,
  dependencyMode: LifecycleDependencyMode,
): LifecycleBlocker[] {
  const blockers: LifecycleBlocker[] = [];
  for (const dependency of manifest.dependencies) {
    const dependencyManifest = manifests.get(dependency.key);
    if (!dependencyManifest) blockers.push({ code: 'dependency_unavailable', message: `A required ${resourceName} is not installed.`, key: dependency.key });
    else if (dependencyManifest.version !== dependency.version) blockers.push({ code: 'dependency_version_unavailable', message: `The required ${resourceName} version is not installed.`, key: dependency.key });
    else if (dependencyMode === 'active' && effective(scope, rows, dependencyManifest, manifests, activationMode, dependencyMode).state !== 'enabled') blockers.push({ code: 'dependency_inactive', message: `A required ${resourceName} is inactive.`, key: dependency.key });
  }
  for (const candidate of dependencyMode === 'active' ? manifests.values() : []) {
    if (candidate.dependencies.some(({ key }) => key === manifest.key) && effective(scope, rows, candidate, manifests, activationMode, dependencyMode).state === 'enabled') {
      blockers.push({ code: 'active_dependent', message: `An active ${resourceName} requires this ${resourceName}.`, key: candidate.key });
    }
  }
  return blockers;
}

function activationChanges(
  context: AdminRequestContext,
  requestedScope: AdminScope,
  manifest: LifecycleDefinition,
  rows: readonly LifecycleRow[],
  manifests: ReadonlyMap<string, LifecycleDefinition>,
  resourceName: string,
  exclusiveEnabled: boolean,
  activationMode: LifecycleActivationMode,
  dependencyMode: LifecycleDependencyMode,
): LifecycleStateChange[] {
  const changes: LifecycleStateChange[] = [];
  let candidateRows = [...rows];
  const resolving = new Set<string>();
  const activate = (consumerScope: AdminScope, consumer: LifecycleDefinition): void => {
    if (resolving.has(consumer.key)) throw new AdminPolicyDependencyError(`${resourceName} dependencies contain a cycle.`);
    resolving.add(consumer.key);
    for (const dependency of consumer.dependencies) {
      const dependencyManifest = manifests.get(dependency.key);
      if (!dependencyManifest || dependencyManifest.version !== dependency.version) {
        throw new AdminPolicyDependencyError(`A required ${resourceName} version is unavailable.`);
      }
      if (dependencyMode === 'available') continue;
      if (effective(consumerScope, candidateRows, dependencyManifest, manifests, activationMode, dependencyMode).state === 'enabled') continue;
      const dependencyScope = nearestPermittedScope(consumerScope, dependencyManifest);
      if (!dependencyScope) throw new AdminPolicyDependencyError(`A required ${resourceName} cannot be activated at this scope.`);
      ensureAdminScope(context, dependencyScope, true);
      activate(dependencyScope, dependencyManifest);
      const change = { scope: dependencyScope, key: dependencyManifest.key, desiredState: 'enabled' as const };
      changes.push(change);
      candidateRows = rowsAfterTransitions(candidateRows, [change], exclusiveEnabled);
    }
    resolving.delete(consumer.key);
  };
  activate(requestedScope, manifest);
  changes.push({ scope: requestedScope, key: manifest.key, desiredState: 'enabled' });
  return changes;
}

function rowsAfterTransitions(rows: readonly LifecycleRow[], changes: readonly LifecycleStateChange[], exclusiveEnabled: boolean): LifecycleRow[] {
  return changes.reduce<LifecycleRow[]>((current, change) => {
    let retained = current.filter((row) => !(row.key === change.key
      && row.networkId === (change.scope.networkId ?? null)
      && row.siteId === (change.scope.siteId ?? null)));
    if (change.desiredState === 'inherit') return retained;
    if (exclusiveEnabled && change.scope.scopeType === 'site' && change.desiredState === 'enabled') {
      retained = retained.map((row) => row.networkId === (change.scope.networkId ?? null)
        && row.siteId === (change.scope.siteId ?? null)
        && row.status === 'enabled'
        ? { ...row, status: 'disabled' }
        : row);
    }
    return [...retained, { key: change.key, networkId: change.scope.networkId ?? null, siteId: change.scope.siteId ?? null, status: change.desiredState }];
  }, [...rows]);
}

function effective(scope: AdminScope, rows: readonly LifecycleRow[], manifest: LifecycleDefinition, manifests: ReadonlyMap<string, LifecycleDefinition>, activationMode: LifecycleActivationMode, dependencyMode: LifecycleDependencyMode) {
  return resolveEffectiveLifecycle(scope, rows, manifest, manifests, { activationMode, dependencyMode });
}

function visibleAtScope(scope: AdminScope, manifest: LifecycleDefinition, rows: readonly LifecycleRow[]): boolean {
  if (scope.scopeType === 'platform') return true;
  const resourceRows = rows.filter((row) => row.key === manifest.key);
  if (manifest.allowedScopes.includes('platform') && !resourceRows.some((row) => row.networkId === null && row.siteId === null && row.status === 'enabled')) return false;
  if (scope.scopeType === 'site' && manifest.allowedScopes.includes('network')) {
    const networkRows = resourceRows.filter((row) => row.networkId !== null && row.siteId === null);
    const nearest = nearestNetwork(networkRows, scope.networkId!);
    if (!nearest || nearest.status !== 'enabled') return false;
  }
  return true;
}

function nearestNetwork(rows: readonly LifecycleRow[], networkId: string): LifecycleRow | undefined {
  return rows.filter((row) => row.networkId !== null && row.siteId === null)
    .sort((left, right) => (right.networkDepth ?? (right.networkId === networkId ? Number.MAX_SAFE_INTEGER : -1)) - (left.networkDepth ?? (left.networkId === networkId ? Number.MAX_SAFE_INTEGER : -1)))[0];
}

function nearestPermittedScope(scope: AdminScope, manifest: LifecycleDefinition): AdminScope | undefined {
  if (scope.scopeType === 'site' && manifest.allowedScopes.includes('site')) return scope;
  if (scope.scopeType !== 'platform' && manifest.allowedScopes.includes('network')) return { scopeType: 'network', networkId: scope.networkId! };
  if (manifest.allowedScopes.includes('platform')) return { scopeType: 'platform' };
  return undefined;
}

function ensureAdminScope(context: AdminRequestContext, scope: AdminScope, mutate: boolean): void {
  if (!context.actor.userId) throw new AdminPolicyForbiddenError();
  if (scope.scopeType === 'platform') {
    if (!context.actor.platformAdmin) throw new AdminPolicyForbiddenError();
  } else if (!context.actor.platformAdmin
    && (context.actor.networkId !== scope.networkId || (!context.actor.networkAdmin && scope.scopeType !== 'site'))) {
    throw new AdminPolicyForbiddenError();
  } else if (mutate && !context.actor.platformAdmin && !context.actor.networkAdmin && !context.actor.siteAdmin) {
    throw new AdminPolicyForbiddenError();
  }
}

function assertKey(key: string, resourceName: string): void {
  if (!KEY_PATTERN.test(key)) throw new AdminPolicyInputError(`The ${resourceName} key is invalid.`);
}
