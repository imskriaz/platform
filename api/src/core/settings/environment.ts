import type { AdminEnvironment, AuthUser } from '@platform/api-client';
import type { TenantContext } from '../tenancy/resolver.ts';
import { tenancyConfiguration } from '../tenancy/configuration.ts';

export type AdminEnvironmentInput = {
  tenant: TenantContext;
  user: AuthUser;
  platformUrl: string | null;
  siteAdmin: boolean;
};

export function isPlatformSite(tenant: TenantContext, platformUrl: string | null): boolean {
  return tenant.platform_site === true || (platformUrl !== null && (tenant.origin === platformUrl || tenant.url === platformUrl));
}

export function adminEnvironment(input: AdminEnvironmentInput): AdminEnvironment {
  const { tenant, user } = input;
  const networkAdmin = user.network_role === 'network_admin';
  return {
    user,
    network_id: tenant.network_id,
    network_name: tenant.network_name,
    site_id: tenant.site_id,
    site_name: tenant.site_name,
    site_url: tenant.url,
    site_icon_url: tenant.site_icon_url,
    platform_url: input.platformUrl,
    platform_admin: user.platform_admin,
    network_admin: networkAdmin,
    site_admin: input.siteAdmin,
    platform_site: isPlatformSite(tenant, input.platformUrl),
    multisite: tenancyConfiguration().multisite,
  };
}
