import type { ApiInfo } from '@platform/api-client';
import type { TenantContext } from './resolver.ts';
import { builtInThemeRegistry } from '../themes/registry.ts';

export function tenantInformation(tenant: TenantContext): ApiInfo {
  if (!tenant.design_system) throw new Error('The Site design system was not resolved.');
  return {
    network_id: tenant.network_id,
    network_name: tenant.network_name,
    site_id: tenant.site_id,
    site_name: tenant.site_name,
    site_icon_url: tenant.site_icon_url,
    url: tenant.url,
    route_url: `${tenant.origin}${tenant.path_prefix === '/' ? '' : tenant.path_prefix}`,
    address_type: tenant.address_type ?? 'primary',
    scope: tenant.scope,
    status: tenant.status,
    theme_key: tenant.theme_key ?? builtInThemeRegistry().defaultTheme().key,
    primary_locale: tenant.primary_locale ?? 'en',
    browser_locale_fallback: tenant.browser_locale_fallback === true,
    search_engine_visibility: tenant.search_engine_visibility !== false,
    design_system: tenant.design_system,
  };
}
