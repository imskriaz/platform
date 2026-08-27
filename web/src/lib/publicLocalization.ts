import type { ActiveLanguage } from '@platform/api-client';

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
