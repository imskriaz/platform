import type { AdminPlugin, AdminPluginListQuery, AdminPluginPage, AdminScope, UpdateAdminPluginStateInput } from '@platform/api-client';
import type { AdminRequestContext, AdminScope as InternalAdminScope } from '../admin-control/types.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import { ScopedLifecycleAdmin, type AdminLifecycleItem } from '../scoped-lifecycle/admin.ts';
import { PluginLifecycleStateCoordinator } from './lifecycle.ts';
import { LifecycleCoordinatedPluginRepository, PostgreSQLPluginRepository } from './repository.ts';
import type { PluginRegistry, PluginRepository } from './types.ts';

export class AdminPluginService {
  readonly #lifecycle: ScopedLifecycleAdmin;
  readonly #hooks?: CoreHooks;
  constructor(registry: PluginRegistry, repository?: PluginRepository, hooks?: CoreHooks) {
    this.#hooks = hooks;
    this.#lifecycle = new ScopedLifecycleAdmin(registry.manifests(), coordinatedRepository(registry, repository), 'Plugin');
  }
  async list(context: AdminRequestContext, scope: InternalAdminScope, query: AdminPluginListQuery): Promise<AdminPluginPage> {
    const page = await this.#lifecycle.list(context, scope, query);
    const result = { ...page, items: page.items.map(toAdminPlugin) };
    return this.#hooks ? this.#hooks.applyFilters('core.plugins.list', result, context, scope, query) : result;
  }
  async get(context: AdminRequestContext, scope: InternalAdminScope, key: string): Promise<AdminPlugin> {
    const result = toAdminPlugin(await this.#lifecycle.get(context, scope, key));
    return this.#hooks ? this.#hooks.applyFilters('core.plugins.get', result, context, scope, key) : result;
  }
  async updateState(context: AdminRequestContext, scope: InternalAdminScope, key: string, input: UpdateAdminPluginStateInput): Promise<AdminPlugin> {
    const candidate = this.#hooks ? await this.#hooks.applyFilters('core.plugins.state.before_update', input, context, scope, key) : input;
    const result = toAdminPlugin(await this.#lifecycle.updateState(context, scope, key, candidate));
    await this.#hooks?.doAction('core.plugins.state.updated', context, scope, key, result);
    return this.#hooks ? this.#hooks.applyFilters('core.plugins.get', result, context, scope, key) : result;
  }
}

function coordinatedRepository(registry: PluginRegistry, repository?: PluginRepository): PluginRepository {
  const lifecycle = registry.lifecycle?.();
  if (!lifecycle) return repository ?? new PostgreSQLPluginRepository();
  const coordinator = new PluginLifecycleStateCoordinator(registry.manifests(), lifecycle);
  return repository
    ? new LifecycleCoordinatedPluginRepository(repository, coordinator)
    : new PostgreSQLPluginRepository(undefined, coordinator);
}

function toAdminPlugin(item: AdminLifecycleItem): AdminPlugin {
  return {
    plugin_key: item.key,
    name: item.name,
    summary: item.summary,
    author: item.author,
    version: item.version,
    host_api: item.hostApi,
    allowed_scopes: [...item.allowedScopes],
    dependencies: item.dependencies.map(({ key, version }) => ({ plugin_key: key, version })),
    available: item.available,
    selected_scope: toContractScope(item.selectedScope),
    exact_state: item.exactState,
    effective_state: item.effectiveState,
    effective_source_scope: item.effectiveSourceScope ? toContractScope(item.effectiveSourceScope) : null,
    revision: item.revision,
    blockers: item.blockers.map(({ code, message, key }) => ({ code, message, ...(key ? { plugin_key: key } : {}) })),
  };
}
function toContractScope(scope: InternalAdminScope): AdminScope { return { scope_type: scope.scopeType, ...(scope.networkId ? { network_id: scope.networkId } : {}), ...(scope.siteId ? { site_id: scope.siteId } : {}) } as AdminScope; }
