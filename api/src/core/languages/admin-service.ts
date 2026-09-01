import type { AdminLanguage, AdminLanguageListQuery, AdminLanguagePage, AdminScope, UpdateAdminLanguageStateInput } from '@platform/api-client';
import type { AdminRequestContext, AdminScope as InternalAdminScope } from '../admin-control/types.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import { ScopedLifecycleAdmin, type AdminLifecycleItem, type LifecycleRepository } from '../scoped-lifecycle/admin.ts';
import { PostgreSQLLanguageRepository } from './admin-repository.ts';
import type { LanguageManifest } from './service.ts';

export class AdminLanguageService {
  readonly #lifecycle: ScopedLifecycleAdmin;
  readonly #manifests: ReadonlyMap<string, LanguageManifest>;
  readonly #hooks?: CoreHooks;
  constructor(manifests: readonly LanguageManifest[], repository?: LifecycleRepository, hooks?: CoreHooks) {
    this.#hooks = hooks;
    this.#manifests = new Map(manifests.map((manifest) => [manifest.key, manifest]));
    this.#lifecycle = new ScopedLifecycleAdmin(manifests, repository ?? new PostgreSQLLanguageRepository(manifests), 'Language');
  }
  async list(context: AdminRequestContext, scope: InternalAdminScope, query: AdminLanguageListQuery): Promise<AdminLanguagePage> {
    const page = await this.#lifecycle.list(context, scope, query);
    const result = { ...page, items: page.items.map((item) => this.#toAdminLanguage(item)) };
    return this.#hooks ? this.#hooks.applyFilters('core.languages.admin_list', result, context, scope, query) : result;
  }
  async get(context: AdminRequestContext, scope: InternalAdminScope, key: string): Promise<AdminLanguage> {
    const result = this.#toAdminLanguage(await this.#lifecycle.get(context, scope, key));
    return this.#hooks ? this.#hooks.applyFilters('core.languages.admin_get', result, context, scope, key) : result;
  }
  async updateState(context: AdminRequestContext, scope: InternalAdminScope, key: string, input: UpdateAdminLanguageStateInput): Promise<AdminLanguage> {
    const candidate = this.#hooks ? await this.#hooks.applyFilters('core.languages.state.before_update', input, context, scope, key) : input;
    const result = this.#toAdminLanguage(await this.#lifecycle.updateState(context, scope, key, candidate));
    await this.#hooks?.doAction('core.languages.state.updated', context, scope, key, result);
    return this.#hooks ? this.#hooks.applyFilters('core.languages.admin_get', result, context, scope, key) : result;
  }
  #toAdminLanguage(item: AdminLifecycleItem): AdminLanguage {
    const manifest = this.#manifests.get(item.key);
    return { language_key: item.key, name: item.name, summary: item.summary, author: item.author, version: item.version, host_api: item.hostApi, locale: manifest?.locale ?? 'und', flag_emoji: manifest?.flagEmoji ?? '🏳️', path_segment: manifest?.pathSegment ?? item.key, allowed_scopes: [...item.allowedScopes], dependencies: item.dependencies.map(({ key, version }) => ({ language_key: key, version })), available: item.available, selected_scope: toContractScope(item.selectedScope), exact_state: item.exactState, effective_state: item.effectiveState, effective_source_scope: item.effectiveSourceScope ? toContractScope(item.effectiveSourceScope) : null, revision: item.revision, blockers: item.blockers.map(({ code, message, key }) => ({ code, message, ...(key ? { language_key: key } : {}) })) };
  }
}
function toContractScope(scope: InternalAdminScope): AdminScope { return { scope_type: scope.scopeType, ...(scope.networkId ? { network_id: scope.networkId } : {}), ...(scope.siteId ? { site_id: scope.siteId } : {}) } as AdminScope; }
