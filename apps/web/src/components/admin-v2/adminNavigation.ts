export type AdminArea = 'site' | 'network' | 'platform';

export type SiteAdminDestination =
  | 'dashboard'
  | 'posts'
  | 'pages'
  | 'media'
  | 'modules'
  | 'roles'
  | 'settings';

export type NetworkAdminDestination =
  | 'dashboard'
  | 'sites'
  | 'modules'
  | 'users'
  | 'roles'
  | 'settings';

export type PlatformAdminDestination =
  | 'dashboard'
  | 'networks'
  | 'users'
  | 'packages'
  | 'modules'
  | 'roles'
  | 'database'
  | 'settings';

export type AdminDestination = SiteAdminDestination | NetworkAdminDestination | PlatformAdminDestination;

export type AdminNavigationItem = {
  destination: AdminDestination;
  label: string;
  href: string;
  icon: 'dashboard' | 'posts' | 'pages' | 'media' | 'users' | 'packages' | 'modules' | 'settings' | 'networks' | 'sites' | 'roles' | 'database';
  section?: string;
};

export const siteAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin', icon: 'dashboard' },
  { destination: 'posts', label: 'Posts', href: '/admin/posts', icon: 'posts', section: 'Content' },
  { destination: 'pages', label: 'Pages', href: '/admin/pages', icon: 'pages' },
  { destination: 'media', label: 'Media', href: '/admin/media', icon: 'media' },
  { destination: 'modules', label: 'Modules', href: '/admin/modules', icon: 'modules', section: 'Site tools' },
  { destination: 'roles', label: 'Roles', href: '/admin/roles', icon: 'roles' },
  { destination: 'settings', label: 'Settings', href: '/admin/settings', icon: 'settings' },
];

export const networkAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/network', icon: 'dashboard' },
  { destination: 'sites', label: 'Sites', href: '/admin/network/sites', icon: 'sites', section: 'Network' },
  { destination: 'modules', label: 'Modules', href: '/admin/network/modules', icon: 'modules' },
  { destination: 'users', label: 'Users', href: '/admin/network/users', icon: 'users', section: 'People' },
  { destination: 'roles', label: 'Roles', href: '/admin/network/roles', icon: 'roles' },
  { destination: 'settings', label: 'Settings', href: '/admin/network/settings', icon: 'settings', section: 'Tools' },
];

export const platformAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/platform', icon: 'dashboard' },
  { destination: 'networks', label: 'Networks', href: '/admin/platform/networks', icon: 'networks', section: 'Platform' },
  { destination: 'users', label: 'Users', href: '/admin/platform/users', icon: 'users' },
  { destination: 'packages', label: 'Packages', href: '/admin/platform/packages', icon: 'packages' },
  { destination: 'modules', label: 'Modules', href: '/admin/platform/modules', icon: 'modules', section: 'Configuration' },
  { destination: 'roles', label: 'Roles', href: '/admin/platform/roles', icon: 'roles' },
  { destination: 'database', label: 'Database', href: '/admin/platform/database', icon: 'database', section: 'Tools' },
  { destination: 'settings', label: 'Settings', href: '/admin/platform/settings', icon: 'settings' },
];

export function adminPath(area: AdminArea, destination: AdminDestination): string {
  if (area === 'site') {
    return destination === 'dashboard' ? '/admin' : `/admin/${destination}`;
  }
  if (area === 'network') {
    return destination === 'dashboard' ? '/admin/network' : `/admin/network/${destination}`;
  }
  return destination === 'dashboard' ? '/admin/platform' : `/admin/platform/${destination}`;
}
