export const ADMIN_NAVIGATION_MIN_WIDTH = 220;
export const ADMIN_NAVIGATION_MAX_WIDTH = 420;

type NavigationWidthStorage = Pick<Storage, 'getItem' | 'setItem'>;

export function adminNavigationWidthStorageKey(scope: string): string {
  return `platform.adminNavigationWidth.${scope}`;
}

export function clampAdminNavigationWidth(value: number): number {
  return Math.min(ADMIN_NAVIGATION_MAX_WIDTH, Math.max(ADMIN_NAVIGATION_MIN_WIDTH, Math.round(value)));
}

export function readRememberedAdminNavigationWidth(
  storage: NavigationWidthStorage,
  scope: string,
): number | null {
  try {
    const raw = storage.getItem(adminNavigationWidthStorageKey(scope));
    if (raw === null || raw.trim() === '') return null;
    const value = Number(raw);
    return Number.isFinite(value) ? clampAdminNavigationWidth(value) : null;
  } catch {
    return null;
  }
}

export function rememberAdminNavigationWidth(
  storage: NavigationWidthStorage,
  scope: string,
  value: number,
): void {
  try {
    storage.setItem(adminNavigationWidthStorageKey(scope), String(clampAdminNavigationWidth(value)));
  } catch {
    // The current width remains usable when browser storage is unavailable.
  }
}
