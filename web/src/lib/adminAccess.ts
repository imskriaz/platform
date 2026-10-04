import type { AdminEnvironment } from '@platform/api-client';
import type { AdminArea } from '@/components/admin-v2/adminNavigation';

export function isAdminPath(pathname: string): boolean {
  return pathname === '/admin' || pathname.startsWith('/admin/');
}

export function adminAreaFromPath(pathname: string): AdminArea {
  if (pathname === '/admin/platform' || pathname.startsWith('/admin/platform/')) {
    return 'platform';
  }
  if (pathname === '/admin/network' || pathname.startsWith('/admin/network/')) {
    return 'network';
  }
  return 'site';
}

export function canAccessAdminArea(environment: AdminEnvironment, area: AdminArea): boolean {
  if (area === 'network' && !environment.multisite) return false;
  if (area === 'platform') {
    return environment.platform_admin && environment.platform_site;
  }
	if (area === 'network') return environment.platform_admin || environment.network_admin;
	return environment.platform_admin || environment.network_admin || environment.site_admin;
}

export function isAdminEnvironment(value: unknown): value is AdminEnvironment {
  if (!value || typeof value !== 'object') return false;
  const environment = value as Record<string, unknown>;
  const user = environment.user;
  return (
    typeof environment.network_id === 'string'
    && typeof environment.network_name === 'string'
    && typeof environment.site_id === 'string'
    && typeof environment.site_name === 'string'
    && typeof environment.site_url === 'string'
    && (typeof environment.site_icon_url === 'string' || environment.site_icon_url === null)
    && (typeof environment.platform_url === 'string' || environment.platform_url === null)
    && typeof environment.platform_admin === 'boolean'
    && typeof environment.network_admin === 'boolean'
		&& typeof environment.site_admin === 'boolean'
    && typeof environment.platform_site === 'boolean'
    && typeof environment.multisite === 'boolean'
    && Boolean(user)
    && typeof user === 'object'
    && typeof (user as Record<string, unknown>).id === 'string'
    && typeof (user as Record<string, unknown>).email === 'string'
    && typeof (user as Record<string, unknown>).display_name === 'string'
  );
}

export function parseAdminEnvironment(value: string | null): AdminEnvironment | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(value));
    return isAdminEnvironment(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}
