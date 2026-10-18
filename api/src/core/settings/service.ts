import type { SettingsStore, NetworkSettings, SiteSettings, SitePermalinkSettings, SitePresentation, SettingsTenant, UpdateNetworkSettingsInput, UpdateSitePermalinkSettingsInput, UpdateSiteSettingsInput } from './types.ts';
import { normalizeNetworkSettings, normalizeSiteSettings } from './validation.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';
import type { PluginActivationRepository } from '../plugins/activation.ts';

export class SettingsService {
  private readonly store: SettingsStore;
  private readonly pluginActivation: PluginActivationRepository;
  private readonly hooks?: CoreHooks;

  constructor(store: SettingsStore, pluginActivation: PluginActivationRepository, hooks?: CoreHooks) {
    this.store = store;
    this.pluginActivation = pluginActivation;
    this.hooks = hooks;
  }

  async getNetwork(tenant: SettingsTenant): Promise<NetworkSettings> {
    const result = await this.store.getNetwork(tenant);
    return this.hooks ? this.hooks.applyFilters('core.settings.network.get', result, hookTenant(tenant)) : result;
  }

  async updateNetwork(tenant: SettingsTenant, input: UpdateNetworkSettingsInput): Promise<NetworkSettings> {
    const normalized = normalizeNetworkSettings(input);
    const result = await this.store.updateNetwork(tenant, normalized);
    await this.hooks?.doAction('core.settings.network.updated', hookTenant(tenant), normalized, result);
    return result;
  }

  async getSite(tenant: SettingsTenant): Promise<SiteSettings> {
    const [stored, activePluginKeys] = await Promise.all([this.store.getSite(tenant), this.activePluginKeys(tenant)]);
    const result = { ...stored, presentation: { ...stored.presentation, active_plugin_keys: [...activePluginKeys] } };
    return this.hooks ? this.hooks.applyFilters('core.settings.site.get', result, hookTenant(tenant)) : result;
  }

  async updateSite(tenant: SettingsTenant, input: UpdateSiteSettingsInput): Promise<SiteSettings> {
    const normalized = normalizeSiteSettings(input);
    const stored = await this.store.updateSite(tenant, normalized);
    const result = { ...stored, presentation: { ...stored.presentation, active_plugin_keys: [...await this.activePluginKeys(tenant)] } };
    await this.hooks?.doAction('core.settings.site.updated', hookTenant(tenant), normalized, result);
    return result;
  }

  async getPresentation(tenant: SettingsTenant): Promise<SitePresentation> {
    const [presentation, activePluginKeys] = await Promise.all([
      this.store.getPresentation(tenant),
      this.activePluginKeys(tenant),
    ]);
    return { ...presentation, active_plugin_keys: [...activePluginKeys] };
  }

  private activePluginKeys(tenant: SettingsTenant): Promise<readonly string[]> {
    return this.pluginActivation.enabledKeys({ scopeType: 'site', networkId: tenant.network_id, siteId: tenant.site_id });
  }

  async getPermalinks(tenant: SettingsTenant): Promise<SitePermalinkSettings> {
    const result = await this.store.getPermalinks(tenant);
    return this.hooks ? this.hooks.applyFilters('core.settings.permalinks.get', result, hookTenant(tenant)) : result;
  }

  async updatePermalinks(tenant: SettingsTenant, input: UpdateSitePermalinkSettingsInput): Promise<SitePermalinkSettings> {
    const result = await this.store.updatePermalinks(tenant, input);
    await this.hooks?.doAction('core.settings.permalinks.updated', hookTenant(tenant), input, result);
    return result;
  }
}

function hookTenant(tenant: SettingsTenant): Omit<SettingsTenant, 'request_context'> {
  const scope = { ...tenant };
  delete scope.request_context;
  return scope;
}
