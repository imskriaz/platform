import type {
  NetworkSettings,
  SiteSettings,
  UpdateNetworkSettingsInput,
  UpdateSiteSettingsInput,
  SitePermalinkSettings,
  UpdateSitePermalinkSettingsInput,
  SitePresentation,
  UpdateSitePresentation,
  SiteBehaviorSettings,
  UpdateSiteBehaviorSettings,
} from '@platform/api-client';
import type { SiteDesignSystem, SiteDesignSystemInput, SiteDesignSystemSources } from './design-system.ts';

export type {
  NetworkSettings,
  SiteSettings,
  UpdateNetworkSettingsInput,
  UpdateSiteSettingsInput,
  SitePermalinkSettings,
  UpdateSitePermalinkSettingsInput,
  SitePresentation,
  UpdateSitePresentation,
  SiteBehaviorSettings,
  UpdateSiteBehaviorSettings,
  SiteDesignSystem,
  SiteDesignSystemInput,
  SiteDesignSystemSources,
};

export type SettingsStore = {
  getNetwork(tenant: SettingsTenant): Promise<NetworkSettings>;
  updateNetwork(tenant: SettingsTenant, input: UpdateNetworkSettingsInput): Promise<NetworkSettings>;
  getSite(tenant: SettingsTenant): Promise<SiteSettings>;
  updateSite(tenant: SettingsTenant, input: UpdateSiteSettingsInput): Promise<SiteSettings>;
  getPresentation(tenant: SettingsTenant): Promise<SitePresentation>;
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
