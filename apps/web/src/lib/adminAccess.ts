import type { AdminContext } from '@alumnicommons/api-client';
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

export function canAccessAdminArea(context: AdminContext, area: AdminArea): boolean {
  if (area === 'platform') {
    return context.platform_admin && context.platform_site;
  }
  return context.platform_admin || context.network_admin;
}

export function isAdminContext(value: unknown): value is AdminContext {
  if (!value || typeof value !== 'object') return false;
  const context = value as Record<string, unknown>;
  const user = context.user;
  return (
    typeof context.network_id === 'string'
    && typeof context.site_id === 'string'
    && typeof context.platform_admin === 'boolean'
    && typeof context.network_admin === 'boolean'
    && typeof context.platform_site === 'boolean'
    && Boolean(user)
    && typeof user === 'object'
    && typeof (user as Record<string, unknown>).id === 'string'
    && typeof (user as Record<string, unknown>).email === 'string'
    && typeof (user as Record<string, unknown>).display_name === 'string'
  );
}

export function parseAdminContext(value: string | null): AdminContext | undefined {
  if (!value) return undefined;
  try {
    const parsed: unknown = JSON.parse(decodeURIComponent(value));
    return isAdminContext(parsed) ? parsed : undefined;
  } catch {
    return undefined;
  }
}
