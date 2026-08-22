import type { ApiInfo } from '@alumnicommons/api-client';
import { DEFAULT_THEME_KEY } from '@alumnicommons/theme-alumnicommons/manifest';
import type { TenantContext } from './resolver.ts';

export function tenantInformation(tenant: TenantContext): ApiInfo {
  return {
    network_id: tenant.network_id,
    network_name: tenant.network_name,
    site_id: tenant.site_id,
    site_name: tenant.site_name,
    site_icon_url: tenant.site_icon_url,
    url: tenant.url,
    scope: tenant.scope,
    surface: tenant.surface,
    access_mode: tenant.access_mode,
    theme_key: tenant.theme_key ?? DEFAULT_THEME_KEY,
  };
}
