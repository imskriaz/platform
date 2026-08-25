import type { ActiveLanguage } from '@alumnicommons/api-client';

export const ADMIN_LANGUAGE_QUERY_KEY = 'language';

export function selectedAdminLanguage(
  languages: readonly ActiveLanguage[],
  requestedLocale: string | null,
): ActiveLanguage | undefined {
  return requestedLocale
    ? languages.find((language) => language.locale === requestedLocale)
    : undefined;
}

export function adminLanguageHref(pathname: string, search: string, locale: string): string {
  const parameters = new URLSearchParams(search);
  parameters.set(ADMIN_LANGUAGE_QUERY_KEY, locale);
  const query = parameters.toString();
  return query ? `${pathname}?${query}` : pathname;
}
