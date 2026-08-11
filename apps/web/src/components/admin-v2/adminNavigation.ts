export type AdminArea = 'site' | 'network';

export type SiteAdminDestination =
  | 'dashboard'
  | 'posts'
  | 'pages'
  | 'media'
  | 'users'
  | 'modules'
  | 'settings';

export type NetworkAdminDestination =
  | 'dashboard'
  | 'networks'
  | 'sites'
  | 'modules'
  | 'users'
  | 'membership'
  | 'roles'
  | 'database'
  | 'settings';

export type AdminDestination = SiteAdminDestination | NetworkAdminDestination;

export type AdminNavigationItem = {
  destination: AdminDestination;
  label: string;
  href: string;
  icon: 'dashboard' | 'posts' | 'pages' | 'media' | 'users' | 'modules' | 'settings' | 'networks' | 'sites' | 'membership' | 'roles' | 'database';
  section?: string;
};

export const siteAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin', icon: 'dashboard' },
  { destination: 'posts', label: 'Posts', href: '/admin/posts', icon: 'posts', section: 'Content' },
  { destination: 'pages', label: 'Pages', href: '/admin/pages', icon: 'pages' },
  { destination: 'media', label: 'Media', href: '/admin/media', icon: 'media' },
  { destination: 'users', label: 'Users', href: '/admin/users', icon: 'users', section: 'People' },
  { destination: 'modules', label: 'Modules', href: '/admin/modules', icon: 'modules', section: 'Site tools' },
  { destination: 'settings', label: 'Settings', href: '/admin/settings', icon: 'settings' },
];

export const networkAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/network', icon: 'dashboard' },
  { destination: 'networks', label: 'Networks', href: '/admin/network/networks', icon: 'networks', section: 'Network' },
  { destination: 'sites', label: 'Sites', href: '/admin/network/sites', icon: 'sites' },
  { destination: 'modules', label: 'Modules', href: '/admin/network/modules', icon: 'modules' },
  { destination: 'users', label: 'Users', href: '/admin/network/users', icon: 'users', section: 'People' },
  { destination: 'membership', label: 'Membership', href: '/admin/network/membership', icon: 'membership' },
  { destination: 'roles', label: 'Roles', href: '/admin/network/roles', icon: 'roles' },
  { destination: 'database', label: 'Database', href: '/admin/network/database', icon: 'database', section: 'Tools' },
  { destination: 'settings', label: 'Settings', href: '/admin/network/settings', icon: 'settings' },
];

export function adminPath(area: AdminArea, destination: AdminDestination): string {
  if (area === 'site') {
    return destination === 'dashboard' ? '/admin' : `/admin/${destination}`;
  }
  return destination === 'dashboard' ? '/admin/network' : `/admin/network/${destination}`;
}
