import type { SettingsStore, NetworkSettings, SiteSettings, SitePermalinkSettings, SitePresentation, SettingsTenant, UpdateNetworkSettingsInput, UpdateSitePermalinkSettingsInput, UpdateSiteSettingsInput } from './types.ts';
import { normalizeNetworkSettings, normalizeSiteSettings } from './validation.ts';
import type { CoreHooks } from '../extensions/core-hooks.ts';

export class SettingsService {
  private readonly store: SettingsStore;
  private readonly hooks?: CoreHooks;

  constructor(store: SettingsStore, hooks?: CoreHooks) {
    this.store = store;
    this.hooks = hooks;
  }

  async getNetwork(tenant: SettingsTenant): Promise<NetworkSettings> {
    const result = await this.store.getNetwork(tenant);
    return this.hooks ? this.hooks.applyFilters('core.settings.network.get', result, tenant) : result;
  }

  async updateNetwork(tenant: SettingsTenant, input: UpdateNetworkSettingsInput): Promise<NetworkSettings> {
    const normalized = normalizeNetworkSettings(input);
    const result = await this.store.updateNetwork(tenant, normalized);
    await this.hooks?.doAction('core.settings.network.updated', tenant, normalized, result);
    return result;
  }

  async getSite(tenant: SettingsTenant): Promise<SiteSettings> {
    const result = await this.store.getSite(tenant);
    return this.hooks ? this.hooks.applyFilters('core.settings.site.get', result, tenant) : result;
  }

  async updateSite(tenant: SettingsTenant, input: UpdateSiteSettingsInput): Promise<SiteSettings> {
    const normalized = normalizeSiteSettings(input);
    const result = await this.store.updateSite(tenant, normalized);
    await this.hooks?.doAction('core.settings.site.updated', tenant, normalized, result);
    return result;
  }

  async getPresentation(tenant: SettingsTenant): Promise<SitePresentation> {
    return this.store.getPresentation(tenant);
  }

  async getPermalinks(tenant: SettingsTenant): Promise<SitePermalinkSettings> {
    const result = await this.store.getPermalinks(tenant);
    return this.hooks ? this.hooks.applyFilters('core.settings.permalinks.get', result, tenant) : result;
  }

  async updatePermalinks(tenant: SettingsTenant, input: UpdateSitePermalinkSettingsInput): Promise<SitePermalinkSettings> {
    const result = await this.store.updatePermalinks(tenant, input);
    await this.hooks?.doAction('core.settings.permalinks.updated', tenant, input, result);
    return result;
  }
}
