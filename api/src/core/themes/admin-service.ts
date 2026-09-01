import type { AdminScope, AdminTheme, AdminThemeListQuery, AdminThemePage, UpdateAdminThemeStateInput } from '@platform/api-client';
import type { ThemeManifest } from '@platform/extensions';
import type { AdminRequestContext, AdminScope as InternalAdminScope } from '../admin-control/types.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import { ScopedLifecycleAdmin, type AdminLifecycleItem } from '../scoped-lifecycle/admin.ts';
import { PostgreSQLThemeRepository } from './repository.ts';

export class AdminThemeService {
  readonly #lifecycle: ScopedLifecycleAdmin;
  readonly #hooks?: CoreHooks;
  constructor(manifests: readonly ThemeManifest[], repository = new PostgreSQLThemeRepository(), hooks?: CoreHooks) {
    this.#hooks = hooks;
    // A child Theme requires its exact parent release to be available, but the
    // parent is not independently active. Only one effective Theme is selected.
    this.#lifecycle = new ScopedLifecycleAdmin(manifests, repository, 'Theme', true, 'site-only', 'available');
  }
  async list(context: AdminRequestContext, scope: InternalAdminScope, query: AdminThemeListQuery): Promise<AdminThemePage> {
    const page = await this.#lifecycle.list(context, scope, query);
    const result = { ...page, items: page.items.map(toAdminTheme) };
    return this.#hooks ? this.#hooks.applyFilters('core.themes.list', result, context, scope, query) : result;
  }
  async get(context: AdminRequestContext, scope: InternalAdminScope, key: string): Promise<AdminTheme> {
    const result = toAdminTheme(await this.#lifecycle.get(context, scope, key));
    return this.#hooks ? this.#hooks.applyFilters('core.themes.get', result, context, scope, key) : result;
  }
  async updateState(context: AdminRequestContext, scope: InternalAdminScope, key: string, input: UpdateAdminThemeStateInput): Promise<AdminTheme> {
    const candidate = this.#hooks ? await this.#hooks.applyFilters('core.themes.state.before_update', input, context, scope, key) : input;
    const result = toAdminTheme(await this.#lifecycle.updateState(context, scope, key, candidate));
    await this.#hooks?.doAction('core.themes.state.updated', context, scope, key, result);
    return this.#hooks ? this.#hooks.applyFilters('core.themes.get', result, context, scope, key) : result;
  }
}
function toAdminTheme(item: AdminLifecycleItem): AdminTheme { return { theme_key: item.key, name: item.name, summary: item.summary, author: item.author, version: item.version, host_api: item.hostApi, allowed_scopes: [...item.allowedScopes], dependencies: item.dependencies.map(({ key, version }) => ({ theme_key: key, version })), available: item.available, selected_scope: toContractScope(item.selectedScope), exact_state: item.exactState, effective_state: item.effectiveState, effective_source_scope: item.effectiveSourceScope ? toContractScope(item.effectiveSourceScope) : null, revision: item.revision, blockers: item.blockers.map(({ code, message, key }) => ({ code, message, ...(key ? { theme_key: key } : {}) })) }; }
function toContractScope(scope: InternalAdminScope): AdminScope { return { scope_type: scope.scopeType, ...(scope.networkId ? { network_id: scope.networkId } : {}), ...(scope.siteId ? { site_id: scope.siteId } : {}) } as AdminScope; }
