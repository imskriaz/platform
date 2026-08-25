import type { ComponentType, ReactNode } from "react";
import type { FormThemeAdapter } from "./form-theme";
import {
  BLOCK_THEME_API_VERSION,
  type BlockThemeDefinition,
} from "./block-theme.ts";

export const SITE_THEME_SLOT_API_VERSION = 3;
export const SITE_EXTENSION_API_VERSION = 3;

export type ThemeLinkProps = {
  href: string;
  children: ReactNode;
  className?: string;
  "aria-current"?: "page";
  onClick?: () => void;
};

export type ThemeLink = ComponentType<ThemeLinkProps>;

export type ThemeSite = Readonly<{
  networkName: string;
  siteName: string;
  iconUrl?: string;
}>;

export type ThemeSurface = "public" | "member";

export type ThemeSiteOption = Readonly<{
  id: string;
  name: string;
  networkName: string;
  url: string;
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
    priority?: number;
  }>;

export type ThemePostSummary = {
  id: string;
  title: string;
  body: string;
  type: string;
  status: string;
  slug: string;
  publishedLabel: string;
};

export type SiteThemeDefinition = Readonly<{
  key: string;
  slotApiVersion: number;
  blockTheme: BlockThemeDefinition;
  formAdapter: FormThemeAdapter;
  navigation: readonly ThemeNavigationItem[];
  Root: ComponentType<{ children: ReactNode; surface: ThemeSurface }>;
  Header: ComponentType<{
    site: ThemeSite;
    sites: readonly ThemeSiteOption[];
    surface: ThemeSurface;
    activePath: string;
    navigation: readonly ThemeNavigationItem[];
    userDisplayName?: string;
    notification?: ReactNode;
    logoutPending: boolean;
    onLogout: () => void;
    Link: ThemeLink;
  }>;
  Footer: ComponentType<{ site: ThemeSite; surface: ThemeSurface }>;
  Home: ComponentType<{
    site: ThemeSite;
    surface: ThemeSurface;
    viewerDisplayName?: string;
    navigation: readonly ThemeNavigationItem[];
    posts: readonly ThemePostSummary[];
    postsState: ReactNode;
    Link: ThemeLink;
    rightRail?: ReactNode;
  }>;
  Page: ComponentType<{
    title: string;
    description?: string;
    action?: ReactNode;
    children: ReactNode;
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
  Auth: ComponentType<{ siteName: string; children: ReactNode }>;
}>;

export type SiteThemePackageManifest = Readonly<{
  key: string;
  theme: Readonly<{
    isDefault: boolean;
    slotApiVersion: number;
  }>;
}>;

export type SiteThemePackage<
  Manifest extends SiteThemePackageManifest = SiteThemePackageManifest,
> = Readonly<{
  manifest: Manifest;
  theme: SiteThemeDefinition;
}>;

export type SiteThemeRegistry = Readonly<{
  resolve(key: string | null | undefined): SiteThemeDefinition;
  keys(): readonly string[];
}>;

export type ExtensionSurface = "public" | "member" | "admin";
export type AdminExtensionArea = "site" | "network" | "platform";
export type SiteThemeRegion =
  | "wp_body_open"
  | "wp_head"
  | "wp_footer"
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
  render: ComponentType<{ context: ThemeExtensionContext }>;
}>;

export type ThemeSidebarDefinition = Readonly<{
  id: string;
  label: string;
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

export type SiteExtensionPackage = Readonly<{
  key: string;
  apiVersion: number;
  regions?: readonly ThemeRegionContribution[];
  sidebars?: readonly ThemeSidebarDefinition[];
  widgets?: readonly ThemeWidgetContribution[];
  adminMenus?: readonly AdminMenuContribution[];
  shortcodes?: readonly ShortcodeContribution[];
  navigation?: readonly ThemeNavigationContribution[];
}>;

export type SiteExtensionRegistry = Readonly<{
  regions(region: SiteThemeRegion): readonly ThemeRegionContribution[];
  adminMenus(area: AdminExtensionArea): readonly AdminMenuContribution[];
  sidebar(id: string): ThemeSidebarDefinition | undefined;
  widgets(sidebarId: string): readonly ThemeWidgetContribution[];
  shortcode(tag: string): ShortcodeContribution | undefined;
  shortcodeTags(): readonly string[];
  navigation(surface: ThemeSurface): readonly ThemeNavigationContribution[];
}>;

export function createSiteExtensionRegistry(
  packages: readonly SiteExtensionPackage[],
): SiteExtensionRegistry {
  const regionMap = new Map<SiteThemeRegion, ThemeRegionContribution[]>();
  const menuMap = new Map<AdminExtensionArea, AdminMenuContribution[]>();
  const sidebarMap = new Map<string, ThemeSidebarDefinition>();
  const widgetMap = new Map<string, ThemeWidgetContribution[]>();
  const shortcodeMap = new Map<string, ShortcodeContribution>();
  const navigation: ThemeNavigationContribution[] = [];
  const keys = new Set<string>();

  for (const extension of packages) {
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
    for (const contribution of extension.regions ?? []) {
      assertContributionKey(extension.key, contribution.key);
      const list = regionMap.get(contribution.region) ?? [];
      if (list.some((item) => item.key === contribution.key))
        throw new Error(
          `Frontend region contribution ${contribution.key} is registered more than once.`,
        );
      list.push(contribution);
      regionMap.set(contribution.region, list);
    }
    for (const contribution of extension.adminMenus ?? []) {
      assertContributionKey(extension.key, contribution.key);
      const list = menuMap.get(contribution.area) ?? [];
      if (list.some((item) => item.key === contribution.key))
        throw new Error(
          `Admin menu contribution ${contribution.key} is registered more than once.`,
        );
      list.push(contribution);
      menuMap.set(contribution.area, list);
    }
    for (const sidebar of extension.sidebars ?? []) {
      assertContributionKey(extension.key, sidebar.id);
      if (sidebarMap.has(sidebar.id))
        throw new Error(`Sidebar ${sidebar.id} is registered more than once.`);
      sidebarMap.set(sidebar.id, sidebar);
    }
    for (const widget of extension.widgets ?? []) {
      assertContributionKey(extension.key, widget.key);
      if (
        !sidebarMap.has(widget.sidebarId) &&
        !(extension.sidebars ?? []).some(
          (sidebar) => sidebar.id === widget.sidebarId,
        )
      ) {
        throw new Error(
          `Widget ${widget.key} references an unregistered sidebar ${widget.sidebarId}.`,
        );
      }
      const list = widgetMap.get(widget.sidebarId) ?? [];
      if (list.some((item) => item.key === widget.key))
        throw new Error(`Widget ${widget.key} is registered more than once.`);
      list.push(widget);
      widgetMap.set(widget.sidebarId, list);
    }
    for (const contribution of extension.shortcodes ?? []) {
      assertShortcodeTag(extension.key, contribution.tag);
      if (shortcodeMap.has(contribution.tag))
        throw new Error(
          `Shortcode ${contribution.tag} is registered more than once.`,
        );
      shortcodeMap.set(contribution.tag, contribution);
    }
    for (const contribution of extension.navigation ?? []) {
      assertContributionKey(extension.key, contribution.key);
      if (navigation.some((item) => item.key === contribution.key))
        throw new Error(
          `Frontend navigation contribution ${contribution.key} is registered more than once.`,
        );
      navigation.push(contribution);
    }
  }

  for (const list of regionMap.values())
    list.sort((left, right) => (left.priority ?? 10) - (right.priority ?? 10));
  for (const list of menuMap.values())
    list.sort(
      (left, right) => (left.position ?? 100) - (right.position ?? 100),
    );
  for (const list of widgetMap.values())
    list.sort((left, right) => (left.priority ?? 10) - (right.priority ?? 10));
  navigation.sort(
    (left, right) => (left.priority ?? 100) - (right.priority ?? 100),
  );

  return Object.freeze({
    regions(region) {
      return Object.freeze([...(regionMap.get(region) ?? [])]);
    },
    adminMenus(area) {
      return Object.freeze([...(menuMap.get(area) ?? [])]);
    },
    sidebar(id) {
      return sidebarMap.get(id);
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
  register_sidebar(sidebar: ThemeSidebarDefinition): void;
  wp_register_sidebar_widget(widget: ThemeWidgetContribution): void;
  add_shortcode(shortcode: ShortcodeContribution): void;
  remove_shortcode(tag: string): boolean;
  remove_all_shortcodes(): void;
  add_navigation_item(contribution: ThemeNavigationContribution): string;
}>;

export function createSiteExtensionPackage(
  key: string,
  register: (registrar: SiteExtensionRegistrar) => void,
  area: AdminExtensionArea = "site",
): SiteExtensionPackage {
  const regions: ThemeRegionContribution[] = [];
  const adminMenus: AdminMenuContribution[] = [];
  const sidebars: ThemeSidebarDefinition[] = [];
  const widgets: ThemeWidgetContribution[] = [];
  const shortcodes: ShortcodeContribution[] = [];
  const navigation: ThemeNavigationContribution[] = [];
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
    register_sidebar(sidebar) {
      sidebars.push(sidebar);
    },
    wp_register_sidebar_widget(widget) {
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
  });
  register(registrar);
  return Object.freeze({
    key,
    apiVersion: SITE_EXTENSION_API_VERSION,
    regions: Object.freeze(regions),
    adminMenus: Object.freeze(adminMenus),
    sidebars: Object.freeze(sidebars),
    widgets: Object.freeze(widgets),
    shortcodes: Object.freeze(shortcodes),
    navigation: Object.freeze(navigation),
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
  if (!key.startsWith(`${owner}.`))
    throw new Error(`Frontend contribution ${key} must be owned by ${owner}.`);
}

function assertShortcodeTag(owner: string, tag: string): void {
  if (
    !/^[a-z][a-z0-9-]{0,63}\.[a-z][a-z0-9-]{0,63}$/u.test(tag) ||
    !tag.startsWith(`${owner}.`)
  ) {
    throw new Error(`Shortcode ${tag} must use the ${owner}. namespace.`);
  }
}

export function createSiteThemeRegistry(
  packages: readonly SiteThemePackage[],
): SiteThemeRegistry {
  const themes = new Map<string, SiteThemeDefinition>();
  let defaultTheme: SiteThemeDefinition | undefined;

  for (const registration of packages) {
    const { manifest, theme } = registration;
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
    if (
      manifest.theme.slotApiVersion !== SITE_THEME_SLOT_API_VERSION ||
      theme.slotApiVersion !== SITE_THEME_SLOT_API_VERSION
    ) {
      throw new Error(
        `Theme ${manifest.key} requires an unsupported Site Theme slot API version.`,
      );
    }
    if (themes.has(manifest.key)) {
      throw new Error(`Theme ${manifest.key} is registered more than once.`);
    }
    if (manifest.theme.isDefault) {
      if (defaultTheme) {
        throw new Error(
          "The compiled frontend theme registry must declare exactly one default theme.",
        );
      }
      defaultTheme = theme;
    }
    themes.set(manifest.key, theme);
  }

  if (!defaultTheme) {
    throw new Error(
      "The compiled frontend theme registry must declare exactly one default theme.",
    );
  }

  return Object.freeze({
    resolve(key: string | null | undefined) {
      return themes.get(key ?? "") ?? defaultTheme;
    },
    keys() {
      return Object.freeze([...themes.keys()]);
    },
  });
}
