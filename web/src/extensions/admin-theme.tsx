import {
  createAdminTheme,
  createAdminThemeRegistry,
  type AdminThemeContentProps,
  type AdminThemeFooterProps,
  type AdminThemeNavigationProps,
  type AdminThemeDefinition,
  type AdminThemeRegistry,
  type AdminThemeRootProps,
  type AdminThemeTopbarProps,
} from '@platform/ui/admin-theme';
import {
  createContext,
  useContext,
  useMemo,
  type ReactNode,
} from 'react';

export type AdminThemeStyle = Record<`--${string}`, string>;

/** Convert the validated semantic token set into the CSS variables consumed by
 * the shared admin primitives and shell. */
export function adminThemeStyle(tokens: AdminThemeDefinition['tokens']): AdminThemeStyle {
  return {
    '--admin-theme-surface-canvas': tokens['surface.canvas'],
    '--admin-theme-surface-panel': tokens['surface.panel'],
    '--admin-theme-surface-navigation': tokens['surface.navigation'],
    '--admin-theme-surface-topbar': tokens['surface.topbar'],
    '--admin-theme-surface-muted': tokens['surface.muted'],
    '--admin-theme-text-primary': tokens['text.primary'],
    '--admin-theme-text-muted': tokens['text.muted'],
    '--admin-theme-text-inverse': tokens['text.inverse'],
    '--admin-theme-border-default': tokens['border.default'],
    '--admin-theme-accent-primary': tokens['accent.primary'],
    '--admin-theme-accent-strong': tokens['accent.strong'],
    '--admin-theme-focus-ring': tokens['focus.ring'],
    '--admin-theme-layout-navigation': tokens['layout.navigation'],
    '--admin-theme-layout-navigation-collapsed': tokens['layout.navigation-collapsed'],
    '--admin-theme-layout-toolbar': tokens['layout.toolbar'],
    '--admin-theme-layout-toolbar-mobile': tokens['layout.toolbar-mobile'],
    '--admin-theme-layout-content-padding': tokens['layout.content-padding'],
    '--admin-theme-density-control': tokens['density.control'],
    '--admin-theme-density-row': tokens['density.row'],
    '--surface-2': tokens['surface.canvas'],
    '--surface': tokens['surface.panel'],
    '--text-primary': tokens['text.primary'],
    '--text-secondary': tokens['text.muted'],
    '--border': tokens['border.default'],
    '--accent': tokens['accent.primary'],
    '--accent-hover': tokens['accent.strong'],
    '--focus': tokens['focus.ring'],
    '--admin-navigation-width': tokens['layout.navigation'],
    '--admin-content-padding': tokens['layout.content-padding'],
    '--admin-control-height': tokens['density.control'],
    '--admin-row-height': tokens['density.row'],
  };
}

/**
 * The browser-side entry point for compiled Admin Theme Plugins.
 *
 * Core owns validation and registry semantics. This module only adapts that
 * registry to React so the AdminShell can consume one resolved theme for the
 * complete topbar/navigation/content/footer composition.
 */
export type AdminThemeResolution = ReturnType<AdminThemeRegistry['resolve']>;

export type AdminThemeContextValue = Readonly<{
  registry: AdminThemeRegistry;
  requestedKey: string | null | undefined;
  theme: AdminThemeResolution['theme'];
  fallbackReason: AdminThemeResolution['fallbackReason'];
}>;

/** Build a browser registry through the canonical Core Admin Theme contract. */
export function createWebAdminThemeRegistry(
  themes: readonly AdminThemeDefinition[],
  defaultKey: string,
): AdminThemeRegistry {
  return createAdminThemeRegistry(themes, defaultKey);
}

/**
 * Compile the Core fallback together with the Admin Theme definitions shipped
 * by installed, trusted extensions. Marketplace metadata alone never becomes
 * executable UI; callers pass only compiled definitions after extension
 * lifecycle reconciliation has selected the installed snapshot.
 */
export function createInstalledAdminThemeRegistry(
  themes: readonly AdminThemeDefinition[] = [],
): AdminThemeRegistry {
  return createWebAdminThemeRegistry([coreAdminTheme, ...themes], coreAdminTheme.key);
}

/**
 * Neutral Core shell used when no installed Admin Theme Plugin is selected.
 * It provides structural landmarks and deliberately leaves visual treatment
 * to the semantic Admin Theme token resolver and shared admin primitives.
 */
const coreAdminThemeShell = Object.freeze({
  Root: function CoreAdminRoot({ context, children }: AdminThemeRootProps) {
    return <div className="contents" data-admin-slot="root" data-admin-area={context.area}>{children}</div>;
  },
  Topbar: function CoreAdminTopbar({ context, children }: AdminThemeTopbarProps) {
    return <div className="contents" data-admin-slot="topbar" data-admin-area={context.area}>{children}</div>;
  },
  Navigation: function CoreAdminNavigation({ context, children }: AdminThemeNavigationProps) {
    return <div className="contents" data-admin-slot="navigation" data-admin-area={context.area}>{children}</div>;
  },
  Content: function CoreAdminContent({ context, children }: AdminThemeContentProps) {
    return <div className="contents" data-admin-slot="content" data-admin-area={context.area}>{children}</div>;
  },
  Footer: function CoreAdminFooter({ context, children }: AdminThemeFooterProps) {
    return <div className="contents" data-admin-slot="footer" data-admin-area={context.area}>{children}</div>;
  },
});

export const coreAdminTheme: AdminThemeDefinition = createAdminTheme(
  'core',
  { shell: coreAdminThemeShell },
  () => {},
);

/** Stable fallback registry for AdminShell before a Theme Plugin is selected. */
export const coreAdminThemeRegistry: AdminThemeRegistry = createWebAdminThemeRegistry(
  [coreAdminTheme],
  coreAdminTheme.key,
);

const reportedUnknownThemes = new Set<string>();

/**
 * Resolve a requested Admin Theme and retain Core's explicit fallback reason.
 * Unknown persisted keys are reported once, while missing keys remain a safe
 * default resolution (for example during first render before tenant data is
 * available).
 */
export function resolveAdminTheme(
  registry: AdminThemeRegistry,
  key: string | null | undefined,
): AdminThemeResolution {
  const resolution = registry.resolve(key);
  if (key && resolution.fallbackReason === 'unknown' && !reportedUnknownThemes.has(key)) {
    reportedUnknownThemes.add(key);
    console.error(`The resolved Admin Theme ${key} is not present in the compiled web registry. The default Admin Theme is being used.`);
  }
  return resolution;
}

const AdminThemeContext = createContext<AdminThemeContextValue | null>(null);

export type AdminThemeProviderProps = Readonly<{
  registry: AdminThemeRegistry;
  themeKey?: string | null;
  children: ReactNode;
}>;

/** Provide one resolved Admin Theme to the shell and all admin screens. */
export function AdminThemeProvider({ registry, themeKey, children }: AdminThemeProviderProps) {
  const resolution = resolveAdminTheme(registry, themeKey);
  const value = useMemo<AdminThemeContextValue>(() => ({
    registry,
    requestedKey: themeKey,
    theme: resolution.theme,
    fallbackReason: resolution.fallbackReason,
  }), [registry, resolution, themeKey]);

  return <AdminThemeContext.Provider value={value}>{children}</AdminThemeContext.Provider>;
}

/** Read the resolved Admin Theme inside the AdminShell or an admin screen. */
export function useAdminTheme(): AdminThemeContextValue {
  const value = useContext(AdminThemeContext);
  if (!value) throw new Error('useAdminTheme must be used within AdminThemeProvider.');
  return value;
}

export { AdminThemeContext };
