import type { ActiveLanguage } from '@platform/api-client';

/** Explicit active Language paths take precedence over browser preferences. */
export function resolvePathLocale(languages: readonly ActiveLanguage[], path: string): string | undefined {
  const segment = path.replace(/^\/+|\/+$/gu, '').split('/')[0];
  return languages.find((language) => language.path_segment === segment)?.locale;
}

export function resolveBrowserLocale(
  languages: readonly ActiveLanguage[],
  browserLanguages: readonly string[],
): string | undefined {
  const byLocale = new Map(languages.map((language) => [language.locale.toLowerCase(), language.locale]));
  const byBase = new Map(languages.map((language) => [language.locale.split('-')[0]!.toLowerCase(), language.locale]));
  for (const requested of browserLanguages) {
    const normalized = requested.trim().replace(/_/gu, '-').toLowerCase();
    if (!normalized) continue;
    const exact = byLocale.get(normalized) ?? byBase.get(normalized.split('-')[0]!);
    if (exact) return exact;
  }
  return undefined;
}
