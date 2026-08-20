import type {
  NetworkSettings,
  SiteSettings,
  UpdateNetworkSettingsInput,
  UpdateSiteSettingsInput,
  SitePermalinkSettings,
  UpdateSitePermalinkSettingsInput,
} from '@alumnicommons/api-client';

export type {
  NetworkSettings,
  SiteSettings,
  UpdateNetworkSettingsInput,
  UpdateSiteSettingsInput,
  SitePermalinkSettings,
  UpdateSitePermalinkSettingsInput,
};

export type SettingsStore = {
  getNetwork(tenant: SettingsTenant): Promise<NetworkSettings>;
  updateNetwork(tenant: SettingsTenant, input: UpdateNetworkSettingsInput): Promise<NetworkSettings>;
  getSite(tenant: SettingsTenant): Promise<SiteSettings>;
  updateSite(tenant: SettingsTenant, input: UpdateSiteSettingsInput): Promise<SiteSettings>;
  getPermalinks(tenant: SettingsTenant): Promise<SitePermalinkSettings>;
  updatePermalinks(tenant: SettingsTenant, input: UpdateSitePermalinkSettingsInput): Promise<SitePermalinkSettings>;
};

export type SettingsTenant = {
  network_id: string;
  site_id: string;
  /** Server-derived authority facts used to establish PostgreSQL RLS context. */
  platform_admin?: boolean;
  network_admin?: boolean;
  site_admin?: boolean;
};
