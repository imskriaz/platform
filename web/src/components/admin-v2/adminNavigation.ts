import type { PluginApplicationDescriptor, PostTypeDefinition } from '@platform/api-client';
import { siteExtensionRegistry } from '../../extensions/registry.ts';

export type AdminArea = 'site' | 'network' | 'platform';

export type SiteAdminDestination =
  | 'dashboard'
  | 'posts'
  | 'pages'
  | 'comments'
  | 'forms'
  | 'media'
  | 'users'
  | 'customiser'
  | 'plugins'
  | 'themes'
  | 'languages'
  | 'roles'
  | 'post-types'
  | 'post-fields'
  | 'connections'
  | 'settings';

export type NetworkAdminDestination =
  | 'dashboard'
  | 'sites'
  | 'plugins'
  | 'themes'
  | 'languages'
  | 'users'
  | 'member-types'
  | 'profile-fields'
  | 'membership-plans'
  | 'memberships'
  | 'roles'
  | 'settings';

export type PlatformAdminDestination =
  | 'dashboard'
  | 'networks'
  | 'sites'
  | 'users'
  | 'member-types'
  | 'profile-fields'
  | 'network-subscriptions'
  | 'plugins'
  | 'themes'
  | 'languages'
  | 'roles'
  | 'tasks'
  | 'database'
  | 'settings';

export type AdminDestination = SiteAdminDestination | NetworkAdminDestination | PlatformAdminDestination | (string & {});
export type AdminFeaturePlugin = 'profile' | 'memberships';

export type AdminNavigationItem = {
  destination: AdminDestination;
  postType?: string;
  label: string;
  textDomain?: string;
  href: string;
  icon:
    | 'dashboard'
    | 'posts'
    | 'pages'
    | 'comments'
    | 'forms'
    | 'media'
    | 'users'
    | 'member-types'
    | 'memberships'
    | 'customiser'
    | 'plugins'
    | 'themes'
    | 'languages'
    | 'settings'
    | 'networks'
    | 'sites'
    | 'roles'
    | 'tasks'
    | 'database';
  section?: string;
  submenu?: ReadonlyArray<{
    destination?: AdminDestination;
    postType?: string;
    label: string;
    href: string;
  }>;
};

export type AdminNavigationGroup = {
  label?: string;
  items: AdminNavigationItem[];
};

export function createSiteAdminNavigation(
  postTypes: readonly PostTypeDefinition[] = [],
  enabledExtensionKeys?: readonly string[],
  installedApplications: readonly PluginApplicationDescriptor[] = [],
): AdminNavigationItem[] {
  return withPostTypeMenus(
    [
      ...withExtensionMenus(siteAdminCoreNavigation, 'site', enabledExtensionKeys),
      ...installedApplications.map((descriptor): AdminNavigationItem => ({
        destination: `extension:${descriptor.plugin_key}`,
        label: descriptor.application.label,
        textDomain: descriptor.text_domain,
        href: `/admin/extensions/${encodeURIComponent(descriptor.plugin_key)}`,
        icon: 'plugins',
        section: 'Extend',
      })),
    ],
    postTypes,
  );
}

export function createNetworkAdminNavigation(
  profileEnabled = false,
  membershipsEnabled = false,
  enabledExtensionKeys?: readonly string[],
): AdminNavigationItem[] {
  const navigation = withExtensionMenus(networkAdminCoreNavigation, 'network', enabledExtensionKeys);
  return navigation.filter((item) => (
    (profileEnabled || adminDestinationPlugin(item.destination) !== 'profile')
    && (membershipsEnabled || adminDestinationPlugin(item.destination) !== 'memberships')
  ));
}

export function createPlatformAdminNavigation(
  profileEnabled = false,
  enabledExtensionKeys?: readonly string[],
): AdminNavigationItem[] {
  const navigation = withExtensionMenus(platformAdminCoreNavigation, 'platform', enabledExtensionKeys);
  return navigation.filter((item) => (
    profileEnabled || adminDestinationPlugin(item.destination) !== 'profile'
  ));
}

export function adminDestinationPlugin(destination: AdminDestination): AdminFeaturePlugin | undefined {
  if (destination === 'member-types' || destination === 'profile-fields') return 'profile';
  if (destination === 'membership-plans' || destination === 'memberships') return 'memberships';
  return undefined;
}

export function groupAdminNavigation(navigation: ReadonlyArray<AdminNavigationItem>): AdminNavigationGroup[] {
  const groups: AdminNavigationGroup[] = [];
  const sectionIndexes = new Map<string, number>();

  for (const item of navigation) {
    if (!item.section) {
      groups.push({ items: [item] });
      continue;
    }

    const existingIndex = sectionIndexes.get(item.section);
    if (existingIndex !== undefined) {
      groups[existingIndex]?.items.push(item);
      continue;
    }

    sectionIndexes.set(item.section, groups.length);
    groups.push({ label: item.section, items: [item] });
  }

  return groups;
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
    if (item.destination === destination) return item.label;
    const child = item.submenu?.find((candidate) =>
      (postType !== undefined && candidate.postType === postType)
      || (postType === undefined && candidate.destination === destination));
    if (child) return child.label;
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
  {
    destination: 'pages',
    label: 'Pages',
    href: '/admin/pages',
    icon: 'pages',
    section: 'Content',
  },
  { destination: 'media', label: 'Media', href: '/admin/media', icon: 'media', section: 'Content' },
  { destination: 'comments', label: 'Comments', href: '/admin/comments', icon: 'comments', section: 'Content' },
  { destination: 'users', label: 'Users', href: '/admin/users', icon: 'users', section: 'People' },
  { destination: 'roles', label: 'Roles', href: '/admin/roles', icon: 'roles', section: 'People' },
  { destination: 'plugins', label: 'Plugins', href: '/admin/plugins', icon: 'plugins', section: 'Extend' },
  { destination: 'themes', label: 'Themes', href: '/admin/themes', icon: 'themes', section: 'Extend' },
  { destination: 'languages', label: 'Languages', href: '/admin/languages', icon: 'languages', section: 'Extend' },
  { destination: 'post-types', label: 'Post Types', href: '/admin/post-types', icon: 'posts', section: 'Site setup' },
  { destination: 'post-fields', label: 'Post Fields', href: '/admin/post-fields', icon: 'forms', section: 'Site setup' },
  { destination: 'connections', label: 'Connections', href: '/admin/connections', icon: 'settings', section: 'Site setup' },
  {
    destination: 'settings',
    label: 'Settings',
    href: '/admin/settings',
    icon: 'settings',
    section: 'Site setup',
    submenu: [
      { label: 'Writing', href: '/admin/settings/writing' },
      { label: 'Reading', href: '/admin/settings/reading' },
      { label: 'Discussion', href: '/admin/settings/discussion' },
      { label: 'Media', href: '/admin/settings/media' },
      { label: 'Privacy', href: '/admin/settings/privacy' },
      { label: 'Language', href: '/admin/settings/language' },
      { label: 'Permalinks', href: '/admin/settings/permalinks' },
    ],
  },
];

export const siteAdminNavigation: AdminNavigationItem[] = createSiteAdminNavigation();

const networkAdminCoreNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/network', icon: 'dashboard' },
  { destination: 'sites', label: 'Sites', href: '/admin/network/sites', icon: 'sites', section: 'Network' },
  { destination: 'plugins', label: 'Plugins', href: '/admin/network/plugins', icon: 'plugins', section: 'Extend' },
  { destination: 'themes', label: 'Themes', href: '/admin/network/themes', icon: 'themes', section: 'Extend' },
  { destination: 'languages', label: 'Languages', href: '/admin/network/languages', icon: 'languages', section: 'Extend' },
  {
    destination: 'users',
    label: 'Users',
    href: '/admin/network/users',
    icon: 'users',
    section: 'People',
  },
  { destination: 'roles', label: 'Roles', href: '/admin/network/roles', icon: 'roles', section: 'People' },
  { destination: 'member-types', label: 'Types', href: '/admin/network/member-types', icon: 'member-types', section: 'Profiles' },
  { destination: 'profile-fields', label: 'Fields', href: '/admin/network/profile-fields', icon: 'users', section: 'Profiles' },
  { destination: 'membership-plans', label: 'Plans', href: '/admin/network/membership-plans', icon: 'memberships', section: 'Membership' },
  { destination: 'memberships', label: 'Memberships', href: '/admin/network/memberships', icon: 'memberships', section: 'Membership' },
  {
    destination: 'settings',
    label: 'Settings',
    href: '/admin/network/settings',
    icon: 'settings',
    section: 'Operations',
    submenu: [{ label: 'Notification delivery', href: '/admin/network/settings/notifications' }],
  },
];

export const networkAdminNavigation: AdminNavigationItem[] = createNetworkAdminNavigation(true, true);

const platformAdminCoreNavigation: AdminNavigationItem[] = [
  { destination: 'dashboard', label: 'Dashboard', href: '/admin/platform', icon: 'dashboard' },
  {
    destination: 'networks',
    label: 'Networks',
    href: '/admin/platform/networks',
    icon: 'networks',
    section: 'Platform',
    submenu: [{ label: 'Add Network', href: '/admin/platform/networks?action=add' }],
  },
  { destination: 'sites', label: 'Sites', href: '/admin/platform/sites', icon: 'sites', section: 'Platform' },
  { destination: 'plugins', label: 'Plugins', href: '/admin/platform/plugins', icon: 'plugins', section: 'Extend' },
  { destination: 'themes', label: 'Themes', href: '/admin/platform/themes', icon: 'themes', section: 'Extend' },
  { destination: 'languages', label: 'Languages', href: '/admin/platform/languages', icon: 'languages', section: 'Extend' },
  {
    destination: 'users',
    label: 'Users',
    href: '/admin/platform/users',
    icon: 'users',
    section: 'People',
  },
  { destination: 'roles', label: 'Roles', href: '/admin/platform/roles', icon: 'roles', section: 'People' },
  { destination: 'member-types', label: 'Types', href: '/admin/platform/member-types', icon: 'member-types', section: 'Profiles' },
  { destination: 'profile-fields', label: 'Fields', href: '/admin/platform/profile-fields', icon: 'users', section: 'Profiles' },
  { destination: 'network-subscriptions', label: 'Subscription', href: '/admin/platform/network-subscriptions', icon: 'memberships', section: 'Operations' },
  { destination: 'tasks', label: 'Task Queue', href: '/admin/platform/tasks', icon: 'tasks', section: 'Operations' },
  { destination: 'database', label: 'Database', href: '/admin/platform/database', icon: 'database', section: 'Operations' },
  {
    destination: 'settings',
    label: 'Settings',
    href: '/admin/platform/settings',
    icon: 'settings',
    section: 'Operations',
    submenu: [{ label: 'Notification delivery', href: '/admin/platform/settings/notifications' }],
  },
];

export const platformAdminNavigation: AdminNavigationItem[] = createPlatformAdminNavigation(true);

export function adminPath(area: AdminArea, destination: AdminDestination): string {
  if (area === 'site') return destination === 'dashboard' ? '/admin' : `/admin/${destination}`;
  if (area === 'network') return destination === 'dashboard' ? '/admin/network' : `/admin/network/${destination}`;
  return destination === 'dashboard' ? '/admin/platform' : `/admin/platform/${destination}`;
}

function withExtensionMenus(
  navigation: AdminNavigationItem[],
  area: AdminArea,
  enabledExtensionKeys?: readonly string[],
): AdminNavigationItem[] {
  const enabled = enabledExtensionKeys ? new Set(enabledExtensionKeys) : undefined;
  const contributions = siteExtensionRegistry.adminMenus(area).filter((contribution) => (
    !enabled || enabled.has(contribution.key.split('.')[0] ?? '')
  ));
  if (contributions.length === 0) return navigation;
  const extensions = contributions.flatMap((contribution): AdminNavigationItem[] => {
    if (contribution.parent_slug) return [];
    return [{
      destination: contribution.menu_slug,
      label: contribution.menu_title,
      href: contribution.href,
      icon: adminMenuIcon(contribution.icon_url),
      section: area === 'site' ? 'Content' : undefined,
    }];
  });
  const corePositions: Partial<Record<AdminDestination, number>> = {
    dashboard: 0,
    posts: 10,
    pages: 20,
    comments: 45,
    forms: 30,
    media: 40,
    users: 50,
    roles: 55,
    customiser: 60,
    plugins: 70,
    themes: 71,
    languages: 72,
    'post-types': 78,
    'post-fields': 79,
    connections: 80,
    settings: 81,
  };
  const withSubmenus = [...navigation, ...extensions].map((item): AdminNavigationItem => {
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
  const submenu = new Map<string, Array<{
    destination?: AdminDestination;
    postType?: string;
    label: string;
    href: string;
  }>>();
  for (const definition of postTypes) {
    if (existing.has(definition.key) || definition.show_ui === false || definition.show_in_menu === false) continue;
    const href = `/admin/posts?post_type=${encodeURIComponent(definition.key)}`;
    const item = { label: definition.labels.name, href, ...(definition.text_domain ? { textDomain: definition.text_domain } : {}) };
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
      ...(definition.text_domain ? { textDomain: definition.text_domain } : {}),
      href,
      icon: postTypeIcon(definition.menu_icon),
      section: 'Content',
      submenu: [{
        label: definition.labels.add_new_item || `Add ${definition.labels.singular_name}`,
        href: `/admin/posts/new?post_type=${encodeURIComponent(definition.key)}`,
      }],
    });
  }
  const result = [...navigation, ...topLevel].map((item) => {
    const children = submenu.get(item.destination);
    return children?.length ? { ...item, submenu: [...(item.submenu ?? []), ...children] } : item;
  });
  return result.sort((left, right) => menuPosition(left, postTypes) - menuPosition(right, postTypes));
}

function parentDestination(value: string): AdminDestination | undefined {
  if (value === 'edit.php?post_type=post' || value === 'post' || value === 'posts') return 'posts';
  if (value === 'edit.php?post_type=page' || value === 'page' || value === 'pages') return 'pages';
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
  const defaults: Partial<Record<AdminDestination, number>> = {
    dashboard: 0,
    posts: 10,
    pages: 20,
    comments: 45,
    forms: 30,
    media: 40,
    users: 50,
    roles: 55,
    customiser: 60,
    plugins: 70,
    themes: 71,
    languages: 72,
    'post-types': 78,
    'post-fields': 79,
    connections: 80,
    settings: 81,
  };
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
