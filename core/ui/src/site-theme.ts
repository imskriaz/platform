import { SUPPORTED_THEME_SLOT_API_VERSION } from '@platform/extensions';
import type { ComponentType, ReactNode } from "react";
import type { FormThemeAdapter } from "./form-theme";
import {
  BLOCK_THEME_API_VERSION,
  type BlockThemeDefinition,
} from "./block-theme.ts";

export const SITE_THEME_SLOT_API_VERSION = SUPPORTED_THEME_SLOT_API_VERSION;
export const SITE_EXTENSION_API_VERSION = 4;

const MAX_EXTENSION_PACKAGES = 100;
const MAX_CONTRIBUTIONS_PER_PACKAGE = 100;
const MAX_NAVIGATION_ITEMS = 200;
const MAX_NAVIGATION_DEPTH = 2;

export type ThemeLinkProps = {
  href: string;
  children: ReactNode;
  className?: string;
  "aria-current"?: "page";
  "data-site-navigation"?: string;
  onClick?: () => void;
};

export type ThemeLink = ComponentType<ThemeLinkProps>;

export type ThemeSite = Readonly<{
  networkName: string;
  siteName: string;
  tagline?: string;
  iconUrl?: string;
}>;

export type ThemeSurface = "public" | "member";

export type ThemeSiteOption = Readonly<{
  id: string;
  name: string;
  networkName: string;
  /** A controller-prepared URL, including the secure Site handoff when needed. */
  href: string;
  active: boolean;
}>;

export type ThemeNavigationItem = Readonly<{
  key: string;
  href: string;
  label: string;
  slot: "primary" | "network" | "utility" | "special";
  surfaces: readonly ThemeSurface[];
  children?: readonly ThemeNavigationItem[];
}>;

export type ThemeNavigationContribution = ThemeNavigationItem &
  Readonly<{
    /** Attach this item below an existing navigation destination. */
    parentKey?: string;
    priority?: number;
  }>;

export type ThemeLocationDefinition = Readonly<{
  id: string;
  label: string;
}>;

/** Rendered Theme-owned widget/layout areas supplied by Core. */
export type ThemeAreaNodes = Readonly<Record<string, ReactNode>>;

export type ThemePostSummary = {
  id: string;
  title: string;
  body: string;
  type: string;
  status: string;
  slug: string;
  /** Canonical API permalink, prepared by the content controller. */
  permalinkPath: string;
  publishedLabel: string;
};

export type ThemePublicHomeContent = Readonly<{
  coverUrl?: string;
  eyebrow: string;
  title: string;
  description: string;
  primaryAction: Readonly<{ href: string; label: string }>;
  secondaryAction: Readonly<{ href: string; label: string }>;
  featureEyebrow: string;
  featureTitle: string;
  featureDescription: string;
  updatesEyebrow: string;
  updatesTitle: string;
  updatesAction: Readonly<{ href: string; label: string }>;
}>;

export type SiteThemeDefinition = Readonly<{
  key: string;
  slotApiVersion: number;
  blockTheme: BlockThemeDefinition;
  formAdapter: FormThemeAdapter;
  menuLocations: readonly ThemeLocationDefinition[];
  widgetAreas: readonly ThemeLocationDefinition[];
  /** Validated immutable Theme variants; Site settings select keys, never source. */
  templateParts?: readonly Readonly<{ slot: 'header' | 'footer' | 'navigation'; templateKey: string }>[];
  assetVersion?: string;
  Root: ComponentType<{ children: ReactNode; surface: ThemeSurface }>;
  Header: ComponentType<{
    site: ThemeSite;
    sites: readonly ThemeSiteOption[];
    surface: ThemeSurface;
    activePath: string;
    navigation: readonly ThemeNavigationItem[];
    renderNavigation?: (items: readonly ThemeNavigationItem[]) => ReactNode;
    userDisplayName?: string;
    notification?: ReactNode;
    search?: ReactNode;
    logoutPending: boolean;
    onLogout: () => void;
    Link: ThemeLink;
    areas?: ThemeAreaNodes;
    translate?: (message: string) => string;
    siteHref?: (path: string) => string;
  }>;
  Footer: ComponentType<{
    site: ThemeSite;
    surface: ThemeSurface;
    widgets?: ReactNode;
    privacyLink?: ReactNode;
    areas?: ThemeAreaNodes;
  }>;
  Home: ComponentType<{
    site: ThemeSite;
    surface: ThemeSurface;
    viewerDisplayName?: string;
    navigation: readonly ThemeNavigationItem[];
    posts: readonly ThemePostSummary[];
    postsState: ReactNode;
    publicContent: ThemePublicHomeContent;
    Link: ThemeLink;
    rightRail?: ReactNode;
    areas?: ThemeAreaNodes;
  }>;
  Page: ComponentType<{
    title: string;
    description?: string;
    action?: ReactNode;
    children: ReactNode;
    /** A named entry in the validated compiled Theme registry. Missing names use its safe fallback. */
    template?: string;
  }>;
  Collection: ComponentType<{ children: ReactNode }>;
  Card: ComponentType<{
    eyebrow?: ReactNode;
    title: ReactNode;
    description?: ReactNode;
    metadata?: ReactNode;
  }>;
  Pagination: ComponentType<{
    label: string;
    previous: ReactNode;
    next: ReactNode;
  }>;
  Auth: ComponentType<{ siteName: string; siteIconUrl?: string; children: ReactNode }>;
}>;

/**
 * A child Theme may override only the slots it owns.  Core keeps the parent
 * definition as the single fallback for omitted slots and merges declarative
 * location metadata by identity (child entries win, while parent order is
 * retained).  This makes Theme composition deterministic without introducing
 * a second template or content authority.
 */
export type SiteThemeOverrides = Readonly<{
  key: string;
  slotApiVersion?: number;
  blockTheme?: SiteThemeDefinition['blockTheme'];
  formAdapter?: SiteThemeDefinition['formAdapter'];
  menuLocations?: readonly ThemeLocationDefinition[];
  widgetAreas?: readonly ThemeLocationDefinition[];
  templateParts?: SiteThemeDefinition['templateParts'];
  assetVersion?: string;
  Root?: SiteThemeDefinition['Root'];
  Header?: SiteThemeDefinition['Header'];
  Footer?: SiteThemeDefinition['Footer'];
  Home?: SiteThemeDefinition['Home'];
  Page?: SiteThemeDefinition['Page'];
  Collection?: SiteThemeDefinition['Collection'];
  Card?: SiteThemeDefinition['Card'];
  Pagination?: SiteThemeDefinition['Pagination'];
  Auth?: SiteThemeDefinition['Auth'];
}>;

export function composeSiteTheme(
  parent: SiteThemeDefinition,
  child: SiteThemeOverrides,
): SiteThemeDefinition {
  if (!parent || typeof parent !== 'object') throw new TypeError('The parent Site Theme is invalid.');
  if (!child || typeof child !== 'object' || typeof child.key !== 'string' || !child.key) {
    throw new TypeError('The child Site Theme is invalid.');
  }
  const slotApiVersion = child.slotApiVersion ?? parent.slotApiVersion;
  if (slotApiVersion !== parent.slotApiVersion) throw new Error('The child Site Theme slot API is unsupported.');
  const mergeLocations = (
    inherited: readonly ThemeLocationDefinition[],
    overrides: readonly ThemeLocationDefinition[] | undefined,
  ): readonly ThemeLocationDefinition[] => {
    const merged = new Map(inherited.map((location) => [location.id, location]));
    for (const location of overrides ?? []) merged.set(location.id, location);
    return Object.freeze([...merged.values()].map((location) => Object.freeze({ ...location })));
  };
  return Object.freeze({
    ...parent,
    key: child.key,
    slotApiVersion,
    ...(child.blockTheme ? { blockTheme: child.blockTheme } : {}),
    ...(child.formAdapter ? { formAdapter: child.formAdapter } : {}),
    ...(child.templateParts ? { templateParts: child.templateParts } : {}),
    ...(child.assetVersion ? { assetVersion: child.assetVersion } : {}),
    menuLocations: mergeLocations(parent.menuLocations, child.menuLocations),
    widgetAreas: mergeLocations(parent.widgetAreas, child.widgetAreas),
    ...(child.Root ? { Root: child.Root } : {}),
    ...(child.Header ? { Header: child.Header } : {}),
    ...(child.Footer ? { Footer: child.Footer } : {}),
    ...(child.Home ? { Home: child.Home } : {}),
    ...(child.Page ? { Page: child.Page } : {}),
    ...(child.Collection ? { Collection: child.Collection } : {}),
    ...(child.Card ? { Card: child.Card } : {}),
    ...(child.Pagination ? { Pagination: child.Pagination } : {}),
    ...(child.Auth ? { Auth: child.Auth } : {}),
  });
}

export type SiteThemeManifest = Readonly<{
  key: string;
  slotApiVersion: number;
}>;

export type RegisteredSiteTheme<
  Manifest extends SiteThemeManifest = SiteThemeManifest,
> = Readonly<{
  manifest: Manifest;
  theme: SiteThemeDefinition;
}>;

export type DeclarativeThemeTemplateName =
  | 'page'
  | 'single'
  | 'archive'
  | 'category'
  | 'tag'
  | 'author'
  | 'search'
  | 'singular'
  | 'not-found';

export type SiteThemeRegistry = Readonly<{
  resolve(key: string | null | undefined): Readonly<{
    theme: SiteThemeDefinition;
    fallbackReason: "missing" | "unknown" | null;
  }>;
  keys(): readonly string[];
}>;

export type ExtensionSurface = "public" | "member" | "admin";
export type AdminExtensionArea = "site" | "network" | "platform";
export type SiteThemeRegion =
  | "platform_body_open"
  | "platform_footer"
  | "header.before"
  | "header.after"
  | "content.before"
  | "content.after"
  | "footer.before"
  | "footer.after"
  | "dynamic_sidebar_before"
  | "dynamic_sidebar_after"
  | "admin.before"
  | "admin.navigation.before"
  | "admin.navigation.after"
  | "admin.content.before"
  | "admin.content.after"
  | "admin.footer";

export type ThemeExtensionContext = Readonly<{
  surface: ExtensionSurface;
  area?: AdminExtensionArea;
  site: ThemeSite;
  path: string;
  /** Resolve an internal path through the current Site prefix when available. */
  siteHref?: (path: string) => string;
}>;

export type ThemeRegionContribution = Readonly<{
  key: string;
  region: SiteThemeRegion;
  priority?: number;
  render: ComponentType<{ context: ThemeExtensionContext }>;
}>;

export type ThemeWidgetContribution = Readonly<{
  key: string;
  sidebarId: string;
  priority?: number;
  /** A configured instance references canonical Site/Post content, never copied widget data. */
  placement?: import('@platform/api-client').SiteWidgetPlacement;
  render: ComponentType<{ context: ThemeExtensionContext; placement?: import('@platform/api-client').SiteWidgetPlacement }>;
}>;

export type AdminMenuContribution = Readonly<{
  key: string;
  area: AdminExtensionArea;
  page_title: string;
  menu_title: string;
  capability: string;
  menu_slug: string;
  href: string;
  callback?: () => ReactNode;
  parent_slug?: string;
  icon_url?: string;
  position?: number | null;
}>;

export type ShortcodeContribution = Readonly<{
  tag: string;
  render: ComponentType<{
    attributes: Readonly<Record<string, string>>;
    children: ReactNode;
    context: ThemeExtensionContext;
  }>;
}>;

/** A Plugin-owned external-service connection screen. The Plugin owns its
 * typed API and credential lifecycle; Core only provides discovery. */
export type SiteConnectionContribution = Readonly<{
  key: string;
  name: string;
  description: string;
  render: ComponentType;
}>;

export type SitePlugin = Readonly<{
  key: string;
  apiVersion: number;
  regions?: readonly ThemeRegionContribution[];
  widgets?: readonly ThemeWidgetContribution[];
  adminMenus?: readonly AdminMenuContribution[];
  shortcodes?: readonly ShortcodeContribution[];
  navigation?: readonly ThemeNavigationContribution[];
  connections?: readonly SiteConnectionContribution[];
}>;

export type SiteExtensionRegistry = Readonly<{
  regions(region: SiteThemeRegion): readonly ThemeRegionContribution[];
  adminMenus(area: AdminExtensionArea): readonly AdminMenuContribution[];
  widgets(sidebarId: string): readonly ThemeWidgetContribution[];
  shortcode(tag: string): ShortcodeContribution | undefined;
  shortcodeTags(): readonly string[];
  navigation(surface: ThemeSurface): readonly ThemeNavigationContribution[];
  connections(): readonly SiteConnectionContribution[];
}>;

type NavigationRecord = {
  item: ThemeNavigationItem;
  parentKey?: string;
  priority: number;
  order: number;
};

/**
 * Composes Core and enabled-Plugin destinations into one bounded two-level
 * navigation tree. Themes only present the returned model.
 */
export function composeSiteNavigation(
  coreItems: readonly ThemeNavigationItem[],
  contributions: readonly ThemeNavigationContribution[],
  surface: ThemeSurface,
): readonly ThemeNavigationItem[] {
  const flatItems = flattenNavigation(coreItems);
  if (flatItems.length + contributions.length > MAX_NAVIGATION_ITEMS)
    throw new Error("The Site navigation has too many destinations.");

  const records = new Map<string, NavigationRecord>();
  let order = 0;
  for (const { item, parentKey } of flatItems) {
    assertNavigationItem(item);
    addNavigationRecord(records, item, parentKey, 0, order++);
  }
  for (const contribution of contributions) {
    assertNavigationContribution(contribution);
    const { parentKey, priority = 100, ...item } = contribution;
    addNavigationRecord(records, item, parentKey, priority, order++);
  }

  for (const [key, record] of records) {
    if (record.parentKey && !records.has(record.parentKey))
      throw new Error(
        `Frontend navigation contribution ${key} references unknown parent ${record.parentKey}.`,
      );
    let depth = 1;
    let parentKey = record.parentKey;
    const ancestors = new Set([key]);
    while (parentKey) {
      if (ancestors.has(parentKey))
        throw new Error(`Frontend navigation contribution ${key} creates a cycle.`);
      ancestors.add(parentKey);
      depth += 1;
      if (depth > MAX_NAVIGATION_DEPTH)
        throw new Error(
          `Frontend navigation contribution ${key} exceeds the supported navigation depth.`,
        );
      parentKey = records.get(parentKey)?.parentKey;
    }
  }

  const children = new Map<string, NavigationRecord[]>();
  const roots: NavigationRecord[] = [];
  for (const record of records.values()) {
    if (!record.item.surfaces.includes(surface)) continue;
    if (!record.parentKey) roots.push(record);
    else {
      const parent = records.get(record.parentKey);
      if (!parent?.item.surfaces.includes(surface)) continue;
      const list = children.get(record.parentKey) ?? [];
      list.push(record);
      children.set(record.parentKey, list);
    }
  }
  const sortRecords = <T extends { priority: number; order: number }>(items: T[]) =>
    items.sort((left, right) => left.priority - right.priority || left.order - right.order);
  sortRecords(roots);
  for (const list of children.values()) sortRecords(list);

  return Object.freeze(
    roots.map((record) =>
      Object.freeze({
        ...record.item,
        surfaces: Object.freeze([...record.item.surfaces]),
        ...(children.has(record.item.key)
          ? {
              children: Object.freeze(
                children.get(record.item.key)!.map((child) =>
                  Object.freeze({
                    ...child.item,
                    surfaces: Object.freeze([...child.item.surfaces]),
                  }),
                ),
              ),
            }
          : {}),
      }),
    ),
  );
}

function flattenNavigation(
  items: readonly ThemeNavigationItem[],
  parentKey?: string,
): readonly { item: ThemeNavigationItem; parentKey?: string }[] {
  return items.flatMap((item) => [
    { item: { ...item, children: undefined }, ...(parentKey ? { parentKey } : {}) },
    ...flattenNavigation(item.children ?? [], item.key),
  ]);
}

function addNavigationRecord(
  records: Map<string, NavigationRecord>,
  item: ThemeNavigationItem,
  parentKey: string | undefined,
  priority: number,
  order: number,
): void {
  if (records.has(item.key))
    throw new Error(`Site navigation destination ${item.key} is registered more than once.`);
  records.set(item.key, { item, ...(parentKey ? { parentKey } : {}), priority, order });
}

function assertNavigationItem(item: ThemeNavigationItem): void {
  assertContributionReference(item.key);
  assertNavigationContribution(item);
}

export function createSiteExtensionRegistry(
  plugins: readonly SitePlugin[],
): SiteExtensionRegistry {
  if (plugins.length > MAX_EXTENSION_PACKAGES)
    throw new Error("Too many frontend Plugins are registered.");
  const regionMap = new Map<SiteThemeRegion, ThemeRegionContribution[]>();
  const menuMap = new Map<AdminExtensionArea, AdminMenuContribution[]>();
  const widgetMap = new Map<string, ThemeWidgetContribution[]>();
  const shortcodeMap = new Map<string, ShortcodeContribution>();
  const navigation: ThemeNavigationContribution[] = [];
  const connections: SiteConnectionContribution[] = [];
  const keys = new Set<string>();

  for (const extension of plugins) {
    assertPluginKey(extension.key);
    if (keys.has(extension.key))
      throw new Error(
        `Frontend extension ${extension.key} is registered more than once.`,
      );
    if (extension.apiVersion !== SITE_EXTENSION_API_VERSION) {
      throw new Error(
        `Frontend extension ${extension.key} requires an unsupported extension API version.`,
      );
    }
    keys.add(extension.key);
    const contributionCount =
      (extension.regions?.length ?? 0) +
      (extension.widgets?.length ?? 0) +
      (extension.adminMenus?.length ?? 0) +
      (extension.shortcodes?.length ?? 0) +
      (extension.navigation?.length ?? 0) +
      (extension.connections?.length ?? 0);
    if (contributionCount > MAX_CONTRIBUTIONS_PER_PACKAGE)
      throw new Error(
        `Frontend extension ${extension.key} has too many contributions.`,
      );
    for (const contribution of extension.regions ?? []) {
      assertContributionKey(extension.key, contribution.key);
      if (!REGIONS.includes(contribution.region) || typeof contribution.render !== 'function')
        throw new TypeError(`Region ${contribution.key} is invalid.`);
      assertPriority(contribution.priority, `Region ${contribution.key}`);
      const list = regionMap.get(contribution.region) ?? [];
      if (list.some((item) => item.key === contribution.key))
        throw new Error(
          `Frontend region contribution ${contribution.key} is registered more than once.`,
        );
      list.push(freezeRegionContribution(contribution));
      regionMap.set(contribution.region, list);
    }
    for (const contribution of extension.adminMenus ?? []) {
      assertContributionKey(extension.key, contribution.key);
      assertAdminMenuContribution(contribution);
      const list = menuMap.get(contribution.area) ?? [];
      if (list.some((item) => item.key === contribution.key))
        throw new Error(
          `Admin menu contribution ${contribution.key} is registered more than once.`,
        );
      list.push(freezeAdminMenuContribution(contribution));
      menuMap.set(contribution.area, list);
    }
    for (const widget of extension.widgets ?? []) {
      assertContributionKey(extension.key, widget.key);
      assertLocationId(widget.sidebarId);
      if (typeof widget.render !== 'function') throw new TypeError(`Widget ${widget.key} is invalid.`);
      assertPriority(widget.priority, `Widget ${widget.key}`);
      const list = widgetMap.get(widget.sidebarId) ?? [];
      if (list.some((item) => item.key === widget.key))
        throw new Error(`Widget ${widget.key} is registered more than once.`);
      list.push(freezeWidgetContribution(widget));
      widgetMap.set(widget.sidebarId, list);
    }
    for (const contribution of extension.shortcodes ?? []) {
      assertShortcodeTag(extension.key, contribution.tag);
      if (typeof contribution.render !== 'function') throw new TypeError(`Shortcode ${contribution.tag} is invalid.`);
      if (shortcodeMap.has(contribution.tag))
        throw new Error(
          `Shortcode ${contribution.tag} is registered more than once.`,
        );
      shortcodeMap.set(contribution.tag, Object.freeze({ ...contribution }));
    }
    for (const contribution of extension.navigation ?? []) {
      assertContributionKey(extension.key, contribution.key);
      assertNavigationContribution(contribution);
      if (navigation.some((item) => item.key === contribution.key))
        throw new Error(
          `Frontend navigation contribution ${contribution.key} is registered more than once.`,
        );
      navigation.push(freezeNavigationContribution(contribution));
    }
    for (const contribution of extension.connections ?? []) {
      assertContributionKey(extension.key, contribution.key);
      if (!contribution.name.trim() || !contribution.description.trim())
        throw new Error(`Connection ${contribution.key} requires a name and description.`);
      assertUserText(contribution.name, 160, `Connection ${contribution.key} name`);
      assertUserText(contribution.description, 500, `Connection ${contribution.key} description`);
      if (typeof contribution.render !== 'function') throw new TypeError(`Connection ${contribution.key} is invalid.`);
      if (connections.some((item) => item.key === contribution.key))
        throw new Error(`Connection ${contribution.key} is registered more than once.`);
      connections.push(Object.freeze({ ...contribution }));
    }
  }

  for (const list of regionMap.values())
    list.sort((left, right) => (left.priority ?? 10) - (right.priority ?? 10) || left.key.localeCompare(right.key));
  for (const list of menuMap.values())
    list.sort(
      (left, right) => (left.position ?? 100) - (right.position ?? 100) || left.key.localeCompare(right.key),
    );
  for (const list of widgetMap.values())
    list.sort((left, right) => (left.priority ?? 10) - (right.priority ?? 10) || left.key.localeCompare(right.key));
  navigation.sort(
    (left, right) => (left.priority ?? 100) - (right.priority ?? 100) || left.key.localeCompare(right.key),
  );

  return Object.freeze({
    regions(region) {
      return Object.freeze([...(regionMap.get(region) ?? [])]);
    },
    adminMenus(area) {
      return Object.freeze([...(menuMap.get(area) ?? [])]);
    },
    widgets(sidebarId) {
      return Object.freeze([...(widgetMap.get(sidebarId) ?? [])]);
    },
    shortcode(tag) {
      return shortcodeMap.get(tag);
    },
    shortcodeTags() {
      return Object.freeze([...shortcodeMap.keys()]);
    },
    navigation(surface) {
      return Object.freeze(
        navigation.filter((item) => item.surfaces.includes(surface)),
      );
    },
    connections() {
      return Object.freeze([...connections]);
    },
  });
}

/** Restricts static frontend registrations to Core plus the effective Plugin
 * lifecycle snapshot supplied by the server for the current Site. */
export function effectiveSiteExtensionRegistry(
  registry: SiteExtensionRegistry,
  activePluginKeys: readonly string[],
): SiteExtensionRegistry {
  if (activePluginKeys.length > MAX_EXTENSION_PACKAGES)
    throw new Error('Too many effective frontend Plugins were supplied.');
  const active = new Set<string>(['core']);
  for (const key of activePluginKeys) {
    assertPluginKey(key);
    active.add(key);
  }
  const allowed = (reference: string) => active.has(reference.split('.', 1)[0] ?? '');
  const freeze = <T,>(items: readonly T[]) => Object.freeze([...items]);

  return Object.freeze({
    regions: (region) => freeze(registry.regions(region).filter(({ key }) => allowed(key))),
    adminMenus: (area) => freeze(registry.adminMenus(area).filter(({ key }) => allowed(key))),
    widgets: (sidebarId) => freeze(registry.widgets(sidebarId).filter(({ key }) => allowed(key))),
    shortcode: (tag) => allowed(tag) ? registry.shortcode(tag) : undefined,
    shortcodeTags: () => freeze(registry.shortcodeTags().filter(allowed)),
    navigation: (surface) => freeze(registry.navigation(surface).filter(({ key }) => allowed(key))),
    connections: () => freeze(registry.connections().filter(({ key }) => allowed(key))),
  });
}

export type SiteExtensionRegistrar = Readonly<{
  add_region(contribution: ThemeRegionContribution): string;
  add_menu_page(
    page_title: string,
    menu_title: string,
    capability: string,
    menu_slug: string,
    callback?: () => ReactNode,
    icon_url?: string,
    position?: number | null,
  ): string;
  add_submenu_page(
    parent_slug: string,
    page_title: string,
    menu_title: string,
    capability: string,
    menu_slug: string,
    callback?: () => ReactNode,
  ): string;
  add_options_page(
    page_title: string,
    menu_title: string,
    capability: string,
    menu_slug: string,
    callback?: () => ReactNode,
  ): string;
  add_management_page(
    page_title: string,
    menu_title: string,
    capability: string,
    menu_slug: string,
    callback?: () => ReactNode,
  ): string;
  platform_register_sidebar_widget(widget: ThemeWidgetContribution): void;
  add_shortcode(shortcode: ShortcodeContribution): void;
  remove_shortcode(tag: string): boolean;
  remove_all_shortcodes(): void;
  add_navigation_item(contribution: ThemeNavigationContribution): string;
  register_connection(contribution: SiteConnectionContribution): string;
}>;

export function createSitePlugin(
  key: string,
  register: (registrar: SiteExtensionRegistrar) => void,
  area: AdminExtensionArea = "site",
): SitePlugin {
  assertPluginKey(key);
  assertAdminArea(key, area);
  if (typeof register !== 'function') throw new TypeError(`Frontend extension ${key} must provide a registrar.`);
  const regions: ThemeRegionContribution[] = [];
  const adminMenus: AdminMenuContribution[] = [];
  const widgets: ThemeWidgetContribution[] = [];
  const shortcodes: ShortcodeContribution[] = [];
  const navigation: ThemeNavigationContribution[] = [];
  const connections: SiteConnectionContribution[] = [];
  const registrar: SiteExtensionRegistrar = Object.freeze({
    add_region(contribution) {
      regions.push(contribution);
      return contribution.key;
    },
    add_menu_page(
      page_title,
      menu_title,
      capability,
      menu_slug,
      callback,
      icon_url = "",
      position = null,
    ) {
      const contribution = menuContribution(
        key,
        area,
        page_title,
        menu_title,
        capability,
        menu_slug,
        icon_url,
        position,
        undefined,
        callback,
      );
      adminMenus.push(contribution);
      return contribution.key;
    },
    add_submenu_page(
      parent_slug,
      page_title,
      menu_title,
      capability,
      menu_slug,
      callback,
    ) {
      const contribution = menuContribution(
        key,
        area,
        page_title,
        menu_title,
        capability,
        menu_slug,
        "",
        null,
        parent_slug,
        callback,
      );
      adminMenus.push(contribution);
      return contribution.key;
    },
    add_options_page(page_title, menu_title, capability, menu_slug, callback) {
      const contribution = menuContribution(
        key,
        area,
        page_title,
        menu_title,
        capability,
        menu_slug,
        "",
        null,
        "settings",
        callback,
      );
      adminMenus.push(contribution);
      return contribution.key;
    },
    add_management_page(
      page_title,
      menu_title,
      capability,
      menu_slug,
      callback,
    ) {
      const contribution = menuContribution(
        key,
        area,
        page_title,
        menu_title,
        capability,
        menu_slug,
        "",
        null,
        "tools",
        callback,
      );
      adminMenus.push(contribution);
      return contribution.key;
    },
    platform_register_sidebar_widget(widget) {
      widgets.push(widget);
    },
    add_shortcode(shortcode) {
      shortcodes.push(shortcode);
    },
    remove_shortcode(tag) {
      const index = shortcodes.findIndex((shortcode) => shortcode.tag === tag);
      if (index === -1) return false;
      shortcodes.splice(index, 1);
      return true;
    },
    remove_all_shortcodes() {
      shortcodes.length = 0;
    },
    add_navigation_item(contribution) {
      navigation.push(contribution);
      return contribution.key;
    },
    register_connection(contribution) {
      connections.push(contribution);
      return contribution.key;
    },
  });
  register(registrar);
  return Object.freeze({
    key,
    apiVersion: SITE_EXTENSION_API_VERSION,
    regions: Object.freeze(regions),
    adminMenus: Object.freeze(adminMenus),
    widgets: Object.freeze(widgets),
    shortcodes: Object.freeze(shortcodes),
    navigation: Object.freeze(navigation),
    connections: Object.freeze(connections),
  });
}

function menuContribution(
  owner: string,
  area: AdminExtensionArea,
  page_title: string,
  menu_title: string,
  capability: string,
  menu_slug: string,
  icon_url: string,
  position: number | null,
  parent_slug?: string,
  callback?: () => ReactNode,
): AdminMenuContribution {
  if (!/^[a-z][a-z0-9_-]{0,63}$/u.test(menu_slug))
    throw new TypeError("The admin menu slug is invalid.");
  if (
    parent_slug !== undefined &&
    !/^[a-z][a-z0-9_-]{0,63}(?:\/[^/]+)?$/u.test(parent_slug)
  )
    throw new TypeError("The admin parent menu slug is invalid.");
  return Object.freeze({
    key: `${owner}.${menu_slug}`,
    area,
    page_title,
    menu_title,
    capability,
    menu_slug,
    href: `/admin/${menu_slug}`,
    ...(callback ? { callback } : {}),
    ...(parent_slug ? { parent_slug } : {}),
    ...(icon_url ? { icon_url } : {}),
    ...(position !== null ? { position } : {}),
  });
}

function assertContributionKey(owner: string, key: string): void {
  if (typeof owner !== 'string' || typeof key !== 'string'
    || !/^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9._-]{0,127}$/u.test(key) || !key.startsWith(`${owner}.`))
    throw new Error(`Frontend contribution ${key} must be owned by ${owner}.`);
}

function assertPluginKey(key: string): void {
  if (typeof key !== 'string' || !/^[a-z][a-z0-9-]{0,63}$/u.test(key))
    throw new Error(`Frontend extension key ${key} is invalid.`);
}

function assertLocationId(id: string): void {
  if (typeof id !== 'string' || !/^[a-z][a-z0-9._-]{0,127}$/u.test(id))
    throw new Error(`Theme location ${id} is invalid.`);
}

function assertNavigationContribution(
  contribution: ThemeNavigationContribution,
): void {
  if (!isSafeSitePath(contribution.href))
    throw new Error(
      `Frontend navigation contribution ${contribution.key} has an invalid Site path.`,
    );
  assertUserText(contribution.label, 80, `Frontend navigation contribution ${contribution.key} label`);
  if (!['primary', 'network', 'utility', 'special'].includes(contribution.slot))
    throw new TypeError(`Frontend navigation contribution ${contribution.key} has an invalid slot.`);
  if (!Array.isArray(contribution.surfaces) || contribution.surfaces.length === 0
    || new Set(contribution.surfaces).size !== contribution.surfaces.length
    || contribution.surfaces.some((surface) => surface !== 'public' && surface !== 'member'))
    throw new TypeError(`Frontend navigation contribution ${contribution.key} has invalid surfaces.`);
  assertPriority(contribution.priority, `Navigation ${contribution.key}`);
  if (contribution.parentKey)
    assertContributionReference(contribution.parentKey);
}

const REGIONS: readonly SiteThemeRegion[] = [
  'platform_body_open', 'platform_footer', 'header.before', 'header.after',
  'content.before', 'content.after', 'footer.before', 'footer.after',
  'dynamic_sidebar_before', 'dynamic_sidebar_after', 'admin.before',
  'admin.navigation.before', 'admin.navigation.after', 'admin.content.before',
  'admin.content.after', 'admin.footer',
];

function assertContributionReference(key: string): void {
  if (typeof key !== 'string' || !/^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9._-]{0,127}$/u.test(key))
    throw new Error(`Frontend navigation parent ${key} is invalid.`);
}

function isSafeSitePath(href: string): boolean {
  if (typeof href !== 'string' || href.length > 2_048 || !href.startsWith('/') || href.startsWith('//')
    || href.includes('\\') || /[\u0000-\u001F\u007F]/u.test(href)
    || /(?:^|\/)\.{1,2}(?:\/|$)/u.test(href) || /%(?:2e|2f|5c)/iu.test(href)) return false;
  try {
    const parsed = new URL(href, 'https://platform.invalid');
    return parsed.origin === 'https://platform.invalid' && !parsed.username && !parsed.password;
  } catch {
    return false;
  }
}

function assertShortcodeTag(owner: string, tag: string): void {
  if (
    typeof owner !== 'string' || typeof tag !== 'string' ||
    !/^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9-]{0,63}$/u.test(tag) ||
    !tag.startsWith(`${owner}.`)
  ) {
    throw new Error(`Shortcode ${tag} must use the ${owner}. namespace.`);
  }
}

function assertPriority(value: number | undefined, label: string): void {
  if (value === undefined) return;
  if (!Number.isInteger(value) || value < 0 || value > 10_000)
    throw new TypeError(`${label} priority must be an integer between 0 and 10000.`);
}

function assertUserText(value: string, maxLength: number, label: string): void {
  if (typeof value !== 'string' || value !== value.trim() || value.length === 0 || value.length > maxLength
    || /[\u0000-\u001F\u007F]/u.test(value))
    throw new TypeError(`${label} must be non-empty and no longer than ${maxLength} characters.`);
}

function assertAdminMenuContribution(contribution: AdminMenuContribution): void {
  assertUserText(contribution.page_title, 160, `Admin menu ${contribution.key} page title`);
  assertUserText(contribution.menu_title, 80, `Admin menu ${contribution.key} menu title`);
  assertUserText(contribution.capability, 160, `Admin menu ${contribution.key} capability`);
  if (!/^[a-z][a-z0-9._:-]{0,159}$/u.test(contribution.capability))
    throw new TypeError(`Admin menu ${contribution.key} capability is invalid.`);
  if (!/^[a-z][a-z0-9_-]{0,63}$/u.test(contribution.menu_slug))
    throw new TypeError(`Admin menu ${contribution.key} menu slug is invalid.`);
  assertAdminArea(contribution.key, contribution.area);
  if (!isSafeSitePath(contribution.href))
    throw new TypeError(`Admin menu ${contribution.key} has an invalid Site path.`);
  if (contribution.parent_slug !== undefined && !/^[a-z][a-z0-9_-]{0,63}(?:\/[a-z][a-z0-9_-]{0,63})?$/u.test(contribution.parent_slug))
    throw new TypeError(`Admin menu ${contribution.key} has an invalid parent slug.`);
  if (contribution.icon_url !== undefined && contribution.icon_url !== '' && !isSafeSitePath(contribution.icon_url)
    && !/^(?:dashicons-)?[a-z][a-z0-9-]{0,63}$/u.test(contribution.icon_url))
    throw new TypeError(`Admin menu ${contribution.key} has an invalid icon path.`);
  if (contribution.position !== undefined && contribution.position !== null && (!Number.isInteger(contribution.position) || contribution.position < 0 || contribution.position > 10_000))
    throw new TypeError(`Admin menu ${contribution.key} position must be an integer between 0 and 10000.`);
}

function assertAdminArea(owner: string, area: unknown): void {
  if (area !== 'site' && area !== 'network' && area !== 'platform')
    throw new TypeError(`Frontend contribution ${owner} has an invalid administration area.`);
}

function freezeRegionContribution(contribution: ThemeRegionContribution): ThemeRegionContribution {
  return Object.freeze({ ...contribution });
}

function freezeWidgetContribution(contribution: ThemeWidgetContribution): ThemeWidgetContribution {
  return Object.freeze({ ...contribution });
}

function freezeNavigationContribution(contribution: ThemeNavigationContribution): ThemeNavigationContribution {
  return Object.freeze({
    ...contribution,
    surfaces: Object.freeze([...contribution.surfaces]),
  });
}

function freezeAdminMenuContribution(contribution: AdminMenuContribution): AdminMenuContribution {
  return Object.freeze({ ...contribution });
}

export function createSiteThemeRegistry(
  registrations: readonly RegisteredSiteTheme[],
  defaultKey = "twentytwentyfive",
): SiteThemeRegistry {
  const themes = new Map<string, SiteThemeDefinition>();
  let defaultTheme: SiteThemeDefinition | undefined;

  for (const registration of registrations) {
    if (!registration || typeof registration !== 'object' || !registration.manifest || !registration.theme) {
      throw new TypeError('A compiled Theme registration is invalid.');
    }
    const { manifest, theme } = registration;
    assertPluginKey(manifest.key);
    if (!Number.isSafeInteger(manifest.slotApiVersion))
      throw new TypeError(`Theme ${manifest.key} has an invalid slot API version.`);
    if (manifest.key !== theme.key) {
      throw new Error(
        `Theme implementation ${theme.key} does not match manifest ${manifest.key}.`,
      );
    }
    if (
      theme.blockTheme.key !== theme.key ||
      theme.blockTheme.apiVersion !== BLOCK_THEME_API_VERSION
    ) {
      throw new Error(
        `Theme ${manifest.key} has an incompatible block renderer contract (theme=${theme.key}, block=${String(theme.blockTheme.key)}, api=${String(theme.blockTheme.apiVersion)}, expected=${BLOCK_THEME_API_VERSION}).`,
      );
    }
    for (const component of [theme.Root, theme.Header, theme.Footer, theme.Home, theme.Page, theme.Collection, theme.Card, theme.Pagination, theme.Auth]) {
      if (typeof component !== 'function') throw new TypeError(`Theme ${manifest.key} has an invalid slot component.`);
    }
    if (
      manifest.slotApiVersion !== SITE_THEME_SLOT_API_VERSION ||
      theme.slotApiVersion !== SITE_THEME_SLOT_API_VERSION
    ) {
      throw new Error(
        `Theme ${manifest.key} requires an unsupported Site Theme slot API version.`,
      );
    }
    if (themes.has(manifest.key)) {
      throw new Error(`Theme ${manifest.key} is registered more than once.`);
    }
    assertThemeLocations(manifest.key, theme.menuLocations, "menu");
    assertThemeLocations(manifest.key, theme.widgetAreas, "widget");
    if (manifest.key === defaultKey) defaultTheme = theme;
    themes.set(manifest.key, theme);
  }

  if (!defaultTheme) {
    throw new Error(
      "The compiled frontend theme registry must declare exactly one default theme.",
    );
  }

  return Object.freeze({
    resolve(key: string | null | undefined) {
      const theme = themes.get(key ?? "");
      return Object.freeze({
        theme: theme ?? defaultTheme,
        fallbackReason: theme ? null : key ? "unknown" : "missing",
      });
    },
    keys() {
      return Object.freeze([...themes.keys()]);
    },
  });
}

function assertThemeLocations(
  themeKey: string,
  locations: readonly ThemeLocationDefinition[],
  kind: "menu" | "widget",
): void {
  if (locations.length > 32)
    throw new Error(`Theme ${themeKey} declares too many ${kind} locations.`);
  const ids = new Set<string>();
  for (const location of locations) {
    assertLocationId(location.id);
    assertUserText(location.label, 80, `Theme ${themeKey} ${kind} location label`);
    if (ids.has(location.id))
      throw new Error(
        `Theme ${themeKey} declares ${kind} location ${location.id} more than once.`,
      );
    ids.add(location.id);
  }
}
