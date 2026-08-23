import { siteExtensionRegistry } from '../../extensions/registry.ts';

export type AdminArea = 'site' | 'network' | 'platform';

export type SiteAdminDestination =
  | 'dashboard'
  | 'posts'
  | 'pages'
  | 'forms'
  | 'media'
  | 'users'
  | 'customiser'
  | 'packages'
  | 'roles'
  | 'settings';

export type NetworkAdminDestination =
  | 'dashboard'
  | 'sites'
  | 'packages'
  | 'users'
  | 'roles'
  | 'settings';

export type PlatformAdminDestination =
  | 'dashboard'
  | 'networks'
  | 'users'
  | 'packages'
  | 'roles'
  | 'database'
  | 'settings';

export type AdminDestination = SiteAdminDestination | NetworkAdminDestination | PlatformAdminDestination;

export type AdminNavigationItem = {
  destination: AdminDestination;
  label: string;
  href: string;
  icon: 'dashboard' | 'posts' | 'pages' | 'forms' | 'media' | 'users' | 'customiser' | 'packages' | 'settings' | 'networks' | 'sites' | 'roles' | 'database';
  section?: string;
  submenu?: ReadonlyArray<{ destination?: AdminDestination; label: string; href: string }>;
};


export function navigationItemIsActive(
  item: AdminNavigationItem,
  destination: AdminDestination,
): boolean {
  return item.destination === destination
    || item.submenu?.some((child) => child.destination === destination) === true;
}

export function navigationDestinationLabel(
  navigation: ReadonlyArray<AdminNavigationItem>,
  destination: AdminDestination,
): string | undefined {
  for (const item of navigation) {
    if (item.destination === destination) {
      return item.label;
    }
    const child = item.submenu?.find((candidate) => candidate.destination === destination);
    if (child) {
      return child.label;
    }
  }
  return undefined;
}

const siteAdminCoreNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin', icon: 'dashboard' },
  {
    destination: 'posts',
    label: 'Posts',
    href: '/admin/posts',
    icon: 'posts',
    section: 'Content',
    submenu: [
      { label: 'Add New', href: '/admin/posts/new' },
      { label: 'Categories', href: '/admin/posts/categories' },
      { label: 'Tags', href: '/admin/posts/tags' },
    ],
  },
  { destination: 'pages', label: 'Pages', href: '/admin/pages', icon: 'pages' },
  { destination: 'media', label: 'Media', href: '/admin/media', icon: 'media' },
  { destination: 'users', label: 'Users', href: '/admin/users', icon: 'users', section: 'People' },
  {
    destination: 'settings',
    label: 'Settings',
    href: '/admin/settings',
    icon: 'settings',
    submenu: [
      { label: 'General', href: '/admin/settings' },
      { destination: 'customiser', label: 'Customiser', href: '/admin/customiser' },
      { destination: 'roles', label: 'Roles', href: '/admin/roles' },
      { destination: 'packages', label: 'Packages', href: '/admin/packages' },
      { label: 'Permalinks', href: '/admin/settings/permalinks' },
    ],
  },
];

export const siteAdminNavigation: AdminNavigationItem[] = withExtensionMenus(siteAdminCoreNavigation, 'site');

export const networkAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/network', icon: 'dashboard' },
  { destination: 'sites', label: 'Sites', href: '/admin/network/sites', icon: 'sites', section: 'Network' },
  { destination: 'packages', label: 'Packages', href: '/admin/network/packages', icon: 'packages' },
  { destination: 'users', label: 'Users', href: '/admin/network/users', icon: 'users', section: 'People' },
  { destination: 'roles', label: 'Roles', href: '/admin/network/roles', icon: 'roles' },
  {
    destination: 'settings',
    label: 'Settings',
    href: '/admin/network/settings',
    icon: 'settings',
    section: 'Tools',
    submenu: [
      { label: 'General', href: '/admin/network/settings' },
      { label: 'Profile fields', href: '/admin/network/settings/profile-fields' },
    ],
  },
];

export const platformAdminNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/platform', icon: 'dashboard' },
  { destination: 'networks', label: 'Networks', href: '/admin/platform/networks', icon: 'networks', section: 'Platform', submenu: [{ label: 'Add Network', href: '/admin/platform/networks?action=add' }] },
  { destination: 'users', label: 'Users', href: '/admin/platform/users', icon: 'users' },
  { destination: 'packages', label: 'Packages', href: '/admin/platform/packages', icon: 'packages' },
  { destination: 'roles', label: 'Roles', href: '/admin/platform/roles', icon: 'roles' },
  { destination: 'database', label: 'Database', href: '/admin/platform/database', icon: 'database', section: 'Tools' },
  {
    destination: 'settings',
    label: 'Settings',
    href: '/admin/platform/settings',
    icon: 'settings',
    submenu: [
      { label: 'General', href: '/admin/platform/settings' },
      { label: 'Profile fields', href: '/admin/platform/settings/profile-fields' },
    ],
  },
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

function withExtensionMenus(navigation: AdminNavigationItem[], area: 'site' | 'network' | 'platform'): AdminNavigationItem[] {
  const contributions = siteExtensionRegistry.adminMenus(area);
  const extensions: AdminNavigationItem[] = contributions.flatMap((contribution): AdminNavigationItem[] => {
    if (contribution.parentKey) return [];
    if (!contribution.destination || !isAdminDestination(contribution.destination)) return [];
    return [{
      destination: contribution.destination,
      label: contribution.menuTitle,
      href: contribution.href,
      icon: isAdminIcon(contribution.icon) ? contribution.icon : 'settings',
      section: area === 'site' ? 'Content' : undefined,
    } satisfies AdminNavigationItem];
  });
  const corePositions: Partial<Record<AdminDestination, number>> = {
    dashboard: 0,
    posts: 10,
    pages: 20,
    forms: 30,
    media: 40,
    users: 50,
    settings: 60,
  };
  const withSubmenus: AdminNavigationItem[] = [...navigation, ...extensions].map((item): AdminNavigationItem => {
    const children = contributions
      .filter((contribution) => contribution.parentKey === item.destination)
      .filter((contribution) => contribution.destination && isAdminDestination(contribution.destination))
      .map((contribution) => ({
        destination: contribution.destination as AdminDestination,
        label: contribution.menuTitle,
        href: contribution.href,
      }));
    return children.length === 0 ? item : { ...item, submenu: [...(item.submenu ?? []), ...children] };
  });
  return withSubmenus.sort((left, right) =>
    (corePositions[left.destination] ?? 100) - (corePositions[right.destination] ?? 100));
}

function isAdminDestination(value: string): value is AdminDestination {
  return ['dashboard', 'posts', 'pages', 'forms', 'media', 'users', 'customiser', 'packages', 'roles', 'settings', 'networks', 'sites', 'database'].includes(value);
}

function isAdminIcon(value: string | undefined): value is AdminNavigationItem['icon'] {
  return value === 'dashboard' || value === 'posts' || value === 'pages' || value === 'forms' || value === 'media' || value === 'users' || value === 'customiser' || value === 'packages' || value === 'settings' || value === 'networks' || value === 'sites' || value === 'roles' || value === 'database';
}
