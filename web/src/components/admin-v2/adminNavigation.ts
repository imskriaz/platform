import { siteExtensionRegistry } from '../../extensions/registry.ts';
import type { PostTypeDefinition } from '@alumnicommons/api-client';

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

export type AdminDestination = SiteAdminDestination | NetworkAdminDestination | PlatformAdminDestination | (string & {});

export type AdminNavigationItem = {
  destination: AdminDestination;
  postType?: string;
  label: string;
  href: string;
  icon: 'dashboard' | 'posts' | 'pages' | 'forms' | 'media' | 'users' | 'customiser' | 'packages' | 'settings' | 'networks' | 'sites' | 'roles' | 'database';
  section?: string;
  submenu?: ReadonlyArray<{ destination?: AdminDestination; postType?: string; label: string; href: string }>;
};

export function createSiteAdminNavigation(postTypes: readonly PostTypeDefinition[] = []): AdminNavigationItem[] {
  return withPostTypeMenus(withExtensionMenus(siteAdminCoreNavigation, 'site'), postTypes);
}


export function navigationItemIsActive(
  item: AdminNavigationItem,
  destination: AdminDestination,
  postType?: string,
): boolean {
  return (item.postType !== undefined && item.postType === postType)
    || (item.postType === undefined && item.destination === destination)
    || item.submenu?.some((child) => (child.postType !== undefined && child.postType === postType)
      || (child.postType === undefined && child.destination === destination)) === true;
}

export function navigationDestinationLabel(
  navigation: ReadonlyArray<AdminNavigationItem>,
  destination: AdminDestination,
  postType?: string,
): string | undefined {
  if (postType !== undefined) {
    const postTypeItem = navigation.find((item) => item.postType === postType);
    if (postTypeItem) return postTypeItem.label;
  }
  for (const item of navigation) {
    if (item.destination === destination) {
      return item.label;
    }
    const child = item.submenu?.find((candidate) =>
      (postType !== undefined && candidate.postType === postType)
      || (postType === undefined && candidate.destination === destination));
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

export const siteAdminNavigation: AdminNavigationItem[] = createSiteAdminNavigation();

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
    if (contribution.parent_slug) return [];
    return [{
      destination: contribution.menu_slug,
      label: contribution.menu_title,
      href: contribution.href,
      icon: adminMenuIcon(contribution.icon_url),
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
      .filter((contribution) => contribution.parent_slug === item.destination)
      .map((contribution) => ({
        destination: contribution.menu_slug as AdminDestination,
        label: contribution.menu_title,
        href: contribution.href,
      }));
    return children.length === 0 ? item : { ...item, submenu: [...(item.submenu ?? []), ...children] };
  });
  return withSubmenus.sort((left, right) =>
    (corePositions[left.destination] ?? 100) - (corePositions[right.destination] ?? 100));
}

function withPostTypeMenus(navigation: AdminNavigationItem[], postTypes: readonly PostTypeDefinition[]): AdminNavigationItem[] {
  const existing = new Set(['post', 'page']);
  const topLevel: AdminNavigationItem[] = [];
  const submenu = new Map<string, Array<{ destination?: AdminDestination; postType?: string; label: string; href: string }>>();
  for (const definition of postTypes) {
    if (existing.has(definition.key) || definition.show_ui === false || definition.show_in_menu === false) continue;
    const href = `/admin/posts?post_type=${encodeURIComponent(definition.key)}`;
    const item = { label: definition.labels.name, href };
    if (typeof definition.show_in_menu === 'string') {
      const parent = parentDestination(definition.show_in_menu);
      if (parent) {
        const children = submenu.get(parent) ?? [];
        children.push({ destination: definition.key as AdminDestination, postType: definition.key, ...item });
        submenu.set(parent, children);
      }
      continue;
    }
    topLevel.push({
      destination: definition.key as AdminDestination,
      postType: definition.key,
      label: definition.labels.name,
      href,
      icon: postTypeIcon(definition.menu_icon),
      section: 'Content',
      submenu: [
        { label: definition.labels.add_new_item || `Add ${definition.labels.singular_name}`, href: `/admin/posts/new?post_type=${encodeURIComponent(definition.key)}` },
      ],
    });
  }
  const result = [...navigation, ...topLevel].map((item) => {
    const children = submenu.get(item.destination);
    return children?.length ? { ...item, submenu: [...(item.submenu ?? []), ...children] } : item;
  });
  return result.sort((left, right) => menuPosition(left, postTypes) - menuPosition(right, postTypes));
}

function parentDestination(value: string): AdminDestination | undefined {
  if (value === 'edit.php?post_type=post' || value === 'post') return 'posts';
  if (value === 'edit.php?post_type=page' || value === 'page') return 'pages';
  if (value === 'posts') return 'posts';
  if (value === 'pages') return 'pages';
  return undefined;
}

function postTypeIcon(value: string | null | undefined): AdminNavigationItem['icon'] {
  if (value === 'dashicons-admin-page') return 'pages';
  if (value === 'dashicons-admin-post') return 'posts';
  if (value === 'dashicons-forms') return 'forms';
  return 'posts';
}

function menuPosition(item: AdminNavigationItem, postTypes: readonly PostTypeDefinition[]): number {
  const definition = item.postType === undefined
    ? undefined
    : postTypes.find((candidate) => candidate.key === item.postType);
  const defaults: Partial<Record<AdminDestination, number>> = { dashboard: 0, posts: 10, pages: 20, forms: 30, media: 40, users: 50, settings: 60 };
  return definition?.menu_position ?? (defaults[item.destination] ?? 100);
}

function adminMenuIcon(value: string | undefined): AdminNavigationItem['icon'] {
  if (value === 'forms' || value === 'dashicons-forms') return 'forms';
  if (value === 'posts' || value === 'dashicons-admin-post') return 'posts';
  if (value === 'pages' || value === 'dashicons-admin-page') return 'pages';
  if (value === 'users' || value === 'dashicons-admin-users') return 'users';
  if (value === 'settings' || value === 'dashicons-admin-generic') return 'settings';
  return 'settings';
}
