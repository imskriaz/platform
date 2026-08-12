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
  submenu?: ReadonlyArray<{ label: string; href: string }>;
};

export const siteAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin', icon: 'dashboard' },
  { destination: 'posts', label: 'Posts', href: '/admin/posts', icon: 'posts', section: 'Content', submenu: [{ label: 'All Posts', href: '/admin/posts' }] },
  { destination: 'pages', label: 'Pages', href: '/admin/pages', icon: 'pages', submenu: [{ label: 'All Pages', href: '/admin/pages' }] },
  { destination: 'media', label: 'Media', href: '/admin/media', icon: 'media', submenu: [{ label: 'Library', href: '/admin/media' }] },
  { destination: 'modules', label: 'Modules', href: '/admin/modules', icon: 'modules', section: 'Site tools', submenu: [{ label: 'Installed Modules', href: '/admin/modules' }] },
  { destination: 'roles', label: 'Roles', href: '/admin/roles', icon: 'roles', submenu: [{ label: 'All Roles', href: '/admin/roles' }] },
  { destination: 'settings', label: 'Settings', href: '/admin/settings', icon: 'settings', submenu: [{ label: 'General', href: '/admin/settings' }] },
];

export const networkAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/network', icon: 'dashboard' },
  { destination: 'sites', label: 'Sites', href: '/admin/network/sites', icon: 'sites', section: 'Network', submenu: [{ label: 'All Sites', href: '/admin/network/sites' }] },
  { destination: 'modules', label: 'Modules', href: '/admin/network/modules', icon: 'modules', submenu: [{ label: 'Network Modules', href: '/admin/network/modules' }] },
  { destination: 'users', label: 'Users', href: '/admin/network/users', icon: 'users', section: 'People', submenu: [{ label: 'All Users', href: '/admin/network/users' }] },
  { destination: 'roles', label: 'Roles', href: '/admin/network/roles', icon: 'roles', submenu: [{ label: 'All Roles', href: '/admin/network/roles' }] },
  { destination: 'settings', label: 'Settings', href: '/admin/network/settings', icon: 'settings', section: 'Tools', submenu: [{ label: 'General', href: '/admin/network/settings' }] },
];

export const platformAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/platform', icon: 'dashboard' },
  { destination: 'networks', label: 'Networks', href: '/admin/platform/networks', icon: 'networks', section: 'Platform', submenu: [{ label: 'All Networks', href: '/admin/platform/networks' }, { label: 'Add Network', href: '/admin/platform/networks?action=add' }] },
  { destination: 'users', label: 'Users', href: '/admin/platform/users', icon: 'users', submenu: [{ label: 'All Users', href: '/admin/platform/users' }] },
  { destination: 'packages', label: 'Packages', href: '/admin/platform/packages', icon: 'packages', submenu: [{ label: 'All Packages', href: '/admin/platform/packages' }] },
  { destination: 'modules', label: 'Modules', href: '/admin/platform/modules', icon: 'modules', section: 'Configuration', submenu: [{ label: 'Default Modules', href: '/admin/platform/modules' }] },
  { destination: 'roles', label: 'Roles', href: '/admin/platform/roles', icon: 'roles', submenu: [{ label: 'Default Roles', href: '/admin/platform/roles' }] },
  { destination: 'database', label: 'Database', href: '/admin/platform/database', icon: 'database', section: 'Tools', submenu: [{ label: 'Database', href: '/admin/platform/database' }] },
  { destination: 'settings', label: 'Settings', href: '/admin/platform/settings', icon: 'settings', submenu: [{ label: 'General', href: '/admin/platform/settings' }] },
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
