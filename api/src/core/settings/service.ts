import type { SettingsStore, NetworkSettings, SiteSettings, SitePermalinkSettings, SettingsTenant, UpdateNetworkSettingsInput, UpdateSitePermalinkSettingsInput, UpdateSiteSettingsInput } from './types.ts';
import { normalizeNetworkSettings, normalizeSiteSettings } from './validation.ts';

export class SettingsService {
  private readonly store: SettingsStore;

  constructor(store: SettingsStore) {
    this.store = store;
  }

  getNetwork(tenant: SettingsTenant): Promise<NetworkSettings> {
    return this.store.getNetwork(tenant);
  }

  updateNetwork(tenant: SettingsTenant, input: UpdateNetworkSettingsInput): Promise<NetworkSettings> {
    return this.store.updateNetwork(tenant, normalizeNetworkSettings(input));
  }

  getSite(tenant: SettingsTenant): Promise<SiteSettings> {
    return this.store.getSite(tenant);
  }

  updateSite(tenant: SettingsTenant, input: UpdateSiteSettingsInput): Promise<SiteSettings> {
    return this.store.updateSite(tenant, normalizeSiteSettings(input));
  }

  getPermalinks(tenant: SettingsTenant): Promise<SitePermalinkSettings> {
    return this.store.getPermalinks(tenant);
  }

  updatePermalinks(tenant: SettingsTenant, input: UpdateSitePermalinkSettingsInput): Promise<SitePermalinkSettings> {
    return this.store.updatePermalinks(tenant, input);
  }
}
