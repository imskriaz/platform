import type { AdminThemeArea, AdminThemeRegistry } from '@platform/ui/admin-theme';

export const ADMIN_THEME_CHANGED_EVENT = 'platform:admin-theme-changed';

type AdminThemeStorage = Pick<Storage, 'getItem' | 'setItem'>;

export type AdminThemePersistenceScope = Readonly<{
  area: AdminThemeArea;
  networkID: string;
  siteID: string;
}>;

/** Scope a browser preference to the authority whose administration is open. */
export function adminThemePersistenceScope({ area, networkID, siteID }: AdminThemePersistenceScope): string {
  if (area === 'platform') return 'platform';
  return `${area}.${encodeURIComponent(area === 'network' ? networkID : siteID)}`;
}

export function adminThemeStorageKey(scope: string): string {
  return `platform.adminTheme.${scope}`;
}

export function readRememberedAdminTheme(storage: AdminThemeStorage, scope: string): string | null {
  try {
    return storage.getItem(adminThemeStorageKey(scope));
  } catch {
    return null;
  }
}

/** Persist only keys that are present in the immutable compiled registry. */
export function rememberAdminTheme(
  storage: AdminThemeStorage,
  scope: string,
  registry: AdminThemeRegistry,
  themeKey: string,
): boolean {
  if (registry.resolve(themeKey).fallbackReason !== null) return false;
  try {
    storage.setItem(adminThemeStorageKey(scope), themeKey);
  } catch {
    // The resolved Theme remains active for this page when persistence is unavailable.
  }
  return true;
}

/** Resolve a stored key through the compiled registry and fail closed to Core. */
export function selectedAdminThemeKey(
  registry: AdminThemeRegistry,
  rememberedKey: string | null,
  requestedKey?: string | null,
): string | null {
  if (requestedKey !== undefined) return requestedKey;
  return rememberedKey && registry.resolve(rememberedKey).fallbackReason === null
    ? rememberedKey
    : registry.defaultKey;
}
